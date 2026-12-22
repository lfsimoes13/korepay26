import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Home,
  Loader2,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Snowflake,
  Unlock,
  User,
  X,
} from 'lucide-react';
import { RainShortDisclosure } from './RainDisclosures';

const EMBER = '#FF6B2B';
const FALLBACK_USD_BRL = 5.8;

type AuTab = 'home' | 'card' | 'account';

interface AuCompany {
  id: string;
  name: string;
  status?: string;
  address?: {
    line1?: string;
    line2?: string;
    city?: string;
    region?: string;
    postalCode?: string;
    countryCode?: string;
  };
}

interface AuUser {
  id: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  applicationStatus?: string;
  hasConsent?: boolean;
}

interface AuCard {
  id: string;
  userId?: string;
  last4?: string;
  status?: string;
  expirationMonth?: string;
  expirationYear?: string;
  limit?: { amount?: number; frequency?: string };
  configuration?: { displayName?: string };
}

interface AuConsent {
  companyId: string;
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  agreementVersion: string;
  agreementUrl: string;
  acceptedAt: string;
}

interface AvailableCompanyOption {
  id: string;
  name: string;
  status: string;
  users: AuUser[];
}

async function callBizPublicApi(
  action: string,
  params?: Record<string, unknown>,
  method: 'GET' | 'POST' = 'GET'
) {
  const qs = new URLSearchParams({ action });
  let url = `/api/rain-gateway?${qs.toString()}`;
  const init: RequestInit = { method, headers: { 'Content-Type': 'application/json' } };

  if (method === 'GET' && params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v) !== '') qs.set(k, String(v));
    });
    url = `/api/rain-gateway?${qs.toString()}`;
  } else if (method === 'POST') {
    init.body = JSON.stringify({ action, ...(params || {}) });
  }

  const r = await fetch(url, init);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    throw new Error(d?.error || d?.message || `Request failed (${r.status})`);
  }
  return d;
}

// ─── Animated Balance (identical to BusinessAccountApp.tsx) ──────────────────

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

// ─── Floating Bottom Dock (identical to BusinessAccountApp.tsx) ──────────────

