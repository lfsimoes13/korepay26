import React, { useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  User,
  Fingerprint,
  Globe,
  Palette,
  Percent,
  MessageCircle,
  Shield,
  Lock,
  LogOut,
  X,
  Camera,
  Check,
  Trash2,
  Clock,
  EyeOff,
  AlertTriangle,
  CreditCard,
  Send,
  Mail,
  KeyRound,
  Bell,
  ShieldCheck,
  Smartphone,
  Headphones,
  Sparkles,
  BarChart2,
  FlaskConical,
  Share,
  PlusSquare,
  Download
} from 'lucide-react';
import { type UserFeatureFlags, loadFeatureFlags, saveFeatureFlags } from '../utils/featureFlags';
import { type AppLang, SUPPORTED_LANGS, getLangOption, t as getDict } from '../utils/i18n';
import { IosInstallGuide } from './IosInstallGuide';
import {
  type UserSecurityPrefs,
  type BiometricEnv,
  registerUserBiometric,
  verifyUserBiometric,
  saveLocalSecurityPrefs,
  hasLocalBiometricCredential,
  detectBiometricEnvironment,
  hashPin6
} from '../utils/biometricGuard';

import type { InviteSummary } from './ReferralBottomSheet';

export type SettingsSubView = 'MENU' | 'PERSONAL' | 'SECURITY' | 'DEVICES' | 'NOTIFICATIONS' | 'LANGUAGE' | 'FEES' | 'PRIVACY' | 'FEATURES' | 'INSTALL';

interface ProfileDrawerProps {
  open: boolean;
  embedded?: boolean;
  initialView?: SettingsSubView;
  onViewChange?: (view: SettingsSubView) => void;
  onClose: () => void;
  userId: string;
  kycStatus?: string | null;
  onStartKYC?: () => void;
  fullName: string;
  username?: string;
  email: string;
  lang: AppLang;
  onLangChange: (lang: AppLang) => void;
  displayCurrency?: 'USD' | 'BRL';
  onDisplayCurrencyChange?: (currency: 'USD' | 'BRL') => void;
  avatarUrl: string | null;
  onAvatarChange: (url: string | null) => void;
  securityPrefs: UserSecurityPrefs;
  onSecurityPrefsChange: (prefs: UserSecurityPrefs) => void;
  referralSummary?: InviteSummary | null;
  referralLoading?: boolean;
  onOpenReferralSheet?: () => void;
  logAction?: (type: 'info' | 'success' | 'error' | 'web3', msg: string) => void;
  onProfileSaved: (next: { fullName: string; username: string }) => void;
  onLogout: () => void;
}

const COPY = {
  PT: {
    personalDetails: 'Dados Pessoais',
    passcode: 'Senha e Biometria',
    language: 'Idioma',
    languageVal: 'Português (BR)',
    appearance: 'Aparência',
    appearanceVal: 'Escuro',
    limitsAndFees: 'Taxas e Limites',
    askQuestion: 'Falar com o Suporte',
    privacyPolicy: 'Política de Privacidade',
    logout: 'Sair da conta',
    locked: 'Em breve',
    feesTitle: 'Taxas e Limites',
    secOneTime: 'TAXAS ÚNICAS',
    virtualCard: 'Cartão Virtual Visa',
    free: 'Grátis',
    secTopUp: 'DEPÓSITO (TOP UP)',
    topUpSol: 'Via Cripto (Solana SPL)',
    topUpTron: 'Via Cripto (TRON TRC-20)',
    topUpP2p: 'Interna KorePay (P2P)',
    secSend: 'ENVIO / SAQUE',
    withdrawFee: 'Taxa de Saque Externo',
    withdrawFeeVal: '1,00% (mín. 3,50 TRON · 2,00 SOL)',
    internalSend: 'Envio KorePay → KorePay',
    internalSendVal: 'Grátis · Gás zero',
    secCardTx: 'COMPRAS NO CARTÃO',
    cardFee: 'Taxa de Compra (Cartão)',
    cardFeeVal: '3,00% por compra',
    cardLimit: 'Limite Mensal Padrão',
    cardLimitVal: 'Até 2.500 USDT / 30 dias',
    increaseHint: 'Quer aumentar seu limite?',
    contactSupport: 'Fale com o suporte',
    secAtm: 'SAQUE EM CAIXA (ATM)',
    atmStatus: 'Em breve',
    privacyTitle: 'Política de Privacidade',
    privacyBody:
      'A KorePay coleta apenas os dados estritamente necessários para verificação de identidade (KYC/AML), emissão do Cartão Visa Internacional e proteção contra fraudes. Seus dados são criptografados de ponta a ponta e nunca são vendidos a terceiros. Para solicitações relacionadas à LGPD/GDPR, entre em contato pelo suporte oficial.'
  },
  EN: {
    personalDetails: 'Personal Details',
    passcode: 'Passcode & Biometrics',
    language: 'Language',
    languageVal: 'English',
    appearance: 'Appearance',
    appearanceVal: 'Dark',
    limitsAndFees: 'Limits and Fees',
    askQuestion: 'Ask question',
    privacyPolicy: 'Privacy Policy',
    logout: 'Log out',
    locked: 'Soon',
    feesTitle: 'Fees and Limits',
    secOneTime: 'ONE-TIME FEES',
    virtualCard: 'Virtual Visa Card',
    free: 'Free',
    secTopUp: 'TOP UP',
    topUpSol: 'With Crypto (Solana SPL)',
    topUpTron: 'With Crypto (TRON TRC-20)',
    topUpP2p: 'Internal KorePay (P2P)',
    secSend: 'SEND / WITHDRAW',
    withdrawFee: 'External Withdrawal Fee',
    withdrawFeeVal: '1.00% (min. 3.50 TRON · 2.00 SOL)',
    internalSend: 'KorePay → KorePay Transfer',
    internalSendVal: 'Free · Zero gas',
    secCardTx: 'CARD TRANSACTIONS',
    cardFee: 'Card Purchase Fee',
    cardFeeVal: '3.00% per purchase',
    cardLimit: 'Default Monthly Limit',
    cardLimitVal: 'Up to 2,500 USDT / 30 days',
    increaseHint: 'Want to increase limit?',
    contactSupport: 'Contact support',
    secAtm: 'ATM WITHDRAWAL',
    atmStatus: 'Coming soon',
    privacyTitle: 'Privacy Policy',
    privacyBody:
      'KorePay collects only the information strictly required for identity verification (KYC/AML), Visa card issuance, and fraud prevention. All data is encrypted end-to-end and never sold to third parties. For privacy inquiries, contact our official support channel.'
  }
} as const;

