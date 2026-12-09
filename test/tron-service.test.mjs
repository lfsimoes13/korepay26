import test from 'node:test';
import assert from 'node:assert/strict';
import bs58 from 'bs58';
import { deriveTronDepositAddress, checkTronUsdtDeposit, TRON_USDT_CONTRACT, isValidTronAddress, sendTronUsdt, getTronBalance, sweepTronUsdtToTreasury, getAdminTronKey } from '../api/tron-service.ts';

test('TRON Address Derivation — Generates valid TRON mainnet Base58Check address', () => {
  const user1 = 'did:privy:cmw26uk7a00x00gl59b7v4csx';
  const { address: addr1, privateKeyHex: key1 } = deriveTronDepositAddress(user1);

  // Deve iniciar com 'T' (padrão TRON mainnet)
  assert.equal(addr1.startsWith('T'), true, 'Endereço TRON deve começar com a letra T');
  // Deve ter 34 caracteres
  assert.equal(addr1.length, 34, 'Endereço TRON deve ter exatamente 34 caracteres');
  assert.ok(key1, 'Chave privada deve estar presente');

  // Decodificação Base58Check deve ter 25 bytes: prefixo 0x41 + 20 bytes eth address + 4 bytes checksum
  const decoded = bs58.decode(addr1);
  assert.equal(decoded.length, 25, 'Decodificação Base58 deve ter 25 bytes (21 payload + 4 checksum)');
  assert.equal(decoded[0], 0x41, 'Primeiro byte deve ser 0x41 (TRON address prefix)');

  // Determinismo: o mesmo userId deve gerar exatamente o mesmo endereço
  const { address: addr1Repeat } = deriveTronDepositAddress(user1);
  assert.equal(addr1, addr1Repeat, 'Derivação deve ser 100% determinística para o mesmo userId');

  // Usuários diferentes devem ter endereços diferentes
  const user2 = 'did:privy:cmw26v02h00ku0hl84x87ycnt';
  const { address: addr2 } = deriveTronDepositAddress(user2);
  assert.notEqual(addr1, addr2, 'Usuários distintos devem ter endereços TRON distintos');
  assert.equal(addr2.startsWith('T'), true);
  assert.equal(addr2.length, 34);
});

test('TRON Address Validation — isValidTronAddress correctly validates addresses', () => {
  // Endereços TRON válidos
  assert.equal(isValidTronAddress('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'), true);
  assert.equal(isValidTronAddress('TC9VjxpbKWmhi7W9mgDR8M4pepz3ne2EdA'), true);
  assert.equal(isValidTronAddress('TZAsMp1PZVf57gLkNCDaiXH3aAa4RiJ6mh'), true);

  // Endereços inválidos
  assert.equal(isValidTronAddress(''), false);
  assert.equal(isValidTronAddress('7FSFD7DxF6DXq61Ce9oXtLRv2wzXbk8mWBTnWGi3jkRv'), false); // Solana address
  assert.equal(isValidTronAddress('0x14791697260E4c9A71f18484C9f997B308e59325'), false); // Ethereum address
  assert.equal(isValidTronAddress('TShort'), false);
  assert.equal(isValidTronAddress('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6X'), false); // Bad checksum
});

test('TRON checkTronUsdtDeposit — Correctly filters USDT TRC-20 transactions', async () => {
  const originalFetch = global.fetch;
  const targetAddress = 'TYsbLvhg7514Uf4Q4kQYc14a24Wd7k8v9A';

  try {
    global.fetch = async (url) => {
      const urlStr = String(url);
      if (urlStr.includes('api.trongrid.io')) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: [
              {
                transaction_id: 'tx_tron_001',
                from: 'TFromWallet1111111111111111111111111',
                to: targetAddress,
                value: '50000000', // 50 USDT
                token_info: {
                  symbol: 'USDT',
                  address: TRON_USDT_CONTRACT,
                  decimals: 6
                },
                block_timestamp: 1730000000000
              },
              {
                transaction_id: 'tx_tron_002_other_token',
                from: 'TFromWallet2222222222222222222222222',
                to: targetAddress,
                value: '1000000',
                token_info: {
                  symbol: 'OTHER',
                  address: 'TOtherContractAddress1111111111111111111',
                  decimals: 6
                },
                block_timestamp: 1730000001000
              }
            ]
          })
        };
      }
      return { ok: false, status: 404 };
    };

    const results = await checkTronUsdtDeposit(targetAddress);
    assert.equal(results.length, 1, 'Deve retornar apenas a transação USDT TRC-20 válida');
    assert.equal(results[0].txId, 'tx_tron_001');
    assert.equal(results[0].amount, 50.0);
    assert.equal(results[0].to, targetAddress);
  } finally {
    global.fetch = originalFetch;
  }
});

test('TRON sendTronUsdt — Rejects invalid addresses and insufficient treasury balance safely', async () => {
  // Endereço inválido é rejeitado
  const invalidRes = await sendTronUsdt({ toAddress: 'invalid_addr', amount: 10 });
  assert.equal(invalidRes.success, false);
  assert.ok(invalidRes.error);

  // Sem saldo suficiente on-chain na Tesouraria, a transação deve falhar com segurança (sem estornar/debitar simulado)
  const insufficientRes = await sendTronUsdt({
    toAddress: 'TC9VjxpbKWmhi7W9mgDR8M4pepz3ne2EdA',
    amount: 1000000
  });
  assert.equal(insufficientRes.success, false);
  assert.ok(insufficientRes.error?.includes('insuficiente'));
});

test('TRON getTronBalance — Reads exact 6-decimal USDT via balanceOf even when account has 0 TRX (unactivated)', async () => {
  const originalFetch = global.fetch;
  try {
    global.fetch = async (url) => {
      const urlStr = String(url);
      if (urlStr.includes('/v1/accounts/')) {
        return { ok: true, json: async () => ({ success: true, data: [] }) };
      }
      if (urlStr.includes('/wallet/triggerconstantcontract')) {
        const hex = (816130484).toString(16).padStart(64, '0');
        return {
          ok: true,
          json: async () => ({ constant_result: [hex] })
        };
      }
      return { ok: false, status: 404 };
    };

    const bal = await getTronBalance('TZAsMp1PZVf57gLkNCDaiXH3aAa4RiJ6mh');
    assert.equal(bal.trx, 0);
    assert.equal(bal.usdt, 816.130484);
  } finally {
    global.fetch = originalFetch;
  }
});

test('TRON sweepTronUsdtToTreasury — Rejects self-treasury and zero-balance sweeps safely', async () => {
  const treasury = getAdminTronKey();
  const selfRes = await sweepTronUsdtToTreasury({
    sourceAddress: treasury.address,
    sourcePrivateKeyHex: treasury.privateKeyHex
  });
  assert.equal(selfRes.success, false);
  assert.ok(selfRes.error?.includes('própria Tesouraria'));

  const invalidRes = await sweepTronUsdtToTreasury({
    sourceAddress: 'invalid',
    sourcePrivateKeyHex: treasury.privateKeyHex
  });
  assert.equal(invalidRes.success, false);
  assert.ok(invalidRes.error?.includes('inválido'));
});
