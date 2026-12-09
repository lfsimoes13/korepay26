import crypto from 'crypto';
import { privateKeyToAddress } from 'viem/accounts';
import bs58 from 'bs58';
import { notifyAdminLowGasAlert } from './telegram-notifier.js';

export const TRON_USDT_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';

/**
 * Valida se um endereço é um endereço TRON mainnet válido (Base58Check iniciando com 'T' e 34 caracteres).
 */
export function isValidTronAddress(address: string): boolean {
  if (!address || typeof address !== 'string' || !address.startsWith('T') || address.length !== 34) {
    return false;
  }
  try {
    const bytes = bs58.decode(address);
    if (bytes.length !== 25 || bytes[0] !== 0x41) return false;
    const body = bytes.subarray(0, 21);
    const checksum = bytes.subarray(21, 25);
    const hash1 = crypto.createHash('sha256').update(body).digest();
    const hash2 = crypto.createHash('sha256').update(hash1).digest();
    return Buffer.from(checksum).equals(hash2.subarray(0, 4));
  } catch {
    return false;
  }
}

/**
 * Deriva deterministicamente a carteira TRON custodial do usuário a partir do seu userId (DID ou e-mail).
 * 
 * Processo criptográfico oficial do protocolo TRON:
 * 1. Chave privada gerada via SHA-256(userId + ':tron').
 * 2. Endereço Ethereum secp256k1 obtido dos últimos 20 bytes do hash da chave pública não compactada.
 * 3. Prefixo 0x41 adicionado (TRON mainnet address prefix, totalizando 21 bytes).
 * 4. Checksum de 4 bytes calculado via duplo SHA-256.
 * 5. Base58Check encoding dos 25 bytes -> Endereço TRON 'T...' com 34 caracteres.
 */
export function deriveTronDepositAddress(userId: string): { address: string; privateKeyHex: string } {
  const hash = crypto.createHash('sha256').update(`${userId}:tron`).digest('hex');
  const ethAddress = privateKeyToAddress(`0x${hash}`);
  const ethBytes = Buffer.from(ethAddress.slice(2), 'hex');
  const tronBytes = Buffer.concat([Buffer.from([0x41]), ethBytes]);

  const hash1 = crypto.createHash('sha256').update(tronBytes).digest();
  const hash2 = crypto.createHash('sha256').update(hash1).digest();
  const checksum = hash2.subarray(0, 4);

  const fullBytes = Buffer.concat([tronBytes, checksum]);
  const address = bs58.encode(fullBytes);

  return {
    address,
    privateKeyHex: hash
  };
}

export interface TronTransaction {
  txId: string;
  from: string;
  to: string;
  amount: number;
  timestamp: number;
}

let lastTronCallAt = 0;