function AuBottomDock({ active, onChange }: { active: AuTab; onChange: (t: AuTab) => void }) {
  const items: Array<{ id: AuTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Home', icon: <Home size={18} /> },
    {
      id: 'card',
      label: 'Cards',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M4.2 5C2.98 5 2 5.98 2 7.2V16.8C2 18.02 2.98 19 4.2 19H19.8C21.02 19 22 18.02 22 16.8V7.2C22 5.98 21.02 5 19.8 5H4.2ZM2 9.2H22V11.4H2V9.2ZM5 14.4H9.4V16H5V14.4Z"
            fill={EMBER}
          />
        </svg>
      ),
    },
    { id: 'account', label: 'Account', icon: <User size={18} /> },
  ];

  return (
    <div className="floating-bottom-dock">
      {items.map((item) => {
        const isActive = active === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className={`dock-item-btn ${isActive ? 'active' : ''}`}
            onClick={() => onChange(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export const BusinessAuthorizedUserApp: React.FC = () => {
  const initialQuery = useMemo(() => {
    if (typeof window === 'undefined') return { companyId: '', userId: '', email: '' };
    const p = new URLSearchParams(window.location.search);
    return {
      companyId: (p.get('companyId') || '').trim(),
      userId: (p.get('userId') || '').trim(),
      email: (p.get('email') || '').trim(),
    };
  }, []);

  const [tab, setTab] = useState<AuTab>('home');
  const [displayCurrency, setDisplayCurrency] = useState<'USD' | 'BRL'>(() => {
    try {
      return localStorage.getItem('korepay_display_currency') === 'BRL' ? 'BRL' : 'USD';
    } catch {
      return 'USD';
    }
  });
  const [usdBrlRate] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('korepay_usd_brl_rate'));
      return Number.isFinite(saved) && saved > 2 ? saved : FALLBACK_USD_BRL;
    } catch {
      return FALLBACK_USD_BRL;
    }
  });
  const [hideBalance, setHideBalance] = useState(false);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Scoped Authorized User state
  const [company, setCompany] = useState<AuCompany | null>(null);
  const [auUser, setAuUser] = useState<AuUser | null>(null);
  const [cards, setCards] = useState<AuCard[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [consent, setConsent] = useState<AuConsent | null>(null);

  // Switcher bottom sheet state
  const [isSwitcherOpen, setIsSwitcherOpen] = useState(false);
  const [availableCompanies, setAvailableCompanies] = useState<AvailableCompanyOption[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [emailInput, setEmailInput] = useState(initialQuery.email || '');

  // Step 1: Agreement consent state
  const [acceptedAgreement, setAcceptedAgreement] = useState(false);
  const [agreementOpened, setAgreementOpened] = useState(false);
  const [agreementScrolled, setAgreementScrolled] = useState(false);

  // Step 2: Create Card state
  const [displayName, setDisplayName] = useState('KorePay Corporate Card');
  const [limitUsd, setLimitUsd] = useState('500');

  // Step 3: Card Secrets modal
  const [secretsModalOpen, setSecretsModalOpen] = useState(false);
  const [fetchingSecrets, setFetchingSecrets] = useState(false);
  const [cardSecretsById, setCardSecretsById] = useState<Record<string, { pan: string; cvc: string }>>({});

  useEffect(() => {
    try { localStorage.setItem('korepay_display_currency', displayCurrency); } catch {}
  }, [displayCurrency]);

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

  const syncUrlParams = (cid: string, uid: string) => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (cid && uid) {
      url.searchParams.set('companyId', cid);
      url.searchParams.set('userId', uid);
      url.searchParams.delete('email');
    } else {
      url.searchParams.delete('companyId');
      url.searchParams.delete('userId');
      url.searchParams.delete('email');
    }
    window.history.replaceState({}, '', url.pathname + url.search);
  };

  const applyLoadedScope = (res: any, updateUrl = false) => {
    setCompany(res.company || null);
    setAuUser(res.user || null);
    setCards(Array.isArray(res.cards) ? res.cards : []);
    setTransactions(Array.isArray(res.transactions) ? res.transactions : []);
    setConsent(res.consent || null);
    if (Array.isArray(res.availableCompanies)) {
      setAvailableCompanies(res.availableCompanies);
    }
    const fn = String(res.user?.firstName || '').trim();
    if (fn) setDisplayName(`${fn} Corporate Card`);
    setAcceptedAgreement(false);
    setAgreementOpened(false);
    setAgreementScrolled(false);
    setTab('home');
    if (updateUrl && res.company?.id && res.user?.id) {
      syncUrlParams(res.company.id, res.user.id);
    }
  };

  const loadAuthorizedUser = useCallback(
    async (opts: { companyId?: string; userId?: string; email?: string; autoSelect?: boolean; updateUrl?: boolean }) => {
      setError(null);
      setLoading(true);
      try {
        const res = await callBizPublicApi('business-get-authorized-user', {
          companyId: opts.companyId,
          userId: opts.userId,
          email: opts.email,
          autoSelect: opts.autoSelect ? '1' : undefined,
        });
        applyLoadedScope(res, Boolean(opts.updateUrl));
      } catch (err: any) {
        setError(err?.message || 'Unable to load Authorized User profile.');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const loadSwitcherCompanies = useCallback(async () => {
    setLoadingOptions(true);
    try {
      const res = await callBizPublicApi('business-get-authorized-user', { listCompanies: '1' });
      setAvailableCompanies(Array.isArray(res.companies) ? res.companies : []);
    } catch {
      // non-fatal
    } finally {
      setLoadingOptions(false);
    }
  }, []);

  useEffect(() => {
    if (initialQuery.companyId && initialQuery.userId) {
      loadAuthorizedUser({
        companyId: initialQuery.companyId,
        userId: initialQuery.userId,
        updateUrl: false,
      });
    } else if (initialQuery.email) {
      loadAuthorizedUser({ email: initialQuery.email, updateUrl: true });
    } else {
      loadAuthorizedUser({ autoSelect: true, updateUrl: true });
    }
  }, [initialQuery, loadAuthorizedUser]);

  // Listen for scroll completion from /legal/authorized-user-agreement in another tab
  useEffect(() => {
    const checkScrolledFlag = () => {
      try {
        const val = Number(localStorage.getItem('korepay_au_agreement_scrolled') || '0');
        if (val > 0 && Date.now() - val < 60 * 60 * 1000) {
          setAgreementScrolled(true);
        }
      } catch {}
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'korepay_au_agreement_scrolled' && e.newValue) {
        setAgreementScrolled(true);
      }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', checkScrolledFlag);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', checkScrolledFlag);
    };
  }, []);

  const openSwitcher = () => {
    setIsSwitcherOpen(true);
    if (availableCompanies.length === 0) {
      loadSwitcherCompanies();
    }
  };

  const handleFindByEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = emailInput.trim().toLowerCase();
    if (!cleanEmail) return;
    setIsSwitcherOpen(false);
    await loadAuthorizedUser({ email: cleanEmail, updateUrl: true });
  };

  // Step 1: Grant Authorized User Agreement permission ONLY (issueCard: false)
  const handleAcceptAgreementOnly = async () => {
    if (!company?.id || !auUser?.id || !acceptedAgreement) return;
    setBusy('accept-terms');
    setError(null);
    try {
      const res = await callBizPublicApi(
        'business-accept-authorized-user',
        {
          companyId: company.id,
          userId: auUser.id,
          accepted: true,
          agreementUrl: '/legal/authorized-user-agreement',
          issueCard: false,
        },
        'POST'
      );
      if (res?.consent) setConsent(res.consent);
      if (res?.card && cards.length === 0) setCards([res.card]);
      showToast('Authorized User Agreement accepted!');
    } catch (err: any) {
      setError(err?.message || 'Failed to record agreement acceptance.');
    } finally {
      setBusy(null);
    }
  };

  // Step 2: Create the real virtual card on Rain after consent is accepted
  const handleCreateCorporateCard = async () => {
    if (!company?.id || !auUser?.id) return;
    setBusy('create-card');
    setError(null);
    try {
      const limitCents = Math.max(100, Math.round(Number(limitUsd || '500') * 100));
      const cardRes = await callBizPublicApi(
        'business-create-company-card',
        {
          companyId: company.id,
          userId: auUser.id,
          displayName: displayName.trim() || `${auUser.firstName || 'Corporate'} Card`,
          limitAmount: limitCents,
        },
        'POST'
      );
      if (!cardRes?.id) {
        throw new Error(cardRes?.error || cardRes?.message || 'Failed to issue card.');
      }
      await loadAuthorizedUser({ companyId: company.id, userId: auUser.id, updateUrl: false });
      showToast('Corporate Visa card issued and active!');
    } catch (err: any) {
      setError(err?.message || 'Failed to create corporate card.');
    } finally {
      setBusy(null);
    }
  };

  const handleFetchCardSecrets = async (cardId: string) => {
    if (!cardId) return;
    setFetchingSecrets(true);
    try {
      const res = await callBizPublicApi('business-get-card-secrets', { cardId });
      if (res?.pan || res?.cvc) {
        setCardSecretsById((prev) => ({
          ...prev,
          [cardId]: { pan: String(res.pan || ''), cvc: String(res.cvc || '') },
        }));
      }
    } catch (err: any) {
      showToast(err?.message || 'Unable to decrypt card details right now.');
    } finally {
      setFetchingSecrets(false);
    }
  };

  const handleCardToggleFreeze = async (card: AuCard) => {
    if (!company?.id || !auUser?.id) return;
    const nextStatus = card.status === 'locked' ? 'active' : 'locked';
    setBusy(`card-${card.id}`);
    setError(null);
    try {
      await callBizPublicApi('business-update-card', { cardId: card.id, status: nextStatus }, 'POST');
      await loadAuthorizedUser({ companyId: company.id, userId: auUser.id, updateUrl: false });
      showToast(nextStatus === 'locked' ? 'Card frozen.' : 'Card unfrozen.');
    } catch (err: any) {
      setError(err?.message || 'Failed to update card status.');
    } finally {
      setBusy(null);
    }
  };

  const handleTopUpLimit = async (card: AuCard) => {
    if (!company?.id || !auUser?.id) return;
    const currentCents = Number(card.limit?.amount || 50000);
    const nextCents = currentCents + 25000;
    setBusy(`card-${card.id}`);
    setError(null);
    try {
      await callBizPublicApi('business-update-card', { cardId: card.id, limitAmount: nextCents }, 'POST');
      await loadAuthorizedUser({ companyId: company.id, userId: auUser.id, updateUrl: false });
      showToast(`Monthly limit increased to $${(nextCents / 100).toFixed(2)}.`);
    } catch (err: any) {
      setError(err?.message || 'Failed to update card limit.');
    } finally {
      setBusy(null);
    }
  };

  const activeCard = cards[0] || null;
  const isWalletMode = Boolean(company && auUser && consent && activeCard);
  const fullName = auUser
    ? `${auUser.firstName || ''} ${auUser.lastName || ''}`.trim() || 'Authorized User'
    : 'Authorized User';
  const userInitials = auUser
    ? `${(auUser.firstName || '')[0] || ''}${(auUser.lastName || '')[0] || ''}`.toUpperCase() || 'AU'
    : 'AU';
  const limitUsdNumber = activeCard ? Number(activeCard.limit?.amount || 0) / 100 : 0;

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

  const renderTxList = () => {
    if (transactions.length === 0) {
      return (
        <div
          style={{
            padding: '22px 14px',
            borderRadius: 16,
            background: '#171717',
            border: '1px solid #242424',
            textAlign: 'center',
            fontSize: 12.5,
            color: '#8C929C',
          }}
        >
          No purchases recorded on card •••• {activeCard?.last4 || '0000'} yet.
        </div>
      );
    }
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {transactions.map((tx: any, idx: number) => {
          const amt = Math.abs(Number(tx.spend?.amount ?? tx.amount ?? 0)) / 100;
          const merchant = tx.spend?.merchantName || 'Visa Purchase';
          const status = tx.spend?.status || 'completed';
          return (
            <div
              key={tx.id || idx}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 14px',
                borderRadius: 14,
                background: '#171717',
                border: '1px solid #242424',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    background: 'rgba(239, 68, 68, 0.12)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <ArrowUpRight size={15} color="#FCA5A5" />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600, color: '#FAFAFA', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {merchant}
                  </div>
                  <div style={{ fontSize: 11.5, color: '#71717A', marginTop: 1 }}>{status}</div>
                </div>
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: '#FAFAFA', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                -${amt.toFixed(2)}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="kast-backdrop">
      <div className="kast-phone-frame" style={{ background: '#090909' }}>
        <div className="kast-dynamic-island" style={{ zIndex: 10 }} />
        <div className="kp-home-ambient-glow" aria-hidden="true" />

        <div
          className="kast-screen tab-slide-fade hide-scrollbar"
          style={{
            zIndex: 2,
            display: 'flex',
            flexDirection: 'column',
            paddingBottom: isWalletMode ? 100 : 36,
          }}
        >
          {/* ── Header (identical to BusinessAccountApp.tsx) ── */}
          {isWalletMode && tab !== 'home' ? (
            <div
              className="kast-header"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 20,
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
              <div style={{ fontSize: 17, fontWeight: 600, color: '#FAFAFA', letterSpacing: '-0.01em', textAlign: 'center', flex: 1 }}>
                {tab === 'card' ? 'Business Card' : 'My Account'}
              </div>
              <button
                type="button"
                onClick={() => company?.id && auUser?.id && loadAuthorizedUser({ companyId: company.id, userId: auUser.id, updateUrl: false })}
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
                aria-label="Refresh"
              >
                <RefreshCw size={15} />
              </button>
            </div>
          ) : (
            <div
              className="kast-header"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 18,
                gap: 10,
                flexShrink: 0,
                zIndex: 10,
              }}
            >
              <div
                onClick={openSwitcher}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && openSwitcher()}
                style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1, cursor: 'pointer' }}
              >
                <div
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: '50%',
                    background: '#171717',
                    border: '1px solid #2A2A2A',
                    color: '#FAFAFA',
                    fontSize: 13,
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    position: 'relative',
                    flexShrink: 0,
                  }}
                >
                  {userInitials}
                  <span
                    style={{
                      position: 'absolute',
                      right: -1,
                      bottom: -1,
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
                    {loading ? 'Loading...' : auUser ? fullName : 'Authorized User'}
                  </span>
                  <span
                    style={{
                      fontSize: 11.5,
                      color: '#8C929C',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                      marginTop: 1,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {company ? `${company.name} · Authorized User` : 'Switch Authorized User'} <ChevronDown size={12} />
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                {isWalletMode && (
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
                )}
                <button
                  type="button"
                  onClick={() => (isWalletMode ? setTab('account') : openSwitcher())}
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
                display: 'flex',
                alignItems: 'center',
                gap: 7,
              }}
            >
              <CheckCircle2 size={14} /> {toast}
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

          {/* ══════════════════════════ LOADING ══════════════════════════ */}
          {loading ? (
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 12,
                color: '#8C929C',
                fontSize: 13.5,
                padding: '60px 20px',
              }}
            >
              <Loader2 size={24} color={EMBER} className="spin" />
              Loading Authorized User account...
            </div>
          ) : !company || !auUser ? (
            /* ══════════════════════════ EMPTY STATE (no users in sandbox) ══════════════════════════ */
            <div
              style={{
                background: '#171717',
                border: '1px solid #2A2A2A',
                borderRadius: 18,
                padding: '28px 20px',
                textAlign: 'center',
                marginTop: 20,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <User size={28} color={EMBER} />
              <div style={{ fontSize: 16, fontWeight: 700, color: '#FAFAFA' }}>
                Select an Authorized User
              </div>
              <p style={{ margin: 0, fontSize: 12.5, color: '#8C929C', lineHeight: 1.5 }}>
                No Authorized User was automatically found. Enter a corporate email or add a team member inside KorePay Business first.
              </p>
              <button
                type="button"
                onClick={openSwitcher}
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
                }}
              >
                Find or Select User
              </button>
              <a
                href="/account/business"
                style={{ fontSize: 12.5, color: '#A1A1AA', textDecoration: 'underline' }}
              >
                Go to KorePay Business Admin
              </a>
            </div>
          ) : !consent ? (
            /* ══════════════════════════ STEP 1 OF 2: AUTHORIZED USER AGREEMENT ONLY ══════════════════════════ */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, flex: 1 }}>
              {/* Progress Indicator */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ flex: 1, height: 3, borderRadius: 999, background: EMBER }} />
                <div style={{ flex: 1, height: 3, borderRadius: 999, background: '#26262A' }} />
              </div>

              <div style={{ paddingTop: 4 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: EMBER, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                  Step 1 of 2 · Authorization
                </div>
                <h1 style={{ margin: '6px 0 0', fontSize: 23, fontWeight: 700, color: '#FAFAFA', letterSpacing: '-0.02em' }}>
                  Authorized User Agreement
                </h1>
                <p style={{ margin: '6px 0 0', fontSize: 13, color: '#8C929C', lineHeight: 1.5 }}>
                  Confirm your details and accept the Authorized User Agreement to continue.
                </p>
              </div>

              {/* Approved Company Context Pill */}
              <div
                style={{
                  background: '#171717',
                  border: '1px solid #2A2A2A',
                  borderRadius: 16,
                  padding: '12px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <Building2 size={16} color={EMBER} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 10.5, color: '#71717A', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Company
                    </div>
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: '#FAFAFA', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {company.name}
                    </div>
                  </div>
                </div>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    padding: '3px 9px',
                    borderRadius: 999,
                    background: 'rgba(34, 197, 94, 0.14)',
                    color: '#4ADE80',
                    flexShrink: 0,
                  }}
                >
                  {company.status || 'approved'}
                </span>
              </div>

              {/* Authorized User Verified Info (ONLY First Name, Last Name, Email) */}
              <div
                style={{
                  background: '#171717',
                  border: '1px solid #2A2A2A',
                  borderRadius: 18,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <div style={fieldLabelStyle}>First Name</div>
                    <div style={readOnlyBoxStyle}>{auUser.firstName || '—'}</div>
                  </div>
                  <div>
                    <div style={fieldLabelStyle}>Last Name</div>
                    <div style={readOnlyBoxStyle}>{auUser.lastName || '—'}</div>
                  </div>
                </div>
                <div>
                  <div style={fieldLabelStyle}>Email</div>
                  <div style={readOnlyBoxStyle}>{auUser.email || '—'}</div>
                </div>
              </div>

              {/* STANDALONE Authorized User Agreement Checkbox Box */}
              <div
                style={{
                  background: acceptedAgreement ? 'rgba(255, 107, 43, 0.08)' : '#171717',
                  border: acceptedAgreement ? '1px solid rgba(255, 107, 43, 0.5)' : '1px solid #2A2A2A',
                  borderRadius: 18,
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 9,
                }}
              >
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    fontSize: 13.5,
                    fontWeight: 500,
                    color: '#FAFAFA',
                    lineHeight: 1.45,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={acceptedAgreement}
                    onChange={(e) => setAcceptedAgreement(e.target.checked)}
                    style={{ width: 18, height: 18, accentColor: EMBER, flexShrink: 0, cursor: 'pointer' }}
                  />
                  <span>
                    I accept the{' '}
                    <a
                      href="/legal/authorized-user-agreement"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => {
                        e.stopPropagation();
                        setAgreementOpened(true);
                      }}
                      style={{
                        color: '#FF854F',
                        fontWeight: 700,
                        textDecoration: 'underline',
                        textUnderlineOffset: 3,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 3,
                      }}
                    >
                      Authorized User Agreement
                      <ExternalLink size={12} />
                    </a>
                  </span>
                </label>

                {(agreementOpened || agreementScrolled) && (
                  <div
                    style={{
                      fontSize: 11.5,
                      color: agreementScrolled ? '#4ADE80' : '#8C929C',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      paddingLeft: 30,
                    }}
                  >
                    <CheckCircle2 size={12} />
                    {agreementScrolled
                      ? 'Agreement reviewed to the end'
                      : 'Agreement opened — scroll to the end and check the box'}
                  </div>
                )}
              </div>

              <div style={{ marginTop: 'auto', paddingTop: 12 }}>
                <button
                  type="button"
                  disabled={!acceptedAgreement || busy === 'accept-terms'}
                  onClick={handleAcceptAgreementOnly}
                  style={{
                    width: '100%',
                    padding: '15px 18px',
                    borderRadius: 14,
                    background: acceptedAgreement ? EMBER : '#242428',
                    border: 'none',
                    color: acceptedAgreement ? '#FFFFFF' : '#71717A',
                    fontSize: 14.5,
                    fontWeight: 700,
                    cursor: !acceptedAgreement || busy === 'accept-terms' ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    transition: 'background 0.15s ease',
                  }}
                >
                  {busy === 'accept-terms' ? (
                    <>
                      <Loader2 size={16} className="spin" /> Recording Acceptance...
                    </>
                  ) : (
                    <>Accept &amp; Continue</>
                  )}
                </button>
              </div>
            </div>
          ) : !activeCard ? (
            /* ══════════════════════════ STEP 2 OF 2: CREATE CORPORATE CARD ══════════════════════════ */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, flex: 1 }}>
              {/* Progress Indicator */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ flex: 1, height: 3, borderRadius: 999, background: '#34D399' }} />
                <div style={{ flex: 1, height: 3, borderRadius: 999, background: EMBER }} />
              </div>

              <div
                style={{
                  background: 'rgba(16, 185, 129, 0.1)',
                  border: '1px solid rgba(52, 211, 153, 0.35)',
                  borderRadius: 14,
                  padding: '10px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span style={{ fontSize: 12, fontWeight: 700, color: '#A7F3D0', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <ShieldCheck size={15} color="#4ADE80" /> Authorized User Agreement Accepted
                </span>
                <a
                  href="/legal/authorized-user-agreement"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ fontSize: 11, color: '#6EE7B7', textDecoration: 'underline' }}
                >
                  Terms
                </a>
              </div>

              <div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: EMBER, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                  Step 2 of 2 · Card Issuance
                </div>
                <h1 style={{ margin: '6px 0 0', fontSize: 23, fontWeight: 700, color: '#FAFAFA', letterSpacing: '-0.02em' }}>
                  Create Your Corporate Card
                </h1>
                <p style={{ margin: '6px 0 0', fontSize: 13, color: '#8C929C', lineHeight: 1.5 }}>
                  Configure your virtual Visa card linked to <strong style={{ color: '#FAFAFA' }}>{company.name}</strong>.
                </p>
              </div>

              {/* Card Configuration Box */}
              <div
                style={{
                  background: '#171717',
                  border: '1px solid #2A2A2A',
                  borderRadius: 18,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                }}
              >
                <div>
                  <div style={fieldLabelStyle}>Cardholder</div>
                  <div style={readOnlyBoxStyle}>{fullName}</div>
                </div>

                <div>
                  <label style={fieldLabelStyle}>Card Label</label>
                  <input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="KorePay Corporate Card"
                    style={editableBoxStyle}
                  />
                </div>

                <div>
                  <label style={fieldLabelStyle}>Monthly Spending Limit (USD)</label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 7 }}>
                    {['250', '500', '1000', '2500'].map((amt) => {
                      const active = limitUsd === amt;
                      return (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setLimitUsd(amt)}
                          style={{
                            padding: '10px 4px',
                            borderRadius: 11,
                            border: active ? '1px solid rgba(255,107,43,0.65)' : '1px solid #2A2A2E',
                            background: active ? 'rgba(255,107,43,0.16)' : '#0E0E10',
                            color: active ? '#FF9E75' : '#A1A1AA',
                            fontSize: 12.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          ${Number(amt).toLocaleString('en-US')}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div style={{ marginTop: 'auto', paddingTop: 12 }}>
                <button
                  type="button"
                  disabled={busy === 'create-card'}
                  onClick={handleCreateCorporateCard}
                  style={{
                    width: '100%',
                    padding: '15px 18px',
                    borderRadius: 14,
                    background: EMBER,
                    border: 'none',
                    color: '#FFFFFF',
                    fontSize: 14.5,
                    fontWeight: 700,
                    cursor: busy === 'create-card' ? 'wait' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  {busy === 'create-card' ? (
                    <>
                      <Loader2 size={16} className="spin" /> Creating Corporate Card...
                    </>
                  ) : (
                    <>Get my card</>
                  )}
                </button>
              </div>
            </div>
          ) : (
            /* ══════════════════════════ STEP 3: KOREPAY AUTHORIZED USER APP / WALLET ══════════════════════════ */
            <>
              {tab === 'home' && (
                <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                  {/* Centered Animated Balance Hero (identical to BusinessAccountApp.tsx) */}
                  <div style={{ textAlign: 'center', paddingTop: 18, marginBottom: 20, zIndex: 5 }}>
                    <div style={{ fontSize: 13, color: '#71717A', marginBottom: 8 }}>
                      Card Balance · {displayCurrency}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                      {hideBalance ? (
                        <span style={{ fontSize: 36, fontWeight: 600, letterSpacing: 4, color: '#71717A' }}>••••••</span>
                      ) : (
                        <AnimatedBalance
                          value={displayCurrency === 'BRL' ? limitUsdNumber * usdBrlRate : limitUsdNumber}
                          currency={displayCurrency}
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => setHideBalance((v) => !v)}
                        style={{ background: 'none', border: 'none', color: '#71717A', cursor: 'pointer', padding: 4 }}
                      >
                        {hideBalance ? <Eye size={16} /> : <EyeOff size={16} />}
                      </button>
                    </div>
                    {!hideBalance && (
                      <div style={{ fontSize: 11.5, color: '#71717A', marginTop: 6 }}>
                        {displayCurrency === 'BRL'
                          ? `≈ $${limitUsdNumber.toFixed(2)} USD · Monthly corporate limit`
                          : `≈ R$ ${(limitUsdNumber * usdBrlRate).toFixed(2)} BRL · Monthly corporate limit`}
                      </div>
                    )}
                  </div>

                  {/* Verified Authorized User Agreement Pill */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginBottom: 22,
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '5px 12px',
                        borderRadius: 999,
                        background: 'rgba(16, 185, 129, 0.12)',
                        border: '1px solid rgba(52, 211, 153, 0.3)',
                        color: '#A7F3D0',
                        fontSize: 11.5,
                        fontWeight: 600,
                      }}
                    >
                      <ShieldCheck size={13} color="#4ADE80" />
                      Authorized User Agreement Accepted · {company.name}
                    </span>
                  </div>

                  {/* 3 Circular Quick Actions: Details, Top up, Freeze */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, 1fr)',
                      gap: 12,
                      marginBottom: 24,
                      padding: '0 8px',
                    }}
                  >
                    <div
                      className="quick-action-col"
                      onClick={() => {
                        setSecretsModalOpen(true);
                        if (!cardSecretsById[activeCard.id]) handleFetchCardSecrets(activeCard.id);
                      }}
                    >
                      <div className="quick-action-circle-btn">
                        <Eye size={20} color="#ffffff" />
                      </div>
                      <span className="quick-action-label">Details</span>
                    </div>

                    <div className="quick-action-col" onClick={() => handleTopUpLimit(activeCard)}>
                      <div className="quick-action-circle-btn">
                        <Plus size={20} color="#ffffff" />
                      </div>
                      <span className="quick-action-label">Top up</span>
                    </div>

                    <div className="quick-action-col" onClick={() => handleCardToggleFreeze(activeCard)}>
                      <div
                        className="quick-action-circle-btn"
                        style={
                          activeCard.status === 'locked'
                            ? { background: 'rgba(59, 130, 246, 0.16)', borderColor: 'rgba(59, 130, 246, 0.4)' }
                            : undefined
                        }
                      >
                        {activeCard.status === 'locked' ? (
                          <Unlock size={20} color="#60A5FA" />
                        ) : (
                          <Snowflake size={20} color="#ffffff" />
                        )}
                      </div>
                      <span className="quick-action-label">
                        {busy === `card-${activeCard.id}` ? '...' : activeCard.status === 'locked' ? 'Unfreeze' : 'Freeze'}
                      </span>
                    </div>
                  </div>

                  {/* Dual Split Cards (identical to BusinessAccountApp.tsx) */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 20 }}>
                    <button
                      type="button"
                      onClick={() => setTab('card')}
                      style={splitCardStyle}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', marginBottom: 10 }}>
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path
                            fillRule="evenodd"
                            clipRule="evenodd"
                            d="M3.5 5C2.12 5 1 6.12 1 7.5V16.5C1 17.88 2.12 19 3.5 19H20.5C21.88 19 23 17.88 23 16.5V7.5C23 6.12 21.88 5 20.5 5H3.5ZM1 9.2H23V11.5H1V9.2ZM4.5 14.4H9.2V16H4.5V14.4Z"
                            fill={EMBER}
                          />
                        </svg>
                        <ChevronRight size={15} color="#52525B" />
                      </div>
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 700, color: '#FAFAFA' }}>Corporate Visa</div>
                        <div style={{ fontSize: 12, color: '#8C929C', marginTop: 2, fontFamily: 'var(--font-mono)' }}>
                          •••• {activeCard.last4 || '0000'}
                        </div>
                      </div>
                    </button>

                    <a
                      href="/legal/authorized-user-agreement"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ ...splitCardStyle, textDecoration: 'none' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', marginBottom: 10 }}>
                        <FileText size={22} color={EMBER} />
                        <ExternalLink size={14} color="#52525B" />
                      </div>
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 700, color: '#FAFAFA' }}>Agreement</div>
                        <div style={{ fontSize: 12, color: '#4ADE80', marginTop: 2 }}>Accepted</div>
                      </div>
                    </a>
                  </div>

                  {/* Transaction History */}
                  <div className="transactions-panel">
                    <div className="transactions-header-row" style={{ marginBottom: 12 }}>
                      <span className="transactions-title">Transaction History</span>
                      <span style={{ fontSize: 11.5, fontWeight: 700, color: '#8c929c' }}>
                        {transactions.length > 0 ? `${transactions.length} record${transactions.length > 1 ? 's' : ''}` : ''}
                      </span>
                    </div>
                    {renderTxList()}
                  </div>
                </div>
              )}

              {tab === 'card' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                  {/* Real KorePay Card Artwork (identical to BusinessAccountApp.tsx) */}
                  {(() => {
                    const isLocked = activeCard.status === 'locked';
                    const l4 = activeCard.last4 || '0000';
                    const exp = `${activeCard.expirationMonth || '12'}/${String(activeCard.expirationYear || '2030').slice(-2)}`;
                    return (
                      <div
                        onClick={() => {
                          setSecretsModalOpen(true);
                          if (!cardSecretsById[activeCard.id]) handleFetchCardSecrets(activeCard.id);
                        }}
                        style={{
                          width: '100%',
                          aspectRatio: '1.586 / 1',
                          minHeight: 204,
                          backgroundImage: `url('/kore-card-bg.jpg')`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                          borderRadius: 20,
                          position: 'relative',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          padding: '16px 22px 20px',
                          boxSizing: 'border-box',
                          overflow: 'hidden',
                          cursor: 'pointer',
                          border: isLocked ? '1px solid rgba(239, 68, 68, 0.45)' : '1px solid rgba(255, 255, 255, 0.14)',
                          boxShadow: '0 16px 32px rgba(0, 0, 0, 0.45)',
                          filter: isLocked ? 'grayscale(0.45) brightness(0.78)' : 'none',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: 'rgba(0, 0, 0, 0.42)',
                              border: '1px solid rgba(255, 255, 255, 0.18)',
                              color: '#FFFFFF',
                              letterSpacing: '0.06em',
                            }}
                          >
                            BIZ · ${limitUsdNumber.toFixed(0)} LIM
                          </span>
                          {isLocked && (
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                padding: '3px 9px',
                                borderRadius: 999,
                                background: 'rgba(239, 68, 68, 0.85)',
                                color: '#FFFFFF',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                              }}
                            >
                              <Lock size={10} /> Locked
                            </span>
                          )}
                        </div>
                        <div>
                          <div
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: 18,
                              fontWeight: 600,
                              letterSpacing: '0.14em',
                              color: '#FFFFFF',
                              textShadow: '0 1px 6px rgba(0,0,0,0.45)',
                              marginBottom: 14,
                            }}
                          >
                            ••••  ••••  ••••  {l4}
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                            <div style={{ minWidth: 0, paddingRight: 10 }}>
                              <div style={{ fontSize: 9, color: 'rgba(255, 255, 255, 0.78)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>
                                CARDHOLDER
                              </div>
                              <div style={{ fontSize: 12.5, fontWeight: 600, color: '#FFFFFF', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {activeCard.configuration?.displayName || fullName}
                              </div>
                            </div>
                            <div style={{ textAlign: 'right', flexShrink: 0 }}>
                              <div style={{ fontSize: 9, color: 'rgba(255, 255, 255, 0.78)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>
                                EXPIRES
                              </div>
                              <div style={{ fontSize: 12, fontWeight: 600, color: '#FFFFFF', fontFamily: 'var(--font-mono)' }}>
                                {exp}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* 4 Circular Quick Actions: Details · Lock · Top up · Terms */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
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
                      disabled={busy === `card-${activeCard.id}`}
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
                        {busy === `card-${activeCard.id}` ? '...' : activeCard.status === 'locked' ? 'Unlock' : 'Lock'}
                      </span>
                    </button>

                    <button
                      type="button"
                      className="quick-action-col"
                      disabled={busy === `card-${activeCard.id}`}
                      onClick={() => handleTopUpLimit(activeCard)}
                      style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                    >
                      <div
                        className="quick-action-circle-btn"
                        style={{ background: 'rgba(255, 107, 43, 0.14)', borderColor: 'rgba(255, 107, 43, 0.42)', color: '#FF8A55' }}
                      >
                        <Plus size={20} />
                      </div>
                      <span className="quick-action-label">Top up</span>
                    </button>

                    <a
                      href="/legal/authorized-user-agreement"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="quick-action-col"
                      style={{ textDecoration: 'none' }}
                    >
                      <div className="quick-action-circle-btn">
                        <FileText size={20} />
                      </div>
                      <span className="quick-action-label">Terms</span>
                    </a>
                  </div>

                  {/* Statement */}
                  <div className="transactions-panel">
                    <div className="transactions-header-row" style={{ marginBottom: 12 }}>
                      <span className="transactions-title">Statement · •••• {activeCard.last4 || '0000'}</span>
                      <span style={{ fontSize: 11.5, fontWeight: 700, color: '#8c929c' }}>
                        {transactions.length} record{transactions.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    {renderTxList()}
                  </div>
                </div>
              )}

              {tab === 'account' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ background: '#171717', border: '1px solid #2A2A2A', borderRadius: 18, padding: 16 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 15, fontWeight: 700, color: '#FAFAFA' }}>{fullName}</div>
                        <div style={{ fontSize: 12, color: '#8C929C', marginTop: 2 }}>{auUser.email}</div>
                        <div style={{ fontSize: 11.5, color: '#71717A', marginTop: 4 }}>{company.name}</div>
                      </div>
                      <span style={{ fontSize: 11, fontWeight: 600, padding: '4px 9px', borderRadius: 999, background: 'rgba(34,197,94,0.14)', color: '#4ADE80' }}>
                        Approved
                      </span>
                    </div>
                    <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid #242424', fontSize: 11.5, color: '#A7F3D0', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <ShieldCheck size={13} color="#4ADE80" />
                      Agreement accepted on {new Date(consent.acceptedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>

                  {[
                    {
                      title: 'Switch Authorized User',
                      subtitle: 'Select another employee or search by email',
                      icon: <User size={17} color={EMBER} />,
                      onClick: openSwitcher,
                    },
                    {
                      title: 'View Authorized User Agreement',
                      subtitle: 'Open official hosted terms document',
                      icon: <FileText size={17} color={EMBER} />,
                      onClick: () => window.open('/legal/authorized-user-agreement', '_blank', 'noopener,noreferrer'),
                    },
                    {
                      title: 'Refresh Card Data',
                      subtitle: 'Reload live card limit and status from Rain',
                      icon: <RefreshCw size={17} color={EMBER} />,
                      onClick: () => loadAuthorizedUser({ companyId: company.id, userId: auUser.id, updateUrl: false }),
                    },
                    {
                      title: 'Go to Business Admin',
                      subtitle: 'Open KorePay Business management portal',
                      icon: <Building2 size={17} color={EMBER} />,
                      onClick: () => { window.location.href = '/account/business'; },
                    },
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
                        padding: 14,
                        borderRadius: 16,
                        background: '#171717',
                        border: '1px solid #2A2A2A',
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div style={{ width: 36, height: 36, borderRadius: 11, background: '#242424', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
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

                  <RainShortDisclosure />
                </div>
              )}
            </>
          )}
        </div>

        {/* Bottom Dock ONLY in Wallet Mode */}
        {isWalletMode && <AuBottomDock active={tab} onChange={setTab} />}

        {/* Switch Authorized User Bottom Sheet inside Phone Frame */}
        {isSwitcherOpen && (
          <div
            onClick={() => setIsSwitcherOpen(false)}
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
                maxHeight: '78%',
                background: '#141416',
                borderTop: '1px solid #2A2A2A',
                borderTopLeftRadius: 24,
                borderTopRightRadius: 24,
                padding: '18px 18px 26px',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                overflowY: 'auto',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 15, fontWeight: 700, color: '#FAFAFA' }}>Switch Authorized User</span>
                <button
                  type="button"
                  onClick={() => setIsSwitcherOpen(false)}
                  style={{ background: 'none', border: 'none', color: '#8C929C', cursor: 'pointer' }}
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleFindByEmail} style={{ display: 'flex', gap: 8 }}>
                <div style={{ position: 'relative', flex: 1 }}>
                  <Mail size={14} color="#71717A" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }} />
                  <input
                    type="email"
                    placeholder="Find by email..."
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    style={{ ...editableBoxStyle, padding: '10px 10px 10px 32px', fontSize: 12.5 }}
                  />
                </div>
                <button
                  type="submit"
                  style={{ padding: '0 14px', borderRadius: 10, background: EMBER, border: 'none', color: '#FFFFFF', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <Search size={15} />
                </button>
              </form>

              {loadingOptions ? (
                <div style={{ padding: '18px 0', textAlign: 'center', fontSize: 12.5, color: '#8C929C' }}>
                  Loading approved companies...
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {availableCompanies.map((c) => (
                    <div key={c.id} style={{ background: '#0E0E11', border: '1px solid #242429', borderRadius: 14, padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: '#D4D4D8' }}>{c.name}</span>
                        <span style={{ fontSize: 10, color: '#4ADE80', fontWeight: 600 }}>{c.status}</span>
                      </div>
                      {c.users.map((u) => {
                        const selected = auUser?.id === u.id;
                        return (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => {
                              setIsSwitcherOpen(false);
                              loadAuthorizedUser({ companyId: c.id, userId: u.id, updateUrl: true });
                            }}
                            style={{
                              width: '100%',
                              padding: '9px 11px',
                              borderRadius: 10,
                              background: selected ? 'rgba(255, 107, 43, 0.14)' : '#17171C',
                              border: selected ? '1px solid rgba(255, 107, 43, 0.45)' : '1px solid #26262E',
                              color: '#FAFAFA',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              textAlign: 'left',
                              cursor: 'pointer',
                              gap: 8,
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 13, fontWeight: 600 }}>
                                {`${u.firstName || ''} ${u.lastName || ''}`.trim() || 'Authorized User'}
                              </div>
                              <div style={{ fontSize: 11, color: '#8C929C', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {u.email}
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                              {u.hasConsent && (
                                <span style={{ fontSize: 9.5, color: '#4ADE80', background: 'rgba(34,197,94,0.12)', padding: '2px 6px', borderRadius: 999 }}>
                                  Accepted
                                </span>
                              )}
                              {selected && <Check size={14} color={EMBER} />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}

              <a
                href="/account/business"
                style={{
                  marginTop: 4,
                  width: '100%',
                  padding: '12px',
                  borderRadius: 12,
                  background: '#1C1C22',
                  border: '1px solid #2C2C34',
                  color: '#FAFAFA',
                  fontSize: 13,
                  fontWeight: 600,
                  textDecoration: 'none',
                  textAlign: 'center',
                  boxSizing: 'border-box',
                }}
              >
                Go to Business Admin
              </a>
            </div>
          </div>
        )}
      </div>

      {/* Centered Card Secrets Modal */}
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
              background: 'linear-gradient(180deg, #15171e 0%, #0e1015 100%)',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 22,
              padding: 22,
              color: '#FAFAFA',
              boxShadow: '0 28px 64px rgba(0, 0, 0, 0.72)',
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
              <div style={{ padding: '32px 0', textAlign: 'center', color: '#8b919e', fontSize: 13 }}>
                Decrypting card credentials on Rain Sandbox...
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {(() => {
                  const sec = cardSecretsById[activeCard.id];
                  const panDisplay = sec?.pan ? sec.pan.replace(/(\d{4})/g, '$1 ').trim() : `•••• •••• •••• ${activeCard.last4 || '0000'}`;
                  const holder = activeCard.configuration?.displayName || fullName;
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
                            style={{ background: copiedKey === 'pan' ? 'rgba(34,197,94,0.16)' : 'rgba(255,255,255,0.07)', border: 'none', color: copiedKey === 'pan' ? '#4ade80' : '#e4e6eb', borderRadius: 8, padding: '6px 10px', fontSize: 11.5, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            {copiedKey === 'pan' ? <Check size={12} /> : <Copy size={12} />}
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
    </div>
  );
};

const fieldLabelStyle: React.CSSProperties = {
  fontSize: 11.5,
  fontWeight: 600,
  color: '#8C929C',
  marginBottom: 5,
  display: 'block',
};

const readOnlyBoxStyle: React.CSSProperties = {
  padding: '11px 13px',
  borderRadius: 12,
  background: '#0E0E10',
  border: '1px solid #242428',
  fontSize: 13.5,
  fontWeight: 500,
  color: '#FAFAFA',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

const editableBoxStyle: React.CSSProperties = {
  width: '100%',
  padding: '11px 13px',
  borderRadius: 12,
  background: '#0E0E10',
  border: '1px solid #2A2A2E',
  fontSize: 13.5,
  fontWeight: 500,
  color: '#FAFAFA',
  outline: 'none',
  boxSizing: 'border-box',
};

const splitCardStyle: React.CSSProperties = {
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
};
