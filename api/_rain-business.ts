import crypto from 'crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { authenticateRequest, requireAuth, requireAdmin } from './auth-middleware.js';
import { createJournalEntry } from './ledger-service.js';
import {
  deriveTronDepositAddress,
  checkTronUsdtDeposit,
  getTronBalance,
  sweepTronUsdtToTreasury,
} from './tron-service.js';

const RAIN_SBX_URL = (process.env.RAIN_VA_API_URL || 'https://api-dev.rain.xyz/v1')
  .replace(/\/issuing\/?$/i, '')
  .replace(/\/+$/, '');
const RAIN_SBX_KEY = process.env.RAIN_VA_API_KEY || process.env.RAIN_API_KEY || '';
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://elibcknfuogqbiljpofx.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
const BIZ_LEDGER_PREFIX = '[BIZ_LEDGER_JSON]';
const BIZ_ARCHIVE_PREFIX = '[BIZ_ARCHIVE_JSON]';
const BIZ_AU_CONSENT_PREFIX = '[BIZ_AU_CONSENT_JSON]';
const BASE_SEPOLIA_RUSD_MINT = '0x10b5Be494C2962A7B318aFB63f0Ee30b959D000b';

export function getCompanyTronWallet(companyId: string): { address: string; privateKeyHex: string } {
  return deriveTronDepositAddress(`biz:${String(companyId).trim()}`);
}

export interface BizLedgerRecord {
  id: string;
  timestamp: string;
  companyId: string;
  type: 'va_deposit' | 'offramp_withdraw' | 'admin_credit' | 'admin_debit' | 'card_spend' | 'tron_deposit';
  amountUsd: number;
  note: string;
  refId?: string;
  actor?: string;
}

export interface BizCompanyBalance {
  availableUsd: number;
  rawNetUsd: number;
  totalDepositsUsd: number;
  totalOutflowsUsd: number;
  entriesCount: number;
}

interface LinkedBusinessEntry {
  id: string;
  name: string;
  linkedAt: string;
}

interface SupabaseUserRow {
  id: string;
  email: string;
  kyc_status: string;
  kyc_data: Record<string, any>;
}

function getSupabaseHeaders() {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    'Content-Type': 'application/json',
  };
}

function ensureApprovedSuffix(value: string, fallback: string): string {
  const clean = String(value || '').trim() || fallback;
  return /approved/i.test(clean) ? clean : `${clean} Approved`;
}

function createRainSandboxSession() {
  const devPem = `-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA4LPy3Nlj7AiPUmCxQ2rG\nVb2PEr36xTz7Zqnoav9e6fWJzR+IPUpQqTerrrfQaNg6xAXhvNVuTbZfRHV0LDtX\ncpco43nhupBMPzWbjIP2C0QlOXxD1NT9p0vuRBPLnT8z3JHnL7fWqx0dx3v6BeFq\nhMo235xR68qLDDjFXIV0FOmI6x1SJS76MwwlAqRHsxSEWJix4WxuK4Z/RrqIuX5J\nO1yRInG4ENBtFbUmc3CO6fVVUpuuSCMwFmFrxQKFcOdWIc2pzN8NDhvlbGRXg2N9\nvX8g1OQt4F6WxX39C917niCksen2lqTWoaR6qoW3JxehivLsnWgfM3vWOrUTaH2L\nOQIDAQAB\n-----END PUBLIC KEY-----`;
  const secretKeyHex = crypto.randomUUID().replace(/-/g, '');
  const hbytes = Buffer.from(secretKeyHex, 'hex');
  const secretKeyBase64 = hbytes.toString('base64');
  const encryptedSessionId = crypto
    .publicEncrypt(
      {
        key: devPem,
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha512',
      },
      Buffer.from(secretKeyBase64, 'utf8')
    )
    .toString('base64');
  return { hbytes, encryptedSessionId };
}

function decryptRainSecret(encData: string, encIv: string, hbytes: Buffer): string {
  const iv = Buffer.from(encIv, 'base64');
  const ciphertext = Buffer.from(encData, 'base64');
  const tag = ciphertext.subarray(ciphertext.length - 16);
  const dataWithoutTag = ciphertext.subarray(0, ciphertext.length - 16);
  const decipher = crypto.createDecipheriv('aes-128-gcm', hbytes, iv);
  decipher.setAuthTag(tag);
  let dec = decipher.update(dataWithoutTag, undefined, 'utf8');
  dec += decipher.final('utf8');
  return dec;
}

async function ensureBusinessUserRow(userId: string, email: string): Promise<SupabaseUserRow> {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error('Supabase is not configured on the server.');
  }
  const cleanId = String(userId || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();

  // 1. Lookup by Privy DID first
  const byIdRes = await fetch(
    `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(cleanId)}&select=id,email,kyc_status,kyc_data&limit=1`,
    { headers: getSupabaseHeaders() }
  );
  if (byIdRes.ok) {
    const rows = await byIdRes.json();
    if (Array.isArray(rows) && rows.length > 0) {
      return {
        id: rows[0].id,
        email: rows[0].email || cleanEmail,
        kyc_status: rows[0].kyc_status || 'PENDING',
        kyc_data: (rows[0].kyc_data && typeof rows[0].kyc_data === 'object') ? rows[0].kyc_data : {},
      };
    }
  }

  // 2. Fallback lookup by email (if user already exists under another DID)
  if (cleanEmail && !cleanEmail.endsWith('@korepay.com')) {
    const byEmailRes = await fetch(
      `${SUPABASE_URL}/rest/v1/users?email=eq.${encodeURIComponent(cleanEmail)}&select=id,email,kyc_status,kyc_data&limit=1`,
      { headers: getSupabaseHeaders() }
    );
    if (byEmailRes.ok) {
      const rows = await byEmailRes.json();
      if (Array.isArray(rows) && rows.length > 0) {
        return {
          id: rows[0].id,
          email: rows[0].email || cleanEmail,
          kyc_status: rows[0].kyc_status || 'PENDING',
          kyc_data: (rows[0].kyc_data && typeof rows[0].kyc_data === 'object') ? rows[0].kyc_data : {},
        };
      }
    }
  }

  // 3. Create new users row automatically (does not require prior PF registration)
  const fallbackEmail = cleanEmail || `${cleanId.replace(/[^a-zA-Z0-9]/g, '')}@korepay.com`;
  const insertPayload = {
    id: cleanId,
    email: fallbackEmail,
    kyc_status: 'PENDING',
    kyc_data: {},
  };
  const insRes = await fetch(`${SUPABASE_URL}/rest/v1/users`, {
    method: 'POST',
    headers: {
      ...getSupabaseHeaders(),
      Prefer: 'resolution=merge-duplicates,return=representation',
    },
    body: JSON.stringify(insertPayload),
  });
  if (!insRes.ok) {
    const errText = await insRes.text().catch(() => '');
    throw new Error(`Failed to create user account in database: ${errText || insRes.status}`);
  }
  const inserted = await insRes.json().catch(() => []);
  const row = Array.isArray(inserted) && inserted[0] ? inserted[0] : insertPayload;
  return {
    id: row.id || cleanId,
    email: row.email || fallbackEmail,
    kyc_status: row.kyc_status || 'PENDING',
    kyc_data: (row.kyc_data && typeof row.kyc_data === 'object') ? row.kyc_data : {},
  };
}

async function linkCompanyToUser(
  userId: string,
  email: string,
  companyId: string,
  companyName: string
): Promise<{ primaryCompanyId: string; companies: LinkedBusinessEntry[] }> {
  const row = await ensureBusinessUserRow(userId, email);
  const existingList: LinkedBusinessEntry[] = Array.isArray(row.kyc_data?.business_companies)
    ? row.kyc_data.business_companies
        .filter((c: any) => c && typeof c.id === 'string' && c.id.trim())
        .map((c: any) => ({
          id: String(c.id).trim(),
          name: String(c.name || `Company ${String(c.id).slice(0, 6)}`),
          linkedAt: String(c.linkedAt || new Date().toISOString()),
        }))
    : [];

  const cleanCompanyId = String(companyId).trim();
  const prevEntry = existingList.find((c) => c.id === cleanCompanyId);
  const cleanName = String(companyName || prevEntry?.name || `Company ${cleanCompanyId.slice(0, 6)}`).trim();
  const nextEntry: LinkedBusinessEntry = {
    id: cleanCompanyId,
    name: cleanName,
    linkedAt: prevEntry?.linkedAt || new Date().toISOString(),
  };

  const companies = [nextEntry, ...existingList.filter((c) => c.id !== cleanCompanyId)];
  const nextKycData = {
    ...(row.kyc_data || {}),
    business_company_id: cleanCompanyId,
    business_companies: companies,
  };

  const patchRes = await fetch(
    `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(row.id)}`,
    {
      method: 'PATCH',
      headers: getSupabaseHeaders(),
      body: JSON.stringify({ kyc_data: nextKycData }),
    }
  );
  if (!patchRes.ok) {
    const errText = await patchRes.text().catch(() => '');
    throw new Error(`Failed to link Company ID: ${errText || patchRes.status}`);
  }

  return { primaryCompanyId: cleanCompanyId, companies };
}

