import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Loader2, AlertTriangle, ArrowRight, ArrowLeft, Mail, KeyRound } from 'lucide-react';
import { usePrivy, useWallets, useIdentityToken, getIdentityToken, useLoginWithEmail, useLoginWithOAuth } from '@privy-io/react-auth';
import { PrivyProviderWrapper } from './components/PrivyProviderWrapper';
import { Dashboard } from './components/Dashboard';
import { AdminDashboard } from './components/AdminDashboard';
import { PartnerPortal } from './components/PartnerPortal';
import { InviteGateScreen } from './components/InviteGateScreen';
import { KYCScreen } from './components/KYCScreen';
import { KorePayLoader } from './components/KorePayLoader';
import { IosInstallGuide } from './components/IosInstallGuide';
import { BusinessPortal } from './components/BusinessPortal';
import { BusinessAccountApp } from './components/BusinessAccountApp';
import { BusinessAuthorizedUserApp } from './components/BusinessAuthorizedUserApp';
import { LegalDocumentPage } from './components/LegalDocumentPage';
import { AdminBusinessAccountsPanel } from './components/AdminBusinessAccountsPanel';
import type { AppUser, LedgerData, Transaction } from './types';
import { getSolanaKeypair } from './utils/solanaWeb3';
import { identifyAnalyticsUser, resetAnalytics } from './utils/analytics';

// ─── Error Boundary ───────────────────────────────────────────────────────────

class ErrorBoundary extends React.Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(e: any, info: any) { console.error('Privy ErrorBoundary:', e, info); }
  render() { return this.state.hasError ? this.props.fallback : this.props.children; }
}

// ─── Root App (outside Privy) ─────────────────────────────────────────────────

export const App: React.FC = () => {
  const privyAppId = import.meta.env.VITE_PRIVY_APP_ID || localStorage.getItem('veloce_config_privy_appid') || '';
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
  const isLegalRoute = /^\/legal\/(authorized-user-agreement|e-sign-consent|card-terms|issuer-privacy-policy|virtual-account-terms)(\/|$)/i.test(pathname);
  const isBusinessRoute = /^\/account\/business(\/|$)/i.test(pathname) || /^\/business(\/|$)/i.test(pathname);

  if (isLegalRoute) {
    return <LegalDocumentPage pathname={pathname} />;
  }

  return (
    <>
      {isSettingsOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(8px)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: '#0a0b0e', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 24, padding: 28, width: 340, color: '#fff', fontFamily: 'var(--font-sans)' }}>
            <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 20 }}>⚙️ Configurações</div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', marginBottom: 20 }}>
              Privy App ID: <code style={{ color: '#ff884d', fontFamily: 'var(--font-mono)' }}>{privyAppId?.slice(0, 16)}...</code>
            </div>
            <button onClick={() => setIsSettingsOpen(false)}
              className="fintech-btn-primary"
              style={{ width: '100%', height: 48, fontSize: 14 }}>
              Fechar
            </button>
          </div>
        </div>
      )}

      <ErrorBoundary fallback={
        <div style={{ padding: 24, textAlign: 'center', background: 'radial-gradient(circle at 50% 35%, rgba(244,63,94,.08), #07080a 65%)', minHeight: '100vh', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ maxWidth: 380, width: '100%', background: 'linear-gradient(180deg, #14171f 0%, #0e1015 100%)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 20, padding: '32px 26px', boxShadow: '0 24px 70px rgba(0,0,0,0.65)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
            <div style={{ width: 60, height: 60, borderRadius: '50%', background: 'rgba(244,63,94,0.12)', border: '1px solid rgba(244,63,94,0.28)', boxShadow: '0 0 0 8px rgba(244,63,94,0.04)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fb7185' }}>
              <AlertTriangle size={28} strokeWidth={1.8} />
            </div>
            <h1 style={{ fontSize: 19, fontWeight: 700, margin: 0, letterSpacing: '-0.02em' }}>Erro ao Inicializar</h1>
            <p style={{ color: '#8b919e', fontSize: 13, lineHeight: 1.55, margin: 0 }}>
              Não foi possível iniciar a sessão agora. Recarregue a página ou tente novamente em instantes.
            </p>
            <button
              onClick={() => window.location.reload()}
              style={{ marginTop: 6, width: '100%', height: 42, borderRadius: 11, border: 0, background: '#ff5e00', color: '#fff', fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}
            >
              Recarregar aplicativo
            </button>
          </div>
        </div>
      }>
        <PrivyProviderWrapper appId={privyAppId}>
          {isBusinessRoute ? (
            <BusinessRouteShell pathname={pathname} />
          ) : (
            <KorePayApp appId={privyAppId} onOpenSettings={() => setIsSettingsOpen(true)} />
          )}
        </PrivyProviderWrapper>
      </ErrorBoundary>
    </>
  );
};

// ─── Main App (inside Privy) ──────────────────────────────────────────────────

let currentGetAccessToken: (() => Promise<string | null>) | null = null;
let currentHookIdentityToken: string | null = null;
let fetchInterceptorInstalled = false;

let cachedAccessToken: { value: string | null; expiresAt: number } | null = null;
let accessTokenPromise: Promise<string | null> | null = null;

let cachedIdToken: { value: string | null; expiresAt: number } | null = null;
let idTokenPromise: Promise<string | null> | null = null;

function readPrivyIdTokenCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)privy-id-token=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

async function getDedupedAccessToken(): Promise<string | null> {
  if (cachedAccessToken && Date.now() < cachedAccessToken.expiresAt) {
    return cachedAccessToken.value;
  }
  if (!currentGetAccessToken) return null;
  if (!accessTokenPromise) {
    accessTokenPromise = currentGetAccessToken()
      .then((token) => {
        cachedAccessToken = { value: token || null, expiresAt: Date.now() + (token ? 30_000 : 5_000) };
        return token;
      })
      .catch(() => {
        cachedAccessToken = { value: null, expiresAt: Date.now() + 5_000 };
        return null;
      })
      .finally(() => {
        accessTokenPromise = null;
      });
  }
  return accessTokenPromise;
}

async function getDedupedIdentityToken(): Promise<string | null> {
  if (currentHookIdentityToken) return currentHookIdentityToken;
  const cookieToken = readPrivyIdTokenCookie();
  if (cookieToken) {
    cachedIdToken = { value: cookieToken, expiresAt: Date.now() + 120_000 };
    return cookieToken;
  }
  if (cachedIdToken && Date.now() < cachedIdToken.expiresAt) {
    return cachedIdToken.value;
  }
  if (!idTokenPromise) {
    idTokenPromise = getIdentityToken()
      .then((token) => {
        cachedIdToken = {
          value: token || null,
          expiresAt: Date.now() + (token ? 300_000 : 90_000),
        };
        return token;
      })
      .catch(() => {
        cachedIdToken = { value: null, expiresAt: Date.now() + 90_000 };
        return null;
      })
      .finally(() => {
        idTokenPromise = null;
      });
  }
  return idTokenPromise;
}

function installPrivyFetchInterceptor() {
  if (fetchInterceptorInstalled || typeof window === 'undefined') return;
  fetchInterceptorInstalled = true;
  const originalFetch = window.fetch.bind(window);
  let lastSessionExpiredEmit = 0;

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith('/api/') && !url.includes('rain-webhook?ping=1')) {
      const doAuthFetch = async (forceRefresh = false) => {
        if (forceRefresh) {
          cachedAccessToken = null;
          cachedIdToken = null;
        }
        const [token, idToken] = await Promise.all([
          getDedupedAccessToken(),
          getDedupedIdentityToken(),
        ]);
        const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
        if (token) headers.set('Authorization', `Bearer ${token}`);
        if (idToken) headers.set('X-Privy-Id-Token', idToken);
        return originalFetch(input, { ...init, headers });
      };

      try {
        let res = await doAuthFetch(false);
        if (res.status === 401 && currentGetAccessToken) {
          // Token pode ter expirado em segundo plano no Telegram Mini App: tenta renovar 1x
          res = await doAuthFetch(true);
          if (res.status === 401 && Date.now() - lastSessionExpiredEmit > 5000) {
            lastSessionExpiredEmit = Date.now();
            window.dispatchEvent(new CustomEvent('korepay:session-expired'));
          }
        }
        return res;
      } catch {
        // Fall through without token if not authenticated yet
      }
    }
    return originalFetch(input, init);
  };
}

