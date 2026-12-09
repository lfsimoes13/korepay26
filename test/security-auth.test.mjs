import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import rainGatewayHandler from '../api/rain-gateway.ts';
import sumsubWebhookHandler from '../api/sumsub-webhook.ts';
import sweeperHandler from '../api/sweeper.ts';
import { isOwnerOrAdmin, applyCors, extractVerifiedEmailFromIdToken } from '../api/auth-middleware.ts';

function createMockRes() {
  const headers = {};
  return {
    statusCode: 200,
    body: null,
    headers,
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    end() {
      return this;
    }
  };
}

test('1. rain-gateway bloqueia chamadas sem token com 401 e desativa debug-env-addresses', async () => {
  const reqDebug = { method: 'GET', headers: {}, query: { action: 'debug-env-addresses' } };
  const resDebug = createMockRes();
  await rainGatewayHandler(reqDebug, resDebug);
  assert.equal(resDebug.statusCode, 404);

  const reqAdmin = { method: 'GET', headers: {}, query: { action: 'get-admin-tron-treasury' } };
  const resAdmin = createMockRes();
  await rainGatewayHandler(reqAdmin, resAdmin);
  assert.equal(resAdmin.statusCode, 401);

  const reqWithdraw = {
    method: 'POST',
    headers: {},
    query: {},
    body: { action: 'withdraw', userId: 'did:privy:victim', recipientAddress: 'T123', amount: 100 }
  };
  const resWithdraw = createMockRes();
  await rainGatewayHandler(reqWithdraw, resWithdraw);
  assert.equal(resWithdraw.statusCode, 401);
});

test('2. sumsub-webhook rejeita com 401 quando assinatura HMAC é ausente ou inválida', async () => {
  const prevSecret = process.env.SUMSUB_WEBHOOK_SECRET;
  process.env.SUMSUB_WEBHOOK_SECRET = 'test_sumsub_secret_123';

  try {
    // Sem assinatura -> 401
    const resNoSig = createMockRes();
    await sumsubWebhookHandler({
      method: 'POST',
      headers: {},
      body: { type: 'applicantReviewed', externalUserId: 'usr_1', reviewResult: { reviewAnswer: 'GREEN' } }
    }, resNoSig);
    assert.equal(resNoSig.statusCode, 401);

    // Assinatura inválida -> 401
    const resBadSig = createMockRes();
    await sumsubWebhookHandler({
      method: 'POST',
      headers: { 'x-payload-signature': 'deadbeef' },
      body: { type: 'applicantReviewed', externalUserId: 'usr_1', reviewResult: { reviewAnswer: 'GREEN' } }
    }, resBadSig);
    assert.equal(resBadSig.statusCode, 401);

    // Assinatura válida -> 200
    const body = { type: 'applicantPending', externalUserId: 'usr_1' };
    const validSig = crypto
      .createHmac('sha256', process.env.SUMSUB_WEBHOOK_SECRET)
      .update(JSON.stringify(body))
      .digest('hex');

    const resOk = createMockRes();
    await sumsubWebhookHandler({
      method: 'POST',
      headers: { 'x-payload-signature': validSig },
      body
    }, resOk);
    assert.equal(resOk.statusCode, 200);
  } finally {
    if (prevSecret === undefined) delete process.env.SUMSUB_WEBHOOK_SECRET;
    else process.env.SUMSUB_WEBHOOK_SECRET = prevSecret;
  }
});

test('3. isOwnerOrAdmin bloqueia IDOR de outro usuário e permite dono ou admin', () => {
  const normalUser = {
    userId: 'did:privy:userA',
    email: 'usera@example.com',
    rainUserId: 'rain_A',
    isAdmin: false
  };
  assert.equal(isOwnerOrAdmin(normalUser, 'did:privy:userA'), true);
  assert.equal(isOwnerOrAdmin(normalUser, 'user_did:privy:userA'), true);
  assert.equal(isOwnerOrAdmin(normalUser, 'usera@example.com'), true);
  assert.equal(isOwnerOrAdmin(normalUser, 'rain_A'), true);
  assert.equal(isOwnerOrAdmin(normalUser, 'did:privy:userB'), false);
  assert.equal(isOwnerOrAdmin(normalUser, 'victim@example.com'), false);

  const adminUser = {
    userId: 'did:privy:admin1',
    email: 'luca@simoes.tec.br',
    rainUserId: '',
    isAdmin: true
  };
  assert.equal(isOwnerOrAdmin(adminUser, 'did:privy:userB'), true);
});

test('4. applyCors permite domínio oficial e restringe origens desconhecidas', () => {
  const resOfficial = createMockRes();
  applyCors({ method: 'GET', headers: { origin: 'https://lcweb3.vercel.app' } }, resOfficial);
  assert.equal(resOfficial.headers['access-control-allow-origin'], 'https://lcweb3.vercel.app');
  assert.ok(resOfficial.headers['access-control-allow-headers'].includes('Authorization'));
  assert.ok(resOfficial.headers['access-control-allow-headers'].includes('X-Privy-Id-Token'));

  const resEvil = createMockRes();
  applyCors({ method: 'GET', headers: { origin: 'https://evil-phishing.com' } }, resEvil);
  assert.equal(resEvil.headers['access-control-allow-origin'], undefined);
});

test('5. sweeper exige autorização em produção', async () => {
  const prevEnv = process.env.NODE_ENV;
  const prevCron = process.env.CRON_SECRET;
  process.env.NODE_ENV = 'production';
  process.env.CRON_SECRET = 'cron_secret_xyz';

  try {
    const resUnauth = createMockRes();
    await sweeperHandler({ method: 'GET', headers: { 'x-vercel-cron': '1' } }, resUnauth);
    assert.equal(resUnauth.statusCode, 401);
  } finally {
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
    if (prevCron === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCron;
  }
});

test('6. extractVerifiedEmailFromIdToken rejeita tokens não assinados ou forjados', async () => {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ sub: 'did:privy:attacker', email: 'lucas@simoes.tec.br' })
  ).toString('base64url');
  const unsignedToken = `${header}.${payload}.`;

  const email = await extractVerifiedEmailFromIdToken(
    unsignedToken,
    'did:privy:attacker',
    'cm_test_app_id'
  );
  assert.equal(email, '');
});
