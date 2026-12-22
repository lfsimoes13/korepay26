import { buildRainHostedApplication, rainOnboardingError } from '../src/utils/rainOnboarding.js';
import { readTreasurySnapshot, prepareTreasuryQuote, validateTreasuryOperation, withTreasuryExecution, markTreasuryBroadcast, confirmTreasuryTron, recordTreasuryExecution, clearTreasuryLocks, recordManualAdminExecution } from './_treasury-policy-service.js';
import { parseRainBalances } from '../src/utils/rainBalances.js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  getUserBalance,
  depositUserFunds,
  withdrawUserFunds,
  transferInternalP2P,
  chargeUserFee,
  getLedgerAudit,
  mapCardToUser,
  getAllUsers,
  getUserTransactions,
  isSupabaseConfigured,
  createJournalEntry,
  resolveInternalUserId,
  syncRainUserAccounts,
  reconcileTransactionRpc,
  hasTransactionProcessed
} from './ledger-service.js';
import { deriveTronDepositAddress, checkTronUsdtDeposit, sendTronUsdt, isValidTronAddress, getTronBalance, getAdminTronKey, sweepTronUsdtToTreasury } from './tron-service.js';
import { getSolPrice } from './price-service.js';
import { notifyAdminLowGasAlert, notifyAdminUrgentAlert, notifyKycReset, notifyKycApproved, notifyCardIssued, notifyCardRejected } from './telegram-notifier.js';
import { getPlatformSettings, savePlatformSettings } from './settings-service.js';
import { getInviteRegistry, saveInviteRegistry, normalizeInviteCode, buildAllInviteCodes, buildDefaultUserCode, buildLegacyDefaultUserCode, resolveInviteCodeMatch, normalizePartnerSlug } from './_invites-service.js';
import { getUserPrefs, saveUserPrefs, validateAvatarDataUrl, VALID_LANGS } from './_user-prefs-service.js';
import validateInviteHandler from './_invites-validate.js';
import { supportUserContextHandler } from './_support-context.js';
import { aiAssistantHandler } from './_ai-assistant.js';
import {
  applyCors,
  requireAuth,
  requireAdmin,
  isOwnerOrAdmin,
  isCardOwnerOrAdmin
} from './auth-middleware.js';

import { Connection, PublicKey, Keypair, Transaction, VersionedTransaction } from '@solana/web3.js';
import { createTransferInstruction, getAssociatedTokenAddress, getAccount, createAssociatedTokenAccountInstruction } from '@solana/spl-token';
import bs58 from 'bs58';
import crypto from 'crypto';

const RAIN_API_URL = process.env.RAIN_API_URL || '';
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://elibcknfuogqbiljpofx.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';

// Solana USDT (USDt) mint address on mainnet
const SOLANA_USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';

function getSolanaConnection(): Connection {
  const rpc = process.env.VITE_SOLANA_RPC || process.env.SOLANA_RPC || 'https://api.mainnet-beta.solana.com';
  return new Connection(rpc, 'confirmed');
}

function createRainSession(isDev: boolean) {
  const devPem = `-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA4LPy3Nlj7AiPUmCxQ2rG\nVb2PEr36xTz7Zqnoav9e6fWJzR+IPUpQqTerrrfQaNg6xAXhvNVuTbZfRHV0LDtX\ncpco43nhupBMPzWbjIP2C0QlOXxD1NT9p0vuRBPLnT8z3JHnL7fWqx0dx3v6BeFq\nhMo235xR68qLDDjFXIV0FOmI6x1SJS76MwwlAqRHsxSEWJix4WxuK4Z/RrqIuX5J\nO1yRInG4ENBtFbUmc3CO6fVVUpuuSCMwFmFrxQKFcOdWIc2pzN8NDhvlbGRXg2N9\nvX8g1OQt4F6WxX39C917niCksen2lqTWoaR6qoW3JxehivLsnWgfM3vWOrUTaH2L\nOQIDAQAB\n-----END PUBLIC KEY-----`;
  const prodPem = `-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAowLTDgfW/U8+2dy6Uu8L\nhOnfjaW6YVriYqkmtZMoI86h1xonzf5cJ4BO9ejrdl2kTDtOFiNj7JcMWc35o5x+\nzooA6AmRArl0HQV+Ir7wd5vF91107jKq2f1XB3HQA80UW61VWe1fhpSJwu1ye5k5\n6Eqrgmg1R3ypmXuMVm5897z+w/zCQZ2IOqb3cVbrRdcte6028eUjVGrSVD/ooShg\nHh7BZ6p0GSzbJ2KbxOM4UfcAo3XCz0/VTnerbPdmHkaGVIElFOnxGXM8wEWueRQQ\nDmdHnDe/o/kuyO5uSUc8fvso2V6iZC9b5PGADU4bbTtuVuUulLky3RwaACWA6q4Q\ncwIDAQAB\n-----END PUBLIC KEY-----`;
  const pem = isDev ? devPem : prodPem;

  const secretKeyHex = crypto.randomUUID().replace(/-/g, '');
  const hbytes = Buffer.from(secretKeyHex, 'hex');
  const secretKeyBase64 = hbytes.toString('base64');
  const encryptedSessionId = crypto.publicEncrypt(
    {
      key: pem,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha512'
    },
    Buffer.from(secretKeyBase64, 'utf8')
  ).toString('base64');

  return { hbytes, encryptedSessionId };
}

function getAdminKeypair(): Keypair | null {
  const keyStr = process.env.ADMIN_PRIVATE_KEY_SOLANA;
  if (!keyStr) return null;
  try {
    if (keyStr.startsWith('[')) {
      return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(keyStr)));
    }
    return Keypair.fromSecretKey(Uint8Array.from(keyStr.split(',').map(Number)));
  } catch {
    return null;
  }
}

async function resolveLedgerUserId(userId: string): Promise<string> {
  return await resolveInternalUserId(userId);
}

const STALE_HOLD_SYNC_CACHE = new Map<string, number>();
const FAILED_RAIN_TX_STATUSES = new Set([
  'declined', 'reversed', 'canceled', 'cancelled', 'failed',
  'rejected', 'void', 'voided', 'expired', 'timeout', 'timed_out', 'error'
]);

/**
 * Reconcilia automaticamente Auth Holds órfãos (> 2 min) que nunca receberam
 * webhook de `declined`/`reversed` (ex.: timeout de maquininha na 1ª tentativa).
 * Verifica cada HOLD na API da Rain e só reverte se Rain retornar 404 ou status terminal de falha.
 */
async function reconcileStaleHoldsForUser(userId: string, transactions: any[]): Promise<boolean> {
  const rainApiKey = process.env.RAIN_API_KEY || '';
  if (!RAIN_API_URL || !rainApiKey || !Array.isArray(transactions) || transactions.length === 0) {
    return false;
  }

  const now = Date.now();
  const lastRun = STALE_HOLD_SYNC_CACHE.get(userId) || 0;
  if (now - lastRun < 30_000) return false;

  const staleHolds = transactions
    .filter((tx: any) => {
      if (tx?.status !== 'HOLD') return false;
      const extId = String(tx?.external_tx_id || '');
      if (!extId || /^(declined_|rev_|dep_|wd_|fee_)/.test(extId)) return false;
      const createdMs = new Date(tx.created_at || 0).getTime();
      return createdMs > 0 && now - createdMs >= 120_000;
    })
    .slice(0, 5);

  if (staleHolds.length === 0) return false;
  STALE_HOLD_SYNC_CACHE.set(userId, now);

  let reversedAny = false;
  await Promise.all(
    staleHolds.map(async (hold: any) => {
      const txId = String(hold.external_tx_id);
      try {
        const resp = await fetch(`${RAIN_API_URL}/issuing/transactions/${encodeURIComponent(txId)}`, {
          headers: { 'Api-Key': rainApiKey, 'Accept': 'application/json' },
          signal: AbortSignal.timeout(2500)
        });

        let shouldReverse = resp.status === 404;
        if (resp.ok) {
          const data = await resp.json();
          const s = data?.spend || data;
          const st = String(s?.status || data?.status || '').toLowerCase();
          if (FAILED_RAIN_TX_STATUSES.has(st)) {
            shouldReverse = true;
          }
        }

        if (shouldReverse) {
          const rev = await reconcileTransactionRpc({
            action: 'REVERSAL',
            authId: txId,
            clearingId: `rev_orphan_${txId}`,
            finalAmount: 0,
            merchantName: String(hold.description || 'Estabelecimento Visa').replace(/^Auth Hold:\s*/i, '')
          });
          if (rev?.status === 'REVERSED') {
            reversedAny = true;
            console.log(`[Orphan Hold Sync] Hold órfão ${txId} revertido automaticamente para ${userId}.`);
          }
        }
      } catch {
        // Ignora falha transitória de rede; tentará no próximo ciclo
      }
    })
  );

  return reversedAny;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const action = String(req.query?.action || req.body?.action || '');
  if (['execute-rebalance-base', 'execute-swap-sol-gas', 'execute-swap-tron-gas', 'execute-treasury-bridge'].includes(action)) {
    if (applyCors(req, res)) return;
    if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
    if (!await requireAdmin(req, res)) return;
    const forceFree = req.body?.manualOverride === true;
    try { return await withTreasuryExecution(() => gatewayHandler(req, res), () => res.statusCode < 400, forceFree); }
    catch (e: any) { if (!res.headersSent) return res.status(409).json({ error: e.message }); return; }
  }
  return gatewayHandler(req, res);
}

