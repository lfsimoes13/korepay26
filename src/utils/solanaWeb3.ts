import { Connection, PublicKey, Keypair, Transaction, SystemProgram, VersionedTransaction } from '@solana/web3.js';
import { getAssociatedTokenAddress, createAssociatedTokenAccountInstruction, createTransferInstruction } from '@solana/spl-token';

// Helper to convert hex to Uint8Array safely in the browser without Node Buffer dependency
export const hexToUint8Array = (hex: string): Uint8Array => {
  const cleanHex = hex.startsWith('0x') ? hex.slice(2) : hex;
  const arr = new Uint8Array(cleanHex.length / 2);
  for (let i = 0; i < arr.length; i++) {
    arr[i] = parseInt(cleanHex.substring(i * 2, i * 2 + 2), 16);
  }
  return arr;
};

// Derive real Solana keypair deterministically from the 32-byte session seed
export const getSolanaKeypair = (privateKeyHex: string): Keypair => {
  const seed = hexToUint8Array(privateKeyHex);
  return Keypair.fromSeed(seed);
};

// Fetch real Solana (SOL) and SPL USDT balances in parallel
export const fetchSolanaBalances = async (
  rpcUrl: string,
  address: string,
  usdtMintAddress: string
): Promise<{ solBalance: number; usdtSolBalance: number }> => {
  try {
    const connection = new Connection(rpcUrl, 'confirmed');
    const pubKey = new PublicKey(address);

    // Get SOL balance
    const lamports = await connection.getBalance(pubKey);
    const solBalance = lamports / 1_000_000_000;

    // Get SPL USDT balance
    let usdtSolBalance = 0;
    try {
      const mintPubKey = new PublicKey(usdtMintAddress);
      const ata = await getAssociatedTokenAddress(mintPubKey, pubKey, true);
      const balanceResponse = await connection.getTokenAccountBalance(ata);
      usdtSolBalance = balanceResponse.value.uiAmount ?? 0;
    } catch (e) {
      // If ATA doesn't exist, the user's Solana USDT balance is simply 0
      usdtSolBalance = 0;
    }

    return { solBalance, usdtSolBalance };
  } catch (err) {
    console.error('Error fetching Solana balances:', err);
    throw err;
  }
};

