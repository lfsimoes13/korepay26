import { TronWeb } from 'tronweb';

// SunSwap V2 Router Addresses
export const NILE_SUNSWAP_ROUTER = 'TDAQGC5Ekd683GjekSaLzCaeg7jGsGSmbh';
export const MAINNET_SUNSWAP_ROUTER = 'TKzxdSv2FZKQrEqkKVgp5DcwEXBEKMg2Ax';

// WTRX (Wrapped TRX) addresses
export const NILE_WTRX = 'TDAin6grW9VjN96p8s9B1T5G2Z37Bf8XgD';
export const MAINNET_WTRX = 'TNUC9Qb1rRpS5CbWLmNMxXBjyFoydXjWFR';

// ABI minimal para o Roteador do SunSwap V2
const SUNSWAP_ROUTER_ABI = [
  {
    "inputs": [
      {"name": "amountOutMin", "type": "uint256"},
      {"name": "path", "type": "address[]"},
      {"name": "to", "type": "address"},
      {"name": "deadline", "type": "uint256"}
    ],
    "name": "swapExactTRXForTokens",
    "stateMutability": "payable",
    "type": "function"
  },
  {
    "inputs": [
      {"name": "amountIn", "type": "uint256"},
      {"name": "amountOutMin", "type": "uint256"},
      {"name": "path", "type": "address[]"},
      {"name": "to", "type": "address"},
      {"name": "deadline", "type": "uint256"}
    ],
    "name": "swapExactTokensForTRX",
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {"name": "amountIn", "type": "uint256"},
      {"name": "amountOutMin", "type": "uint256"},
      {"name": "path", "type": "address[]"},
      {"name": "to", "type": "address"},
      {"name": "deadline", "type": "uint256"}
    ],
    "name": "swapExactTokensForTokens",
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {"name": "amountIn", "type": "uint256"},
      {"name": "path", "type": "address[]"}
    ],
    "name": "getAmountsOut",
    "stateMutability": "view",
    "type": "function"
  }
];

// ABI minimal para o Token TRC-20 (USDT) para consulta e aprovação resiliente client-side
const USDT_ABI = [
  {
    "inputs": [
      {"name": "spender", "type": "address"},
      {"name": "value", "type": "uint256"}
    ],
    "name": "approve",
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {"name": "owner", "type": "address"},
      {"name": "spender", "type": "address"}
    ],
    "name": "allowance",
    "stateMutability": "view",
    "type": "function"
  }
];

/**
 * Consulta a taxa real no SunSwap V2 Router.
 */
export const getSunswapAmountsOut = async (
  rpcUrl: string,
  isNile: boolean,
  amountIn: number,
  fromToken: 'USDT' | 'TRX',
  toToken: 'USDT' | 'TRX',
  usdtContractAddress: string
): Promise<number> => {
  try {
    const tw = new TronWeb({
      fullHost: rpcUrl
    });

    const routerAddress = isNile ? NILE_SUNSWAP_ROUTER : MAINNET_SUNSWAP_ROUTER;
    const wtrxAddress = isNile ? NILE_WTRX : MAINNET_WTRX;
    
    const tokenIn = fromToken === 'TRX' ? wtrxAddress : usdtContractAddress;
    const tokenOut = toToken === 'TRX' ? wtrxAddress : usdtContractAddress;
    
    // Obter instância do contrato do roteador
    const contract = await tw.contract(SUNSWAP_ROUTER_ABI, routerAddress);
    
    // Ambos TRX e USDT usam 6 casas decimais no TRON
    const rawAmountIn = Math.round(amountIn * 1_000_000);
    
    const amounts = await contract.getAmountsOut(rawAmountIn, [tokenIn, tokenOut]).call();
    
    // O retorno do getAmountsOut é um array de uint256: [amountIn, amountOut]
    const outAmount = amounts[1] || amounts.amounts?.[1] || 0;
    
    return Number(outAmount) / 1_000_000;
  } catch (e) {
    console.error("Falha ao obter cotação do SunSwap, usando taxa simulada de fallback:", e);
    // Fallback aproximado se a rota ou pool não estiver liquida na Nile
    const rate = fromToken === 'TRX' ? 0.125 : 8.0;
    return amountIn * rate;
  }
};

/**
 * Executa o Swap on-chain no SunSwap V2 com aprovação automática se necessário.
 */
export const executeSunswapSwap = async (
  tw: any,
  isNile: boolean,
  fromToken: 'USDT' | 'TRX',
  toToken: 'USDT' | 'TRX',
  amountIn: number,
  amountOutMin: number,
  usdtContractAddress: string
): Promise<string> => {
  const routerAddress = isNile ? NILE_SUNSWAP_ROUTER : MAINNET_SUNSWAP_ROUTER;
  const wtrxAddress = isNile ? NILE_WTRX : MAINNET_WTRX;
  
  const tokenIn = fromToken === 'TRX' ? wtrxAddress : usdtContractAddress;
  const tokenOut = toToken === 'TRX' ? wtrxAddress : usdtContractAddress;
  
  const userAddress = tw.defaultAddress.base58;
  const deadline = Math.floor(Date.now() / 1000) + 1200; // 20 minutos
  
  const rawAmountIn = Math.round(amountIn * 1_000_000);
  const rawAmountOutMin = Math.round(amountOutMin * 1_000_000);

  // Instanciar o roteador
  const routerContract = await tw.contract(SUNSWAP_ROUTER_ABI, routerAddress);

  if (fromToken === 'TRX') {
    // TRX -> USDT: swapExactTRXForTokens
    const tx = await routerContract.swapExactTRXForTokens(
      rawAmountOutMin,
      [tokenIn, tokenOut],
      userAddress,
      deadline
    ).send({
      callValue: rawAmountIn,
      feeLimit: 150_000_000 // 150 TRX fee limit
    });
    
    return tx;
  } else {
    // USDT -> TRX: swapExactTokensForTRX (requer aprovação de gasto de USDT com ABI estática)
    const usdtContract = await tw.contract(USDT_ABI, usdtContractAddress);
    
    // Verificar allowance atual do usuário
    const allowanceRes = await usdtContract.allowance(userAddress, routerAddress).call();
    const currentAllowance = Number(allowanceRes.remaining || allowanceRes || 0);

    if (currentAllowance < rawAmountIn) {
      console.log(`Aprovando USDT para SunSwap Router... Gasto: ${amountIn} USDT`);
      const approveTx = await usdtContract.approve(routerAddress, rawAmountIn).send({
        feeLimit: 50_000_000
      });
      console.log(`Transação de aprovação USDT executada: ${approveTx}`);
      // Esperar 2 segundos para garantir o registro on-chain antes do swap
      await new Promise(resolve => setTimeout(resolve, 2500));
    }

    const tx = await routerContract.swapExactTokensForTRX(
      rawAmountIn,
      rawAmountOutMin,
      [tokenIn, tokenOut],
      userAddress,
      deadline
    ).send({
      feeLimit: 150_000_000 // 150 TRX fee limit
    });
    
    return tx;
  }
};
