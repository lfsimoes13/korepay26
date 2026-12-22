import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle, Clock, Loader2, Shield, XCircle, RefreshCw, User, AtSign, FileText, Mail, Phone, Calendar, CreditCard, MapPin } from 'lucide-react';
import { KycSkeleton } from './Skeletons';

const isRealEmail = (e?: string) => {
  if (!e) return false;
  const clean = e.trim().toLowerCase();
  return clean.includes('@') && !clean.endsWith('@korepay.com') && !clean.endsWith('@shiftpay.com') && !clean.startsWith('didprivy') && !clean.startsWith('did:privy:') && clean.includes('.');
};

const COUNTRY_CODES = [
  { code: '55', iso3: 'BRA', label: '🇧🇷 +55 (Brasil)' },
  { code: '595', iso3: 'PRY', label: '🇵🇾 +595 (Paraguai)' },
  { code: '1', iso3: 'USA', label: '🇺🇸 +1 (EUA / Canadá)' },
  { code: '54', iso3: 'ARG', label: '🇦🇷 +54 (Argentina)' },
  { code: '598', iso3: 'URY', label: '🇺🇾 +598 (Uruguai)' },
  { code: '56', iso3: 'CHL', label: '🇨🇱 +56 (Chile)' },
  { code: '57', iso3: 'COL', label: '🇨🇴 +57 (Colômbia)' },
  { code: '52', iso3: 'MEX', label: '🇲🇽 +52 (México)' },
  { code: '351', iso3: 'PRT', label: '🇵🇹 +351 (Portugal)' },
  { code: '34', iso3: 'ESP', label: '🇪🇸 +34 (Espanha)' },
  { code: '44', iso3: 'GBR', label: '🇬🇧 +44 (Reino Unido)' },
  { code: '971', iso3: 'ARE', label: '🇦🇪 +971 (Emirados)' },
];

const getCountryIso3ByDdi = (ddi: string): string => {
  return COUNTRY_CODES.find(c => c.code === ddi)?.iso3 || 'BRA';
};

const stripLeadingDdi = (raw: string, ddi: string) => {
  const digits = raw.replace(/\D/g, '');
  if (ddi && digits.startsWith(ddi) && digits.length >= ddi.length + 7) {
    return digits.slice(ddi.length);
  }
  return digits;
};

const isRealPhone = (p?: string, countryCode = '55') => {
  if (!p) return false;
  const clean = stripLeadingDdi(p, countryCode);
  if (!clean || /^(\d)\1+$/.test(clean) || clean === '11999999999') return false;
  if (countryCode === '55') {
    return clean.length >= 10 && clean.length <= 11;
  }
  return clean.length >= 7 && clean.length <= 15;
};

const isValidBrazilCpf = (raw: string): boolean => {
  const digits = raw.replace(/\D/g, '');
  if (digits.length !== 11 || /^(\d)\1+$/.test(digits) || digits === '11122233344') return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(digits[i]) * (10 - i);
  let d1 = (sum * 10) % 11;
  if (d1 === 10) d1 = 0;
  if (d1 !== Number(digits[9])) return false;
  sum = 0;
  for (let i = 0; i < 10; i++) sum += Number(digits[i]) * (11 - i);
  let d2 = (sum * 10) % 11;
  if (d2 === 10) d2 = 0;
  return d2 === Number(digits[10]);
};

const formatCpfMask = (raw: string): string => {
  const d = raw.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
};

const formatCepMask = (raw: string): string => {
  const d = raw.replace(/\D/g, '').slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
};

const formatDobMask = (raw: string): string => {
  const d = raw.replace(/\D/g, '').slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
};

const isoToDobDisplay = (iso?: string): string => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

const parseDobToIso = (display: string): string | null => {
  const d = display.replace(/\D/g, '');
  if (d.length !== 8) return null;
  const day = Number(d.slice(0, 2));
  const month = Number(d.slice(2, 4));
  const year = Number(d.slice(4, 8));
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1920) return null;
  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) return null;
  const today = new Date();
  let age = today.getFullYear() - year;
  const mDiff = today.getMonth() - (month - 1);
  if (mDiff < 0 || (mDiff === 0 && today.getDate() < day)) age--;
  if (age < 18 || age > 105) return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