async function tronFetch(url: string, init?: RequestInit): Promise<Response> {
  // Se TRON_FULLNODE_URL (ex.: GetBlock REST Fullnode) estiver configurado,
  // usa ele como PRINCIPAL para todas as chamadas /wallet/... (saques USDT, envio TRX, sweeps) — 20 RPS sem suspensão!
  const customFullnode = (process.env.TRON_FULLNODE_URL || '').trim().replace(/\/+$/, '');
  if (customFullnode && url.includes('api.trongrid.io/wallet/')) {
    const primaryUrl = url.replace('https://api.trongrid.io', customFullnode);
    const primaryHeaders: Record<string, string> = { ...(init?.headers as Record<string, string> | undefined) };
    delete primaryHeaders['TRON-PRO-API-KEY'];
    try {
      const gbRes = await fetch(primaryUrl, { ...init, headers: primaryHeaders });
      if (gbRes.ok) {
        return gbRes;
      }
      console.warn(`[GetBlock TRON] HTTP ${gbRes.status} em ${primaryUrl} — caindo para TronGrid/PublicNode...`);
    } catch (gbErr: any) {
      console.warn(`[GetBlock TRON] Erro de rede (${gbErr?.message}) — caindo para TronGrid/PublicNode...`);
    }
  }

  const apiKey = process.env.TRONGRID_API_KEY;
  const headers: Record<string, string> = {
    ...(init?.headers as Record<string, string> | undefined),
    ...(apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {})
  };
  let lastRes: Response | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    // Sem API Key a TronGrid limita a 3 req/s; espaça chamadas reais para evitar suspensão de 3s
    if (!apiKey && !process.env.NODE_ENV?.includes('test')) {
      const waitMs = 380 - (Date.now() - lastTronCallAt);
      if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));
      lastTronCallAt = Date.now();
    }

    const res = await fetch(url, { ...init, headers });
    lastRes = res;

    let rateLimited = res.status === 429;
    if (!rateLimited && typeof res.clone === 'function') {
      const bodyText = await res.clone().text().catch(() => '');
      if (
        bodyText.includes('allowed_rps') ||
        bodyText.includes('request rate exceeded') ||
        bodyText.includes('frequency limit')
      ) {
        rateLimited = true;
      }
    }

    if (!rateLimited && res.status < 500) {
      return res;
    }
    // Se for chamada de fullnode (/wallet/...) e o TronGrid deu 429/suspensão, faz fallback imediato para PublicNode TRON
    if (rateLimited && url.includes('api.trongrid.io/wallet/')) {
      const fallbackUrl = url.replace('https://api.trongrid.io', 'https://tron-rpc.publicnode.com');
      const fallbackHeaders: Record<string, string> = { ...(init?.headers as Record<string, string> | undefined) };
      delete fallbackHeaders['TRON-PRO-API-KEY'];
      console.warn(`[TronGrid] Rate-limit em ${url} — usando fallback PublicNode (${fallbackUrl})`);
      return await fetch(fallbackUrl, { ...init, headers: fallbackHeaders });
    }
    // Em caso de HTTP 429 em /v1/..., NÃO faz retry em rajada para não piorar a suspensão
    if (rateLimited) {
      return res;
    }
    await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
  }
  return lastRes!;
}

/**
 * Consulta a API do TronGrid (com fallback automático para TronScan em caso de HTTP 429)
 * para detectar transferências TRC-20 USDT recebidas no endereço.
 * Lança erro se TODOS os provedores falharem, para impedir sweep sem crédito no ledger.
 */
