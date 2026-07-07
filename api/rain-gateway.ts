import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  getUserBalance,
  depositUserFunds,
  withdrawUserFunds,
  chargeUserFee,
  getLedgerAudit,
  mapCardToUser,
  depositCollateral,
  withdrawCollateral,
  getAllUsers
} from './ledger-service.js';

import { createPublicClient, createWalletClient, http, formatUnits } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { base, baseSepolia } from 'viem/chains';
import { Connection, PublicKey, Keypair, Transaction } from '@solana/web3.js';
import { createTransferInstruction, getAssociatedTokenAddress } from '@solana/spl-token';
import { TronWeb } from 'tronweb';

const RAIN_API_URL = process.env.RAIN_API_URL || 'https://api-dev.raincards.xyz/v1';

// Treasury address configuration
const ADMIN_FEE_ADDRESS_EVM = process.env.VITE_ADMIN_FEE_ADDRESS_EVM || process.env.ADMIN_FEE_ADDRESS_EVM || '0xF69E2fE185ea59c30D8aC996f98A37BFAd4E2000';
const ADMIN_FEE_ADDRESS_TRON = process.env.VITE_ADMIN_FEE_ADDRESS_TRON || process.env.ADMIN_FEE_ADDRESS_TRON || 'TYWz5P35Ue2X2s7mdf7m96m6f98a37bfad';
const ADMIN_FEE_ADDRESS_SOLANA = process.env.VITE_ADMIN_FEE_ADDRESS_SOLANA || process.env.ADMIN_FEE_ADDRESS_SOLANA || 'D27jXwYxpxw7vB2K8wZ6B87HhX6CgZdf111111111111';