async function fetchBizLedgerRecords(companyId?: string): Promise<BizLedgerRecord[]> {
  if (!SUPABASE_URL || !SUPABASE_KEY) return [];
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/journal_entries?description=like.${encodeURIComponent(BIZ_LEDGER_PREFIX + '*')}&select=id,timestamp,description,external_tx_id&order=timestamp.desc&limit=2000`,
    { headers: getSupabaseHeaders() }
  );
  if (!res.ok) return [];
  const rows = await res.json().catch(() => []);
  if (!Array.isArray(rows)) return [];

  const parsed: BizLedgerRecord[] = [];
  for (const r of rows) {
    const desc = String(r.description || '');
    if (!desc.startsWith(BIZ_LEDGER_PREFIX)) continue;
    try {
      const data = JSON.parse(desc.slice(BIZ_LEDGER_PREFIX.length));
      const cid = String(data?.companyId || '').trim();
      if (!cid) continue;
      if (companyId && cid !== companyId) continue;
      const amt = Number(data?.amountUsd ?? 0);
      if (!Number.isFinite(amt)) continue;
      parsed.push({
        id: String(r.id),
        timestamp: String(r.timestamp || new Date().toISOString()),
        companyId: cid,
        type: data.type || (amt >= 0 ? 'admin_credit' : 'admin_debit'),
        amountUsd: amt,
        note: String(data.note || ''),
        refId: data.refId ? String(data.refId) : (r.external_tx_id ? String(r.external_tx_id) : undefined),
        actor: data.actor ? String(data.actor) : undefined,
      });
    } catch {
      // ignore malformed JSON entry
    }
  }
  return parsed;
}

async function appendBizLedgerRecord(
  payload: Omit<BizLedgerRecord, 'id' | 'timestamp'>,
  externalRef?: string
): Promise<void> {
  await createJournalEntry(
    `${BIZ_LEDGER_PREFIX}${JSON.stringify(payload)}`,
    [{ accountId: 'treasury', book: 'treasury_cash', amount: 0 }],
    externalRef || `biz_${payload.companyId}_${Date.now()}`
  );
}

async function fetchArchivedBizCompanyIds(): Promise<Set<string>> {
  const archived = new Set<string>();
  if (!SUPABASE_URL || !SUPABASE_KEY) return archived;
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/journal_entries?description=like.${encodeURIComponent(BIZ_ARCHIVE_PREFIX + '*')}&select=description&order=timestamp.desc&limit=100`,
    { headers: getSupabaseHeaders() }
  ).catch(() => null);
  if (!res || !res.ok) return archived;
  const rows = await res.json().catch(() => []);
  if (!Array.isArray(rows)) return archived;
  for (const r of rows) {
    const desc = String(r?.description || '');
    if (!desc.startsWith(BIZ_ARCHIVE_PREFIX)) continue;
    try {
      const parsed = JSON.parse(desc.slice(BIZ_ARCHIVE_PREFIX.length));
      if (Array.isArray(parsed?.archivedIds)) {
        for (const id of parsed.archivedIds) {
          if (id) archived.add(String(id).trim());
        }
      }
    } catch {
      // ignore malformed archive marker
    }
  }
  return archived;
}

async function archiveBizCompanyIds(ids: string[], actor: string): Promise<string[]> {
  const existing = await fetchArchivedBizCompanyIds();
  for (const id of ids) {
    if (id && String(id).trim()) existing.add(String(id).trim());
  }
  const merged = Array.from(existing);
  if (merged.length > 0) {
    await createJournalEntry(
      `${BIZ_ARCHIVE_PREFIX}${JSON.stringify({
        archivedIds: merged,
        actor,
        resetAt: new Date().toISOString(),
      })}`,
      [{ accountId: 'treasury', book: 'treasury_cash', amount: 0 }],
      `biz_archive_${Date.now()}`
    );
  }
  return merged;
}

interface AuthorizedUserConsentRecord {
  companyId: string;
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  agreementVersion: string;
  agreementUrl: string;
  acceptedAt: string;
  ipAddress: string;
}

