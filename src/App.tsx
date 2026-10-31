import React, { useState, useEffect, useCallback } from 'react';
import { Loader2, AlertTriangle } from 'lucide-react';
import { usePrivy, useWallets } from '@privy-io/react-auth';
import { PrivyProviderWrapper } from './components/PrivyProviderWrapper';
import { Dashboard } from './components/Dashboard';
import { AdminDashboard } from './components/AdminDashboard';
import { KYCScreen } from './components/KYCScreen';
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

  return (
    <>
      {isSettingsOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: '#111', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 20, padding: 28, width: 340, color: '#fff', fontFamily: 'Inter, sans-serif' }}>
            <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 20 }}>⚙️ Configurações</div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', marginBottom: 20 }}>
              Privy App ID: <code style={{ color: '#00e5a3' }}>{privyAppId?.slice(0, 16)}...</code>
            </div>
            <button onClick={() => setIsSettingsOpen(false)}
              style={{ width: '100%', padding: '12px', background: '#00e5a3', border: 'none', borderRadius: 12, color: '#000', fontWeight: 700, cursor: 'pointer', fontSize: 14 }}>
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
          <ShiftPayApp onOpenSettings={() => setIsSettingsOpen(true)} />
        </PrivyProviderWrapper>
      </ErrorBoundary>
    </>
  );
};

// ─── Main App (inside Privy) ──────────────────────────────────────────────────

