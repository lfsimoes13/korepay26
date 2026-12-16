import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getAllUsers, depositUserFunds, getUserBalance, hasTransactionProcessed } from './ledger-service.js';
import { deriveTronDepositAddress, checkTronUsdtDeposit, getTronBalance, sweepTronUsdtToTreasury } from './tron-service.js';
import { Connection, PublicKey, Keypair, Transaction } from '@solana/web3.js';
import { runTreasuryAutopilot } from './treasury-autopilot.js';
import { getAssociatedTokenAddress, getAccount, createTransferInstruction, createAssociatedTokenAccountInstruction } from '@solana/spl-token';
import crypto from 'crypto';

const SOLANA_USDT_MINT = new PublicKey('Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB');
const TREASURY_SOLANA = new PublicKey(
  process.env.ADMIN_FEE_ADDRESS_SOLANA || 
  process.env.VITE_ADMIN_FEE_ADDRESS_SOLANA || 
  'D27jXwYxpxw7vB2K8wZ6B87HhX6CgZdf111111111111'
);

function getSolanaConnection(): Connection {
  return new Connection(process.env.VITE_SOLANA_RPC || process.env.SOLANA_RPC || 'https://api.mainnet-beta.solana.com', 'confirmed');
}

function getAdminKeypair(): Keypair | null {
  const keyStr = process.env.ADMIN_PRIVATE_KEY_SOLANA || process.env.SOLANA_FEE_PAYER_PRIVKEY;
  if (!keyStr) return null;
  try {
    if (keyStr.startsWith('[')) {
      return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(keyStr)));
    }
    if (keyStr.includes(',')) {
      return Keypair.fromSecretKey(Uint8Array.from(keyStr.split(',').map(Number)));
    }
    const cleanHex = keyStr.startsWith('0x') ? keyStr.slice(2) : keyStr;
    const arr = new Uint8Array(cleanHex.length / 2);
    for (let i = 0; i < arr.length; i++) {
      arr[i] = parseInt(cleanHex.substring(i * 2, i * 2 + 2), 16);
    }
    return Keypair.fromSecretKey(arr);
  } catch {
    return null;
  }
}