export async function checkTronUsdtDeposit(tronAddress: string): Promise<TronTransaction[]> {
  let tronGridError = '';
  try {
    const url = `https://api.trongrid.io/v1/accounts/${encodeURIComponent(tronAddress)}/transactions/trc20?contract_address=${TRON_USDT_CONTRACT}&only_to=true&limit=20`;
    const res = await tronFetch(url, {
      headers: {
        'Accept': 'application/json'
      }
    });

    if (res.ok) {
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        const results: TronTransaction[] = [];
        for (const item of data.data) {
          const isRecipient = item.to === tronAddress;
          const isUsdt = item.token_info?.address === TRON_USDT_CONTRACT || item.token_info?.symbol === 'USDT';

          if (isRecipient && isUsdt) {
            const rawVal = Number(item.value);
            const decimals = Number(item.token_info?.decimals || 6);
            const amount = rawVal / Math.pow(10, decimals);

            if (amount > 0.01) {
              results.push({
                txId: item.transaction_id,
                from: item.from,
                to: item.to,
                amount: Number(amount.toFixed(2)),
                timestamp: Number(item.block_timestamp)
              });
            }
          }
        }
        return results;
      }
      tronGridError = 'Resposta inválida do TronGrid';
    } else {
      tronGridError = `HTTP ${res.status}`;
      console.warn(`[TronGrid] API retornou HTTP ${res.status} para endereço ${tronAddress} — tentando fallback TronScan...`);
    }
  } catch (err: any) {
    tronGridError = err.message || 'Erro de rede';
    console.warn(`[TronGrid] Erro ao consultar TRC20 (${tronGridError}) — tentando fallback TronScan...`);
  }

  // Fallback: TronScan API oficial (com TRONSCAN_API_KEY para evitar HTTP 401 quando TronGrid retorna 429)
  try {
    const scanKey = process.env.TRONSCAN_API_KEY;
    const scanUrl = `https://apilist.tronscanapi.com/api/token_trc20/transfers?limit=20&start=0&toAddress=${encodeURIComponent(tronAddress)}&contract_address=${TRON_USDT_CONTRACT}&confirm=true`;
    const scanRes = await fetch(scanUrl, {
      headers: {
        'Accept': 'application/json',
        ...(scanKey ? { 'TRON-PRO-API-KEY': scanKey } : {})
      }
    });
    if (scanRes.ok) {
      const scanData = await scanRes.json();
      const list = Array.isArray(scanData?.token_transfers) ? scanData.token_transfers : [];
      const results: TronTransaction[] = [];
      for (const item of list) {
        const toAddr = item.to_address || item.to;
        const fromAddr = item.from_address || item.from;
        const txId = item.transaction_id;
        const confirmed = item.confirmed !== false && item.finalResult !== 'FAILED';
        if (toAddr === tronAddress && txId && confirmed) {
          const rawVal = Number(item.quant || item.value || 0);
          const decimals = Number(item.tokenInfo?.tokenDecimal || 6);
          const amount = rawVal / Math.pow(10, decimals);
          if (amount > 0.01) {
            results.push({
              txId,
              from: fromAddr || '',
              to: toAddr,
              amount: Number(amount.toFixed(2)),
              timestamp: Number(item.block_ts || Date.now())
            });
          }
        }
      }
      return results;
    }
    throw new Error(`TronScan retornou HTTP ${scanRes.status}`);
  } catch (scanErr: any) {
    console.error(`[TRON Deposit] Falha no TronGrid (${tronGridError}) e TronScan (${scanErr.message}) para ${tronAddress}`);
    throw new Error(`Provedores TRON indisponíveis (TronGrid: ${tronGridError}, TronScan: ${scanErr.message}). Sweep bloqueado por segurança.`);
  }
}

/**
 * Deriva o endereço TRON Base58Check ('T...') e os bytes 0x41 a partir de uma chave privada hex.
 */
export function deriveTronAddressFromKey(privateKeyHex: string): { address: string; addressBytes41: Buffer; cleanKey: string } {
  const cleanKey = privateKeyHex.startsWith('0x') ? privateKeyHex.slice(2) : privateKeyHex;
  const ethAddress = privateKeyToAddress(`0x${cleanKey}`);
  const ethBytes = Buffer.from(ethAddress.slice(2), 'hex');
  const addressBytes41 = Buffer.concat([Buffer.from([0x41]), ethBytes]);
  const hash1 = crypto.createHash('sha256').update(addressBytes41).digest();
  const hash2 = crypto.createHash('sha256').update(hash1).digest();
  const checksum = hash2.subarray(0, 4);
  const address = bs58.encode(Buffer.concat([addressBytes41, checksum]));
  return { address, addressBytes41, cleanKey };
}

function decodeTronError(msg?: string): string {
  if (!msg) return '';
  if (/^[0-9a-fA-F]+$/.test(msg) && msg.length % 2 === 0 && msg.length >= 8) {
    try {
      const decoded = Buffer.from(msg, 'hex').toString('utf8');
      if (/^[\x20-\x7E\s]+$/.test(decoded)) return decoded;
    } catch { /* ignore */ }
  }
  return msg;
}

async function signAndBroadcastTronTx(tx: any, cleanKey: string): Promise<{ success: boolean; txHash: string; error?: string }> {
  const { secp256k1 } = await import('@noble/curves/secp256k1');
  const sig = secp256k1.sign(tx.txID, cleanKey);
  const rHex = sig.r.toString(16).padStart(64, '0');
  const sHex = sig.s.toString(16).padStart(64, '0');
  const vHex = sig.recovery.toString(16).padStart(2, '0');
  tx.signature = [rHex + sHex + vHex];

  const broadcastRes = await tronFetch('https://api.trongrid.io/wallet/broadcasttransaction', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(tx)
  });
  const broadcastData = await broadcastRes.json();

  if (broadcastData.result === true) {
    return { success: true, txHash: tx.txID };
  }
  return {
    success: false,
    txHash: '',
    error: decodeTronError(broadcastData.message) || broadcastData.code || 'Falha no broadcast da transação na rede TRON.'
  };
}

