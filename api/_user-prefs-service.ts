import { createJournalEntry, isSupabaseConfigured } from './ledger-service.js';

export type SupportedLang = 'pt-BR' | 'en-US' | 'es' | 'fr' | 'de' | 'it' | 'ru';

export const VALID_LANGS: SupportedLang[] = ['pt-BR', 'en-US', 'es', 'fr', 'de', 'it', 'ru'];

export interface UserPrefs {
  lang: SupportedLang;
  avatarDataUrl: string | null;
  securityPrefs?: Record<string, any> | null;
  updatedAt?: string;
}

const MAX_AVATAR_BYTES = 120 * 1024; // 120 KB após re-encodificação 256x256 no client
const prefsCache = new Map<string, { value: UserPrefs; fetchedAt: number }>();
const CACHE_TTL_MS = 30_000;

export function validateAvatarDataUrl(raw: unknown): { ok: boolean; value: string | null; error?: string } {
  if (raw === null || raw === '') return { ok: true, value: null };
  if (typeof raw !== 'string') return { ok: false, value: null, error: 'Formato de imagem inválido.' };

  const match = raw.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    return { ok: false, value: null, error: 'Apenas imagens JPG, PNG ou WebP são permitidas.' };
  }

  const mime = match[1];
  const b64 = match[2];
  const buf = Buffer.from(b64, 'base64');

  if (buf.length < 16 || buf.length > MAX_AVATAR_BYTES) {
    return { ok: false, value: null, error: 'Imagem excede o limite seguro após compressão (máx. 120 KB).' };
  }

  // Validação estrita de magic bytes reais (impede arquivos forjados/scripts renomeados)
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isWebp =
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50;

  if (
    (mime === 'image/jpeg' && !isJpeg) ||
    (mime === 'image/png' && !isPng) ||
    (mime === 'image/webp' && !isWebp)
  ) {
    return { ok: false, value: null, error: 'Assinatura do arquivo de imagem inválida.' };
  }

  return { ok: true, value: `data:${mime};base64,${b64}` };
}

export async function getUserPrefs(userId: string, forceRefresh = false): Promise<UserPrefs> {
  const fallback: UserPrefs = { lang: 'pt-BR', avatarDataUrl: null };
  if (!userId) return fallback;

  const cached = prefsCache.get(userId);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.value;
  }

  if (!isSupabaseConfigured()) return fallback;
  const sbUrl = process.env.SUPABASE_URL || '';
  const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
  if (!sbUrl || !sbKey) return fallback;

  const prefix = `[USER_PREFS_JSON:${userId}]`;
  try {
    const r = await fetch(
      `${sbUrl}/rest/v1/journal_entries?description=like.${encodeURIComponent(prefix + '%')}&order=timestamp.desc&limit=1&select=description,timestamp`,
      {
        headers: { apikey: sbKey, Authorization: `Bearer ${sbKey}` },
        signal: AbortSignal.timeout(4000)
      }
    );
    if (r.ok) {
      const rows = await r.json();
      if (Array.isArray(rows) && rows.length > 0 && typeof rows[0]?.description === 'string') {
        const parsed = JSON.parse(rows[0].description.slice(prefix.length).trim());
        const lang: SupportedLang = VALID_LANGS.includes(parsed?.lang) ? parsed.lang : 'pt-BR';
        const avatarDataUrl = typeof parsed?.avatarDataUrl === 'string' ? parsed.avatarDataUrl : null;
        const securityPrefs = parsed?.securityPrefs && typeof parsed.securityPrefs === 'object' ? parsed.securityPrefs : null;
        const val: UserPrefs = { lang, avatarDataUrl, securityPrefs, updatedAt: parsed?.updatedAt || rows[0].timestamp };
        prefsCache.set(userId, { value: val, fetchedAt: Date.now() });
        return val;
      }
    }
  } catch {}
  return fallback;
}

export async function saveUserPrefs(
  userId: string,
  patch: { lang?: SupportedLang; avatarDataUrl?: string | null; securityPrefs?: Record<string, any> | null }
): Promise<UserPrefs> {
  const current = await getUserPrefs(userId, true);
  const next: UserPrefs = {
    lang: patch.lang && VALID_LANGS.includes(patch.lang) ? patch.lang : current.lang,
    avatarDataUrl: patch.avatarDataUrl !== undefined ? patch.avatarDataUrl : current.avatarDataUrl,
    securityPrefs: patch.securityPrefs !== undefined ? patch.securityPrefs : (current.securityPrefs || null),
    updatedAt: new Date().toISOString()
  };

  const prefix = `[USER_PREFS_JSON:${userId}]`;
  await createJournalEntry(
    `${prefix}${JSON.stringify(next)}`,
    [
      { accountId: 'treasury', book: 'treasury_cash', amount: 0 },
      { accountId: 'platform', book: 'fees', amount: 0 }
    ],
    `user_prefs_${userId}_${Date.now()}`
  );
  prefsCache.set(userId, { value: next, fetchedAt: Date.now() });
  return next;
}