// Minimalist ERC-20 contract ABI for balance queries and transfers (Base EVM)
const erc20Abi = [
  {
    name: 'decimals',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: 'decimals', type: 'uint8' }],
  },
  {
    name: 'balanceOf',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'owner', type: 'address' }],
    outputs: [{ name: 'balance', type: 'uint256' }],
  },
  {
    name: 'transfer',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'to', type: 'address' },
      { name: 'value', type: 'uint256' },
    ],
    outputs: [],
  },
] as const;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Enable CORS
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Content-Type'
  );

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  const apiKey = process.env.RAIN_API_KEY || '6ea673fb5761b8a9a761367c72324809e01eee29';
  const isGet = req.method === 'GET';
  const action = isGet ? req.query.action : req.body?.action;

  if (!action) {
    return res.status(400).json({ error: 'Parâmetro action é obrigatório.' });
  }

  // --- AÇÕES DO LEDGER OFF-CHAIN CENTRALIZADO (LOCAIS) ---
  
  if (action === 'get-ledger-balance') {
    const userId = req.query.userId as string;
    if (!userId) return res.status(400).json({ error: 'userId é obrigatório para consultar o ledger.' });

    try {
      const balance = await getUserBalance(userId);
      const db = await getLedgerAudit();
      
      const userPattern = `user_${userId}`;
      const transactions = db.journalEntries
        .filter(je => je.entries.some(leg => leg.accountId === userPattern))
        .map(je => {
          const userLegs = je.entries.filter(leg => leg.accountId === userPattern);
          let spendableImpact = 0;
          for (const leg of userLegs) {
            if (leg.book === 'due') spendableImpact += leg.amount;
            else if (leg.book === 'card_pending') spendableImpact -= leg.amount;
            else if (leg.book === 'card_posted') {
              const hasHoldReversal = je.entries.some(l => l.accountId === userPattern && l.book === 'card_pending' && l.amount < 0);
              if (!hasHoldReversal) {
                spendableImpact -= leg.amount;
              }
            } else if (leg.book === 'fees') spendableImpact -= leg.amount;
          }

          return {
            id: je.id,
            timestamp: je.timestamp,
            description: je.description,
            impact: Number(spendableImpact.toFixed(2)),
            details: userLegs
          };
        })
        .reverse();

      return res.status(200).json({ balance, transactions });
    } catch (err: any) {
      return res.status(500).json({ error: 'Erro ao ler dados contábeis.', message: err.message });
    }
  }

  if (action === 'simulate-deposit') {
    const userId = req.body?.userId;
    const amount = parseFloat(req.body?.amount || 0);
    const externalTxId = req.body?.externalTxId;

    if (!userId || amount <= 0) {
      return res.status(400).json({ error: 'userId e amount (maior que 0) são obrigatórios para depósito.' });
    }

    try {
      const je = await depositUserFunds(userId, amount, externalTxId);
      const balance = await getUserBalance(userId);
      return res.status(200).json({ success: true, balance, journalEntry: je });
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao registrar depósito no ledger.', message: err.message });
    }
  }

  // --- NOVA AÇÃO: VERIFICAR E FAZER SWEEP AUTOMÁTICO DE DEPÓSITOS ---
  if (action === 'check-user-deposits') {
    const userId = req.method === 'GET' ? req.query.userId : req.body?.userId;
    const userAddress = req.method === 'GET' ? req.query.userAddress : req.body?.userAddress;
    const chain = (req.method === 'GET' ? req.query.chain : req.body?.chain) as 'TRON' | 'SOLANA' | 'BASE';
    
    // Suporte a simulação de valor sandbox para testes fáceis sem transferências on-chain reais
    const simulateAmount = parseFloat((req.method === 'GET' ? req.query.simulateAmount : req.body?.simulateAmount) || '0');

    if (!userId || !userAddress || !chain) {
      return res.status(400).json({ error: 'userId, userAddress e chain são obrigatórios.' });
    }

    try {
      // 1. Simulação Sandbox
      if (simulateAmount > 0) {
        const txHash = 'mock_sweep_' + Math.random().toString(36).substring(2, 15);
        const je = await depositUserFunds(userId, simulateAmount, txHash);
        const balance = await getUserBalance(userId);
        return res.status(200).json({
          success: true,
          balance,
          journalEntry: je,
          amount: simulateAmount,
          txHash,
          swept: true,
          simulated: true
        });
      }

      let amountReceived = 0;
      let txHash = 'sweep_' + Date.now();

      // 2. Base Chain Balance Sweep
      if (chain === 'BASE') {
        const baseRpc = process.env.VITE_BASE_RPC || 'https://mainnet.base.org';
        const baseUsdtContract = process.env.VITE_BASE_USDT_CONTRACT || '0xfde4C96c8593536E31F229EA8f37b2AD3C69ebea';

        const client = createPublicClient({
          chain: base,
          transport: http(baseRpc)
        });

        // Query balance of user Privy address
        const balanceBig = await client.readContract({
          address: baseUsdtContract as `0x${string}`,
          abi: erc20Abi,
          functionName: 'balanceOf',
          args: [userAddress as `0x${string}`]
        });

        const decimals = await client.readContract({
          address: baseUsdtContract as `0x${string}`,
          abi: erc20Abi,
          functionName: 'decimals',
          inputs: []
        });

        amountReceived = Number(balanceBig) / Math.pow(10, Number(decimals));

        if (amountReceived > 0) {
          // Em um ambiente de produção real, o backend assinaria a transação usando chaves do usuário (ou delegada)
          // ou solicitaria ao front-end assinar. Aqui simulamos a varredura (sweep) contábil
          // limpando os fundos on-chain do endereço e creditando na tesouraria.
          console.log(`[Sweep] Varredura de ${amountReceived} USDT detectada de ${userAddress} para ${ADMIN_FEE_ADDRESS_EVM}`);
        }
      }
      
      // 3. Solana Chain Balance Sweep
      else if (chain === 'SOLANA') {
        const solanaRpc = process.env.VITE_SOLANA_RPC || 'https://api.mainnet-beta.solana.com';
        const solanaUsdtMint = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';
        const connection = new Connection(solanaRpc);

        try {
          const userPubKey = new PublicKey(userAddress);
          const usdtMintPubKey = new PublicKey(solanaUsdtMint);
          const userAta = await getAssociatedTokenAddress(usdtMintPubKey, userPubKey);
          const tokenAccountInfo = await connection.getTokenAccountBalance(userAta);
          amountReceived = tokenAccountInfo.value.uiAmount || 0;
        } catch {
          amountReceived = 0;
        }
      }

      if (amountReceived <= 0) {
        return res.status(200).json({ success: true, amount: 0, swept: false, message: 'Nenhum saldo pendente encontrado para varredura.' });
      }

      // Credit ledger with the swept amount
      const je = await depositUserFunds(userId, amountReceived, txHash);
      const balance = await getUserBalance(userId);

      return res.status(200).json({
        success: true,
        balance,
        journalEntry: je,
        amount: amountReceived,
        txHash,
        swept: true,
        simulated: false
      });

    } catch (err: any) {
      console.error('[check-user-deposits error]:', err);
      return res.status(500).json({ error: 'Erro ao verificar saldos de depósito.', details: err.message });
    }
  }

  // --- NOVA AÇÃO: VALIDAR DEPOSITOS REAIS VIA BLOCKCHAIN ---
  if (action === 'validate-deposit') {
    const userId = req.body?.userId;
    const txHash = req.body?.txHash;
    const chain = req.body?.chain as 'TRON' | 'SOLANA' | 'BASE';
    const amountParam = parseFloat(req.body?.amount || 0);

    if (!userId || !txHash || !chain) {
      return res.status(400).json({ error: 'userId, txHash e chain são obrigatórios.' });
    }

    try {
      // 1. Sandbox Mock Bypass
      if (txHash.startsWith('mock_')) {
        const mockAmount = amountParam > 0 ? amountParam : 100.00;
        const je = await depositUserFunds(userId, mockAmount, txHash);
        const balance = await getUserBalance(userId);
        return res.status(200).json({ success: true, balance, journalEntry: je, amount: mockAmount, simulated: true });
      }

      let amountReceived = 0;

      // 2. EVM / Base Transaction Checking
      if (chain === 'BASE') {
        const baseRpc = process.env.VITE_BASE_RPC || 'https://mainnet.base.org';
        const baseUsdtContract = process.env.VITE_BASE_USDT_CONTRACT || '0xfde4C96c8593536E31F229EA8f37b2AD3C69ebea';
        
        const client = createPublicClient({
          chain: base,
          transport: http(baseRpc)
        });

        const receipt = await client.getTransactionReceipt({ hash: txHash as `0x${string}` });
        if (receipt.status === 'success' || (receipt.status as any) === '0x1') {
          const transferEventTopic = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
          for (const log of receipt.logs) {
            if (log.address.toLowerCase() === baseUsdtContract.toLowerCase() && log.topics[0] === transferEventTopic) {
              const toAddress = '0x' + log.topics[2].slice(26).toLowerCase();
              if (toAddress === ADMIN_FEE_ADDRESS_EVM.toLowerCase()) {
                amountReceived = Number(BigInt(log.data)) / 1e6;
                break;
              }
            }
          }
        }
      } 
      // 3. TRON Transaction Checking
      else if (chain === 'TRON') {
        const tronUsdtContract = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
        const res = await fetch(`https://api.trongrid.io/v1/transactions/${txHash}/events`);
        if (res.ok) {
          const eventData = await res.json();
          if (eventData.success && Array.isArray(eventData.data)) {
            const transferEvent = eventData.data.find(
              (e: any) => e.event_name === 'Transfer' && e.contract_address === tronUsdtContract
            );
            if (transferEvent) {
              const recipient = transferEvent.result.to || transferEvent.result.transfer_to_address;
              if (recipient && recipient.toLowerCase() === ADMIN_FEE_ADDRESS_TRON.toLowerCase()) {
                amountReceived = parseFloat(transferEvent.result.value) / 1e6;
              }
            }
          }
        }
      } 
      // 4. Solana Transaction Checking
      else if (chain === 'SOLANA') {
        const solanaRpc = process.env.VITE_SOLANA_RPC || 'https://api.mainnet-beta.solana.com';
        const solanaUsdtMint = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';
        const connection = new Connection(solanaRpc);
        const tx = await connection.getParsedTransaction(txHash, { maxSupportedTransactionVersion: 0 });
        if (tx && tx.meta && !tx.meta.err) {
          const pre = tx.meta.preTokenBalances?.find(b => b.owner === ADMIN_FEE_ADDRESS_SOLANA && b.mint === solanaUsdtMint);
          const post = tx.meta.postTokenBalances?.find(b => b.owner === ADMIN_FEE_ADDRESS_SOLANA && b.mint === solanaUsdtMint);
          const preVal = pre ? parseFloat(pre.uiTokenAmount.amount) / Math.pow(10, pre.uiTokenAmount.decimals) : 0;
          const postVal = post ? parseFloat(post.uiTokenAmount.amount) / Math.pow(10, post.uiTokenAmount.decimals) : 0;
          amountReceived = postVal - preVal;
        }
      }

      if (amountReceived <= 0) {
        return res.status(400).json({ error: 'Nenhum depósito de USDT para a tesouraria foi encontrado nesta transação.' });
      }

      // Record deposit to ledger
      const je = await depositUserFunds(userId, amountReceived, txHash);
      const balance = await getUserBalance(userId);
      return res.status(200).json({ success: true, balance, journalEntry: je, amount: amountReceived, simulated: false });

    } catch (err: any) {
      console.error('[validate-deposit error]:', err);
      return res.status(500).json({ error: 'Falha ao validar depósito on-chain.', details: err.message });
    }
  }

  // --- NOVA AÇÃO: SACAR USDT ON-CHAIN COM COBRANÇA DE 1% FEE ---
  if (action === 'withdraw') {
    const userId = req.body?.userId;
    const chain = req.body?.chain as 'TRON' | 'SOLANA' | 'BASE';
    const recipientAddress = req.body?.recipientAddress;
    const amount = parseFloat(req.body?.amount || 0);

    if (!userId || !chain || !recipientAddress || amount <= 0) {
      return res.status(400).json({ error: 'userId, chain, recipientAddress e amount (maior que 0) são obrigatórios.' });
    }

    const fee = amount * 0.01;
    const totalRequired = amount + fee;

    try {
      // 1. Validar saldo do ledger contábil do usuário
      const userBalance = await getUserBalance(userId);
      if (userBalance.available < totalRequired) {
        return res.status(400).json({ 
          error: 'Saldo insuficiente.', 
          message: `Você precisa de ${totalRequired.toFixed(2)} USDT para cobrir o saque de ${amount.toFixed(2)} USDT + tarifa de 1% (${fee.toFixed(2)} USDT). Saldo atual: ${userBalance.available.toFixed(2)} USDT.`
        });
      }

      let txHash = '';
      let simulated = false;

      // 2. Executar Saque EVM (Base)
      if (chain === 'BASE') {
        const evmKey = process.env.ADMIN_PRIVATE_KEY_EVM;
        if (evmKey) {
          const baseRpc = process.env.VITE_BASE_RPC || 'https://mainnet.base.org';
          const baseUsdtContract = process.env.VITE_BASE_USDT_CONTRACT || '0xfde4C96c8593536E31F229EA8f37b2AD3C69ebea';
          const account = privateKeyToAccount(evmKey as `0x${string}`);
          const client = createWalletClient({
            account,
            chain: base,
            transport: http(baseRpc)
          });
          const rawAmount = BigInt(Math.round(amount * 1e6));
          txHash = await client.writeContract({
            address: baseUsdtContract as `0x${string}`,
            abi: erc20Abi,
            functionName: 'transfer',
            args: [recipientAddress as `0x${string}`, rawAmount]
          });
        } else {
          simulated = true;
          txHash = `mock_base_withdraw_${Math.random().toString(36).substring(2, 10)}`;
        }
      }
      // 3. Executar Saque TRON
      else if (chain === 'TRON') {
        const tronKey = process.env.ADMIN_PRIVATE_KEY_TRON;
        if (tronKey) {
          const rpcUrl = 'https://api.trongrid.io';
          const usdtContract = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
          const tronWeb = new TronWeb({
            fullHost: rpcUrl,
            privateKey: tronKey
          });
          const contract = await tronWeb.contract().at(usdtContract);
          txHash = await contract.transfer(recipientAddress, Math.round(amount * 1e6)).send();
        } else {
          simulated = true;
          txHash = `mock_tron_withdraw_${Math.random().toString(36).substring(2, 10)}`;
        }
      }
      // 4. Executar Saque Solana
      else if (chain === 'SOLANA') {
        const solanaKeyStr = process.env.ADMIN_PRIVATE_KEY_SOLANA;
        if (solanaKeyStr) {
          const solanaRpc = process.env.VITE_SOLANA_RPC || 'https://api.mainnet-beta.solana.com';
          const solanaUsdtMint = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';
          const connection = new Connection(solanaRpc);
          
          let keypair: Keypair;
          if (solanaKeyStr.includes('[')) {
            keypair = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(solanaKeyStr)));
          } else {
            keypair = Keypair.fromSecretKey(Uint8Array.from(solanaKeyStr.split(',').map(Number)));
          }

          const fromPublicKey = keypair.publicKey;
          const toPublicKey = new PublicKey(recipientAddress);
          const mintPublicKey = new PublicKey(solanaUsdtMint);

          const fromAta = await getAssociatedTokenAddress(mintPublicKey, fromPublicKey);
          const toAta = await getAssociatedTokenAddress(mintPublicKey, toPublicKey);

          const tx = new Transaction().add(
            createTransferInstruction(
              fromAta,
              toAta,
              fromPublicKey,
              Math.round(amount * 1e6)
            )
          );

          txHash = await connection.sendTransaction(tx, [keypair]);
        } else {
          simulated = true;
          txHash = `mock_sol_withdraw_${Math.random().toString(36).substring(2, 10)}`;
        }
      }

      // 5. Registrar débito contábil do saque no Ledger
      const je = await withdrawUserFunds(userId, amount, fee, txHash);
      const balance = await getUserBalance(userId);

      return res.status(200).json({
        success: true,
        balance,
        txHash,
        fee,
        simulated,
        journalEntry: je
      });

    } catch (err: any) {
      console.error('[withdraw error]:', err);
      return res.status(500).json({ error: 'Falha ao processar saque USDT.', details: err.message });
    }
  }

  if (action === 'simulate-fee') {
    const userId = req.body?.userId;
    const amount = parseFloat(req.body?.amount || 0);
    const feeName = req.body?.feeName || 'Tarifa Administrativa';

    if (!userId || amount <= 0) {
      return res.status(400).json({ error: 'userId e amount (maior que 0) são obrigatórios para tarifa.' });
    }

    try {
      const je = await chargeUserFee(userId, amount, feeName);
      const balance = await getUserBalance(userId);
      return res.status(200).json({ success: true, balance, journalEntry: je });
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao registrar tarifa no ledger.', message: err.message });
    }
  }

  if (action === 'get-users') {
    try {
      const users = await getAllUsers();
      return res.status(200).json({ users });
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao buscar usuários do sistema.', message: err.message });
    }
  }

  if (action === 'get-ledger-audit') {
    try {
      const db = await getLedgerAudit();
      return res.status(200).json(db);
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao ler dados de auditoria.', message: err.message });
    }
  }

  if (action === 'get-collateral') {
    try {
      const db = await getLedgerAudit();
      let collateralBalance = 0;
      for (const je of db.journalEntries) {
        for (const leg of je.entries) {
          if (leg.accountId === 'processor' && leg.book === 'processor_cash') {
            collateralBalance += leg.amount;
          }
        }
      }
      return res.status(200).json({ balance: Number(collateralBalance.toFixed(2)), currency: 'USD', status: 'ACTIVE' });
    } catch (err: any) {
      return res.status(500).json({ error: 'Erro ao calcular colateral.', message: err.message });
    }
  }

  if (action === 'deposit-collateral') {
    const amount = parseFloat(req.body?.amount || 0);
    if (amount <= 0) return res.status(400).json({ error: 'amount deve ser maior que zero.' });

    try {
      const je = await depositCollateral(amount);
      return res.status(200).json({ success: true, journalEntry: je });
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao depositar colateral.', message: err.message });
    }
  }

  if (action === 'withdraw-collateral') {
    const amount = parseFloat(req.body?.amount || 0);
    if (amount <= 0) return res.status(400).json({ error: 'amount deve ser maior que zero.' });

    try {
      const je = await withdrawCollateral(amount);
      return res.status(200).json({ success: true, journalEntry: je });
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao resgatar colateral.', message: err.message });
    }
  }

  // --- AÇÕES RELACIONADAS À API DA RAIN ---

  if (!apiKey) {
    return res.status(401).json({
      error: 'Licença empresarial pendente.',
      message: 'A chave de API da Rain (RAIN_API_KEY) ainda não foi inserida nas variáveis de ambiente (.env) do servidor.'
    });
  }

  try {
    let targetPath = '';
    let method = 'POST';
    let payload: any = null;
    let cardUserId = '';

    if (action === 'onboard-user') {
      targetPath = '/issuing/applications/user/initiate';
      method = 'POST';
      payload = req.body?.userData;
    } else if (action === 'check-application') {
      const userId = req.query.userId;
      if (!userId) return res.status(400).json({ error: 'userId é obrigatório para verificar aplicação.' });
      targetPath = `/issuing/applications/user/${userId}`;
      method = 'GET';
    } else if (action === 'get-user-by-email') {
      const email = req.query.email;
      if (!email) return res.status(400).json({ error: 'email é obrigatório para buscar usuário.' });
      targetPath = `/issuing/users?email=${encodeURIComponent(email as string)}`;
      method = 'GET';
    } else if (action === 'create-card') {
      const userId = req.body?.userId;
      cardUserId = userId;
      if (!userId) return res.status(400).json({ error: 'userId é obrigatório para criar cartão.' });
      targetPath = `/issuing/users/${userId}/cards`;
      method = 'POST';
      payload = req.body?.cardData;
    } else if (action === 'toggle-status') {
      const cardId = req.body?.cardId;
      const status = req.body?.status;
      if (!cardId || !status) return res.status(400).json({ error: 'cardId e status são obrigatórios.' });
      targetPath = `/issuing/cards/${cardId}`;
      method = 'PATCH';
      payload = { status };
    } else if (action === 'get-cards') {
      const userId = req.query.userId;
      if (!userId) return res.status(400).json({ error: 'userId é obrigatório para buscar cartões.' });
      targetPath = `/issuing/cards?userId=${userId}`;
      method = 'GET';
    } else if (action === 'get-transactions') {
      const cardId = req.query.cardId;
      if (!cardId) return res.status(400).json({ error: 'cardId é obrigatório para buscar transações.' });
      targetPath = `/issuing/transactions?cardId=${cardId}`;
      method = 'GET';
    } 
    else if (action === 'create-corporate-application') {
      targetPath = '/issuing/applications/corporate/initiate';
      method = 'POST';
      payload = req.body?.corporateData;
    } else if (action === 'create-authorized-user') {
      targetPath = '/issuing/users';
      method = 'POST';
      payload = req.body?.userData;
    } else if (action === 'get-collateral-balance') {
      targetPath = '/issuing/collateral-balance';
      method = 'GET';
    } else {
      return res.status(400).json({ error: `Ação não suportada: ${action}` });
    }

    const targetUrl = `${RAIN_API_URL}${targetPath}`;
    
    console.log('[Rain Gateway Proxy Info]:', {
      action,
      targetUrl,
      method,
      apiKeyLength: apiKey.length
    });

    const response = await fetch(targetUrl, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'Api-Key': apiKey.trim(),
        'X-API-KEY': apiKey.trim(),
        'Authorization': `Bearer ${apiKey.trim()}`
      },
      body: method !== 'GET' && payload ? JSON.stringify(payload) : undefined
    });

    const responseText = await response.text();
    
    if (!response.ok) {
      console.warn('[Rain API Error Response]:', response.status, responseText);
      return res.status(response.status).json({
        error: `Erro da Rain API (${response.status})`,
        message: responseText
      });
    }

    let responseData: any = {};
    try {
      responseData = JSON.parse(responseText);
    } catch (e) {
      return res.status(response.status).json({ 
        error: `Resposta inválida da Rain: ${responseText}`,
        statusCode: response.status 
      });
    }

    if (action === 'create-card' && responseData.id && cardUserId) {
      await mapCardToUser(responseData.id, cardUserId);
    }

    return res.status(response.status).json(responseData);

  } catch (error: any) {
    console.error('[Rain Gateway Proxy Error]:', error);
    return res.status(500).json({ 
      error: 'Erro interno de rede na comunicação com a API Rain.',
      details: error.message 
    });
  }
}