// Execute real Solana transfer (SOL or SPL USDT)
export const executeSolanaTransfer = async (
  rpcUrl: string,
  privateKeyHex: string,
  recipientAddress: string,
  amount: number,
  token: 'USDT' | 'SOL',
  usdtMintAddress: string,
  feePayerPrivateKeyHex?: string, // Optional fee payer keypair
  feeAmount?: number,             // Optional: App fixed fee amount
  feeRecipientAddress?: string    // Optional: Admin fee treasury address
): Promise<string> => {
  let attempt = 0;
  const maxAttempts = 3;
  let txHash = '';

  while (attempt < maxAttempts) {
    attempt++;
    // Rotate RPC endpoints on subsequent attempts to bypass node desync or rate limits
    const currentRpc = attempt === 1 
      ? rpcUrl 
      : (attempt === 2 ? 'https://solana-rpc.publicnode.com' : 'https://api.mainnet-beta.solana.com');
    
    console.log(`[Solana Transfer] Tentativa ${attempt} de ${maxAttempts} usando RPC: ${currentRpc}`);

    try {
      const connection = new Connection(currentRpc, 'confirmed');
      const keypair = getSolanaKeypair(privateKeyHex);
      const recipientPubKey = new PublicKey(recipientAddress);

      const transaction = new Transaction();

      if (token === 'SOL') {
        transaction.add(
          SystemProgram.transfer({
            fromPubkey: keypair.publicKey,
            toPubkey: recipientPubKey,
            lamports: Math.round(amount * 1_000_000_000),
          })
        );
      } else {
        const mintPubKey = new PublicKey(usdtMintAddress);
        const sourceATA = await getAssociatedTokenAddress(mintPubKey, keypair.publicKey, true);
        const destinationATA = await getAssociatedTokenAddress(mintPubKey, recipientPubKey, true);

        // Check if recipient ATA exists, if not, append creation instruction to transaction
        let needsATA = false;
        try {
          const info = await connection.getAccountInfo(destinationATA);
          if (!info) needsATA = true;
        } catch (e) {
          needsATA = true;
        }

        if (needsATA) {
          // If we have a fee payer, the fee payer pays for creating the destination ATA
          const payerPubKey = feePayerPrivateKeyHex
            ? getSolanaKeypair(feePayerPrivateKeyHex).publicKey
            : keypair.publicKey;

          transaction.add(
            createAssociatedTokenAccountInstruction(
              payerPubKey, // payer
              destinationATA, // ata
              recipientPubKey, // owner
              mintPubKey // mint
            )
          );
        }

        // Add SPL transfer instruction (standard USDT SPL uses 6 decimals)
        const decimals = 6;
        transaction.add(
          createTransferInstruction(
            sourceATA,
            destinationATA,
            keypair.publicKey,
            Math.round(amount * Math.pow(10, decimals))
          )
        );

        // Add SPL transfer instruction for administrative fee if applicable
        if (feeAmount && feeAmount > 0 && feeRecipientAddress && feeRecipientAddress.trim() !== '') {
          try {
            const feeRecipientPubKey = new PublicKey(feeRecipientAddress.trim());
            const feeDestinationATA = await getAssociatedTokenAddress(mintPubKey, feeRecipientPubKey, true);

            let needsFeeATA = false;
            try {
              const info = await connection.getAccountInfo(feeDestinationATA);
              if (!info) needsFeeATA = true;
            } catch (e) {
              needsFeeATA = true;
            }

            if (needsFeeATA) {
              const payerPubKey = feePayerPrivateKeyHex
                ? getSolanaKeypair(feePayerPrivateKeyHex).publicKey
                : keypair.publicKey;

              transaction.add(
                createAssociatedTokenAccountInstruction(
                  payerPubKey,
                  feeDestinationATA,
                  feeRecipientPubKey,
                  mintPubKey
                )
              );
            }

            transaction.add(
              createTransferInstruction(
                sourceATA,
                feeDestinationATA,
                keypair.publicKey,
                Math.round(feeAmount * Math.pow(10, decimals))
              )
            );
          } catch (feeSetupErr) {
            console.error("Falha ao configurar a instrução de taxa de serviço (USDT Solana):", feeSetupErr);
            // Permite que a transação principal de envio continue mesmo se houver erro de taxa
          }
        }
      }

      // Fetch latest blockhash and lastValidBlockHeight immediately before signing
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
      transaction.recentBlockhash = blockhash;

      if (feePayerPrivateKeyHex) {
        const feePayerKeypair = getSolanaKeypair(feePayerPrivateKeyHex);
        transaction.feePayer = feePayerKeypair.publicKey;
        transaction.sign(keypair, feePayerKeypair);
      } else {
        transaction.feePayer = keypair.publicKey;
        transaction.sign(keypair);
      }

      // Serialize and broadcast
      const rawTx = transaction.serialize();
      txHash = await connection.sendRawTransaction(rawTx, {
        skipPreflight: true,
        preflightCommitment: 'confirmed'
      });

      console.log(`[Solana Transfer] Transação transmitida. Hash: ${txHash}. Aguardando confirmação...`);

      // Start background re-broadcasting loop every 1.5 seconds
      let isFinished = false;
      const broadcastInterval = setInterval(async () => {
        if (isFinished) return;
        try {
          await connection.sendRawTransaction(rawTx, {
            skipPreflight: true,
            preflightCommitment: 'confirmed'
          });
          console.log(`[Solana Re-broadcast] Re-enviado hash ${txHash}`);
        } catch (e) {
          // Ignore background errors
        }
      }, 1500);

      // Modern strategy: wait for confirmation using block height to avoid false negatives and expirations
      try {
        const confirmation = await connection.confirmTransaction({
          blockhash,
          lastValidBlockHeight,
          signature: txHash
        }, 'confirmed');

        isFinished = true;
        clearInterval(broadcastInterval);

        if (confirmation.value.err) {
          throw new Error(`Transação da Solana falhou: ${JSON.stringify(confirmation.value.err)}`);
        }

        console.log(`[Solana Transfer] Transação confirmada com sucesso!`);
        return txHash;
      } catch (confirmErr: any) {
        isFinished = true;
        clearInterval(broadcastInterval);
        
        console.warn('Alerta: connection.confirmTransaction falhou/expirou. Fazendo fallback com getSignatureStatus...', confirmErr);
        
        // Fallback strategy: query signature status directly to see if it landed on-chain, polling up to 5 times (10s total)
        let confirmed = false;
        let statusError: any = null;

        for (let checkAttempt = 1; checkAttempt <= 5; checkAttempt++) {
          try {
            const statusRes = await connection.getSignatureStatus(txHash, {
              searchTransactionHistory: true
            });
            const status = statusRes.value;
            if (status && (status.confirmationStatus === 'confirmed' || status.confirmationStatus === 'finalized')) {
              if (status.err) {
                statusError = new Error(`Transação da Solana processada, mas falhou: ${JSON.stringify(status.err)}`);
              }
              confirmed = true;
              break;
            }
          } catch (e) {
            console.warn(`Tentativa ${checkAttempt} de getSignatureStatus falhou:`, e);
          }
          // Wait 2 seconds before retrying
          await new Promise((resolve) => setTimeout(resolve, 2000));
        }

        if (statusError) {
          throw statusError;
        }

        if (confirmed) {
          console.log('Sucesso: Transação confirmada via fallback de assinatura!');
          return txHash;
        } else {
          // Re-throw the original error to trigger retry with new blockhash if it didn't land
          throw confirmErr;
        }
      }
    } catch (err: any) {
      console.error(`[Solana Transfer] Falha na tentativa ${attempt}:`, err);
      
      const isExpired = err.message && (
        err.message.includes('block height exceeded') || 
        err.message.includes('expired') ||
        err.name === 'TransactionExpiredBlockheightExceededError'
      );

      if (attempt < maxAttempts) {
        const waitTime = isExpired ? 1000 : 2000;
        console.log(`[Solana Transfer] Retentando transação em ${waitTime/1000}s com novo blockhash e RPC...`);
        await new Promise((resolve) => setTimeout(resolve, waitTime));
      } else {
        throw err;
      }
    }
  }

  throw new Error('Falha ao executar transferência Solana após todas as tentativas.');
};

