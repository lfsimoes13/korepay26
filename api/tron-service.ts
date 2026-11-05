import crypto from 'crypto';
import { privateKeyToAddress } from 'viem/accounts';
import bs58 from 'bs58';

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

/**
 * Consulta a API oficial do TronGrid para detectar transferências TRC-20 USDT recebidas no endereço.
 */
export async function checkTronUsdtDeposit(tronAddress: string): Promise<TronTransaction[]> {
  try {
    const url = `https://api.trongrid.io/v1/accounts/${encodeURIComponent(tronAddress)}/transactions/trc20?contract_address=${TRON_USDT_CONTRACT}&only_to=true&limit=20`;
    const res = await fetch(url, {
      headers: {
        'Accept': 'application/json'
      }
    });

    if (!res.ok) {
      console.warn(`[TronGrid] API retornou HTTP ${res.status} para endereço ${tronAddress}`);
      return [];
    }

    const data = await res.json();
    if (!data.success || !Array.isArray(data.data)) {
      return [];
    }

    const results: TronTransaction[] = [];
    for (const item of data.data) {
      // Confirma que o destinatário e o contrato batem com o esperado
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
  } catch (err: any) {
    console.error('[TronGrid] Erro ao consultar transações TRC20:', err.message);
    return [];
  }
}

/**
 * Executa uma transferência de USDT TRC-20 na rede TRON para um endereço de destino.
 */
export async function sendTronUsdt({
  toAddress,
  amount,
  privateKeyHex
}: {
  toAddress: string;
  amount: number;
  privateKeyHex?: string;
}): Promise<{ success: boolean; txHash: string; simulated?: boolean; error?: string }> {
  if (!isValidTronAddress(toAddress)) {
    return { success: false, txHash: '', error: 'Endereço TRON inválido. Deve começar com T e ter 34 caracteres válidos.' };
  }

  const keyHex = privateKeyHex || process.env.ADMIN_PRIVATE_KEY_TRON || getAdminTronKey().privateKeyHex;

  if (!keyHex) {
    return { success: false, txHash: '', error: 'Chave privada da Tesouraria TRON não configurada.' };
  }

  try {
    const cleanKey = keyHex.startsWith('0x') ? keyHex.slice(2) : keyHex;
    // Deriva endereço da chave fornecida
    const ethAddress = privateKeyToAddress(`0x${cleanKey}`);
    const ethBytes = Buffer.from(ethAddress.slice(2), 'hex');
    const senderBytes = Buffer.concat([Buffer.from([0x41]), ethBytes]);
    const senderHash1 = crypto.createHash('sha256').update(senderBytes).digest();
    const senderHash2 = crypto.createHash('sha256').update(senderHash1).digest();
    const senderFull = Buffer.concat([senderBytes, senderHash2.subarray(0, 4)]);
    const senderAddress = bs58.encode(senderFull);

    // Valida saldo de USDT e TRX antes de tentar transacionar
    const balance = await getTronBalance(senderAddress);
    if (balance.usdt < amount) {
      return {
        success: false,
        txHash: '',
        error: `Saldo insuficiente de USDT na Tesouraria TRON (${balance.usdt} USDT disponível, necessário ${amount} USDT).`
      };
    }
    if (balance.trx < 15) {
      return {
        success: false,
        txHash: '',
        error: `Saldo de TRX insuficiente na Tesouraria TRON para taxas de energia (${balance.trx} TRX disponível, necessário ~15 TRX).`
      };
    }

    const ownerHex = Buffer.from(senderBytes).toString('hex');
    const contractBytes = bs58.decode(TRON_USDT_CONTRACT).subarray(0, 21);
    const contractHex = Buffer.from(contractBytes).toString('hex');

    const toBytes = bs58.decode(toAddress).subarray(0, 21);
    const toHexWithout41 = Buffer.from(toBytes.subarray(1)).toString('hex'); // 20 bytes
    const paramTo = toHexWithout41.padStart(64, '0');
    const rawAmount = BigInt(Math.round(amount * 1_000_000));
    const paramAmount = rawAmount.toString(16).padStart(64, '0');
    const parameter = paramTo + paramAmount;

    const triggerRes = await fetch('https://api.trongrid.io/wallet/triggersmartcontract', {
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
        error: triggerData.result?.message || 'Falha ao estimar/construir transação na rede TRON.'
      };
    }

    const tx = triggerData.transaction;
    const { secp256k1 } = await import('@noble/curves/secp256k1');
    const sig = secp256k1.sign(tx.txID, cleanKey);
    const rHex = sig.r.toString(16).padStart(64, '0');
    const sHex = sig.s.toString(16).padStart(64, '0');
    const vHex = sig.recovery.toString(16).padStart(2, '0');
    tx.signature = [rHex + sHex + vHex];

    const broadcastRes = await fetch('https://api.trongrid.io/wallet/broadcasttransaction', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tx)
    });
    const broadcastData = await broadcastRes.json();

    if (broadcastData.result === true) {
      console.log(`[sendTronUsdt] Transação TRC-20 confirmada on-chain: ${tx.txID}`);
      return { success: true, txHash: tx.txID, simulated: false };
    } else {
      console.error('[sendTronUsdt] Broadcast TronGrid falhou:', broadcastData);
      return {
        success: false,
        txHash: '',
        error: broadcastData.message || 'Falha no broadcast da transação na rede TRON.'
      };
    }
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
 * Consulta o saldo de TRX e USDT TRC-20 de um endereço na rede TRON via TronGrid.
 */
export async function getTronBalance(tronAddress: string): Promise<{ trx: number; usdt: number }> {
  try {
    const res = await fetch(`https://api.trongrid.io/v1/accounts/${encodeURIComponent(tronAddress)}`);
    if (!res.ok) return { trx: 0, usdt: 0 };
    const data = await res.json();
    if (!data.data || !data.data[0]) return { trx: 0, usdt: 0 };
    const acc = data.data[0];
    const trx = Number(((acc.balance || 0) / 1_000_000).toFixed(4));
    let usdt = 0;
    if (Array.isArray(acc.trc20)) {
      for (const item of acc.trc20) {
        if (item[TRON_USDT_CONTRACT]) {
          usdt = Number((Number(item[TRON_USDT_CONTRACT]) / 1_000_000).toFixed(2));
        }
      }
    }
    return { trx, usdt };
  } catch (e) {
    return { trx: 0, usdt: 0 };
  }
}

/**
 * Obtém ou deriva a chave da tesouraria TRON.
 */
export function getAdminTronKey(): { address: string; privateKeyHex: string } {
  if (process.env.ADMIN_PRIVATE_KEY_TRON) {
    const cleanKey = process.env.ADMIN_PRIVATE_KEY_TRON.startsWith('0x')
      ? process.env.ADMIN_PRIVATE_KEY_TRON.slice(2)
      : process.env.ADMIN_PRIVATE_KEY_TRON;
    const ethAddress = privateKeyToAddress(`0x${cleanKey}`);
    const ethBytes = Buffer.from(ethAddress.slice(2), 'hex');
    const tronBytes = Buffer.concat([Buffer.from([0x41]), ethBytes]);
    const hash1 = crypto.createHash('sha256').update(tronBytes).digest();
    const hash2 = crypto.createHash('sha256').update(hash1).digest();
    const checksum = hash2.subarray(0, 4);
    const address = bs58.encode(Buffer.concat([tronBytes, checksum]));
    return { address, privateKeyHex: cleanKey };
  }
  return deriveTronDepositAddress(process.env.ADMIN_EMAIL || 'lucas@simoes.tec.br');
}