/**
 * Consulta o saldo exato de USDT TRC-20 via chamada constante ao contrato (funciona inclusive para contas não ativadas com 0 TRX).
 */
export async function getTronTrc20UsdtBalance(tronAddress: string): Promise<number> {
  if (!isValidTronAddress(tronAddress)) return 0;
  try {
    const addrBytes41 = bs58.decode(tronAddress).subarray(0, 21);
    const addrHexNo41 = Buffer.from(addrBytes41.subarray(1)).toString('hex').padStart(64, '0');
    const contractBytes = bs58.decode(TRON_USDT_CONTRACT).subarray(0, 21);

    const res = await tronFetch('https://api.trongrid.io/wallet/triggerconstantcontract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        owner_address: Buffer.from(addrBytes41).toString('hex'),
        contract_address: Buffer.from(contractBytes).toString('hex'),
        function_selector: 'balanceOf(address)',
        parameter: addrHexNo41
      })
    });
    if (!res.ok) return 0;
    const data = await res.json();
    const hexResult = data.constant_result?.[0];
    if (!hexResult) return 0;
    const raw = BigInt(`0x${hexResult}`);
    return Number((Number(raw) / 1_000_000).toFixed(6));
  } catch {
    return 0;
  }
}

/**
 * Transfere TRX nativo na rede TRON (usado pela Tesouraria para abastecer gás de carteiras de depósito).
 */
export async function sendTrx({
  toAddress,
  amountTrx,
  privateKeyHex,
  skipBalanceCheck = false
}: {
  toAddress: string;
  amountTrx: number;
  privateKeyHex?: string;
  skipBalanceCheck?: boolean;
}): Promise<{ success: boolean; txHash: string; error?: string }> {
  if (!isValidTronAddress(toAddress)) {
    return { success: false, txHash: '', error: 'Endereço TRON de destino inválido.' };
  }
  if (amountTrx <= 0) {
    return { success: false, txHash: '', error: 'Valor de TRX deve ser positivo.' };
  }

  const keyHex = privateKeyHex || process.env.ADMIN_PRIVATE_KEY_TRON || getAdminTronKey().privateKeyHex;
  if (!keyHex) {
    return { success: false, txHash: '', error: 'Chave privada da Tesouraria TRON não configurada.' };
  }

  try {
    const { address: senderAddress, addressBytes41: senderBytes, cleanKey } = deriveTronAddressFromKey(keyHex);
    if (!skipBalanceCheck) {
      const senderBalance = await getTronBalance(senderAddress);
      if (senderBalance.trx < amountTrx + 1.2) {
        return {
          success: false,
          txHash: '',
          error: `Saldo de TRX insuficiente na origem (${senderBalance.trx} TRX disponível, necessário ${(amountTrx + 1.2).toFixed(2)} TRX).`
        };
      }
    }

    const toBytes41 = bs58.decode(toAddress).subarray(0, 21);
    const createRes = await tronFetch('https://api.trongrid.io/wallet/createtransaction', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        owner_address: Buffer.from(senderBytes).toString('hex'),
        to_address: Buffer.from(toBytes41).toString('hex'),
        amount: Math.round(amountTrx * 1_000_000)
      })
    });
    const tx = await createRes.json();
    if (!tx || !tx.txID) {
      return {
        success: false,
        txHash: '',
        error: decodeTronError(tx?.Error || tx?.message) || 'Falha ao criar transação de TRX na rede TRON.'
      };
    }

    const result = await signAndBroadcastTronTx(tx, cleanKey);
    if (result.success) {
      console.log(`[sendTrx] ${amountTrx} TRX enviados de ${senderAddress} -> ${toAddress}. Hash: ${result.txHash}`);
    }
    return result;
  } catch (err: any) {
    return { success: false, txHash: '', error: err.message || 'Erro inesperado ao enviar TRX.' };
  }
}

