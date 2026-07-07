import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle, Clock, Loader2, Shield, XCircle, RefreshCw } from 'lucide-react';

declare global {
  interface Window {
    // Sumsub Web SDK builder injected via CDN script
    snsWebSdk: any;
  }
}

type KycStatus = 'LOADING' | 'SDK_READY' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'UNDER_REVIEW' | 'ERROR';

interface Props {
  userId: string;   // Privy user id (used as externalUserId in Sumsub)
  userEmail: string;
  onApproved: () => void;
  onLogout: () => void;
  onSkip?: () => void;
}

const SDN_SDK_URL = 'https://static.sumsub.com/idensic/static/sns-websdk-builder.js';

export const KYCScreen: React.FC<Props> = ({ userId, userEmail, onApproved, onLogout, onSkip }) => {
  const [status, setStatus] = useState<KycStatus>('LOADING');
  const [errorMsg, setErrorMsg] = useState('');
  const sdkRef = useRef<HTMLDivElement>(null);
  const sdkInstanceRef = useRef<any>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Fetch KYC token from our backend ──────────────────────────────────────
  const fetchKycToken = useCallback(async (): Promise<string | null> => {
    try {
      const res = await fetch('/api/sumsub-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'get-kyc-token', userId, email: userEmail }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Backend error');
      // If already approved, skip the SDK entirely
      if (data.kycStatus === 'APPROVED') {
        setStatus('APPROVED');
        setTimeout(onApproved, 1500);
        return null;
      }
      if (data.kycStatus === 'UNDER_REVIEW') {
        setStatus('UNDER_REVIEW');
        startPolling();
        return null;
      }
      return data.token as string;
    } catch (err: any) {
      setErrorMsg(err.message);
      setStatus('ERROR');
      return null;
    }
  }, [userId, userEmail, onApproved]);

  // ── Poll backend status every 8s while waiting for review ─────────────────
  const startPolling = useCallback(() => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/sumsub-gateway?action=get-kyc-status&userId=${encodeURIComponent(userId)}&email=${encodeURIComponent(userEmail)}`
        );
        const data = await res.json();
        if (data.kycStatus === 'APPROVED') {
          clearInterval(pollRef.current!);
          setStatus('APPROVED');
          setTimeout(onApproved, 1500);
        } else if (data.kycStatus === 'REJECTED') {
          clearInterval(pollRef.current!);
          setStatus('REJECTED');
        }
      } catch {/* ignore network errors during polling */}
    }, 8000);
  }, [userId, userEmail, onApproved]);

  // ── Init Sumsub Web SDK once token is available ───────────────────────────
  const initSDK = useCallback((token: string) => {
    if (!sdkRef.current || !window.snsWebSdk) return;

    sdkInstanceRef.current = window.snsWebSdk
      .init(
        token,
        // Token expired callback — refresh transparently
        async () => {
          const newToken = await fetchKycToken();
          return newToken || token;
        }
      )
      .withConf({ lang: 'pt', i18n: {} })
      .withOptions({ addViewportTag: false, adaptIframeHeight: true })
      .on('idCheck.onApplicantLoaded', () => setStatus('SDK_READY'))
      .on('idCheck.onApplicantSubmitted', () => {
        setStatus('SUBMITTED');
        startPolling();
      })
      .on('idCheck.onApplicantReviewComplete', (payload: any) => {
        const answer = payload?.reviewResult?.reviewAnswer;
        if (answer === 'GREEN') {
          setStatus('APPROVED');
          setTimeout(onApproved, 1500);
        } else {
          setStatus('REJECTED');
        }
      })
      .build();

    sdkInstanceRef.current.launch('#sumsub-websdk-container');
    setStatus('SDK_READY');
  }, [fetchKycToken, onApproved, startPolling]);

  // ── Bootstrap: load token → load SDK script → init SDK ───────────────────
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = await fetchKycToken();
      if (!token || cancelled) return;

      if (window.snsWebSdk) {
        initSDK(token);
        return;
      }
      const script = document.createElement('script');
      script.src = SDN_SDK_URL;
      script.async = true;
      script.onload = () => { if (!cancelled) initSDK(token); };
      script.onerror = () => {
        if (!cancelled) {
          setErrorMsg('Não foi possível carregar o SDK de verificação.');
          setStatus('ERROR');
        }
      };
      document.head.appendChild(script);
    })();
    return () => {
      cancelled = true;
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [fetchKycToken, initSDK]);

  // ── Status copy map ───────────────────────────────────────────────────────
  const statusMeta: Record<KycStatus, { icon: React.ReactNode; title: string; sub: string; color: string }> = {
    LOADING:      { icon: <Loader2 size={28} className="kyc-spin" />, title: 'Preparando verificação…', sub: 'Aguarde um instante.', color: '#00e5a3' },
    SDK_READY:    { icon: <Shield size={28} />, title: 'Verificação de Identidade', sub: `Para usar o ShiftPay precisamos confirmar sua identidade (AML/KYC). Leva menos de 2 minutos.`, color: '#00e5a3' },
    SUBMITTED:    { icon: <Clock size={28} />, title: 'Documentos enviados!', sub: 'Sua análise está em andamento. Você será notificado automaticamente quando aprovado.', color: '#facc15' },
    UNDER_REVIEW: { icon: <Clock size={28} />, title: 'Em análise', sub: 'Nossa equipe está revisando seus documentos. Aguarde a aprovação.', color: '#facc15' },
    APPROVED:     { icon: <CheckCircle size={28} />, title: 'Identidade verificada! ✅', sub: 'Conta liberada. Redirecionando…', color: '#00e5a3' },
    REJECTED:     { icon: <XCircle size={28} />, title: 'Verificação reprovada', sub: 'Seus documentos não foram aceitos. Você pode tentar novamente com outros documentos.', color: '#ef4444' },
    ERROR:        { icon: <XCircle size={28} />, title: 'Erro de carregamento', sub: errorMsg || 'Ocorreu um erro ao carregar o serviço de KYC.', color: '#ef4444' },
  };

  const meta = statusMeta[status];
  const showSDKContainer = status === 'LOADING' || status === 'SDK_READY';

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg,#050505 0%,#0a0a0a 50%,#060c0a 100%)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start', padding: '48px 24px 32px', fontFamily: "'Inter','system-ui',sans-serif" }}>

      {/* Logo + Brand */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '40px' }}>
        <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'linear-gradient(135deg,#00e5a3,#00b87c)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: '18px', color: '#000' }}>S</div>
        <span style={{ fontSize: '20px', fontWeight: 800, color: '#fff', letterSpacing: '-0.5px' }}>ShiftPay</span>
      </div>

      {/* Status card */}
      <div style={{ maxWidth: '480px', width: '100%', textAlign: 'center', marginBottom: '28px' }}>
        <div style={{ width: '64px', height: '64px', borderRadius: '20px', background: `${meta.color}18`, border: `1.5px solid ${meta.color}40`, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px', color: meta.color }}>
          {meta.icon}
        </div>
        <h1 style={{ fontSize: '22px', fontWeight: 800, color: '#fff', margin: '0 0 10px', letterSpacing: '-0.5px' }}>{meta.title}</h1>
        <p style={{ fontSize: '13px', color: '#8c8e8d', lineHeight: 1.6, margin: 0 }}>{meta.sub}</p>
      </div>

      {/* Sumsub SDK iframe container */}
      {showSDKContainer && (
        <div
          ref={sdkRef}
          style={{ width: '100%', maxWidth: '480px', minHeight: '560px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '20px', overflow: 'hidden', position: 'relative', boxShadow: '0 24px 64px rgba(0,0,0,0.5)' }}
        >
          {status === 'LOADING' && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '16px' }}>
              <Loader2 size={36} className="kyc-spin" style={{ color: '#00e5a3' }} />
              <span style={{ fontSize: '12px', color: '#666' }}>Carregando Sumsub…</span>
            </div>
          )}
          <div id="sumsub-websdk-container" style={{ width: '100%', minHeight: '560px' }} />
        </div>
      )}

      {/* Retry button for REJECTED or ERROR */}
      {(status === 'REJECTED' || status === 'ERROR') && (
        <button
          onClick={() => { setStatus('LOADING'); fetchKycToken().then(t => t && initSDK(t)); }}
          style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 28px', background: 'linear-gradient(135deg,#00e5a3,#00b87c)', border: 'none', borderRadius: '12px', color: '#000', fontWeight: 700, fontSize: '14px', cursor: 'pointer', marginTop: '24px' }}
        >
          <RefreshCw size={16} /> Tentar Novamente
        </button>
      )}

      {/* Spinner for SUBMITTED / UNDER_REVIEW */}
      {(status === 'SUBMITTED' || status === 'UNDER_REVIEW') && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', marginTop: '32px' }}>
          <Loader2 size={28} className="kyc-spin" style={{ color: '#facc15' }} />
          <span style={{ fontSize: '12px', color: '#666' }}>Verificando status automaticamente…</span>
        </div>
      )}

      {onSkip && (
        <button
          onClick={onSkip}
          style={{ marginTop: '32px', background: 'rgba(255,255,255,0.02)', border: '1px dashed rgba(250,204,21,0.3)', borderRadius: '10px', padding: '10px 20px', color: '#facc15', fontSize: '11px', fontWeight: 700, cursor: 'pointer', transition: 'all 0.2s' }}
          onMouseEnter={(e) => { e.currentTarget.style.borderColor = '#facc15'; e.currentTarget.style.background = 'rgba(250,204,21,0.05)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'rgba(250,204,21,0.3)'; e.currentTarget.style.background = 'rgba(255,255,255,0.02)'; }}
        >
          🧪 Pular KYC (Bypass de Teste)
        </button>
      )}

      {/* Logout link */}
      <button
        onClick={onLogout}
        style={{ marginTop: '24px', background: 'transparent', border: 'none', color: '#555', fontSize: '12px', cursor: 'pointer', textDecoration: 'underline' }}
      >
        Sair ({userEmail})
      </button>

      <style>{`
        @keyframes kyc-spin { to { transform: rotate(360deg); } }
        .kyc-spin { animation: kyc-spin 1s linear infinite; }
      `}</style>
    </div>
  );
};

export default KYCScreen;
