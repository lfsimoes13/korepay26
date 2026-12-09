import crypto from 'crypto';
import { createJournalEntry, isSupabaseConfigured } from './ledger-service.js';

export interface InviteCodeRecord {
  id: string;
  code: string;
  legacyCodes?: string[];
  ownerUserId?: string;
  ownerLabel: string;
  maxUses: number | null; // null = ilimitado
  active: boolean;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface InviteRedemptionRecord {
  id: string;
  code: string;
  legacyCode?: string;
  inviteId: string;
  ownerUserId?: string;
  ownerLabel: string;
  telegramId: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  redeemedAt: string;
}

export interface PartnerRecord {
  id: string;
  userId: string;
  ownerLabel: string;
  slug: string; // ex: "lucas" -> /partner/lucas
  authorizedEmail?: string; // e-mail alternativo autorizado a logar no portal partner.*
  commissionRate?: number; // % informativa (ex: 10)
  active: boolean;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface InviteRegistryState {
  codes: InviteCodeRecord[];
  redemptions: InviteRedemptionRecord[];
  partners?: PartnerRecord[];
  updatedAt?: string;
  updatedBy?: string;
}

export function normalizePartnerSlug(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

const REGISTRY_PREFIX = '[INVITES_REGISTRY_JSON]';

let cache: { value: InviteRegistryState; fetchedAt: number } | null = null;
const CACHE_TTL_MS = 10_000;

export function normalizeInviteCode(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

const ALPHA_NUM_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function isShortAlphanumericCode(raw: string): boolean {
  return /^[A-Z0-9]{8}$/.test(normalizeInviteCode(raw));
}

export function generateAlphaNum8Code(seed: string, attempt = 0): string {
  const digest = crypto
    .createHash('sha256')
    .update(`${seed}:kore_invite_v2:${attempt}`)
    .digest();
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += ALPHA_NUM_CHARS[digest[i] % ALPHA_NUM_CHARS.length];
  }
  return out;
}

export function buildLegacyDefaultUserCode(u: { id?: string; username?: string; full_name?: string; email?: string }): string {
  const raw =
    (u.username || '').replace(/^@/, '') ||
    (u.full_name || '').split(/\s+/)[0] ||
    (u.email && !u.email.endsWith('@korepay.com') ? u.email.split('@')[0] : '') ||
    String(u.id || '').slice(-6);
  const clean = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);
  return `KORE-${clean || 'VIP'}`;
}

export function buildDefaultUserCode(
  u: { id?: string; username?: string; full_name?: string; email?: string },
  attempt = 0
): string {
  const seed = String(u.id || u.username || u.email || u.full_name || 'korepay_vip');
  return generateAlphaNum8Code(seed, attempt);
}

export function resolveInviteCodeMatch<T extends InviteCodeRecord>(
  codes: T[],
  normalizedCode: string
): T | undefined {
  const direct = codes.find((c) => normalizeInviteCode(c.code) === normalizedCode);
  if (direct) return direct;
  return codes.find((c) =>
    Array.isArray(c.legacyCodes) &&
    c.legacyCodes.some((lc) => normalizeInviteCode(lc) === normalizedCode)
  );
}

export interface InviteUserCandidate {
  id?: string;
  username?: string;
  full_name?: string;
  email?: string;
  created_at?: string;
}

/**
 * Resolve all invite codes across the persisted registry plus automatic per-user personal codes.
 */
export function buildAllInviteCodes(
  registry: InviteRegistryState,
  allUsers: InviteUserCandidate[]
): Array<InviteCodeRecord & { isAuto?: boolean }> {
  const existingByOwner = new Set(registry.codes.map((c) => c.ownerUserId).filter(Boolean));
  const existingCodes = new Set(registry.codes.map((c) => normalizeInviteCode(c.code)));
  const autoCodes: Array<InviteCodeRecord & { isAuto?: boolean }> = [];

  for (const u of allUsers) {
    const em = String(u.email || '').toLowerCase();
    if (em.endsWith('@shiftpay.com') || em.endsWith('@lasttea.com') || em.endsWith('@gicont.com')) continue;
    if (!u.id || existingByOwner.has(u.id)) continue;
    let attempt = 0;
    let candidate = buildDefaultUserCode(u, attempt);
    while (existingCodes.has(candidate)) {
      attempt += 1;
      candidate = buildDefaultUserCode(u, attempt);
    }
    existingCodes.add(candidate);
    autoCodes.push({
      id: `inv_user_${u.id}`,
      code: candidate,
      ownerUserId: u.id,
      ownerLabel: u.full_name || (u.username ? `@${u.username}` : u.email || u.id),
      maxUses: null,
      active: true,
      notes: 'Código pessoal do cliente',
      createdAt: u.created_at || new Date().toISOString(),
      isAuto: true
    });
  }

  return [...registry.codes, ...autoCodes];
}

export async function getInviteRegistry(forceRefresh = false): Promise<InviteRegistryState> {
  if (!forceRefresh && cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS) {
    return cache.value;
  }
  const empty: InviteRegistryState = { codes: [], redemptions: [] };
  if (!isSupabaseConfigured()) return empty;

  const sbUrl = process.env.SUPABASE_URL || '';
  const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
  if (!sbUrl || !sbKey) return empty;

  try {
    const res = await fetch(
      `${sbUrl}/rest/v1/journal_entries?description=like.${encodeURIComponent(REGISTRY_PREFIX + '%')}&order=timestamp.desc&limit=1&select=description,timestamp`,
      {
        headers: { apikey: sbKey, Authorization: `Bearer ${sbKey}` },
        signal: AbortSignal.timeout(5000)
      }
    );
    if (res.ok) {
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length > 0 && typeof rows[0]?.description === 'string') {
        const jsonPart = rows[0].description.slice(REGISTRY_PREFIX.length).trim();
        const parsed = JSON.parse(jsonPart);
        const state: InviteRegistryState = {
          codes: Array.isArray(parsed?.codes) ? parsed.codes : [],
          redemptions: Array.isArray(parsed?.redemptions) ? parsed.redemptions : [],
          partners: Array.isArray(parsed?.partners) ? parsed.partners : [],
          updatedAt: parsed?.updatedAt || rows[0].timestamp,
          updatedBy: parsed?.updatedBy
        };
        cache = { value: state, fetchedAt: Date.now() };
        return state;
      }
    }
  } catch (err: any) {
    console.warn('[InvitesService] Falha ao ler registro de convites:', err?.message);
  }
  return empty;
}

export async function saveInviteRegistry(state: InviteRegistryState, actor = 'system'): Promise<InviteRegistryState> {
  const next: InviteRegistryState = {
    codes: state.codes || [],
    redemptions: (state.redemptions || []).slice(0, 5000),
    partners: state.partners || [],
    updatedAt: new Date().toISOString(),
    updatedBy: actor
  };
  const description = `${REGISTRY_PREFIX}${JSON.stringify(next)}`;
  await createJournalEntry(
    description,
    [
      { accountId: 'treasury', book: 'treasury_cash', amount: 0 },
      { accountId: 'platform', book: 'fees', amount: 0 }
    ],
    `invites_registry_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );
  cache = { value: next, fetchedAt: Date.now() };
  return next;
}