/**
 * Executa uma transferência de USDT TRC-20 na rede TRON para um endereço de destino.
 */
export async function sendTronUsdt({
  toAddress,
  amount,
  privateKeyHex,
  minTrxRequired = 15,
  sourceLabel = 'Tesouraria TRON'
}: {
  toAddress: string;
  amount: number;
  privateKeyHex?: string;
  minTrxRequired?: number;
  sourceLabel?: string;
}): Promise<{ success: boolean; txHash: string; simulated?: boolean; error?: string }> {
  if (!isValidTronAddress(toAddress)) {
    return { success: false, txHash: '', error: 'Endereço TRON inválido. Deve começar com T e ter 34 caracteres válidos.' };
  }

  const keyHex = privateKeyHex || process.env.ADMIN_PRIVATE_KEY_TRON || getAdminTronKey().privateKeyHex;

  if (!keyHex) {
    return { success: false, txHash: '', error: 'Chave privada da Tesouraria TRON não configurada.' };
  }

  try {
    const { address: senderAddress, addressBytes41: senderBytes, cleanKey } = deriveTronAddressFromKey(keyHex);

    // Valida saldo de USDT e TRX antes de tentar transacionar
    const balance = await getTronBalance(senderAddress);
    const rawAvailable = BigInt(Math.round(balance.usdt * 1_000_000));
    const rawRequested = BigInt(Math.round(amount * 1_000_000));
    if (rawAvailable < rawRequested) {
      return {
        success: false,
        txHash: '',
        error: `Saldo insuficiente de USDT em ${sourceLabel} (${balance.usdt} USDT disponível, necessário ${amount} USDT).`
      };
    }
    if (balance.trx < minTrxRequired) {
      return {
        success: false,
        txHash: '',
        error: `Saldo de TRX insuficiente em ${sourceLabel} para taxas de energia (${balance.trx} TRX disponível, necessário ~${minTrxRequired} TRX).`
      };
    }

    const ownerHex = Buffer.from(senderBytes).toString('hex');
    const contractBytes = bs58.decode(TRON_USDT_CONTRACT).subarray(0, 21);
    const contractHex = Buffer.from(contractBytes).toString('hex');

    const toBytes = bs58.decode(toAddress).subarray(0, 21);
    const toHexWithout41 = Buffer.from(toBytes.subarray(1)).toString('hex'); // 20 bytes
    const paramTo = toHexWithout41.padStart(64, '0');
    const paramAmount = rawRequested.toString(16).padStart(64, '0');
    const parameter = paramTo + paramAmount;

    const triggerRes = await tronFetch('https://api.trongrid.io/wallet/triggersmartcontract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        owner_address: ownerHex,
        contract_address: contractHex,
        function_selector: 'transfer(address,uint256)',
        parameter,
        fee_limit: 100_000_000
      })
    });

    const triggerData = await triggerRes.json();
    if (!triggerData.result || !triggerData.result.result || !triggerData.transaction) {
      console.error('[sendTronUsdt] Erro ao montar tx on-chain TronGrid:', triggerData);
      return {
        success: false,
        txHash: '',
        error: decodeTronError(triggerData.result?.message) || 'Falha ao estimar/construir transação na rede TRON.'
      };
    }

    const broadcastResult = await signAndBroadcastTronTx(triggerData.transaction, cleanKey);
    if (broadcastResult.success) {
      console.log(`[sendTronUsdt] Transação TRC-20 confirmada on-chain: ${broadcastResult.txHash}`);
      return { success: true, txHash: broadcastResult.txHash, simulated: false };
    }
    console.error('[sendTronUsdt] Broadcast TronGrid falhou:', broadcastResult.error);
    return {
      success: false,
      txHash: '',
      error: broadcastResult.error || 'Falha no broadcast da transação na rede TRON.'
    };
  } catch (err: any) {
    console.error('[sendTronUsdt error]:', err.message);
    return {
      success: false,
      txHash: '',
      error: err.message || 'Erro inesperado ao enviar USDT TRON.'
    };
  }
}

