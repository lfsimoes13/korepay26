import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Loader2, AlertTriangle } from 'lucide-react';
import { usePrivy, useWallets } from '@privy-io/react-auth';
import { PrivyProviderWrapper } from './components/PrivyProviderWrapper';
import { Dashboard } from './components/Dashboard';
import { AdminDashboard } from './components/AdminDashboard';
import { KYCScreen } from './components/KYCScreen';
import { KorePayLoader } from './components/KorePayLoader';
import { DashboardSkeleton } from './components/Skeletons';
import type { AppUser, LedgerData, Transaction } from './types';
import { getSolanaKeypair } from './utils/solanaWeb3';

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

  useEffect(() => {
    // Keep-warm ping para o webhook da Rain (evita cold start ao passar o cartão na maquininha)
    const pingWebhook = () => {
      fetch('/api/rain-webhook?ping=1').catch(() => {});
    };
    pingWebhook();
    const interval = setInterval(pingWebhook, 3 * 60 * 1000); // a cada 3 minutos
    return () => clearInterval(interval);
  }, []);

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
        <div style={{ padding: 40, textAlign: 'center', background: '#050505', minHeight: '100vh', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <AlertTriangle size={48} color="#e53e3e" style={{ marginBottom: 20 }} />
          <h1 style={{ fontSize: 24, fontWeight: 600, marginBottom: 12 }}>Erro ao Inicializar</h1>
          <p style={{ color: 'rgba(255,255,255,0.5)', maxWidth: 400, fontSize: 14, lineHeight: 1.6 }}>
            Verifique o VITE_PRIVY_APP_ID nas variáveis de ambiente.
          </p>
        </div>
      }>
        <PrivyProviderWrapper appId={privyAppId}>
          <KorePayApp onOpenSettings={() => setIsSettingsOpen(true)} />
        </PrivyProviderWrapper>
      </ErrorBoundary>
    </>
  );
};

// ─── Main App (inside Privy) ──────────────────────────────────────────────────

