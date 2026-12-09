import React, { useState, useEffect } from 'react';
import { Check, ChevronLeft, ExternalLink, FileText, LogOut, ShieldCheck, Sparkles, X } from 'lucide-react';
import { LEGAL_DOCUMENTS, type LegalDocument } from '../constants/legalAgreements';

interface OnboardingFlowProps {
  userId: string;
  initialFullName: string;
  initialEmail: string;
  initialUsername: string;
  hasValidProfile: boolean;
  emailOnlyMode?: boolean;
  onComplete: (result: { fullName: string; email: string; username: string; agreementsAccepted: boolean }) => void;
  onLogout?: () => void | Promise<void>;
}

const isRealEmail = (e?: string) => {
  if (!e) return false;
  const clean = e.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return false;
  if (
    clean.endsWith('@korepay.com') ||
    clean.endsWith('@shiftpay.com') ||
    clean.startsWith('didprivy') ||
    clean.startsWith('did:privy:')
  ) {
    return false;
  }
  return true;
};

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  userId,
  initialFullName,
  initialEmail,
  initialUsername,
  hasValidProfile,
  emailOnlyMode = false,
  onComplete,
  onLogout
}) => {
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogoutClick = async () => {
    if (!onLogout || loggingOut) return;
    setLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setLoggingOut(false);
    }
  };
  const [step, setStep] = useState<'email_only' | 'profile' | 'agreements' | 'welcome'>(
    emailOnlyMode ? 'email_only' : (hasValidProfile ? 'agreements' : 'profile')
  );

  // Step 1: Initial identity fields
  const [fullName, setFullName] = useState(initialFullName);
  const [email, setEmail] = useState(isRealEmail(initialEmail) ? initialEmail.trim().toLowerCase() : '');
  const [username, setUsername] = useState(initialUsername);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Step 2: Rain International Consumer User Agreements (exact 4 checkboxes in order)
  const [chkEsign, setChkEsign] = useState(false);
  const [chkTermsPrivacy, setChkTermsPrivacy] = useState(false);
  const [chkAccuracy, setChkAccuracy] = useState(false);
  const [chkNoSolicitation, setChkNoSolicitation] = useState(false);

  // Legal full-text English modal
  const [activeDoc, setActiveDoc] = useState<LegalDocument | null>(null);

  // Saved payload for Step 3 welcome celebration
  const [completedData, setCompletedData] = useState<{ fullName: string; email: string; username: string } | null>(null);

  const allChecked = chkEsign && chkTermsPrivacy && chkAccuracy && chkNoSolicitation;

  const firstName = (completedData?.fullName || fullName || '').trim().split(/\s+/)[0] || '';
  const displayHandle = (completedData?.username || username || '').replace(/^@/, '');

  const progressPercent = step === 'profile' ? 50 : step === 'agreements' ? 100 : 100;

  useEffect(() => {
    if (step !== 'welcome' || !completedData) return;
    const timer = setTimeout(() => {
      onComplete({ ...completedData, agreementsAccepted: true });
    }, 2600);
    return () => clearTimeout(timer);
  }, [step, completedData, onComplete]);

  const handleSaveEmailOnly = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!isRealEmail(cleanEmail)) {
      setError('Por favor, informe um e-mail pessoal válido.');
      return;
    }
    const cleanHandle = (username || initialUsername || '').trim().toLowerCase().replace(/^@/, '');
    const cleanName = (fullName || initialFullName || '').trim();

    setSaving(true);
    setError('');
    try {
      const tgUser = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp?.initDataUnsafe?.user : null;
      const res = await fetch('/api/sumsub-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save-username',
          userId,
          username: cleanHandle,
          fullName: cleanName || undefined,
          email: cleanEmail,
          telegramId: tgUser?.id,
          telegramUsername: tgUser?.username
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar e-mail.');

      onComplete({
        fullName: data.fullName || cleanName,
        email: data.email || cleanEmail,
        username: data.username || cleanHandle,
        agreementsAccepted: true
      });
    } catch (err: any) {
      setError(err?.message || 'Não foi possível salvar seu e-mail.');
    } finally {
      setSaving(false);
    }
  };

  const handleNextToAgreements = () => {
    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanHandle = username.trim().toLowerCase().replace(/^@/, '');

    if (!cleanName || cleanName.length < 2) {
      setError('Por favor, informe seu nome completo.');
      return;
    }
    if (!isRealEmail(cleanEmail)) {
      setError('Por favor, informe um e-mail pessoal válido.');
      return;
    }
    if (cleanHandle.length < 3 || cleanHandle.length > 15) {
      setError('O @username deve ter entre 3 e 15 caracteres.');
      return;
    }
    setError('');
    setStep('agreements');
  };

  const handleAcceptAndFinish = async () => {
    if (!allChecked) {
      setError('Você precisa marcar todos os 4 itens acima para continuar.');
      return;
    }
    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanHandle = username.trim().toLowerCase().replace(/^@/, '');

    setSaving(true);
    setError('');
    try {
      const tgUser = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp?.initDataUnsafe?.user : null;
      const acceptedAt = new Date().toISOString();
      const res = await fetch('/api/sumsub-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save-username',
          userId,
          username: cleanHandle,
          fullName: cleanName,
          email: cleanEmail,
          telegramId: tgUser?.id,
          telegramUsername: tgUser?.username,
          agreementsAccepted: {
            version: '2026-12-rain-intl-v1',
            acceptedAt,
            clauses: {
              esignConsent: true,
              cardTermsAndIssuerPrivacy: true,
              accuracyAndRules: true,
              noUnauthorizedSolicitation: true
            }
          }
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar cadastro.');

      try {
        localStorage.setItem(`korepay_agreements_accepted_${userId}`, 'true');
      } catch {}

      setCompletedData({
        fullName: data.fullName || cleanName,
        email: data.email || cleanEmail,
        username: data.username || cleanHandle
      });
      setStep('welcome');
    } catch (err: any) {
      setError(err?.message || 'Não foi possível concluir o cadastro.');
    } finally {
      setSaving(false);
    }
  };

  const openDocument = (e: React.MouseEvent, id: LegalDocument['id']) => {
    e.preventDefault();
    e.stopPropagation();
    setActiveDoc(LEGAL_DOCUMENTS[id]);
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        backgroundImage: `linear-gradient(180deg, rgba(8,8,10,0.68) 0%, rgba(8,8,10,0.82) 52%, rgba(8,8,10,0.96) 100%), url('/partner-bg.jpg')`,
        backgroundSize: 'cover',
        backgroundPosition: '76% center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        overflowY: 'auto',
        padding: '22px 18px 28px',
        boxSizing: 'border-box',
        fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
        color: '#FAFAFA'
      }}
    >
      <style>{`
        @keyframes obFadeUp {
          from { opacity: 0; transform: translateY(18px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes obPopIn {
          0% { opacity: 0; transform: scale(0.72); }
          65% { opacity: 1; transform: scale(1.06); }
          100% { opacity: 1; transform: scale(1); }
        }
        @keyframes obPulseRing {
          0% { transform: scale(0.95); opacity: 0.7; }
          70% { transform: scale(1.38); opacity: 0; }
          100% { transform: scale(1.38); opacity: 0; }
        }
        @keyframes obLoadBar {
          from { width: 0%; }
          to { width: 100%; }
        }
      `}</style>

      {/* Top Header + Progress Bar */}
      <div style={{ width: '100%', maxWidth: 420 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <img
            src="/korepay-logo.png"
            alt="KorePay"
            style={{ height: 28, width: 'auto', objectFit: 'contain' }}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {step !== 'welcome' && step !== 'email_only' && (
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: 'rgba(255,255,255,0.78)',
                  background: 'rgba(18,18,20,0.65)',
                  border: '1px solid rgba(255,255,255,0.12)',
                  padding: '4px 10px',
                  borderRadius: 999,
                  backdropFilter: 'blur(8px)'
                }}
              >
                Passo {step === 'profile' ? '1' : '2'} de 2
              </span>
            )}
            {onLogout && step !== 'welcome' && (
              <button
                type="button"
                onClick={handleLogoutClick}
                disabled={saving || loggingOut}
                title="Sair / Trocar de conta"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: '#FAFAFA',
                  background: 'rgba(18,18,20,0.78)',
                  border: '1px solid rgba(255,255,255,0.18)',
                  padding: '4px 10px',
                  borderRadius: 999,
                  cursor: loggingOut ? 'wait' : 'pointer',
                  backdropFilter: 'blur(8px)'
                }}
              >
                <LogOut size={12} />
                {loggingOut ? 'Saindo...' : 'Sair'}
              </button>
            )}
          </div>
        </div>

        {/* Animated Progress Bar */}
        {step !== 'welcome' && step !== 'email_only' && (
          <div
            style={{
              width: '100%',
              height: 5,
              borderRadius: 999,
              background: 'rgba(255,255,255,0.14)',
              overflow: 'hidden',
              backdropFilter: 'blur(6px)'
            }}
          >
            <div
              style={{
                width: `${progressPercent}%`,
                height: '100%',
                borderRadius: 999,
                background: 'linear-gradient(90deg, #FF6B2B 0%, #FF9457 100%)',
                boxShadow: '0 0 12px rgba(255,107,43,0.65)',
                transition: 'width 0.4s cubic-bezier(0.22, 1, 0.36, 1)'
              }}
            />
          </div>
        )}
      </div>

      {/* Email-Only Update Card (for existing accounts missing only personal email) */}
      {step === 'email_only' && (
        <div
          key="step-email-only"
          style={{
            width: '100%',
            maxWidth: 420,
            margin: 'auto 0',
            padding: '26px 22px',
            borderRadius: 24,
            background: 'rgba(16, 16, 19, 0.8)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
            boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
            animation: 'obFadeUp 0.35s ease-out'
          }}
        >
          <div style={{ marginBottom: 20 }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: '#FF8547',
                marginBottom: 8
              }}
            >
              <Sparkles size={13} /> Atualização de Conta
            </div>
            <h2 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', color: '#FFFFFF' }}>
              Informe seu e-mail
            </h2>
            <p style={{ margin: 0, fontSize: 13.5, color: 'rgba(255,255,255,0.68)', lineHeight: 1.5 }}>
              Olá{firstName ? `, ${firstName}` : ''}! Cadastre seu e-mail pessoal para proteger sua conta e receber notificações importantes.
            </p>
          </div>

          <div style={{ marginBottom: 18 }}>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.72)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
              Seu E-mail Pessoal
            </label>
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="seuemail@exemplo.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value.trim().toLowerCase());
                setError('');
              }}
              disabled={saving}
              style={{
                width: '100%',
                height: 48,
                borderRadius: 14,
                background: 'rgba(0,0,0,0.45)',
                border: '1px solid rgba(255,255,255,0.14)',
                padding: '0 14px',
                color: '#FFFFFF',
                fontSize: 14.5,
                fontWeight: 600,
                outline: 'none',
                boxSizing: 'border-box'
              }}
            />
          </div>

          {error && (
            <div style={{ fontSize: 12, color: '#FCA5A5', marginBottom: 14, fontWeight: 600, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div>⚠️ {error}</div>
              {onLogout && /outra conta|cadastrad|vinculado/i.test(error) && (
                <button
                  type="button"
                  onClick={handleLogoutClick}
                  disabled={loggingOut}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: 10,
                    border: '1px solid rgba(255, 133, 71, 0.45)',
                    background: 'rgba(255, 107, 43, 0.16)',
                    color: '#FFB085',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  {loggingOut ? 'Saindo...' : 'Entrar com meu E-mail existente (Sair desta conta) →'}
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleSaveEmailOnly}
            disabled={saving || !isRealEmail(email)}
            style={{
              width: '100%',
              height: 50,
              borderRadius: 999,
              border: 'none',
              background:
                !saving && isRealEmail(email)
                  ? 'linear-gradient(135deg, #FF6B2B 0%, #FF8447 100%)'
                  : 'rgba(255,255,255,0.1)',
              color: !saving && isRealEmail(email) ? '#FFFFFF' : 'rgba(255,255,255,0.42)',
              fontSize: 15,
              fontWeight: 700,
              cursor: !saving && isRealEmail(email) ? 'pointer' : 'not-allowed',
              boxShadow: !saving && isRealEmail(email) ? '0 10px 26px rgba(255, 107, 43, 0.36)' : 'none',
              transition: 'all 0.2s ease'
            }}
          >
            {saving ? 'Salvando...' : 'Salvar e Continuar →'}
          </button>

          {onLogout && (
            <button
              type="button"
              onClick={handleLogoutClick}
              disabled={saving || loggingOut}
              style={{
                display: 'block',
                width: '100%',
                marginTop: 14,
                background: 'none',
                border: 'none',
                color: 'rgba(255,255,255,0.6)',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
                textDecoration: 'underline',
                textUnderlineOffset: 3
              }}
            >
              {loggingOut ? 'Saindo...' : 'Já tem conta por E-mail ou Google? Sair e entrar nela'}
            </button>
          )}
        </div>
      )}

      {/* Main Content Card */}
      {step === 'profile' && (
        <div
          key="step-profile"
          style={{
            width: '100%',
            maxWidth: 420,
            margin: 'auto 0',
            padding: '26px 22px',
            borderRadius: 24,
            background: 'rgba(16, 16, 19, 0.78)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
            boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
            animation: 'obFadeUp 0.35s ease-out'
          }}
        >
          <div style={{ marginBottom: 20 }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: '#FF8547',
                marginBottom: 8
              }}
            >
              <Sparkles size={13} /> Conta Global
            </div>
            <h2 style={{ margin: '0 0 6px', fontSize: 23, fontWeight: 700, letterSpacing: '-0.02em', color: '#FFFFFF' }}>
              Identidade KorePay
            </h2>
            <p style={{ margin: 0, fontSize: 13.5, color: 'rgba(255,255,255,0.68)', lineHeight: 1.5 }}>
              Informe seus dados iniciais para personalizar sua conta e continuar para os termos de uso.
            </p>
          </div>

          {/* Nome Completo */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.72)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
              Nome Completo
            </label>
            <input
              type="text"
              placeholder="Seu Nome Completo"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                setError('');
              }}
              style={{
                width: '100%',
                height: 48,
                borderRadius: 14,
                background: 'rgba(0,0,0,0.45)',
                border: '1px solid rgba(255,255,255,0.14)',
                padding: '0 14px',
                color: '#FFFFFF',
                fontSize: 14.5,
                fontWeight: 600,
                outline: 'none',
                boxSizing: 'border-box'
              }}
            />
          </div>

          {/* E-mail pessoal */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.72)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
              Seu E-mail
            </label>
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="seuemail@exemplo.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value.trim().toLowerCase());
                setError('');
              }}
              style={{
                width: '100%',
                height: 48,
                borderRadius: 14,
                background: 'rgba(0,0,0,0.45)',
                border: '1px solid rgba(255,255,255,0.14)',
                padding: '0 14px',
                color: '#FFFFFF',
                fontSize: 14.5,
                fontWeight: 600,
                outline: 'none',
                boxSizing: 'border-box'
              }}
            />
          </div>

          {/* @username */}
          <div style={{ marginBottom: 18 }}>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.72)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
              Seu @username KorePay
            </label>
            <div style={{ position: 'relative' }}>
              <span
                style={{
                  position: 'absolute',
                  left: 14,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  fontSize: 15,
                  fontWeight: 700,
                  color: '#FF8547'
                }}
              >
                @
              </span>
              <input
                type="text"
                placeholder="seu_handle"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''));
                  setError('');
                }}
                style={{
                  width: '100%',
                  height: 48,
                  borderRadius: 14,
                  background: 'rgba(0,0,0,0.45)',
                  border: '1px solid rgba(255,255,255,0.14)',
                  padding: '0 14px 0 32px',
                  color: '#FFFFFF',
                  fontSize: 14.5,
                  fontWeight: 600,
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
            </div>
          </div>

          {error && (
            <div style={{ fontSize: 12, color: '#FCA5A5', marginBottom: 14, fontWeight: 600 }}>
              ⚠️ {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleNextToAgreements}
            disabled={!fullName.trim() || !isRealEmail(email) || username.trim().length < 3}
            style={{
              width: '100%',
              height: 50,
              borderRadius: 999,
              border: 'none',
              background:
                fullName.trim() && isRealEmail(email) && username.trim().length >= 3
                  ? 'linear-gradient(135deg, #FF6B2B 0%, #FF8447 100%)'
                  : 'rgba(255,255,255,0.1)',
              color:
                fullName.trim() && isRealEmail(email) && username.trim().length >= 3
                  ? '#FFFFFF'
                  : 'rgba(255,255,255,0.42)',
              fontSize: 15,
              fontWeight: 700,
              cursor:
                fullName.trim() && isRealEmail(email) && username.trim().length >= 3
                  ? 'pointer'
                  : 'not-allowed',
              boxShadow:
                fullName.trim() && isRealEmail(email) && username.trim().length >= 3
                  ? '0 10px 26px rgba(255, 107, 43, 0.36)'
                  : 'none',
              transition: 'all 0.2s ease'
            }}
          >
            Continuar →
          </button>

          {onLogout && (
            <button
              type="button"
              onClick={handleLogoutClick}
              disabled={loggingOut}
              style={{
                display: 'block',
                width: '100%',
                marginTop: 14,
                background: 'none',
                border: 'none',
                color: 'rgba(255,255,255,0.6)',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
                textDecoration: 'underline',
                textUnderlineOffset: 3
              }}
            >
              {loggingOut ? 'Saindo...' : 'Já tem conta por E-mail ou Google? Sair e entrar nela'}
            </button>
          )}
        </div>
      )}

      {step === 'agreements' && (
        <div
          key="step-agreements"
          style={{
            width: '100%',
            maxWidth: 420,
            margin: 'auto 0',
            padding: '24px 20px',
            borderRadius: 24,
            background: 'rgba(16, 16, 19, 0.82)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
            boxShadow: '0 24px 60px rgba(0, 0, 0, 0.58)',
            animation: 'obFadeUp 0.35s ease-out'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            {!hasValidProfile && (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setStep('profile');
                }}
                disabled={saving}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  background: 'rgba(255,255,255,0.08)',
                  border: '1px solid rgba(255,255,255,0.12)',
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0
                }}
                title="Voltar"
              >
                <ChevronLeft size={17} />
              </button>
            )}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#FF8547' }}>
                <ShieldCheck size={13} /> User Agreements
              </div>
              <h2 style={{ margin: '2px 0 0', fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em', color: '#FFFFFF' }}>
                Aceite dos Termos
              </h2>
            </div>
          </div>

          <p style={{ margin: '0 0 16px', fontSize: 12.8, color: 'rgba(255,255,255,0.68)', lineHeight: 1.5 }}>
            Revise e marque cada item abaixo para ativar sua conta e seu KorePay Spend Card. Toque nos links destacados para ler o texto completo em inglês.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
            {/* Checkbox 1: E-Sign Consent */}
            <AgreementRow
              checked={chkEsign}
              onToggle={() => {
                setChkEsign((v) => !v);
                setError('');
              }}
            >
              I accept the{' '}
              <button
                type="button"
                onClick={(e) => openDocument(e, 'esign')}
                style={linkBtnStyle}
              >
                E-Sign Consent
              </button>
            </AgreementRow>

            {/* Checkbox 2: KorePay Card Terms & Issuer Privacy Policy */}
            <AgreementRow
              checked={chkTermsPrivacy}
              onToggle={() => {
                setChkTermsPrivacy((v) => !v);
                setError('');
              }}
            >
              I accept the{' '}
              <button
                type="button"
                onClick={(e) => openDocument(e, 'card_terms')}
                style={linkBtnStyle}
              >
                KorePay Card Terms
              </button>
              , and the{' '}
              <button
                type="button"
                onClick={(e) => openDocument(e, 'privacy_policy')}
                style={linkBtnStyle}
              >
                Issuer Privacy Policy
              </button>
            </AgreementRow>

            {/* Checkbox 3: Certification of accuracy & rules */}
            <AgreementRow
              checked={chkAccuracy}
              onToggle={() => {
                setChkAccuracy((v) => !v);
                setError('');
              }}
            >
              I certify that the information I have provided is accurate and that I will abide by all the rules and requirements related to my KorePay Spend Card.
            </AgreementRow>

            {/* Checkbox 4: No unauthorized solicitation */}
            <AgreementRow
              checked={chkNoSolicitation}
              onToggle={() => {
                setChkNoSolicitation((v) => !v);
                setError('');
              }}
            >
              I acknowledge that applying for the KorePay Spend Card does not constitute unauthorized solicitation.
            </AgreementRow>
          </div>

          {error && (
            <div style={{ fontSize: 12, color: '#FCA5A5', marginBottom: 12, fontWeight: 600, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div>⚠️ {error}</div>
              {onLogout && /outra conta|cadastrad|vinculado/i.test(error) && (
                <button
                  type="button"
                  onClick={handleLogoutClick}
                  disabled={loggingOut}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: 10,
                    border: '1px solid rgba(255, 133, 71, 0.45)',
                    background: 'rgba(255, 107, 43, 0.16)',
                    color: '#FFB085',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  {loggingOut ? 'Saindo...' : 'Entrar com meu E-mail existente (Sair desta conta) →'}
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleAcceptAndFinish}
            disabled={!allChecked || saving}
            style={{
              width: '100%',
              height: 50,
              borderRadius: 999,
              border: 'none',
              background:
                allChecked && !saving
                  ? 'linear-gradient(135deg, #FF6B2B 0%, #FF8447 100%)'
                  : 'rgba(255,255,255,0.1)',
              color: allChecked && !saving ? '#FFFFFF' : 'rgba(255,255,255,0.42)',
              fontSize: 15,
              fontWeight: 700,
              cursor: allChecked && !saving ? 'pointer' : 'not-allowed',
              boxShadow: allChecked && !saving ? '0 10px 26px rgba(255, 107, 43, 0.36)' : 'none',
              transition: 'all 0.2s ease'
            }}
          >
            {saving ? 'Confirmando...' : 'Aceitar e Continuar'}
          </button>

          {onLogout && (
            <button
              type="button"
              onClick={handleLogoutClick}
              disabled={saving || loggingOut}
              style={{
                display: 'block',
                width: '100%',
                marginTop: 14,
                background: 'none',
                border: 'none',
                color: 'rgba(255,255,255,0.6)',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
                textDecoration: 'underline',
                textUnderlineOffset: 3
              }}
            >
              {loggingOut ? 'Saindo...' : 'Já tem conta por E-mail ou Google? Sair e entrar nela'}
            </button>
          )}
        </div>
      )}

      {step === 'welcome' && (
        <div
          key="step-welcome"
          style={{
            width: '100%',
            maxWidth: 380,
            margin: 'auto 0',
            textAlign: 'center',
            padding: '34px 24px',
            borderRadius: 28,
            background: 'rgba(16, 16, 19, 0.78)',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            boxShadow: '0 28px 64px rgba(0, 0, 0, 0.6)',
            animation: 'obFadeUp 0.45s cubic-bezier(0.22, 1, 0.36, 1)'
          }}
        >
          <div style={{ position: 'relative', width: 78, height: 78, margin: '0 auto 22px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div
              style={{
                position: 'absolute',
                inset: 0,
                borderRadius: '50%',
                border: '2px solid rgba(255, 107, 43, 0.65)',
                animation: 'obPulseRing 1.6s ease-out infinite'
              }}
            />
            <div
              style={{
                width: 72,
                height: 72,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #FF6B2B 0%, #FF9457 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 14px 36px rgba(255, 107, 43, 0.48)',
                animation: 'obPopIn 0.55s cubic-bezier(0.22, 1, 0.36, 1)'
              }}
            >
              <Check size={34} color="#FFFFFF" strokeWidth={3} />
            </div>
          </div>

          <h2
            style={{
              margin: '0 0 8px',
              fontSize: 28,
              fontWeight: 700,
              letterSpacing: '-0.03em',
              color: '#FFFFFF',
              lineHeight: 1.15
            }}
          >
            Bem-vindo, {firstName || `@${displayHandle}`}!
          </h2>

          {displayHandle && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '5px 14px',
                borderRadius: 999,
                background: 'rgba(255, 107, 43, 0.16)',
                border: '1px solid rgba(255, 107, 43, 0.35)',
                color: '#FF9457',
                fontSize: 13.5,
                fontWeight: 700,
                marginBottom: 14
              }}
            >
              @{displayHandle}
            </div>
          )}

          <p style={{ margin: '0 0 22px', fontSize: 14, color: 'rgba(255,255,255,0.72)', lineHeight: 1.5 }}>
            Sua conta global KorePay foi ativada com sucesso. Preparando seu painel...
          </p>

          <div
            style={{
              width: '100%',
              height: 4,
              borderRadius: 999,
              background: 'rgba(255,255,255,0.12)',
              overflow: 'hidden',
              marginBottom: 18
            }}
          >
            <div
              style={{
                height: '100%',
                borderRadius: 999,
                background: 'linear-gradient(90deg, #FF6B2B 0%, #FFB085 100%)',
                animation: 'obLoadBar 2.5s linear forwards'
              }}
            />
          </div>

          <button
            type="button"
            onClick={() => {
              if (completedData) onComplete({ ...completedData, agreementsAccepted: true });
            }}
            style={{
              background: 'none',
              border: 'none',
              color: 'rgba(255,255,255,0.75)',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              textDecoration: 'underline',
              textUnderlineOffset: 3
            }}
          >
            Entrar agora →
          </button>
        </div>
      )}

      {/* Subtle Footer */}
      <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.45)', textAlign: 'center', marginTop: 14 }}>
        KorePay · Conta Global Segura
      </div>

      {/* Full-Text English Legal Document Modal */}
      {activeDoc && (
        <div
          onClick={() => setActiveDoc(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100000,
            background: 'rgba(0, 0, 0, 0.78)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 520,
              maxHeight: '84vh',
              background: '#121316',
              border: '1px solid rgba(255,255,255,0.14)',
              borderRadius: 20,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 28px 70px rgba(0,0,0,0.75)'
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '16px 18px',
                borderBottom: '1px solid rgba(255,255,255,0.09)',
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 12,
                background: '#16171B'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, minWidth: 0 }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    background: 'rgba(255, 107, 43, 0.14)',
                    border: '1px solid rgba(255, 107, 43, 0.3)',
                    color: '#FF8547',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    marginTop: 2
                  }}
                >
                  <FileText size={16} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: '#FFFFFF', lineHeight: 1.3 }}>
                    {activeDoc.title}
                  </h3>
                  <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.52)', marginTop: 2 }}>
                    {activeDoc.subtitle} · Last updated: {activeDoc.lastUpdated}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveDoc(null)}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.07)',
                  border: 'none',
                  color: 'rgba(255,255,255,0.75)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Scrollable English Text */}
            <div
              style={{
                padding: '18px 20px',
                overflowY: 'auto',
                flex: 1,
                fontSize: 13,
                lineHeight: 1.65,
                color: 'rgba(255,255,255,0.82)'
              }}
            >
              {activeDoc.sections.map((sec, idx) => (
                <div key={idx} style={{ marginBottom: 18 }}>
                  <h4 style={{ margin: '0 0 8px', fontSize: 13.5, fontWeight: 700, color: '#FFFFFF' }}>
                    {sec.heading}
                  </h4>
                  {sec.paragraphs.map((p, pIdx) => (
                    <p key={pIdx} style={{ margin: '0 0 9px', color: 'rgba(255,255,255,0.78)' }}>
                      {p}
                    </p>
                  ))}
                </div>
              ))}
            </div>

            {/* Modal Footer */}
            <div
              style={{
                padding: '14px 18px',
                borderTop: '1px solid rgba(255,255,255,0.09)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                background: '#16171B'
              }}
            >
              {activeDoc.externalUrl ? (
                <a
                  href={activeDoc.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    fontSize: 12,
                    fontWeight: 600,
                    color: '#FF8547',
                    textDecoration: 'none'
                  }}
                >
                  Open official source <ExternalLink size={12} />
                </a>
              ) : (
                <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.45)' }}>KorePay Legal</span>
              )}

              <button
                type="button"
                onClick={() => setActiveDoc(null)}
                style={{
                  padding: '9px 18px',
                  borderRadius: 999,
                  border: 'none',
                  background: '#FF6B2B',
                  color: '#FFFFFF',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const linkBtnStyle: React.CSSProperties = {
  background: 'none',
  border: 'none',
  padding: 0,
  margin: 0,
  color: '#FF8547',
  fontWeight: 700,
  fontSize: 'inherit',
  lineHeight: 'inherit',
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  cursor: 'pointer',
  display: 'inline'
};

const AgreementRow: React.FC<{
  checked: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ checked, onToggle, children }) => (
  <div
    role="checkbox"
    aria-checked={checked}
    tabIndex={0}
    onClick={onToggle}
    onKeyDown={(e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        onToggle();
      }
    }}
    style={{
      display: 'flex',
      alignItems: 'flex-start',
      gap: 12,
      padding: '13px 14px',
      borderRadius: 14,
      background: checked ? 'rgba(255, 107, 43, 0.11)' : 'rgba(255, 255, 255, 0.04)',
      border: checked ? '1px solid rgba(255, 107, 43, 0.5)' : '1px solid rgba(255, 255, 255, 0.1)',
      cursor: 'pointer',
      transition: 'all 0.18s ease',
      userSelect: 'none'
    }}
  >
    <div
      style={{
        width: 20,
        height: 20,
        borderRadius: 6,
        marginTop: 1,
        flexShrink: 0,
        background: checked ? '#FF6B2B' : 'rgba(0,0,0,0.45)',
        border: checked ? '1.5px solid #FF6B2B' : '1.5px solid rgba(255,255,255,0.32)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: 'all 0.15s ease'
      }}
    >
      {checked && <Check size={13} color="#FFFFFF" strokeWidth={3} />}
    </div>
    <div style={{ fontSize: 13, lineHeight: 1.48, color: 'rgba(255,255,255,0.9)', textAlign: 'left' }}>
      {children}
    </div>
  </div>
);