/**
 * Estima a quantidade de TRX necessária para executar transfer(address,uint256) no contrato USDT.
 */
let cachedEnergyFeeSun: { value: number; expiresAt: number } | null = null;

async function estimateUsdtTransferTrxCost(fromAddress: string, toAddress: string, amount: number): Promise<number> {
  try {
    const fromHex = Buffer.from(bs58.decode(fromAddress).subarray(0, 21)).toString('hex');
    const contractHex = Buffer.from(bs58.decode(TRON_USDT_CONTRACT).subarray(0, 21)).toString('hex');
    const toHexNo41 = Buffer.from(bs58.decode(toAddress).subarray(1, 21)).toString('hex').padStart(64, '0');
    const amtHex = BigInt(Math.round(amount * 1_000_000)).toString(16).padStart(64, '0');

    const estRes = await tronFetch('https://api.trongrid.io/wallet/triggerconstantcontract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        owner_address: fromHex,
        contract_address: contractHex,
        function_selector: 'transfer(address,uint256)',
        parameter: toHexNo41 + amtHex
      })
    });

    let energyFeeSun = cachedEnergyFeeSun && cachedEnergyFeeSun.expiresAt > Date.now()
      ? cachedEnergyFeeSun.value
      : 0;
    if (!energyFeeSun) {
      const paramRes = await tronFetch('https://api.trongrid.io/wallet/getchainparameters');
      const paramData = paramRes.ok ? await paramRes.json() : null;
      energyFeeSun = Number(paramData?.chainParameter?.find((p: any) => p.key === 'getEnergyFee')?.value || 100);
      cachedEnergyFeeSun = { value: energyFeeSun, expiresAt: Date.now() + 10 * 60_000 };
    }

    const estData = estRes.ok ? await estRes.json() : null;
    const energyUsed = Number(estData?.energy_used || 135_000);
    const estimatedTrx = (energyUsed * energyFeeSun) / 1_000_000 + 1; // +1 TRX para bandwidth
    return Math.ceil(estimatedTrx);
  } catch {
    return 16;
  }
}

/**
 * Raspa (sweep) USDT TRC-20 de uma carteira custodial derivada para a Tesouraria TRON.
 * Caso a carteira de origem não tenha TRX suficiente para taxa de energia, a Tesouraria
 * envia automaticamente o TRX necessário antes de disparar o sweep.
 */
