import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createRemoteJWKSet, jwtVerify } from 'jose';

export interface AuthContext {
  userId: string; // Privy DID (sub) or resolved canonical DID
  rawUserId?: string;
  email: string;
  rainUserId: string;
  isAdmin: boolean;
}

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function getPrivyAppId(): string {
  return (process.env.PRIVY_APP_ID || process.env.VITE_PRIVY_APP_ID || '').trim();
}

function getJwks(appId: string) {
  let jwks = jwksCache.get(appId);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`https://auth.privy.io/api/v1/apps/${encodeURIComponent(appId)}/jwks.json`));
    jwksCache.set(appId, jwks);
  }
  return jwks;
}

function getAdminEmailSet(): Set<string> {
  const raw = process.env.ADMIN_EMAILS || process.env.VITE_ADMIN_EMAILS || '';
  return new Set(
    raw
      .split(',')
      .map(s => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

const ALLOWED_ORIGINS = new Set([
  'https://lcweb3.vercel.app',
  'http://localhost:5173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
]);

export function applyCors(req: VercelRequest, res: VercelResponse, extraHeaders: string[] = []): boolean {
  const origin = String(req.headers.origin || '').trim();
  const isAllowedPreview = /^https:\/\/lcweb3-[a-z0-9-]+-lcs-14-s-projects\.vercel\.app$/i.test(origin);

  if (origin && (ALLOWED_ORIGINS.has(origin) || isAllowedPreview)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  } else if (!origin) {
    res.setHeader('Access-Control-Allow-Origin', 'https://lcweb3.vercel.app');
  }

  const baseHeaders = [
    'Authorization',
    'X-Privy-Id-Token',
    'X-CSRF-Token',
    'X-Requested-With',
    'Accept',
    'Accept-Version',
    'Content-Length',
    'Content-MD5',
    'Content-Type',
    'Date',
    'X-Api-Version',
    ...extraHeaders,
  ];
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader('Access-Control-Allow-Headers', Array.from(new Set(baseHeaders)).join(', '));

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return true;
  }
  return false;
}

async function querySupabaseUser(query: string): Promise<{ id: string; email: string; rainUserId: string } | null> {
  const supabaseUrl = process.env.SUPABASE_URL || '';
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
  if (!supabaseUrl || !supabaseKey) return null;

  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/users?${query}&select=id,email,rain_user_id,kyc_data&limit=1`, {
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const rows = await res.json();
    if (Array.isArray(rows) && rows.length > 0) {
      const rawEmail = String(rows[0].email || '').trim().toLowerCase();
      const kycRealEmail = String(rows[0].kyc_data?.real_email || '').trim().toLowerCase();
      const effectiveEmail = (!rawEmail || rawEmail.endsWith('@korepay.com')) && kycRealEmail
        ? kycRealEmail
        : rawEmail;
      return {
        id: String(rows[0].id || '').trim(),
        email: effectiveEmail,
        rainUserId: String(rows[0].rain_user_id || '').trim(),
      };
    }
  } catch {
    // ignore transient lookup failure
  }
  return null;
}

async function lookupUserInSupabase(
  sub: string,
  verifiedEmail?: string
): Promise<{ id: string; email: string; rainUserId: string } | null> {
  const byId = await querySupabaseUser(
    `or=(id.eq.${encodeURIComponent(sub)},id.eq.${encodeURIComponent(`user_${sub}`)})`
  );
  if (byId) return byId;
  const byLinkedDid = await querySupabaseUser(
    `kyc_data->>linked_dids=ilike.*${encodeURIComponent(sub)}*`
  );
  if (byLinkedDid) return byLinkedDid;
  if (verifiedEmail) {
    return querySupabaseUser(`email=ilike.${encodeURIComponent(verifiedEmail)}`);
  }
  return null;
}

/**
 * Extracts a verified email from a Privy Identity Token JWT (`x-privy-id-token`),
 * verifying its signature against Privy JWKS and ensuring `sub` matches the access token.
 */
export async function extractVerifiedEmailFromIdToken(
  idToken: string,
  expectedSub: string,
  appIdOverride?: string
): Promise<string> {
  const appId = appIdOverride || getPrivyAppId();
  if (!appId || !idToken || !expectedSub) return '';

  try {
    const { payload } = await jwtVerify(idToken, getJwks(appId), {
      issuer: 'privy.io',
      audience: appId,
    });
    if (payload.sub !== expectedSub) return '';

    if (typeof payload.email === 'string' && payload.email.includes('@')) {
      return payload.email.trim().toLowerCase();
    }

    let linked: unknown = payload.linked_accounts;
    if (typeof linked === 'string') {
      try {
        linked = JSON.parse(linked);
      } catch {
        linked = [];
      }
    }
    if (Array.isArray(linked)) {
      for (const acc of linked) {
        if (!acc || typeof acc !== 'object') continue;
        const record = acc as Record<string, unknown>;
        const candidate =
          (typeof record.address === 'string' && record.address.includes('@') ? record.address : '') ||
          (typeof record.email === 'string' && record.email.includes('@') ? record.email : '');
        if (candidate) return candidate.trim().toLowerCase();
      }
    }
  } catch {
    return '';
  }
  return '';
}

/**
 * Verifies a Privy JWT access token using the official Privy JWKS endpoint.
 * Exported with optional verifier override for unit testing.
 */
export async function verifyPrivyAccessToken(
  token: string,
  appIdOverride?: string
): Promise<{ userId: string } | null> {
  const appId = appIdOverride || getPrivyAppId();
  if (!appId || !token) return null;

  try {
    const { payload } = await jwtVerify(token, getJwks(appId), {
      issuer: 'privy.io',
      audience: appId,
    });
    if (!payload.sub || typeof payload.sub !== 'string') return null;
    return { userId: payload.sub };
  } catch {
    return null;
  }
}

export async function authenticateRequest(req: VercelRequest): Promise<AuthContext | null> {
  const authHeader = String(req.headers.authorization || '').trim();
  if (!authHeader.toLowerCase().startsWith('bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const verified = await verifyPrivyAccessToken(token);
  if (!verified) return null;

  const rawIdToken = req.headers['x-privy-id-token'];
  const headerIdToken = Array.isArray(rawIdToken) ? rawIdToken[0] : String(rawIdToken || '').trim();
  const cookieHeader = String(req.headers.cookie || '');
  const cookieMatch = cookieHeader.match(/(?:^|;\s*)privy-id-token=([^;]+)/);
  const idToken = headerIdToken || (cookieMatch ? decodeURIComponent(cookieMatch[1]) : '');
  const verifiedEmail = idToken
    ? await extractVerifiedEmailFromIdToken(idToken, verified.userId)
    : '';

  const dbUser = await lookupUserInSupabase(verified.userId, verifiedEmail);
  const email = (verifiedEmail || dbUser?.email || '').trim().toLowerCase();
  const rainUserId = dbUser?.rainUserId || '';
  const admins = getAdminEmailSet();
  const isAdmin = !!email && admins.has(email);

  return {
    userId: dbUser?.id || verified.userId,
    rawUserId: verified.userId,
    email,
    rainUserId,
    isAdmin,
  };
}

export async function requireAuth(req: VercelRequest, res: VercelResponse): Promise<AuthContext | null> {
  const auth = await authenticateRequest(req);
  if (!auth) {
    res.status(401).json({ error: 'Não autenticado. Faça login novamente.' });
    return null;
  }
  return auth;
}

export async function requireAdmin(req: VercelRequest, res: VercelResponse): Promise<AuthContext | null> {
  const auth = await requireAuth(req, res);
  if (!auth) return null;
  if (!auth.isAdmin) {
    res.status(403).json({
      error: 'Acesso restrito a administradores.',
      userId: auth.userId,
    });
    return null;
  }
  return auth;
}

export function isOwnerOrAdmin(auth: AuthContext, targetIdentifier?: string | null): boolean {
  if (auth.isAdmin) return true;
  if (!targetIdentifier) return false;
  const clean = String(targetIdentifier).trim().toLowerCase().replace(/^user_/, '');
  if (!clean) return false;
  return (
    clean === auth.userId.toLowerCase() ||
    (!!auth.rawUserId && clean === auth.rawUserId.toLowerCase()) ||
    (!!auth.email && clean === auth.email.toLowerCase()) ||
    (!!auth.rainUserId && clean === auth.rainUserId.toLowerCase())
  );
}

export async function isCardOwnerOrAdmin(auth: AuthContext, cardId: string): Promise<boolean> {
  if (auth.isAdmin) return true;
  const supabaseUrl = process.env.SUPABASE_URL || '';
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
  if (!supabaseUrl || !supabaseKey || !cardId) return false;

  try {
    const res = await fetch(
      `${supabaseUrl}/rest/v1/cards?id=eq.${encodeURIComponent(cardId)}&select=user_id&limit=1`,
      {
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        },
        signal: AbortSignal.timeout(4000),
      }
    );
    if (!res.ok) return false;
    const rows = await res.json();
    if (Array.isArray(rows) && rows.length > 0) {
      return isOwnerOrAdmin(auth, rows[0].user_id);
    }
  } catch {
    // fall through
  }
  return false;
}

/** Check the debited account directly; never trust client KYC flags or cached profiles. */
export async function requireApprovedKyc(userId: string, res: VercelResponse): Promise<boolean> {
  const url = process.env.SUPABASE_URL || 'https://elibcknfuogqbiljpofx.supabase.co';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
  try {
    if (!userId || !key) throw new Error('KYC lookup unavailable');
    const response = await fetch(`${url}/rest/v1/users?id=eq.${encodeURIComponent(userId)}&select=kyc_status&limit=1`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(4000),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('KYC lookup failed');
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error('Invalid KYC response');
    if (rows.length === 1 && rows[0]?.kyc_status === 'APPROVED') return true;
    res.status(403).json({ code: 'KYC_REQUIRED', error: 'Somente usuários com KYC aprovado podem sacar ou transferir. Conclua a verificação de identidade e aguarde a aprovação.' });
  } catch {
    res.status(503).json({ code: 'KYC_UNAVAILABLE', error: 'Não foi possível verificar a aprovação do KYC. Tente novamente mais tarde.' });
  }
  return false;
}
