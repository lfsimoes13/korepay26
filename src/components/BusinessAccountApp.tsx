import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLoginWithEmail, useLoginWithOAuth, usePrivy } from '@privy-io/react-auth';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  ExternalLink,
  FileText,
  Home,
  KeyRound,
  Landmark,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Unlock,
  User,
  UserPlus,
  Users,
  Wallet,
  AlertCircle,
  X,
} from 'lucide-react';
import { RainShortDisclosure } from './RainDisclosures';
import {
  BusinessOnboardingModal,
  type BusinessOnboardingPayload,
  type CreatedCorporateApplication,
} from './BusinessOnboardingModal';
import { BusinessStepWizardModal, wizardInputStyle, wizardOptionCardStyle } from './BusinessStepWizardModal';
import { LEGAL_DOCUMENTS, type LegalDocument } from '../constants/legalAgreements';

// ─── Types ───────────────────────────────────────────────────────────────────

type Tab = 'home' | 'receive' | 'send' | 'card' | 'team' | 'account';

interface RainUser {
  id: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  applicationStatus?: string;
}

interface RainCard {
  id: string;
  userId?: string;
  type?: string;
  status?: string;
  last4?: string;
  expirationMonth?: string;
  expirationYear?: string;
  limit?: { amount?: number; frequency?: string };
  configuration?: { displayName?: string };
}

interface RainPaymentRoute {
  id: string;
  status?: string;
  source?: { currency?: string; rail?: string };
  destination?: {
    currency?: string;
    rail?: string;
    address?: { type?: string; address?: string; id?: string };
  };
  depositAddress?: {
    type?: string;
    address?: string;
    beneficiaryName?: string;
    beneficiaryAddress?: string;
    beneficiaryBankName?: string;
    beneficiaryBankAddress?: string;
    accountNumber?: string;
    routingNumber?: string;
  };
  depositAddresses?: Array<{
    rail?: string;
    address?: string;
    beneficiaryName?: string;
    beneficiaryBankName?: string;
    accountNumber?: string;
    routingNumber?: string;
  }>;
}

interface RainPaymentAccount {
  id: string;
  nickname?: string;
  type?: string;
  externalFiatAccount?: {
    currency?: string;
    rail?: string;
    beneficiaryType?: string;
    beneficiaryBusinessName?: string;
    beneficiaryFirstName?: string;
    beneficiaryLastName?: string;
    accountNumber?: string;
    routingNumber?: string;
    bankAccountType?: string;
  };
}

interface RainTransaction {
  id: string;
  type?: string;
  spend?: { amount?: number; currency?: string; merchantName?: string; status?: string; cardId?: string };
  collateral?: { amount?: number; currency?: string; postedAt?: string };
  transfer?: {
    source?: { amount?: string; currency?: string; rail?: string };
    destination?: { amount?: string; currency?: string; rail?: string };
    status?: string;
    createdAt?: string;
  };
  createdAt?: string;
}

interface CompanyDetails {
  id: string;
  name: string;
  status?: string;
  applicationStatus?: string;
  tronDepositAddress?: string;
  address?: {
    line1?: string;
    line2?: string;
    city?: string;
    region?: string;
    postalCode?: string;
    countryCode?: string;
  };
  paymentRoutes?: RainPaymentRoute[];
  depositAddresses?: Array<{
    beneficiaryName?: string;
    beneficiaryBankName?: string;
    routingNumber?: string;
    accountNumber?: string;
  }>;
  users?: RainUser[];
  cards?: RainCard[];
  transactions?: RainTransaction[];
  companyBalance?: {
    availableUsd?: number;
    rawNetUsd?: number;
    totalDepositsUsd?: number;
    totalOutflowsUsd?: number;
    entriesCount?: number;
  };
  ledgerEntries?: Array<{
    id: string;
    timestamp: string;
    companyId: string;
    type: string;
    amountUsd: number;
    note: string;
    refId?: string;
  }>;
}

interface CompanySummary {
  id: string;
  name: string;
  status?: string;
  tronDepositAddress?: string;
}

const EMBER = '#FF6B2B';
const STORAGE_COMPANY_KEY = 'korepay_business_company_id';
const BIZ_OTP_SESSION_KEY = 'korepay_biz_otp_session';
const FALLBACK_USD_BRL = 5.8;

async function callBusinessApi(action: string, payload: Record<string, unknown> = {}) {
  const res = await fetch('/api/rain-gateway', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...payload }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || data?.message || `Sandbox API HTTP error ${res.status}`);
  }
  return data;
}

function getPrivyUserEmail(u: any): string {
  if (!u) return '';
  if (u.email?.address) return u.email.address;
  if (u.google?.email) return u.google.email;
  const linked = u.linkedAccounts?.find((a: any) => (a.type === 'email' || a.type === 'google_oauth') && a.email);
  if (linked?.email) return linked.email;
  const addr = u.linkedAccounts?.find((a: any) => typeof a.address === 'string' && a.address.includes('@'));
  return addr?.address || '';
}

// ─── Animated Balance (identical to Dashboard.tsx) ───────────────────────────

function AnimatedBalance({ value, currency = 'USD' }: { value: number; currency?: 'USD' | 'BRL' }) {
  const [display, setDisplay] = useState(value);
  const prev = useRef(value);

  useEffect(() => {
    const start = prev.current;
    const end = value;
    if (start === end) {
      setDisplay(end);
      return;
    }
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min((t - t0) / 700, 1);
      setDisplay(start + (end - start) * (p * (2 - p)));
      if (p < 1) requestAnimationFrame(tick);
      else prev.current = end;
    };
    requestAnimationFrame(tick);
  }, [value]);

  const isBrl = currency === 'BRL';
  const formatted = display.toLocaleString(isBrl ? 'pt-BR' : 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const sep = isBrl ? ',' : '.';
  const parts = formatted.split(sep);
  const int = parts[0];
  const dec = parts[1] || '00';

  return (
    <div style={{ display: 'inline-flex', alignItems: 'baseline', justifyContent: 'center', fontVariantNumeric: 'tabular-nums' }}>
      <span style={{ fontSize: isBrl ? 38 : 44, fontWeight: 600, letterSpacing: '-0.03em', color: '#FAFAFA', lineHeight: 1 }}>
        {isBrl ? `R$ ${int}` : `$${int}`}
      </span>
      <span style={{ fontSize: isBrl ? 21 : 24, fontWeight: 500, color: '#71717A', letterSpacing: '-0.02em', lineHeight: 1 }}>
        {sep}{dec}
      </span>
    </div>
  );
}

// ─── Floating Bottom Dock (identical to Dashboard.tsx) ──────────────────────

function BusinessBottomDock({ active, onChange }: { active: Tab; onChange: (t: Tab) => void }) {
  const items: Array<{ id: Tab; label: string; icon: React.ReactNode; isActive: boolean }> = [
    {
      id: 'home',
      label: 'Home',
      icon: <Home size={18} />,
      isActive: active === 'home' || active === 'receive' || active === 'send',
    },
    {
      id: 'card',
      label: 'Cards',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M4.2 5C2.98 5 2 5.98 2 7.2V16.8C2 18.02 2.98 19 4.2 19H19.8C21.02 19 22 18.02 22 16.8V7.2C22 5.98 21.02 5 19.8 5H4.2ZM2 9.2H22V11.4H2V9.2ZM5 14.4H9.4V16H5V14.4Z"
            fill="#FF6B2B"
          />
        </svg>
      ),
      isActive: active === 'card',
    },
    {
      id: 'team',
      label: 'People',
      icon: <Users size={18} />,
      isActive: active === 'team',
    },
    {
      id: 'account',
      label: 'Account',
      icon: <User size={18} />,
      isActive: active === 'account',
    },
  ];

  return (
    <div
      className="floating-bottom-dock"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onChange(item.id)}
          className={`dock-nav-item ${item.isActive ? 'active' : ''}`}
        >
          {item.icon}
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
}

// ─── Privy Login Screen for Business ─────────────────────────────────────────

