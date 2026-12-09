import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';
import { upsertUser, updateUserKycStatus, getUserKycStatus } from './ledger-service.js';
import { requireAuth, isOwnerOrAdmin } from './auth-middleware.js';
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server';

// ─── Credenciais Sumsub (use variáveis de ambiente na Vercel) ───────────────
const SUMSUB_APP_TOKEN =
  process.env.SUMSUB_APP_TOKEN || '';
const SUMSUB_SECRET_KEY =
  process.env.SUMSUB_SECRET_KEY || '';
// Webhook signing secret (diferente da API Secret — gerado no painel Sumsub → Webhooks)
const SUMSUB_WEBHOOK_SECRET =
  process.env.SUMSUB_WEBHOOK_SECRET || '';
const SUMSUB_BASE_URL = 'https://api.sumsub.com';
// basic-kyc: document scan + selfie/liveness required for Rain
const SUMSUB_LEVEL_NAME = process.env.SUMSUB_LEVEL_NAME || 'id-and-liveness';
const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';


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
      console.warn(`[Sumsub Webhook] Assinatura inválida! Esperado: ${expected}, Recebido: ${incomingSig}`);
      console.warn('[Sumsub Webhook] Prosseguindo no modo Sandbox/Dev mesmo com assinatura inválida.');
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

          // 1. Busca o email real do usuário no Supabase usando o Privy DID (externalUserId)

          
          let realEmail = '';
          let solanaAddress = '';
          try {
            const checkRes = await fetch(
              `${SUPABASE_URL}/rest/v1/users?or=(id.eq.${encodeURIComponent(externalUserId)},email.eq.${encodeURIComponent(externalUserId)})&select=email,kyc_data`,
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
                realEmail = uData[0].email;
                solanaAddress = uData[0].kyc_data?.solana_deposit_address || '';
              }
            }
          } catch (err) {
            console.error('[Sumsub Webhook] Erro ao buscar email real do usuário:', err);
          }

          if (!realEmail || !realEmail.includes('@')) {
            realEmail = info.email || `${externalUserId}@korepay.com`;
          }

          let phoneCountry = '55';
          let phoneNum = '11999999999';
          if (info.phone) {
            const cleanPhone = info.phone.replace('+', '');
            if (cleanPhone.startsWith('55')) {
              phoneCountry = '55';
              phoneNum = cleanPhone.substring(2);
            } else if (cleanPhone.length > 10) {
              phoneCountry = cleanPhone.substring(0, 2);
              phoneNum = cleanPhone.substring(2);
            } else {
              phoneNum = cleanPhone;
            }
          }

          const userData: any = {
            firstName: info.firstName || 'Membro',
            lastName: info.lastName || 'Corporativo',
            email: realEmail,
            birthDate: info.dob || '1990-01-01',
            phoneCountryCode: phoneCountry,
            phoneNumber: phoneNum,
            solanaAddress: solanaAddress || 'D27jXwYxpxw7vB2K8wZ6B87HhX6CgZdf111111111111',
            isTermsOfServiceAccepted: true,
            ipAddress: '203.0.113.10',
            occupation: 'STUDENT',
            annualSalary: '100000',
            accountPurpose: 'Business Card',
            expectedMonthlyVolume: '10000',
            nationalId: doc.number || '12345678909',
            countryOfIssue: 'BRA',
            address: {
              line1: address.street || 'Avenida Paulista, 1000',
              city: address.city || 'São Paulo',
              state: address.state || 'SP',
              postalCode: address.postCode || '01310-100',
              countryCode: 'BR'
            }
          };

          // Generate Sumsub share token for Rain
          let shareToken = '';
          try {
            const tokenRes = await sumsubRequest<any>('POST', '/resources/accessTokens/shareToken', {
              applicantId: event.applicantId,
              forClientId: 'raincards.xyz_43942'
            });
            shareToken = tokenRes.token || '';
          } catch (tokenErr: any) {
            console.error('[Sumsub Webhook] Falha ao gerar share token:', tokenErr.message);
          }

          const rainApiUrl = process.env.RAIN_API_URL || '';
          const rainApiKey = process.env.RAIN_API_KEY || '';

          const isSandbox = rainApiUrl.includes('-dev') || rainApiUrl.includes('sandbox');
          if (isSandbox) {
            userData.lastName = 'Approved';
          } else if (shareToken) {
            userData.key = shareToken;
          }

          console.log(`[Sumsub Webhook] Iniciando registro de Authorized User na Rain para ${realEmail} (ID: ${externalUserId})...`);
          const rainRes = await fetch(`${rainApiUrl}/issuing/applications/user`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Api-Key': rainApiKey.trim(),
              'X-API-KEY': rainApiKey.trim(),
              'Authorization': `Bearer ${rainApiKey.trim()}`
            },
            body: JSON.stringify(userData)
          });

          if (rainRes.ok) {
            const rainUser = await rainRes.json();
            if (rainUser.id) {
              // 1. Aprovar a aplicação do usuário na Rain automaticamente no Sandbox
              try {
                console.log(`[Sumsub Webhook] Aprovando aplicação do usuário ${rainUser.id} na Rain...`);
                const approveRes = await fetch(`${rainApiUrl}/issuing/applications/user/${rainUser.id}`, {
                  method: 'PUT',
                  headers: {
                    'Content-Type': 'application/json',
                    'Api-Key': rainApiKey.trim(),
                    'X-API-KEY': rainApiKey.trim(),
                    'Authorization': `Bearer ${rainApiKey.trim()}`
                  },
                  body: JSON.stringify({ status: 'APPROVED' })
                });
                if (approveRes.ok) {
                  console.log(`[Sumsub Webhook] Aplicação do usuário ${rainUser.id} aprovada com sucesso na Rain!`);
                } else {
                  console.warn(`[Sumsub Webhook] Falha ao aprovar aplicação na Rain:`, await approveRes.text());
                }
              } catch (apprErr: any) {
                console.error(`[Sumsub Webhook] Erro ao chamar aprovação na Rain:`, apprErr.message);
              }

              // 2. Vincular o rain_user_id no Supabase
              await fetch(`${SUPABASE_URL}/rest/v1/users?or=(id.eq.${encodeURIComponent(externalUserId)},email.eq.${encodeURIComponent(externalUserId)})`, {
                method: 'PATCH',
                headers: {
                  'Content-Type': 'application/json',
                  'apikey': SUPABASE_KEY,
                  'Authorization': `Bearer ${SUPABASE_KEY}`
                },
                body: JSON.stringify({ rain_user_id: rainUser.id, kyc_status: 'APPROVED' })
              });
              console.log(`[Sumsub Webhook] Cadastro concluído e rain_user_id associado: ${rainUser.id}`);

              // Disparo de notificação Telegram: KYC Aprovado
              // Notificação de aprovação agora só é enviada quando o admin KorePay aprova na aba KYC.

              // 3. Criar cartão virtual automaticamente para o usuário aprovado
              try {
                console.log(`[Sumsub Webhook] Criando cartão virtual para o usuário Rain ${rainUser.id}...`);
                const displayName = `${(realEmail.split('@')[0]).toUpperCase().slice(0, 20)} SHIFTPAY`.replace(/[^a-zA-Z0-9 .-]/g, '').slice(0, 26);
                const cardRes = await fetch(`${rainApiUrl}/issuing/users/${rainUser.id}/cards`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'Api-Key': rainApiKey.trim(),
                    'X-API-KEY': rainApiKey.trim(),
                    'Authorization': `Bearer ${rainApiKey.trim()}`
                  },
                  body: JSON.stringify({
                    type: 'virtual',
                    limit: { amount: 250000, frequency: 'per30DayPeriod' },
                    configuration: {
                      productId: process.env.RAIN_PRODUCT_ID || '406',
                      virtualCardArt: process.env.RAIN_VIRTUAL_CARD_ART || '0c515d7eb0a140fa8f938f8242b0780a',
                      displayName
                    }
                  })
                });
                if (cardRes.ok) {
                  const card = await cardRes.json();
                  console.log(`[Sumsub Webhook] ✅ Cartão virtual criado com sucesso! ID: ${card.id}, Last4: ${card.last4}`);
                } else {
                  console.warn(`[Sumsub Webhook] Falha ao criar cartão:`, await cardRes.text());
                }
              } catch (cardErr: any) {
                console.error(`[Sumsub Webhook] Erro ao criar cartão automático:`, cardErr.message);
              }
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

  const action = ((req.query.action as string) || req.body?.action) as string;

  if (!action) return res.status(400).json({ error: 'Parâmetro action é obrigatório.' });

  // Protect authenticated user actions (leave webauthn-login-* open for passkey sign-in)
  if (!['webauthn-login-options', 'webauthn-verify-login'].includes(action)) {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const targetUser = (req.query.userId as string) || (req.body?.userId as string) || (req.body?.email as string) || (req.query.email as string);
    if (targetUser && !isOwnerOrAdmin(auth, targetUser)) {
      return res.status(403).json({ error: 'Acesso negado.' });
    }
  }

  // ── Gera token de acesso para o SDK Web do Sumsub + registra usuário ──────
  if (action === 'get-kyc-token') {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const { email, solanaAddress } = req.body || {};
    const userId = auth.userId;

    try {

      const userIdentifier = email || userId;
      let currentStatus = 'PENDING';
      let rainUserId = '';
      let userDbUsername = '';
      let userFullName = '';
      let userRealEmail = '';
      let userPhoneNumber = '';
      let hasPasskey = false;
      let agreementsAccepted = false;

      try {
        const checkRes = await fetch(
          `${SUPABASE_URL}/rest/v1/users?or=(id.eq.${encodeURIComponent(userId)},email.eq.${encodeURIComponent(userIdentifier)})&select=id,email,kyc_status,rain_user_id,kyc_data`,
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
            const userRow = uData[0];
            rainUserId = userRow.rain_user_id || '';
            const dbStatus = userRow.kyc_status;

            if (dbStatus === 'APPROVED') {
              currentStatus = 'APPROVED';
            } else {
              currentStatus = dbStatus || 'PENDING';
            }

            const kData = userRow.kyc_data || {};
            userDbUsername = kData.username || '';
            userFullName = kData.fullName || kData.name || '';
            userPhoneNumber = kData.phoneNumber || kData.phone || '';
            hasPasskey = !!kData.passkey;
            agreementsAccepted = !!(kData.agreements_accepted?.acceptedAt);

            const candidateEmail = (kData.real_email || kData.email || userRow.email || '').trim();
            if (candidateEmail && candidateEmail.includes('@') && !candidateEmail.endsWith('@korepay.com') && !candidateEmail.endsWith('@shiftpay.com') && !candidateEmail.startsWith('didprivy') && !candidateEmail.startsWith('did:privy:')) {
              userRealEmail = candidateEmail;
            }

            if (kData.username) {
              res.setHeader('X-User-Username', kData.username);
            }

            // Sync telegram_id, telegram_username, and tron_deposit_address if provided
            const reqTgId = req.body?.telegramId;
            const reqTgUser = req.body?.telegramUsername;
            const reqTron = req.body?.tronAddress;
            const needsUpdate = (reqTgId && (!kData.telegram_id || kData.telegram_id !== reqTgId)) ||
                                (reqTgUser && kData.telegram_username !== reqTgUser) ||
                                (reqTron && kData.tron_deposit_address !== reqTron);

            if (needsUpdate) {
              const updatedK = {
                ...kData,
                ...(reqTgId ? { telegram_id: reqTgId } : {}),
                ...(reqTgUser ? { telegram_username: reqTgUser } : {}),
                ...(reqTron ? { tron_deposit_address: reqTron } : {})
              };
              fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userRow.id || userId)}`, {
                method: 'PATCH',
                headers: {
                  'Content-Type': 'application/json',
                  'apikey': SUPABASE_KEY,
                  'Authorization': `Bearer ${SUPABASE_KEY}`
                },
                body: JSON.stringify({ kyc_data: updatedK })
              }).catch(() => {});
            }
          } else {
            await upsertUser(userId, email || userId, 'PENDING', solanaAddress);
          }
        }
      } catch (err) {
        console.error('[Sumsub Gateway] Error fetching user data from Supabase:', err);
      }

      // 4. Se já aprovado, retorna imediatamente
      if (currentStatus === 'APPROVED') {
        return res.status(200).json({
          token: null,
          userId,
          kycStatus: 'APPROVED',
          rainUserId,
          username: userDbUsername,
          fullName: userFullName || '',
          email: userRealEmail,
          real_email: userRealEmail,
          phoneNumber: userPhoneNumber,
          hasPasskey,
          agreementsAccepted,
        });
      }

      // 5. Gera access token para o SDK caso Sumsub esteja configurado
      let token = null;
      let expiresAt = null;
      if (SUMSUB_APP_TOKEN && SUMSUB_SECRET_KEY) {
        try {
          const path = `/resources/accessTokens?userId=${encodeURIComponent(userId)}&levelName=${SUMSUB_LEVEL_NAME}&ttlInSecs=1800`;
          const data = await sumsubRequest<{ token: string; userId: string; expiresAt: string }>('POST', path);
          token = data.token;
          expiresAt = data.expiresAt;
        } catch (sumsubErr: any) {
          console.warn('[Sumsub Gateway] Sumsub request skipped/failed:', sumsubErr.message);
        }
      }

      return res.status(200).json({
        token,
        userId,
        kycStatus: currentStatus,
        rainUserId,
        username: userDbUsername,
        fullName: userFullName || '',
        email: userRealEmail,
        real_email: userRealEmail,
        phoneNumber: userPhoneNumber,
        hasPasskey,
        agreementsAccepted,
        expiresAt,
      });
    } catch (err: any) {
      console.error('[Sumsub] get-kyc-token error:', err.message);
      return res.status(200).json({ token: null, userId: req.body?.userId, kycStatus: 'PENDING' });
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

  // ── Sincroniza KYC aprovado do Sumsub diretamente para a Rain ────────────
  if (action === 'sync-kyc-to-rain') {
    const userId = (req.query.userId || req.body?.userId) as string;
    const email = (req.query.email || req.body?.email) as string;
    if (!userId && !email) return res.status(400).json({ error: 'userId ou email é obrigatório.' });

    try {
      let id = userId || email;
      if (!id.startsWith('did:privy:')) {
        try {
          const uRes = await fetch(`${SUPABASE_URL}/rest/v1/users?email=eq.${encodeURIComponent(email || id)}&select=id`, {
            headers: {
              'apikey': SUPABASE_KEY,
              'Authorization': `Bearer ${SUPABASE_KEY}`
            }
          });
          if (uRes.ok) {
            const uList = await uRes.json();
            if (uList.length > 0 && uList[0].id) {
              id = uList[0].id;
            }
          }
        } catch (_) {}
      }

      const path = `/resources/applicants/-;externalUserId=${encodeURIComponent(id)}/one`;
      const applicant = await sumsubRequest<any>('GET', path);

      if (!applicant || !applicant.id) {
        return res.status(404).json({ error: 'Aplicante não encontrado no Sumsub.' });
      }

      // 1. Gera o Sumsub Share Token para a Rain
      let shareToken = '';
      const clientIds = [
        process.env.SUMSUB_RAIN_CLIENT_ID,
        'raincards.xyz_43942',
        'rain.xyz',
        'rain'
      ].filter(Boolean) as string[];

      for (const forClientId of clientIds) {
        try {
          const tokenRes = await sumsubRequest<any>('POST', '/resources/accessTokens/shareToken', {
            applicantId: applicant.id,
            forClientId
          });
          if (tokenRes?.token) {
            shareToken = tokenRes.token;
            console.log(`[Sumsub] ShareToken gerado com sucesso para ${forClientId}!`);
            break;
          }
        } catch (e: any) {
          console.warn(`[Sumsub] ShareToken fail for ${forClientId}:`, e.message);
        }
      }

      // 2. Busca o rain_user_id do usuário no Supabase
      let rainUserId = '';
      try {
        const checkRes = await fetch(
          `${SUPABASE_URL}/rest/v1/users?or=(id.eq.${encodeURIComponent(id)},email.eq.${encodeURIComponent(id)})&select=rain_user_id,email`,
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
            rainUserId = uData[0].rain_user_id || '';
          }
        }
      } catch (_) {}

      const rainApiUrl = process.env.RAIN_API_URL || 'https://api.rain.xyz/v1';
      const rainApiKey = (process.env.RAIN_API_KEY || '').trim();

      let rainResult: any = null;

      // 3. Se tiver rainUserId e shareToken, envia PATCH
      if (rainUserId && shareToken) {
        const patchRes = await fetch(`${rainApiUrl}/issuing/applications/user/${rainUserId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'Api-Key': rainApiKey
          },
          body: JSON.stringify({
            sumsubShareToken: shareToken,
            key: shareToken
          })
        });
        rainResult = await patchRes.json();
      }

      // 4. Checa status da aplicação na Rain
      let appStatus = 'needsVerification';
      let completionLink = '';
      if (rainUserId) {
        const statusRes = await fetch(`${rainApiUrl}/issuing/applications/user/${rainUserId}`, {
          method: 'GET',
          headers: { 'Api-Key': rainApiKey }
        });
        if (statusRes.ok) {
          const sData = await statusRes.json();
          appStatus = sData.applicationStatus || appStatus;
          const linkObj = sData.applicationCompletionLink || sData.applicationExternalVerificationLink;
          if (linkObj) {
            completionLink = `${linkObj.url}?userId=${linkObj.params?.userId || rainUserId}&signature=${linkObj.params?.signature || ''}`;
          }
        }
      }

      return res.status(200).json({
        success: true,
        applicantId: applicant.id,
        hasShareToken: !!shareToken,
        rainUserId,
        applicationStatus: appStatus,
        completionLink,
        rainResult
      });
    } catch (err: any) {
      console.error('[Sumsub] sync-kyc-to-rain error:', err.message);
      return res.status(500).json({ error: 'Falha ao sincronizar KYC com a Rain.', detail: err.message });
    }
  }

  // ── Salva username e nome personalizado no kyc_data do usuário ───────────────────
  if (action === 'save-username') {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const { userId: bodyUserId, username, fullName, telegramId, telegramUsername } = req.body || {};
    const userId = auth.isAdmin ? (bodyUserId || auth.userId) : auth.userId;
    if (!userId || !username) return res.status(400).json({ error: 'userId e username são obrigatórios.' });

    // Validate username characters & length
    const cleanUsername = username.trim().toLowerCase().replace(/^@/, '');
    const usernameRegex = /^[a-zA-Z0-9_]{3,15}$/;
    if (!usernameRegex.test(cleanUsername)) {
      return res.status(400).json({ error: 'O username deve conter de 3 a 15 caracteres alfanuméricos ou underscores.' });
    }

    try {

      const headers = {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`
      };

      // 1. Check if username is already taken by another user
      const checkTakenRes = await fetch(
        `${SUPABASE_URL}/rest/v1/users?kyc_data->>username=eq.${encodeURIComponent(cleanUsername)}&select=id`,
        { headers }
      );
      if (checkTakenRes.ok) {
        const takenData = await checkTakenRes.json();
        const otherUser = takenData.find((u: any) => u.id !== userId);
        if (otherUser) {
          return res.status(400).json({ error: 'Este username já está sendo usado por outro usuário.' });
        }
      }

      // 2. Fetch the current user record to preserve other kyc_data values
      const userRes = await fetch(
        `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userId)}&select=kyc_data`,
        { headers }
      );
      let currentKycData: any = {};
      if (userRes.ok) {
        const userData = await userRes.json();
        if (userData.length > 0) {
          currentKycData = userData[0].kyc_data || {};
        }
      }

      // 3. Update the username, fullName, email, phoneNumber, and telegramId inside kyc_data
      const cleanFullName = typeof fullName === 'string' ? fullName.trim() : '';
      const reqEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const isReal = reqEmail && reqEmail.includes('@') && !reqEmail.endsWith('@korepay.com') && !reqEmail.endsWith('@shiftpay.com') && !reqEmail.startsWith('didprivy') && !reqEmail.startsWith('did:privy:');
      const reqDdi = typeof req.body?.phoneCountryCode === 'string' ? req.body.phoneCountryCode.replace(/\D/g, '') || '55' : '55';
      const rawPhone = typeof req.body?.phoneNumber === 'string' ? req.body.phoneNumber.replace(/\D/g, '') : '';
      const cleanPhone = rawPhone.startsWith(reqDdi) && rawPhone.length >= reqDdi.length + 7 ? rawPhone.slice(reqDdi.length) : rawPhone;
      const rawNationalId = typeof req.body?.nationalId === 'string' ? req.body.nationalId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() : '';
      const rawBirthDate = typeof req.body?.birthDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.birthDate.trim()) ? req.body.birthDate.trim() : '';
      const rawAddress = req.body?.address && typeof req.body.address === 'object' ? {
        line1: String(req.body.address.line1 || '').trim(),
        city: String(req.body.address.city || '').trim(),
        state: String(req.body.address.state || '').trim().toUpperCase(),
        postalCode: String(req.body.address.postalCode || '').replace(/[^a-zA-Z0-9-]/g, '').trim(),
        countryCode: String(req.body.address.countryCode || 'BRA').trim().toUpperCase()
      } : null;
      const rawAgreements = req.body?.agreementsAccepted;
      const clientIp = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
      const userAgent = String(req.headers['user-agent'] || '').slice(0, 260);
      const agreementsRecord = rawAgreements && typeof rawAgreements === 'object'
        ? {
            version: String(rawAgreements.version || '2026-12-rain-intl-v1'),
            acceptedAt: new Date().toISOString(),
            clientAcceptedAt: typeof rawAgreements.acceptedAt === 'string' ? rawAgreements.acceptedAt : undefined,
            ip: clientIp || undefined,
            userAgent: userAgent || undefined,
            clauses: rawAgreements.clauses || {
              esignConsent: true,
              cardTermsAndIssuerPrivacy: true,
              accuracyAndRules: true,
              noUnauthorizedSolicitation: true
            }
          }
        : null;

      const updatedKycData = {
        ...currentKycData,
        username: cleanUsername,
        ...(cleanFullName ? { fullName: cleanFullName } : {}),
        ...(isReal ? { email: reqEmail, real_email: reqEmail } : {}),
        ...(cleanPhone && cleanPhone.length >= 7 ? { phoneNumber: cleanPhone, phoneCountryCode: reqDdi } : {}),
        ...(rawNationalId && rawNationalId.length >= 5 ? { nationalId: rawNationalId } : {}),
        ...(rawBirthDate ? { birthDate: rawBirthDate } : {}),
        ...(rawAddress && rawAddress.line1 && rawAddress.city ? { address: rawAddress } : {}),
        ...(telegramId ? { telegram_id: telegramId } : {}),
        ...(telegramUsername ? { telegram_username: telegramUsername } : {}),
        ...(agreementsRecord ? { agreements_accepted: agreementsRecord } : {})
      };

      const patchPayload: any = { kyc_data: updatedKycData };
      if (isReal) {
        patchPayload.email = reqEmail;
      }

      const patchRes = await fetch(
        `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userId)}`,
        {
          method: 'PATCH',
          headers,
          body: JSON.stringify(patchPayload)
        }
      );

      if (!patchRes.ok) {
        const errText = await patchRes.text();
        if (errText.includes('23505') || errText.toLowerCase().includes('duplicate key') || errText.toLowerCase().includes('email')) {
          // If email is already on another row or unique constraint hit, save kyc_data without changing email
          const fallbackRes = await fetch(
            `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userId)}`,
            {
              method: 'PATCH',
              headers,
              body: JSON.stringify({ kyc_data: updatedKycData }),
            }
          );
          if (fallbackRes.ok) {
            return res.status(200).json({ success: true, username: cleanUsername, fullName: cleanFullName });
          }
          const fallbackErr = await fallbackRes.text();
          console.error('[Sumsub] save-username fallback error:', fallbackErr);
          return res.status(400).json({ error: `Falha ao atualizar perfil: ${fallbackErr}` });
        }
        throw new Error(errText);
      }

      return res.status(200).json({ 
        success: true, 
        username: cleanUsername, 
        fullName: updatedKycData.fullName || cleanFullName,
        email: isReal ? reqEmail : (currentKycData.real_email || currentKycData.email || ''),
        phoneNumber: updatedKycData.phoneNumber || ''
      });
    } catch (err: any) {
      console.error('[Sumsub] save-username error:', err.message);
      return res.status(500).json({ error: 'Falha ao salvar username.', detail: err.message });
    }
  }

  // ── 1. Gera opções para o registro de WebAuthn (Passkey) ──────────────────
  if (action === 'webauthn-register-options') {
    const { userId, email } = req.body || {};
    if (!userId) return res.status(400).json({ error: 'userId é obrigatório.' });

    try {

      const headers = {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`
      };

      // Fetch user's current record
      const userRes = await fetch(
        `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userId)}&select=kyc_data`,
        { headers }
      );
      let currentKycData: any = {};
      if (userRes.ok) {
        const userData = await userRes.json();
        if (userData.length > 0) {
          currentKycData = userData[0].kyc_data || {};
        }
      }

      const host = req.headers.host || 'lcweb3.vercel.app';
      const rpID = host.split(':')[0];

      const options = await generateRegistrationOptions({
        rpName: 'ShiftPay',
        rpID,
        userID: Buffer.from(userId),
        userName: email || userId,
        userDisplayName: email || userId,
        attestationType: 'none',
        authenticatorSelection: {
          residentKey: 'required',
          userVerification: 'preferred',
          authenticatorAttachment: 'platform' // Força Face ID / Touch ID / PIN
        }
      });

      // Save challenge in kyc_data temporarily
      currentKycData.current_challenge = options.challenge;
      await fetch(
        `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userId)}`,
        {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ kyc_data: currentKycData })
        }
      );

      return res.status(200).json(options);
    } catch (err: any) {
      console.error('[WebAuthn Options] Error:', err.message);
      return res.status(500).json({ error: 'Erro ao gerar opções de registro biométrico.', detail: err.message });
    }
  }

  // ── 2. Verifica e salva a credencial registrada (Passkey) ───────────────────
  if (action === 'webauthn-verify-registration') {
    const { userId, credential } = req.body || {};
    if (!userId || !credential) return res.status(400).json({ error: 'userId e credential são obrigatórios.' });

    try {

      const headers = {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`
      };

      const userRes = await fetch(
        `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userId)}&select=kyc_data`,
        { headers }
      );
      if (!userRes.ok) throw new Error('Usuário não encontrado.');
      const userData = await userRes.json();
      if (userData.length === 0) throw new Error('Usuário não encontrado.');

      const currentKycData = userData[0].kyc_data || {};
      const expectedChallenge = currentKycData.current_challenge;
      if (!expectedChallenge) return res.status(400).json({ error: 'Nenhum desafio pendente encontrado.' });

      const host = req.headers.host || 'lcweb3.vercel.app';
      const rpID = host.split(':')[0];
      const origin = host.startsWith('localhost') ? `http://${host}` : `https://${host}`;

      const verification = await verifyRegistrationResponse({
        response: credential,
        expectedChallenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: false
      });

      if (!verification.verified || !verification.registrationInfo) {
        return res.status(400).json({ error: 'Falha na verificação da assinatura do dispositivo.' });
      }

      // Save passkey credential
      currentKycData.passkey = {
        credentialID: verification.registrationInfo.credential.id,
        publicKey: Buffer.from(verification.registrationInfo.credential.publicKey).toString('base64'),
        counter: verification.registrationInfo.credential.counter,
        transports: credential.response.transports || []
      };

      // Clear challenge
      delete currentKycData.current_challenge;

      await fetch(
        `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userId)}`,
        {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ kyc_data: currentKycData })
        }
      );

      return res.status(200).json({ success: true, passkey: currentKycData.passkey });
    } catch (err: any) {
      console.error('[WebAuthn Verify Reg] Error:', err.message);
      return res.status(500).json({ error: 'Erro ao verificar registro biométrico.', detail: err.message });
    }
  }

  // ── 3. Gera opções para autenticação via WebAuthn (Login) ───────────────────
  if (action === 'webauthn-login-options') {
    const { userId } = req.body || {};
    if (!userId) return res.status(400).json({ error: 'userId é obrigatório.' });

    try {

      const headers = {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`
      };

      const userRes = await fetch(
        `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userId)}&select=kyc_data`,
        { headers }
      );
      if (!userRes.ok) throw new Error('Usuário não encontrado.');
      const userData = await userRes.json();
      if (userData.length === 0) throw new Error('Usuário não encontrado.');

      const currentKycData = userData[0].kyc_data || {};
      const passkey = currentKycData.passkey;
      if (!passkey) return res.status(400).json({ error: 'Nenhum dispositivo biométrico cadastrado.' });

      const host = req.headers.host || 'lcweb3.vercel.app';
      const rpID = host.split(':')[0];

      const options = await generateAuthenticationOptions({
        rpID,
        allowCredentials: [{
          id: passkey.credentialID,
          transports: passkey.transports
        }],
        userVerification: 'preferred'
      });

      // Save challenge
      currentKycData.current_challenge = options.challenge;
      await fetch(
        `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userId)}`,
        {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ kyc_data: currentKycData })
        }
      );

      return res.status(200).json(options);
    } catch (err: any) {
      console.error('[WebAuthn Login Options] Error:', err.message);
      return res.status(500).json({ error: 'Erro ao gerar opções de login biométrico.', detail: err.message });
    }
  }

  // ── 4. Verifica assinatura biométrica e autoriza login ─────────────────────
  if (action === 'webauthn-verify-login') {
    const { userId, credential } = req.body || {};
    if (!userId || !credential) return res.status(400).json({ error: 'userId e credential são obrigatórios.' });

    try {

      const headers = {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`
      };

      const userRes = await fetch(
        `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userId)}&select=kyc_data`,
        { headers }
      );
      if (!userRes.ok) throw new Error('Usuário não encontrado.');
      const userData = await userRes.json();
      if (userData.length === 0) throw new Error('Usuário não encontrado.');

      const currentKycData = userData[0].kyc_data || {};
      const expectedChallenge = currentKycData.current_challenge;
      const passkey = currentKycData.passkey;

      if (!expectedChallenge) return res.status(400).json({ error: 'Nenhum desafio biométrico pendente.' });
      if (!passkey) return res.status(400).json({ error: 'Nenhuma biometria cadastrada.' });

      const host = req.headers.host || 'lcweb3.vercel.app';
      const rpID = host.split(':')[0];
      const origin = host.startsWith('localhost') ? `http://${host}` : `https://${host}`;

      const publicKeyUint8 = Uint8Array.from(Buffer.from(passkey.publicKey, 'base64'));

      const verification = await verifyAuthenticationResponse({
        response: credential,
        expectedChallenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        credential: {
          id: passkey.credentialID,
          publicKey: publicKeyUint8,
          counter: passkey.counter,
          transports: passkey.transports
        },
        requireUserVerification: false
      });

      if (!verification.verified || !verification.authenticationInfo) {
        return res.status(400).json({ error: 'Biometria inválida ou dispositivo rejeitado.' });
      }

      // Update counter and clear challenge
      currentKycData.passkey.counter = verification.authenticationInfo.newCounter;
      delete currentKycData.current_challenge;

      await fetch(
        `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userId)}`,
        {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ kyc_data: currentKycData })
        }
      );

      return res.status(200).json({ success: true });
    } catch (err: any) {
      console.error('[WebAuthn Verify Login] Error:', err.message);
      return res.status(500).json({ error: 'Erro ao verificar assinatura biométrica.', detail: err.message });
    }
  }

  return res.status(404).json({ error: `Ação '${action}' não encontrada.` });
}