function ShiftPayApp({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { login, logout, authenticated, user, ready, exportWallet } = usePrivy();
  const { wallets } = useWallets();

  // ── State ──────────────────────────────────────────────────────────────────
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [ledger, setLedger] = useState<LedgerData>({ balance: { available: 0, pending: 0, total: 0 }, transactions: [] });
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [kycStatus, setKycStatus] = useState<string | null>(null);
  const [_webauthnAuthenticated, setWebauthnAuthenticated] = useState<boolean>(false);
  const [currentPath] = useState(window.location.pathname);

  // ── Admin route detection ──────────────────────────────────────────────────
  const isAttemptingAdmin = currentPath === '/admin' || currentPath.startsWith('/admin');
  const isAdminUser = user?.email?.address === 'lucas@simoes.tec.br';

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

  // ── Session setup on login ─────────────────────────────────────────────────
  const loadSession = useCallback(async () => {
    if (!authenticated || !ready || !user) return;
    const email = user.email?.address || user.id || '';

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

    // Fetch KYC status and bootstrap ledger
    let dbUsername = '';
    let hasPasskey = false;
    let dbKycStatus = 'PENDING';
    try {
      const kycRes = await fetch('/api/sumsub-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'get-kyc-token', userId: user.id, email, solanaAddress }),
      });
      const kycData = await kycRes.json();
      dbUsername = kycData.username || '';
      hasPasskey = !!kycData.hasPasskey;
      dbKycStatus = kycData.kycStatus || 'PENDING';
      
      // If user doesn't have a passkey yet, bypass the biometric verification gate
      setWebauthnAuthenticated(!hasPasskey);

      const localSkip = localStorage.getItem(`shiftpay_kyc_skipped_${user.id}`);
      const agreementsAccepted = localStorage.getItem(`shiftpay_agreements_accepted_${user.id}`);
      if (localSkip === 'true') {
        setKycStatus('SKIPPED');
      } else if (dbKycStatus === 'APPROVED' && agreementsAccepted !== 'true') {
        setKycStatus('PENDING_AGREEMENT');
      } else {
        setKycStatus(dbKycStatus);
      }
    } catch (err: any) {
      console.warn('[KYC check]', err.message);
      setKycStatus('PENDING');
      setWebauthnAuthenticated(true); // fallback
    }

    const appUser: AppUser = {
      userId: user.id,
      email,
      solanaAddress,
      username: dbUsername || undefined,
      hasPasskey,
    };

    setCurrentUser(appUser);

    // Bootstrap ledger
    await fetchLedger(user.id);
  }, [authenticated, ready, user?.id, wallets, fetchLedger]);

  useEffect(() => {
    if (!authenticated || !ready || !user) {
      setCurrentUser(null);
      setKycStatus(null);
      return;
    }
    loadSession();
  }, [authenticated, ready, user?.id, loadSession]);

  // ── Auto-polling for deposits (every 10 seconds) ───────────────────────────
  useEffect(() => {
    if (!authenticated || !currentUser || !currentUser.solanaAddress) return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/rain-gateway?action=check-user-deposits&userId=${encodeURIComponent(currentUser.userId)}&userAddress=${encodeURIComponent(currentUser.solanaAddress)}`);
        if (res.ok) {
          const data = await res.json();
          if (data.swept) {
            console.log('[Auto-check] Deposit detected and swept automatically!');
            fetchLedger(currentUser.userId);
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

  // ── Not ready yet ──────────────────────────────────────────────────────────
  if (!ready) {
    return (
      <div style={{ minHeight: '100vh', background: '#050505', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Loader2 size={32} color="#00e5a3" style={{ animation: 'spin 1s linear infinite' }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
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

  // ── KYC Gate ──────────────────────────────────────────────────────────────
  if (kycStatus === null) {
    return (
      <div className="kast-backdrop">
        <div className="kast-phone-frame">
          <div className="kast-dynamic-island" />
          <div className="kast-screen" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Loader2 size={28} color="#00e5a3" style={{ animation: 'spin 1s linear infinite' }} />
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          </div>
        </div>
      </div>
    );
  }

  if (kycStatus !== 'APPROVED' && kycStatus !== 'SKIPPED') {
    return (
      <KYCScreen
        userId={user!.id}
        userEmail={user?.email?.address || ''}
        initialUsername={currentUser?.username}
        onApproved={async () => {
          await loadSession();
          setKycStatus('APPROVED');
        }}
        onLogout={handleLogout}
        onSkip={() => {
          localStorage.setItem(`shiftpay_kyc_skipped_${user!.id}`, 'true');
          setKycStatus('SKIPPED');
        }}
      />
    );
  }

  // ── Dashboard ──────────────────────────────────────────────────────────────
  if (!currentUser) {
    return (
      <div className="kast-backdrop">
        <div className="kast-phone-frame">
          <div className="kast-dynamic-island" />
          <div className="kast-screen" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Loader2 size={28} color="#00e5a3" style={{ animation: 'spin 1s linear infinite' }} />
          </div>
        </div>
      </div>
    );
  }

  // TEMP: biometrics gate disabled during production testing
  // if (!webauthnAuthenticated && currentUser.hasPasskey) {
  //   return (
  //     <BiometricsAuthScreen
  //       userId={currentUser.userId}
  //       onSuccess={() => setWebauthnAuthenticated(true)}
  //       onLogout={handleLogout}
  //       addLog={addLog}
  //     />
  //   );
  // }

  const handleStartKYC = () => {
    localStorage.removeItem(`shiftpay_kyc_skipped_${user!.id}`);
    setKycStatus('PENDING');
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
              src="https://id-preview--3cf84c80-9364-4ed2-8565-899d07c18cf6.lovable.app/__l5e/assets-v1/6136dd71-ae06-42f4-8c04-006623eae28e/shiftpay.png" 
              alt="ShiftPay" 
              style={{ width: '150px', height: 'auto', filter: 'invert(1)', marginBottom: '16px' }}
            />
            
            <div style={{
              width: '64px', height: '64px', borderRadius: '50%',
              background: 'rgba(0, 229, 163, 0.06)',
              border: '1px solid rgba(0, 229, 163, 0.15)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '28px', color: '#00e5a3', margin: '8px 0',
              boxShadow: '0 0 24px rgba(0, 229, 163, 0.1)',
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
                style={{
                  width: '100%', maxWidth: '280px', padding: '16px',
                  background: 'linear-gradient(135deg, #00e5a3, #00b87c)',
                  border: 'none', borderRadius: 16,
                  color: '#000', fontSize: '14px', fontWeight: 800,
                  cursor: 'pointer', fontFamily: 'var(--font-display)',
                  boxShadow: '0 4px 20px rgba(0,229,163,0.3)',
                  transition: 'all 0.2s',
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
              src="https://id-preview--3cf84c80-9364-4ed2-8565-899d07c18cf6.lovable.app/__l5e/assets-v1/6136dd71-ae06-42f4-8c04-006623eae28e/shiftpay.png" 
              alt="ShiftPay" 
              style={{ width: '160px', height: 'auto', marginBottom: '8px', filter: 'invert(1)' }}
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
              style={{
                width: '100%', maxWidth: '280px', padding: '16px',
                background: 'linear-gradient(135deg, #00e5a3, #00b87c)',
                border: 'none', borderRadius: 16,
                color: '#000', fontSize: 15, fontWeight: 800,
                cursor: 'pointer', fontFamily: 'var(--font-display)',
                boxShadow: '0 4px 20px rgba(0,229,163,0.3)',
                transition: 'all 0.2s'
              }}
            >
              Entrar com Email ou Google
            </button>
            
            <button
              onClick={onOpenSettings}
              style={{
                background: 'none', border: 'none',
                color: 'rgba(255, 255, 255, 0.4)', fontSize: 11,
                cursor: 'pointer', fontFamily: 'var(--font-sans)',
                marginTop: '10px'
              }}
            >
              Configurações do SDK (Sandbox)
            </button>
          </div>

        </div>
      </div>
    </div>
  );
}
