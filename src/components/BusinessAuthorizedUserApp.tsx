import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  Loader2,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  ShieldCheck,
  Snowflake,
  Unlock,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { RainShortDisclosure } from './RainDisclosures';

const EMBER = '#FF6B2B';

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

interface SandboxCompanyOption {
  id: string;
  name: string;
  status: string;
  users: AuUser[];
}

async function callBizPublicApi(action: string, params?: Record<string, unknown>, method: 'GET' | 'POST' = 'GET') {
  const qs = new URLSearchParams({ action });
  let url = `/api/rain-gateway?${qs.toString()}`;
  const init: RequestInit = { method, headers: { 'Content-Type': 'application/json' } };

  if (method === 'GET' && params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v) !== '') qs.set(k, String(v));
    });
    url = `/api/rain-gateway?${qs.toString()}`;
  } else if (method === 'POST') {
    init.body = JSON.stringify(params || {});
  }

  const r = await fetch(url, init);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    throw new Error(d?.error || d?.message || `Request failed (${r.status})`);
  }
  return d;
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

  // Lookup / Selector state (View A)
  const [emailInput, setEmailInput] = useState(initialQuery.email || '');
  const [sandboxOptions, setSandboxOptions] = useState<SandboxCompanyOption[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [companiesExpanded, setCompaniesExpanded] = useState(true);

  // Agreement & Create Card form state (View B)
  const [displayName, setDisplayName] = useState('KorePay Corporate Card');
  const [limitUsd, setLimitUsd] = useState('500');
  const [acceptedAgreement, setAcceptedAgreement] = useState(false);
  const [agreementOpened, setAgreementOpened] = useState(false);
  const [agreementScrolled, setAgreementScrolled] = useState(false);

  // Card Wallet modals (View C)
  const [secretsModalOpen, setSecretsModalOpen] = useState(false);
  const [fetchingSecrets, setFetchingSecrets] = useState(false);
  const [cardSecretsById, setCardSecretsById] = useState<Record<string, { pan: string; cvc: string }>>({});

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

  const loadAuthorizedUser = useCallback(
    async (opts: { companyId?: string; userId?: string; email?: string; updateUrl?: boolean }) => {
      setError(null);
      setLoading(true);
      try {
        const res = await callBizPublicApi('business-get-authorized-user', {
          companyId: opts.companyId,
          userId: opts.userId,
          email: opts.email,
        });
        setCompany(res.company || null);
        setAuUser(res.user || null);
        setCards(Array.isArray(res.cards) ? res.cards : []);
        setTransactions(Array.isArray(res.transactions) ? res.transactions : []);
        setConsent(res.consent || null);
        const fn = String(res.user?.firstName || '').trim();
        if (fn) setDisplayName(`${fn} Corporate Card`);
        if (opts.updateUrl !== false && res.company?.id && res.user?.id) {
          syncUrlParams(res.company.id, res.user.id);
        }
      } catch (err: any) {
        setError(err?.message || 'Unable to load Authorized User profile.');
        setCompany(null);
        setAuUser(null);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const loadCompanyOptions = useCallback(async () => {
    setLoadingOptions(true);
    try {
      const res = await callBizPublicApi('business-get-authorized-user', { listCompanies: '1' });
      setSandboxOptions(Array.isArray(res.companies) ? res.companies : []);
    } catch {
      // Non-fatal in lookup view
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
      setLoading(false);
      loadCompanyOptions();
    }
  }, [initialQuery, loadAuthorizedUser, loadCompanyOptions]);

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

  const handleFindByEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = emailInput.trim().toLowerCase();
    if (!cleanEmail) return;
    await loadAuthorizedUser({ email: cleanEmail, updateUrl: true });
  };

  const handleAcceptAndGetCard = async () => {
    if (!company?.id || !auUser?.id || !acceptedAgreement) return;
    setBusy('accept');
    setError(null);
    try {
      const limitCents = Math.max(100, Math.round(Number(limitUsd || '500') * 100));
      const res = await callBizPublicApi(
        'business-accept-authorized-user',
        {
          companyId: company.id,
          userId: auUser.id,
          accepted: true,
          agreementUrl: '/legal/authorized-user-agreement',
          displayName: displayName.trim() || `${auUser.firstName || 'Corporate'} Card`,
          limitAmount: limitCents,
        },
        'POST'
      );
      if (res?.consent) setConsent(res.consent);
      await loadAuthorizedUser({ companyId: company.id, userId: auUser.id, updateUrl: false });
      showToast('Agreement accepted and corporate card activated!');
    } catch (err: any) {
      setError(err?.message || 'Failed to activate Authorized User card.');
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
  const fullName = auUser
    ? `${auUser.firstName || ''} ${auUser.lastName || ''}`.trim() || 'Authorized User'
    : 'Authorized User';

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

  return (
    <div className="kast-backdrop">
      <div className="kast-phone-frame" style={{ background: '#090909' }}>
        <div className="kast-dynamic-island" style={{ zIndex: 10 }} />
        <div className="kp-home-ambient-glow" aria-hidden="true" />

        {toast && (
          <div
            style={{
              position: 'absolute',
              top: 52,
              left: 16,
              right: 16,
              zIndex: 150,
              padding: '10px 14px',
              borderRadius: 12,
              background: 'rgba(16, 185, 129, 0.16)',
              border: '1px solid rgba(52, 211, 153, 0.4)',
              color: '#A7F3D0',
              fontSize: 12.5,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              backdropFilter: 'blur(8px)',
            }}
          >
            <CheckCircle2 size={15} /> {toast}
          </div>
        )}

        <div
          className="kast-screen hide-scrollbar"
          style={{
            zIndex: 2,
            padding: '44px 18px 40px',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            overflowY: 'auto',
          }}
        >
          {/* Top Bar */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <img src="/korepay-logo.png" alt="KorePay" style={{ height: 22, width: 'auto' }} />
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 700,
                  padding: '3px 9px',
                  borderRadius: 999,
                  background: 'rgba(255, 107, 43, 0.15)',
                  border: '1px solid rgba(255, 107, 43, 0.35)',
                  color: '#FF9E75',
                  letterSpacing: '0.04em',
                  whiteSpace: 'nowrap',
                }}
              >
                AUTHORIZED USER
              </span>
            </div>

            {auUser ? (
              <button
                type="button"
                onClick={() => {
                  setCompany(null);
                  setAuUser(null);
                  setCards([]);
                  setConsent(null);
                  setAcceptedAgreement(false);
                  setError(null);
                  syncUrlParams('', '');
                  loadCompanyOptions();
                }}
                style={{
                  background: '#18181B',
                  border: '1px solid #2A2A2E',
                  color: '#D4D4D8',
                  borderRadius: 10,
                  padding: '6px 10px',
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <ArrowLeft size={13} /> Switch User
              </button>
            ) : (
              <a
                href="/account/business"
                style={{
                  background: '#18181B',
                  border: '1px solid #2A2A2E',
                  color: '#D4D4D8',
                  borderRadius: 10,
                  padding: '6px 10px',
                  fontSize: 11.5,
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                Business Admin
              </a>
            )}
          </div>

          {error && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                background: 'rgba(239, 68, 68, 0.12)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#FCA5A5',
                fontSize: 12.5,
                lineHeight: 1.45,
              }}
            >
              {error}
            </div>
          )}

          {loading ? (
            <div
              style={{
                padding: '56px 16px',
                textAlign: 'center',
                color: '#8C929C',
                fontSize: 13.5,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <Loader2 size={24} color={EMBER} className="spin" />
              Loading Authorized User portal...
            </div>
          ) : !auUser || !company ? (
            /* ══════════════════════════ VIEW A: FIND OR SELECT INVITED USER ══════════════════════════ */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div
                style={{
                  background: '#141519',
                  border: '1px solid #27282F',
                  borderRadius: 18,
                  padding: '20px 18px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 12,
                      background: 'rgba(255, 107, 43, 0.14)',
                      border: '1px solid rgba(255, 107, 43, 0.34)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: EMBER,
                      flexShrink: 0,
                    }}
                  >
                    <User size={20} />
                  </div>
                  <div>
                    <h1 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#FAFAFA' }}>
                      Employee Card Onboarding
                    </h1>
                    <p style={{ margin: '2px 0 0', fontSize: 12, color: '#8C929C', lineHeight: 1.4 }}>
                      Enter the corporate email registered by your company admin to accept the Authorized User Agreement and receive your card.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleFindByEmail} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ position: 'relative' }}>
                    <Mail
                      size={15}
                      color="#71717A"
                      style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }}
                    />
                    <input
                      type="email"
                      required
                      placeholder="employee@company.com"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '12px 12px 12px 36px',
                        borderRadius: 12,
                        background: '#0C0D10',
                        border: '1px solid #2A2C34',
                        color: '#FAFAFA',
                        fontSize: 13.5,
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>
                  <button
                    type="submit"
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: 12,
                      background: EMBER,
                      border: 'none',
                      color: '#FFFFFF',
                      fontSize: 13.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Find My Corporate Invite
                  </button>
                </form>
              </div>

              {/* Approved Sandbox Companies Selector */}
              <div
                style={{
                  background: '#141519',
                  border: '1px solid #27282F',
                  borderRadius: 18,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <button
                  type="button"
                  onClick={() => setCompaniesExpanded((v) => !v)}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    color: '#FAFAFA',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                    width: '100%',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Building2 size={16} color={EMBER} />
                    <span style={{ fontSize: 13.5, fontWeight: 700 }}>Approved Sandbox Companies</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <RefreshCw
                      size={13}
                      color="#8C929C"
                      onClick={(e) => {
                        e.stopPropagation();
                        loadCompanyOptions();
                      }}
                    />
                    {companiesExpanded ? <ChevronUp size={16} color="#8C929C" /> : <ChevronDown size={16} color="#8C929C" />}
                  </div>
                </button>

                {companiesExpanded && (
                  loadingOptions ? (
                    <div style={{ padding: '14px 0', textAlign: 'center', fontSize: 12, color: '#8C929C' }}>
                      Loading approved companies &amp; users...
                    </div>
                  ) : sandboxOptions.length === 0 ? (
                    <div style={{ fontSize: 12, color: '#8C929C', padding: '8px 0' }}>
                      No approved companies found in sandbox yet. Add a company in <a href="/account/business" style={{ color: '#FF9E75' }}>/account/business</a>.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 330, overflowY: 'auto' }}>
                      {sandboxOptions.map((c) => (
                        <div
                          key={c.id}
                          style={{
                            background: '#0D0E12',
                            border: '1px solid #22242C',
                            borderRadius: 12,
                            padding: 10,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 12.5, fontWeight: 700, color: '#FAFAFA' }}>{c.name}</span>
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                padding: '2px 7px',
                                borderRadius: 999,
                                background: 'rgba(34,197,94,0.14)',
                                color: '#4ADE80',
                              }}
                            >
                              {c.status}
                            </span>
                          </div>
                          {c.users.length === 0 ? (
                            <div style={{ fontSize: 11.5, color: '#71717A' }}>No users added yet</div>
                          ) : (
                            c.users.map((u) => (
                              <button
                                key={u.id}
                                type="button"
                                onClick={() => loadAuthorizedUser({ companyId: c.id, userId: u.id, updateUrl: true })}
                                style={{
                                  width: '100%',
                                  padding: '8px 10px',
                                  borderRadius: 9,
                                  background: '#17181E',
                                  border: '1px solid #282A33',
                                  color: '#FAFAFA',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: 8,
                                  cursor: 'pointer',
                                  textAlign: 'left',
                                }}
                              >
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                                    {`${u.firstName || ''} ${u.lastName || ''}`.trim() || 'Authorized User'}
                                  </div>
                                  <div style={{ fontSize: 11, color: '#8C929C', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {u.email}
                                  </div>
                                </div>
                                <ChevronRight size={15} color="#FF9E75" />
                              </button>
                            ))
                          )}
                        </div>
                      ))}
                    </div>
                  )
                )}
              </div>
            </div>
          ) : !consent || !activeCard ? (
            /* ══════════════════════════ VIEW B: CREATE A CARD & ACCEPT AUTHORIZED USER AGREEMENT ══════════════════════════ */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Approved Company Context Banner */}
              <div
                style={{
                  background: '#141519',
                  border: '1px solid #262830',
                  borderRadius: 16,
                  padding: '12px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <Building2 size={17} color={EMBER} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 11, color: '#8C929C' }}>Approved Company</div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: '#FAFAFA', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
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

              {/* Main Card Activation Form (Matches Rain Authorized User Onboarding Flow) */}
              <div
                style={{
                  background: '#141519',
                  border: '1px solid #27282F',
                  borderRadius: 20,
                  padding: '22px 18px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 16,
                }}
              >
                <div>
                  <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#FFFFFF', letterSpacing: '-0.02em' }}>
                    Create a Card
                  </h1>
                  <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#9CA3AF' }}>
                    Fill in the information below and accept the Authorized User Agreement to receive your corporate Visa card.
                  </p>
                </div>

                {/* Verified Authorized User Information */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div>
                      <div style={fieldLabelStyle}>First Name</div>
                      <div style={readOnlyFieldStyle}>{auUser.firstName || '—'}</div>
                    </div>
                    <div>
                      <div style={fieldLabelStyle}>Last Name</div>
                      <div style={readOnlyFieldStyle}>{auUser.lastName || '—'}</div>
                    </div>
                  </div>
                  <div>
                    <div style={fieldLabelStyle}>Email</div>
                    <div style={readOnlyFieldStyle}>{auUser.email || '—'}</div>
                  </div>

                  <div>
                    <label style={fieldLabelStyle}>Card Label</label>
                    <input
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="KorePay Corporate Card"
                      style={editableFieldStyle}
                    />
                  </div>

                  <div>
                    <label style={fieldLabelStyle}>Monthly Limit (USD)</label>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {['250', '500', '1000', '2500'].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setLimitUsd(amt)}
                          style={{
                            flex: 1,
                            minWidth: 62,
                            padding: '9px 8px',
                            borderRadius: 10,
                            border: limitUsd === amt ? '1px solid rgba(255,107,43,0.65)' : '1px solid #2A2C34',
                            background: limitUsd === amt ? 'rgba(255,107,43,0.16)' : '#0C0D10',
                            color: limitUsd === amt ? '#FF9E75' : '#A1A1AA',
                            fontSize: 12.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          ${Number(amt).toLocaleString('en-US')}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Required Checkbox: I accept the Authorized User Agreement */}
                <div
                  style={{
                    padding: '13px 14px',
                    borderRadius: 14,
                    background: acceptedAgreement ? 'rgba(255, 107, 43, 0.08)' : '#0C0D10',
                    border: acceptedAgreement ? '1px solid rgba(255, 107, 43, 0.45)' : '1px solid #2A2C34',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      fontSize: 13,
                      color: '#F4F4F5',
                      lineHeight: 1.45,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={acceptedAgreement}
                      onChange={(e) => setAcceptedAgreement(e.target.checked)}
                      style={{ marginTop: 2, width: 16, height: 16, accentColor: EMBER, flexShrink: 0, cursor: 'pointer' }}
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
                          color: '#FF8A55',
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
                        fontSize: 11,
                        color: agreementScrolled ? '#4ADE80' : '#A1A1AA',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        paddingLeft: 26,
                      }}
                    >
                      <CheckCircle2 size={12} />
                      {agreementScrolled
                        ? 'Agreement reviewed to the end'
                        : 'Agreement opened in new tab — scroll to the end and check the box above'}
                    </div>
                  )}
                </div>

                {/* Primary CTA: Get my card */}
                <button
                  type="button"
                  disabled={!acceptedAgreement || busy === 'accept'}
                  onClick={handleAcceptAndGetCard}
                  style={{
                    width: '100%',
                    padding: '14px 16px',
                    borderRadius: 14,
                    background: acceptedAgreement ? EMBER : '#24252C',
                    border: 'none',
                    color: acceptedAgreement ? '#FFFFFF' : '#71717A',
                    fontSize: 14.5,
                    fontWeight: 700,
                    cursor: !acceptedAgreement || busy === 'accept' ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    transition: 'background 0.15s ease',
                  }}
                >
                  {busy === 'accept' ? (
                    <>
                      <Loader2 size={16} className="spin" /> Issuing Corporate Card...
                    </>
                  ) : (
                    <>Get my card</>
                  )}
                </button>
              </div>
            </div>
          ) : (
            /* ══════════════════════════ VIEW C: AUTHORIZED USER CARD WALLET ══════════════════════════ */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Confirmed Agreement Status */}
              <div
                style={{
                  background: 'rgba(16, 185, 129, 0.1)',
                  border: '1px solid rgba(52, 211, 153, 0.32)',
                  borderRadius: 14,
                  padding: '10px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <ShieldCheck size={16} color="#4ADE80" style={{ flexShrink: 0 }} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#A7F3D0' }}>
                      Authorized User Agreement Accepted
                    </div>
                    <div style={{ fontSize: 11, color: '#6EE7B7', opacity: 0.85, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {company.name} · {new Date(consent.acceptedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                </div>
                <a
                  href="/legal/authorized-user-agreement"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ fontSize: 11, color: '#A7F3D0', fontWeight: 600, textDecoration: 'underline', flexShrink: 0 }}
                >
                  Terms
                </a>
              </div>

              {/* Visa Corporate Card Visual */}
              {(() => {
                const isLocked = activeCard.status === 'locked';
                const l4 = activeCard.last4 || '0000';
                const exp = `${activeCard.expirationMonth || '12'}/${String(activeCard.expirationYear || '2030').slice(-2)}`;
                const limitDisplay = (Number(activeCard.limit?.amount || 0) / 100).toFixed(2);

                return (
                  <>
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
                          BIZ · ${(Number(activeCard.limit?.amount || 0) / 100).toFixed(0)} LIM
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

                    {/* Card Balance / Limit Panel (Matches Rain PDF Wallet screen) */}
                    <div
                      style={{
                        background: '#141519',
                        border: '1px solid #262830',
                        borderRadius: 18,
                        padding: '16px 18px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 14,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ fontSize: 11.5, color: '#8C929C' }}>Card Balance (Monthly Limit)</div>
                          <div style={{ fontSize: 28, fontWeight: 700, color: '#FAFAFA', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                            ${limitDisplay}
                          </div>
                        </div>
                        <span style={{ fontSize: 11, fontWeight: 600, color: '#4ADE80', background: 'rgba(34,197,94,0.12)', padding: '4px 9px', borderRadius: 999 }}>
                          {activeCard.status || 'active'}
                        </span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                        <button
                          type="button"
                          onClick={() => {
                            setSecretsModalOpen(true);
                            if (!cardSecretsById[activeCard.id]) handleFetchCardSecrets(activeCard.id);
                          }}
                          style={walletBtnStyle}
                        >
                          <Eye size={14} color={EMBER} /> Details
                        </button>
                        <button
                          type="button"
                          disabled={busy === `card-${activeCard.id}`}
                          onClick={() => handleTopUpLimit(activeCard)}
                          style={walletBtnStyle}
                        >
                          <Plus size={14} color={EMBER} /> Top up
                        </button>
                        <button
                          type="button"
                          disabled={busy === `card-${activeCard.id}`}
                          onClick={() => handleCardToggleFreeze(activeCard)}
                          style={walletBtnStyle}
                        >
                          {isLocked ? <Unlock size={14} color="#60A5FA" /> : <Snowflake size={14} color="#60A5FA" />}
                          {isLocked ? 'Unfreeze' : 'Freeze'}
                        </button>
                      </div>
                    </div>

                    {/* Card Statement */}
                    <div
                      style={{
                        background: '#141519',
                        border: '1px solid #262830',
                        borderRadius: 18,
                        padding: 16,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                        <span style={{ fontSize: 14, fontWeight: 700, color: '#FAFAFA' }}>
                          Card Activity · •••• {l4}
                        </span>
                        <span style={{ fontSize: 11.5, color: '#8C929C' }}>
                          {transactions.length} record{transactions.length === 1 ? '' : 's'}
                        </span>
                      </div>

                      {transactions.length === 0 ? (
                        <div style={{ padding: '16px 10px', textAlign: 'center', fontSize: 12.5, color: '#8C929C' }}>
                          No purchases recorded on this corporate card yet.
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          {transactions.map((tx: any, idx: number) => {
                            const amt = Math.abs(Number(tx.spend?.amount ?? tx.amount ?? 0)) / 100;
                            const merchant = tx.spend?.merchantName || 'Visa Purchase';
                            return (
                              <div
                                key={tx.id || idx}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  padding: '10px 12px',
                                  borderRadius: 12,
                                  background: '#0D0E12',
                                  border: '1px solid #22242C',
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                  <ArrowUpRight size={15} color="#FCA5A5" />
                                  <div>
                                    <div style={{ fontSize: 13, fontWeight: 600, color: '#FAFAFA' }}>{merchant}</div>
                                    <div style={{ fontSize: 11, color: '#71717A' }}>{tx.spend?.status || 'completed'}</div>
                                  </div>
                                </div>
                                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#FAFAFA', fontVariantNumeric: 'tabular-nums' }}>
                                  -${amt.toFixed(2)}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}

              <RainShortDisclosure />
            </div>
          )}
        </div>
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
  color: '#A1A1AA',
  marginBottom: 5,
  display: 'block',
};

const readOnlyFieldStyle: React.CSSProperties = {
  padding: '10px 12px',
  borderRadius: 10,
  background: '#0C0D10',
  border: '1px solid #24262E',
  fontSize: 13.5,
  fontWeight: 500,
  color: '#FAFAFA',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

const editableFieldStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: 10,
  background: '#0C0D10',
  border: '1px solid #2A2C34',
  fontSize: 13.5,
  fontWeight: 500,
  color: '#FAFAFA',
  outline: 'none',
  boxSizing: 'border-box',
};

const walletBtnStyle: React.CSSProperties = {
  padding: '10px 8px',
  borderRadius: 12,
  background: '#1C1D24',
  border: '1px solid #2B2D37',
  color: '#FAFAFA',
  fontSize: 12.5,
  fontWeight: 600,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 5,
};
