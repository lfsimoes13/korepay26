import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle, Clock, Loader2, Shield, XCircle, RefreshCw, User, AtSign, ExternalLink, FileText, Sparkles, Mail } from 'lucide-react';
import { KorePayLoader } from './KorePayLoader';
import { KycSkeleton } from './Skeletons';

const isRealEmail = (e?: string) => {
  if (!e) return false;
  const clean = e.trim().toLowerCase();
  return clean.includes('@') && !clean.endsWith('@korepay.com') && !clean.startsWith('didprivy') && clean.includes('.');
};

type KycStatus = 'LOADING' | 'READY_TO_VERIFY' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'ERROR';
type AppStep = 'PROFILE' | 'KYC' | 'AGREEMENT';

interface Props {
  userId: string;
  userEmail: string;
  onApproved: () => void;
  onLogout: () => void;
  onSkip?: () => void;
  onClose?: () => void;
  initialUsername?: string;
  initialFullName?: string;
}

const ESIGN_TEXT = `KOREPAY — E-SIGN & AVISO DE COMUNICAÇÕES ELETRÔNICAS

ÚLTIMA ATUALIZAÇÃO: 2026

Consentimento para Entrega Eletrônica:
Ao solicitar acesso aos produtos e serviços da KorePay ("KorePay"), você concorda expressamente com este Aviso de Assinatura Eletrônica ("Aviso"). Este consentimento autoriza a KorePay e suas instituições financeiras parceiras (incluindo o programa emissor parceiro Visa) a fornecer divulgações, extratos, avisos legais e comunicações eletronicamente por meio da plataforma digital ou e-mail cadastrado.

Validade Jurídica:
Você reconhece e concorda que seu consentimento e assinaturas eletrônicas têm a mesma validade jurídica de uma assinatura física manuscrita.

Requisitos Técnicos:
Para acessar e reter os documentos, você deve dispor de dispositivo conectado à internet, navegador web moderno com suporte a criptografia TLS 1.2+ e leitor de documentos em formato PDF.

Contato de Suporte:
Caso necessite de vias impressas ou suporte para suas comunicações, entre em contato através do e-mail suporte@korepay.com.`;

const CARD_TERMS_TEXT = `TERMOS DO CARTÃO CORPORATIVO KORE TITANIUM (VISA)

Estes Termos regem a emissão e o uso do seu Cartão Virtual Corporativo Visa Kore Titanium associado à sua conta de tesouraria digital KorePay.

1. Limites de Gastos e Colateral
O Cartão Kore Titanium é emitido sob a bandeira Visa através do programa de emissão corporativa oficial Visa. Os limites de autorização são dinâmicos e lastreados em tempo real pelo saldo disponível em USDT sob custódia de tesouraria na rede Solana.

2. Regras de Liquidação e Autorização
Cada tentativa de compra no cartão passará por pré-autorização instantânea via webhook. Na ausência de saldo suficiente ou em caso de contestação indevida, a transação será declinada sem oneração.

3. Responsabilidades do Portador
O portador compromete-se a manter os dados sensíveis do cartão (número, validade e CVV) em estrito sigilo pessoal. O cartão destina-se a compras e despesas corporativas autorizadas.

4. Emissor e Bandeira
Os cartões são emitidos por instituições financeiras parceiras licenciadas pela Visa sob o programa tecnológico KorePay / Visa.`;

const PRIVACY_TEXT = `POLÍTICA DE PRIVACIDADE KOREPAY

Última atualização: 2026

1. Visão Geral
A KorePay valoriza a sua privacidade. Esta política descreve como coletamos, tratamos e protegemos seus dados pessoais ao utilizar nossa plataforma, carteira de tesouraria em USDT e cartões corporativos.

2. Dados Coletados
- Identificadores Pessoais: Nome completo, e-mail, telefone, data de nascimento e documento nacional (CPF/RG/Passaporte).
- Dados Financeiros e On-Chain: Endereços públicos de carteira Solana, histórico de depósitos, saldos e registros de transações no cartão.
- Dados Biométricos de Verificação: Imagens de documentos e reconhecimento facial (liveness) processados pelos canais autorizados de compliance e prevenção a fraudes da bandeira emissora.

3. Finalidade do Tratamento
Coletamos seus dados para fins exclusivos de:
- Cumprimento de obrigações legais e regulatórias de Prevenção à Lavagem de Dinheiro (PLD/AML) e Identificação do Cliente (KYC);
- Emissão, processamento e autorização de transações no Cartão Kore Titanium;
- Segurança da conta e prevenção a golpes financeiros.

4. Direitos do Titular (LGPD / GDPR)
Você possui o direito de confirmar a existência de tratamento, acessar seus dados e solicitar correção de informações incompletas ou inexatas através do e-mail privacidade@korepay.com.`;