function BusinessRouteShell({ pathname }: { pathname: string }) {
  const { authenticated, ready, getAccessToken } = usePrivy();
  const { identityToken } = useIdentityToken();

  currentGetAccessToken = getAccessToken;
  currentHookIdentityToken = identityToken || null;
  if (!authenticated) {
    cachedAccessToken = null;
    cachedIdToken = null;
  }
  installPrivyFetchInterceptor();

  if (!ready) {
    return <KorePayLoader />;
  }

  if (/^\/account\/business\/user(\/|$)/i.test(pathname)) {
    return <BusinessAuthorizedUserApp />;
  }
  if (/^\/account\/business(\/|$)/i.test(pathname)) {
    return <BusinessAccountApp />;
  }
  return <BusinessPortal />;
}

function KorePayApp({ appId, onOpenSettings }: { appId: string; onOpenSettings: () => void }) {
  const { login, logout, authenticated, user, ready, exportWallet, getAccessToken } = usePrivy();
  const { identityToken } = useIdentityToken();
  const { wallets } = useWallets();

  // Install synchronously during render so child useEffects on mount always have JWT headers
  currentGetAccessToken = getAccessToken;
  currentHookIdentityToken = identityToken || null;
  if (!authenticated) {
    cachedAccessToken = null;
    cachedIdToken = null;
  }
  installPrivyFetchInterceptor();

  // ── State ──────────────────────────────────────────────────────────────────
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [ledger, setLedger] = useState<LedgerData>({ balance: { available: 0, pending: 0, total: 0 }, transactions: [] });
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [kycStatus, setKycStatus] = useState<string | null>(null);
  const [inviteGateRequired, setInviteGateRequired] = useState<boolean>(false);

  useEffect(() => {
    if (!authenticated || !user?.id) {
      setInviteGateRequired(false);
      return;
    }
    const p = window.location.pathname;
    if (p.startsWith('/admin') || p.startsWith('/partner') || /^partner\./i.test(window.location.hostname)) {
      setInviteGateRequired(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch('/api/rain-gateway?action=check-invite-gate');
        if (r.ok) {
          const d = await r.json();
          if (!cancelled) setInviteGateRequired(d.required === true);
        }
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [authenticated, user?.id]);
  const [isKycModalOpen, setIsKycModalOpen] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const lastLoadedUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    const onExpired = () => {
      if (authenticated) setSessionExpired(true);
    };
    window.addEventListener('korepay:session-expired', onExpired);
    return () => window.removeEventListener('korepay:session-expired', onExpired);
  }, [authenticated]);
  const [_webauthnAuthenticated, setWebauthnAuthenticated] = useState<boolean>(false);
  const [currentPath] = useState(window.location.pathname);

  // ── Admin route detection ──────────────────────────────────────────────────
  const isAttemptingAdmin = currentPath === '/admin' || currentPath.startsWith('/admin');
  const adminEmails = (import.meta.env.VITE_ADMIN_EMAILS || 'admin@korepay.com')
    .toLowerCase()
    .split(',')
    .map((e: string) => e.trim());
  const isAdminUser = !!user?.email?.address && adminEmails.includes(user.email.address.toLowerCase());

  // ── Fetch ledger balance from API ──────────────────────────────────────────
  const fetchLedger = useCallback(async (userId: string) => {
    if (!userId) return;
    setBalanceLoading(true);
    try {
      const resp = await fetch(`/api/rain-gateway?action=get-ledger-balance&userId=${encodeURIComponent(userId)}`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data: { balance: LedgerData['balance']; transactions: Transaction[] } = await resp.json();
      setLedger({
        balance: data.balance || { available: 0, pending: 0, total: 0 },
        transactions: data.transactions || [],
      });
    } catch (err: any) {
      console.warn('[fetchLedger] error:', err.message);
    } finally {
      setBalanceLoading(false);
    }
  }, []);

const getPrivyEmail = (u: any): string => {
  if (!u) return '';
  if (u.email?.address) return u.email.address;
  if (u.google?.email) return u.google.email;
  const linked = u.linkedAccounts?.find((a: any) => 
    (a.type === 'email' || a.type === 'google_oauth') && a.email
  );
  if (linked?.email) return linked.email;
  const addr = u.linkedAccounts?.find((a: any) => a.address && typeof a.address === 'string' && a.address.includes('@'));
  if (addr?.address) return addr.address;
  return '';
};

  // ── Session setup on login ─────────────────────────────────────────────────
  const loadSession = useCallback(async () => {
    if (!authenticated || !ready || !user) return;
    const resolvedEmail = getPrivyEmail(user);
    const email = resolvedEmail || (user.id ? `${user.id.replace(/[^a-zA-Z0-9]/g, '')}@korepay.com` : '');

    // Derive Solana address deterministically from user ID for JIT custodial treasury
    let solanaAddress = '';
    try {
      const msgUint8 = new TextEncoder().encode(user.id);
      const hashBuffer = await window.crypto.subtle.digest('SHA-256', msgUint8);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
      const keypair = getSolanaKeypair(hashHex);
      solanaAddress = keypair.publicKey.toBase58();
    } catch (e) {
      solanaAddress = 'D27jXwYxpxw7vB2K8wZ6B87HhX6CgZdf111111111111';
    }

    // Parallelize TRON address derivation, KYC/profile fetch, and ledger balance bootstrap for instant load
    const tgUserOnLoad = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp?.initDataUnsafe?.user : null;

    let tronAddress = '';
    let dbUsername = '';
    let dbFullName = '';
    let dbEmail = '';
    let hasPasskey = false;
    let agreementsAccepted = false;
    let dbKycStatus = 'PENDING';

    const [tronResult, kycResult] = await Promise.allSettled([
      fetch(`/api/rain-gateway?action=get-user-tron-address&userId=${encodeURIComponent(user.id)}`).then(r => r.ok ? r.json() : null),
      fetch('/api/sumsub-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'get-kyc-token',
          userId: user.id,
          email,
          solanaAddress,
          telegramId: tgUserOnLoad?.id,
          telegramUsername: tgUserOnLoad?.username
        }),
      }).then(r => r.json()),
      fetchLedger(user.id)
    ]);

    if (tronResult.status === 'fulfilled' && tronResult.value?.tronAddress) {
      tronAddress = tronResult.value.tronAddress;
    }

    if (kycResult.status === 'fulfilled' && kycResult.value) {
      const kycData = kycResult.value;
      dbUsername = kycData.username || '';
      dbFullName = kycData.fullName || '';
      dbEmail = kycData.email || kycData.real_email || '';
      hasPasskey = !!kycData.hasPasskey;
      agreementsAccepted = !!kycData.agreementsAccepted || kycData.kycStatus === 'APPROVED';
      dbKycStatus = kycData.kycStatus || 'PENDING';

      const isTelegramOrIframe = typeof window !== 'undefined' && (
        window.self !== window.top ||
        !!(window as any).Telegram?.WebApp ||
        /Telegram/i.test(navigator.userAgent)
      );
      setWebauthnAuthenticated(!hasPasskey || isTelegramOrIframe);

      const localSkip = localStorage.getItem(`korepay_kyc_skipped_${user.id}`) || localStorage.getItem(`shiftpay_kyc_skipped_${user.id}`);
      if (dbKycStatus === 'APPROVED') {
        setKycStatus('APPROVED');
        try {
          localStorage.setItem(`korepay_agreements_accepted_${user.id}`, 'true');
        } catch {}
      } else if (localSkip === 'true') {
        setKycStatus('SKIPPED');
      } else {
        setKycStatus(dbKycStatus);
      }
    } else {
      setKycStatus('PENDING');
      setWebauthnAuthenticated(true);
    }

    const isCleanHandle = (u?: string) => {
      if (!u) return false;
      const clean = u.trim().toLowerCase();
      if (clean.startsWith('didprivy') || clean.startsWith('did:privy') || clean.includes('@korepay.com') || clean.length > 20) {
        return false;
      }
      return true;
    };

    const tgUser = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp?.initDataUnsafe?.user : null;
    const tgFullName = tgUser ? [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ') : '';
    const tgUsername = tgUser?.username || '';

    const validUsername = isCleanHandle(dbUsername) 
      ? dbUsername 
      : (isCleanHandle(tgUsername) ? tgUsername : (email && email.includes('@') && !email.startsWith('didprivy') && !email.endsWith('@korepay.com') ? email.split('@')[0] : undefined));

    const validFullName = (typeof dbFullName === 'string' && dbFullName.trim()) ? dbFullName.trim() : (tgFullName || undefined);
    const realEmail = (resolvedEmail && !resolvedEmail.endsWith('@korepay.com') && !resolvedEmail.startsWith('didprivy'))
      ? resolvedEmail
      : ((dbEmail && !dbEmail.endsWith('@korepay.com') && !dbEmail.startsWith('didprivy')) ? dbEmail : '');

    const appUser: AppUser = {
      userId: user.id,
      email: realEmail || email,
      solanaAddress,
      tronAddress,
      username: validUsername,
      fullName: validFullName,
      hasPasskey,
      agreementsAccepted:
        agreementsAccepted ||
        (typeof localStorage !== 'undefined' && localStorage.getItem(`korepay_agreements_accepted_${user.id}`) === 'true'),
    };

    setCurrentUser(appUser);
  }, [authenticated, ready, user?.id, fetchLedger]);

  useEffect(() => {
    if (!authenticated || !ready || !user) {
      setCurrentUser(null);
      setKycStatus(null);
      lastLoadedUserIdRef.current = null;
      return;
    }
    if (lastLoadedUserIdRef.current === user.id) return;
    lastLoadedUserIdRef.current = user.id;
    loadSession();
  }, [authenticated, ready, user?.id, loadSession]);

  // ── Auto-polling for deposits (immediate on open + every 60s when visible) ─
  const checkDepositsNow = useCallback(async () => {
    if (!authenticated || !currentUser || !currentUser.solanaAddress) return;
    try {
      // 1. Solana SPL USDT check
      const res = await fetch(`/api/rain-gateway?action=check-user-deposits&userId=${encodeURIComponent(currentUser.userId)}&userAddress=${encodeURIComponent(currentUser.solanaAddress)}`);
      if (res.ok) {
        const data = await res.json();
        if (data.swept) {
          console.log('[Auto-check] Solana deposit detected and swept automatically!');
          fetchLedger(currentUser.userId);
        }
      }

      // 2. TRON TRC-20 USDT check
      if (currentUser.tronAddress) {
        const resTron = await fetch(`/api/rain-gateway?action=check-user-deposits-tron&userId=${encodeURIComponent(currentUser.userId)}&tronAddress=${encodeURIComponent(currentUser.tronAddress)}`);
        if (resTron.ok) {
          const dataTron = await resTron.json();
          if (dataTron.swept) {
            console.log('[Auto-check] TRON deposit detected and credited automatically!');
            fetchLedger(currentUser.userId);
          }
        }
      }
    } catch (err: any) {
      console.warn('[Auto-check] failed:', err.message);
    }
  }, [authenticated, currentUser, fetchLedger]);

  const lastDepositCheckRef = useRef(0);
  useEffect(() => {
    if (!authenticated || !currentUser || !currentUser.solanaAddress) return;

    const runCheck = () => {
      lastDepositCheckRef.current = Date.now();
      checkDepositsNow();
    };

    // 1ª checagem imediata ao abrir o app (0s de espera)
    runCheck();

    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      runCheck();
    }, 180000); // 3 min em background visível (Vercel Pro CPU optimization)

    const onVisible = () => {
      if (typeof document === 'undefined' || document.hidden) return;
      if (Date.now() - lastDepositCheckRef.current >= 45_000) {
        runCheck();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [authenticated, currentUser, checkDepositsNow]);

  // ── Persist user's preferred login method (frontend + backend) ────────────
  useEffect(() => {
    if (!authenticated || !user?.id) return;
    const method: 'google' | 'email' | 'telegram' | 'wallet' =
      (user as any).google ? 'google'
        : (user as any).email ? 'email'
          : (user as any).telegram ? 'telegram'
            : 'wallet';
    const rawEmail = (user as any).google?.email || (user as any).email?.address || '';
    const maskEmail = (e: string) => {
      if (!e || !e.includes('@')) return '';
      const [local, domain] = e.split('@');
      return `${local.slice(0, 2)}***@${domain}`;
    };
    const hint = rawEmail
      ? maskEmail(rawEmail)
      : ((user as any).telegram?.username ? `@${(user as any).telegram.username}` : '');
    try {
      localStorage.setItem('korepay_login_pref', JSON.stringify({ method, hint }));
    } catch {}
    const tgId = String((window as any).Telegram?.WebApp?.initDataUnsafe?.user?.id || '');
    (async () => {
      try {
        const token = await getAccessToken();
        if (!token) return;
        await fetch('/api/rain-gateway', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ action: 'save-login-pref', method, hint, telegramId: tgId })
        });
      } catch {}
    })();
  }, [authenticated, user, getAccessToken]);

  // ── Detect duplicate/empty Telegram account when a primary approved email account exists ──
  const [siblingPrimaryAccount, setSiblingPrimaryAccount] = useState<{ method: string; hint: string } | null>(null);
  useEffect(() => {
    if (!authenticated || !user?.id || kycStatus === 'APPROVED') {
      setSiblingPrimaryAccount(null);
      return;
    }
    const tgId = String((window as any).Telegram?.WebApp?.initDataUnsafe?.user?.id || '');
    if (!tgId) return;
    let cancelled = false;
    fetch(`/api/rain-gateway?action=get-login-hint&telegramId=${encodeURIComponent(tgId)}&currentUserId=${encodeURIComponent(user.id)}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (!cancelled && d?.siblingAccount?.method) {
          setSiblingPrimaryAccount(d.siblingAccount);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [authenticated, user?.id, kycStatus]);

  const handleSwitchToPrimaryAccount = async () => {
    const target = siblingPrimaryAccount;
    setSiblingPrimaryAccount(null);
    resetAnalytics();
    try {
      localStorage.setItem('korepay_disable_tg_autologin', '1');
      if (target) {
        localStorage.setItem('korepay_login_pref', JSON.stringify({ method: target.method, hint: target.hint || '' }));
      }
      if (typeof window !== 'undefined' && (window.location.hash.includes('tgWebAppData') || window.location.search.includes('_tg='))) {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('_tg');
        if (cleanUrl.hash.includes('tgWebAppData')) cleanUrl.hash = '';
        window.history.replaceState(null, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
      }
    } catch {}
    await logout();
    setInviteGateRequired(false);
    setIsKycModalOpen(false);
    setSessionExpired(false);
    setCurrentUser(null);
    setKycStatus(null);
    setLedger({ balance: { available: 0, pending: 0, total: 0 }, transactions: [] });
  };

  // ── Identify authenticated user in PostHog ────────────────────────────────
  useEffect(() => {
    if (authenticated && currentUser?.userId) {
      identifyAnalyticsUser({
        userId: currentUser.userId,
        email: currentUser.email,
        username: currentUser.username,
        fullName: currentUser.fullName,
        kycStatus,
      });
    }
  }, [authenticated, currentUser?.userId, currentUser?.email, currentUser?.username, currentUser?.fullName, kycStatus]);

  // Persiste preferência de login por e-mail/Google para evitar auto-login do Telegram ao reabrir o Mini App
  useEffect(() => {
    if (!authenticated || !user) return;
    try {
      const hasEmailOrGoogle = Boolean(user.email?.address || user.google?.email);
      const hasTelegram = Boolean((user as any).telegram?.telegramUserId);
      if (hasEmailOrGoogle && !hasTelegram) {
        localStorage.setItem('korepay_disable_tg_autologin', '1');
      } else if (hasTelegram && !hasEmailOrGoogle) {
        localStorage.removeItem('korepay_disable_tg_autologin');
      }
    } catch {}
  }, [authenticated, user]);

  // ── Handlers ───────────────────────────────────────────────────────────────
  const handleLogout = async () => {
    try {
      sessionStorage.removeItem(OTP_SESSION_KEY);
      localStorage.removeItem('korepay_login_pref');
      localStorage.setItem('korepay_disable_tg_autologin', '1');
      if (typeof window !== 'undefined' && (window.location.hash.includes('tgWebAppData') || window.location.search.includes('_tg='))) {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('_tg');
        if (cleanUrl.hash.includes('tgWebAppData')) cleanUrl.hash = '';
        window.history.replaceState(null, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
      }
    } catch {}
    resetAnalytics();
    await logout();
    setInviteGateRequired(false);
    setIsKycModalOpen(false);
    setSessionExpired(false);
    setCurrentUser(null);
    setKycStatus(null);
    setLedger({ balance: { available: 0, pending: 0, total: 0 }, transactions: [] });
  };

  const handleManualRefresh = () => {
    if (currentUser) {
      checkDepositsNow();
      fetchLedger(currentUser.userId);
    }
  };

  const addLog = (type: 'info' | 'success' | 'error' | 'web3', msg: string) => {
    console.log(`[${type.toUpperCase()}]`, msg);
  };

  // ── Minimalist instant spinner while Privy SDK initializes ─────────────────
  if (!ready) {
    return <KorePayLoader />;
  }

  // ── Trava de Domínio Exclusivo para WebApp (webapp/install/instalar) ────────
  const isWebAppDomain = typeof window !== 'undefined' && /^(webapp|install|instalar)\./i.test(window.location.hostname);
  if (isWebAppDomain) {
    const isStandalonePwa =
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      (window.navigator as any)?.standalone === true;
    const isTgMiniApp = Boolean((window as any).Telegram?.WebApp?.initData);
    const isAdminRoute = currentPath.toLowerCase().startsWith('/admin');

    if (!isStandalonePwa && !isTgMiniApp && !isAdminRoute) {
      const isMobileDevice = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');
      return (
        <div style={{ minHeight: '100dvh', background: '#050507', color: '#FAFAFA', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif' }}>
          <div style={{ maxWidth: 400, width: '100%', background: 'rgba(18, 18, 22, 0.92)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 24, padding: '28px 24px', textAlign: 'center', boxShadow: '0 24px 60px rgba(0,0,0,0.6)' }}>
            <img src="/apple-touch-icon.png" alt="KorePay" style={{ width: 64, height: 64, borderRadius: 16, margin: '0 auto 16px', display: 'block', border: '1px solid rgba(255,255,255,0.12)' }} />
            <h1 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 8px' }}>
              {isMobileDevice ? 'Instale o KorePay WebApp' : 'Acesso Exclusivo via WebApp'}
            </h1>
            <p style={{ fontSize: 13.5, color: '#A1A1AA', lineHeight: 1.5, margin: '0 0 20px' }}>
              {isMobileDevice
                ? 'Para segurança da sua conta, este endereço funciona apenas como WebApp instalado na Tela de Início.'
                : 'Este endereço é exclusivo para o WebApp instalado no celular (iPhone/Android) ou Telegram Mini App.'}
            </p>
            {isMobileDevice && <IosInstallGuide />}
          </div>
        </div>
      );
    }
  }

  // ── Trava de Domínio Exclusivo para Representantes (partner.korepay.us.com) ──
  const isPartnerDomain = typeof window !== 'undefined' && /^partner\./i.test(window.location.hostname);
  if (isPartnerDomain) {
    const cleanPath = currentPath.replace(/^\/+/, '').replace(/\/+$/, '');
    const slugFromPartnerHost = cleanPath.startsWith('partner/')
      ? cleanPath.slice('partner/'.length).split('/')[0]
      : cleanPath.split('/')[0];

    if (slugFromPartnerHost && !['admin', 'api', 'login'].includes(slugFromPartnerHost.toLowerCase())) {
      return <PartnerPortal slug={decodeURIComponent(slugFromPartnerHost)} />;
    }

    return (
      <div style={{ minHeight: '100vh', background: '#09090b', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <div style={{ maxWidth: 420, width: '100%', background: '#111214', border: '1px solid rgba(255,255,255,0.09)', borderRadius: 18, padding: 28, textAlign: 'center' }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: '#FF6B2B', textTransform: 'uppercase' }}>
            KorePay Partner Portal
          </div>
          <h1 style={{ fontSize: 21, fontWeight: 700, margin: '10px 0 8px' }}>Acesso Restrito a Representantes</h1>
          <p style={{ fontSize: 13.5, color: 'rgba(255,255,255,0.58)', lineHeight: 1.55, margin: 0 }}>
            Este domínio é exclusivo para parceiros comerciais autorizados. Utilize o link individual enviado pela equipe KorePay (ex.: <strong style={{ color: '#fff' }}>partner.korepay.us.com/seu-codigo</strong>).
          </p>
        </div>
      </div>
    );
  }

  // ── Admin route ────────────────────────────────────────────────────────────
  if (isAttemptingAdmin && authenticated) {
    if (!isAdminUser) {
      return (
        <div className="kast-backdrop" style={{ background: '#000000' }}>
          <div className="kast-phone-frame" style={{ background: '#000000', border: '8px solid rgba(255, 255, 255, 0.03)' }}>
            <div className="kast-dynamic-island" />
            <div className="kast-screen fade-in" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', padding: '48px 24px', background: '#000000' }}>
              <div style={{ textAlign: 'center', marginBottom: '32px' }}>
                <div style={{ fontSize: '48px', marginBottom: '16px' }}>🚫</div>
                <h3 style={{ fontSize: '18px', fontWeight: 800, color: '#fff', marginBottom: '8px', fontFamily: 'var(--font-display)' }}>Acesso Negado</h3>
                <p style={{ fontSize: '12px', color: 'rgba(255, 255, 255, 0.45)', lineHeight: 1.5, maxWidth: '220px', margin: '0 auto' }}>
                  Este painel é restrito exclusivamente para o administrador do sistema.
                </p>
              </div>
              <button
                onClick={() => { window.location.href = '/'; }}
                style={{
                  width: '100%', maxWidth: '200px', padding: '12px',
                  background: 'rgba(255, 255, 255, 0.08)', border: '1px solid rgba(255, 255, 255, 0.15)',
                  borderRadius: '12px', color: '#fff', fontSize: '13px', fontWeight: 700, cursor: 'pointer'
                }}
              >
                Voltar ao App
              </button>
              <button
                type="button"
                onClick={handleLogout}
                style={{
                  marginTop: '12px',
                  background: 'none', border: 'none',
                  color: 'rgba(255,255,255,0.58)', fontSize: '12.5px',
                  cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 3
                }}
              >
                Sair / Trocar de conta
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (/^\/admin\/business(\/accounts)?(\/|$)/i.test(currentPath)) {
      return (
        <AdminBusinessAccountsPanel
          adminEmail={user?.email?.address || ''}
          onBack={() => {
            window.location.href = '/admin';
          }}
        />
      );
    }

    return (
      <AdminDashboard
        userWallet={{ address: user?.wallet?.address || '', email: user?.email?.address || '' } as any}
        logAction={addLog}
        onBack={() => window.history.back()}
        onExportWallet={exportWallet}
      />
    );
  }

  // ── Portal do Representante / Parceiro (/partner/:slug) — 100% Read-Only ──
  const partnerMatch = currentPath.match(/^\/partner\/([^/?#]+)/i);
  if (partnerMatch && partnerMatch[1]) {
    return <PartnerPortal slug={decodeURIComponent(partnerMatch[1])} />;
  }

  // ── Not authenticated — Login screen ──────────────────────────────────────
  if (!authenticated) {
    return <LoginScreen appId={appId} onLogin={login} onOpenSettings={onOpenSettings} />;
  }

  // ── Banner discreto quando o usuário cai numa conta vazia mas já tem conta principal aprovada ──
  const siblingBanner = siblingPrimaryAccount ? (
    <div
      style={{
        position: 'fixed',
        top: 12,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 100001,
        width: 'min(360px, calc(100vw - 24px))',
        background: 'rgba(20, 20, 24, 0.96)',
        border: '1px solid rgba(255, 102, 0, 0.45)',
        boxShadow: '0 12px 32px rgba(0, 0, 0, 0.6)',
        backdropFilter: 'blur(12px)',
        borderRadius: 14,
        padding: '12px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        color: '#FAFAFA',
      }}
    >
      <div style={{ fontSize: 12.5, lineHeight: 1.4, color: '#E4E4E7' }}>
        Encontramos sua conta principal ativa{' '}
        {siblingPrimaryAccount.hint ? (
          <strong style={{ color: '#FFFFFF' }}>({siblingPrimaryAccount.hint})</strong>
        ) : null}
        . Você entrou em uma conta vazia pelo Telegram.
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          type="button"
          onClick={handleSwitchToPrimaryAccount}
          style={{
            flex: 1,
            padding: '8px 12px',
            borderRadius: 10,
            border: 'none',
            background: '#FF6600',
            color: '#FFFFFF',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Trocar para conta principal
        </button>
        <button
          type="button"
          onClick={() => setSiblingPrimaryAccount(null)}
          style={{
            padding: '8px 10px',
            borderRadius: 10,
            border: '1px solid rgba(255,255,255,0.12)',
            background: 'transparent',
            color: '#A1A1AA',
            fontSize: 12,
            cursor: 'pointer',
          }}
        >
          Fechar
        </button>
      </div>
    </div>
  ) : null;

  // ── Gate de Código de Convite (somente para novos usuários pós-cutoff) ────
  if (inviteGateRequired) {
    return (
      <>
        {siblingBanner}
        <InviteGateScreen
          getAccessToken={getAccessToken}
          onUnlocked={() => setInviteGateRequired(false)}
          onLogout={handleLogout}
        />
      </>
    );
  }

  // ── Verificando Status / Sessão (Minimalist Spinner) ───────────────────────
  if (kycStatus === null || !currentUser) {
    return <KorePayLoader onLogout={handleLogout} />;
  }

  // ── KYC Screen (Exibido APENAS sob demanda na hora do cartão) ───────────
  if (isKycModalOpen) {
    return (
      <>
        {siblingBanner}
        <KYCScreen
          userId={user!.id}
          userEmail={(!currentUser?.email?.endsWith('@korepay.com') && !currentUser?.email?.startsWith('didprivy')) ? (currentUser?.email || '') : (getPrivyEmail(user) || '')}
          initialUsername={currentUser?.username}
          initialFullName={currentUser?.fullName}
          onApproved={async () => {
            await loadSession();
            setKycStatus('APPROVED');
            setIsKycModalOpen(false);
          }}
          onLogout={handleLogout}
          onClose={() => setIsKycModalOpen(false)}
          onSkip={() => setIsKycModalOpen(false)}
        />
      </>
    );
  }

  const handleStartKYC = () => {
    setIsKycModalOpen(true);
  };

  return (
    <>
    {siblingBanner}
    <Dashboard
      user={{
        ...currentUser,
        // Let Dashboard know if the passkey status changes dynamically
        hasPasskey: currentUser.hasPasskey,
      }}
      ledger={ledger}
      balanceLoading={balanceLoading}
      kycStatus={kycStatus}
      onLogout={handleLogout}
      onRefresh={handleManualRefresh}
      onStartKYC={handleStartKYC}
      onUserUpdated={(updates) => {
        setCurrentUser((prev) => (prev ? { ...prev, ...updates } : prev));
      }}
      logAction={addLog}
    />
      {sessionExpired && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(5,6,8,0.88)', backdropFilter: 'blur(16px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div style={{ maxWidth: 340, width: '100%', background: 'linear-gradient(180deg, #15171e 0%, #0e1015 100%)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 20, padding: '28px 24px', textAlign: 'center', boxShadow: '0 24px 64px rgba(0,0,0,0.7)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
            <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'rgba(255,94,0,0.12)', border: '1px solid rgba(255,94,0,0.28)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ff7a29' }}>
              <AlertTriangle size={24} />
            </div>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#fff', letterSpacing: '-0.02em' }}>Sessão expirada</h3>
            <p style={{ margin: 0, fontSize: 13, color: '#8b919e', lineHeight: 1.5 }}>
              Por segurança, sua sessão foi encerrada. Entre novamente para carregar seu saldo e cartão.
            </p>
            <button
              onClick={async () => {
                setSessionExpired(false);
                await handleLogout();
              }}
              className="fintech-btn-primary"
              style={{ width: '100%', padding: '13px 16px', fontSize: 14, fontWeight: 600, borderRadius: 12, cursor: 'pointer', marginTop: 4 }}
            >
              Entrar novamente
            </button>
          </div>
        </div>
      )}
    </>
  );
}

// ─── Biometrics Authentication Screen ──────────────────────────────────────────
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function _BiometricsAuthScreen({
  userId,
  onSuccess,
  onLogout,
  addLog,
}: {
  userId: string;
  onSuccess: () => void;
  onLogout: () => void;
  addLog: (type: any, msg: string) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const triggerAuth = async () => {
    setLoading(true);
    setError('');
    try {
      // 1. Get authentication options
      const optRes = await fetch('/api/sumsub-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'webauthn-login-options', userId }),
      });
      const options = await optRes.json();
      if (!optRes.ok) throw new Error(options.error || 'Erro ao iniciar login biométrico.');

      // 2. start authentication with browser WebAuthn API
      const { startAuthentication } = await import('@simplewebauthn/browser');
      const authResult = await startAuthentication({ optionsJSON: options });

      // 3. verify authentication response on backend
      const verRes = await fetch('/api/sumsub-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'webauthn-verify-login', userId, credential: authResult }),
      });
      const verData = await verRes.json();
      if (!verRes.ok) throw new Error(verData.error || 'Verificação biométrica inválida.');

      onSuccess();
    } catch (err: any) {
      console.error('[WebAuthn Login] Error:', err);
      setError(err.message || 'Falha na autenticação biométrica.');
      addLog('error', err.message || 'Falha na autenticação biométrica.');
      // Auto logout on verification failure
      setTimeout(() => {
        onLogout();
      }, 2500);
    } finally {
      setLoading(false);
    }
  };

  // Auto trigger biometric prompt on mount
  useEffect(() => {
    triggerAuth();
  }, []);

  return (
    <div className="kast-backdrop" style={{ background: '#000000' }}>
      <div className="kast-phone-frame" style={{ background: '#000000', border: '8px solid rgba(255, 255, 255, 0.03)' }}>
        <div className="kast-dynamic-island" />
        <div className="kast-screen fade-in" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', padding: '48px 24px', background: '#000000' }}>
          
          <div style={{ textAlign: 'center', width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px', marginBottom: '40px' }}>
            <img 
              src="/korepay-logo.png" 
              alt="KorePay" 
              style={{ width: '160px', height: 'auto', marginBottom: '16px' }}
            />
            
            <div style={{
              width: '64px', height: '64px', borderRadius: '50%',
              background: 'rgba(255, 94, 0, 0.08)',
              border: '1px solid rgba(255, 94, 0, 0.25)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '28px', color: '#ff6600', margin: '8px 0',
              boxShadow: '0 0 24px rgba(255, 94, 0, 0.15)',
            }}>
              🪪
            </div>

            <h3 style={{ fontSize: '18px', fontWeight: 800, color: '#fff', margin: '8px 0 2px', fontFamily: 'var(--font-display)' }}>Dispositivo Confiável</h3>
            <p style={{ fontSize: '12px', color: 'rgba(255, 255, 255, 0.45)', lineHeight: 1.5, maxWidth: 240, margin: '0 auto', fontFamily: 'var(--font-sans)' }}>
              Por favor, confirme seu acesso usando a autenticação biométrica deste dispositivo.
            </p>
          </div>

          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
            {error ? (
              <div style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.25)', borderRadius: '12px', padding: '12px', width: '100%', maxWidth: '280px', color: '#ef4444', fontSize: '12px', fontWeight: 600, textAlign: 'center' }}>
                ❌ {error} <br/>
                <span style={{ fontSize: '10px', opacity: 0.8, fontWeight: 500 }}>Fazendo logout automático...</span>
              </div>
            ) : (
              <button
                onClick={triggerAuth}
                disabled={loading}
                className="fintech-btn-primary"
                style={{
                  width: '100%', maxWidth: '280px', padding: '16px',
                  fontSize: '14px',
                  cursor: loading ? 'not-allowed' : 'pointer',
                  opacity: loading ? 0.6 : 1,
                }}
              >
                {loading ? 'Confirmando...' : 'Autenticar com Face ID / PIN'}
              </button>
            )}

            <button
              onClick={onLogout}
              style={{
                background: 'none', border: 'none',
                color: 'rgba(255, 255, 255, 0.4)', fontSize: '11px',
                cursor: 'pointer', fontFamily: 'var(--font-sans)',
                marginTop: '14px',
              }}
            >
              Cancelar e Sair
            </button>
          </div>

        </div>
      </div>
    </div>
  );
}

// ─── Login Screen ─────────────────────────────────────────────────────────────

const OTP_SESSION_KEY = 'korepay_email_otp_pending';
const OTP_SESSION_TTL_MS = 15 * 60 * 1000;

function readPendingOtpSession(): { email: string } | null {
  try {
    const raw = sessionStorage.getItem(OTP_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.email || !parsed?.ts || Date.now() - Number(parsed.ts) > OTP_SESSION_TTL_MS) {
      sessionStorage.removeItem(OTP_SESSION_KEY);
      return null;
    }
    return { email: String(parsed.email) };
  } catch {
    return null;
  }
}

function LoginScreen({
  appId,
  onLogin,
  onOpenSettings
}: {
  appId: string;
  onLogin: (opts?: any) => void;
  onOpenSettings: () => void;
}) {
  void onOpenSettings;
  const { sendCode, loginWithCode } = useLoginWithEmail();
  const { initOAuth } = useLoginWithOAuth();

  const tgInitData = typeof window !== 'undefined' ? String((window as any).Telegram?.WebApp?.initData || '') : '';
  const hasTgMiniApp = Boolean(tgInitData);

  const pendingOtp = readPendingOtpSession();
  const [authView, setAuthView] = useState<'landing' | 'email' | 'code'>(pendingOtp ? 'code' : 'landing');
  const [emailInput, setEmailInput] = useState(pendingOtp?.email || '');
  const [otpInput, setOtpInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [tgLoading, setTgLoading] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const otpSubmitLockRef = useRef(false);

  const [savedPref, setSavedPref] = useState<{ method: 'email' | 'google' | 'telegram' | 'wallet'; hint?: string } | null>(() => {
    try {
      const raw = localStorage.getItem('korepay_login_pref');
      if (!raw) return null;
      if (raw === 'email' || raw === 'google' || raw === 'telegram' || raw === 'wallet') {
        return { method: raw };
      }
      const parsed = JSON.parse(raw);
      return parsed?.method ? parsed : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!appId || appId === 'simulation') return;
    let cancelled = false;
    fetch(`https://auth.privy.io/api/v1/apps/${encodeURIComponent(appId)}`, {
      headers: { 'privy-app-id': appId }
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d && typeof d.google_oauth === 'boolean') {
          setGoogleEnabled(d.google_oauth);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [appId]);

  useEffect(() => {
    if (savedPref) return;
    const tgId = String((window as any).Telegram?.WebApp?.initDataUnsafe?.user?.id || '');
    if (!tgId) return;
    fetch(`/api/rain-gateway?action=get-login-hint&telegramId=${encodeURIComponent(tgId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.found && d?.method) {
          const p = { method: d.method, hint: d.hint || '' };
          setSavedPref(p);
          try { localStorage.setItem('korepay_login_pref', JSON.stringify(p)); } catch {}
        }
      })
      .catch(() => {});
  }, [savedPref]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  // Autenticação nativa do Telegram Mini App via initData (nunca abre oauth.telegram.org)
  const handleNativeTelegramLogin = () => {
    if (!tgInitData) {
      setAuthView('email');
      return;
    }
    setTgLoading(true);
    try {
      sessionStorage.removeItem(OTP_SESSION_KEY);
      localStorage.removeItem('korepay_disable_tg_autologin');
      localStorage.setItem('korepay_login_pref', JSON.stringify({ method: 'telegram', hint: savedPref?.hint || '' }));
    } catch {}
    const url = new URL(window.location.href);
    url.searchParams.set('_tg', String(Date.now()));
    url.hash = `tgWebAppData=${encodeURIComponent(tgInitData)}`;
    window.location.replace(url.toString());
  };

  const handleSendEmailCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const rawInput = emailInput.trim().toLowerCase();
    const isEmailFormat = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rawInput);
    const cleanHandle = rawInput.replace(/^@/, '');

    if (!isEmailFormat && !/^[a-z0-9._-]{2,30}$/.test(cleanHandle)) {
      setAuthError('Digite um e-mail válido ou seu @username.');
      return;
    }
    setAuthError('');
    setAuthBusy(true);
    try {
      let targetEmail = rawInput;
      if (!isEmailFormat) {
        const resUser = await fetch(`/api/rain-gateway?action=resolve-username-email&username=${encodeURIComponent(cleanHandle)}`);
        const dataUser = await resUser.json().catch(() => ({}));
        if (!resUser.ok || !dataUser.email) {
          throw new Error(dataUser.error || 'Não foi possível localizar o e-mail deste @username.');
        }
        targetEmail = dataUser.email;
      }

      localStorage.setItem('korepay_disable_tg_autologin', '1');
      await sendCode({ email: targetEmail });
      setEmailInput(targetEmail);
      setOtpInput('');
      setResendCooldown(30);
      try {
        sessionStorage.setItem(OTP_SESSION_KEY, JSON.stringify({ email: targetEmail, ts: Date.now() }));
      } catch {}
      setAuthView('code');
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      if (/too many|rate|limit/i.test(msg)) {
        setAuthError('Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.');
      } else {
        setAuthError(msg || 'Não foi possível enviar o código agora. Verifique seu e-mail e tente novamente.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const submitOtpCode = async (rawCode: string) => {
    const cleanCode = rawCode.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setAuthError('Digite os 6 dígitos enviados para o seu e-mail.');
      return;
    }
    if (otpSubmitLockRef.current || authBusy) return;
    otpSubmitLockRef.current = true;
    setAuthError('');
    setAuthBusy(true);
    try {
      await loginWithCode({ code: cleanCode });
      try { sessionStorage.removeItem(OTP_SESSION_KEY); } catch {}
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      if (/invalid|incorrect|expired|not match/i.test(msg)) {
        setAuthError('Código inválido ou expirado. Confira o código ou peça um novo envio.');
      } else {
        setAuthError(msg || 'Falha ao validar o código. Tente novamente.');
      }
    } finally {
      otpSubmitLockRef.current = false;
      setAuthBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (authBusy) return;
    setAuthError('');
    if (hasTgMiniApp) {
      setAuthError('O login com Google pode ser bloqueado dentro do navegador do Telegram. Use seu e-mail abaixo (mesma conta vinculada) ou abra no Safari/Chrome.');
      return;
    }
    setAuthBusy(true);
    try {
      localStorage.setItem('korepay_disable_tg_autologin', '1');
      await initOAuth({ provider: 'google' });
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      if (/not allowed/i.test(msg)) {
        setAuthError('Login com Google temporariamente indisponível. Entre usando seu e-mail.');
      } else {
        setAuthError(msg || 'Não foi possível iniciar o login com Google.');
      }
      setAuthBusy(false);
    }
  };

  const effectivePref = savedPref && (savedPref.method !== 'telegram' || hasTgMiniApp) ? savedPref : null;
  const methodLabel =
    effectivePref?.method === 'google' ? 'Google'
      : effectivePref?.method === 'email' ? 'E-mail'
        : effectivePref?.method === 'telegram' ? 'Telegram'
          : effectivePref?.method === 'wallet' ? 'Carteira'
            : '';

  const handlePrimaryClick = () => {
    setAuthError('');
    if (effectivePref?.method === 'telegram') {
      handleNativeTelegramLogin();
    } else if (effectivePref?.method === 'google' && googleEnabled) {
      handleGoogleLogin();
    } else if (effectivePref?.method === 'wallet') {
      try { localStorage.setItem('korepay_disable_tg_autologin', '1'); } catch {}
      onLogin({ loginMethods: ['wallet'] });
    } else {
      setAuthView('email');
    }
  };

  return (
    <div className="kast-backdrop" style={{ background: '#050506' }}>
      <style>{`
        @keyframes kp-fade-in {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes kp-card-3d {
          0%, 100% { transform: perspective(900px) rotateX(4deg) rotateY(-8deg) translateY(0px); }
          50% { transform: perspective(900px) rotateX(-3deg) rotateY(8deg) translateY(-6px); }
        }
        @keyframes kp-sheen {
          0% { transform: translateX(-140%) skewX(-22deg); }
          45%, 100% { transform: translateX(240%) skewX(-22deg); }
        }
        .kp-login-cta {
          transition: opacity .15s ease, transform .15s ease;
        }
        .kp-login-cta:hover {
          opacity: 0.94;
        }
        .kp-login-cta:active {
          transform: scale(0.985);
        }
      `}</style>
      <div className="kast-phone-frame" style={{ background: '#050506', border: '8px solid rgba(255, 255, 255, 0.03)', position: 'relative', overflow: 'hidden' }}>
        <div className="kast-dynamic-island" />

        <div
          className="kast-screen hide-scrollbar"
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            padding: '32px 26px',
            background: '#050506',
            height: '100%',
            gap: '24px',
            overflowY: 'auto',
            animation: 'kp-fade-in 0.4s ease-out both'
          }}
        >
          {/* Logo */}
          <img
            src="/korepay-logo.png"
            alt="KorePay"
            style={{ width: '126px', height: 'auto', flexShrink: 0 }}
          />

          {authView === 'landing' && (
            <>
              {/* Official Orange KorePay Card */}
              <div style={{ perspective: '900px' }}>
                <div style={{
                  width: 256,
                  height: 158,
                  borderRadius: 16,
                  padding: '15px 17px',
                  backgroundImage: "url('/kore-card-bg.jpg')",
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  boxShadow: '0 24px 48px rgba(0, 0, 0, 0.7), 0 8px 24px rgba(255, 94, 0, 0.2)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'flex-end',
                  position: 'relative',
                  overflow: 'hidden',
                  animation: 'kp-card-3d 6.5s ease-in-out infinite',
                  transformStyle: 'preserve-3d'
                }}>
                  <div style={{
                    position: 'absolute',
                    inset: 0,
                    width: '45%',
                    background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.22), transparent)',
                    animation: 'kp-sheen 5.5s ease-in-out infinite',
                    pointerEvents: 'none'
                  }} />
                  <div style={{ position: 'relative', zIndex: 1 }}>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 13, fontWeight: 600, letterSpacing: '0.16em', color: '#ffffff', marginBottom: 4, textShadow: '0 1px 3px rgba(0,0,0,0.3)' }}>
                      •••• •••• •••• 2837
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10, color: 'rgba(255,255,255,0.88)', fontWeight: 600 }}>
                      <span>USD</span>
                      <span>Apple Pay</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Editorial Typography */}
              <div style={{ textAlign: 'center', maxWidth: 276 }}>
                <h1 style={{ fontSize: 22, fontWeight: 700, color: '#ffffff', letterSpacing: '-0.03em', lineHeight: 1.18, margin: '0 0 8px' }}>
                  Sua conta global em dólar digital.
                </h1>
                <p style={{ fontSize: 13, color: '#7c828f', lineHeight: 1.5, margin: 0, fontWeight: 400 }}>
                  Deposite em USDT e pague no mundo todo com cartão Visa.
                </p>
              </div>

              <div style={{ width: '100%', maxWidth: '286px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                {effectivePref && (
                  <div style={{ fontSize: 11.5, color: '#A1A1AA', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '999px', padding: '4px 12px' }}>
                    Último acesso: <strong style={{ color: '#FAFAFA' }}>{methodLabel}</strong>{effectivePref.hint ? ` (${effectivePref.hint})` : ''}
                  </div>
                )}

                {authError && (
                  <div style={{ width: '100%', padding: '10px 12px', borderRadius: 11, background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.28)', color: '#FCA5A5', fontSize: 12, lineHeight: 1.45, textAlign: 'center', boxSizing: 'border-box' }}>
                    {authError}
                  </div>
                )}

                <button
                  id="login-btn"
                  type="button"
                  disabled={tgLoading || authBusy}
                  onClick={handlePrimaryClick}
                  className="fintech-btn-primary kp-login-cta"
                  style={{
                    width: '100%',
                    padding: '15px 18px',
                    fontSize: '14.5px',
                    fontWeight: 600,
                    letterSpacing: '-0.01em',
                    borderRadius: '13px',
                    cursor: tgLoading || authBusy ? 'wait' : 'pointer',
                    opacity: tgLoading || authBusy ? 0.75 : 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8
                  }}
                >
                  <span>
                    {tgLoading
                      ? 'Conectando ao Telegram...'
                      : effectivePref
                        ? `Continuar com ${methodLabel}`
                        : 'Entrar com E-mail'}
                  </span>
                  {!tgLoading && <ArrowRight size={16} />}
                </button>

                {googleEnabled && effectivePref?.method !== 'google' && !hasTgMiniApp && (
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={handleGoogleLogin}
                    style={{
                      width: '100%',
                      padding: '12px 16px',
                      fontSize: '13.5px',
                      fontWeight: 600,
                      borderRadius: '12px',
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.12)',
                      color: '#FAFAFA',
                      cursor: authBusy ? 'wait' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8
                    }}
                  >
                    Continuar com Google
                  </button>
                )}

                {hasTgMiniApp && effectivePref?.method !== 'telegram' && (
                  <button
                    type="button"
                    disabled={tgLoading}
                    onClick={handleNativeTelegramLogin}
                    style={{
                      width: '100%',
                      padding: '12px 16px',
                      fontSize: '13px',
                      fontWeight: 600,
                      borderRadius: '12px',
                      background: 'rgba(255,255,255,0.05)',
                      border: '1px solid rgba(255,255,255,0.12)',
                      color: '#FAFAFA',
                      cursor: tgLoading ? 'wait' : 'pointer',
                    }}
                  >
                    Entrar com Telegram
                  </button>
                )}

                <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 2 }}>
                  {effectivePref && effectivePref.method !== 'email' && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthError('');
                        setAuthView('email');
                      }}
                      style={{ background: 'transparent', border: 'none', color: '#A1A1AA', fontSize: 12, textDecoration: 'underline', cursor: 'pointer', padding: '2px 4px' }}
                    >
                      Entrar com E-mail
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthError('');
                      try { localStorage.setItem('korepay_disable_tg_autologin', '1'); } catch {}
                      onLogin({ loginMethods: ['wallet'] });
                    }}
                    style={{ background: 'transparent', border: 'none', color: '#7c828f', fontSize: 12, cursor: 'pointer', padding: '2px 4px' }}
                  >
                    Usar carteira Web3
                  </button>
                </div>
              </div>
            </>
          )}

          {authView === 'email' && (
            <form
              onSubmit={handleSendEmailCode}
              style={{
                width: '100%',
                maxWidth: '300px',
                background: '#111215',
                border: '1px solid rgba(255,255,255,0.09)',
                borderRadius: 20,
                padding: '22px 18px',
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                boxSizing: 'border-box',
                animation: 'kp-fade-in 0.2s ease-out both'
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setAuthError('');
                  setAuthView('landing');
                }}
                style={{
                  alignSelf: 'flex-start',
                  background: 'rgba(255,255,255,0.05)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  color: '#D4D4D8',
                  borderRadius: 999,
                  padding: '5px 11px 5px 8px',
                  fontSize: 12,
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  cursor: 'pointer'
                }}
              >
                <ArrowLeft size={14} /> Voltar
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 38, height: 38, borderRadius: 11, background: 'rgba(255,102,0,0.14)', border: '1px solid rgba(255,102,0,0.28)', color: '#FF6B2B', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Mail size={18} />
                </div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: '#FAFAFA' }}>Entrar com e-mail</div>
                  <div style={{ fontSize: 12, color: '#8C929C', marginTop: 1 }}>Enviaremos um código de 6 dígitos</div>
                </div>
              </div>

              <input
                id="kore-email-input"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoFocus
                placeholder="seuemail@exemplo.com"
                value={emailInput}
                onChange={(e) => {
                  setEmailInput(e.target.value);
                  if (authError) setAuthError('');
                }}
                style={{
                  width: '100%',
                  height: 48,
                  borderRadius: 12,
                  border: '1px solid rgba(255,255,255,0.14)',
                  background: '#08090b',
                  color: '#FAFAFA',
                  padding: '0 14px',
                  fontSize: 16,
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />

              {authError && (
                <div style={{ fontSize: 12, color: '#FCA5A5', background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: 10, padding: '8px 10px', lineHeight: 1.4 }}>
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authBusy || !emailInput.trim()}
                className="fintech-btn-primary kp-login-cta"
                style={{
                  width: '100%',
                  height: 48,
                  borderRadius: 12,
                  fontSize: 14.5,
                  fontWeight: 700,
                  cursor: authBusy || !emailInput.trim() ? 'not-allowed' : 'pointer',
                  opacity: authBusy || !emailInput.trim() ? 0.65 : 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8
                }}
              >
                {authBusy ? <><Loader2 size={16} className="spin" /> Enviando código...</> : <>Enviar código <ArrowRight size={16} /></>}
              </button>
            </form>
          )}

          {authView === 'code' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitOtpCode(otpInput);
              }}
              style={{
                width: '100%',
                maxWidth: '300px',
                background: '#111215',
                border: '1px solid rgba(255,255,255,0.09)',
                borderRadius: 20,
                padding: '22px 18px',
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                boxSizing: 'border-box',
                animation: 'kp-fade-in 0.2s ease-out both'
              }}
            >
              <button
                type="button"
                onClick={() => {
                  try { sessionStorage.removeItem(OTP_SESSION_KEY); } catch {}
                  setAuthError('');
                  setOtpInput('');
                  setAuthView('email');
                }}
                style={{
                  alignSelf: 'flex-start',
                  background: 'rgba(255,255,255,0.05)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  color: '#D4D4D8',
                  borderRadius: 999,
                  padding: '5px 11px 5px 8px',
                  fontSize: 12,
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  cursor: 'pointer'
                }}
              >
                <ArrowLeft size={14} /> Alterar e-mail
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 38, height: 38, borderRadius: 11, background: 'rgba(255,102,0,0.14)', border: '1px solid rgba(255,102,0,0.28)', color: '#FF6B2B', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <KeyRound size={18} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 16, fontWeight: 700, color: '#FAFAFA' }}>Digite o código</div>
                  <div style={{ fontSize: 12, color: '#8C929C', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    Enviado para <strong style={{ color: '#E4E4E7' }}>{emailInput}</strong>
                  </div>
                </div>
              </div>

              <input
                id="kore-otp-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={6}
                placeholder="000000"
                value={otpInput}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                  setOtpInput(digits);
                  if (authError) setAuthError('');
                  if (digits.length === 6) {
                    submitOtpCode(digits);
                  }
                }}
                style={{
                  width: '100%',
                  height: 52,
                  borderRadius: 12,
                  border: '1px solid rgba(255,255,255,0.16)',
                  background: '#08090b',
                  color: '#FAFAFA',
                  textAlign: 'center',
                  fontSize: 22,
                  fontWeight: 700,
                  fontFamily: 'var(--font-mono)',
                  letterSpacing: '0.32em',
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />

              {authError && (
                <div style={{ fontSize: 12, color: '#FCA5A5', background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: 10, padding: '8px 10px', lineHeight: 1.4 }}>
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authBusy || otpInput.replace(/\D/g, '').length !== 6}
                className="fintech-btn-primary kp-login-cta"
                style={{
                  width: '100%',
                  height: 48,
                  borderRadius: 12,
                  fontSize: 14.5,
                  fontWeight: 700,
                  cursor: authBusy || otpInput.replace(/\D/g, '').length !== 6 ? 'not-allowed' : 'pointer',
                  opacity: authBusy || otpInput.replace(/\D/g, '').length !== 6 ? 0.65 : 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8
                }}
              >
                {authBusy ? <><Loader2 size={16} className="spin" /> Validando...</> : 'Confirmar e entrar'}
              </button>

              <button
                type="button"
                disabled={authBusy || resendCooldown > 0}
                onClick={() => handleSendEmailCode()}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: resendCooldown > 0 ? '#71717A' : '#FF8E53',
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: resendCooldown > 0 ? 'default' : 'pointer',
                  padding: '2px 4px'
                }}
              >
                {resendCooldown > 0 ? `Reenviar código em ${resendCooldown}s` : 'Reenviar código'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
