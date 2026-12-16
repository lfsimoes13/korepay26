import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Coins,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';

interface AdminBusinessAccountsPanelProps {
  adminEmail?: string;
  onBack?: () => void;
}

interface CollateralContract {
  id: string;
  chainId?: number;
  depositAddress?: string;
  controllerAddress?: string;
  proxyAddress?: string;
}

interface TenantBalances {
  creditLimit?: number;
  pendingCharges?: number;
  postedCharges?: number;
  balanceDue?: number;
  spendingPower?: number;
  currency?: string;
}

interface EnrichedCompany {
  id: string;
  name: string;
  status: string;
  createdAt?: string | null;
  tronDepositAddress?: string;
  companyBalance: {
    availableUsd: number;
    rawNetUsd: number;
    totalDepositsUsd: number;
    totalOutflowsUsd: number;
    entriesCount: number;
  };
  owners: Array<{ userId: string; email: string }>;
}

type BizSubTab = 'overview' | 'companies' | 'collateral' | 'maintenance';
type CompanyFilterMode = 'all' | 'linked' | 'funded';
type FundStage = 'config' | 'review' | 'result';

const DEFAULT_RUSD_MINT = '0x10b5Be494C2962A7B318aFB63f0Ee30b959D000b';

const SCOPED_CSS = `
.bp-viewport{
  --bp-bg:#0C0D0F;
  --bp-surface:#141518;
  --bp-surface-2:#191A1E;
  --bp-border:#26282D;
  --bp-border-strong:#34373E;
  --bp-text:#F3F4F6;
  --bp-muted:#9CA3AF;
  --bp-dim:#6B7280;
  --bp-accent:#FF6B2B;
  --bp-accent-hover:#FF7E47;
  --bp-pos:#34D399;
  --bp-neg:#F87171;
  --bp-warn:#FBBF24;
  height:100dvh;
  width:100%;
  overflow-y:auto;
  overflow-x:hidden;
  -webkit-overflow-scrolling:touch;
  background:var(--bp-bg);
  color:var(--bp-text);
  font-family:'Inter',var(--font-sans),-apple-system,BlinkMacSystemFont,sans-serif;
}
.bp-viewport *{box-sizing:border-box}
.bp-container{
  max-width:1360px;
  margin:0 auto;
  padding:28px 32px 64px;
  display:flex;
  flex-direction:column;
  gap:24px;
}
.bp-tnum{font-variant-numeric:tabular-nums}
.bp-mono{font-family:var(--font-mono,'JetBrains Mono',monospace);font-variant-numeric:tabular-nums}

/* Buttons */
.bp-btn{
  display:inline-flex;align-items:center;justify-content:center;gap:8px;
  height:36px;padding:0 14px;border-radius:8px;
  border:1px solid var(--bp-border);background:var(--bp-surface-2);color:var(--bp-text);
  font-size:13px;font-weight:500;cursor:pointer;white-space:nowrap;
  transition:background .12s ease,border-color .12s ease,color .12s ease;
}
.bp-btn:hover:not(:disabled){background:#202227;border-color:var(--bp-border-strong)}
.bp-btn:focus-visible{outline:2px solid var(--bp-accent);outline-offset:2px}
.bp-btn:disabled{opacity:.42;cursor:not-allowed}
.bp-btn-primary{background:var(--bp-accent);border-color:var(--bp-accent);color:#0C0D0F;font-weight:600}
.bp-btn-primary:hover:not(:disabled){background:var(--bp-accent-hover);border-color:var(--bp-accent-hover)}
.bp-btn-ghost{background:transparent;border-color:transparent;color:var(--bp-muted);padding:0 8px;height:28px;font-size:12px}
.bp-btn-ghost:hover:not(:disabled){background:var(--bp-surface-2);color:var(--bp-text);border-color:var(--bp-border)}
.bp-btn-danger{background:rgba(248,113,113,0.1);border-color:rgba(248,113,113,0.32);color:var(--bp-neg)}
.bp-btn-danger:hover:not(:disabled){background:rgba(248,113,113,0.18);border-color:rgba(248,113,113,0.5)}
.bp-btn-sm{height:30px;padding:0 10px;font-size:12px;border-radius:6px}
.bp-icon-btn{
  background:transparent;border:1px solid transparent;border-radius:6px;
  color:var(--bp-dim);padding:4px;cursor:pointer;display:inline-flex;align-items:center;
}
.bp-icon-btn:hover{color:var(--bp-text);background:var(--bp-surface-2);border-color:var(--bp-border)}

/* Inputs */
.bp-input{
  width:100%;height:38px;padding:0 12px;border-radius:8px;
  border:1px solid var(--bp-border);background:var(--bp-bg);color:var(--bp-text);
  font-size:13.5px;font-family:inherit;outline:none;
  transition:border-color .12s ease;
}
.bp-input:focus{border-color:var(--bp-accent)}
.bp-input:disabled{opacity:.5;cursor:not-allowed}

/* Header & Navigation */
.bp-header{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap}
.bp-breadcrumb{font-size:12px;color:var(--bp-dim);margin-bottom:6px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.bp-crumb-link{
  display:inline-flex;align-items:center;gap:4px;background:none;border:0;padding:0;
  color:var(--bp-muted);font-size:12px;cursor:pointer;text-decoration:none;
}
.bp-crumb-link:hover{color:var(--bp-text)}
.bp-title-row{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.bp-title{margin:0;font-size:26px;font-weight:600;letter-spacing:-0.025em;line-height:1.15;color:var(--bp-text)}
.bp-meta-bar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:8px;font-size:12.5px;color:var(--bp-muted)}
.bp-status-dot{width:7px;height:7px;border-radius:50%;display:inline-block;flex-shrink:0}
.bp-header-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}

.bp-tabs{
  display:flex;align-items:center;gap:4px;
  border-bottom:1px solid var(--bp-border);
  overflow-x:auto;scrollbar-width:none;
}
.bp-tab{
  position:relative;padding:10px 14px;background:transparent;border:0;
  color:var(--bp-muted);font-size:13.5px;font-weight:500;cursor:pointer;white-space:nowrap;
  transition:color .12s ease;display:inline-flex;align-items:center;gap:7px;
}
.bp-tab:hover{color:var(--bp-text)}
.bp-tab:focus-visible{outline:2px solid var(--bp-accent);outline-offset:-2px}
.bp-tab[aria-selected="true"]{color:var(--bp-text)}
.bp-tab[aria-selected="true"]::after{
  content:"";position:absolute;left:0;right:0;bottom:-1px;height:2px;background:var(--bp-accent);
}
.bp-tab-count{
  font-size:11px;padding:1px 6px;border-radius:999px;
  background:var(--bp-surface-2);border:1px solid var(--bp-border);color:var(--bp-muted);
}

/* Continuous Surfaces & KPI Strip */
.bp-surface{
  background:var(--bp-surface);
  border:1px solid var(--bp-border);
  border-radius:10px;
  overflow:hidden;
}
.bp-kpi-strip{
  display:grid;grid-template-columns:repeat(4,minmax(0,1fr));
  background:var(--bp-surface);border:1px solid var(--bp-border);border-radius:10px;
}
.bp-kpi-cell{padding:20px 22px;display:flex;flex-direction:column;gap:6px;min-width:0;border-right:1px solid var(--bp-border)}
.bp-kpi-cell:last-child{border-right:0}
.bp-kpi-lbl{font-size:12px;font-weight:500;color:var(--bp-muted);display:flex;align-items:center;gap:6px}
.bp-kpi-val{font-size:28px;font-weight:600;letter-spacing:-0.03em;line-height:1.1;color:var(--bp-text)}
.bp-kpi-sub{font-size:12px;color:var(--bp-dim);line-height:1.35}

/* Splits & Section Heads */
.bp-split-2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.bp-section-head{
  padding:16px 20px;border-bottom:1px solid var(--bp-border);
  display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;
}
.bp-section-title{margin:0;font-size:15.5px;font-weight:600;letter-spacing:-0.015em;color:var(--bp-text)}
.bp-section-sub{margin:2px 0 0;font-size:12.5px;color:var(--bp-muted)}

/* Proportional Coverage Bar */
.bp-alloc-wrap{padding:16px 20px;border-bottom:1px solid #1E2025;display:flex;flex-direction:column;gap:8px}
.bp-alloc-track{
  position:relative;height:8px;border-radius:6px;background:var(--bp-bg);
  border:1px solid var(--bp-border);overflow:hidden;
}
.bp-alloc-fill{height:100%;border-radius:5px;transition:width .25s ease}

/* Key-value compact list */
.bp-kv-row{
  display:flex;justify-content:space-between;align-items:center;gap:12px;
  padding:11px 20px;border-bottom:1px solid #1E2025;font-size:13px;
}
.bp-kv-row:last-child{border-bottom:0}
.bp-kv-k{color:var(--bp-muted);flex-shrink:0}
.bp-kv-v{color:var(--bp-text);font-weight:500;text-align:right;display:inline-flex;align-items:center;gap:6px;min-width:0}

/* Tables */
.bp-table-wrap{width:100%;overflow-x:auto}
.bp-table{width:100%;border-collapse:collapse;font-size:13px}
.bp-table th{
  text-align:left;font-size:11.5px;font-weight:500;color:var(--bp-dim);
  padding:10px 18px;border-bottom:1px solid var(--bp-border);white-space:nowrap;
}
.bp-table td{
  padding:13px 18px;border-bottom:1px solid #1E2025;color:var(--bp-text);vertical-align:middle;
}
.bp-table tbody tr:last-child td{border-bottom:0}
.bp-table tbody tr.bp-row-link{cursor:pointer;transition:background .1s ease}
.bp-table tbody tr.bp-row-link:hover{background:var(--bp-surface-2)}
.bp-num-right{text-align:right}

/* Muted Institutional Tags */
.bp-tag{
  display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:6px;
  font-size:11.5px;font-weight:500;border:1px solid var(--bp-border);background:var(--bp-surface-2);color:var(--bp-muted);
}
.bp-tag-pos{border-color:rgba(52,211,153,.28);background:rgba(52,211,153,.08);color:var(--bp-pos)}
.bp-tag-neg{border-color:rgba(248,113,113,.28);background:rgba(248,113,113,.08);color:var(--bp-neg)}
.bp-tag-warn{border-color:rgba(251,191,36,.28);background:rgba(251,191,36,.08);color:var(--bp-warn)}

/* Inline Banners */
.bp-banner{
  display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;
  padding:12px 16px;border-radius:8px;border:1px solid var(--bp-border);
  background:var(--bp-surface);font-size:13px;
}
.bp-banner-neg{border-color:rgba(248,113,113,.35);background:rgba(248,113,113,.06);color:#FCA5A5}
.bp-banner-pos{border-color:rgba(52,211,153,.35);background:rgba(52,211,153,.06);color:#A7F3D0}

/* Skeleton */
.bp-skel{height:16px;border-radius:6px;background:#1D1F24}

/* Side Drawers */
.bp-drawer-backdrop{
  position:fixed;inset:0;background:rgba(0,0,0,.64);z-index:1400;
  display:flex;justify-content:flex-end;
}
.bp-drawer{
  width:min(460px,100vw);height:100%;background:var(--bp-surface);
  border-left:1px solid var(--bp-border);display:flex;flex-direction:column;
  overflow:hidden;
}
.bp-drawer-head{
  padding:20px 24px;border-bottom:1px solid var(--bp-border);
  display:flex;align-items:flex-start;justify-content:space-between;gap:12px;
}
.bp-drawer-body{padding:24px;overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:20px}
.bp-drawer-foot{
  padding:16px 24px;border-top:1px solid var(--bp-border);background:var(--bp-bg);
  display:flex;align-items:center;justify-content:flex-end;gap:10px;
}
.bp-drawer-section{
  border:1px solid var(--bp-border);border-radius:8px;background:var(--bp-bg);overflow:hidden;
}
.bp-drawer-section-head{
  padding:10px 14px;border-bottom:1px solid var(--bp-border);font-size:11.5px;font-weight:600;
  color:var(--bp-muted);text-transform:uppercase;letter-spacing:.04em;
  display:flex;align-items:center;justify-content:space-between;
}

/* Segmented pills */
.bp-seg{
  display:inline-flex;background:var(--bp-bg);border:1px solid var(--bp-border);border-radius:8px;padding:3px;gap:3px;
}
.bp-seg-btn{
  padding:5px 11px;border-radius:6px;border:0;background:transparent;color:var(--bp-muted);
  font-size:12px;font-weight:500;cursor:pointer;
}
.bp-seg-btn.active{background:var(--bp-surface-2);color:var(--bp-text)}

@media (max-width:1080px){
  .bp-kpi-strip{grid-template-columns:repeat(2,minmax(0,1fr))}
  .bp-kpi-cell:nth-child(2n){border-right:0}
  .bp-kpi-cell:nth-child(1),.bp-kpi-cell:nth-child(2){border-bottom:1px solid var(--bp-border)}
}
@media (max-width:920px){
  .bp-split-2{grid-template-columns:1fr}
}
@media (max-width:640px){
  .bp-container{padding:18px 16px 48px;gap:18px}
  .bp-kpi-strip{grid-template-columns:1fr}
  .bp-kpi-cell{border-right:0;border-bottom:1px solid var(--bp-border);padding:16px}
  .bp-kpi-cell:last-child{border-bottom:0}
  .bp-header{align-items:flex-start}
}
`;