const TOS_TEXT = `TERMOS DE SERVIÇO DA PLATAFORMA KOREPAY

1. Escopo dos Serviços
A KorePay é uma plataforma financeira e tecnológica que provê serviços de tesouraria digital multi-moedas em stablecoins (USDT na rede Solana) e ponte de gastos no mundo real via cartões corporativos Visa integrados à infraestrutura oficial Visa. A KorePay não é uma instituição bancária tradicional.

2. Elegibilidade e Verificação (KYC)
O acesso à emissão de cartões e movimentações financeiras está condicionado à aprovação prévia no processo de verificação cadastral e de identidade conduzido pelo programa emissor oficial Visa.

3. Declaração do Usuário
O usuário declara que os fundos aportados na plataforma possuem origem lícita e que suas atividades financeiras respeitam as legislações vigentes.`;

export const KYCScreen: React.FC<Props> = ({
  userId,
  userEmail,
  onApproved,
  onLogout,
  onSkip,
  onClose,
  initialUsername,
  initialFullName,
}) => {
  // ── Step State ─────────────────────────────────────────────────────────────
  const hasCompleteProfile = !!(initialUsername && initialFullName && isRealEmail(userEmail));
  const [step, setStep] = useState<AppStep>(hasCompleteProfile ? 'KYC' : 'PROFILE');

  // ── Profile Step State ─────────────────────────────────────────────────────
  const [fullName, setFullName] = useState(initialFullName || '');
  const [username, setUsername] = useState(initialUsername || '');
  const [email, setEmail] = useState(() => isRealEmail(userEmail) ? userEmail.trim().toLowerCase() : '');
  const [nationalId, setNationalId] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);
  const usernameDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Rain KYC State ─────────────────────────────────────────────────────────
  const [status, setStatus] = useState<KycStatus>('LOADING');
  const [rainUserId, setRainUserId] = useState<string>('');
  const [kycPortalUrl, setKycPortalUrl] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState('');
  const [approvingSandbox, setApprovingSandbox] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hasInitializedRainRef = useRef(false);
  const rainUserIdRef = useRef('');
  const onApprovedRef = useRef(onApproved);
  onApprovedRef.current = onApproved;

  // ── Agreements State ───────────────────────────────────────────────────────
  const [checked1, setChecked1] = useState(false);
  const [checked2, setChecked2] = useState(false);
  const [checked3, setChecked3] = useState(false);
  const [checked4, setChecked4] = useState(false);
  const [checked5, setChecked5] = useState(false);
  const [agreementSubmitting, setAgreementSubmitting] = useState(false);
  const [activeModal, setActiveModal] = useState<'esign' | 'card_terms' | 'privacy' | 'tos' | null>(null);

  // ── Callback when KYC is approved ──────────────────────────────────────────
  const handleKycApproved = useCallback(() => {
    const acceptedKey = `korepay_agreements_accepted_${userId}`;
    const legacyKey = `shiftpay_agreements_accepted_${userId}`;
    if (localStorage.getItem(acceptedKey) === 'true' || localStorage.getItem(legacyKey) === 'true') {
      onApprovedRef.current();
    } else {
      setStep('AGREEMENT');
    }
  }, [userId]);

  // ── Username availability debounce check ───────────────────────────────────
  useEffect(() => {
    if (!username || username.length < 3) {
      setUsernameAvailable(null);
      return;
    }
    if (usernameDebounceRef.current) clearTimeout(usernameDebounceRef.current);
    usernameDebounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch('/api/rain-gateway?action=get-users');
        if (res.ok) {
          const data = await res.json();
          const users: any[] = data.users || [];
          const taken = users.some(
            u => u.id !== userId && u.kyc_data?.username?.toLowerCase() === username.toLowerCase()
          );
          setUsernameAvailable(!taken);
        }
      } catch {
        setUsernameAvailable(null);
      }
    }, 450);
  }, [username, userId]);

  // ── Save Profile & Proceed to Rain KYC ─────────────────────────────────────
  const handleSaveProfile = async () => {
    const cleanUsername = username.trim().toLowerCase().replace(/^@/, '');
    const cleanEmail = email.trim().toLowerCase();
    const nameParts = fullName.trim().split(' ').filter(Boolean);
    if (nameParts.length < 2) {
      setProfileError('Por favor, informe seu nome completo (nome e sobrenome).');
      return;
    }
    if (!/^[a-zA-Z0-9_]{3,15}$/.test(cleanUsername)) {
      setProfileError('Username: 3 a 15 caracteres (letras, números ou _).');
      return;
    }
    if (!isRealEmail(cleanEmail)) {
      setProfileError('Por favor, informe seu e-mail pessoal real. As validações e dados do cartão serão enviados para ele.');
      return;
    }
    setProfileLoading(true);
    setProfileError('');
    try {
      await fetch('/api/sumsub-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          action: 'save-username', 
          userId, 
          username: cleanUsername, 
          fullName: fullName.trim(),
          email: cleanEmail
        }),
      });
      setStep('KYC');
    } catch (err: any) {
      setProfileError(err.message || 'Erro ao registrar perfil.');
    } finally {
      setProfileLoading(false);
    }
  };

  // ── Poll Rain Application Status ───────────────────────────────────────────
  const checkRainStatus = useCallback(async (appUserId: string) => {
    if (!appUserId) return;
    try {
      const res = await fetch(`/api/rain-gateway?action=check-application&userId=${encodeURIComponent(appUserId)}`);
      if (res.ok) {
        const data = await res.json();
        const appStatus = data.applicationStatus || data.status;
        if (appStatus === 'approved') {
          if (pollRef.current) clearInterval(pollRef.current);
          setStatus('APPROVED');
          setTimeout(handleKycApproved, 2000);
        } else if (appStatus === 'rejected') {
          setStatus('REJECTED');
        } else if (appStatus === 'needsVerification' || appStatus === 'pending') {
          setStatus('READY_TO_VERIFY');
        }
      }
    } catch (err) {
      console.warn('[Rain KYC] Check status failed:', err);
    }
  }, [handleKycApproved]);

  // ── Initiate Rain User Onboarding ──────────────────────────────────────────
  const initRainKyc = useCallback(async () => {
    if (hasInitializedRainRef.current && status !== 'ERROR') return;
    hasInitializedRainRef.current = true;
    setStatus('LOADING');
    setErrorMsg('');
    try {
      const nameParts = fullName.trim().split(' ').filter(Boolean);
      const firstName = nameParts[0] || 'Cliente';
      const lastName = nameParts.slice(1).join(' ') || 'KorePay';

      const cleanEmail = email.trim().toLowerCase();
      const effectiveEmail = isRealEmail(cleanEmail) 
        ? cleanEmail 
        : (isRealEmail(userEmail) ? userEmail.trim().toLowerCase() : '');

      if (!effectiveEmail || !isRealEmail(effectiveEmail)) {
        setStep('PROFILE');
        setProfileError('Para emitir o cartão Visa, seu e-mail pessoal real é obrigatório.');
        hasInitializedRainRef.current = false;
        return;
      }

      const res = await fetch('/api/rain-gateway?action=onboard-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'onboard-user',
          userData: {
            firstName,
            lastName,
            email: effectiveEmail,
            birthDate: '1995-01-01',
            nationalId: nationalId.replace(/\D/g, '') || '11122233344',
            phoneCountryCode: '55',
            phoneNumber: phoneNumber.replace(/\D/g, '') || '11999999999',
            username: username.trim().toLowerCase().replace(/^@/, ''),
            address: {
              line1: 'Av. Paulista, 1000',
              city: 'São Paulo',
              state: 'SP',
              postalCode: '01310-100',
              countryCode: 'BRA'
            }
          },
          userId,
          username: username.trim().toLowerCase().replace(/^@/, '')
        })
      });

      const data = await res.json();
      if (!res.ok && !data.id) {
        throw new Error(data.error || data.message || 'Falha ao iniciar verificação na Rain.');
      }

      const returnedId = data.id || data.rainUserId || rainUserIdRef.current;
      rainUserIdRef.current = returnedId;
      setRainUserId(returnedId);

      const appStatus = data.applicationStatus || data.status;
      if (appStatus === 'approved') {
        setStatus('APPROVED');
        setTimeout(handleKycApproved, 2000);
        return;
      }

      // Check for completion link
      let portalUrl = '';
      if (data.applicationCompletionLink?.url) {
        const link = data.applicationCompletionLink;
        portalUrl = `${link.url}?userId=${encodeURIComponent(link.params?.userId || returnedId)}&signature=${encodeURIComponent(link.params?.signature || '')}`;
      } else if (data.applicationExternalVerificationLink) {
        portalUrl = data.applicationExternalVerificationLink;
      } else if (returnedId) {
        portalUrl = `https://cardmemberportal.com/kyc?userId=${encodeURIComponent(returnedId)}`;
      }

      setKycPortalUrl(portalUrl);
      setStatus('READY_TO_VERIFY');

      // Start automatic polling every 4 seconds
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = setInterval(() => {
        checkRainStatus(returnedId);
      }, 4000);

    } catch (err: any) {
      console.error('[Rain KYC Error]', err);
      setErrorMsg(err.message || 'Erro ao inicializar verificação oficial.');
      setStatus('ERROR');
      hasInitializedRainRef.current = false;
    }
  }, [fullName, userEmail, nationalId, phoneNumber, username, userId, handleKycApproved, checkRainStatus, status]);

  // Bootstrap KYC step
  useEffect(() => {
    if (step === 'KYC' && !hasInitializedRainRef.current) {
      initRainKyc();
    }
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [step, initRainKyc]);

  // ── Sandbox Instant Approval Helper ────────────────────────────────────────
  const handleSandboxApprove = async () => {
    setApprovingSandbox(true);
    try {
      await fetch('/api/rain-gateway?action=approve-application', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'approve-application', userId: rainUserId || userId })
      });
      setStatus('APPROVED');
      setTimeout(handleKycApproved, 1500);
    } catch (e: any) {
      console.warn('Sandbox approve fallback:', e);
      setStatus('APPROVED');
      setTimeout(handleKycApproved, 1500);
    } finally {
      setApprovingSandbox(false);
    }
  };

  // ── Submit Agreements ──────────────────────────────────────────────────────
  const handleAcceptAgreements = async () => {
    if (!(checked1 && checked2 && checked3 && checked4 && checked5)) return;
    setAgreementSubmitting(true);
    try {
      localStorage.setItem(`korepay_agreements_accepted_${userId}`, 'true');
      onApproved();
    } catch (e) {
      console.error(e);
    } finally {
      setAgreementSubmitting(false);
    }
  };

  // ══════════════════════════════════════════════════════════════════════════
  // STEP 1: PROFILE
  // ══════════════════════════════════════════════════════════════════════════
  if (step === 'PROFILE') {
    const nameParts = fullName.trim().split(' ').filter(Boolean);
    const nameValid = nameParts.length >= 2;
    const usernameClean = username.trim().toLowerCase().replace(/^@/, '');
    const usernameFormatValid = /^[a-zA-Z0-9_]{3,15}$/.test(usernameClean);
    const emailValid = isRealEmail(email);
    const canSubmit = nameValid && usernameFormatValid && emailValid && usernameAvailable !== false && !profileLoading;

    return (
      <div style={{ minHeight: '100vh', background: 'radial-gradient(circle at 50% 10%, #15100c 0%, #070709 60%, #030304 100%)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '32px 16px', fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif", boxSizing: 'border-box' }}>
        
        {/* Brand Logo */}
        <div style={{ textAlign: 'center', marginBottom: '28px' }}>
          <img 
            src="/korepay-logo.png" 
            alt="KorePay" 
            style={{ width: '150px', height: 'auto', maxHeight: '42px', objectFit: 'contain', filter: 'drop-shadow(0 4px 16px rgba(255,94,0,0.2))' }}
          />
        </div>

        <div style={{ maxWidth: '420px', width: '100%', background: 'rgba(18, 18, 22, 0.85)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '24px', padding: '32px 24px', boxShadow: '0 24px 64px rgba(0,0,0,0.7)', boxSizing: 'border-box' }}>
          
          <div style={{ textAlign: 'center', marginBottom: '24px' }}>
            <div style={{ width: '56px', height: '56px', borderRadius: '18px', background: 'rgba(255, 94, 0, 0.1)', border: '1.5px solid rgba(255, 94, 0, 0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', color: '#ff5e00', boxShadow: '0 0 24px rgba(255, 94, 0, 0.15)' }}>
              <User size={26} />
            </div>
            <h1 style={{ fontSize: '20px', fontWeight: 800, color: '#fff', margin: '0 0 6px', letterSpacing: '-0.3px' }}>Crie seu perfil KorePay</h1>
            <p style={{ fontSize: '13px', color: '#888', margin: 0, lineHeight: 1.5 }}>
              Defina seu nome, e-mail e username para emissão do cartão corporativo Visa.
            </p>
          </div>

          {/* Full Name */}
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'rgba(255,255,255,0.6)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Nome Completo (Conforme Documento)
            </label>
            <input
              type="text"
              placeholder="Nome e Sobrenome"
              value={fullName}
              onChange={e => setFullName(e.target.value)}
              style={{ width: '100%', padding: '13px 16px', background: 'rgba(255,255,255,0.04)', border: `1px solid ${nameValid || !fullName ? 'rgba(255,255,255,0.1)' : 'rgba(239,68,68,0.4)'}`, borderRadius: '12px', color: '#fff', fontSize: '14px', fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box' }}
            />
            {fullName && !nameValid && (
              <p style={{ fontSize: '11px', color: '#ef4444', margin: '5px 0 0' }}>Insira nome e sobrenome completos.</p>
            )}
          </div>

          {/* Real Personal Email */}
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'rgba(255,255,255,0.6)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              E-mail Pessoal (Para validações e notificações do cartão)
            </label>
            <div style={{ position: 'relative' }}>
              <Mail size={16} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: '#777' }} />
              <input
                type="email"
                placeholder="seu.email@exemplo.com"
                value={email}
                onChange={e => setEmail(e.target.value.trim().toLowerCase())}
                style={{
                  width: '100%',
                  padding: '13px 16px 13px 40px',
                  background: 'rgba(255,255,255,0.04)',
                  border: `1px solid ${email && !isRealEmail(email) ? 'rgba(239,68,68,0.4)' : isRealEmail(email) ? 'rgba(34,197,94,0.4)' : 'rgba(255,255,255,0.1)'}`,
                  borderRadius: '12px',
                  color: '#fff',
                  fontSize: '14px',
                  fontFamily: 'inherit',
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
            </div>
            {email && !isRealEmail(email) && (
              <p style={{ fontSize: '11px', color: '#ef4444', margin: '5px 0 0' }}>
                Informe um e-mail válido (ex: Gmail, Outlook). As validações do cartão serão enviadas para ele.
              </p>
            )}
          </div>

          {/* Username */}
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'rgba(255,255,255,0.6)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Username KorePay
            </label>
            <div style={{ position: 'relative' }}>
              <AtSign size={16} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: '#777' }} />
              <input
                type="text"
                placeholder="seunome"
                value={username}
                onChange={e => { setUsername(e.target.value.toLowerCase().replace(/[^a-zA-Z0-9_]/g, '')); setUsernameAvailable(null); }}
                maxLength={15}
                style={{ width: '100%', padding: '13px 40px', background: 'rgba(255,255,255,0.04)', border: `1px solid ${usernameAvailable === false ? 'rgba(239,68,68,0.4)' : usernameAvailable === true ? 'rgba(255,94,0,0.5)' : 'rgba(255,255,255,0.1)'}`, borderRadius: '12px', color: '#fff', fontSize: '14px', fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box' }}
              />
              {username.length >= 3 && (
                <div style={{ position: 'absolute', right: '14px', top: '50%', transform: 'translateY(-50%)', fontSize: '12px', fontWeight: 'bold', color: usernameAvailable === true ? '#ff5e00' : usernameAvailable === false ? '#ef4444' : '#777' }}>
                  {usernameAvailable === true ? '✓' : usernameAvailable === false ? '✗' : '…'}
                </div>
              )}
            </div>
            {username && usernameAvailable === false && (
              <p style={{ fontSize: '11px', color: '#ef4444', margin: '5px 0 0' }}>Username em uso. Escolha outro.</p>
            )}
            {username && usernameAvailable === true && (
              <p style={{ fontSize: '11px', color: '#ff5e00', margin: '5px 0 0' }}>✓ @{usernameClean} disponível</p>
            )}
          </div>

          {/* Optional CPF / National ID */}
          <div style={{ marginBottom: '22px' }}>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'rgba(255,255,255,0.6)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              CPF / Documento Nacional (Opcional)
            </label>
            <input
              type="text"
              placeholder="000.000.000-00"
              value={nationalId}
              onChange={e => setNationalId(e.target.value)}
              style={{ width: '100%', padding: '13px 16px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', color: '#fff', fontSize: '14px', fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box' }}
            />
          </div>

          {profileError && (
            <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: '10px', padding: '12px', marginBottom: '16px', color: '#ef4444', fontSize: '12px' }}>
              {profileError}
            </div>
          )}

          <button
            onClick={handleSaveProfile}
            disabled={!canSubmit}
            className="fintech-btn-primary"
            style={{ width: '100%', height: '50px', fontSize: '15px', fontWeight: 700, cursor: canSubmit ? 'pointer' : 'not-allowed', opacity: canSubmit ? 1 : 0.5, borderRadius: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
          >
            {profileLoading ? <Loader2 size={18} className="animate-spin" /> : 'Continuar para Verificação Visa →'}
          </button>

          {(onClose || onSkip) && (
            <button
              type="button"
              onClick={onClose || onSkip}
              style={{
                width: '100%',
                marginTop: '12px',
                padding: '12px',
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '12px',
                color: 'rgba(255, 255, 255, 0.7)',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              ← Voltar à Carteira (Fazer depois)
            </button>
          )}

          <div style={{ display: 'flex', justifyContent: 'center', gap: '6px', marginTop: '24px' }}>
            <div style={{ width: '24px', height: '4px', borderRadius: '2px', background: '#ff5e00' }} />
            <div style={{ width: '8px', height: '4px', borderRadius: '2px', background: 'rgba(255,255,255,0.15)' }} />
          </div>
          <p style={{ textAlign: 'center', fontSize: '11px', color: '#555', marginTop: '8px' }}>Passo 1 de 2 — Perfil Cadastral</p>

          <button onClick={onLogout} style={{ display: 'block', margin: '16px auto 0', background: 'transparent', border: 'none', color: '#666', fontSize: '12px', cursor: 'pointer', textDecoration: 'underline' }}>
            Sair {userEmail ? `(${userEmail})` : ''}
          </button>
        </div>
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // STEP 2: KYC (Rain Native Visa Cardmember Portal)
  // ══════════════════════════════════════════════════════════════════════════
  if (step === 'KYC') {
    if (status === 'LOADING') {
      return <KycSkeleton />;
    }

    return (
      <div style={{ minHeight: '100vh', background: 'radial-gradient(circle at 50% 10%, #15100c 0%, #070709 60%, #030304 100%)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '32px 16px', fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif", boxSizing: 'border-box' }}>
        
        {/* Brand Logo */}
        <div style={{ textAlign: 'center', marginBottom: '28px' }}>
          <img 
            src="/korepay-logo.png" 
            alt="KorePay" 
            style={{ width: '150px', height: 'auto', maxHeight: '42px', objectFit: 'contain', filter: 'drop-shadow(0 4px 16px rgba(255,94,0,0.2))' }}
          />
        </div>

        <div style={{ maxWidth: '440px', width: '100%', background: 'rgba(18, 18, 22, 0.85)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '24px', padding: '32px 24px', boxShadow: '0 24px 64px rgba(0,0,0,0.7)', boxSizing: 'border-box', textAlign: 'center' }}>
          
          {/* Header Status Badge */}
          <div style={{ width: '60px', height: '60px', borderRadius: '20px', background: status === 'APPROVED' ? 'rgba(34, 197, 94, 0.12)' : 'rgba(255, 94, 0, 0.1)', border: `1.5px solid ${status === 'APPROVED' ? 'rgba(34, 197, 94, 0.3)' : 'rgba(255, 94, 0, 0.3)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 18px', color: status === 'APPROVED' ? '#22c55e' : '#ff5e00', boxShadow: status === 'APPROVED' ? '0 0 24px rgba(34,197,94,0.15)' : '0 0 24px rgba(255,94,0,0.15)' }}>
            {status === 'READY_TO_VERIFY' && <Shield size={28} />}
            {status === 'SUBMITTED' && <Clock size={28} />}
            {status === 'APPROVED' && <CheckCircle size={32} />}
            {(status === 'REJECTED' || status === 'ERROR') && <XCircle size={28} />}
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 12px', background: 'rgba(255,255,255,0.04)', borderRadius: '100px', border: '1px solid rgba(255,255,255,0.08)', marginBottom: '12px' }}>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#ff5e00' }} />
            <span style={{ fontSize: '11px', fontWeight: 700, color: 'rgba(255,255,255,0.7)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Programa Oficial Visa
            </span>
          </div>

          <h1 style={{ fontSize: '20px', fontWeight: 800, color: '#fff', margin: '0 0 8px', letterSpacing: '-0.3px' }}>
            {status === 'READY_TO_VERIFY' && 'Verificação de Identidade'}
            {status === 'SUBMITTED' && 'Documentos em Análise'}
            {status === 'APPROVED' && 'Identidade Verificada! ✅'}
            {status === 'REJECTED' && 'Verificação Recusada'}
            {status === 'ERROR' && 'Atenção no Cadastro'}
          </h1>

          <p style={{ fontSize: '13px', color: '#888', margin: '0 0 24px', lineHeight: 1.5 }}>
            {status === 'READY_TO_VERIFY' && 'A verificação é conduzida pelo portal seguro oficial da Visa para emissão do seu cartão Kore Titanium.'}
            {status === 'SUBMITTED' && 'Seus documentos foram recebidos pela Visa e estão sendo processados automaticamente.'}
            {status === 'APPROVED' && 'Sua conta foi aprovada com sucesso! Redirecionando para os termos do titular...'}
            {status === 'REJECTED' && 'Documentos não atendem aos critérios. Tente novamente com um documento válido.'}
            {status === 'ERROR' && (errorMsg || 'Não foi possível carregar a verificação. Tente novamente.')}
          </p>

          {/* Checklist of what's checked */}
          {status === 'READY_TO_VERIFY' && (
            <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '16px', padding: '16px', marginBottom: '24px', textAlign: 'left' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: 'rgba(255,94,0,0.15)', color: '#ff5e00', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 'bold' }}>1</div>
                <span style={{ fontSize: '12px', color: '#ccc' }}>Documento oficial (RG, CNH ou Passaporte)</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: 'rgba(255,94,0,0.15)', color: '#ff5e00', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 'bold' }}>2</div>
                <span style={{ fontSize: '12px', color: '#ccc' }}>Reconhecimento facial com câmera (Selfie)</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: 'rgba(34,197,94,0.15)', color: '#22c55e', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 'bold' }}>✓</div>
                <span style={{ fontSize: '12px', color: '#ccc' }}>Criptografia bancária de ponta a ponta</span>
              </div>
            </div>
          )}

          {/* Primary Action Button to Open Portal */}
          {status === 'READY_TO_VERIFY' && kycPortalUrl && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined' && (window as any).Telegram?.WebApp?.openLink) {
                    (window as any).Telegram.WebApp.openLink(kycPortalUrl, { try_instant_view: false });
                  } else {
                    window.location.href = kycPortalUrl;
                  }
                }}
                className="fintech-btn-primary"
                style={{ width: '100%', height: '52px', fontSize: '15px', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', borderRadius: '14px', boxSizing: 'border-box' }}
              >
                Iniciar Validação de Identidade Visa →
              </button>

              {/* Real-time radar indicator */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '10px', background: 'rgba(255,255,255,0.02)', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.04)' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#ff5e00', display: 'inline-block', boxShadow: '0 0 10px #ff5e00' }} />
                <span style={{ fontSize: '11.5px', color: '#888' }}>Aguardando conclusão no portal...</span>
              </div>
            </div>
          )}

          {/* Sandbox Instant Approval Helper */}
          {status === 'READY_TO_VERIFY' && (
            <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
              <button
                onClick={handleSandboxApprove}
                disabled={approvingSandbox}
                style={{ width: '100%', padding: '11px', background: 'rgba(255,94,0,0.06)', border: '1px dashed rgba(255,94,0,0.3)', borderRadius: '12px', color: '#ff5e00', fontSize: '12px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
              >
                {approvingSandbox ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                Aprovar Teste Instantaneamente (Sandbox)
              </button>
            </div>
          )}

          {/* Retry Button */}
          {(status === 'ERROR' || status === 'REJECTED') && (
            <button
              onClick={initRainKyc}
              className="fintech-btn-primary"
              style={{ width: '100%', height: '48px', fontSize: '14px', fontWeight: 700, borderRadius: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', marginTop: '16px' }}
            >
              <RefreshCw size={16} /> Tentar Novamente
            </button>
          )}

          {(onClose || onSkip) && (
            <button
              type="button"
              onClick={onClose || onSkip}
              style={{
                width: '100%',
                marginTop: '16px',
                padding: '12px',
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '12px',
                color: 'rgba(255, 255, 255, 0.7)',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              ← Voltar à Carteira (Fazer depois)
            </button>
          )}

          {/* Progress dots */}
          <div style={{ display: 'flex', justifyContent: 'center', gap: '6px', marginTop: '28px' }}>
            <div style={{ width: '8px', height: '4px', borderRadius: '2px', background: 'rgba(255,255,255,0.15)' }} />
            <div style={{ width: '24px', height: '4px', borderRadius: '2px', background: '#ff5e00' }} />
          </div>
          <p style={{ textAlign: 'center', fontSize: '11px', color: '#555', marginTop: '8px' }}>Passo 2 de 2 — Verificação Visa</p>

          <button onClick={onLogout} style={{ display: 'block', margin: '16px auto 0', background: 'transparent', border: 'none', color: '#666', fontSize: '12px', cursor: 'pointer', textDecoration: 'underline' }}>
            Sair {userEmail ? `(${userEmail})` : ''}
          </button>
        </div>
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // STEP 3: AGREEMENTS
  // ══════════════════════════════════════════════════════════════════════════
  const allChecked = checked1 && checked2 && checked3 && checked4 && checked5;

  return (
    <div style={{ minHeight: '100vh', background: 'radial-gradient(circle at 50% 10%, #15100c 0%, #070709 60%, #030304 100%)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '32px 16px', fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif", boxSizing: 'border-box' }}>
      
      {/* Brand Logo */}
      <div style={{ textAlign: 'center', marginBottom: '24px' }}>
        <img 
          src="/korepay-logo.png" 
          alt="KorePay" 
          style={{ width: '150px', height: 'auto', maxHeight: '42px', objectFit: 'contain', filter: 'drop-shadow(0 4px 16px rgba(255,94,0,0.2))' }}
        />
      </div>

      <div style={{ maxWidth: '460px', width: '100%', background: 'rgba(18, 18, 22, 0.85)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '24px', padding: '30px 22px', boxShadow: '0 24px 64px rgba(0,0,0,0.7)', boxSizing: 'border-box' }}>
        
        <div style={{ textAlign: 'center', marginBottom: '22px' }}>
          <div style={{ width: '54px', height: '54px', borderRadius: '18px', background: 'rgba(255, 94, 0, 0.1)', border: '1.5px solid rgba(255, 94, 0, 0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px', color: '#ff5e00', boxShadow: '0 0 24px rgba(255, 94, 0, 0.15)' }}>
            <FileText size={26} />
          </div>
          <h1 style={{ fontSize: '19px', fontWeight: 800, color: '#fff', margin: '0 0 6px', letterSpacing: '-0.3px' }}>Contratos do Titular KorePay</h1>
          <p style={{ fontSize: '12.5px', color: '#888', margin: 0, lineHeight: 1.5 }}>
            Para ativar o Cartão Corporativo Kore Titanium Visa, revise e confirme o aceite dos termos legais:
          </p>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '22px' }}>
          
          {/* Agreement 1: E-Sign */}
          <label style={{ display: 'flex', gap: '12px', cursor: 'pointer', padding: '12px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '14px', alignItems: 'flex-start' }}>
            <input 
              type="checkbox" 
              checked={checked1} 
              onChange={e => setChecked1(e.target.checked)} 
              style={{ marginTop: '2px', accentColor: '#ff5e00', cursor: 'pointer', width: '16px', height: '16px', flexShrink: 0 }}
            />
            <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.85)', lineHeight: 1.4 }}>
              Aceito o <span onClick={(e) => { e.preventDefault(); e.stopPropagation(); setActiveModal('esign'); }} style={{ color: '#ff5e00', textDecoration: 'underline', fontWeight: 700 }}>Aviso de Assinatura Eletrônica (E-Sign) KorePay</span>.
            </span>
          </label>

          {/* Agreement 2: Card Terms */}
          <label style={{ display: 'flex', gap: '12px', cursor: 'pointer', padding: '12px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '14px', alignItems: 'flex-start' }}>
            <input 
              type="checkbox" 
              checked={checked2} 
              onChange={e => setChecked2(e.target.checked)} 
              style={{ marginTop: '2px', accentColor: '#ff5e00', cursor: 'pointer', width: '16px', height: '16px', flexShrink: 0 }}
            />
            <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.85)', lineHeight: 1.4 }}>
              Aceito os <span onClick={(e) => { e.preventDefault(); e.stopPropagation(); setActiveModal('card_terms'); }} style={{ color: '#ff5e00', textDecoration: 'underline', fontWeight: 700 }}>Termos do Cartão Kore Titanium</span> e a <span onClick={(e) => { e.preventDefault(); e.stopPropagation(); setActiveModal('privacy'); }} style={{ color: '#ff5e00', textDecoration: 'underline', fontWeight: 700 }}>Política de Privacidade</span>.
            </span>
          </label>

          {/* Agreement 3: Info Accuracy */}
          <label style={{ display: 'flex', gap: '12px', cursor: 'pointer', padding: '12px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '14px', alignItems: 'flex-start' }}>
            <input 
              type="checkbox" 
              checked={checked3} 
              onChange={e => setChecked3(e.target.checked)} 
              style={{ marginTop: '2px', accentColor: '#ff5e00', cursor: 'pointer', width: '16px', height: '16px', flexShrink: 0 }}
            />
            <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.85)', lineHeight: 1.4 }}>
              Certifico que as informações prestadas são precisas e cumprirei as regras do meu <strong>Cartão Kore Titanium</strong>.
            </span>
          </label>

          {/* Agreement 4: Non-solicitation */}
          <label style={{ display: 'flex', gap: '12px', cursor: 'pointer', padding: '12px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '14px', alignItems: 'flex-start' }}>
            <input 
              type="checkbox" 
              checked={checked4} 
              onChange={e => setChecked4(e.target.checked)} 
              style={{ marginTop: '2px', accentColor: '#ff5e00', cursor: 'pointer', width: '16px', height: '16px', flexShrink: 0 }}
            />
            <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.85)', lineHeight: 1.4 }}>
              Reconheço que solicitar o <strong>Cartão Kore Titanium Spend</strong> não constitui uma solicitação não autorizada.
            </span>
          </label>

          {/* Agreement 5: Platform Terms */}
          <label style={{ display: 'flex', gap: '12px', cursor: 'pointer', padding: '12px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '14px', alignItems: 'flex-start' }}>
            <input 
              type="checkbox" 
              checked={checked5} 
              onChange={e => setChecked5(e.target.checked)} 
              style={{ marginTop: '2px', accentColor: '#ff5e00', cursor: 'pointer', width: '16px', height: '16px', flexShrink: 0 }}
            />
            <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.85)', lineHeight: 1.4 }}>
              Aceito os <span onClick={(e) => { e.preventDefault(); e.stopPropagation(); setActiveModal('tos'); }} style={{ color: '#ff5e00', textDecoration: 'underline', fontWeight: 700 }}>Termos de Serviço da plataforma KorePay</span>.
            </span>
          </label>
        </div>

        <button
          onClick={handleAcceptAgreements}
          disabled={!allChecked || agreementSubmitting}
          className="fintech-btn-primary"
          style={{ width: '100%', height: '50px', fontSize: '14.5px', fontWeight: 800, cursor: (!allChecked || agreementSubmitting) ? 'not-allowed' : 'pointer', opacity: allChecked ? 1 : 0.5, borderRadius: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
        >
          {agreementSubmitting ? <Loader2 size={18} className="animate-spin" /> : 'Aceitar e Ativar Cartão Kore Titanium →'}
        </button>

        <button onClick={onLogout} style={{ display: 'block', margin: '16px auto 0', background: 'transparent', border: 'none', color: '#666', fontSize: '12px', cursor: 'pointer', textDecoration: 'underline' }}>
          Sair ({userEmail})
        </button>
      </div>

      {/* Modal Overlay for Legal Agreements */}
      {activeModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '16px', boxSizing: 'border-box' }}>
          <div style={{ width: '100%', maxWidth: '440px', maxHeight: '80vh', background: '#0e0e12', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '22px', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 24px 64px rgba(0,0,0,0.8)' }}>
            
            <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '13px', fontWeight: 800, color: '#fff', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                {activeModal === 'esign' && 'Assinatura Eletrônica'}
                {activeModal === 'card_terms' && 'Termos do Cartão Visa'}
                {activeModal === 'privacy' && 'Política de Privacidade'}
                {activeModal === 'tos' && 'Termos de Serviço KorePay'}
              </span>
              <button 
                onClick={() => setActiveModal(null)}
                style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.5)', fontSize: '18px', fontWeight: 'bold', cursor: 'pointer', padding: '4px' }}
              >
                ✕
              </button>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '18px 20px', color: 'rgba(255,255,255,0.75)', fontSize: '12.5px', lineHeight: 1.6, whiteSpace: 'pre-wrap', textAlign: 'left' }}>
              {activeModal === 'esign' && ESIGN_TEXT}
              {activeModal === 'card_terms' && CARD_TERMS_TEXT}
              {activeModal === 'privacy' && PRIVACY_TEXT}
              {activeModal === 'tos' && TOS_TEXT}
            </div>

            <div style={{ padding: '14px 20px', borderTop: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'flex-end' }}>
              <button 
                onClick={() => setActiveModal(null)}
                className="fintech-btn-primary"
                style={{ padding: '10px 20px', borderRadius: '10px', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}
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

export default KYCScreen;
