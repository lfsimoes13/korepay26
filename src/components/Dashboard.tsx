import React, { useState } from 'react';
import { 
  ArrowDownLeft, 
  ArrowUpRight, 
  CreditCard, 
  Settings,
  BarChart2,
  User,
  Eye, 
  EyeOff, 
  Home, 
  ChevronLeft,
  ShieldCheck,
  ChevronRight,
  Copy,
  Check,
  X,
  ExternalLink,
  Clock,
  CheckCircle2,
  ChevronDown,
  Fingerprint,
  Lock,
  Sparkles,
  RotateCcw
} from 'lucide-react';
import type { AppUser, LedgerData, Transaction } from '../types';
import DepositPanel from './DepositPanel';
import { WithdrawPanel } from './WithdrawPanel';
import { RainCardPanel } from './RainCardPanel';
import { ProfileDrawer, type SettingsSubView } from './ProfileDrawer';
import { MerchantAvatar } from './MerchantAvatar';
import { OnboardingFlow } from './OnboardingFlow';
import { ReferralBottomSheet, type InviteSummary } from './ReferralBottomSheet';
import { InsightsPanel } from './InsightsPanel';
import { AssistantPanel } from './AssistantPanel';
import { type AppLang, getSavedLang, saveLangLocal, t as getDict } from '../utils/i18n';
import { attachAutoTranslator } from '../utils/autoTranslate';
import { exportReceiptAsPng, exportReceiptAsPdf } from '../utils/receiptExport';
import { type UserSecurityPrefs, loadLocalSecurityPrefs, DEFAULT_SECURITY_PREFS, verifyUserBiometric, verifyPin6 } from '../utils/biometricGuard';
import { type UserFeatureFlags, loadFeatureFlags, FEATURE_FLAGS_EVENT } from '../utils/featureFlags';

// ─── Types ───────────────────────────────────────────────────────────────────

interface DashboardProps {
  user: AppUser;
  ledger: LedgerData;
  balanceLoading: boolean;
  kycStatus: string;
  onLogout: () => void;
  onRefresh: () => void;
  onStartKYC?: () => void;
  onUserUpdated?: (updates: Partial<AppUser>) => void;
  logAction: (type: 'info' | 'success' | 'error' | 'web3', msg: string) => void;
}

type Tab = 'home' | 'insights' | 'assistant' | 'card' | 'account' | 'deposit' | 'withdraw';

// ─── Animated Balance ─────────────────────────────────────────────────────────

