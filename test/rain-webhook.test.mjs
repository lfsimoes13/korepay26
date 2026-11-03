import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

// Configura variáveis de ambiente mock para testes
process.env.SUPABASE_URL = 'https://mock.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock_service_role_key_for_tests';

// Mock do fetch global para simular as RPCs do Supabase de forma controlada
const originalFetch = global.fetch;
const processedTxs = new Set();
const userBalances = {
  'user_wealthy': 1000.00,
  'user_broke': 5.00
};

global.fetch = async (url, options = {}) => {
  const urlStr = String(url);

  // Mock RPC authorize_card_transaction
  if (urlStr.includes('/rpc/authorize_card_transaction')) {
    const body = JSON.parse(options.body || '{}');
    const txId = body.p_tx_id;
    const userId = body.p_user_id;
    const amount = body.p_amount;
    const fee = body.p_fee;
    const totalRequired = amount + fee;

    if (processedTxs.has(txId)) {
      return {
        ok: true,
        json: async () => ({ status: 'ALREADY_APPROVED', approved: true })
      };
    }

    const available = userBalances[userId] ?? 100.00;
    if (available < totalRequired) {
      return {
        ok: true,
        json: async () => ({
          status: 'DECLINED',
          approved: false,
          rejectionCode: 'INSUFFICIENT_FUNDS',
          available,
          required: totalRequired
        })
      };
    }

    processedTxs.add(txId);
    userBalances[userId] = available - totalRequired;

    return {
      ok: true,
      json: async () => ({
        status: 'APPROVED',
        approved: true,
        holdAmount: amount,
        totalReserved: totalRequired,
        newAvailable: userBalances[userId]
      })
    };
  }

  // Mock RPC reconcile_card_transaction
  if (urlStr.includes('/rpc/reconcile_card_transaction')) {
    const body = JSON.parse(options.body || '{}');
    return {
      ok: true,
      json: async () => ({
        status: body.p_action === 'REVERSAL' ? 'REVERSED' : 'SETTLED',
        action: body.p_action
      })
    };
  }

  // Mock REST users, cards, etc.
  if (urlStr.includes('/rest/v1/cards')) {
    return {
      ok: true,
      json: async () => [{ user_id: 'user_wealthy' }]
    };
  }

  return {
    ok: true,
    json: async () => []
  };
};

import handler from '../api/rain-webhook.js';

// Mock helper para simular requisições e respostas do Vercel/Node
function createMockHttp({ method = 'POST', headers = {}, body = '' }) {
  const req = {
    method,
    headers: { ...headers },
    body: typeof body === 'object' ? body : undefined,
    async *[Symbol.asyncIterator]() {
      if (typeof body === 'string') {
        yield Buffer.from(body, 'utf-8');
      } else if (Buffer.isBuffer(body)) {
        yield body;
      }
    }
  };

  const res = {
    statusCode: 200,
    headersSent: {},
    bodyData: null,
    setHeader(k, v) {
      this.headersSent[k.toLowerCase()] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.bodyData = data;
      return this;
    },
    end() {
      return this;
    }
  };

  return { req, res };
}

test('1. Assinatura Webhook: Rejeita com 401 quando a assinatura é inválida', async () => {
  const testKey = 'test_webhook_signing_key_12345';
  process.env.RAIN_WEBHOOK_SIGNING_KEY = testKey;

  const rawPayload = JSON.stringify({
    resource: 'transaction',
    action: 'requested',
    body: { id: 'tx_test_1', type: 'spend', spend: { amount: 1000 } }
  });

  const { req, res } = createMockHttp({
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'signature': 'invalid_forged_signature_hex'
    },
    body: rawPayload
  });

  await handler(req, res);
  assert.equal(res.statusCode, 401, 'Deve retornar status HTTP 401 para assinatura forjada');
  assert.equal(res.bodyData.success, false);
});

test('2. Assinatura Webhook: Aceita assinatura primária válida via HMAC-SHA256 do raw body', async () => {
  const testKey = 'test_webhook_signing_key_12345';
  process.env.RAIN_WEBHOOK_SIGNING_KEY = testKey;

  const rawPayload = JSON.stringify({
    resource: 'transaction',
    action: 'created',
    body: { id: 'tx_test_created_1' }
  });

  const validSignature = crypto.createHmac('sha256', testKey).update(rawPayload).digest('hex');

  const { req, res } = createMockHttp({
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'signature': validSignature
    },
    body: rawPayload
  });

  await handler(req, res);
  assert.equal(res.statusCode, 200, 'Deve retornar HTTP 200 com assinatura válida');
  assert.equal(res.bodyData.success, true);
});

test('3. Assinatura Webhook: Aceita Secondary-Signature durante rotação de chave', async () => {
  const testKey = 'test_webhook_signing_key_12345';
  process.env.RAIN_WEBHOOK_SIGNING_KEY = testKey;

  const rawPayload = JSON.stringify({
    resource: 'transaction',
    action: 'created',
    body: { id: 'tx_test_created_2' }
  });

  const validSignature = crypto.createHmac('sha256', testKey).update(rawPayload).digest('hex');

  const { req, res } = createMockHttp({
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'signature': 'old_invalid_key_signature',
      'secondary-signature': validSignature
    },
    body: rawPayload
  });

  await handler(req, res);
  assert.equal(res.statusCode, 200, 'Deve aprovar requisição contendo Secondary-Signature válida');
  assert.equal(res.bodyData.success, true);
});