export async function sweepTronUsdtToTreasury({
  sourceAddress,
  sourcePrivateKeyHex,
  amountOverride
}: {
  sourceAddress: string;
  sourcePrivateKeyHex: string;
  amountOverride?: number;
}): Promise<{
  success: boolean;
  amount?: number;
  txHash?: string;
  gasTopUpTxHash?: string;
  gasTopUpTrx?: number;
  sourceWallet: string;
  treasuryWallet: string;
  onChainBalance?: number;
  error?: string;
  hint?: string;
}> {
  const treasury = getAdminTronKey();
  if (!isValidTronAddress(sourceAddress)) {
    return {
      success: false,
      sourceWallet: sourceAddress,
      treasuryWallet: treasury.address,
      error: 'Endereço TRON de origem inválido.'
    };
  }
  if (sourceAddress === treasury.address) {
    return {
      success: false,
      sourceWallet: sourceAddress,
      treasuryWallet: treasury.address,
      error: 'A carteira de origem já é a própria Tesouraria TRON.'
    };
  }

  const sourceBal = await getTronBalance(sourceAddress);
  const sweepAmount = amountOverride && amountOverride > 0 && amountOverride < sourceBal.usdt
    ? Number(amountOverride.toFixed(6))
    : sourceBal.usdt;

  if (sweepAmount <= 0) {
    return {
      success: false,
      sourceWallet: sourceAddress,
      treasuryWallet: treasury.address,
      onChainBalance: sourceBal.usdt,
      error: 'Saldo on-chain zero ou insuficiente para sweep na rede TRON.'
    };
  }

  const estimatedTrxCost = await estimateUsdtTransferTrxCost(sourceAddress, treasury.address, sweepAmount);
  const targetTrx = Math.max(18, estimatedTrxCost + 4);
  let gasTopUpTxHash: string | undefined;
  let gasTopUpTrx: number | undefined;

  if (sourceBal.trx < targetTrx - 2) {
    const neededTrx = Number(Math.max(5, targetTrx - sourceBal.trx).toFixed(2));
    const treasuryBal = await getTronBalance(treasury.address);

    if (treasuryBal.trx < neededTrx + 1.5) {
      await notifyAdminLowGasAlert(
        'TRON',
        treasuryBal.trx,
        'TRX',
        treasury.address,
        true,
        `Sweep pendente de $${sweepAmount.toFixed(2)} USDT (${sourceAddress}) bloqueado`
      ).catch(() => {});
      return {
        success: false,
        sourceWallet: sourceAddress,
        treasuryWallet: treasury.address,
        onChainBalance: sourceBal.usdt,
        error: `Saldo de TRX insuficiente na Tesouraria TRON para patrocinar o gás do sweep.`,
        hint: `Tesouraria tem ${treasuryBal.trx} TRX, mas são necessários ~${(neededTrx + 1.5).toFixed(1)} TRX para ativar/abastecer a carteira de origem.`
      };
    }

    const topUpRes = await sendTrx({
      toAddress: sourceAddress,
      amountTrx: neededTrx,
      privateKeyHex: treasury.privateKeyHex,
      skipBalanceCheck: true
    });
    if (!topUpRes.success) {
      return {
        success: false,
        sourceWallet: sourceAddress,
        treasuryWallet: treasury.address,
        onChainBalance: sourceBal.usdt,
        error: `Falha ao enviar TRX de gás da Tesouraria para a origem: ${topUpRes.error}`
      };
    }

    gasTopUpTxHash = topUpRes.txHash;
    gasTopUpTrx = neededTrx;

    // Aguarda a confirmação do TRX na carteira de origem antes de assinar a chamada TRC-20
    let ready = false;
    for (let attempt = 0; attempt < 8; attempt++) {
      await new Promise((r) => setTimeout(r, 1500));
      const updated = await getTronBalance(sourceAddress);
      if (updated.trx >= Math.min(12, targetTrx - 4)) {
        ready = true;
        break;
      }
    }
    if (!ready) {
      return {
        success: false,
        sourceWallet: sourceAddress,
        treasuryWallet: treasury.address,
        gasTopUpTxHash,
        gasTopUpTrx,
        onChainBalance: sourceBal.usdt,
        error: 'TRX de gás enviado, mas ainda aguardando confirmação na rede TRON.',
        hint: 'Aguarde 5 segundos e clique novamente em Transferir para concluir o sweep do USDT.'
      };
    }
  }

  const transferRes = await sendTronUsdt({
    toAddress: treasury.address,
    amount: sweepAmount,
    privateKeyHex: sourcePrivateKeyHex,
    minTrxRequired: Math.min(12, targetTrx - 4),
    sourceLabel: 'carteira de depósito TRON'
  });

  if (!transferRes.success) {
    return {
      success: false,
      sourceWallet: sourceAddress,
      treasuryWallet: treasury.address,
      gasTopUpTxHash,
      gasTopUpTrx,
      onChainBalance: sourceBal.usdt,
      error: transferRes.error || 'Falha ao transferir USDT TRC-20 para a Tesouraria.'
    };
  }

  return {
    success: true,
    amount: sweepAmount,
    txHash: transferRes.txHash,
    gasTopUpTxHash,
    gasTopUpTrx,
    sourceWallet: sourceAddress,
    treasuryWallet: treasury.address
  };
}

