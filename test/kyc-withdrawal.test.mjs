import test from 'node:test';
import assert from 'node:assert/strict';
import { requireApprovedKyc } from '../api/auth-middleware.ts';

test('KYC gate allows only approved accounts and fails closed', async (t) => {
  const originalFetch = globalThis.fetch;
  const previousKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only';
  try {
    for (const status of ['APPROVED', 'PENDING', 'REJECTED', 'REVIEW', null, undefined, 'approved']) {
      await t.test(`status ${status}`, async () => {
        globalThis.fetch = async (url) => {
          assert.match(url, /id=eq.did%3Aprivy%3Asender/);
          return { ok: true, json: async () => [{ kyc_status: status }] };
        };
        const res = { status(n) { this.code = n; return this; }, json(body) { this.body = body; return this; } };
        assert.equal(await requireApprovedKyc('did:privy:sender', res), status === 'APPROVED');
        if (status !== 'APPROVED') { assert.equal(res.code, 403); assert.equal(res.body.code, 'KYC_REQUIRED'); }
      });
    }
    for (const [label, reply, expected] of [
      ['missing user', async () => ({ ok: true, json: async () => [] }), 403],
      ['database error', async () => ({ ok: false }), 503],
      ['network error', async () => { throw new Error('offline'); }, 503],
      ['malformed response', async () => ({ ok: true, json: async () => ({}) }), 503],
    ]) {
      await t.test(label, async () => {
        globalThis.fetch = reply;
        const res = { status(n) { this.code = n; return this; }, json() { return this; } };
        assert.equal(await requireApprovedKyc('sender', res), false);
        assert.equal(res.code, expected);
      });
    }
  } finally {
    globalThis.fetch = originalFetch;
    if (previousKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousKey;
  }
});