test('4. Roteamento e Valores: Converte centavos para USD e recusa com HTTP 400 + rejectionCode', async () => {
  const testKey = 'test_webhook_signing_key_12345';
  process.env.RAIN_WEBHOOK_SIGNING_KEY = testKey;

  // Compra de $50,00 (5000 centavos) para usuário com saldo de $5.00
  const rawPayload = JSON.stringify({
    resource: 'transaction',
    action: 'requested',
    version: '1.1.0',
    body: {
      id: `tx_insufficient_${Date.now()}`,
      type: 'spend',
      spend: {
        amount: 5000, // $50.00 USD
        currency: 'usd',
        merchantName: 'Loja Eletrônicos',
        cardId: 'c683b809-0fe3-4a47-84e8-d1dd2fdb5e14',
        userId: 'user_broke' // Saldo $5.00
      }
    }
  });

  const validSignature = crypto.createHmac('sha256', testKey).update(rawPayload).digest('hex');

  const { req, res } = createMockHttp({
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'signature': validSignature
    },
    body: rawPayload
  });

  await handler(req, res);

  assert.equal(res.statusCode, 400, 'A recusa por saldo insuficiente DEVE retornar status não-2xx (HTTP 400)');
  assert.equal(res.bodyData.success, false, 'success deve ser false na recusa');
  assert.equal(res.bodyData.rejectionCode, 'INSUFFICIENT_FUNDS', 'Deve incluir rejectionCode INSUFFICIENT_FUNDS para a Visa');
});

test('5. Autorização Aprovada: Retorna HTTP 200 { success: true } com saldo suficiente', async () => {
  const testKey = 'test_webhook_signing_key_12345';
  process.env.RAIN_WEBHOOK_SIGNING_KEY = testKey;

  const txId = `tx_approved_${Date.now()}`;
  // Compra de $25,00 (2500 centavos) para usuário com saldo de $1000.00
  const rawPayload = JSON.stringify({
    resource: 'transaction',
    action: 'requested',
    version: '1.1.0',
    body: {
      id: txId,
      type: 'spend',
      spend: {
        amount: 2500, // $25.00 USD
        currency: 'usd',
        merchantName: 'Padaria Cafe',
        cardId: 'c683b809-0fe3-4a47-84e8-d1dd2fdb5e14',
        userId: 'user_wealthy'
      }
    }
  });

  const validSignature = crypto.createHmac('sha256', testKey).update(rawPayload).digest('hex');

  const { req, res } = createMockHttp({
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'signature': validSignature
    },
    body: rawPayload
  });

  await handler(req, res);

  assert.equal(res.statusCode, 200, 'Aprovação DEVE retornar HTTP 200');
  assert.equal(res.bodyData.success, true);
  assert.equal(res.bodyData.status, 'APPROVED');
  assert.equal(res.bodyData.transactionId, txId);
});

test('6. Idempotência: Repetição da mesma transação retorna aprovação sem debitar novamente', async () => {
  const testKey = 'test_webhook_signing_key_12345';
  process.env.RAIN_WEBHOOK_SIGNING_KEY = testKey;

  const txId = `tx_idempotent_test`;
  processedTxs.add(txId); // Simula transação já aprovada

  const rawPayload = JSON.stringify({
    resource: 'transaction',
    action: 'requested',
    version: '1.1.0',
    body: {
      id: txId,
      type: 'spend',
      spend: {
        amount: 3000,
        currency: 'usd',
        merchantName: 'Supermercado',
        cardId: 'c683b809-0fe3-4a47-84e8-d1dd2fdb5e14',
        userId: 'user_wealthy'
      }
    }
  });

  const validSignature = crypto.createHmac('sha256', testKey).update(rawPayload).digest('hex');

  const { req, res } = createMockHttp({
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'signature': validSignature
    },
    body: rawPayload
  });

  await handler(req, res);

  assert.equal(res.statusCode, 200, 'Replay idempotente deve retornar HTTP 200');
  assert.equal(res.bodyData.success, true);
});

test('7. Ciclo de Vida: Reconhece transaction.updated com reversão de compra', async () => {
  const testKey = 'test_webhook_signing_key_12345';
  process.env.RAIN_WEBHOOK_SIGNING_KEY = testKey;

  const rawPayload = JSON.stringify({
    resource: 'transaction',
    action: 'updated',
    body: {
      id: 'tx_reversal_test_1',
      status: 'reversed',
      spend: {
        status: 'reversed',
        merchantName: 'Hotel Cancelamento'
      }
    }
  });

  const validSignature = crypto.createHmac('sha256', testKey).update(rawPayload).digest('hex');

  const { req, res } = createMockHttp({
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'signature': validSignature
    },
    body: rawPayload
  });

  await handler(req, res);
  assert.equal(res.statusCode, 200, 'Deve retornar HTTP 200 confirmando o recebimento da reversão');
  assert.equal(res.bodyData.success, true);
});
