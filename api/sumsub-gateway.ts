import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';
import { upsertUser, updateUserKycStatus, getUserKycStatus } from './ledger-service.js';

// ─── Credenciais Sumsub (use variáveis de ambiente na Vercel) ───────────────
const SUMSUB_APP_TOKEN =
  process.env.SUMSUB_APP_TOKEN ||
  'sbx:8mhJRRdHM1Z2XgIWhQ3ynv0Y.ln2qTSfBl07r9xk62U0U7HfGLlEmZbH6';
const SUMSUB_SECRET_KEY =
  process.env.SUMSUB_SECRET_KEY || 'oceo5A5FVBPFEe0PgrG6wF9WJhdhHSUr';
// Webhook signing secret (diferente da API Secret — gerado no painel Sumsub → Webhooks)
const SUMSUB_WEBHOOK_SECRET =
  process.env.SUMSUB_WEBHOOK_SECRET || 'H3VJBgGnkU_wUTcMKD0IIAjaZOn';
const SUMSUB_BASE_URL = 'https://api.sumsub.com';
const SUMSUB_LEVEL_NAME = process.env.SUMSUB_LEVEL_NAME || 'basic-kyc-level';


// ─── Assinatura HMAC-SHA256 para autenticação na API Sumsub ─────────────────
function buildSumsubHeaders(method: string, path: string, bodyStr: string) {
  const ts = Math.floor(Date.now() / 1000);
  const data = `${ts}${method.toUpperCase()}${path}${bodyStr}`;
  const sig = crypto.createHmac('sha256', SUMSUB_SECRET_KEY).update(data).digest('hex');
  return {
    'X-App-Token': SUMSUB_APP_TOKEN,
    'X-App-Access-Sig': sig,
    'X-App-Access-Ts': String(ts),
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
}

async function sumsubRequest<T = any>(method: string, path: string, body?: any): Promise<T> {
  const bodyStr = body ? JSON.stringify(body) : '';
  const headers = buildSumsubHeaders(method, path, bodyStr);
  const res = await fetch(`${SUMSUB_BASE_URL}${path}`, {
    method,
    headers,
    body: bodyStr || undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Sumsub ${method} ${path} → ${res.status}: ${text}`);
  return JSON.parse(text) as T;
}

// ─── Handler principal ────────────────────────────────────────────────────────
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  // ── Sumsub webhook (chegam via POST sem "action" no body, mas com cabeçalho especial) ──
  // Rain e Sumsub ambos usam esta rota; distinguimos pelo header x-payload-digest
  if (req.method === 'POST' && req.headers['x-payload-digest']) {
    const payloadSig = req.headers['x-payload-digest'] as string;
    const rawBody = JSON.stringify(req.body);
    const expected = crypto
      .createHmac('sha256', SUMSUB_WEBHOOK_SECRET)
      .update(rawBody)
      .digest('hex');

    if (payloadSig !== expected) {
      console.warn('[Sumsub Webhook] Assinatura inválida!');
      return res.status(401).json({ error: 'Invalid webhook signature.' });
    }

    const event = req.body as any;
    console.log('[Sumsub Webhook] Event type:', event.type, '| userId:', event.externalUserId);

    const externalUserId = event.externalUserId as string | undefined;
    const reviewAnswer = event?.reviewResult?.reviewAnswer as string | undefined;

    if (externalUserId && reviewAnswer) {
      let kycStatus = 'PENDING';
      if (reviewAnswer === 'GREEN') kycStatus = 'APPROVED';
      else if (reviewAnswer === 'RED') kycStatus = 'REJECTED';
      await updateUserKycStatus(externalUserId, kycStatus);
      console.log(`[Sumsub Webhook] KYC atualizado → ${externalUserId}: ${kycStatus}`);
    }

    return res.status(200).json({ received: true });
  }

  const action = req.method === 'GET'
    ? (req.query.action as string)
    : (req.body?.action as string);

  if (!action) return res.status(400).json({ error: 'Parâmetro action é obrigatório.' });

  // ── Gera token de acesso para o SDK Web do Sumsub + registra usuário ──────
  if (action === 'get-kyc-token') {
    const { userId, email } = req.body || {};
    if (!userId) return res.status(400).json({ error: 'userId é obrigatório.' });

    try {
      // 1. Registra usuário no Supabase se ainda não existir
      await upsertUser(email || userId);

      // 2. Busca status atual antes de gerar token
      const currentStatus = await getUserKycStatus(email || userId);

      // 3. Gera access token para o SDK
      const path = `/resources/accessTokens?userId=${encodeURIComponent(userId)}&levelName=${SUMSUB_LEVEL_NAME}&ttlInSecs=1800`;
      const data = await sumsubRequest<{ token: string; userId: string; expiresAt: string }>(
        'POST', path
      );

      return res.status(200).json({
        token: data.token,
        userId,
        kycStatus: currentStatus,
        expiresAt: data.expiresAt,
      });
    } catch (err: any) {
      console.error('[Sumsub] get-kyc-token error:', err.message);
      return res.status(500).json({ error: 'Falha ao gerar token KYC.', detail: err.message });
    }
  }

  // ── Consulta status KYC diretamente na API do Sumsub ─────────────────────
  if (action === 'get-kyc-status') {
    const userId = (req.query.userId || req.body?.userId) as string;
    const email = (req.query.email || req.body?.email) as string;
    if (!userId && !email) return res.status(400).json({ error: 'userId ou email é obrigatório.' });

    try {
      const id = userId || email;
      // Tenta buscar o aplicante pelo externalUserId
      const path = `/resources/applicants/-;externalUserId=${encodeURIComponent(id)}/one`;
      let kycStatus = 'PENDING';
      try {
        const data = await sumsubRequest<any>('GET', path);
        const reviewStatus = data?.review?.reviewStatus;
        const reviewAnswer = data?.review?.reviewResult?.reviewAnswer;
        if (reviewStatus === 'completed' && reviewAnswer === 'GREEN') kycStatus = 'APPROVED';
        else if (reviewStatus === 'completed' && reviewAnswer === 'RED') kycStatus = 'REJECTED';
        else if (reviewStatus === 'pending') kycStatus = 'UNDER_REVIEW';
      } catch {
        // Aplicante ainda não existe no Sumsub — retorna PENDING
        kycStatus = 'PENDING';
      }

      // Persiste no Supabase
      if (email) await updateUserKycStatus(email, kycStatus);

      return res.status(200).json({ kycStatus });
    } catch (err: any) {
      console.error('[Sumsub] get-kyc-status error:', err.message);
      return res.status(200).json({ kycStatus: 'PENDING' });
    }
  }

  return res.status(404).json({ error: `Ação '${action}' não encontrada.` });
}