const extractKycPortalUrl = (data: any, fallbackUserId?: string): string => {
  const linkObj = data?.applicationCompletionLink || data?.applicationExternalVerificationLink;
  if (linkObj && typeof linkObj === 'object' && typeof linkObj.url === 'string' && linkObj.url.startsWith('http')) {
    try {
      const u = new URL(linkObj.url);
      if (linkObj.params && typeof linkObj.params === 'object') {
        for (const [k, v] of Object.entries(linkObj.params)) {
          if (v !== undefined && v !== null && String(v) !== '') {
            u.searchParams.set(k, String(v));
          }
        }
      }
      if (!u.searchParams.get('userId')) {
        const uid = data?.id || data?.rainUserId || fallbackUserId || '';
        if (uid) u.searchParams.set('userId', String(uid));
      }
      return u.toString();
    } catch {
      const uid = linkObj.params?.userId || data?.id || data?.rainUserId || fallbackUserId || '';
      const sig = linkObj.params?.signature || '';
      if (uid && sig) {
        return `${linkObj.url}?userId=${encodeURIComponent(uid)}&signature=${encodeURIComponent(sig)}`;
      }
    }
  }
  if (typeof linkObj === 'string' && linkObj.startsWith('http')) {
    return linkObj;
  }
  return '';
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
Caso necessite de vias impressas ou suporte para suas comunicações, entre em contato através do nosso canal oficial no Telegram: @supp_korepaybot (https://t.me/supp_korepaybot).`;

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
  // Inicia hidratando dados existentes; se o usuário já possui rain_user_id na Rain, avança direto para o acompanhamento (KYC).
  // Caso contrário, exige preenchimento completo dos dados reais antes de chamar a Rain.
  const [step, setStep] = useState<AppStep>('PROFILE');
  const [hydratingProfile, setHydratingProfile] = useState(true);

  // ── Profile Step State ─────────────────────────────────────────────────────
  const [fullName, setFullName] = useState(initialFullName || '');
  const [username, setUsername] = useState(initialUsername || '');
  const [email, setEmail] = useState(() => isRealEmail(userEmail) ? userEmail.trim().toLowerCase() : '');
  const [nationalId, setNationalId] = useState('');
  const [birthDateDisplay, setBirthDateDisplay] = useState(''); // DD/MM/AAAA
  const [phoneCountryCode, setPhoneCountryCode] = useState('55');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [street, setStreet] = useState('');
  const [addressNumber, setAddressNumber] = useState('');
  const [city, setCity] = useState('');
  const [addressState, setAddressState] = useState('');
  const [addressCountry, setAddressCountry] = useState('BRA');
  const [cepLoading, setCepLoading] = useState(false);
  const [cepAutoFilled, setCepAutoFilled] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [allowEmailOverride, setAllowEmailOverride] = useState(false);
  const [blockedEmail, setBlockedEmail] = useState('');
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);
  const usernameDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [vpHeight, setVpHeight] = useState<number | null>(() =>
    typeof window !== 'undefined' ? (window.visualViewport?.height || window.innerHeight) : null
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;
    const syncVp = () => {
      setVpHeight(vv?.height || window.innerHeight);
    };
    syncVp();
    vv?.addEventListener('resize', syncVp);
    vv?.addEventListener('scroll', syncVp);
    window.addEventListener('resize', syncVp);
    return () => {
      vv?.removeEventListener('resize', syncVp);
      vv?.removeEventListener('scroll', syncVp);
      window.removeEventListener('resize', syncVp);
    };
  }, []);

  const handleFieldFocusCapture = useCallback((e: React.FocusEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target || !['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
    window.setTimeout(() => {
      try {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch {}
    }, 260);
  }, []);

  const scrollOuterStyle: React.CSSProperties = {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    height: vpHeight ? `${vpHeight}px` : '100dvh',
    overflowY: 'auto',
    WebkitOverflowScrolling: 'touch',
    overscrollBehavior: 'contain',
    background: '#090909',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'flex-start',
    padding: '20px 14px calc(36px + env(safe-area-inset-bottom, 0px))',
    fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
    boxSizing: 'border-box',
    zIndex: 50
  };

  // ── Rain KYC State ─────────────────────────────────────────────────────────
  const [status, setStatus] = useState<KycStatus>('LOADING');
  const [kycPortalUrl, setKycPortalUrl] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState('');
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hasInitializedRainRef = useRef(false);
  const rainUserIdRef = useRef('');
  const onApprovedRef = useRef(onApproved);
  onApprovedRef.current = onApproved;

  // ── Persisted "KYC in progress" lock (prevents user from restarting KYC 2x after returning from external browser) ──
  const kycStartedKey = `korepay_kyc_started_${userId}`;
  const [kycStarted, setKycStarted] = useState<boolean>(() => {
    try {
      const ts = Number(localStorage.getItem(kycStartedKey) || 0);
      return ts > 0 && Date.now() - ts < 24 * 60 * 60 * 1000;
    } catch {
      return false;
    }
  });
  const checkKycStatusNow = useCallback(async () => {
    const rid = rainUserIdRef.current;
    if (!rid) return;
    try {
      const res = await fetch(`/api/rain-gateway?action=check-application&userId=${encodeURIComponent(rid)}`);
      if (res.ok) {
        const data = await res.json();
        const freshUrl = extractKycPortalUrl(data, rid);
        if (freshUrl) {
          setKycPortalUrl(prev => (!prev || !prev.includes('signature=')) ? freshUrl : prev);
        }
        const st = String(data?.applicationStatus || data?.status || '').toLowerCase();
        if (st === 'approved') {
          try { localStorage.removeItem(kycStartedKey); } catch {}
          setKycStarted(false);
          setStatus('APPROVED');
          handleKycApproved();
        } else if (st === 'denied' || st === 'rejected' || st === 'canceled' || st === 'cancelled') {
          try { localStorage.removeItem(kycStartedKey); } catch {}
          setKycStarted(false);
          setStatus('REJECTED');
        } else if (['needsverification', 'needs_verification', 'needsinformation', 'needs_information'].includes(st)) {
          setStatus('READY_TO_VERIFY');
        } else if (st === 'pending' || st === 'manualreview' || st === 'inreview') {
          setStatus('SUBMITTED');
        }
      }
    } catch {
      // silent
    }
  }, [kycStartedKey]);

  // Ao voltar da aba externa do KYC para o Mini-App, checa o status imediatamente
  useEffect(() => {
    if (step !== 'KYC' || !kycStarted) return;
    const onReturn = () => {
      if (typeof document === 'undefined' || !document.hidden) {
        checkKycStatusNow();
      }
    };
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [step, kycStarted, checkKycStatusNow]);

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

  // Hydrate existing profile & rain_user_id from user-scoped endpoint on mount (works for all users, never 403)
  useEffect(() => {
    let active = true;
    fetch('/api/rain-gateway?action=get-my-kyc-profile')
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (!active) return;
        const match = data?.profile;
        if (match) {
          const kd = match.kyc_data || {};
          if (kd.agreements_accepted?.acceptedAt) {
            try { localStorage.setItem(`korepay_agreements_accepted_${userId}`, 'true'); } catch {}
          }
          const canOverrideEmail = kd.allow_email_override === true;
          if (canOverrideEmail) {
            setAllowEmailOverride(true);
            setBlockedEmail(String(kd.blocked_kyc_email || '').trim().toLowerCase());
          }
          const savedEmail = kd.real_email || kd.email || '';
          if (isRealEmail(savedEmail)) {
            setEmail(savedEmail.trim().toLowerCase());
          } else if (canOverrideEmail) {
            setEmail('');
          } else if (isRealEmail(match.email) && !email) {
            setEmail(String(match.email).trim().toLowerCase());
          }
          const savedDdi = String(kd.phoneCountryCode || '55');
          setPhoneCountryCode(savedDdi);
          setAddressCountry(getCountryIso3ByDdi(savedDdi));
          const savedPhone = kd.phoneNumber || kd.phone || '';
          if (savedPhone && savedPhone !== '11999999999') setPhoneNumber(savedPhone);
          const savedCpf = kd.nationalId || '';
          if (savedCpf && savedCpf !== '11122233344') {
            setNationalId(savedDdi === '55' ? formatCpfMask(savedCpf) : savedCpf);
          }
          if (kd.birthDate && kd.birthDate !== '1995-01-01') {
            setBirthDateDisplay(isoToDobDisplay(kd.birthDate));
          }
          if (kd.address && kd.address.line1 && kd.address.line1 !== 'Av. Paulista, 1000') {
            if (kd.address.postalCode) setPostalCode(savedDdi === '55' ? formatCepMask(String(kd.address.postalCode)) : String(kd.address.postalCode));
            const parts = String(kd.address.line1).split(',');
            setStreet(parts[0]?.trim() || '');
            if (parts[1]) setAddressNumber(parts.slice(1).join(',').trim());
            if (kd.address.city) setCity(String(kd.address.city));
            if (kd.address.state) setAddressState(String(kd.address.state));
            if (kd.address.countryCode) setAddressCountry(String(kd.address.countryCode));
          }
          const savedName = kd.fullName || kd.full_name || '';
          if (savedName && !fullName) setFullName(savedName);
          const savedUser = kd.username || '';
          if (savedUser && !username) setUsername(savedUser);

          // Se já possui aplicação criada na Rain, avança direto para a tela de status do KYC
          if (match.rain_user_id) {
            rainUserIdRef.current = String(match.rain_user_id);
            setStep('KYC');
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setHydratingProfile(false);
      });
    return () => { active = false; };
  }, [userId, userEmail]);

  // Auto-preenchimento instantâneo de endereço via ViaCEP (Brasil)
  useEffect(() => {
    if (addressCountry !== 'BRA') return;
    const digits = postalCode.replace(/\D/g, '');
    if (digits.length !== 8) {
      setCepAutoFilled(false);
      return;
    }
    let cancelled = false;
    setCepLoading(true);
    fetch(`https://viacep.com.br/ws/${digits}/json/`)
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (cancelled || !d || d.erro) return;
        if (d.logradouro) setStreet(d.logradouro);
        if (d.localidade) setCity(d.localidade);
        if (d.uf) setAddressState(String(d.uf).toUpperCase());
        setCepAutoFilled(true);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setCepLoading(false);
      });
    return () => { cancelled = true; };
  }, [postalCode, addressCountry]);

  // ── Username availability debounce check ───────────────────────────────────
  useEffect(() => {
    if (!username || username.length < 3) {
      setUsernameAvailable(null);
      return;
    }
    if (usernameDebounceRef.current) clearTimeout(usernameDebounceRef.current);
    usernameDebounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/rain-gateway?action=check-username&username=${encodeURIComponent(username.trim().toLowerCase())}`);
        if (res.ok) {
          const data = await res.json();
          setUsernameAvailable(Boolean(data.available));
        }
      } catch {
        setUsernameAvailable(null);
      }
    }, 400);
  }, [username, userId]);

  // ── Save Profile & Proceed to Rain KYC ─────────────────────────────────────
  const handleSaveProfile = async () => {
    const cleanUsername = username.trim().toLowerCase().replace(/^@/, '');
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = stripLeadingDdi(phoneNumber, phoneCountryCode);
    const isoDob = parseDobToIso(birthDateDisplay);
    const isBrazil = phoneCountryCode === '55' && addressCountry === 'BRA';
    const cleanDoc = isBrazil ? nationalId.replace(/\D/g, '') : nationalId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    const cleanPostal = isBrazil ? postalCode.replace(/\D/g, '') : postalCode.trim();
    const composedLine1 = addressNumber.trim() ? `${street.trim()}, ${addressNumber.trim()}` : street.trim();

    const nameParts = fullName.trim().split(' ').filter(Boolean);
    if (nameParts.length < 2) {
      setProfileError('Por favor, informe seu nome completo conforme seu documento.');
      return;
    }
    if (!isoDob) {
      setProfileError('Informe uma data de nascimento válida (você precisa ter 18 anos ou mais).');
      return;
    }
    if (isBrazil ? !isValidBrazilCpf(cleanDoc) : cleanDoc.length < 5) {
      setProfileError(isBrazil ? 'Informe um CPF válido (11 dígitos reais).' : 'Informe o número do seu documento oficial.');
      return;
    }
    if (!/^[a-zA-Z0-9_]{3,15}$/.test(cleanUsername)) {
      setProfileError('Username: 3 a 15 caracteres (letras, números ou _).');
      return;
    }
    if (!isRealEmail(cleanEmail)) {
      setProfileError('Por favor, informe seu e-mail pessoal real.');
      return;
    }
    if (!isRealPhone(cleanPhone, phoneCountryCode)) {
      setProfileError(
        phoneCountryCode === '55'
          ? 'Informe seu celular válido com DDD (ex: 11 98888-7777).'
          : 'Informe um número de celular válido (7 a 15 dígitos, sem repetir o DDI).'
      );
      return;
    }
    if (!street.trim() || !addressNumber.trim() || !city.trim() || !addressState.trim() || (isBrazil ? cleanPostal.length !== 8 : cleanPostal.length < 3)) {
      setProfileError('Preencha seu endereço residencial completo (CEP, rua, número, cidade e UF).');
      return;
    }

    setProfileLoading(true);
    setProfileError('');
    try {
      const saveRes = await fetch('/api/sumsub-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          action: 'save-username', 
          userId, 
          username: cleanUsername, 
          fullName: fullName.trim(),
          email: cleanEmail,
          phoneCountryCode,
          phoneNumber: `+${phoneCountryCode}${cleanPhone}`,
          nationalId: cleanDoc,
          birthDate: isoDob,
          address: {
            line1: composedLine1,
            city: city.trim(),
            state: addressState.trim().toUpperCase(),
            postalCode: cleanPostal,
            countryCode: getCountryIso3ByDdi(phoneCountryCode)
          }
        }),
      });
      const saveData = await saveRes.json().catch(() => ({}));
      if (!saveRes.ok) {
        throw new Error(saveData.error || 'Erro ao registrar dados cadastrais.');
      }
      hasInitializedRainRef.current = false;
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
        const freshUrl = extractKycPortalUrl(data, appUserId);
        if (freshUrl) {
          setKycPortalUrl(prev => (!prev || !prev.includes('signature=')) ? freshUrl : prev);
        }
        const appStatus = (data.applicationStatus || data.status || '').toLowerCase();
        if (appStatus === 'approved') {
          if (pollRef.current) clearInterval(pollRef.current);
          try { localStorage.removeItem(kycStartedKey); } catch {}
          setStatus('APPROVED');
          setTimeout(handleKycApproved, 2000);
        } else if (['rejected', 'denied', 'canceled', 'cancelled', 'locked'].includes(appStatus)) {
          if (pollRef.current) clearInterval(pollRef.current);
          try { localStorage.removeItem(kycStartedKey); } catch {}
          setKycStarted(false);
          setKycPortalUrl('');
          setStatus('REJECTED');
        } else if (['manualreview', 'inreview', 'in_review', 'submitted'].includes(appStatus) || (appStatus === 'pending' && !freshUrl)) {
          setStatus('SUBMITTED');
        } else if (['needsverification', 'needs_verification', 'needsinformation', 'needs_information', 'pending'].includes(appStatus)) {
          setStatus('READY_TO_VERIFY');
        }
      }
    } catch (err) {
      console.warn('[Rain KYC] Check status failed:', err);
    }
  }, [handleKycApproved]);

  // ── Initiate Rain User Onboarding ──────────────────────────────────────────
  const initRainKyc = useCallback(async () => {
    if (hasInitializedRainRef.current) return;
    hasInitializedRainRef.current = true;
    setStatus('LOADING');
    setErrorMsg('');
    try {
      const nameParts = fullName.trim().split(' ').filter(Boolean);
      const firstName = nameParts[0] || '';
      const lastName = nameParts.slice(1).join(' ') || '';

      const cleanEmail = email.trim().toLowerCase();
      const effectiveEmail = isRealEmail(cleanEmail) 
        ? cleanEmail 
        : (isRealEmail(userEmail) ? userEmail.trim().toLowerCase() : '');

      const effectivePhone = stripLeadingDdi(phoneNumber, phoneCountryCode);
      const isoDob = parseDobToIso(birthDateDisplay);
      const isBrazil = phoneCountryCode === '55' && addressCountry === 'BRA';
      const cleanDoc = isBrazil ? nationalId.replace(/\D/g, '') : nationalId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      const cleanPostal = isBrazil ? postalCode.replace(/\D/g, '') : postalCode.trim();
      const composedLine1 = addressNumber.trim() ? `${street.trim()}, ${addressNumber.trim()}` : street.trim();

      // Se ainda não tem rain_user_id na Rain, exige todos os dados reais antes de criar a aplicação
      if (!rainUserIdRef.current && (!firstName || !lastName || !effectiveEmail || !isRealEmail(effectiveEmail) || !isoDob || !cleanDoc || !effectivePhone || !composedLine1 || !city.trim() || !addressState.trim() || !cleanPostal)) {
        setStep('PROFILE');
        setProfileError('Preencha seus dados reais completos abaixo para iniciar a verificação oficial Visa.');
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
            ...(isoDob ? { birthDate: isoDob } : {}),
            ...(cleanDoc ? { nationalId: cleanDoc } : {}),
            phoneCountryCode: phoneCountryCode || '55',
            phoneNumber: effectivePhone || undefined,
            username: username.trim().toLowerCase().replace(/^@/, ''),
            countryOfIssue: getCountryIso3ByDdi(phoneCountryCode),
            ...(composedLine1 && city.trim() ? {
              address: {
                line1: composedLine1,
                city: city.trim(),
                state: addressState.trim().toUpperCase(),
                postalCode: cleanPostal,
                countryCode: getCountryIso3ByDdi(phoneCountryCode)
              }
            } : {})
          },
          userId,
          username: username.trim().toLowerCase().replace(/^@/, '')
        })
      });

      const data = await res.json();
      if (!res.ok && data?.code === 'MISSING_REAL_KYC_DATA') {
        hasInitializedRainRef.current = false;
        setProfileError(data.error || 'Complete seus dados pessoais e endereço residencial.');
        setStep('PROFILE');
        return;
      }
      if (!res.ok && !data.id) {
        throw new Error(`${data.error || data.message || 'Falha ao iniciar verificação de identidade.'}${data.reference ? ` Referência: ${data.reference}` : ''}`);
      }

      const returnedId = data.id || data.rainUserId || rainUserIdRef.current;
      rainUserIdRef.current = returnedId;

      const appStatus = String(data.applicationStatus || data.status || '').toLowerCase();
      if (appStatus === 'approved') {
        try { localStorage.removeItem(kycStartedKey); } catch {}
        setStatus('APPROVED');
        setTimeout(handleKycApproved, 2000);
        return;
      }
      if (['rejected', 'denied', 'canceled', 'cancelled', 'locked'].includes(appStatus)) {
        try { localStorage.removeItem(kycStartedKey); } catch {}
        setKycStarted(false);
        setKycPortalUrl('');
        setStatus('REJECTED');
        return;
      }

      // Extract signed portal URL (or fetch it immediately via check-application if missing signature)
      let portalUrl = extractKycPortalUrl(data, returnedId);
      let effectiveStatus = appStatus;
      if ((!portalUrl || !portalUrl.includes('signature=')) && returnedId) {
        try {
          const checkRes = await fetch(`/api/rain-gateway?action=check-application&userId=${encodeURIComponent(returnedId)}`);
          if (checkRes.ok) {
            const checkData = await checkRes.json();
            const checkedStatus = String(checkData.applicationStatus || checkData.status || '').toLowerCase();
            if (checkedStatus) effectiveStatus = checkedStatus;
            if (checkedStatus === 'approved') {
              try { localStorage.removeItem(kycStartedKey); } catch {}
              setStatus('APPROVED');
              setTimeout(handleKycApproved, 2000);
              return;
            }
            if (['rejected', 'denied', 'canceled', 'cancelled', 'locked'].includes(checkedStatus)) {
              try { localStorage.removeItem(kycStartedKey); } catch {}
              setKycStarted(false);
              setKycPortalUrl('');
              setStatus('REJECTED');
              return;
            }
            const signedUrl = extractKycPortalUrl(checkData, returnedId);
            if (signedUrl) portalUrl = signedUrl;
          }
        } catch {}
      }

      if (!portalUrl) {
        // Sem link pendente na Rain (ex.: já enviado e em análise pela emissora) — nunca gerar URL sem assinatura (evita 404 da Rain)
        setKycPortalUrl('');
        if (['manualreview', 'inreview', 'in_review', 'submitted', 'pending'].includes(effectiveStatus)) {
          setStatus('SUBMITTED');
        } else {
          setErrorMsg('O cadastro foi iniciado, mas o link de verificação ainda não está disponível. Tente novamente para recuperar o link existente.');
          setStatus('ERROR');
        }
        return;
      }

      setKycPortalUrl(portalUrl);
      setStatus('READY_TO_VERIFY');

      // Start automatic polling every 12 seconds (only when tab is visible)
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        checkRainStatus(returnedId);
      }, 12000);

    } catch (err: any) {
      console.error('[Rain KYC Error]', err);
      setErrorMsg(err.message || 'Erro ao inicializar verificação oficial.');
      setStatus('ERROR');
    }
  }, [fullName, email, userEmail, nationalId, phoneNumber, phoneCountryCode, birthDateDisplay, addressCountry, postalCode, addressNumber, street, city, addressState, username, userId, kycStartedKey, handleKycApproved, checkRainStatus]);

  // Bootstrap KYC step
  useEffect(() => {
    if (step === 'KYC' && !hasInitializedRainRef.current) {
      initRainKyc();
    }
    const onVisible = () => {
      if (step === 'KYC' && typeof document !== 'undefined' && !document.hidden && rainUserIdRef.current) {
        checkRainStatus(rainUserIdRef.current);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [step, initRainKyc, checkRainStatus]);

  // ── Submit Agreements ──────────────────────────────────────────────────────
  const handleAcceptAgreements = async () => {
    if (!(checked1 && checked2 && checked3 && checked4 && checked5)) return;
    setAgreementSubmitting(true);
    try {
      localStorage.setItem(`korepay_agreements_accepted_${userId}`, 'true');
      await fetch('/api/rain-gateway?action=accept-card-agreements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acceptedAt: new Date().toISOString() })
      }).catch(() => {});
      onApproved();
    } catch (e) {
      console.error(e);
    } finally {
      setAgreementSubmitting(false);
    }
  };

  // ══════════════════════════════════════════════════════════════════════════
  // STEP 1: PROFILE (DADOS REAIS COMPLETOS + AUTO-PREENCHIMENTO VIACEP)
  // ══════════════════════════════════════════════════════════════════════════
  if (step === 'PROFILE') {
    if (hydratingProfile) {
      return <KycSkeleton />;
    }

    const nameParts = fullName.trim().split(' ').filter(Boolean);
    const nameValid = nameParts.length >= 2;
    const usernameClean = username.trim().toLowerCase().replace(/^@/, '');
    const usernameFormatValid = /^[a-zA-Z0-9_]{3,15}$/.test(usernameClean);
    const isBlockedSameEmail = Boolean(blockedEmail && email.trim().toLowerCase() === blockedEmail);
    const emailValid = isRealEmail(email) && !isBlockedSameEmail;
    const phoneValid = isRealPhone(phoneNumber, phoneCountryCode);
    const isBrazil = phoneCountryCode === '55' && addressCountry === 'BRA';
    const docDigits = isBrazil ? nationalId.replace(/\D/g, '') : nationalId.replace(/[^a-zA-Z0-9]/g, '');
    const docValid = isBrazil ? isValidBrazilCpf(docDigits) : docDigits.length >= 5;
    const dobIso = parseDobToIso(birthDateDisplay);
    const dobValid = Boolean(dobIso);
    const postalDigits = isBrazil ? postalCode.replace(/\D/g, '') : postalCode.trim();
    const addressValid =
      (isBrazil ? postalDigits.length === 8 : postalDigits.length >= 3) &&
      street.trim().length >= 2 &&
      addressNumber.trim().length >= 1 &&
      city.trim().length >= 2 &&
      addressState.trim().length >= 2;

    const canSubmit =
      nameValid &&
      dobValid &&
      docValid &&
      usernameFormatValid &&
      emailValid &&
      phoneValid &&
      addressValid &&
      usernameAvailable !== false &&
      !profileLoading;

    const isNameLocked = Boolean(initialFullName && initialFullName.trim().split(' ').filter(Boolean).length >= 2);
    const isEmailLocked = isRealEmail(userEmail) && !allowEmailOverride;
    const isUsernameLocked = Boolean(initialUsername && /^[a-zA-Z0-9_]{3,15}$/.test(initialUsername.replace(/^@/, '').trim()));

    const sectionTitleStyle: React.CSSProperties = {
      fontSize: '11px',
      fontWeight: 700,
      color: '#71717A',
      textTransform: 'uppercase',
      letterSpacing: '0.08em',
      marginBottom: '10px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between'
    };

    const inputBaseStyle = (valid?: boolean, hasError?: boolean, locked?: boolean): React.CSSProperties => ({
      width: '100%',
      padding: '11px 13px',
      background: locked ? '#1B1B1E' : '#212124',
      border: `1px solid ${
        locked
          ? 'rgba(34,197,94,0.28)'
          : hasError
            ? 'rgba(239,68,68,0.55)'
            : valid
              ? 'rgba(34,197,94,0.4)'
              : '#323238'
      }`,
      borderRadius: '12px',
      color: locked ? '#A1A1AA' : '#FAFAFA',
      cursor: locked ? 'not-allowed' : 'text',
      fontSize: '16px',
      fontFamily: 'inherit',
      outline: 'none',
      boxSizing: 'border-box',
      transition: 'border-color 0.15s ease'
    });

    const labelStyle: React.CSSProperties = {
      display: 'block',
      fontSize: '12px',
      fontWeight: 500,
      color: '#A1A1AA',
      marginBottom: '5px'
    };

    return (
      <div style={scrollOuterStyle} onFocusCapture={handleFieldFocusCapture}>
        <div style={{ width: '100%', maxWidth: '430px', marginTop: 'auto', marginBottom: 'auto' }}>
        {/* Brand Logo */}
        <div style={{ textAlign: 'center', marginBottom: '18px' }}>
          <img
            src="/korepay-logo.png"
            alt="KorePay"
            style={{ width: '132px', height: 'auto', maxHeight: '36px', objectFit: 'contain' }}
          />
        </div>

        <div style={{ width: '100%', background: '#151517', border: '1px solid #27272B', borderRadius: '24px', padding: '24px 20px', boxSizing: 'border-box' }}>
          <div style={{ textAlign: 'center', marginBottom: '20px' }}>
            <div style={{ width: '46px', height: '46px', borderRadius: '14px', background: 'rgba(255,107,43,0.1)', border: '1px solid rgba(255,107,43,0.28)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px', color: '#FF6B2B' }}>
              <CreditCard size={21} />
            </div>
            <h1 style={{ fontSize: '19px', fontWeight: 700, color: '#FAFAFA', margin: '0 0 6px', letterSpacing: '-0.02em' }}>
              Solicitar Cartão Visa
            </h1>
            <p style={{ fontSize: '12.5px', color: '#A1A1AA', margin: 0, lineHeight: 1.45 }}>
              Preencha seus dados exatamente como constam no seu documento oficial para aprovação imediata na emissora.
            </p>
          </div>

          {/* ── BLOCO 1: IDENTIFICAÇÃO DO TITULAR ── */}
          <div style={{ background: '#1B1B1F', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '16px', padding: '14px', marginBottom: '12px' }}>
            <div style={sectionTitleStyle}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <User size={13} color="#FF6B2B" /> Identificação do Titular
              </span>
              {nameValid && dobValid && docValid && (
                <span style={{ color: '#22C55E', fontSize: '11px', textTransform: 'none', letterSpacing: 0 }}>✓ Completo</span>
              )}
            </div>

            {/* Nome Completo */}
            <div style={{ marginBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '5px' }}>
                <label style={{ ...labelStyle, marginBottom: 0 }}>Nome completo (igual ao documento)</label>
                {isNameLocked && <span style={{ fontSize: '11px', fontWeight: 600, color: '#22C55E' }}>✓</span>}
              </div>
              <input
                type="text"
                placeholder="Ex.: João Carlos da Silva"
                value={fullName}
                readOnly={isNameLocked}
                onChange={e => { if (!isNameLocked) setFullName(e.target.value); }}
                style={inputBaseStyle(nameValid, Boolean(fullName && !nameValid), isNameLocked)}
              />
              {fullName && !nameValid && (
                <p style={{ fontSize: '11.5px', color: '#EF4444', margin: '5px 0 0' }}>Informe nome e sobrenome completos.</p>
              )}
            </div>

            {/* Grid 2 Colunas: CPF + Data de Nascimento */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.05fr 0.95fr', gap: '10px' }}>
              <div>
                <label style={labelStyle}>{isBrazil ? 'CPF do titular' : 'Nº Documento'}</label>
                <input
                  type="text"
                  inputMode={isBrazil ? 'numeric' : 'text'}
                  placeholder={isBrazil ? '000.000.000-00' : 'Passaporte / ID'}
                  value={nationalId}
                  onChange={e => setNationalId(isBrazil ? formatCpfMask(e.target.value) : e.target.value)}
                  style={inputBaseStyle(docValid, Boolean(nationalId.length >= (isBrazil ? 14 : 4) && !docValid))}
                />
              </div>
              <div>
                <label style={labelStyle}>Nascimento</label>
                <div style={{ position: 'relative' }}>
                  <Calendar size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#71717A', pointerEvents: 'none' }} />
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="DD/MM/AAAA"
                    value={birthDateDisplay}
                    onChange={e => setBirthDateDisplay(formatDobMask(e.target.value))}
                    style={{
                      ...inputBaseStyle(dobValid, Boolean(birthDateDisplay.length === 10 && !dobValid)),
                      paddingLeft: '30px',
                      paddingRight: '8px'
                    }}
                  />
                </div>
              </div>
            </div>
            {nationalId.length >= 14 && isBrazil && !docValid && (
              <p style={{ fontSize: '11.5px', color: '#EF4444', margin: '6px 0 0' }}>CPF inválido. Confira os dígitos informados.</p>
            )}
            {birthDateDisplay.length === 10 && !dobValid && (
              <p style={{ fontSize: '11.5px', color: '#EF4444', margin: '6px 0 0' }}>Data inválida ou menor de 18 anos.</p>
            )}
          </div>

          {/* ── BLOCO 2: CONTATO & @TAG ── */}
          <div style={{ background: '#1B1B1F', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '16px', padding: '14px', marginBottom: '12px' }}>
            <div style={sectionTitleStyle}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Mail size={13} color="#FF6B2B" /> Contato &amp; Acesso
              </span>
              {emailValid && phoneValid && usernameFormatValid && usernameAvailable !== false && (
                <span style={{ color: '#22C55E', fontSize: '11px', textTransform: 'none', letterSpacing: 0 }}>✓ Completo</span>
              )}
            </div>

            {/* E-mail */}
            <div style={{ marginBottom: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '5px' }}>
                <label style={{ ...labelStyle, marginBottom: 0 }}>E-mail pessoal</label>
                {isEmailLocked && <span style={{ fontSize: '11px', fontWeight: 600, color: '#22C55E' }}>✓</span>}
              </div>
              <div style={{ position: 'relative' }}>
                <Mail size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#71717A' }} />
                <input
                  type="email"
                  placeholder="seu.email@exemplo.com"
                  value={email}
                  readOnly={isEmailLocked}
                  onChange={e => { if (!isEmailLocked) setEmail(e.target.value.trim().toLowerCase()); }}
                  style={{
                    ...inputBaseStyle(emailValid, Boolean((email && !emailValid) || isBlockedSameEmail), isEmailLocked),
                    paddingLeft: '36px'
                  }}
                />
              </div>
              {isBlockedSameEmail && (
                <p style={{ fontSize: '11.5px', color: '#EF4444', margin: '5px 0 0' }}>
                  Este e-mail já foi usado em uma tentativa recusada. Informe outro e-mail pessoal.
                </p>
              )}
              {allowEmailOverride && !isBlockedSameEmail && (
                <p style={{ fontSize: '11.5px', color: '#A1A1AA', margin: '5px 0 0' }}>
                  Informe um novo e-mail e seus dados residenciais reais do Brasil.
                </p>
              )}
            </div>

            {/* Celular */}
            <div style={{ marginBottom: '10px' }}>
              <label style={labelStyle}>Celular / WhatsApp</label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <select
                  value={phoneCountryCode}
                  onChange={(e) => {
                    const nextCode = e.target.value;
                    setPhoneCountryCode(nextCode);
                    setAddressCountry(getCountryIso3ByDdi(nextCode));
                  }}
                  aria-label="Código do país (DDI)"
                  style={{
                    width: '118px',
                    flexShrink: 0,
                    padding: '11px 8px',
                    background: '#212124',
                    border: '1px solid #323238',
                    borderRadius: '12px',
                    color: '#FAFAFA',
                    fontSize: '16px',
                    fontFamily: 'inherit',
                    outline: 'none',
                    cursor: 'pointer'
                  }}
                >
                  {COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <div style={{ position: 'relative', flex: 1 }}>
                  <Phone size={15} style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: '#71717A' }} />
                  <input
                    type="tel"
                    placeholder={phoneCountryCode === '55' ? '(11) 98888-7777' : '981 123 456'}
                    value={phoneNumber}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v.startsWith('+')) {
                        const digits = v.replace(/\D/g, '');
                        const matched = [...COUNTRY_CODES]
                          .sort((a, b) => b.code.length - a.code.length)
                          .find((c) => digits.startsWith(c.code));
                        if (matched) {
                          setPhoneCountryCode(matched.code);
                          setAddressCountry(getCountryIso3ByDdi(matched.code));
                          setPhoneNumber(digits.slice(matched.code.length));
                          return;
                        }
                      }
                      setPhoneNumber(v);
                    }}
                    style={{
                      ...inputBaseStyle(phoneValid, Boolean(phoneNumber && !phoneValid)),
                      paddingLeft: '34px'
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Username */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '5px' }}>
                <label style={{ ...labelStyle, marginBottom: 0 }}>Username KorePay</label>
                {isUsernameLocked ? (
                  <span style={{ fontSize: '11px', fontWeight: 600, color: '#22C55E' }}>✓</span>
                ) : username && usernameAvailable === true ? (
                  <span style={{ fontSize: '11px', fontWeight: 600, color: '#22C55E' }}>@{usernameClean} disponível</span>
                ) : username && usernameAvailable === false ? (
                  <span style={{ fontSize: '11px', fontWeight: 600, color: '#EF4444' }}>Indisponível</span>
                ) : null}
              </div>
              <div style={{ position: 'relative' }}>
                <AtSign size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#71717A' }} />
                <input
                  type="text"
                  placeholder="seunome"
                  value={username}
                  readOnly={isUsernameLocked}
                  onChange={e => { if (!isUsernameLocked) { setUsername(e.target.value.toLowerCase().replace(/[^a-zA-Z0-9_]/g, '')); setUsernameAvailable(null); } }}
                  maxLength={15}
                  style={{
                    ...inputBaseStyle(usernameFormatValid && usernameAvailable !== false, usernameAvailable === false, isUsernameLocked),
                    paddingLeft: '36px'
                  }}
                />
              </div>
            </div>
          </div>

          {/* ── BLOCO 3: ENDEREÇO RESIDENCIAL (COM AUTO-PREENCHIMENTO VIACEP) ── */}
          <div style={{ background: '#1B1B1F', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '16px', padding: '14px', marginBottom: '16px' }}>
            <div style={sectionTitleStyle}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <MapPin size={13} color="#FF6B2B" /> Endereço Residencial
              </span>
              {cepLoading ? (
                <span style={{ color: '#FF8A4C', fontSize: '11px', textTransform: 'none', letterSpacing: 0 }}>Buscando CEP...</span>
              ) : cepAutoFilled || addressValid ? (
                <span style={{ color: '#22C55E', fontSize: '11px', textTransform: 'none', letterSpacing: 0 }}>✓ {cepAutoFilled ? 'CEP localizado' : 'Completo'}</span>
              ) : null}
            </div>

            {/* CEP + Número */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 0.85fr', gap: '10px', marginBottom: '10px' }}>
              <div>
                <label style={labelStyle}>{isBrazil ? 'CEP' : 'Código Postal'}</label>
                <input
                  type="text"
                  inputMode={isBrazil ? 'numeric' : 'text'}
                  placeholder={isBrazil ? '00000-000' : 'ZIP / Postal'}
                  value={postalCode}
                  onChange={e => setPostalCode(isBrazil ? formatCepMask(e.target.value) : e.target.value)}
                  style={inputBaseStyle(isBrazil ? postalDigits.length === 8 : postalDigits.length >= 3)}
                />
              </div>
              <div>
                <label style={labelStyle}>Número / Compl.</label>
                <input
                  type="text"
                  placeholder="Ex.: 142, Ap 31"
                  value={addressNumber}
                  onChange={e => setAddressNumber(e.target.value)}
                  style={inputBaseStyle(addressNumber.trim().length >= 1)}
                />
              </div>
            </div>

            {/* Rua / Logradouro */}
            <div style={{ marginBottom: '10px' }}>
              <label style={labelStyle}>Rua / Avenida</label>
              <input
                type="text"
                placeholder="Preenchido pelo CEP ou digite sua rua"
                value={street}
                onChange={e => setStreet(e.target.value)}
                style={inputBaseStyle(street.trim().length >= 2)}
              />
            </div>

            {/* Cidade + UF */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 0.6fr', gap: '10px' }}>
              <div>
                <label style={labelStyle}>Cidade</label>
                <input
                  type="text"
                  placeholder="Sua cidade"
                  value={city}
                  onChange={e => setCity(e.target.value)}
                  style={inputBaseStyle(city.trim().length >= 2)}
                />
              </div>
              <div>
                <label style={labelStyle}>{isBrazil ? 'UF' : 'Estado'}</label>
                <input
                  type="text"
                  maxLength={isBrazil ? 2 : 12}
                  placeholder={isBrazil ? 'SP' : 'State'}
                  value={addressState}
                  onChange={e => setAddressState(e.target.value.toUpperCase())}
                  style={{ ...inputBaseStyle(addressState.trim().length >= 2), textTransform: 'uppercase', textAlign: isBrazil ? 'center' : 'left' }}
                />
              </div>
            </div>
          </div>

          {profileError && (
            <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: '12px', padding: '12px', marginBottom: '14px', color: '#EF4444', fontSize: '12.5px', lineHeight: 1.45 }}>
              {profileError}
            </div>
          )}

          <button
            onClick={handleSaveProfile}
            disabled={!canSubmit}
            className="fintech-btn-primary"
            style={{ width: '100%', height: '48px', fontSize: '14.5px', fontWeight: 600, cursor: canSubmit ? 'pointer' : 'not-allowed', opacity: canSubmit ? 1 : 0.45, borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
          >
            {profileLoading ? <Loader2 size={18} className="animate-spin" /> : 'Continuar para foto do documento'}
          </button>

          {(onClose || onSkip) && (
            <button
              type="button"
              onClick={onClose || onSkip}
              style={{
                width: '100%',
                marginTop: '10px',
                padding: '12px',
                background: '#212124',
                border: '1px solid #323238',
                borderRadius: '12px',
                color: '#A1A1AA',
                fontSize: '13.5px',
                fontWeight: 500,
                cursor: 'pointer'
              }}
            >
              Voltar à carteira
            </button>
          )}

          <div style={{ display: 'flex', justifyContent: 'center', gap: '6px', marginTop: '20px' }}>
            <div style={{ width: '24px', height: '4px', borderRadius: '2px', background: '#FF6B2B' }} />
            <div style={{ width: '8px', height: '4px', borderRadius: '2px', background: '#242424' }} />
          </div>
          <p style={{ textAlign: 'center', fontSize: '11.5px', color: '#71717A', marginTop: '7px' }}>Etapa 1 de 2 · Dados do Titular Visa</p>

          <button onClick={onLogout} style={{ display: 'block', margin: '12px auto 0', background: 'transparent', border: 'none', color: '#71717A', fontSize: '12px', cursor: 'pointer' }}>
            Sair {userEmail ? `(${userEmail})` : ''}
          </button>
        </div>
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
      <div style={scrollOuterStyle}>
        <div style={{ width: '100%', maxWidth: '440px', marginTop: 'auto', marginBottom: 'auto' }}>
        {/* Brand Logo */}
        <div style={{ textAlign: 'center', marginBottom: '24px' }}>
          <img 
            src="/korepay-logo.png" 
            alt="KorePay" 
            style={{ width: '140px', height: 'auto', maxHeight: '38px', objectFit: 'contain' }}
          />
        </div>

        <div style={{ width: '100%', background: '#171717', border: '1px solid #2A2A2A', borderRadius: '24px', padding: '28px 24px', boxSizing: 'border-box', textAlign: 'center' }}>
          
          {/* Header Status Badge */}
          <div style={{ width: '52px', height: '52px', borderRadius: '16px', background: status === 'APPROVED' ? 'rgba(34, 197, 94, 0.12)' : '#242424', border: `1px solid ${status === 'APPROVED' ? 'rgba(34, 197, 94, 0.25)' : '#363636'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 18px', color: status === 'APPROVED' ? '#22C55E' : '#FF6B2B' }}>
            {status === 'READY_TO_VERIFY' && <Shield size={24} />}
            {status === 'SUBMITTED' && <Clock size={24} />}
            {status === 'APPROVED' && <CheckCircle size={26} />}
            {(status === 'REJECTED' || status === 'ERROR') && <XCircle size={24} />}
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 12px', background: '#242424', borderRadius: '100px', border: '1px solid #363636', marginBottom: '12px' }}>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#FF6B2B' }} />
            <span style={{ fontSize: '12px', fontWeight: 500, color: '#A1A1AA' }}>
              Programa Oficial Visa
            </span>
          </div>

          <h1 style={{ fontSize: '20px', fontWeight: 600, color: '#FAFAFA', margin: '0 0 8px', letterSpacing: '-0.02em' }}>
            {status === 'READY_TO_VERIFY' && (kycStarted ? 'Verificação em andamento' : 'Verificação de identidade')}
            {status === 'SUBMITTED' && 'Documentos em análise'}
            {status === 'APPROVED' && 'Identidade verificada'}
            {status === 'REJECTED' && 'Verificação recusada'}
            {status === 'ERROR' && 'Atenção no cadastro'}
          </h1>

          <p style={{ fontSize: '13.5px', color: '#A1A1AA', margin: '0 0 24px', lineHeight: 1.5 }}>
            {status === 'READY_TO_VERIFY' && (
              kycStarted
                ? 'Sua verificação foi iniciada no portal Visa. Assim que os documentos forem validados, seu cartão será liberado automaticamente (normalmente em 1 a 5 minutos).'
                : 'A verificação é conduzida pelo portal seguro da Visa para emissão do seu cartão.'
            )}
            {status === 'SUBMITTED' && 'Seus documentos foram recebidos e estão em processamento automático.'}
            {status === 'APPROVED' && 'Identidade validada pela emissora! Abrindo os termos do titular para encaminhar seu cartão à liberação final da KorePay...'}
            {status === 'REJECTED' && 'A emissora parceira Visa não aprovou a emissão do cartão neste cadastro (decisão definitiva da emissora).'}
            {status === 'ERROR' && (errorMsg || 'Não foi possível carregar a verificação. Tente novamente.')}
          </p>

          {/* Aviso tranquilizador quando o cartão é recusado pela emissora: carteira USDT segue 100% liberada */}
          {status === 'REJECTED' && (
            <div style={{ background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.25)', borderRadius: '16px', padding: '14px 16px', marginBottom: '18px', textAlign: 'left' }}>
              <div style={{ fontSize: '13px', fontWeight: 700, color: '#4ADE80', marginBottom: '4px' }}>
                ✓ Sua carteira USDT continua 100% ativa
              </div>
              <div style={{ fontSize: '12.5px', color: '#D4D4D8', lineHeight: 1.45 }}>
                Você pode continuar recebendo, guardando e enviando dólares digitais (USDT) normalmente na sua conta KorePay.
              </div>
            </div>
          )}

          {/* Checklist of what's checked (apenas antes de iniciar) */}
          {status === 'READY_TO_VERIFY' && !kycStarted && (
            <div style={{ background: '#242424', border: '1px solid #363636', borderRadius: '16px', padding: '16px', marginBottom: '24px', textAlign: 'left' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: 'rgba(255,107,43,0.16)', color: '#FF6B2B', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 600 }}>1</div>
                <span style={{ fontSize: '13px', color: '#FAFAFA' }}>Documento oficial (RG, CNH ou Passaporte)</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: 'rgba(255,107,43,0.16)', color: '#FF6B2B', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 600 }}>2</div>
                <span style={{ fontSize: '13px', color: '#FAFAFA' }}>Reconhecimento facial com câmera (Selfie)</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: 'rgba(34,197,94,0.16)', color: '#22C55E', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 600 }}>✓</div>
                <span style={{ fontSize: '13px', color: '#FAFAFA' }}>Criptografia de ponta a ponta</span>
              </div>
            </div>
          )}

          {/* Primary Action Button to Open Portal OR In-Progress Lock */}
          {status === 'READY_TO_VERIFY' && kycPortalUrl && (
            kycStarted ? (
              <div className="kp-kyc-card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div className="kp-kyc-bar-track">
                  <div className="kp-kyc-bar-fill" />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '12px', background: 'rgba(255,107,43,0.08)', borderRadius: '12px', border: '1px solid rgba(255,107,43,0.28)' }}>
                  <Clock size={16} className="animate-pulse" style={{ color: '#FF6B2B', flexShrink: 0 }} />
                  <span style={{ fontSize: '13px', fontWeight: 500, color: '#FAFAFA' }}>Status: Em andamento · Não envie novamente</span>
                </div>

                <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '14px', padding: '12px 14px', textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '9px', fontSize: '12.5px', color: '#E4E4E7' }}>
                    <span style={{ width: '18px', height: '18px', borderRadius: '50%', background: 'rgba(34,197,94,0.18)', color: '#4ADE80', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 700 }}>✓</span>
                    <span>Verificação iniciada no portal Visa</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '9px', fontSize: '12.5px', color: '#FAFAFA', fontWeight: 600 }}>
                    <span style={{ width: '18px', height: '18px', borderRadius: '50%', background: 'rgba(255,107,43,0.2)', color: '#FF6B2B', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 700 }}>2</span>
                    <span>Análise de documentos e revisão KorePay</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '9px', fontSize: '12.5px', color: '#71717A' }}>
                    <span style={{ width: '18px', height: '18px', borderRadius: '50%', background: 'rgba(255,255,255,0.06)', color: '#71717A', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 700 }}>3</span>
                    <span>Liberação do Cartão Visa + aviso no Telegram</span>
                  </div>
                </div>

                <div style={{ fontSize: '12px', color: '#A1A1AA', lineHeight: 1.5, textAlign: 'center', padding: '0 4px' }}>
                  Assim que a verificação for concluída, seu status é atualizado automaticamente para revisão da KorePay.
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const safeUrl = typeof kycPortalUrl === 'string' ? kycPortalUrl.trim() : '';
                    if (!safeUrl || !safeUrl.startsWith('http')) return;
                    window.location.href = safeUrl;
                  }}
                  style={{ background: 'transparent', border: 'none', color: '#A1A1AA', fontSize: '12.5px', textDecoration: 'underline', cursor: 'pointer', padding: '4px' }}
                >
                  Não conseguiu finalizar? Reabrir verificação
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <button
                  type="button"
                  onClick={() => {
                    const safeUrl = typeof kycPortalUrl === 'string' ? kycPortalUrl.trim() : '';
                    if (!safeUrl || !safeUrl.startsWith('http')) return;
                    try { localStorage.setItem(kycStartedKey, String(Date.now())); } catch {}
                    setKycStarted(true);
                    window.location.href = safeUrl;
                  }}
                  className="fintech-btn-primary"
                  style={{ width: '100%', height: '48px', fontSize: '14.5px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', borderRadius: '12px', boxSizing: 'border-box' }}
                >
                  Iniciar validação de identidade
                </button>

                {typeof window !== 'undefined' && Boolean((window as any).Telegram?.WebApp?.initData && (window as any).Telegram?.WebApp?.openLink) && (
                  <button
                    type="button"
                    onClick={() => {
                      const safeUrl = typeof kycPortalUrl === 'string' ? kycPortalUrl.trim() : '';
                      if (!safeUrl || !safeUrl.startsWith('http')) return;
                      try { localStorage.setItem(kycStartedKey, String(Date.now())); } catch {}
                      setKycStarted(true);
                      (window as any).Telegram.WebApp.openLink(safeUrl, { try_instant_view: false });
                    }}
                    style={{ background: 'transparent', border: 'none', color: '#A1A1AA', fontSize: '12px', textDecoration: 'underline', cursor: 'pointer', padding: '2px' }}
                  >
                    Problemas com a câmera? Abrir no navegador externo
                  </button>
                )}

                {/* Real-time status indicator */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '10px', background: '#242424', borderRadius: '12px', border: '1px solid #363636' }}>
                  <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: '#FF6B2B', display: 'inline-block' }} />
                  <span style={{ fontSize: '12px', color: '#A1A1AA' }}>Aguardando início da verificação...</span>
                </div>
              </div>
            )
          )}

          {/* Retry / Support Button */}
          {status === 'ERROR' && (
            <button
              onClick={() => { hasInitializedRainRef.current = false; initRainKyc(); }}
              className="fintech-btn-primary"
              style={{ width: '100%', height: '48px', fontSize: '14px', fontWeight: 600, borderRadius: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', marginTop: '16px' }}
            >
              <RefreshCw size={16} /> Tentar novamente
            </button>
          )}
          {status === 'REJECTED' && (
            <button
              type="button"
              onClick={() => {
                const tg = (window as any).Telegram?.WebApp;
                if (tg?.openTelegramLink) {
                  tg.openTelegramLink('https://t.me/supp_korepaybot');
                } else {
                  window.open('https://t.me/supp_korepaybot', '_blank');
                }
              }}
              className="fintech-btn-primary"
              style={{ width: '100%', height: '48px', fontSize: '14px', fontWeight: 600, borderRadius: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', marginTop: '16px' }}
            >
              Falar com o Suporte
            </button>
          )}

          {(onClose || onSkip) && (
            <button
              type="button"
              onClick={onClose || onSkip}
              style={{
                width: '100%',
                marginTop: '12px',
                padding: '12px',
                background: '#242424',
                border: '1px solid #363636',
                borderRadius: '12px',
                color: '#A1A1AA',
                fontSize: '13.5px',
                fontWeight: 500,
                cursor: 'pointer'
              }}
            >
              Voltar à carteira
            </button>
          )}

          {/* Progress dots */}
          <div style={{ display: 'flex', justifyContent: 'center', gap: '6px', marginTop: '24px' }}>
            <div style={{ width: '8px', height: '4px', borderRadius: '2px', background: '#242424' }} />
            <div style={{ width: '24px', height: '4px', borderRadius: '2px', background: '#FF6B2B' }} />
          </div>
          <p style={{ textAlign: 'center', fontSize: '12px', color: '#71717A', marginTop: '8px' }}>Etapa 2 de 2 · Verificação Visa</p>

          <button onClick={onLogout} style={{ display: 'block', margin: '14px auto 0', background: 'transparent', border: 'none', color: '#71717A', fontSize: '12.5px', cursor: 'pointer' }}>
            Sair {userEmail ? `(${userEmail})` : ''}
          </button>
        </div>
        </div>
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // STEP 3: AGREEMENTS
  // ══════════════════════════════════════════════════════════════════════════
  const allChecked = checked1 && checked2 && checked3 && checked4 && checked5;

  return (
    <div style={scrollOuterStyle}>
      <div style={{ width: '100%', maxWidth: '460px', marginTop: 'auto', marginBottom: 'auto' }}>
      {/* Brand Logo */}
      <div style={{ textAlign: 'center', marginBottom: '24px' }}>
        <img 
          src="/korepay-logo.png" 
          alt="KorePay" 
          style={{ width: '140px', height: 'auto', maxHeight: '38px', objectFit: 'contain' }}
        />
      </div>

      <div style={{ width: '100%', background: '#171717', border: '1px solid #2A2A2A', borderRadius: '24px', padding: '28px 24px', boxSizing: 'border-box' }}>
        
        <div style={{ textAlign: 'center', marginBottom: '22px' }}>
          <div style={{ width: '48px', height: '48px', borderRadius: '14px', background: '#242424', border: '1px solid #363636', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px', color: '#FF6B2B' }}>
            <FileText size={22} />
          </div>
          <h1 style={{ fontSize: '20px', fontWeight: 600, color: '#FAFAFA', margin: '0 0 6px', letterSpacing: '-0.02em' }}>Contratos do titular</h1>
          <p style={{ fontSize: '13.5px', color: '#A1A1AA', margin: 0, lineHeight: 1.5 }}>
            Para enviar seu Cartão Visa para liberação final da equipe KorePay (com aviso imediato no Telegram e e-mail), revise e confirme os termos abaixo:
          </p>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '22px' }}>
          
          {/* Agreement 1: E-Sign */}
          <label style={{ display: 'flex', gap: '12px', cursor: 'pointer', padding: '12px', background: '#242424', border: '1px solid #363636', borderRadius: '14px', alignItems: 'flex-start' }}>
            <input 
              type="checkbox" 
              checked={checked1} 
              onChange={e => setChecked1(e.target.checked)} 
              style={{ marginTop: '2px', accentColor: '#FF6B2B', cursor: 'pointer', width: '16px', height: '16px', flexShrink: 0 }}
            />
            <span style={{ fontSize: '13px', color: '#FAFAFA', lineHeight: 1.45 }}>
              Aceito o <span onClick={(e) => { e.preventDefault(); e.stopPropagation(); setActiveModal('esign'); }} style={{ color: '#FF6B2B', textDecoration: 'underline', fontWeight: 500 }}>Aviso de Assinatura Eletrônica (E-Sign)</span>.
            </span>
          </label>

          {/* Agreement 2: Card Terms */}
          <label style={{ display: 'flex', gap: '12px', cursor: 'pointer', padding: '12px', background: '#242424', border: '1px solid #363636', borderRadius: '14px', alignItems: 'flex-start' }}>
            <input 
              type="checkbox" 
              checked={checked2} 
              onChange={e => setChecked2(e.target.checked)} 
              style={{ marginTop: '2px', accentColor: '#FF6B2B', cursor: 'pointer', width: '16px', height: '16px', flexShrink: 0 }}
            />
            <span style={{ fontSize: '13px', color: '#FAFAFA', lineHeight: 1.45 }}>
              Aceito os <span onClick={(e) => { e.preventDefault(); e.stopPropagation(); setActiveModal('card_terms'); }} style={{ color: '#FF6B2B', textDecoration: 'underline', fontWeight: 500 }}>Termos do Cartão</span> e a <span onClick={(e) => { e.preventDefault(); e.stopPropagation(); setActiveModal('privacy'); }} style={{ color: '#FF6B2B', textDecoration: 'underline', fontWeight: 500 }}>Política de Privacidade</span>.
            </span>
          </label>

          {/* Agreement 3: Info Accuracy */}
          <label style={{ display: 'flex', gap: '12px', cursor: 'pointer', padding: '12px', background: '#242424', border: '1px solid #363636', borderRadius: '14px', alignItems: 'flex-start' }}>
            <input 
              type="checkbox" 
              checked={checked3} 
              onChange={e => setChecked3(e.target.checked)} 
              style={{ marginTop: '2px', accentColor: '#FF6B2B', cursor: 'pointer', width: '16px', height: '16px', flexShrink: 0 }}
            />
            <span style={{ fontSize: '13px', color: '#FAFAFA', lineHeight: 1.45 }}>
              Certifico que as informações prestadas são precisas e cumprirei as regras de uso do cartão.
            </span>
          </label>

          {/* Agreement 4: Non-solicitation */}
          <label style={{ display: 'flex', gap: '12px', cursor: 'pointer', padding: '12px', background: '#242424', border: '1px solid #363636', borderRadius: '14px', alignItems: 'flex-start' }}>
            <input 
              type="checkbox" 
              checked={checked4} 
              onChange={e => setChecked4(e.target.checked)} 
              style={{ marginTop: '2px', accentColor: '#FF6B2B', cursor: 'pointer', width: '16px', height: '16px', flexShrink: 0 }}
            />
            <span style={{ fontSize: '13px', color: '#FAFAFA', lineHeight: 1.45 }}>
              Reconheço que a solicitação do cartão foi realizada de forma voluntária e autorizada.
            </span>
          </label>

          {/* Agreement 5: Platform Terms */}
          <label style={{ display: 'flex', gap: '12px', cursor: 'pointer', padding: '12px', background: '#242424', border: '1px solid #363636', borderRadius: '14px', alignItems: 'flex-start' }}>
            <input 
              type="checkbox" 
              checked={checked5} 
              onChange={e => setChecked5(e.target.checked)} 
              style={{ marginTop: '2px', accentColor: '#FF6B2B', cursor: 'pointer', width: '16px', height: '16px', flexShrink: 0 }}
            />
            <span style={{ fontSize: '13px', color: '#FAFAFA', lineHeight: 1.45 }}>
              Aceito os <span onClick={(e) => { e.preventDefault(); e.stopPropagation(); setActiveModal('tos'); }} style={{ color: '#FF6B2B', textDecoration: 'underline', fontWeight: 500 }}>Termos de Serviço da plataforma KorePay</span>.
            </span>
          </label>
        </div>

        <button
          onClick={handleAcceptAgreements}
          disabled={!allChecked || agreementSubmitting}
          className="fintech-btn-primary"
          style={{ width: '100%', height: '48px', fontSize: '14.5px', fontWeight: 600, cursor: (!allChecked || agreementSubmitting) ? 'not-allowed' : 'pointer', opacity: allChecked ? 1 : 0.5, borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
        >
          {agreementSubmitting ? <Loader2 size={18} className="animate-spin" /> : 'Aceitar e ativar cartão'}
        </button>

        <button onClick={onLogout} style={{ display: 'block', margin: '14px auto 0', background: 'transparent', border: 'none', color: '#71717A', fontSize: '12.5px', cursor: 'pointer' }}>
          Sair ({userEmail})
        </button>
      </div>
      </div>

      {/* Modal Overlay for Legal Agreements */}
      {activeModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(9, 9, 9, 0.85)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '16px', boxSizing: 'border-box' }}>
          <div style={{ width: '100%', maxWidth: '440px', maxHeight: '80vh', background: '#171717', border: '1px solid #2A2A2A', borderRadius: '24px', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 24px 48px rgba(0,0,0,0.7)' }}>
            
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #2A2A2A', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '15px', fontWeight: 600, color: '#FAFAFA' }}>
                {activeModal === 'esign' && 'Assinatura Eletrônica'}
                {activeModal === 'card_terms' && 'Termos do Cartão Visa'}
                {activeModal === 'privacy' && 'Política de Privacidade'}
                {activeModal === 'tos' && 'Termos de Serviço KorePay'}
              </span>
              <button 
                onClick={() => setActiveModal(null)}
                style={{ background: '#242424', border: '1px solid #363636', color: '#A1A1AA', fontSize: '14px', cursor: 'pointer', width: '30px', height: '30px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                ✕
              </button>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '18px 20px', color: '#A1A1AA', fontSize: '13px', lineHeight: 1.6, whiteSpace: 'pre-wrap', textAlign: 'left' }}>
              {activeModal === 'esign' && ESIGN_TEXT}
              {activeModal === 'card_terms' && CARD_TERMS_TEXT}
              {activeModal === 'privacy' && PRIVACY_TEXT}
              {activeModal === 'tos' && TOS_TEXT}
            </div>

            <div style={{ padding: '14px 20px', borderTop: '1px solid #2A2A2A', display: 'flex', justifyContent: 'flex-end' }}>
              <button 
                onClick={() => setActiveModal(null)}
                className="fintech-btn-primary"
                style={{ padding: '10px 20px', borderRadius: '12px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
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
