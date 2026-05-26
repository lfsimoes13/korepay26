import { createPublicClient, createWalletClient, http, custom, formatUnits, parseUnits, getAddress } from 'viem';
import { base, baseSepolia, mainnet } from 'viem/chains';

// Minimalist ERC-20 contract ABI for balance queries and transfers
export const erc20Abi = [
  {
    name: 'balanceOf',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'owner', type: 'address' }],
    outputs: [{ name: 'balance', type: 'uint256' }],
  },
  {
    name: 'decimals',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: 'decimals', type: 'uint8' }],
  },
  {
    name: 'transfer',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'to', type: 'address' },
      { name: 'value', type: 'uint256' },
    ],
    outputs: [{ name: 'success', type: 'boolean' }],
  },
] as const;

// Create a lightweight public client using the customized RPC endpoint
export const getBasePublicClient = (rpcUrl: string) => {
  return createPublicClient({
    transport: http(rpcUrl),
  });
};

// Fetch real EVM native coin (ETH) and ERC-20 USDT balances resiliently
export const fetchBaseBalances = async (
  rpcUrl: string,
  address: string,
  usdtContractAddress: string
): Promise<{ ethBalance: number; usdtBaseBalance: number }> => {
  const publicClient = getBasePublicClient(rpcUrl);
  const sender = getAddress(address);
  const usdtAddress = getAddress(usdtContractAddress);

  let ethBalance = 0;
  let usdtBaseBalance = 0;

  // Get Native ETH/EVM balance safely
  try {
    const balanceWei = await publicClient.getBalance({ address: sender });
    ethBalance = Number(formatUnits(balanceWei, 18));
  } catch (ethErr) {
    console.warn(`[baseWeb3] Warning: failed to fetch native balance from RPC ${rpcUrl}:`, ethErr);
  }

  // Get ERC-20 USDT balance safely
  try {
    const rawBalance = await publicClient.readContract({
      address: usdtAddress,
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [sender],
    });

    // Auto-detect decimals (Mainnet/Base USDT is standard 6 decimals, but let's be dynamic and fallback to 6)
    let decimals = 6;
    try {
      const contractDecimals = await publicClient.readContract({
        address: usdtAddress,
        abi: erc20Abi,
        functionName: 'decimals',
      });
      decimals = Number(contractDecimals);
    } catch (decimalsErr) {
      console.warn('[baseWeb3] Could not read token decimals, falling back to 6:', decimalsErr);
    }

    usdtBaseBalance = Number(formatUnits(rawBalance, decimals));
  } catch (contractErr: any) {
    const errMsg = contractErr?.message || '';
    const isZeroData = 
      errMsg.includes('returned no data') || 
      errMsg.includes('decoding zero data') || 
      errMsg.includes('not a contract') || 
      errMsg.includes('AbiDecodingZeroDataError') ||
      errMsg.includes('ContractFunctionZeroDataError') ||
      errMsg.includes('0x');

    if (!isZeroData) {
      console.warn(`[baseWeb3] Warning: failed to fetch USDT balance from contract ${usdtContractAddress} on RPC ${rpcUrl}:`, contractErr);
    } else {
      // Quietly default to 0 balance if the contract does not exist on this network (avoiding console clutter)
      usdtBaseBalance = 0;
    }
  }

  return { ethBalance, usdtBaseBalance };
};

// Execute real Base transfer (ETH or ERC-20 USDT) via Privy EIP-1193 Wallet provider
export const executeBaseTransfer = async (
  ethereumProvider: any,
  rpcUrl: string,
  senderAddress: string,
  recipientAddress: string,
  amount: number,
  token: 'USDT' | 'ETH',
  usdtContractAddress: string
): Promise<string> => {
  try {
    const publicClient = getBasePublicClient(rpcUrl);
    const sender = getAddress(senderAddress);
    const recipient = getAddress(recipientAddress);
    const usdtAddress = getAddress(usdtContractAddress);

    let chain;
    if (rpcUrl.includes('base.org')) {
      chain = rpcUrl.includes('sepolia') ? baseSepolia : base;
    } else {
      chain = mainnet;
    }

    const walletClient = createWalletClient({
      account: sender,
      chain,
      transport: custom(ethereumProvider),
    });

    if (token === 'ETH') {
      const txHash = await walletClient.sendTransaction({
        account: sender,
        to: recipient,
        value: parseUnits(amount.toString(), 18),
      });
      return txHash;
    } else {
      // Get token decimals dynamically, falling back to 6
      let decimals = 6;
      try {
        const contractDecimals = await publicClient.readContract({
          address: usdtAddress,
          abi: erc20Abi,
          functionName: 'decimals',
        });
        decimals = Number(contractDecimals);
      } catch (e) {
        console.warn('Fallback to 6 decimals for ERC-20 transfer:', e);
      }

      const rawAmount = parseUnits(amount.toString(), decimals);

      // Simulate first to ensure gas limits and execution are valid prior to broadcast
      const { request } = await publicClient.simulateContract({
        account: sender,
        address: usdtAddress,
        abi: erc20Abi,
        functionName: 'transfer',
        args: [recipient, rawAmount],
      });

      const txHash = await walletClient.writeContract(request);
      return txHash;
    }
  } catch (err: any) {
    console.error('Base transfer transaction failed:', err);
    throw err;
  }
};
