import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  getUserBalance,
  depositUserFunds,
  withdrawUserFunds,
  chargeUserFee,
  getLedgerAudit,
  mapCardToUser,
  getAllUsers,
  getUserTransactions,
  isSupabaseConfigured,
  createJournalEntry,
  resolveInternalUserId,
  syncRainUserAccounts,
  reconcileTransactionRpc,
  hasTransactionProcessed
} from './ledger-service.js';
import { deriveTronDepositAddress, checkTronUsdtDeposit, sendTronUsdt, isValidTronAddress, getTronBalance, getAdminTronKey } from './tron-service.js';
import { getSolPrice } from './price-service.js';

import { Connection, PublicKey, Keypair, Transaction } from '@solana/web3.js';
import { createTransferInstruction, getAssociatedTokenAddress, getAccount, createAssociatedTokenAccountInstruction } from '@solana/spl-token';
import crypto from 'crypto';

const RAIN_API_URL = process.env.RAIN_API_URL || '';
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://elibcknfuogqbiljpofx.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVsaWJja25mdW9ncWJpbGpwb2Z4Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc4MzQyMzY3NCwiZXhwIjoyMDk4OTk5Njc0fQ.z51IzJgwCBtQx3BH-j4nakTdnU0n8Exgb3en-kbKEIw';

// Solana USDT (USDt) mint address on mainnet
const SOLANA_USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';

function getSolanaConnection(): Connection {
  const rpc = process.env.VITE_SOLANA_RPC || process.env.SOLANA_RPC || 'https://api.mainnet-beta.solana.com';
  return new Connection(rpc, 'confirmed');
}

function getAdminKeypair(): Keypair | null {
  const keyStr = process.env.ADMIN_PRIVATE_KEY_SOLANA;
  if (!keyStr) return null;
  try {
    if (keyStr.startsWith('[')) {
      return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(keyStr)));
    }
    return Keypair.fromSecretKey(Uint8Array.from(keyStr.split(',').map(Number)));
  } catch {
    return null;
  }
}