// Helper to convert Base64 string to Uint8Array safely in the browser
export const base64ToUint8Array = (base64: string): Uint8Array => {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
};

// Fetch official quote from Jupiter API (Proxied through our secure backend to bypass CORS, geo-blocking, and ad-blockers)
export const fetchJupiterQuote = async (
  inputMint: string,
  outputMint: string,
  amountInDecimals: number,
  slippageBps: number = 50 // 0.5% default slippage
): Promise<any> => {
  try {
    const url = `/api/jupiter-proxy?path=quote&inputMint=${inputMint}&outputMint=${outputMint}&amount=${amountInDecimals}&slippageBps=${slippageBps}`;
    const res = await fetch(url);
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Erro na cotação do Jupiter: ${errText}`);
    }
    return await res.json();
  } catch (err: any) {
    console.error("fetchJupiterQuote failed:", err);
    throw err;
  }
};

// Execute real Solana swap (SOL <-> SPL Token) via Jupiter versioned transaction
export const executeSolanaSwap = async (
  rpcUrl: string,
  privateKeyHex: string,
  quoteResponse: any
): Promise<string> => {
  try {
    const connection = new Connection(rpcUrl, 'confirmed');
    const keypair = getSolanaKeypair(privateKeyHex);
    const userPublicKey = keypair.publicKey.toBase58();

    // Call Jupiter /swap endpoint to get transaction (Proxied through our secure backend)
    const swapResponse = await fetch('/api/jupiter-proxy?path=swap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        quoteResponse,
        userPublicKey,
        wrapAndUnwrapSol: true,
      }),
    });

    if (!swapResponse.ok) {
      const errText = await swapResponse.text();
      throw new Error(`Erro na transação de Swap do Jupiter: ${errText}`);
    }

    const swapResult = await swapResponse.json();
    const { swapTransaction } = swapResult;

    if (!swapTransaction) {
      throw new Error('O Jupiter Swap não retornou uma transação válida.');
    }

    // Deserialize transaction safely in browser
    const swapTransactionBuf = base64ToUint8Array(swapTransaction);
    const transaction = VersionedTransaction.deserialize(swapTransactionBuf);

    // Sign the versioned transaction with our derived keypair
    transaction.sign([keypair]);

    // Send the raw transaction
    const rawTx = transaction.serialize();
    const txHash = await connection.sendRawTransaction(rawTx, {
      skipPreflight: false,
      preflightCommitment: 'confirmed',
    });

    console.log(`[Solana Swap] Transação enviada. Hash: ${txHash}. Aguardando confirmação...`);

    // Start background re-broadcasting loop every 1.5 seconds
    let isFinished = false;
    const broadcastInterval = setInterval(async () => {
      if (isFinished) return;
      try {
        await connection.sendRawTransaction(rawTx, {
          skipPreflight: true,
          preflightCommitment: 'confirmed'
        });
        console.log(`[Solana Swap Re-broadcast] Re-enviado hash ${txHash}`);
      } catch (e) {
        // Ignore background errors
      }
    }, 1500);

    // Confirm transaction on-chain
    try {
      await connection.confirmTransaction(txHash, 'confirmed');
      isFinished = true;
      clearInterval(broadcastInterval);
    } catch (confirmErr: any) {
      isFinished = true;
      clearInterval(broadcastInterval);
      console.warn('Alerta: confirmTransaction de swap falhou. Fazendo fallback com getSignatureStatus...', confirmErr);
      
      let confirmed = false;
      let statusError: any = null;

      for (let attempt = 1; attempt <= 5; attempt++) {
        try {
          const statusRes = await connection.getSignatureStatus(txHash, {
            searchTransactionHistory: true
          });
          const status = statusRes.value;
          if (status && (status.confirmationStatus === 'confirmed' || status.confirmationStatus === 'finalized')) {
            if (status.err) {
              statusError = new Error(`Swap da Solana processado, mas falhou: ${JSON.stringify(status.err)}`);
            }
            confirmed = true;
            break;
          }
        } catch (e) {
          console.warn(`Tentativa ${attempt} de getSignatureStatus de swap falhou:`, e);
        }
        // Wait 2 seconds before retrying
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }

      if (statusError) {
        throw statusError;
      }

      if (confirmed) {
        console.log('Sucesso: Swap confirmado via fallback de assinatura!');
      } else {
        throw confirmErr;
      }
    }
    return txHash;
  } catch (err: any) {
    console.error("executeSolanaSwap failed:", err);
    throw err;
  }
};