async function resolveLedgerUserId(user: { id: string; email?: string }): Promise<string> {
  return user.id;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const cronSecret = process.env.CRON_SECRET || '';
  const authHeader = String(req.headers.authorization || '');
  const querySecret = String(req.query.secret || '');
  const hasValidCronSecret = !!cronSecret && (authHeader === `Bearer ${cronSecret}` || querySecret === cronSecret);
  const isVercelCron = !cronSecret && req.headers['x-vercel-cron'] === '1';
  const isDev = process.env.NODE_ENV !== 'production';

  if (!hasValidCronSecret && !isVercelCron && !isDev) {
    const { authenticateRequest } = await import('./auth-middleware.js');
    const auth = await authenticateRequest(req);
    if (!auth?.isAdmin) {
      return res.status(401).json({ error: 'Não autorizado.' });
    }
  }

  try {
    const connection = getSolanaConnection();
    const users = await getAllUsers();
    const sweptUsers = [];
    const feePayerKeypair = getAdminKeypair();

    for (const user of users) {
      // O endereço de depósito Solana é armazenado no kyc_data do usuário
      const solanaAddress = user.kyc_data?.solana_deposit_address;
      if (!solanaAddress || solanaAddress === 'treasury-mode') continue;

      const userId = user.id;
      const ledgerUserId = await resolveLedgerUserId(user);

      try {
        const userPubKey = new PublicKey(solanaAddress);
        if (userPubKey.equals(TREASURY_SOLANA) || (feePayerKeypair && userPubKey.equals(feePayerKeypair.publicKey))) {
          console.log(`[Sweeper] Usuário ${userId} aponta para a própria tesouraria. Sweep ignorado.`);
          continue;
        }

        const userAta = await getAssociatedTokenAddress(SOLANA_USDT_MINT, userPubKey, true);
        
        let amountReceived = 0;
        try {
          const accountInfo = await getAccount(connection, userAta);
          amountReceived = Number(accountInfo.amount) / 1_000_000; // 6 decimais do USDT
        } catch {
          // Conta ATA não existe, portanto o saldo é zero
          continue;
        }

        // Detectou saldo na carteira de depósito do usuário
        if (amountReceived > 0.01) {
          console.log(`[Sweeper] Detectado saldo de ${amountReceived} USDT em ${solanaAddress} do usuário ${userId}. Realizando sweep...`);

          // Deriva a chave privada do usuário deterministicamente a partir do userId
          const hashHex = crypto.createHash('sha256').update(userId).digest('hex');
          const seed = Uint8Array.from(Buffer.from(hashHex, 'hex'));
          const userKeypair = Keypair.fromSeed(seed);

          const treasuryAta = await getAssociatedTokenAddress(SOLANA_USDT_MINT, TREASURY_SOLANA, true);
          const tx = new Transaction();

          // Cria a ATA da tesouraria se necessário
          let treasuryAtaExists = true;
          try {
            await getAccount(connection, treasuryAta);
          } catch {
            treasuryAtaExists = false;
          }

          if (!treasuryAtaExists) {
            tx.add(
              createAssociatedTokenAccountInstruction(
                feePayerKeypair ? feePayerKeypair.publicKey : userKeypair.publicKey,
                treasuryAta,
                TREASURY_SOLANA,
                SOLANA_USDT_MINT
              )
            );
          }

          // Adiciona a instrução de transferência
          tx.add(
            createTransferInstruction(
              userAta,
              treasuryAta,
              userKeypair.publicKey,
              BigInt(Math.round(amountReceived * 1_000_000))
            )
          );

          let txHash = '';

          try {
            // Define o Fee Payer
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
            console.log(`[Sweeper] Sweep on-chain executado com sucesso! Hash: ${txHash}`);
          } catch (txErr: any) {
            console.warn(`[Sweeper] Falha na transação on-chain para o usuário ${userId}: ${txErr.message}`);
            continue;
          }

          // Credita o ledger apenas depois que o sweep on-chain conclui.
          const journalEntry = await depositUserFunds(ledgerUserId, amountReceived, txHash);
          const updatedBalance = await getUserBalance(ledgerUserId);

          // Disparo de notificação transacional via Telegram
          await import('./telegram-notifier.js').then(m => m.notifyDepositReceived(ledgerUserId || userId, amountReceived, txHash)).catch(() => {});

          sweptUsers.push({
            userId: ledgerUserId,
            sourceUserId: userId,
            email: user.email,
            amount: amountReceived,
            solanaAddress,
            txHash,
            journalEntryId: journalEntry.id,
            balance: updatedBalance
          });
        }
      } catch (err: any) {
        console.error(`[Sweeper] Erro ao varrer saldo de ${user.email || userId}:`, err.message);
      }
    }

    // ── 2. VARREDURA TRON (TRC-20 USDT) ──────────────────────────────────────
    const MANUALLY_CREDITED_TRON_TXS = new Set([
      '048a930d38032d6126173e1fdf29d0a4e8c9aac8c699f8a53d118182eebd1192'
    ]);
    const tronSweptUsers = [];
    // Prioriza usuários reais (com KYC ou e-mail real) e pula contas de teste descartáveis
    const realTronUsers = users.filter((u: any) => {
      const em = String(u.email || '').toLowerCase();
      if (em.endsWith('@shiftpay.com') || em.endsWith('@lasttea.com') || em.endsWith('@gicont.com')) return false;
      return Boolean(u.id);
    });

    // Lote rotativo de 5 usuários por ciclo com 1.1s de pausa (respeita 1 req/s do TronScan -> ZERO HTTP 429)
    const BATCH_SIZE = 5;
    const totalBatches = Math.max(1, Math.ceil(realTronUsers.length / BATCH_SIZE));
    const explicitBatch = req.query.batch !== undefined ? Number(req.query.batch) : NaN;
    const batchIndex = Number.isFinite(explicitBatch)
      ? Math.abs(Math.floor(explicitBatch)) % totalBatches
      : Math.floor(Date.now() / (5 * 60 * 1000)) % totalBatches;
    const batchUsers = realTronUsers.slice(batchIndex * BATCH_SIZE, (batchIndex + 1) * BATCH_SIZE);

    for (const user of batchUsers) {
      const userId = user.id;
      try {
        const derived = deriveTronDepositAddress(userId);
        const tronAddress = derived.address;
        const txs = await checkTronUsdtDeposit(tronAddress);
        let creditedAmount = 0;
        let lastTxHash = '';

        for (const tx of txs) {
          if (MANUALLY_CREDITED_TRON_TXS.has(tx.txId)) continue;
          const already = await hasTransactionProcessed(tx.txId);
          if (already) continue;
          await depositUserFunds(userId, tx.amount, tx.txId);
          creditedAmount += tx.amount;
          lastTxHash = tx.txId;
          await import('./telegram-notifier.js')
            .then(m => m.notifyDepositReceived(userId, tx.amount, tx.txId, 'TRON (TRC-20)'))
            .catch(() => {});
        }

        // Só consulta getTronBalance e faz sweep se houve transação detectada (economiza 50% das chamadas TronGrid!)
        let sweepTxHash = '';
        if (txs.length > 0) {
          const onChainBal = await getTronBalance(tronAddress);
          if (onChainBal.usdt > 0.01) {
            const sweepRes = await sweepTronUsdtToTreasury({
              sourceAddress: tronAddress,
              sourcePrivateKeyHex: derived.privateKeyHex
            });
            if (sweepRes.success && sweepRes.txHash) {
              sweepTxHash = sweepRes.txHash;
            }
          }
        }

        if (creditedAmount > 0 || sweepTxHash) {
          tronSweptUsers.push({
            userId,
            email: user.email,
            tronAddress,
            creditedAmount,
            txHash: lastTxHash || sweepTxHash
          });
        }
        // Pausa de 1.1s entre consultas para respeitar o limite de 1 req/s do TronScan sem 429
        await new Promise((r) => setTimeout(r, 1100));
      } catch (tronErr: any) {
        const msg = String(tronErr?.message || '');
        console.warn(`[Sweeper TRON] Ignorando ${user.email || userId}:`, msg);
        if (msg.includes('429')) {
          console.warn('[Sweeper TRON] TronGrid retornou 429 — interrompendo varredura TRON neste ciclo.');
          break;
        }
      }
    }

    let businessTronSwept: any[] = [];
    try {
      const { scanBusinessTronDeposits } = await import('./_rain-business.js');
      businessTronSwept = await scanBusinessTronDeposits();
    } catch (bizErr: any) {
      console.warn('[Sweeper] Varredura TRON PJ falhou:', bizErr?.message);
    }

    let autopilotResult: any = null;
    try {
      autopilotResult = await runTreasuryAutopilot('daily_cron');
    } catch (autoErr: any) {
      console.warn('[Sweeper] Autopilot pós-sweep falhou:', autoErr?.message);
    }

    let earnYieldResult: any = null;
    try {
      const { accrueDailyEarnYield } = await import('./_earn-service.js');
      earnYieldResult = await accrueDailyEarnYield();
    } catch (earnErr: any) {
      console.warn('[Sweeper] Rendimento diário Cofre USD falhou:', earnErr?.message);
    }

    let kaminoRebalanceResult: any = null;
    if (earnYieldResult) {
      try {
        const [{ handleAdminEarnOverview }, { rebalanceKaminoVault }] = await Promise.all([
          import('./_earn-service.js'),
          import('./_kamino-earn-service.js'),
        ]);
        const ov = await handleAdminEarnOverview();
        kaminoRebalanceResult = await rebalanceKaminoVault(ov.suggestedDeployToYieldUsd, false);
      } catch (kErr: any) {
        console.warn('[Sweeper] Rebalanceamento Kamino falhou:', kErr?.message);
      }
    }

    return res.status(200).json({
      success: true,
      timestamp: new Date().toISOString(),
      sweptCount: sweptUsers.length,
      tronSweptCount: tronSweptUsers.length,
      businessTronSweptCount: businessTronSwept.length,
      businessTronSwept,
      tronBatch: { index: batchIndex, totalBatches, scanned: batchUsers.length, totalUsers: realTronUsers.length },
      details: sweptUsers,
      tronDetails: tronSweptUsers,
      autopilot: autopilotResult,
      earnYield: earnYieldResult,
      kaminoRebalance: kaminoRebalanceResult
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'Erro crítico na execução do Sweeper Cron Job.',
      details: err.message
    });
  }
}