async function fetchAuthorizedUserConsents(userId?: string): Promise<AuthorizedUserConsentRecord[]> {
  if (!SUPABASE_URL || !SUPABASE_KEY) return [];
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/journal_entries?description=like.${encodeURIComponent(BIZ_AU_CONSENT_PREFIX + '*')}&select=id,timestamp,description&order=timestamp.desc&limit=500`,
    { headers: getSupabaseHeaders() }
  ).catch(() => null);
  if (!res || !res.ok) return [];
  const rows = await res.json().catch(() => []);
  if (!Array.isArray(rows)) return [];

  const parsed: AuthorizedUserConsentRecord[] = [];
  const cleanFilterUserId = String(userId || '').trim();
  for (const r of rows) {
    const desc = String(r?.description || '');
    if (!desc.startsWith(BIZ_AU_CONSENT_PREFIX)) continue;
    try {
      const data = JSON.parse(desc.slice(BIZ_AU_CONSENT_PREFIX.length));
      const uid = String(data?.userId || '').trim();
      if (!uid) continue;
      if (cleanFilterUserId && uid !== cleanFilterUserId) continue;
      parsed.push({
        companyId: String(data?.companyId || '').trim(),
        userId: uid,
        email: String(data?.email || '').trim(),
        firstName: String(data?.firstName || '').trim(),
        lastName: String(data?.lastName || '').trim(),
        agreementVersion: String(data?.agreementVersion || '2026-05-07'),
        agreementUrl: String(data?.agreementUrl || '/legal/authorized-user-agreement'),
        acceptedAt: String(data?.acceptedAt || r?.timestamp || new Date().toISOString()),
        ipAddress: String(data?.ipAddress || ''),
      });
    } catch {
      // ignore malformed consent entry
    }
  }
  return parsed;
}

export async function resetAllSandboxCompanies(actor: string) {
  const companiesRes = await rainFetch('/issuing/companies?limit=100');
  const rainCompanies = Array.isArray(companiesRes.data) ? companiesRes.data : [];
  const allRainIds = rainCompanies.map((c: any) => String(c?.id || '').trim()).filter(Boolean);
  const archivedIds = await archiveBizCompanyIds(allRainIds, actor);

  // Clear all [BIZ_LEDGER_JSON] entries so balances start at $0.00
  if (SUPABASE_URL && SUPABASE_KEY) {
    await fetch(
      `${SUPABASE_URL}/rest/v1/journal_entries?description=like.${encodeURIComponent(BIZ_LEDGER_PREFIX + '*')}`,
      {
        method: 'DELETE',
        headers: getSupabaseHeaders(),
      }
    );
  }

  // Unlink business_company_id and business_companies from all users without touching PF fields
  let clearedUsersCount = 0;
  if (SUPABASE_URL && SUPABASE_KEY) {
    const usersRes = await fetch(`${SUPABASE_URL}/rest/v1/users?select=id,kyc_data&limit=1000`, {
      headers: getSupabaseHeaders(),
    });
    if (usersRes.ok) {
      const rows = await usersRes.json().catch(() => []);
      for (const u of Array.isArray(rows) ? rows : []) {
        const kd = u?.kyc_data && typeof u.kyc_data === 'object' ? { ...u.kyc_data } : null;
        if (!kd) continue;
        const hadPrimary = Boolean(kd.business_company_id);
        const hadList = Array.isArray(kd.business_companies) && kd.business_companies.length > 0;
        if (!hadPrimary && !hadList) continue;
        delete kd.business_company_id;
        kd.business_companies = [];
        const patchRes = await fetch(
          `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(String(u.id))}`,
          {
            method: 'PATCH',
            headers: getSupabaseHeaders(),
            body: JSON.stringify({ kyc_data: kd }),
          }
        );
        if (patchRes.ok) clearedUsersCount += 1;
      }
    }
  }

  return {
    ok: true,
    archivedCount: archivedIds.length,
    archivedIds,
    clearedUsersCount,
    ledgerCleared: true,
  };
}

export async function scanBusinessTronDeposits() {
  if (!SUPABASE_URL || !SUPABASE_KEY) return [];
  const archivedIds = await fetchArchivedBizCompanyIds();
  const usersRes = await fetch(`${SUPABASE_URL}/rest/v1/users?select=id,email,kyc_data&limit=1000`, {
    headers: getSupabaseHeaders(),
  }).catch(() => null);
  if (!usersRes || !usersRes.ok) return [];

  const rows = await usersRes.json().catch(() => []);
  const companyIds = new Set<string>();
  for (const u of Array.isArray(rows) ? rows : []) {
    const kd = u?.kyc_data && typeof u.kyc_data === 'object' ? u.kyc_data : {};
    if (typeof kd.business_company_id === 'string' && kd.business_company_id.trim()) {
      const cid = kd.business_company_id.trim();
      if (!archivedIds.has(cid)) companyIds.add(cid);
    }
    if (Array.isArray(kd.business_companies)) {
      for (const bc of kd.business_companies) {
        if (bc?.id) {
          const cid = String(bc.id).trim();
          if (cid && !archivedIds.has(cid)) companyIds.add(cid);
        }
      }
    }
  }

  const targetIds = Array.from(companyIds).slice(0, 10);
  const results: Array<{ companyId: string; tronAddress: string; creditedAmount: number; sweepTxHash?: string }> = [];

  for (const cid of targetIds) {
    try {
      const wallet = getCompanyTronWallet(cid);
      const txs = await checkTronUsdtDeposit(wallet.address);
      if (txs.length > 0) {
        const existing = await fetchBizLedgerRecords(cid);
        const seenRefs = new Set(existing.map((r) => r.refId).filter(Boolean) as string[]);
        let creditedAmount = 0;
        for (const tx of txs) {
          if (tx.amount > 0.01 && !seenRefs.has(tx.txId)) {
            await appendBizLedgerRecord(
              {
                companyId: cid,
                type: 'tron_deposit',
                amountUsd: Number(tx.amount.toFixed(2)),
                note: 'USDT Deposit (TRON TRC-20)',
                refId: tx.txId,
                actor: 'cron-sweeper',
              },
              `biz_tron_${tx.txId}`
            );
            seenRefs.add(tx.txId);
            creditedAmount += tx.amount;
          }
        }
        let sweepTxHash = '';
        try {
          const onChainBal = await getTronBalance(wallet.address);
          if (onChainBal.usdt > 0.01) {
            const sweepRes = await sweepTronUsdtToTreasury({
              sourceAddress: wallet.address,
              sourcePrivateKeyHex: wallet.privateKeyHex,
            });
            if (sweepRes.success && sweepRes.txHash) {
              sweepTxHash = sweepRes.txHash;
            }
          }
        } catch (sweepErr: any) {
          console.warn(`[Sweeper Biz TRON] Falha ao varrer ${wallet.address}:`, sweepErr?.message);
        }
        if (creditedAmount > 0 || sweepTxHash) {
          results.push({
            companyId: cid,
            tronAddress: wallet.address,
            creditedAmount: Number(creditedAmount.toFixed(2)),
            sweepTxHash: sweepTxHash || undefined,
          });
        }
      }
      await new Promise((r) => setTimeout(r, 1100));
    } catch (err: any) {
      const msg = String(err?.message || '');
      console.warn(`[Sweeper Biz TRON] Erro em ${cid}:`, msg);
      if (msg.includes('429')) break;
    }
  }
  return results;
}

function computeCompanyBalance(
  companyId: string,
  ledgerRecords: BizLedgerRecord[],
  rainTxs: any[] = []
): BizCompanyBalance {
  const ownRecords = ledgerRecords.filter((r) => r.companyId === companyId);
  const existingRefs = new Set(ownRecords.map((r) => r.refId).filter(Boolean) as string[]);

  let rawNet = 0;
  let totalDepositsUsd = 0;
  let totalOutflowsUsd = 0;

  for (const rec of ownRecords) {
    rawNet += rec.amountUsd;
    if (rec.amountUsd >= 0) totalDepositsUsd += rec.amountUsd;
    else totalOutflowsUsd += Math.abs(rec.amountUsd);
  }

  for (const tx of rainTxs || []) {
    if (!tx || tx.type !== 'spend') continue;
    const st = String(tx.spend?.status || '').toLowerCase();
    if (st === 'declined' || st === 'reversed') continue;
    if (tx.id && existingRefs.has(String(tx.id))) continue;
    const spendAmt = Math.abs(Number(tx.spend?.amount ?? 0)) / 100;
    if (spendAmt > 0) {
      rawNet -= spendAmt;
      totalOutflowsUsd += spendAmt;
    }
  }

  const roundedNet = Number(rawNet.toFixed(2));
  return {
    availableUsd: Math.max(0, roundedNet),
    rawNetUsd: roundedNet,
    totalDepositsUsd: Number(totalDepositsUsd.toFixed(2)),
    totalOutflowsUsd: Number(totalOutflowsUsd.toFixed(2)),
    entriesCount: ownRecords.length,
  };
}

async function rainFetch(path: string, init?: RequestInit) {
  const res = await fetch(`${RAIN_SBX_URL}${path}`, {
    ...init,
    headers: {
      'Api-Key': RAIN_SBX_KEY,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Privy-Id-Token');
  if (req.method === 'OPTIONS') return res.status(200).end();

  if (!RAIN_SBX_KEY) {
    return res.status(500).json({ error: 'RAIN_VA_API_KEY is not configured.' });
  }

  const action = String(req.query.action || req.body?.action || '').trim();

  try {
    if (action === 'get-my-business') {
      const auth = await requireAuth(req, res);
      if (!auth) return;

      const [row, archivedIds] = await Promise.all([
        ensureBusinessUserRow(auth.userId, auth.email),
        fetchArchivedBizCompanyIds(),
      ]);
      const kd = row.kyc_data || {};
      const rawPrimary = typeof kd.business_company_id === 'string' ? kd.business_company_id.trim() : '';
      const primaryFromField = rawPrimary && !archivedIds.has(rawPrimary) ? rawPrimary : '';
      let companies: Array<LinkedBusinessEntry & { tronDepositAddress: string }> = Array.isArray(kd.business_companies)
        ? kd.business_companies
            .filter((c: any) => c && typeof c.id === 'string' && c.id.trim() && !archivedIds.has(c.id.trim()))
            .map((c: any) => {
              const cid = String(c.id).trim();
              return {
                id: cid,
                name: String(c.name || `Company ${cid.slice(0, 6)}`),
                linkedAt: String(c.linkedAt || new Date().toISOString()),
                tronDepositAddress: getCompanyTronWallet(cid).address,
              };
            })
        : [];

      if (primaryFromField && !companies.some((c) => c.id === primaryFromField)) {
        companies = [
          {
            id: primaryFromField,
            name: `Company ${primaryFromField.slice(0, 6)}`,
            linkedAt: new Date().toISOString(),
            tronDepositAddress: getCompanyTronWallet(primaryFromField).address,
          },
          ...companies,
        ];
      }

      const primaryCompanyId = primaryFromField || companies[0]?.id || '';
      let sandboxCompanies: Array<{ id: string; name: string; status: string; tronDepositAddress: string }> = [];

      if (auth.isAdmin) {
        const listRes = await rainFetch('/issuing/companies?limit=100');
        if (listRes.ok && Array.isArray(listRes.data)) {
          sandboxCompanies = listRes.data
            .filter((c: any) => c?.id && !archivedIds.has(String(c.id).trim()))
            .map((c: any) => {
              const cid = String(c.id).trim();
              return {
                id: cid,
                name: c.name || `Company ${cid.slice(0, 6)}`,
                status: c.applicationStatus || 'approved',
                tronDepositAddress: getCompanyTronWallet(cid).address,
              };
            });
        }
      }

      return res.status(200).json({
        userId: row.id,
        email: auth.email || row.email,
        isAdmin: auth.isAdmin,
        primaryCompanyId,
        companies,
        sandboxCompanies,
      });
    }

    if (action === 'link-my-company') {
      const auth = await requireAuth(req, res);
      if (!auth) return;

      const cleanCompanyId = String(req.body?.companyId || '').trim();
      if (!cleanCompanyId) {
        return res.status(400).json({ error: 'companyId is required.' });
      }
      const archivedIds = await fetchArchivedBizCompanyIds();
      if (archivedIds.has(cleanCompanyId)) {
        return res.status(404).json({ error: 'Company has been removed/archived from sandbox.' });
      }
      let cleanCompanyName = String(req.body?.companyName || '').trim();
      if (!cleanCompanyName) {
        const compRes = await rainFetch(`/issuing/companies/${encodeURIComponent(cleanCompanyId)}`);
        if (!compRes.ok) {
          return res.status(compRes.status).json(compRes.data || { error: 'Company not found on Rain.' });
        }
        cleanCompanyName = compRes.data?.name || `Company ${cleanCompanyId.slice(0, 6)}`;
      }

      const linked = await linkCompanyToUser(auth.userId, auth.email, cleanCompanyId, cleanCompanyName);
      return res.status(200).json({
        ok: true,
        ...linked,
        tronDepositAddress: getCompanyTronWallet(cleanCompanyId).address,
      });
    }

    if (action === 'get-collateral') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const [contractsRes, balancesRes] = await Promise.all([
        rainFetch('/issuing/tenants/contracts'),
        rainFetch('/issuing/balances'),
      ]);
      const contracts = Array.isArray(contractsRes.data) ? contractsRes.data : [];
      const baseSepoliaContract =
        contracts.find((c: { chainId?: number }) => Number(c.chainId) === 84532) || contracts[0] || null;
      return res.status(200).json({
        contracts,
        baseSepoliaContract,
        balances: balancesRes.data,
        rusdMintContract: BASE_SEPOLIA_RUSD_MINT,
      });
    }

    if (action === 'fund-collateral') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const { contractId, amount = 10000 } = req.body || {};
      if (!contractId) return res.status(400).json({ error: 'contractId é obrigatório.' });
      const amountCents = Math.round(Number(amount));
      if (!Number.isFinite(amountCents) || amountCents < 100) {
        return res.status(400).json({ error: 'Informe um valor mínimo de 100 centavos ($1.00).' });
      }
      const r = await rainFetch('/simulate/collateral/fund', {
        method: 'POST',
        body: JSON.stringify({ contractId, currency: 'rusd', amount: amountCents }),
      });
      return res.status(r.status).json(r.data);
    }

    if (action === 'admin-overview') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;

      const [contractsRes, balancesRes, companiesRes, allBizRecords, usersRes, archivedIds] = await Promise.all([
        rainFetch('/issuing/tenants/contracts'),
        rainFetch('/issuing/balances'),
        rainFetch('/issuing/companies?limit=100'),
        fetchBizLedgerRecords(),
        SUPABASE_URL && SUPABASE_KEY
          ? fetch(`${SUPABASE_URL}/rest/v1/users?select=id,email,kyc_data&limit=1000`, {
              headers: getSupabaseHeaders(),
            })
              .then((r) => (r.ok ? r.json() : []))
              .catch(() => [])
          : Promise.resolve([]),
        fetchArchivedBizCompanyIds(),
      ]);

      const contracts = Array.isArray(contractsRes.data) ? contractsRes.data : [];
      const baseSepoliaContract =
        contracts.find((c: { chainId?: number }) => Number(c.chainId) === 84532) || contracts[0] || null;
      const rainCompanies = (Array.isArray(companiesRes.data) ? companiesRes.data : []).filter(
        (c: any) => c?.id && !archivedIds.has(String(c.id).trim())
      );

      const ownerMap = new Map<string, Array<{ userId: string; email: string }>>();
      for (const u of Array.isArray(usersRes) ? usersRes : []) {
        const kd = (u?.kyc_data && typeof u.kyc_data === 'object') ? u.kyc_data : {};
        const linkedIds = new Set<string>();
        if (typeof kd.business_company_id === 'string' && kd.business_company_id.trim()) {
          const cid = kd.business_company_id.trim();
          if (!archivedIds.has(cid)) linkedIds.add(cid);
        }
        if (Array.isArray(kd.business_companies)) {
          for (const bc of kd.business_companies) {
            if (bc?.id) {
              const cid = String(bc.id).trim();
              if (!archivedIds.has(cid)) linkedIds.add(cid);
            }
          }
        }
        for (const cid of linkedIds) {
          const list = ownerMap.get(cid) || [];
          list.push({ userId: String(u.id), email: String(u.email || u.id) });
          ownerMap.set(cid, list);
        }
      }

      let totalCompanyLiabilityUsd = 0;
      const enrichedCompanies = rainCompanies.map((c: any) => {
        const cid = String(c.id);
        const bal = computeCompanyBalance(cid, allBizRecords);
        totalCompanyLiabilityUsd += bal.availableUsd;
        return {
          id: cid,
          name: c.name || `Empresa ${cid.slice(0, 6)}`,
          status: c.applicationStatus || 'approved',
          createdAt: c.createdAt || null,
          tronDepositAddress: getCompanyTronWallet(cid).address,
          companyBalance: bal,
          owners: ownerMap.get(cid) || [],
        };
      });

      return res.status(200).json({
        contracts,
        baseSepoliaContract,
        balances: balancesRes.data,
        rusdMintContract: BASE_SEPOLIA_RUSD_MINT,
        totalCompanyLiabilityUsd: Number(totalCompanyLiabilityUsd.toFixed(2)),
        companies: enrichedCompanies,
      });
    }

    if (action === 'admin-reset-sandbox-companies') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await resetAllSandboxCompanies(admin.email || admin.userId);
      return res.status(200).json(result);
    }

    if (action === 'admin-adjust-company-balance') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const { companyId, amountUsd, direction = 'credit', note = '' } = req.body || {};
      const cleanCompanyId = String(companyId || '').trim();
      const absAmount = Math.abs(Number(amountUsd || 0));
      if (!cleanCompanyId) return res.status(400).json({ error: 'companyId é obrigatório.' });
      if (!Number.isFinite(absAmount) || absAmount <= 0) {
        return res.status(400).json({ error: 'Informe um valor maior que zero.' });
      }
      const isDebit = direction === 'debit';
      const signedAmount = isDebit ? -absAmount : absAmount;

      await appendBizLedgerRecord(
        {
          companyId: cleanCompanyId,
          type: isDebit ? 'admin_debit' : 'admin_credit',
          amountUsd: Number(signedAmount.toFixed(2)),
          note: String(note || (isDebit ? 'Admin adjustment (debit)' : 'Business admin credit')).trim(),
          actor: admin.email || admin.userId,
        },
        `biz_adj_${cleanCompanyId}_${Date.now()}`
      );

      const updatedRecords = await fetchBizLedgerRecords(cleanCompanyId);
      const companyBalance = computeCompanyBalance(cleanCompanyId, updatedRecords);
      return res.status(200).json({ ok: true, companyId: cleanCompanyId, companyBalance });
    }

    if (action === 'create-company') {
      const b = req.body || {};
      const auth = await authenticateRequest(req);
      const rawTitle = String(b.name || b.companyName || 'KorePay Business Teste Approved').trim();
      const companyTitle = b.autoApproveSandbox === false ? rawTitle : ensureApprovedSuffix(rawTitle, 'KorePay Business Approved');
      const clientIp = String(req.headers['x-forwarded-for'] || '8.8.8.8').split(',')[0].trim();

      const rawLastName = String(b.lastName || 'TestApproved').trim();
      const safeLastName = b.autoApproveSandbox === false ? rawLastName : ensureApprovedSuffix(rawLastName, 'TestApproved');
      const fallbackEmail = String(b.email || auth?.email || `biz-${Date.now()}@korepay.com`).trim();

      const baseAddress = b.address || {
        line1: '123 Main St',
        city: 'New York',
        region: 'NY',
        postalCode: '10001',
        countryCode: 'US',
      };

      const initialUserPayload = b.initialUser
        ? {
            ...b.initialUser,
            lastName: b.autoApproveSandbox === false
              ? b.initialUser.lastName
              : ensureApprovedSuffix(b.initialUser.lastName, 'TestApproved'),
            ipAddress: b.initialUser.ipAddress || clientIp,
          }
        : {
            firstName: b.firstName || 'Lucas',
            lastName: safeLastName,
            email: fallbackEmail,
            phoneCountryCode: '1',
            phoneNumber: '4155550100',
            birthDate: '1990-01-01',
            address: baseAddress,
            nationalId: '123456789',
            countryOfIssue: 'US',
            ipAddress: clientIp,
          };

      const payload = {
        name: companyTitle,
        address: baseAddress,
        entity: b.entity
          ? { ...b.entity, name: b.entity.name ? (b.autoApproveSandbox === false ? b.entity.name : ensureApprovedSuffix(b.entity.name, companyTitle)) : companyTitle }
          : {
              name: companyTitle,
              type: 'llc',
              registrationNumber: `REG-${Date.now().toString().slice(-6)}`,
              taxId: `${Math.floor(10 + Math.random() * 89)}-${Math.floor(1000000 + Math.random() * 8999999)}`,
              countryOfIncorporation: 'US',
              website: 'https://korepay.us.com',
              description: 'Software and financial technology services',
            },
        initialUser: initialUserPayload,
        representatives: Array.isArray(b.representatives)
          ? b.representatives.map((rep: any) => ({
              ...rep,
              lastName: b.autoApproveSandbox === false ? rep.lastName : ensureApprovedSuffix(rep.lastName, 'TestApproved'),
            }))
          : [
              {
                firstName: initialUserPayload.firstName || 'Lucas',
                lastName: initialUserPayload.lastName || safeLastName,
                email: b.email || `rep-${Date.now()}@korepay.com`,
                phoneCountryCode: initialUserPayload.phoneCountryCode || '1',
                phoneNumber: initialUserPayload.phoneNumber || '4155550100',
                birthDate: initialUserPayload.birthDate || '1990-01-01',
                address: initialUserPayload.address || baseAddress,
                nationalId: initialUserPayload.nationalId || '123456789',
                countryOfIssue: initialUserPayload.countryOfIssue || 'US',
              },
            ],
        ultimateBeneficialOwners: Array.isArray(b.ultimateBeneficialOwners)
          ? b.ultimateBeneficialOwners.map((ubo: any) => ({
              ...ubo,
              lastName: b.autoApproveSandbox === false ? ubo.lastName : ensureApprovedSuffix(ubo.lastName, 'TestApproved'),
            }))
          : [
              {
                firstName: initialUserPayload.firstName || 'Lucas',
                lastName: initialUserPayload.lastName || safeLastName,
                email: b.email || `ubo-${Date.now()}@korepay.com`,
                phoneCountryCode: initialUserPayload.phoneCountryCode || '1',
                phoneNumber: initialUserPayload.phoneNumber || '4155550100',
                birthDate: initialUserPayload.birthDate || '1990-01-01',
                address: initialUserPayload.address || baseAddress,
                nationalId: initialUserPayload.nationalId || '123456789',
                countryOfIssue: initialUserPayload.countryOfIssue || 'US',
              },
            ],
      };

      const r = await rainFetch('/issuing/applications/company', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      let responseData = r.data;
      if (
        r.ok &&
        r.data?.id &&
        !r.data.applicationCompletionLink &&
        !r.data.applicationExternalVerificationLink &&
        b.autoApproveSandbox === false
      ) {
        try {
          const appStatusRes = await rainFetch(`/issuing/applications/company/${encodeURIComponent(String(r.data.id))}`);
          if (appStatusRes.ok && appStatusRes.data && typeof appStatusRes.data === 'object') {
            responseData = {
              ...r.data,
              applicationStatus: appStatusRes.data.applicationStatus ?? r.data.applicationStatus,
              applicationReason: appStatusRes.data.applicationReason ?? r.data.applicationReason,
              applicationCompletionLink:
                appStatusRes.data.applicationCompletionLink || r.data.applicationCompletionLink,
              applicationExternalVerificationLink:
                appStatusRes.data.applicationExternalVerificationLink || r.data.applicationExternalVerificationLink,
              ultimateBeneficialOwners:
                Array.isArray(appStatusRes.data.ultimateBeneficialOwners) &&
                appStatusRes.data.ultimateBeneficialOwners.length > 0
                  ? appStatusRes.data.ultimateBeneficialOwners
                  : r.data.ultimateBeneficialOwners,
            };
          }
        } catch (appFetchErr: any) {
          console.warn('[business-create-company] Application link fetch warning:', appFetchErr?.message);
        }
      }

      const tronDepositAddress =
        r.ok && responseData?.id ? getCompanyTronWallet(String(responseData.id)).address : undefined;

      if (r.ok && responseData?.id && auth?.userId) {
        try {
          await linkCompanyToUser(
            auth.userId,
            auth.email || fallbackEmail,
            responseData.id,
            responseData.name || companyTitle
          );
          return res.status(r.status).json({ ...responseData, tronDepositAddress, linkedToUser: true });
        } catch (linkErr: any) {
          console.error('[business-create-company] Link warning:', linkErr?.message);
          return res.status(r.status).json({
            ...responseData,
            tronDepositAddress,
            linkedToUser: false,
            linkError: linkErr?.message,
          });
        }
      }

      return res
        .status(r.status)
        .json(tronDepositAddress ? { ...responseData, tronDepositAddress } : responseData);
    }

    if (action === 'get-company-application') {
      const companyId = String(req.query.companyId || req.body?.companyId || '').trim();
      if (!companyId) return res.status(400).json({ error: 'companyId is required.' });
      const archivedIds = await fetchArchivedBizCompanyIds();
      if (archivedIds.has(companyId)) {
        return res.status(404).json({ error: 'Company has been removed/archived from sandbox.' });
      }
      const r = await rainFetch(`/issuing/applications/company/${encodeURIComponent(companyId)}`);
      return res.status(r.status).json(r.data);
    }

    if (action === 'list-companies') {
      const [r, archivedIds] = await Promise.all([
        rainFetch('/issuing/companies?limit=100'),
        fetchArchivedBizCompanyIds(),
      ]);
      if (r.ok && Array.isArray(r.data)) {
        const filtered = r.data
          .filter((c: any) => c?.id && !archivedIds.has(String(c.id).trim()))
          .map((c: any) => ({
            ...c,
            tronDepositAddress: getCompanyTronWallet(String(c.id)).address,
          }));
        return res.status(200).json(filtered);
      }
      return res.status(r.status).json(r.data);
    }

    if (action === 'get-company') {
      const companyId = String(req.query.companyId || req.body?.companyId || '').trim();
      if (!companyId) return res.status(400).json({ error: 'companyId is required.' });
      const archivedIds = await fetchArchivedBizCompanyIds();
      if (archivedIds.has(companyId)) {
        return res.status(404).json({ error: 'Company has been removed/archived from sandbox.' });
      }
      const [compRes, routesRes, usersRes, cardsRes, txsRes, ledgerRecords] = await Promise.all([
        rainFetch(`/issuing/companies/${encodeURIComponent(companyId)}`),
        rainFetch(`/payment-routes?companyId=${encodeURIComponent(companyId)}`),
        rainFetch(`/issuing/users?companyId=${encodeURIComponent(companyId)}`),
        rainFetch(`/issuing/cards?companyId=${encodeURIComponent(companyId)}`),
        rainFetch(`/issuing/transactions?companyId=${encodeURIComponent(companyId)}&limit=30`),
        fetchBizLedgerRecords(companyId),
      ]);
      if (!compRes.ok) return res.status(compRes.status).json(compRes.data);
      const routes = Array.isArray(routesRes.data?.paymentRoutes)
        ? routesRes.data.paymentRoutes
        : (Array.isArray(routesRes.data) ? routesRes.data : []);
      const depositAddresses = routes
        .map((rt: { depositAddress?: unknown; depositAddresses?: unknown[] }) =>
          rt.depositAddress ? rt.depositAddress : rt.depositAddresses?.[0]
        )
        .filter(Boolean);
      const users = Array.isArray(usersRes.data) ? usersRes.data : [];
      const cards = Array.isArray(cardsRes.data) ? cardsRes.data : [];
      const transactions = Array.isArray(txsRes.data) ? txsRes.data : [];
      const companyBalance = computeCompanyBalance(companyId, ledgerRecords, transactions);
      return res.status(200).json({
        ...compRes.data,
        status: compRes.data.applicationStatus || 'approved',
        tronDepositAddress: getCompanyTronWallet(companyId).address,
        paymentRoutes: routes,
        depositAddresses,
        users,
        cards,
        transactions,
        companyBalance,
        ledgerEntries: ledgerRecords,
      });
    }

    if (action === 'add-company-user') {
      const { companyId, firstName = 'Auth', lastName = 'UserApproved', email } = req.body || {};
      if (!companyId) return res.status(400).json({ error: 'companyId is required.' });
      const safeLast = ensureApprovedSuffix(lastName, 'UserApproved');
      const r = await rainFetch(`/issuing/companies/${encodeURIComponent(companyId)}/users`, {
        method: 'POST',
        body: JSON.stringify({
          firstName,
          lastName: safeLast,
          email: email || `au-${Date.now()}@korepay.com`,
          phoneCountryCode: '1',
          phoneNumber: '4155550101',
          birthDate: '1992-05-10',
          address: {
            line1: '123 Main St',
            city: 'New York',
            region: 'NY',
            postalCode: '10001',
            countryCode: 'US',
          },
          nationalId: '987654321',
          countryOfIssue: 'US',
        }),
      });
      return res.status(r.status).json(r.data);
    }

    if (action === 'create-company-va') {
      const { companyId, destinationAddress = '0x1234567890abcdef1234567890abcdef12345678' } = req.body || {};
      if (!companyId) return res.status(400).json({ error: 'companyId is required.' });
      const r = await rainFetch('/payment-routes', {
        method: 'POST',
        body: JSON.stringify({
          companyId,
          source: { currency: 'usd', rail: 'ach' },
          destination: {
            currency: 'usdc',
            rail: 'base',
            address: { type: 'onchain', address: destinationAddress },
          },
        }),
      });
      return res.status(r.status).json(r.data);
    }

    if (action === 'list-payment-accounts') {
      const companyId = String(req.query.companyId || req.body?.companyId || '').trim();
      if (!companyId) return res.status(400).json({ error: 'companyId is required.' });
      const r = await rainFetch(`/payment-accounts?companyId=${encodeURIComponent(companyId)}`);
      if (!r.ok) return res.status(r.status).json(r.data);
      const list = Array.isArray(r.data) ? r.data : (Array.isArray(r.data?.paymentAccounts) ? r.data.paymentAccounts : []);
      return res.status(200).json({ paymentAccounts: list });
    }

    if (action === 'create-payment-account') {
      const {
        companyId,
        nickname = 'US Bank Account',
        rail = 'ach',
        bankAccountType = 'checking',
        beneficiaryType = 'business',
        beneficiaryBusinessName,
        beneficiaryFirstName,
        beneficiaryLastName,
        accountNumber,
        routingNumber,
        beneficiaryAddress,
        thirdParty = false,
      } = req.body || {};
      if (!companyId) return res.status(400).json({ error: 'companyId is required.' });
      if (!accountNumber || !routingNumber) {
        return res.status(400).json({ error: 'accountNumber and routingNumber (9 digits) are required.' });
      }

      const addr = beneficiaryAddress || {
        addressLine1: '1209 Orange Street',
        city: 'Wilmington',
        region: 'DE',
        postalCode: '19801',
        countryCode: 'US',
      };

      const externalFiatAccount: Record<string, unknown> = {
        currency: 'usd',
        rail: rail === 'wire' ? 'wire' : 'ach',
        thirdParty: Boolean(thirdParty),
        beneficiaryType: beneficiaryType === 'individual' ? 'individual' : 'business',
        beneficiaryAddress: {
          addressLine1: addr.addressLine1 || addr.line1 || '1209 Orange Street',
          city: addr.city || 'Wilmington',
          region: addr.region || 'DE',
          postalCode: addr.postalCode || '19801',
          countryCode: addr.countryCode || 'US',
        },
        accountNumber: String(accountNumber).replace(/\D/g, ''),
        routingNumber: String(routingNumber).replace(/\D/g, ''),
        bankAccountType: bankAccountType === 'savings' ? 'savings' : 'checking',
      };

      if (externalFiatAccount.beneficiaryType === 'individual') {
        externalFiatAccount.beneficiaryFirstName = String(beneficiaryFirstName || 'Lucas').trim();
        externalFiatAccount.beneficiaryLastName = String(beneficiaryLastName || 'Simoes').trim();
      } else {
        externalFiatAccount.beneficiaryBusinessName = String(beneficiaryBusinessName || 'KorePay Business LLC').trim();
      }

      const r = await rainFetch('/payment-accounts', {
        method: 'POST',
        body: JSON.stringify({
          companyId,
          type: 'externalFiatAccount',
          nickname: String(nickname).slice(0, 64),
          externalFiatAccount,
        }),
      });
      return res.status(r.status).json(r.data);
    }

    if (action === 'create-offramp-route') {
      const {
        companyId,
        paymentAccountId,
        rail = 'ach',
        refundAddress = '0x1234567890abcdef1234567890abcdef12345678',
      } = req.body || {};
      if (!companyId || !paymentAccountId) {
        return res.status(400).json({ error: 'companyId and paymentAccountId are required.' });
      }
      if (!/^0x[a-fA-F0-9]{40}$/.test(String(refundAddress || '').trim())) {
        return res.status(400).json({ error: 'refundAddress must be a valid EVM address (0x...).' });
      }
      const r = await rainFetch('/payment-routes', {
        method: 'POST',
        body: JSON.stringify({
          companyId,
          source: { currency: 'usdc', rail: 'base' },
          destination: {
            currency: 'usd',
            rail: rail === 'wire' ? 'wire' : 'ach',
            address: { type: 'paymentAccount', id: paymentAccountId },
          },
          refundAddress: String(refundAddress).trim(),
        }),
      });
      return res.status(r.status).json(r.data);
    }

    if (action === 'create-company-card') {
      const {
        companyId,
        userId,
        displayName = 'KorePay Corporate',
        limitAmount = 50000,
      } = req.body || {};
      let targetUserId = String(userId || '').trim();
      if (!targetUserId) {
        if (!companyId) {
          return res.status(400).json({ error: 'userId or companyId is required.' });
        }
        const uRes = await rainFetch(`/issuing/users?companyId=${encodeURIComponent(companyId)}&limit=10`);
        const list = Array.isArray(uRes.data) ? uRes.data : [];
        const approved = list.find(
          (u: { applicationStatus?: string }) =>
            String(u.applicationStatus || '').toLowerCase() === 'approved'
        );
        targetUserId = (approved || list[0])?.id || '';
      }
      if (!targetUserId) {
        return res.status(404).json({ error: 'No approved user found in this company.' });
      }
      const r = await rainFetch(`/issuing/users/${encodeURIComponent(targetUserId)}/cards`, {
        method: 'POST',
        body: JSON.stringify({
          type: 'virtual',
          status: 'active',
          limit: { amount: Number(limitAmount), frequency: 'per30DayPeriod' },
          configuration: { displayName },
        }),
      });
      return res.status(r.status).json(r.data);
    }

    if (action === 'get-card-secrets') {
      const cardId = String(req.query.cardId || req.body?.cardId || '').trim();
      if (!cardId) return res.status(400).json({ error: 'cardId is required.' });

      const { hbytes, encryptedSessionId } = createRainSandboxSession();
      const secretsRes = await fetch(`${RAIN_SBX_URL}/issuing/cards/${encodeURIComponent(cardId)}/secrets`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Api-Key': RAIN_SBX_KEY.trim(),
          'X-API-KEY': RAIN_SBX_KEY.trim(),
          Authorization: `Bearer ${RAIN_SBX_KEY.trim()}`,
          SessionId: encryptedSessionId,
          sessionid: encryptedSessionId,
        },
      });
      const secretsData = await secretsRes.json().catch(() => ({}));
      if (!secretsRes.ok) {
        return res.status(secretsRes.status).json({
          error: secretsData?.message || 'Error fetching card secrets on Rain Sandbox',
          details: secretsData,
        });
      }

      if (!secretsData?.encryptedPan?.data || !secretsData?.encryptedCvc?.data) {
        return res.status(502).json({ error: 'Incomplete secrets response from Rain.' });
      }

      const pan = decryptRainSecret(secretsData.encryptedPan.data, secretsData.encryptedPan.iv, hbytes);
      const cvc = decryptRainSecret(secretsData.encryptedCvc.data, secretsData.encryptedCvc.iv, hbytes);
      return res.status(200).json({ success: true, pan, cvc });
    }

    if (action === 'update-card') {
      const { cardId, status, limitAmount } = req.body || {};
      const cleanCardId = String(cardId || '').trim();
      if (!cleanCardId) return res.status(400).json({ error: 'cardId is required.' });
      const patchBody: Record<string, unknown> = {};
      if (status === 'active' || status === 'locked') {
        patchBody.status = status;
      }
      if (limitAmount !== undefined && Number(limitAmount) > 0) {
        patchBody.limit = { amount: Number(limitAmount), frequency: 'per30DayPeriod' };
      }
      if (Object.keys(patchBody).length === 0) {
        return res.status(400).json({ error: 'Provide status (active/locked) or limitAmount > 0.' });
      }
      const r = await rainFetch(`/issuing/cards/${encodeURIComponent(cleanCardId)}`, {
        method: 'PATCH',
        body: JSON.stringify(patchBody),
      });
      return res.status(r.status).json(r.data);
    }

    if (action === 'simulate-va-deposit') {
      const { paymentRouteId, companyId, direction = 'onramp', amount = '100', memo } = req.body || {};
      const cleanRouteId = String(paymentRouteId || '').trim();
      if (!cleanRouteId) return res.status(400).json({ error: 'paymentRouteId is required.' });
      const r = await rainFetch('/simulate/payment-routes', {
        method: 'POST',
        body: JSON.stringify({
          paymentRouteId: cleanRouteId,
          amount: String(amount),
          ...(memo ? { memo: String(memo) } : {}),
        }),
      });
      const cleanCompanyId = String(companyId || '').trim();
      const numAmt = Number(amount);
      if (r.ok && cleanCompanyId && Number.isFinite(numAmt) && numAmt >= 2) {
        const isOfframp = direction === 'offramp';
        try {
          await appendBizLedgerRecord(
            {
              companyId: cleanCompanyId,
              type: isOfframp ? 'offramp_withdraw' : 'va_deposit',
              amountUsd: isOfframp ? -Math.abs(numAmt) : Math.abs(numAmt),
              note: memo
                ? String(memo)
                : isOfframp
                  ? 'USD Withdrawal (ACH / Wire Offramp)'
                  : 'USD Deposit via Virtual Account',
              refId: `sim_${cleanRouteId}_${Date.now()}`,
            },
            `biz_sim_${cleanCompanyId}_${Date.now()}`
          );
        } catch (ledErr: any) {
          console.error('[simulate-va-deposit] Biz ledger warning:', ledErr?.message);
        }
      }
      return res.status(r.status).json(r.data);
    }

    if (action === 'check-tron-deposit') {
      const auth = await requireAuth(req, res);
      if (!auth) return;

      const companyId = String(req.body?.companyId || req.query.companyId || '').trim();
      if (!companyId) return res.status(400).json({ error: 'companyId is required.' });

      const archivedIds = await fetchArchivedBizCompanyIds();
      if (archivedIds.has(companyId)) {
        return res.status(404).json({ error: 'Company has been removed/archived from sandbox.' });
      }

      const { address, privateKeyHex } = getCompanyTronWallet(companyId);
      const txs = await checkTronUsdtDeposit(address);
      const existing = await fetchBizLedgerRecords(companyId);
      const seenRefs = new Set(existing.map((r) => r.refId).filter(Boolean) as string[]);

      let newDepositsCount = 0;
      let creditedAmount = 0;
      for (const tx of txs) {
        if (tx.amount > 0.01 && !seenRefs.has(tx.txId)) {
          await appendBizLedgerRecord(
            {
              companyId,
              type: 'tron_deposit',
              amountUsd: Number(tx.amount.toFixed(2)),
              note: 'USDT Deposit (TRON TRC-20)',
              refId: tx.txId,
              actor: auth.email || auth.userId,
            },
            `biz_tron_${tx.txId}`
          );
          seenRefs.add(tx.txId);
          newDepositsCount += 1;
          creditedAmount += tx.amount;
        }
      }

      let sweepTxHash = '';
      if (txs.length > 0) {
        try {
          const onChainBal = await getTronBalance(address);
          if (onChainBal.usdt > 0.01) {
            const sweepRes = await sweepTronUsdtToTreasury({
              sourceAddress: address,
              sourcePrivateKeyHex: privateKeyHex,
            });
            if (sweepRes.success && sweepRes.txHash) {
              sweepTxHash = sweepRes.txHash;
            }
          }
        } catch (sweepErr: any) {
          console.warn(`[check-tron-deposit] Sweep warning (${address}):`, sweepErr?.message);
        }
      }

      const updatedRecords = await fetchBizLedgerRecords(companyId);
      const companyBalance = computeCompanyBalance(companyId, updatedRecords);

      return res.status(200).json({
        ok: true,
        companyId,
        tronAddress: address,
        foundTxs: txs.length,
        newDepositsCount,
        creditedAmount: Number(creditedAmount.toFixed(2)),
        sweepTxHash: sweepTxHash || undefined,
        companyBalance,
      });
    }

    if (action === 'get-authorized-user') {
      const companyId = String(req.query.companyId || req.body?.companyId || '').trim();
      const userId = String(req.query.userId || req.body?.userId || '').trim();
      const email = String(req.query.email || req.body?.email || '').trim().toLowerCase();
      const listCompanies = String(req.query.listCompanies || req.body?.listCompanies || '').trim() === '1';
      const autoSelect = String(req.query.autoSelect || req.body?.autoSelect || '').trim() === '1';
      const archivedIds = await fetchArchivedBizCompanyIds();

      const loadUserScope = async (targetCompanyId: string, targetUserId: string) => {
        if (archivedIds.has(targetCompanyId)) {
          return { status: 404, body: { error: 'Company has been removed/archived from sandbox.' } };
        }
        const [compRes, usersRes, cardsRes, txsRes, consents] = await Promise.all([
          rainFetch(`/issuing/companies/${encodeURIComponent(targetCompanyId)}`),
          rainFetch(`/issuing/users?companyId=${encodeURIComponent(targetCompanyId)}&limit=100`),
          rainFetch(`/issuing/cards?companyId=${encodeURIComponent(targetCompanyId)}&limit=100`),
          rainFetch(`/issuing/transactions?companyId=${encodeURIComponent(targetCompanyId)}&limit=50`),
          fetchAuthorizedUserConsents(targetUserId),
        ]);
        if (!compRes.ok) {
          return { status: compRes.status, body: compRes.data || { error: 'Company not found on Rain.' } };
        }
        const usersList = Array.isArray(usersRes.data) ? usersRes.data : [];
        const matchedUser = usersList.find((u: any) => String(u?.id || '').trim() === targetUserId);
        if (!matchedUser) {
          return { status: 404, body: { error: 'Authorized User not found in this company.' } };
        }
        const allCards = Array.isArray(cardsRes.data) ? cardsRes.data : [];
        const userCards = allCards.filter((c: any) => String(c?.userId || '').trim() === targetUserId);
        const userCardIds = new Set(userCards.map((c: any) => String(c?.id || '').trim()).filter(Boolean));
        const allTxs = Array.isArray(txsRes.data) ? txsRes.data : [];
        const userTransactions = allTxs.filter((tx: any) => {
          const cid = String(tx?.spend?.cardId || tx?.cardId || '').trim();
          const uid = String(tx?.spend?.userId || tx?.userId || '').trim();
          return (cid && userCardIds.has(cid)) || uid === targetUserId;
        });

        const matchedConsent =
          consents.find((c) => c.userId === targetUserId && (!c.companyId || c.companyId === targetCompanyId)) ||
          null;

        const compAddr = compRes.data?.address || null;
        return {
          status: 200,
          body: {
            company: {
              id: compRes.data.id,
              name: compRes.data.name,
              status: compRes.data.applicationStatus || 'approved',
              address: compAddr,
            },
            user: matchedUser,
            cards: userCards,
            transactions: userTransactions,
            consent: matchedConsent,
          },
        };
      };

      if (companyId && userId) {
        const result = await loadUserScope(companyId, userId);
        return res.status(result.status).json(result.body);
      }

      if (email) {
        const listRes = await rainFetch('/issuing/companies?limit=100');
        const rawCompanies = Array.isArray(listRes.data) ? listRes.data : [];
        const activeCompanies = rawCompanies.filter(
          (c: any) =>
            c?.id &&
            !archivedIds.has(String(c.id).trim()) &&
            String(c.applicationStatus || 'approved').toLowerCase() === 'approved'
        );

        let targetCompanyId = companyId;
        let foundUserId = '';
        const candidates = targetCompanyId
          ? [{ id: targetCompanyId }]
          : activeCompanies.slice(0, 20);

        for (const comp of candidates) {
          const cid = String(comp.id).trim();
          const uRes = await rainFetch(`/issuing/users?companyId=${encodeURIComponent(cid)}&limit=100`);
          const uList = Array.isArray(uRes.data) ? uRes.data : [];
          const hit = uList.find((u: any) => String(u?.email || '').trim().toLowerCase() === email);
          if (hit?.id) {
            targetCompanyId = cid;
            foundUserId = String(hit.id).trim();
            break;
          }
        }

        if (!targetCompanyId || !foundUserId) {
          return res.status(404).json({ error: 'No Authorized User found for this email in any approved company.' });
        }

        const result = await loadUserScope(targetCompanyId, foundUserId);
        return res.status(result.status).json(result.body);
      }

      if (autoSelect) {
        const [listRes, allConsents] = await Promise.all([
          rainFetch('/issuing/companies?limit=100'),
          fetchAuthorizedUserConsents(),
        ]);
        const rawCompanies = Array.isArray(listRes.data) ? listRes.data : [];
        const approvedCompanies = rawCompanies
          .filter(
            (c: any) =>
              c?.id &&
              !archivedIds.has(String(c.id).trim()) &&
              String(c.applicationStatus || 'approved').toLowerCase() === 'approved'
          )
          .slice(0, 10);

        const consentedIds = new Set(allConsents.map((c) => c.userId));
        const availableCompanies = await Promise.all(
          approvedCompanies.map(async (c: any) => {
            const cid = String(c.id).trim();
            const uRes = await rainFetch(`/issuing/users?companyId=${encodeURIComponent(cid)}&limit=50`);
            const users = Array.isArray(uRes.data) ? uRes.data : [];
            return {
              id: cid,
              name: c.name || `Company ${cid.slice(0, 6)}`,
              status: c.applicationStatus || 'approved',
              users: users.map((u: any) => ({
                id: String(u.id),
                firstName: String(u.firstName || ''),
                lastName: String(u.lastName || ''),
                email: String(u.email || ''),
                applicationStatus: String(u.applicationStatus || 'approved'),
                hasConsent: consentedIds.has(String(u.id)),
              })),
            };
          })
        );

        let pickCompanyId = '';
        let pickUserId = '';
        for (const comp of availableCompanies) {
          const unaccepted = comp.users.find((u: any) => !u.hasConsent);
          if (unaccepted) {
            pickCompanyId = comp.id;
            pickUserId = unaccepted.id;
            break;
          }
        }
        if (!pickUserId) {
          const firstWithUser = availableCompanies.find((comp) => comp.users.length > 0);
          if (firstWithUser) {
            pickCompanyId = firstWithUser.id;
            pickUserId = firstWithUser.users[0].id;
          }
        }

        if (!pickCompanyId || !pickUserId) {
          return res.status(200).json({
            company: null,
            user: null,
            cards: [],
            transactions: [],
            consent: null,
            availableCompanies,
          });
        }

        const result = await loadUserScope(pickCompanyId, pickUserId);
        return res.status(result.status).json({
          ...result.body,
          availableCompanies,
        });
      }

      if (listCompanies) {
        const listRes = await rainFetch('/issuing/companies?limit=100');
        const rawCompanies = Array.isArray(listRes.data) ? listRes.data : [];
        const approvedCompanies = rawCompanies
          .filter(
            (c: any) =>
              c?.id &&
              !archivedIds.has(String(c.id).trim()) &&
              String(c.applicationStatus || 'approved').toLowerCase() === 'approved'
          )
          .slice(0, 15);

        const enriched = await Promise.all(
          approvedCompanies.map(async (c: any) => {
            const cid = String(c.id).trim();
            const uRes = await rainFetch(`/issuing/users?companyId=${encodeURIComponent(cid)}&limit=50`);
            const users = Array.isArray(uRes.data) ? uRes.data : [];
            return {
              id: cid,
              name: c.name || `Company ${cid.slice(0, 6)}`,
              status: c.applicationStatus || 'approved',
              users: users.map((u: any) => ({
                id: String(u.id),
                firstName: String(u.firstName || ''),
                lastName: String(u.lastName || ''),
                email: String(u.email || ''),
                applicationStatus: String(u.applicationStatus || 'approved'),
              })),
            };
          })
        );

        return res.status(200).json({ companies: enriched });
      }

      return res.status(400).json({ error: 'Provide companyId & userId, email, or listCompanies=1.' });
    }

    if (action === 'accept-authorized-user') {
      const {
        companyId,
        userId,
        accepted,
        agreementUrl = '/legal/authorized-user-agreement',
        displayName,
        limitAmount = 50000,
        issueCard = true,
      } = req.body || {};

      const cleanCompanyId = String(companyId || '').trim();
      const cleanUserId = String(userId || '').trim();
      if (!cleanCompanyId || !cleanUserId) {
        return res.status(400).json({ error: 'companyId and userId are required.' });
      }
      if (accepted !== true) {
        return res.status(400).json({ error: 'You must accept the Authorized User Agreement before receiving a card.' });
      }

      const archivedIds = await fetchArchivedBizCompanyIds();
      if (archivedIds.has(cleanCompanyId)) {
        return res.status(404).json({ error: 'Company has been removed/archived from sandbox.' });
      }

      const [compRes, usersRes, cardsRes] = await Promise.all([
        rainFetch(`/issuing/companies/${encodeURIComponent(cleanCompanyId)}`),
        rainFetch(`/issuing/users?companyId=${encodeURIComponent(cleanCompanyId)}&limit=100`),
        rainFetch(`/issuing/cards?companyId=${encodeURIComponent(cleanCompanyId)}&limit=100`),
      ]);
      if (!compRes.ok) {
        return res.status(compRes.status).json(compRes.data || { error: 'Company not found on Rain.' });
      }
      const usersList = Array.isArray(usersRes.data) ? usersRes.data : [];
      const targetUser = usersList.find((u: any) => String(u?.id || '').trim() === cleanUserId);
      if (!targetUser) {
        return res.status(404).json({ error: 'Authorized User not found in this company.' });
      }

      const clientIp = String(req.headers['x-forwarded-for'] || '8.8.8.8').split(',')[0].trim();
      const consentRecord: AuthorizedUserConsentRecord = {
        companyId: cleanCompanyId,
        userId: cleanUserId,
        email: String(targetUser.email || '').trim(),
        firstName: String(targetUser.firstName || '').trim(),
        lastName: String(targetUser.lastName || '').trim(),
        agreementVersion: '2026-05-07',
        agreementUrl: String(agreementUrl || '/legal/authorized-user-agreement'),
        acceptedAt: new Date().toISOString(),
        ipAddress: clientIp,
      };

      await createJournalEntry(
        `${BIZ_AU_CONSENT_PREFIX}${JSON.stringify(consentRecord)}`,
        [{ accountId: 'treasury', book: 'treasury_cash', amount: 0 }],
        `biz_au_consent_${cleanUserId}_${Date.now()}`
      );

      const existingCards = (Array.isArray(cardsRes.data) ? cardsRes.data : []).filter(
        (c: any) => String(c?.userId || '').trim() === cleanUserId
      );
      if (issueCard === false) {
        return res.status(200).json({
          ok: true,
          consent: consentRecord,
          card: existingCards[0] || null,
          alreadyHadCard: existingCards.length > 0,
        });
      }
      if (existingCards.length > 0) {
        return res.status(200).json({
          ok: true,
          consent: consentRecord,
          card: existingCards[0],
          alreadyHadCard: true,
        });
      }

      const cleanDisplayName =
        String(displayName || '').trim() ||
        `${String(targetUser.firstName || 'Corporate').trim()} Card`.trim();
      const safeLimit = Math.max(100, Math.round(Number(limitAmount || 50000)));
      const cardRes = await rainFetch(`/issuing/users/${encodeURIComponent(cleanUserId)}/cards`, {
        method: 'POST',
        body: JSON.stringify({
          type: 'virtual',
          status: 'active',
          limit: { amount: safeLimit, frequency: 'per30DayPeriod' },
          configuration: { displayName: cleanDisplayName },
        }),
      });
      if (!cardRes.ok) {
        return res.status(cardRes.status).json(cardRes.data || { error: 'Failed to issue card on Rain.' });
      }

      return res.status(200).json({
        ok: true,
        consent: consentRecord,
        card: cardRes.data,
        alreadyHadCard: false,
      });
    }

    return res.status(400).json({ error: 'Invalid action.' });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Internal server error.' });
  }
}
