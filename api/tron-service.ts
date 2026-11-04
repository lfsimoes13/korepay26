import crypto from 'crypto';
import { privateKeyToAddress } from 'viem/accounts';
import bs58 from 'bs58';

export const TRON_USDT_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';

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