function AnimatedBalance({ value, currency = 'USD' }: { value: number; currency?: 'USD' | 'BRL' }) {
  const [display, setDisplay] = React.useState(value);
  const prev = React.useRef(value);

  React.useEffect(() => {
    const start = prev.current;
    const end = value;
    if (start === end) return;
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
    maximumFractionDigits: 2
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

// ─── Floating Bottom Dock (4 Destinos: Início · Insights · Cartões · Conta) ───

function FloatingBottomDock({
  active,
  onChange,
  lang,
  showAssistant,
  showInsights,
  assistantLoading = false,
}: {
  active: Tab;
  onChange: (t: Tab) => void;
  lang: AppLang;
  showAssistant: boolean;
  showInsights: boolean;
  assistantLoading?: boolean;
}) {
  const d = getDict(lang);
  const items: Array<{ id: Tab; label: string; icon: React.ReactNode; isActive: boolean; isAi?: boolean }> = [
    {
      id: 'home',
      label: d.homeTab || 'Início',
      icon: <Home size={18} />,
      isActive: active === 'home' || active === 'deposit' || active === 'withdraw',
    },
    ...(showInsights
      ? [
          {
            id: 'insights' as Tab,
            label: 'Insights',
            icon: <BarChart2 size={18} />,
            isActive: active === 'insights',
          },
        ]
      : []),
    ...(showAssistant
      ? [
          {
            id: 'assistant' as Tab,
            label: assistantLoading ? 'Pensando...' : 'Assistente',
            icon: <Sparkles size={18} />,
            isActive: active === 'assistant',
            isAi: true,
          },
        ]
      : []),
    {
      id: 'card',
      label: 'Cartões',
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
      id: 'account',
      label: 'Conta',
      icon: <User size={18} />,
      isActive: active === 'account',
    },
  ];

  return (
    <div
      className={`floating-bottom-dock ${showAssistant ? 'has-ai' : ''}`}
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onChange(item.id)}
          className={`dock-nav-item ${item.isActive ? 'active' : ''} ${item.isAi ? 'dock-ai-item' : ''} ${item.isAi && assistantLoading ? 'is-loading' : ''}`}
        >
          {item.isAi ? (
            <span className={`dock-ai-pill ${item.isActive ? 'active' : ''} ${assistantLoading ? 'loading' : ''}`}>
              {item.icon}
            </span>
          ) : (
            item.icon
          )}
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
}

// ─── Main Dashboard ───────────────────────────────────────────────────────────

export const Dashboard: React.FC<DashboardProps> = ({
  user, ledger, balanceLoading, kycStatus, onLogout, onRefresh, onStartKYC, onUserUpdated, logAction
}) => {
  const [tab, setTabRaw] = useState<Tab>('home');
  const [tabDir, setTabDir] = useState<'none' | 'right' | 'left'>('none');
  const [accountView, setAccountView] = useState<SettingsSubView>('MENU');
  const [assistantResetSignal, setAssistantResetSignal] = useState(0);
  const [assistantHasMessages, setAssistantHasMessages] = useState(false);
  const [assistantLoading, setAssistantLoading] = useState(false);
  const setTab = (next: Tab) => {
    const order: Tab[] = ['home', 'insights', 'assistant', 'card', 'account', 'deposit', 'withdraw'];
    const curIdx = order.indexOf(tab);
    const nextIdx = order.indexOf(next);
    if (nextIdx !== curIdx) {
      setTabDir(nextIdx > curIdx ? 'right' : 'left');
    }
    if (next === 'account') {
      setAccountView('MENU');
    }
    setTabRaw(next);
  };
  const tabAnimClass =
    tabDir === 'right'
      ? 'tab-slide-from-right'
      : tabDir === 'left'
        ? 'tab-slide-from-left'
        : 'tab-slide-fade';
  const [hideBalance, setHideBalance] = useState(false);
  const [displayCurrency, setDisplayCurrency] = useState<'USD' | 'BRL'>(() => {
    try {
      return localStorage.getItem('korepay_display_currency') === 'BRL' ? 'BRL' : 'USD';
    } catch {
      return 'USD';
    }
  });
  const [usdBrlRate, setUsdBrlRate] = useState<number>(() => {
    try {
      const cached = Number(localStorage.getItem('korepay_usd_brl_rate') || 0);
      return cached > 2 && cached < 15 ? cached : 5.80;
    } catch {
      return 5.80;
    }
  });

  React.useEffect(() => {
    try { localStorage.setItem('korepay_display_currency', displayCurrency); } catch {}
  }, [displayCurrency]);

  React.useEffect(() => {
    let active = true;
    const cachedAt = Number((typeof localStorage !== 'undefined' ? localStorage.getItem('korepay_usd_brl_ts') : 0) || 0);
    if (Date.now() - cachedAt < 10 * 60 * 1000) return;
    fetch('https://economia.awesomeapi.com.br/json/last/USD-BRL')
      .then(r => r.ok ? r.json() : null)
      .then(d => {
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
  const [depositBanner, setDepositBanner] = useState(false);
  const [txFilter, setTxFilter] = useState<string>('all');
  const [showAllTxs, setShowAllTxs] = useState(false);
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [showTechDetails, setShowTechDetails] = useState(false);
  const [copiedTxField, setCopiedTxField] = useState<string | null>(null);

  const handleCopyTxField = (label: string, val: string) => {
    if (!val) return;
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedTxField(label);
    setTimeout(() => setCopiedTxField(null), 1800);
  };

  // User profile states (Nome + E-mail + @username)
  const isCleanHandle = (u?: string) => {
    if (!u) return false;
    const clean = u.trim().toLowerCase();
    if (clean.startsWith('didprivy') || clean.startsWith('did:privy') || clean.includes('@korepay.com') || clean.length > 20) {
      return false;
    }
    return true;
  };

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

  const tgUser = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp?.initDataUnsafe?.user : null;
  const initialTgName = tgUser ? [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ') : '';
  const initialTgUsername = tgUser?.username || '';

  const initialUsername = isCleanHandle(user.username) ? user.username! : (isCleanHandle(initialTgUsername) ? initialTgUsername : '');
  const initialFullName = user.fullName || initialTgName || '';
  const initialEmail = isRealEmail(user.email) ? user.email.trim().toLowerCase() : '';

  const [userUsername, setUserUsername] = useState(initialUsername);
  const [userFullName, setUserFullName] = useState(initialFullName);
  const [localTermsAccepted, setLocalTermsAccepted] = useState(Boolean(user.agreementsAccepted));
  const [showUsernameModal, setShowUsernameModal] = useState(
    !isCleanHandle(user.username) || !isRealEmail(user.email) || !user.agreementsAccepted
  );
  const [showProfileDrawer, setShowProfileDrawer] = useState(false);
  const [settingsView, setSettingsView] = useState<SettingsSubView>('MENU');
  const openSettings = (view: SettingsSubView = 'MENU') => {
    setSettingsView(view);
    setShowProfileDrawer(true);
  };
  const [showReferralSheet, setShowReferralSheet] = useState(false);
  const [referralSummary, setReferralSummary] = useState<InviteSummary | null>(null);
  const [referralLoading, setReferralLoading] = useState(true);
  const [appLang, setAppLang] = useState<AppLang>(() => getSavedLang());
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [securityPrefs, setSecurityPrefs] = useState<UserSecurityPrefs>(() => loadLocalSecurityPrefs(user.userId));
  const [featureFlags, setFeatureFlags] = useState<UserFeatureFlags>(() => loadFeatureFlags(user.userId));

  React.useEffect(() => {
    setFeatureFlags(loadFeatureFlags(user.userId));
    const onFlags = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail || detail.userId === user.userId) {
        setFeatureFlags(loadFeatureFlags(user.userId));
      }
    };
    window.addEventListener(FEATURE_FLAGS_EVENT, onFlags);
    window.addEventListener('storage', onFlags);
    return () => {
      window.removeEventListener(FEATURE_FLAGS_EVENT, onFlags);
      window.removeEventListener('storage', onFlags);
    };
  }, [user.userId]);
  const [appUnlocked, setAppUnlocked] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(`korepay_unlocked_${user.userId}`) === '1';
    } catch {
      return false;
    }
  });
  const [unlockPin, setUnlockPin] = useState('');
  const [unlockErr, setUnlockErr] = useState('');
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [autoBioFailed, setAutoBioFailed] = useState(false);
  const autoBioTriedRef = React.useRef(false);
  const dict = getDict(appLang);

  React.useEffect(() => {
    if (securityPrefs.autoHideBalance) {
      setHideBalance(true);
    }
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch('/api/rain-gateway?action=get-user-prefs');
        if (r.ok) {
          const d = await r.json();
          if (!cancelled && d.prefs) {
            if (d.prefs.lang) {
              setAppLang(d.prefs.lang);
              saveLangLocal(d.prefs.lang);
            }
            if (d.prefs.avatarDataUrl) setAvatarUrl(d.prefs.avatarDataUrl);
            if (d.prefs.securityPrefs && typeof d.prefs.securityPrefs === 'object') {
              const merged = { ...DEFAULT_SECURITY_PREFS, ...d.prefs.securityPrefs };
              setSecurityPrefs(merged);
              if (merged.autoHideBalance) setHideBalance(true);
            }
          }
        }
      } catch {}
    })();
    return () => { cancelled = true; };
  }, []);

  React.useEffect(() => {
    let active = true;
    setReferralLoading(true);
    fetch('/api/rain-gateway?action=get-my-invite-summary')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.success) return;
        setReferralSummary({
          code: String(data.code || ''),
          active: data.active !== false,
          referralsCount: Math.max(0, Number(data.referralsCount) || 0),
          goal: Math.max(1, Number(data.goal) || 10)
        });
      })
      .catch(() => {})
      .finally(() => {
        if (active) setReferralLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user.userId]);

  const handleLangChange = (nextLang: AppLang) => {
    setAppLang(nextLang);
    saveLangLocal(nextLang);
    fetch('/api/rain-gateway?action=save-user-prefs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang: nextLang })
    }).catch(() => {});
  };

  // Aplica tradução em tempo real em TODAS as telas, abas, modais e drawers do app do cliente
  React.useEffect(() => {
    if (typeof document === 'undefined') return;
    return attachAutoTranslator(document.body, appLang);
  }, [appLang]);
  // Detect Telegram WebApp or iframe embedding where Permissions Policy blocks WebAuthn
  const isTelegramOrIframe = typeof window !== 'undefined' && (
    window.self !== window.top ||
    !!(window as any).Telegram?.WebApp ||
    /Telegram/i.test(navigator.userAgent)
  );

  // Passkey states - completely disabled if inside Telegram/iframe or if previously skipped
  const [userHasPasskey, setUserHasPasskey] = useState(() => {
    if (user.hasPasskey) return true;
    if (isTelegramOrIframe) return true;
    if (typeof localStorage !== 'undefined' && localStorage.getItem(`korepay_skip_passkey_${user.userId}`) === 'true') return true;
    return false;
  });
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [passkeyError, setPasskeyError] = useState('');

  const { available } = ledger.balance;
  const displayUsername = userUsername 
    ? `@${userUsername}` 
    : (userFullName ? userFullName : (user.email && !user.email.startsWith('didprivy') && !user.email.endsWith('@korepay.com') ? `@${user.email.split('@')[0]}` : 'Cadastrar @perfil'));

  const initials = (() => {
    if (userFullName && userFullName.trim()) {
      const parts = userFullName.trim().split(' ').filter(Boolean);
      if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
      return parts[0].slice(0, 2).toUpperCase();
    }
    if (userUsername && isCleanHandle(userUsername)) return userUsername.slice(0, 2).toUpperCase();
    return 'KP';
  })();

  const availableCardLast4s = React.useMemo(() => {
    const set = new Set<string>();
    for (const tx of ledger.transactions) {
      const isDeclined = tx.kind === 'card_declined' || tx.status === 'DECLINED' || tx.impact === 0;
      if (isDeclined) continue;
      const isCardTx = String(tx.kind || '').startsWith('card_') || (!tx.kind && tx.impact < 0 && !/^saque|^envio korepay/i.test(tx.description));
      const l4 = String(tx.cardLast4 || '').trim();
      if (isCardTx && /^\d{4}$/.test(l4)) {
        set.add(l4);
      }
    }
    return Array.from(set);
  }, [ledger.transactions]);

  const filteredTxs = ledger.transactions.filter((tx) => {
    const isDeclined = tx.kind === 'card_declined' || tx.status === 'DECLINED' || tx.impact === 0;
    if (isDeclined) return false;
    const isIn = tx.impact > 0 || tx.kind === 'deposit' || tx.kind === 'card_refund';
    const isHold = tx.status === 'HOLD' || tx.badge === 'Hold';
    const isOut = tx.impact < 0;
    if (txFilter === 'out') return isOut;
    if (txFilter === 'in') return isIn;
    if (txFilter === 'hold') return isHold;
    if (txFilter.startsWith('card:')) {
      const wantedLast4 = txFilter.slice(5);
      const isCardTx = String(tx.kind || '').startsWith('card_') || (!tx.kind && tx.impact < 0 && !/^saque|^envio korepay/i.test(tx.description));
      return isCardTx && String(tx.cardLast4 || '').trim() === wantedLast4;
    }
    return true;
  });
  const recentTxs = showAllTxs ? filteredTxs : filteredTxs.slice(0, 12);

  const groupedRecentTxs = React.useMemo(() => {
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const yestKey = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(yest.getDate()).padStart(2, '0')}`;

    const todayLabels: Record<string, string> = {
      'pt-BR': 'Hoje', 'en-US': 'Today', es: 'Hoy', fr: 'Aujourd’hui', de: 'Heute', it: 'Oggi', ru: 'Сегодня'
    };
    const yestLabels: Record<string, string> = {
      'pt-BR': 'Ontem', 'en-US': 'Yesterday', es: 'Ayer', fr: 'Hier', de: 'Gestern', it: 'Ieri', ru: 'Вчера'
    };

    const groups: { key: string; label: string; items: typeof recentTxs }[] = [];
    const byKey = new Map<string, { key: string; label: string; items: typeof recentTxs }>();

    for (const tx of recentTxs) {
      const d = new Date(tx.timestamp);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      let g = byKey.get(key);
      if (!g) {
        let label: string;
        if (key === todayKey) {
          label = todayLabels[appLang] || 'Hoje';
        } else if (key === yestKey) {
          label = yestLabels[appLang] || 'Ontem';
        } else {
          const sameYear = d.getFullYear() === now.getFullYear();
          label = d.toLocaleDateString(appLang || 'pt-BR', {
            day: '2-digit',
            month: 'long',
            ...(sameYear ? {} : { year: 'numeric' })
          });
        }
        g = { key, label, items: [] };
        byKey.set(key, g);
        groups.push(g);
      }
      g.items.push(tx);
    }
    return groups;
  }, [recentTxs, appLang]);

  function handleDepositSuccess(amount: number) {
    setDepositBanner(true);
    logAction('success', `Depósito de ${amount} USDT creditado!`);
    onRefresh();
    setTimeout(() => setDepositBanner(false), 4000);
  }

  const needsEntryUnlock =
    !appUnlocked &&
    securityPrefs.requireBioOnOpen &&
    (securityPrefs.biometricEnabled || !!securityPrefs.pinHash);

  const markSessionUnlocked = () => {
    try { sessionStorage.setItem(`korepay_unlocked_${user.userId}`, '1'); } catch {}
    setAppUnlocked(true);
    setUnlockPin('');
    setUnlockErr('');
    setAutoBioFailed(false);
  };

  // Dispara biometria automaticamente ao abrir o app para quem tem biometria ativada
  React.useEffect(() => {
    if (!needsEntryUnlock || !securityPrefs.biometricEnabled || autoBioTriedRef.current) return;
    autoBioTriedRef.current = true;
    let cancelled = false;
    (async () => {
      setUnlockBusy(true);
      setUnlockErr('');
      const r = await verifyUserBiometric(user.userId, { ...securityPrefs, pinHash: undefined });
      if (cancelled) return;
      setUnlockBusy(false);
      if (r.ok) {
        markSessionUnlocked();
      } else {
        setAutoBioFailed(true);
        setUnlockErr(r.error || 'Autenticação biométrica cancelada.');
      }
    })();
    return () => { cancelled = true; };
  }, [needsEntryUnlock, securityPrefs.biometricEnabled, user.userId]);

  if (needsEntryUnlock) {
    return (
      <div
        style={{
          minHeight: '100vh',
          position: 'relative',
          color: '#FFFFFF',
          backgroundColor: '#09090B',
          backgroundImage: `linear-gradient(180deg, rgba(9,9,11,0.58) 0%, rgba(9,9,11,0.78) 55%, rgba(9,9,11,0.95) 100%), url('/partner-bg.jpg')`,
          backgroundSize: 'cover',
          backgroundPosition: '76% center',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: 'clamp(28px, 6vw, 48px) 24px 36px',
          boxSizing: 'border-box'
        }}
      >
        {/* Top Logo Oficial */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', maxWidth: 420, width: '100%', margin: '0 auto' }}>
          <img src="/korepay-logo.png" alt="KorePay" style={{ height: 32, width: 'auto', objectFit: 'contain' }} />
          <span style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: 11.5,
            fontWeight: 600,
            color: 'rgba(255,255,255,0.72)',
            padding: '5px 11px',
            borderRadius: 999,
            background: 'rgba(9,9,11,0.5)',
            backdropFilter: 'blur(10px)',
            border: '1px solid rgba(255,255,255,0.12)'
          }}>
            <Lock size={11} /> Protegido
          </span>
        </div>

        {/* Center Glass Unlock Block */}
        <div style={{ maxWidth: 380, width: '100%', margin: 'auto', textAlign: 'center' }}>
          {/* Avatar + Biometric Halo */}
          <div style={{ position: 'relative', width: 88, height: 88, margin: '0 auto 18px' }}>
            <div style={{
              width: 88,
              height: 88,
              borderRadius: '50%',
              overflow: 'hidden',
              background: 'rgba(255,107,43,0.18)',
              border: '2px solid rgba(255,255,255,0.22)',
              backdropFilter: 'blur(12px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 16px 42px rgba(0,0,0,0.45)',
              fontSize: 30,
              fontWeight: 800,
              color: '#fff'
            }}>
              {avatarUrl ? (
                <img src={avatarUrl} alt={displayUsername} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <Fingerprint size={40} color="#FF6B2B" />
              )}
            </div>
            {avatarUrl && (
              <div style={{
                position: 'absolute',
                right: -4,
                bottom: -4,
                width: 34,
                height: 34,
                borderRadius: '50%',
                background: '#FF6B2B',
                border: '3px solid #09090B',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 4px 12px rgba(255,107,43,0.45)'
              }}>
                <Fingerprint size={17} color="#FFFFFF" />
              </div>
            )}
          </div>

          <h1 style={{ fontSize: 28, fontWeight: 700, letterSpacing: '-0.03em', margin: '0 0 6px', color: '#FFFFFF' }}>
            Olá, {displayUsername}
          </h1>
          <p style={{ fontSize: 14.5, color: 'rgba(255,255,255,0.72)', margin: '0 0 28px', lineHeight: 1.5 }}>
            Confirme com sua biometria ou PIN para acessar sua conta KorePay.
          </p>

          <div style={{
            background: 'rgba(17, 18, 22, 0.72)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 24,
            padding: 20,
            boxShadow: '0 24px 60px rgba(0,0,0,0.55)'
          }}>
            {securityPrefs.biometricEnabled && !autoBioFailed ? (
              <div style={{
                padding: '14px 12px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 10,
                color: 'rgba(255,255,255,0.85)',
                fontSize: 14.5,
                fontWeight: 600
              }}>
                <Fingerprint size={26} color="#FF6B2B" />
                <span>Aguardando biometria...</span>
              </div>
            ) : (
              <>
                {securityPrefs.biometricEnabled && (
                  <button
                    type="button"
                    disabled={unlockBusy}
                    onClick={async () => {
                      setUnlockErr('');
                      setUnlockBusy(true);
                      const r = await verifyUserBiometric(user.userId, { ...securityPrefs, pinHash: undefined });
                      setUnlockBusy(false);
                      if (r.ok) markSessionUnlocked();
                      else setUnlockErr(r.error || 'Falha na biometria.');
                    }}
                    style={{
                      width: '100%',
                      height: 54,
                      borderRadius: 999,
                      border: 'none',
                      background: '#FFFFFF',
                      color: '#09090B',
                      fontSize: 15,
                      fontWeight: 700,
                      cursor: unlockBusy ? 'wait' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 9,
                      boxShadow: '0 10px 28px rgba(0,0,0,0.35)',
                      marginBottom: securityPrefs.pinHash ? 14 : 0
                    }}
                  >
                    <Fingerprint size={20} />
                    {unlockBusy ? 'Verificando...' : 'Tentar Biometria novamente'}
                  </button>
                )}

                {securityPrefs.pinHash && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setUnlockErr('');
                      const ok = await verifyPin6(user.userId, unlockPin, securityPrefs.pinHash);
                      if (ok) markSessionUnlocked();
                      else setUnlockErr('PIN incorreto. Tente novamente.');
                    }}
                    style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
                  >
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="PIN de 6 dígitos"
                      value={unlockPin}
                      onChange={(e) => setUnlockPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      style={{
                        width: '100%',
                        height: 50,
                        borderRadius: 14,
                        border: '1px solid rgba(255,255,255,0.16)',
                        background: 'rgba(9,9,11,0.72)',
                        color: '#FAFAFA',
                        textAlign: 'center',
                        fontSize: 20,
                        fontWeight: 700,
                        letterSpacing: '0.28em',
                        boxSizing: 'border-box',
                        outline: 'none'
                      }}
                    />
                    <button
                      type="submit"
                      disabled={unlockPin.length !== 6}
                      style={{
                        width: '100%',
                        height: 50,
                        borderRadius: 999,
                        border: 'none',
                        background: unlockPin.length === 6 ? '#FF6B2B' : 'rgba(255,255,255,0.08)',
                        color: unlockPin.length === 6 ? '#FFFFFF' : 'rgba(255,255,255,0.4)',
                        fontSize: 14.5,
                        fontWeight: 700,
                        cursor: unlockPin.length === 6 ? 'pointer' : 'not-allowed'
                      }}
                    >
                      Entrar com PIN
                    </button>
                  </form>
                )}
              </>
            )}

            {unlockErr && (
              <div style={{ marginTop: 12, fontSize: 12.5, color: '#FCA5A5', fontWeight: 500 }}>{unlockErr}</div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div style={{ textAlign: 'center' }}>
          <button
            type="button"
            onClick={onLogout}
            style={{
              background: 'none',
              border: 'none',
              color: 'rgba(255,255,255,0.6)',
              fontSize: 13,
              cursor: 'pointer',
              textDecoration: 'underline',
              textUnderlineOffset: 3
            }}
          >
            Sair / Trocar de conta
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="kast-backdrop">
      <div className="kast-phone-frame" style={{ background: '#090909' }}>
        
        <div className="kast-dynamic-island" style={{ zIndex: 10 }} />

        <div
          className="kast-screen tab-slide-fade"
          style={{
            zIndex: 2,
            display: 'flex',
            flexDirection: 'column',
            ...(tab === 'assistant' ? { overflowY: 'hidden' } : {}),
          }}
        >

          {/* ── Tab Header for Non-Home Screens ── */}
          {tab !== 'home' ? (
            <div className="kast-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: tab === 'assistant' ? 12 : 22, flexShrink: 0, zIndex: 10 }}>
              <button 
                type="button"
                onClick={() => {
                  if (tab === 'account' && accountView !== 'MENU') {
                    setAccountView('MENU');
                  } else {
                    setTab('home');
                  }
                }}
                style={{
                  width: 36, height: 36, borderRadius: '50%',
                  background: '#171717', border: '1px solid #2A2A2A',
                  color: '#FAFAFA', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  transition: 'background 0.15s', flexShrink: 0
                }}
              >
                <ChevronLeft size={18} />
              </button>
              
              <div style={{ fontSize: 17, fontWeight: 600, color: '#FAFAFA', letterSpacing: '-0.01em', textAlign: 'center', flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                {tab === 'assistant' ? (
                  <>
                    <span style={{ fontSize: 15.5, fontWeight: 600 }}>Assistente</span>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 10.5,
                        fontWeight: 500,
                        color: '#8E939E',
                        background: 'rgba(255,255,255,0.045)',
                        border: '1px solid rgba(255,255,255,0.08)',
                        borderRadius: 999,
                        padding: '2px 8px',
                      }}
                    >
                      <Lock size={9.5} />
                      <span>Privado</span>
                    </span>
                  </>
                ) : (
                  {
                    deposit: 'Receber USDT',
                    withdraw: 'Pagar / Enviar',
                    insights: 'Insights financeiros',
                    card: 'Cartões',
                    account: accountView === 'MENU' ? 'Minha conta' : 'Configurações'
                  }[tab]
                )}
              </div>

              {tab === 'insights' ? (
                <button
                  type="button"
                  onClick={() => openSettings('MENU')}
                  style={{
                    width: 36, height: 36, borderRadius: '50%',
                    background: '#171717', border: '1px solid #2A2A2A',
                    color: '#FAFAFA', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    flexShrink: 0
                  }}
                  title="Configurações"
                >
                  <Settings size={15} />
                </button>
              ) : tab === 'assistant' && assistantHasMessages ? (
                <button
                  type="button"
                  onClick={() => setAssistantResetSignal((n) => n + 1)}
                  style={{
                    width: 36, height: 36, borderRadius: '50%',
                    background: '#171717', border: '1px solid #2A2A2A',
                    color: '#A1A1AA', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    flexShrink: 0
                  }}
                  title="Nova conversa"
                >
                  <RotateCcw size={14} />
                </button>
              ) : (
                <div style={{ width: 36, flexShrink: 0 }} />
              )}
            </div>
          ) : (
            /* ── Header for Home Screen (Avatar + Minha conta + Currency + Engrenagem) ── */
            <div className="kast-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, zIndex: 10 }}>
              <div
                onClick={() => setTab('account')}
                style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1, marginRight: 8, cursor: 'pointer' }}
                title="Acessar Minha conta"
              >
                {/* User Avatar */}
                <div style={{ position: 'relative', flexShrink: 0 }}>
                  <div style={{
                    width: 38, height: 38, borderRadius: '50%',
                    background: '#171717',
                    border: '1px solid #2A2A2A',
                    overflow: 'hidden',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 13, fontWeight: 600, color: '#FAFAFA'
                  }}>
                    {avatarUrl ? (
                      <img src={avatarUrl} alt={displayUsername} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      initials
                    )}
                  </div>
                  <div style={{
                    position: 'absolute', bottom: 0, right: 0,
                    width: 9, height: 9, borderRadius: '50%',
                    background: '#22C55E', border: '2px solid #090909'
                  }} />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
                  <span style={{ fontSize: 14.5, fontWeight: 600, color: '#FAFAFA', letterSpacing: '-0.01em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {displayUsername}
                  </span>
                  <span style={{ fontSize: 11.5, color: '#8C929C', display: 'inline-flex', alignItems: 'center', gap: 3, marginTop: 1 }}>
                    Minha conta <ChevronDown size={12} />
                  </span>
                </div>
              </div>
              
              {/* Right Controls: USD/BRL Toggle + Settings Gear */}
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
                    boxSizing: 'border-box'
                  }}
                  title="Alternar moeda de visualização (USD / BRL)"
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
                          background: active ? '#FF6B2B' : 'transparent',
                          color: active ? '#ffffff' : '#8c929c',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        {cur}
                      </button>
                    );
                  })}
                </div>
                <button 
                  type="button"
                  onClick={() => openSettings('MENU')} 
                  style={iconBtnStyle} 
                  aria-label="Configurações"
                  title="Configurações"
                >
                  <Settings size={15} />
                </button>
              </div>
            </div>
          )}

          {/* ══════════════════════════ HOME ══════════════════════════ */}
          {tab === 'home' && (
            <div key="tab-home" style={{ display: 'flex', flexDirection: 'column', flex: 1, paddingBottom: 100 }} className={`hide-scrollbar ${tabAnimClass}`}>

              {/* Balance centralizado */}
              <div style={{ textAlign: 'center', marginBottom: 20, zIndex: 5 }}>
                <div style={{ fontSize: 13, color: '#71717A', marginBottom: 8, fontWeight: 400 }}>
                  {dict.availableBalance} · {displayCurrency}
                </div>
                
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  {hideBalance ? (
                    <span style={{ fontSize: 36, fontWeight: 600, letterSpacing: 4, color: '#71717A' }}>••••••</span>
                  ) : balanceLoading ? (
                    <span style={{ fontSize: 36, fontWeight: 600, color: '#71717A' }}>···</span>
                  ) : (
                    <AnimatedBalance
                      value={displayCurrency === 'BRL' ? available * usdBrlRate : available}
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
                {displayCurrency === 'BRL' && !hideBalance && !balanceLoading && (
                  <div style={{ fontSize: 11.5, color: '#71717A', marginTop: 6 }}>
                    ≈ ${available.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT · 1 USD = R$ {usdBrlRate.toFixed(2).replace('.', ',')}
                  </div>
                )}
              </div>

              {/* ── Pendências da conta (KYC pendente ou etapas em falta) ── */}
              {(() => {
                const normalizedKyc = String(kycStatus || 'PENDING').toUpperCase();
                const hasProfile = isCleanHandle(userUsername) && !!userFullName.trim() && isRealEmail(user.email);
                const hasTerms = Boolean(user.agreementsAccepted || localTermsAccepted || normalizedKyc === 'APPROVED');
                const hasKyc = normalizedKyc === 'APPROVED';
                if (hasProfile && hasTerms && hasKyc) return null;

                const isInReview = normalizedKyc === 'REVIEW' || normalizedKyc === 'UNDER_REVIEW' || normalizedKyc === 'IN_REVIEW';
                const isRejected = normalizedKyc === 'REJECTED';
                const completedCount = (hasProfile && hasTerms ? 1 : 0) + (hasKyc ? 1 : 0);

                const missingItems: Array<{ label: string; onFix: () => void }> = [];
                if (!hasProfile || !hasTerms) {
                  missingItems.push({
                    label: !isRealEmail(user.email)
                      ? 'Confirmar e-mail'
                      : !isCleanHandle(userUsername)
                        ? 'Definir @usuário'
                        : 'Completar cadastro e termos',
                    onFix: () => setShowUsernameModal(true),
                  });
                }
                if (!hasKyc) {
                  missingItems.push({
                    label: isInReview
                      ? 'KYC em análise'
                      : isRejected
                        ? 'Reenviar verificação (KYC)'
                        : 'Verificação de identidade (KYC)',
                    onFix: () => (onStartKYC ? onStartKYC() : setTab('card')),
                  });
                }

                const primaryAction = missingItems[0]?.onFix || (() => (onStartKYC ? onStartKYC() : setTab('card')));
                const eyebrow = !hasProfile || !hasTerms ? 'Cadastro pendente' : 'Cartão Visa · KYC';
                const title = !hasProfile || !hasTerms
                  ? 'Complete o que falta na conta'
                  : isInReview
                    ? 'Verificação em análise'
                    : isRejected
                      ? 'Verificação recusada'
                      : 'Verifique sua identidade';
                const subtitle = !hasProfile || !hasTerms
                  ? 'Finalize seu perfil e aceite os termos para ativar todos os recursos'
                  : isInReview
                    ? 'Aguardando aprovação da emissora para liberar seu cartão'
                    : isRejected
                      ? 'Verifique os detalhes da solicitação ou fale com o suporte'
                      : 'Libere a emissão do seu cartão internacional';

                return (
                  <div
                    onClick={primaryAction}
                    style={{
                      background: '#171717',
                      border: '1px solid #2A2A2A',
                      borderRadius: '18px',
                      padding: '16px 18px',
                      marginBottom: '22px',
                      cursor: 'pointer',
                      transition: 'background 0.15s ease',
                      position: 'relative',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', gap: 10 }}>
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
                            color: isRejected ? '#EF4444' : '#FF6B2B',
                            flexShrink: 0,
                          }}
                        >
                          {isInReview ? <Clock size={20} /> : <ShieldCheck size={20} />}
                        </div>
                        <div style={{ textAlign: 'left', minWidth: 0 }}>
                          <div style={{ fontSize: '12px', fontWeight: 500, color: isRejected ? '#EF4444' : '#FF6B2B' }}>
                            {eyebrow}
                          </div>
                          <div style={{ fontSize: '15px', fontWeight: 600, color: '#FAFAFA', letterSpacing: '-0.01em', marginTop: '1px' }}>
                            {title}
                          </div>
                          <div style={{ fontSize: '12.5px', color: '#A1A1AA', marginTop: '2px' }}>
                            {subtitle}
                          </div>
                        </div>
                      </div>

                      <div
                        style={{
                          width: '32px',
                          height: '32px',
                          borderRadius: '50%',
                          background: '#242424',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#A1A1AA',
                          flexShrink: 0,
                        }}
                      >
                        <ChevronRight size={16} />
                      </div>
                    </div>

                    {/* O que falta (chips clicáveis) */}
                    {missingItems.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                        {missingItems.map((item) => (
                          <button
                            key={item.label}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              item.onFix();
                            }}
                            style={{
                              background: 'rgba(255, 107, 43, 0.1)',
                              border: '1px solid rgba(255, 107, 43, 0.28)',
                              borderRadius: '999px',
                              padding: '4px 10px',
                              fontSize: '11.5px',
                              fontWeight: 500,
                              color: '#FDBA74',
                              cursor: 'pointer',
                            }}
                          >
                            Falta: {item.label}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Steps Progress Bar */}
                    <div style={{ display: 'flex', gap: '6px', marginBottom: '7px' }}>
                      <div style={{ flex: 1, height: '4px', borderRadius: '2px', background: hasProfile && hasTerms ? '#FF6B2B' : '#242424' }} />
                      <div style={{ flex: 1, height: '4px', borderRadius: '2px', background: hasKyc ? '#FF6B2B' : '#242424' }} />
                    </div>
                    <div style={{ fontSize: '12px', fontWeight: 400, color: '#71717A', textAlign: 'left' }}>
                      {completedCount} de 2 etapas concluídas
                    </div>
                  </div>
                );
              })()}

              {/* 3 Circular Action Buttons: Receber, Pagar, Cartão */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 24, zIndex: 5, padding: '0 8px' }}>
                {/* 1. Receber */}
                <div className="quick-action-col" onClick={() => setTab('deposit')}>
                  <div className="quick-action-circle-btn">
                    <ArrowDownLeft size={20} color="#ffffff" />
                  </div>
                  <span className="quick-action-label">{dict.receive}</span>
                </div>

                {/* 2. Pagar */}
                <div className="quick-action-col" onClick={() => setTab('withdraw')}>
                  <div className="quick-action-circle-btn">
                    <ArrowUpRight size={20} color="#ffffff" />
                  </div>
                  <span className="quick-action-label">{dict.pay}</span>
                </div>

                {/* 3. Cartão */}
                <div className="quick-action-col" onClick={() => setTab('card')}>
                  <div className="quick-action-circle-btn">
                    <CreditCard size={20} color="#ffffff" />
                  </div>
                  <span className="quick-action-label">{dict.card}</span>
                </div>
              </div>

              {/* ── Bloco Duplo Dividido ao Meio: Cartão Visa USDT | Convidar pessoas ── */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 10,
                  marginBottom: 20,
                  zIndex: 5,
                }}
              >
                {/* Metade Esquerda: Cartão Visa USDT */}
                <button
                  type="button"
                  onClick={() => setTab('card')}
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
                    transition: 'background 0.15s ease',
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
                      Cartão Visa USDT
                    </div>
                    <div style={{ fontSize: 12, color: '#8C929C', marginTop: 2 }}>
                      {String(kycStatus || '').toUpperCase() === 'APPROVED' ? 'Gerenciar cartão' : 'Liberar cartão'}
                    </div>
                  </div>
                </button>

                {/* Metade Direita: Convidar pessoas (abre popup de convite) */}
                <button
                  type="button"
                  onClick={() => setShowReferralSheet(true)}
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
                    transition: 'background 0.15s ease',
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
                    <span style={{ fontSize: 13, fontWeight: 700, color: '#FF6B2B', fontVariantNumeric: 'tabular-nums' }}>
                      {referralLoading && !referralSummary
                        ? '…'
                        : `${referralSummary?.referralsCount ?? 0}/${referralSummary?.goal ?? 10}`}
                    </span>
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#FAFAFA', letterSpacing: '-0.01em' }}>
                      Convidar pessoas
                    </div>
                    <div style={{ fontSize: 12, color: '#8C929C', marginTop: 2 }}>
                      Seu código de convite
                    </div>
                  </div>
                </button>
              </div>

              {/* Deposit Banner */}
              {depositBanner && (
                <div style={{ padding: '10px 14px', marginBottom: 16, background: 'rgba(34, 197, 94, 0.1)', border: '1px solid rgba(34, 197, 94, 0.25)', borderRadius: 14, color: '#22C55E', fontSize: 13, fontWeight: 500, animation: 'fadeIn 0.3s ease' }}>
                  Recebimento creditado com sucesso.
                </div>
              )}

              {/* Transactions Container */}
              <div className="transactions-panel">
                <div className="transactions-header-row" style={{ marginBottom: 10 }}>
                  <span className="transactions-title">{dict.transactionsTitle}</span>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: '#8c929c' }}>
                    {filteredTxs.length > 0 ? `${filteredTxs.length} registro${filteredTxs.length > 1 ? 's' : ''}` : ''}
                  </span>
                </div>

                {/* Quick Filter Pills: Todas · Saídas · Entradas · Cartões Visa */}
                <div style={{ display: 'flex', gap: 8, marginBottom: 18, overflowX: 'auto', paddingBottom: 4, alignItems: 'center' }} className="hide-scrollbar">
                  {[
                    { id: 'all', label: dict.filterAll },
                    { id: 'out', label: dict.filterOut },
                    { id: 'in', label: dict.filterIn }
                  ].map((f) => {
                    const active = txFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => { setTxFilter(f.id); setShowAllTxs(false); }}
                        style={{
                          padding: '7px 14px',
                          borderRadius: '999px',
                          fontSize: '12px',
                          fontWeight: 500,
                          whiteSpace: 'nowrap',
                          cursor: 'pointer',
                          transition: 'all 0.15s',
                          background: active ? '#242424' : 'rgba(255,255,255,0.03)',
                          color: active ? '#FAFAFA' : '#8c929c',
                          border: active ? '1px solid #3f3f46' : '1px solid rgba(255,255,255,0.06)',
                          flexShrink: 0
                        }}
                      >
                        {f.label}
                      </button>
                    );
                  })}

                  {availableCardLast4s.map((last4) => {
                    const filterId = `card:${last4}`;
                    const active = txFilter === filterId;
                    return (
                      <button
                        key={filterId}
                        type="button"
                        onClick={() => { setTxFilter(active ? 'all' : filterId); setShowAllTxs(false); }}
                        data-no-translate="true"
                        style={{
                          padding: '6px 12px 6px 8px',
                          borderRadius: '999px',
                          fontSize: '12px',
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                          cursor: 'pointer',
                          transition: 'all 0.15s',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          background: active ? 'rgba(255, 107, 43, 0.14)' : 'rgba(255,255,255,0.03)',
                          color: active ? '#FAFAFA' : '#A1A1AA',
                          border: active ? '1px solid rgba(255, 107, 43, 0.5)' : '1px solid rgba(255,255,255,0.08)',
                          flexShrink: 0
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
                            height: 16
                          }}
                        >
                          <img
                            src="/visa-logo.png"
                            alt="Visa"
                            style={{ height: 9, width: 'auto', display: 'block' }}
                          />
                        </span>
                        <span style={{ fontFamily: 'monospace', letterSpacing: '0.03em' }}>
                          •••• {last4}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                  {groupedRecentTxs.length > 0 ? (
                    <>
                      {groupedRecentTxs.map((group) => (
                        <div key={group.key} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '0 4px'
                            }}
                          >
                            <span
                              style={{
                                fontSize: 11.5,
                                fontWeight: 700,
                                color: '#8c929c',
                                textTransform: 'uppercase',
                                letterSpacing: '0.05em'
                              }}
                            >
                              {group.label}
                            </span>
                            <span style={{ fontSize: 11, color: '#52525b', fontWeight: 500 }}>
                              {group.items.length}
                            </span>
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                            {group.items.map(tx => {
                              const isIn = tx.impact > 0 || tx.kind === 'deposit' || tx.kind === 'card_refund';
                              const isWithdraw = tx.kind === 'withdraw' || /^saque|^envio korepay|^transfer/i.test(tx.description);
                              const isHold = tx.status === 'HOLD' || tx.badge === 'Hold';
                              const isCardTx = !isIn && !isWithdraw;

                              const date = new Date(tx.timestamp);
                              const timeStr = date.toLocaleTimeString(appLang || 'pt-BR', { hour: '2-digit', minute: '2-digit' });

                              const displayAmount = typeof tx.displayAmount === 'number' && tx.displayAmount > 0
                                ? tx.displayAmount
                                : Math.abs(tx.impact);

                              const brlNote = (tx.localCurrency === 'BRL' && typeof tx.localAmount === 'number' && tx.localAmount > 0)
                                ? ` · R$ ${tx.localAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                : '';

                              const rawSub = (tx.subtitle || '').replace(/\s*·\s*Hold\b/i, '').trim();
                              const cardTag = isCardTx && tx.cardLast4 ? `•••• ${tx.cardLast4}` : '';
                              const baseSub = cardTag
                                ? `Visa ${cardTag}`
                                : (rawSub || (isIn ? 'Entrada' : isWithdraw ? 'Saída' : 'Cartão Visa'));
                              const subtitleText = `${baseSub}${brlNote} · ${timeStr}`;

                              return (
                                <div
                                  key={tx.id}
                                  className="transactions-row-item"
                                  onClick={() => setSelectedTx(tx)}
                                  role="button"
                                  tabIndex={0}
                                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setSelectedTx(tx); }}
                                  style={{
                                    cursor: 'pointer',
                                    padding: '13px 14px',
                                    borderRadius: 16,
                                    background: 'rgba(255, 255, 255, 0.028)',
                                    border: '1px solid rgba(255, 255, 255, 0.06)',
                                    borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
                                    gap: 13
                                  }}
                                >
                                  {isIn || isWithdraw ? (
                                    <div
                                      className="transactions-logo-circle"
                                      style={{
                                        borderRadius: '50%',
                                        background: isIn
                                          ? 'rgba(16, 185, 129, 0.12)'
                                          : 'rgba(239, 68, 68, 0.12)',
                                        borderColor: isIn
                                          ? 'rgba(16, 185, 129, 0.28)'
                                          : 'rgba(239, 68, 68, 0.28)'
                                      }}
                                    >
                                      {isIn ? (
                                        <ArrowDownLeft size={16} color="#10b981" />
                                      ) : (
                                        <ArrowUpRight size={16} color="#ef4444" />
                                      )}
                                    </div>
                                  ) : (
                                    <MerchantAvatar description={tx.description} size={40} />
                                  )}

                                  <div style={{ flex: 1, minWidth: 0, textAlign: 'left', paddingRight: 8 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                      <span
                                        className="transactions-meta-title"
                                        style={{
                                          overflow: 'hidden',
                                          textOverflow: 'ellipsis',
                                          whiteSpace: 'nowrap',
                                          color: '#ffffff'
                                        }}
                                      >
                                        {tx.description}
                                      </span>
                                    </div>
                                    <div className="transactions-meta-sub" style={{ marginTop: 4 }}>
                                      {subtitleText}
                                    </div>
                                  </div>

                                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                                    <div style={{ textAlign: 'right' }}>
                                      <div
                                        className="transactions-amount-val"
                                        style={{
                                          color: isIn ? '#10b981' : '#ffffff'
                                        }}
                                      >
                                        {isIn ? '+' : '-'}
                                        {displayCurrency === 'BRL'
                                          ? `R$ ${(displayAmount * usdBrlRate).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                          : `$${displayAmount.toFixed(2)}`}
                                      </div>
                                      <div
                                        style={{
                                          fontSize: 9.5,
                                          color: isIn ? '#34d399' : '#8c929c',
                                          fontWeight: 700,
                                          marginTop: 2
                                        }}
                                      >
                                        {isHold ? `${dict.debited} · ${displayCurrency}` : displayCurrency}
                                      </div>
                                    </div>
                                    <ChevronRight size={14} color="rgba(255, 255, 255, 0.28)" />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}

                      {filteredTxs.length > 12 && (
                        <button
                          type="button"
                          onClick={() => setShowAllTxs(!showAllTxs)}
                          style={{
                            marginTop: 4,
                            width: '100%',
                            padding: '12px',
                            borderRadius: '14px',
                            background: 'rgba(255, 255, 255, 0.03)',
                            border: '1px solid rgba(255, 255, 255, 0.08)',
                            color: '#ff884d',
                            fontSize: '12.5px',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          {showAllTxs ? 'Mostrar menos' : `Ver todo o histórico (${filteredTxs.length})`}
                        </button>
                      )}
                    </>
                  ) : (
                    <div style={{ textAlign: 'center', padding: '28px 16px', color: '#717782' }}>
                      <div style={{ fontSize: '24px', marginBottom: '8px' }}>💳</div>
                      <div style={{ fontSize: '13px', fontWeight: 700, color: '#fff', marginBottom: '4px' }}>
                        Nenhum registro neste filtro
                      </div>
                      <div style={{ fontSize: '11px', color: '#717782', lineHeight: 1.5, maxWidth: '240px', margin: '0 auto' }}>
                        As despesas aprovadas, tentativas recusadas e depósitos aparecerão aqui em tempo real.
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ══════════════════════════ DEPOSIT ══════════════════════════ */}
          {tab === 'deposit' && (
            <div key="tab-deposit" className={tabAnimClass} style={{ paddingBottom: 100 }}>
              <DepositPanel
                userId={user.userId}
                userAddress={user.solanaAddress}
                tronAddress={user.tronAddress}
                username={userUsername}
                fullName={userFullName}
                userEmail={user.email}
                avatarUrl={avatarUrl}
                onDepositSuccess={handleDepositSuccess}
              />
            </div>
          )}

          {/* ══════════════════════════ WITHDRAW ══════════════════════════ */}
          {tab === 'withdraw' && (
            <div key="tab-withdraw" className={tabAnimClass} style={{ paddingBottom: 100 }}>
              <WithdrawPanel
                userId={user.userId}
                availableBalance={available}
                transactions={ledger.transactions}
                userName={userFullName || displayUsername}
                securityPrefs={securityPrefs}
                onWithdrawSuccess={() => { onRefresh(); }}
                onGoHome={() => { onRefresh(); setTab('home'); }}
                logAction={logAction}
              />
            </div>
          )}

          {/* ══════════════════════════ INSIGHTS ══════════════════════════ */}
          {tab === 'insights' && featureFlags.insights && (
            <div key="tab-insights" className={tabAnimClass}>
              <InsightsPanel
                transactions={ledger.transactions}
                displayCurrency={displayCurrency}
                usdBrlRate={usdBrlRate}
              />
            </div>
          )}

          {/* ══════════════════════════ ASSISTANT IA (BETA OPT-IN) ══════════════════════════ */}
          {featureFlags.assistant && (
            <div
              key="tab-assistant"
              className={tab === 'assistant' ? tabAnimClass : undefined}
              style={{
                display: tab === 'assistant' ? 'flex' : 'none',
                flexDirection: 'column',
                flex: 1,
                minHeight: 0,
              }}
            >
              <AssistantPanel
                username={userUsername || user.username || 'usuario'}
                fullName={userFullName}
                avatarUrl={avatarUrl}
                displayCurrency={displayCurrency}
                usdBrlRate={usdBrlRate}
                resetSignal={assistantResetSignal}
                onHasMessagesChange={setAssistantHasMessages}
                onLoadingChange={setAssistantLoading}
                onNavigateTab={(target) => setTab(target)}
              />
            </div>
          )}

          {/* ══════════════════════════ CARD ══════════════════════════ */}
          {tab === 'card' && (
            <div key="tab-card" className={tabAnimClass} style={{ paddingBottom: 112 }}>
              <RainCardPanel
                userWallet={{ 
                  userId: user.userId,
                  address: user.solanaAddress, 
                  email: user.email,
                  username: user.username,
                  fullName: user.fullName
                } as any}
                logAction={logAction}
                kycStatus={kycStatus}
                onStartKYC={onStartKYC}
                onBack={() => setTab('home')}
              />
            </div>
          )}

          {/* ══════════════════════════ ACCOUNT ══════════════════════════ */}
          {tab === 'account' && (
            <div key="tab-account" className={tabAnimClass}>
              <ProfileDrawer
                embedded
                open={true}
                initialView={accountView}
                onViewChange={setAccountView}
                onClose={() => setAccountView('MENU')}
                userId={user.userId}
                kycStatus={kycStatus}
                onStartKYC={onStartKYC}
                fullName={userFullName}
                username={userUsername}
                email={user.email}
                lang={appLang}
                onLangChange={handleLangChange}
                displayCurrency={displayCurrency}
                onDisplayCurrencyChange={setDisplayCurrency}
                avatarUrl={avatarUrl}
                onAvatarChange={setAvatarUrl}
                securityPrefs={securityPrefs}
                onSecurityPrefsChange={setSecurityPrefs}
                referralSummary={referralSummary}
                referralLoading={referralLoading}
                onOpenReferralSheet={() => setShowReferralSheet(true)}
                logAction={logAction}
                onProfileSaved={({ fullName: nextName, username: nextUn }) => {
                  setUserFullName(nextName);
                  setUserUsername(nextUn);
                  user.fullName = nextName;
                  user.username = nextUn;
                  onUserUpdated?.({ fullName: nextName, username: nextUn });
                }}
                onLogout={onLogout}
              />
            </div>
          )}

        </div>

        <FloatingBottomDock
          active={tab}
          onChange={setTab}
          lang={appLang}
          showInsights={featureFlags.insights}
          showAssistant={featureFlags.assistant}
          assistantLoading={assistantLoading}
        />
      </div>

      {/* ── Configurações / Perfil Modal ── */}
      <ProfileDrawer
        open={showProfileDrawer}
        initialView={settingsView}
        onClose={() => setShowProfileDrawer(false)}
        userId={user.userId}
        kycStatus={kycStatus}
        onStartKYC={onStartKYC}
        fullName={userFullName}
        username={userUsername}
        email={user.email}
        lang={appLang}
        onLangChange={handleLangChange}
        displayCurrency={displayCurrency}
        onDisplayCurrencyChange={setDisplayCurrency}
        avatarUrl={avatarUrl}
        onAvatarChange={setAvatarUrl}
        securityPrefs={securityPrefs}
        onSecurityPrefsChange={setSecurityPrefs}
        referralSummary={referralSummary}
        referralLoading={referralLoading}
        onOpenReferralSheet={() => setShowReferralSheet(true)}
        logAction={logAction}
        onProfileSaved={({ fullName: nextName, username: nextUn }) => {
          setUserFullName(nextName);
          setUserUsername(nextUn);
          user.fullName = nextName;
          user.username = nextUn;
          onUserUpdated?.({ fullName: nextName, username: nextUn });
        }}
        onLogout={onLogout}
      />

      <ReferralBottomSheet
        open={showReferralSheet}
        onClose={() => setShowReferralSheet(false)}
        summary={referralSummary}
        loading={referralLoading}
        logAction={logAction}
      />

      {showUsernameModal && (
        <OnboardingFlow
          userId={user.userId}
          initialFullName={userFullName || initialFullName}
          initialEmail={isRealEmail(user.email) ? user.email : initialEmail}
          initialUsername={userUsername || initialUsername}
          hasValidProfile={isCleanHandle(user.username) && isRealEmail(user.email) && !!initialFullName}
          emailOnlyMode={
            isCleanHandle(user.username) &&
            !isRealEmail(user.email) &&
            Boolean(user.agreementsAccepted || kycStatus === 'APPROVED')
          }
          onLogout={onLogout}
          onComplete={({ fullName: nextName, email: nextEmail, username: nextHandle }) => {
            setUserUsername(nextHandle);
            setUserFullName(nextName);
            user.username = nextHandle;
            user.fullName = nextName;
            user.email = nextEmail;
            user.agreementsAccepted = true;
            setLocalTermsAccepted(true);
            onUserUpdated?.({
              fullName: nextName,
              email: nextEmail,
              username: nextHandle,
              agreementsAccepted: true
            });
            setShowUsernameModal(false);
            logAction('success', `Bem-vindo, @${nextHandle}! Conta ativada com sucesso.`);
          }}
        />
      )}

      {/* ── Passkey / Device Registration Modal (Hidden in Telegram/iframe) ── */}
      {!showUsernameModal && !userHasPasskey && !isTelegramOrIframe && (
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(9, 9, 9, 0.85)', backdropFilter: 'blur(12px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '24px', zIndex: 99998, animation: 'fadeIn 0.2s ease-out'
        }}>
          <div style={{
            background: '#171717',
            border: '1px solid #2A2A2A',
            borderRadius: '24px', padding: '28px 24px',
            width: '100%', maxWidth: '340px', textAlign: 'center',
            boxShadow: '0 24px 48px rgba(0, 0, 0, 0.65)'
          }}>
            <div style={{
              width: '48px', height: '48px', borderRadius: '14px',
              background: '#242424', border: '1px solid #363636',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 18px', fontSize: '20px', color: '#FF6B2B'
            }}>
              <ShieldCheck size={22} />
            </div>

            <h3 style={{ fontSize: '18px', fontWeight: 600, color: '#FAFAFA', margin: '0 0 8px' }}>Dispositivo confiável</h3>
            <p style={{ fontSize: '13px', color: '#A1A1AA', lineHeight: 1.5, margin: '0 0 24px' }}>
              Ative a biometria do dispositivo (Face ID, Touch ID ou PIN) para acesso rápido e seguro.
            </p>

            {passkeyError && (
              <p style={{ fontSize: '11px', color: '#ff3344', margin: '0 0 16px', fontWeight: 500 }}>
                ⚠️ {passkeyError}
              </p>
            )}

            <button
              onClick={async () => {
                setPasskeyLoading(true);
                setPasskeyError('');
                try {
                  // 1. Get registration options from backend
                  const optRes = await fetch('/api/sumsub-gateway', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'webauthn-register-options', userId: user.userId, email: user.email })
                  });
                  const options = await optRes.json();
                  if (!optRes.ok) throw new Error(options.error || 'Erro ao iniciar registro de passkey.');

                  // 2. start registration with browser WebAuthn API
                  const { startRegistration } = await import('@simplewebauthn/browser');
                  const regResult = await startRegistration({ optionsJSON: options });

                  // 3. verify registration response on backend
                  const verRes = await fetch('/api/sumsub-gateway', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'webauthn-verify-registration', userId: user.userId, credential: regResult })
                  });
                  const verData = await verRes.json();
                  if (!verRes.ok) throw new Error(verData.error || 'Erro ao salvar credencial.');

                  setUserHasPasskey(true);
                  // Update parent session as well
                  user.hasPasskey = true;
                  logAction('success', 'Dispositivo confiável registrado com sucesso!');
                } catch (err: any) {
                  console.error('[WebAuthn Reg] Error:', err);
                  setPasskeyError(err.message || 'Falha ao registrar biometria.');
                } finally {
                  setPasskeyLoading(false);
                }
              }}
              disabled={passkeyLoading}
              className="fintech-btn-primary"
              style={{
                width: '100%', height: '50px',
                fontSize: '14px',
                cursor: passkeyLoading ? 'not-allowed' : 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center'
              }}
            >
              {passkeyLoading ? 'Verificando...' : 'Ativar Biometria / Face ID'}
            </button>

            <button
              type="button"
              onClick={() => {
                setUserHasPasskey(true);
                try {
                  localStorage.setItem(`korepay_skip_passkey_${user.userId}`, 'true');
                } catch {}
              }}
              style={{
                background: 'none', border: 'none',
                color: '#ff5e00', fontSize: '12px', fontWeight: 700,
                cursor: 'pointer', fontFamily: 'var(--font-sans)',
                marginTop: '14px', textDecoration: 'underline'
              }}
            >
              Pular / Continuar sem Biometria →
            </button>

            <button
              onClick={onLogout}
              style={{
                background: 'none', border: 'none',
                color: 'rgba(255, 255, 255, 0.4)', fontSize: '11px',
                cursor: 'pointer', fontFamily: 'var(--font-sans)',
                marginTop: '12px'
              }}
            >
              Cancelar e Sair
            </button>
          </div>
        </div>
      )}

      {/* ── MODAL DE DETALHES DA TRANSAÇÃO (ESTILO NUBANK / KAST) ── */}
      {selectedTx && (() => {
        const tx = selectedTx;
        const isIn = tx.impact > 0 || tx.kind === 'deposit' || tx.kind === 'card_refund';
        const isWithdraw = tx.kind === 'withdraw' || /^saque/i.test(tx.description);
        const isHold = tx.status === 'HOLD' || tx.badge === 'Hold';
        const isCard = tx.kind === 'card_expense' || tx.kind === 'card_settled' || tx.kind === 'card_refund' || (!isIn && !isWithdraw);

        const displayAmount = typeof tx.displayAmount === 'number' && tx.displayAmount > 0
          ? tx.displayAmount
          : Math.abs(tx.impact);

        const fullDate = new Date(tx.timestamp).toLocaleDateString('pt-BR', {
          day: '2-digit',
          month: 'short',
          year: 'numeric'
        });
        const fullTime = new Date(tx.timestamp).toLocaleTimeString('pt-BR', {
          hour: '2-digit',
          minute: '2-digit'
        });

        const settledDateStr = tx.settledAt
          ? `${new Date(tx.settledAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${new Date(tx.settledAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
          : null;

        const hasBrl = tx.localCurrency === 'BRL' && typeof tx.localAmount === 'number' && tx.localAmount > 0;
        const baseUsd = typeof tx.baseAmountUsd === 'number' && tx.baseAmountUsd > 0
          ? tx.baseAmountUsd
          : isCard
            ? Number((displayAmount / 1.01).toFixed(2))
            : displayAmount;
        const feeUsd = typeof tx.feeUsd === 'number' && tx.feeUsd >= 0
          ? tx.feeUsd
          : isCard
            ? Number((displayAmount - baseUsd).toFixed(2))
            : 0;
        const impliedRate = tx.exchangeRate || (hasBrl && baseUsd > 0 ? Number((tx.localAmount! / baseUsd).toFixed(2)) : undefined);
        const locationLabel = [tx.merchantCity, tx.merchantCountry].filter(Boolean).join(', ');

        const statusLabel = isHold
          ? 'Compra aprovada · Debitado'
          : tx.kind === 'card_refund'
            ? 'Estorno creditado'
            : isIn
              ? 'Depósito confirmado'
              : isWithdraw
                ? 'Transferência enviada'
                : 'Compra confirmada · Debitado';

        const statusColor = isWithdraw ? '#fbbf24' : '#10b981';
        const statusBg = 'rgba(16, 185, 129, 0.14)';
        const statusBorder = 'rgba(16, 185, 129, 0.32)';

        return (
          <div
            onClick={() => { setSelectedTx(null); setShowTechDetails(false); }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 99999,
              background: 'rgba(0, 0, 0, 0.76)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'center',
              padding: '16px 12px',
              animation: 'fadeIn 0.18s ease'
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="hide-scrollbar"
              style={{
                width: '100%',
                maxWidth: '410px',
                maxHeight: '88vh',
                overflowY: 'auto',
                background: '#171717',
                border: '1px solid #262626',
                borderRadius: '24px',
                padding: '16px 20px 22px',
                boxShadow: '0 24px 48px rgba(0, 0, 0, 0.72)',
                color: '#FAFAFA',
                fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
                position: 'relative'
              }}
            >
              {/* Handle & Close */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <div style={{ width: 32 }} />
                <div style={{ width: 36, height: 4, borderRadius: 999, background: '#363636' }} />
                <button
                  type="button"
                  aria-label="Fechar comprovante"
                  onClick={() => { setSelectedTx(null); setShowTechDetails(false); }}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    background: '#242424',
                    border: 'none',
                    color: '#A1A1AA',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer'
                  }}
                >
                  <X size={16} />
                </button>
              </div>

              {/* Hero Section */}
              <div style={{ textAlign: 'center', paddingBottom: 20 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: '14px',
                    margin: '0 auto 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: '#242424',
                    color: isIn ? '#22C55E' : isWithdraw ? '#FBBF24' : '#FF6B2B'
                  }}
                >
                  {isIn ? (
                    <ArrowDownLeft size={20} />
                  ) : isWithdraw ? (
                    <ArrowUpRight size={20} />
                  ) : (
                    <CreditCard size={20} />
                  )}
                </div>

                <div
                  style={{
                    fontSize: '16px',
                    fontWeight: 600,
                    color: '#FAFAFA',
                    letterSpacing: '-0.01em',
                    marginBottom: 4,
                    wordBreak: 'break-word'
                  }}
                >
                  {tx.description}
                </div>

                <div style={{ fontSize: '13px', color: '#71717A', fontWeight: 400, marginBottom: 14 }}>
                  {fullDate} às {fullTime}
                </div>

                {/* Hero Amount */}
                <div
                  style={{
                    fontSize: '40px',
                    fontWeight: 600,
                    letterSpacing: '-0.03em',
                    fontVariantNumeric: 'tabular-nums',
                    color: isIn ? '#22C55E' : '#FAFAFA',
                    lineHeight: 1.05
                  }}
                >
                  {isIn ? '+' : '-'}${displayAmount.toFixed(2)}{' '}
                  <span style={{ fontSize: '15px', fontWeight: 500, color: '#71717A' }}>USDT</span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '4px 10px',
                      borderRadius: '999px',
                      fontSize: '12px',
                      fontWeight: 500,
                      background: '#242424',
                      color: isHold ? '#FBBF24' : '#22C55E'
                    }}
                  >
                    <span
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: '50%',
                        background: isHold ? '#FBBF24' : '#22C55E'
                      }}
                    />
                    {statusLabel}
                  </span>

                  {hasBrl && (
                    <span
                      style={{
                        padding: '4px 10px',
                        borderRadius: '999px',
                        background: '#242424',
                        fontSize: '12px',
                        fontWeight: 500,
                        fontVariantNumeric: 'tabular-nums',
                        color: '#A1A1AA'
                      }}
                    >
                      R$ {tx.localAmount!.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} BRL
                    </span>
                  )}
                </div>
              </div>

              {/* Unified Receipt Card */}
              <div
                style={{
                  borderRadius: '16px',
                  background: '#242424',
                  overflow: 'hidden'
                }}
              >
                {/* Row: Status / Liquidação */}
                <div style={{ padding: '14px 16px', borderBottom: '1px solid #2E2E2E', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <span style={{ fontSize: '14px', color: '#A1A1AA' }}>Status</span>
                  <span style={{ fontSize: '14px', fontWeight: 500, color: '#FAFAFA', textAlign: 'right' }}>
                    {isCard && tx.kind !== 'card_refund'
                      ? (isHold ? 'Debitado' : `Debitado${settledDateStr ? ` · ${settledDateStr}` : ''}`)
                      : statusLabel}
                  </span>
                </div>

                {/* Card or Network Metadata */}
                {isCard ? (
                  <>
                    <div style={{ padding: '14px 16px', borderBottom: '1px solid #2E2E2E', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                      <span style={{ fontSize: '14px', color: '#A1A1AA' }}>Cartão</span>
                      <span style={{ fontSize: '14px', fontWeight: 500, color: '#FAFAFA', fontVariantNumeric: 'tabular-nums' }}>
                        Visa •••• {tx.cardLast4 || '0200'}
                      </span>
                    </div>

                    {locationLabel && (
                      <div style={{ padding: '14px 16px', borderBottom: '1px solid #2E2E2E', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                        <span style={{ fontSize: '14px', color: '#A1A1AA' }}>Local</span>
                        <span style={{ fontSize: '14px', fontWeight: 500, color: '#FAFAFA', textAlign: 'right' }}>{locationLabel}</span>
                      </div>
                    )}

                    {tx.merchantCategory && (
                      <div style={{ padding: '14px 16px', borderBottom: '1px solid #2E2E2E', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                        <span style={{ fontSize: '14px', color: '#A1A1AA' }}>Categoria</span>
                        <span style={{ fontSize: '14px', fontWeight: 500, color: '#FAFAFA', textAlign: 'right' }}>{tx.merchantCategory}</span>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div style={{ padding: '14px 16px', borderBottom: '1px solid #2E2E2E', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                      <span style={{ fontSize: '14px', color: '#A1A1AA' }}>Rede</span>
                      <span style={{ fontSize: '14px', fontWeight: 500, color: '#FAFAFA' }}>{tx.network || tx.subtitle || 'USDT'}</span>
                    </div>

                    {tx.recipientAddress && (
                      <div style={{ padding: '14px 16px', borderBottom: '1px solid #2E2E2E', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                        <span style={{ fontSize: '14px', color: '#A1A1AA' }}>Destino</span>
                        <button
                          type="button"
                          onClick={() => handleCopyTxField('addr', tx.recipientAddress!)}
                          style={{
                            background: '#171717',
                            border: '1px solid #363636',
                            borderRadius: '8px',
                            padding: '4px 8px',
                            color: '#FAFAFA',
                            fontSize: '12px',
                            fontFamily: 'var(--font-mono)',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5
                          }}
                        >
                          <span>{tx.recipientAddress.slice(0, 6)}...{tx.recipientAddress.slice(-6)}</span>
                          {copiedTxField === 'addr' ? <Check size={12} color="#22C55E" /> : <Copy size={12} color="#71717A" />}
                        </button>
                      </div>
                    )}
                  </>
                )}

                {/* Financial Breakdown */}
                {isCard && tx.kind !== 'card_refund' ? (
                  <>
                    <div style={{ padding: '14px 16px', borderBottom: '1px solid #2E2E2E', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '14px', color: '#A1A1AA' }}>Valor da compra</span>
                      <span style={{ fontSize: '14px', fontWeight: 500, color: '#FAFAFA', fontVariantNumeric: 'tabular-nums' }}>
                        ${baseUsd.toFixed(2)} USD
                      </span>
                    </div>

                    {impliedRate && (
                      <div style={{ padding: '14px 16px', borderBottom: '1px solid #2E2E2E', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '14px', color: '#A1A1AA' }}>Câmbio</span>
                        <span style={{ fontSize: '14px', fontWeight: 500, color: '#FAFAFA', fontVariantNumeric: 'tabular-nums' }}>
                          1 USD ≈ R$ {impliedRate.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>
                    )}

                    <div style={{ padding: '14px 16px', borderBottom: '1px solid #2E2E2E', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '14px', color: '#A1A1AA' }}>Taxa operacional (1%)</span>
                      <span style={{ fontSize: '14px', fontWeight: 500, color: '#FAFAFA', fontVariantNumeric: 'tabular-nums' }}>
                        ${feeUsd.toFixed(2)} USD
                      </span>
                    </div>
                  </>
                ) : (
                  isWithdraw && feeUsd > 0 && (
                    <>
                      <div style={{ padding: '14px 16px', borderBottom: '1px solid #2E2E2E', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '14px', color: '#A1A1AA' }}>Valor líquido enviado</span>
                        <span style={{ fontSize: '14px', fontWeight: 500, color: '#FAFAFA', fontVariantNumeric: 'tabular-nums' }}>
                          ${baseUsd.toFixed(2)} USDT
                        </span>
                      </div>
                      <div style={{ padding: '14px 16px', borderBottom: '1px solid #2E2E2E', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '14px', color: '#A1A1AA' }}>Taxa de rede</span>
                        <span style={{ fontSize: '14px', fontWeight: 500, color: '#FAFAFA', fontVariantNumeric: 'tabular-nums' }}>
                          ${feeUsd.toFixed(2)} USDT
                        </span>
                      </div>
                    </>
                  )
                )}

                <div style={{ padding: '14px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '14px', fontWeight: 600, color: '#FAFAFA' }}>
                    {isIn ? 'Total creditado' : 'Total'}
                  </span>
                  <span style={{ fontSize: '15px', fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: isIn ? '#22C55E' : '#FAFAFA' }}>
                    {isIn ? '+' : '-'}${displayAmount.toFixed(2)} USDT
                  </span>
                </div>
              </div>

              {/* Progressive Disclosure: Identificadores técnicos */}
              <div style={{ marginTop: 12, borderRadius: '16px', background: '#242424', overflow: 'hidden' }}>
                <button
                  type="button"
                  onClick={() => setShowTechDetails(v => !v)}
                  style={{
                    width: '100%',
                    padding: '13px 16px',
                    background: 'transparent',
                    border: 'none',
                    color: '#A1A1AA',
                    fontSize: '13px',
                    fontWeight: 500,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer'
                  }}
                >
                  <span>Detalhes técnicos do comprovante</span>
                  <ChevronDown
                    size={16}
                    style={{
                      transform: showTechDetails ? 'rotate(180deg)' : 'rotate(0deg)',
                      transition: 'transform 0.15s ease'
                    }}
                  />
                </button>

                {showTechDetails && (
                  <div style={{ borderTop: '1px solid #2E2E2E', padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {tx.externalTxId && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '12px', color: '#71717A', marginBottom: 2 }}>
                            {isCard ? 'ID da Transação' : 'Hash / Referência'}
                          </div>
                          <div style={{ fontSize: '12px', color: '#FAFAFA', fontFamily: 'var(--font-mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {tx.externalTxId}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyTxField('ext', tx.externalTxId!)}
                          style={{
                            flexShrink: 0,
                            background: '#171717',
                            border: '1px solid #363636',
                            borderRadius: '8px',
                            padding: '5px 9px',
                            color: copiedTxField === 'ext' ? '#22C55E' : '#FAFAFA',
                            fontSize: '12px',
                            fontWeight: 500,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4
                          }}
                        >
                          {copiedTxField === 'ext' ? <Check size={12} /> : <Copy size={12} color="#71717A" />}
                          <span>{copiedTxField === 'ext' ? 'Copiado' : 'Copiar'}</span>
                        </button>
                      </div>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '12px', color: '#71717A', marginBottom: 2 }}>Protocolo (Ledger ID)</div>
                        <div style={{ fontSize: '12px', color: '#FAFAFA', fontFamily: 'var(--font-mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {tx.id}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyTxField('id', tx.id)}
                        style={{
                          flexShrink: 0,
                          background: '#171717',
                          border: '1px solid #363636',
                          borderRadius: '8px',
                          padding: '5px 9px',
                          color: copiedTxField === 'id' ? '#22C55E' : '#FAFAFA',
                          fontSize: '12px',
                          fontWeight: 500,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4
                        }}
                      >
                        {copiedTxField === 'id' ? <Check size={12} /> : <Copy size={12} color="#71717A" />}
                        <span>{copiedTxField === 'id' ? 'Copiado' : 'Copiar'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
                {tx.explorerUrl && (
                  <a
                    href={tx.explorerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      padding: '13px',
                      borderRadius: '14px',
                      background: '#FF6B2B',
                      color: '#090909',
                      fontSize: '14px',
                      fontWeight: 600,
                      textDecoration: 'none'
                    }}
                  >
                    <span>Ver na Blockchain</span>
                    <ExternalLink size={14} />
                  </a>
                )}

                {/* Botões Exportar Comprovante (Imagem PNG / PDF) */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
                  <button
                    type="button"
                    onClick={() => {
                      const amtFormatted = displayCurrency === 'BRL'
                        ? `${isIn ? '+' : '-'}R$ ${(displayAmount * usdBrlRate).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                        : `${isIn ? '+' : '-'}$${displayAmount.toFixed(2)} USDT`;
                      exportReceiptAsPng({
                        id: tx.id,
                        title: tx.description,
                        statusLabel,
                        amountText: amtFormatted,
                        isPositive: isIn,
                        dateTime: new Date(tx.timestamp).toLocaleString('pt-BR'),
                        subtitle: (tx.subtitle || '').replace(/\s*·\s*Hold\b/i, '').trim() || (isIn ? 'Entrada' : isWithdraw ? 'Saque / Transferência' : 'Cartão Visa'),
                        localBrlText: hasBrl ? `R$ ${tx.localAmount!.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : undefined,
                        feeText: feeUsd > 0 ? `$${feeUsd.toFixed(2)} USDT` : undefined,
                        txHash: (tx as any).txHash || (tx as any).hash || (tx as any).referenceId,
                        userName: userFullName || displayUsername
                      });
                    }}
                    style={{
                      padding: '12px 10px',
                      borderRadius: '14px',
                      background: '#FF6B2B',
                      border: 'none',
                      color: '#FFFFFF',
                      fontSize: '13px',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    Salvar Imagem (PNG)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const amtFormatted = displayCurrency === 'BRL'
                        ? `${isIn ? '+' : '-'}R$ ${(displayAmount * usdBrlRate).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                        : `${isIn ? '+' : '-'}$${displayAmount.toFixed(2)} USDT`;
                      exportReceiptAsPdf({
                        id: tx.id,
                        title: tx.description,
                        statusLabel,
                        amountText: amtFormatted,
                        isPositive: isIn,
                        dateTime: new Date(tx.timestamp).toLocaleString('pt-BR'),
                        subtitle: (tx.subtitle || '').replace(/\s*·\s*Hold\b/i, '').trim() || (isIn ? 'Entrada' : isWithdraw ? 'Saque / Transferência' : 'Cartão Visa'),
                        localBrlText: hasBrl ? `R$ ${tx.localAmount!.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : undefined,
                        feeText: feeUsd > 0 ? `$${feeUsd.toFixed(2)} USDT` : undefined,
                        txHash: (tx as any).txHash || (tx as any).hash || (tx as any).referenceId,
                        userName: userFullName || displayUsername
                      });
                    }}
                    style={{
                      padding: '12px 10px',
                      borderRadius: '14px',
                      background: 'rgba(255, 255, 255, 0.08)',
                      border: '1px solid rgba(255, 255, 255, 0.14)',
                      color: '#FAFAFA',
                      fontSize: '13px',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    Exportar PDF
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => { setSelectedTx(null); setShowTechDetails(false); }}
                  style={{
                    width: '100%',
                    padding: '13px',
                    borderRadius: '14px',
                    background: '#242424',
                    border: 'none',
                    color: '#FAFAFA',
                    fontSize: '14px',
                    fontWeight: 500,
                    cursor: 'pointer'
                  }}
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
    </div>
  );
};

// ─── Styles & sub-components ─────────────────────────────────────────────────

const iconBtnStyle: React.CSSProperties = {
  width: 32, height: 32, borderRadius: '50%',
  background: 'rgba(255,255,255,0.04)',
  border: '1px solid rgba(255,255,255,0.06)',
  color: 'rgba(255,255,255,0.7)', cursor: 'pointer',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  transition: 'all 0.15s'
};

const actionCircleStyle: React.CSSProperties = {
  width: 54, height: 54, borderRadius: '50%',
  background: 'rgba(255, 255, 255, 0.03)',
  border: '1px solid rgba(255, 255, 255, 0.08)',
  cursor: 'pointer',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  transition: 'all 0.2s',
  boxShadow: '0 4px 15px rgba(0, 0, 0, 0.2)'
};