async function resolveLedgerUserId(userId: string): Promise<string> {
  return await resolveInternalUserId(userId);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Enable CORS
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader('Access-Control-Allow-Headers', 'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  const apiKey = process.env.RAIN_API_KEY || '';
  const action = ((req.query.action as string) || req.body?.action) as string;

  const adminKey = getAdminKeypair();
  const TREASURY_SOLANA = adminKey 
    ? adminKey.publicKey.toBase58() 
    : (process.env.ADMIN_FEE_ADDRESS_SOLANA || process.env.VITE_ADMIN_FEE_ADDRESS_SOLANA || 'D27jXwYxpxw7vB2K8wZ6B87HhX6CgZdf111111111111');

  if (!action) {
    return res.status(400).json({ error: 'Parâmetro action é obrigatório.' });
  }

  // -----------------------------------------------------------------------
  // DIAGNOSTIC ACTIONS
  // -----------------------------------------------------------------------
  if (action === 'debug-env-addresses') {
    const adminKey = getAdminKeypair();
    let feePayerPublicKey = null;
    const feePayerKeyStr = process.env.VITE_SOLANA_FEE_PAYER_PRIVKEY;
    if (feePayerKeyStr) {
      try {
        let keypair;
        if (feePayerKeyStr.startsWith('[')) {
          keypair = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(feePayerKeyStr)));
        } else {
          keypair = Keypair.fromSecretKey(Uint8Array.from(feePayerKeyStr.split(',').map(Number)));
        }
        feePayerPublicKey = keypair.publicKey.toBase58();
      } catch (e: any) {
        feePayerPublicKey = `Error: ${e.message}`;
      }
    }

    const isSupabaseConfiguredVal = isSupabaseConfigured();
    let supabaseConnectionResult = 'Not Attempted';


    if (isSupabaseConfiguredVal) {
      try {
        const testRes = await fetch(`${SUPABASE_URL}/rest/v1/users?select=id&limit=1`, {
          headers: {
            'apikey': SUPABASE_KEY,
            'Authorization': `Bearer ${SUPABASE_KEY}`
          }
        });
        if (testRes.ok) {
          supabaseConnectionResult = 'Success (200 OK)';
        } else {
          supabaseConnectionResult = `Failed: ${testRes.status} ${testRes.statusText} - ${await testRes.text()}`;
        }
      } catch (e: any) {
        supabaseConnectionResult = `Error: ${e.message}`;
      }
    }

    return res.status(200).json({
      TREASURY_SOLANA,
      ADMIN_FEE_ADDRESS_SOLANA: process.env.ADMIN_FEE_ADDRESS_SOLANA || null,
      VITE_ADMIN_FEE_ADDRESS_SOLANA: process.env.VITE_ADMIN_FEE_ADDRESS_SOLANA || null,
      derivedAdminPublicKey: adminKey ? adminKey.publicKey.toBase58() : null,
      derivedFeePayerPublicKey: feePayerPublicKey,
      hasPrivateKey: !!process.env.ADMIN_PRIVATE_KEY_SOLANA,
      nodeEnv: process.env.NODE_ENV || null,
      isSupabaseConfigured: isSupabaseConfiguredVal,
      supabaseConnectionResult,
      resolvedSupabaseUrl: SUPABASE_URL,
      resolvedSupabaseKeyMasked: SUPABASE_KEY ? `${SUPABASE_KEY.slice(0, 15)}...${SUPABASE_KEY.slice(-6)}` : null
    });
  }

  // -----------------------------------------------------------------------
  // LEDGER ACTIONS (off-chain contábil)
  // -----------------------------------------------------------------------

  if (action === 'get-ledger-balance') {
    const userId = req.query.userId as string;
    if (!userId) return res.status(400).json({ error: 'userId é obrigatório.' });

    try {
      const resolvedUserId = await resolveLedgerUserId(userId);
      const balance = await getUserBalance(resolvedUserId);
      const transactions = await getUserTransactions(resolvedUserId);
      return res.status(200).json({ balance, transactions });
    } catch (err: any) {
      return res.status(500).json({ error: 'Erro ao ler dados contábeis.', message: err.message });
    }
  }

  // -----------------------------------------------------------------------
  // CHECK & AUTO-SWEEP: Solana-only deposit detection
  // -----------------------------------------------------------------------
  if (action === 'check-user-deposits') {
    const isGet = req.method === 'GET';
    const userId = isGet ? (req.query.userId as string) : req.body?.userId;
    let userAddress = isGet ? (req.query.userAddress as string) : req.body?.userAddress;

    if (userId && !userAddress) {
      // Deriva o endereço Solana deterministicamente do userId (email ou DID)
      const hashHex = crypto.createHash('sha256').update(userId).digest('hex');
      const seed = Uint8Array.from(Buffer.from(hashHex, 'hex'));
      const userKeypair = Keypair.fromSeed(seed);
      userAddress = userKeypair.publicKey.toBase58();
      console.log(`[Sweep API] Endereço Solana derivado para ${userId}: ${userAddress}`);
    }

    if (!userId || !userAddress) {
      return res.status(400).json({ error: 'userId é obrigatório.' });
    }

    try {
      // Real Solana balance check
      let amountReceived = 0;
      let txHash = '';

      const connection = getSolanaConnection();
      const userPublicKey = new PublicKey(userAddress);
      const feePayerKeypair = getAdminKeypair();

      if (userPublicKey.toBase58() === TREASURY_SOLANA || (feePayerKeypair && userPublicKey.equals(feePayerKeypair.publicKey))) {
        return res.status(200).json({
          success: true,
          amount: 0,
          swept: false,
          message: 'Este usuário é a própria carteira de Tesouraria. Sweep ignorado.'
        });
      }

      const mintPublicKey = new PublicKey(SOLANA_USDT_MINT);
      const userAta = await getAssociatedTokenAddress(mintPublicKey, userPublicKey, true);

      try {
        const accountInfo = await getAccount(connection, userAta);
        const rawBalance = Number(accountInfo.amount);
        amountReceived = rawBalance / 1_000_000; // 6 decimals
      } catch {
        amountReceived = 0;
      }

      if (amountReceived <= 0.01) {
        return res.status(200).json({ success: true, amount: 0, swept: false, message: 'Nenhum saldo USDT pendente encontrado no endereço Solana.' });
      }

      console.log(`[Solana Sweep] Detectado saldo de ${amountReceived} USDT em ${userAddress}. Executando sweep...`);

      // ── EXECUTA O SWEEP ON-CHAIN REAL ──
      try {
        // Deriva a chave do usuário deterministicamente
        const hashHex = crypto.createHash('sha256').update(userId).digest('hex');
        const seed = Uint8Array.from(Buffer.from(hashHex, 'hex'));
        const userKeypair = Keypair.fromSeed(seed);

        const treasuryPublicKey = new PublicKey(TREASURY_SOLANA);
        const treasuryAta = await getAssociatedTokenAddress(mintPublicKey, treasuryPublicKey, true);
        const tx = new Transaction();

        // Verifica se a ATA da Tesouraria existe, senão adiciona instrução de criação
        let treasuryAtaExists = true;
        try {
          await getAccount(connection, treasuryAta);
        } catch {
          treasuryAtaExists = false;
        }

        const feePayerKeypair = getAdminKeypair();

        if (!treasuryAtaExists) {
          tx.add(
            createAssociatedTokenAccountInstruction(
              feePayerKeypair ? feePayerKeypair.publicKey : userKeypair.publicKey,
              treasuryAta,
              treasuryPublicKey,
              mintPublicKey
            )
          );
        }

        // Transfere os tokens para a Tesouraria
        tx.add(
          createTransferInstruction(
            userAta,
            treasuryAta,
            userKeypair.publicKey,
            BigInt(Math.round(amountReceived * 1_000_000))
          )
        );

        if (feePayerKeypair) {
          tx.feePayer = feePayerKeypair.publicKey;
          const { blockhash } = await connection.getLatestBlockhash();
          tx.recentBlockhash = blockhash;
          tx.sign(userKeypair, feePayerKeypair);
          txHash = await connection.sendRawTransaction(tx.serialize());
        } else {
          txHash = await connection.sendTransaction(tx, [userKeypair]);
        }

        await connection.confirmTransaction(txHash, 'confirmed');
        console.log(`[Solana Sweep] Sweep concluído com sucesso. Tx: ${txHash}`);
      } catch (sweepErr: any) {
        console.error('[Solana Sweep Failure]:', sweepErr.message);
        return res.status(500).json({
          error: 'Falha ao varrer saldo on-chain (sweep). Operação cancelada.',
          details: sweepErr.message
        });
      }

      // Credita apenas se o sweep on-chain foi executado!
      const resolvedUserId = await resolveLedgerUserId(userId);
      const je = await depositUserFunds(resolvedUserId, amountReceived, txHash);
      const balance = await getUserBalance(resolvedUserId);

      // Notificação transacional no Telegram
      import('./telegram-notifier.js').then(m => m.notifyDepositReceived(userId, amountReceived, txHash)).catch(() => {});

      return res.status(200).json({ success: true, swept: true, simulated: false, amount: amountReceived, balance, journalEntry: je, txHash });

    } catch (err: any) {
      console.error('[check-user-deposits error]:', err);
      return res.status(500).json({ error: 'Erro ao verificar depósito Solana.', details: err.message });
    }
  }

  // -----------------------------------------------------------------------
  // CHECK & AUTO-CREDIT: TRON TRC-20 USDT deposit detection
  // -----------------------------------------------------------------------
  if (action === 'check-user-deposits-tron') {
    const isGet = req.method === 'GET';
    const userId = isGet ? (req.query.userId as string) : req.body?.userId;
    let tronAddress = isGet ? (req.query.tronAddress as string) : req.body?.tronAddress;

    if (userId && !tronAddress) {
      const derived = deriveTronDepositAddress(userId);
      tronAddress = derived.address;
      console.log(`[Tron Deposit API] Endereço TRON derivado para ${userId}: ${tronAddress}`);
    }

    if (!userId || !tronAddress) {
      return res.status(400).json({ error: 'userId é obrigatório.' });
    }

    try {
      const txs = await checkTronUsdtDeposit(tronAddress);
      if (!txs || txs.length === 0) {
        return res.status(200).json({
          success: true,
          swept: false,
          amount: 0,
          tronAddress,
          message: 'Nenhum depósito USDT pendente encontrado na rede TRON.'
        });
      }

      const resolvedUserId = await resolveLedgerUserId(userId);
      let creditedAmount = 0;
      let lastTxHash = '';

      for (const tx of txs) {
        // Idempotency: verifica se esta transação on-chain já foi creditada no ledger
        const alreadyProcessed = await hasTransactionProcessed(tx.txId);
        if (alreadyProcessed) {
          continue;
        }

        console.log(`[Tron Deposit API] Novo depósito TRC-20 detectado para ${userId} (${resolvedUserId}): ${tx.amount} USDT (Tx: ${tx.txId})`);

        // Credita os fundos no ledger contábil
        await depositUserFunds(resolvedUserId, tx.amount, tx.txId);
        creditedAmount += tx.amount;
        lastTxHash = tx.txId;

        // Dispara notificação no Telegram
        import('./telegram-notifier.js')
          .then(m => m.notifyDepositReceived(userId, tx.amount, tx.txId, 'TRON (TRC-20)'))
          .catch(() => {});
      }

      if (creditedAmount > 0) {
        const balance = await getUserBalance(resolvedUserId);
        return res.status(200).json({
          success: true,
          swept: true,
          simulated: false,
          amount: creditedAmount,
          balance,
          txHash: lastTxHash,
          tronAddress
        });
      }

      return res.status(200).json({
        success: true,
        swept: false,
        amount: 0,
        tronAddress,
        message: 'Todas as transações TRON detectadas já foram creditadas anteriormente.'
      });
    } catch (err: any) {
      console.error('[check-user-deposits-tron error]:', err);
      return res.status(500).json({ error: 'Erro ao verificar depósito TRON.', details: err.message });
    }
  }

  // -----------------------------------------------------------------------
  // GET USER TRON ADDRESS: Derives deterministic TRON deposit address
  // -----------------------------------------------------------------------
  if (action === 'get-user-tron-address') {
    const isGet = req.method === 'GET';
    const userId = isGet ? (req.query.userId as string) : req.body?.userId;
    if (!userId) return res.status(400).json({ error: 'userId é obrigatório.' });
    const { address } = deriveTronDepositAddress(userId);
    return res.status(200).json({ success: true, tronAddress: address });
  }

  // -----------------------------------------------------------------------
  // ADMIN FORCE SWEEP: Move USDT from any source wallet → Treasury
  // Bypasses the self-treasury guard. Admin-only operation.
  // -----------------------------------------------------------------------
  if (action === 'admin-force-sweep') {
    const sourceWallet = req.body?.sourceWallet as string;   // Solana address to drain
    const creditUserId = req.body?.creditUserId as string;   // Ledger user to credit (optional)
    const amountOverride = req.body?.amount ? parseFloat(req.body.amount) : undefined;

    if (!sourceWallet) {
      return res.status(400).json({ error: 'sourceWallet é obrigatório.' });
    }

    const feePayerKeypair = getAdminKeypair();
    if (!feePayerKeypair) {
      return res.status(500).json({ error: 'ADMIN_PRIVATE_KEY_SOLANA não configurada no servidor. Não é possível executar sweep.' });
    }

    try {
      const connection = getSolanaConnection();
      const mintPublicKey = new PublicKey(SOLANA_USDT_MINT);
      const sourcePublicKey = new PublicKey(sourceWallet);
      const treasuryPublicKey = new PublicKey(TREASURY_SOLANA);

      const sourceAta = await getAssociatedTokenAddress(mintPublicKey, sourcePublicKey, true);
      const treasuryAta = await getAssociatedTokenAddress(mintPublicKey, treasuryPublicKey, true);

      // Check source balance
      let sourceOnChainAmount = 0;
      try {
        const sourceAtaInfo = await getAccount(connection, sourceAta);
        sourceOnChainAmount = Number(sourceAtaInfo.amount) / 1_000_000;
        console.log(`[AdminForceSweep] Saldo on-chain de ${sourceWallet}: ${sourceOnChainAmount} USDT`);
      } catch {
        return res.status(404).json({
          error: 'Conta de token USDT não encontrada para o endereço de origem.',
          sourceWallet,
          hint: 'A ATA (Associated Token Account) de USDT para este endereço não existe na Solana. Verifique se o endereço correto foi informado.'
        });
      }

      const sweepAmount = amountOverride && amountOverride < sourceOnChainAmount ? amountOverride : sourceOnChainAmount;
      if (sweepAmount <= 0) {
        return res.status(400).json({ error: 'Saldo on-chain zero ou insuficiente para sweep.', sourceOnChainAmount });
      }

      // Ensure treasury ATA exists
      const tx = new Transaction();
      let treasuryAtaExists = true;
      try {
        await getAccount(connection, treasuryAta);
      } catch {
        treasuryAtaExists = false;
      }

      if (!treasuryAtaExists) {
        tx.add(createAssociatedTokenAccountInstruction(
          feePayerKeypair.publicKey,
          treasuryAta,
          treasuryPublicKey,
          mintPublicKey
        ));
        console.log('[AdminForceSweep] ATA da Tesouraria não existia — será criada nesta transação.');
      }

      // The source must sign the transfer — derive its keypair from email/did if possible
      // For a true admin-force-sweep we need the source key. 
      // Since ALL deposit wallets in this system are derived deterministically from userId/email,
      // we try to find the userId that maps to this sourceWallet and derive its keypair.
      // Admin is fee payer. Source keypair signs the transfer.
      
      // Try to find which user maps to this wallet

      let sourceKeypair: typeof feePayerKeypair | null = null;

      // Fetch all users and try to match by derived address
      try {
        const usersRes = await fetch(`${SUPABASE_URL}/rest/v1/users?select=id,email`, {
          headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }
        });
        if (usersRes.ok) {
          const users = await usersRes.json();
          for (const u of users) {
            for (const identifier of [u.id, u.email].filter(Boolean)) {
              const hashHex = crypto.createHash('sha256').update(identifier).digest('hex');
              const seed = Uint8Array.from(Buffer.from(hashHex, 'hex'));
              const candidate = Keypair.fromSeed(seed);
              if (candidate.publicKey.toBase58() === sourceWallet) {
                sourceKeypair = candidate;
                console.log(`[AdminForceSweep] Chave derivada encontrada para ${identifier}`);
                break;
              }
            }
            if (sourceKeypair) break;
          }
        }
      } catch (e: any) {
        console.warn('[AdminForceSweep] Não foi possível buscar usuários para derivar chave:', e.message);
      }

      if (!sourceKeypair) {
        // Last attempt: try the sourceWallet as if it were a direct raw identifier hash
        return res.status(422).json({
          error: 'Não foi possível derivar a chave privada para o endereço de origem.',
          sourceWallet,
          hint: 'Nenhum usuário cadastrado no sistema tem carteira derivada correspondente a este endereço. Para mover fundos de uma carteira externa, utilize a função de saque diretamente da blockchain (carteira externa).'
        });
      }

      tx.add(createTransferInstruction(
        sourceAta,
        treasuryAta,
        sourceKeypair.publicKey,
        BigInt(Math.round(sweepAmount * 1_000_000))
      ));

      tx.feePayer = feePayerKeypair.publicKey;
      const { blockhash } = await connection.getLatestBlockhash();
      tx.recentBlockhash = blockhash;

      // Both source (token authority) and fee payer sign
      tx.sign(sourceKeypair, feePayerKeypair);
      const txHash = await connection.sendRawTransaction(tx.serialize());
      await connection.confirmTransaction(txHash, 'confirmed');

      console.log(`[AdminForceSweep] Sweep concluído: ${sweepAmount} USDT de ${sourceWallet} → Tesouraria. Tx: ${txHash}`);

      // Credit the ledger if userId provided
      let journalEntry = null;
      let newBalance = null;
      if (creditUserId) {
        const resolvedId = await resolveLedgerUserId(creditUserId);
        journalEntry = await depositUserFunds(resolvedId, sweepAmount, txHash);
        newBalance = await getUserBalance(resolvedId);
      }

      return res.status(200).json({
        success: true,
        swept: true,
        amount: sweepAmount,
        sourceWallet,
        treasuryWallet: TREASURY_SOLANA,
        txHash,
        journalEntry,
        newBalance
      });

    } catch (err: any) {
      console.error('[AdminForceSweep error]:', err);
      return res.status(500).json({ error: 'Falha no sweep administrativo.', details: err.message });
    }
  }

  // -----------------------------------------------------------------------
  // ADMIN ADJUST BALANCE: Credit or debit a user account via Double-Entry Ledger
  // -----------------------------------------------------------------------
  if (action === 'admin-adjust-balance') {
    const userId = req.body?.userId as string;
    const amount = parseFloat(req.body?.amount || 0);
    const type = req.body?.type as 'credit' | 'debit';
    const reason = req.body?.reason as string || 'Ajuste Manual Administrativo';

    if (!userId || !amount || amount <= 0 || !['credit', 'debit'].includes(type)) {
      return res.status(400).json({ error: 'userId, amount (> 0) e type (credit|debit) são obrigatórios.' });
    }

    try {
      let journalEntry;
      if (type === 'credit') {
        journalEntry = await depositUserFunds(userId, amount, reason);
      } else {
        journalEntry = await createJournalEntry(`Ajuste Manual de Débito - Usuário ${userId} (${reason})`, [
          { accountId: `user_${userId}`, book: 'due', amount: amount },
          { accountId: 'treasury', book: 'treasury_cash', amount: -amount }
        ]);
      }
      const newBalance = await getUserBalance(userId);
      return res.status(200).json({
        success: true,
        message: `Saldo ${type === 'credit' ? 'creditado' : 'debitado'} com sucesso (${amount.toFixed(2)} USDT).`,
        journalEntry,
        newBalance
      });
    } catch (err: any) {
      console.error('[AdminAdjustBalance error]:', err);
      return res.status(500).json({ error: 'Falha ao ajustar saldo.', details: err.message });
    }
  }

  if (action === 'withdraw') {
    const userId = req.body?.userId;
    const recipientAddress = req.body?.recipientAddress?.trim();
    const amount = parseFloat(req.body?.amount || 0);
    const requestedNetwork = (req.body?.network as string)?.toLowerCase();
    const network = requestedNetwork === 'tron' || (recipientAddress && recipientAddress.startsWith('T') && recipientAddress.length === 34)
      ? 'tron'
      : 'solana';

    if (!userId || !recipientAddress || amount <= 0) {
      return res.status(400).json({ error: 'userId, recipientAddress e amount são obrigatórios.' });
    }

    const fee = amount * 0.01;
    const totalRequired = amount + fee;

    try {
      const resolvedUserId = await resolveLedgerUserId(userId);
      const userBalance = await getUserBalance(resolvedUserId);
      if (userBalance.available < totalRequired) {
        return res.status(400).json({
          error: 'Saldo insuficiente.',
          message: `Você precisa de ${totalRequired.toFixed(2)} USDT (valor + 1% de taxa). Saldo disponível: ${userBalance.available.toFixed(2)} USDT.`
        });
      }

      let txHash = '';
      let simulated = false;

      if (network === 'tron') {
        if (!isValidTronAddress(recipientAddress)) {
          return res.status(400).json({
            error: 'Endereço TRON inválido.',
            message: 'O endereço deve ser uma carteira TRON válida (inicia com T e possui 34 caracteres).'
          });
        }

        const tronResult = await sendTronUsdt({
          toAddress: recipientAddress,
          amount
        });

        if (!tronResult.success) {
          const isInsufficient = tronResult.error?.includes('insuficiente');
          return res.status(isInsufficient ? 402 : 500).json({
            error: isInsufficient ? 'Saldo insuficiente na Tesouraria TRON on-chain.' : 'Falha ao processar saque TRON.',
            message: tronResult.error || 'Não foi possível completar o envio na rede TRON.',
            details: tronResult.error,
            userLedgerBalance: userBalance.available
          });
        }

        txHash = tronResult.txHash;
        simulated = !!tronResult.simulated;
      } else {
        // Solana on-chain transfer
        const keypair = getAdminKeypair();

        if (!keypair) {
          simulated = true;
          txHash = `mock_sol_withdraw_${Math.random().toString(36).substring(2, 10)}`;
          console.warn('[Withdraw] ADMIN_PRIVATE_KEY_SOLANA não configurada. Saque simulado.');
        } else {
          const connection = getSolanaConnection();
          const mintPublicKey = new PublicKey(SOLANA_USDT_MINT);
          const fromAta = await getAssociatedTokenAddress(mintPublicKey, keypair.publicKey);

          let treasuryOnChainBalance = 0;
          let fromAtaExists = true;
          try {
            const fromAtaInfo = await getAccount(connection, fromAta);
            treasuryOnChainBalance = Number(fromAtaInfo.amount) / 1_000_000;
            console.log(`[Withdraw] Saldo on-chain da Tesouraria Solana: ${treasuryOnChainBalance} USDT`);
          } catch {
            fromAtaExists = false;
            treasuryOnChainBalance = 0;
            console.warn('[Withdraw] ATA da Tesouraria Solana não inicializada on-chain.');
          }

          if (!fromAtaExists || treasuryOnChainBalance < amount) {
            return res.status(402).json({
              error: 'Saldo insuficiente na Tesouraria on-chain.',
              message: `A Tesouraria possui ${treasuryOnChainBalance.toFixed(6)} USDT on-chain na Solana, mas o saque requer ${amount.toFixed(6)} USDT. Aguarde o próximo sweep de depósitos para recarregar a Tesouraria e tente novamente.`,
              treasuryOnChainBalance,
              required: amount,
              userLedgerBalance: userBalance.available
            });
          }

          try {
            const toPublicKey = new PublicKey(recipientAddress);
            const toAta = await getAssociatedTokenAddress(mintPublicKey, toPublicKey, true);
            const tx = new Transaction();

            let toAtaExists = true;
            try {
              await getAccount(connection, toAta);
            } catch {
              toAtaExists = false;
            }

            if (!toAtaExists) {
              tx.add(createAssociatedTokenAccountInstruction(
                keypair.publicKey, toAta, toPublicKey, mintPublicKey
              ));
            }

            tx.add(createTransferInstruction(
              fromAta, toAta, keypair.publicKey,
              BigInt(Math.round(amount * 1_000_000))
            ));

            const { blockhash } = await connection.getLatestBlockhash();
            tx.recentBlockhash = blockhash;
            tx.feePayer = keypair.publicKey;

            txHash = await connection.sendTransaction(tx, [keypair]);
            await connection.confirmTransaction(txHash, 'confirmed');
            console.log(`[Withdraw] Tx Solana confirmada on-chain: ${txHash}`);
          } catch (blockchainErr: any) {
            console.error('[Withdraw Blockchain Error]:', blockchainErr.message);
            return res.status(500).json({
              error: 'Falha ao enviar transação on-chain na Solana.',
              details: blockchainErr.message,
              hint: 'Verifique se a Tesouraria tem SOL suficiente para pagar taxas de rede.'
            });
          }
        }
      }

      const je = await withdrawUserFunds(resolvedUserId, amount, fee, txHash);
      const balance = await getUserBalance(resolvedUserId);

      // Dispara notificação transacional no Telegram
      import('./telegram-notifier.js')
        .then(m => m.notifyWithdrawal(userId, amount, txHash, network === 'tron' ? 'TRON (TRC-20)' : 'Solana (SPL)'))
        .catch(() => {});

      return res.status(200).json({
        success: true,
        balance,
        txHash,
        fee,
        simulated,
        network,
        journalEntry: je
      });

    } catch (err: any) {
      console.error('[withdraw error]:', err);
      return res.status(500).json({ error: 'Falha ao processar saque USDT.', details: err.message });
    }
  }

  // -----------------------------------------------------------------------
  // MISC LEDGER ACTIONS
  // -----------------------------------------------------------------------

  if (action === 'clear-ledger-duplicates') {


    const headers = {
      'Content-Type': 'application/json',
      'apikey': SUPABASE_KEY,
      'Authorization': `Bearer ${SUPABASE_KEY}`
    };

    try {
      const searchRes = await fetch(
        `${SUPABASE_URL}/rest/v1/journal_entries?select=id,description,timestamp,external_tx_id&order=timestamp.desc`,
        { headers }
      );
      
      if (!searchRes.ok) throw new Error(await searchRes.text());
      const entries = await searchRes.json();
      const toDelete: string[] = [];
      const userDeposits: { [userId: string]: { timestamp: number; description: string }[] } = {};

      for (const je of entries) {
        if (je.description.includes('Depósito USDT recebido')) {
          const match = je.description.match(/Usuário\s+(.+)$/);
          const userId = match ? match[1].trim() : 'unknown';
          const timeMs = new Date(je.timestamp).getTime();

          if (!userDeposits[userId]) {
            userDeposits[userId] = [];
          }

          const isDuplicate = userDeposits[userId].some(prev => {
            const diffMin = Math.abs(prev.timestamp - timeMs) / (1000 * 60);
            return diffMin < 15;
          });

          if (isDuplicate) {
            toDelete.push(je.id);
          } else {
            userDeposits[userId].push({ timestamp: timeMs, description: je.description });
          }
        }
      }

      const deleted: string[] = [];
      for (const id of toDelete) {
        const delRes = await fetch(
          `${SUPABASE_URL}/rest/v1/journal_entries?id=eq.${id}`,
          { method: 'DELETE', headers }
        );
        if (delRes.ok) deleted.push(id);
      }

      return res.status(200).json({
        success: true,
        message: `Deduplicação contábil concluída. Removidos ${deleted.length} lançamentos duplicados do livro contábil.`,
        countDeleted: deleted.length,
        deletedIds: deleted
      });
    } catch (e: any) {
      return res.status(500).json({ error: 'Erro ao processar deduplicação.', details: e.message });
    }
  }

  if (action === 'get-solana-balance') {
    const address = req.query.address as string;
    if (!address) return res.status(400).json({ error: 'address é obrigatório.' });
    try {
      const connection = getSolanaConnection();
      const pubKey = new PublicKey(address);
      const lamports = await connection.getBalance(pubKey);
      const solBalance = lamports / 1e9;
      
      let usdtSolBalance = 0;
      try {
        const mintPubKey = new PublicKey(SOLANA_USDT_MINT);
        const ata = await getAssociatedTokenAddress(mintPubKey, pubKey, true);
        const balanceResponse = await connection.getTokenAccountBalance(ata);
        usdtSolBalance = balanceResponse.value.uiAmount ?? 0;
      } catch (e) {
        usdtSolBalance = 0;
      }
      
      return res.status(200).json({ sol: solBalance, usdt: usdtSolBalance });
    } catch (err: any) {
      return res.status(500).json({ error: 'Erro ao buscar saldo on-chain.', details: err.message });
    }
  }


  if (action === 'get-users') {
    try {
      const users = await getAllUsers();
      return res.status(200).json({ users });
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao buscar usuários.', message: err.message });
    }
  }

  if (action === 'get-ledger-audit') {
    try {
      const db = await getLedgerAudit();
      return res.status(200).json(db);
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao ler auditoria.', message: err.message });
    }
  }

  if (action === 'get-admin-tron-treasury') {
    try {
      const treasury = getAdminTronKey();
      return res.status(200).json({
        address: treasury.address,
        privateKeyHex: treasury.privateKeyHex
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao obter tesouraria TRON.', message: err.message });
    }
  }

  if (action === 'get-tron-balance') {
    const address = (req.query.address as string) || (req.body?.address as string);
    if (!address) return res.status(400).json({ error: 'address é obrigatório.' });
    try {
      const bal = await getTronBalance(address);
      return res.status(200).json(bal);
    } catch (err: any) {
      return res.status(500).json({ error: 'Erro ao buscar saldo TRON.', details: err.message });
    }
  }

  if (action === 'get-sol-price') {
    try {
      const quote = await getSolPrice();
      if (!quote) {
        return res.status(503).json({
          error: 'Cotação de mercado SOL/USDT temporariamente indisponível.',
          price: null,
          isFresh: false
        });
      }
      return res.status(200).json(quote);
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao consultar cotação SOL/USDT.', details: err.message });
    }
  }

  // -----------------------------------------------------------------------
  // RAIN API PROXY
  // -----------------------------------------------------------------------

  if (!apiKey) {
    return res.status(401).json({
      error: 'Licença empresarial pendente.',
      message: 'A chave RAIN_API_KEY não está configurada nas variáveis de ambiente.'
    });
  }

  try {
    let targetPath = '';
    let method = 'POST';
    let payload: any = null;
    let cardUserId = '';

    if (action === 'onboard-user') {
      const uid = req.body?.userId;
      if (uid) {
        // Prevent duplicate user creation in Rain if already onboarded
        try {
          const userCheck = await fetch(
            `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(uid)}&select=rain_user_id,kyc_status`,
            { headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` } }
          );
          if (userCheck.ok) {
            const rows = await userCheck.json();
            if (rows.length > 0 && rows[0].rain_user_id) {
              const existingId = rows[0].rain_user_id;
              console.log(`[Rain Gateway] Usuário ${uid} já possui rain_user_id: ${existingId}. Reutilizando.`);
              return res.status(200).json({
                id: existingId,
                rainUserId: existingId,
                status: rows[0].kyc_status || 'pending',
                applicationStatus: rows[0].kyc_status || 'pending',
                existing: true
              });
            }
          }
        } catch (e: any) {
          console.warn('[Rain Gateway] Erro ao verificar duplicidade:', e.message);
        }
      }

      targetPath = '/issuing/applications/user';
      const b = req.body || {};
      const rawUser = b.userData || b;
      const firstName = rawUser.firstName || b.firstName;
      const lastName = rawUser.lastName || b.lastName;
      const email = rawUser.email || b.email;
      if (!email || !firstName || !lastName) {
        return res.status(400).json({ error: 'Dados incompletos: nome, sobrenome e e-mail são obrigatórios.' });
      }
      if (email.toLowerCase().endsWith('@korepay.com') || email.toLowerCase().startsWith('didprivy')) {
        return res.status(400).json({ error: 'Por favor, informe seu e-mail pessoal real. Não é permitido utilizar e-mails temporários do sistema.' });
      }
      const isSandbox = RAIN_API_URL.includes('-dev') || RAIN_API_URL.includes('sandbox');
      const rawIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket.remoteAddress || '203.0.113.10';
      const ipAddress = (!rawIp || rawIp.includes('127.0.0.1') || rawIp === '::1') ? '203.0.113.10' : rawIp;

      payload = {
        firstName,
        lastName: isSandbox ? 'Approved' : lastName,
        email,
        birthDate: rawUser.birthDate || '1995-01-01',
        phoneCountryCode: rawUser.phoneCountryCode || '55',
        phoneNumber: (rawUser.phoneNumber || '11999999999').replace(/\D/g, '') || '11999999999',
        solanaAddress: rawUser.solanaAddress || undefined,
        isTermsOfServiceAccepted: true,
        ipAddress,
        occupation: 'STUDENT',
        annualSalary: rawUser.annualSalary || '100000',
        accountPurpose: rawUser.accountPurpose || 'Personal Spending',
        expectedMonthlyVolume: rawUser.expectedMonthlyVolume || '10000',
        nationalId: (rawUser.nationalId || '11122233344').replace(/\D/g, '') || '11122233344',
        countryOfIssue: rawUser.countryOfIssue || 'BRA',
        address: {
          line1: rawUser.address?.line1 || rawUser.address?.street || 'Av. Paulista, 1000',
          city: rawUser.address?.city || 'São Paulo',
          state: rawUser.address?.state || 'SP',
          postalCode: (rawUser.address?.postalCode || '01310100').replace(/\D/g, '') || '01310100',
          countryCode: rawUser.address?.countryCode || 'BRA'
        }
      };
    } else if (action === 'check-application') {
      const uid = req.query.userId;
      if (!uid) return res.status(400).json({ error: 'userId é obrigatório.' });
      targetPath = `/issuing/applications/user/${uid}`;
      method = 'GET';
    } else if (action === 'approve-application') {
      const uid = req.body?.userId;
      if (!uid) return res.status(400).json({ error: 'userId é obrigatório.' });
      await fetch(`${SUPABASE_URL}/rest/v1/users?or=(id.eq.${encodeURIComponent(uid)},rain_user_id.eq.${encodeURIComponent(uid)},email.eq.${encodeURIComponent(uid)})`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'apikey': SUPABASE_KEY,
          'Authorization': `Bearer ${SUPABASE_KEY}`
        },
        body: JSON.stringify({ kyc_status: 'APPROVED' })
      }).catch(() => {});
      return res.status(200).json({ success: true, status: 'approved', applicationStatus: 'approved' });
    } else if (action === 'get-user-by-email') {
      const email = req.query.email;
      if (!email) return res.status(400).json({ error: 'email é obrigatório.' });
      targetPath = `/issuing/users?email=${encodeURIComponent(email as string)}`;
      method = 'GET';
    } else if (action === 'update-rain-user') {
      const uid = req.body?.userId || (req.query.userId as string);
      if (!uid) return res.status(400).json({ error: 'userId é obrigatório.' });
      targetPath = `/issuing/users/${uid}`;
      method = 'PATCH';
      const b = req.body?.userData || req.body?.data || req.body || {};
      payload = { ...b };
      delete payload.action;
      delete payload.userId;
    } else if (action === 'create-card') {
      const uid = req.body?.userId;
      cardUserId = uid;
      if (!uid) return res.status(400).json({ error: 'userId é obrigatório.' });
      targetPath = `/issuing/users/${uid}/cards`;
      
      const rawCard = req.body?.cardData || {};
      const cardData: any = {
        type: rawCard.type || 'virtual',
        limit: rawCard.limit || {
          amount: 250000,
          frequency: 'per30DayPeriod'
        }
      };
      
      // Rain production uses default program art and scheme. Passing unmapped/dummy productId/virtualCardArt causes 500.
      if (rawCard.configuration && typeof rawCard.configuration === 'object') {
        const conf = { ...rawCard.configuration };
        delete conf.productId;
        delete conf.virtualCardArt;
        if (Object.keys(conf).length > 0) {
          cardData.configuration = conf;
        }
      }
      payload = cardData;
    } else if (action === 'toggle-status') {
      const cardId = req.body?.cardId;
      const status = req.body?.status;
      if (!cardId || !status) return res.status(400).json({ error: 'cardId e status são obrigatórios.' });
      targetPath = `/issuing/cards/${cardId}`;
      method = 'PATCH';
      payload = { status };
    } else if (action === 'change-pin') {
      const cardId = req.body?.cardId;
      const pin = req.body?.pin;
      if (!cardId || !pin) return res.status(400).json({ error: 'cardId e pin são obrigatórios.' });

      const isSandbox = RAIN_API_URL.includes('-dev') || RAIN_API_URL.includes('sandbox');
      if (isSandbox) {
        console.log(`[Rain Gateway] Alterando PIN para o cartão ${cardId} no Sandbox: ${pin}`);
        return res.status(200).json({ success: true, message: 'PIN alterado com sucesso (simulado em Sandbox).' });
      }

      targetPath = `/issuing/cards/${cardId}/pin`;
      method = 'PUT';
      payload = { encryptedPin: { iv: 'PRODUCTION_IV_REQUIRED', data: 'PRODUCTION_DATA_REQUIRED' } };
    } else if (action === 'get-cards') {
      const uid = req.query.userId;
      if (!uid) return res.status(400).json({ error: 'userId é obrigatório.' });
      targetPath = `/issuing/cards?userId=${uid}`;
      method = 'GET';
    } else if (action === 'get-transactions') {
      const cardId = req.query.cardId;
      if (!cardId) return res.status(400).json({ error: 'cardId é obrigatório.' });
      targetPath = `/issuing/transactions?cardId=${cardId}`;
      method = 'GET';
    } else if (action === 'reverse-hold') {
      const txId = (req.query.txId || req.body?.txId) as string;
      const merchantName = (req.query.merchantName || req.body?.merchantName || 'Estabelecimento Visa') as string;
      if (!txId) return res.status(400).json({ error: 'txId é obrigatório.' });
      try {
        const result = await reconcileTransactionRpc({
          action: 'REVERSAL',
          authId: txId,
          clearingId: `rev_${txId}`,
          finalAmount: 0,
          merchantName
        });
        return res.status(200).json({ success: true, result });
      } catch (err: any) {
        return res.status(500).json({ error: err.message });
      }
    } else if (action === 'create-corporate-application') {
      targetPath = '/issuing/applications/corporate/initiate';
      payload = req.body?.corporateData;
    } else if (action === 'create-authorized-user') {
      targetPath = '/issuing/users';
      payload = req.body?.userData;
    } else if (action === 'get-collateral-balance') {
      targetPath = '/issuing/collateral-balance';
      method = 'GET';
    } else if (action === 'link-rain-user') {
      const { email, rainUserId } = req.body || {};
      if (!email || !rainUserId) return res.status(400).json({ error: 'email e rainUserId são obrigatórios.' });



      const updateRes = await fetch(`${SUPABASE_URL}/rest/v1/users?or=(id.eq.${encodeURIComponent(email)},email.eq.${encodeURIComponent(email)})`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'apikey': SUPABASE_KEY,
          'Authorization': `Bearer ${SUPABASE_KEY}`
        },
        body: JSON.stringify({ rain_user_id: rainUserId, kyc_status: 'APPROVED' })
      });
      if (updateRes.ok) {
        return res.status(200).json({ success: true });
      } else {
        return res.status(updateRes.status).json({ error: await updateRes.text() });
      }
    } else if (action === 'update-user-kyc') {
      const { identifier, kycStatus } = req.body || {};
      if (!identifier) return res.status(400).json({ error: 'identifier é obrigatório.' });
      const updateRes = await fetch(`${SUPABASE_URL}/rest/v1/users?or=(id.eq.${encodeURIComponent(identifier)},email.eq.${encodeURIComponent(identifier)})`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'apikey': SUPABASE_KEY,
          'Authorization': `Bearer ${SUPABASE_KEY}`
        },
        body: JSON.stringify({ kyc_status: kycStatus || 'APPROVED' })
      });
      return res.status(updateRes.ok ? 200 : updateRes.status).json({ success: updateRes.ok });
    } else if (action === 'get-card-secrets') {
      const cardId = req.query.cardId || req.body?.cardId;
      if (!cardId) return res.status(400).json({ error: 'cardId é obrigatório.' });

      const isDev = RAIN_API_URL.includes('-dev') || RAIN_API_URL.includes('sandbox');
      const devPem = `-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA4LPy3Nlj7AiPUmCxQ2rG\nVb2PEr36xTz7Zqnoav9e6fWJzR+IPUpQqTerrrfQaNg6xAXhvNVuTbZfRHV0LDtX\ncpco43nhupBMPzWbjIP2C0QlOXxD1NT9p0vuRBPLnT8z3JHnL7fWqx0dx3v6BeFq\nhMo235xR68qLDDjFXIV0FOmI6x1SJS76MwwlAqRHsxSEWJix4WxuK4Z/RrqIuX5J\nO1yRInG4ENBtFbUmc3CO6fVVUpuuSCMwFmFrxQKFcOdWIc2pzN8NDhvlbGRXg2N9\nvX8g1OQt4F6WxX39C917niCksen2lqTWoaR6qoW3JxehivLsnWgfM3vWOrUTaH2L\nOQIDAQAB\n-----END PUBLIC KEY-----`;
      const prodPem = `-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAowLTDgfW/U8+2dy6Uu8L\nhOnfjaW6YVriYqkmtZMoI86h1xonzf5cJ4BO9ejrdl2kTDtOFiNj7JcMWc35o5x+\nzooA6AmRArl0HQV+Ir7wd5vF91107jKq2f1XB3HQA80UW61VWe1fhpSJwu1ye5k5\n6Eqrgmg1R3ypmXuMVm5897z+w/zCQZ2IOqb3cVbrRdcte6028eUjVGrSVD/ooShg\nHh7BZ6p0GSzbJ2KbxOM4UfcAo3XCz0/VTnerbPdmHkaGVIElFOnxGXM8wEWueRQQ\nDmdHnDe/o/kuyO5uSUc8fvso2V6iZC9b5PGADU4bbTtuVuUulLky3RwaACWA6q4Q\ncwIDAQAB\n-----END PUBLIC KEY-----`;

      const pem = isDev ? devPem : prodPem;

      // 1. Generate ephemeral session secret (32-character hex) and base64 format required by Rain
      const secretKeyHex = crypto.randomUUID().replace(/-/g, '');
      const hbytes = Buffer.from(secretKeyHex, 'hex');
      const secretKeyBase64 = hbytes.toString('base64');

      // 2. Encrypt with Rain RSA Public Key (RSA-OAEP with SHA-512)
      const encryptedSessionId = crypto.publicEncrypt(
        {
          key: pem,
          padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
          oaepHash: 'sha512'
        },
        Buffer.from(secretKeyBase64, 'utf8')
      ).toString('base64');

      // 3. Request secrets from Rain
      const secretsRes = await fetch(`${RAIN_API_URL}/issuing/cards/${cardId}/secrets`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Api-Key': apiKey.trim(),
          'X-API-KEY': apiKey.trim(),
          'Authorization': `Bearer ${apiKey.trim()}`,
          'SessionId': encryptedSessionId,
          'sessionid': encryptedSessionId
        }
      });

      if (!secretsRes.ok) {
        const errText = await secretsRes.text();
        return res.status(secretsRes.status).json({ error: 'Erro ao consultar secrets na Rain', details: errText });
      }

      const secretsData = await secretsRes.json();

      // 4. Decrypt PAN and CVC using AES-128-GCM
      const decryptField = (encData: string, encIv: string) => {
        const iv = Buffer.from(encIv, 'base64');
        const ciphertext = Buffer.from(encData, 'base64');
        const tag = ciphertext.subarray(ciphertext.length - 16);
        const dataWithoutTag = ciphertext.subarray(0, ciphertext.length - 16);
        const decipher = crypto.createDecipheriv('aes-128-gcm', hbytes, iv);
        decipher.setAuthTag(tag);
        let dec = decipher.update(dataWithoutTag, undefined, 'utf8');
        dec += decipher.final('utf8');
        return dec;
      };

      const pan = decryptField(secretsData.encryptedPan.data, secretsData.encryptedPan.iv);
      const cvc = decryptField(secretsData.encryptedCvc.data, secretsData.encryptedCvc.iv);

      return res.status(200).json({
        success: true,
        pan,
        cvc
      });
    } else {
      return res.status(400).json({ error: `Ação não suportada: ${action}` });
    }

    const incomingSessionId = (req.headers['sessionid'] as string) || (req.query.sessionId as string) || '';
    const reqHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      'Api-Key': apiKey.trim(),
      'X-API-KEY': apiKey.trim(),
      'Authorization': `Bearer ${apiKey.trim()}`
    };
    if (incomingSessionId) {
      reqHeaders['sessionid'] = incomingSessionId;
      reqHeaders['SessionId'] = incomingSessionId;
    }

    const response = await fetch(`${RAIN_API_URL}${targetPath}`, {
      method,
      headers: reqHeaders,
      body: method !== 'GET' && payload ? JSON.stringify(payload) : undefined
    });

    const responseText = await response.text();

    if (!response.ok) {
      console.warn('[Rain API Error]:', response.status, responseText);
      if (action === 'onboard-user' && response.status === 409) {
        // Look up user by email in Rain
        const email = req.body?.userData?.email;
        if (email) {
          try {
            const findRes = await fetch(`${RAIN_API_URL}/issuing/users?email=${encodeURIComponent(email)}`, {
              headers: reqHeaders
            });
            if (findRes.ok) {
              const findData = await findRes.json();
              const existingRainUser = Array.isArray(findData) ? findData[0] : (findData.rows?.[0] || findData);
              if (existingRainUser && existingRainUser.id) {
                const internalUserId = req.body?.userId || email;
                await fetch(`${SUPABASE_URL}/rest/v1/users?or=(id.eq.${encodeURIComponent(internalUserId)},email.eq.${encodeURIComponent(email)})`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` },
                  body: JSON.stringify({ rain_user_id: existingRainUser.id, kyc_status: 'APPROVED' })
                }).catch(() => {});
                return res.status(200).json({
                  id: existingRainUser.id,
                  applicationStatus: 'approved',
                  existing: true,
                  ...existingRainUser
                });
              }
            }
          } catch (e) {}
        }
      }
      return res.status(response.status).json({ error: `Rain API error (${response.status})`, message: responseText });
    }

    let responseData: any = {};
    try { responseData = JSON.parse(responseText); } catch {
      return res.status(response.status).json({ error: `Resposta inválida da Rain: ${responseText}` });
    }

    if (action === 'onboard-user' && responseData.id) {
      const email = req.body?.userData?.email;
      const internalUserId = req.body?.userId || email;
      const cleanUsername = req.body?.username || req.body?.userData?.username;
      try {
        const patchBody: any = {
          rain_user_id: responseData.id,
          kyc_status: (responseData.applicationStatus === 'approved' || responseData.status === 'approved') ? 'APPROVED' : 'PENDING'
        };
        if (cleanUsername) {
          const userRes = await fetch(`${SUPABASE_URL}/rest/v1/users?or=(id.eq.${encodeURIComponent(internalUserId)},email.eq.${encodeURIComponent(email)})`, {
            headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }
          });
          if (userRes.ok) {
            const rows = await userRes.json();
            const existingKyc = rows[0]?.kyc_data || {};
            existingKyc.username = cleanUsername;
            patchBody.kyc_data = existingKyc;
          }
        }
        await fetch(`${SUPABASE_URL}/rest/v1/users?or=(id.eq.${encodeURIComponent(internalUserId)},email.eq.${encodeURIComponent(email)})`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` },
          body: JSON.stringify(patchBody)
        });
      } catch (e) {
        console.warn('[Rain Gateway] Error linking onboarded user:', e);
      }
    }

    if (action === 'update-rain-user' && responseData) {
      const email = req.body?.userData?.email || req.body?.email;
      const firstName = req.body?.userData?.firstName || req.body?.firstName;
      const lastName = req.body?.userData?.lastName || req.body?.lastName;
      const uid = req.body?.userId || (req.query.userId as string);
      try {
        const patchUser: any = {};
        if (email) patchUser.email = email;
        const findRes = await fetch(`${SUPABASE_URL}/rest/v1/users?or=(rain_user_id.eq.${encodeURIComponent(uid)},id.eq.${encodeURIComponent(uid)})`, {
          headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }
        });
        if (findRes.ok) {
          const rows = await findRes.json();
          if (rows.length > 0) {
            const currentKyc = rows[0].kyc_data || {};
            if (firstName) currentKyc.firstName = firstName;
            if (lastName) currentKyc.lastName = lastName;
            if (firstName && lastName) currentKyc.fullName = `${firstName} ${lastName}`.trim();
            patchUser.kyc_data = currentKyc;
            await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(rows[0].id)}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` },
              body: JSON.stringify(patchUser)
            });
          }
        }
      } catch (e: any) {
        console.warn('[Rain Gateway] Error updating user in Supabase:', e.message);
      }
    }

    if ((action === 'check-application' || action === 'approve-application') && responseData) {
      const st = (responseData.applicationStatus || responseData.status || '').toLowerCase();
      if (st === 'approved' || action === 'approve-application') {
        const uid = (req.query.userId || req.body?.userId) as string;
        if (uid) {
          try {
            // Check existing user status to avoid spamming notifications on login
            const checkRes = await fetch(`${SUPABASE_URL}/rest/v1/users?or=(rain_user_id.eq.${encodeURIComponent(uid)},id.eq.${encodeURIComponent(uid)},email.eq.${encodeURIComponent(uid)})&select=id,kyc_status`, {
              headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }
            });
            if (checkRes.ok) {
              const users = await checkRes.json();
              const existingUser = users[0];
              // Only update and notify if the user is NOT already approved
              if (existingUser && existingUser.kyc_status !== 'APPROVED') {
                const patchRes = await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(existingUser.id)}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}`, 'Prefer': 'return=representation' },
                  body: JSON.stringify({ kyc_status: 'APPROVED' })
                });
                if (patchRes.ok) {
                  import('./telegram-notifier.js')
                    .then(m => m.notifyKycApproved(existingUser.id))
                    .catch(() => {});
                }
              }
            }
          } catch (e: any) {
            console.warn('[Rain Gateway] Erro ao sincronizar aprovação no Supabase:', e.message);
          }
        }
      }
    }

    if (action === 'create-card' && responseData.id && cardUserId) {
      const targetUserId = await resolveInternalUserId(cardUserId);
      await mapCardToUser(responseData.id, targetUserId);
      try {
        await fetch(`${SUPABASE_URL}/rest/v1/cards`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': SUPABASE_KEY,
            'Authorization': `Bearer ${SUPABASE_KEY}`,
            'Prefer': 'resolution=merge-duplicates'
          },
          body: JSON.stringify({
            id: responseData.id,
            user_id: targetUserId,
            last4: responseData.last4 || null,
            status: 'ACTIVE'
          })
        });
      } catch (e: any) {
        console.warn('[Rain Gateway] Error persisting card to Supabase:', e.message);
      }
    }

    if (action === 'get-transactions' && Array.isArray(responseData)) {
      for (const item of responseData) {
        const tx = item.spend || item;
        const txId = item.id || tx.id;
        if (txId && (tx.status === 'declined' || tx.status === 'reversed' || tx.status === 'canceled')) {
          reconcileTransactionRpc({
            action: 'REVERSAL',
            authId: txId,
            clearingId: `rev_${txId}`,
            finalAmount: 0,
            merchantName: tx.merchantName || 'Estabelecimento Visa'
          }).catch(() => {});
        }
      }
    }

    return res.status(response.status).json(responseData);

  } catch (error: any) {
    console.error('[Rain Gateway Error]:', error);
    return res.status(500).json({ error: 'Erro interno ao comunicar com a Rain API.', details: error.message });
  }
}
