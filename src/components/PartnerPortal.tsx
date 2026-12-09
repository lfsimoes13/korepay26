import React, { useEffect, useMemo, useState } from 'react';
import { usePrivy } from '@privy-io/react-auth';
import {
  Shield,
  Fingerprint,
  Copy,
  Check,
  LogOut,
  FileDown,
  Lock,
  TrendingUp,
  Users,
  Activity,
  BarChart3,
  Tag,
  LayoutDashboard,
  Search,
  Calendar,
  Menu,
  X
} from 'lucide-react';
import { exportAffiliateReportAsPdf } from '../utils/receiptExport';

interface PartnerPortalProps {
  slug: string;
}

type PartnerTab = 'overview' | 'referrals' | 'analytics' | 'codes';
type PeriodFilter = '7d' | '14d' | '30d' | '90d' | 'all';

function toBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function PartnerPortal({ slug }: PartnerPortalProps) {
  const { ready, authenticated, user, login, logout, getAccessToken } = usePrivy();

  const [biometricSupported, setBiometricSupported] = useState<boolean | null>(null);
  const [biometricUnlocked, setBiometricUnlocked] = useState(false);
  const [biometricAutoFailed, setBiometricAutoFailed] = useState(false);
  const biometricAutoTriedRef = React.useRef(false);
  const [biometricLoading, setBiometricLoading] = useState(false);
  const [biometricError, setBiometricError] = useState('');

  const [loadingData, setLoadingData] = useState(false);
  const [apiError, setApiError] = useState('');
  const [data, setData] = useState<any | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Navigation & Filters
  const [activeTab, setActiveTab] = useState<PartnerTab>('overview');
  const [period, setPeriod] = useState<PeriodFilter>('30d');
  const [refSearch, setRefSearch] = useState('');
  const [refStatusFilter, setRefStatusFilter] = useState<'all' | 'active' | 'bot'>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const credStorageKey = `korepay_partner_bio_${slug}_${user?.id || 'anon'}`;

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        if (
          typeof window !== 'undefined' &&
          window.PublicKeyCredential &&
          typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
        ) {
          const ok = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
          if (mounted) setBiometricSupported(ok);
        } else {
          if (mounted) setBiometricSupported(false);
        }
      } catch {
        if (mounted) setBiometricSupported(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const hasRegisteredBiometric = () => {
    try {
      return !!localStorage.getItem(credStorageKey);
    } catch {
      return false;
    }
  };

  const handleBiometricVerify = async () => {
    setBiometricError('');
    setBiometricLoading(true);
    try {
      const challenge = new Uint8Array(32);
      crypto.getRandomValues(challenge);
      const existingCredId = localStorage.getItem(credStorageKey);

      if (!existingCredId) {
        const userIdBytes = new TextEncoder().encode((user?.id || slug).slice(0, 48));
        const cred = (await navigator.credentials.create({
          publicKey: {
            challenge,
            rp: { name: 'KorePay Partner Portal' },
            user: {
              id: userIdBytes,
              name: user?.email?.address || `partner-${slug}`,
              displayName: `Representante ${slug}`
            },
            pubKeyCredParams: [
              { type: 'public-key', alg: -7 },
              { type: 'public-key', alg: -257 }
            ],
            authenticatorSelection: {
              authenticatorAttachment: 'platform',
              userVerification: 'required',
              residentKey: 'preferred'
            },
            timeout: 60000
          }
        })) as PublicKeyCredential | null;

        if (!cred) throw new Error('Biometria cancelada.');
        localStorage.setItem(credStorageKey, toBase64Url(cred.rawId));
        setBiometricUnlocked(true);
      } else {
        const assertion = await navigator.credentials.get({
          publicKey: {
            challenge,
            allowCredentials: [
              {
                type: 'public-key',
                id: fromBase64Url(existingCredId) as BufferSource
              }
            ],
            userVerification: 'required',
            timeout: 60000
          }
        });
        if (!assertion) throw new Error('Verificação biométrica cancelada.');
        setBiometricUnlocked(true);
      }
    } catch (err: any) {
      const msg =
        err?.name === 'NotAllowedError'
          ? 'Verificação biométrica cancelada ou não autorizada. Tente novamente.'
          : err?.message || 'Falha ao validar Touch ID / Face ID.';
      setBiometricAutoFailed(true);
      setBiometricError(msg);
    } finally {
      setBiometricLoading(false);
    }
  };

  // Dispara biometria automaticamente ao entrar no Portal Partners quando já cadastrada
  useEffect(() => {
    if (!authenticated || biometricUnlocked || biometricSupported !== true || biometricAutoTriedRef.current) return;
    if (!hasRegisteredBiometric()) return;
    biometricAutoTriedRef.current = true;
    handleBiometricVerify();
  }, [authenticated, biometricUnlocked, biometricSupported]);

  useEffect(() => {
    if (!authenticated || !biometricUnlocked) return;
    let cancelled = false;
    (async () => {
      setLoadingData(true);
      setApiError('');
      try {
        const token = await getAccessToken();
        const r = await fetch(`/api/rain-gateway?action=get-partner-dashboard&slug=${encodeURIComponent(slug)}`, {
          method: 'GET',
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Acesso negado ao portal do representante.');
        if (!cancelled) setData(d);
      } catch (err: any) {
        if (!cancelled) setApiError(err?.message || 'Erro ao carregar dados do representante.');
      } finally {
        if (!cancelled) setLoadingData(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authenticated, biometricUnlocked, slug]);

  // Dados filtrados pelo período selecionado
  const computed = useMemo(() => {
    const allRefs: any[] = data?.referrals || [];
    const nowMs = Date.now();
    const periodDaysMap: Record<PeriodFilter, number> = {
      '7d': 7,
      '14d': 14,
      '30d': 30,
      '90d': 90,
      all: 3650
    };
    const daysCount = periodDaysMap[period];
    const cutoffMs = period === 'all' ? 0 : nowMs - daysCount * 86400000;

    const periodRefs = allRefs.filter((r) => new Date(r.redeemedAt).getTime() >= cutoffMs);
    const activeCount = periodRefs.filter((r) => String(r.accountStatus || '').toLowerCase().includes('korepay')).length;
    const botOnlyCount = Math.max(0, periodRefs.length - activeCount);
    const conversionPct = periodRefs.length > 0 ? Math.round((activeCount / periodRefs.length) * 100) : 0;

    // Série diária para gráficos (até 30 barras visíveis; para 90d/all agrupa últimos 30 dias)
    const chartDays = period === '7d' ? 7 : period === '14d' ? 14 : 30;
    const series: { date: string; label: string; count: number; cumulative: number }[] = [];
    for (let i = chartDays - 1; i >= 0; i--) {
      const d = new Date(nowMs - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      const label = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      series.push({ date: key, label, count: 0, cumulative: 0 });
    }
    const dayMap = new Map(series.map((s) => [s.date, s]));
    for (const r of periodRefs) {
      const k = String(r.redeemedAt || '').slice(0, 10);
      const b = dayMap.get(k);
      if (b) b.count += 1;
    }
    let running = 0;
    for (const s of series) {
      running += s.count;
      s.cumulative = running;
    }

    // Distribuição por código
    const codeCounts = new Map<string, number>();
    for (const c of data?.partner?.codes || []) codeCounts.set(c, 0);
    for (const r of periodRefs) {
      const k = String(r.code || 'OUTRO').toUpperCase();
      codeCounts.set(k, (codeCounts.get(k) || 0) + 1);
    }
    const codeBreakdown = Array.from(codeCounts.entries())
      .map(([code, count]) => ({ code, count }))
      .sort((a, b) => b.count - a.count);

    // Tabela filtrada por busca + status
    const q = refSearch.trim().toLowerCase();
    const filteredRefs = periodRefs.filter((r) => {
      if (refStatusFilter === 'active' && !String(r.accountStatus || '').toLowerCase().includes('korepay')) return false;
      if (refStatusFilter === 'bot' && String(r.accountStatus || '').toLowerCase().includes('korepay')) return false;
      if (!q) return true;
      return (
        String(r.displayName || '').toLowerCase().includes(q) ||
        String(r.username || '').toLowerCase().includes(q) ||
        String(r.code || '').toLowerCase().includes(q)
      );
    });

    return {
      periodRefs,
      filteredRefs,
      activeCount,
      botOnlyCount,
      conversionPct,
      series,
      maxDay: Math.max(1, ...series.map((s) => s.count)),
      maxCum: Math.max(1, ...series.map((s) => s.cumulative)),
      codeBreakdown,
      maxCodeCount: Math.max(1, ...codeBreakdown.map((c) => c.count))
    };
  }, [data, period, refSearch, refStatusFilter]);

  const handleCopy = (key: string, val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const loggedUserEmail = user?.email?.address || user?.google?.email || user?.apple?.email || '';
  const loggedUserDisplay =
    loggedUserEmail ||
    (user?.telegram?.username ? `@${user.telegram.username}` : '') ||
    data?.partner?.ownerLabel ||
    `Parceiro ${slug}`;
  const loggedInitials = loggedUserDisplay
    .replace(/^@/, '')
    .slice(0, 2)
    .toUpperCase();

  const periodLabels: Record<PeriodFilter, string> = {
    '7d': 'Últimos 7 dias',
    '14d': 'Últimos 14 dias',
    '30d': 'Últimos 30 dias',
    '90d': 'Últimos 90 dias',
    all: 'Todo o período'
  };

  const handleExportPdf = () => {
    if (!data) return;
    exportAffiliateReportAsPdf({
      ownerLabel: data.partner.ownerLabel,
      codes: data.partner.codes || [],
      periodLabel: periodLabels[period],
      kpis: [
        { label: `Indicações (${periodLabels[period]})`, value: String(computed.periodRefs.length), sub: `${data.kpis.totalReferrals} no histórico` },
        { label: 'Volume Agregado', value: `$${Number(data.kpis.totalReferredVolumeUsdt || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}`, sub: 'USDT movimentado' },
        { label: 'Ticket Médio', value: `$${Number(data.kpis.avgTicketUsdt || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}`, sub: `${data.kpis.totalReferredTxCount} ops` },
        { label: 'Taxa de Ativação', value: `${computed.conversionPct}%`, sub: `${computed.activeCount} ativos` }
      ],
      dailySeries: computed.series.map((d) => ({ label: d.label, count: d.count })),
      rows: computed.periodRefs.map((r: any) => ({
        date: new Date(r.redeemedAt).toLocaleString('pt-BR'),
        name: `${r.displayName}${r.username ? ` (${r.username})` : ''}`,
        code: r.code,
        extra: r.accountStatus || 'Ativado'
      }))
    });
  };

  // Tela de carregamento inicial
  if (!ready) {
    return (
      <div style={{ minHeight: '100vh', background: '#09090b', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center', opacity: 0.7 }}>Carregando Portal do Representante...</div>
      </div>
    );
  }

  // Passo 1: Login obrigatório (Editorial Full-Bleed)
  if (!authenticated) {
    return (
      <div
        style={{
          minHeight: '100vh',
          position: 'relative',
          color: '#fff',
          backgroundColor: '#09090b',
          backgroundImage: `linear-gradient(95deg, rgba(9,9,11,0.92) 0%, rgba(9,9,11,0.68) 44%, rgba(9,9,11,0.14) 100%), url('/partner-bg.jpg')`,
          backgroundSize: 'cover',
          backgroundPosition: '76% center',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: 'clamp(28px, 5vw, 56px)'
        }}
      >
        {/* Top Wordmark */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <img src="/korepay-logo.png" alt="KorePay" style={{ height: 36, width: 'auto', objectFit: 'contain' }} />
          <span style={{ width: 1, height: 22, background: 'rgba(255,255,255,0.32)' }} />
          <span style={{ fontSize: 18, fontWeight: 600, letterSpacing: '0.16em', color: 'rgba(255,255,255,0.84)', textTransform: 'uppercase' }}>
            Partners
          </span>
        </div>

        {/* Editorial Left Block */}
        <div style={{ maxWidth: 640, margin: 'auto 0', padding: '44px 0' }}>
          <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '0.04em', color: 'rgba(255,255,255,0.68)', marginBottom: 18 }}>
            partner.korepay.us.com / {slug}
          </div>
          <h1 style={{ fontSize: 'clamp(46px, 6vw, 68px)', fontWeight: 700, lineHeight: 1.05, letterSpacing: '-0.03em', margin: '0 0 22px', color: '#fff' }}>
            Acesso do<br />Representante.
          </h1>
          <p style={{ fontSize: 22, color: 'rgba(255,255,255,0.78)', lineHeight: 1.5, margin: '0 0 38px', maxWidth: 540 }}>
            Acompanhe suas indicações, volume movimentado e performance em tempo real com privacidade total.
          </p>

          <button
            type="button"
            onClick={() => login()}
            style={{
              height: 64,
              padding: '0 38px',
              borderRadius: 999,
              border: 'none',
              background: '#ffffff',
              color: '#09090b',
              fontWeight: 700,
              fontSize: 20,
              letterSpacing: '-0.01em',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 12,
              boxShadow: '0 12px 34px rgba(0,0,0,0.38)'
            }}
          >
            Entrar na minha conta
            <span style={{ fontSize: 22 }}>→</span>
          </button>
        </div>

        {/* Footer */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap', fontSize: 16, color: 'rgba(255,255,255,0.58)' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Fingerprint size={18} /> Touch ID / Face ID obrigatório
          </span>
          <span>·</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Lock size={16} /> Somente leitura
          </span>
        </div>
      </div>
    );
  }

  // Passo 2: Gate obrigatório de Touch ID / Face ID (Editorial Full-Bleed)
  if (!biometricUnlocked) {
    const alreadyRegistered = hasRegisteredBiometric();
    return (
      <div
        style={{
          minHeight: '100vh',
          position: 'relative',
          color: '#fff',
          backgroundColor: '#09090b',
          backgroundImage: `linear-gradient(95deg, rgba(9,9,11,0.94) 0%, rgba(9,9,11,0.72) 46%, rgba(9,9,11,0.16) 100%), url('/partner-bg.jpg')`,
          backgroundSize: 'cover',
          backgroundPosition: '76% center',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: 'clamp(28px, 5vw, 56px)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <img src="/korepay-logo.png" alt="KorePay" style={{ height: 36, width: 'auto', objectFit: 'contain' }} />
          <span style={{ width: 1, height: 22, background: 'rgba(255,255,255,0.32)' }} />
          <span style={{ fontSize: 18, fontWeight: 600, letterSpacing: '0.16em', color: 'rgba(255,255,255,0.84)', textTransform: 'uppercase' }}>
            Partners
          </span>
        </div>

        <div style={{ maxWidth: 640, margin: 'auto 0', padding: '44px 0' }}>
          <div style={{ fontSize: 18, fontWeight: 600, color: 'rgba(255,255,255,0.65)', marginBottom: 16 }}>
            Conectado como <strong style={{ color: '#fff' }}>{loggedUserDisplay}</strong>
          </div>
          <h2 style={{ fontSize: 'clamp(42px, 5.4vw, 60px)', fontWeight: 700, lineHeight: 1.06, letterSpacing: '-0.03em', margin: '0 0 20px', color: '#fff' }}>
            {alreadyRegistered ? 'Confirme sua biometria.' : 'Ative seu Touch ID.'}
          </h2>
          <p style={{ fontSize: 21, color: 'rgba(255,255,255,0.76)', lineHeight: 1.5, margin: '0 0 36px', maxWidth: 540 }}>
            Para proteger seus dados comerciais, o portal exige verificação biométrica do dispositivo antes de liberar o painel.
          </p>

          {biometricSupported === false ? (
            <div style={{ background: 'rgba(239,68,68,0.16)', backdropFilter: 'blur(8px)', border: '1px solid rgba(239,68,68,0.4)', borderRadius: 14, padding: 18, fontSize: 16, color: '#fecaca', marginBottom: 20, maxWidth: 520 }}>
              Este dispositivo ou navegador não possui autenticador biométrico (Touch ID / Face ID / Windows Hello) disponível. Abra este link no seu celular ou em um computador com biometria.
            </div>
          ) : alreadyRegistered && !biometricAutoFailed ? (
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 12,
              padding: '16px 28px',
              borderRadius: 999,
              background: 'rgba(255,255,255,0.1)',
              border: '1px solid rgba(255,255,255,0.18)',
              color: '#ffffff',
              fontSize: 18,
              fontWeight: 600,
              backdropFilter: 'blur(10px)'
            }}>
              <Fingerprint size={22} color="#FF6B2B" />
              Aguardando Touch ID / Face ID...
            </div>
          ) : (
            <button
              type="button"
              disabled={biometricLoading || biometricSupported === null}
              onClick={handleBiometricVerify}
              style={{
                height: 64,
                padding: '0 36px',
                borderRadius: 999,
                border: 'none',
                background: '#ffffff',
                color: '#09090b',
                fontWeight: 700,
                fontSize: 20,
                cursor: biometricLoading ? 'wait' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 12,
                boxShadow: '0 12px 34px rgba(0,0,0,0.38)'
              }}
            >
              <Fingerprint size={22} />
              {biometricLoading
                ? 'Aguardando biometria...'
                : alreadyRegistered
                  ? 'Tentar Touch ID / Face ID novamente'
                  : 'Cadastrar Touch ID / Face ID'}
            </button>
          )}

          {biometricError && <div style={{ marginTop: 16, fontSize: 16, color: '#fca5a5' }}>{biometricError}</div>}

          <div style={{ marginTop: 22 }}>
            <button
              type="button"
              onClick={() => logout()}
              style={{ background: 'none', border: 'none', padding: 0, color: 'rgba(255,255,255,0.68)', fontSize: 17, cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 4 }}
            >
              Trocar de conta
            </button>
          </div>
        </div>

        <div style={{ fontSize: 16, color: 'rgba(255,255,255,0.54)' }}>
          KorePay · Verificação WebAuthn nativa do dispositivo
        </div>
      </div>
    );
  }

  // Helpers dos gráficos SVG
  const series = computed.series;
  const barStep = Math.floor(620 / Math.max(1, series.length));
  const barW = Math.max(10, Math.min(24, barStep - 6));

  // Pontos do gráfico de área acumulada
  const areaPoints = series
    .map((s, idx) => {
      const x = series.length === 1 ? 330 : 20 + (idx / (series.length - 1)) * 620;
      const y = 128 - Math.round((s.cumulative / computed.maxCum) * 102);
      return `${x},${y}`;
    })
    .join(' ');
  const areaPolygon = series.length > 0 ? `20,128 ${areaPoints} 640,128` : '';

  // Donut de conversão
  const donutR = 46;
  const donutC = 2 * Math.PI * donutR;
  const donutDash = (computed.conversionPct / 100) * donutC;

  const navItems: { id: PartnerTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'overview', label: 'Visão Geral', icon: <LayoutDashboard size={16} /> },
    { id: 'referrals', label: 'Indicações', icon: <Users size={16} />, badge: computed.periodRefs.length },
    { id: 'analytics', label: 'Performance & Gráficos', icon: <BarChart3 size={16} /> },
    { id: 'codes', label: 'Meus Códigos', icon: <Tag size={16} />, badge: data?.partner?.codes?.length || 0 }
  ];

  const SidebarContent = (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Brand */}
      <div style={{ padding: '20px 18px 16px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 34, height: 34, borderRadius: 10, background: 'linear-gradient(135deg, #FF6B2B, #ff914d)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, color: '#fff', fontSize: 15 }}>
            K
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 14.5, letterSpacing: '-0.01em', color: '#fff' }}>KorePay Partner</div>
            <div style={{ fontSize: 10.5, color: '#4ade80', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
              <Lock size={10} /> Somente Leitura
            </div>
          </div>
        </div>
      </div>

      {/* Submenus */}
      <div style={{ padding: '14px 10px', flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ fontSize: 10.5, fontWeight: 700, color: 'rgba(255,255,255,0.36)', textTransform: 'uppercase', letterSpacing: '0.08em', padding: '4px 10px 8px' }}>
          Painel Comercial
        </div>
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileMenuOpen(false);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%',
                padding: '10px 12px',
                borderRadius: 10,
                border: 'none',
                cursor: 'pointer',
                background: active ? 'rgba(255,107,43,0.14)' : 'transparent',
                color: active ? '#FF6B2B' : 'rgba(255,255,255,0.72)',
                fontWeight: active ? 700 : 500,
                fontSize: 13.5,
                textAlign: 'left'
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {item.icon}
                {item.label}
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: 999, background: active ? 'rgba(255,107,43,0.25)' : 'rgba(255,255,255,0.08)', color: active ? '#FF6B2B' : 'rgba(255,255,255,0.7)' }}>
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Quem está logado */}
      <div style={{ padding: 14, borderTop: '1px solid rgba(255,255,255,0.06)', background: 'rgba(255,255,255,0.015)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <div style={{ width: 34, height: 34, borderRadius: '50%', background: 'rgba(255,107,43,0.18)', border: '1px solid rgba(255,107,43,0.35)', color: '#FF6B2B', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 12.5, flexShrink: 0 }}>
            {loggedInitials}
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {data?.partner?.ownerLabel || loggedUserDisplay}
            </div>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.48)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {loggedUserEmail || `/partner/${slug}`}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ fontSize: 10.5, color: '#4ade80', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Fingerprint size={12} /> Touch ID OK
          </span>
          <button
            type="button"
            onClick={() => logout()}
            style={{
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.08)',
              color: 'rgba(255,255,255,0.8)',
              borderRadius: 8,
              padding: '5px 10px',
              fontSize: 11.5,
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5
            }}
          >
            <LogOut size={12} /> Sair
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div style={{ minHeight: '100vh', background: '#09090b', color: '#fff', display: 'flex' }}>
      <style>{`
        .kp-partner-sidebar { width: 252px; flex-shrink: 0; background: #0e0f12; border-right: 1px solid rgba(255,255,255,0.07); position: sticky; top: 0; height: 100vh; }
        .kp-partner-mobile-btn { display: none; }
        @media (max-width: 860px) {
          .kp-partner-sidebar { display: none; }
          .kp-partner-mobile-btn { display: inline-flex; }
        }
      `}</style>

      {/* Desktop Sidebar */}
      <aside className="kp-partner-sidebar">{SidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 9998, background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(4px)', display: 'flex' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: 268, maxWidth: '84vw', background: '#0e0f12', height: '100%', borderRight: '1px solid rgba(255,255,255,0.08)', position: 'relative' }}
          >
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              style={{ position: 'absolute', top: 16, right: 14, background: 'rgba(255,255,255,0.08)', border: 'none', color: '#fff', width: 30, height: 30, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
            >
              <X size={16} />
            </button>
            {SidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main style={{ flex: 1, minWidth: 0, padding: '22px 24px 48px' }}>
        <div style={{ maxWidth: 1120, margin: '0 auto' }}>
          {/* Topbar com Filtros Temporais e Exportar PDF */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14, marginBottom: 22, paddingBottom: 16, borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <button
                type="button"
                className="kp-partner-mobile-btn"
                onClick={() => setMobileMenuOpen(true)}
                style={{ width: 36, height: 36, borderRadius: 10, border: '1px solid rgba(255,255,255,0.12)', background: '#111214', color: '#fff', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
              >
                <Menu size={18} />
              </button>
              <div>
                <h1 style={{ margin: 0, fontSize: 21, fontWeight: 700 }}>
                  {activeTab === 'overview' && 'Visão Geral'}
                  {activeTab === 'referrals' && 'Indicações'}
                  {activeTab === 'analytics' && 'Performance & Gráficos'}
                  {activeTab === 'codes' && 'Meus Códigos de Convite'}
                </h1>
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.48)', marginTop: 2 }}>
                  Representante <strong style={{ color: '#fff' }}>{data?.partner?.ownerLabel || slug}</strong> · {periodLabels[period]}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              {/* Filtros Temporais */}
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#111214', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: 3 }}>
                <Calendar size={13} color="rgba(255,255,255,0.45)" style={{ marginLeft: 7, marginRight: 2 }} />
                {(['7d', '14d', '30d', '90d', 'all'] as PeriodFilter[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPeriod(p)}
                    style={{
                      padding: '5px 9px',
                      borderRadius: 7,
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: 11.5,
                      fontWeight: 600,
                      background: period === p ? '#FF6B2B' : 'transparent',
                      color: period === p ? '#fff' : 'rgba(255,255,255,0.6)'
                    }}
                  >
                    {p === 'all' ? 'Tudo' : p.toUpperCase()}
                  </button>
                ))}
              </div>

              {data && (
                <button
                  type="button"
                  onClick={handleExportPdf}
                  style={{
                    height: 36,
                    padding: '0 14px',
                    borderRadius: 10,
                    border: 'none',
                    background: '#FF6B2B',
                    color: '#fff',
                    fontWeight: 600,
                    fontSize: 12.5,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6
                  }}
                >
                  <FileDown size={14} /> Exportar PDF
                </button>
              )}
            </div>
          </div>

          {loadingData && (
            <div style={{ padding: 64, textAlign: 'center', color: 'rgba(255,255,255,0.55)' }}>
              Carregando indicadores do representante...
            </div>
          )}

          {apiError && !loadingData && (
            <div style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: 14, padding: 24, color: '#fca5a5', textAlign: 'center' }}>
              {apiError}
            </div>
          )}

          {data && !loadingData && (
            <>
              {/* ==================== TAB: VISÃO GERAL ==================== */}
              {activeTab === 'overview' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                  {/* 4 KPIs */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14 }}>
                    <div style={{ background: '#111214', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, padding: 18 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: 'rgba(255,255,255,0.5)', fontSize: 12, fontWeight: 600 }}>
                        <span>Indicações ({periodLabels[period]})</span>
                        <Users size={15} color="#FF6B2B" />
                      </div>
                      <div style={{ fontSize: 28, fontWeight: 800, color: '#FF6B2B', marginTop: 8 }}>{computed.periodRefs.length}</div>
                      <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.45)', marginTop: 4 }}>
                        {data.kpis.totalReferrals} no histórico total
                      </div>
                    </div>

                    <div style={{ background: '#111214', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, padding: 18 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: 'rgba(255,255,255,0.5)', fontSize: 12, fontWeight: 600 }}>
                        <span>Volume Agregado (USDT)</span>
                        <TrendingUp size={15} color="#4ade80" />
                      </div>
                      <div style={{ fontSize: 25, fontWeight: 800, color: '#fff', marginTop: 8, fontFamily: 'monospace' }}>
                        ${Number(data.kpis.totalReferredVolumeUsdt || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.45)', marginTop: 4 }}>
                        Total movimentado pela sua base (privado)
                      </div>
                    </div>

                    <div style={{ background: '#111214', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, padding: 18 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: 'rgba(255,255,255,0.5)', fontSize: 12, fontWeight: 600 }}>
                        <span>Ticket Médio</span>
                        <Activity size={15} color="#60a5fa" />
                      </div>
                      <div style={{ fontSize: 25, fontWeight: 800, color: '#fff', marginTop: 8, fontFamily: 'monospace' }}>
                        ${Number(data.kpis.avgTicketUsdt || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.45)', marginTop: 4 }}>
                        {data.kpis.totalReferredTxCount} operações agregadas
                      </div>
                    </div>

                    <div style={{ background: '#111214', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, padding: 18 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: 'rgba(255,255,255,0.5)', fontSize: 12, fontWeight: 600 }}>
                        <span>Taxa de Ativação</span>
                        <Shield size={15} color="#a78bfa" />
                      </div>
                      <div style={{ fontSize: 28, fontWeight: 800, color: '#fff', marginTop: 8 }}>{computed.conversionPct}%</div>
                      <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.45)', marginTop: 4 }}>
                        {computed.activeCount} com conta KorePay ativa
                      </div>
                    </div>
                  </div>

                  {/* 2 Gráficos lado a lado */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
                    <div style={{ background: '#111214', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, padding: 18 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
                        <span style={{ fontWeight: 700, fontSize: 14 }}>Novas Indicações por Dia</span>
                        <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.45)' }}>Pico: {Math.max(0, ...series.map((s) => s.count))}</span>
                      </div>
                      <svg viewBox="0 0 660 156" style={{ width: '100%', height: 160, display: 'block' }}>
                        {series.map((d, idx) => {
                          const barH = Math.max(4, Math.round((d.count / computed.maxDay) * 108));
                          const x = idx * barStep + 16;
                          const y = 128 - barH;
                          const showLbl = series.length <= 15 || idx % 4 === 0 || idx === series.length - 1;
                          return (
                            <g key={d.date}>
                              <rect x={x} y={y} width={barW} height={barH} rx={4} fill={d.count > 0 ? '#FF6B2B' : 'rgba(255,255,255,0.08)'} />
                              {d.count > 0 && (
                                <text x={x + barW / 2} y={y - 5} textAnchor="middle" fontSize="10" fontWeight="700" fill="#fff">
                                  {d.count}
                                </text>
                              )}
                              {showLbl && (
                                <text x={x + barW / 2} y={146} textAnchor="middle" fontSize="9.5" fill="rgba(255,255,255,0.45)">
                                  {d.label}
                                </text>
                              )}
                            </g>
                          );
                        })}
                      </svg>
                    </div>

                    <div style={{ background: '#111214', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, padding: 18 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
                        <span style={{ fontWeight: 700, fontSize: 14 }}>Crescimento Acumulado</span>
                        <span style={{ fontSize: 11.5, color: '#4ade80', fontWeight: 600 }}>+{computed.periodRefs.length} no período</span>
                      </div>
                      <svg viewBox="0 0 660 156" style={{ width: '100%', height: 160, display: 'block' }}>
                        <defs>
                          <linearGradient id="kpCumGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#FF6B2B" stopOpacity="0.4" />
                            <stop offset="100%" stopColor="#FF6B2B" stopOpacity="0.02" />
                          </linearGradient>
                        </defs>
                        {areaPolygon && <polygon points={areaPolygon} fill="url(#kpCumGrad)" />}
                        {areaPoints && <polyline points={areaPoints} fill="none" stroke="#FF6B2B" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}
                        <text x="20" y="146" fontSize="10" fill="rgba(255,255,255,0.45)">{series[0]?.label}</text>
                        <text x="640" y="146" textAnchor="end" fontSize="10" fill="rgba(255,255,255,0.45)">{series[series.length - 1]?.label}</text>
                      </svg>
                    </div>
                  </div>

                  {/* Últimas indicações (preview) */}
                  <div style={{ background: '#111214', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, overflow: 'hidden' }}>
                    <div style={{ padding: '14px 18px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: 700, fontSize: 14 }}>Últimas Indicações</span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('referrals')}
                        style={{ background: 'none', border: 'none', color: '#FF6B2B', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}
                      >
                        Ver todas →
                      </button>
                    </div>
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.45)', fontSize: 11, textTransform: 'uppercase' }}>
                            <th style={{ textAlign: 'left', padding: '10px 18px' }}>Data / Hora</th>
                            <th style={{ textAlign: 'left', padding: '10px 18px' }}>Indicado</th>
                            <th style={{ textAlign: 'left', padding: '10px 18px' }}>Código</th>
                            <th style={{ textAlign: 'left', padding: '10px 18px' }}>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {computed.periodRefs.slice(0, 6).length === 0 ? (
                            <tr><td colSpan={4} style={{ padding: 28, textAlign: 'center', color: 'rgba(255,255,255,0.45)' }}>Nenhuma indicação neste período.</td></tr>
                          ) : computed.periodRefs.slice(0, 6).map((r: any) => (
                            <tr key={r.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                              <td style={{ padding: '11px 18px', color: 'rgba(255,255,255,0.55)', fontSize: 12 }}>{new Date(r.redeemedAt).toLocaleString('pt-BR')}</td>
                              <td style={{ padding: '11px 18px' }}>
                                <div style={{ fontWeight: 600, color: '#fff' }}>{r.displayName}</div>
                                {r.username && <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.45)' }}>{r.username}</div>}
                              </td>
                              <td style={{ padding: '11px 18px', fontFamily: 'monospace', fontWeight: 700, color: '#FF6B2B' }}>{r.code}</td>
                              <td style={{ padding: '11px 18px' }}>
                                <span style={{ padding: '3px 9px', borderRadius: 999, fontSize: 11.5, fontWeight: 600, background: 'rgba(34,197,94,0.14)', color: '#4ade80' }}>
                                  {r.accountStatus}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== TAB: INDICAÇÕES ==================== */}
              {activeTab === 'referrals' && (
                <div style={{ background: '#111214', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, overflow: 'hidden' }}>
                  <div style={{ padding: '14px 18px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 340 }}>
                      <Search size={14} color="rgba(255,255,255,0.45)" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
                      <input
                        value={refSearch}
                        onChange={(e) => setRefSearch(e.target.value)}
                        placeholder="Buscar por nome, @username ou código..."
                        style={{ width: '100%', height: 36, paddingLeft: 34, paddingRight: 12, borderRadius: 9, border: '1px solid rgba(255,255,255,0.1)', background: '#09090b', color: '#fff', fontSize: 13 }}
                      />
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {([
                        { id: 'all', label: 'Todos' },
                        { id: 'active', label: 'Conta Ativa' },
                        { id: 'bot', label: 'Apenas Bot' }
                      ] as const).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setRefStatusFilter(f.id)}
                          style={{
                            padding: '6px 11px',
                            borderRadius: 8,
                            border: '1px solid rgba(255,255,255,0.1)',
                            background: refStatusFilter === f.id ? 'rgba(255,107,43,0.16)' : 'transparent',
                            color: refStatusFilter === f.id ? '#FF6B2B' : 'rgba(255,255,255,0.65)',
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.45)', fontSize: 11, textTransform: 'uppercase' }}>
                          <th style={{ textAlign: 'left', padding: '10px 18px' }}>Data / Hora</th>
                          <th style={{ textAlign: 'left', padding: '10px 18px' }}>Indicado</th>
                          <th style={{ textAlign: 'left', padding: '10px 18px' }}>Código Usado</th>
                          <th style={{ textAlign: 'left', padding: '10px 18px' }}>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {computed.filteredRefs.length === 0 ? (
                          <tr><td colSpan={4} style={{ padding: 32, textAlign: 'center', color: 'rgba(255,255,255,0.45)' }}>Nenhum indicado encontrado com os filtros atuais.</td></tr>
                        ) : computed.filteredRefs.map((r: any) => (
                          <tr key={r.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                            <td style={{ padding: '12px 18px', color: 'rgba(255,255,255,0.55)', fontSize: 12 }}>{new Date(r.redeemedAt).toLocaleString('pt-BR')}</td>
                            <td style={{ padding: '12px 18px' }}>
                              <div style={{ fontWeight: 600, color: '#fff' }}>{r.displayName}</div>
                              {r.username && <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.45)' }}>{r.username}</div>}
                            </td>
                            <td style={{ padding: '12px 18px', fontFamily: 'monospace', fontWeight: 700, color: '#FF6B2B' }}>{r.code}</td>
                            <td style={{ padding: '12px 18px' }}>
                              <span style={{ padding: '3px 9px', borderRadius: 999, fontSize: 11.5, fontWeight: 600, background: 'rgba(34,197,94,0.14)', color: '#4ade80' }}>
                                {r.accountStatus}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* ==================== TAB: PERFORMANCE & GRÁFICOS ==================== */}
              {activeTab === 'analytics' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
                  {/* Donut Conversão */}
                  <div style={{ background: '#111214', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, padding: 20 }}>
                    <div style={{ fontWeight: 700, fontSize: 14.5, marginBottom: 16 }}>Conversão da Base (Bot → Conta KorePay)</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
                      <svg width="120" height="120" viewBox="0 0 120 120">
                        <circle cx="60" cy="60" r={donutR} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="12" />
                        <circle
                          cx="60"
                          cy="60"
                          r={donutR}
                          fill="none"
                          stroke="#FF6B2B"
                          strokeWidth="12"
                          strokeDasharray={`${donutDash} ${donutC}`}
                          strokeLinecap="round"
                          transform="rotate(-90 60 60)"
                        />
                        <text x="60" y="64" textAnchor="middle" fontSize="18" fontWeight="800" fill="#fff">
                          {computed.conversionPct}%
                        </text>
                      </svg>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div>
                          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)' }}>Conta KorePay Ativa</div>
                          <div style={{ fontSize: 18, fontWeight: 700, color: '#FF6B2B' }}>{computed.activeCount} usuário(s)</div>
                        </div>
                        <div>
                          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)' }}>Ativados apenas no Bot</div>
                          <div style={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>{computed.botOnlyCount} usuário(s)</div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Distribuição por Código */}
                  <div style={{ background: '#111214', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, padding: 20 }}>
                    <div style={{ fontWeight: 700, fontSize: 14.5, marginBottom: 16 }}>Desempenho por Código ({periodLabels[period]})</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      {computed.codeBreakdown.length === 0 ? (
                        <div style={{ color: 'rgba(255,255,255,0.45)', fontSize: 13 }}>Nenhum código com atividade ainda.</div>
                      ) : computed.codeBreakdown.map((item) => {
                        const pct = Math.round((item.count / computed.maxCodeCount) * 100);
                        return (
                          <div key={item.code}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 5 }}>
                              <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#FF6B2B' }}>{item.code}</span>
                              <span style={{ fontWeight: 700 }}>{item.count} indicação(ões)</span>
                            </div>
                            <div style={{ height: 8, borderRadius: 999, background: 'rgba(255,255,255,0.07)', overflow: 'hidden' }}>
                              <div style={{ width: `${Math.max(4, pct)}%`, height: '100%', background: '#FF6B2B', borderRadius: 999 }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== TAB: MEUS CÓDIGOS ==================== */}
              {activeTab === 'codes' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
                  {(data.partner?.codes || []).map((c: string) => {
                    const uses = (data.referrals || []).filter((r: any) => String(r.code || '').toUpperCase() === c.toUpperCase()).length;
                    return (
                      <div key={c} style={{ background: '#111214', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontFamily: 'monospace', fontSize: 17, fontWeight: 800, color: '#FF6B2B' }}>{c}</span>
                          <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: 'rgba(34,197,94,0.14)', color: '#4ade80' }}>Ativo</span>
                        </div>
                        <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.55)' }}>
                          Total de ativações: <strong style={{ color: '#fff' }}>{uses}</strong>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(`code-${c}`, c)}
                          style={{
                            height: 36,
                            borderRadius: 9,
                            border: '1px solid rgba(255,107,43,0.35)',
                            background: 'rgba(255,107,43,0.12)',
                            color: '#FF6B2B',
                            fontWeight: 700,
                            fontSize: 12.5,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6
                          }}
                        >
                          {copiedKey === `code-${c}` ? <><Check size={14} /> Código copiado!</> : <><Copy size={14} /> Copiar código</>}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