export const ProfileDrawer: React.FC<ProfileDrawerProps> = ({
  open,
  embedded = false,
  initialView = 'MENU',
  onViewChange,
  onClose,
  userId,
  kycStatus,
  onStartKYC,
  fullName,
  username,
  email,
  lang,
  onLangChange,
  displayCurrency = 'USD',
  onDisplayCurrencyChange,
  avatarUrl,
  onAvatarChange,
  securityPrefs,
  onSecurityPrefsChange,
  referralSummary,
  onOpenReferralSheet,
  onProfileSaved,
  onLogout
}) => {
  const [view, setViewState] = useState<SettingsSubView>(initialView);
  const setView = React.useCallback(
    (next: SettingsSubView) => {
      setViewState(next);
      onViewChange?.(next);
    },
    [onViewChange]
  );
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [featureFlags, setFeatureFlags] = useState<UserFeatureFlags>(() => loadFeatureFlags(userId));
  const [avatarErr, setAvatarErr] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sub-tela Dados Pessoais (slide-left)
  const [editName, setEditName] = useState(fullName || '');
  const [editUsername, setEditUsername] = useState(username || '');
  const [savingPersonal, setSavingPersonal] = useState(false);
  const [personalMsg, setPersonalMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Sub-tela Biometria e Segurança (estilo iPhone)
  const [secBusy, setSecBusy] = useState(false);
  const [secMsg, setSecMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [limitDraft, setLimitDraft] = useState(securityPrefs.maxPerTransferUsd ? String(securityPrefs.maxPerTransferUsd) : '');
  const [bioEnv, setBioEnv] = useState<BiometricEnv | null>(null);
  const [pinDraft, setPinDraft] = useState('');
  const [showDevicesEditor, setShowDevicesEditor] = useState(false);
  const [showPinEditor, setShowPinEditor] = useState(false);
  const [showEmailEditor, setShowEmailEditor] = useState(false);
  const [showLimitEditor, setShowLimitEditor] = useState(false);

  // Notificações & 2FA por E-mail (Resend)
  const resolvedDefaultEmail =
    (securityPrefs.email2faEmail && securityPrefs.email2faEmail.includes('@') ? securityPrefs.email2faEmail : '') ||
    (email && email.includes('@') && !email.endsWith('@korepay.com') && !email.startsWith('didprivy') ? email : '');
  const [emailDraft, setEmailDraft] = useState(resolvedDefaultEmail);
  const [emailOtpPurpose, setEmailOtpPurpose] = useState<'enable_2fa' | 'disable_2fa' | null>(null);
  const [emailOtpMasked, setEmailOtpMasked] = useState('');
  const [emailOtpCode, setEmailOtpCode] = useState('');
  const [emailOtpBusy, setEmailOtpBusy] = useState(false);

  const emailNotifOn = securityPrefs.emailNotifTransfers !== false;

  const handleToggleEmailNotif = () => {
    const targetEmail = (emailDraft || resolvedDefaultEmail).trim().toLowerCase();
    if (!emailNotifOn && (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail))) {
      setSecMsg({ type: 'err', text: 'Informe um e-mail válido abaixo para ativar as notificações.' });
      return;
    }
    const nextVal = !emailNotifOn;
    handleProtectedSecUpdate(
      {
        emailNotifTransfers: nextVal,
        ...(targetEmail ? { email2faEmail: targetEmail } : {})
      },
      false,
      nextVal ? 'Notificações por e-mail ativadas (recebidos e enviados).' : 'Notificações por e-mail desativadas.'
    );
  };

  const handleStartEmail2faToggle = async () => {
    const purpose: 'enable_2fa' | 'disable_2fa' = securityPrefs.email2faEnabled ? 'disable_2fa' : 'enable_2fa';
    const targetEmail = (emailDraft || resolvedDefaultEmail).trim().toLowerCase();
    if (purpose === 'enable_2fa' && (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail))) {
      setSecMsg({ type: 'err', text: 'Informe um e-mail válido abaixo antes de ativar o 2FA.' });
      return;
    }
    setEmailOtpBusy(true);
    setSecMsg(null);
    try {
      const r = await fetch('/api/rain-gateway?action=send-email-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ purpose, ...(targetEmail ? { email: targetEmail } : {}) })
      });
      const d = await r.json();
      if (!r.ok) {
        setSecMsg({ type: 'err', text: d.error || 'Falha ao enviar código por e-mail.' });
        return;
      }
      setEmailOtpPurpose(purpose);
      setEmailOtpMasked(d.maskedEmail || targetEmail);
      setEmailOtpCode('');
      setSecMsg({ type: 'ok', text: `Código de 6 dígitos enviado para ${d.maskedEmail || targetEmail}.` });
    } catch {
      setSecMsg({ type: 'err', text: 'Erro de conexão ao enviar código.' });
    } finally {
      setEmailOtpBusy(false);
    }
  };

  const handleConfirmEmail2faOtp = async () => {
    if (!emailOtpPurpose) return;
    const clean = emailOtpCode.replace(/\D/g, '');
    if (clean.length !== 6) {
      setSecMsg({ type: 'err', text: 'Digite os 6 dígitos enviados ao seu e-mail.' });
      return;
    }
    setEmailOtpBusy(true);
    setSecMsg(null);
    try {
      const r = await fetch('/api/rain-gateway?action=verify-email-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ purpose: emailOtpPurpose, code: clean })
      });
      const d = await r.json();
      if (!r.ok) {
        setSecMsg({ type: 'err', text: d.error || 'Código inválido.' });
        return;
      }
      const nextEnabled = emailOtpPurpose === 'enable_2fa';
      const verifiedEmail = d.email || emailDraft || resolvedDefaultEmail || null;
      const nextPrefs: UserSecurityPrefs = {
        ...securityPrefs,
        email2faEnabled: nextEnabled,
        ...(verifiedEmail ? { email2faEmail: verifiedEmail } : {})
      };
      saveLocalSecurityPrefs(userId, nextPrefs);
      onSecurityPrefsChange(nextPrefs);
      setEmailOtpPurpose(null);
      setEmailOtpCode('');
      setSecMsg({
        type: 'ok',
        text: nextEnabled
          ? 'Verificação em 2 etapas (E-mail) ativada para envios e saques!'
          : 'Verificação em 2 etapas (E-mail) desativada.'
      });
    } catch {
      setSecMsg({ type: 'err', text: 'Erro de conexão ao validar código.' });
    } finally {
      setEmailOtpBusy(false);
    }
  };

  React.useEffect(() => {
    if (open) {
      setViewState(initialView || 'MENU');
    }
  }, [open, initialView]);

  React.useEffect(() => {
    if (view === 'SECURITY' || view === 'DEVICES') {
      detectBiometricEnvironment().then(setBioEnv).catch(() => setBioEnv('unsupported'));
    }
  }, [view]);

  if (!open) return null;

  const normalizedKyc = (kycStatus || 'PENDING').toUpperCase();
  const isKycApproved = normalizedKyc === 'APPROVED';
  const isKycReview = normalizedKyc === 'REVIEW' || normalizedKyc === 'UNDER_REVIEW' || normalizedKyc === 'IN_REVIEW';
  const isKycRejected = normalizedKyc === 'REJECTED';
  const t = COPY[lang === 'en-US' ? 'EN' : 'PT'];
  const dict = getDict(lang);
  const currentLangOpt = getLangOption(lang);
  const initial = (fullName || username || email || 'K').trim().charAt(0).toUpperCase();
  const displayName = fullName?.trim() || (username ? `@${username}` : 'KorePay');
  const displaySub =
    email && !email.endsWith('@korepay.com') && !email.startsWith('didprivy')
      ? email
      : username
        ? `@${username}`
        : '';

  const persistSec = (next: UserSecurityPrefs) => {
    onSecurityPrefsChange(next);
    saveLocalSecurityPrefs(userId, next);
  };

  const handleToggleBiometricMaster = async () => {
    setSecMsg(null);
    setSecBusy(true);
    try {
      if (!securityPrefs.biometricEnabled) {
        const res = await registerUserBiometric(userId, displayName);
        if (!res.ok) {
          setSecMsg({ type: 'err', text: res.error || 'Falha ao ativar biometria.' });
          return;
        }
        const existingDevices = securityPrefs.biometricDevices || [];
        const nextDevices = res.device
          ? [res.device, ...existingDevices.filter((d) => d.credentialId !== res.device!.credentialId)]
          : existingDevices;
        persistSec({ ...securityPrefs, biometricEnabled: true, biometricDevices: nextDevices });
        setSecMsg({ type: 'ok', text: `Biometria ativada (${res.device?.deviceLabel || 'dispositivo atual'})!` });
      } else {
        if (hasLocalBiometricCredential(userId) || securityPrefs.pinHash) {
          const v = await verifyUserBiometric(userId, securityPrefs);
          if (!v.ok) {
            setSecMsg({ type: 'err', text: v.error || 'Confirme sua biometria para desativar.' });
            return;
          }
        }
        persistSec({
          ...securityPrefs,
          biometricEnabled: false,
          requireBioForWithdraw: false,
          requireBioForCard: false
        });
        setSecMsg({ type: 'ok', text: 'Biometria desativada.' });
      }
    } finally {
      setSecBusy(false);
    }
  };

  const handleAddCurrentDevice = async () => {
    setSecMsg(null);
    setSecBusy(true);
    try {
      const res = await registerUserBiometric(userId, displayName);
      if (!res.ok || !res.device) {
        setSecMsg({ type: 'err', text: res.error || 'Não foi possível vincular este dispositivo.' });
        return;
      }
      const existingDevices = securityPrefs.biometricDevices || [];
      const nextDevices = [res.device, ...existingDevices.filter((d) => d.credentialId !== res.device!.credentialId)];
      persistSec({ ...securityPrefs, biometricEnabled: true, biometricDevices: nextDevices });
      setSecMsg({ type: 'ok', text: `Dispositivo "${res.device.deviceLabel}" vinculado à sua conta!` });
    } finally {
      setSecBusy(false);
    }
  };

  const handleRemoveDevice = async (credId: string, label: string) => {
    setSecMsg(null);
    if (securityPrefs.biometricEnabled) {
      setSecBusy(true);
      const v = await verifyUserBiometric(userId, securityPrefs);
      setSecBusy(false);
      if (!v.ok) {
        setSecMsg({ type: 'err', text: v.error || 'Confirme sua biometria para remover um dispositivo.' });
        return;
      }
    }
    const nextDevices = (securityPrefs.biometricDevices || []).filter((d) => d.credentialId !== credId);
    persistSec({
      ...securityPrefs,
      biometricDevices: nextDevices,
      biometricEnabled: nextDevices.length > 0 ? securityPrefs.biometricEnabled : false
    });
    setSecMsg({ type: 'ok', text: `Dispositivo "${label}" removido.` });
  };

  const handleSavePin = async () => {
    setSecMsg(null);
    const clean = pinDraft.trim();
    if (!/^\d{6}$/.test(clean)) {
      setSecMsg({ type: 'err', text: 'O PIN deve conter exatamente 6 números.' });
      return;
    }
    setSecBusy(true);
    try {
      const hashed = await hashPin6(userId, clean);
      persistSec({ ...securityPrefs, pinHash: hashed });
      setPinDraft('');
      setShowPinEditor(false);
      setSecMsg({ type: 'ok', text: 'PIN de 6 dígitos atualizado com sucesso.' });
    } finally {
      setSecBusy(false);
    }
  };

  const handleProtectedSecUpdate = async (patch: Partial<UserSecurityPrefs>, requireBioConfirm: boolean, successText?: string) => {
    setSecMsg(null);
    const hasAuth = securityPrefs.biometricEnabled || !!securityPrefs.pinHash;
    if (requireBioConfirm && hasAuth && (hasLocalBiometricCredential(userId) || !!securityPrefs.pinHash)) {
      setSecBusy(true);
      const v = await verifyUserBiometric(userId, securityPrefs);
      setSecBusy(false);
      if (!v.ok) {
        setSecMsg({ type: 'err', text: v.error || 'Confirmação por biometria ou PIN obrigatória para alterar esta proteção.' });
        return;
      }
    }
    persistSec({ ...securityPrefs, ...patch });
    if (successText) setSecMsg({ type: 'ok', text: successText });
  };

  const handleSavePersonalDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setPersonalMsg(null);
    const cleanName = editName.trim();
    const cleanHandle = editUsername.trim().replace(/^@/, '').toLowerCase();
    if (!cleanName || cleanName.length < 2) {
      setPersonalMsg({ type: 'err', text: 'Informe seu nome completo.' });
      return;
    }
    if (!/^[a-z0-9_.-]{3,24}$/.test(cleanHandle)) {
      setPersonalMsg({ type: 'err', text: 'Use de 3 a 24 caracteres (letras, números, _ ou .).' });
      return;
    }
    setSavingPersonal(true);
    try {
      const res = await fetch('/api/sumsub-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save-username',
          userId,
          username: cleanHandle,
          fullName: cleanName
        })
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Erro ao atualizar dados pessoais.');
      onProfileSaved({ fullName: d.fullName || cleanName, username: d.username || cleanHandle });
      setPersonalMsg({ type: 'ok', text: 'Dados pessoais atualizados com sucesso!' });
    } catch (err: any) {
      setPersonalMsg({ type: 'err', text: err?.message || 'Falha ao salvar alterações.' });
    } finally {
      setSavingPersonal(false);
    }
  };

  const iosSwitch = (on: boolean, onClick: () => void, disabled = false) => (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      style={{
        width: 48,
        height: 28,
        borderRadius: 999,
        border: 'none',
        padding: 2,
        background: on ? '#30D158' : '#3A3A3C',
        cursor: disabled ? 'not-allowed' : 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: on ? 'flex-end' : 'flex-start',
        transition: 'background 0.2s',
        opacity: disabled ? 0.45 : 1,
        flexShrink: 0
      }}
    >
      <span style={{ width: 24, height: 24, borderRadius: '50%', background: '#FFFFFF', boxShadow: '0 2px 5px rgba(0,0,0,0.35)' }} />
    </button>
  );

  const handleSelectPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarErr('');

    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedMimes.includes(file.type)) {
      setAvatarErr('Formato inválido. Use apenas JPG, PNG ou WebP.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setAvatarErr('Arquivo muito grande. O limite máximo é 4 MB.');
      return;
    }

    setAvatarBusy(true);
    try {
      // Re-encodifica obrigatoriamente via Canvas 256x256 JPEG (destrói EXIF, scripts e polyglots)
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const img = new Image();
        const objUrl = URL.createObjectURL(file);
        img.onload = () => {
          try {
            const size = 256;
            const canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('Canvas indisponível');
            const minSide = Math.min(img.width, img.height);
            const sx = (img.width - minSide) / 2;
            const sy = (img.height - minSide) / 2;
            ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
            URL.revokeObjectURL(objUrl);
            resolve(canvas.toDataURL('image/jpeg', 0.82));
          } catch (err) {
            URL.revokeObjectURL(objUrl);
            reject(err);
          }
        };
        img.onerror = () => {
          URL.revokeObjectURL(objUrl);
          reject(new Error('Imagem corrompida ou inválida.'));
        };
        img.src = objUrl;
      });

      const r = await fetch('/api/rain-gateway?action=save-user-prefs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatarDataUrl: dataUrl })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Falha ao salvar foto.');
      onAvatarChange(d.prefs?.avatarDataUrl || dataUrl);
    } catch (err: any) {
      setAvatarErr(err?.message || 'Erro ao enviar foto.');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemovePhoto = async () => {
    setAvatarBusy(true);
    setAvatarErr('');
    try {
      const r = await fetch('/api/rain-gateway?action=save-user-prefs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatarDataUrl: null })
      });
      if (r.ok) onAvatarChange(null);
    } catch {}
    finally {
      setAvatarBusy(false);
    }
  };

  const groupStyle: React.CSSProperties = {
    background: '#171719',
    borderRadius: '18px',
    border: '1px solid rgba(255,255,255,0.06)',
    overflow: 'hidden',
    marginBottom: '14px'
  };

  const rowStyle: React.CSSProperties = {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '15px 16px',
    background: 'transparent',
    border: 'none',
    color: '#FAFAFA',
    fontSize: '15px',
    fontWeight: 500,
    cursor: 'pointer',
    textAlign: 'left',
    fontFamily: 'inherit'
  };

  const dividerStyle: React.CSSProperties = {
    height: '1px',
    background: 'rgba(255,255,255,0.06)',
    margin: '0 16px'
  };

  return (
    <div
      className="kp-kyc-card"
      style={
        embedded
          ? {
              display: 'flex',
              flexDirection: 'column',
              paddingBottom: 112,
              fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
            }
          : {
              position: 'fixed',
              inset: 0,
              zIndex: 9999,
              background: '#08080A',
              display: 'flex',
              flexDirection: 'column',
              overflowY: 'auto',
              WebkitOverflowScrolling: 'touch',
              fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
            }
      }
    >
      {/* Top bar (apenas no modal flutuante; na aba Conta usa o cabeçalho principal sem engrenagem) */}
      {!embedded && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 18px 8px',
            maxWidth: 520,
            width: '100%',
            margin: '0 auto',
            boxSizing: 'border-box',
          }}
        >
          <button
            type="button"
            onClick={() => (view === 'MENU' ? onClose() : setView('MENU'))}
            style={{
              width: 36,
              height: 36,
              borderRadius: '50%',
              background: '#18181B',
              border: '1px solid rgba(255,255,255,0.08)',
              color: '#FAFAFA',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            {view === 'MENU' ? <X size={17} /> : <ChevronLeft size={18} />}
          </button>

          {/* Current language pill */}
          <button
            type="button"
            onClick={() => setView(view === 'LANGUAGE' ? 'MENU' : 'LANGUAGE')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              background: '#171719',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: '999px',
              padding: '5px 12px',
              fontSize: 12,
              fontWeight: 600,
              color: '#FAFAFA',
              cursor: 'pointer',
            }}
          >
            <span>{currentLangOpt.flag}</span>
            <span>{currentLangOpt.code.split('-')[0].toUpperCase()}</span>
          </button>
        </div>
      )}

      {/* Main Content */}
      <div
        style={{
          flex: 1,
          maxWidth: 520,
          width: '100%',
          margin: '0 auto',
          padding: embedded ? '0 0 12px' : '8px 18px 36px',
          boxSizing: 'border-box',
        }}
      >
        {view === 'MENU' && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleSelectPhoto}
              style={{ display: 'none' }}
            />

            {/* Profile Compact Card (alinhado 100% aos cards abaixo) */}
            <div
              style={{
                background: '#171719',
                border: '1px solid rgba(255,255,255,0.06)',
                borderRadius: 18,
                padding: '14px 16px',
                marginBottom: 12,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
                <div style={{ position: 'relative', width: 52, height: 52, flexShrink: 0 }}>
                  <button
                    type="button"
                    disabled={avatarBusy}
                    onClick={() => fileInputRef.current?.click()}
                    title={dict.changePhoto}
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: '50%',
                      border: '1.5px solid rgba(255,255,255,0.14)',
                      padding: 0,
                      overflow: 'hidden',
                      background: 'linear-gradient(135deg, #FF6B2B 0%, #FF914D 100%)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 20,
                      fontWeight: 700,
                      color: '#ffffff',
                      cursor: avatarBusy ? 'wait' : 'pointer',
                    }}
                  >
                    {avatarUrl ? (
                      <img src={avatarUrl} alt={displayName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      initial
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={avatarBusy}
                    onClick={() => fileInputRef.current?.click()}
                    style={{
                      position: 'absolute',
                      right: -2,
                      bottom: -2,
                      width: 21,
                      height: 21,
                      borderRadius: '50%',
                      background: '#232428',
                      border: '2px solid #171719',
                      color: '#E4E4E7',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                    }}
                    aria-label={dict.changePhoto}
                  >
                    <Camera size={10} />
                  </button>
                </div>

                <div
                  onClick={() => {
                    if (isKycApproved) {
                      setEditName(fullName || '');
                      setEditUsername(username || '');
                      setPersonalMsg(null);
                      setView('PERSONAL');
                    } else if (onStartKYC) {
                      if (!embedded) onClose();
                      onStartKYC();
                    }
                  }}
                  style={{ minWidth: 0, flex: 1, cursor: isKycApproved || onStartKYC ? 'pointer' : 'default' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                    <span
                      style={{
                        fontSize: 16,
                        fontWeight: 700,
                        color: '#FAFAFA',
                        letterSpacing: '-0.015em',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {displayName}
                    </span>
                    {isKycApproved && (
                      <span
                        title="Identidade verificada"
                        style={{
                          width: 16,
                          height: 16,
                          borderRadius: '50%',
                          background: 'rgba(52, 211, 153, 0.16)',
                          color: '#34D399',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <Check size={10} strokeWidth={3} />
                      </span>
                    )}
                  </div>
                  {(displaySub || username) && (
                    <div
                      style={{
                        fontSize: 12.5,
                        color: '#8C929C',
                        marginTop: 2,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {username && !displaySub.startsWith('@') ? `@${username} · ` : ''}
                      {displaySub}
                    </div>
                  )}
                </div>
              </div>

              {(isKycApproved || onStartKYC) && (
                <button
                  type="button"
                  onClick={() => {
                    if (isKycApproved) {
                      setEditName(fullName || '');
                      setEditUsername(username || '');
                      setPersonalMsg(null);
                      setView('PERSONAL');
                    } else {
                      if (!embedded) onClose();
                      onStartKYC?.();
                    }
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#52525B',
                    cursor: 'pointer',
                    padding: 4,
                    display: 'flex',
                    alignItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  <ChevronRight size={17} />
                </button>
              )}
            </div>

            {avatarErr && (
              <div style={{ margin: '-4px 4px 12px', fontSize: 12, color: '#f87171' }}>{avatarErr}</div>
            )}

            {!isKycApproved && (
              <div
                onClick={() => {
                  if (!embedded) onClose();
                  onStartKYC?.();
                }}
                style={{
                  background: isKycRejected ? 'rgba(239, 68, 68, 0.08)' : 'rgba(255, 107, 43, 0.08)',
                  border: `1px solid ${isKycRejected ? 'rgba(239, 68, 68, 0.28)' : 'rgba(255, 107, 43, 0.28)'}`,
                  borderRadius: 16,
                  padding: '13px 14px',
                  marginBottom: 16,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  cursor: onStartKYC ? 'pointer' : 'default',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      background: isKycRejected ? 'rgba(239,68,68,0.16)' : 'rgba(255,107,43,0.16)',
                      color: isKycRejected ? '#F87171' : '#FF8E53',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {isKycReview ? <Clock size={17} /> : <ShieldCheck size={17} />}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: '#FAFAFA' }}>
                      {isKycReview ? 'Verificação em análise' : isKycRejected ? 'Verificação recusada' : 'Verifique sua identidade (KYC)'}
                    </div>
                    <div style={{ fontSize: 12, color: '#A1A1AA', marginTop: 1 }}>
                      {isKycReview
                        ? 'Aguardando aprovação para liberar seu cartão'
                        : isKycRejected
                          ? 'Revise os dados ou fale com o suporte'
                          : 'Toque para concluir e liberar seu cartão Visa'}
                    </div>
                  </div>
                </div>
                {onStartKYC && <ChevronRight size={16} color={isKycRejected ? '#F87171' : '#FF8E53'} style={{ flexShrink: 0 }} />}
              </div>
            )}

            {onOpenReferralSheet && (
              <button
                type="button"
                onClick={onOpenReferralSheet}
                style={{
                  ...groupStyle,
                  ...rowStyle,
                  marginBottom: 16,
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <span
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      background: 'rgba(255, 107, 43, 0.12)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <circle cx="9" cy="8.5" r="3.2" fill="#FF6B2B" />
                      <path d="M3.5 18.5C3.5 15.2 5.9 13.2 9 13.2C12.1 13.2 14.5 15.2 14.5 18.5V19.5H3.5V18.5Z" fill="#FF6B2B" />
                      <circle cx="16.5" cy="9.5" r="2.2" fill="#FF8E53" />
                      <path d="M19 4.5V8.5M17 6.5H21" stroke="#FF6B2B" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 600, color: '#FAFAFA' }}>Convidar pessoas</div>
                    <div style={{ fontSize: 12, color: '#8C929C', marginTop: 1 }}>
                      {referralSummary?.code
                        ? `Código ${referralSummary.code} · ${referralSummary.referralsCount}/${referralSummary.goal} indicados`
                        : 'Compartilhe seu código de convite'}
                    </div>
                  </div>
                </span>
                <ChevronRight size={17} color="#52525B" style={{ flexShrink: 0 }} />
              </button>
            )}

            <div style={{ fontSize: 18, fontWeight: 700, color: '#FAFAFA', marginBottom: 10, letterSpacing: '-0.02em' }}>
              Configurações
            </div>
            <div style={{ fontSize: 11, fontWeight: 600, color: '#71717A', letterSpacing: '0.07em', textTransform: 'uppercase', margin: '0 0 8px 4px' }}>
              Conta e preferências
            </div>

            {/* Menu Principal de Configurações */}
            <div style={groupStyle}>
              {/* 1. Dados da conta */}
              <button
                type="button"
                style={{ ...rowStyle, opacity: isKycApproved ? 1 : 0.72, cursor: isKycApproved || onStartKYC ? 'pointer' : 'not-allowed' }}
                onClick={() => {
                  if (!isKycApproved) {
                    if (onStartKYC) {
                      if (!embedded) onClose();
                      onStartKYC();
                    }
                    return;
                  }
                  setEditName(fullName || '');
                  setEditUsername(username || '');
                  setPersonalMsg(null);
                  setView('PERSONAL');
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <span style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <User size={17} color="#E4E4E7" />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 600, color: '#FAFAFA' }}>Dados da conta</div>
                    <div style={{ fontSize: 12, color: '#8C929C', marginTop: 1 }}>Informações pessoais e cadastrais</div>
                  </div>
                </span>
                {isKycApproved ? (
                  <ChevronRight size={17} color="#52525B" style={{ flexShrink: 0 }} />
                ) : (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: '#71717A', flexShrink: 0 }}>
                    <Lock size={12} /> {dict.kycRequired}
                  </span>
                )}
              </button>

              <div style={dividerStyle} />

              {/* 2. Segurança e privacidade */}
              <button
                type="button"
                style={rowStyle}
                onClick={() => {
                  setSecMsg(null);
                  setShowDevicesEditor(false);
                  setShowPinEditor(false);
                  setShowEmailEditor(false);
                  setShowLimitEditor(false);
                  setLimitDraft(securityPrefs.maxPerTransferUsd ? String(securityPrefs.maxPerTransferUsd) : '');
                  setView('SECURITY');
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <span style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <ShieldCheck size={17} color={(securityPrefs.biometricEnabled || securityPrefs.email2faEnabled) ? '#30D158' : '#E4E4E7'} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 600, color: '#FAFAFA' }}>Segurança e privacidade</div>
                    <div style={{ fontSize: 12, color: '#8C929C', marginTop: 1 }}>Senha, Face ID e autenticação</div>
                  </div>
                </span>
                <ChevronRight size={17} color="#52525B" style={{ flexShrink: 0 }} />
              </button>

              <div style={dividerStyle} />

              {/* 3. Dispositivos conectados */}
              <button
                type="button"
                style={rowStyle}
                onClick={() => {
                  setSecMsg(null);
                  setView('DEVICES');
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <span style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Smartphone size={17} color="#E4E4E7" />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 600, color: '#FAFAFA' }}>Dispositivos conectados</div>
                    <div style={{ fontSize: 12, color: '#8C929C', marginTop: 1 }}>Gerenciamento de sessões</div>
                  </div>
                </span>
                <ChevronRight size={17} color="#52525B" style={{ flexShrink: 0 }} />
              </button>

              <div style={dividerStyle} />

              {/* Recursos adicionais (BETA) */}
              <button
                type="button"
                style={rowStyle}
                onClick={() => {
                  setFeatureFlags(loadFeatureFlags(userId));
                  setView('FEATURES');
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <span style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <FlaskConical size={17} color="#E4E4E7" />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 600, color: '#FAFAFA', display: 'flex', alignItems: 'center', gap: 7 }}>
                      Recursos adicionais
                      <span style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.06em', color: '#FF8E53', background: 'rgba(255,107,43,0.12)', border: '1px solid rgba(255,107,43,0.3)', borderRadius: 999, padding: '1px 6px' }}>BETA</span>
                    </div>
                    <div style={{ fontSize: 12, color: '#8C929C', marginTop: 1 }}>Assistente IA e Insights</div>
                  </div>
                </span>
                <ChevronRight size={17} color="#52525B" style={{ flexShrink: 0 }} />
              </button>

              <div style={dividerStyle} />

              {/* 4. Notificações */}
              <button
                type="button"
                style={rowStyle}
                onClick={() => {
                  setSecMsg(null);
                  setShowEmailEditor(false);
                  setView('NOTIFICATIONS');
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <span style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Bell size={17} color="#E4E4E7" />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 600, color: '#FAFAFA' }}>Notificações</div>
                    <div style={{ fontSize: 12, color: '#8C929C', marginTop: 1 }}>Alertas de pagamentos e segurança</div>
                  </div>
                </span>
                <ChevronRight size={17} color="#52525B" style={{ flexShrink: 0 }} />
              </button>

              <div style={dividerStyle} />

              {/* 5. Idioma e moeda */}
              <button type="button" style={rowStyle} onClick={() => setView('LANGUAGE')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <span style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Globe size={17} color="#E4E4E7" />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 600, color: '#FAFAFA' }}>Idioma e moeda</div>
                    <div style={{ fontSize: 12, color: '#8C929C', marginTop: 1 }}>
                      {currentLangOpt.nativeName} · {displayCurrency}
                    </div>
                  </div>
                </span>
                <ChevronRight size={17} color="#52525B" style={{ flexShrink: 0 }} />
              </button>

              <div style={dividerStyle} />

              {/* 6. Central de ajuda */}
              <button
                type="button"
                style={rowStyle}
                onClick={() => {
                  const url = 'https://t.me/supp_korepaybot';
                  const tg = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : null;
                  if (tg?.openTelegramLink) {
                    tg.openTelegramLink(url);
                  } else {
                    window.open(url, '_blank', 'noopener,noreferrer');
                  }
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <span style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Headphones size={17} color="#E4E4E7" />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 600, color: '#FAFAFA' }}>Central de ajuda</div>
                    <div style={{ fontSize: 12, color: '#8C929C', marginTop: 1 }}>Suporte e atendimento</div>
                  </div>
                </span>
                <ChevronRight size={17} color="#52525B" style={{ flexShrink: 0 }} />
              </button>
            </div>

            {/* Tarifas & Privacidade */}
            <div style={groupStyle}>
              <button type="button" style={rowStyle} onClick={() => setView('FEES')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <Percent size={18} color="#FF6B2B" />
                  <span>{dict.feesAndLimits}</span>
                </span>
                <ChevronRight size={17} color="#52525B" />
              </button>
              <div style={dividerStyle} />
              <button type="button" style={rowStyle} onClick={() => setView('INSTALL')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <Smartphone size={18} color="#FF6B2B" />
                  <span>Instalar App no iPhone</span>
                </span>
                <ChevronRight size={17} color="#52525B" />
              </button>
              <div style={dividerStyle} />
              <button type="button" style={rowStyle} onClick={() => setView('PRIVACY')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <Shield size={18} color="#E4E4E7" />
                  <span>{dict.privacyPolicy}</span>
                </span>
                <ChevronRight size={17} color="#52525B" />
              </button>
            </div>

            {/* Sair da conta (rodapé discreto em vermelho) */}
            <button
              type="button"
              onClick={() => {
                onClose();
                onLogout();
              }}
              style={{
                width: '100%',
                marginTop: 6,
                padding: '12px 6px',
                background: 'transparent',
                border: 'none',
                color: '#F87171',
                fontSize: 14.5,
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: 9,
                cursor: 'pointer'
              }}
            >
              <LogOut size={16} /> {dict.signOut}
            </button>
          </>
        )}

        {/* ── SUB-TELA: RECURSOS ADICIONAIS (BETA) ── */}
        {view === 'FEATURES' && (
          <div style={{ animation: 'kpSlideLeftFeat 0.26s cubic-bezier(0.22, 1, 0.36, 1) both' }}>
            <style>{`@keyframes kpSlideLeftFeat { from { opacity: 0; transform: translateX(28px); } to { opacity: 1; transform: translateX(0); } }`}</style>
            <h2 style={{ fontSize: 22, fontWeight: 700, color: '#FAFAFA', margin: '8px 0 6px', letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: 9 }}>
              Recursos adicionais
              <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', color: '#FF8E53', background: 'rgba(255,107,43,0.12)', border: '1px solid rgba(255,107,43,0.3)', borderRadius: 999, padding: '2px 7px' }}>BETA</span>
            </h2>
            <p style={{ fontSize: 13, color: '#8C929C', margin: '0 0 18px', lineHeight: 1.5 }}>
              Ative recursos experimentais na sua conta. Eles aparecem no menu inferior e podem ser desativados a qualquer momento.
            </p>

            <div style={groupStyle}>
              {([
                { key: 'assistant', icon: Sparkles, title: 'Assistente IA', desc: 'Pesquise produtos, lojas no mapa e consulte sua conta.' },
                { key: 'insights', icon: BarChart2, title: 'Insights financeiros', desc: 'Gráficos de gastos, categorias e principais lojas.' },
              ] as const).map((f, i) => {
                const Icon = f.icon;
                const on = featureFlags[f.key];
                return (
                  <React.Fragment key={f.key}>
                    {i > 0 && <div style={dividerStyle} />}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={on}
                      style={rowStyle}
                      onClick={() => {
                        const next: UserFeatureFlags = { ...featureFlags, [f.key]: !on };
                        setFeatureFlags(next);
                        saveFeatureFlags(userId, next);
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                        <span style={{ width: 34, height: 34, borderRadius: 10, background: on ? 'rgba(255,107,43,0.14)' : 'rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'background 0.2s ease' }}>
                          <Icon size={17} color={on ? '#FF8E53' : '#E4E4E7'} />
                        </span>
                        <div style={{ minWidth: 0, textAlign: 'left' }}>
                          <div style={{ fontSize: 14.5, fontWeight: 600, color: '#FAFAFA' }}>{f.title}</div>
                          <div style={{ fontSize: 12, color: '#8C929C', marginTop: 1, lineHeight: 1.35 }}>{f.desc}</div>
                        </div>
                      </span>
                      <span style={{ width: 42, height: 25, borderRadius: 999, background: on ? '#FF6B2B' : '#3F3F46', position: 'relative', flexShrink: 0, transition: 'background 0.2s ease' }}>
                        <span style={{ position: 'absolute', top: 2.5, left: on ? 19.5 : 2.5, width: 20, height: 20, borderRadius: '50%', background: '#FFFFFF', boxShadow: '0 1px 3px rgba(0,0,0,0.35)', transition: 'left 0.2s cubic-bezier(0.22, 1, 0.36, 1)' }} />
                      </span>
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        )}

        {/* ── SUB-TELA: DISPOSITIVOS CONECTADOS ── */}
        {view === 'DEVICES' && (() => {
          const devices = securityPrefs.biometricDevices || [];
          const isTg = typeof window !== 'undefined' && Boolean((window as any).Telegram?.WebApp?.initData);
          const sessionLabel = isTg ? 'Telegram Mini App (sessão atual)' : 'Navegador Web (sessão atual)';
          return (
            <div style={{ animation: 'kpSlideLeftSub 0.26s cubic-bezier(0.22, 1, 0.36, 1) both' }}>
              <style>{`@keyframes kpSlideLeftSub { from { opacity: 0; transform: translateX(28px); } to { opacity: 1; transform: translateX(0); } }`}</style>
              <h2 style={{ fontSize: 22, fontWeight: 700, color: '#FAFAFA', margin: '8px 0 6px', letterSpacing: '-0.02em' }}>
                Dispositivos conectados
              </h2>
              <p style={{ fontSize: 13, color: '#8C929C', margin: '0 0 18px' }}>
                Gerencie sessões ativas e aparelhos confiáveis vinculados à sua conta.
              </p>

              {secMsg && (
                <div style={{
                  marginBottom: 14,
                  padding: '10px 14px',
                  borderRadius: 12,
                  fontSize: 12.5,
                  fontWeight: 500,
                  background: secMsg.type === 'ok' ? 'rgba(48,209,88,0.14)' : 'rgba(239,68,68,0.14)',
                  color: secMsg.type === 'ok' ? '#30D158' : '#FCA5A5',
                  border: `1px solid ${secMsg.type === 'ok' ? 'rgba(48,209,88,0.3)' : 'rgba(239,68,68,0.3)'}`
                }}>
                  {secMsg.text}
                </div>
              )}

              <div style={{ fontSize: 11.5, fontWeight: 600, color: '#71717A', letterSpacing: '0.06em', textTransform: 'uppercase', margin: '0 0 8px 4px' }}>
                Sessão ativa agora
              </div>
              <div style={groupStyle}>
                <div style={{ ...rowStyle, cursor: 'default' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(48,209,88,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Smartphone size={17} color="#30D158" />
                    </span>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 600, color: '#FAFAFA' }}>{sessionLabel}</div>
                      <div style={{ fontSize: 11.5, color: '#30D158' }}>Online agora</div>
                    </div>
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '14px 4px 8px' }}>
                <span style={{ fontSize: 11.5, fontWeight: 600, color: '#71717A', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                  Aparelhos confiáveis ({devices.length})
                </span>
                {(bioEnv === 'telegram_native' || bioEnv === 'webauthn') && (
                  <button
                    type="button"
                    disabled={secBusy}
                    onClick={handleAddCurrentDevice}
                    style={{ background: 'none', border: 'none', color: '#FF6B2B', fontSize: 12, fontWeight: 700, cursor: 'pointer', padding: 0 }}
                  >
                    + Vincular este aparelho
                  </button>
                )}
              </div>

              <div style={groupStyle}>
                {devices.length === 0 ? (
                  <div style={{ padding: '16px', fontSize: 13, color: '#8C929C' }}>
                    Nenhum aparelho biométrico vinculado ainda.
                  </div>
                ) : (
                  devices.map((dev, idx) => (
                    <React.Fragment key={dev.credentialId}>
                      {idx > 0 && <div style={dividerStyle} />}
                      <div style={{ ...rowStyle, cursor: 'default' }}>
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 600, color: '#FAFAFA' }}>{dev.deviceLabel}</div>
                          <div style={{ fontSize: 11.5, color: '#71717A', marginTop: 2 }}>
                            {dev.kind === 'telegram' ? 'Telegram Nativo' : 'Passkey'} · {new Date(dev.addedAt).toLocaleDateString('pt-BR')}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={secBusy}
                          onClick={() => handleRemoveDevice(dev.credentialId, dev.deviceLabel)}
                          style={{ background: 'none', border: 'none', color: '#F87171', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                        >
                          Remover
                        </button>
                      </div>
                    </React.Fragment>
                  ))
                )}
              </div>
            </div>
          );
        })()}

        {/* ── SUB-TELA: DADOS PESSOAIS (SLIDE-LEFT) ── */}
        {view === 'PERSONAL' && (
          <div style={{ animation: 'kpSlideLeftSub 0.26s cubic-bezier(0.22, 1, 0.36, 1) both' }}>
            <style>{`@keyframes kpSlideLeftSub { from { opacity: 0; transform: translateX(28px); } to { opacity: 1; transform: translateX(0); } }`}</style>
            <h2 style={{ fontSize: 22, fontWeight: 700, color: '#FAFAFA', margin: '8px 0 6px', letterSpacing: '-0.02em' }}>
              {dict.personalData}
            </h2>
            <p style={{ fontSize: 13, color: '#8C929C', margin: '0 0 18px' }}>
              Atualize seu nome de exibição, foto de perfil e @usuário KorePay.
            </p>

            {avatarUrl && (
              <div style={{ marginBottom: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', background: '#171719', borderRadius: 14, border: '1px solid rgba(255,255,255,0.06)' }}>
                <span style={{ fontSize: 13, color: '#D4D4D8', fontWeight: 500 }}>Foto de perfil</span>
                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={handleRemovePhoto}
                  style={{ background: 'none', border: 'none', color: '#F87171', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
                >
                  <Trash2 size={13} /> {dict.removePhoto}
                </button>
              </div>
            )}

            <form onSubmit={handleSavePersonalDetails} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ ...groupStyle, padding: 16, display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 0 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#8C929C', marginBottom: 6 }}>
                    Nome Completo
                  </label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    style={{
                      width: '100%',
                      height: 44,
                      padding: '0 14px',
                      borderRadius: 12,
                      border: '1px solid rgba(255,255,255,0.1)',
                      background: '#0D0D0F',
                      color: '#FAFAFA',
                      fontSize: 14.5,
                      boxSizing: 'border-box'
                    }}
                    required
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#8C929C', marginBottom: 6 }}>
                    @usuário KorePay
                  </label>
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                    <span style={{ position: 'absolute', left: 14, color: '#FF6B2B', fontWeight: 700 }}>@</span>
                    <input
                      type="text"
                      value={editUsername}
                      onChange={(e) => setEditUsername(e.target.value.replace(/^@+/, '').replace(/\s/g, '').toLowerCase())}
                      style={{
                        width: '100%',
                        height: 44,
                        paddingLeft: 32,
                        paddingRight: 14,
                        borderRadius: 12,
                        border: '1px solid rgba(255,255,255,0.1)',
                        background: '#0D0D0F',
                        color: '#FAFAFA',
                        fontSize: 14.5,
                        boxSizing: 'border-box'
                      }}
                      required
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#8C929C', marginBottom: 6 }}>
                    E-mail verificado (KYC)
                  </label>
                  <div style={{
                    height: 44,
                    padding: '0 14px',
                    borderRadius: 12,
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(255,255,255,0.06)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: 13.5,
                    color: '#A1A1AA'
                  }}>
                    <span>{displaySub || email}</span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#30D158' }}>KYC OK ✓</span>
                  </div>
                </div>
              </div>

              {personalMsg && (
                <div style={{
                  padding: '10px 14px',
                  borderRadius: 12,
                  fontSize: 13,
                  fontWeight: 500,
                  background: personalMsg.type === 'ok' ? 'rgba(48,209,88,0.14)' : 'rgba(239,68,68,0.14)',
                  color: personalMsg.type === 'ok' ? '#30D158' : '#FCA5A5',
                  border: `1px solid ${personalMsg.type === 'ok' ? 'rgba(48,209,88,0.3)' : 'rgba(239,68,68,0.3)'}`
                }}>
                  {personalMsg.text}
                </div>
              )}

              <button
                type="submit"
                disabled={savingPersonal}
                style={{
                  width: '100%',
                  height: 50,
                  borderRadius: 14,
                  border: 'none',
                  background: '#FF6B2B',
                  color: '#fff',
                  fontSize: 15,
                  fontWeight: 700,
                  cursor: savingPersonal ? 'wait' : 'pointer'
                }}
              >
                {savingPersonal ? 'Salvando...' : dict.saveChanges}
              </button>
            </form>
          </div>
        )}

        {/* ── SUB-TELA: BIOMETRIA E SEGURANÇA (REFATORADA — CLEAN FINTECH / REVOLUT STYLE) ── */}
        {view === 'SECURITY' && (() => {
          const hasBio = !!securityPrefs.biometricEnabled;
          const hasPin = !!securityPrefs.pinHash;
          const has2fa = !!securityPrefs.email2faEnabled;
          const activeCount = [hasBio, hasPin, has2fa].filter(Boolean).length;
          const scoreLabel =
            activeCount === 3 ? 'Proteção Máxima'
              : activeCount === 2 ? 'Proteção Forte'
                : activeCount === 1 ? 'Proteção Básica'
                  : 'Proteção Desativada';
          const scoreColor =
            activeCount === 3 ? '#30D158'
              : activeCount === 2 ? '#FF8A4C'
                : activeCount === 1 ? '#FBBF24'
                  : '#8C929C';
          const devCount = (securityPrefs.biometricDevices || []).length;

          const withdrawProtectionHint =
            securityPrefs.requireBioForWithdraw && has2fa
              ? 'Protegido por Face ID/PIN + Código por E-mail'
              : has2fa
                ? 'Código por E-mail ativo · Ligue para somar Face ID/PIN'
                : securityPrefs.requireBioForWithdraw
                  ? 'Pede Face ID ou PIN antes de enviar'
                  : 'Pedir confirmação local antes de enviar';

          const pillStyle = (active: boolean): React.CSSProperties => ({
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: '4px 9px',
            borderRadius: 999,
            fontSize: 11,
            fontWeight: 600,
            background: active ? 'rgba(48,209,88,0.12)' : 'rgba(255,255,255,0.04)',
            border: `1px solid ${active ? 'rgba(48,209,88,0.28)' : 'rgba(255,255,255,0.07)'}`,
            color: active ? '#30D158' : '#71717A'
          });

          const sectionLabelStyle: React.CSSProperties = {
            fontSize: 11,
            fontWeight: 700,
            color: '#71717A',
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            margin: '16px 4px 8px'
          };

          const iconWrapStyle = (active = false): React.CSSProperties => ({
            width: 34,
            height: 34,
            borderRadius: 10,
            background: active ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.04)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          });

          return (
            <div style={{ animation: 'kpSlideLeftSub 0.26s cubic-bezier(0.22, 1, 0.36, 1) both', paddingBottom: 18 }}>
              <style>{`@keyframes kpSlideLeftSub { from { opacity: 0; transform: translateX(28px); } to { opacity: 1; transform: translateX(0); } }`}</style>
              <h2 style={{ fontSize: 22, fontWeight: 700, color: '#FAFAFA', margin: '8px 0 4px', letterSpacing: '-0.02em' }}>
                {dict.securityBiometrics}
              </h2>
              <p style={{ fontSize: 13, color: '#8C929C', margin: '0 0 16px' }}>
                Gerencie como você confirma seu acesso e protege suas transferências.
              </p>

              {/* Card Resumo: Nível de Proteção */}
              <div style={{
                ...groupStyle,
                padding: '15px 16px',
                background: 'linear-gradient(180deg, rgba(255,255,255,0.045) 0%, rgba(255,255,255,0.02) 100%)',
                marginBottom: 14
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 11 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      background: activeCount >= 2 ? 'rgba(48,209,88,0.14)' : 'rgba(255,255,255,0.06)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <ShieldCheck size={20} color={scoreColor} />
                    </div>
                    <div>
                      <div style={{ fontSize: 14.5, fontWeight: 700, color: '#FAFAFA' }}>{scoreLabel}</div>
                      <div style={{ fontSize: 11.5, color: '#8C929C' }}>
                        {activeCount === 3
                          ? 'Todas as 3 camadas de verificação estão ativas'
                          : !has2fa
                            ? 'Recomendado ativar o Código 2FA por E-mail'
                            : `${activeCount} de 3 camadas configuradas`}
                      </div>
                    </div>
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 700, color: scoreColor }}>{activeCount}/3</span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <span style={pillStyle(hasBio)}>Biometria {hasBio ? '✓' : ''}</span>
                  <span style={pillStyle(hasPin)}>PIN {hasPin ? '✓' : ''}</span>
                  <span style={pillStyle(has2fa)}>2FA E-mail {has2fa ? '✓' : ''}</span>
                </div>
              </div>

              {secMsg && (
                <div style={{
                  marginBottom: 14,
                  padding: '10px 14px',
                  borderRadius: 12,
                  fontSize: 12.5,
                  fontWeight: 500,
                  background: secMsg.type === 'ok' ? 'rgba(48,209,88,0.14)' : 'rgba(239,68,68,0.14)',
                  color: secMsg.type === 'ok' ? '#30D158' : '#FCA5A5',
                  border: `1px solid ${secMsg.type === 'ok' ? 'rgba(48,209,88,0.3)' : 'rgba(239,68,68,0.3)'}`
                }}>
                  {secMsg.text}
                </div>
              )}

              {/* ── SEÇÃO 1: MÉTODOS DE CONFIRMAÇÃO (ZERO INPUTS ABERTOS) ── */}
              <div style={{ ...sectionLabelStyle, marginTop: 4 }}>Métodos de Confirmação</div>
              <div style={groupStyle}>
                {/* 1. Face ID / Touch ID */}
                <div style={{ ...rowStyle, cursor: 'default' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                    <span style={iconWrapStyle(hasBio)}>
                      <Fingerprint size={18} color={hasBio ? '#30D158' : '#E4E4E7'} />
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 14.5, fontWeight: 600, color: '#FAFAFA' }}>Touch ID / Face ID</div>
                      <div style={{ fontSize: 11.5, color: '#8C929C', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span>
                          {hasBio
                            ? `Ativo · ${devCount || 1} aparelho${devCount === 1 ? '' : 's'}`
                            : bioEnv === 'iframe_blocked'
                              ? 'Disponível no celular'
                              : 'Desbloqueio rápido no aparelho'}
                        </span>
                        {(devCount > 0 || bioEnv === 'telegram_native' || bioEnv === 'webauthn') && (
                          <button
                            type="button"
                            onClick={() => setShowDevicesEditor((v) => !v)}
                            style={{ background: 'none', border: 'none', color: '#FF8A4C', fontSize: 11.5, fontWeight: 600, cursor: 'pointer', padding: 0 }}
                          >
                            {showDevicesEditor ? 'Ocultar' : 'Aparelhos ›'}
                          </button>
                        )}
                      </div>
                    </div>
                  </span>
                  {iosSwitch(hasBio, handleToggleBiometricMaster, secBusy)}
                </div>

                {showDevicesEditor && (
                  <div style={{ padding: '10px 16px 14px', borderTop: '1px solid rgba(255,255,255,0.05)', background: 'rgba(255,255,255,0.015)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <span style={{ fontSize: 11, fontWeight: 600, color: '#8C929C' }}>
                        Aparelhos conectados ({devCount})
                      </span>
                      {(bioEnv === 'telegram_native' || bioEnv === 'webauthn') && (
                        <button
                          type="button"
                          disabled={secBusy}
                          onClick={handleAddCurrentDevice}
                          style={{ background: 'none', border: 'none', color: '#FF6B2B', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', padding: 0 }}
                        >
                          + Vincular este aparelho
                        </button>
                      )}
                    </div>
                    {devCount === 0 ? (
                      <div style={{ fontSize: 12, color: '#71717A' }}>Nenhum aparelho vinculado ainda.</div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {(securityPrefs.biometricDevices || []).map((dev) => (
                          <div
                            key={dev.credentialId}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '8px 10px',
                              borderRadius: 10,
                              background: 'rgba(255,255,255,0.03)',
                              border: '1px solid rgba(255,255,255,0.05)'
                            }}
                          >
                            <div>
                              <div style={{ fontSize: 12.5, fontWeight: 600, color: '#FAFAFA' }}>{dev.deviceLabel}</div>
                              <div style={{ fontSize: 11, color: '#71717A' }}>
                                {dev.kind === 'telegram' ? 'Telegram Nativo' : 'Passkey'} · {new Date(dev.addedAt).toLocaleDateString('pt-BR')}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={secBusy}
                              onClick={() => handleRemoveDevice(dev.credentialId, dev.deviceLabel)}
                              style={{ background: 'none', border: 'none', color: '#F87171', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}
                            >
                              Remover
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div style={dividerStyle} />

                {/* 2. PIN de 6 dígitos (recolhido até clicar em Alterar/Criar) */}
                <div style={{ ...rowStyle, cursor: 'pointer' }} onClick={() => setShowPinEditor((v) => !v)}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={iconWrapStyle(hasPin)}>
                      <Lock size={17} color={hasPin ? '#30D158' : '#E4E4E7'} />
                    </span>
                    <div>
                      <div style={{ fontSize: 14.5, fontWeight: 600, color: '#FAFAFA' }}>PIN de 6 dígitos</div>
                      <div style={{ fontSize: 11.5, color: '#8C929C' }}>
                        {hasPin ? 'Ativo · Usado no computador ou sem biometria' : 'Alternativa para acesso pelo computador'}
                      </div>
                    </div>
                  </span>
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: hasPin ? '#A1A1AA' : '#FF8A4C', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    {showPinEditor ? 'Fechar' : hasPin ? 'Alterar' : 'Criar'}
                    {!showPinEditor && <ChevronRight size={15} color="#52525B" />}
                  </span>
                </div>

                {showPinEditor && (
                  <div style={{ padding: '10px 16px 14px', borderTop: '1px solid rgba(255,255,255,0.05)', background: 'rgba(255,255,255,0.015)' }}>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        autoFocus
                        placeholder="Digite 6 números"
                        value={pinDraft}
                        onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        style={{ flex: 1, height: 38, borderRadius: 10, border: '1px solid rgba(255,255,255,0.12)', background: '#0D0D0F', color: '#FAFAFA', padding: '0 12px', fontSize: 14, letterSpacing: '0.18em' }}
                      />
                      <button
                        type="button"
                        disabled={secBusy || pinDraft.length !== 6}
                        onClick={handleSavePin}
                        style={{
                          height: 38,
                          padding: '0 14px',
                          borderRadius: 10,
                          border: 'none',
                          background: pinDraft.length === 6 ? '#FF6B2B' : '#26262A',
                          color: pinDraft.length === 6 ? '#fff' : '#71717A',
                          fontSize: 12.5,
                          fontWeight: 700,
                          cursor: pinDraft.length === 6 ? 'pointer' : 'not-allowed'
                        }}
                      >
                        Salvar
                      </button>
                    </div>
                  </div>
                )}

                <div style={dividerStyle} />

                {/* 3. Código 2FA por E-mail */}
                <div style={{ ...rowStyle, cursor: 'default' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                    <span style={iconWrapStyle(has2fa)}>
                      <KeyRound size={17} color={has2fa ? '#30D158' : '#E4E4E7'} />
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 14.5, fontWeight: 600, color: '#FAFAFA' }}>Código 2FA por E-mail</div>
                      <div style={{ fontSize: 11.5, color: '#8C929C', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {emailDraft || 'Exige código no e-mail ao enviar USDT'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowEmailEditor((v) => !v)}
                          style={{ background: 'none', border: 'none', color: '#FF8A4C', fontSize: 11.5, fontWeight: 600, cursor: 'pointer', padding: 0 }}
                        >
                          {showEmailEditor ? 'Ocultar' : emailDraft ? 'Alterar e-mail' : 'Definir e-mail'}
                        </button>
                      </div>
                    </div>
                  </span>
                  {iosSwitch(has2fa, handleStartEmail2faToggle, emailOtpBusy)}
                </div>

                {(showEmailEditor || (!emailDraft && !emailOtpPurpose)) && (
                  <div style={{ padding: '10px 16px 14px', borderTop: '1px solid rgba(255,255,255,0.05)', background: 'rgba(255,255,255,0.015)' }}>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input
                        type="email"
                        placeholder="seu@email.com"
                        value={emailDraft}
                        onChange={(e) => setEmailDraft(e.target.value)}
                        style={{ flex: 1, height: 38, borderRadius: 10, border: '1px solid rgba(255,255,255,0.12)', background: '#0D0D0F', color: '#FAFAFA', padding: '0 12px', fontSize: 13.5, boxSizing: 'border-box' }}
                      />
                      <button
                        type="button"
                        disabled={secBusy || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailDraft.trim())}
                        onClick={() => {
                          const clean = emailDraft.trim().toLowerCase();
                          handleProtectedSecUpdate({ email2faEmail: clean }, false, 'E-mail atualizado.');
                          setShowEmailEditor(false);
                        }}
                        style={{ height: 38, padding: '0 14px', borderRadius: 10, border: 'none', background: '#FF6B2B', color: '#fff', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}
                      >
                        Salvar
                      </button>
                    </div>
                  </div>
                )}

                {emailOtpPurpose && (
                  <div style={{ padding: '12px 16px 16px', borderTop: '1px solid rgba(255,255,255,0.06)', background: 'rgba(255,107,43,0.06)' }}>
                    <div style={{ fontSize: 12, color: '#E4E4E7', marginBottom: 8 }}>
                      Digite o código de 6 dígitos enviado para <strong>{emailOtpMasked}</strong>:
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        autoFocus
                        placeholder="000000"
                        value={emailOtpCode}
                        onChange={(e) => setEmailOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        style={{
                          flex: 1,
                          height: 40,
                          borderRadius: 10,
                          border: '1px solid rgba(255,107,43,0.45)',
                          background: '#0D0D0F',
                          color: '#FAFAFA',
                          padding: '0 12px',
                          fontSize: 17,
                          fontWeight: 700,
                          letterSpacing: '0.2em',
                          textAlign: 'center',
                          fontFamily: 'var(--font-mono)'
                        }}
                      />
                      <button
                        type="button"
                        disabled={emailOtpBusy || emailOtpCode.length !== 6}
                        onClick={handleConfirmEmail2faOtp}
                        style={{
                          height: 40,
                          padding: '0 14px',
                          borderRadius: 10,
                          border: 'none',
                          background: '#FF6B2B',
                          color: '#fff',
                          fontSize: 12.5,
                          fontWeight: 700,
                          cursor: emailOtpBusy ? 'wait' : 'pointer',
                          opacity: emailOtpCode.length !== 6 ? 0.5 : 1
                        }}
                      >
                        {emailOtpBusy ? '...' : 'Confirmar'}
                      </button>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
                      <button
                        type="button"
                        disabled={emailOtpBusy}
                        onClick={handleStartEmail2faToggle}
                        style={{ background: 'none', border: 'none', color: '#FF8A4C', fontSize: 11.5, cursor: 'pointer', padding: 0 }}
                      >
                        Reenviar código
                      </button>
                      <button
                        type="button"
                        onClick={() => { setEmailOtpPurpose(null); setEmailOtpCode(''); }}
                        style={{ background: 'none', border: 'none', color: '#8C929C', fontSize: 11.5, cursor: 'pointer', padding: 0 }}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* ── SEÇÃO 2: ONDE PEDIR BIOMETRIA OU PIN ── */}
              <div style={sectionLabelStyle}>Quando Pedir Biometria / PIN</div>
              <div style={groupStyle}>
                <div style={{ ...rowStyle, cursor: 'default' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={iconWrapStyle()}>
                      <Lock size={17} color="#E4E4E7" />
                    </span>
                    <div>
                      <div style={{ fontSize: 14.5, fontWeight: 600 }}>Ao abrir o aplicativo</div>
                      <div style={{ fontSize: 11.5, color: '#8C929C' }}>Bloquear acesso ao iniciar a KorePay</div>
                    </div>
                  </span>
                  {iosSwitch(
                    securityPrefs.requireBioOnOpen,
                    () => handleProtectedSecUpdate({ requireBioOnOpen: !securityPrefs.requireBioOnOpen }, false),
                    (!hasBio && !hasPin) || secBusy
                  )}
                </div>
                <div style={dividerStyle} />
                <div style={{ ...rowStyle, cursor: 'default' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={iconWrapStyle()}>
                      <CreditCard size={17} color="#E4E4E7" />
                    </span>
                    <div>
                      <div style={{ fontSize: 14.5, fontWeight: 600 }}>Ver dados do cartão</div>
                      <div style={{ fontSize: 11.5, color: '#8C929C' }}>Proteger número completo e CVV</div>
                    </div>
                  </span>
                  {iosSwitch(
                    securityPrefs.requireBioForCard,
                    () => handleProtectedSecUpdate({ requireBioForCard: !securityPrefs.requireBioForCard }, securityPrefs.requireBioForCard),
                    (!hasBio && !hasPin) || secBusy
                  )}
                </div>
                <div style={dividerStyle} />
                <div style={{ ...rowStyle, cursor: 'default' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={iconWrapStyle()}>
                      <Send size={17} color="#E4E4E7" />
                    </span>
                    <div>
                      <div style={{ fontSize: 14.5, fontWeight: 600 }}>Enviar ou sacar USDT</div>
                      <div style={{ fontSize: 11.5, color: has2fa && securityPrefs.requireBioForWithdraw ? '#30D158' : '#8C929C' }}>
                        {withdrawProtectionHint}
                      </div>
                    </div>
                  </span>
                  {iosSwitch(
                    securityPrefs.requireBioForWithdraw,
                    () => handleProtectedSecUpdate({ requireBioForWithdraw: !securityPrefs.requireBioForWithdraw }, securityPrefs.requireBioForWithdraw),
                    (!hasBio && !hasPin) || secBusy
                  )}
                </div>
              </div>

              {/* ── SEÇÃO 3: PROTEÇÃO ANTIRROUBO & PRIVACIDADE ── */}
              <div style={sectionLabelStyle}>Modo Seguro & Privacidade</div>
              <div style={groupStyle}>
                {/* Limite por transferência recolhido */}
                <div
                  style={{ ...rowStyle, cursor: 'pointer' }}
                  onClick={() => {
                    setLimitDraft(securityPrefs.maxPerTransferUsd ? String(securityPrefs.maxPerTransferUsd) : '');
                    setShowLimitEditor((v) => !v);
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={iconWrapStyle()}>
                      <Percent size={17} color="#E4E4E7" />
                    </span>
                    <div>
                      <div style={{ fontSize: 14.5, fontWeight: 600 }}>Limite por transferência</div>
                      <div style={{ fontSize: 11.5, color: '#8C929C' }}>Teto máximo por envio de USDT</div>
                    </div>
                  </span>
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: securityPrefs.maxPerTransferUsd ? '#FAFAFA' : '#8C929C', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    {securityPrefs.maxPerTransferUsd ? `$${securityPrefs.maxPerTransferUsd} USDT` : 'Sem limite'}
                    <ChevronRight size={15} color="#52525B" />
                  </span>
                </div>

                {showLimitEditor && (
                  <div style={{ padding: '10px 16px 14px', borderTop: '1px solid rgba(255,255,255,0.05)', background: 'rgba(255,255,255,0.015)' }}>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input
                        type="number"
                        min="0"
                        step="10"
                        placeholder="Ex.: 500 (vazio = sem limite)"
                        value={limitDraft}
                        onChange={(e) => setLimitDraft(e.target.value)}
                        style={{ flex: 1, height: 38, borderRadius: 10, border: '1px solid rgba(255,255,255,0.12)', background: '#0D0D0F', color: '#FAFAFA', padding: '0 12px', fontSize: 13.5 }}
                      />
                      <button
                        type="button"
                        disabled={secBusy}
                        onClick={() => {
                          const val = limitDraft.trim() ? Math.max(1, Number(limitDraft)) : null;
                          const isRelaxing = val === null || (securityPrefs.maxPerTransferUsd !== null && val > securityPrefs.maxPerTransferUsd);
                          handleProtectedSecUpdate({ maxPerTransferUsd: val }, isRelaxing, val ? `Limite definido para $${val} USDT.` : 'Limite por transferência removido.');
                          setShowLimitEditor(false);
                        }}
                        style={{ height: 38, padding: '0 14px', borderRadius: 10, border: 'none', background: '#FF6B2B', color: '#fff', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}
                      >
                        Salvar
                      </button>
                    </div>
                  </div>
                )}

                <div style={dividerStyle} />

                {/* Bloqueio por Horário */}
                <div style={{ ...rowStyle, cursor: 'default' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={iconWrapStyle()}>
                      <Clock size={17} color="#E4E4E7" />
                    </span>
                    <div>
                      <div style={{ fontSize: 14.5, fontWeight: 600 }}>Bloqueio por horário</div>
                      <div style={{ fontSize: 11.5, color: '#8C929C' }}>
                        {securityPrefs.quietHoursEnabled
                          ? `Envios bloqueados das ${securityPrefs.quietStart} às ${securityPrefs.quietEnd}`
                          : 'Impede envios no período noturno'}
                      </div>
                    </div>
                  </span>
                  {iosSwitch(
                    securityPrefs.quietHoursEnabled,
                    () => handleProtectedSecUpdate({ quietHoursEnabled: !securityPrefs.quietHoursEnabled }, true, 'Regra de horário atualizada.'),
                    secBusy
                  )}
                </div>

                {securityPrefs.quietHoursEnabled && (
                  <div style={{ padding: '4px 16px 14px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, color: '#8C929C', marginBottom: 4 }}>Bloquear das</label>
                      <input
                        type="time"
                        value={securityPrefs.quietStart}
                        onChange={(e) => handleProtectedSecUpdate({ quietStart: e.target.value }, true)}
                        style={{ width: '100%', height: 38, borderRadius: 10, border: '1px solid rgba(255,255,255,0.1)', background: '#0D0D0F', color: '#FAFAFA', padding: '0 10px', boxSizing: 'border-box' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, color: '#8C929C', marginBottom: 4 }}>Até às</label>
                      <input
                        type="time"
                        value={securityPrefs.quietEnd}
                        onChange={(e) => handleProtectedSecUpdate({ quietEnd: e.target.value }, true)}
                        style={{ width: '100%', height: 38, borderRadius: 10, border: '1px solid rgba(255,255,255,0.1)', background: '#0D0D0F', color: '#FAFAFA', padding: '0 10px', boxSizing: 'border-box' }}
                      />
                    </div>
                  </div>
                )}

                <div style={dividerStyle} />

                {/* Ocultar Saldo */}
                <div style={{ ...rowStyle, cursor: 'default' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={iconWrapStyle()}>
                      <EyeOff size={17} color="#E4E4E7" />
                    </span>
                    <div>
                      <div style={{ fontSize: 14.5, fontWeight: 600 }}>Iniciar com saldo oculto</div>
                      <div style={{ fontSize: 11.5, color: '#8C929C' }}>Abre o app com valores mascarados (••••)</div>
                    </div>
                  </span>
                  {iosSwitch(
                    securityPrefs.autoHideBalance,
                    () => handleProtectedSecUpdate({ autoHideBalance: !securityPrefs.autoHideBalance }, false),
                    secBusy
                  )}
                </div>
              </div>

              {/* ── SEÇÃO 4: EMERGÊNCIA (CARD SEPARADO) ── */}
              <div style={sectionLabelStyle}>Emergência</div>
              <div style={{
                ...groupStyle,
                border: securityPrefs.freezeWithdrawals ? '1px solid rgba(248,113,113,0.45)' : '1px solid rgba(255,255,255,0.06)',
                background: securityPrefs.freezeWithdrawals ? 'rgba(239,68,68,0.08)' : groupStyle.background
              }}>
                <div style={{ ...rowStyle, cursor: 'default' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={{
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      background: 'rgba(248,113,113,0.12)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}>
                      <AlertTriangle size={17} color="#F87171" />
                    </span>
                    <div>
                      <div style={{ fontSize: 14.5, fontWeight: 600, color: securityPrefs.freezeWithdrawals ? '#FCA5A5' : '#FAFAFA' }}>
                        Trava de Emergência
                      </div>
                      <div style={{ fontSize: 11.5, color: '#8C929C' }}>
                        Bloqueia imediatamente 100% dos saques e envios
                      </div>
                    </div>
                  </span>
                  {iosSwitch(
                    securityPrefs.freezeWithdrawals,
                    () => handleProtectedSecUpdate({ freezeWithdrawals: !securityPrefs.freezeWithdrawals }, securityPrefs.freezeWithdrawals, securityPrefs.freezeWithdrawals ? 'Saques destravados.' : 'Trava de emergência ativada!'),
                    secBusy
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* ── SUB-TELA: NOTIFICAÇÕES (TELEGRAM + E-MAIL SEPARADOS DA SEGURANÇA) ── */}
        {view === 'NOTIFICATIONS' && (
          <div style={{ animation: 'kpSlideLeftSub 0.26s cubic-bezier(0.22, 1, 0.36, 1) both' }}>
            <style>{`@keyframes kpSlideLeftSub { from { opacity: 0; transform: translateX(28px); } to { opacity: 1; transform: translateX(0); } }`}</style>
            <h2 style={{ fontSize: 22, fontWeight: 700, color: '#FAFAFA', margin: '8px 0 4px', letterSpacing: '-0.02em' }}>
              Notificações
            </h2>
            <p style={{ fontSize: 13, color: '#8C929C', margin: '0 0 18px' }}>
              Escolha como deseja receber avisos de movimentações na sua conta.
            </p>

            {secMsg && (
              <div style={{
                marginBottom: 14,
                padding: '10px 14px',
                borderRadius: 12,
                fontSize: 12.5,
                fontWeight: 500,
                background: secMsg.type === 'ok' ? 'rgba(48,209,88,0.14)' : 'rgba(239,68,68,0.14)',
                color: secMsg.type === 'ok' ? '#30D158' : '#FCA5A5',
                border: `1px solid ${secMsg.type === 'ok' ? 'rgba(48,209,88,0.3)' : 'rgba(239,68,68,0.3)'}`
              }}>
                {secMsg.text}
              </div>
            )}

            <div style={groupStyle}>
              {/* Telegram */}
              <div style={{ ...rowStyle, cursor: 'default' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <MessageCircle size={18} color="#E4E4E7" />
                  <div>
                    <div style={{ fontSize: 14.5, fontWeight: 600 }}>Alertas no Telegram</div>
                    <div style={{ fontSize: 11.5, color: '#8C929C' }}>Compras no cartão, depósitos e avisos em tempo real</div>
                  </div>
                </span>
                <span style={{ fontSize: 12, fontWeight: 600, color: '#30D158' }}>Ativo</span>
              </div>

              <div style={dividerStyle} />

              {/* E-mail */}
              <div style={{ ...rowStyle, cursor: 'default' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <Mail size={18} color={emailNotifOn ? '#30D158' : '#E4E4E7'} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 600 }}>Alertas por E-mail</div>
                    <div style={{ fontSize: 11.5, color: '#8C929C', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span>Somente dinheiro recebido e enviado</span>
                      <button
                        type="button"
                        onClick={() => setShowEmailEditor((v) => !v)}
                        style={{ background: 'none', border: 'none', color: '#FF8A4C', fontSize: 11.5, fontWeight: 600, cursor: 'pointer', padding: 0 }}
                      >
                        {showEmailEditor ? 'Ocultar' : emailDraft ? `(${emailDraft})` : 'Definir e-mail'}
                      </button>
                    </div>
                  </div>
                </span>
                {iosSwitch(emailNotifOn, handleToggleEmailNotif, secBusy)}
              </div>

              {(showEmailEditor || !emailDraft) && (
                <div style={{ padding: '10px 16px 14px', borderTop: '1px solid rgba(255,255,255,0.05)', background: 'rgba(255,255,255,0.015)' }}>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type="email"
                      placeholder="seu@email.com"
                      value={emailDraft}
                      onChange={(e) => setEmailDraft(e.target.value)}
                      style={{ flex: 1, height: 38, borderRadius: 10, border: '1px solid rgba(255,255,255,0.12)', background: '#0D0D0F', color: '#FAFAFA', padding: '0 12px', fontSize: 13.5, boxSizing: 'border-box' }}
                    />
                    <button
                      type="button"
                      disabled={secBusy || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailDraft.trim())}
                      onClick={() => {
                        const clean = emailDraft.trim().toLowerCase();
                        handleProtectedSecUpdate({ email2faEmail: clean }, false, 'E-mail de notificações salvo.');
                        setShowEmailEditor(false);
                      }}
                      style={{ height: 38, padding: '0 14px', borderRadius: 10, border: 'none', background: '#FF6B2B', color: '#fff', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}
                    >
                      Salvar
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {view === 'LANGUAGE' && (
          <div>
            <h2 style={{ fontSize: 22, fontWeight: 700, color: '#FAFAFA', margin: '8px 0 6px', letterSpacing: '-0.02em' }}>
              Idioma e moeda
            </h2>
            <p style={{ fontSize: 13, color: '#8C929C', margin: '0 0 18px' }}>
              Altere a moeda de visualização e o idioma do aplicativo.
            </p>

            {onDisplayCurrencyChange && (
              <>
                <div style={{ fontSize: 11.5, fontWeight: 600, color: '#71717A', letterSpacing: '0.06em', textTransform: 'uppercase', margin: '0 0 8px 4px' }}>
                  Moeda de visualização
                </div>
                <div style={{ ...groupStyle, display: 'grid', gridTemplateColumns: '1fr 1fr', padding: 4, gap: 4 }}>
                  {(['USD', 'BRL'] as const).map((cur) => {
                    const active = displayCurrency === cur;
                    return (
                      <button
                        key={cur}
                        type="button"
                        onClick={() => onDisplayCurrencyChange(cur)}
                        style={{
                          height: 40,
                          borderRadius: 12,
                          border: 'none',
                          background: active ? '#FF6B2B' : 'transparent',
                          color: active ? '#FFFFFF' : '#A1A1AA',
                          fontSize: 13.5,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {cur === 'USD' ? '🇺🇸 Dólar (USD)' : '🇧🇷 Real (BRL)'}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            <div style={{ fontSize: 11.5, fontWeight: 600, color: '#71717A', letterSpacing: '0.06em', textTransform: 'uppercase', margin: '0 0 8px 4px' }}>
              Idioma
            </div>
            <div style={groupStyle}>
              {SUPPORTED_LANGS.map((opt, idx) => {
                const selected = lang === opt.code;
                return (
                  <React.Fragment key={opt.code}>
                    {idx > 0 && <div style={dividerStyle} />}
                    <button
                      type="button"
                      style={rowStyle}
                      onClick={() => {
                        onLangChange(opt.code);
                        setView('MENU');
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <span style={{ fontSize: 20 }}>{opt.flag}</span>
                        <span style={{ fontWeight: selected ? 700 : 500, color: selected ? '#FF6B2B' : '#FAFAFA' }}>
                          {opt.nativeName}
                        </span>
                      </span>
                      {selected && <Check size={18} color="#FF6B2B" />}
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        )}

        {view === 'INSTALL' && (() => {
          const isStandalone =
            typeof window !== 'undefined' &&
            (window.matchMedia?.('(display-mode: standalone)')?.matches || (window.navigator as any)?.standalone === true);
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: '16px',
                borderRadius: 18,
                background: 'rgba(255, 107, 43, 0.08)',
                border: '1px solid rgba(255, 107, 43, 0.25)',
              }}>
                <img
                  src="/apple-touch-icon.png"
                  alt="KorePay"
                  style={{ width: 52, height: 52, borderRadius: 14, flexShrink: 0, border: '1px solid rgba(255,255,255,0.12)' }}
                />
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: '#FAFAFA' }}>KorePay WebApp</div>
                  <div style={{ fontSize: 12.5, color: '#A1A1AA', marginTop: 2 }}>
                    {isStandalone ? 'App já instalado neste aparelho.' : 'Acesse direto da Tela de Início do iPhone, sem abrir navegador.'}
                  </div>
                </div>
              </div>

              {isStandalone ? (
                <div style={{
                  padding: '14px 16px',
                  borderRadius: 14,
                  background: 'rgba(16, 185, 129, 0.12)',
                  border: '1px solid rgba(16, 185, 129, 0.3)',
                  color: '#34D399',
                  fontSize: 13.5,
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}>
                  <Check size={17} /> Você já está usando o KorePay instalado!
                </div>
              ) : (
                <div style={{ ...groupStyle, padding: '16px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <button
                    type="button"
                    onClick={() => {
                      const appUrl = 'https://webapp.korepay.us.com';
                      const tg = (window as any).Telegram?.WebApp;
                      if (tg?.openLink) {
                        tg.openLink(appUrl, { try_instant_view: false });
                      } else {
                        window.open(appUrl, '_blank', 'noopener,noreferrer');
                      }
                    }}
                    style={{
                      width: '100%',
                      height: 46,
                      borderRadius: 12,
                      border: 'none',
                      background: 'linear-gradient(135deg, #FF6B2B 0%, #FF8447 100%)',
                      color: '#FFFFFF',
                      fontSize: 14,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                    }}
                  >
                    <Download size={16} /> Abrir no Safari para Instalar
                  </button>

                  <div style={{ fontSize: 13.5, fontWeight: 700, color: '#FAFAFA' }}>
                    Depois, no Safari:
                  </div>
                  <IosInstallGuide />
                </div>
              )}
            </div>
          );
        })()}

        {view === 'FEES' && (
          <div className="kp-kyc-card">
            <h1 style={{ fontSize: 24, fontWeight: 700, color: '#FAFAFA', textAlign: 'center', margin: '4px 0 22px', letterSpacing: '-0.02em' }}>
              {t.feesTitle}
            </h1>

            {/* ONE-TIME FEES */}
            <div style={{ fontSize: 11.5, fontWeight: 600, color: '#71717A', letterSpacing: '0.06em', margin: '0 0 8px 6px' }}>
              {t.secOneTime}
            </div>
            <div style={groupStyle}>
              <div style={{ ...rowStyle, cursor: 'default' }}>
                <span style={{ color: '#A1A1AA', fontSize: 14 }}>{t.virtualCard}</span>
                <span style={{ fontWeight: 700, color: '#4ADE80', fontSize: 14 }}>{t.free}</span>
              </div>
            </div>

            {/* TOP UP */}
            <div style={{ fontSize: 11.5, fontWeight: 600, color: '#71717A', letterSpacing: '0.06em', margin: '18px 0 8px 6px' }}>
              {t.secTopUp}
            </div>
            <div style={groupStyle}>
              <div style={{ ...rowStyle, cursor: 'default' }}>
                <span style={{ color: '#A1A1AA', fontSize: 14 }}>{t.topUpSol}</span>
                <span style={{ fontWeight: 700, color: '#FAFAFA', fontSize: 14 }}>{t.free}</span>
              </div>
              <div style={dividerStyle} />
              <div style={{ ...rowStyle, cursor: 'default' }}>
                <span style={{ color: '#A1A1AA', fontSize: 14 }}>{t.topUpTron}</span>
                <span style={{ fontWeight: 700, color: '#FAFAFA', fontSize: 14 }}>{t.free}</span>
              </div>
              <div style={dividerStyle} />
              <div style={{ ...rowStyle, cursor: 'default' }}>
                <span style={{ color: '#A1A1AA', fontSize: 14 }}>{t.topUpP2p}</span>
                <span style={{ fontWeight: 700, color: '#4ADE80', fontSize: 14 }}>{t.free}</span>
              </div>
            </div>

            {/* SEND */}
            <div style={{ fontSize: 11.5, fontWeight: 600, color: '#71717A', letterSpacing: '0.06em', margin: '18px 0 8px 6px' }}>
              {t.secSend}
            </div>
            <div style={groupStyle}>
              <div style={{ ...rowStyle, cursor: 'default' }}>
                <span style={{ color: '#A1A1AA', fontSize: 14 }}>{t.withdrawFee}</span>
                <span style={{ fontWeight: 700, color: '#FAFAFA', fontSize: 14 }}>{t.withdrawFeeVal}</span>
              </div>
              <div style={dividerStyle} />
              <div style={{ ...rowStyle, cursor: 'default' }}>
                <span style={{ color: '#A1A1AA', fontSize: 14 }}>{t.internalSend}</span>
                <span style={{ fontWeight: 700, color: '#4ADE80', fontSize: 14 }}>{t.internalSendVal}</span>
              </div>
            </div>

            {/* CARD TRANSACTIONS */}
            <div style={{ fontSize: 11.5, fontWeight: 600, color: '#71717A', letterSpacing: '0.06em', margin: '18px 0 8px 6px' }}>
              {t.secCardTx}
            </div>
            <div style={groupStyle}>
              <div style={{ ...rowStyle, cursor: 'default' }}>
                <span style={{ color: '#A1A1AA', fontSize: 14 }}>{t.cardFee}</span>
                <span style={{ fontWeight: 700, color: '#FAFAFA', fontSize: 14 }}>{t.cardFeeVal}</span>
              </div>
              <div style={dividerStyle} />
              <div style={{ ...rowStyle, cursor: 'default', alignItems: 'flex-start' }}>
                <span style={{ color: '#A1A1AA', fontSize: 14 }}>{t.cardLimit}</span>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 700, color: '#FAFAFA', fontSize: 14 }}>{t.cardLimitVal}</div>
                  <div style={{ fontSize: 12, color: '#71717A', marginTop: 4 }}>{t.increaseHint}</div>
                  <a
                    href="https://t.me/supp_korepaybot"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => {
                      const tg = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : null;
                      if (tg?.openTelegramLink) {
                        e.preventDefault();
                        tg.openTelegramLink('https://t.me/supp_korepaybot');
                      }
                    }}
                    style={{ fontSize: 12.5, color: '#FF6B2B', fontWeight: 600, textDecoration: 'none' }}
                  >
                    {t.contactSupport}
                  </a>
                </div>
              </div>
            </div>

            {/* ATM WITHDRAWAL (Locked) */}
            <div style={{ fontSize: 11.5, fontWeight: 600, color: '#71717A', letterSpacing: '0.06em', margin: '18px 0 8px 6px' }}>
              {t.secAtm}
            </div>
            <div style={{ ...groupStyle, opacity: 0.6 }}>
              <div style={{ ...rowStyle, cursor: 'default' }}>
                <span style={{ color: '#A1A1AA', fontSize: 14 }}>ATM / Caixa Eletrônico</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 13, color: '#8C929C', fontWeight: 600 }}>
                  <Lock size={13} /> {t.atmStatus}
                </span>
              </div>
            </div>
          </div>
        )}

        {view === 'PRIVACY' && (
          <div className="kp-kyc-card">
            <h1 style={{ fontSize: 22, fontWeight: 700, color: '#FAFAFA', textAlign: 'center', margin: '4px 0 18px' }}>
              {t.privacyTitle}
            </h1>
            <div style={{ ...groupStyle, padding: '18px', fontSize: 14, color: '#A1A1AA', lineHeight: 1.65 }}>
              {t.privacyBody}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
