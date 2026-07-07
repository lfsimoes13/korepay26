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
let SUMSUB_LEVEL_NAME = process.env.SUMSUB_LEVEL_NAME || 'id-and-liveness';
if (SUMSUB_LEVEL_NAME === 'basic-kyc-level') {
  SUMSUB_LEVEL_NAME = 'id-and-liveness';
}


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
  const incomingSig = (req.headers['x-payload-digest'] || req.headers['x-payload-signature'] || req.headers['x-signature'] || req.headers['signature']) as string;
  
  if (req.method === 'POST' && incomingSig) {
    const rawBody = JSON.stringify(req.body);
    const expected = crypto
      .createHmac('sha256', SUMSUB_WEBHOOK_SECRET)
      .update(rawBody)
      .digest('hex');

    if (incomingSig !== expected) {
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

      // Se aprovado, cadastra na Rain automaticamente buscando dados do Sumsub
      if (kycStatus === 'APPROVED' && event.applicantId) {
        try {
          console.log(`[Sumsub Webhook] Buscando detalhes do aplicante ${event.applicantId} no Sumsub...`);
          const applicant = await sumsubRequest<any>('GET', `/resources/applicants/${event.applicantId}/one`);
          
          const info = applicant?.info || {};
          const doc = info.idDocs?.[0] || {};
          const address = info.addresses?.[0] || {};

          const userData = {
            firstName: info.firstName || 'Membro',
            lastName: info.lastName || 'Corporativo',
            email: externalUserId,
            phone: info.phone || '+5511999999999',
            dateOfBirth: info.dob || '1990-01-01',
            address: {
              street: address.street || 'Avenida Paulista, 1000',
              city: address.city || 'São Paulo',
              state: address.state || 'SP',
              postalCode: address.postCode || '01310-100',
              country: 'BR'
            },
            document: {
              type: 'CPF',
              number: doc.number || '12345678909'
            }
          };

          const rainApiUrl = process.env.RAIN_API_URL || 'https://api-dev.raincards.xyz/v1';
          const rainApiKey = process.env.RAIN_API_KEY || '6ea673fb5761b8a9a761367c72324809e01eee29';

          console.log(`[Sumsub Webhook] Iniciando registro de Authorized User na Rain para ${externalUserId}...`);
          const rainRes = await fetch(`${rainApiUrl}/issuing/applications/user/initiate`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${rainApiKey}`
            },
            body: JSON.stringify(userData)
          });

          if (rainRes.ok) {
            const rainUser = await rainRes.json();
            if (rainUser.id) {
              const SUPABASE_URL = process.env.SUPABASE_URL || 'https://elibcknfuogqbiljpofx.supabase.co';
              const SUPABASE_KEY = process.env.SUPABASE_KEY || 'sb_publishable_Snz7ri8M0h3VJIo-AeY3UA_xY9-Ragc';
              
              await fetch(`${SUPABASE_URL}/rest/v1/users?email=eq.${encodeURIComponent(externalUserId)}`, {
                method: 'PATCH',
                headers: {
                  'Content-Type': 'application/json',
                  'apikey': SUPABASE_KEY,
                  'Authorization': `Bearer ${SUPABASE_KEY}`
                },
                body: JSON.stringify({ rain_user_id: rainUser.id })
              });
              console.log(`[Sumsub Webhook] Cadastro concluído e rain_user_id associado: ${rainUser.id}`);
            }
          } else {
            const errTxt = await rainRes.text();
            console.error('[Sumsub Webhook] Erro ao cadastrar na Rain:', errTxt);
          }
        } catch (rainErr: any) {
          console.error('[Sumsub Webhook] Erro na integração Sumsub -> Rain:', rainErr.message);
        }
      }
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
      const userIdentifier = email || userId;
      // 1. Registra usuário no Supabase se ainda não existir
      await upsertUser(userIdentifier);

      // 2. Busca status atual e rain_user_id no Supabase
      const SUPABASE_URL = process.env.SUPABASE_URL || 'https://elibcknfuogqbiljpofx.supabase.co';
      const SUPABASE_KEY = process.env.SUPABASE_KEY || 'sb_publishable_Snz7ri8M0h3VJIo-AeY3UA_xY9-Ragc';
      let currentStatus = 'PENDING';
      let rainUserId = '';

      try {
        const checkRes = await fetch(
          `${SUPABASE_URL}/rest/v1/users?email=eq.${encodeURIComponent(userIdentifier)}&select=kyc_status,rain_user_id`,
          {
            headers: {
              'Content-Type': 'application/json',
              'apikey': SUPABASE_KEY,
              'Authorization': `Bearer ${SUPABASE_KEY}`
            }
          }
        );
        if (checkRes.ok) {
          const uData = await checkRes.json();
          if (uData.length > 0) {
            currentStatus = uData[0].kyc_status || 'PENDING';
            rainUserId = uData[0].rain_user_id || '';
          }
        }
      } catch (err) {
        console.error('[Sumsub Gateway] Error fetching user data from Supabase:', err);
      }

      // 3. Gera access token para o SDK
      const path = `/resources/accessTokens?userId=${encodeURIComponent(userId)}&levelName=${SUMSUB_LEVEL_NAME}&ttlInSecs=1800`;
      const data = await sumsubRequest<{ token: string; userId: string; expiresAt: string }>(
        'POST', path
      );

      return res.status(200).json({
        token: data.token,
        userId,
        kycStatus: currentStatus,
        rainUserId,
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
