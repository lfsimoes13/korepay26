import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getAllUsers, depositUserFunds, getUserBalance } from './ledger-service.js';
import { Connection, PublicKey, Keypair, Transaction } from '@solana/web3.js';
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
  if (!user.id || !user.id.startsWith('did:privy:')) {
    return user.email || user.id;
  }

  const SUPABASE_URL = process.env.SUPABASE_URL || 'https://elibcknfuogqbiljpofx.supabase.co';
  const SUPABASE_KEY = process.env.SUPABASE_KEY || 'sb_publishable_Snz7ri8M0h3VJIo-AeY3UA_xY9-Ragc';
  try {
    const userRes = await fetch(
      `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(user.id)}&select=email`,
      {
        headers: {
          'apikey': SUPABASE_KEY,
          'Authorization': `Bearer ${SUPABASE_KEY}`
        }
      }
    );
    if (userRes.ok) {
      const uData = await userRes.json();
      if (uData.length > 0 && uData[0].email) {
        return uData[0].email;
      }
    }
  } catch (err: any) {
    console.error('[Sweeper] Erro ao mapear Privy DID para email:', err.message);
  }

  return user.email || user.id;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Allow Cron requests or local development bypass
  const isCron = req.headers['x-vercel-cron'] === '1';
  const isDev = process.env.NODE_ENV !== 'production';
  
  if (!isCron && !isDev) {
    return res.status(401).json({ error: 'Não autorizado. Apenas Vercel Cron pode invocar.' });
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

    return res.status(200).json({
      success: true,
      timestamp: new Date().toISOString(),
      sweptCount: sweptUsers.length,
      details: sweptUsers
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'Erro crítico na execução do Sweeper Cron Job.',
      details: err.message
    });
  }
}
