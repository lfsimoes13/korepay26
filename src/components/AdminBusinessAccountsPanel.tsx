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
  Loader2,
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

const EMBER = '#FF6B2B';
const DEFAULT_RUSD_MINT = '0x10b5Be494C2962A7B318aFB63f0Ee30b959D000b';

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

export const AdminBusinessAccountsPanel: React.FC<AdminBusinessAccountsPanelProps> = ({
  adminEmail,
  onBack,
}) => {
  const [loading, setLoading] = useState(true);
  const [refreshingBalances, setRefreshingBalances] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [baseContract, setBaseContract] = useState<CollateralContract | null>(null);
  const [balances, setBalances] = useState<TenantBalances | null>(null);
  const [rusdMintContract, setRusdMintContract] = useState(DEFAULT_RUSD_MINT);
  const [totalLiabilityUsd, setTotalLiabilityUsd] = useState(0);
  const [companies, setCompanies] = useState<EnrichedCompany[]>([]);

  // Collateral fund form
  const [fundAmountUsd, setFundAmountUsd] = useState('100');
  const [fundingBusy, setFundingBusy] = useState(false);

  // Search & inspect drawer & balance adjust modal
  const [search, setSearch] = useState('');
  const [adjustTarget, setAdjustTarget] = useState<EnrichedCompany | null>(null);
  const [adjustDirection, setAdjustDirection] = useState<'credit' | 'debit'>('credit');
  const [adjustAmount, setAdjustAmount] = useState('100');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjustingBusy, setAdjustingBusy] = useState(false);

  const [inspectCompany, setInspectCompany] = useState<any | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);

  // Reset sandbox confirmation modal
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3600);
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
      setBaseContract(data?.baseSepoliaContract || null);
      setBalances(data?.balances || null);
      if (data?.rusdMintContract) setRusdMintContract(data.rusdMintContract);
      setTotalLiabilityUsd(Number(data?.totalCompanyLiabilityUsd || 0));
      setCompanies(Array.isArray(data?.companies) ? data.companies : []);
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
      if (data?.baseSepoliaContract) setBaseContract(data.baseSepoliaContract);
      if (data?.balances) setBalances(data.balances);
      notify('Saldos do colateral (GET /issuing/balances) atualizados.');
    } catch (err: any) {
      setError(err?.message || 'Erro ao consultar /issuing/balances.');
    } finally {
      setRefreshingBalances(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handleFundCollateral = async () => {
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
      notify(`Colateral simulado com sucesso: +$${usdVal.toFixed(2)} rUSD (${amountCents} centavos).`);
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
      setAdjustTarget(null);
      setAdjustNote('');
      await loadOverview();
      notify(
        `${adjustDirection === 'credit' ? 'Crédito' : 'Débito'} de $${val.toFixed(2)} aplicado em ${adjustTarget.name}.`
      );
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
      setResetConfirmOpen(false);
      setInspectCompany(null);
      setAdjustTarget(null);
      await loadOverview();
      notify(
        `Sandbox PJ zerado: ${Number(res?.archivedCount || 0)} empresa(s) arquivada(s) e ${Number(res?.clearedUsersCount || 0)} usuário(s) desvinculado(s).`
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
  const fundCentsPreview = Math.max(0, Math.round(Number(fundAmountUsd || 0) * 100));

  const filteredCompanies = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter((c) => {
      const ownersText = c.owners.map((o) => o.email).join(' ').toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        ownersText.includes(q)
      );
    });
  }, [companies, search]);

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#0C0D0F',
        color: '#FAFAFA',
        fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
        padding: '24px 28px 56px',
        boxSizing: 'border-box',
      }}
    >
      <div style={{ maxWidth: 1320, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 14,
            paddingBottom: 16,
            borderBottom: '1px solid #26282D',
          }}
        >
          <div>
            <div style={{ fontSize: 12, color: '#71717A', marginBottom: 4 }}>
              Admin / Business / Accounts {adminEmail ? `· ${adminEmail}` : ''}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600, letterSpacing: '-0.02em' }}>
                Contas PJ & Colateral do Programa
              </h1>
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  padding: '3px 10px',
                  borderRadius: 6,
                  background: 'rgba(245, 158, 11, 0.14)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  color: '#FBBF24',
                }}
              >
                Rain Sandbox · Base Sepolia (84532)
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => (onBack ? onBack() : (window.location.href = '/admin'))}
              style={secondaryBtnStyle}
            >
              <ArrowLeft size={14} /> Voltar Admin PF
            </button>
            <button
              type="button"
              onClick={() => {
                window.open('/account/business', '_blank', 'noopener,noreferrer');
              }}
              style={secondaryBtnStyle}
            >
              App PJ <ArrowUpRight size={14} />
            </button>
            <button
              type="button"
              onClick={() => setResetConfirmOpen(true)}
              style={{
                ...secondaryBtnStyle,
                background: 'rgba(248, 113, 113, 0.1)',
                border: '1px solid rgba(248, 113, 113, 0.3)',
                color: '#FCA5A5',
              }}
            >
              <Trash2 size={14} /> Zerar Sandbox PJ
            </button>
            <button
              type="button"
              onClick={loadOverview}
              disabled={loading}
              style={primaryBtnStyle}
            >
              <RefreshCw size={14} className={loading ? 'spin' : undefined} />
              {loading ? 'Atualizando...' : 'Atualizar Tudo'}
            </button>
          </div>
        </div>

        {/* Alerts */}
        {toast && (
          <div
            style={{
              padding: '11px 14px',
              borderRadius: 10,
              background: 'rgba(52, 211, 153, 0.12)',
              border: '1px solid rgba(52, 211, 153, 0.35)',
              color: '#34D399',
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            {toast}
          </div>
        )}
        {error && (
          <div
            style={{
              padding: '11px 14px',
              borderRadius: 10,
              background: 'rgba(248, 113, 113, 0.12)',
              border: '1px solid rgba(248, 113, 113, 0.35)',
              color: '#F87171',
              fontSize: 13,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              style={{ background: 'none', border: 'none', color: '#F87171', cursor: 'pointer' }}
            >
              <X size={15} />
            </button>
          </div>
        )}

        {/* Top 4 KPI Strip */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: 12,
          }}
        >
          <div style={surfaceBoxStyle}>
            <div style={kpiLabelStyle}>Spending Power (Tenant Rain)</div>
            <div style={{ ...kpiValStyle, color: '#34D399' }}>${fmtUsd(spendingPowerUsd)}</div>
            <div style={kpiSubStyle}>Colateral líquido disponível no programa</div>
          </div>
          <div style={surfaceBoxStyle}>
            <div style={kpiLabelStyle}>Credit Limit / Balance Due</div>
            <div style={kpiValStyle}>${fmtUsd(creditLimitUsd)}</div>
            <div style={kpiSubStyle}>Em aberto (Due): ${fmtUsd(balanceDueUsd)}</div>
          </div>
          <div style={surfaceBoxStyle}>
            <div style={kpiLabelStyle}>Passivo Total Contas PJ</div>
            <div style={{ ...kpiValStyle, color: EMBER }}>${fmtUsd(totalLiabilityUsd)}</div>
            <div style={kpiSubStyle}>
              Cobertura pelo colateral: <strong style={{ color: '#FAFAFA' }}>{coveragePct.toFixed(1)}%</strong>
            </div>
          </div>
          <div style={surfaceBoxStyle}>
            <div style={kpiLabelStyle}>Empresas PJ Cadastradas</div>
            <div style={kpiValStyle}>{companies.length}</div>
            <div style={kpiSubStyle}>
              {companies.filter((c) => c.owners.length > 0).length} vinculada(s) a login Privy
            </div>
          </div>
        </div>

        {/* Section: Collateral Program (a, b, c from Rain Docs) */}
        <div
          style={{
            background: '#141518',
            border: '1px solid #26282D',
            borderRadius: 12,
            padding: 20,
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
                Colateral do Programa (Partner-Managed · Restrito ao Admin)
              </h2>
              <div style={{ fontSize: 12.5, color: '#8C929C', marginTop: 3 }}>
                Nunca exposto aos clientes PJ. O colateral fica no nível do programa (Base Sepolia · Chain 84532).
              </div>
            </div>
            <button
              type="button"
              onClick={refreshCollateralOnly}
              disabled={refreshingBalances}
              style={secondaryBtnStyle}
            >
              <RefreshCw size={13} className={refreshingBalances ? 'spin' : undefined} />
              Conferir Saldo Agora (GET /issuing/balances)
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 14 }}>
            {/* (a) Contrato de Colateral */}
            <div style={innerPanelStyle}>
              <div style={panelEyebrowStyle}>a) Contrato de Colateral · Chain 84532</div>
              <div style={{ fontSize: 12, color: '#8C929C', marginBottom: 10 }}>
                <code>GET /issuing/tenants/contracts</code> (Base Sepolia)
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={kvRowStyle}>
                  <span style={{ fontSize: 11, color: '#71717A' }}>Contract ID</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <code style={{ fontSize: 11.5, color: '#FAFAFA' }}>
                      {baseContract?.id ? `${baseContract.id.slice(0, 16)}...` : '—'}
                    </code>
                    {baseContract?.id && (
                      <button type="button" onClick={() => copyText('cid', baseContract.id)} style={miniCopyBtnStyle}>
                        {copiedKey === 'cid' ? <Check size={12} color="#34D399" /> : <Copy size={12} />}
                      </button>
                    )}
                  </div>
                </div>

                <div style={kvRowStyle}>
                  <span style={{ fontSize: 11, color: '#71717A' }}>Deposit Address</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <code style={{ fontSize: 11.5, color: '#FAFAFA' }}>
                      {baseContract?.depositAddress
                        ? `${baseContract.depositAddress.slice(0, 10)}...${baseContract.depositAddress.slice(-6)}`
                        : '—'}
                    </code>
                    {baseContract?.depositAddress && (
                      <>
                        <button
                          type="button"
                          onClick={() => copyText('dep', baseContract.depositAddress)}
                          style={miniCopyBtnStyle}
                        >
                          {copiedKey === 'dep' ? <Check size={12} color="#34D399" /> : <Copy size={12} />}
                        </button>
                        <a
                          href={`https://sepolia.basescan.org/address/${baseContract.depositAddress}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: '#8C929C', display: 'inline-flex' }}
                          title="Abrir no BaseScan"
                        >
                          <ExternalLink size={12} />
                        </a>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* (b) Depositar (Simulação + On-Chain Mint) */}
            <div style={innerPanelStyle}>
              <div style={panelEyebrowStyle}>b) Depositar Colateral (rUSD)</div>
              <div style={{ fontSize: 12, color: '#8C929C', marginBottom: 10 }}>
                Simulação: <code>POST /simulate/collateral/fund</code> ({fundCentsPreview.toLocaleString('en-US')} centavos)
              </div>

              <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                {['100', '500', '1000', '5000'].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setFundAmountUsd(p)}
                    style={{
                      flex: 1,
                      padding: '6px 4px',
                      borderRadius: 7,
                      border: fundAmountUsd === p ? `1px solid ${EMBER}` : '1px solid #26282D',
                      background: fundAmountUsd === p ? 'rgba(255,107,43,0.16)' : '#141518',
                      color: fundAmountUsd === p ? '#FF9E75' : '#A1A1AA',
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    ${p}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                <input
                  type="number"
                  min={1}
                  value={fundAmountUsd}
                  onChange={(e) => setFundAmountUsd(e.target.value)}
                  style={{
                    flex: 1,
                    height: 36,
                    background: '#0C0D0F',
                    border: '1px solid #26282D',
                    borderRadius: 8,
                    color: '#FAFAFA',
                    padding: '0 10px',
                    fontSize: 13,
                    fontFamily: 'var(--font-mono)',
                  }}
                />
                <button
                  type="button"
                  onClick={handleFundCollateral}
                  disabled={fundingBusy || !baseContract?.id}
                  style={{ ...primaryBtnStyle, height: 36, padding: '0 14px' }}
                >
                  {fundingBusy ? 'Enviando...' : 'Simular Funding'}
                </button>
              </div>

              <div
                style={{
                  fontSize: 11,
                  color: '#8C929C',
                  background: '#0C0D0F',
                  border: '1px solid #26282D',
                  borderRadius: 8,
                  padding: '8px 10px',
                  lineHeight: 1.45,
                }}
              >
                <div>
                  <strong style={{ color: '#D4D4D8' }}>On-chain (Base Sepolia):</strong> Mint rUSD (máx 100/tx)
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
                  <code style={{ color: '#FAFAFA', fontSize: 10.5 }}>{rusdMintContract}</code>
                  <button type="button" onClick={() => copyText('mint', rusdMintContract)} style={miniCopyBtnStyle}>
                    {copiedKey === 'mint' ? <Check size={11} color="#34D399" /> : <Copy size={11} />}
                  </button>
                </div>
              </div>
            </div>

            {/* (c) Conferir Saldo */}
            <div style={innerPanelStyle}>
              <div style={panelEyebrowStyle}>c) Saldos do Programa · GET /issuing/balances</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 6 }}>
                {[
                  { label: 'Spending Power', val: spendingPowerUsd, color: '#34D399' },
                  { label: 'Credit Limit', val: creditLimitUsd, color: '#FAFAFA' },
                  { label: 'Pending Charges', val: pendingChargesUsd, color: '#FBBF24' },
                  { label: 'Posted Charges', val: postedChargesUsd, color: '#A1A1AA' },
                  { label: 'Balance Due', val: balanceDueUsd, color: balanceDueUsd > 0 ? '#F87171' : '#A1A1AA' },
                ].map((item) => (
                  <div key={item.label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                    <span style={{ color: '#8C929C' }}>{item.label}</span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: item.color, fontVariantNumeric: 'tabular-nums' }}>
                      ${fmtUsd(item.val)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Section: Individual PJ Companies & Isolated Balances */}
        <div
          style={{
            background: '#141518',
            border: '1px solid #26282D',
            borderRadius: 12,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: '16px 20px',
              borderBottom: '1px solid #26282D',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
                Contas PJ & Saldos Individuais
              </h2>
              <div style={{ fontSize: 12.5, color: '#8C929C', marginTop: 2 }}>
                Cada empresa possui seu próprio saldo isolado no livro-razão KorePay (`[BIZ_LEDGER_JSON]`).
              </div>
            </div>

            <div style={{ position: 'relative', width: 290, maxWidth: '100%' }}>
              <Search size={14} color="#71717A" style={{ position: 'absolute', left: 11, top: 11 }} />
              <input
                placeholder="Buscar empresa, Company ID ou e-mail..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{
                  width: '100%',
                  height: 36,
                  background: '#0C0D0F',
                  border: '1px solid #26282D',
                  borderRadius: 8,
                  padding: '0 12px 0 32px',
                  color: '#FAFAFA',
                  fontSize: 12.5,
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #26282D', textAlign: 'left' }}>
                  <th style={thStyle}>Empresa & Company ID</th>
                  <th style={thStyle}>Carteira TRON (TRC-20)</th>
                  <th style={thStyle}>Titular Vinculado (Privy)</th>
                  <th style={thStyle}>Status</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>Entradas / Saídas</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>Saldo Próprio PJ</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} style={{ padding: 32, textAlign: 'center', color: '#8C929C', fontSize: 13 }}>
                      <Loader2 size={18} className="spin" style={{ marginRight: 8, verticalAlign: 'middle' }} />
                      Carregando empresas PJ...
                    </td>
                  </tr>
                ) : filteredCompanies.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ padding: 32, textAlign: 'center', color: '#8C929C', fontSize: 13 }}>
                      Nenhuma conta PJ encontrada.
                    </td>
                  </tr>
                ) : (
                  filteredCompanies.map((c) => (
                    <tr key={c.id} style={{ borderBottom: '1px solid #1E2025' }}>
                      <td style={tdStyle}>
                        <div style={{ fontWeight: 600, fontSize: 13.5, color: '#FAFAFA' }}>{c.name}</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                          <code style={{ fontSize: 11, color: '#71717A' }}>{c.id}</code>
                          <button type="button" onClick={() => copyText(`row-${c.id}`, c.id)} style={miniCopyBtnStyle}>
                            {copiedKey === `row-${c.id}` ? <Check size={11} color="#34D399" /> : <Copy size={11} />}
                          </button>
                        </div>
                      </td>
                      <td style={tdStyle}>
                        {c.tronDepositAddress ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <code style={{ fontSize: 11.5, color: '#E4E4E7' }}>
                              {c.tronDepositAddress.slice(0, 6)}...{c.tronDepositAddress.slice(-6)}
                            </code>
                            <button
                              type="button"
                              onClick={() => copyText(`tron-${c.id}`, c.tronDepositAddress)}
                              style={miniCopyBtnStyle}
                              title={c.tronDepositAddress}
                            >
                              {copiedKey === `tron-${c.id}` ? <Check size={11} color="#34D399" /> : <Copy size={11} />}
                            </button>
                          </div>
                        ) : (
                          <span style={{ fontSize: 12, color: '#71717A' }}>—</span>
                        )}
                      </td>
                      <td style={tdStyle}>
                        {c.owners.length === 0 ? (
                          <span style={{ fontSize: 12, color: '#71717A' }}>Sem vínculo Privy</span>
                        ) : (
                          c.owners.map((o) => (
                            <div key={o.userId} style={{ fontSize: 12.5, color: '#D4D4D8' }}>
                              {o.email}
                            </div>
                          ))
                        )}
                      </td>
                      <td style={tdStyle}>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            padding: '3px 8px',
                            borderRadius: 999,
                            background: 'rgba(52, 211, 153, 0.14)',
                            color: '#34D399',
                          }}
                        >
                          {c.status || 'approved'}
                        </span>
                      </td>
                      <td style={{ ...tdStyle, textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                        <span style={{ color: '#34D399' }}>+${fmtUsd(c.companyBalance.totalDepositsUsd)}</span>
                        {' / '}
                        <span style={{ color: '#A1A1AA' }}>-${fmtUsd(c.companyBalance.totalOutflowsUsd)}</span>
                      </td>
                      <td
                        style={{
                          ...tdStyle,
                          textAlign: 'right',
                          fontFamily: 'var(--font-mono)',
                          fontSize: 14,
                          fontWeight: 700,
                          color: c.companyBalance.availableUsd > 0 ? '#34D399' : '#FAFAFA',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        ${fmtUsd(c.companyBalance.availableUsd)} USD
                      </td>
                      <td style={{ ...tdStyle, textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => {
                              setAdjustTarget(c);
                              setAdjustDirection('credit');
                              setAdjustAmount('100');
                              setAdjustNote('');
                            }}
                            style={{ ...secondaryBtnStyle, height: 30, padding: '0 10px', fontSize: 11.5 }}
                          >
                            <Coins size={12} color={EMBER} /> Creditar / Debitar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleInspectCompany(c.id)}
                            style={{ ...secondaryBtnStyle, height: 30, padding: '0 10px', fontSize: 11.5 }}
                          >
                            <Eye size={12} /> Inspecionar
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Modal: Creditar / Debitar Saldo da Empresa PJ */}
      {adjustTarget && (
        <div
          onClick={() => setAdjustTarget(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2000,
            background: 'rgba(0,0,0,0.78)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleAdjustBalanceSubmit}
            style={{
              width: '100%',
              maxWidth: 420,
              background: '#141518',
              border: '1px solid #26282D',
              borderRadius: 16,
              padding: 22,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 600 }}>Ajustar Saldo PJ</div>
                <div style={{ fontSize: 12, color: '#8C929C', marginTop: 2 }}>
                  {adjustTarget.name} · Atual: ${fmtUsd(adjustTarget.companyBalance.availableUsd)} USD
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                style={{ background: 'none', border: 'none', color: '#8C929C', cursor: 'pointer' }}
              >
                <X size={17} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, background: '#0C0D0F', padding: 4, borderRadius: 9, border: '1px solid #26282D' }}>
              <button
                type="button"
                onClick={() => setAdjustDirection('credit')}
                style={{
                  padding: 8,
                  borderRadius: 7,
                  border: 'none',
                  background: adjustDirection === 'credit' ? 'rgba(52, 211, 153, 0.16)' : 'transparent',
                  color: adjustDirection === 'credit' ? '#34D399' : '#8C929C',
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                + Creditar Saldo
              </button>
              <button
                type="button"
                onClick={() => setAdjustDirection('debit')}
                style={{
                  padding: 8,
                  borderRadius: 7,
                  border: 'none',
                  background: adjustDirection === 'debit' ? 'rgba(248, 113, 113, 0.16)' : 'transparent',
                  color: adjustDirection === 'debit' ? '#F87171' : '#8C929C',
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                - Debitar Saldo
              </button>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12, color: '#A1A1AA', marginBottom: 6 }}>Valor (USD)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={adjustAmount}
                onChange={(e) => setAdjustAmount(e.target.value)}
                style={{
                  width: '100%',
                  height: 40,
                  background: '#0C0D0F',
                  border: '1px solid #26282D',
                  borderRadius: 8,
                  color: '#FAFAFA',
                  padding: '0 12px',
                  fontSize: 14,
                  fontFamily: 'var(--font-mono)',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12, color: '#A1A1AA', marginBottom: 6 }}>Motivo / Referência</label>
              <input
                placeholder="Ex: Aporte inicial PJ / Reconciliação"
                value={adjustNote}
                onChange={(e) => setAdjustNote(e.target.value)}
                style={{
                  width: '100%',
                  height: 40,
                  background: '#0C0D0F',
                  border: '1px solid #26282D',
                  borderRadius: 8,
                  color: '#FAFAFA',
                  padding: '0 12px',
                  fontSize: 13,
                  boxSizing: 'border-box',
                }}
              />
            </div>

            <button type="submit" disabled={adjustingBusy} style={{ ...primaryBtnStyle, width: '100%', height: 42, justifyContent: 'center' }}>
              {adjustingBusy ? 'Aplicando...' : 'Confirmar Ajuste no Saldo PJ'}
            </button>
          </form>
        </div>
      )}

      {/* Drawer: Inspecionar Empresa PJ */}
      {inspectCompany && (
        <div
          onClick={() => setInspectCompany(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2000,
            background: 'rgba(0,0,0,0.72)',
            display: 'flex',
            justifyContent: 'flex-end',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 480,
              height: '100%',
              background: '#141518',
              borderLeft: '1px solid #26282D',
              padding: 22,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
              boxSizing: 'border-box',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #26282D', paddingBottom: 14 }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 600 }}>{inspectCompany.name || 'Inspeção PJ'}</div>
                <code style={{ fontSize: 11, color: '#71717A' }}>{inspectCompany.id}</code>
              </div>
              <button
                type="button"
                onClick={() => setInspectCompany(null)}
                style={{ background: 'none', border: 'none', color: '#8C929C', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            {inspectLoading ? (
              <div style={{ padding: 40, textAlign: 'center', color: '#8C929C' }}>
                <Loader2 size={20} className="spin" />
              </div>
            ) : (
              <>
                <div style={innerPanelStyle}>
                  <div style={panelEyebrowStyle}>Saldo Próprio PJ</div>
                  <div style={{ fontSize: 26, fontWeight: 700, color: '#34D399', fontFamily: 'var(--font-mono)' }}>
                    ${fmtUsd(inspectCompany.companyBalance?.availableUsd || 0)} USD
                  </div>
                </div>

                {inspectCompany.tronDepositAddress && (
                  <div style={innerPanelStyle}>
                    <div style={panelEyebrowStyle}>Carteira TRON (TRC-20 USDT)</div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <code style={{ fontSize: 11.5, color: '#FAFAFA', wordBreak: 'break-all' }}>
                        {inspectCompany.tronDepositAddress}
                      </code>
                      <button
                        type="button"
                        onClick={() => copyText('insp-tron', inspectCompany.tronDepositAddress)}
                        style={miniCopyBtnStyle}
                      >
                        {copiedKey === 'insp-tron' ? <Check size={12} color="#34D399" /> : <Copy size={12} />}
                      </button>
                    </div>
                  </div>
                )}

                <div style={innerPanelStyle}>
                  <div style={panelEyebrowStyle}>Virtual Accounts / Payment Routes ({(inspectCompany.paymentRoutes || []).length})</div>
                  {(inspectCompany.paymentRoutes || []).length === 0 ? (
                    <div style={{ fontSize: 12, color: '#71717A' }}>Nenhuma rota criada ainda.</div>
                  ) : (
                    (inspectCompany.paymentRoutes || []).map((rt: any) => (
                      <div key={rt.id} style={{ fontSize: 12, padding: '8px 0', borderBottom: '1px solid #22242A' }}>
                        <strong>{rt.source?.currency?.toUpperCase()} ({rt.source?.rail})</strong> →{' '}
                        <strong>{rt.destination?.currency?.toUpperCase()} ({rt.destination?.rail})</strong>
                        {rt.depositAddress?.accountNumber && (
                          <div style={{ fontFamily: 'var(--font-mono)', color: '#8C929C', marginTop: 2 }}>
                            Acc: {rt.depositAddress.accountNumber} · ABA: {rt.depositAddress.routingNumber}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <div style={innerPanelStyle}>
                  <div style={panelEyebrowStyle}>
                    <Users size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                    Authorized Users ({(inspectCompany.users || []).length}) ·{' '}
                    <CreditCard size={12} style={{ verticalAlign: 'middle', margin: '0 4px' }} />
                    Cartões ({(inspectCompany.cards || []).length})
                  </div>
                  {(inspectCompany.cards || []).map((card: any) => (
                    <div key={card.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '6px 0', borderBottom: '1px solid #22242A' }}>
                      <span>•••• {card.last4 || '0000'} · {card.configuration?.displayName || 'Corporate'}</span>
                      <span style={{ fontFamily: 'var(--font-mono)' }}>${fmtUsd(card.limit?.amount || 0, true)} ({card.status})</span>
                    </div>
                  ))}
                </div>

                <div style={innerPanelStyle}>
                  <div style={panelEyebrowStyle}>Movimentações Isoladas desta PJ ({(inspectCompany.ledgerEntries || []).length})</div>
                  {(inspectCompany.ledgerEntries || []).length === 0 ? (
                    <div style={{ fontSize: 12, color: '#71717A' }}>Sem lançamentos no livro-razão desta PJ.</div>
                  ) : (
                    (inspectCompany.ledgerEntries || []).slice(0, 15).map((le: any) => (
                      <div key={le.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '6px 0', borderBottom: '1px solid #22242A' }}>
                        <span style={{ color: '#D4D4D8' }}>{le.note || le.type}</span>
                        <span style={{ fontFamily: 'var(--font-mono)', color: le.amountUsd >= 0 ? '#34D399' : '#F87171' }}>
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
      )}
      {/* Modal: Confirmar Zerar Sandbox PJ */}
      {resetConfirmOpen && (
        <div
          onClick={() => !resetBusy && setResetConfirmOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2100,
            background: 'rgba(0,0,0,0.8)',
            backdropFilter: 'blur(6px)',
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
              maxWidth: 430,
              background: '#141518',
              border: '1px solid rgba(248, 113, 113, 0.35)',
              borderRadius: 16,
              padding: 22,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#FCA5A5' }}>
                Zerar Todas as Contas PJ (Sandbox)?
              </div>
              <button
                type="button"
                disabled={resetBusy}
                onClick={() => setResetConfirmOpen(false)}
                style={{ background: 'none', border: 'none', color: '#8C929C', cursor: 'pointer' }}
              >
                <X size={17} />
              </button>
            </div>
            <p style={{ fontSize: 13, color: '#D4D4D8', lineHeight: 1.5, margin: 0 }}>
              Esta ação arquiva todas as empresas atuais do sandbox, limpa todos os lançamentos isolados de saldo PJ (<code>[BIZ_LEDGER_JSON]</code>) e desvincula as empresas dos usuários Privy para recomeçar do zero com saldo <strong>$0.00</strong>. As contas pessoais (PF) não são afetadas.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 4 }}>
              <button
                type="button"
                disabled={resetBusy}
                onClick={() => setResetConfirmOpen(false)}
                style={secondaryBtnStyle}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={resetBusy}
                onClick={handleResetSandboxCompanies}
                style={{
                  ...primaryBtnStyle,
                  background: '#DC2626',
                }}
              >
                {resetBusy ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />}
                {resetBusy ? 'Zerando...' : 'Confirmar Reset'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const surfaceBoxStyle: React.CSSProperties = {
  background: '#141518',
  border: '1px solid #26282D',
  borderRadius: 12,
  padding: '16px 18px',
};

const innerPanelStyle: React.CSSProperties = {
  background: '#191A1E',
  border: '1px solid #26282D',
  borderRadius: 10,
  padding: 14,
};

const kpiLabelStyle: React.CSSProperties = {
  fontSize: 12,
  color: '#8C929C',
  fontWeight: 500,
};

const kpiValStyle: React.CSSProperties = {
  fontSize: 26,
  fontWeight: 600,
  marginTop: 6,
  fontFamily: 'var(--font-mono)',
  fontVariantNumeric: 'tabular-nums',
};

const kpiSubStyle: React.CSSProperties = {
  fontSize: 11.5,
  color: '#71717A',
  marginTop: 4,
};

const panelEyebrowStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  color: '#FAFAFA',
  marginBottom: 6,
};

const kvRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  background: '#0C0D0F',
  border: '1px solid #26282D',
  borderRadius: 8,
  padding: '8px 10px',
};

const primaryBtnStyle: React.CSSProperties = {
  height: 38,
  padding: '0 14px',
  borderRadius: 8,
  background: EMBER,
  border: 'none',
  color: '#FFFFFF',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
};

const secondaryBtnStyle: React.CSSProperties = {
  height: 38,
  padding: '0 12px',
  borderRadius: 8,
  background: '#191A1E',
  border: '1px solid #26282D',
  color: '#E4E4E7',
  fontSize: 12.5,
  fontWeight: 600,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
};

const miniCopyBtnStyle: React.CSSProperties = {
  background: 'rgba(255,255,255,0.06)',
  border: 'none',
  borderRadius: 6,
  padding: '4px 6px',
  color: '#A1A1AA',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
};

const thStyle: React.CSSProperties = {
  padding: '11px 16px',
  fontSize: 11.5,
  fontWeight: 600,
  color: '#8C929C',
};

const tdStyle: React.CSSProperties = {
  padding: '13px 16px',
  verticalAlign: 'middle',
};