function KorePayApp({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { login, logout, authenticated, user, ready, exportWallet } = usePrivy();
  const { wallets } = useWallets();

  // ── State ──────────────────────────────────────────────────────────────────
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [ledger, setLedger] = useState<LedgerData>({ balance: { available: 0, pending: 0, total: 0 }, transactions: [] });
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [kycStatus, setKycStatus] = useState<string | null>(null);
  const [isKycModalOpen, setIsKycModalOpen] = useState(false);
  const lastLoadedUserIdRef = useRef<string | null>(null);
  const [_webauthnAuthenticated, setWebauthnAuthenticated] = useState<boolean>(false);
  const [currentPath] = useState(window.location.pathname);
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSplashDone(true);
    }, 3000);
    return () => clearTimeout(timer);
  }, []);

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

    // Derive deterministic TRON deposit address from backend
    let tronAddress = '';
    try {
      const tronRes = await fetch(`/api/rain-gateway?action=get-user-tron-address&userId=${encodeURIComponent(user.id)}`);
      if (tronRes.ok) {
        const tData = await tronRes.json();
        tronAddress = tData.tronAddress || '';
      }
    } catch (e) {
      console.warn('[TRON Address fetch error]:', e);
    }

    // Fetch KYC status and bootstrap ledger
    let dbUsername = '';
    let dbFullName = '';
    let dbEmail = '';
    let hasPasskey = false;
    let dbKycStatus = 'PENDING';
    try {
      const tgUserOnLoad = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp?.initDataUnsafe?.user : null;
      const kycRes = await fetch('/api/sumsub-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          action: 'get-kyc-token', 
          userId: user.id, 
          email, 
          solanaAddress,
          tronAddress,
          telegramId: tgUserOnLoad?.id,
          telegramUsername: tgUserOnLoad?.username
        }),
      });
      const kycData = await kycRes.json();
      dbUsername = kycData.username || '';
      dbFullName = kycData.fullName || '';
      dbEmail = kycData.email || kycData.real_email || '';
      hasPasskey = !!kycData.hasPasskey;
      dbKycStatus = kycData.kycStatus || 'PENDING';
      
      // If user doesn't have a passkey yet, or if in Telegram/iframe, bypass the biometric verification gate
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
    } catch (err: any) {
      console.warn('[KYC check]', err.message);
      setKycStatus('PENDING');
      setWebauthnAuthenticated(true); // fallback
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
    };

    setCurrentUser(appUser);

    // Bootstrap ledger
    await fetchLedger(user.id);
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

  // ── Auto-polling for deposits (every 10 seconds) ───────────────────────────
  useEffect(() => {
    if (!authenticated || !currentUser || !currentUser.solanaAddress) return;

    const interval = setInterval(async () => {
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
    }, 10000);

    return () => clearInterval(interval);
  }, [authenticated, currentUser, fetchLedger]);

  // ── Handlers ───────────────────────────────────────────────────────────────
  const handleLogout = async () => {
    await logout();
    setCurrentUser(null);
    setKycStatus(null);
    setLedger({ balance: { available: 0, pending: 0, total: 0 }, transactions: [] });
  };

  const handleManualRefresh = () => {
    if (currentUser) fetchLedger(currentUser.userId);
  };

  const addLog = (type: 'info' | 'success' | 'error' | 'web3', msg: string) => {
    console.log(`[${type.toUpperCase()}]`, msg);
  };

  // ── Not ready yet or minimum 3s logo splash ────────────────────────────────
  if (!ready || !splashDone) {
    return <KorePayLoader />;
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
            </div>
          </div>
        </div>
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

  // ── Not authenticated — Login screen ──────────────────────────────────────
  if (!authenticated) {
    return <LoginScreen onLogin={login} onOpenSettings={onOpenSettings} />;
  }

  // ── Verificando Status / Sessão (Skeleton Loading) ──────────────────────────
  if (kycStatus === null || !currentUser) {
    return <DashboardSkeleton />;
  }

  // ── KYC Screen (Exibido APENAS sob demanda na hora do cartão) ───────────
  if (isKycModalOpen) {
    return (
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
    );
  }

  const handleStartKYC = () => {
    setIsKycModalOpen(true);
  };

  return (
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
      logAction={addLog}
    />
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

function LoginScreen({ onLogin, onOpenSettings }: { onLogin: () => void; onOpenSettings: () => void }) {
  return (
    <div className="kast-backdrop" style={{ background: '#000000' }}>
      <div className="kast-phone-frame" style={{ background: '#000000', border: '8px solid rgba(255, 255, 255, 0.03)' }}>
        <div className="kast-dynamic-island" />
        <div className="kast-screen fade-in" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', padding: '48px 24px', background: '#000000' }}>

          {/* Logo Container */}
          <div style={{ textAlign: 'center', width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px', marginBottom: '40px' }}>
            <img 
              src="/korepay-logo.png" 
              alt="KorePay" 
              style={{ width: '180px', height: 'auto', marginBottom: '12px' }}
            />
            <p style={{ fontSize: 13, color: 'var(--color-text-muted)', lineHeight: 1.6, maxWidth: 240, margin: '0 auto', fontFamily: 'var(--font-sans)' }}>
              Seu banco digital USDT na rede Solana
            </p>
          </div>

          {/* Centered CTA */}
          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', zIndex: 10 }}>
            <button
              id="login-btn"
              onClick={onLogin}
              className="fintech-btn-primary"
              style={{
                width: '100%', maxWidth: '280px', padding: '16px',
                fontSize: '15px', cursor: 'pointer'
              }}
            >
              Entrar com Email ou Google
            </button>
            
            <button
              onClick={onOpenSettings}
              style={{
                background: 'none', border: 'none',
                color: 'rgba(255, 255, 255, 0.4)', fontSize: '11px',
                cursor: 'pointer', fontFamily: 'var(--font-sans)',
                marginTop: '10px'
              }}
            >
              Configurações
            </button>
          </div>

        </div>
      </div>
    </div>
  );
}