async function callBizAdminApi(action: string, payload: Record<string, unknown> = {}) {
  const res = await fetch('/api/rain-gateway', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...payload }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || data?.message || `Erro HTTP ${res.status}`);
  }
  return data;
}

function fmtUsd(centsOrUsd: number, isCents = false): string {
  const val = isCents ? Number(centsOrUsd || 0) / 100 : Number(centsOrUsd || 0);
  return val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatUtcAndLocal(ts: number): string {
  const d = new Date(ts);
  const local = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const utc = d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  });
  return `${local} (${utc} UTC)`;
}

export const AdminBusinessAccountsPanel: React.FC<AdminBusinessAccountsPanelProps> = ({
  adminEmail,
  onBack,
}) => {
  const [activeTab, setActiveTab] = useState<BizSubTab>('overview');
  const [loading, setLoading] = useState(true);
  const [refreshingBalances, setRefreshingBalances] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number>(Date.now());
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [contracts, setContracts] = useState<CollateralContract[]>([]);
  const [baseContract, setBaseContract] = useState<CollateralContract | null>(null);
  const [balances, setBalances] = useState<TenantBalances | null>(null);
  const [rusdMintContract, setRusdMintContract] = useState(DEFAULT_RUSD_MINT);
  const [totalLiabilityUsd, setTotalLiabilityUsd] = useState(0);
  const [companies, setCompanies] = useState<EnrichedCompany[]>([]);

  // Companies table search & filter
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<CompanyFilterMode>('all');

  // Drawer 1: Fund Collateral (multi-stage: config -> review -> result)
  const [fundDrawerOpen, setFundDrawerOpen] = useState(false);
  const [fundStage, setFundStage] = useState<FundStage>('config');
  const [fundAmountUsd, setFundAmountUsd] = useState('100');
  const [fundingBusy, setFundingBusy] = useState(false);
  const [fundResultMsg, setFundResultMsg] = useState<string | null>(null);

  // Drawer 2: Adjust Company Balance
  const [adjustTarget, setAdjustTarget] = useState<EnrichedCompany | null>(null);
  const [adjustDirection, setAdjustDirection] = useState<'credit' | 'debit'>('credit');
  const [adjustAmount, setAdjustAmount] = useState('100');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjustingBusy, setAdjustingBusy] = useState(false);

  // Drawer 3: Inspect Company
  const [inspectCompany, setInspectCompany] = useState<any | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);

  // Inline Maintenance confirmation for Sandbox Reset
  const [confirmResetStep, setConfirmResetStep] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 4000);
  };

  const copyText = (key: string, val?: string) => {
    if (!val) return;
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
  };

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await callBizAdminApi('business-admin-overview');
      setContracts(Array.isArray(data?.contracts) ? data.contracts : []);
      setBaseContract(data?.baseSepoliaContract || null);
      setBalances(data?.balances || null);
      if (data?.rusdMintContract) setRusdMintContract(data.rusdMintContract);
      setTotalLiabilityUsd(Number(data?.totalCompanyLiabilityUsd || 0));
      setCompanies(Array.isArray(data?.companies) ? data.companies : []);
      setLastUpdatedAt(Date.now());
    } catch (err: any) {
      setError(err?.message || 'Erro ao carregar visão administrativa PJ.');
    } finally {
      setLoading(false);
    }
  };

  const refreshCollateralOnly = async () => {
    setRefreshingBalances(true);
    setError(null);
    try {
      const data = await callBizAdminApi('business-get-collateral');
      if (Array.isArray(data?.contracts)) setContracts(data.contracts);
      if (data?.baseSepoliaContract) setBaseContract(data.baseSepoliaContract);
      if (data?.balances) setBalances(data.balances);
      setLastUpdatedAt(Date.now());
      notify('Saldos de colateral atualizados via GET /issuing/balances.');
    } catch (err: any) {
      setError(err?.message || 'Erro ao consultar /issuing/balances.');
    } finally {
      setRefreshingBalances(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const openFundDrawer = () => {
    setFundStage('config');
    setFundResultMsg(null);
    setError(null);
    setFundDrawerOpen(true);
  };

  const handleConfirmFundCollateral = async () => {
    if (!baseContract?.id) {
      setError('Contrato da chain 84532 (Base Sepolia) não encontrado.');
      return;
    }
    const usdVal = Number(fundAmountUsd || 0);
    if (!Number.isFinite(usdVal) || usdVal < 1) {
      setError('Informe um valor mínimo de $1.00 USD.');
      return;
    }
    const amountCents = Math.round(usdVal * 100);
    setFundingBusy(true);
    setError(null);
    try {
      await callBizAdminApi('business-fund-collateral', {
        contractId: baseContract.id,
        amount: amountCents,
      });
      await refreshCollateralOnly();
      const msg = `Simulação confirmada: +$${usdVal.toFixed(2)} rUSD (${amountCents.toLocaleString('en-US')} centavos) aplicados em ${baseContract.id.slice(0, 12)}...`;
      setFundResultMsg(msg);
      setFundStage('result');
      notify(`Colateral atualizado: +$${usdVal.toFixed(2)} rUSD.`);
    } catch (err: any) {
      setError(err?.message || 'Erro ao simular depósito de colateral.');
    } finally {
      setFundingBusy(false);
    }
  };

  const handleAdjustBalanceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    const val = Number(adjustAmount || 0);
    if (!Number.isFinite(val) || val <= 0) return;

    setAdjustingBusy(true);
    setError(null);
    try {
      await callBizAdminApi('business-admin-adjust-company-balance', {
        companyId: adjustTarget.id,
        direction: adjustDirection,
        amountUsd: val,
        note: adjustNote.trim() || (adjustDirection === 'credit' ? 'Crédito admin PJ' : 'Débito admin PJ'),
      });
      const targetName = adjustTarget.name;
      const dirLabel = adjustDirection === 'credit' ? 'Crédito' : 'Débito';
      setAdjustTarget(null);
      setAdjustNote('');
      await loadOverview();
      notify(`${dirLabel} de $${val.toFixed(2)} aplicado em ${targetName}.`);
    } catch (err: any) {
      setError(err?.message || 'Erro ao ajustar saldo da conta PJ.');
    } finally {
      setAdjustingBusy(false);
    }
  };

  const handleInspectCompany = async (companyId: string) => {
    setInspectLoading(true);
    setInspectCompany({ id: companyId });
    try {
      const data = await callBizAdminApi('business-get-company', { companyId });
      setInspectCompany(data);
    } catch (err: any) {
      setError(err?.message || 'Erro ao carregar detalhes da empresa PJ.');
      setInspectCompany(null);
    } finally {
      setInspectLoading(false);
    }
  };

  const handleResetSandboxCompanies = async () => {
    setResetBusy(true);
    setError(null);
    try {
      const res = await callBizAdminApi('business-admin-reset-sandbox-companies');
      setConfirmResetStep(false);
      setInspectCompany(null);
      setAdjustTarget(null);
      await loadOverview();
      setActiveTab('overview');
      notify(
        `Sandbox PJ zerado: ${Number(res?.archivedCount || 0)} empresa(s) arquivada(s) e ${Number(res?.clearedUsersCount || 0)} vínculo(s) removidos.`
      );
    } catch (err: any) {
      setError(err?.message || 'Erro ao zerar Sandbox PJ.');
    } finally {
      setResetBusy(false);
    }
  };

  const spendingPowerUsd = Number(balances?.spendingPower ?? 0) / 100;
  const creditLimitUsd = Number(balances?.creditLimit ?? 0) / 100;
  const pendingChargesUsd = Number(balances?.pendingCharges ?? 0) / 100;
  const postedChargesUsd = Number(balances?.postedCharges ?? 0) / 100;
  const balanceDueUsd = Number(balances?.balanceDue ?? 0) / 100;

  const coveragePct =
    totalLiabilityUsd > 0 ? Math.min(999, (spendingPowerUsd / totalLiabilityUsd) * 100) : 100;
  const coverageBarPct =
    totalLiabilityUsd > 0 ? Math.min(100, Math.max(0, (spendingPowerUsd / totalLiabilityUsd) * 100)) : 100;
  const linkedCount = companies.filter((c) => c.owners.length > 0).length;

  const fundNumericUsd = Math.max(0, Number(fundAmountUsd || 0));
  const fundCentsPreview = Math.max(0, Math.round(fundNumericUsd * 100));

  const filteredCompanies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companies.filter((c) => {
      if (filterMode === 'linked' && c.owners.length === 0) return false;
      if (filterMode === 'funded' && c.companyBalance.availableUsd <= 0) return false;
      if (!q) return true;
      const ownersText = c.owners.map((o) => o.email).join(' ').toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        (c.tronDepositAddress || '').toLowerCase().includes(q) ||
        ownersText.includes(q)
      );
    });
  }, [companies, search, filterMode]);

  const renderCompaniesTable = (title: string, subtitle: string, showFilters: boolean) => (
    <section className="bp-surface">
      <div className="bp-section-head">
        <div>
          <h2 className="bp-section-title">{title}</h2>
          <p className="bp-section-sub">{subtitle}</p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {showFilters && (
            <div className="bp-seg">
              {[
                { id: 'all' as const, label: 'Todas' },
                { id: 'linked' as const, label: 'Vinculadas' },
                { id: 'funded' as const, label: 'Com saldo' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setFilterMode(m.id)}
                  className={`bp-seg-btn ${filterMode === m.id ? 'active' : ''}`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}

          <div style={{ position: 'relative', width: 270, maxWidth: '100%' }}>
            <Search size={14} color="#6B7280" style={{ position: 'absolute', left: 10, top: 10 }} />
            <input
              className="bp-input"
              placeholder="Buscar empresa, ID, TRON ou e-mail"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ height: 34, paddingLeft: 30, fontSize: 12.5 }}
            />
          </div>
        </div>
      </div>

      <div className="bp-table-wrap">
        <table className="bp-table">
          <thead>
            <tr>
              <th>Empresa &amp; Company ID</th>
              <th>Carteira TRON (TRC-20)</th>
              <th>Titular (Privy)</th>
              <th>Status</th>
              <th className="bp-num-right">Entradas / Saídas</th>
              <th className="bp-num-right">Saldo Próprio PJ</th>
              <th className="bp-num-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              [0, 1, 2].map((idx) => (
                <tr key={idx}>
                  <td colSpan={7}>
                    <div className="bp-skel" style={{ width: `${70 + idx * 10}%` }} />
                  </td>
                </tr>
              ))
            ) : filteredCompanies.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ padding: '32px 18px', textAlign: 'center', color: 'var(--bp-dim)' }}>
                  Nenhuma conta PJ ativa encontrada.
                </td>
              </tr>
            ) : (
              filteredCompanies.map((c) => {
                const stLower = String(c.status || 'approved').toLowerCase();
                const tagClass =
                  stLower === 'approved'
                    ? 'bp-tag bp-tag-pos'
                    : stLower === 'denied' || stLower === 'rejected'
                    ? 'bp-tag bp-tag-neg'
                    : 'bp-tag bp-tag-warn';
                return (
                  <tr
                    key={c.id}
                    className="bp-row-link"
                    onClick={() => handleInspectCompany(c.id)}
                  >
                    <td>
                      <div style={{ fontWeight: 500, color: 'var(--bp-text)' }}>{c.name}</div>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                        <span className="bp-mono" style={{ fontSize: 11.5, color: 'var(--bp-dim)' }}>
                          {c.id.slice(0, 18)}...
                        </span>
                        <button
                          type="button"
                          className="bp-icon-btn"
                          title={c.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            copyText(`row-${c.id}`, c.id);
                          }}
                        >
                          {copiedKey === `row-${c.id}` ? <Check size={12} color="#34D399" /> : <Copy size={12} />}
                        </button>
                      </div>
                    </td>
                    <td>
                      {c.tronDepositAddress ? (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <span className="bp-mono" style={{ fontSize: 12, color: 'var(--bp-muted)' }}>
                            {c.tronDepositAddress.slice(0, 6)}...{c.tronDepositAddress.slice(-6)}
                          </span>
                          <button
                            type="button"
                            className="bp-icon-btn"
                            title={c.tronDepositAddress}
                            onClick={(e) => {
                              e.stopPropagation();
                              copyText(`tron-${c.id}`, c.tronDepositAddress);
                            }}
                          >
                            {copiedKey === `tron-${c.id}` ? <Check size={12} color="#34D399" /> : <Copy size={12} />}
                          </button>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--bp-dim)' }}>—</span>
                      )}
                    </td>
                    <td>
                      {c.owners.length === 0 ? (
                        <span style={{ color: 'var(--bp-dim)' }}>Sem vínculo</span>
                      ) : (
                        c.owners.map((o) => (
                          <div key={o.userId} style={{ color: 'var(--bp-muted)' }}>
                            {o.email}
                          </div>
                        ))
                      )}
                    </td>
                    <td>
                      <span className={tagClass}>{c.status || 'approved'}</span>
                    </td>
                    <td className="bp-num-right bp-mono" style={{ fontSize: 12.5 }}>
                      <span style={{ color: 'var(--bp-pos)' }}>+${fmtUsd(c.companyBalance.totalDepositsUsd)}</span>
                      <span style={{ color: 'var(--bp-dim)' }}> / </span>
                      <span style={{ color: 'var(--bp-muted)' }}>-${fmtUsd(c.companyBalance.totalOutflowsUsd)}</span>
                    </td>
                    <td
                      className="bp-num-right bp-mono"
                      style={{
                        fontWeight: 600,
                        color: c.companyBalance.availableUsd > 0 ? 'var(--bp-pos)' : 'var(--bp-text)',
                      }}
                    >
                      ${fmtUsd(c.companyBalance.availableUsd)}
                    </td>
                    <td className="bp-num-right" onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button
                          type="button"
                          className="bp-btn bp-btn-sm"
                          onClick={() => {
                            setAdjustTarget(c);
                            setAdjustDirection('credit');
                            setAdjustAmount('100');
                            setAdjustNote('');
                          }}
                        >
                          <Coins size={12} color="#FF6B2B" /> Ajustar
                        </button>
                        <button
                          type="button"
                          className="bp-btn bp-btn-sm"
                          onClick={() => handleInspectCompany(c.id)}
                        >
                          <Eye size={12} /> Inspecionar
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );

  return (
    <div className="bp-viewport">
      <style>{SCOPED_CSS}</style>
      <div className="bp-container">
        {/* Institutional Header */}
        <header className="bp-header">
          <div>
            <div className="bp-breadcrumb">
              <button
                type="button"
                className="bp-crumb-link"
                onClick={() => (onBack ? onBack() : (window.location.href = '/admin'))}
              >
                <ArrowLeft size={13} /> Admin PF
              </button>
              <span>/</span>
              <span>Tesouraria</span>
              <span>/</span>
              <span style={{ color: 'var(--bp-muted)' }}>Contas PJ</span>
              <span>·</span>
              <button
                type="button"
                className="bp-crumb-link"
                onClick={() => window.open('/account/business', '_blank', 'noopener,noreferrer')}
              >
                App PJ <ArrowUpRight size={12} />
              </button>
            </div>

            <div className="bp-title-row">
              <h1 className="bp-title">Contas PJ</h1>
              <span className="bp-tag">Partner-Managed · Restrito ao Admin</span>
            </div>

            <div className="bp-meta-bar">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span className="bp-status-dot" style={{ background: error ? 'var(--bp-neg)' : 'var(--bp-pos)' }} />
                Rain Sandbox · Base Sepolia (Chain 84532)
              </span>
              {adminEmail && (
                <>
                  <span style={{ color: 'var(--bp-dim)' }}>·</span>
                  <span>{adminEmail}</span>
                </>
              )}
              <span style={{ color: 'var(--bp-dim)' }}>·</span>
              <span className="bp-tnum">Atualizado {formatUtcAndLocal(lastUpdatedAt)}</span>
            </div>
          </div>

          <div className="bp-header-actions">
            <button
              type="button"
              className="bp-btn"
              onClick={loadOverview}
              disabled={loading}
            >
              <RefreshCw size={14} className={loading ? 'spin' : undefined} />
              Atualizar
            </button>
            <button
              type="button"
              className="bp-btn bp-btn-primary"
              onClick={openFundDrawer}
              disabled={!baseContract?.id}
            >
              Depositar colateral
            </button>
          </div>
        </header>

        {/* Horizontal Tab Navigation */}
        <nav className="bp-tabs" aria-label="Navegação Contas PJ">
          {[
            { id: 'overview' as const, label: 'Visão geral' },
            { id: 'companies' as const, label: 'Contas PJ', count: companies.length },
            { id: 'collateral' as const, label: 'Colateral & Contrato' },
            { id: 'maintenance' as const, label: 'Manutenção' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              className="bp-tab"
              onClick={() => setActiveTab(t.id)}
            >
              <span>{t.label}</span>
              {typeof t.count === 'number' && <span className="bp-tab-count bp-tnum">{t.count}</span>}
            </button>
          ))}
        </nav>

        {/* Contextual Status Banners */}
        {toast && (
          <div className="bp-banner bp-banner-pos">
            <span>{toast}</span>
            <button type="button" className="bp-icon-btn" onClick={() => setToast(null)}>
              <X size={14} />
            </button>
          </div>
        )}
        {error && (
          <div className="bp-banner bp-banner-neg">
            <span>{error}</span>
            <button type="button" className="bp-icon-btn" onClick={() => setError(null)}>
              <X size={14} />
            </button>
          </div>
        )}

        {/* Horizontal KPI Strip */}
        <section className="bp-kpi-strip" aria-label="Indicadores principais Contas PJ">
          <div className="bp-kpi-cell">
            <div className="bp-kpi-lbl">Spending Power (Tenant Rain)</div>
            <div className="bp-kpi-val bp-tnum" style={{ color: 'var(--bp-pos)' }}>
              {loading ? <span className="bp-skel" style={{ display: 'inline-block', width: 110, height: 28 }} /> : `$${fmtUsd(spendingPowerUsd)}`}
            </div>
            <div className="bp-kpi-sub">Colateral líquido disponível no programa</div>
          </div>

          <div className="bp-kpi-cell">
            <div className="bp-kpi-lbl">Limite de crédito</div>
            <div className="bp-kpi-val bp-tnum">
              {loading ? <span className="bp-skel" style={{ display: 'inline-block', width: 110, height: 28 }} /> : `$${fmtUsd(creditLimitUsd)}`}
            </div>
            <div className="bp-kpi-sub bp-tnum">Em aberto (Due): ${fmtUsd(balanceDueUsd)}</div>
          </div>

          <div className="bp-kpi-cell">
            <div className="bp-kpi-lbl">Passivo total contas PJ</div>
            <div className="bp-kpi-val bp-tnum">
              {loading ? <span className="bp-skel" style={{ display: 'inline-block', width: 100, height: 28 }} /> : `$${fmtUsd(totalLiabilityUsd)}`}
            </div>
            <div className="bp-kpi-sub bp-tnum">
              Cobertura do colateral: <span style={{ color: 'var(--bp-text)' }}>{coveragePct.toFixed(1)}%</span>
            </div>
          </div>

          <div className="bp-kpi-cell">
            <div className="bp-kpi-lbl">Empresas ativas</div>
            <div className="bp-kpi-val bp-tnum">
              {loading ? <span className="bp-skel" style={{ display: 'inline-block', width: 50, height: 28 }} /> : companies.length}
            </div>
            <div className="bp-kpi-sub bp-tnum">{linkedCount} vinculada(s) a login Privy</div>
          </div>
        </section>

        {/* ═══════════════ TAB: VISÃO GERAL ═══════════════ */}
        {activeTab === 'overview' && (
          <>
            <div className="bp-split-2">
              {/* Left Surface: Program Balances & Coverage */}
              <section className="bp-surface">
                <div className="bp-section-head">
                  <div>
                    <h2 className="bp-section-title">Colateral do programa</h2>
                    <p className="bp-section-sub">Saldos em nível de tenant (GET /issuing/balances)</p>
                  </div>
                  <button
                    type="button"
                    className="bp-btn bp-btn-sm"
                    onClick={refreshCollateralOnly}
                    disabled={refreshingBalances}
                  >
                    <RefreshCw size={12} className={refreshingBalances ? 'spin' : undefined} />
                    Conferir saldo
                  </button>
                </div>

                <div className="bp-alloc-wrap">
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <span style={{ color: 'var(--bp-muted)' }}>Cobertura sobre passivo PJ</span>
                    <span className="bp-mono" style={{ color: 'var(--bp-text)' }}>
                      ${fmtUsd(spendingPowerUsd)} / ${fmtUsd(totalLiabilityUsd)} ({coveragePct.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="bp-alloc-track">
                    <div
                      className="bp-alloc-fill"
                      style={{
                        width: `${coverageBarPct}%`,
                        background: coveragePct >= 100 ? 'var(--bp-pos)' : 'var(--bp-accent)',
                      }}
                    />
                  </div>
                </div>

                <div>
                  {[
                    { k: 'Spending Power', v: `$${fmtUsd(spendingPowerUsd)}`, color: 'var(--bp-pos)' },
                    { k: 'Credit Limit', v: `$${fmtUsd(creditLimitUsd)}`, color: 'var(--bp-text)' },
                    { k: 'Pending Charges', v: `$${fmtUsd(pendingChargesUsd)}`, color: pendingChargesUsd > 0 ? 'var(--bp-warn)' : 'var(--bp-muted)' },
                    { k: 'Posted Charges', v: `$${fmtUsd(postedChargesUsd)}`, color: 'var(--bp-muted)' },
                    { k: 'Balance Due', v: `$${fmtUsd(balanceDueUsd)}`, color: balanceDueUsd > 0 ? 'var(--bp-neg)' : 'var(--bp-muted)' },
                  ].map((item) => (
                    <div key={item.k} className="bp-kv-row">
                      <span className="bp-kv-k">{item.k}</span>
                      <span className="bp-kv-v bp-mono" style={{ color: item.color }}>
                        {item.v}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              {/* Right Surface: Collateral Contract Details */}
              <section className="bp-surface">
                <div className="bp-section-head">
                  <div>
                    <h2 className="bp-section-title">Contrato on-chain · Base Sepolia</h2>
                    <p className="bp-section-sub">Parâmetros do contrato de colateral (Chain 84532)</p>
                  </div>
                  <button
                    type="button"
                    className="bp-btn bp-btn-sm"
                    onClick={openFundDrawer}
                    disabled={!baseContract?.id}
                  >
                    Simular funding
                  </button>
                </div>

                <div>
                  <div className="bp-kv-row">
                    <span className="bp-kv-k">Endpoint contratos</span>
                    <span className="bp-kv-v bp-mono" style={{ fontSize: 12, color: 'var(--bp-muted)' }}>
                      GET /issuing/tenants/contracts
                    </span>
                  </div>
                  <div className="bp-kv-row">
                    <span className="bp-kv-k">Contract ID (84532)</span>
                    <span className="bp-kv-v bp-mono" style={{ fontSize: 12 }}>
                      {baseContract?.id ? `${baseContract.id.slice(0, 20)}...` : '—'}
                      {baseContract?.id && (
                        <button
                          type="button"
                          className="bp-icon-btn"
                          onClick={() => copyText('cid', baseContract.id)}
                          title={baseContract.id}
                        >
                          {copiedKey === 'cid' ? <Check size={12} color="#34D399" /> : <Copy size={12} />}
                        </button>
                      )}
                    </span>
                  </div>
                  <div className="bp-kv-row">
                    <span className="bp-kv-k">Deposit Address</span>
                    <span className="bp-kv-v bp-mono" style={{ fontSize: 12 }}>
                      {baseContract?.depositAddress
                        ? `${baseContract.depositAddress.slice(0, 12)}...${baseContract.depositAddress.slice(-8)}`
                        : '—'}
                      {baseContract?.depositAddress && (
                        <>
                          <button
                            type="button"
                            className="bp-icon-btn"
                            onClick={() => copyText('dep', baseContract.depositAddress)}
                            title={baseContract.depositAddress}
                          >
                            {copiedKey === 'dep' ? <Check size={12} color="#34D399" /> : <Copy size={12} />}
                          </button>
                          <a
                            href={`https://sepolia.basescan.org/address/${baseContract.depositAddress}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="bp-icon-btn"
                            title="Abrir no BaseScan"
                          >
                            <ExternalLink size={12} />
                          </a>
                        </>
                      )}
                    </span>
                  </div>
                  <div className="bp-kv-row">
                    <span className="bp-kv-k">Mint rUSD (máx 100/tx)</span>
                    <span className="bp-kv-v bp-mono" style={{ fontSize: 12 }}>
                      {`${rusdMintContract.slice(0, 12)}...${rusdMintContract.slice(-8)}`}
                      <button
                        type="button"
                        className="bp-icon-btn"
                        onClick={() => copyText('mint', rusdMintContract)}
                        title={rusdMintContract}
                      >
                        {copiedKey === 'mint' ? <Check size={12} color="#34D399" /> : <Copy size={12} />}
                      </button>
                    </span>
                  </div>
                  <div className="bp-kv-row">
                    <span className="bp-kv-k">Simulação de funding</span>
                    <span className="bp-kv-v bp-mono" style={{ fontSize: 12, color: 'var(--bp-muted)' }}>
                      POST /simulate/collateral/fund
                    </span>
                  </div>
                </div>
              </section>
            </div>

            {renderCompaniesTable(
              'Contas PJ & saldos individuais',
              'Saldos isolados no livro-razão KorePay sem mistura com o colateral global ou contas PF.',
              false
            )}
          </>
        )}

        {/* ═══════════════ TAB: CONTAS PJ ═══════════════ */}
        {activeTab === 'companies' &&
          renderCompaniesTable(
            'Diretório completo de contas PJ',
            'Clique em qualquer linha para abrir o painel de inspeção ou ajuste o saldo individual.',
            true
          )}

        {/* ═══════════════ TAB: COLATERAL & CONTRATO ═══════════════ */}
        {activeTab === 'collateral' && (
          <div className="bp-split-2">
            <section className="bp-surface">
              <div className="bp-section-head">
                <div>
                  <h2 className="bp-section-title">Contratos do tenant ({contracts.length})</h2>
                  <p className="bp-section-sub">Retorno bruto de GET /issuing/tenants/contracts</p>
                </div>
                <button
                  type="button"
                  className="bp-btn bp-btn-primary bp-btn-sm"
                  onClick={openFundDrawer}
                  disabled={!baseContract?.id}
                >
                  Depositar colateral
                </button>
              </div>
              <div className="bp-table-wrap">
                <table className="bp-table">
                  <thead>
                    <tr>
                      <th>Chain</th>
                      <th>Contract ID</th>
                      <th>Deposit Address</th>
                    </tr>
                  </thead>
                  <tbody>
                    {contracts.length === 0 ? (
                      <tr>
                        <td colSpan={3} style={{ padding: 24, textAlign: 'center', color: 'var(--bp-dim)' }}>
                          Nenhum contrato retornado pela Rain.
                        </td>
                      </tr>
                    ) : (
                      contracts.map((c) => (
                        <tr key={c.id}>
                          <td>
                            <span className={Number(c.chainId) === 84532 ? 'bp-tag bp-tag-pos' : 'bp-tag'}>
                              {c.chainId ?? '—'}
                            </span>
                          </td>
                          <td className="bp-mono" style={{ fontSize: 12 }}>
                            {c.id}
                          </td>
                          <td className="bp-mono" style={{ fontSize: 12 }}>
                            <span style={{ marginRight: 6 }}>{c.depositAddress || '—'}</span>
                            {c.depositAddress && (
                              <button
                                type="button"
                                className="bp-icon-btn"
                                onClick={() => copyText(`ct-${c.id}`, c.depositAddress)}
                              >
                                {copiedKey === `ct-${c.id}` ? <Check size={12} color="#34D399" /> : <Copy size={12} />}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="bp-surface">
              <div className="bp-section-head">
                <div>
                  <h2 className="bp-section-title">Métricas de crédito (GET /issuing/balances)</h2>
                  <p className="bp-section-sub">Valores em USD convertidos da base em centavos da Rain</p>
                </div>
                <button
                  type="button"
                  className="bp-btn bp-btn-sm"
                  onClick={refreshCollateralOnly}
                  disabled={refreshingBalances}
                >
                  <RefreshCw size={12} className={refreshingBalances ? 'spin' : undefined} />
                  Sincronizar
                </button>
              </div>
              <div>
                {[
                  { k: 'Spending Power', v: `$${fmtUsd(spendingPowerUsd)} USD`, color: 'var(--bp-pos)' },
                  { k: 'Credit Limit', v: `$${fmtUsd(creditLimitUsd)} USD`, color: 'var(--bp-text)' },
                  { k: 'Pending Charges', v: `$${fmtUsd(pendingChargesUsd)} USD`, color: 'var(--bp-warn)' },
                  { k: 'Posted Charges', v: `$${fmtUsd(postedChargesUsd)} USD`, color: 'var(--bp-muted)' },
                  { k: 'Balance Due', v: `$${fmtUsd(balanceDueUsd)} USD`, color: balanceDueUsd > 0 ? 'var(--bp-neg)' : 'var(--bp-muted)' },
                  { k: 'Contrato Mint rUSD (84532)', v: rusdMintContract, color: 'var(--bp-muted)' },
                ].map((row) => (
                  <div key={row.k} className="bp-kv-row">
                    <span className="bp-kv-k">{row.k}</span>
                    <span className="bp-kv-v bp-mono" style={{ fontSize: 12.5, color: row.color }}>
                      {row.v}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* ═══════════════ TAB: MANUTENÇÃO ═══════════════ */}
        {activeTab === 'maintenance' && (
          <section className="bp-surface">
            <div className="bp-section-head">
              <div>
                <h2 className="bp-section-title">Manutenção do ambiente Sandbox PJ</h2>
                <p className="bp-section-sub">Ações administrativas destrutivas restritas ao ambiente de testes.</p>
              </div>
            </div>

            <div className="bp-kv-row" style={{ alignItems: 'flex-start', padding: '18px 20px', flexWrap: 'wrap' }}>
              <div style={{ maxWidth: 680 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--bp-text)', marginBottom: 4 }}>
                  Zerar todas as contas PJ do Sandbox
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--bp-muted)', lineHeight: 1.55 }}>
                  Arquiva todos os Company IDs atuais em <code className="bp-mono">[BIZ_ARCHIVE_JSON]</code>, remove
                  lançamentos de saldo PJ (<code className="bp-mono">[BIZ_LEDGER_JSON]</code>) para iniciar novas empresas
                  com saldo <strong style={{ color: 'var(--bp-text)' }}>$0.00</strong> e desvincula as empresas dos
                  usuários Privy. Contas PF e transações de produção não são afetadas.
                </div>
              </div>

              {!confirmResetStep ? (
                <button
                  type="button"
                  className="bp-btn bp-btn-danger"
                  onClick={() => setConfirmResetStep(true)}
                >
                  <Trash2 size={14} /> Zerar Sandbox PJ
                </button>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    className="bp-btn"
                    disabled={resetBusy}
                    onClick={() => setConfirmResetStep(false)}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="bp-btn bp-btn-danger"
                    disabled={resetBusy}
                    onClick={handleResetSandboxCompanies}
                  >
                    <Trash2 size={14} /> {resetBusy ? 'Zerando...' : 'Confirmar reset completo'}
                  </button>
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      {/* ═══════════════ DRAWER 1: DEPOSITAR COLATERAL ═══════════════ */}
      {fundDrawerOpen && (
        <div
          className="bp-drawer-backdrop"
          onClick={() => !fundingBusy && setFundDrawerOpen(false)}
        >
          <div className="bp-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="bp-drawer-head">
              <div>
                <div style={{ fontSize: 16, fontWeight: 600 }}>Depositar colateral (rUSD)</div>
                <div style={{ fontSize: 12, color: 'var(--bp-muted)', marginTop: 3 }}>
                  Simulação Base Sepolia · POST /simulate/collateral/fund
                </div>
              </div>
              <button
                type="button"
                className="bp-icon-btn"
                disabled={fundingBusy}
                onClick={() => setFundDrawerOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="bp-drawer-body">
              {fundStage === 'config' && (
                <>
                  <div className="bp-drawer-section">
                    <div className="bp-drawer-section-head">Etapa 1 · Configuração</div>
                    <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div>
                        <label style={{ display: 'block', fontSize: 12, color: 'var(--bp-muted)', marginBottom: 6 }}>
                          Valores rápidos (USD)
                        </label>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                          {['100', '500', '1000', '5000'].map((p) => (
                            <button
                              key={p}
                              type="button"
                              className="bp-btn bp-btn-sm"
                              style={{
                                borderColor: fundAmountUsd === p ? 'var(--bp-accent)' : undefined,
                                color: fundAmountUsd === p ? 'var(--bp-accent)' : undefined,
                              }}
                              onClick={() => setFundAmountUsd(p)}
                            >
                              ${p}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: 12, color: 'var(--bp-muted)', marginBottom: 6 }}>
                          Valor do aporte (USD)
                        </label>
                        <input
                          type="number"
                          min={1}
                          step="1"
                          className="bp-input bp-mono"
                          value={fundAmountUsd}
                          onChange={(e) => setFundAmountUsd(e.target.value)}
                        />
                        <div style={{ fontSize: 11.5, color: 'var(--bp-dim)', marginTop: 6 }} className="bp-tnum">
                          Payload enviado: <span className="bp-mono">{fundCentsPreview.toLocaleString('en-US')}</span> centavos (currency: rusd)
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="bp-drawer-section">
                    <div className="bp-drawer-section-head">Destino (Chain 84532)</div>
                    <div>
                      <div className="bp-kv-row" style={{ padding: '10px 14px' }}>
                        <span className="bp-kv-k">Contract ID</span>
                        <span className="bp-kv-v bp-mono" style={{ fontSize: 11.5 }}>
                          {baseContract?.id ? `${baseContract.id.slice(0, 18)}...` : '—'}
                        </span>
                      </div>
                      <div className="bp-kv-row" style={{ padding: '10px 14px' }}>
                        <span className="bp-kv-k">Spending Power atual</span>
                        <span className="bp-kv-v bp-mono" style={{ color: 'var(--bp-pos)' }}>
                          ${fmtUsd(spendingPowerUsd)}
                        </span>
                      </div>
                      <div className="bp-kv-row" style={{ padding: '10px 14px' }}>
                        <span className="bp-kv-k">Spending Power estimado</span>
                        <span className="bp-kv-v bp-mono">
                          ${fmtUsd(spendingPowerUsd + fundNumericUsd)}
                        </span>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {fundStage === 'review' && (
                <div className="bp-drawer-section">
                  <div className="bp-drawer-section-head">Etapa 2 · Revisão &amp; Confirmação</div>
                  <div>
                    <div className="bp-kv-row" style={{ padding: '10px 14px' }}>
                      <span className="bp-kv-k">Operação</span>
                      <span className="bp-kv-v">Simulação de colateral rUSD</span>
                    </div>
                    <div className="bp-kv-row" style={{ padding: '10px 14px' }}>
                      <span className="bp-kv-k">Contrato (Base Sepolia)</span>
                      <span className="bp-kv-v bp-mono" style={{ fontSize: 11.5 }}>{baseContract?.id}</span>
                    </div>
                    <div className="bp-kv-row" style={{ padding: '10px 14px' }}>
                      <span className="bp-kv-k">Valor</span>
                      <span className="bp-kv-v bp-mono" style={{ color: 'var(--bp-accent)' }}>
                        +${fmtUsd(fundNumericUsd)} USD ({fundCentsPreview.toLocaleString('en-US')} cents)
                      </span>
                    </div>
                    <div className="bp-kv-row" style={{ padding: '10px 14px' }}>
                      <span className="bp-kv-k">Novo Spending Power</span>
                      <span className="bp-kv-v bp-mono" style={{ color: 'var(--bp-pos)' }}>
                        ${fmtUsd(spendingPowerUsd + fundNumericUsd)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {fundStage === 'result' && (
                <div className="bp-banner bp-banner-pos">
                  <div>
                    <div style={{ fontWeight: 600, marginBottom: 4 }}>Colateral simulado com sucesso</div>
                    <div style={{ fontSize: 12.5 }}>{fundResultMsg}</div>
                  </div>
                </div>
              )}
            </div>

            <div className="bp-drawer-foot">
              {fundStage === 'config' && (
                <>
                  <button type="button" className="bp-btn" onClick={() => setFundDrawerOpen(false)}>
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="bp-btn bp-btn-primary"
                    disabled={!baseContract?.id || fundNumericUsd < 1}
                    onClick={() => setFundStage('review')}
                  >
                    Revisar operação
                  </button>
                </>
              )}
              {fundStage === 'review' && (
                <>
                  <button
                    type="button"
                    className="bp-btn"
                    disabled={fundingBusy}
                    onClick={() => setFundStage('config')}
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    className="bp-btn bp-btn-primary"
                    disabled={fundingBusy}
                    onClick={handleConfirmFundCollateral}
                  >
                    {fundingBusy ? 'Processando...' : 'Confirmar depósito'}
                  </button>
                </>
              )}
              {fundStage === 'result' && (
                <button
                  type="button"
                  className="bp-btn bp-btn-primary"
                  onClick={() => setFundDrawerOpen(false)}
                >
                  Concluir
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════ DRAWER 2: AJUSTAR SALDO PJ ═══════════════ */}
      {adjustTarget && (
        <div
          className="bp-drawer-backdrop"
          onClick={() => !adjustingBusy && setAdjustTarget(null)}
        >
          <form
            className="bp-drawer"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleAdjustBalanceSubmit}
          >
            <div className="bp-drawer-head">
              <div>
                <div style={{ fontSize: 16, fontWeight: 600 }}>Ajustar saldo PJ</div>
                <div style={{ fontSize: 12, color: 'var(--bp-muted)', marginTop: 3 }}>
                  {adjustTarget.name} · Atual: ${fmtUsd(adjustTarget.companyBalance.availableUsd)} USD
                </div>
              </div>
              <button
                type="button"
                className="bp-icon-btn"
                disabled={adjustingBusy}
                onClick={() => setAdjustTarget(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="bp-drawer-body">
              <div className="bp-seg" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
                <button
                  type="button"
                  className={`bp-seg-btn ${adjustDirection === 'credit' ? 'active' : ''}`}
                  style={{ color: adjustDirection === 'credit' ? 'var(--bp-pos)' : undefined, padding: '8px 10px' }}
                  onClick={() => setAdjustDirection('credit')}
                >
                  + Creditar saldo
                </button>
                <button
                  type="button"
                  className={`bp-seg-btn ${adjustDirection === 'debit' ? 'active' : ''}`}
                  style={{ color: adjustDirection === 'debit' ? 'var(--bp-neg)' : undefined, padding: '8px 10px' }}
                  onClick={() => setAdjustDirection('debit')}
                >
                  − Debitar saldo
                </button>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, color: 'var(--bp-muted)', marginBottom: 6 }}>
                  Valor (USD)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  className="bp-input bp-mono"
                  value={adjustAmount}
                  onChange={(e) => setAdjustAmount(e.target.value)}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, color: 'var(--bp-muted)', marginBottom: 6 }}>
                  Motivo / referência contábil
                </label>
                <input
                  className="bp-input"
                  placeholder="Ex: Aporte inicial PJ / Reconciliação"
                  value={adjustNote}
                  onChange={(e) => setAdjustNote(e.target.value)}
                />
              </div>

              <div className="bp-drawer-section">
                <div className="bp-drawer-section-head">Impacto estimado</div>
                <div>
                  <div className="bp-kv-row" style={{ padding: '10px 14px' }}>
                    <span className="bp-kv-k">Saldo atual</span>
                    <span className="bp-kv-v bp-mono">${fmtUsd(adjustTarget.companyBalance.availableUsd)}</span>
                  </div>
                  <div className="bp-kv-row" style={{ padding: '10px 14px' }}>
                    <span className="bp-kv-k">Saldo projetado</span>
                    <span className="bp-kv-v bp-mono">
                      $
                      {fmtUsd(
                        Math.max(
                          0,
                          adjustTarget.companyBalance.availableUsd +
                            (adjustDirection === 'credit' ? Number(adjustAmount || 0) : -Number(adjustAmount || 0))
                        )
                      )}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="bp-drawer-foot">
              <button
                type="button"
                className="bp-btn"
                disabled={adjustingBusy}
                onClick={() => setAdjustTarget(null)}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="bp-btn bp-btn-primary"
                disabled={adjustingBusy}
              >
                {adjustingBusy ? 'Aplicando...' : 'Confirmar ajuste'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ═══════════════ DRAWER 3: INSPECIONAR EMPRESA PJ ═══════════════ */}
      {inspectCompany && (
        <div
          className="bp-drawer-backdrop"
          onClick={() => setInspectCompany(null)}
        >
          <div className="bp-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="bp-drawer-head">
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 16, fontWeight: 600 }}>{inspectCompany.name || 'Inspeção PJ'}</div>
                <div className="bp-mono" style={{ fontSize: 11.5, color: 'var(--bp-dim)', marginTop: 3 }}>
                  {inspectCompany.id}
                </div>
              </div>
              <button
                type="button"
                className="bp-icon-btn"
                onClick={() => setInspectCompany(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="bp-drawer-body">
              {inspectLoading ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="bp-skel" style={{ width: '100%', height: 54 }} />
                  <div className="bp-skel" style={{ width: '90%', height: 54 }} />
                  <div className="bp-skel" style={{ width: '75%', height: 54 }} />
                </div>
              ) : (
                <>
                  <div className="bp-drawer-section">
                    <div className="bp-drawer-section-head">Saldo próprio PJ</div>
                    <div style={{ padding: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span className="bp-mono" style={{ fontSize: 24, fontWeight: 600, color: 'var(--bp-pos)' }}>
                        ${fmtUsd(inspectCompany.companyBalance?.availableUsd || 0)} USD
                      </span>
                      <button
                        type="button"
                        className="bp-btn bp-btn-sm"
                        onClick={() => {
                          const found = companies.find((c) => c.id === inspectCompany.id);
                          if (found) {
                            setInspectCompany(null);
                            setAdjustTarget(found);
                            setAdjustDirection('credit');
                            setAdjustAmount('100');
                            setAdjustNote('');
                          }
                        }}
                      >
                        <Coins size={12} color="#FF6B2B" /> Ajustar
                      </button>
                    </div>
                  </div>

                  {inspectCompany.tronDepositAddress && (
                    <div className="bp-drawer-section">
                      <div className="bp-drawer-section-head">Carteira TRON (TRC-20 USDT)</div>
                      <div style={{ padding: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <span className="bp-mono" style={{ fontSize: 12, wordBreak: 'break-all' }}>
                          {inspectCompany.tronDepositAddress}
                        </span>
                        <button
                          type="button"
                          className="bp-icon-btn"
                          onClick={() => copyText('insp-tron', inspectCompany.tronDepositAddress)}
                        >
                          {copiedKey === 'insp-tron' ? <Check size={13} color="#34D399" /> : <Copy size={13} />}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="bp-drawer-section">
                    <div className="bp-drawer-section-head">
                      <span>Virtual Accounts / Payment Routes ({(inspectCompany.paymentRoutes || []).length})</span>
                    </div>
                    {(inspectCompany.paymentRoutes || []).length === 0 ? (
                      <div style={{ padding: 14, fontSize: 12.5, color: 'var(--bp-dim)' }}>Nenhuma rota criada ainda.</div>
                    ) : (
                      (inspectCompany.paymentRoutes || []).map((rt: any) => (
                        <div key={rt.id} className="bp-kv-row" style={{ padding: '10px 14px', flexDirection: 'column', alignItems: 'flex-start', gap: 3 }}>
                          <span style={{ fontSize: 12.5, fontWeight: 500 }}>
                            {rt.source?.currency?.toUpperCase()} ({rt.source?.rail}) → {rt.destination?.currency?.toUpperCase()} ({rt.destination?.rail})
                          </span>
                          {rt.depositAddress?.accountNumber && (
                            <span className="bp-mono" style={{ fontSize: 11.5, color: 'var(--bp-muted)' }}>
                              Acc: {rt.depositAddress.accountNumber} · ABA: {rt.depositAddress.routingNumber}
                            </span>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  <div className="bp-drawer-section">
                    <div className="bp-drawer-section-head">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Users size={12} /> Colaboradores ({(inspectCompany.users || []).length}) ·{' '}
                        <CreditCard size={12} /> Cartões ({(inspectCompany.cards || []).length})
                      </span>
                    </div>
                    {(inspectCompany.cards || []).length === 0 ? (
                      <div style={{ padding: 14, fontSize: 12.5, color: 'var(--bp-dim)' }}>Nenhum cartão emitido.</div>
                    ) : (
                      (inspectCompany.cards || []).map((card: any) => (
                        <div key={card.id} className="bp-kv-row" style={{ padding: '10px 14px' }}>
                          <span style={{ fontSize: 12.5 }}>
                            •••• {card.last4 || '0000'} · {card.configuration?.displayName || 'Corporate'}
                          </span>
                          <span className="bp-kv-v bp-mono" style={{ fontSize: 12 }}>
                            ${fmtUsd(card.limit?.amount || 0, true)} ({card.status})
                          </span>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="bp-drawer-section">
                    <div className="bp-drawer-section-head">
                      Movimentações isoladas ({(inspectCompany.ledgerEntries || []).length})
                    </div>
                    {(inspectCompany.ledgerEntries || []).length === 0 ? (
                      <div style={{ padding: 14, fontSize: 12.5, color: 'var(--bp-dim)' }}>
                        Sem lançamentos no livro-razão desta PJ.
                      </div>
                    ) : (
                      (inspectCompany.ledgerEntries || []).slice(0, 15).map((le: any) => (
                        <div key={le.id} className="bp-kv-row" style={{ padding: '10px 14px' }}>
                          <span style={{ color: 'var(--bp-muted)', fontSize: 12.5 }}>{le.note || le.type}</span>
                          <span
                            className="bp-kv-v bp-mono"
                            style={{ fontSize: 12.5, color: le.amountUsd >= 0 ? 'var(--bp-pos)' : 'var(--bp-neg)' }}
                          >
                            {le.amountUsd >= 0 ? '+' : ''}${fmtUsd(le.amountUsd)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