function BusinessPrivyLoginScreen() {
  const { login } = usePrivy();
  const { sendCode, loginWithCode } = useLoginWithEmail();
  const { initOAuth } = useLoginWithOAuth();

  const savedSession = useMemo(() => {
    try {
      const raw = sessionStorage.getItem(BIZ_OTP_SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed?.email && Date.now() - Number(parsed.ts || 0) < 15 * 60 * 1000) {
        return parsed as { email: string; ts: number };
      }
    } catch {}
    return null;
  }, []);

  const [authView, setAuthView] = useState<'landing' | 'email' | 'code'>(savedSession ? 'code' : 'landing');
  const [emailInput, setEmailInput] = useState(savedSession?.email || '');
  const [otpInput, setOtpInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  const handleSendCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const raw = emailInput.trim().toLowerCase();
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw);
    const cleanHandle = raw.replace(/^@/, '');

    if (!isEmail && !/^[a-z0-9._-]{2,30}$/.test(cleanHandle)) {
      setAuthError('Enter a valid email address or your KorePay @username.');
      return;
    }

    setAuthError('');
    setAuthBusy(true);
    try {
      let targetEmail = raw;
      if (!isEmail) {
        const resUser = await fetch(`/api/rain-gateway?action=resolve-username-email&username=${encodeURIComponent(cleanHandle)}`);
        const dataUser = await resUser.json().catch(() => ({}));
        if (!resUser.ok || !dataUser.email) {
          throw new Error(dataUser.error || 'Could not find the email for this @username.');
        }
        targetEmail = dataUser.email;
      }

      await sendCode({ email: targetEmail });
      setEmailInput(targetEmail);
      setOtpInput('');
      setResendCooldown(30);
      try {
        sessionStorage.setItem(BIZ_OTP_SESSION_KEY, JSON.stringify({ email: targetEmail, ts: Date.now() }));
      } catch {}
      setAuthView('code');
    } catch (err: any) {
      setAuthError(err?.message || 'Unable to send verification code right now.');
    } finally {
      setAuthBusy(false);
    }
  };

  const submitOtp = async (codeRaw: string) => {
    const cleanCode = codeRaw.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setAuthError('Enter the 6-digit code sent to your email.');
      return;
    }
    setAuthError('');
    setAuthBusy(true);
    try {
      await loginWithCode({ code: cleanCode });
      try { sessionStorage.removeItem(BIZ_OTP_SESSION_KEY); } catch {}
    } catch (err: any) {
      setAuthError(err?.message || 'Invalid or expired code. Please try again.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthError('');
    setAuthBusy(true);
    try {
      await initOAuth({ provider: 'google' });
    } catch (err: any) {
      setAuthError(err?.message || 'Failed to sign in with Google.');
      setAuthBusy(false);
    }
  };

  return (
    <div className="kast-backdrop">
      <div className="kast-phone-frame" style={{ background: '#090909' }}>
        <div className="kast-dynamic-island" style={{ zIndex: 10 }} />
        <div className="kp-home-ambient-glow" aria-hidden="true" />

        <div
          className="kast-screen fade-in"
          style={{
            zIndex: 2,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            padding: '44px 24px 36px',
            minHeight: '100%',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ textAlign: 'center', marginBottom: 28 }}>
            <img
              src="/korepay-logo.png"
              alt="KorePay"
              style={{ width: 152, height: 'auto', display: 'block', margin: '0 auto 12px' }}
            />
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 12px',
                borderRadius: 999,
                background: 'rgba(255, 107, 43, 0.14)',
                border: '1px solid rgba(255, 107, 43, 0.32)',
                color: '#FF9E75',
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.08em',
              }}
            >
              <Building2 size={12} /> BUSINESS
            </span>
          </div>

          {authView === 'landing' && (
            <div style={{ width: '100%', maxWidth: 310, display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'center' }}>
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: '#FAFAFA', letterSpacing: '-0.02em' }}>
                Global Business Account
              </h1>
              <p style={{ margin: '0 0 10px', fontSize: 13, color: '#8C929C', lineHeight: 1.55 }}>
                Sign in with your KorePay account or create access now to open your company and receive your{' '}
                <strong style={{ color: '#E4E4E7' }}>Company ID</strong>.
              </p>

              <button
                type="button"
                disabled={authBusy}
                onClick={() => {
                  setAuthError('');
                  setAuthView('email');
                }}
                className="fintech-btn-primary kp-login-cta"
                style={{
                  width: '100%',
                  padding: '15px 18px',
                  fontSize: '14.5px',
                  fontWeight: 600,
                  borderRadius: '13px',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                <span>Sign in or Open Business Account</span>
                <ArrowRight size={16} />
              </button>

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
                }}
              >
                Continue with Google
              </button>

              <button
                type="button"
                onClick={() => {
                  setAuthError('');
                  login();
                }}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#7C828F',
                  fontSize: 12,
                  cursor: 'pointer',
                  marginTop: 4,
                }}
              >
                Other sign-in options (Privy)
              </button>

              {authError && (
                <div style={{ fontSize: 12, color: '#FCA5A5', background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: 10, padding: '8px 10px' }}>
                  {authError}
                </div>
              )}
            </div>
          )}

          {authView === 'email' && (
            <form
              onSubmit={handleSendCode}
              style={{
                width: '100%',
                maxWidth: 310,
                background: '#111215',
                border: '1px solid rgba(255,255,255,0.09)',
                borderRadius: 20,
                padding: '22px 18px',
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                boxSizing: 'border-box',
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
                  cursor: 'pointer',
                }}
              >
                <ArrowLeft size={14} /> Back
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 11,
                    background: 'rgba(255,102,0,0.14)',
                    border: '1px solid rgba(255,102,0,0.28)',
                    color: '#FF6B2B',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Mail size={18} />
                </div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: '#FAFAFA' }}>Email or @username</div>
                  <div style={{ fontSize: 12, color: '#8C929C', marginTop: 1 }}>We&apos;ll send a 6-digit code</div>
                </div>
              </div>

              <input
                type="text"
                inputMode="email"
                autoComplete="email"
                autoFocus
                placeholder="company@domain.com or @username"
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
                  background: '#08090B',
                  color: '#FAFAFA',
                  padding: '0 14px',
                  fontSize: 15,
                  outline: 'none',
                  boxSizing: 'border-box',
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
                  gap: 8,
                }}
              >
                {authBusy ? <><Loader2 size={16} className="spin" /> Sending...</> : <>Send code <ArrowRight size={16} /></>}
              </button>
            </form>
          )}

          {authView === 'code' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitOtp(otpInput);
              }}
              style={{
                width: '100%',
                maxWidth: 310,
                background: '#111215',
                border: '1px solid rgba(255,255,255,0.09)',
                borderRadius: 20,
                padding: '22px 18px',
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                boxSizing: 'border-box',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  try { sessionStorage.removeItem(BIZ_OTP_SESSION_KEY); } catch {}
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
                  cursor: 'pointer',
                }}
              >
                <ArrowLeft size={14} /> Change email
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 11,
                    background: 'rgba(255,102,0,0.14)',
                    border: '1px solid rgba(255,102,0,0.28)',
                    color: '#FF6B2B',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <KeyRound size={18} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 16, fontWeight: 700, color: '#FAFAFA' }}>Enter verification code</div>
                  <div style={{ fontSize: 12, color: '#8C929C', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    Sent to <strong style={{ color: '#E4E4E7' }}>{emailInput}</strong>
                  </div>
                </div>
              </div>

              <input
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
                  if (digits.length === 6) submitOtp(digits);
                }}
                style={{
                  width: '100%',
                  height: 52,
                  borderRadius: 12,
                  border: '1px solid rgba(255,255,255,0.16)',
                  background: '#08090B',
                  color: '#FAFAFA',
                  textAlign: 'center',
                  fontSize: 22,
                  fontWeight: 700,
                  fontFamily: 'var(--font-mono)',
                  letterSpacing: '0.32em',
                  outline: 'none',
                  boxSizing: 'border-box',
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
                  gap: 8,
                }}
              >
                {authBusy ? <><Loader2 size={16} className="spin" /> Verifying...</> : 'Confirm & Sign in'}
              </button>

              <button
                type="button"
                disabled={authBusy || resendCooldown > 0}
                onClick={() => handleSendCode()}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: resendCooldown > 0 ? '#71717A' : '#FF8E53',
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: resendCooldown > 0 ? 'default' : 'pointer',
                  padding: '2px 4px',
                }}
              >
                {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend code'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main BusinessAccountApp ─────────────────────────────────────────────────

export const BusinessAccountApp: React.FC = () => {
  const { authenticated, ready, user, logout } = usePrivy();
  const userEmail = getPrivyUserEmail(user);

  const [tab, setTab] = useState<Tab>('home');
  const [displayCurrency, setDisplayCurrency] = useState<'USD' | 'BRL'>(() => {
    try {
      return localStorage.getItem('korepay_display_currency') === 'BRL' ? 'BRL' : 'USD';
    } catch {
      return 'USD';
    }
  });
  const [usdBrlRate, setUsdBrlRate] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('korepay_usd_brl_rate'));
      return Number.isFinite(saved) && saved > 2 ? saved : FALLBACK_USD_BRL;
    } catch {
      return FALLBACK_USD_BRL;
    }
  });
  const [hideBalance, setHideBalance] = useState(false);
  const [txFilter, setTxFilter] = useState<string>('all');

  // Auth & Business Account Identity
  const [isAdmin, setIsAdmin] = useState(false);
  const [linkedCompanies, setLinkedCompanies] = useState<CompanySummary[]>([]);
  const [sandboxCompanies, setSandboxCompanies] = useState<CompanySummary[]>([]);

  // Isolated PJ Company State (never tenant-wide collateral)
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('');
  const [company, setCompany] = useState<CompanyDetails | null>(null);
  const [paymentAccounts, setPaymentAccounts] = useState<RainPaymentAccount[]>([]);
  const [receiveMethod, setReceiveMethod] = useState<'tron' | 'va'>('tron');
  const [checkingTron, setCheckingTron] = useState(false);

  // Card Carousel & Secrets & Settings (PF Parity)
  const [activeCardIndex, setActiveCardIndex] = useState(0);
  const [cardDetailsVisible, setCardDetailsVisible] = useState(true);
  const cardFadeTimerRef = useRef<number | null>(null);
  const cardCarouselRef = useRef<HTMLDivElement>(null);

  const [secretsModalOpen, setSecretsModalOpen] = useState(false);
  const [fetchingSecrets, setFetchingSecrets] = useState(false);
  const [cardSecretsById, setCardSecretsById] = useState<Record<string, { pan: string; cvc: string }>>({});
  const [cardSettingsModalOpen, setCardSettingsModalOpen] = useState(false);
  const [cardLimitDraft, setCardLimitDraft] = useState('500');
  const [cardLimitStep, setCardLimitStep] = useState(0);

  // Send / Offramp
  const [isOfframpWizardOpen, setIsOfframpWizardOpen] = useState(false);
  const [offrampStep, setOfframpStep] = useState(0);
  const [offrampForm, setOfframpForm] = useState({
    nickname: 'US Business Checking',
    rail: 'ach' as 'ach' | 'wire',
    bankAccountType: 'checking' as 'checking' | 'savings',
    beneficiaryType: 'business' as 'business' | 'individual',
    beneficiaryName: '',
    accountNumber: '',
    routingNumber: '021000021',
    refundAddress: '0x1234567890abcdef1234567890abcdef12345678',
  });
  const [offrampSimAmount, setOfframpSimAmount] = useState('50');

  // Busy & Feedback
  const [loadingInit, setLoadingInit] = useState(true);
  const [loadingCompany, setLoadingCompany] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Modals
  const [isCompanySheetOpen, setIsCompanySheetOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [onboardingSubmitting, setOnboardingSubmitting] = useState(false);
  const [onboardingError, setOnboardingError] = useState<string | null>(null);
  const [isNewCompanyOpen, setIsNewCompanyOpen] = useState(false);
  const [newCompanyStep, setNewCompanyStep] = useState(0);
  const [newCompanyForm, setNewCompanyForm] = useState({
    name: 'KorePay Corp Approved',
    firstName: 'Lucas',
    lastName: 'SimoesApproved',
    email: '',
  });

  const [isAddUserOpen, setIsAddUserOpen] = useState(false);
  const [addUserStep, setAddUserStep] = useState(0);
  const [addUserForm, setAddUserForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
  });
  const [lastAddedUserInvite, setLastAddedUserInvite] = useState<{
    userId: string;
    name: string;
    email: string;
    url: string;
  } | null>(null);

  const [isCardModalOpen, setIsCardModalOpen] = useState(false);
  const [cardModalStep, setCardModalStep] = useState<'form' | 'wallet'>('form');
  const [cardWizardStep, setCardWizardStep] = useState(0);
  const [cardMode, setCardMode] = useState<'existing' | 'new'>('existing');
  const [selectedUserIdForCard, setSelectedUserIdForCard] = useState<string>('');
  const [cardAuthForm, setCardAuthForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    displayName: 'KorePay Corporate',
    limitUsd: '500',
    acceptedAgreement: false,
  });
  const [walletCard, setWalletCard] = useState<RainCard | null>(null);
  const [activeLegalDoc, setActiveLegalDoc] = useState<LegalDocument | null>(null);

  const companyReqSeq = useRef(0);

  // Sync USD/BRL live rate & currency preference (same as Dashboard.tsx)
  useEffect(() => {
    try { localStorage.setItem('korepay_display_currency', displayCurrency); } catch {}
  }, [displayCurrency]);

  useEffect(() => {
    let active = true;
    const cachedAt = Number((typeof localStorage !== 'undefined' ? localStorage.getItem('korepay_usd_brl_ts') : 0) || 0);
    if (Date.now() - cachedAt < 10 * 60 * 1000) return;
    fetch('https://economia.awesomeapi.com.br/json/last/USD-BRL')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const bid = Number(d?.USDBRL?.bid || 0);
        if (active && bid > 2 && bid < 15) {
          setUsdBrlRate(bid);
          try {
            localStorage.setItem('korepay_usd_brl_rate', String(bid));
            localStorage.setItem('korepay_usd_brl_ts', String(Date.now()));
          } catch {}
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3200);
  };

  const copyText = (key: string, value?: string) => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1600);
  };

  const fetchCompanyDetails = async (id: string) => {
    if (!id) {
      setCompany(null);
      setPaymentAccounts([]);
      return;
    }
    const seq = ++companyReqSeq.current;
    setLoadingCompany(true);
    setError(null);
    try {
      const [comp, paRes] = await Promise.all([
        callBusinessApi('business-get-company', { companyId: id }),
        callBusinessApi('business-list-payment-accounts', { companyId: id }).catch(() => ({ paymentAccounts: [] })),
      ]);
      if (seq !== companyReqSeq.current) return;
      setCompany(comp);
      setPaymentAccounts(Array.isArray(paRes?.paymentAccounts) ? paRes.paymentAccounts : []);
      setTxFilter('all');
      setActiveCardIndex(0);
      setOfframpForm((prev) => ({
        ...prev,
        beneficiaryName: prev.beneficiaryName || comp?.name || '',
      }));
      const uList: RainUser[] = Array.isArray(comp?.users) ? comp.users : [];
      if (uList.length > 0) {
        setSelectedUserIdForCard(uList[0].id);
        setCardMode('existing');
      } else {
        setSelectedUserIdForCard('');
        setCardMode('new');
      }
    } catch (e: unknown) {
      if (seq !== companyReqSeq.current) return;
      setError(e instanceof Error ? e.message : 'Failed to load company details');
    } finally {
      if (seq === companyReqSeq.current) setLoadingCompany(false);
    }
  };

  const loadAll = async (preferredCompanyId?: string) => {
    if (!authenticated || !user?.id) return;
    setLoadingInit(true);
    setError(null);
    try {
      const bizRes = await callBusinessApi('business-get-my-business');

      setIsAdmin(Boolean(bizRes?.isAdmin));
      const userCompanies: CompanySummary[] = Array.isArray(bizRes?.companies) ? bizRes.companies : [];
      const adminSbxList: CompanySummary[] = Array.isArray(bizRes?.sandboxCompanies) ? bizRes.sandboxCompanies : [];
      setLinkedCompanies(userCompanies);
      setSandboxCompanies(adminSbxList);

      const savedId = preferredCompanyId || bizRes?.primaryCompanyId || localStorage.getItem(STORAGE_COMPANY_KEY) || '';
      const combined = [...userCompanies, ...adminSbxList];
      const targetExists = combined.some((c) => c.id === savedId);
      const targetId = targetExists
        ? savedId
        : (bizRes?.primaryCompanyId || userCompanies[0]?.id || '');

      setSelectedCompanyId(targetId);
      if (targetId) {
        localStorage.setItem(STORAGE_COMPANY_KEY, targetId);
        await fetchCompanyDetails(targetId);
      } else {
        try {
          localStorage.removeItem(STORAGE_COMPANY_KEY);
        } catch {}
        setCompany(null);
        setPaymentAccounts([]);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load business account data');
    } finally {
      setLoadingInit(false);
    }
  };

  useEffect(() => {
    if (ready && authenticated && user?.id) {
      loadAll();
    }
  }, [ready, authenticated, user?.id]);

  // Pre-fill new company email with Privy email
  useEffect(() => {
    if (userEmail) {
      setNewCompanyForm((prev) => (prev.email ? prev : { ...prev, email: userEmail }));
    }
  }, [userEmail]);

  const allSelectableCompanies = useMemo(() => {
    const map = new Map<string, CompanySummary>();
    for (const c of linkedCompanies) map.set(c.id, c);
    for (const c of sandboxCompanies) {
      if (!map.has(c.id)) map.set(c.id, c);
    }
    return Array.from(map.values());
  }, [linkedCompanies, sandboxCompanies]);

  const handleSwitchOrLinkCompany = async (id: string, name?: string) => {
    setIsCompanySheetOpen(false);
    setSelectedCompanyId(id);
    localStorage.setItem(STORAGE_COMPANY_KEY, id);
    setCompany(null);
    try {
      await callBusinessApi('business-link-my-company', { companyId: id, companyName: name });
    } catch {}
    await Promise.all([fetchCompanyDetails(id), loadAll(id)]);
  };

  const handleCreateCompany = async () => {
    if (!newCompanyForm.name.trim()) return;
    setActionBusy('create-company');
    setError(null);
    try {
      const res = await callBusinessApi('business-create-company', {
        name: newCompanyForm.name.trim(),
        firstName: newCompanyForm.firstName.trim() || 'Lucas',
        lastName: newCompanyForm.lastName.trim() || 'TestApproved',
        email: newCompanyForm.email.trim() || userEmail || `biz-${Date.now()}@korepay.com`,
      });
      if (res?.id) {
        setIsNewCompanyOpen(false);
        await loadAll(res.id);
        showToast(`Company "${res.name || newCompanyForm.name}" created and linked!`);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to create business company');
    } finally {
      setActionBusy(null);
    }
  };

  const handleKybSubmitApplication = async (
    payload: BusinessOnboardingPayload
  ): Promise<CreatedCorporateApplication> => {
    setOnboardingError(null);
    const toIso2 = (raw?: string, fallback = 'BR') => {
      const s = String(raw || '').trim();
      if (/^[a-z]{2}$/i.test(s)) return s.toUpperCase();
      if (/brazil|brasil/i.test(s)) return 'BR';
      if (/united states|usa|eua/i.test(s)) return 'US';
      return fallback;
    };

    try {
      const { companyInfo, companyAddress, companyContact, officer, autoApproveSandbox } = payload;
      const addrCountry = toIso2(companyAddress.country, 'BR');
      const entityCountry = toIso2(companyInfo.country, addrCountry);
      const issueCountry = toIso2(officer.issuingCountry, 'BR');
      const addrObj = {
        line1: companyAddress.line1 || 'Av. Paulista, 1374',
        city: companyAddress.city || 'São Paulo',
        region: companyAddress.state || 'SP',
        postalCode: companyAddress.zip || '01310-100',
        countryCode: addrCountry,
      };
      const rawPhoneDigits = (companyContact.phone || '').replace(/\D/g, '');
      const isBrazilPhone =
        addrCountry === 'BR' ||
        (companyContact.phone || '').trim().startsWith('+55') ||
        (rawPhoneDigits.length >= 12 && rawPhoneDigits.startsWith('55'));
      const phoneCountryCode = isBrazilPhone ? '55' : '1';
      const phoneDigits = isBrazilPhone
        ? (rawPhoneDigits.startsWith('55') && rawPhoneDigits.length >= 12
            ? rawPhoneDigits.slice(2)
            : rawPhoneDigits.slice(-11)) || '11987654321'
        : rawPhoneDigits.slice(-10) || '3025550192';
      const nationalId = issueCountry === 'BR' ? '12345678909' : '123456789';
      const personEmail = companyContact.email?.trim() || userEmail || `biz-${Date.now()}@korepay.com`;
      const rawCompName = companyInfo.name.trim() || 'KorePay Tecnologia Ltda';
      const rawLastName = officer.lastName.trim() || 'Simoes';
      const safeCompName = autoApproveSandbox
        ? rawCompName
        : (rawCompName.replace(/\s*approved\b/gi, '').trim() || 'KorePay Tecnologia Ltda');
      const safeLastName = autoApproveSandbox
        ? rawLastName
        : (rawLastName.replace(/\s*approved\b/gi, '').trim() || 'Simoes');

      const res = await callBusinessApi('business-create-company', {
        name: safeCompName,
        autoApproveSandbox,
        address: addrObj,
        entity: {
          name: safeCompName,
          type: 'llc',
          registrationNumber: companyInfo.entityId || `REG-${Date.now().toString().slice(-6)}`,
          taxId: companyInfo.taxId || '45.123.456/0001-89',
          countryOfIncorporation: entityCountry,
          website: companyInfo.website || 'https://korepay.us.com',
          description: 'Software and financial technology services',
        },
        initialUser: {
          firstName: officer.firstName || 'Lucas',
          lastName: safeLastName,
          email: personEmail,
          phoneCountryCode,
          phoneNumber: phoneDigits,
          birthDate: officer.dob || '1992-05-14',
          address: addrObj,
          nationalId,
          countryOfIssue: issueCountry,
        },
        representatives: [
          {
            firstName: officer.firstName || 'Lucas',
            lastName: safeLastName,
            email: personEmail,
            phoneCountryCode,
            phoneNumber: phoneDigits,
            birthDate: officer.dob || '1992-05-14',
            address: addrObj,
            nationalId,
            countryOfIssue: issueCountry,
          },
        ],
        ultimateBeneficialOwners: [
          {
            firstName: officer.firstName || 'Lucas',
            lastName: safeLastName,
            email: personEmail,
            phoneCountryCode,
            phoneNumber: phoneDigits,
            birthDate: officer.dob || '1992-05-14',
            address: addrObj,
            nationalId,
            countryOfIssue: issueCountry,
          },
        ],
      });

      if (!res?.id) {
        throw new Error(res?.error || res?.message || 'Unable to create company on Rain.');
      }

      return res as CreatedCorporateApplication;
    } catch (err: any) {
      const msg = err?.message || 'Failed to submit corporate application to Sandbox.';
      setOnboardingError(msg);
      throw err;
    }
  };

  const handleKybRefreshApplication = async (companyId: string): Promise<CreatedCorporateApplication> => {
    setOnboardingError(null);
    try {
      const res = await callBusinessApi('business-get-company-application', { companyId });
      if (!res?.id) {
        throw new Error(res?.error || res?.message || 'Unable to check application status.');
      }
      return res as CreatedCorporateApplication;
    } catch (err: any) {
      const msg = err?.message || 'Failed to refresh status from Rain.';
      setOnboardingError(msg);
      throw err;
    }
  };

  const handleKybFinalize = async (companyId: string, payload: BusinessOnboardingPayload) => {
    setOnboardingSubmitting(true);
    setOnboardingError(null);
    try {
      await loadAll(companyId);
      showToast(`Company "${payload.companyInfo.name}" configured successfully!`);
    } catch (err: any) {
      const msg = err?.message || 'Failed to activate business account in Sandbox.';
      setOnboardingError(msg);
      throw err;
    } finally {
      setOnboardingSubmitting(false);
    }
  };

  const handleCheckTronDeposit = async () => {
    if (!selectedCompanyId) return;
    setCheckingTron(true);
    setError(null);
    try {
      const res = await callBusinessApi('business-check-tron-deposit', {
        companyId: selectedCompanyId,
      });
      if (Number(res?.creditedAmount || 0) > 0) {
        showToast(`TRON deposit confirmed: +$${Number(res.creditedAmount).toFixed(2)} USDT!`);
        await fetchCompanyDetails(selectedCompanyId);
      } else {
        showToast('No new TRON deposits found yet.');
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to check TRON TRC-20 deposits');
    } finally {
      setCheckingTron(false);
    }
  };

  const handleCreateVA = async () => {
    if (!selectedCompanyId) return;
    setActionBusy('create-va');
    setError(null);
    try {
      await callBusinessApi('business-create-company-va', { companyId: selectedCompanyId });
      await fetchCompanyDetails(selectedCompanyId);
      showToast('USD Virtual Account (ACH & Wire) activated!');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to activate USD Virtual Account');
    } finally {
      setActionBusy(null);
    }
  };

  const handleSimulateVaDeposit = async (
    paymentRouteId: string,
    amount = '100',
    memo = 'KorePay Sandbox ACH Test',
    direction: 'onramp' | 'offramp' = 'onramp'
  ) => {
    setActionBusy(`sim-${paymentRouteId}`);
    setError(null);
    try {
      await callBusinessApi('business-simulate-va-deposit', {
        paymentRouteId,
        companyId: selectedCompanyId,
        direction,
        amount: String(amount),
        memo,
      });
      await fetchCompanyDetails(selectedCompanyId);
      showToast(
        direction === 'offramp'
          ? `USD withdrawal of $${amount} simulated and debited from business balance!`
          : `ACH deposit of $${amount} simulated and credited to business balance!`
      );
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to simulate transfer');
    } finally {
      setActionBusy(null);
    }
  };

  const handleCreateOfframpSetup = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedCompanyId) return;
    setActionBusy('create-offramp');
    setError(null);
    try {
      const pa = await callBusinessApi('business-create-payment-account', {
        companyId: selectedCompanyId,
        nickname: offrampForm.nickname.trim() || 'US Bank Account',
        rail: offrampForm.rail,
        bankAccountType: offrampForm.bankAccountType,
        beneficiaryType: offrampForm.beneficiaryType,
        beneficiaryBusinessName: offrampForm.beneficiaryName.trim() || companyDisplayName,
        beneficiaryFirstName: offrampForm.beneficiaryName.trim().split(' ')[0] || 'Lucas',
        beneficiaryLastName: offrampForm.beneficiaryName.trim().split(' ').slice(1).join(' ') || 'Simoes',
        accountNumber: offrampForm.accountNumber.trim(),
        routingNumber: offrampForm.routingNumber.trim(),
      });
      if (!pa?.id) throw new Error(pa?.message || 'Failed to register destination bank account.');

      await callBusinessApi('business-create-offramp-route', {
        companyId: selectedCompanyId,
        paymentAccountId: pa.id,
        rail: offrampForm.rail,
        refundAddress: offrampForm.refundAddress.trim(),
      });

      setOfframpForm((prev) => ({ ...prev, accountNumber: '' }));
      setIsOfframpWizardOpen(false);
      setOfframpStep(0);
      await fetchCompanyDetails(selectedCompanyId);
      showToast('US bank account and withdrawal route (USDC → USD Offramp) created!');
    } catch (err: any) {
      setError(err?.message || 'Failed to configure USD withdrawal');
    } finally {
      setActionBusy(null);
    }
  };

  const handleAddUserOnly = async () => {
    if (!selectedCompanyId || !addUserForm.firstName.trim() || !addUserForm.email.trim()) return;
    setActionBusy('add-user');
    setError(null);
    try {
      const fn = addUserForm.firstName.trim();
      const ln = addUserForm.lastName.trim() || 'UserApproved';
      const em = addUserForm.email.trim();
      const res = await callBusinessApi('business-add-company-user', {
        companyId: selectedCompanyId,
        firstName: fn,
        lastName: ln,
        email: em,
      });
      if (res?.id) {
        setLastAddedUserInvite({
          userId: String(res.id),
          name: `${fn} ${ln}`.trim(),
          email: em,
          url: `/account/business/user?companyId=${encodeURIComponent(selectedCompanyId)}&userId=${encodeURIComponent(String(res.id))}`,
        });
      }
      setIsAddUserOpen(false);
      setAddUserForm({ firstName: '', lastName: '', email: '' });
      await fetchCompanyDetails(selectedCompanyId);
      showToast('Authorized User added to company!');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to add collaborator');
    } finally {
      setActionBusy(null);
    }
  };

  const openIssueCardModal = (preselectUserId?: string) => {
    const uList = company?.users || [];
    if (preselectUserId) {
      setCardMode('existing');
      setSelectedUserIdForCard(preselectUserId);
    } else if (uList.length > 0) {
      setCardMode('existing');
      setSelectedUserIdForCard(uList[0].id);
    } else {
      setCardMode('new');
      setSelectedUserIdForCard('');
    }
    setCardAuthForm({
      firstName: '',
      lastName: '',
      email: '',
      displayName: 'KorePay Corporate',
      limitUsd: '500',
      acceptedAgreement: false,
    });
    setWalletCard(null);
    setCardModalStep('form');
    setCardWizardStep(0);
    setError(null);
    setIsCardModalOpen(true);
  };

  const handleIssueCardSubmit = async () => {
    if (!selectedCompanyId) return;
    setActionBusy('issue-card');
    setError(null);
    try {
      let targetUserId = selectedUserIdForCard;
      if (cardMode === 'new') {
        const uRes = await callBusinessApi('business-add-company-user', {
          companyId: selectedCompanyId,
          firstName: cardAuthForm.firstName.trim(),
          lastName: cardAuthForm.lastName.trim() || 'UserApproved',
          email: cardAuthForm.email.trim(),
        });
        if (!uRes?.id) throw new Error('Failed to create user prior to card issuance.');
        targetUserId = uRes.id;
      }
      if (!targetUserId) throw new Error('Please select or add a collaborator.');

      const limitCents = Math.max(100, Math.round(Number(cardAuthForm.limitUsd || '500') * 100));
      const cardRes = await callBusinessApi('business-create-company-card', {
        companyId: selectedCompanyId,
        userId: targetUserId,
        displayName: cardAuthForm.displayName.trim() || 'KorePay Corporate',
        limitAmount: limitCents,
      });

      await fetchCompanyDetails(selectedCompanyId);
      setWalletCard(cardRes);
      setCardModalStep('wallet');
      showToast(`Card •••• ${cardRes?.last4 || 'virtual'} issued!`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to issue card');
    } finally {
      setActionBusy(null);
    }
  };

  const handleCardToggleFreeze = async (card: RainCard) => {
    const nextStatus = card.status === 'locked' ? 'active' : 'locked';
    setActionBusy(`card-${card.id}`);
    setError(null);
    try {
      const updated = await callBusinessApi('business-update-card', {
        cardId: card.id,
        status: nextStatus,
      });
      await fetchCompanyDetails(selectedCompanyId);
      if (walletCard?.id === card.id) {
        setWalletCard({ ...walletCard, status: updated?.status || nextStatus });
      }
      showToast(nextStatus === 'locked' ? 'Card locked.' : 'Card unlocked!');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update card status');
    } finally {
      setActionBusy(null);
    }
  };

  const handleCardSetLimit = async (card: RainCard, newLimitUsd: number) => {
    const nextCents = Math.max(1000, Math.round(newLimitUsd * 100));
    setActionBusy(`card-${card.id}`);
    setError(null);
    try {
      const updated = await callBusinessApi('business-update-card', {
        cardId: card.id,
        limitAmount: nextCents,
      });
      await fetchCompanyDetails(selectedCompanyId);
      if (walletCard?.id === card.id) {
        setWalletCard({ ...walletCard, limit: updated?.limit || { amount: nextCents } });
      }
      setCardSettingsModalOpen(false);
      showToast(`Card •••• ${card.last4} limit updated to $${(nextCents / 100).toFixed(2)}!`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update card limit');
    } finally {
      setActionBusy(null);
    }
  };

  const handleFetchCardSecrets = async (cardId: string) => {
    setFetchingSecrets(true);
    try {
      const data = await callBusinessApi('business-get-card-secrets', { cardId });
      if (data?.pan || data?.cvc) {
        setCardSecretsById((prev) => ({
          ...prev,
          [cardId]: { pan: data.pan || '', cvc: data.cvc || '' },
        }));
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Unable to decrypt card details');
    } finally {
      setFetchingSecrets(false);
    }
  };

  const selectCardIndex = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(cards.length - 1, nextIdx));
    if (clamped === activeCardIndex) return;
    if (cardFadeTimerRef.current) window.clearTimeout(cardFadeTimerRef.current);
    setCardDetailsVisible(false);
    cardFadeTimerRef.current = window.setTimeout(() => {
      setActiveCardIndex(clamped);
      const container = cardCarouselRef.current;
      if (container && container.children[clamped]) {
        (container.children[clamped] as HTMLElement).scrollIntoView({
          behavior: 'smooth',
          inline: 'center',
          block: 'nearest',
        });
      }
      requestAnimationFrame(() => setCardDetailsVisible(true));
    }, 110);
  };

  // Saldo isolado exclusivo desta conta PJ (nunca exibe o colateral global da plataforma)
  const companyBalanceUsd = Number(company?.companyBalance?.availableUsd ?? 0);

  const allRoutes = company?.paymentRoutes || [];
  const onrampRoute =
    allRoutes.find((r) => String(r.source?.currency || '').toLowerCase() === 'usd') || allRoutes[0];
  const offrampRoutes = allRoutes.filter(
    (r) => String(r.destination?.currency || '').toLowerCase() === 'usd'
  );
  const vaAddress = onrampRoute?.depositAddress || company?.depositAddresses?.[0];
  const users = company?.users || [];
  const cards = company?.cards || [];
  const activeCard = cards[activeCardIndex] || cards[0] || null;
  const rainTransactions = company?.transactions || [];
  const ledgerAsTxs: RainTransaction[] = (company?.ledgerEntries || []).map((le) => {
    const isPositive = Number(le.amountUsd || 0) >= 0;
    const absStr = Math.abs(Number(le.amountUsd || 0)).toFixed(2);
    return {
      id: `ledger-${le.id}`,
      type: isPositive ? 'transfer' : 'ledger_out',
      transfer: {
        source: { amount: absStr, currency: 'usd', rail: le.type },
        status: le.note || (isPositive ? 'Credited' : 'Debited'),
        createdAt: le.timestamp,
      },
      createdAt: le.timestamp,
    };
  });
  const transactions = useMemo(
    () =>
      [...ledgerAsTxs, ...rainTransactions].sort((a, b) => {
        const ta = new Date(a.transfer?.createdAt || a.collateral?.postedAt || a.createdAt || 0).getTime();
        const tb = new Date(b.transfer?.createdAt || b.collateral?.postedAt || b.createdAt || 0).getTime();
        return tb - ta;
      }),
    [ledgerAsTxs, rainTransactions]
  );

  const companyDisplayName =
    company?.name ||
    allSelectableCompanies.find((c) => c.id === selectedCompanyId)?.name ||
    'KorePay Business';

  const companyInitials =
    companyDisplayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || 'KP';

  const companyBillingAddress = company?.address
    ? [
        company.address.line1,
        company.address.line2,
        `${company.address.city || ''}${company.address.region ? `, ${company.address.region}` : ''} ${company.address.postalCode || ''}`.trim(),
        company.address.countryCode,
      ]
        .filter(Boolean)
        .join(' · ')
    : 'Av. Paulista, 1374 · São Paulo, SP 01310-100 · BR';

  const getHolderName = (userId?: string) => {
    const found = users.find((u) => u.id === userId);
    if (!found) return 'Authorized User';
    return `${found.firstName || ''} ${found.lastName || ''}`.trim() || found.email || 'Authorized User';
  };

  const filteredTxs = useMemo(() => {
    return transactions.filter((tx) => {
      if (txFilter === 'all') return true;
      if (txFilter === 'in') return (tx.type === 'transfer') || (tx.collateral?.amount ?? 0) > 0;
      if (txFilter === 'out') return tx.type === 'spend' || tx.type === 'ledger_out' || (tx.collateral?.amount ?? 0) < 0;
      if (txFilter.startsWith('card:')) {
        const last4 = txFilter.slice(5);
        const card = cards.find((c) => c.last4 === last4);
        return Boolean(card && tx.spend?.cardId === card.id);
      }
      return true;
    });
  }, [transactions, txFilter, cards]);

  const activeCardTxs = useMemo(() => {
    if (!activeCard) return [];
    return transactions.filter((tx) => tx.spend?.cardId === activeCard.id);
  }, [transactions, activeCard?.id]);

  const tabTitles: Record<Tab, string> = {
    home: '',
    receive: 'Receive',
    send: 'Send & Withdraw',
    card: 'Corporate Cards',
    team: 'People',
    account: 'My Company',
  };

  const renderTxRow = (tx: RainTransaction) => {
    const isIn = tx.type === 'transfer' || (tx.collateral?.amount ?? 0) > 0;
    const title =
      tx.spend?.merchantName ||
      (tx.type === 'transfer'
        ? (tx.transfer?.status || 'ACH / Wire Transfer')
        : tx.type === 'ledger_out'
          ? (tx.transfer?.status || 'Business Outflow')
          : tx.type || 'Transaction');
    const rawAmt =
      tx.transfer?.source?.amount ||
      (tx.spend?.amount !== undefined ? (tx.spend.amount / 100).toFixed(2) : undefined) ||
      (tx.collateral?.amount !== undefined ? Math.abs(tx.collateral.amount).toFixed(2) : '0.00');
    const status = tx.id.startsWith('ledger-')
      ? 'Business Account'
      : (tx.transfer?.status || tx.spend?.status || 'posted');
    const dateStr = tx.transfer?.createdAt || tx.collateral?.postedAt || tx.createdAt;
    const timeLabel = dateStr
      ? new Date(dateStr).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
      : '';

    return (
      <div
        key={tx.id}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 14px',
          borderRadius: 16,
          background: '#171717',
          border: '1px solid #242424',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: '50%',
              background: '#242424',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {isIn ? <ArrowDownLeft size={16} color="#22C55E" /> : <ArrowUpRight size={16} color="#FAFAFA" />}
          </div>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 13.5,
                fontWeight: 600,
                color: '#FAFAFA',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {title}
            </div>
            <div style={{ fontSize: 11.5, color: '#71717A', marginTop: 2 }}>
              {status} {timeLabel ? `· ${timeLabel}` : ''}
            </div>
          </div>
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <div
            style={{
              fontSize: 14,
              fontWeight: 600,
              color: isIn ? '#22C55E' : '#FAFAFA',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {isIn ? `+$${rawAmt}` : `-$${rawAmt}`}
          </div>
          <div style={{ fontSize: 11, color: '#71717A', marginTop: 2 }}>USD</div>
        </div>
      </div>
    );
  };

  const openKybFlow = () => {
    setOnboardingError(null);
    setIsOnboardingOpen(true);
  };

  const guardCompanyAction = (nextTab: Tab) => {
    if (!selectedCompanyId) {
      openKybFlow();
      return;
    }
    setTab(nextTab);
  };

  // Gate 1: Require Privy login before anything (placed after all hooks)
  if (ready && !authenticated) {
    return <BusinessPrivyLoginScreen />;
  }

  const isBootstrapping = !ready || loadingInit;
  const needsCompanyOnboarding = !isBootstrapping && !selectedCompanyId;

  return (
    <div className="kast-backdrop">
      <div className="kast-phone-frame" style={{ background: '#090909' }}>
        <div className="kast-dynamic-island" style={{ zIndex: 10 }} />

        {(tab === 'home' || needsCompanyOnboarding) && <div className="kp-home-ambient-glow" aria-hidden="true" />}

        {isBootstrapping ? (
          <div
            className="kast-screen"
            style={{
              zIndex: 2,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 14,
              textAlign: 'center',
            }}
          >
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 14,
                background: 'rgba(255, 107, 43, 0.14)',
                border: '1px solid rgba(255, 107, 43, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: EMBER,
              }}
            >
              <Loader2 size={22} className="spin" />
            </div>
            <div style={{ fontSize: 14, fontWeight: 600, color: '#FAFAFA' }}>
              Checking your Business Account...
            </div>
            <div style={{ fontSize: 12, color: '#71717A' }}>
              Verifying companies linked to your KorePay account
            </div>
          </div>
        ) : needsCompanyOnboarding ? (
          <div
            className="kast-screen tab-slide-fade hide-scrollbar"
            style={{
              zIndex: 2,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 18,
              paddingBottom: 28,
            }}
          >
            {/* Top Bar */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                paddingTop: 6,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 11,
                    background: 'rgba(255, 107, 43, 0.16)',
                    border: '1px solid rgba(255, 107, 43, 0.36)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: EMBER,
                    flexShrink: 0,
                  }}
                >
                  <Building2 size={17} />
                </div>
                <span style={{ fontSize: 14.5, fontWeight: 700, color: '#FAFAFA', letterSpacing: '-0.01em' }}>
                  KorePay Business
                </span>
              </div>

              <button
                type="button"
                onClick={() => logout()}
                style={{
                  padding: '6px 11px',
                  borderRadius: 999,
                  background: '#171717',
                  border: '1px solid #2A2A2A',
                  color: '#A1A1AA',
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <LogOut size={12} /> Sign out
              </button>
            </div>

            {/* Middle Content: Connected Badge + Hero + 3-Row Info Surface */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div
                style={{
                  alignSelf: 'flex-start',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '5px 11px',
                  borderRadius: 999,
                  background: '#141518',
                  border: '1px solid #26282D',
                  fontSize: 11.5,
                  color: '#D4D4D8',
                  maxWidth: '100%',
                }}
              >
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background: '#22C55E',
                    flexShrink: 0,
                  }}
                />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  Connected account: <strong style={{ color: '#FAFAFA' }}>{userEmail || 'KorePay Personal'}</strong>
                </span>
              </div>

              <div>
                <h1
                  style={{
                    margin: 0,
                    fontSize: 23,
                    fontWeight: 700,
                    color: '#FAFAFA',
                    letterSpacing: '-0.02em',
                    lineHeight: 1.2,
                  }}
                >
                  Open your Global Business Account
                </h1>
                <p
                  style={{
                    margin: '8px 0 0',
                    fontSize: 13,
                    color: '#9CA3AF',
                    lineHeight: 1.5,
                  }}
                >
                  Your KorePay account is already signed in. Complete business onboarding (KYB) to create and link
                  your company with a dedicated balance, TRON wallet, and cards separated from your personal account.
                </p>
              </div>

              {/* Compact 3-Row Info Surface (zero cards-inside-cards) */}
              <div
                style={{
                  background: '#141518',
                  border: '1px solid #242428',
                  borderRadius: 16,
                  overflow: 'hidden',
                }}
              >
                {[
                  {
                    icon: <Landmark size={16} color={EMBER} />,
                    title: 'TRON (TRC-20) & USD Receiving',
                    desc: 'Dedicated company USDT wallet and US Virtual Account (ACH & Wire).',
                  },
                  {
                    icon: <CreditCard size={16} color={EMBER} />,
                    title: 'Corporate Visa Cards',
                    desc: 'Issue virtual cards for founders and employees with individual limits.',
                  },
                  {
                    icon: <Users size={16} color={EMBER} />,
                    title: 'People Management',
                    desc: 'Authorized Users and corporate statements fully isolated from personal funds.',
                  },
                ].map((item, idx) => (
                  <div
                    key={item.title}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 12,
                      padding: '13px 15px',
                      borderBottom: idx < 2 ? '1px solid #202126' : 'none',
                    }}
                  >
                    <div
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 9,
                        background: 'rgba(255, 107, 43, 0.12)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        marginTop: 1,
                      }}
                    >
                      {item.icon}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: '#FAFAFA' }}>{item.title}</div>
                      <div style={{ fontSize: 11.5, color: '#8C929C', marginTop: 2, lineHeight: 1.4 }}>
                        {item.desc}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {error && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: 'rgba(239, 68, 68, 0.12)',
                    border: '1px solid rgba(239, 68, 68, 0.3)',
                    color: '#FCA5A5',
                    fontSize: 12,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <span>{error}</span>
                  <button
                    type="button"
                    onClick={() => loadAll()}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#FAFAFA',
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                      textDecoration: 'underline',
                      flexShrink: 0,
                    }}
                  >
                    Try again
                  </button>
                </div>
              )}
            </div>

            {/* Bottom CTAs */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                type="button"
                onClick={openKybFlow}
                style={{
                  width: '100%',
                  height: 48,
                  borderRadius: 14,
                  background: EMBER,
                  border: 'none',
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
                <Sparkles size={16} /> Start Business Onboarding (KYB)
              </button>

              {isAdmin && sandboxCompanies.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsCompanySheetOpen(true)}
                  style={{
                    width: '100%',
                    height: 40,
                    borderRadius: 12,
                    background: '#171717',
                    border: '1px solid #2A2A2A',
                    color: '#E4E4E7',
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Link existing sandbox company ({sandboxCompanies.length})
                </button>
              )}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 16,
                  paddingTop: 2,
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    window.location.href = '/';
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#8C929C',
                    fontSize: 12,
                    cursor: 'pointer',
                    textDecoration: 'underline',
                    textUnderlineOffset: 3,
                  }}
                >
                  Back to Personal Account
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      window.location.href = '/admin/business/accounts';
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#FF9E75',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      textDecoration: 'underline',
                      textUnderlineOffset: 3,
                    }}
                  >
                    Business Admin
                  </button>
                )}
              </div>

              <RainShortDisclosure includeStablecoinNote />
            </div>
          </div>
        ) : (
          <>
            <div
              className="kast-screen tab-slide-fade"
              style={{ zIndex: 2, display: 'flex', flexDirection: 'column' }}
            >
          {/* ── Header: Non-Home vs Home (mirrors Dashboard.tsx) ── */}
          {tab !== 'home' ? (
            <div
              className="kast-header"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 22,
                flexShrink: 0,
                zIndex: 10,
              }}
            >
              <button
                type="button"
                onClick={() => setTab('home')}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: '50%',
                  background: '#171717',
                  border: '1px solid #2A2A2A',
                  color: '#FAFAFA',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <ChevronLeft size={18} />
              </button>

              <div
                style={{
                  fontSize: 17,
                  fontWeight: 600,
                  color: '#FAFAFA',
                  letterSpacing: '-0.01em',
                  textAlign: 'center',
                  flex: 1,
                }}
              >
                {tabTitles[tab]}
              </div>

              {tab === 'card' ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                  {activeCard && (
                    <button
                      type="button"
                      onClick={() => {
                        setCardLimitDraft(String(Math.round(Number(activeCard.limit?.amount || 50000) / 100)));
                        setCardLimitStep(0);
                        setError(null);
                        setCardSettingsModalOpen(true);
                      }}
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: '50%',
                        background: '#171717',
                        border: '1px solid #2A2A2A',
                        color: '#A1A1AA',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                      title="Card Settings"
                    >
                      <Settings size={15} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openIssueCardModal()}
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: '50%',
                      background: 'rgba(255, 107, 43, 0.16)',
                      border: '1px solid rgba(255, 107, 43, 0.45)',
                      color: '#FF8A55',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    title="New corporate card"
                  >
                    <Plus size={16} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => loadAll(selectedCompanyId)}
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: '50%',
                    background: '#171717',
                    border: '1px solid #2A2A2A',
                    color: '#A1A1AA',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                  title="Refresh Sandbox"
                >
                  <RefreshCw size={14} />
                </button>
              )}
            </div>
          ) : (
            <div
              className="kast-header"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 24,
                zIndex: 10,
              }}
            >
              <div
                onClick={() => setIsCompanySheetOpen(true)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  minWidth: 0,
                  flex: 1,
                  marginRight: 8,
                  cursor: 'pointer',
                }}
                title="Switch or create company"
              >
                <div style={{ position: 'relative', flexShrink: 0 }}>
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: '50%',
                      background: '#171717',
                      border: '1px solid #2A2A2A',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 13,
                      fontWeight: 700,
                      color: '#FAFAFA',
                    }}
                  >
                    {companyInitials}
                  </div>
                  <div
                    style={{
                      position: 'absolute',
                      bottom: 0,
                      right: 0,
                      width: 9,
                      height: 9,
                      borderRadius: '50%',
                      background: '#22C55E',
                      border: '2px solid #090909',
                    }}
                  />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
                  <span
                    style={{
                      fontSize: 14.5,
                      fontWeight: 600,
                      color: '#FAFAFA',
                      letterSpacing: '-0.01em',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {loadingInit ? 'Loading...' : companyDisplayName}
                  </span>
                  <span
                    style={{
                      fontSize: 11.5,
                      color: '#8C929C',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                      marginTop: 1,
                    }}
                  >
                    {selectedCompanyId ? 'My company' : 'Activate company'} <ChevronDown size={12} />
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    background: '#171717',
                    border: '1px solid #2A2A2A',
                    borderRadius: '999px',
                    padding: '2px',
                    height: 30,
                    boxSizing: 'border-box',
                  }}
                >
                  {(['USD', 'BRL'] as const).map((cur) => {
                    const active = displayCurrency === cur;
                    return (
                      <button
                        key={cur}
                        type="button"
                        onClick={() => setDisplayCurrency(cur)}
                        style={{
                          border: 'none',
                          borderRadius: '999px',
                          padding: '3px 8px',
                          fontSize: 10.5,
                          fontWeight: 700,
                          letterSpacing: '0.03em',
                          cursor: 'pointer',
                          background: active ? EMBER : 'transparent',
                          color: active ? '#ffffff' : '#8c929c',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        {cur}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => setTab('account')}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    background: '#171717',
                    border: '1px solid #2A2A2A',
                    color: '#FAFAFA',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  aria-label="Settings"
                >
                  <Settings size={15} />
                </button>
              </div>
            </div>
          )}

          {/* Toast & Error */}
          {toast && (
            <div
              style={{
                padding: '10px 14px',
                marginBottom: 14,
                background: 'rgba(34, 197, 94, 0.12)',
                border: '1px solid rgba(34, 197, 94, 0.28)',
                borderRadius: 14,
                color: '#4ADE80',
                fontSize: 12.5,
                fontWeight: 500,
              }}
            >
              {toast}
            </div>
          )}
          {error && (
            <div
              style={{
                padding: '10px 14px',
                marginBottom: 14,
                background: 'rgba(239, 68, 68, 0.12)',
                border: '1px solid rgba(239, 68, 68, 0.28)',
                borderRadius: 14,
                color: '#FCA5A5',
                fontSize: 12.5,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <AlertCircle size={14} /> {error}
              </span>
              <button
                type="button"
                onClick={() => setError(null)}
                style={{ background: 'none', border: 'none', color: '#FCA5A5', cursor: 'pointer' }}
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* ══════════════════════════ HOME ══════════════════════════ */}
          {tab === 'home' && (
            <div
              style={{ display: 'flex', flexDirection: 'column', flex: 1, paddingBottom: 100 }}
              className="hide-scrollbar"
            >
              {/* Centered Balance with generous PF breathing room */}
              <div style={{ textAlign: 'center', paddingTop: 20, marginBottom: 24, zIndex: 5 }}>
                <div style={{ fontSize: 13, color: '#71717A', marginBottom: 8, fontWeight: 400 }}>
                  Available Balance · {displayCurrency}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  {hideBalance ? (
                    <span style={{ fontSize: 36, fontWeight: 600, letterSpacing: 4, color: '#71717A' }}>
                      ••••••
                    </span>
                  ) : loadingInit ? (
                    <span style={{ fontSize: 36, fontWeight: 600, color: '#71717A' }}>···</span>
                  ) : (
                    <AnimatedBalance
                      value={displayCurrency === 'BRL' ? companyBalanceUsd * usdBrlRate : companyBalanceUsd}
                      currency={displayCurrency}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setHideBalance(!hideBalance)}
                    style={{ background: 'none', border: 'none', color: '#71717A', cursor: 'pointer', padding: 4 }}
                  >
                    {hideBalance ? <Eye size={16} /> : <EyeOff size={16} />}
                  </button>
                </div>

                {!hideBalance && !loadingInit && (
                  <div style={{ fontSize: 11.5, color: '#71717A', marginTop: 6 }}>
                    {displayCurrency === 'BRL'
                      ? `≈ $${companyBalanceUsd.toFixed(2)} USD · 1 USD = R$ ${usdBrlRate.toFixed(2)}`
                      : `≈ R$ ${(companyBalanceUsd * usdBrlRate).toFixed(2)} BRL · Business Account Balance`}
                  </div>
                )}
              </div>

              {!loadingInit && !selectedCompanyId && (
                <div
                  style={{
                    background: '#171717',
                    border: '1px solid rgba(255, 107, 43, 0.35)',
                    borderRadius: '18px',
                    padding: '16px 18px',
                    marginBottom: '22px',
                    position: 'relative',
                    zIndex: 5,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                      <div
                        style={{
                          width: '40px',
                          height: '40px',
                          borderRadius: '12px',
                          background: '#242424',
                          border: '1px solid #363636',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#FF6B2B',
                          flexShrink: 0,
                        }}
                      >
                        <ShieldCheck size={20} />
                      </div>
                      <div style={{ textAlign: 'left', minWidth: 0 }}>
                        <div style={{ fontSize: '12px', fontWeight: 500, color: '#FF6B2B' }}>
                          Business Account · KYB
                        </div>
                        <div style={{ fontSize: '15px', fontWeight: 600, color: '#FAFAFA', letterSpacing: '-0.01em', marginTop: '1px' }}>
                          Activate your Business Account
                        </div>
                        <div style={{ fontSize: '12.5px', color: '#A1A1AA', marginTop: '2px', lineHeight: 1.4 }}>
                          Complete corporate onboarding to unlock USD Virtual Accounts, withdrawals, and cards.
                        </div>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={openKybFlow}
                    style={{
                      width: '100%',
                      marginTop: 14,
                      padding: '12px 16px',
                      borderRadius: 12,
                      background: EMBER,
                      border: 'none',
                      color: '#FFFFFF',
                      fontSize: '13.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 7,
                    }}
                  >
                    <Sparkles size={15} /> Activate Business Account
                  </button>

                  {isAdmin && sandboxCompanies.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setIsCompanySheetOpen(true)}
                      style={{
                        width: '100%',
                        marginTop: 8,
                        background: 'transparent',
                        border: 'none',
                        color: '#8C929C',
                        fontSize: '11.5px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        textDecoration: 'underline',
                        padding: '4px 0 0',
                      }}
                    >
                      Or select an existing Sandbox company ({sandboxCompanies.length})
                    </button>
                  )}
                </div>
              )}

              {/* 3 Circular Action Buttons: Receive, Send, Card */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: 12,
                  marginBottom: 24,
                  zIndex: 5,
                  padding: '0 8px',
                }}
              >
                <div className="quick-action-col" onClick={() => guardCompanyAction('receive')}>
                  <div className="quick-action-circle-btn">
                    <ArrowDownLeft size={20} color="#ffffff" />
                  </div>
                  <span className="quick-action-label">Receive</span>
                </div>

                <div className="quick-action-col" onClick={() => guardCompanyAction('send')}>
                  <div className="quick-action-circle-btn">
                    <ArrowUpRight size={20} color="#ffffff" />
                  </div>
                  <span className="quick-action-label">Send</span>
                </div>

                <div className="quick-action-col" onClick={() => guardCompanyAction('card')}>
                  <div className="quick-action-circle-btn">
                    <CreditCard size={20} color="#ffffff" />
                  </div>
                  <span className="quick-action-label">Card</span>
                </div>
              </div>

              {/* Dual Split Cards: Cartão Visa PJ | Equipe PJ */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 10,
                  marginBottom: selectedCompanyId ? 12 : 20,
                  zIndex: 5,
                }}
              >
                <button
                  type="button"
                  onClick={() => guardCompanyAction('card')}
                  style={{
                    background: '#171717',
                    border: '1px solid #2A2A2A',
                    borderRadius: 18,
                    padding: '14px',
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    minHeight: 98,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', marginBottom: 10 }}>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        fillRule="evenodd"
                        clipRule="evenodd"
                        d="M3.5 5C2.12 5 1 6.12 1 7.5V16.5C1 17.88 2.12 19 3.5 19H20.5C21.88 19 23 17.88 23 16.5V7.5C23 6.12 21.88 5 20.5 5H3.5ZM1 9.2H23V11.5H1V9.2ZM4.5 14.4H9.2V16H4.5V14.4Z"
                        fill="#FF6B2B"
                      />
                    </svg>
                    <ChevronRight size={15} color="#52525B" />
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#FAFAFA', letterSpacing: '-0.01em' }}>
                      Corporate Visa Card
                    </div>
                    <div style={{ fontSize: 12, color: '#8C929C', marginTop: 2 }}>
                      {cards.length > 0 ? `${cards.length} active card${cards.length > 1 ? 's' : ''}` : 'Issue card'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => guardCompanyAction('team')}
                  style={{
                    background: '#171717',
                    border: '1px solid #2A2A2A',
                    borderRadius: 18,
                    padding: '14px',
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    minHeight: 98,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', marginBottom: 10 }}>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <circle cx="8.5" cy="8.5" r="3.2" fill="#FF6B2B" />
                      <path d="M2.5 19C2.5 15.6 5.1 13.5 8.5 13.5C11.9 13.5 14.5 15.6 14.5 19V20H2.5V19Z" fill="#FF6B2B" />
                      <circle cx="15.8" cy="10" r="2.3" fill="#FF6B2B" opacity="0.85" />
                      <path d="M13.8 19.5C14 17 15.5 15.3 18 15.3C19.5 15.3 20.8 16.2 21.3 17.8V19.5H13.8Z" fill="#FF6B2B" opacity="0.85" />
                      <path d="M19 4.5V9.5M16.5 7H21.5" stroke="#FF6B2B" strokeWidth="2.1" strokeLinecap="round" />
                    </svg>
                    <span style={{ fontSize: 13, fontWeight: 700, color: EMBER, fontVariantNumeric: 'tabular-nums' }}>
                      {users.length}/10
                    </span>
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#FAFAFA', letterSpacing: '-0.01em' }}>
                      People
                    </div>
                    <div style={{ fontSize: 12, color: '#8C929C', marginTop: 2 }}>
                      Authorized Users
                    </div>
                  </div>
                </button>
              </div>

              {selectedCompanyId && (
                <div
                  style={{
                    background: '#171717',
                    border: '1px solid #2A2A2A',
                    borderRadius: 18,
                    padding: '14px 16px',
                    marginBottom: 20,
                    zIndex: 5,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
                    <div
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 12,
                        background: '#242424',
                        border: '1px solid #363636',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Building2 size={18} color={EMBER} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: '#FAFAFA' }}>
                        Business Onboarding (KYB)
                      </div>
                      <div style={{ fontSize: 11.5, color: '#8C929C', marginTop: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        Open or activate another corporate entity
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={openKybFlow}
                    style={{
                      padding: '8px 16px',
                      borderRadius: '999px',
                      background: EMBER,
                      border: 'none',
                      color: '#FFFFFF',
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    Start
                  </button>
                </div>
              )}

              {/* Transaction History Panel */}
              <div className="transactions-panel">
                <div className="transactions-header-row" style={{ marginBottom: 10 }}>
                  <span className="transactions-title">Transaction History</span>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: '#8c929c' }}>
                    {filteredTxs.length > 0 ? `${filteredTxs.length} record${filteredTxs.length > 1 ? 's' : ''}` : ''}
                  </span>
                </div>

                {/* Filter Pills: All · Outgoing · Incoming · Visa cards */}
                <div
                  style={{
                    display: 'flex',
                    gap: 8,
                    marginBottom: 18,
                    overflowX: 'auto',
                    paddingBottom: 4,
                    alignItems: 'center',
                  }}
                  className="hide-scrollbar"
                >
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'out', label: 'Outgoing' },
                    { id: 'in', label: 'Incoming' },
                  ].map((f) => {
                    const active = txFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setTxFilter(f.id)}
                        style={{
                          padding: '7px 14px',
                          borderRadius: '999px',
                          fontSize: '12px',
                          fontWeight: 500,
                          whiteSpace: 'nowrap',
                          cursor: 'pointer',
                          background: active ? '#242424' : 'rgba(255,255,255,0.03)',
                          color: active ? '#FAFAFA' : '#8c929c',
                          border: active ? '1px solid #3f3f46' : '1px solid rgba(255,255,255,0.06)',
                          flexShrink: 0,
                        }}
                      >
                        {f.label}
                      </button>
                    );
                  })}

                  {cards.map((c) => {
                    const last4 = c.last4 || '0000';
                    const filterId = `card:${last4}`;
                    const active = txFilter === filterId;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setTxFilter(active ? 'all' : filterId)}
                        style={{
                          padding: '6px 12px 6px 8px',
                          borderRadius: '999px',
                          fontSize: '12px',
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          background: active ? 'rgba(255, 107, 43, 0.14)' : 'rgba(255,255,255,0.03)',
                          color: active ? '#FAFAFA' : '#A1A1AA',
                          border: active ? '1px solid rgba(255, 107, 43, 0.5)' : '1px solid rgba(255,255,255,0.08)',
                          flexShrink: 0,
                        }}
                      >
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: '#ffffff',
                            borderRadius: 4,
                            padding: '2px 5px',
                            height: 16,
                          }}
                        >
                          <img src="/visa-logo.png" alt="Visa" style={{ height: 9, width: 'auto', display: 'block' }} />
                        </span>
                        <span style={{ fontFamily: 'monospace', letterSpacing: '0.03em' }}>•••• {last4}</span>
                      </button>
                    );
                  })}
                </div>

                {loadingCompany ? (
                  <div style={{ padding: '24px 0', textAlign: 'center', fontSize: 13, color: '#71717A' }}>
                    Loading transactions for {companyDisplayName}...
                  </div>
                ) : filteredTxs.length === 0 ? (
                  <div
                    style={{
                      padding: '20px 16px',
                      borderRadius: 16,
                      background: '#171717',
                      border: '1px solid #242424',
                      textAlign: 'center',
                    }}
                  >
                    <p style={{ fontSize: 13, color: '#A1A1AA', margin: '0 0 10px' }}>
                      No transactions found for {companyDisplayName}.
                    </p>
                    <button
                      type="button"
                      onClick={() => setTab('receive')}
                      style={{
                        background: 'rgba(255, 107, 43, 0.14)',
                        border: '1px solid rgba(255, 107, 43, 0.35)',
                        borderRadius: '999px',
                        padding: '7px 14px',
                        color: '#FF9E75',
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Receive USDT or USD
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {filteredTxs.map(renderTxRow)}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ══════════════════════════ RECEIVE (TRON TRC-20 & USD VIRTUAL ACCOUNT) ══════════════════════════ */}
          {tab === 'receive' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingBottom: 100 }} className="hide-scrollbar">
              {!selectedCompanyId ? (
                <div
                  style={{
                    background: '#171717',
                    border: '1px solid #2A2A2A',
                    borderRadius: 18,
                    padding: '24px 18px',
                    textAlign: 'center',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <Wallet size={28} color={EMBER} />
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#FAFAFA' }}>
                    Activate or select a business company
                  </div>
                  <p style={{ fontSize: 12.5, color: '#8C929C', margin: '0 0 6px', lineHeight: 1.5 }}>
                    Each business company receives its own TRON (TRC-20) wallet and USD Virtual Account (ACH &amp; Wire) once activated.
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsOnboardingOpen(true)}
                    style={{
                      padding: '12px 18px',
                      borderRadius: 12,
                      background: EMBER,
                      border: 'none',
                      color: '#FFFFFF',
                      fontSize: 13.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                    }}
                  >
                    <Sparkles size={15} /> Activate Business Account
                  </button>
                </div>
              ) : (
                <>
                  {/* Method Switcher: USDT TRON vs USD Account (ACH / Wire) */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: 6,
                      background: '#141416',
                      border: '1px solid #262629',
                      borderRadius: 14,
                      padding: 4,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setReceiveMethod('tron')}
                      style={{
                        padding: '10px 8px',
                        borderRadius: 10,
                        border: 'none',
                        background: receiveMethod === 'tron' ? EMBER : 'transparent',
                        color: receiveMethod === 'tron' ? '#FFFFFF' : '#8C929C',
                        fontSize: 12.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      USDT (TRON TRC-20)
                    </button>
                    <button
                      type="button"
                      onClick={() => setReceiveMethod('va')}
                      style={{
                        padding: '10px 8px',
                        borderRadius: 10,
                        border: 'none',
                        background: receiveMethod === 'va' ? EMBER : 'transparent',
                        color: receiveMethod === 'va' ? '#FFFFFF' : '#8C929C',
                        fontSize: 12.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      USD Account (ACH / Wire)
                    </button>
                  </div>

                  {receiveMethod === 'tron' ? (
                    <div
                      style={{
                        background: '#171717',
                        border: '1px solid #2A2A2A',
                        borderRadius: 18,
                        padding: 18,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 14,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 13.5, fontWeight: 700, color: '#FAFAFA' }}>
                          USDT · TRON Network (TRC-20)
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            padding: '3px 9px',
                            borderRadius: 999,
                            background: 'rgba(34, 197, 94, 0.14)',
                            color: '#4ADE80',
                          }}
                        >
                          Active
                        </span>
                      </div>

                      {company?.tronDepositAddress ? (
                        <>
                          <div style={{ display: 'flex', justifyContent: 'center', padding: '4px 0' }}>
                            <div
                              style={{
                                background: '#FFFFFF',
                                borderRadius: 16,
                                padding: 12,
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <img
                                src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&margin=6&data=${encodeURIComponent(company.tronDepositAddress)}`}
                                alt="TRON TRC-20 QR Code"
                                width={180}
                                height={180}
                                style={{ display: 'block', borderRadius: 6 }}
                              />
                            </div>
                          </div>

                          <div
                            style={{
                              background: '#0E0E10',
                              border: '1px solid #242424',
                              borderRadius: 14,
                              padding: '12px 14px',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 8,
                            }}
                          >
                            <div style={{ fontSize: 11, color: '#71717A' }}>
                              TRON deposit address ({companyDisplayName})
                            </div>
                            <div
                              style={{
                                fontSize: 12.5,
                                fontFamily: 'var(--font-mono)',
                                color: '#FAFAFA',
                                wordBreak: 'break-all',
                                lineHeight: 1.45,
                              }}
                            >
                              {company.tronDepositAddress}
                            </div>
                            <button
                              type="button"
                              onClick={() => copyText('tron-addr', company.tronDepositAddress)}
                              style={{
                                alignSelf: 'flex-start',
                                padding: '7px 12px',
                                borderRadius: 9,
                                background: '#242424',
                                border: 'none',
                                color: copiedKey === 'tron-addr' ? '#4ADE80' : '#FAFAFA',
                                fontSize: 11.5,
                                fontWeight: 600,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                              }}
                            >
                              {copiedKey === 'tron-addr' ? <Check size={13} /> : <Copy size={13} />}
                              {copiedKey === 'tron-addr' ? 'Copied' : 'Copy Address'}
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={handleCheckTronDeposit}
                            disabled={checkingTron}
                            style={{
                              width: '100%',
                              padding: '14px',
                              borderRadius: 14,
                              background: EMBER,
                              border: 'none',
                              color: '#FFFFFF',
                              fontSize: 14,
                              fontWeight: 700,
                              cursor: checkingTron ? 'wait' : 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 8,
                            }}
                          >
                            {checkingTron ? <Loader2 size={16} className="spin" /> : <RefreshCw size={16} />}
                            {checkingTron ? 'Checking TRON network...' : 'Check TRON Deposit'}
                          </button>

                          <div
                            style={{
                              padding: '10px 12px',
                              borderRadius: 12,
                              background: 'rgba(255,255,255,0.03)',
                              border: '1px solid #242424',
                              fontSize: 11.5,
                              color: '#8C929C',
                              lineHeight: 1.45,
                            }}
                          >
                            Send only USDT on the TRON network (TRC-20). Any credited balance belongs exclusively to this business account.
                          </div>
                        </>
                      ) : (
                        <div style={{ padding: '24px 12px', textAlign: 'center', fontSize: 12.5, color: '#8C929C' }}>
                          Loading company TRON address...
                        </div>
                      )}
                    </div>
                  ) : !vaAddress ? (
                    <div
                      style={{
                        background: '#171717',
                        border: '1px solid #2A2A2A',
                        borderRadius: 18,
                        padding: '24px 18px',
                        textAlign: 'center',
                      }}
                    >
                      <Landmark size={28} color={EMBER} style={{ marginBottom: 10 }} />
                      <div style={{ fontSize: 15, fontWeight: 700, color: '#FAFAFA', marginBottom: 6 }}>
                        USD Virtual Account not activated
                      </div>
                      <p style={{ fontSize: 12.5, color: '#8C929C', margin: '0 0 18px', lineHeight: 1.5 }}>
                        Generate a US Routing Number and Account Number (ACH &amp; Wire) for{' '}
                        <strong style={{ color: '#FAFAFA' }}>{companyDisplayName}</strong>.
                      </p>
                      <button
                        type="button"
                        onClick={handleCreateVA}
                        disabled={actionBusy === 'create-va' || !selectedCompanyId}
                        style={{
                          width: '100%',
                          padding: '13px',
                          borderRadius: 14,
                          background: EMBER,
                          border: 'none',
                          color: '#FFFFFF',
                          fontSize: 14,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {actionBusy === 'create-va' ? 'Generating Virtual Account...' : 'Activate USD Virtual Account'}
                      </button>
                    </div>
                  ) : (
                    <>
                      <div
                        style={{
                          background: '#171717',
                          border: '1px solid #2A2A2A',
                          borderRadius: 18,
                          padding: 16,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 10,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: 13.5, fontWeight: 700, color: '#FAFAFA' }}>
                            US Bank Details (ACH &amp; Wire)
                          </span>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 600,
                              padding: '3px 9px',
                              borderRadius: 999,
                              background: 'rgba(34, 197, 94, 0.14)',
                              color: '#4ADE80',
                            }}
                          >
                            {onrampRoute?.status || 'active'}
                          </span>
                        </div>

                        {[
                          { label: 'Beneficiary Name', value: vaAddress.beneficiaryName || companyDisplayName },
                          { label: 'Bank Name', value: vaAddress.beneficiaryBankName || 'SSB BANK' },
                          { label: 'Routing Number (ABA)', value: vaAddress.routingNumber || '—' },
                          { label: 'Account Number', value: vaAddress.accountNumber || '—' },
                          {
                            label: 'USDC Destination (Base)',
                            value: onrampRoute?.destination?.address?.address || '0x1234567890abcdef1234567890abcdef12345678',
                          },
                        ].map((row) => (
                          <div
                            key={row.label}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 10,
                              padding: '11px 12px',
                              borderRadius: 12,
                              background: '#0E0E10',
                              border: '1px solid #242424',
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 11, color: '#71717A' }}>{row.label}</div>
                              <div
                                style={{
                                  fontSize: 13,
                                  fontWeight: 600,
                                  color: '#FAFAFA',
                                  marginTop: 2,
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {row.value}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => copyText(row.label, row.value)}
                              style={{
                                padding: '6px 10px',
                                borderRadius: 9,
                                background: '#242424',
                                border: 'none',
                                color: copiedKey === row.label ? '#4ADE80' : '#FAFAFA',
                                fontSize: 11,
                                fontWeight: 600,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                flexShrink: 0,
                              }}
                            >
                              {copiedKey === row.label ? <Check size={12} /> : <Copy size={12} />}
                              {copiedKey === row.label ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        ))}
                      </div>

                      {onrampRoute?.id && (
                        <button
                          type="button"
                          onClick={() => handleSimulateVaDeposit(onrampRoute.id, '100', 'ACH Deposit ($100.00)', 'onramp')}
                          disabled={actionBusy === `sim-${onrampRoute.id}`}
                          style={{
                            width: '100%',
                            padding: '14px',
                            borderRadius: 14,
                            background: EMBER,
                            border: 'none',
                            color: '#FFFFFF',
                            fontSize: 14,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {actionBusy === `sim-${onrampRoute.id}` ? 'Simulating Deposit...' : 'Simulate ACH Deposit ($100.00)'}
                        </button>
                      )}
                    </>
                  )}

                  <RainShortDisclosure includeStablecoinNote />
                </>
              )}
            </div>
          )}

          {/* ══════════════════════════ SEND / USD WITHDRAWAL (OFFRAMP) ══════════════════════════ */}
          {tab === 'send' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingBottom: 100 }} className="hide-scrollbar">
              {/* Isolated Company Balance Summary */}
              <div
                style={{
                  background: '#171717',
                  border: '1px solid #2A2A2A',
                  borderRadius: 18,
                  padding: '16px 18px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ fontSize: 11.5, color: '#8C929C' }}>Available Balance ({companyDisplayName})</div>
                  <div style={{ fontSize: 24, fontWeight: 700, color: '#FAFAFA', marginTop: 3, fontVariantNumeric: 'tabular-nums' }}>
                    ${companyBalanceUsd.toFixed(2)} <span style={{ fontSize: 13, color: '#71717A', fontWeight: 600 }}>USD</span>
                  </div>
                </div>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    padding: '4px 10px',
                    borderRadius: 999,
                    background: 'rgba(255,107,43,0.14)',
                    color: '#FF9E75',
                  }}
                >
                  ACH / Wire Offramp
                </span>
              </div>

              {/* Existing Offramp Routes */}
              {offrampRoutes.length > 0 && (
                <div style={{ background: '#171717', border: '1px solid #2A2A2A', borderRadius: 18, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 13.5, fontWeight: 700, color: '#FAFAFA' }}>
                      Active Withdrawal Routes (USDC Base → USD)
                    </span>
                    <span style={{ fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 999, background: 'rgba(34,197,94,0.14)', color: '#4ADE80' }}>
                      {offrampRoutes.length} active
                    </span>
                  </div>
                  {offrampRoutes.map((rt) => {
                    const depAddr = rt.depositAddress?.address || rt.depositAddresses?.[0]?.address || '';
                    const destPa = paymentAccounts.find((p) => p.id === rt.destination?.address?.id);
                    return (
                      <div key={rt.id} style={{ background: '#0E0E10', border: '1px solid #242424', borderRadius: 14, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: 12.5, fontWeight: 700, color: '#FAFAFA' }}>
                            {destPa?.nickname || `${(rt.destination?.rail || 'ach').toUpperCase()} Account`}
                          </span>
                          <span style={{ fontSize: 11, color: '#8C929C' }}>
                            {String(rt.destination?.rail || 'ach').toUpperCase()}
                            {destPa?.externalFiatAccount?.accountNumber ? ` · ••••${destPa.externalFiatAccount.accountNumber.slice(-4)}` : ''}
                          </span>
                        </div>
                        {depAddr && (
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, background: '#16161A', padding: '8px 10px', borderRadius: 10 }}>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 10, color: '#71717A' }}>Send USDC (Base) to:</div>
                              <div style={{ fontSize: 11.5, fontFamily: 'monospace', color: '#E4E4E7', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {depAddr}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => copyText(`off-${rt.id}`, depAddr)}
                              style={{ padding: '5px 8px', borderRadius: 8, background: '#242424', border: 'none', color: copiedKey === `off-${rt.id}` ? '#4ADE80' : '#FAFAFA', fontSize: 11, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}
                            >
                              {copiedKey === `off-${rt.id}` ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        )}
                        <div style={{ display: 'flex', gap: 8 }}>
                          <input
                            type="number"
                            min={2}
                            value={offrampSimAmount}
                            onChange={(e) => setOfframpSimAmount(e.target.value)}
                            style={{ ...modalInputStyle, width: 96, padding: '8px 10px', fontSize: 12.5 }}
                            placeholder="50"
                          />
                          <button
                            type="button"
                            onClick={() => handleSimulateVaDeposit(rt.id, offrampSimAmount || '50', 'USD Withdrawal (ACH / Wire Offramp)', 'offramp')}
                            disabled={actionBusy === `sim-${rt.id}`}
                            style={{ flex: 1, padding: '9px 12px', borderRadius: 10, background: EMBER, border: 'none', color: '#FFFFFF', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}
                          >
                            {actionBusy === `sim-${rt.id}` ? 'Simulating...' : `Simulate Withdrawal ($${offrampSimAmount || '50'})`}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Card CTA: Register External US Bank Account + Offramp Route (Step Wizard) */}
              <div
                style={{
                  background: '#171717',
                  border: '1px solid #2A2A2A',
                  borderRadius: 18,
                  padding: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 13,
                      background: 'rgba(255, 107, 43, 0.14)',
                      border: '1px solid rgba(255, 107, 43, 0.34)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: EMBER,
                      flexShrink: 0,
                    }}
                  >
                    <Landmark size={20} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 700, color: '#FAFAFA' }}>
                      Add US Bank Account
                    </div>
                    <div style={{ fontSize: 12, color: '#8C929C', marginTop: 2, lineHeight: 1.4 }}>
                      Link an ACH or Wire bank account to withdraw USDC (Base) directly in USD.
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setOfframpStep(0);
                    setError(null);
                    setIsOfframpWizardOpen(true);
                  }}
                  style={{
                    width: '100%',
                    padding: '13px',
                    borderRadius: 13,
                    background: EMBER,
                    border: 'none',
                    color: '#FFFFFF',
                    fontSize: 13.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  <Plus size={16} /> Add Bank Account (ACH / Wire)
                </button>
              </div>

              <RainShortDisclosure includeStablecoinNote />
            </div>
          )}

          {/* ══════════════════════════ CORPORATE CARDS ══════════════════════════ */}
          {tab === 'card' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingBottom: 100 }} className="hide-scrollbar">
              {cards.length === 0 ? (
                <div
                  style={{
                    background: '#171717',
                    border: '1px solid #2A2A2A',
                    borderRadius: 20,
                    padding: '32px 20px',
                    textAlign: 'center',
                  }}
                >
                  <CreditCard size={30} color={EMBER} style={{ marginBottom: 10 }} />
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#FAFAFA', marginBottom: 6 }}>
                    No cards issued yet
                  </div>
                  <p style={{ fontSize: 12.5, color: '#8C929C', margin: '0 0 18px', lineHeight: 1.5 }}>
                    Issue virtual corporate cards for yourself or your team at <strong style={{ color: '#FAFAFA' }}>{companyDisplayName}</strong>.
                  </p>
                  <button
                    type="button"
                    onClick={() => openIssueCardModal()}
                    style={{
                      width: '100%',
                      padding: '13px 16px',
                      borderRadius: 14,
                      background: EMBER,
                      border: 'none',
                      color: '#FFFFFF',
                      fontSize: 14,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                    }}
                  >
                    <Plus size={16} /> Issue First Business Card
                  </button>
                </div>
              ) : (
                <>
                  {/* 1. Card Carousel */}
                  <div>
                    <div
                      ref={cardCarouselRef}
                      className="hide-scrollbar"
                      style={{
                        display: 'flex',
                        gap: 12,
                        overflowX: 'auto',
                        scrollSnapType: 'x mandatory',
                      }}
                    >
                      {cards.map((c, idx) => {
                        const isLocked = c.status === 'locked';
                        const l4 = c.last4 || '0000';
                        const holder = getHolderName(c.userId);
                        const exp = `${c.expirationMonth || '12'}/${String(c.expirationYear || '2030').slice(-2)}`;
                        return (
                          <div
                            key={c.id}
                            onClick={() => {
                              if (idx !== activeCardIndex) {
                                selectCardIndex(idx);
                              } else {
                                setSecretsModalOpen(true);
                                if (!cardSecretsById[c.id]) handleFetchCardSecrets(c.id);
                              }
                            }}
                            style={{
                              flex: '0 0 100%',
                              scrollSnapAlign: 'center',
                              cursor: 'pointer',
                            }}
                          >
                            <div
                              style={{
                                width: '100%',
                                aspectRatio: '1.586 / 1',
                                minHeight: '204px',
                                backgroundImage: `url('/kore-card-bg.jpg')`,
                                backgroundSize: 'cover',
                                backgroundPosition: 'center',
                                borderRadius: '20px',
                                position: 'relative',
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'space-between',
                                padding: '16px 22px 20px',
                                boxSizing: 'border-box',
                                overflow: 'hidden',
                                border: isLocked ? '1px solid rgba(239, 68, 68, 0.45)' : '1px solid rgba(255, 255, 255, 0.14)',
                                boxShadow: '0 16px 32px rgba(0, 0, 0, 0.45)',
                                filter: isLocked ? 'grayscale(0.45) brightness(0.78)' : 'none',
                                transition: 'filter 0.2s ease, border-color 0.2s ease',
                              }}
                              title="Tap to view confidential card details"
                            >
                              {/* Top Badges */}
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', minHeight: 20 }}>
                                <span
                                  style={{
                                    fontSize: '10px',
                                    fontWeight: 700,
                                    padding: '2px 8px',
                                    borderRadius: '999px',
                                    background: 'rgba(0, 0, 0, 0.42)',
                                    border: '1px solid rgba(255, 255, 255, 0.18)',
                                    color: '#FFFFFF',
                                    letterSpacing: '0.06em',
                                  }}
                                >
                                  BIZ · ${(Number(c.limit?.amount || 0) / 100).toFixed(0)} LIM
                                </span>
                                {isLocked && (
                                  <span
                                    style={{
                                      fontSize: '10px',
                                      fontWeight: 700,
                                      padding: '3px 9px',
                                      borderRadius: '999px',
                                      background: 'rgba(239, 68, 68, 0.85)',
                                      color: '#FFFFFF',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                    }}
                                  >
                                    <Lock size={10} /> Locked
                                  </span>
                                )}
                              </div>

                              <div>
                                <div
                                  style={{
                                    textAlign: 'left',
                                    fontFamily: 'var(--font-mono)',
                                    fontSize: '18px',
                                    fontWeight: 600,
                                    letterSpacing: '0.14em',
                                    color: '#FFFFFF',
                                    textShadow: '0 1px 6px rgba(0,0,0,0.45)',
                                    marginBottom: '14px',
                                  }}
                                >
                                  ••••  ••••  ••••  {l4}
                                </div>

                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', textAlign: 'left' }}>
                                  <div style={{ minWidth: 0, paddingRight: 10 }}>
                                    <div style={{ fontSize: '9px', color: 'rgba(255, 255, 255, 0.78)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>
                                      CARDHOLDER
                                    </div>
                                    <div style={{ fontSize: '12.5px', fontWeight: 600, color: '#FFFFFF', letterSpacing: '0.03em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textShadow: '0 1px 4px rgba(0,0,0,0.35)' }}>
                                      {c.configuration?.displayName || holder}
                                    </div>
                                  </div>
                                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                    <div style={{ fontSize: '9px', color: 'rgba(255, 255, 255, 0.78)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>
                                      EXPIRES
                                    </div>
                                    <div style={{ fontSize: '12px', fontWeight: 600, color: '#FFFFFF', fontFamily: 'var(--font-mono)', textShadow: '0 1px 4px rgba(0,0,0,0.35)' }}>
                                      {exp}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Quick Switcher Pills */}
                    {cards.length > 1 && (
                      <div
                        className="hide-scrollbar"
                        style={{
                          display: 'flex',
                          gap: 6,
                          overflowX: 'auto',
                          justifyContent: cards.length <= 3 ? 'center' : 'flex-start',
                          marginTop: 12,
                          paddingBottom: 2,
                        }}
                      >
                        {cards.map((c, idx) => {
                          const selected = idx === activeCardIndex;
                          const label = c.configuration?.displayName || getHolderName(c.userId).split(' ')[0] || `Card ${idx + 1}`;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => selectCardIndex(idx)}
                              style={{
                                padding: '5px 12px',
                                borderRadius: '999px',
                                border: selected ? '1px solid rgba(255, 107, 43, 0.55)' : '1px solid #2A2A2A',
                                background: selected ? 'rgba(255, 107, 43, 0.14)' : '#171717',
                                color: selected ? '#FF9E75' : '#A1A1AA',
                                fontSize: '11.5px',
                                fontWeight: 600,
                                whiteSpace: 'nowrap',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                                flexShrink: 0,
                              }}
                            >
                              <span>{label}</span>
                              <span style={{ opacity: 0.7, fontFamily: 'var(--font-mono)', fontSize: '10.5px' }}>
                                {c.last4 || '0000'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 2. Animated Fade Wrapper for 4 Circular Actions & Card Statement */}
                  {activeCard && (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 18,
                        opacity: cardDetailsVisible ? 1 : 0,
                        transform: cardDetailsVisible ? 'translateY(0)' : 'translateY(6px)',
                        transition: 'opacity 0.14s ease, transform 0.18s cubic-bezier(0.22, 1, 0.36, 1)',
                      }}
                    >
                      {/* 4 Circular Quick Actions: Details · Lock · New · Settings */}
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, width: '100%', padding: '2px 0' }}>
                        <button
                          type="button"
                          className="quick-action-col"
                          onClick={() => {
                            setSecretsModalOpen(true);
                            if (!cardSecretsById[activeCard.id]) handleFetchCardSecrets(activeCard.id);
                          }}
                          style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                        >
                          <div className="quick-action-circle-btn">
                            <Eye size={20} />
                          </div>
                          <span className="quick-action-label">Details</span>
                        </button>

                        <button
                          type="button"
                          className="quick-action-col"
                          disabled={actionBusy === `card-${activeCard.id}`}
                          onClick={() => handleCardToggleFreeze(activeCard)}
                          style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                        >
                          <div
                            className="quick-action-circle-btn"
                            style={
                              activeCard.status === 'locked'
                                ? { background: 'rgba(59, 130, 246, 0.14)', borderColor: 'rgba(59, 130, 246, 0.4)', color: '#60A5FA' }
                                : undefined
                            }
                          >
                            {activeCard.status === 'locked' ? <Unlock size={20} color="#60A5FA" /> : <Snowflake size={20} />}
                          </div>
                          <span className="quick-action-label">
                            {actionBusy === `card-${activeCard.id}` ? '...' : activeCard.status === 'locked' ? 'Unlock' : 'Lock'}
                          </span>
                        </button>

                        <button
                          type="button"
                          className="quick-action-col"
                          onClick={() => openIssueCardModal()}
                          style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                        >
                          <div
                            className="quick-action-circle-btn"
                            style={{ background: 'rgba(255, 107, 43, 0.14)', borderColor: 'rgba(255, 107, 43, 0.42)', color: '#FF8A55' }}
                          >
                            <Plus size={20} />
                          </div>
                          <span className="quick-action-label">New</span>
                        </button>

                        <button
                          type="button"
                          className="quick-action-col"
                          onClick={() => {
                            setCardLimitDraft(String(Math.round(Number(activeCard.limit?.amount || 50000) / 100)));
                            setCardLimitStep(0);
                            setError(null);
                            setCardSettingsModalOpen(true);
                          }}
                          style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                        >
                          <div className="quick-action-circle-btn">
                            <Settings size={20} />
                          </div>
                          <span className="quick-action-label">Settings</span>
                        </button>
                      </div>

                      {/* 3. Card Statement */}
                      <div className="transactions-panel">
                        <div className="transactions-header-row" style={{ marginBottom: 12 }}>
                          <span className="transactions-title">
                            Statement · •••• {activeCard.last4 || '0000'}
                          </span>
                          <span style={{ fontSize: 11.5, fontWeight: 700, color: '#8c929c' }}>
                            {activeCardTxs.length} record{activeCardTxs.length === 1 ? '' : 's'}
                          </span>
                        </div>
                        {activeCardTxs.length === 0 ? (
                          <div style={{ padding: '20px 14px', borderRadius: 16, background: '#171717', border: '1px solid #242424', textAlign: 'center', fontSize: 12.5, color: '#8C929C' }}>
                            No purchases recorded on card •••• {activeCard.last4 || '0000'} yet.
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            {activeCardTxs.map(renderTxRow)}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ══════════════════════════ PEOPLE (TEAM & COLLABORATORS) ══════════════════════════ */}
          {tab === 'team' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 100 }} className="hide-scrollbar">
              {!selectedCompanyId ? (
                <div
                  style={{
                    background: '#171717',
                    border: '1px solid #2A2A2A',
                    borderRadius: 18,
                    padding: '24px 18px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    textAlign: 'center',
                    gap: 12,
                  }}
                >
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: '50%',
                      background: 'rgba(255, 107, 43, 0.14)',
                      border: '1px solid rgba(255, 107, 43, 0.35)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: EMBER,
                    }}
                  >
                    <Users size={20} />
                  </div>
                  <div>
                    <div style={{ fontSize: 14.5, fontWeight: 700, color: '#FAFAFA' }}>
                      Activate or select a business company
                    </div>
                    <div style={{ fontSize: 12.5, color: '#8C929C', marginTop: 4, lineHeight: 1.45 }}>
                      Complete corporate onboarding to add team members and issue cards to your staff.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsOnboardingOpen(true)}
                    style={{
                      marginTop: 2,
                      padding: '11px 18px',
                      borderRadius: 12,
                      background: EMBER,
                      border: 'none',
                      color: '#FFFFFF',
                      fontSize: 13.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                    }}
                  >
                    <Sparkles size={15} /> Activate Business Account
                  </button>
                </div>
              ) : (
                <>
                  {/* Team & Cards Quick Summary */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                      gap: 10,
                    }}
                  >
                    <div
                      style={{
                        background: '#171717',
                        border: '1px solid #242424',
                        borderRadius: 14,
                        padding: '11px 14px',
                      }}
                    >
                      <div style={{ fontSize: 11, color: '#8C929C', fontWeight: 500 }}>Team Members</div>
                      <div
                        style={{
                          fontSize: 19,
                          fontWeight: 700,
                          color: '#FAFAFA',
                          marginTop: 2,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {users.length}
                      </div>
                    </div>
                    <div
                      style={{
                        background: '#171717',
                        border: '1px solid #242424',
                        borderRadius: 14,
                        padding: '11px 14px',
                      }}
                    >
                      <div style={{ fontSize: 11, color: '#8C929C', fontWeight: 500 }}>Cards Issued</div>
                      <div
                        style={{
                          fontSize: 19,
                          fontWeight: 700,
                          color: '#FAFAFA',
                          marginTop: 2,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {cards.length}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setAddUserStep(0);
                      setError(null);
                      setIsAddUserOpen(true);
                    }}
                    style={{
                      width: '100%',
                      padding: '13px 16px',
                      borderRadius: 14,
                      background: EMBER,
                      border: 'none',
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
                    <UserPlus size={16} /> Add Team Member
                  </button>

                  {lastAddedUserInvite && (
                    <div
                      style={{
                        background: 'rgba(16, 185, 129, 0.1)',
                        border: '1px solid rgba(52, 211, 153, 0.35)',
                        borderRadius: 16,
                        padding: '12px 14px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 700, color: '#A7F3D0' }}>
                            Authorized User Added: {lastAddedUserInvite.name}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#6EE7B7', opacity: 0.85, marginTop: 2 }}>
                            {lastAddedUserInvite.email} · Ready for Authorized User Agreement acceptance
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLastAddedUserInvite(null)}
                          style={{ background: 'none', border: 'none', color: '#6EE7B7', cursor: 'pointer', padding: 2 }}
                        >
                          <X size={15} />
                        </button>
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <a
                          href={lastAddedUserInvite.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            flex: 1,
                            padding: '9px 12px',
                            borderRadius: 10,
                            background: EMBER,
                            color: '#FFFFFF',
                            fontSize: 12,
                            fontWeight: 700,
                            textDecoration: 'none',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                          }}
                        >
                          <ExternalLink size={13} /> Open Authorized User Flow
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            const fullUrl =
                              typeof window !== 'undefined'
                                ? `${window.location.origin}${lastAddedUserInvite.url}`
                                : lastAddedUserInvite.url;
                            copyText('au-invite', fullUrl);
                            showToast('Authorized User invite link copied!');
                          }}
                          style={{
                            padding: '9px 12px',
                            borderRadius: 10,
                            background: '#1C1D22',
                            border: '1px solid #2D3039',
                            color: copiedKey === 'au-invite' ? '#4ADE80' : '#FAFAFA',
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                        >
                          {copiedKey === 'au-invite' ? <Check size={13} /> : <Copy size={13} />}
                          {copiedKey === 'au-invite' ? 'Copied' : 'Copy Link'}
                        </button>
                      </div>
                    </div>
                  )}

                  {users.length === 0 ? (
                    <div
                      style={{
                        background: '#171717',
                        border: '1px solid #2A2A2A',
                        borderRadius: 18,
                        padding: '26px 18px',
                        textAlign: 'center',
                        fontSize: 13,
                        color: '#8C929C',
                      }}
                    >
                      No Authorized Users added to this company yet.
                    </div>
                  ) : (
                    users.map((u) => {
                      const full = `${u.firstName || ''} ${u.lastName || ''}`.trim() || 'Authorized User';
                      const initials =
                        `${(u.firstName || '')[0] || ''}${(u.lastName || '')[0] || ''}`.toUpperCase() ||
                        (u.email?.[0] || 'U').toUpperCase();
                      const userCardsCount = cards.filter((c) => c.userId === u.id).length;
                      const cardsLabel =
                        userCardsCount === 0
                          ? 'No card'
                          : userCardsCount === 1
                            ? '1 card'
                            : `${userCardsCount} cards`;
                      const rawStatus = String(u.applicationStatus || '').toLowerCase();
                      const statusLabel =
                        !rawStatus || rawStatus === 'approved' ? 'Active' : String(u.applicationStatus);
                      const isActiveUser = statusLabel === 'Active';

                      return (
                        <div
                          key={u.id}
                          style={{
                            background: '#171717',
                            border: '1px solid #242424',
                            borderRadius: 16,
                            padding: '13px 14px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0, flex: 1 }}>
                            <div
                              style={{
                                width: 36,
                                height: 36,
                                borderRadius: '50%',
                                background: '#242424',
                                border: '1px solid #2E2E32',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: 12.5,
                                fontWeight: 700,
                                color: '#FAFAFA',
                                flexShrink: 0,
                              }}
                            >
                              {initials}
                            </div>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div
                                style={{
                                  fontSize: 13.5,
                                  fontWeight: 600,
                                  color: '#FAFAFA',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {full}
                              </div>
                              <div
                                style={{
                                  fontSize: 11.5,
                                  color: '#8C929C',
                                  marginTop: 2,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {u.email || u.id}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                                <span
                                  style={{
                                    fontSize: 10.5,
                                    fontWeight: 600,
                                    padding: '2px 7px',
                                    borderRadius: 999,
                                    background: '#222226',
                                    border: '1px solid #2E2E33',
                                    color: userCardsCount > 0 ? '#E4E4E7' : '#8C929C',
                                    fontVariantNumeric: 'tabular-nums',
                                  }}
                                >
                                  {cardsLabel}
                                </span>
                                <span
                                  style={{
                                    fontSize: 10.5,
                                    fontWeight: 600,
                                    padding: '2px 7px',
                                    borderRadius: 999,
                                    background: isActiveUser ? 'rgba(34, 197, 94, 0.14)' : 'rgba(255, 107, 43, 0.14)',
                                    color: isActiveUser ? '#4ADE80' : '#FF9E75',
                                  }}
                                >
                                  {statusLabel}
                                </span>
                              </div>
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                            <a
                              href={`/account/business/user?companyId=${encodeURIComponent(selectedCompanyId)}&userId=${encodeURIComponent(u.id)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Open Authorized User Onboarding Flow"
                              style={{
                                padding: '7px 9px',
                                borderRadius: 10,
                                background: '#222228',
                                border: '1px solid #303038',
                                color: '#E4E4E7',
                                fontSize: 11,
                                fontWeight: 600,
                                textDecoration: 'none',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                              }}
                            >
                              <ExternalLink size={12} /> User Link
                            </a>
                            <button
                              type="button"
                              title="Copy Authorized User Link"
                              onClick={() => {
                                const path = `/account/business/user?companyId=${encodeURIComponent(selectedCompanyId)}&userId=${encodeURIComponent(u.id)}`;
                                const fullUrl = typeof window !== 'undefined' ? `${window.location.origin}${path}` : path;
                                copyText(`u-link-${u.id}`, fullUrl);
                                showToast('Authorized User link copied!');
                              }}
                              style={{
                                padding: '7px 8px',
                                borderRadius: 10,
                                background: '#222228',
                                border: '1px solid #303038',
                                color: copiedKey === `u-link-${u.id}` ? '#4ADE80' : '#A1A1AA',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              {copiedKey === `u-link-${u.id}` ? <Check size={12} /> : <Copy size={12} />}
                            </button>
                            <button
                              type="button"
                              onClick={() => openIssueCardModal(u.id)}
                              style={{
                                padding: '7px 11px',
                                borderRadius: 10,
                                background: 'rgba(255, 107, 43, 0.15)',
                                border: '1px solid rgba(255, 107, 43, 0.35)',
                                color: '#FF9E75',
                                fontSize: 11.5,
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              + Card
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </>
              )}
            </div>
          )}

          {/* ══════════════════════════ ACCOUNT ══════════════════════════ */}
          {tab === 'account' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 100 }} className="hide-scrollbar">
              <div
                style={{
                  background: '#171717',
                  border: '1px solid #2A2A2A',
                  borderRadius: 18,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 700, color: '#FAFAFA', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {companyDisplayName}
                    </div>
                    <div style={{ fontSize: 12, color: '#8C929C', marginTop: 2 }}>
                      {userEmail || 'Privy Authenticated'} · Sandbox ({company?.status || 'approved'})
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '4px 9px',
                      borderRadius: 999,
                      background: 'rgba(34, 197, 94, 0.14)',
                      color: '#4ADE80',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      flexShrink: 0,
                    }}
                  >
                    <ShieldCheck size={12} /> Active
                  </span>
                </div>

                {selectedCompanyId && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, background: '#0E0E10', border: '1px solid #242424', borderRadius: 12, padding: '8px 12px' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 10, color: '#71717A', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Company ID</div>
                      <div style={{ fontSize: 12, fontFamily: 'monospace', color: '#E4E4E7', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {selectedCompanyId}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText('cid', selectedCompanyId)}
                      style={{ padding: '5px 9px', borderRadius: 8, background: '#242424', border: 'none', color: copiedKey === 'cid' ? '#4ADE80' : '#FAFAFA', fontSize: 11, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}
                    >
                      {copiedKey === 'cid' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}
              </div>

              {[
                {
                  title: 'Switch or Link Business Company',
                  subtitle: `${allSelectableCompanies.length} available compan${allSelectableCompanies.length === 1 ? 'y' : 'ies'}`,
                  icon: <Building2 size={17} color={EMBER} />,
                  onClick: () => setIsCompanySheetOpen(true),
                },
                {
                  title: 'Create New Company',
                  subtitle: 'Register an approved company and link it to your login',
                  icon: <Plus size={17} color={EMBER} />,
                  onClick: () => {
                    setNewCompanyStep(0);
                    setError(null);
                    setIsNewCompanyOpen(true);
                  },
                },
                {
                  title: 'People & Authorized Users',
                  subtitle: `${users.length} linked team member${users.length === 1 ? '' : 's'}`,
                  icon: <Users size={17} color={EMBER} />,
                  onClick: () => setTab('team'),
                },
                {
                  title: 'KYB Onboarding (Rain / Sumsub)',
                  subtitle: 'Corporate verification flow & 4 card terms consents',
                  icon: <Sparkles size={17} color={EMBER} />,
                  onClick: () => {
                    setOnboardingError(null);
                    setIsOnboardingOpen(true);
                  },
                },
                {
                  title: 'Refresh Sandbox Data',
                  subtitle: 'Reload company, virtual accounts, payment accounts & cards from Rain',
                  icon: <RefreshCw size={17} color={EMBER} />,
                  onClick: () => loadAll(selectedCompanyId),
                },
                {
                  title: 'Go to Personal Account',
                  subtitle: 'Return to the KorePay Personal app',
                  icon: <Wallet size={17} color={EMBER} />,
                  onClick: () => {
                    window.location.href = '/';
                  },
                },
                ...(isAdmin
                  ? [
                      {
                        title: 'Business Admin & Collateral',
                        subtitle: 'Manage per-company balances and Base Sepolia collateral',
                        icon: <Landmark size={17} color={EMBER} />,
                        onClick: () => {
                          window.location.href = '/admin/business/accounts';
                        },
                      },
                    ]
                  : []),
              ].map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={item.onClick}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '14px',
                    borderRadius: 16,
                    background: '#171717',
                    border: '1px solid #2A2A2A',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 11,
                        background: '#242424',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {item.icon}
                    </div>
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 600, color: '#FAFAFA' }}>{item.title}</div>
                      <div style={{ fontSize: 11.5, color: '#8C929C', marginTop: 2 }}>{item.subtitle}</div>
                    </div>
                  </div>
                  <ChevronRight size={16} color="#52525B" />
                </button>
              ))}

              <button
                type="button"
                onClick={() => logout()}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '13px',
                  borderRadius: 16,
                  background: 'rgba(239, 68, 68, 0.1)',
                  border: '1px solid rgba(239, 68, 68, 0.25)',
                  color: '#FCA5A5',
                  fontSize: 13.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <LogOut size={15} /> Sign Out
              </button>

              <RainShortDisclosure includeStablecoinNote />
            </div>
          )}
        </div>

        {/* Bottom Dock */}
        <BusinessBottomDock active={tab} onChange={setTab} />
          </>
        )}

        {/* Company Switcher Bottom Sheet inside Phone Frame */}
        {isCompanySheetOpen && (
          <div
            onClick={() => setIsCompanySheetOpen(false)}
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 120,
              background: 'rgba(0,0,0,0.72)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: 'flex-end',
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxHeight: '75%',
                background: '#141416',
                borderTop: '1px solid #2A2A2A',
                borderTopLeftRadius: 24,
                borderTopRightRadius: 24,
                padding: '18px 18px 26px',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                overflowY: 'auto',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ fontSize: 15, fontWeight: 700, color: '#FAFAFA' }}>
                  Select Business Company
                </span>
                <button
                  type="button"
                  onClick={() => setIsCompanySheetOpen(false)}
                  style={{ background: 'none', border: 'none', color: '#8C929C', cursor: 'pointer' }}
                >
                  <X size={18} />
                </button>
              </div>

              {allSelectableCompanies.map((c) => {
                const selected = c.id === selectedCompanyId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSwitchOrLinkCompany(c.id, c.name)}
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: 14,
                      background: selected ? 'rgba(255, 107, 43, 0.14)' : '#1C1C1F',
                      border: selected ? '1px solid rgba(255, 107, 43, 0.45)' : '1px solid #2A2A2A',
                      color: '#FAFAFA',
                      textAlign: 'left',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 600 }}>{c.name}</div>
                      <div style={{ fontSize: 11, color: '#71717A', fontFamily: 'monospace', marginTop: 2 }}>
                        {c.id.slice(0, 18)}...
                      </div>
                    </div>
                    {selected && <Check size={16} color={EMBER} />}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setIsCompanySheetOpen(false);
                  setNewCompanyStep(0);
                  setError(null);
                  setIsNewCompanyOpen(true);
                }}
                style={{
                  marginTop: 4,
                  width: '100%',
                  padding: '13px',
                  borderRadius: 14,
                  background: EMBER,
                  border: 'none',
                  color: '#FFFFFF',
                  fontSize: 13.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                + Create New Company
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Onboarding KYB Modal */}
      <BusinessOnboardingModal
        isOpen={isOnboardingOpen}
        onClose={() => setIsOnboardingOpen(false)}
        defaultEmail={userEmail}
        submitting={onboardingSubmitting}
        submitError={onboardingError}
        onSubmitApplication={handleKybSubmitApplication}
        onRefreshApplication={handleKybRefreshApplication}
        onFinalize={handleKybFinalize}
      />

      {/* Modal Centered: Corporate Card Details (Secrets PAN/CVV + Billing Address) */}
      {secretsModalOpen && activeCard && (
        <div
          onClick={() => setSecretsModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2000,
            background: 'rgba(9, 9, 9, 0.82)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 380,
              maxHeight: '84dvh',
              overflowY: 'auto',
              background: 'linear-gradient(180deg, #15171e 0%, #0e1015 100%)',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 22,
              padding: 22,
              color: '#FAFAFA',
              boxShadow: '0 28px 64px rgba(0, 0, 0, 0.72)',
              boxSizing: 'border-box',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 38, height: 38, borderRadius: 12, background: 'rgba(255,94,0,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <CreditCard size={18} color="#ff7a29" />
                </div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: '#FFFFFF' }}>Corporate Card Details</div>
                  <div style={{ fontSize: 12, color: '#7c828f' }}>Tap to copy each field</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSecretsModalOpen(false)}
                style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgba(255,255,255,0.06)', border: 'none', color: '#a1a7b3', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={16} />
              </button>
            </div>

            {fetchingSecrets && !cardSecretsById[activeCard.id] ? (
              <div style={{ padding: '36px 0', textAlign: 'center', color: '#8b919e', fontSize: 13 }}>
                Decrypting confidential card data on Rain Sandbox...
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {(() => {
                  const sec = cardSecretsById[activeCard.id];
                  const panDisplay = sec?.pan ? sec.pan.replace(/(\d{4})/g, '$1 ').trim() : `•••• •••• •••• ${activeCard.last4 || '0000'}`;
                  const holder = activeCard.configuration?.displayName || getHolderName(activeCard.userId);
                  const exp = `${activeCard.expirationMonth || '12'}/${String(activeCard.expirationYear || '2030').slice(-2)}`;
                  return (
                    <>
                      <div style={{ background: 'rgba(255,255,255,0.035)', padding: '12px 14px', borderRadius: 14 }}>
                        <div style={{ fontSize: 10.5, color: '#7c828f', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600, marginBottom: 5 }}>
                          Card Number
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 14.5, fontWeight: 700, fontFamily: 'var(--font-mono)', letterSpacing: '0.06em' }}>{panDisplay}</span>
                          <button
                            type="button"
                            onClick={() => copyText('pan', sec?.pan || activeCard.last4 || '')}
                            style={{ background: copiedKey === 'pan' ? 'rgba(34,197,94,0.16)' : 'rgba(255,255,255,0.07)', border: 'none', color: copiedKey === 'pan' ? '#4ade80' : '#e4e6eb', borderRadius: 8, padding: '6px 10px', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}
                          >
                            {copiedKey === 'pan' ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      </div>

                      <div style={{ background: 'rgba(255,255,255,0.035)', padding: '12px 14px', borderRadius: 14 }}>
                        <div style={{ fontSize: 10.5, color: '#7c828f', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600, marginBottom: 5 }}>
                          Cardholder
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 13.5, fontWeight: 700 }}>{holder}</span>
                          <button
                            type="button"
                            onClick={() => copyText('holder', holder)}
                            style={{ background: copiedKey === 'holder' ? 'rgba(34,197,94,0.16)' : 'rgba(255,255,255,0.07)', border: 'none', color: copiedKey === 'holder' ? '#4ade80' : '#e4e6eb', borderRadius: 8, padding: '6px 10px', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}
                          >
                            {copiedKey === 'holder' ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        <div style={{ background: 'rgba(255,255,255,0.035)', padding: '12px 14px', borderRadius: 14 }}>
                          <div style={{ fontSize: 10.5, color: '#7c828f', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600, marginBottom: 5 }}>Expires</div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontSize: 15, fontWeight: 700, fontFamily: 'var(--font-mono)' }}>{exp}</span>
                            <button type="button" onClick={() => copyText('exp', exp)} style={{ background: 'rgba(255,255,255,0.07)', border: 'none', color: copiedKey === 'exp' ? '#4ade80' : '#e4e6eb', borderRadius: 8, padding: '5px 9px', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>
                              {copiedKey === 'exp' ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        </div>
                        <div style={{ background: 'rgba(255,255,255,0.035)', padding: '12px 14px', borderRadius: 14 }}>
                          <div style={{ fontSize: 10.5, color: '#7c828f', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600, marginBottom: 5 }}>CVV</div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontSize: 15, fontWeight: 700, fontFamily: 'var(--font-mono)' }}>{sec?.cvc || '•••'}</span>
                            <button type="button" onClick={() => copyText('cvc', sec?.cvc || '')} style={{ background: 'rgba(255,255,255,0.07)', border: 'none', color: copiedKey === 'cvc' ? '#4ade80' : '#e4e6eb', borderRadius: 8, padding: '5px 9px', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>
                              {copiedKey === 'cvc' ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        </div>
                      </div>

                      <div style={{ background: 'rgba(255,255,255,0.035)', padding: '12px 14px', borderRadius: 14 }}>
                        <div style={{ fontSize: 10.5, color: '#7c828f', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600, marginBottom: 5 }}>
                          Billing Address
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 12, color: '#D4D4D8', lineHeight: 1.4 }}>{companyBillingAddress}</span>
                          <button type="button" onClick={() => copyText('addr', companyBillingAddress)} style={{ background: 'rgba(255,255,255,0.07)', border: 'none', color: copiedKey === 'addr' ? '#4ade80' : '#e4e6eb', borderRadius: 8, padding: '5px 9px', fontSize: 11, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>
                            {copiedKey === 'addr' ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Wizard Modal (2 steps): Card Settings (Monthly Limit) */}
      {activeCard && (() => {
        const currentLimitUsd = Math.round(Number(activeCard.limit?.amount || 50000) / 100);
        const draftLimitNum = Number(cardLimitDraft || 0);
        const stepMeta = cardLimitStep === 0
          ? {
              icon: <Wallet size={22} />,
              title: 'New monthly limit (USD)',
              subtitle: `Adjust the spending limit for card •••• ${activeCard.last4 || '0000'}.`,
              canProceed: Number.isFinite(draftLimitNum) && draftLimitNum >= 10,
            }
          : {
              icon: <ShieldCheck size={22} />,
              title: 'Confirm new limit',
              subtitle: 'Review the change before updating the card.',
              canProceed: Number.isFinite(draftLimitNum) && draftLimitNum >= 10,
            };

        return (
          <BusinessStepWizardModal
            isOpen={cardSettingsModalOpen}
            onClose={() => setCardSettingsModalOpen(false)}
            stepIndex={cardLimitStep}
            totalSteps={2}
            icon={stepMeta.icon}
            title={stepMeta.title}
            subtitle={stepMeta.subtitle}
            canProceed={stepMeta.canProceed}
            busy={actionBusy === `card-${activeCard.id}`}
            error={error}
            onBack={() => setCardLimitStep((s) => Math.max(0, s - 1))}
            onNext={() => {
              if (cardLimitStep === 0) setCardLimitStep(1);
              else handleCardSetLimit(activeCard, draftLimitNum);
            }}
            submitLabel="Confirm Limit"
            busyLabel="Saving limit..."
          >
            {cardLimitStep === 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <input
                  type="number"
                  min={10}
                  autoFocus
                  placeholder="e.g. 500"
                  value={cardLimitDraft}
                  onChange={(e) => setCardLimitDraft(e.target.value)}
                  style={{ ...wizardInputStyle, fontFamily: 'var(--font-mono)', fontSize: 18, fontWeight: 700 }}
                />
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {[500, 1000, 2500, 5000, 10000].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setCardLimitDraft(String(val))}
                      style={{
                        padding: '6px 11px',
                        borderRadius: 999,
                        border: Number(cardLimitDraft) === val ? '1px solid rgba(255,107,43,0.55)' : '1px solid #2A2A2A',
                        background: Number(cardLimitDraft) === val ? 'rgba(255,107,43,0.16)' : '#1C1C1F',
                        color: Number(cardLimitDraft) === val ? '#FF9E75' : '#A1A1AA',
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      ${val.toLocaleString('en-US')}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCardSettingsModalOpen(false);
                    setTab('team');
                  }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#8C929C',
                    fontSize: 12,
                    fontWeight: 600,
                    textDecoration: 'underline',
                    cursor: 'pointer',
                    alignSelf: 'flex-start',
                    padding: '4px 0 0',
                  }}
                >
                  Manage People &amp; Team
                </button>
              </div>
            ) : (
              <div style={{ background: '#0B0C10', border: '1px solid #252730', borderRadius: 16, padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                  <span style={{ color: '#8C929C' }}>Cardholder</span>
                  <span style={{ color: '#FAFAFA', fontWeight: 600 }}>{getHolderName(activeCard.userId)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                  <span style={{ color: '#8C929C' }}>Card</span>
                  <span style={{ color: '#FAFAFA', fontFamily: 'var(--font-mono)' }}>•••• {activeCard.last4 || '0000'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, paddingTop: 6, borderTop: '1px solid #1E2028' }}>
                  <span style={{ color: '#8C929C' }}>Limit change</span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: '#FAFAFA' }}>
                    ${currentLimitUsd.toLocaleString('en-US')} → <span style={{ color: EMBER }}>${draftLimitNum.toLocaleString('en-US')}</span>
                  </span>
                </div>
              </div>
            )}
          </BusinessStepWizardModal>
        );
      })()}

      {/* Wizard Modal (4 steps): Create New Business Company (Sandbox) */}
      {(() => {
        const stepsMeta = [
          {
            icon: <Building2 size={22} />,
            title: 'What is the company name?',
            subtitle: 'Legal or trade name for the Sandbox business account.',
            canProceed: Boolean(newCompanyForm.name.trim()),
          },
          {
            icon: <User size={22} />,
            title: "Representative's first name",
            subtitle: 'First name of the legal representative of the company.',
            canProceed: Boolean(newCompanyForm.firstName.trim()),
          },
          {
            icon: <ShieldCheck size={22} />,
            title: "Representative's last name",
            subtitle: 'Full last name (include Approved for instant Sandbox approval).',
            canProceed: Boolean(newCompanyForm.lastName.trim()),
          },
          {
            icon: <Mail size={22} />,
            title: "Representative's email",
            subtitle: 'Email linked to the initial user for this company.',
            canProceed: !newCompanyForm.email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(newCompanyForm.email.trim()),
          },
        ];
        const cur = stepsMeta[newCompanyStep] || stepsMeta[0];

        return (
          <BusinessStepWizardModal
            isOpen={isNewCompanyOpen}
            onClose={() => setIsNewCompanyOpen(false)}
            stepIndex={newCompanyStep}
            totalSteps={4}
            icon={cur.icon}
            title={cur.title}
            subtitle={cur.subtitle}
            canProceed={cur.canProceed}
            busy={actionBusy === 'create-company'}
            error={error}
            onBack={() => setNewCompanyStep((s) => Math.max(0, s - 1))}
            onNext={() => {
              if (newCompanyStep < 3) setNewCompanyStep((s) => s + 1);
              else handleCreateCompany();
            }}
            submitLabel="Create Company in Sandbox"
            busyLabel="Creating company..."
          >
            {newCompanyStep === 0 && (
              <input
                autoFocus
                placeholder="e.g. KorePay Corp Approved"
                value={newCompanyForm.name}
                onChange={(e) => setNewCompanyForm({ ...newCompanyForm, name: e.target.value })}
                style={wizardInputStyle}
              />
            )}
            {newCompanyStep === 1 && (
              <input
                autoFocus
                placeholder="First name"
                value={newCompanyForm.firstName}
                onChange={(e) => setNewCompanyForm({ ...newCompanyForm, firstName: e.target.value })}
                style={wizardInputStyle}
              />
            )}
            {newCompanyStep === 2 && (
              <input
                autoFocus
                placeholder="Last name (e.g. SimoesApproved)"
                value={newCompanyForm.lastName}
                onChange={(e) => setNewCompanyForm({ ...newCompanyForm, lastName: e.target.value })}
                style={wizardInputStyle}
              />
            )}
            {newCompanyStep === 3 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <input
                  type="email"
                  autoFocus
                  placeholder="representative@company.com"
                  value={newCompanyForm.email}
                  onChange={(e) => setNewCompanyForm({ ...newCompanyForm, email: e.target.value })}
                  style={wizardInputStyle}
                />
                <div style={{ fontSize: 12, color: '#8C929C', background: '#0B0C10', border: '1px solid #24262E', borderRadius: 12, padding: '9px 12px' }}>
                  Company: <strong style={{ color: '#FAFAFA' }}>{newCompanyForm.name}</strong> · Rep:{' '}
                  <strong style={{ color: '#FAFAFA' }}>{newCompanyForm.firstName} {newCompanyForm.lastName}</strong>
                </div>
              </div>
            )}
          </BusinessStepWizardModal>
        );
      })()}

      {/* Wizard Modal (3 steps): Add Team Member */}
      {(() => {
        const stepsMeta = [
          {
            icon: <User size={22} />,
            title: 'What is their first name?',
            subtitle: 'Enter the first name of the team member joining your company.',
            canProceed: Boolean(addUserForm.firstName.trim()),
          },
          {
            icon: <UserPlus size={22} />,
            title: 'What is their last name?',
            subtitle: 'Full last name (automatically approved in Sandbox).',
            canProceed: Boolean(addUserForm.lastName.trim()),
          },
          {
            icon: <Mail size={22} />,
            title: 'What is their work email?',
            subtitle: 'Used to identify the cardholder when issuing corporate cards.',
            canProceed: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(addUserForm.email.trim()),
          },
        ];
        const cur = stepsMeta[addUserStep] || stepsMeta[0];

        return (
          <BusinessStepWizardModal
            isOpen={isAddUserOpen}
            onClose={() => setIsAddUserOpen(false)}
            stepIndex={addUserStep}
            totalSteps={3}
            icon={cur.icon}
            title={cur.title}
            subtitle={cur.subtitle}
            canProceed={cur.canProceed}
            busy={actionBusy === 'add-user'}
            error={error}
            onBack={() => setAddUserStep((s) => Math.max(0, s - 1))}
            onNext={() => {
              if (addUserStep < 2) setAddUserStep((s) => s + 1);
              else handleAddUserOnly();
            }}
            submitLabel="Add Team Member"
            busyLabel="Adding..."
          >
            {addUserStep === 0 && (
              <input
                autoFocus
                placeholder="e.g. Maria"
                value={addUserForm.firstName}
                onChange={(e) => setAddUserForm({ ...addUserForm, firstName: e.target.value })}
                style={wizardInputStyle}
              />
            )}
            {addUserStep === 1 && (
              <input
                autoFocus
                placeholder="e.g. SilvaApproved"
                value={addUserForm.lastName}
                onChange={(e) => setAddUserForm({ ...addUserForm, lastName: e.target.value })}
                style={wizardInputStyle}
              />
            )}
            {addUserStep === 2 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <input
                  type="email"
                  autoFocus
                  placeholder="member@company.com"
                  value={addUserForm.email}
                  onChange={(e) => setAddUserForm({ ...addUserForm, email: e.target.value })}
                  style={wizardInputStyle}
                />
                <div style={{ fontSize: 12, color: '#8C929C', background: '#0B0C10', border: '1px solid #24262E', borderRadius: 12, padding: '9px 12px' }}>
                  Team member: <strong style={{ color: '#FAFAFA' }}>{addUserForm.firstName} {addUserForm.lastName}</strong>
                </div>
              </div>
            )}
          </BusinessStepWizardModal>
        );
      })()}

      {/* Wizard Modal (7 steps): Add US Bank / USD Offramp */}
      {(() => {
        const routingDigits = offrampForm.routingNumber.replace(/\D/g, '');
        const accountDigits = offrampForm.accountNumber.replace(/\D/g, '');
        const validRefund = /^0x[a-fA-F0-9]{40}$/.test(offrampForm.refundAddress.trim());

        const stepsMeta = [
          {
            icon: <Landmark size={22} />,
            title: 'Account nickname',
            subtitle: 'e.g. Mercury Checking, Chase Business.',
            canProceed: Boolean(offrampForm.nickname.trim()),
          },
          {
            icon: <ArrowUpRight size={22} />,
            title: 'Payment rail',
            subtitle: 'Choose how you want to receive USD in the US.',
            canProceed: true,
          },
          {
            icon: <Building2 size={22} />,
            title: 'Bank account type',
            subtitle: 'Select the destination US bank account type.',
            canProceed: true,
          },
          {
            icon: <User size={22} />,
            title: 'Beneficiary name',
            subtitle: 'Company legal name or full account holder name.',
            canProceed: Boolean(offrampForm.beneficiaryName.trim()),
          },
          {
            icon: <KeyRound size={22} />,
            title: 'Routing Number (ABA)',
            subtitle: '9-digit US bank routing number.',
            canProceed: /^\d{9}$/.test(routingDigits),
          },
          {
            icon: <CreditCard size={22} />,
            title: 'Account Number',
            subtitle: 'US bank account number (4 to 17 digits).',
            canProceed: /^\d{4,17}$/.test(accountDigits),
          },
          {
            icon: <Wallet size={22} />,
            title: 'Refund wallet address',
            subtitle: 'EVM address on Base (0x...) in case a withdrawal is returned.',
            canProceed: validRefund,
          },
        ];
        const cur = stepsMeta[offrampStep] || stepsMeta[0];

        return (
          <BusinessStepWizardModal
            isOpen={isOfframpWizardOpen}
            onClose={() => setIsOfframpWizardOpen(false)}
            stepIndex={offrampStep}
            totalSteps={7}
            icon={cur.icon}
            title={cur.title}
            subtitle={cur.subtitle}
            canProceed={cur.canProceed}
            busy={actionBusy === 'create-offramp'}
            error={error}
            onBack={() => setOfframpStep((s) => Math.max(0, s - 1))}
            onNext={() => {
              if (offrampStep < 6) setOfframpStep((s) => s + 1);
              else handleCreateOfframpSetup();
            }}
            submitLabel="Save Account & Create Route"
            busyLabel="Creating route..."
          >
            {offrampStep === 0 && (
              <input
                autoFocus
                placeholder="e.g. Mercury Checking"
                value={offrampForm.nickname}
                onChange={(e) => setOfframpForm({ ...offrampForm, nickname: e.target.value })}
                style={wizardInputStyle}
              />
            )}
            {offrampStep === 1 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {[
                  { id: 'ach' as const, label: 'ACH (US Domestic)', desc: 'Standard US bank settlement with no wire fee' },
                  { id: 'wire' as const, label: 'Wire (US Domestic)', desc: 'US interbank transfer for larger amounts' },
                ].map((opt) => {
                  const sel = offrampForm.rail === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setOfframpForm({ ...offrampForm, rail: opt.id })}
                      style={wizardOptionCardStyle(sel)}
                    >
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 700 }}>{opt.label}</div>
                        <div style={{ fontSize: 11.5, color: '#8C929C', marginTop: 2 }}>{opt.desc}</div>
                      </div>
                      {sel && <Check size={16} color={EMBER} />}
                    </button>
                  );
                })}
              </div>
            )}
            {offrampStep === 2 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {[
                  { id: 'checking' as const, label: 'Checking Account', desc: 'Standard operating account for businesses and payouts' },
                  { id: 'savings' as const, label: 'Savings Account', desc: 'US reserve bank account' },
                ].map((opt) => {
                  const sel = offrampForm.bankAccountType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setOfframpForm({ ...offrampForm, bankAccountType: opt.id })}
                      style={wizardOptionCardStyle(sel)}
                    >
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 700 }}>{opt.label}</div>
                        <div style={{ fontSize: 11.5, color: '#8C929C', marginTop: 2 }}>{opt.desc}</div>
                      </div>
                      {sel && <Check size={16} color={EMBER} />}
                    </button>
                  );
                })}
              </div>
            )}
            {offrampStep === 3 && (
              <input
                autoFocus
                placeholder="Company or beneficiary name"
                value={offrampForm.beneficiaryName}
                onChange={(e) => setOfframpForm({ ...offrampForm, beneficiaryName: e.target.value })}
                style={wizardInputStyle}
              />
            )}
            {offrampStep === 4 && (
              <input
                autoFocus
                inputMode="numeric"
                maxLength={9}
                placeholder="021000021"
                value={offrampForm.routingNumber}
                onChange={(e) => setOfframpForm({ ...offrampForm, routingNumber: e.target.value.replace(/\D/g, '').slice(0, 9) })}
                style={{ ...wizardInputStyle, fontFamily: 'var(--font-mono)', letterSpacing: '0.08em' }}
              />
            )}
            {offrampStep === 5 && (
              <input
                autoFocus
                inputMode="numeric"
                maxLength={17}
                placeholder="1234567890"
                value={offrampForm.accountNumber}
                onChange={(e) => setOfframpForm({ ...offrampForm, accountNumber: e.target.value.replace(/\D/g, '').slice(0, 17) })}
                style={{ ...wizardInputStyle, fontFamily: 'var(--font-mono)', letterSpacing: '0.06em' }}
              />
            )}
            {offrampStep === 6 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <input
                  autoFocus
                  placeholder="0x..."
                  value={offrampForm.refundAddress}
                  onChange={(e) => setOfframpForm({ ...offrampForm, refundAddress: e.target.value })}
                  style={{ ...wizardInputStyle, fontFamily: 'var(--font-mono)', fontSize: 12.5 }}
                />
                <div style={{ fontSize: 11.5, color: '#8C929C', background: '#0B0C10', border: '1px solid #24262E', borderRadius: 12, padding: '10px 12px', lineHeight: 1.5 }}>
                  <div><strong style={{ color: '#FAFAFA' }}>{offrampForm.nickname}</strong> · {offrampForm.rail.toUpperCase()} ({offrampForm.bankAccountType})</div>
                  <div>Routing: <span style={{ fontFamily: 'var(--font-mono)', color: '#D4D4D8' }}>{routingDigits}</span> · Account: <span style={{ fontFamily: 'var(--font-mono)', color: '#D4D4D8' }}>••••{accountDigits.slice(-4)}</span></div>
                </div>
              </div>
            )}
          </BusinessStepWizardModal>
        );
      })()}

      {/* Wizard Modal (Multi-step) + Card Wallet: Issue Corporate Card */}
      {isCardModalOpen && cardModalStep === 'form' && (() => {
        type CardStepKey = 'holder_select' | 'first_name' | 'last_name' | 'email' | 'display_name' | 'limit' | 'confirm';
        const stepKeys: CardStepKey[] = [
          ...(users.length > 0 ? (['holder_select'] as CardStepKey[]) : []),
          ...(users.length === 0 || cardMode === 'new' ? (['first_name', 'last_name', 'email'] as CardStepKey[]) : []),
          'display_name',
          'limit',
          'confirm',
        ];
        const safeIdx = Math.min(cardWizardStep, stepKeys.length - 1);
        const curKey = stepKeys[safeIdx];

        const holderDisplay = cardMode === 'existing'
          ? getHolderName(selectedUserIdForCard)
          : `${cardAuthForm.firstName} ${cardAuthForm.lastName}`.trim() || 'New Team Member';

        const metaByKey: Record<CardStepKey, { icon: React.ReactNode; title: string; subtitle: string; canProceed: boolean }> = {
          holder_select: {
            icon: <Users size={22} />,
            title: 'Who will hold this card?',
            subtitle: 'Select an existing team member or add a new one.',
            canProceed: cardMode === 'new' || Boolean(selectedUserIdForCard),
          },
          first_name: {
            icon: <User size={22} />,
            title: "Cardholder's first name",
            subtitle: 'First name of the authorized user for this card.',
            canProceed: Boolean(cardAuthForm.firstName.trim()),
          },
          last_name: {
            icon: <UserPlus size={22} />,
            title: "Cardholder's last name",
            subtitle: 'Full last name (automatically approved in Sandbox).',
            canProceed: Boolean(cardAuthForm.lastName.trim()),
          },
          email: {
            icon: <Mail size={22} />,
            title: "Cardholder's email",
            subtitle: 'Corporate email linked to the card user.',
            canProceed: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cardAuthForm.email.trim()),
          },
          display_name: {
            icon: <CreditCard size={22} />,
            title: 'Card label',
            subtitle: 'How this card will be labeled in the app.',
            canProceed: Boolean(cardAuthForm.displayName.trim()),
          },
          limit: {
            icon: <Wallet size={22} />,
            title: 'Monthly card limit',
            subtitle: 'Spending limit renewed every 30 days (USD).',
            canProceed: Number(cardAuthForm.limitUsd) >= 10,
          },
          confirm: {
            icon: <ShieldCheck size={22} />,
            title: 'Review and confirm',
            subtitle: 'Accept the agreement to issue the corporate card immediately.',
            canProceed: cardAuthForm.acceptedAgreement && (cardMode === 'existing' ? Boolean(selectedUserIdForCard) : Boolean(cardAuthForm.firstName.trim() && cardAuthForm.email.trim())),
          },
        };

        const curMeta = metaByKey[curKey];
        const isLast = safeIdx >= stepKeys.length - 1;

        return (
          <BusinessStepWizardModal
            isOpen={isCardModalOpen}
            onClose={() => setIsCardModalOpen(false)}
            stepIndex={safeIdx}
            totalSteps={stepKeys.length}
            icon={curMeta.icon}
            title={curMeta.title}
            subtitle={curMeta.subtitle}
            canProceed={curMeta.canProceed}
            busy={actionBusy === 'issue-card'}
            error={error}
            onBack={() => setCardWizardStep((s) => Math.max(0, s - 1))}
            onNext={() => {
              if (!isLast) setCardWizardStep((s) => s + 1);
              else handleIssueCardSubmit();
            }}
            submitLabel="Issue Card"
            busyLabel="Issuing card..."
          >
            {curKey === 'holder_select' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', gap: 6, background: '#0B0C10', padding: 4, borderRadius: 12, border: '1px solid #24262E' }}>
                  <button
                    type="button"
                    onClick={() => setCardMode('existing')}
                    style={{
                      flex: 1,
                      padding: 9,
                      borderRadius: 9,
                      border: 'none',
                      background: cardMode === 'existing' ? EMBER : 'transparent',
                      color: cardMode === 'existing' ? '#FFFFFF' : '#A1A1AA',
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Existing Member
                  </button>
                  <button
                    type="button"
                    onClick={() => setCardMode('new')}
                    style={{
                      flex: 1,
                      padding: 9,
                      borderRadius: 9,
                      border: 'none',
                      background: cardMode === 'new' ? EMBER : 'transparent',
                      color: cardMode === 'new' ? '#FFFFFF' : '#A1A1AA',
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    New Member
                  </button>
                </div>

                {cardMode === 'existing' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 190, overflowY: 'auto' }}>
                    {users.map((u) => {
                      const sel = selectedUserIdForCard === u.id;
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => setSelectedUserIdForCard(u.id)}
                          style={wizardOptionCardStyle(sel)}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 13.5, fontWeight: 600 }}>{`${u.firstName || ''} ${u.lastName || ''}`.trim() || 'Authorized User'}</div>
                            <div style={{ fontSize: 11.5, color: '#8C929C', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.email}</div>
                          </div>
                          {sel && <Check size={16} color={EMBER} />}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ fontSize: 12.5, color: '#8C929C', background: '#0B0C10', border: '1px solid #24262E', borderRadius: 12, padding: '11px 13px' }}>
                    In the next steps you will enter the new cardholder's first name, last name, and email.
                  </div>
                )}
              </div>
            )}

            {curKey === 'first_name' && (
              <input
                autoFocus
                placeholder="e.g. John"
                value={cardAuthForm.firstName}
                onChange={(e) => setCardAuthForm({ ...cardAuthForm, firstName: e.target.value })}
                style={wizardInputStyle}
              />
            )}

            {curKey === 'last_name' && (
              <input
                autoFocus
                placeholder="e.g. SilvaApproved"
                value={cardAuthForm.lastName}
                onChange={(e) => setCardAuthForm({ ...cardAuthForm, lastName: e.target.value })}
                style={wizardInputStyle}
              />
            )}

            {curKey === 'email' && (
              <input
                type="email"
                autoFocus
                placeholder="cardholder@company.com"
                value={cardAuthForm.email}
                onChange={(e) => setCardAuthForm({ ...cardAuthForm, email: e.target.value })}
                style={wizardInputStyle}
              />
            )}

            {curKey === 'display_name' && (
              <input
                autoFocus
                placeholder="e.g. KorePay Marketing"
                value={cardAuthForm.displayName}
                onChange={(e) => setCardAuthForm({ ...cardAuthForm, displayName: e.target.value })}
                style={wizardInputStyle}
              />
            )}

            {curKey === 'limit' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <input
                  type="number"
                  min={10}
                  autoFocus
                  placeholder="500"
                  value={cardAuthForm.limitUsd}
                  onChange={(e) => setCardAuthForm({ ...cardAuthForm, limitUsd: e.target.value })}
                  style={{ ...wizardInputStyle, fontFamily: 'var(--font-mono)', fontSize: 18, fontWeight: 700 }}
                />
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {['250', '500', '1000', '2500', '5000'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCardAuthForm({ ...cardAuthForm, limitUsd: preset })}
                      style={{
                        padding: '6px 11px',
                        borderRadius: 999,
                        border: cardAuthForm.limitUsd === preset ? '1px solid rgba(255,107,43,0.55)' : '1px solid #2A2A2A',
                        background: cardAuthForm.limitUsd === preset ? 'rgba(255,107,43,0.16)' : '#1C1C1F',
                        color: cardAuthForm.limitUsd === preset ? '#FF9E75' : '#A1A1AA',
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      ${Number(preset).toLocaleString('en-US')}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {curKey === 'confirm' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ background: '#0B0C10', border: '1px solid #24262E', borderRadius: 14, padding: 13, display: 'flex', flexDirection: 'column', gap: 7, fontSize: 12.5 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#8C929C' }}>Cardholder</span>
                    <span style={{ color: '#FAFAFA', fontWeight: 600 }}>{holderDisplay}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#8C929C' }}>Card label</span>
                    <span style={{ color: '#FAFAFA', fontWeight: 600 }}>{cardAuthForm.displayName}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#8C929C' }}>Monthly limit</span>
                    <span style={{ color: EMBER, fontFamily: 'var(--font-mono)', fontWeight: 700 }}>${Number(cardAuthForm.limitUsd || 0).toLocaleString('en-US')} USD</span>
                  </div>
                </div>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '12px 13px',
                    borderRadius: 12,
                    background: '#1C1C1F',
                    border: '1px solid #2A2A2A',
                    fontSize: 12.5,
                    color: '#D4D4D8',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={cardAuthForm.acceptedAgreement}
                    onChange={(e) => setCardAuthForm({ ...cardAuthForm, acceptedAgreement: e.target.checked })}
                    style={{ accentColor: EMBER }}
                  />
                  <span>
                    I accept the{' '}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setActiveLegalDoc(LEGAL_DOCUMENTS.authorized_user);
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        margin: 0,
                        color: '#FF8547',
                        fontWeight: 600,
                        textDecoration: 'underline',
                        textUnderlineOffset: 3,
                        cursor: 'pointer',
                        font: 'inherit',
                      }}
                    >
                      Authorized User Agreement
                    </button>
                  </span>
                </label>
              </div>
            )}
          </BusinessStepWizardModal>
        );
      })()}

      {/* Modal Centered: Card Wallet (Post-issuance result) */}
      {isCardModalOpen && cardModalStep === 'wallet' && walletCard && (
        <div
          onClick={() => setIsCardModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0,0,0,0.82)',
            backdropFilter: 'blur(8px)',
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 400,
              background: '#141414',
              border: '1px solid #2A2A2A',
              borderRadius: 22,
              padding: 22,
              color: '#FAFAFA',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <span style={{ fontSize: 16, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Wallet size={17} color={EMBER} /> Card Wallet
              </span>
              <button
                type="button"
                onClick={() => setIsCardModalOpen(false)}
                style={{ background: 'none', border: 'none', color: '#A1A1AA', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div
                style={{
                  borderRadius: 18,
                  padding: 18,
                  background: 'linear-gradient(135deg, #271712 0%, #171717 70%)',
                  border: '1px solid rgba(255, 107, 43, 0.35)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#FF9E75' }}>CARD WALLET</span>
                  <span style={{ fontSize: 12, fontFamily: 'monospace' }}>•••• {walletCard.last4 || '0000'}</span>
                </div>
                <div style={{ fontSize: 11, color: '#A1A1AA' }}>Monthly Limit</div>
                <div style={{ fontSize: 28, fontWeight: 700, marginTop: 2 }}>
                  ${(Number(walletCard.limit?.amount || 0) / 100).toFixed(2)}
                </div>
                <div style={{ fontSize: 12, color: '#D4D4D8', marginTop: 10 }}>
                  {getHolderName(walletCard.userId)} · <strong>{walletCard.status || 'active'}</strong>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => handleCardSetLimit(walletCard, (Number(walletCard.limit?.amount || 50000) + 25000) / 100)}
                  disabled={actionBusy === `card-${walletCard.id}`}
                  style={{
                    padding: 11,
                    borderRadius: 12,
                    background: EMBER,
                    color: '#FFFFFF',
                    border: 'none',
                    fontWeight: 700,
                    fontSize: 12.5,
                    cursor: 'pointer',
                  }}
                >
                  Top up (+$250)
                </button>
                <button
                  type="button"
                  onClick={() => handleCardToggleFreeze(walletCard)}
                  disabled={actionBusy === `card-${walletCard.id}`}
                  style={{
                    padding: 11,
                    borderRadius: 12,
                    background: '#242424',
                    color: '#FAFAFA',
                    border: '1px solid #333338',
                    fontWeight: 600,
                    fontSize: 12.5,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <Snowflake size={14} color="#38BDF8" />
                  {walletCard.status === 'locked' ? 'Unlock' : 'Lock'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full-Text Legal Document Viewer */}
      {activeLegalDoc && (
        <div
          onClick={() => setActiveLegalDoc(null)}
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
            padding: 16,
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
              boxShadow: '0 28px 70px rgba(0,0,0,0.75)',
            }}
          >
            <div
              style={{
                padding: '16px 18px',
                borderBottom: '1px solid rgba(255,255,255,0.09)',
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 12,
                background: '#16171B',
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
                    marginTop: 2,
                  }}
                >
                  <FileText size={16} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: '#FFFFFF', lineHeight: 1.3 }}>
                    {activeLegalDoc.title}
                  </h3>
                  <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.52)', marginTop: 2 }}>
                    {activeLegalDoc.subtitle} · Last updated: {activeLegalDoc.lastUpdated}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveLegalDoc(null)}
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
                  flexShrink: 0,
                }}
              >
                <X size={16} />
              </button>
            </div>

            <div
              style={{
                padding: '18px 20px',
                overflowY: 'auto',
                flex: 1,
                fontSize: 13,
                lineHeight: 1.65,
                color: 'rgba(255,255,255,0.82)',
              }}
            >
              {activeLegalDoc.sections.map((sec, idx) => (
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

            <div
              style={{
                padding: '14px 18px',
                borderTop: '1px solid rgba(255,255,255,0.09)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                background: '#16171B',
              }}
            >
              {activeLegalDoc.externalUrl ? (
                <a
                  href={activeLegalDoc.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    fontSize: 12,
                    fontWeight: 600,
                    color: '#FF8547',
                    textDecoration: 'none',
                  }}
                >
                  Open official link <ExternalLink size={12} />
                </a>
              ) : (
                <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.45)' }}>KorePay Legal</span>
              )}

              <button
                type="button"
                onClick={() => setActiveLegalDoc(null)}
                style={{
                  padding: '9px 18px',
                  borderRadius: 999,
                  border: 'none',
                  background: EMBER,
                  color: '#FFFFFF',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const modalInputStyle: React.CSSProperties = {
  width: '100%',
  background: '#1C1C1F',
  border: '1px solid #2A2A2A',
  borderRadius: 12,
  padding: '11px 14px',
  fontSize: 13.5,
  color: '#FAFAFA',
  outline: 'none',
  boxSizing: 'border-box',
};