/**
 * Consulta o saldo de TRX e USDT TRC-20 de um endereço na rede TRON via TronGrid.
 * Inclui fallback via contrato inteligente para contas ainda não ativadas (0 TRX).
 */
export async function getTronBalance(tronAddress: string): Promise<{ trx: number; usdt: number }> {
  let trx = 0;
  let usdt = 0;
  let v1AccountOk = false;
  try {
    const res = await tronFetch(`https://api.trongrid.io/v1/accounts/${encodeURIComponent(tronAddress)}`);
    if (res.ok) {
      v1AccountOk = true;
      const data = await res.json();
      const acc = data?.data?.[0];
      if (acc) {
        trx = Number(((acc.balance || 0) / 1_000_000).toFixed(4));
        if (Array.isArray(acc.trc20)) {
          for (const item of acc.trc20) {
            if (item[TRON_USDT_CONTRACT]) {
              usdt = Number((Number(item[TRON_USDT_CONTRACT]) / 1_000_000).toFixed(6));
            }
          }
        }
      }
    }
  } catch {
    // fallback handled below
  }

  // Fallback 1: TronScan API oficial (retorna TRX + USDT mesmo quando TronGrid retorna HTTP 429)
  if (!v1AccountOk && isValidTronAddress(tronAddress)) {
    try {
      const scanKey = process.env.TRONSCAN_API_KEY;
      const scanRes = await fetch(
        `https://apilist.tronscanapi.com/api/accountv2?address=${encodeURIComponent(tronAddress)}`,
        {
          headers: {
            'Accept': 'application/json',
            ...(scanKey ? { 'TRON-PRO-API-KEY': scanKey } : {})
          }
        }
      );
      if (scanRes.ok) {
        const acc = await scanRes.json();
        if (typeof acc?.balance === 'number') {
          trx = Number((acc.balance / 1_000_000).toFixed(4));
        }
        const tokens = Array.isArray(acc?.withPriceTokens) ? acc.withPriceTokens : [];
        const usdtToken = tokens.find(
          (t: any) => t?.tokenId === TRON_USDT_CONTRACT || String(t?.tokenAbbr || '').toUpperCase() === 'USDT'
        );
        if (usdtToken?.balance !== undefined) {
          const dec = Number(usdtToken.tokenDecimal || 6);
          usdt = Number((Number(usdtToken.balance) / Math.pow(10, dec)).toFixed(6));
        }
        if (trx > 0 || usdt > 0) {
          return { trx, usdt };
        }
      }
    } catch { /* ignore and try fullnode fallback below */ }
  }

  // Fallback 2: saldo TRX via fullnode caso /v1/accounts tenha sofrido rate-limit (HTTP 429)
  if (!v1AccountOk && isValidTronAddress(tronAddress)) {
    try {
      const addrHex = Buffer.from(bs58.decode(tronAddress).subarray(0, 21)).toString('hex');
      const fullRes = await tronFetch('https://api.trongrid.io/wallet/getaccount', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: addrHex })
      });
      if (fullRes.ok) {
        const acc = await fullRes.json();
        if (typeof acc?.balance === 'number') {
          trx = Number((acc.balance / 1_000_000).toFixed(4));
        }
      }
    } catch { /* ignore */ }
  }

  if (usdt === 0) {
    usdt = await getTronTrc20UsdtBalance(tronAddress);
  }
  return { trx, usdt };
}

/**
 * Obtém ou deriva a chave da tesouraria TRON.
 */
export function getAdminTronKey(): { address: string; privateKeyHex: string } {
  if (process.env.ADMIN_PRIVATE_KEY_TRON) {
    const { address, cleanKey } = deriveTronAddressFromKey(process.env.ADMIN_PRIVATE_KEY_TRON);
    return { address, privateKeyHex: cleanKey };
  }
  return deriveTronDepositAddress(process.env.ADMIN_EMAIL || 'lucas@simoes.tec.br');
}