async function gatewayHandler(req: VercelRequest, res: VercelResponse) {
  if (req.query?.action === 'validate-invite' || req.url?.startsWith('/api/invites/validate')) {
    return validateInviteHandler(req, res);
  }
  if (req.query?.action === 'support-user-context' || req.url?.startsWith('/api/support/user-context')) {
    return supportUserContextHandler(req, res);
  }
  if (req.query?.action === 'ai-assistant' || req.url?.startsWith('/api/ai-assistant')) {
    return aiAssistantHandler(req, res);
  }
  if (applyCors(req, res)) return;

  const apiKey = process.env.RAIN_API_KEY || '';
  const action = ((req.query.action as string) || req.body?.action) as string;

  // Trava de segurança por hostname: o domínio partner.* só pode acessar get-partner-dashboard (GET, Read-Only)
  const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  const reqOrigin = String(req.headers.origin || '').toLowerCase();
  const isFromPartnerHost = reqHost.startsWith('partner.') || /^https?:\/\/partner\./i.test(reqOrigin);
  if (isFromPartnerHost && (action !== 'get-partner-dashboard' || req.method !== 'GET')) {
    return res.status(403).json({ error: 'Domínio de representantes permite apenas leitura do painel de parceiro.' });
  }

  const adminKey = getAdminKeypair();
  const TREASURY_SOLANA = adminKey 
    ? adminKey.publicKey.toBase58() 
    : (process.env.ADMIN_FEE_ADDRESS_SOLANA || process.env.VITE_ADMIN_FEE_ADDRESS_SOLANA || 'D27jXwYxpxw7vB2K8wZ6B87HhX6CgZdf111111111111');

  if (!action) {
    return res.status(400).json({ error: 'Parâmetro action é obrigatório.' });
  }

  if (action.startsWith('business-')) {
    const biz = await import('./_rain-business.js');
    req.query.action = action.replace(/^business-/, '');
    return biz.default(req, res);
  }

  if (action === 'resolve-username-email') {
    const rawUsername = String(req.query.username || '').trim().toLowerCase().replace(/^@/, '');
    if (!rawUsername || !/^[a-z0-9._-]{2,30}$/.test(rawUsername)) {
      return res.status(400).json({ error: 'Informe um @username válido.' });
    }
    if (!SUPABASE_URL || !SUPABASE_KEY) {
      return res.status(500).json({ error: 'Configuração indisponível.' });
    }
    try {
      const uRes = await fetch(
        `${SUPABASE_URL}/rest/v1/users?kyc_data->>username=eq.${encodeURIComponent(rawUsername)}&select=email,kyc_data&limit=1`,
        { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` }, signal: AbortSignal.timeout(4000) }
      );
      if (!uRes.ok) return res.status(500).json({ error: 'Erro ao consultar usuário.' });
      const rows = await uRes.json();
      if (!Array.isArray(rows) || rows.length === 0) {
        return res.status(404).json({ error: 'Usuário @' + rawUsername + ' não encontrado.' });
      }
      const rowEmail = String(rows[0].email || '').trim().toLowerCase();
      const kycEmail = String(rows[0].kyc_data?.real_email || '').trim().toLowerCase();
      const effectiveEmail =
        (rowEmail && !rowEmail.endsWith('@korepay.com') && !rowEmail.startsWith('didprivy'))
          ? rowEmail
          : (kycEmail && !kycEmail.endsWith('@korepay.com') && !kycEmail.startsWith('didprivy') ? kycEmail : '');

      if (!effectiveEmail) {
        return res.status(404).json({ error: 'Esta conta não possui um e-mail real cadastrado.' });
      }
      const [local, domain] = effectiveEmail.split('@');
      const maskedEmail = `${local.slice(0, 2)}***@${domain}`;
      return res.status(200).json({ email: effectiveEmail, maskedEmail });
    } catch {
      return res.status(500).json({ error: 'Falha ao buscar @username.' });
    }
  }

  // Public non-PII login method hint by Telegram ID (prevents duplicate accounts on cleared cache/new device)
  if (action === 'get-login-hint') {
    const tgId = String(req.query.telegramId || '').trim();
    const currentUserId = String(req.query.currentUserId || '').trim();
    if (!tgId || !/^\d+$/.test(tgId) || !SUPABASE_URL || !SUPABASE_KEY) {
      return res.status(200).json({ found: false });
    }
    try {
      const r = await fetch(
        `${SUPABASE_URL}/rest/v1/users?kyc_data->>telegram_id=eq.${encodeURIComponent(tgId)}&select=id,email,kyc_status,rain_user_id,kyc_data&limit=10`,
        { headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` } }
      );
      if (r.ok) {
        const rows: any[] = await r.json();
        const isRealEmail = (e: string) => Boolean(e && e.includes('@') && !e.endsWith('@korepay.com') && !e.startsWith('didprivy'));
        const maskEmail = (e: string) => {
          if (!isRealEmail(e)) return '';
          const [local, domain] = e.split('@');
          return `${local.slice(0, 2)}***@${domain}`;
        };
        const scoreRow = (u: any) => {
          let s = 0;
          if (String(u?.kyc_status || '').toUpperCase() === 'APPROVED') s += 100;
          if (u?.rain_user_id) s += 50;
          const realEmail = String(u?.kyc_data?.real_email || u?.email || '');
          if (isRealEmail(realEmail)) s += 25;
          if (u?.kyc_data?.preferred_login_method) s += 10;
          if (u?.kyc_data?.username) s += 5;
          return s;
        };
        const sorted = [...rows].sort((a, b) => scoreRow(b) - scoreRow(a));
        const best = sorted[0];
        if (best) {
          const realEmail = String(best?.kyc_data?.real_email || best.email || '');
          const bestMethod = best?.kyc_data?.preferred_login_method
            || (isRealEmail(realEmail) ? 'email' : 'telegram');
          const rawHint = String(best?.kyc_data?.preferred_login_hint || realEmail || '');
          const bestHint = rawHint.includes('***') ? rawHint : maskEmail(rawHint);

          // Detecta se o usuário atual caiu em uma conta secundária/vazia enquanto já possui uma conta principal aprovada/ativa
          let siblingAccount: { method: string; hint: string } | null = null;
          if (currentUserId && best.id !== currentUserId) {
            const bestIsPrimary = String(best?.kyc_status || '').toUpperCase() === 'APPROVED' || Boolean(best?.rain_user_id);
            const curRow = rows.find((u: any) => u.id === currentUserId);
            const curIsApproved = String(curRow?.kyc_status || '').toUpperCase() === 'APPROVED' || Boolean(curRow?.rain_user_id);
            if (bestIsPrimary && !curIsApproved && bestMethod !== 'telegram') {
              siblingAccount = { method: bestMethod, hint: bestHint };
            }
          }

          return res.status(200).json({
            found: true,
            method: bestMethod,
            hint: bestHint,
            siblingAccount
          });
        }
      }
    } catch {}
    return res.status(200).json({ found: false });
  }

  // Disabled diagnostic endpoint (exposed internal env metadata)
  if (action === 'debug-env-addresses') {
    return res.status(404).json({ error: 'Endpoint desativado por segurança.' });
  }

  // -----------------------------------------------------------------------
  // CENTRALIZED AUTHENTICATION & AUTHORIZATION BARRIER
  // -----------------------------------------------------------------------
  const ADMIN_ONLY_ACTIONS = new Set([
    'admin-force-sweep',
    'admin-adjust-balance',
    'clear-ledger-duplicates',
    'get-users',
    'get-ledger-audit',
    'reconcile-ledger-mismatch',
    'get-admin-solana-treasury',
    'get-admin-tron-treasury',
    'get-treasury-backup-keys',
    'quote-rebalance-base',
    'execute-rebalance-base',
    'quote-swap-sol-gas',
    'execute-swap-sol-gas',
    'quote-swap-tron-gas',
    'execute-swap-tron-gas',
    'quote-treasury-bridge',
    'execute-treasury-bridge',
    'clear-treasury-lock',
    'get-all-cards',
    'approve-application',
    'update-user-kyc',
    'admin-reset-kyc',
    'admin-notify-kyc-reset',
    'admin-approve-card-kyc',
    'admin-reject-card-kyc',
    'sync-all-kyc',
    'get-platform-settings',
    'update-platform-settings',
    'get-invites',
    'upsert-invite',
    'delete-invite',
    'get-partners',
    'upsert-partner',
    'delete-partner',
    'admin-delete-user',
    'admin-update-card-limit',
    'admin-cancel-duplicate-cards',
    'admin-withdraw-profit',
    'get-base-collateral-balance',
    'get-rain-balances',
    'get-treasury-policy',
    'get-tx-destination',
    'create-corporate-application',
    'create-authorized-user',
    'get-collateral-balance',
    'reverse-hold',
    'link-rain-user'
  ]);

  const auth = ADMIN_ONLY_ACTIONS.has(action)
    ? await requireAdmin(req, res)
    : await requireAuth(req, res);
  if (!auth) return;

  // Ownership checks for user-scoped actions (IDOR protection)
  const targetUserParam = (req.query.userId as string) || (req.body?.userId as string) || (req.body?.email as string) || (req.query.email as string);
  if (
    ['get-ledger-balance', 'check-user-deposits', 'check-user-deposits-tron', 'get-user-tron-address', 'check-application', 'get-user-by-email', 'update-rain-user', 'create-card', 'get-cards'].includes(action) &&
    targetUserParam &&
    !isOwnerOrAdmin(auth, targetUserParam)
  ) {
    return res.status(403).json({ error: 'Acesso negado: você só pode consultar ou operar sua própria conta.' });
  }

  if (action === 'onboard-user' && !auth.isAdmin) {
    const onboardTarget = req.body?.userId || req.body?.userData?.email;
    if (!onboardTarget || !isOwnerOrAdmin(auth, onboardTarget)) {
      return res.status(403).json({ error: 'Acesso negado: onboarding permitido apenas para a própria conta.' });
    }
  }

  if (['get-card-secrets', 'toggle-status', 'change-pin', 'get-transactions'].includes(action)) {
    const cardIdParam = String((req.query.cardId as string) || (req.body?.cardId as string) || '').trim();
    if (cardIdParam) {
      let allowed = await isCardOwnerOrAdmin(auth, cardIdParam);
      // Auto-cura: se o cartão foi emitido pela Rain/Admin mas ainda não estava mapeado na tabela `cards`,
      // confirma na Rain se o cardId pertence ao rain_user_id do usuário autenticado e grava o vínculo.
      if (!allowed && !auth.isAdmin && auth.userId && SUPABASE_URL && SUPABASE_KEY) {
        try {
          const uRes = await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(auth.userId)}&select=rain_user_id`, {
            headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }
          });
          const uRows = uRes.ok ? await uRes.json() : [];
          const rainUid = uRows?.[0]?.rain_user_id;
          if (rainUid) {
            const cRes = await fetch(`${RAIN_API_URL}/issuing/cards?userId=${encodeURIComponent(rainUid)}`, {
              method: 'GET',
              headers: { 'Api-Key': apiKey, 'Accept': 'application/json' }
            });
            if (cRes.ok) {
              const cJson = await cRes.json();
              const cList: any[] = Array.isArray(cJson) ? cJson : (cJson?.cards || cJson?.data || []);
              const matched = cList.find((c: any) => String(c?.id || '') === cardIdParam);
              if (matched) {
                await mapCardToUser(cardIdParam, auth.userId);
                await fetch(`${SUPABASE_URL}/rest/v1/cards`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'apikey': SUPABASE_KEY,
                    'Authorization': `Bearer ${SUPABASE_KEY}`,
                    'Prefer': 'resolution=merge-duplicates'
                  },
                  body: JSON.stringify({
                    id: cardIdParam,
                    user_id: auth.userId,
                    last4: matched.last4 || null,
                    status: String(matched.status || 'ACTIVE').toUpperCase()
                  })
                }).catch(() => {});
                allowed = true;
              }
            }
          }
        } catch {}
      }
      if (!allowed) {
        return res.status(403).json({ error: 'Acesso negado: este cartão não pertence ao usuário autenticado.' });
      }
    } else if (action === 'get-transactions' && targetUserParam && !isOwnerOrAdmin(auth, targetUserParam)) {
      return res.status(403).json({ error: 'Acesso negado.' });
    } else if (action !== 'get-transactions' && !auth.isAdmin) {
      return res.status(400).json({ error: 'cardId é obrigatório.' });
    }
  }

  if (action === 'get-invites') {
    try {
      const [registry, allUsers] = await Promise.all([
        getInviteRegistry(true),
        getAllUsers().catch(() => [])
      ]);

      const allCodes = buildAllInviteCodes(registry, allUsers);
      const useCountByCode = new Map<string, number>();
      const useCountByInviteId = new Map<string, number>();
      for (const r of registry.redemptions) {
        const k = normalizeInviteCode(r.code);
        useCountByCode.set(k, (useCountByCode.get(k) || 0) + 1);
        if (r.inviteId) {
          useCountByInviteId.set(r.inviteId, (useCountByInviteId.get(r.inviteId) || 0) + 1);
        }
      }

      const enrichedCodes = allCodes.map((c) => {
        const byId = useCountByInviteId.get(c.id) || 0;
        const byCode = useCountByCode.get(normalizeInviteCode(c.code)) || 0;
        return {
          ...c,
          usesCount: Math.max(byId, byCode)
        };
      });

      return res.status(200).json({
        success: true,
        codes: enrichedCodes,
        redemptions: registry.redemptions,
        updatedAt: registry.updatedAt
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao carregar convites.' });
    }
  }

  if (action === 'upsert-invite') {
    try {
      const id = String(req.body?.id || '').trim();
      const code = normalizeInviteCode(req.body?.code || '');
      const ownerUserId = req.body?.ownerUserId ? String(req.body.ownerUserId).trim() : undefined;
      const ownerLabel = String(req.body?.ownerLabel || 'Campanha / KorePay').trim();
      const rawMaxUses = req.body?.maxUses;
      const maxUses = rawMaxUses === null || rawMaxUses === '' || rawMaxUses === undefined ? null : Math.max(1, Math.floor(Number(rawMaxUses)));
      const active = req.body?.active !== false;
      const notes = String(req.body?.notes || '').trim().slice(0, 200);

      if (!code || code.length < 3) {
        return res.status(400).json({ error: 'Código inválido (mínimo 3 caracteres alfanuméricos).' });
      }

      const registry = await getInviteRegistry(true);
      const conflict = registry.codes.find((c) => normalizeInviteCode(c.code) === code && c.id !== id);
      if (conflict) {
        return res.status(409).json({ error: `O código "${code}" já está em uso por ${conflict.ownerLabel}.` });
      }

      const now = new Date().toISOString();
      const existingIdx = id ? registry.codes.findIndex((c) => c.id === id) : -1;
      let savedRecord;
      if (existingIdx >= 0) {
        savedRecord = {
          ...registry.codes[existingIdx],
          code,
          ownerUserId,
          ownerLabel,
          maxUses,
          active,
          notes,
          updatedAt: now
        };
        registry.codes[existingIdx] = savedRecord;
      } else {
        savedRecord = {
          id: id || `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          code,
          ownerUserId,
          ownerLabel,
          maxUses,
          active,
          notes,
          createdAt: now,
          updatedAt: now
        };
        registry.codes.unshift(savedRecord);
      }

      await saveInviteRegistry(registry, auth.email || auth.userId || 'admin');
      return res.status(200).json({ success: true, invite: savedRecord });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao salvar código de convite.' });
    }
  }

  if (action === 'delete-invite') {
    try {
      const id = String(req.body?.id || '').trim();
      const code = normalizeInviteCode(req.body?.code || '');
      if (!id && !code) {
        return res.status(400).json({ error: 'id ou code é obrigatório.' });
      }
      const registry = await getInviteRegistry(true);
      const before = registry.codes.length;
      registry.codes = registry.codes.filter((c) => c.id !== id && (!code || normalizeInviteCode(c.code) !== code));
      if (registry.codes.length === before && id.startsWith('inv_user_')) {
        // Se era um código automático ainda não persistido, grava como desativado para que não reapareça ativo
        const ownerUid = id.replace(/^inv_user_/, '');
        registry.codes.unshift({
          id,
          code: code || `DISABLED-${ownerUid.slice(-4)}`,
          ownerUserId: ownerUid,
          ownerLabel: 'Removido',
          maxUses: 0,
          active: false,
          notes: 'Removido pelo admin',
          createdAt: new Date().toISOString()
        });
      }
      await saveInviteRegistry(registry, auth.email || auth.userId || 'admin');
      return res.status(200).json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao deletar código de convite.' });
    }
  }

  if (action === 'get-partners') {
    try {
      const registry = await getInviteRegistry(true);
      const partners = registry.partners || [];
      const redemptions = registry.redemptions || [];
      const codes = registry.codes || [];

      const enriched = partners.map((p) => {
        const myCodes = codes.filter((c) => c.ownerUserId === p.userId).map((c) => normalizeInviteCode(c.code));
        const myRedemptions = redemptions.filter(
          (r) => r.ownerUserId === p.userId || myCodes.includes(normalizeInviteCode(r.code))
        );
        return {
          ...p,
          codesCount: myCodes.length,
          referralsCount: myRedemptions.length
        };
      });

      return res.status(200).json({ success: true, partners: enriched });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao carregar representantes.' });
    }
  }

  if (action === 'upsert-partner') {
    try {
      const id = String(req.body?.id || '').trim();
      const userId = String(req.body?.userId || '').trim();
      const ownerLabel = String(req.body?.ownerLabel || '').trim();
      const slug = normalizePartnerSlug(req.body?.slug || ownerLabel || userId);
      const commissionRate = req.body?.commissionRate === '' || req.body?.commissionRate === null || req.body?.commissionRate === undefined
        ? 0
        : Math.max(0, Math.min(100, Number(req.body?.commissionRate) || 0));
      const active = req.body?.active !== false;
      const notes = String(req.body?.notes || '').trim().slice(0, 200);
      const rawAuthEmail = String(req.body?.authorizedEmail || '').trim().toLowerCase();
      if (rawAuthEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawAuthEmail)) {
        return res.status(400).json({ error: 'E-mail autorizado inválido.' });
      }
      const authorizedEmail = rawAuthEmail || undefined;

      if (!userId) return res.status(400).json({ error: 'Selecione um usuário para ser representante.' });
      if (!slug || slug.length < 2) return res.status(400).json({ error: 'Slug inválido (mínimo 2 caracteres).' });

      const registry = await getInviteRegistry(true);
      const partners = registry.partners || [];
      const conflictSlug = partners.find((p) => normalizePartnerSlug(p.slug) === slug && p.id !== id);
      if (conflictSlug) {
        return res.status(409).json({ error: `O link /partner/${slug} já está em uso por ${conflictSlug.ownerLabel}.` });
      }
      const conflictUser = partners.find((p) => p.userId === userId && p.id !== id);
      if (conflictUser) {
        return res.status(409).json({ error: `Este usuário já é um representante (/partner/${conflictUser.slug}).` });
      }

      const now = new Date().toISOString();
      const idx = id ? partners.findIndex((p) => p.id === id) : -1;
      const record = {
        id: idx >= 0 ? partners[idx].id : `prt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId,
        ownerLabel: ownerLabel || slug,
        slug,
        ...(authorizedEmail ? { authorizedEmail } : {}),
        commissionRate,
        active,
        notes,
        createdAt: idx >= 0 ? partners[idx].createdAt : now,
        updatedAt: now
      };

      const nextPartners = [...partners];
      if (idx >= 0) nextPartners[idx] = record;
      else nextPartners.unshift(record);

      await saveInviteRegistry({ ...registry, partners: nextPartners }, auth?.userId || 'admin');
      return res.status(200).json({ success: true, partner: record });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao salvar representante.' });
    }
  }

  if (action === 'admin-merge-accounts') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
    try {
      const sourceUserId = String(req.body?.sourceUserId || '').trim();
      const targetUserId = String(req.body?.targetUserId || '').trim();
      if (!sourceUserId || !targetUserId) {
        return res.status(400).json({ error: 'sourceUserId e targetUserId são obrigatórios.' });
      }
      if (sourceUserId === targetUserId) {
        return res.status(400).json({ error: 'As contas de origem e destino devem ser diferentes.' });
      }

      const sourceBal = await getUserBalance(sourceUserId).catch(() => null);
      const avail = Number((sourceBal as any)?.available ?? 0);
      if (avail > 0.01) {
        return res.status(400).json({
          error: `A conta de origem (${sourceUserId}) possui saldo de $${avail.toFixed(2)} USDT. Apenas contas vazias podem ser mescladas.`,
        });
      }

      const sbUrl = process.env.SUPABASE_URL || '';
      const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
      if (!sbUrl || !sbKey) return res.status(500).json({ error: 'Supabase não configurado.' });

      const headers = {
        apikey: sbKey,
        Authorization: `Bearer ${sbKey}`,
        'Content-Type': 'application/json',
      };

      const [srcRes, tgtRes] = await Promise.all([
        fetch(`${sbUrl}/rest/v1/users?id=eq.${encodeURIComponent(sourceUserId)}&select=*&limit=1`, { headers }),
        fetch(`${sbUrl}/rest/v1/users?id=eq.${encodeURIComponent(targetUserId)}&select=*&limit=1`, { headers }),
      ]);
      const srcRows = srcRes.ok ? await srcRes.json() : [];
      const tgtRows = tgtRes.ok ? await tgtRes.json() : [];
      if (!srcRows[0] || !tgtRows[0]) {
        return res.status(404).json({ error: 'Conta de origem ou destino não encontrada.' });
      }

      const src = srcRows[0];
      const tgt = tgtRows[0];
      const srcKd = src.kyc_data || {};
      const tgtKd = tgt.kyc_data || {};

      const linkedDids = Array.from(
        new Set([
          ...(Array.isArray(tgtKd.linked_dids) ? tgtKd.linked_dids : []),
          ...(Array.isArray(srcKd.linked_dids) ? srcKd.linked_dids : []),
          sourceUserId,
        ].filter(Boolean))
      );

      const mergedKycData = {
        ...tgtKd,
        linked_dids: linkedDids,
        ...(!tgtKd.telegram_id && srcKd.telegram_id ? { telegram_id: srcKd.telegram_id } : {}),
        ...(!tgtKd.telegram_username && srcKd.telegram_username ? { telegram_username: srcKd.telegram_username } : {}),
        ...(!tgtKd.real_email && (srcKd.real_email || (src.email && !String(src.email).endsWith('@korepay.com')))
          ? { real_email: srcKd.real_email || src.email }
          : {}),
      };

      const patchRes = await fetch(`${sbUrl}/rest/v1/users?id=eq.${encodeURIComponent(targetUserId)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ kyc_data: mergedKycData }),
      });
      if (!patchRes.ok) {
        return res.status(500).json({ error: 'Falha ao atualizar conta de destino.' });
      }

      await Promise.all([
        fetch(`${sbUrl}/rest/v1/cards?user_id=eq.${encodeURIComponent(sourceUserId)}`, { method: 'DELETE', headers }).catch(() => null),
        fetch(`${sbUrl}/rest/v1/transactions?user_id=eq.${encodeURIComponent(sourceUserId)}`, { method: 'DELETE', headers }).catch(() => null),
      ]);
      await fetch(`${sbUrl}/rest/v1/users?id=eq.${encodeURIComponent(sourceUserId)}`, { method: 'DELETE', headers });

      return res.status(200).json({
        success: true,
        targetUserId,
        removedSourceUserId: sourceUserId,
        linkedDids,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao mesclar contas.' });
    }
  }

  if (action === 'admin-delete-user') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
    try {
      const targetUserId = String(req.body?.userId || '').trim();
      if (!targetUserId) return res.status(400).json({ error: 'userId é obrigatório.' });

      const bal = await getUserBalance(targetUserId).catch(() => 0);
      if (Number(bal) > 0.01) {
        return res.status(400).json({
          error: `Não é possível excluir um usuário com saldo positivo ($${Number(bal).toFixed(2)} USDT). Zere o saldo primeiro.`
        });
      }

      const sbUrl = process.env.SUPABASE_URL || '';
      const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
      if (!sbUrl || !sbKey) return res.status(500).json({ error: 'Supabase não configurado.' });

      const headers = { apikey: sbKey, Authorization: `Bearer ${sbKey}` };
      // Limpa tabelas dependentes antes de remover o usuário
      await Promise.all([
        fetch(`${sbUrl}/rest/v1/cards?user_id=eq.${encodeURIComponent(targetUserId)}`, { method: 'DELETE', headers }).catch(() => null),
        fetch(`${sbUrl}/rest/v1/transactions?user_id=eq.${encodeURIComponent(targetUserId)}`, { method: 'DELETE', headers }).catch(() => null)
      ]);

      const delRes = await fetch(`${sbUrl}/rest/v1/users?id=eq.${encodeURIComponent(targetUserId)}`, {
        method: 'DELETE',
        headers
      });
      if (!delRes.ok) {
        const txt = await delRes.text().catch(() => '');
        return res.status(500).json({ error: `Falha ao excluir usuário no banco: ${txt || delRes.status}` });
      }

      return res.status(200).json({ success: true, deletedUserId: targetUserId });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao excluir usuário.' });
    }
  }

  if (action === 'delete-partner') {
    try {
      const id = String(req.body?.id || req.query?.id || '').trim();
      if (!id) return res.status(400).json({ error: 'id é obrigatório.' });
      const registry = await getInviteRegistry(true);
      const nextPartners = (registry.partners || []).filter((p) => p.id !== id);
      await saveInviteRegistry({ ...registry, partners: nextPartners }, auth?.userId || 'admin');
      return res.status(200).json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao deletar representante.' });
    }
  }

  // ==================== PORTAL DO REPRESENTANTE (100% READ-ONLY) ====================
  if (action === 'get-partner-dashboard') {
    if (req.method !== 'GET') {
      return res.status(405).json({ error: 'Portal do representante é estritamente somente leitura (GET).' });
    }
    try {
      const slug = normalizePartnerSlug(String(req.query?.slug || ''));
      if (!slug) return res.status(400).json({ error: 'Slug do representante é obrigatório.' });

      const [registry, allUsers] = await Promise.all([
        getInviteRegistry(true),
        getAllUsers().catch(() => [])
      ]);

      const partner = (registry.partners || []).find((p) => normalizePartnerSlug(p.slug) === slug);
      if (!partner) {
        return res.status(404).json({ error: 'Representante não encontrado.' });
      }
      if (!partner.active && !auth?.isAdmin) {
        return res.status(403).json({ error: 'Acesso de representante pausado ou revogado.' });
      }

      // Verifica se o usuário autenticado é o próprio dono do portal ou Admin
      const callerResolvedId = auth?.userId ? await resolveInternalUserId(auth.userId).catch(() => auth.userId) : '';
      const partnerUser = allUsers.find((u: any) => u.id === partner.userId);
      const callerEmail = String(auth?.email || '').trim().toLowerCase();
      const partnerEmail = String(partnerUser?.email || '').trim().toLowerCase();
      const partnerRealEmail = String(partnerUser?.kyc_data?.real_email || '').trim().toLowerCase();
      const partnerAuthorizedEmail = String(partner.authorizedEmail || '').trim().toLowerCase();

      const isPartnerOwner =
        auth?.isAdmin ||
        auth?.userId === partner.userId ||
        callerResolvedId === partner.userId ||
        (callerEmail && partnerEmail && callerEmail === partnerEmail) ||
        (callerEmail && partnerRealEmail && callerEmail === partnerRealEmail) ||
        (callerEmail && partnerAuthorizedEmail && callerEmail === partnerAuthorizedEmail);

      if (!isPartnerOwner) {
        return res.status(403).json({ error: 'Você não tem permissão para acessar o painel deste representante.' });
      }

      // Códigos do representante (custom + equivalentes legados + código pessoal)
      const myCustomCodes = (registry.codes || []).filter((c) => c.ownerUserId === partner.userId);
      const codeSet = new Set<string>();
      for (const c of myCustomCodes) {
        codeSet.add(normalizeInviteCode(c.code));
        for (const lc of c.legacyCodes || []) codeSet.add(normalizeInviteCode(lc));
      }
      if (partnerUser) {
        codeSet.add(buildDefaultUserCode(partnerUser));
        codeSet.add(buildLegacyDefaultUserCode(partnerUser));
      }

      // Indicações dele
      const myRedemptions = (registry.redemptions || []).filter(
        (r) => r.ownerUserId === partner.userId || codeSet.has(normalizeInviteCode(r.code))
      );

      // Vincula indicados a usuários da plataforma (por username) para somar volume AGREGADO sem vazar extratos
      const referredUserIds = new Set<string>();
      const referredUsersByUsername = new Map<string, any>();
      for (const u of allUsers) {
        const un = String(u.username || '').replace(/^@/, '').toLowerCase();
        if (un) referredUsersByUsername.set(un, u);
      }
      for (const r of myRedemptions) {
        const un = String(r.username || '').replace(/^@/, '').toLowerCase();
        const matched = un ? referredUsersByUsername.get(un) : null;
        if (matched?.id) referredUserIds.add(matched.id);
      }

      // Soma volume movimentado AGREGADO dos indicados (depósitos + compras no cartão), sem retornar extrato individual
      let totalReferredVolumeUsdt = 0;
      let totalReferredTxCount = 0;
      let activeReferredUsersCount = 0;
      if (referredUserIds.size > 0) {
        const txLists = await Promise.all(
          Array.from(referredUserIds).slice(0, 50).map((uid) => getUserTransactions(uid).catch(() => []))
        );
        for (const list of txLists) {
          let userVol = 0;
          for (const tx of list || []) {
            const amt = Math.abs(Number(tx.amount || 0));
            if (amt > 0 && tx.status !== 'failed' && tx.status !== 'declined') {
              userVol += amt;
              totalReferredTxCount += 1;
            }
          }
          if (userVol > 0) activeReferredUsersCount += 1;
          totalReferredVolumeUsdt += userVol;
        }
      }

      const nowMs = Date.now();
      const last7d = myRedemptions.filter((r) => nowMs - new Date(r.redeemedAt).getTime() <= 7 * 86400000).length;
      const last30d = myRedemptions.filter((r) => nowMs - new Date(r.redeemedAt).getTime() <= 30 * 86400000).length;

      // Série dos últimos 14 dias
      const dailySeries: { date: string; label: string; count: number }[] = [];
      for (let i = 13; i >= 0; i--) {
        const d = new Date(nowMs - i * 86400000);
        const key = d.toISOString().slice(0, 10);
        const label = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
        dailySeries.push({ date: key, label, count: 0 });
      }
      const dayMap = new Map(dailySeries.map((d) => [d.date, d]));
      for (const r of myRedemptions) {
        const k = String(r.redeemedAt || '').slice(0, 10);
        const b = dayMap.get(k);
        if (b) b.count += 1;
      }

      // Lista de indicados com privacidade (sem saldo, sem extrato, sem endereço)
      const referrals = myRedemptions.map((r) => {
        const rawName = [r.firstName, r.lastName].filter(Boolean).join(' ') || (r.username ? `@${r.username}` : 'Usuário');
        const un = String(r.username || '').replace(/^@/, '').toLowerCase();
        const matched = un ? referredUsersByUsername.get(un) : null;
        return {
          id: r.id,
          displayName: rawName,
          username: r.username ? `@${r.username}` : null,
          code: r.code,
          redeemedAt: r.redeemedAt,
          accountStatus: matched ? 'Conta KorePay ativa' : 'Ativado no Bot'
        };
      });

      return res.status(200).json({
        success: true,
        readOnly: true,
        partner: {
          id: partner.id,
          ownerLabel: partner.ownerLabel,
          slug: partner.slug,
          commissionRate: partner.commissionRate || 0,
          active: partner.active,
          codes: Array.from(codeSet)
        },
        kpis: {
          totalReferrals: myRedemptions.length,
          last7d,
          last30d,
          activeReferredUsers: activeReferredUsersCount,
          totalReferredVolumeUsdt: Number(totalReferredVolumeUsdt.toFixed(2)),
          avgTicketUsdt: totalReferredTxCount > 0 ? Number((totalReferredVolumeUsdt / totalReferredTxCount).toFixed(2)) : 0,
          totalReferredTxCount
        },
        dailySeries,
        referrals
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao carregar portal do representante.' });
    }
  }

  // ==================== GATE DE CONVITE PARA NOVOS USUÁRIOS NO APP ====================
  const INVITE_GATE_CUTOFF_MS = new Date('2026-12-01T17:15:00.000Z').getTime();

  if (action === 'lookup-korepay-user') {
    try {
      const raw = String(req.query?.username || req.body?.username || '').trim().replace(/^@/, '').toLowerCase();
      if (!raw || raw.length < 2) {
        return res.status(200).json({ found: false });
      }
      const callerId = auth?.userId || '';
      const resolvedCallerId = callerId ? await resolveInternalUserId(callerId).catch(() => callerId) : '';
      const allUsers = await getAllUsers().catch(() => []);
      const matched = allUsers.find((u: any) => {
        const un = String(u.username || '').replace(/^@/, '').toLowerCase();
        const tgUn = String(u.kyc_data?.telegram_username || '').replace(/^@/, '').toLowerCase();
        return (un && un === raw) || (tgUn && tgUn === raw);
      });
      if (!matched) return res.status(200).json({ found: false });
      if (matched.id === resolvedCallerId || matched.id === callerId) {
        return res.status(200).json({ found: false, self: true, error: 'Você não pode transferir para você mesmo.' });
      }
      const prefs = await getUserPrefs(matched.id).catch(() => ({ lang: 'pt-BR' as const, avatarDataUrl: null }));
      return res.status(200).json({
        found: true,
        user: {
          id: matched.id,
          username: matched.username || matched.kyc_data?.telegram_username || raw,
          fullName: matched.full_name || matched.fullName || (matched.username ? `@${matched.username}` : 'Usuário KorePay'),
          avatarUrl: prefs.avatarDataUrl || null
        }
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao buscar usuário.' });
    }
  }

  if (action === 'transfer-p2p') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
    try {
      const rawUsername = String(req.body?.recipientUsername || '').trim().replace(/^@/, '').toLowerCase();
      const amount = Number(req.body?.amount || 0);
      if (!rawUsername) return res.status(400).json({ error: 'Informe o @usuário de destino.' });
      if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: 'Informe um valor maior que zero.' });

      const callerId = auth?.userId || '';
      const resolvedSenderId = callerId ? await resolveLedgerUserId(callerId) : '';
      if (!resolvedSenderId) return res.status(401).json({ error: 'Usuário não autenticado.' });

      // Verificação 2FA por e-mail (server-side) quando ativado pelo usuário
      const senderPrefs = await getUserPrefs(resolvedSenderId, true).catch(() => null);
      if (senderPrefs?.securityPrefs?.email2faEnabled) {
        const { verifyWithdrawOtpToken } = await import('./_email-notifier.js');
        const tok = String(req.body?.emailOtpToken || '');
        if (!verifyWithdrawOtpToken(resolvedSenderId, tok) && !verifyWithdrawOtpToken(callerId, tok)) {
          return res.status(403).json({
            error: 'Confirmação por código de e-mail (2FA) obrigatória para enviar USDT.',
            requireEmailOtp: true
          });
        }
      }

      const allUsers = await getAllUsers();
      const recipientUser = allUsers.find((u: any) => {
        const un = String(u.username || '').replace(/^@/, '').toLowerCase();
        const tgUn = String(u.kyc_data?.telegram_username || '').replace(/^@/, '').toLowerCase();
        return (un && un === rawUsername) || (tgUn && tgUn === rawUsername);
      });
      if (!recipientUser) return res.status(404).json({ error: `Usuário @${rawUsername} não encontrado na KorePay.` });
      if (recipientUser.id === resolvedSenderId) return res.status(400).json({ error: 'Você não pode enviar para sua própria conta.' });

      const senderBal = await getUserBalance(resolvedSenderId);
      if (senderBal.available < amount) {
        return res.status(400).json({
          error: `Saldo insuficiente. Disponível: $${senderBal.available.toFixed(2)} USDT.`
        });
      }

      const senderUser = allUsers.find((u: any) => u.id === resolvedSenderId);
      const senderLabel = senderUser?.username ? `@${senderUser.username}` : (senderUser?.email || resolvedSenderId);
      const recipientLabel = recipientUser.username ? `@${recipientUser.username}` : `@${rawUsername}`;
      const internalTxId = `p2p_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      const je = await transferInternalP2P(
        resolvedSenderId,
        recipientUser.id,
        amount,
        0,
        `Envio KorePay → ${recipientLabel}`,
        internalTxId
      );

      await Promise.all([
        import('./telegram-notifier.js')
          .then(m => m.notifyWithdrawal(resolvedSenderId, amount, undefined, `KorePay → ${recipientLabel}`))
          .catch(() => {}),
        import('./telegram-notifier.js')
          .then(m => m.notifyDepositReceived(recipientUser.id, amount, undefined, `KorePay ← ${senderLabel}`))
          .catch(() => {})
      ]);

      const newBalance = await getUserBalance(resolvedSenderId);
      return res.status(200).json({
        success: true,
        internalTransfer: true,
        txHash: internalTxId,
        network: 'internal',
        amount,
        fee: 0,
        recipientLabel,
        recipientName: recipientUser.full_name || recipientLabel,
        timestamp: new Date().toISOString(),
        journalEntry: je,
        newBalance
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao processar envio interno.' });
    }
  }

  if (action === 'get-user-prefs') {
    try {
      const callerId = auth?.userId || '';
      const resolvedId = callerId ? await resolveInternalUserId(callerId).catch(() => callerId) : '';
      const prefs = await getUserPrefs(resolvedId || callerId);
      return res.status(200).json({ success: true, prefs });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao carregar preferências.' });
    }
  }

  if (action === 'get-my-kyc-profile') {
    try {
      const callerId = auth?.userId || '';
      const resolvedId = callerId ? await resolveInternalUserId(callerId).catch(() => callerId) : '';
      const targetId = resolvedId || callerId;
      if (!targetId || !SUPABASE_URL || !SUPABASE_KEY) {
        return res.status(200).json({ success: true, profile: null });
      }
      const r = await fetch(
        `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(targetId)}&select=id,email,kyc_status,rain_user_id,kyc_data&limit=1`,
        { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
      );
      const rows = r.ok ? await r.json() : [];
      const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
      return res.status(200).json({
        success: true,
        profile: row
          ? {
              id: row.id,
              email: row.email || '',
              kyc_status: row.kyc_status || null,
              rain_user_id: row.rain_user_id || null,
              kyc_data: row.kyc_data || {}
            }
          : null
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao carregar perfil KYC.' });
    }
  }

  if (action === 'check-username') {
    try {
      const raw = String(req.query.username || '').trim().toLowerCase().replace(/^@/, '');
      if (!/^[a-z0-9_]{3,15}$/.test(raw)) {
        return res.status(200).json({ available: false });
      }
      const callerId = auth?.userId || '';
      const resolvedId = callerId ? await resolveInternalUserId(callerId).catch(() => callerId) : '';
      if (!SUPABASE_URL || !SUPABASE_KEY) {
        return res.status(200).json({ available: true });
      }
      const r = await fetch(
        `${SUPABASE_URL}/rest/v1/users?kyc_data->>username=ilike.${encodeURIComponent(raw)}&select=id&limit=5`,
        { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
      );
      const rows: any[] = r.ok ? await r.json() : [];
      const taken = rows.some((u: any) => u.id !== callerId && u.id !== resolvedId);
      return res.status(200).json({ available: !taken });
    } catch {
      return res.status(200).json({ available: true });
    }
  }

  if (action === 'accept-card-agreements') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
    try {
      const callerId = auth?.userId || '';
      const resolvedId = callerId ? await resolveInternalUserId(callerId).catch(() => callerId) : '';
      const targetId = resolvedId || callerId;
      if (!targetId || !SUPABASE_URL || !SUPABASE_KEY) {
        return res.status(401).json({ error: 'Usuário não autenticado.' });
      }
      const gRes = await fetch(
        `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(targetId)}&select=kyc_data&limit=1`,
        { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
      );
      const rows = gRes.ok ? await gRes.json() : [];
      const existingKyc = rows?.[0]?.kyc_data || {};
      const clientIp = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
      const userAgent = String(req.headers['user-agent'] || '').slice(0, 260);
      const agreementsRecord = {
        version: '2026-12-rain-intl-v1',
        acceptedAt: new Date().toISOString(),
        ip: clientIp || undefined,
        userAgent: userAgent || undefined,
        clauses: {
          esignConsent: true,
          cardTermsAndIssuerPrivacy: true,
          accuracyAndRules: true,
          noUnauthorizedSolicitation: true,
          platformTos: true
        }
      };
      await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(targetId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
        body: JSON.stringify({
          kyc_data: {
            ...existingKyc,
            agreements_accepted: agreementsRecord
          }
        })
      });
      return res.status(200).json({ success: true, acceptedAt: agreementsRecord.acceptedAt });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao registrar aceite dos contratos.' });
    }
  }

  if (action === 'send-email-otp') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
    try {
      const callerId = auth?.userId || '';
      const resolvedId = callerId ? await resolveInternalUserId(callerId).catch(() => callerId) : '';
      const purpose = String(req.body?.purpose || 'withdraw') as 'enable_2fa' | 'disable_2fa' | 'withdraw' | 'test_notif';
      if (!['enable_2fa', 'disable_2fa', 'withdraw', 'test_notif'].includes(purpose)) {
        return res.status(400).json({ error: 'Finalidade de OTP inválida.' });
      }
      const overrideEmail = typeof req.body?.email === 'string' ? req.body.email.trim() : undefined;
      const { sendEmailOtp } = await import('./_email-notifier.js');
      const result = await sendEmailOtp(resolvedId || callerId, purpose, overrideEmail);
      if (!result.ok) {
        return res.status(result.cooldownSeconds ? 429 : 400).json({ error: result.error, cooldownSeconds: result.cooldownSeconds });
      }
      return res.status(200).json({ success: true, ...result });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao enviar código por e-mail.' });
    }
  }

  if (action === 'verify-email-otp') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
    try {
      const callerId = auth?.userId || '';
      const resolvedId = callerId ? await resolveInternalUserId(callerId).catch(() => callerId) : '';
      const purpose = String(req.body?.purpose || 'withdraw') as 'enable_2fa' | 'disable_2fa' | 'withdraw' | 'test_notif';
      const code = String(req.body?.code || '');
      if (!['enable_2fa', 'disable_2fa', 'withdraw', 'test_notif'].includes(purpose)) {
        return res.status(400).json({ error: 'Finalidade de OTP inválida.' });
      }
      const { verifyEmailOtp } = await import('./_email-notifier.js');
      const result = await verifyEmailOtp(resolvedId || callerId, code, purpose);
      if (!result.ok) {
        return res.status(400).json({ error: result.error });
      }
      return res.status(200).json({ success: true, verified: true, email: result.email, otpToken: result.otpToken });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao validar código.' });
    }
  }

  if (action === 'save-user-prefs') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
    try {
      const callerId = auth?.userId || '';
      const resolvedId = callerId ? await resolveInternalUserId(callerId).catch(() => callerId) : '';
      const targetId = resolvedId || callerId;
      if (!targetId) return res.status(401).json({ error: 'Usuário não autenticado.' });

      const patch: { lang?: any; avatarDataUrl?: string | null; securityPrefs?: Record<string, any> | null } = {};
      if (req.body?.lang !== undefined) {
        if (!VALID_LANGS.includes(req.body.lang)) {
          return res.status(400).json({ error: 'Idioma não suportado.' });
        }
        patch.lang = req.body.lang;
      }
      if (req.body?.avatarDataUrl !== undefined) {
        const check = validateAvatarDataUrl(req.body.avatarDataUrl);
        if (!check.ok) return res.status(400).json({ error: check.error || 'Imagem inválida.' });
        patch.avatarDataUrl = check.value;
      }
      if (req.body?.securityPrefs !== undefined && typeof req.body.securityPrefs === 'object') {
        patch.securityPrefs = req.body.securityPrefs;
      }

      const saved = await saveUserPrefs(targetId, patch);
      // Dispara e-mail de boas-vindas (idempotente — 1 única vez) se o usuário informou e-mail pela primeira vez
      const newEmail = typeof patch.securityPrefs?.email2faEmail === 'string' ? patch.securityPrefs.email2faEmail.trim() : '';
      if (newEmail && newEmail.includes('@')) {
        await import('./_email-notifier.js')
          .then(m => m.sendWelcomeEmail(targetId, newEmail))
          .catch(() => false);
      }
      return res.status(200).json({ success: true, prefs: saved });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao salvar preferências.' });
    }
  }

  if (action === 'check-invite-gate') {
    try {
      if (auth?.isAdmin) return res.status(200).json({ required: false, reason: 'admin' });
      const callerId = auth?.userId || '';
      const resolvedId = callerId ? await resolveInternalUserId(callerId).catch(() => callerId) : '';
      const [registry, allUsers] = await Promise.all([
        getInviteRegistry(true),
        getAllUsers().catch(() => [])
      ]);

      const callerEmail = String(auth?.email || '').trim().toLowerCase();
      const matchedUser = allUsers.find((u: any) => {
        const kd = u.kyc_data || {};
        const uEmail = String(u.email || '').trim().toLowerCase();
        const uRealEmail = String(kd.real_email || kd.email || '').trim().toLowerCase();
        return (
          u.id === callerId ||
          u.id === resolvedId ||
          (Array.isArray(kd.linked_dids) && kd.linked_dids.includes(callerId)) ||
          (callerEmail && (uEmail === callerEmail || uRealEmail === callerEmail))
        );
      });

      // Qualquer usuário JÁ cadastrado (antes do cutoff, ou já com nome/@username/KYC/cartão/termos)
      // NUNCA deve receber pedido de código de convite!
      if (matchedUser) {
        const kd = matchedUser.kyc_data || {};
        const kycApproved = String(matchedUser.kyc_status || '').toUpperCase() === 'APPROVED';
        const hasRainId = Boolean(matchedUser.rain_user_id);
        const hasProfile = Boolean(
          (matchedUser.full_name && String(matchedUser.full_name).trim().length > 1) ||
          (matchedUser.username && String(matchedUser.username).trim().length > 1) ||
          kd.agreements_accepted?.acceptedAt ||
          kd.real_email
        );
        const createdMs = matchedUser.created_at ? new Date(matchedUser.created_at).getTime() : NaN;
        const isBeforeCutoff = !Number.isNaN(createdMs) && createdMs < INVITE_GATE_CUTOFF_MS;

        if (isBeforeCutoff || kycApproved || hasRainId || hasProfile) {
          return res.status(200).json({ required: false, reason: 'existing_user' });
        }
      }

      // Verifica se já resgatou convite (no app ou no bot Telegram, por userId, telegramId ou @username)
      const kd = matchedUser?.kyc_data || {};
      const callerUsername = String(matchedUser?.username || kd.username || '').replace(/^@/, '').toLowerCase();
      const callerTgUsername = String(kd.telegram_username || '').replace(/^@/, '').toLowerCase();
      const callerTgId = kd.telegram_id ? String(kd.telegram_id).trim() : '';

      const alreadyRedeemed = (registry.redemptions || []).some((r) => {
        const rTid = String(r.telegramId || '').trim();
        const rUser = String(r.username || '').replace(/^@/, '').toLowerCase();
        if (rTid === `app:${callerId}` || rTid === `app:${resolvedId}`) return true;
        if (callerTgId && rTid === callerTgId) return true;
        if (callerUsername && rUser && rUser === callerUsername) return true;
        if (callerTgUsername && rUser && rUser === callerTgUsername) return true;
        return false;
      });

      if (alreadyRedeemed) {
        return res.status(200).json({ required: false, reason: 'already_redeemed' });
      }

      return res.status(200).json({ required: true });
    } catch (err: any) {
      // Fail-open em caso de erro de leitura para nunca travar clientes
      return res.status(200).json({ required: false, reason: 'fallback' });
    }
  }

  if (action === 'redeem-app-invite') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
    try {
      const normalized = normalizeInviteCode(req.body?.code || '');
      if (!normalized || normalized.length < 3) {
        return res.status(400).json({ error: 'Digite um código de convite válido.' });
      }

      const callerId = auth?.userId || '';
      const resolvedId = callerId ? await resolveInternalUserId(callerId).catch(() => callerId) : '';
      const callerEmail = String(auth?.email || '').trim();

      const [registry, allUsers] = await Promise.all([
        getInviteRegistry(true),
        getAllUsers().catch(() => [])
      ]);

      // Idempotência: se já resgatou, libera direto
      const appTag = `app:${resolvedId || callerId}`;
      const existing = (registry.redemptions || []).find((r) => r.telegramId === appTag || r.telegramId === `app:${callerId}`);
      if (existing) {
        return res.status(200).json({ success: true, code: existing.code, alreadyRedeemed: true });
      }

      // Busca o código em registry.codes (atual ou legado equivalente) ou nos códigos pessoais gerados para clientes existentes
      const resolvedCodes = buildAllInviteCodes(registry, allUsers);
      const matchedCode = resolveInviteCodeMatch(resolvedCodes, normalized);

      if (!matchedCode) {
        return res.status(404).json({ error: 'Código de convite não encontrado. Verifique e tente novamente.' });
      }
      if (matchedCode.active === false) {
        return res.status(422).json({ error: 'Este código de convite está inativo ou esgotado.' });
      }

      const matchSet = new Set([
        normalizeInviteCode(matchedCode.code),
        ...(matchedCode.legacyCodes || []).map((lc) => normalizeInviteCode(lc))
      ]);
      const usesSoFar = (registry.redemptions || []).filter(
        (r) => r.inviteId === matchedCode.id || matchSet.has(normalizeInviteCode(r.code))
      ).length;
      if (matchedCode.maxUses !== null && usesSoFar >= matchedCode.maxUses) {
        return res.status(422).json({ error: 'Este código de convite já atingiu o limite máximo de utilizações.' });
      }

      const matchedCaller = allUsers.find((u: any) => u.id === resolvedId || u.id === callerId);
      const redemption = {
        id: `rdm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        code: normalizeInviteCode(matchedCode.code),
        ...(normalized !== normalizeInviteCode(matchedCode.code) ? { legacyCode: normalized } : {}),
        inviteId: matchedCode.id,
        ownerUserId: matchedCode.ownerUserId,
        ownerLabel: matchedCode.ownerLabel,
        telegramId: appTag,
        username: matchedCaller?.username || undefined,
        firstName: matchedCaller?.full_name || callerEmail || 'Novo Usuário App',
        redeemedAt: new Date().toISOString()
      };

      const nextCodes = [...(registry.codes || [])];
      const existingIdx = nextCodes.findIndex((c) => c.id === matchedCode!.id);
      const nextUses = usesSoFar + 1;
      const shouldDeactivate = matchedCode.maxUses !== null && nextUses >= matchedCode.maxUses;
      if (existingIdx >= 0) {
        if (shouldDeactivate) nextCodes[existingIdx] = { ...nextCodes[existingIdx], active: false };
      } else {
        nextCodes.push({ ...matchedCode, active: !shouldDeactivate });
      }

      await saveInviteRegistry(
        {
          ...registry,
          codes: nextCodes,
          redemptions: [redemption, ...(registry.redemptions || [])]
        },
        callerId || 'app_user'
      );

      return res.status(200).json({ success: true, code: normalizeInviteCode(matchedCode.code) });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao validar código de convite.' });
    }
  }

  if (action === 'get-my-card-profile') {
    if (!auth.userId || !SUPABASE_URL || !SUPABASE_KEY) {
      return res.status(200).json({ user: null, maxAdditionalCards: 1, rainAddress: null, cardNicknames: {}, additionalCardIds: [], cardCreatedAtMap: {}, userCards: [] });
    }
    try {
      const targetUid = await resolveInternalUserId(auth.userId).catch(() => auth.userId as string);
      const r = await fetch(
        `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(targetUid)}&select=id,email,rain_user_id,kyc_status,kyc_data&limit=1`,
        { headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` } }
      );
      if (r.ok) {
        const rows = await r.json();
        const row = rows?.[0] || null;
        const maxAdditionalCards = Math.min(3, Math.max(0, Number(row?.kyc_data?.max_additional_cards ?? 1)));
        const cardNicknames: Record<string, string> =
          row?.kyc_data?.card_nicknames && typeof row.kyc_data.card_nicknames === 'object'
            ? row.kyc_data.card_nicknames
            : {};
        const additionalCardIds: string[] = Array.isArray(row?.kyc_data?.additional_card_ids)
          ? row.kyc_data.additional_card_ids.map(String)
          : [];
        let rainAddress: any = row?.kyc_data?.billing_address || row?.kyc_data?.address || null;
        let userCards: Array<{ id: string; last4: string; status: string; type: string; nickname: string }> = [];
        const cardCreatedAtMap: Record<string, number> = {};
        const rainKey = process.env.RAIN_API_KEY || '';
        if (row?.rain_user_id && RAIN_API_URL && rainKey) {
          try {
            const rainBase = RAIN_API_URL.replace(/\/+$/, '').replace(/\/issuing$/i, '');
            const cardsFilter = row?.rain_user_id
              ? `or=(user_id.eq.${encodeURIComponent(row.id)},user_id.eq.${encodeURIComponent(row.rain_user_id)})`
              : `user_id=eq.${encodeURIComponent(row.id)}`;
            const [ruRes, rcRes, sbCardsRes] = await Promise.all([
              fetch(`${rainBase}/issuing/users/${encodeURIComponent(row.rain_user_id)}`, {
                headers: { 'Api-Key': rainKey, 'Accept': 'application/json' },
                signal: AbortSignal.timeout(3500),
              }).catch(() => null),
              fetch(`${rainBase}/issuing/cards?userId=${encodeURIComponent(row.rain_user_id)}`, {
                headers: { 'Api-Key': rainKey, 'Accept': 'application/json' },
                signal: AbortSignal.timeout(3500),
              }).catch(() => null),
              fetch(`${SUPABASE_URL}/rest/v1/cards?${cardsFilter}&select=id,created_at`, {
                headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` },
                signal: AbortSignal.timeout(3500),
              }).catch(() => null),
            ]);
            if (sbCardsRes && sbCardsRes.ok) {
              const sbCards = await sbCardsRes.json().catch(() => []);
              if (Array.isArray(sbCards)) {
                for (const item of sbCards) {
                  const cid = String(item?.id || '').trim();
                  const ts = item?.created_at ? new Date(item.created_at).getTime() : 0;
                  if (cid && Number.isFinite(ts) && ts > 0) {
                    cardCreatedAtMap[cid] = ts;
                  }
                }
              }
            }
            if (ruRes && ruRes.ok) {
              const ru = await ruRes.json().catch(() => null);
              if (ru?.address && (ru.address.line1 || ru.address.city || ru.address.postalCode)) {
                rainAddress = ru.address;
              }
            }
            if (rcRes && rcRes.ok) {
              const rc = await rcRes.json().catch(() => null);
              const rawList: any[] = Array.isArray(rc) ? rc : (rc?.cards || rc?.data || []);
              const valid = rawList.filter((c: any) => {
                const st = String(c?.status || '').toLowerCase();
                return c?.id && st && !['canceled', 'cancelled', 'terminated'].includes(st);
              });
              const indexed = valid.map((c: any, origIdx: number) => ({ c, origIdx }));
              indexed.sort((a, b) => {
                const ta = cardCreatedAtMap[String(a.c?.id || '')] || (a.c?.createdAt ? new Date(a.c.createdAt).getTime() : 0);
                const tb = cardCreatedAtMap[String(b.c?.id || '')] || (b.c?.createdAt ? new Date(b.c.createdAt).getTime() : 0);
                if (Number.isFinite(ta) && Number.isFinite(tb) && ta > 0 && tb > 0 && ta !== tb) {
                  return ta - tb;
                }
                const expA = Number(a.c?.expirationYear || 9999) * 12 + Number(a.c?.expirationMonth || 12);
                const expB = Number(b.c?.expirationYear || 9999) * 12 + Number(b.c?.expirationMonth || 12);
                if (expA !== expB) return expA - expB;
                const idxA = additionalCardIds.indexOf(String(a.c?.id || ''));
                const idxB = additionalCardIds.indexOf(String(b.c?.id || ''));
                if (idxA === -1 && idxB >= 0) return -1;
                if (idxB === -1 && idxA >= 0) return 1;
                if (idxA >= 0 && idxB >= 0 && idxA !== idxB) return idxA - idxB;
                return b.origIdx - a.origIdx;
              });
              userCards = indexed.map(({ c }, idx: number) => ({
                id: String(c.id),
                last4: String(c.last4 || ''),
                status: String(c.status || '').toLowerCase(),
                type: String(c.type || 'virtual').toLowerCase(),
                nickname: idx === 0 ? 'Principal' : String(cardNicknames[c.id] || c?.configuration?.displayName || '').trim(),
              }));
            }
          } catch {}
        }
        return res.status(200).json({ user: row, maxAdditionalCards, rainAddress, cardNicknames, additionalCardIds, cardCreatedAtMap, userCards });
      }
    } catch {}
    return res.status(200).json({ user: null, maxAdditionalCards: 1, rainAddress: null, cardNicknames: {}, additionalCardIds: [], cardCreatedAtMap: {}, userCards: [] });
  }

  if (action === 'get-my-invite-summary') {
    if (!auth.userId) {
      return res.status(401).json({ error: 'Sessão inválida.' });
    }
    try {
      const callerId = auth.userId;
      const resolvedId = await resolveInternalUserId(callerId).catch(() => callerId);
      const [registry, allUsers] = await Promise.all([
        getInviteRegistry(true),
        getAllUsers().catch(() => [])
      ]);

      const allCodes = buildAllInviteCodes(registry, allUsers);
      const fallbackUser = allUsers.find((u: any) => u.id === resolvedId || u.id === callerId);
      const callerUn = String(fallbackUser?.username || '').replace(/^@/, '').trim().toLowerCase();
      const callerEmail = String(auth.email || fallbackUser?.email || '').trim().toLowerCase();

      let myOwnedRecords = allCodes.filter(
        (c) => c.ownerUserId === resolvedId || c.ownerUserId === callerId
      );
      // Fallback defensivo: caso um código antigo tenha sido criado no Admin sem ownerUserId preenchido
      if (myOwnedRecords.every((c: any) => c.isAuto)) {
        const persistedByLabel = (registry.codes || []).filter((c) => {
          if (c.ownerUserId) return false;
          const lbl = String(c.ownerLabel || '').trim().toLowerCase();
          return (
            (callerUn && (lbl === `@${callerUn}` || lbl === callerUn)) ||
            (callerEmail && lbl === callerEmail)
          );
        });
        if (persistedByLabel.length > 0) {
          myOwnedRecords = [...persistedByLabel, ...myOwnedRecords];
        }
      }
      const primaryRecord =
        myOwnedRecords.find((c: any) => !c.isAuto && c.active !== false) ||
        myOwnedRecords.find((c) => c.active !== false) ||
        myOwnedRecords[0];

      // Fallback defensivo se o usuário recém-criado ainda não apareceu em getAllUsers
      const resolvedList = primaryRecord
        ? [primaryRecord]
        : buildAllInviteCodes(registry, [
            {
              id: resolvedId || callerId,
              username: fallbackUser?.username,
              full_name: fallbackUser?.full_name,
              email: auth.email || fallbackUser?.email
            }
          ]);
      const finalRecord = resolvedList.find(
        (c) => c.ownerUserId === resolvedId || c.ownerUserId === callerId
      );

      const myNormalizedCodes = new Set<string>();
      for (const c of myOwnedRecords) {
        myNormalizedCodes.add(normalizeInviteCode(c.code));
        for (const lc of c.legacyCodes || []) {
          myNormalizedCodes.add(normalizeInviteCode(lc));
        }
      }
      if (finalRecord?.code) {
        myNormalizedCodes.add(normalizeInviteCode(finalRecord.code));
      }
      if (fallbackUser) {
        myNormalizedCodes.add(buildLegacyDefaultUserCode(fallbackUser));
      }

      const myRedemptions = (registry.redemptions || []).filter(
        (r) =>
          r.ownerUserId === resolvedId ||
          r.ownerUserId === callerId ||
          myNormalizedCodes.has(normalizeInviteCode(r.code))
      );

      return res.status(200).json({
        success: true,
        code: finalRecord?.code || '',
        active: finalRecord ? finalRecord.active !== false : true,
        referralsCount: myRedemptions.length,
        goal: 10
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao carregar código de convite.' });
    }
  }

  if (action === 'save-login-pref') {
    const method = String(req.body?.method || '').trim().toLowerCase();
    const hint = String(req.body?.hint || '').trim().slice(0, 80);
    const tgId = String(req.body?.telegramId || '').trim();
    if (!['email', 'google', 'telegram', 'wallet'].includes(method)) {
      return res.status(400).json({ error: 'method inválido.' });
    }
    try {
      if (SUPABASE_URL && SUPABASE_KEY && auth.userId) {
        const gRes = await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(auth.userId)}&select=kyc_data`, {
          headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }
        });
        const rows = gRes.ok ? await gRes.json() : [];
        const existingKyc = rows?.[0]?.kyc_data || {};
        await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(auth.userId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` },
          body: JSON.stringify({
            kyc_data: {
              ...existingKyc,
              preferred_login_method: method,
              ...(hint ? { preferred_login_hint: hint } : {}),
              ...(tgId && /^\d+$/.test(tgId) ? { telegram_id: tgId } : {})
            }
          })
        }).catch(() => {});
        // Dispara e-mail de boas-vindas (idempotente — 1 única vez) quando o usuário entra com e-mail/Google pela primeira vez
        if (method === 'email' || method === 'google') {
          await import('./_email-notifier.js')
            .then(m => m.sendWelcomeEmail(auth.userId, auth.email || undefined))
            .catch(() => false);
        }
      }
      return res.status(200).json({ success: true });
    } catch {
      return res.status(200).json({ success: false });
    }
  }

  if (action === 'withdraw') {
    if (!auth.isAdmin && req.body?.userId && !isOwnerOrAdmin(auth, req.body.userId)) {
      return res.status(403).json({ error: 'Acesso negado: saque permitido apenas para a própria conta.' });
    }
    if (!auth.isAdmin) {
      req.body = { ...(req.body || {}), userId: auth.userId };
    }
    // Verificação 2FA por e-mail (server-side) quando ativado pelo usuário
    const withdrawUid = String(req.body?.userId || auth.userId || '');
    if (withdrawUid) {
      const resolvedWId = await resolveLedgerUserId(withdrawUid).catch(() => withdrawUid);
      const wPrefs = await getUserPrefs(resolvedWId, true).catch(() => null);
      if (wPrefs?.securityPrefs?.email2faEnabled) {
        const { verifyWithdrawOtpToken } = await import('./_email-notifier.js');
        const tok = String(req.body?.emailOtpToken || '');
        if (!verifyWithdrawOtpToken(resolvedWId, tok) && !verifyWithdrawOtpToken(withdrawUid, tok)) {
          return res.status(403).json({
            error: 'Confirmação por código de e-mail (2FA) obrigatória para realizar saques.',
            requireEmailOtp: true
          });
        }
      }
    }
  }

  // -----------------------------------------------------------------------
  // DIAGNOSTIC ACTIONS
  // -----------------------------------------------------------------------
  if (action === 'debug-env-addresses') {
    const adminKey = getAdminKeypair();
    let feePayerPublicKey = null;
    const feePayerKeyStr = process.env.VITE_SOLANA_FEE_PAYER_PRIVKEY;
    if (feePayerKeyStr) {
      try {
        let keypair;
        if (feePayerKeyStr.startsWith('[')) {
          keypair = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(feePayerKeyStr)));
        } else {
          keypair = Keypair.fromSecretKey(Uint8Array.from(feePayerKeyStr.split(',').map(Number)));
        }
        feePayerPublicKey = keypair.publicKey.toBase58();
      } catch (e: any) {
        feePayerPublicKey = `Error: ${e.message}`;
      }
    }

    const isSupabaseConfiguredVal = isSupabaseConfigured();
    let supabaseConnectionResult = 'Not Attempted';


    if (isSupabaseConfiguredVal) {
      try {
        const testRes = await fetch(`${SUPABASE_URL}/rest/v1/users?select=id&limit=1`, {
          headers: {
            'apikey': SUPABASE_KEY,
            'Authorization': `Bearer ${SUPABASE_KEY}`
          }
        });
        if (testRes.ok) {
          supabaseConnectionResult = 'Success (200 OK)';
        } else {
          supabaseConnectionResult = `Failed: ${testRes.status} ${testRes.statusText} - ${await testRes.text()}`;
        }
      } catch (e: any) {
        supabaseConnectionResult = `Error: ${e.message}`;
      }
    }

    return res.status(200).json({
      TREASURY_SOLANA,
      ADMIN_FEE_ADDRESS_SOLANA: process.env.ADMIN_FEE_ADDRESS_SOLANA || null,
      VITE_ADMIN_FEE_ADDRESS_SOLANA: process.env.VITE_ADMIN_FEE_ADDRESS_SOLANA || null,
      derivedAdminPublicKey: adminKey ? adminKey.publicKey.toBase58() : null,
      derivedFeePayerPublicKey: feePayerPublicKey,
      hasPrivateKey: !!process.env.ADMIN_PRIVATE_KEY_SOLANA,
      nodeEnv: process.env.NODE_ENV || null,
      isSupabaseConfigured: isSupabaseConfiguredVal,
      supabaseConnectionResult,
      resolvedSupabaseUrl: SUPABASE_URL,
      resolvedSupabaseKeyMasked: SUPABASE_KEY ? `${SUPABASE_KEY.slice(0, 15)}...${SUPABASE_KEY.slice(-6)}` : null
    });
  }

  // -----------------------------------------------------------------------
  // LEDGER ACTIONS (off-chain contábil)
  // -----------------------------------------------------------------------

  if (action === 'get-virtual-account' || action === 'create-virtual-account' || action === 'create-payment-account' || action === 'create-offramp-route' || action === 'simulate-va-transfer') {
    const allowedVaEmail = String(auth.email || '').trim().toLowerCase();
    if (allowedVaEmail !== 'lucas@simoes.tec.br') {
      return res.status(403).json({ error: 'Conta Global USD disponível apenas para contas autorizadas.' });
    }
    const vaEnv = {
      supabaseUrl: SUPABASE_URL,
      supabaseKey: SUPABASE_KEY,
      rainApiUrl: process.env.RAIN_VA_API_URL || RAIN_API_URL,
      rainApiKey: process.env.RAIN_VA_API_KEY || process.env.RAIN_API_KEY || '',
    };
    const vaMod = await import('./_virtual-accounts.js');
    if (action === 'get-virtual-account') {
      const r = await vaMod.handleGetVirtualAccount(auth.userId, vaEnv);
      return res.status(r.status).json(r.body);
    }
    if (action === 'create-virtual-account') {
      const r = await vaMod.handleCreateVirtualAccount(auth.userId, req.body || {}, vaEnv);
      return res.status(r.status).json(r.body);
    }
    if (action === 'create-payment-account') {
      const r = await vaMod.handleCreatePaymentAccount(auth.userId, req.body || {}, vaEnv);
      return res.status(r.status).json(r.body);
    }
    if (action === 'create-offramp-route') {
      const r = await vaMod.handleCreateOfframpRoute(auth.userId, req.body || {}, vaEnv);
      return res.status(r.status).json(r.body);
    }
    if (action === 'simulate-va-transfer') {
      if (!String(vaEnv.rainApiUrl).includes('api-dev.rain.xyz')) {
        return res.status(403).json({ error: 'Simulação disponível apenas em sandbox.' });
      }
      const r = await vaMod.handleSimulateVaTransfer(auth.userId, req.body || {}, vaEnv);
      return res.status(r.status).json(r.body);
    }
  }

  if (
    action === 'pix-quote' ||
    action === 'pix-deposit' ||
    action === 'pix-withdraw' ||
    action === 'pix-simulate' ||
    action === 'pix-status' ||
    action === 'pix-cancel'
  ) {
    const ALLOWED_PIX_EMAILS = new Set(['lucas@simoes.tec.br', 'ricardomoraeseasy@gmail.com']);
    const ALLOWED_PIX_USER_IDS = new Set([
      'did:privy:cmpfhz89i00ig0cjordg0oyl9',
      'did:privy:cmw26v02h00ku0hl84x87ycnt',
      'did:privy:cmwj8wi5t00hn0hl5qz2olt63',
    ]);
    const allowedPixEmail = String(auth.email || '').trim().toLowerCase();
    const allowedPixId = String(auth.userId || '').trim();
    if (!ALLOWED_PIX_EMAILS.has(allowedPixEmail) && !ALLOWED_PIX_USER_IDS.has(allowedPixId)) {
      return res.status(403).json({ error: 'PIX Sandbox disponível apenas para contas autorizadas.' });
    }
    const bePayEnv = {
      apiUrl: process.env.BEPAY_API_URL || '',
      xTenant: process.env.BEPAY_X_TENANT || '',
      apiKey: process.env.BEPAY_API_KEY || '',
      serviceAccount: process.env.BEPAY_SERVICE_ACCOUNT || '',
      password: process.env.BEPAY_PASSWORD || '',
      supabaseUrl: SUPABASE_URL,
      supabaseKey: SUPABASE_KEY,
    };
    const bpMod = await import('./_bepay-pix.js');
    if (action === 'pix-quote') {
      const r = await bpMod.handleBePayQuote(
        {
          direction: String(req.query.direction || req.body?.direction || 'BRL_TO_USDT'),
          amount: req.query.amount ?? req.body?.amount,
          network: String(req.query.network || req.body?.network || 'TRON'),
        },
        bePayEnv
      );
      return res.status(r.status).json(r.body);
    }
    if (action === 'pix-deposit') {
      const r = await bpMod.handleBePayCreateDeposit(auth.userId, req.body || {}, bePayEnv);
      return res.status(r.status).json(r.body);
    }
    if (action === 'pix-withdraw') {
      const r = await bpMod.handleBePayCreateWithdraw(auth.userId, req.body || {}, bePayEnv);
      return res.status(r.status).json(r.body);
    }
    if (action === 'pix-simulate') {
      const r = await bpMod.handleBePaySimulateDeposit(auth.userId, req.body || {}, bePayEnv);
      return res.status(r.status).json(r.body);
    }
    if (action === 'pix-status') {
      const orderId = String(req.query.orderId || req.body?.orderId || '').trim() || undefined;
      const r = await bpMod.handleBePayGetStatus(auth.userId, orderId, bePayEnv);
      return res.status(r.status).json(r.body);
    }
    if (action === 'pix-cancel') {
      const orderId = String(req.body?.orderId || req.query.orderId || '').trim();
      const r = await bpMod.handleBePayCancelOrder(auth.userId, orderId, bePayEnv);
      return res.status(r.status).json(r.body);
    }
  }

  if (action === 'admin-toggle-va') {
    if (!auth.isAdmin) return res.status(403).json({ error: 'Acesso negado.' });
    const targetUserId = String(req.body?.userId || '').trim();
    const enabled = Boolean(req.body?.enabled);
    if (!targetUserId) return res.status(400).json({ error: 'userId é obrigatório.' });
    const uRes = await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(targetUserId)}&select=kyc_data&limit=1`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
    });
    const rows = uRes.ok ? await uRes.json() : [];
    const curKyc = rows?.[0]?.kyc_data || {};
    await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(targetUserId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
      body: JSON.stringify({ kyc_data: { ...curKyc, va_enabled: enabled } }),
    });
    return res.status(200).json({ success: true, userId: targetUserId, va_enabled: enabled });
  }

  if (action === 'earn-status') {
    if (!auth.userId) return res.status(401).json({ error: 'Sessão inválida.' });
    try {
      const earnMod = await import('./_earn-service.js');
      const r = await earnMod.handleGetEarnStatus(auth.userId);
      return res.status(r.status).json(r.body);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao carregar Cofre USD.' });
    }
  }

  if (action === 'earn-deposit') {
    if (!auth.userId) return res.status(401).json({ error: 'Sessão inválida.' });
    try {
      const earnMod = await import('./_earn-service.js');
      const r = await earnMod.handleEarnDeposit(auth.userId, req.body?.amount);
      return res.status(r.status).json(r.body);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao aplicar no Cofre USD.' });
    }
  }

  if (action === 'earn-withdraw') {
    if (!auth.userId) return res.status(401).json({ error: 'Sessão inválida.' });
    try {
      const earnMod = await import('./_earn-service.js');
      const r = await earnMod.handleEarnWithdraw(auth.userId, req.body?.amount, Boolean(req.body?.withdrawAll));
      return res.status(r.status).json(r.body);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao resgatar do Cofre USD.' });
    }
  }

  if (action === 'admin-earn-overview') {
    if (!auth.isAdmin) return res.status(403).json({ error: 'Acesso negado.' });
    try {
      const earnMod = await import('./_earn-service.js');
      const data = await earnMod.handleAdminEarnOverview();
      return res.status(200).json(data);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao carregar visão geral do Cofre USD.' });
    }
  }

  if (action === 'admin-earn-config') {
    if (!auth.isAdmin) return res.status(403).json({ error: 'Acesso negado.' });
    try {
      const cur = await getPlatformSettings(true);
      const nextEarn = {
        ...cur.earn,
        ...(req.body?.apyPct !== undefined ? { apyPct: Number(req.body.apyPct) } : {}),
        ...(req.body?.autoSyncApyFromKamino !== undefined
          ? { autoSyncApyFromKamino: Boolean(req.body.autoSyncApyFromKamino) }
          : {}),
        ...(req.body?.korepaySpreadPct !== undefined
          ? { korepaySpreadPct: Math.max(0, Math.min(10, Number(req.body.korepaySpreadPct) || 0)) }
          : {}),
        ...(req.body?.minDepositUsd !== undefined ? { minDepositUsd: Number(req.body.minDepositUsd) } : {}),
        ...(req.body?.enabledGlobal !== undefined ? { enabledGlobal: Boolean(req.body.enabledGlobal) } : {}),
        ...(req.body?.treasuryReserveTargetPct !== undefined
          ? { treasuryReserveTargetPct: Number(req.body.treasuryReserveTargetPct) }
          : {}),
        ...(req.body?.liquidityMode !== undefined ? { liquidityMode: req.body.liquidityMode } : {}),
        ...(req.body?.kaminoVaultAddress !== undefined
          ? { kaminoVaultAddress: String(req.body.kaminoVaultAddress) }
          : {}),
        ...(req.body?.autoRebalanceKamino !== undefined
          ? { autoRebalanceKamino: Boolean(req.body.autoRebalanceKamino) }
          : {}),
        ...(req.body?.autoBridgeTronToKamino !== undefined
          ? { autoBridgeTronToKamino: Boolean(req.body.autoBridgeTronToKamino) }
          : {}),
        ...(req.body?.autoDistributeDailyYield !== undefined
          ? { autoDistributeDailyYield: Boolean(req.body.autoDistributeDailyYield) }
          : {}),
      };
      const saved = await savePlatformSettings({ ...cur, earn: nextEarn }, auth.email || auth.userId || 'admin');
      return res.status(200).json({ success: true, earn: saved.earn });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao salvar configurações do Cofre USD.' });
    }
  }

  if (action === 'admin-toggle-earn') {
    if (!auth.isAdmin) return res.status(403).json({ error: 'Acesso negado.' });
    const targetUserId = String(req.body?.userId || '').trim();
    const enabled = Boolean(req.body?.enabled);
    if (!targetUserId) return res.status(400).json({ error: 'userId é obrigatório.' });
    const uRes = await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(targetUserId)}&select=kyc_data&limit=1`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
    });
    const rows = uRes.ok ? await uRes.json() : [];
    const curKyc = rows?.[0]?.kyc_data || {};
    await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(targetUserId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
      body: JSON.stringify({ kyc_data: { ...curKyc, earn_enabled: enabled } }),
    });
    return res.status(200).json({ success: true, userId: targetUserId, earn_enabled: enabled });
  }

  if (action === 'admin-run-earn-yield') {
    if (!auth.isAdmin) return res.status(403).json({ error: 'Acesso negado.' });
    try {
      const earnMod = await import('./_earn-service.js');
      const result = await earnMod.accrueDailyEarnYield(req.body?.date, true);
      return res.status(200).json({ success: true, ...result });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao processar rendimento diário.' });
    }
  }

  if (action === 'admin-kamino-deposit') {
    if (!auth.isAdmin) return res.status(403).json({ error: 'Acesso negado.' });
    try {
      const kaminoMod = await import('./_kamino-earn-service.js');
      const result = await kaminoMod.depositTreasuryToKamino(Number(req.body?.amount), req.body?.vaultAddress);
      return res.status(200).json(result);
    } catch (err: any) {
      console.error('[Admin Kamino] deposit error:', err?.message);
      return res.status(400).json({ error: err?.message || 'Erro ao alocar USDT na Kamino.' });
    }
  }

  if (action === 'admin-kamino-withdraw') {
    if (!auth.isAdmin) return res.status(403).json({ error: 'Acesso negado.' });
    try {
      const kaminoMod = await import('./_kamino-earn-service.js');
      const result = await kaminoMod.withdrawTreasuryFromKamino(
        Number(req.body?.amount || 0),
        Boolean(req.body?.withdrawAll),
        req.body?.vaultAddress
      );
      return res.status(200).json(result);
    } catch (err: any) {
      console.error('[Admin Kamino] withdraw error:', err?.message);
      return res.status(400).json({ error: err?.message || 'Erro ao resgatar USDT da Kamino.' });
    }
  }

  if (action === 'admin-kamino-rebalance') {
    if (!auth.isAdmin) return res.status(403).json({ error: 'Acesso negado.' });
    try {
      const [earnMod, kaminoMod] = await Promise.all([
        import('./_earn-service.js'),
        import('./_kamino-earn-service.js'),
      ]);
      const ov = await earnMod.handleAdminEarnOverview();
      const force = req.body?.force !== undefined ? Boolean(req.body.force) : true;
      const result = await kaminoMod.rebalanceKaminoVault(ov.suggestedDeployToYieldUsd, force);
      return res.status(200).json({ success: true, ...result });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Erro ao rebalancear vault Kamino.' });
    }
  }

  if (action === 'admin-kamino-bridge-tron') {
    if (!auth.isAdmin) return res.status(403).json({ error: 'Acesso negado.' });
    try {
      const kaminoMod = await import('./_kamino-earn-service.js');
      const result = await kaminoMod.bridgeTronUsdtToSolanaForKamino(
        Number(req.body?.amount),
        Boolean(req.body?.skipCooldown)
      );
      return res.status(200).json(result);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Erro ao iniciar bridge TRON → Solana.' });
    }
  }

  if (action === 'admin-set-max-additional-cards') {
    if (!auth.isAdmin) return res.status(403).json({ error: 'Acesso negado.' });
    const targetUserId = String(req.body?.userId || '').trim();
    const rawMax = Number(req.body?.maxAdditionalCards);
    if (!targetUserId) return res.status(400).json({ error: 'userId é obrigatório.' });
    const maxAdditionalCards = Math.min(3, Math.max(0, Number.isFinite(rawMax) ? Math.floor(rawMax) : 0));
    const uRes = await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(targetUserId)}&select=kyc_data&limit=1`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
    });
    const rows = uRes.ok ? await uRes.json() : [];
    const curKyc = rows?.[0]?.kyc_data || {};
    const pRes = await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(targetUserId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
      body: JSON.stringify({ kyc_data: { ...curKyc, max_additional_cards: maxAdditionalCards } }),
    });
    if (!pRes.ok) {
      return res.status(500).json({ error: 'Falha ao salvar limite de cartões adicionais no banco.' });
    }
    return res.status(200).json({ success: true, userId: targetUserId, maxAdditionalCards });
  }

  if (action === 'update-my-address') {
    if (!auth.userId) return res.status(401).json({ error: 'Sessão inválida.' });
    const line1 = String(req.body?.line1 || '').trim();
    const city = String(req.body?.city || '').trim();
    const region = String(req.body?.region || '').trim().toUpperCase().slice(0, 12);
    const postalCode = String(req.body?.postalCode || '').replace(/[^a-zA-Z0-9-]/g, '').trim().slice(0, 12);
    let countryCode = String(req.body?.countryCode || 'BR').trim().toUpperCase().slice(0, 3) || 'BR';

    if (line1.length < 3 || city.length < 2 || !postalCode) {
      return res.status(400).json({ error: 'Informe rua/número, cidade e CEP válidos.' });
    }

    const targetUid = await resolveInternalUserId(auth.userId).catch(() => auth.userId as string);
    const uRes = await fetch(
      `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(targetUid)}&select=id,rain_user_id,kyc_data&limit=1`,
      { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
    );
    const rows = uRes.ok ? await uRes.json() : [];
    const userRow = rows?.[0];
    if (!userRow) return res.status(404).json({ error: 'Usuário não encontrado.' });

    const billingAddress = { line1, city, region, postalCode, countryCode };
    const rainKey = process.env.RAIN_API_KEY || '';
    let rainSynced = false;

    if (userRow.rain_user_id && RAIN_API_URL && rainKey) {
      const rainBase = RAIN_API_URL.replace(/\/+$/, '').replace(/\/issuing$/i, '');
      const patchRain = async (cc: string) =>
        fetch(`${rainBase}/issuing/users/${encodeURIComponent(userRow.rain_user_id)}`, {
          method: 'PATCH',
          headers: { 'Api-Key': rainKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({ address: { line1, city, region, postalCode, countryCode: cc } }),
        });

      let rRes = await patchRain(countryCode);
      if (rRes.status === 400 && (countryCode === 'BR' || countryCode === 'BRA')) {
        const alt = countryCode === 'BR' ? 'BRA' : 'BR';
        const rRetry = await patchRain(alt);
        if (rRetry.ok) {
          rRes = rRetry;
          countryCode = alt;
          billingAddress.countryCode = alt;
        }
      }
      if (!rRes.ok && rRes.status === 400) {
        const rErr = await rRes.json().catch(() => ({}));
        return res.status(400).json({
          error: rErr?.message || 'A emissora do cartão rejeitou o formato do endereço informado.',
        });
      }
      rainSynced = rRes.ok;
    }

    const curKyc = userRow.kyc_data || {};
    await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userRow.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
      body: JSON.stringify({
        kyc_data: {
          ...curKyc,
          billing_address: billingAddress,
          address: { ...billingAddress, state: region },
        },
      }),
    });

    return res.status(200).json({ success: true, address: billingAddress, rainSynced });
  }

  if (action === 'rename-my-card') {
    if (!auth.userId) return res.status(401).json({ error: 'Sessão inválida.' });
    const cardId = String(req.body?.cardId || '').trim();
    const nickname = String(req.body?.nickname || '').trim().slice(0, 26);
    if (!cardId) return res.status(400).json({ error: 'cardId é obrigatório.' });

    const targetUid = await resolveInternalUserId(auth.userId).catch(() => auth.userId as string);
    const uRes = await fetch(
      `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(targetUid)}&select=id,kyc_data&limit=1`,
      { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
    );
    const rows = uRes.ok ? await uRes.json() : [];
    const userRow = rows?.[0];
    if (!userRow) return res.status(404).json({ error: 'Usuário não encontrado.' });

    const curKyc = userRow.kyc_data || {};
    const nextNicknames: Record<string, string> = {
      ...(curKyc.card_nicknames && typeof curKyc.card_nicknames === 'object' ? curKyc.card_nicknames : {}),
    };
    if (nickname) {
      nextNicknames[cardId] = nickname;
    } else {
      delete nextNicknames[cardId];
    }

    const pRes = await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userRow.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
      body: JSON.stringify({ kyc_data: { ...curKyc, card_nicknames: nextNicknames } }),
    });
    if (!pRes.ok) {
      return res.status(500).json({ error: 'Erro ao salvar nome do cartão.' });
    }
    return res.status(200).json({ success: true, cardId, nickname, cardNicknames: nextNicknames });
  }

  if (action === 'get-ledger-balance') {
    const userId = auth?.userId || (req.query.userId as string);
    if (!userId) return res.status(400).json({ error: 'userId é obrigatório.' });

    try {
      const resolvedUserId = await resolveLedgerUserId(userId);
      let balance = await getUserBalance(resolvedUserId);
      let transactions = await getUserTransactions(resolvedUserId);

      const hadOrphanReversals = await reconcileStaleHoldsForUser(resolvedUserId, transactions);
      if (hadOrphanReversals) {
        balance = await getUserBalance(resolvedUserId);
        transactions = await getUserTransactions(resolvedUserId);
      }

      return res.status(200).json({ balance, transactions });
    } catch (err: any) {
      return res.status(500).json({ error: 'Erro ao ler dados contábeis.', message: err.message });
    }
  }

  // -----------------------------------------------------------------------
  // CHECK & AUTO-SWEEP: Solana-only deposit detection
  // -----------------------------------------------------------------------
  if (action === 'check-user-deposits') {
    const isGet = req.method === 'GET';
    const userId = isGet ? (req.query.userId as string) : req.body?.userId;
    let userAddress = isGet ? (req.query.userAddress as string) : req.body?.userAddress;

    if (userId && !userAddress) {
      // Deriva o endereço Solana deterministicamente do userId (email ou DID)
      const hashHex = crypto.createHash('sha256').update(userId).digest('hex');
      const seed = Uint8Array.from(Buffer.from(hashHex, 'hex'));
      const userKeypair = Keypair.fromSeed(seed);
      userAddress = userKeypair.publicKey.toBase58();
      console.log(`[Sweep API] Endereço Solana derivado para ${userId}: ${userAddress}`);
    }

    if (!userId || !userAddress) {
      return res.status(400).json({ error: 'userId é obrigatório.' });
    }

    try {
      // Real Solana balance check
      let amountReceived = 0;
      let txHash = '';

      const connection = getSolanaConnection();
      const userPublicKey = new PublicKey(userAddress);
      const feePayerKeypair = getAdminKeypair();

      if (userPublicKey.toBase58() === TREASURY_SOLANA || (feePayerKeypair && userPublicKey.equals(feePayerKeypair.publicKey))) {
        return res.status(200).json({
          success: true,
          amount: 0,
          swept: false,
          message: 'Este usuário é a própria carteira de Tesouraria. Sweep ignorado.'
        });
      }

      const mintPublicKey = new PublicKey(SOLANA_USDT_MINT);
      const userAta = await getAssociatedTokenAddress(mintPublicKey, userPublicKey, true);

      try {
        const accountInfo = await getAccount(connection, userAta);
        const rawBalance = Number(accountInfo.amount);
        amountReceived = rawBalance / 1_000_000; // 6 decimals
      } catch {
        amountReceived = 0;
      }

      if (amountReceived <= 0.01) {
        return res.status(200).json({ success: true, amount: 0, swept: false, message: 'Nenhum saldo USDT pendente encontrado no endereço Solana.' });
      }

      console.log(`[Solana Sweep] Detectado saldo de ${amountReceived} USDT em ${userAddress}. Executando sweep...`);

      // ── EXECUTA O SWEEP ON-CHAIN REAL ──
      try {
        // Deriva a chave do usuário deterministicamente
        const hashHex = crypto.createHash('sha256').update(userId).digest('hex');
        const seed = Uint8Array.from(Buffer.from(hashHex, 'hex'));
        const userKeypair = Keypair.fromSeed(seed);

        const treasuryPublicKey = new PublicKey(TREASURY_SOLANA);
        const treasuryAta = await getAssociatedTokenAddress(mintPublicKey, treasuryPublicKey, true);
        const tx = new Transaction();

        // Verifica se a ATA da Tesouraria existe, senão adiciona instrução de criação
        let treasuryAtaExists = true;
        try {
          await getAccount(connection, treasuryAta);
        } catch {
          treasuryAtaExists = false;
        }

        const feePayerKeypair = getAdminKeypair();

        if (!treasuryAtaExists) {
          tx.add(
            createAssociatedTokenAccountInstruction(
              feePayerKeypair ? feePayerKeypair.publicKey : userKeypair.publicKey,
              treasuryAta,
              treasuryPublicKey,
              mintPublicKey
            )
          );
        }

        // Transfere os tokens para a Tesouraria
        tx.add(
          createTransferInstruction(
            userAta,
            treasuryAta,
            userKeypair.publicKey,
            BigInt(Math.round(amountReceived * 1_000_000))
          )
        );

        if (feePayerKeypair) {
          tx.feePayer = feePayerKeypair.publicKey;
          const { blockhash } = await connection.getLatestBlockhash();
          tx.recentBlockhash = blockhash;
          tx.sign(userKeypair, feePayerKeypair);
          txHash = await connection.sendRawTransaction(tx.serialize());
        } else {
          txHash = await connection.sendTransaction(tx, [userKeypair]);
        }

        await connection.confirmTransaction(txHash, 'confirmed');
        console.log(`[Solana Sweep] Sweep concluído com sucesso. Tx: ${txHash}`);
      } catch (sweepErr: any) {
        console.error('[Solana Sweep Failure]:', sweepErr.message);
        return res.status(500).json({
          error: 'Falha ao varrer saldo on-chain (sweep). Operação cancelada.',
          details: sweepErr.message
        });
      }

      // Credita apenas se o sweep on-chain foi executado!
      const resolvedUserId = await resolveLedgerUserId(userId);
      const je = await depositUserFunds(resolvedUserId, amountReceived, txHash);
      const balance = await getUserBalance(resolvedUserId);

      // Notificação transacional no Telegram
      await import('./telegram-notifier.js').then(m => m.notifyDepositReceived(resolvedUserId || userId, amountReceived, txHash)).catch(() => {});

      return res.status(200).json({ success: true, swept: true, simulated: false, amount: amountReceived, balance, journalEntry: je, txHash });

    } catch (err: any) {
      console.error('[check-user-deposits error]:', err);
      return res.status(500).json({ error: 'Erro ao verificar depósito Solana.', details: err.message });
    }
  }

  // -----------------------------------------------------------------------
  // CHECK & AUTO-CREDIT: TRON TRC-20 USDT deposit detection
  // -----------------------------------------------------------------------
  if (action === 'check-user-deposits-tron') {
    const isGet = req.method === 'GET';
    const userId = isGet ? (req.query.userId as string) : req.body?.userId;
    let tronAddress = isGet ? (req.query.tronAddress as string) : req.body?.tronAddress;

    const derived = userId ? deriveTronDepositAddress(userId) : null;
    if (derived && !tronAddress) {
      tronAddress = derived.address;
      console.log(`[Tron Deposit API] Endereço TRON derivado para ${userId}: ${tronAddress}`);
    }

    if (!userId || !tronAddress) {
      return res.status(400).json({ error: 'userId é obrigatório.' });
    }

    try {
      const txs = await checkTronUsdtDeposit(tronAddress);
      const resolvedUserId = await resolveLedgerUserId(userId);
      let creditedAmount = 0;
      let lastTxHash = '';

      const MANUALLY_CREDITED_TRON_TXS = new Set([
        // Sara Pereira (1500 USDT) já creditado manualmente via je_c9fhc2u95 em 23/11/2026
        '048a930d38032d6126173e1fdf29d0a4e8c9aac8c699f8a53d118182eebd1192'
      ]);

      if (txs && txs.length > 0) {
        for (const tx of txs) {
          // Idempotency: verifica se esta transação on-chain já foi creditada no ledger (ou manualmente)
          if (MANUALLY_CREDITED_TRON_TXS.has(tx.txId)) {
            continue;
          }
          const alreadyProcessed = await hasTransactionProcessed(tx.txId);
          if (alreadyProcessed) {
            continue;
          }

          console.log(`[Tron Deposit API] Novo depósito TRC-20 detectado para ${userId} (${resolvedUserId}): ${tx.amount} USDT (Tx: ${tx.txId})`);

          // Credita os fundos no ledger contábil
          await depositUserFunds(resolvedUserId, tx.amount, tx.txId);
          creditedAmount += tx.amount;
          lastTxHash = tx.txId;

          // Dispara notificação no Telegram
          await import('./telegram-notifier.js')
            .then(m => m.notifyDepositReceived(resolvedUserId || userId, tx.amount, tx.txId, 'TRON (TRC-20)'))
            .catch(() => {});
        }
      }

      // Sweep best-effort para a Tesouraria TRON caso haja saldo USDT parado na carteira de depósito
      let onChainSwept = false;
      let amountSwept = 0;
      let sweepTxHash = '';
      let sweepWarning = '';

      const derivedResolved = deriveTronDepositAddress(resolvedUserId);
      const matchingKeyHex = derived?.address === tronAddress
        ? derived.privateKeyHex
        : (derivedResolved.address === tronAddress ? derivedResolved.privateKeyHex : '');

      if (matchingKeyHex) {
        const onChainBal = await getTronBalance(tronAddress);
        if (onChainBal.usdt > 0.01) {
          const sweepRes = await sweepTronUsdtToTreasury({
            sourceAddress: tronAddress,
            sourcePrivateKeyHex: matchingKeyHex
          });
          if (sweepRes.success && sweepRes.txHash) {
            onChainSwept = true;
            amountSwept = sweepRes.amount || onChainBal.usdt;
            sweepTxHash = sweepRes.txHash;
            console.log(`[Tron Deposit API] Sweep automático concluído: ${amountSwept} USDT -> Tesouraria TRON (${sweepTxHash})`);
          } else if (sweepRes.error) {
            sweepWarning = sweepRes.error;
            console.warn(`[Tron Deposit API] Sweep pendente para ${tronAddress}: ${sweepWarning}`);
          }
        }
      }

      if (creditedAmount > 0 || onChainSwept) {
        const balance = await getUserBalance(resolvedUserId);
        return res.status(200).json({
          success: true,
          swept: true,
          onChainSwept,
          amountSwept,
          sweepTxHash: sweepTxHash || undefined,
          sweepWarning: sweepWarning || undefined,
          simulated: false,
          amount: creditedAmount,
          balance,
          txHash: lastTxHash || sweepTxHash,
          tronAddress,
          message: onChainSwept && creditedAmount === 0
            ? `${amountSwept.toFixed(2)} USDT varridos on-chain da carteira TRON para a Tesouraria (saldo já estava creditado no ledger).`
            : undefined
        });
      }

      return res.status(200).json({
        success: true,
        swept: false,
        onChainSwept: false,
        sweepWarning: sweepWarning || undefined,
        amount: 0,
        tronAddress,
        message: sweepWarning
          ? `Depósitos já creditados no ledger, mas o sweep on-chain está pendente: ${sweepWarning}`
          : (txs && txs.length > 0
            ? 'Todas as transações TRON detectadas já foram creditadas anteriormente.'
            : 'Nenhum depósito USDT pendente encontrado na rede TRON.')
      });
    } catch (err: any) {
      console.error('[check-user-deposits-tron error]:', err);
      return res.status(500).json({ error: 'Erro ao verificar depósito TRON.', details: err.message });
    }
  }

  // -----------------------------------------------------------------------
  // GET USER TRON ADDRESS: Derives deterministic TRON deposit address
  // -----------------------------------------------------------------------
  if (action === 'get-user-tron-address') {
    const isGet = req.method === 'GET';
    const userId = isGet ? (req.query.userId as string) : req.body?.userId;
    if (!userId) return res.status(400).json({ error: 'userId é obrigatório.' });
    const { address } = deriveTronDepositAddress(userId);
    return res.status(200).json({ success: true, tronAddress: address });
  }

  // -----------------------------------------------------------------------
  // ADMIN FORCE SWEEP: Move USDT from any source wallet (Solana or TRON) → Treasury
  // Bypasses the self-treasury guard. Admin-only operation.
  // -----------------------------------------------------------------------
  if (action === 'admin-force-sweep') {
    const sourceWallet = (req.body?.sourceWallet as string)?.trim();   // Solana or TRON address to drain
    const creditUserId = (req.body?.creditUserId as string)?.trim();   // Ledger user to credit (optional)
    const amountOverride = req.body?.amount ? parseFloat(req.body.amount) : undefined;

    if (!sourceWallet) {
      return res.status(400).json({ error: 'sourceWallet é obrigatório.' });
    }

    // --- Branch A: TRON (TRC-20) Force Sweep ---
    if (isValidTronAddress(sourceWallet)) {
      try {
        let sourcePrivateKeyHex = '';
        const usersRes = await fetch(`${SUPABASE_URL}/rest/v1/users?select=id,email`, {
          headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }
        });
        if (usersRes.ok) {
          const users = await usersRes.json();
          for (const u of users) {
            for (const identifier of [u.id, u.email].filter(Boolean)) {
              const candidate = deriveTronDepositAddress(identifier);
              if (candidate.address === sourceWallet) {
                sourcePrivateKeyHex = candidate.privateKeyHex;
                console.log(`[AdminForceSweep TRON] Chave derivada encontrada para ${identifier}`);
                break;
              }
            }
            if (sourcePrivateKeyHex) break;
          }
        }

        if (!sourcePrivateKeyHex) {
          return res.status(422).json({
            error: 'Não foi possível derivar a chave privada TRON para o endereço de origem.',
            sourceWallet,
            hint: 'Nenhum usuário cadastrado no sistema tem carteira TRON derivada correspondente a este endereço.'
          });
        }

        const sweepRes = await sweepTronUsdtToTreasury({
          sourceAddress: sourceWallet,
          sourcePrivateKeyHex,
          amountOverride
        });

        if (!sweepRes.success || !sweepRes.txHash || !sweepRes.amount) {
          return res.status(400).json({
            error: sweepRes.error || 'Falha ao executar sweep na rede TRON.',
            hint: sweepRes.hint,
            onChainBalance: sweepRes.onChainBalance,
            sourceWallet,
            treasuryWallet: sweepRes.treasuryWallet,
            gasTopUpTxHash: sweepRes.gasTopUpTxHash
          });
        }

        let journalEntry = null;
        let newBalance = null;
        if (creditUserId) {
          const resolvedId = await resolveLedgerUserId(creditUserId);
          journalEntry = await depositUserFunds(resolvedId, sweepRes.amount, sweepRes.txHash);
          newBalance = await getUserBalance(resolvedId);
        }

        return res.status(200).json({
          success: true,
          network: 'tron',
          swept: true,
          amount: sweepRes.amount,
          sourceWallet,
          treasuryWallet: sweepRes.treasuryWallet,
          txHash: sweepRes.txHash,
          gasTopUpTxHash: sweepRes.gasTopUpTxHash,
          gasTopUpTrx: sweepRes.gasTopUpTrx,
          journalEntry,
          newBalance
        });
      } catch (err: any) {
        console.error('[AdminForceSweep TRON error]:', err);
        return res.status(500).json({ error: 'Falha no sweep administrativo TRON.', details: err.message });
      }
    }

    // --- Branch B: Solana (SPL) Force Sweep ---

    const feePayerKeypair = getAdminKeypair();
    if (!feePayerKeypair) {
      return res.status(500).json({ error: 'ADMIN_PRIVATE_KEY_SOLANA não configurada no servidor. Não é possível executar sweep.' });
    }

    try {
      const connection = getSolanaConnection();
      const mintPublicKey = new PublicKey(SOLANA_USDT_MINT);
      const sourcePublicKey = new PublicKey(sourceWallet);
      const treasuryPublicKey = new PublicKey(TREASURY_SOLANA);

      const sourceAta = await getAssociatedTokenAddress(mintPublicKey, sourcePublicKey, true);
      const treasuryAta = await getAssociatedTokenAddress(mintPublicKey, treasuryPublicKey, true);

      // Check source balance
      let sourceOnChainAmount = 0;
      try {
        const sourceAtaInfo = await getAccount(connection, sourceAta);
        sourceOnChainAmount = Number(sourceAtaInfo.amount) / 1_000_000;
        console.log(`[AdminForceSweep] Saldo on-chain de ${sourceWallet}: ${sourceOnChainAmount} USDT`);
      } catch {
        return res.status(404).json({
          error: 'Conta de token USDT não encontrada para o endereço de origem.',
          sourceWallet,
          hint: 'A ATA (Associated Token Account) de USDT para este endereço não existe na Solana. Verifique se o endereço correto foi informado.'
        });
      }

      const sweepAmount = amountOverride && amountOverride < sourceOnChainAmount ? amountOverride : sourceOnChainAmount;
      if (sweepAmount <= 0) {
        return res.status(400).json({ error: 'Saldo on-chain zero ou insuficiente para sweep.', sourceOnChainAmount });
      }

      // Ensure treasury ATA exists
      const tx = new Transaction();
      let treasuryAtaExists = true;
      try {
        await getAccount(connection, treasuryAta);
      } catch {
        treasuryAtaExists = false;
      }

      if (!treasuryAtaExists) {
        tx.add(createAssociatedTokenAccountInstruction(
          feePayerKeypair.publicKey,
          treasuryAta,
          treasuryPublicKey,
          mintPublicKey
        ));
        console.log('[AdminForceSweep] ATA da Tesouraria não existia — será criada nesta transação.');
      }

      // The source must sign the transfer — derive its keypair from email/did if possible
      // For a true admin-force-sweep we need the source key. 
      // Since ALL deposit wallets in this system are derived deterministically from userId/email,
      // we try to find the userId that maps to this sourceWallet and derive its keypair.
      // Admin is fee payer. Source keypair signs the transfer.
      
      // Try to find which user maps to this wallet

      let sourceKeypair: typeof feePayerKeypair | null = null;

      // Fetch all users and try to match by derived address
      try {
        const usersRes = await fetch(`${SUPABASE_URL}/rest/v1/users?select=id,email`, {
          headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }
        });
        if (usersRes.ok) {
          const users = await usersRes.json();
          for (const u of users) {
            for (const identifier of [u.id, u.email].filter(Boolean)) {
              const hashHex = crypto.createHash('sha256').update(identifier).digest('hex');
              const seed = Uint8Array.from(Buffer.from(hashHex, 'hex'));
              const candidate = Keypair.fromSeed(seed);
              if (candidate.publicKey.toBase58() === sourceWallet) {
                sourceKeypair = candidate;
                console.log(`[AdminForceSweep] Chave derivada encontrada para ${identifier}`);
                break;
              }
            }
            if (sourceKeypair) break;
          }
        }
      } catch (e: any) {
        console.warn('[AdminForceSweep] Não foi possível buscar usuários para derivar chave:', e.message);
      }

      if (!sourceKeypair) {
        // Last attempt: try the sourceWallet as if it were a direct raw identifier hash
        return res.status(422).json({
          error: 'Não foi possível derivar a chave privada para o endereço de origem.',
          sourceWallet,
          hint: 'Nenhum usuário cadastrado no sistema tem carteira derivada correspondente a este endereço. Para mover fundos de uma carteira externa, utilize a função de saque diretamente da blockchain (carteira externa).'
        });
      }

      tx.add(createTransferInstruction(
        sourceAta,
        treasuryAta,
        sourceKeypair.publicKey,
        BigInt(Math.round(sweepAmount * 1_000_000))
      ));

      tx.feePayer = feePayerKeypair.publicKey;
      const { blockhash } = await connection.getLatestBlockhash();
      tx.recentBlockhash = blockhash;

      // Both source (token authority) and fee payer sign
      tx.sign(sourceKeypair, feePayerKeypair);
      const txHash = await connection.sendRawTransaction(tx.serialize());
      await connection.confirmTransaction(txHash, 'confirmed');

      console.log(`[AdminForceSweep] Sweep concluído: ${sweepAmount} USDT de ${sourceWallet} → Tesouraria. Tx: ${txHash}`);

      // Credit the ledger if userId provided
      let journalEntry = null;
      let newBalance = null;
      if (creditUserId) {
        const resolvedId = await resolveLedgerUserId(creditUserId);
        journalEntry = await depositUserFunds(resolvedId, sweepAmount, txHash);
        newBalance = await getUserBalance(resolvedId);
      }

      return res.status(200).json({
        success: true,
        swept: true,
        amount: sweepAmount,
        sourceWallet,
        treasuryWallet: TREASURY_SOLANA,
        txHash,
        journalEntry,
        newBalance
      });

    } catch (err: any) {
      console.error('[AdminForceSweep error]:', err);
      return res.status(500).json({ error: 'Falha no sweep administrativo.', details: err.message });
    }
  }

  // -----------------------------------------------------------------------
  // ADMIN ADJUST BALANCE: Credit or debit a user account via Double-Entry Ledger
  // -----------------------------------------------------------------------
  if (action === 'admin-adjust-balance') {
    const userId = req.body?.userId as string;
    const amount = parseFloat(req.body?.amount || 0);
    const type = req.body?.type as 'credit' | 'debit';
    const reason = req.body?.reason as string || 'Ajuste Manual Administrativo';

    if (!userId || !amount || amount <= 0 || !['credit', 'debit'].includes(type)) {
      return res.status(400).json({ error: 'userId, amount (> 0) e type (credit|debit) são obrigatórios.' });
    }

    try {
      let journalEntry;
      if (type === 'credit') {
        const trimmedReason = reason.trim();
        // Se o admin colou um txHash real (64 hex da TRON ou assinatura Solana 64-90 chars sem espaços),
        // usa ele direto como external_tx_id para bloquear crédito duplicado caso o robô detecte a mesma tx depois.
        // Caso contrário (texto genérico como "Crédito manual de tesouraria"), adiciona sufixo único para não travar por idempotência.
        const looksLikeTxHash = /^[a-fA-F0-9]{64}$/.test(trimmedReason) || (/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(trimmedReason));
        const txRef = looksLikeTxHash ? trimmedReason : `${trimmedReason} [${Date.now()}]`;
        journalEntry = await depositUserFunds(userId, amount, txRef);
      } else {
        const actor = auth.email || auth.userId || 'admin';
        journalEntry = await createJournalEntry(`Ajuste Manual de Débito - Usuário ${userId} (${reason}) · por ${actor}`, [
          { accountId: `user_${userId}`, book: 'due', amount: amount },
          { accountId: 'treasury', book: 'treasury_cash', amount: -amount }
        ]);
      }
      const newBalance = await getUserBalance(userId);
      return res.status(200).json({
        success: true,
        message: `Saldo ${type === 'credit' ? 'creditado' : 'debitado'} com sucesso (${amount.toFixed(2)} USDT).`,
        journalEntry,
        newBalance
      });
    } catch (err: any) {
      console.error('[AdminAdjustBalance error]:', err);
      return res.status(500).json({ error: 'Falha ao ajustar saldo.', details: err.message });
    }
  }

  if (action === 'save-login-pref') {
    const method = String(req.body?.method || '').trim().toLowerCase();
    const hint = String(req.body?.hint || '').trim().slice(0, 80);
    const tgId = String(req.body?.telegramId || '').trim();
    if (!['email', 'google', 'telegram', 'wallet'].includes(method)) {
      return res.status(400).json({ error: 'method inválido.' });
    }
    try {
      if (SUPABASE_URL && SUPABASE_KEY && auth.userId) {
        const gRes = await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(auth.userId)}&select=kyc_data`, {
          headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }
        });
        const rows = gRes.ok ? await gRes.json() : [];
        const existingKyc = rows?.[0]?.kyc_data || {};
        await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(auth.userId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` },
          body: JSON.stringify({
            kyc_data: {
              ...existingKyc,
              preferred_login_method: method,
              ...(hint ? { preferred_login_hint: hint } : {}),
              ...(tgId && /^\d+$/.test(tgId) ? { telegram_id: tgId } : {})
            }
          })
        }).catch(() => {});
        // Dispara e-mail de boas-vindas (idempotente — 1 única vez) quando o usuário entra com e-mail/Google pela primeira vez
        if (method === 'email' || method === 'google') {
          await import('./_email-notifier.js')
            .then(m => m.sendWelcomeEmail(auth.userId, auth.email || undefined))
            .catch(() => false);
        }
      }
      return res.status(200).json({ success: true });
    } catch {
      return res.status(200).json({ success: false });
    }
  }

  if (action === 'withdraw') {
    const userId = req.body?.userId;
    const recipientAddress = req.body?.recipientAddress?.trim();
    const amount = parseFloat(req.body?.amount || 0);
    const requestedNetwork = (req.body?.network as string)?.toLowerCase();
    const network = requestedNetwork === 'tron' || (recipientAddress && recipientAddress.startsWith('T') && recipientAddress.length === 34)
      ? 'tron'
      : 'solana';

    if (!userId || !recipientAddress || amount <= 0) {
      return res.status(400).json({ error: 'userId, recipientAddress e amount são obrigatórios.' });
    }

    const settings = await getPlatformSettings();
    const minW = settings.limits.minWithdrawalUsd || 5;
    const maxW = settings.limits.maxWithdrawalUsd || 50000;
    if (amount < minW || amount > maxW) {
      return res.status(400).json({ error: `Valor de saque deve estar entre $${minW.toFixed(2)} e $${maxW.toFixed(2)} USDT.` });
    }

    const wFeeRule = settings.fees.withdrawal;
    const wOverride =
      settings.clientFeeOverrides?.[userId] ||
      null;
    const effectivePct = (wOverride && wOverride.withdrawalFeePct !== null && wOverride.withdrawalFeePct !== undefined && Number.isFinite(Number(wOverride.withdrawalFeePct)))
      ? Math.max(0, Number(wOverride.withdrawalFeePct))
      : wFeeRule.value;
    const effectiveMin = (wOverride && wOverride.withdrawalMinUsd !== null && wOverride.withdrawalMinUsd !== undefined && Number.isFinite(Number(wOverride.withdrawalMinUsd)))
      ? Math.max(0, Number(wOverride.withdrawalMinUsd))
      : wFeeRule.minUsd;
    const minFee = wFeeRule.enabled ? (network === 'tron' ? effectiveMin : Math.min(2.0, effectiveMin)) : 0;
    const fee = wFeeRule.enabled
      ? Number(Math.max(amount * (effectivePct / 100), minFee).toFixed(2))
      : 0;
    const totalRequired = Number((amount + fee).toFixed(2));

    try {
      const resolvedUserId = await resolveLedgerUserId(userId);
      const userBalance = await getUserBalance(resolvedUserId);
      if (userBalance.available < totalRequired) {
        return res.status(400).json({
          error: 'Saldo insuficiente.',
          message: `Você precisa de ${totalRequired.toFixed(2)} USDT (valor + ${fee.toFixed(2)} USDT de taxa na rede ${network === 'tron' ? 'TRON' : 'Solana'}). Saldo disponível: ${userBalance.available.toFixed(2)} USDT.`
        });
      }

      // ── DETECÇÃO AUTOMÁTICA: Transferência Interna KorePay → KorePay (P2P instantâneo, gás zero) ──
      try {
        const allPlatformUsers = await getAllUsers();
        const targetAddrLower = recipientAddress.toLowerCase();
        const recipientUser = allPlatformUsers.find((u: any) => {
          const solAddr = String(u.kyc_data?.solana_deposit_address || '').toLowerCase();
          const tronAddr = String(u.tron_address || u.kyc_data?.tron_deposit_address || '').toLowerCase();
          return (solAddr && solAddr === targetAddrLower) || (tronAddr && tronAddr === targetAddrLower);
        });

        if (recipientUser && recipientUser.id !== resolvedUserId) {
          const senderUser = allPlatformUsers.find((u: any) => u.id === resolvedUserId);
          const senderLabel = senderUser?.username ? `@${senderUser.username}` : (senderUser?.email || resolvedUserId);
          const recipientLabel = recipientUser.username ? `@${recipientUser.username}` : (recipientUser.email || recipientUser.id);
          const internalTxId = `p2p_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

          const je = await transferInternalP2P(
            resolvedUserId,
            recipientUser.id,
            amount,
            fee,
            `Transferência Interna (KorePay → KorePay) · ${senderLabel} → ${recipientLabel} (${network.toUpperCase()})`,
            internalTxId
          );

          await Promise.all([
            import('./telegram-notifier.js')
              .then(m => m.notifyWithdrawal(resolvedUserId, amount, undefined, `KorePay Interno → ${recipientLabel}`))
              .catch(() => {}),
            import('./telegram-notifier.js')
              .then(m => m.notifyDepositReceived(recipientUser.id, amount, undefined, `KorePay Interno ← ${senderLabel}`))
              .catch(() => {})
          ]);

          const newBalance = await getUserBalance(resolvedUserId);
          return res.status(200).json({
            success: true,
            internalTransfer: true,
            txHash: internalTxId,
            network: 'internal',
            amount,
            fee,
            recipient: recipientAddress,
            recipientLabel,
            journalEntry: je,
            newBalance
          });
        }
      } catch (p2pErr) {
        console.warn('[WITHDRAW P2P Check] Falha na checagem interna, seguindo fluxo on-chain:', p2pErr);
      }

      let txHash = '';
      let simulated = false;

      if (network === 'tron') {
        if (!isValidTronAddress(recipientAddress)) {
          return res.status(400).json({
            error: 'Endereço TRON inválido.',
            message: 'O endereço deve ser uma carteira TRON válida (inicia com T e possui 34 caracteres).'
          });
        }

        const tronResult = await sendTronUsdt({
          toAddress: recipientAddress,
          amount
        });

        if (!tronResult.success) {
          const isInsufficient = tronResult.error?.includes('insuficiente');
          console.warn(`[WITHDRAW TRON] Failed for ${auth?.email || resolvedUserId || userId}: ${tronResult.error}`);
          return res.status(isInsufficient ? 402 : 500).json({
            error: isInsufficient ? 'Liquidez temporariamente indisponível na rede TRON.' : 'Falha ao processar saque TRON.',
            message: isInsufficient
              ? 'Rede TRON temporariamente indisponível para saques no momento. Tente pela rede Solana ou aguarde alguns instantes.'
              : 'Não foi possível completar o envio na rede TRON no momento. Tente novamente em instantes.',
            userLedgerBalance: userBalance.available
          });
        }

        txHash = tronResult.txHash;
        simulated = !!tronResult.simulated;
      } else {
        // Solana on-chain transfer
        const keypair = getAdminKeypair();

        if (!keypair) {
          simulated = true;
          txHash = `mock_sol_withdraw_${Math.random().toString(36).substring(2, 10)}`;
          console.warn('[Withdraw] ADMIN_PRIVATE_KEY_SOLANA não configurada. Saque simulado.');
        } else {
          const connection = getSolanaConnection();
          const mintPublicKey = new PublicKey(SOLANA_USDT_MINT);
          const fromAta = await getAssociatedTokenAddress(mintPublicKey, keypair.publicKey);

          let treasuryOnChainBalance = 0;
          let fromAtaExists = true;
          try {
            const fromAtaInfo = await getAccount(connection, fromAta);
            treasuryOnChainBalance = Number(fromAtaInfo.amount) / 1_000_000;
            console.log(`[Withdraw] Saldo on-chain da Tesouraria Solana: ${treasuryOnChainBalance} USDT`);
          } catch {
            fromAtaExists = false;
            treasuryOnChainBalance = 0;
            console.warn('[Withdraw] ATA da Tesouraria Solana não inicializada on-chain.');
          }

          if (!fromAtaExists || treasuryOnChainBalance < amount) {
            console.warn(`[WITHDRAW SOLANA] Insufficient treasury liquidity for ${email}: onChain=${treasuryOnChainBalance.toFixed(6)}, required=${amount.toFixed(6)}`);
            return res.status(402).json({
              error: 'Liquidez temporariamente indisponível na rede Solana.',
              message: 'Rede Solana temporariamente indisponível para saques no momento. Tente pela rede TRON ou aguarde alguns instantes.',
              userLedgerBalance: userBalance.available
            });
          }

          try {
            const toPublicKey = new PublicKey(recipientAddress);
            const toAta = await getAssociatedTokenAddress(mintPublicKey, toPublicKey, true);
            const tx = new Transaction();

            let toAtaExists = true;
            try {
              await getAccount(connection, toAta);
            } catch {
              toAtaExists = false;
            }

            if (!toAtaExists) {
              tx.add(createAssociatedTokenAccountInstruction(
                keypair.publicKey, toAta, toPublicKey, mintPublicKey
              ));
            }

            tx.add(createTransferInstruction(
              fromAta, toAta, keypair.publicKey,
              BigInt(Math.round(amount * 1_000_000))
            ));

            const { blockhash } = await connection.getLatestBlockhash();
            tx.recentBlockhash = blockhash;
            tx.feePayer = keypair.publicKey;

            txHash = await connection.sendTransaction(tx, [keypair]);
            await connection.confirmTransaction(txHash, 'confirmed');
            console.log(`[Withdraw] Tx Solana confirmada on-chain: ${txHash}`);
          } catch (blockchainErr: any) {
            console.error('[Withdraw Blockchain Error]:', blockchainErr.message);
            return res.status(500).json({
              error: 'Falha ao enviar transação on-chain na Solana.',
              details: blockchainErr.message,
              hint: 'Verifique se a Tesouraria tem SOL suficiente para pagar taxas de rede.'
            });
          }
        }
      }

      const je = await withdrawUserFunds(resolvedUserId, amount, fee, `withdraw_${txHash}`, recipientAddress, network);
      const balance = await getUserBalance(resolvedUserId);

      // Dispara notificação transacional no Telegram
      await import('./telegram-notifier.js')
        .then(m => m.notifyWithdrawal(resolvedUserId || userId, amount, txHash, network === 'tron' ? 'TRON (TRC-20)' : 'Solana (SPL)'))
        .catch(() => {});

      return res.status(200).json({
        success: true,
        balance,
        txHash,
        fee,
        simulated,
        network,
        journalEntry: je
      });

    } catch (err: any) {
      console.error('[withdraw error]:', err);
      return res.status(500).json({ error: 'Falha ao processar saque USDT.', details: err.message });
    }
  }

  // -----------------------------------------------------------------------
  // MISC LEDGER ACTIONS
  // -----------------------------------------------------------------------

  if (action === 'clear-ledger-duplicates') {


    const headers = {
      'Content-Type': 'application/json',
      'apikey': SUPABASE_KEY,
      'Authorization': `Bearer ${SUPABASE_KEY}`
    };

    try {
      const searchRes = await fetch(
        `${SUPABASE_URL}/rest/v1/journal_entries?select=id,description,timestamp,external_tx_id&order=timestamp.desc`,
        { headers }
      );
      
      if (!searchRes.ok) throw new Error(await searchRes.text());
      const entries = await searchRes.json();
      const toDelete: string[] = [];
      const userDeposits: { [userId: string]: { timestamp: number; description: string }[] } = {};

      for (const je of entries) {
        if (je.description.includes('Depósito USDT recebido')) {
          const match = je.description.match(/Usuário\s+(.+)$/);
          const userId = match ? match[1].trim() : 'unknown';
          const timeMs = new Date(je.timestamp).getTime();

          if (!userDeposits[userId]) {
            userDeposits[userId] = [];
          }

          const isDuplicate = userDeposits[userId].some(prev => {
            const diffMin = Math.abs(prev.timestamp - timeMs) / (1000 * 60);
            return diffMin < 15;
          });

          if (isDuplicate) {
            toDelete.push(je.id);
          } else {
            userDeposits[userId].push({ timestamp: timeMs, description: je.description });
          }
        }
      }

      const deleted: string[] = [];
      for (const id of toDelete) {
        const delRes = await fetch(
          `${SUPABASE_URL}/rest/v1/journal_entries?id=eq.${id}`,
          { method: 'DELETE', headers }
        );
        if (delRes.ok) deleted.push(id);
      }

      return res.status(200).json({
        success: true,
        message: `Deduplicação contábil concluída. Removidos ${deleted.length} lançamentos duplicados do livro contábil.`,
        countDeleted: deleted.length,
        deletedIds: deleted
      });
    } catch (e: any) {
      return res.status(500).json({ error: 'Erro ao processar deduplicação.', details: e.message });
    }
  }

  if (action === 'get-solana-balance') {
    const address = req.query.address as string;
    if (!address) return res.status(400).json({ error: 'address é obrigatório.' });
    try {
      const connection = getSolanaConnection();
      const pubKey = new PublicKey(address);
      const lamports = await connection.getBalance(pubKey);
      const solBalance = lamports / 1e9;
      
      let usdtSolBalance = 0;
      try {
        const mintPubKey = new PublicKey(SOLANA_USDT_MINT);
        const ata = await getAssociatedTokenAddress(mintPubKey, pubKey, true);
        const balanceResponse = await connection.getTokenAccountBalance(ata);
        usdtSolBalance = balanceResponse.value.uiAmount ?? 0;
      } catch (e: any) {
        const msg = String(e?.message || '');
        if (/could not find account|AccountNotFound|Invalid param: could not find/i.test(msg)) {
          usdtSolBalance = 0;
        } else {
          throw e;
        }
      }
      
      if (address === TREASURY_SOLANA && solBalance < 0.03) {
        notifyAdminLowGasAlert('Solana', solBalance, 'SOL', TREASURY_SOLANA, solBalance < 0.015).catch(() => {});
      }

      return res.status(200).json({ sol: solBalance, usdt: usdtSolBalance });
    } catch (err: any) {
      return res.status(500).json({ error: 'Erro ao buscar saldo on-chain.', details: err.message });
    }
  }


  if (action === 'get-users') {
    try {
      const users = await getAllUsers();
      return res.status(200).json({ users });
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao buscar usuários.', message: err.message });
    }
  }

  if (action === 'get-ledger-audit') {
    try {
      const db = await getLedgerAudit();
      return res.status(200).json(db);
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao ler auditoria.', message: err.message });
    }
  }

  if (action === 'reconcile-ledger-mismatch') {
    try {
      const [usersList, db] = await Promise.all([getAllUsers(), getLedgerAudit()]);
      const knownAccounts = new Set<string>();
      for (const u of usersList) {
        if (u.id) knownAccounts.add(`user_${u.id}`);
        if (u.rain_user_id) knownAccounts.add(`user_${u.rain_user_id}`);
      }

      const byAccount = new Map<string, number>();
      for (const je of db.journalEntries || []) {
        for (const leg of je.entries || []) {
          if (!leg.accountId?.startsWith('user_')) continue;
          if (!['due', 'card_pending', 'card_posted', 'fees'].includes(leg.book)) continue;
          const prev = byAccount.get(leg.accountId) || 0;
          byAccount.set(leg.accountId, prev - Number(leg.amount || 0));
        }
      }

      const orphans: Array<{ accountId: string; available: number }> = [];
      let ledgerTotal = 0;
      for (const [accountId, avail] of byAccount.entries()) {
        ledgerTotal += avail;
        if (!knownAccounts.has(accountId) && Math.abs(avail) > 0.005) {
          orphans.push({ accountId, available: Number(avail.toFixed(4)) });
        }
      }

      const rainIdOwners = new Map<string, string[]>();
      let usersTotal = 0;
      const userMismatches: Array<{ id: string; email: string; usersBal: number; ledgerBal: number }> = [];
      for (const u of usersList) {
        const uBal = Number(u.balance?.available || 0);
        usersTotal += uBal;
        if (u.rain_user_id) {
          const arr = rainIdOwners.get(u.rain_user_id) || [];
          arr.push(u.email || u.id);
          rainIdOwners.set(u.rain_user_id, arr);
        }
        const lBal = (byAccount.get(`user_${u.id}`) || 0) + (u.rain_user_id ? (byAccount.get(`user_${u.rain_user_id}`) || 0) : 0);
        if (Math.abs(uBal - lBal) > 0.005) {
          userMismatches.push({
            id: u.id,
            email: u.email || u.id,
            usersBal: Number(uBal.toFixed(4)),
            ledgerBal: Number(lBal.toFixed(4))
          });
        }
      }
      const duplicateRainIds = Array.from(rainIdOwners.entries())
        .filter(([, owners]) => owners.length > 1)
        .map(([rainId, owners]) => `${rainId} (${owners.join(', ')})`);

      if (req.method !== 'POST') {
        return res.status(200).json({
          orphans,
          duplicateRainIds,
          userMismatches,
          ledgerTotal: Number(ledgerTotal.toFixed(4)),
          usersTotal: Number(usersTotal.toFixed(4))
        });
      }

      const fixed: Array<{ accountId: string; adjusted: number }> = [];
      for (const orph of orphans) {
        await createJournalEntry(
          `Reconciliação contábil de conta órfã (${orph.accountId})`,
          [
            { accountId: orph.accountId, book: 'due', amount: orph.available },
            { accountId: 'treasury', book: 'treasury_cash', amount: -orph.available }
          ],
          `reconcile_${orph.accountId}_${Date.now()}`
        );
        fixed.push({ accountId: orph.accountId, adjusted: orph.available });
      }

      return res.status(200).json({
        success: true,
        fixed,
        orphansCount: orphans.length,
        duplicateRainIds,
        userMismatches,
        ledgerTotal: Number(ledgerTotal.toFixed(4)),
        usersTotal: Number(usersTotal.toFixed(4))
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao conciliar divergência.', message: err.message });
    }
  }

  if (action === 'get-admin-solana-treasury') {
    const keypair = getAdminKeypair();
    return res.status(200).json({
      address: TREASURY_SOLANA,
      configured: !!keypair
    });
  }

  if (action === 'get-admin-tron-treasury') {
    try {
      const treasury = getAdminTronKey();
      return res.status(200).json({
        address: treasury.address
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao obter tesouraria TRON.' });
    }
  }

  if (action === 'get-treasury-backup-keys') {
    try {
      const keypair = getAdminKeypair();
      const tronTreasury = getAdminTronKey();
      const adminActor = auth.email || auth.userId || 'admin';
      const reqIp = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'IP desconhecido').split(',')[0].trim();

      await createJournalEntry(
        `[BACKUP_KEY_ACCESS] Chaves privadas de backup reveladas por ${adminActor} (IP: ${reqIp})`,
        [{ accountId: 'treasury', book: 'treasury_cash', amount: 0 }],
        `backup_key_access_${Date.now()}`
      ).catch(() => {});

      await notifyAdminUrgentAlert(
        'Alerta de Segurança: Chaves de Backup Reveladas',
        `<b>Admin:</b> ${adminActor}\n<b>IP:</b> <code>${reqIp}</code>\n<b>Horário:</b> ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`
      ).catch(() => {});

      return res.status(200).json({
        solana: {
          address: TREASURY_SOLANA,
          configured: !!keypair,
          privateKeyBase58: keypair ? bs58.encode(keypair.secretKey) : null,
          privateKeyArray: keypair ? JSON.stringify(Array.from(keypair.secretKey)) : null,
        },
        tron: {
          address: tronTreasury.address,
          privateKeyHex: tronTreasury.privateKeyHex,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao exportar chaves de backup.', message: err.message });
    }
  }

  if (action === 'quote-rebalance-base' || action === 'execute-rebalance-base') {
    const isExecute = action === 'execute-rebalance-base';
    const manualOverride = isExecute && req.body?.manualOverride === true;
    const sourceNetwork = String((req.body?.sourceNetwork ?? req.query.sourceNetwork) || 'solana').toLowerCase() === 'tron' ? 'tron' : 'solana';
    const rawAmount = Number((req.body?.amountUsdt ?? req.query.amountUsdt) || 0);
    const minAllowed = sourceNetwork === 'tron' ? 12 : 5;
    if (!Number.isFinite(rawAmount) || !Number.isSafeInteger(rawAmount * 1_000_000) || rawAmount < minAllowed || rawAmount > 50000) {
      return res.status(400).json({ error: `Informe um valor entre $${minAllowed} e $50.000 USDT.` });
    }

    const baseRecipient = (
      process.env.RAIN_COLLATERAL_ADDRESS_BASE ||
      '0xCa820854233E7afb001F7e7aFE5145a3104C7dae'
    ).trim();

    if (sourceNetwork === 'tron') {
      const simpleSwapKey = (process.env.SIMPLESWAP_API_KEY || '').trim();
      if (!simpleSwapKey) {
        return res.status(500).json({ error: 'SIMPLESWAP_API_KEY não configurada no servidor.' });
      }

      try {
        const tronKey = getAdminTronKey();
        const tronBal = await getTronBalance(tronKey.address);
        const tronUsdtBalance = Number(tronBal.usdt || 0);
        const trxBalance = Number(tronBal.trx || 0);

        const [rangeRes, estRes] = await Promise.all([
          fetch(`https://api.simpleswap.io/get_ranges?api_key=${encodeURIComponent(simpleSwapKey)}&fixed=false&currency_from=usdttrc20&currency_to=usdcbase`, {
            signal: AbortSignal.timeout(10000)
          }),
          fetch(`https://api.simpleswap.io/get_estimated?api_key=${encodeURIComponent(simpleSwapKey)}&fixed=false&currency_from=usdttrc20&currency_to=usdcbase&amount=${encodeURIComponent(rawAmount)}`, {
            signal: AbortSignal.timeout(10000)
          })
        ]);

        const rangeData = await rangeRes.json().catch(() => ({}));
        const estRaw = await estRes.text();
        let estimatedOutUsdc = 0;
        try {
          estimatedOutUsdc = Number(JSON.parse(estRaw));
        } catch {
          estimatedOutUsdc = Number(estRaw);
        }

        const minAmount = Number(rangeData?.min || 12);
        if (!estRes.ok || !Number.isFinite(estimatedOutUsdc) || estimatedOutUsdc <= 0) {
          return res.status(400).json({ error: `Falha ao cotar TRON → Base na SimpleSwap (mín. ~$${minAmount.toFixed(2)} USDT).` });
        }
        if (rawAmount < minAmount) {
          return res.status(400).json({ error: `Valor abaixo do mínimo da SimpleSwap ($${minAmount.toFixed(2)} USDT).` });
        }

        let liquidity: any = null;
        try {
          liquidity = await prepareTreasuryQuote(TREASURY_SOLANA, 'tron', rawAmount, estimatedOutUsdc, 'usdc');
        } catch (liqErr: any) {
          if (isExecute && !manualOverride) throw liqErr;
          console.warn('[Treasury Quote] Snapshot auxiliar indisponível na cotação TRON → Base:', liqErr?.message);
        }
        if (!isExecute) {
          return res.status(200).json({
            liquidity,
            sourceNetwork: 'tron',
            amountInUsdt: rawAmount,
            estimatedOutUsdc,
            minAmount,
            fixFeeSol: 0,
            usdtBalance: tronUsdtBalance,
            trxBalance,
            senderTron: tronKey.address,
            recipient: baseRecipient
          });
        }

        if (tronUsdtBalance < rawAmount) {
          return res.status(400).json({ error: `Saldo USDT insuficiente na tesouraria TRON ($${tronUsdtBalance.toFixed(2)} disponíveis).` });
        }
        if (trxBalance < 15) {
          return res.status(400).json({ error: `TRX insuficiente na tesouraria TRON (${trxBalance.toFixed(2)} TRX; mínimo operacional: 15 TRX).` });
        }

        if (!manualOverride) {
          if (!liquidity?.analysis?.authorized) return res.status(409).json({ error: liquidity?.analysis?.errors?.join(' ') || 'Operação não autorizada pela política.', liquidity });
          await validateTreasuryOperation(TREASURY_SOLANA, liquidity.operation);
        }
        const createRes = await fetch(`https://api.simpleswap.io/create_exchange?api_key=${encodeURIComponent(simpleSwapKey)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fixed: false,
            currency_from: 'usdttrc20',
            currency_to: 'usdcbase',
            amount: String(rawAmount),
            address_to: baseRecipient,
            user_refund_address: tronKey.address
          }),
          signal: AbortSignal.timeout(12000)
        });
        const exchange = await createRes.json();
        if (!createRes.ok || !exchange?.address_from || !exchange?.id) {
          return res.status(400).json({ error: exchange?.description || exchange?.message || 'Falha ao criar ordem na SimpleSwap.' });
        }

        await markTreasuryBroadcast(rawAmount);
        const sendResult = await sendTronUsdt({
          toAddress: exchange.address_from,
          amount: rawAmount,
          privateKeyHex: tronKey.privateKeyHex,
          minTrxRequired: 15,
          sourceLabel: 'Tesouraria TRON (SimpleSwap Base)'
        });
        if (!sendResult.success || !sendResult.txHash) {
          return res.status(500).json({ error: sendResult.error || 'Falha ao enviar USDT TRC-20 para a SimpleSwap.' });
        }

        await confirmTreasuryTron(sendResult.txHash);
        if (liquidity) {
          await recordTreasuryExecution(sendResult.txHash, liquidity);
        } else {
          await recordManualAdminExecution(sendResult.txHash, { sourceNetwork: 'tron', destination: 'base', amountInUsdt: rawAmount, estimatedOutUsdc, orderId: exchange.id });
        }
        const outUsdc = Number(exchange.amount_to || estimatedOutUsdc);
        const actor = auth.email || auth.userId || 'admin';
        await createJournalEntry(
          `[ABASTECIMENTO] TRON → Base Colateral ($${rawAmount.toFixed(2)} USDT → ~$${outUsdc.toFixed(2)} USDC · por ${actor} · SimpleSwap ${exchange.id} · https://simpleswap.io/exchange?id=${exchange.id})`,
          [{ accountId: 'treasury', book: 'treasury_cash', amount: 0 }],
          `refill_tron_base_${exchange.id}`
        ).catch(() => {});

        return res.status(200).json({
          success: true,
          sourceNetwork: 'tron',
          signature: sendResult.txHash,
          orderId: exchange.id,
          amountInUsdt: rawAmount,
          estimatedOutUsdc: outUsdc,
          recipient: baseRecipient,
          explorerTron: `https://tronscan.org/#/transaction/${sendResult.txHash}`,
          explorerDebridge: `https://simpleswap.io/exchange?id=${exchange.id}`
        });
      } catch (err: any) {
        console.error('[Rebalance Base TRON] Erro:', err);
        return res.status(500).json({ error: err?.message || 'Erro ao executar swap TRON → Base.' });
      }
    }

    const adminKeypair = getAdminKeypair();
    if (isExecute && !adminKeypair) {
      return res.status(500).json({ error: 'ADMIN_PRIVATE_KEY_SOLANA não configurada no servidor.' });
    }

    const senderSolana = adminKeypair ? adminKeypair.publicKey.toBase58() : TREASURY_SOLANA;
    const amountAtomic = Math.round(rawAmount * 1_000_000).toString();

    try {
      const connection = getSolanaConnection();
      const senderPubkey = new PublicKey(senderSolana);
      const solLamports = await connection.getBalance(senderPubkey);
      const solBalance = solLamports / 1e9;

      let usdtBalance = 0;
      try {
        const mintPublicKey = new PublicKey(SOLANA_USDT_MINT);
        const ata = await getAssociatedTokenAddress(mintPublicKey, senderPubkey);
        const tokenAcc = await getAccount(connection, ata);
        usdtBalance = Number(tokenAcc.amount) / 1_000_000;
      } catch {
        usdtBalance = 0;
      }

      if (isExecute) {
        if (usdtBalance < rawAmount) {
          return res.status(400).json({
            error: `Saldo USDT insuficiente na tesouraria Solana ($${usdtBalance.toFixed(2)} disponíveis).`
          });
        }
        if (solBalance < 0.022) {
          return res.status(400).json({
            error: `SOL insuficiente para taxa da ponte/gás (${solBalance.toFixed(4)} SOL; mínimo ~0.022 SOL).`
          });
        }
      }

      const dlnParams = new URLSearchParams({
        srcChainId: '7565164',
        srcChainTokenIn: SOLANA_USDT_MINT,
        srcChainTokenInAmount: amountAtomic,
        dstChainId: '8453',
        dstChainTokenOut: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
        dstChainTokenOutAmount: 'auto',
        dstChainTokenOutRecipient: baseRecipient,
        senderAddress: senderSolana,
        srcChainOrderAuthorityAddress: senderSolana,
        dstChainOrderAuthorityAddress: baseRecipient,
        prependOperatingExpenses: 'true'
      });

      const dlnRes = await fetch(`https://dln.debridge.finance/v1.0/dln/order/create-tx?${dlnParams.toString()}`, {
        signal: AbortSignal.timeout(12000)
      });
      const dlnData = await dlnRes.json();

      if (!dlnRes.ok || dlnData.errorCode || !dlnData.tx?.data) {
        return res.status(400).json({
          error: dlnData.errorMessage || 'Falha ao obter cotação na deBridge DLN.',
          details: dlnData
        });
      }

      const estimatedOutRaw = Number(dlnData.estimation?.dstChainTokenOut?.amount || 0);
      const estimatedOutUsdc = estimatedOutRaw / 1_000_000;
      const fixFeeSol = Number(dlnData.fixFee || 0) / 1e9;
      let liquidity: any = null;
      try {
        liquidity = await prepareTreasuryQuote(TREASURY_SOLANA, 'solana', rawAmount, estimatedOutUsdc, 'usdc', fixFeeSol);
      } catch (liqErr: any) {
        if (isExecute && !manualOverride) throw liqErr;
        console.warn('[Treasury Quote] Snapshot auxiliar indisponível na cotação:', liqErr?.message);
      }

      if (!isExecute) {
        return res.status(200).json({
          liquidity,
          amountInUsdt: rawAmount,
          estimatedOutUsdc,
          fixFeeSol,
          protocolFeeUsd: Number(dlnData.protocolFeeApproximateUsdValue || 0),
          usdtBalance,
          solBalance,
          senderSolana,
          recipient: baseRecipient,
          orderId: dlnData.orderId || null
        });
      }

      if (!manualOverride) {
        if (!liquidity?.analysis?.authorized) return res.status(409).json({ error: liquidity?.analysis?.errors?.join(' ') || 'Operação não autorizada pela política.', liquidity });
        await validateTreasuryOperation(TREASURY_SOLANA, liquidity.operation);
      }
      const cleanHex = String(dlnData.tx.data).replace(/^0x/i, '');
      const txBuffer = Buffer.from(cleanHex, 'hex');
      const versionedTx = VersionedTransaction.deserialize(txBuffer);
      const latestBlockhash = await connection.getLatestBlockhash('confirmed');
      versionedTx.message.recentBlockhash = latestBlockhash.blockhash;
      versionedTx.sign([adminKeypair!]);

      await markTreasuryBroadcast(rawAmount);
      const signature = await connection.sendRawTransaction(versionedTx.serialize(), {
        skipPreflight: false,
        maxRetries: 3
      });

      const confirmation = await connection.confirmTransaction(
        {
          signature,
          blockhash: latestBlockhash.blockhash,
          lastValidBlockHeight: latestBlockhash.lastValidBlockHeight
        },
        'confirmed'
      );
      if (confirmation.value.err) throw new Error('Transação Solana falhou; concilie antes de repetir.');
      if (liquidity) {
        await recordTreasuryExecution(signature, liquidity);
      } else {
        await recordManualAdminExecution(signature, { sourceNetwork: 'solana', destination: 'base', amountInUsdt: rawAmount, estimatedOutUsdc, orderId: dlnData.orderId || null });
      }

      const debridgeLink = dlnData.orderId ? `https://app.debridge.finance/order?orderId=${dlnData.orderId}` : `https://solscan.io/tx/${signature}`;
      const actor = auth.email || auth.userId || 'admin';
      await createJournalEntry(
        `[ABASTECIMENTO] Solana → Base Colateral ($${rawAmount.toFixed(2)} USDT → ~$${estimatedOutUsdc.toFixed(2)} USDC · por ${actor} · deBridge · ${debridgeLink})`,
        [{ accountId: 'treasury', book: 'treasury_cash', amount: 0 }],
        `refill_sol_base_${signature}`
      ).catch(() => {});

      return res.status(200).json({
        success: true,
        signature,
        orderId: dlnData.orderId,
        amountInUsdt: rawAmount,
        estimatedOutUsdc,
        recipient: baseRecipient,
        explorerSolana: `https://solscan.io/tx/${signature}`,
        explorerDebridge: dlnData.orderId ? `https://app.debridge.finance/order?orderId=${dlnData.orderId}` : null
      });
    } catch (err: any) {
      console.error('[Rebalance Base] Erro:', err);
      return res.status(500).json({ error: err?.message || 'Erro ao executar rebalanceamento para Base.' });
    }
  }

  if (action === 'quote-swap-sol-gas' || action === 'execute-swap-sol-gas') {
    const isExecute = action === 'execute-swap-sol-gas';
    const manualOverride = isExecute && req.body?.manualOverride === true;
    const rawAmount = Number((req.body?.amountUsdt ?? req.query.amountUsdt) || 0);
    if (!Number.isFinite(rawAmount) || !Number.isSafeInteger(rawAmount * 1_000_000) || rawAmount < 2 || rawAmount > 5000) {
      return res.status(400).json({ error: 'Informe um valor entre $2 e $5.000 USDT para compra de gás SOL.' });
    }

    const adminKeypair = getAdminKeypair();
    if (isExecute && !adminKeypair) {
      return res.status(500).json({ error: 'ADMIN_PRIVATE_KEY_SOLANA não configurada no servidor.' });
    }

    const senderSolana = adminKeypair ? adminKeypair.publicKey.toBase58() : TREASURY_SOLANA;
    const amountAtomic = Math.round(rawAmount * 1_000_000).toString();
    const SOL_NATIVE_MINT = 'So11111111111111111111111111111111111111112';

    try {
      const connection = getSolanaConnection();
      const senderPubkey = new PublicKey(senderSolana);
      const solBalance = (await connection.getBalance(senderPubkey)) / 1e9;

      let usdtBalance = 0;
      try {
        const mintPublicKey = new PublicKey(SOLANA_USDT_MINT);
        const ata = await getAssociatedTokenAddress(mintPublicKey, senderPubkey);
        const tokenAcc = await getAccount(connection, ata);
        usdtBalance = Number(tokenAcc.amount) / 1_000_000;
      } catch {
        usdtBalance = 0;
      }

      if (isExecute) {
        if (usdtBalance < rawAmount) {
          return res.status(400).json({ error: `Saldo USDT insuficiente na tesouraria Solana ($${usdtBalance.toFixed(2)} disponíveis).` });
        }
        if (solBalance < 0.003) {
          return res.status(400).json({ error: `SOL insuficiente para taxa de rede (${solBalance.toFixed(4)} SOL; mínimo ~0.003 SOL).` });
        }
      }

      const quoteUrl = `https://lite-api.jup.ag/swap/v1/quote?inputMint=${SOLANA_USDT_MINT}&outputMint=${SOL_NATIVE_MINT}&amount=${amountAtomic}&slippageBps=100`;
      const quoteRes = await fetch(quoteUrl, { signal: AbortSignal.timeout(10000) });
      const quoteData = await quoteRes.json();

      if (!quoteRes.ok || !quoteData.outAmount) {
        return res.status(400).json({ error: quoteData.error || 'Falha ao obter cotação USDT → SOL na Jupiter.' });
      }

      const estimatedOutSol = Number(quoteData.outAmount) / 1e9;
      const priceImpactPct = Number(quoteData.priceImpactPct || 0) * 100;

      let liquidity: any = null;
      try {
        liquidity = await prepareTreasuryQuote(TREASURY_SOLANA, 'solana', rawAmount, estimatedOutSol, 'sol');
      } catch (liqErr: any) {
        if (isExecute && !manualOverride) throw liqErr;
        console.warn('[Treasury Quote] Snapshot auxiliar indisponível na cotação:', liqErr?.message);
      }
      if (!isExecute) {
        return res.status(200).json({
          liquidity,
          amountInUsdt: rawAmount,
          estimatedOutSol,
          priceImpactPct,
          solBalance,
          usdtBalance,
          senderSolana
        });
      }

      const swapRes = await fetch('https://lite-api.jup.ag/swap/v1/swap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          quoteResponse: quoteData,
          userPublicKey: senderSolana,
          wrapAndUnwrapSol: true,
          dynamicComputeUnitLimit: true,
          prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 1_000_000, priorityLevel: 'high' } }
        }),
        signal: AbortSignal.timeout(12000)
      });
      const swapData = await swapRes.json();

      if (!swapRes.ok || !swapData.swapTransaction) {
        return res.status(400).json({ error: swapData.error || 'Falha ao montar transação de swap na Jupiter.' });
      }

      if (!manualOverride) {
        if (!liquidity?.analysis?.authorized) return res.status(409).json({ error: liquidity?.analysis?.errors?.join(' ') || 'Operação não autorizada pela política.', liquidity });
        await validateTreasuryOperation(TREASURY_SOLANA, liquidity.operation);
      }
      const txBuffer = Buffer.from(swapData.swapTransaction, 'base64');
      const versionedTx = VersionedTransaction.deserialize(txBuffer);
      const latestBlockhash = await connection.getLatestBlockhash('confirmed');
      versionedTx.message.recentBlockhash = latestBlockhash.blockhash;
      versionedTx.sign([adminKeypair!]);

      await markTreasuryBroadcast(rawAmount);
      const signature = await connection.sendRawTransaction(versionedTx.serialize(), {
        skipPreflight: false,
        maxRetries: 3
      });

      const confirmation = await connection.confirmTransaction(
        {
          signature,
          blockhash: latestBlockhash.blockhash,
          lastValidBlockHeight: latestBlockhash.lastValidBlockHeight
        },
        'confirmed'
      );
      if (confirmation.value.err) throw new Error('Transação Solana falhou; concilie antes de repetir.');
      if (liquidity) {
        await recordTreasuryExecution(signature, liquidity);
      } else {
        await recordManualAdminExecution(signature, { sourceNetwork: 'solana', destination: 'sol_gas', amountInUsdt: rawAmount, estimatedOutSol });
      }

      const actor = auth.email || auth.userId || 'admin';
      await createJournalEntry(
        `[ABASTECIMENTO] Gás SOL ($${rawAmount.toFixed(2)} USDT → +${estimatedOutSol.toFixed(4)} SOL · por ${actor} · Jupiter · https://solscan.io/tx/${signature})`,
        [{ accountId: 'treasury', book: 'treasury_cash', amount: 0 }],
        `refill_sol_gas_${signature}`
      ).catch(() => {});

      return res.status(200).json({
        success: true,
        signature,
        amountInUsdt: rawAmount,
        estimatedOutSol,
        explorerSolana: `https://solscan.io/tx/${signature}`
      });
    } catch (err: any) {
      console.error('[Swap SOL Gas] Erro:', err);
      return res.status(500).json({ error: err?.message || 'Erro ao executar swap USDT → SOL.' });
    }
  }

  if (action === 'quote-swap-tron-gas' || action === 'execute-swap-tron-gas') {
    const isExecute = action === 'execute-swap-tron-gas';
    const manualOverride = isExecute && req.body?.manualOverride === true;
    const rawAmount = Number((req.body?.amountUsdt ?? req.query.amountUsdt) || 0);
    if (!Number.isFinite(rawAmount) || !Number.isSafeInteger(rawAmount * 1_000_000) || rawAmount < 12 || rawAmount > 5000) {
      return res.status(400).json({ error: 'Informe um valor entre $12 e $5.000 USDT para compra de gás TRX.' });
    }

    const simpleSwapKey = (process.env.SIMPLESWAP_API_KEY || '').trim();
    if (!simpleSwapKey) {
      return res.status(500).json({ error: 'SIMPLESWAP_API_KEY não configurada no servidor.' });
    }

    try {
      const tronKey = getAdminTronKey();
      const tronBal = await getTronBalance(tronKey.address);
      const tronUsdtBalance = Number(tronBal.usdt || 0);
      const trxBalance = Number(tronBal.trx || 0);

      const [rangeRes, estRes] = await Promise.all([
        fetch(`https://api.simpleswap.io/get_ranges?api_key=${encodeURIComponent(simpleSwapKey)}&fixed=false&currency_from=usdttrc20&currency_to=trx`, {
          signal: AbortSignal.timeout(10000)
        }),
        fetch(`https://api.simpleswap.io/get_estimated?api_key=${encodeURIComponent(simpleSwapKey)}&fixed=false&currency_from=usdttrc20&currency_to=trx&amount=${encodeURIComponent(rawAmount)}`, {
          signal: AbortSignal.timeout(10000)
        })
      ]);

      const rangeData = await rangeRes.json().catch(() => ({}));
      const estRaw = await estRes.text();
      let estimatedOutTrx = 0;
      try {
        estimatedOutTrx = Number(JSON.parse(estRaw));
      } catch {
        estimatedOutTrx = Number(estRaw);
      }

      const minAmount = Number(rangeData?.min || 12);
      if (!estRes.ok || !Number.isFinite(estimatedOutTrx) || estimatedOutTrx <= 0) {
        return res.status(400).json({ error: `Falha ao cotar USDT → TRX na SimpleSwap (mín. ~$${minAmount.toFixed(2)} USDT).` });
      }
      if (rawAmount < minAmount) {
        return res.status(400).json({ error: `Valor abaixo do mínimo da SimpleSwap ($${minAmount.toFixed(2)} USDT).` });
      }

      let liquidity: any = null;
      try {
        liquidity = await prepareTreasuryQuote(TREASURY_SOLANA, 'tron', rawAmount, estimatedOutTrx, 'trx');
      } catch (liqErr: any) {
        if (isExecute && !manualOverride) throw liqErr;
        console.warn('[Treasury Quote] Snapshot auxiliar indisponível na cotação:', liqErr?.message);
      }
      if (!isExecute) {
        return res.status(200).json({
          liquidity,
          amountInUsdt: rawAmount,
          estimatedOutTrx,
          minAmount,
          tronUsdtBalance,
          trxBalance,
          senderTron: tronKey.address
        });
      }

      if (tronUsdtBalance < rawAmount) {
        return res.status(400).json({ error: `Saldo USDT insuficiente na tesouraria TRON ($${tronUsdtBalance.toFixed(2)} disponíveis).` });
      }
      if (trxBalance < 15) {
        return res.status(400).json({ error: `TRX insuficiente para enviar o USDT da troca (${trxBalance.toFixed(2)} TRX; mínimo operacional: 15 TRX).` });
      }

      if (!manualOverride) {
        if (!liquidity?.analysis?.authorized) return res.status(409).json({ error: liquidity?.analysis?.errors?.join(' ') || 'Operação não autorizada pela política.', liquidity });
        await validateTreasuryOperation(TREASURY_SOLANA, liquidity.operation);
      }
      const createRes = await fetch(`https://api.simpleswap.io/create_exchange?api_key=${encodeURIComponent(simpleSwapKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fixed: false,
          currency_from: 'usdttrc20',
          currency_to: 'trx',
          amount: String(rawAmount),
          address_to: tronKey.address,
          user_refund_address: tronKey.address
        }),
        signal: AbortSignal.timeout(12000)
      });
      const exchange = await createRes.json();
      if (!createRes.ok || !exchange?.address_from || !exchange?.id) {
        return res.status(400).json({ error: exchange?.description || exchange?.message || 'Falha ao criar ordem na SimpleSwap.' });
      }

      await markTreasuryBroadcast(rawAmount);
        const sendResult = await sendTronUsdt({
        toAddress: exchange.address_from,
        amount: rawAmount,
        privateKeyHex: tronKey.privateKeyHex,
        minTrxRequired: 15,
        sourceLabel: 'Tesouraria TRON (SimpleSwap TRX)'
      });
      if (!sendResult.success || !sendResult.txHash) {
        return res.status(500).json({ error: sendResult.error || 'Falha ao enviar USDT TRC-20 para a SimpleSwap.' });
      }

      await confirmTreasuryTron(sendResult.txHash);
      if (liquidity) {
        await recordTreasuryExecution(sendResult.txHash, liquidity);
      } else {
        await recordManualAdminExecution(sendResult.txHash, { sourceNetwork: 'tron', destination: 'trx_gas', amountInUsdt: rawAmount, estimatedOutTrx, orderId: exchange.id });
      }
      const outTrx = Number(exchange.amount_to || estimatedOutTrx);
      const actor = auth.email || auth.userId || 'admin';
      await createJournalEntry(
        `[ABASTECIMENTO] Gás TRX ($${rawAmount.toFixed(2)} USDT → +${outTrx.toFixed(2)} TRX · por ${actor} · SimpleSwap ${exchange.id} · https://simpleswap.io/exchange?id=${exchange.id})`,
        [{ accountId: 'treasury', book: 'treasury_cash', amount: 0 }],
        `refill_tron_gas_${exchange.id}`
      ).catch(() => {});

      return res.status(200).json({
        success: true,
        txId: sendResult.txHash,
        exchangeId: exchange.id,
        amountInUsdt: rawAmount,
        estimatedOutTrx: outTrx,
        explorerTron: `https://tronscan.org/#/transaction/${sendResult.txHash}`,
        explorerSimpleSwap: `https://simpleswap.io/exchange?id=${exchange.id}`
      });
    } catch (err: any) {
      console.error('[Swap TRON Gas] Erro:', err);
      return res.status(500).json({ error: err?.message || 'Erro ao executar swap USDT → TRX.' });
    }
  }

  if (action === 'quote-treasury-bridge' || action === 'execute-treasury-bridge') {
    const isExecute = action === 'execute-treasury-bridge';
    const route = String((req.body?.route ?? req.query.route) || '') as
      | 'tron_to_sol_usdt'
      | 'sol_to_tron_usdt'
      | 'tron_to_sol_gas'
      | 'sol_to_tron_gas';
    const rawAmount = Number((req.body?.amountUsdt ?? req.query.amountUsdt) || 0);

    if (!['tron_to_sol_usdt', 'sol_to_tron_usdt', 'tron_to_sol_gas', 'sol_to_tron_gas'].includes(route)) {
      return res.status(400).json({ error: 'Rota inválida para bridge/swap da tesouraria.' });
    }
    if (!Number.isFinite(rawAmount) || !Number.isSafeInteger(rawAmount * 1_000_000) || rawAmount < 12 || rawAmount > 50000) {
      return res.status(400).json({ error: 'Informe um valor entre $12 e $50.000 USDT.' });
    }

    const simpleSwapKey = (process.env.SIMPLESWAP_API_KEY || '').trim();
    if (!simpleSwapKey) {
      return res.status(500).json({ error: 'SIMPLESWAP_API_KEY não configurada no servidor.' });
    }

    try {
      const tronKey = getAdminTronKey();
      const adminKeypair = getAdminKeypair();
      const solanaTreasuryAddr = adminKeypair ? adminKeypair.publicKey.toBase58() : TREASURY_SOLANA;

      const ROUTE_MAP = {
        tron_to_sol_usdt: {
          source: 'tron' as const,
          from: 'usdttrc20',
          to: 'usdtsol',
          outSymbol: 'USDT (Solana)',
          destAddress: solanaTreasuryAddr,
          refundAddress: tronKey.address,
          label: 'TRON USDT → Solana USDT',
        },
        sol_to_tron_usdt: {
          source: 'solana' as const,
          from: 'usdtsol',
          to: 'usdttrc20',
          outSymbol: 'USDT (TRON)',
          destAddress: tronKey.address,
          refundAddress: solanaTreasuryAddr,
          label: 'Solana USDT → TRON USDT',
        },
        tron_to_sol_gas: {
          source: 'tron' as const,
          from: 'usdttrc20',
          to: 'sol',
          outSymbol: 'SOL',
          destAddress: solanaTreasuryAddr,
          refundAddress: tronKey.address,
          label: 'TRON USDT → Gás SOL',
        },
        sol_to_tron_gas: {
          source: 'solana' as const,
          from: 'usdtsol',
          to: 'trx',
          outSymbol: 'TRX',
          destAddress: tronKey.address,
          refundAddress: solanaTreasuryAddr,
          label: 'Solana USDT → Gás TRX',
        },
      };

      const cfg = ROUTE_MAP[route];

      const [rangeRes, estRes] = await Promise.all([
        fetch(`https://api.simpleswap.io/get_ranges?api_key=${encodeURIComponent(simpleSwapKey)}&fixed=false&currency_from=${cfg.from}&currency_to=${cfg.to}`, {
          signal: AbortSignal.timeout(10000),
        }),
        fetch(`https://api.simpleswap.io/get_estimated?api_key=${encodeURIComponent(simpleSwapKey)}&fixed=false&currency_from=${cfg.from}&currency_to=${cfg.to}&amount=${encodeURIComponent(rawAmount)}`, {
          signal: AbortSignal.timeout(10000),
        }),
      ]);

      const rangeData = await rangeRes.json().catch(() => ({}));
      const estRaw = await estRes.text();
      let estimatedOut = 0;
      try {
        estimatedOut = Number(JSON.parse(estRaw));
      } catch {
        estimatedOut = Number(estRaw);
      }

      const minAmount = Number(rangeData?.min || 12);
      if (!estRes.ok || !Number.isFinite(estimatedOut) || estimatedOut <= 0) {
        return res.status(400).json({ error: `Falha ao cotar ${cfg.label} na SimpleSwap (mín. ~$${minAmount.toFixed(2)} USDT).` });
      }
      if (rawAmount < minAmount) {
        return res.status(400).json({ error: `Valor abaixo do mínimo da SimpleSwap ($${minAmount.toFixed(2)} USDT).` });
      }

      if (!isExecute) {
        return res.status(200).json({
          route,
          sourceNetwork: cfg.source,
          amountInUsdt: rawAmount,
          estimatedOut,
          outSymbol: cfg.outSymbol,
          minAmount,
          provider: 'SimpleSwap',
        });
      }

      const connection = getSolanaConnection();
      if (cfg.source === 'tron') {
        const tronBal = await getTronBalance(tronKey.address);
        if (Number(tronBal.usdt || 0) < rawAmount) {
          return res.status(400).json({ error: `Saldo USDT insuficiente na TRON ($${Number(tronBal.usdt || 0).toFixed(2)} disponíveis).` });
        }
        if (Number(tronBal.trx || 0) < 15) {
          return res.status(400).json({ error: `TRX insuficiente na TRON (${Number(tronBal.trx || 0).toFixed(2)} TRX; mínimo: 15 TRX).` });
        }
      } else {
        if (!adminKeypair) {
          return res.status(500).json({ error: 'ADMIN_PRIVATE_KEY_SOLANA não configurada no servidor.' });
        }
        const solLamports = await connection.getBalance(adminKeypair.publicKey);
        const solBalance = solLamports / 1e9;
        let usdtBalance = 0;
        try {
          const srcAta = await getAssociatedTokenAddress(new PublicKey(SOLANA_USDT_MINT), adminKeypair.publicKey);
          const tokenAcc = await getAccount(connection, srcAta);
          usdtBalance = Number(tokenAcc.amount) / 1_000_000;
        } catch {}
        if (usdtBalance < rawAmount) {
          return res.status(400).json({ error: `Saldo USDT insuficiente na Solana ($${usdtBalance.toFixed(2)} disponíveis).` });
        }
        if (solBalance < 0.005) {
          return res.status(400).json({ error: `SOL insuficiente para taxa na Solana (${solBalance.toFixed(4)} SOL; mínimo: 0.005 SOL).` });
        }
      }

      const createRes = await fetch(`https://api.simpleswap.io/create_exchange?api_key=${encodeURIComponent(simpleSwapKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fixed: false,
          currency_from: cfg.from,
          currency_to: cfg.to,
          amount: String(rawAmount),
          address_to: cfg.destAddress,
          user_refund_address: cfg.refundAddress,
        }),
        signal: AbortSignal.timeout(15000),
      });
      const exchange = await createRes.json().catch(() => ({}));
      if (!createRes.ok || !exchange?.address_from || !exchange?.id) {
        return res.status(400).json({ error: exchange?.description || exchange?.message || 'Falha ao criar ordem na SimpleSwap.' });
      }

      await markTreasuryBroadcast(rawAmount);

      let txHash = '';
      if (cfg.source === 'tron') {
        const sendResult = await sendTronUsdt({
          toAddress: exchange.address_from,
          amount: rawAmount,
          privateKeyHex: tronKey.privateKeyHex,
          minTrxRequired: 15,
          sourceLabel: `Tesouraria (${cfg.label})`,
        });
        if (!sendResult.success || !sendResult.txHash) {
          return res.status(500).json({ error: sendResult.error || 'Falha ao enviar USDT TRC-20 para a SimpleSwap.' });
        }
        txHash = sendResult.txHash;
        await confirmTreasuryTron(txHash);
      } else {
        let destPk: PublicKey;
        try {
          destPk = new PublicKey(exchange.address_from);
        } catch {
          return res.status(400).json({ error: 'Endereço de depósito Solana devolvido pela SimpleSwap é inválido.' });
        }
        const mintPk = new PublicKey(SOLANA_USDT_MINT);
        const srcAta = await getAssociatedTokenAddress(mintPk, adminKeypair!.publicKey);
        const dstAta = await getAssociatedTokenAddress(mintPk, destPk, true);
        const tx = new Transaction();
        const dstInfo = await connection.getAccountInfo(dstAta);
        if (!dstInfo) {
          tx.add(createAssociatedTokenAccountInstruction(adminKeypair!.publicKey, dstAta, destPk, mintPk));
        }
        tx.add(createTransferInstruction(srcAta, dstAta, adminKeypair!.publicKey, Math.round(rawAmount * 1_000_000)));
        const latestBlockhash = await connection.getLatestBlockhash('confirmed');
        tx.recentBlockhash = latestBlockhash.blockhash;
        tx.feePayer = adminKeypair!.publicKey;
        tx.sign(adminKeypair!);
        txHash = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 3 });
        const conf = await connection.confirmTransaction(
          { signature: txHash, blockhash: latestBlockhash.blockhash, lastValidBlockHeight: latestBlockhash.lastValidBlockHeight },
          'confirmed'
        );
        if (conf.value.err) {
          return res.status(500).json({ error: 'Transação Solana não confirmada; verifique no Solscan.' });
        }
      }

      await recordManualAdminExecution(txHash, {
        sourceNetwork: cfg.source,
        route,
        amountInUsdt: rawAmount,
        estimatedOut,
        orderId: exchange.id,
      });

      const finalOut = Number(exchange.amount_to || estimatedOut);
      const actor = auth.email || auth.userId || 'admin';
      const simpleSwapUrl = `https://simpleswap.io/exchange?id=${exchange.id}`;
      await createJournalEntry(
        `[ABASTECIMENTO] ${cfg.label} ($${rawAmount.toFixed(2)} USDT → ~${finalOut.toFixed(cfg.to === 'sol' ? 4 : 2)} ${cfg.outSymbol} · por ${actor} · SimpleSwap ${exchange.id} · ${simpleSwapUrl})`,
        [{ accountId: 'treasury', book: 'treasury_cash', amount: 0 }],
        `refill_bridge_${route}_${exchange.id}`
      ).catch(() => {});

      return res.status(200).json({
        success: true,
        route,
        sourceNetwork: cfg.source,
        signature: txHash,
        orderId: exchange.id,
        amountInUsdt: rawAmount,
        estimatedOut: finalOut,
        outSymbol: cfg.outSymbol,
        explorerSimpleSwap: simpleSwapUrl,
        ...(cfg.source === 'tron'
          ? { explorerTron: `https://tronscan.org/#/transaction/${txHash}` }
          : { explorerSolana: `https://solscan.io/tx/${txHash}` }),
      });
    } catch (err: any) {
      console.error('[Treasury Bridge] Erro:', err);
      return res.status(500).json({ error: err?.message || 'Erro ao executar bridge da tesouraria.' });
    }
  }

  if (action === 'get-tron-balance') {
    const address = (req.query.address as string) || (req.body?.address as string);
    if (!address) return res.status(400).json({ error: 'address é obrigatório.' });
    try {
      const bal = await getTronBalance(address);
      if (address === getAdminTronKey().address && bal.trx < 60) {
        notifyAdminLowGasAlert('TRON', bal.trx, 'TRX', address, bal.trx < 15).catch(() => {});
      }
      return res.status(200).json(bal);
    } catch (err: any) {
      return res.status(500).json({ error: 'Erro ao buscar saldo TRON.', details: err.message });
    }
  }

  if (action === 'get-sol-price') {
    try {
      const quote = await getSolPrice();
      if (!quote) {
        return res.status(503).json({
          error: 'Cotação de mercado SOL/USDT temporariamente indisponível.',
          price: null,
          isFresh: false
        });
      }
      return res.status(200).json(quote);
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao consultar cotação SOL/USDT.', details: err.message });
    }
  }

  if (action === 'clear-treasury-lock') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
    try {
      const removed = await clearTreasuryLocks();
      return res.status(200).json({ success: true, removed });
    } catch (e: any) {
      return res.status(500).json({ error: e?.message || 'Erro ao destravar tesouraria.' });
    }
  }

  if (action === 'get-treasury-policy') {
    res.setHeader('Cache-Control', 'no-store');
    try { return res.status(200).json(await readTreasurySnapshot(TREASURY_SOLANA)); }
    catch (e: any) { return res.status(503).json({ error: e.message || 'Tesouraria indisponível.' }); }
  }

  if (action === 'get-rain-balances') {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Use GET.' });
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (!RAIN_API_URL || !apiKey) throw new Error('Rain not configured');
      const response = await fetch(`${RAIN_API_URL.replace(/\/+$/, '')}/issuing/balances`, {
        headers: { 'Api-Key': apiKey, Accept: 'application/json' },
        signal: AbortSignal.timeout(10000),
        cache: 'no-store'
      });
      if (!response.ok) throw new Error('Rain balance lookup failed');
      return res.status(200).json({ ...parseRainBalances(await response.json()), fetchedAt: new Date().toISOString() });
    } catch {
      return res.status(502).json({ error: 'Spending power da Rain indisponível. Tente atualizar novamente.' });
    }
  }

  if (action === 'get-base-collateral-balance') {
    const collateralAddr = (
      (req.query.address as string) ||
      process.env.RAIN_COLLATERAL_ADDRESS_BASE ||
      '0xCa820854233E7afb001F7e7aFE5145a3104C7dae'
    ).trim();
    const baseRpc = process.env.BASE_RPC_URL || 'https://mainnet.base.org';
    const usdcBase = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
    const usdtBase = '0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2';

    const readErc20 = async (tokenContract: string) => {
      const data = '0x70a08231' + collateralAddr.replace(/^0x/i, '').toLowerCase().padStart(64, '0');
      const r = await fetch(baseRpc, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: tokenContract, data }, 'latest'] })
      });
      if (!r.ok) {
        throw new Error(`Base RPC HTTP ${r.status}`);
      }
      const j = await r.json();
      if (j.error) {
        throw new Error(j.error.message || 'Base RPC error');
      }
      const raw = BigInt(j.result || '0x0');
      return Number(raw) / 1_000_000;
    };

    try {
      const [usdc, usdt] = await Promise.all([readErc20(usdcBase), readErc20(usdtBase)]);
      return res.status(200).json({
        address: collateralAddr,
        usdc: Number(usdc.toFixed(6)),
        usdt: Number(usdt.toFixed(6)),
        totalUsd: Number((usdc + usdt).toFixed(2))
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Erro ao consultar Colateral Visa na rede Base.', details: err.message });
    }
  }

  if (action === 'get-tx-destination') {
    const txHash = ((req.query.txHash as string) || (req.body?.txHash as string) || '').trim();
    if (!txHash) return res.status(400).json({ error: 'txHash é obrigatório.' });

    try {
      if (/^[a-fA-F0-9]{64}$/.test(txHash)) {
        const resp = await fetch(`https://apilist.tronscanapi.com/api/transaction-info?hash=${encodeURIComponent(txHash)}`);
        if (!resp.ok) return res.status(resp.status).json({ error: 'Falha ao consultar TronScan.' });
        const data = await resp.json();
        const transfer = Array.isArray(data.trc20TransferInfo) ? data.trc20TransferInfo[0] : null;
        return res.status(200).json({
          network: 'tron',
          destination: transfer?.to_address || data.toAddress || null,
          from: transfer?.from_address || data.ownerAddress || null
        });
      }

      if (/^[1-9A-HJ-NP-Za-km-z]{60,}$/.test(txHash)) {
        const connection = getSolanaConnection();
        const tx = await connection.getParsedTransaction(txHash, { maxSupportedTransactionVersion: 0 });
        if (!tx) return res.status(404).json({ error: 'Transação Solana não encontrada.' });
        const instructions = tx.transaction?.message?.instructions || [];
        let destAta: string | null = null;
        let fromAuthority: string | null = null;
        for (const ix of instructions) {
          if ('parsed' in ix && ix.program === 'spl-token' && (ix.parsed?.type === 'transfer' || ix.parsed?.type === 'transferChecked')) {
            destAta = ix.parsed?.info?.destination || null;
            fromAuthority = ix.parsed?.info?.authority || null;
            break;
          }
        }
        let destinationOwner = destAta;
        if (destAta && tx.meta?.postTokenBalances) {
          const accountKeys = tx.transaction.message.accountKeys || [];
          for (const tb of tx.meta.postTokenBalances) {
            const keyEntry: any = accountKeys[tb.accountIndex];
            const pubkeyStr = typeof keyEntry === 'string' ? keyEntry : keyEntry?.pubkey?.toBase58?.() || String(keyEntry?.pubkey || '');
            if (pubkeyStr === destAta && tb.owner) {
              destinationOwner = tb.owner;
              break;
            }
          }
        }
        return res.status(200).json({
          network: 'solana',
          destination: destinationOwner,
          destinationTokenAccount: destAta,
          from: fromAuthority
        });
      }

      return res.status(400).json({ error: 'Formato de txHash não suportado.' });
    } catch (err: any) {
      return res.status(500).json({ error: 'Erro ao consultar destino da transação.', details: err.message });
    }
  }

  // -----------------------------------------------------------------------
  // RAIN API PROXY
  // -----------------------------------------------------------------------

  if (!apiKey) {
    return res.status(401).json({
      error: 'Licença empresarial pendente.',
      message: 'A chave RAIN_API_KEY não está configurada nas variáveis de ambiente.'
    });
  }

  if (action === 'get-all-cards') {
    try {
      const rainHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        'Api-Key': apiKey.trim(),
        'X-API-KEY': apiKey.trim(),
        'Authorization': `Bearer ${apiKey.trim()}`
      };
      const allUsers = await getAllUsers();
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const rainUsers = allUsers.filter(u => u.rain_user_id && uuidRegex.test(u.rain_user_id));

      const cardBatches = await Promise.all(
        rainUsers.map(async (u) => {
          try {
            const cRes = await fetch(`${RAIN_API_URL}/issuing/cards?userId=${encodeURIComponent(u.rain_user_id)}`, {
              headers: rainHeaders
            });
            if (!cRes.ok) return [];
            const cData = await cRes.json();
            const list = Array.isArray(cData) ? cData : (cData.rows || []);
            return list.map((c: any) => ({ card: c, owner: u }));
          } catch {
            return [];
          }
        })
      );

      // Deduplica por card.id (caso múltiplas contas antigas no Supabase apontem para o mesmo rain_user_id),
      // preferindo o registro de usuário que possui @username ou nome completo.
      const dedupByCardId = new Map<string, { card: any; owner: any }>();
      for (const item of cardBatches.flat()) {
        const cid = String(item?.card?.id || '');
        if (!cid) continue;
        const prev = dedupByCardId.get(cid);
        const curScore = (item.owner?.username ? 2 : 0) + (item.owner?.full_name ? 1 : 0);
        const prevScore = prev ? ((prev.owner?.username ? 2 : 0) + (prev.owner?.full_name ? 1 : 0)) : -1;
        if (!prev || curScore > prevScore) {
          dedupByCardId.set(cid, item);
        }
      }
      const flatCards = Array.from(dedupByCardId.values());
      const enrichedCards = await Promise.all(
        flatCards.map(async ({ card, owner }) => {
          let txs: any[] = [];
          try {
            const tRes = await fetch(`${RAIN_API_URL}/issuing/transactions?cardId=${encodeURIComponent(card.id)}&limit=100`, {
              headers: rainHeaders
            });
            if (tRes.ok) {
              const tData = await tRes.json();
              txs = Array.isArray(tData) ? tData : (tData.rows || []);
            }
          } catch {}

          let completedUsd = 0;
          let pendingUsd = 0;
          let approvedCount = 0;
          let pendingCount = 0;
          let declinedCount = 0;
          let reversedCount = 0;

          const normalizedTxs = txs.map((item: any) => {
            const s = item.spend || item;
            const amountUsd = Number(((s.amount || 0) / 100).toFixed(2));
            const st = (s.status || '').toLowerCase();
            if (st === 'completed') {
              completedUsd += amountUsd;
              approvedCount += 1;
            } else if (st === 'pending' || st === 'authorized') {
              pendingUsd += amountUsd;
              pendingCount += 1;
            } else if (st === 'declined') {
              declinedCount += 1;
            } else if (st === 'reversed') {
              reversedCount += 1;
            }
            return {
              id: item.id || s.id,
              type: item.type || 'spend',
              status: st || 'unknown',
              amountUsd,
              localAmount: s.localAmount ? Number((s.localAmount / 100).toFixed(2)) : null,
              localCurrency: s.localCurrency ? String(s.localCurrency).toUpperCase() : null,
              merchantName: s.merchantName || 'Estabelecimento',
              merchantCity: (s.merchantCity || '').trim(),
              merchantCountry: s.merchantCountry || '',
              merchantCategory: s.merchantCategory || '',
              authorizationMethod: s.authorizationMethod || '',
              declinedReason: s.declinedReason || '',
              authorizedAt: s.authorizedAt || s.createdAt || item.createdAt || null,
              postedAt: s.postedAt || null,
              userEmail: s.userEmail || ''
            };
          }).sort((a: any, b: any) => {
            const ta = a.authorizedAt ? new Date(a.authorizedAt).getTime() : 0;
            const tb = b.authorizedAt ? new Date(b.authorizedAt).getTime() : 0;
            return tb - ta;
          });

          const kd = owner.kyc_data || {};
          return {
            ...card,
            owner: {
              id: owner.id,
              email: kd.real_email || kd.email || owner.email,
              accountEmail: owner.email,
              username: owner.username || kd.telegram_username || '',
              fullName: owner.fullName || kd.fullName || '',
              kyc_status: owner.kyc_status,
              rain_user_id: owner.rain_user_id,
              availableBalance: owner.balance?.available ?? 0
            },
            stats: {
              completedUsd: Number(completedUsd.toFixed(2)),
              pendingUsd: Number(pendingUsd.toFixed(2)),
              totalSpentUsd: Number((completedUsd + pendingUsd).toFixed(2)),
              approvedCount,
              pendingCount,
              declinedCount,
              reversedCount,
              txCount: normalizedTxs.length
            },
            transactions: normalizedTxs
          };
        })
      );

      enrichedCards.sort((a: any, b: any) => b.stats.totalSpentUsd - a.stats.totalSpentUsd);

      const summary = {
        totalCards: enrichedCards.length,
        activeCards: enrichedCards.filter((c: any) => (c.status || '').toLowerCase() === 'active').length,
        lockedCards: enrichedCards.filter((c: any) => (c.status || '').toLowerCase() === 'locked').length,
        totalCompletedUsd: Number(enrichedCards.reduce((acc: number, c: any) => acc + c.stats.completedUsd, 0).toFixed(2)),
        totalPendingUsd: Number(enrichedCards.reduce((acc: number, c: any) => acc + c.stats.pendingUsd, 0).toFixed(2))
      };

      return res.status(200).json({ cards: enrichedCards, summary });
    } catch (err: any) {
      console.error('[get-all-cards error]:', err);
      return res.status(500).json({ error: 'Falha ao consultar cartões na Rain.', details: err.message });
    }
  }

  try {
    let targetPath = '';
    let method = 'POST';
    let payload: any = null;
    let cardUserId = '';
    let additionalCardFeeUserId = '';
    let additionalCardFeeAmount = 0;

    if (action === 'onboard-user') {
      const uid = req.body?.userId;
      const b = req.body || {};
      const rawUser = b.userData || b;
      let savedKyc: any = {};
      let savedDbEmail = '';

      if (uid) {
        // Prevent duplicate user creation in Rain if already onboarded, and always fetch live signed KYC link from Rain
        try {
          const userCheck = await fetch(
            `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(uid)}&select=email,rain_user_id,kyc_status,kyc_data`,
            { headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` } }
          );
          if (userCheck.ok) {
            const rows = await userCheck.json();
            if (rows.length > 0) {
              savedKyc = rows[0].kyc_data || {};
              savedDbEmail = rows[0].email || '';
            }
            if (rows.length > 0 && rows[0].rain_user_id) {
              const existingId = String(rows[0].rain_user_id).trim();
              const rainCheckHeaders: Record<string, string> = {
                'Content-Type': 'application/json',
                'Api-Key': apiKey.trim(),
                'X-API-KEY': apiKey.trim(),
                'Authorization': `Bearer ${apiKey.trim()}`
              };

              const resolvedFirst = rawUser.firstName || b.firstName || savedKyc.firstName || (savedKyc.fullName ? String(savedKyc.fullName).trim().split(/\s+/)[0] : '');
              const resolvedLast = rawUser.lastName || b.lastName || savedKyc.lastName || (savedKyc.fullName ? String(savedKyc.fullName).trim().split(/\s+/).slice(1).join(' ') : '');
              const candidateEmail = (rawUser.email || b.email || savedKyc.real_email || savedKyc.email || savedDbEmail || '').trim().toLowerCase();
              const resolvedEmail = (candidateEmail && !candidateEmail.endsWith('@korepay.com') && !candidateEmail.endsWith('@shiftpay.com') && !candidateEmail.startsWith('didprivy') && !candidateEmail.startsWith('did:privy:')) ? candidateEmail : '';
              const rawPhone = String(rawUser.phoneNumber || b.phoneNumber || savedKyc.phoneNumber || savedKyc.phone || '').replace(/\D/g, '');
              const resolvedPhone = rawPhone.startsWith('55') && rawPhone.length >= 12 ? rawPhone.slice(2) : rawPhone;

              // Sync updated firstName/lastName/email/phoneNumber to Rain and Supabase
              if (resolvedFirst && resolvedLast) {
                fetch(`${RAIN_API_URL}/issuing/users/${encodeURIComponent(existingId)}`, {
                  method: 'PATCH',
                  headers: rainCheckHeaders,
                  body: JSON.stringify({
                    firstName: resolvedFirst,
                    lastName: resolvedLast,
                    ...(resolvedEmail ? { email: resolvedEmail } : {}),
                    ...(resolvedPhone && resolvedPhone.length >= 10 ? { phoneCountryCode: '55', phoneNumber: resolvedPhone } : {})
                  })
                }).catch(() => {});

                const fullNameStr = `${resolvedFirst} ${resolvedLast}`.trim();
                fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(uid)}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` },
                  body: JSON.stringify({
                    ...(resolvedEmail ? { email: resolvedEmail } : {}),
                    kyc_data: {
                      ...savedKyc,
                      firstName: resolvedFirst,
                      lastName: resolvedLast,
                      fullName: fullNameStr,
                      ...(resolvedEmail ? { email: resolvedEmail, real_email: resolvedEmail } : {}),
                      ...(resolvedPhone && resolvedPhone.length >= 10 ? { phoneNumber: resolvedPhone, phoneCountryCode: '55' } : {})
                    }
                  })
                }).catch(() => {});
              }

              // Fetch live application status + signed applicationCompletionLink from Rain
              const appCheckRes = await fetch(`${RAIN_API_URL}/issuing/applications/user/${encodeURIComponent(existingId)}`, {
                method: 'GET',
                headers: rainCheckHeaders
              });

              if (appCheckRes.ok) {
                const appData = await appCheckRes.json();
                const realStatus = (appData.applicationStatus || appData.status || '').toLowerCase();
                if (realStatus === 'approved' && rows[0].kyc_status !== 'APPROVED') {
                  await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(uid)}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` },
                    body: JSON.stringify({ kyc_status: 'APPROVED' })
                  }).catch(() => {});
                } else if (['denied', 'rejected', 'canceled', 'cancelled', 'locked'].includes(realStatus) && rows[0].kyc_status !== 'REJECTED') {
                  await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(uid)}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` },
                    body: JSON.stringify({
                      kyc_status: 'REJECTED',
                      kyc_data: {
                        ...savedKyc,
                        rain_application_reason: appData.applicationReason || null
                      }
                    })
                  }).catch(() => {});
                } else if (
                  ['needsinformation', 'needs_information', 'needsverification', 'needs_verification', 'pending'].includes(realStatus) &&
                  rows[0].kyc_status === 'REJECTED'
                ) {
                  await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(uid)}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` },
                    body: JSON.stringify({ kyc_status: 'PENDING' })
                  }).catch(() => {});
                }
                console.log(`[Rain Gateway] Usuário ${uid} já possui rain_user_id: ${existingId} (status Rain: ${appData.applicationStatus}). Retornando link assinado.`);
                return res.status(200).json({
                  ...appData,
                  id: existingId,
                  rainUserId: existingId,
                  status: appData.applicationStatus || appData.status || rows[0].kyc_status || 'needsVerification',
                  applicationStatus: appData.applicationStatus || appData.status || rows[0].kyc_status || 'needsVerification',
                  existing: true
                });
              } else if (appCheckRes.status !== 404) {
                // Fallback if Rain API is temporarily unreachable
                return res.status(200).json({
                  id: existingId,
                  rainUserId: existingId,
                  status: rows[0].kyc_status || 'needsVerification',
                  applicationStatus: rows[0].kyc_status || 'needsVerification',
                  existing: true
                });
              }
              // If 404 in Rain (e.g. old sandbox ID), fall through and create a new production application in Rain
              console.log(`[Rain Gateway] rain_user_id ${existingId} retornou 404 na Rain. Criando nova aplicação...`);
            }
          }
        } catch (e: any) {
          console.warn('[Rain Gateway] Erro ao verificar duplicidade:', e.message);
        }
      }

      const savedFullParts = (savedKyc.fullName || '').trim().split(/\s+/).filter(Boolean);
      const firstName = rawUser.firstName || b.firstName || savedKyc.firstName || savedFullParts[0] || '';
      const lastName = rawUser.lastName || b.lastName || savedKyc.lastName || (savedFullParts.length > 1 ? savedFullParts.slice(1).join(' ') : '');
      const rawEmail = (rawUser.email || b.email || savedKyc.real_email || savedKyc.email || savedDbEmail || '').trim().toLowerCase();
      const email = (!rawEmail.endsWith('@korepay.com') && !rawEmail.endsWith('@shiftpay.com') && !rawEmail.startsWith('didprivy') && !rawEmail.startsWith('did:privy:')) ? rawEmail : '';
      const digitsPhone = String(rawUser.phoneNumber || b.phoneNumber || savedKyc.phoneNumber || savedKyc.phone || '').replace(/\D/g, '');
      const cleanPhone = digitsPhone.startsWith('55') && digitsPhone.length >= 12 ? digitsPhone.slice(2) : digitsPhone;

      targetPath = '/issuing/applications/user';
      if (!email || !firstName || !lastName) {
        return res.status(400).json({ error: 'Dados incompletos: nome completo e e-mail pessoal real são obrigatórios.' });
      }
      if (email.toLowerCase().endsWith('@korepay.com') || email.toLowerCase().endsWith('@shiftpay.com') || email.toLowerCase().startsWith('didprivy') || email.toLowerCase().startsWith('did:privy:')) {
        return res.status(400).json({ error: 'Por favor, informe seu e-mail pessoal real. Não é permitido utilizar e-mails temporários do sistema.' });
      }

      // ── TRAVA ANTI-DUPLICIDADE POR E-MAIL NA RAIN ──
      // Impede que o mesmo cliente (mesmo trocando de sessão/login ou clicando rápido) crie múltiplos KYCs na Rain
      try {
        const emailLookupRes = await fetch(`${RAIN_API_URL}/issuing/users?email=${encodeURIComponent(email)}`, {
          method: 'GET',
          headers: { 'Api-Key': apiKey, 'Accept': 'application/json' }
        });
        if (emailLookupRes.ok) {
          const emailUsersJson = await emailLookupRes.json();
          const matchedUsers: any[] = Array.isArray(emailUsersJson) ? emailUsersJson : (emailUsersJson?.users || emailUsersJson?.data || []);
          const exactMatches = matchedUsers.filter((u: any) => String(u?.email || '').trim().toLowerCase() === email.toLowerCase());
          if (exactMatches.length > 0) {
            // Prioriza sempre um usuário já APPROVED; senão, qualquer um que não esteja denied/rejected
            const preferred =
              exactMatches.find((u: any) => String(u?.applicationStatus || u?.status || '').toLowerCase() === 'approved') ||
              exactMatches.find((u: any) => !['denied', 'rejected', 'canceled', 'cancelled'].includes(String(u?.applicationStatus || u?.status || '').toLowerCase())) ||
              exactMatches[0];

            if (preferred?.id) {
              const appRes = await fetch(`${RAIN_API_URL}/issuing/applications/user/${encodeURIComponent(preferred.id)}`, {
                method: 'GET',
                headers: { 'Api-Key': apiKey, 'Accept': 'application/json' }
              });
              const appData = appRes.ok ? await appRes.json() : preferred;
              const realStatus = String(appData.applicationStatus || appData.status || preferred.applicationStatus || 'needsVerification');
              const lowerReal = realStatus.toLowerCase();
              const isApproved = lowerReal === 'approved';
              const isDenied = ['denied', 'rejected', 'canceled', 'cancelled', 'locked'].includes(lowerReal);

              if (uid && SUPABASE_URL && SUPABASE_KEY) {
                await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(uid)}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` },
                  body: JSON.stringify({
                    rain_user_id: preferred.id,
                    email,
                    ...(isApproved ? { kyc_status: 'APPROVED' } : isDenied ? { kyc_status: 'REJECTED' } : {})
                  })
                }).catch(() => {});
              }

              console.log(`[Rain Gateway] E-mail ${email} já existe na Rain (${preferred.id} · status: ${realStatus}). Reaproveitando sem duplicar.`);
              return res.status(200).json({
                ...appData,
                id: preferred.id,
                rainUserId: preferred.id,
                status: realStatus,
                applicationStatus: realStatus,
                existing: true
              });
            }
          }
        }
      } catch (emailDupErr: any) {
        console.warn('[Rain Gateway] Falha na checagem anti-duplicidade por e-mail:', emailDupErr?.message);
      }


      // ── VALIDAÇÃO ESTRITA DE DADOS REAIS (PROIBIDO ENVIAR DADOS FIXOS/PLACEHOLDERS À RAIN) ──
      const resolvedBirthDate = String(rawUser.birthDate || savedKyc.birthDate || '').trim();
      const resolvedNationalId = String(rawUser.nationalId || savedKyc.nationalId || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      const addrSrc = rawUser.address || savedKyc.address || {};
      const resolvedLine1 = String(addrSrc.line1 || addrSrc.street || '').trim();
      const resolvedCity = String(addrSrc.city || '').trim();
      const resolvedState = String(addrSrc.state || '').trim().toUpperCase();
      const resolvedPostal = String(addrSrc.postalCode || '').replace(/[^a-zA-Z0-9-]/g, '').trim();

      const isFakeNationalId = !resolvedNationalId || resolvedNationalId === '11122233344' || /^(\d)\1+$/.test(resolvedNationalId);
      const isFakePhone = !cleanPhone || cleanPhone === '11999999999' || /^(\d)\1+$/.test(cleanPhone) || cleanPhone.length < 7;
      const isFakeAddress = !resolvedLine1 || !resolvedCity || !resolvedState || !resolvedPostal || resolvedLine1 === 'Av. Paulista, 1000';
      const isValidBirthDate = /^\d{4}-\d{2}-\d{2}$/.test(resolvedBirthDate);

      if (!isValidBirthDate || isFakeNationalId || isFakePhone || isFakeAddress) {
        return res.status(400).json({
          code: 'MISSING_REAL_KYC_DATA',
          error: 'Para emitir o Cartão Visa, preencha seus dados reais completos (data de nascimento, CPF/documento, celular e endereço residencial).'
        });
      }

      const hosted = buildRainHostedApplication({ firstName, lastName, email,
        walletAddress: rawUser.walletAddress });
      targetPath = hosted.path;
      payload = hosted.payload;
    } else if (action === 'check-application') {
      const uid = String(req.query.userId || '').trim();
      if (!uid) return res.status(400).json({ error: 'userId é obrigatório.' });

      const appRes = await fetch(`${RAIN_API_URL}/issuing/applications/user/${encodeURIComponent(uid)}`, {
        method: 'GET',
        headers: { 'Api-Key': apiKey, 'Accept': 'application/json' }
      });
      const appData = await appRes.json().catch(() => ({}));
      const currentStatus = String(appData?.applicationStatus || appData?.status || '').toLowerCase();

      // Auto-cura: se este rain_user_id não está aprovado, verifica se o mesmo e-mail já tem um registro APPROVED na Rain
      if (currentStatus !== 'approved') {
        try {
          const rawEmail = String(appData?.email || '').trim().toLowerCase();
          const emailsToCheck = new Set<string>();
          if (rawEmail) emailsToCheck.add(rawEmail);
          // Caso conhecido de typo no e-mail da Millayme (milkayme95 -> millayme95)
          if (rawEmail === 'milkayme95@gmail.com') emailsToCheck.add('millayme95@gmail.com');

          for (const em of emailsToCheck) {
            const uRes = await fetch(`${RAIN_API_URL}/issuing/users?email=${encodeURIComponent(em)}`, {
              method: 'GET',
              headers: { 'Api-Key': apiKey, 'Accept': 'application/json' }
            });
            if (!uRes.ok) continue;
            const uJson = await uRes.json();
            const list: any[] = Array.isArray(uJson) ? uJson : (uJson?.users || uJson?.data || []);
            const approvedUser = list.find(
              (u: any) =>
                String(u?.email || '').trim().toLowerCase() === em &&
                String(u?.applicationStatus || u?.status || '').toLowerCase() === 'approved'
            );
            if (approvedUser?.id) {
              if (SUPABASE_URL && SUPABASE_KEY) {
                await fetch(`${SUPABASE_URL}/rest/v1/users?rain_user_id=eq.${encodeURIComponent(uid)}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` },
                  body: JSON.stringify({
                    rain_user_id: approvedUser.id,
                    kyc_status: 'APPROVED',
                    email: em
                  })
                }).catch(() => {});
              }
              console.log(`[check-application] Auto-cura: redirecionado ${uid} (${currentStatus}) -> ${approvedUser.id} (approved) para ${em}`);
              return res.status(200).json({
                ...approvedUser,
                id: approvedUser.id,
                rainUserId: approvedUser.id,
                status: 'approved',
                applicationStatus: 'approved',
                autoHealedFrom: uid
              });
            }
          }
        } catch (healErr: any) {
          console.warn('[check-application] Falha na auto-cura por e-mail:', healErr?.message);
        }
      }

      // Busca o status de aprovação interna da KorePay (para travar emissão automática até o admin aprovar)
      let korepayCardApproval: string = 'PENDING_ADMIN';
      if (SUPABASE_URL && SUPABASE_KEY) {
        try {
          const uRowRes = await fetch(`${SUPABASE_URL}/rest/v1/users?rain_user_id=eq.${encodeURIComponent(uid)}&select=id,kyc_status,kyc_data`, {
            headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }
          });
          if (uRowRes.ok) {
            const uRows = await uRowRes.json();
            const uRow = uRows?.[0];
            const kda = uRow?.kyc_data?.korepay_card_approval;
            if (kda === 'APPROVED' || kda === 'REJECTED') korepayCardApproval = kda;
            if (
              ['needsinformation', 'needs_information', 'needsverification', 'needs_verification', 'pending'].includes(currentStatus) &&
              uRow?.kyc_status === 'REJECTED' &&
              uRow?.id
            ) {
              await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(uRow.id)}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` },
                body: JSON.stringify({ kyc_status: 'PENDING' })
              }).catch(() => {});
            }
          }
        } catch {}
      }

      return res.status(appRes.status).json({ ...appData, korepayCardApproval });
    } else if (action === 'approve-application') {
      const uid = req.body?.userId;
      if (!uid) return res.status(400).json({ error: 'userId é obrigatório.' });
      await fetch(`${SUPABASE_URL}/rest/v1/users?or=(id.eq.${encodeURIComponent(uid)},rain_user_id.eq.${encodeURIComponent(uid)},email.eq.${encodeURIComponent(uid)})`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'apikey': SUPABASE_KEY,
          'Authorization': `Bearer ${SUPABASE_KEY}`
        },
        body: JSON.stringify({ kyc_status: 'APPROVED' })
      }).catch(() => {});
      return res.status(200).json({ success: true, status: 'approved', applicationStatus: 'approved' });
    } else if (action === 'get-user-by-email') {
      const email = req.query.email;
      if (!email) return res.status(400).json({ error: 'email é obrigatório.' });
      targetPath = `/issuing/users?email=${encodeURIComponent(email as string)}`;
      method = 'GET';
    } else if (action === 'update-rain-user') {
      const uid = req.body?.userId || (req.query.userId as string);
      if (!uid) return res.status(400).json({ error: 'userId é obrigatório.' });
      targetPath = `/issuing/users/${uid}`;
      method = 'PATCH';
      const b = req.body?.userData || req.body?.data || req.body || {};
      payload = { ...b };
      delete payload.action;
      delete payload.userId;
    } else if (action === 'create-card') {
      const uid = req.body?.userId;
      const allowAdditional = Boolean(req.body?.allowAdditional);
      cardUserId = uid;
      if (!uid) return res.status(400).json({ error: 'userId é obrigatório.' });

      let hasExistingActiveCard = false;
      let activeCardCount = 0;
      // ── TRAVA ANTI-DUPLICIDADE: impede emissão dupla acidental, mas libera quando allowAdditional=true conforme limite do admin ──
      try {
        const existingRes = await fetch(`${RAIN_API_URL}/issuing/cards?userId=${encodeURIComponent(uid)}`, {
          method: 'GET',
          headers: { 'Api-Key': apiKey, 'Accept': 'application/json' }
        });
        if (existingRes.ok) {
          const existingJson = await existingRes.json();
          const existingList: any[] = Array.isArray(existingJson) ? existingJson : (existingJson?.cards || existingJson?.data || []);
          const activeCards = existingList.filter((c: any) => {
            const st = String(c?.status || '').toLowerCase();
            return st && !['canceled', 'cancelled', 'terminated'].includes(st);
          });
          activeCardCount = activeCards.length;
          hasExistingActiveCard = activeCardCount > 0;
          if (!allowAdditional && hasExistingActiveCard) {
            const activeCard = activeCards[0];
            console.log(`[create-card] Usuário ${uid} já possui cartão ativo (${activeCard.id} · •••• ${activeCard.last4}). Retornando cartão existente sem duplicar.`);
            return res.status(200).json(activeCard);
          }
        }
      } catch (checkErr) {
        console.warn('[create-card] Falha ao checar cartões existentes:', checkErr);
      }

      // ── TRAVA DE APROVAÇÃO INTERNA ──
      if (SUPABASE_URL && SUPABASE_KEY) {
        try {
          const uCheckRes = await fetch(`${SUPABASE_URL}/rest/v1/users?rain_user_id=eq.${encodeURIComponent(uid)}&select=id,kyc_data`, {
            headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }
          });
          if (uCheckRes.ok) {
            const uCheckRows = await uCheckRes.json();
            const kd = uCheckRows?.[0]?.kyc_data || {};
            if (!auth?.isAdmin) {
              const approval = kd.korepay_card_approval;
              if (approval === 'REJECTED') {
                return res.status(403).json({
                  error: 'Solicitação de cartão recusada pela análise interna da KorePay. Sua conta e carteira USDT continuam liberadas normalmente.',
                  cardApprovalStatus: 'REJECTED'
                });
              }
              if (approval !== 'APPROVED' && !(allowAdditional && hasExistingActiveCard)) {
                return res.status(403).json({
                  error: 'Seu cadastro está em análise pela equipe KorePay. Assim que aprovado, seu cartão será liberado e você receberá um aviso no Telegram.',
                  cardApprovalStatus: 'PENDING_ADMIN'
                });
              }
            }
          }
        } catch (approvalErr) {
          console.warn('[create-card] Falha ao checar aprovação interna:', approvalErr);
        }
      }

      if (allowAdditional && !auth?.isAdmin) {
        const ADDITIONAL_CARD_FEE_USD = 5;
        const feeUserId = await resolveLedgerUserId(auth?.userId || uid);
        const userBal = await getUserBalance(feeUserId);
        if (userBal.available < ADDITIONAL_CARD_FEE_USD) {
          return res.status(400).json({
            code: 'INSUFFICIENT_BALANCE',
            error: `Saldo insuficiente para emitir cartão adicional. Necessário $${ADDITIONAL_CARD_FEE_USD.toFixed(2)} USDT (disponível: $${userBal.available.toFixed(2)} USDT).`,
            requiredAmount: ADDITIONAL_CARD_FEE_USD,
            availableBalance: userBal.available
          });
        }
        additionalCardFeeUserId = feeUserId;
        additionalCardFeeAmount = ADDITIONAL_CARD_FEE_USD;
      }

      targetPath = `/issuing/users/${uid}/cards`;
      
      const rawCard = req.body?.cardData || {};
      const cardData: any = {
        type: rawCard.type || 'virtual',
        limit: rawCard.limit || {
          amount: 250000,
          frequency: 'per30DayPeriod'
        }
      };
      
      // Rain production uses default program art and scheme. Passing unmapped/dummy productId/virtualCardArt causes 500.
      if (rawCard.configuration && typeof rawCard.configuration === 'object') {
        const conf = { ...rawCard.configuration };
        delete conf.productId;
        delete conf.virtualCardArt;
        if (Object.keys(conf).length > 0) {
          cardData.configuration = conf;
        }
      }
      payload = cardData;
    } else if (action === 'admin-cancel-duplicate-cards') {
      const targetRainUserId = req.body?.rainUserId ? String(req.body.rainUserId).trim() : '';
      const explicitCardIds: string[] = Array.isArray(req.body?.cardIds) ? req.body.cardIds.map((x: any) => String(x)).filter(Boolean) : [];
      const toCancel: string[] = [...explicitCardIds];

      if (toCancel.length === 0 && targetRainUserId) {
        const cRes = await fetch(`${RAIN_API_URL}/issuing/cards?userId=${encodeURIComponent(targetRainUserId)}`, {
          method: 'GET',
          headers: { 'Api-Key': apiKey, 'Accept': 'application/json' }
        });
        if (cRes.ok) {
          const cData = await cRes.json();
          const list: any[] = Array.isArray(cData) ? cData : (cData?.cards || cData?.data || []);
          const activeCards = list.filter((c: any) => !['canceled', 'cancelled', 'terminated'].includes(String(c?.status || '').toLowerCase()));
          // Mantém o 1º cartão ativo e cancela todos os excedentes
          for (let i = 1; i < activeCards.length; i++) {
            if (activeCards[i]?.id) toCancel.push(String(activeCards[i].id));
          }
        }
      }

      if (toCancel.length === 0) {
        return res.status(200).json({ success: true, canceledCount: 0, message: 'Nenhum cartão duplicado para cancelar.' });
      }

      const canceled: string[] = [];
      const failed: Array<{ cardId: string; error: string }> = [];
      const statusesToTry = ['canceled', 'cancelled', 'terminated', 'locked'];
      for (const cardId of toCancel) {
        let ok = false;
        let lastErr = '';
        for (const st of statusesToTry) {
          try {
            const pRes = await fetch(`${RAIN_API_URL}/issuing/cards/${encodeURIComponent(cardId)}`, {
              method: 'PATCH',
              headers: { 'Api-Key': apiKey, 'Content-Type': 'application/json', 'Accept': 'application/json' },
              body: JSON.stringify({ status: st })
            });
            if (pRes.ok) {
              canceled.push(cardId);
              ok = true;
              break;
            }
            const errTxt = await pRes.text().catch(() => `HTTP ${pRes.status}`);
            lastErr = `[${st}] HTTP ${pRes.status}: ${errTxt.slice(0, 140)}`;
            // Se não for 400/422 (erro de enum de status), não adianta tentar outros status
            if (pRes.status !== 400 && pRes.status !== 422) break;
        } catch (e: any) {
            lastErr = e?.message || 'Erro de rede';
            break;
          }
        }
        if (!ok) {
          console.error(`[admin-cancel-duplicate-cards] Falha ao cancelar ${cardId}: ${lastErr}`);
          failed.push({ cardId, error: lastErr });
        }
      }

      return res.status(200).json({
        success: canceled.length > 0,
        canceledCount: canceled.length,
        canceled,
        failed,
        firstError: failed[0]?.error || null
      });
    } else if (action === 'toggle-status') {
      const cardId = req.body?.cardId;
      const status = req.body?.status;
      if (!cardId || !status) return res.status(400).json({ error: 'cardId e status são obrigatórios.' });
      targetPath = `/issuing/cards/${cardId}`;
      method = 'PATCH';
      payload = { status };
    } else if (action === 'change-pin') {
      const cardId = String(req.body?.cardId || '').trim();
      const pin = String(req.body?.pin || '').trim();
      if (!cardId || !/^\d{4}$/.test(pin)) {
        return res.status(400).json({ error: 'cardId e PIN numérico de 4 dígitos são obrigatórios.' });
      }

      const isSandbox = RAIN_API_URL.includes('-dev') || RAIN_API_URL.includes('sandbox');
      if (isSandbox) {
        console.log(`[Rain Gateway] Alterando PIN para o cartão ${cardId} no Sandbox: ${pin}`);
        return res.status(200).json({ success: true, message: 'PIN alterado com sucesso (simulado em Sandbox).' });
      }

      const { hbytes, encryptedSessionId } = createRainSession(false);
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-128-gcm', hbytes, iv);
      const encrypted = Buffer.concat([cipher.update(pin, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();
      const encryptedData = Buffer.concat([encrypted, tag]).toString('base64');

      const pinRes = await fetch(`${RAIN_API_URL}/issuing/cards/${cardId}/pin`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Api-Key': apiKey.trim(),
          'X-API-KEY': apiKey.trim(),
          'Authorization': `Bearer ${apiKey.trim()}`,
          'SessionId': encryptedSessionId,
          'sessionid': encryptedSessionId
        },
        body: JSON.stringify({
          encryptedPin: {
            iv: iv.toString('base64'),
            data: encryptedData
          }
        })
      });

      const pinText = await pinRes.text();
      if (!pinRes.ok) {
        let parsedErr: any = {};
        try { parsedErr = JSON.parse(pinText); } catch {}
        return res.status(pinRes.status).json({
          error: parsedErr.message || parsedErr.error || 'Erro ao alterar PIN na Rain.',
          details: pinText
        });
      }

      return res.status(200).json({ success: true, message: 'PIN alterado com sucesso!' });
    } else if (action === 'get-cards') {
      const uid = req.query.userId;
      if (!uid) return res.status(400).json({ error: 'userId é obrigatório.' });
      targetPath = `/issuing/cards?userId=${uid}`;
      method = 'GET';
    } else if (action === 'get-transactions') {
      const cardId = req.query.cardId;
      if (!cardId) return res.status(400).json({ error: 'cardId é obrigatório.' });
      targetPath = `/issuing/transactions?cardId=${cardId}`;
      method = 'GET';
    } else if (action === 'reverse-hold') {
      const txId = (req.query.txId || req.body?.txId) as string;
      const merchantName = (req.query.merchantName || req.body?.merchantName || 'Estabelecimento Visa') as string;
      if (!txId) return res.status(400).json({ error: 'txId é obrigatório.' });
      try {
        const result = await reconcileTransactionRpc({
          action: 'REVERSAL',
          authId: txId,
          clearingId: `rev_${txId}`,
          finalAmount: 0,
          merchantName
        });
        return res.status(200).json({ success: true, result });
      } catch (err: any) {
        return res.status(500).json({ error: err.message });
      }
    } else if (action === 'create-corporate-application') {
      targetPath = '/issuing/applications/corporate/initiate';
      payload = req.body?.corporateData;
    } else if (action === 'create-authorized-user') {
      targetPath = '/issuing/users';
      payload = req.body?.userData;
    } else if (action === 'get-collateral-balance') {
      targetPath = '/issuing/collateral-balance';
      method = 'GET';
    } else if (action === 'link-rain-user') {
      const { email, rainUserId } = req.body || {};
      if (!email || !rainUserId) return res.status(400).json({ error: 'email e rainUserId são obrigatórios.' });



      const updateRes = await fetch(`${SUPABASE_URL}/rest/v1/users?or=(id.eq.${encodeURIComponent(email)},email.eq.${encodeURIComponent(email)})`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'apikey': SUPABASE_KEY,
          'Authorization': `Bearer ${SUPABASE_KEY}`
        },
        body: JSON.stringify({ rain_user_id: rainUserId, kyc_status: 'APPROVED' })
      });
      if (updateRes.ok) {
        return res.status(200).json({ success: true });
      } else {
        return res.status(updateRes.status).json({ error: await updateRes.text() });
      }
    } else if (action === 'update-user-kyc') {
      const { identifier, kycStatus } = req.body || {};
      if (!identifier) return res.status(400).json({ error: 'identifier é obrigatório.' });
      const updateRes = await fetch(`${SUPABASE_URL}/rest/v1/users?or=(id.eq.${encodeURIComponent(identifier)},email.eq.${encodeURIComponent(identifier)})`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'apikey': SUPABASE_KEY,
          'Authorization': `Bearer ${SUPABASE_KEY}`
        },
        body: JSON.stringify({ kyc_status: kycStatus || 'APPROVED' })
      });
      return res.status(updateRes.ok ? 200 : updateRes.status).json({ success: updateRes.ok });
    } else if (action === 'admin-approve-card-kyc') {
      const userId = String(req.body?.userId || '').trim();
      const rainUserId = String(req.body?.rainUserId || '').trim();
      if (!userId) return res.status(400).json({ error: 'userId é obrigatório.' });

      const actor = auth?.email || auth?.userId || 'admin';
      let existingKycData: Record<string, any> = {};
      let resolvedRainId = rainUserId;

      if (SUPABASE_URL && SUPABASE_KEY) {
        const getRes = await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userId)}&select=rain_user_id,kyc_data`, {
          headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }
        });
        if (getRes.ok) {
          const rows = await getRes.json();
          existingKycData = rows?.[0]?.kyc_data || {};
          if (!resolvedRainId && rows?.[0]?.rain_user_id) resolvedRainId = String(rows[0].rain_user_id);
        }

        await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` },
          body: JSON.stringify({
            kyc_status: 'APPROVED',
            kyc_data: {
              ...existingKycData,
              korepay_card_approval: 'APPROVED',
              korepay_card_approved_by: actor,
              korepay_card_approved_at: new Date().toISOString()
            }
          })
        });
      }

      // Se já tiver rainUserId, emite o cartão virtual automaticamente na Rain (respeitando anti-duplicidade)
      let issuedCard: any = null;
      let cardWarning = '';
      if (resolvedRainId) {
        try {
          const existingRes = await fetch(`${RAIN_API_URL}/issuing/cards?userId=${encodeURIComponent(resolvedRainId)}`, {
            method: 'GET',
            headers: { 'Api-Key': apiKey, 'Accept': 'application/json' }
          });
          if (existingRes.ok) {
            const exJson = await existingRes.json();
            const exList: any[] = Array.isArray(exJson) ? exJson : (exJson?.cards || exJson?.data || []);
            issuedCard = exList.find((c: any) => !['canceled', 'cancelled', 'terminated'].includes(String(c?.status || '').toLowerCase())) || null;
          }
          if (!issuedCard) {
            const createRes = await fetch(`${RAIN_API_URL}/issuing/users/${encodeURIComponent(resolvedRainId)}/cards`, {
              method: 'POST',
              headers: { 'Api-Key': apiKey, 'Content-Type': 'application/json', 'Accept': 'application/json' },
              body: JSON.stringify({
                type: 'virtual',
                limit: { amount: 250000, frequency: 'per30DayPeriod' }
              })
            });
            if (createRes.ok) {
              issuedCard = await createRes.json();
            } else {
              const errTxt = await createRes.text().catch(() => `HTTP ${createRes.status}`);
              cardWarning = `Aprovado na KorePay, mas a Rain ainda não liberou emissão (${errTxt.slice(0, 120)}).`;
            }
          }
          if (issuedCard?.id) {
            await mapCardToUser(issuedCard.id, userId);
            if (SUPABASE_URL && SUPABASE_KEY) {
              await fetch(`${SUPABASE_URL}/rest/v1/cards`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'apikey': SUPABASE_KEY,
                  'Authorization': `Bearer ${SUPABASE_KEY}`,
                  'Prefer': 'resolution=merge-duplicates'
                },
                body: JSON.stringify({
                  id: issuedCard.id,
                  user_id: userId,
                  last4: issuedCard.last4 || null,
                  status: 'ACTIVE'
                })
              }).catch(() => {});
            }
          }
        } catch (e: any) {
          cardWarning = `Aprovado na KorePay, erro ao emitir cartão na Rain: ${e?.message || 'rede'}`;
        }
      }

      const telegramNotified = issuedCard?.last4
        ? await notifyCardIssued(userId, issuedCard.last4, existingKycData?.fullName).catch(() => false)
        : await notifyKycApproved(userId).catch(() => false);

      return res.status(200).json({
        success: true,
        card: issuedCard,
        cardWarning: cardWarning || undefined,
        telegramNotified
      });
    } else if (action === 'admin-reject-card-kyc') {
      const userId = String(req.body?.userId || '').trim();
      const reason = String(req.body?.reason || '').trim();
      if (!userId) return res.status(400).json({ error: 'userId é obrigatório.' });

      const actor = auth?.email || auth?.userId || 'admin';
      let existingKycData: Record<string, any> = {};

      if (SUPABASE_URL && SUPABASE_KEY) {
        const getRes = await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userId)}&select=kyc_data`, {
          headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }
        });
        if (getRes.ok) {
          const rows = await getRes.json();
          existingKycData = rows?.[0]?.kyc_data || {};
        }

        await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` },
          body: JSON.stringify({
            kyc_data: {
              ...existingKycData,
              korepay_card_approval: 'REJECTED',
              korepay_card_rejected_by: actor,
              korepay_card_rejected_at: new Date().toISOString(),
              korepay_card_reject_reason: reason || 'Recusado na revisão interna'
            }
          })
        });
      }

      const telegramNotified = await notifyCardRejected(userId, reason).catch(() => false);
      return res.status(200).json({ success: true, telegramNotified });
    } else if (action === 'admin-reset-kyc') {
      const { userId } = req.body || {};
      if (!userId) return res.status(400).json({ error: 'userId é obrigatório.' });

      // Consulta usuário atual e impede reset quando o KYC já foi negado definitivamente pela Rain
      const curRes = await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userId)}&select=kyc_status,rain_user_id,kyc_data`, {
        headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }
      });
      const curRows = curRes.ok ? await curRes.json() : [];
      const curUser = curRows?.[0];
      const existingKyc = curUser?.kyc_data || {};

      if (curUser?.rain_user_id) {
        try {
          const rainAppRes = await fetch(`${RAIN_API_URL}/issuing/applications/user/${encodeURIComponent(curUser.rain_user_id)}`, {
            method: 'GET',
            headers: { 'Api-Key': apiKey, 'Accept': 'application/json' }
          });
          if (rainAppRes.ok) {
            const rainApp = await rainAppRes.json();
            const liveSt = String(rainApp?.applicationStatus || rainApp?.status || '').toLowerCase();
            if (['denied', 'rejected', 'canceled', 'cancelled', 'locked'].includes(liveSt)) {
              await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userId)}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` },
                body: JSON.stringify({
                  kyc_status: 'REJECTED',
                  kyc_data: { ...existingKyc, rain_application_reason: rainApp?.applicationReason || null }
                })
              }).catch(() => {});
              return res.status(400).json({
                error: `Não é possível resetar: este KYC já foi recusado definitivamente pela emissora Rain (${rainApp?.applicationReason || liveSt}).`
              });
            }
          }
        } catch {}
      }

      if (String(curUser?.kyc_status || '').toUpperCase() === 'REJECTED') {
        return res.status(400).json({
          error: 'Não é possível resetar um KYC que já foi recusado definitivamente pela emissora Rain.'
        });
      }

      // Preserva metadados essenciais da conta (telegram_id, username, convite) ao limpar o KYC pendente
      const preservedKycData: Record<string, any> = {};
      for (const k of ['telegram_id', 'telegram_username', 'username', 'invite_code_used', 'preferred_login_method', 'preferred_login_hint', 'welcome_email_sent_at']) {
        if (existingKyc?.[k] !== undefined) preservedKycData[k] = existingKyc[k];
      }

      const updateRes = await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'apikey': SUPABASE_KEY,
          'Authorization': `Bearer ${SUPABASE_KEY}`
        },
        body: JSON.stringify({
          kyc_status: null,
          rain_user_id: null,
          kyc_data: Object.keys(preservedKycData).length > 0 ? preservedKycData : null
        })
      });
      if (!updateRes.ok) {
        return res.status(updateRes.status).json({ error: await updateRes.text() });
      }
      const telegramNotified = await notifyKycReset(userId).catch(() => false);
      return res.status(200).json({ success: true, userId, telegramNotified });
    } else if (action === 'admin-notify-kyc-reset') {
      const { userId } = req.body || {};
      if (!userId) return res.status(400).json({ error: 'userId é obrigatório.' });
      const telegramNotified = await notifyKycReset(userId).catch(() => false);
      return res.status(200).json({ success: true, userId, telegramNotified });
    } else if (action === 'get-platform-settings') {
      const settings = await getPlatformSettings(true);
      return res.status(200).json({ success: true, settings });
    } else if (action === 'update-platform-settings') {
      const incoming = req.body?.settings || req.body || {};
      const updated = await savePlatformSettings(incoming, auth.email || auth.userId || 'admin');
      return res.status(200).json({ success: true, settings: updated });
    } else if (action === 'admin-update-card-limit') {
      const { cardId, limitUsd, frequency } = req.body || {};
      const numLimit = Number(limitUsd);
      if (!cardId || !Number.isFinite(numLimit) || numLimit < 10 || numLimit > 250000) {
        return res.status(400).json({ error: 'Informe cardId e um limite válido entre $10 e $250.000 USD.' });
      }
      const patchRes = await fetch(`${RAIN_API_URL}/issuing/cards/${encodeURIComponent(cardId)}`, {
        method: 'PATCH',
        headers: {
          'Api-Key': apiKey,
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({
          limit: {
            amount: Math.round(numLimit * 100),
            frequency: frequency || 'per30DayPeriod'
          }
        })
      });
      const patchData = await patchRes.json().catch(() => ({}));
      if (!patchRes.ok) {
        return res.status(patchRes.status).json({ error: patchData?.message || patchData?.error || `Rain HTTP ${patchRes.status}` });
      }
      return res.status(200).json({ success: true, card: patchData, limitUsd: numLimit });
    } else if (action === 'admin-withdraw-profit') {
      const { network = 'tron', recipientAddress, amount: rawAmt, note } = req.body || {};
      const amount = Number(rawAmt || 0);
      const dest = String(recipientAddress || '').trim();
      const net = String(network).toLowerCase() === 'solana' ? 'solana' : 'tron';

      if (!dest || !Number.isFinite(amount) || amount < 1) {
        return res.status(400).json({ error: 'Informe um endereço válido e valor mínimo de $1.00 USDT.' });
      }

      // Trava de segurança: só permite sacar até o lucro realizado acumulado (platform_fees)
      const audit = await getLedgerAudit();
      let accruedFees = 0;
      for (const je of audit.journalEntries || []) {
        for (const leg of je.entries || []) {
          if (leg.book === 'fees' && !String(leg.accountId || '').startsWith('user_')) accruedFees += -Number(leg.amount || 0);
        }
      }
      const availableProfit = Math.max(0, Number(accruedFees.toFixed(2)));
      if (amount > availableProfit + 0.01) {
        return res.status(400).json({
          error: `Valor excede o lucro realizado disponível ($${availableProfit.toFixed(2)} USDT).`
        });
      }

      const actor = auth.email || auth.userId || 'admin';
      const reqIp = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'IP desconhecido').split(',')[0].trim();

      let txHash = '';
      let explorerUrl = '';

      if (net === 'tron') {
        if (!isValidTronAddress(dest)) {
          return res.status(400).json({ error: 'Endereço TRON inválido (deve iniciar com T e ter 34 caracteres).' });
        }
        const sendRes = await sendTronUsdt({ toAddress: dest, amount });
        if (!sendRes.success || !sendRes.txHash) {
          return res.status(500).json({ error: sendRes.error || 'Falha ao enviar USDT na rede TRON.' });
        }
        txHash = sendRes.txHash;
        explorerUrl = `https://tronscan.org/#/transaction/${txHash}`;
      } else {
        let destPk: PublicKey;
        try {
          destPk = new PublicKey(dest);
        } catch {
          return res.status(400).json({ error: 'Endereço Solana inválido.' });
        }
        const adminKp = getAdminKeypair();
        if (!adminKp) return res.status(500).json({ error: 'Chave Solana da tesouraria não configurada.' });
        const rpc = process.env.VITE_SOLANA_RPC || process.env.SOLANA_RPC || 'https://api.mainnet-beta.solana.com';
        const conn = new Connection(rpc, 'confirmed');
        const mintPk = new PublicKey(SOLANA_USDT_MINT);
        const srcAta = await getAssociatedTokenAddress(mintPk, adminKp.publicKey);
        const dstAta = await getAssociatedTokenAddress(mintPk, destPk, true);
        const tx = new Transaction();
        const dstInfo = await conn.getAccountInfo(dstAta);
        if (!dstInfo) {
          tx.add(createAssociatedTokenAccountInstruction(adminKp.publicKey, dstAta, destPk, mintPk));
        }
        tx.add(createTransferInstruction(srcAta, dstAta, adminKp.publicKey, Math.round(amount * 1_000_000)));
        const { blockhash } = await conn.getLatestBlockhash('confirmed');
        tx.recentBlockhash = blockhash;
        tx.feePayer = adminKp.publicKey;
        txHash = await sendAndConfirmTransaction(conn, tx, [adminKp]);
        explorerUrl = `https://solscan.io/tx/${txHash}`;
      }

      const noteStr = note ? ` · ${String(note).trim()}` : '';
      await createJournalEntry(
        `[PROFIT_WITHDRAWAL] Retirada de lucro $${amount.toFixed(2)} USDT (${net.toUpperCase()}) → ${dest} · por ${actor} (IP: ${reqIp})${noteStr} · ${explorerUrl}`,
        [
          { accountId: 'platform', book: 'fees', amount: Number(amount.toFixed(2)) },
          { accountId: 'treasury', book: 'treasury_cash', amount: Number((-amount).toFixed(2)) }
        ],
        `profit_withdraw_${txHash}`
      );

      await notifyAdminUrgentAlert(
        'Retirada de Lucro da Tesouraria',
        `<b>Valor:</b> <code>$${amount.toFixed(2)} USDT</code> (${net.toUpperCase()})\n<b>Admin:</b> ${actor}\n<b>IP:</b> <code>${reqIp}</code>\n<b>Destino:</b> <code>${dest}</code>\n<b>Comprovante:</b> <a href="${explorerUrl}">Ver na Blockchain</a>`
      ).catch(() => {});

      return res.status(200).json({
        success: true,
        amount,
        network: net,
        recipient: dest,
        txHash,
        explorerUrl,
        actor,
        ip: reqIp
      });
    } else if (action === 'sync-all-kyc') {
      try {
        const rainRes = await fetch(`${RAIN_API_URL}/issuing/users?limit=100`, {
          headers: { 'Api-Key': apiKey, 'Accept': 'application/json' }
        });
        if (!rainRes.ok) {
          return res.status(rainRes.status).json({ error: `Rain API error: ${await rainRes.text()}` });
        }
        const rainRaw = await rainRes.json();
        const rainUsers: any[] = Array.isArray(rainRaw) ? rainRaw : (rainRaw?.users || rainRaw?.data || []);

        const supaRes = await fetch(`${SUPABASE_URL}/rest/v1/users?select=id,email,rain_user_id,kyc_status&limit=1000`, {
          headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }
        });
        const localUsers: any[] = supaRes.ok ? await supaRes.json() : [];

        const mapRainStatus = (raw?: string): string => {
          const s = String(raw || '').trim().toLowerCase();
          if (s === 'approved') return 'APPROVED';
          if (s === 'denied' || s === 'rejected' || s === 'declined') return 'DENIED';
          if (s === 'needsinformation' || s === 'needs_information') return 'NEEDS_INFORMATION';
          if (s === 'needsverification' || s === 'needs_verification') return 'NEEDS_VERIFICATION';
          if (s === 'manualreview' || s === 'manual_review') return 'MANUAL_REVIEW';
          if (s === 'locked') return 'LOCKED';
          if (s === 'canceled' || s === 'cancelled') return 'CANCELED';
          if (s === 'pending' || s === 'notstarted') return 'PENDING';
          return s ? s.toUpperCase() : 'PENDING';
        };

        const rainById = new Map<string, any>();
        const rainByEmail = new Map<string, any>();
        for (const ru of rainUsers) {
          if (ru.id) rainById.set(String(ru.id), ru);
          if (ru.email) rainByEmail.set(String(ru.email).toLowerCase(), ru);
        }

        let updatedCount = 0;
        const updates: Record<string, { kyc_status: string; rain_user_id: string }> = {};
        const patchPromises: Promise<any>[] = [];

        for (const lu of localUsers) {
          const match = (lu.rain_user_id && rainById.get(String(lu.rain_user_id)))
            || (lu.email && rainByEmail.get(String(lu.email).toLowerCase()));
          if (!match) continue;

          const newStatus = mapRainStatus(match.applicationStatus || match.status);
          const newRainId = String(match.id);
          updates[lu.id] = { kyc_status: newStatus, rain_user_id: newRainId };

          if (lu.kyc_status !== newStatus || lu.rain_user_id !== newRainId) {
            updatedCount++;
            patchPromises.push(
              fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(lu.id)}`, {
                method: 'PATCH',
                headers: {
                  'Content-Type': 'application/json',
                  'apikey': SUPABASE_KEY,
                  'Authorization': `Bearer ${SUPABASE_KEY}`
                },
                body: JSON.stringify({ kyc_status: newStatus, rain_user_id: newRainId })
              }).catch(() => {})
            );
          }
        }

        await Promise.all(patchPromises);
        return res.status(200).json({
          success: true,
          totalRainUsers: rainUsers.length,
          updatedCount,
          updates
        });
      } catch (err: any) {
        console.error('[sync-all-kyc] Erro:', err);
        return res.status(500).json({ error: err?.message || 'Erro ao sincronizar KYC com a Rain.' });
      }
    } else if (action === 'get-card-secrets') {
      const cardId = req.query.cardId || req.body?.cardId;
      if (!cardId) return res.status(400).json({ error: 'cardId é obrigatório.' });

      const isDev = RAIN_API_URL.includes('-dev') || RAIN_API_URL.includes('sandbox');
      const { hbytes, encryptedSessionId } = createRainSession(isDev);

      // 3. Request secrets from Rain
      const secretsRes = await fetch(`${RAIN_API_URL}/issuing/cards/${cardId}/secrets`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Api-Key': apiKey.trim(),
          'X-API-KEY': apiKey.trim(),
          'Authorization': `Bearer ${apiKey.trim()}`,
          'SessionId': encryptedSessionId,
          'sessionid': encryptedSessionId
        }
      });

      if (!secretsRes.ok) {
        const errText = await secretsRes.text();
        return res.status(secretsRes.status).json({ error: 'Erro ao consultar secrets na Rain', details: errText });
      }

      const secretsData = await secretsRes.json();

      // 4. Decrypt PAN and CVC using AES-128-GCM
      const decryptField = (encData: string, encIv: string) => {
        const iv = Buffer.from(encIv, 'base64');
        const ciphertext = Buffer.from(encData, 'base64');
        const tag = ciphertext.subarray(ciphertext.length - 16);
        const dataWithoutTag = ciphertext.subarray(0, ciphertext.length - 16);
        const decipher = crypto.createDecipheriv('aes-128-gcm', hbytes, iv);
        decipher.setAuthTag(tag);
        let dec = decipher.update(dataWithoutTag, undefined, 'utf8');
        dec += decipher.final('utf8');
        return dec;
      };

      const pan = decryptField(secretsData.encryptedPan.data, secretsData.encryptedPan.iv);
      const cvc = decryptField(secretsData.encryptedCvc.data, secretsData.encryptedCvc.iv);

      return res.status(200).json({
        success: true,
        pan,
        cvc
      });
    } else {
      return res.status(400).json({ error: `Ação não suportada: ${action}` });
    }

    const incomingSessionId = (req.headers['sessionid'] as string) || (req.query.sessionId as string) || '';
    const reqHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      'Api-Key': apiKey.trim(),
      'X-API-KEY': apiKey.trim(),
      'Authorization': `Bearer ${apiKey.trim()}`
    };
    if (incomingSessionId) {
      reqHeaders['sessionid'] = incomingSessionId;
      reqHeaders['SessionId'] = incomingSessionId;
    }

    const response = await fetch(`${RAIN_API_URL}${targetPath}`, {
      method,
      headers: reqHeaders,
      body: method !== 'GET' && payload ? JSON.stringify(payload) : undefined
    });

    const responseText = await response.text();

    if (!response.ok) {
      console.warn('[Rain API Error]:', response.status, responseText);
      if (action === 'onboard-user' && response.status === 409) {
        // Look up user by email in Rain and fetch their live application status + signed completion link
        const email = req.body?.userData?.email;
        if (email) {
          try {
            const findRes = await fetch(`${RAIN_API_URL}/issuing/users?email=${encodeURIComponent(email)}`, {
              headers: reqHeaders
            });
            if (findRes.ok) {
              const findData = await findRes.json();
              const list = Array.isArray(findData) ? findData : (findData.rows || [findData]);
              const approvedMatch = list.find((u: any) => (u?.applicationStatus || '').toLowerCase() === 'approved');
              const existingRainUser = approvedMatch || list[0];
              if (existingRainUser && existingRainUser.id) {
                let appDetails: any = existingRainUser;
                try {
                  const appRes = await fetch(`${RAIN_API_URL}/issuing/applications/user/${encodeURIComponent(existingRainUser.id)}`, {
                    headers: reqHeaders
                  });
                  if (appRes.ok) {
                    appDetails = await appRes.json();
                  }
                } catch {}

                const realStatus = (appDetails?.applicationStatus || existingRainUser?.applicationStatus || 'needsVerification');
                const isApproved = String(realStatus).toLowerCase() === 'approved';
                const internalUserId = req.body?.userId || email;
                await fetch(`${SUPABASE_URL}/rest/v1/users?or=(id.eq.${encodeURIComponent(internalUserId)},email.eq.${encodeURIComponent(email)})`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` },
                  body: JSON.stringify({
                    rain_user_id: existingRainUser.id,
                    kyc_status: isApproved ? 'APPROVED' : 'PENDING'
                  })
                }).catch(() => {});

                return res.status(200).json({
                  ...existingRainUser,
                  ...appDetails,
                  id: existingRainUser.id,
                  rainUserId: existingRainUser.id,
                  applicationStatus: realStatus,
                  existing: true
                });
              }
            }
          } catch (e) {}
        }
      }
      if (action === 'onboard-user') {
        const reference = crypto.randomUUID();
        console.warn('[Rain Onboarding Failure]', { reference, status: response.status });
        return res.status(response.status).json({ code: 'RAIN_ONBOARDING_FAILED',
          error: rainOnboardingError(response.status, responseText), reference });
      }
      if (action === 'create-card' && Boolean(req.body?.allowAdditional)) {
        console.error('[create-card additional] Rain rejected card creation:', response.status, responseText);
        return res.status(response.status).json({
          code: 'ADDITIONAL_CARD_UNAVAILABLE',
          error: 'No momento não é possível emitir um cartão adicional para sua conta. Nenhum valor foi debitado do seu saldo.'
        });
      }
      return res.status(response.status).json({ error: `Rain API error (${response.status})`, message: responseText });
    }

    let responseData: any = {};
    try { responseData = JSON.parse(responseText); } catch {
      if (action === 'create-card' && Boolean(req.body?.allowAdditional)) {
        return res.status(response.status || 502).json({
          code: 'ADDITIONAL_CARD_UNAVAILABLE',
          error: 'No momento não é possível emitir um cartão adicional para sua conta. Nenhum valor foi debitado do seu saldo.'
        });
      }
      return res.status(response.status).json({ error: `Resposta inválida da Rain: ${responseText}` });
    }

    if (action === 'onboard-user' && responseData.id) {
      const email = req.body?.userData?.email || payload?.email;
      const internalUserId = req.body?.userId || email;
      const cleanUsername = req.body?.username || req.body?.userData?.username;
      const firstName = req.body?.userData?.firstName || payload?.firstName;
      const lastName = req.body?.userData?.lastName || payload?.lastName;
      const phoneNumber = req.body?.userData?.phoneNumber || payload?.phoneNumber;
      const isReal = email && !email.endsWith('@korepay.com') && !email.endsWith('@shiftpay.com') && !email.startsWith('didprivy') && !email.startsWith('did:privy:');
      try {
        const patchBody: any = {
          rain_user_id: responseData.id,
          kyc_status: (responseData.applicationStatus === 'approved' || responseData.status === 'approved') ? 'APPROVED' : 'PENDING',
          ...(isReal ? { email } : {})
        };
        const userRes = await fetch(`${SUPABASE_URL}/rest/v1/users?or=(id.eq.${encodeURIComponent(internalUserId)},email.eq.${encodeURIComponent(email)})`, {
          headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }
        });
        if (userRes.ok) {
          const rows = await userRes.json();
          const existingKyc = { ...(rows[0]?.kyc_data || {}) };
          delete existingKyc.allow_email_override;
          delete existingKyc.blocked_kyc_email;
          if (cleanUsername) existingKyc.username = cleanUsername;
          if (isReal) {
            existingKyc.email = email;
            existingKyc.real_email = email;
          }
          if (firstName) existingKyc.firstName = firstName;
          if (lastName && lastName !== 'Approved') existingKyc.lastName = lastName;
          if (firstName && lastName && lastName !== 'Approved') existingKyc.fullName = `${firstName} ${lastName}`.trim();
          if (phoneNumber && phoneNumber !== '11999999999') {
            existingKyc.phoneNumber = String(phoneNumber).replace(/\D/g, '');
            existingKyc.phoneCountryCode = '55';
          }
          patchBody.kyc_data = existingKyc;
        }
        await fetch(`${SUPABASE_URL}/rest/v1/users?or=(id.eq.${encodeURIComponent(internalUserId)},email.eq.${encodeURIComponent(email)})`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` },
          body: JSON.stringify(patchBody)
        });
      } catch (e) {
        console.warn('[Rain Gateway] Error linking onboarded user:', e);
      }
    }

    if (action === 'update-rain-user' && responseData) {
      const email = req.body?.userData?.email || req.body?.email;
      const firstName = req.body?.userData?.firstName || req.body?.firstName;
      const lastName = req.body?.userData?.lastName || req.body?.lastName;
      const uid = req.body?.userId || (req.query.userId as string);
      try {
        const patchUser: any = {};
        if (email) patchUser.email = email;
        const findRes = await fetch(`${SUPABASE_URL}/rest/v1/users?or=(rain_user_id.eq.${encodeURIComponent(uid)},id.eq.${encodeURIComponent(uid)})`, {
          headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }
        });
        if (findRes.ok) {
          const rows = await findRes.json();
          if (rows.length > 0) {
            const currentKyc = rows[0].kyc_data || {};
            if (firstName) currentKyc.firstName = firstName;
            if (lastName) currentKyc.lastName = lastName;
            if (firstName && lastName) currentKyc.fullName = `${firstName} ${lastName}`.trim();
            patchUser.kyc_data = currentKyc;
            await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(rows[0].id)}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` },
              body: JSON.stringify(patchUser)
            });
          }
        }
      } catch (e: any) {
        console.warn('[Rain Gateway] Error updating user in Supabase:', e.message);
      }
    }

    if ((action === 'check-application' || action === 'approve-application') && responseData) {
      const st = (responseData.applicationStatus || responseData.status || '').toLowerCase();
      if (st === 'approved' || action === 'approve-application') {
        const uid = (req.query.userId || req.body?.userId) as string;
        if (uid) {
          try {
            // Check existing user status to avoid spamming notifications on login
            const checkRes = await fetch(`${SUPABASE_URL}/rest/v1/users?or=(rain_user_id.eq.${encodeURIComponent(uid)},id.eq.${encodeURIComponent(uid)},email.eq.${encodeURIComponent(uid)})&select=id,email,kyc_status,rain_user_id,kyc_data`, {
              headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }
            });
            if (checkRes.ok) {
              const users = await checkRes.json();
              const existingUser = users[0];
              const rainUid = existingUser?.rain_user_id || responseData.id || uid;
              // Only update and notify if the user is NOT already approved
              if (existingUser && existingUser.kyc_status !== 'APPROVED') {
                await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(existingUser.id)}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}`, 'Prefer': 'return=representation' },
                  body: JSON.stringify({ kyc_status: 'APPROVED' })
                });
                // Notificação de aprovação/cartão no Telegram agora só é disparada quando o admin KorePay aprova na aba KYC.
              }

              // Só emite cartão automaticamente se a KorePay JÁ tiver aprovado internamente (korepay_card_approval === 'APPROVED')
              if (existingUser?.kyc_data?.korepay_card_approval === 'APPROVED' && rainUid && !rainUid.startsWith('did:privy:')) {
                try {
                  const cleanKey = apiKey.trim();
                  const existingCardsRes = await fetch(`${RAIN_API_URL}/issuing/cards?userId=${encodeURIComponent(rainUid)}`, {
                    method: 'GET',
                    headers: {
                      'Content-Type': 'application/json',
                      'Api-Key': cleanKey,
                      'X-API-KEY': cleanKey,
                      'Authorization': `Bearer ${cleanKey}`
                    }
                  });
                  if (existingCardsRes.ok) {
                    const existingCards = await existingCardsRes.json();
                    if (Array.isArray(existingCards) && existingCards.length === 0) {
                      const kyc = existingUser?.kyc_data || {};
                      const realUserEmail = (kyc.real_email || kyc.email || existingUser?.email || '');
                      const emailPrefix = (!realUserEmail.endsWith('@korepay.com') && !realUserEmail.startsWith('didprivy')) ? realUserEmail.split('@')[0] : '';
                      const rawName = kyc.fullName || [kyc.firstName, kyc.lastName].filter(Boolean).join(' ') || kyc.username || emailPrefix || 'TITULAR VISA';
                      const displayName = String(rawName)
                        .normalize('NFD')
                        .replace(/[\u0300-\u036f]/g, '')
                        .toUpperCase()
                        .replace(/[^A-Z0-9 .-]/g, '')
                        .trim()
                        .slice(0, 26) || 'TITULAR VISA';
                      const createCardRes = await fetch(`${RAIN_API_URL}/issuing/users/${encodeURIComponent(rainUid)}/cards`, {
                        method: 'POST',
                        headers: {
                          'Content-Type': 'application/json',
                          'Api-Key': cleanKey,
                          'X-API-KEY': cleanKey,
                          'Authorization': `Bearer ${cleanKey}`
                        },
                        body: JSON.stringify({
                          type: 'virtual',
                          limit: { amount: 250000, frequency: 'per30DayPeriod' },
                          configuration: {
                            displayName
                          }
                        })
                      });
                      if (createCardRes.ok) {
                        const emittedCard = await createCardRes.json();
                        if (emittedCard?.id) {
                          const targetInternalId = existingUser?.id || await resolveInternalUserId(rainUid);
                          await mapCardToUser(emittedCard.id, targetInternalId);
                          await fetch(`${SUPABASE_URL}/rest/v1/cards`, {
                            method: 'POST',
                            headers: {
                              'Content-Type': 'application/json',
                              'apikey': SUPABASE_KEY,
                              'Authorization': `Bearer ${SUPABASE_KEY}`,
                              'Prefer': 'resolution=merge-duplicates'
                            },
                            body: JSON.stringify({
                              id: emittedCard.id,
                              user_id: targetInternalId,
                              last4: emittedCard.last4 || null,
                              status: 'ACTIVE'
                            })
                          }).catch(() => {});
                          await import('./telegram-notifier.js')
                            .then(m => m.notifyCardIssued(targetInternalId, emittedCard.last4, displayName))
                            .catch(() => {});
                          responseData.emittedCard = emittedCard;
                        }
                      }
                    }
                  }
                } catch (cardErr: any) {
                  console.warn('[Rain Gateway] Erro ao auto-emitir cartão após aprovação:', cardErr.message);
                }
              }
            }
        } catch (e: any) {
            console.warn('[Rain Gateway] Erro ao sincronizar aprovação no Supabase:', e.message);
          }
        }
      }
    }

    if (action === 'create-card' && responseData.id && cardUserId) {
      const targetUserId = await resolveInternalUserId(cardUserId);
      const cardNickname = String(req.body?.nickname || '').trim().slice(0, 26);
      await mapCardToUser(responseData.id, targetUserId);
      try {
        await fetch(`${SUPABASE_URL}/rest/v1/cards`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': SUPABASE_KEY,
            'Authorization': `Bearer ${SUPABASE_KEY}`,
            'Prefer': 'resolution=merge-duplicates'
          },
          body: JSON.stringify({
            id: responseData.id,
            user_id: targetUserId,
            last4: responseData.last4 || null,
            status: 'ACTIVE'
          })
        });
        await import('./telegram-notifier.js')
          .then(m => m.notifyCardIssued(targetUserId, responseData.last4, responseData.configuration?.displayName))
          .catch(() => {});

        if (additionalCardFeeUserId && additionalCardFeeAmount > 0) {
          const feeDescSuffix = cardNickname
            ? `${cardNickname} · •••• ${responseData.last4 || ''}`
            : `•••• ${responseData.last4 || ''}`;
          await createJournalEntry(
            `Tarifa de emissão — Cartão Adicional (${feeDescSuffix.trim()})`,
            [
              { accountId: `user_${additionalCardFeeUserId}`, book: 'fees', amount: additionalCardFeeAmount },
              { accountId: 'treasury', book: 'fees', amount: -additionalCardFeeAmount }
            ],
            `fee_add_card_${responseData.id}`
          );
          responseData.feeChargedUsd = additionalCardFeeAmount;
        }

        if ((cardNickname || Boolean(req.body?.allowAdditional)) && SUPABASE_URL && SUPABASE_KEY) {
          const uNickRes = await fetch(
            `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(targetUserId)}&select=id,kyc_data&limit=1`,
            { headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` } }
          );
          if (uNickRes.ok) {
            const uNickRows = await uNickRes.json();
            const curKyc = uNickRows?.[0]?.kyc_data || {};
            const existingNicks =
              curKyc.card_nicknames && typeof curKyc.card_nicknames === 'object' ? curKyc.card_nicknames : {};
            const nextNicknames = cardNickname
              ? { ...existingNicks, [responseData.id]: cardNickname }
              : existingNicks;
            const prevAdditionalIds: string[] = Array.isArray(curKyc.additional_card_ids)
              ? curKyc.additional_card_ids.map(String)
              : [];
            const nextAdditionalIds = Boolean(req.body?.allowAdditional)
              ? Array.from(new Set([...prevAdditionalIds, String(responseData.id)]))
              : prevAdditionalIds;
            await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(targetUserId)}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` },
              body: JSON.stringify({
                kyc_data: {
                  ...curKyc,
                  card_nicknames: nextNicknames,
                  additional_card_ids: nextAdditionalIds,
                }
              }),
            });
          }
        }
      } catch (e: any) {
        console.warn('[Rain Gateway] Error persisting card to Supabase:', e.message);
      }
    }

    if (action === 'get-transactions' && Array.isArray(responseData)) {
      for (const item of responseData) {
        const tx = item.spend || item;
        const txId = item.id || tx.id;
        if (txId && FAILED_RAIN_TX_STATUSES.has(String(tx.status || '').toLowerCase())) {
          reconcileTransactionRpc({
            action: 'REVERSAL',
            authId: txId,
            clearingId: `rev_${txId}`,
            finalAmount: 0,
            merchantName: tx.merchantName || 'Estabelecimento Visa'
          }).catch(() => {});
        }
      }
    }

    return res.status(response.status).json(responseData);

  } catch (error: any) {
    console.error('[Rain Gateway Error]:', error);
    return res.status(500).json({ error: 'Erro interno ao comunicar com a Rain API.', details: error.message });
  }
}
