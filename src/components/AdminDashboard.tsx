import React, { useState, useEffect, useMemo } from 'react';
import {
  LogOut,
  LayoutDashboard,
  Users,
  BookOpen,
  Settings,
  Search,
  RefreshCw,
  CreditCard,
  Copy,
  Check,
  Eye,
  EyeOff,
  ExternalLink,
  Landmark,
  Wallet,
  ArrowUpRight,
  ArrowDownLeft,
  ChevronDown,
  ChevronRight,
  ShieldCheck,
  TriangleAlert,
  Info,
  Trash2,
  Plus,
  Minus,
  X,
  Activity,
  Scale,
  Coins,
  Clipboard
} from 'lucide-react';
import { getSolanaKeypair } from '../utils/solanaWeb3';

interface WalletInfo {
  address: string;
  email?: string;
  [key: string]: any;
}

interface AdminDashboardProps {
  userWallet: WalletInfo;
  onLogout?: () => void;
  onBack?: () => void;
  onExportWallet?: () => void;
  logAction: (type: 'info' | 'success' | 'error' | 'web3', message: string) => void;
  // Legacy optional props (kept for backward compat)
  rpcUrl?: string;
  setRpcUrl?: (val: string) => void;
  privyAppId?: string;
  setPrivyAppId?: (val: string) => void;
  usdtContract?: string;
  setUsdtContract?: (val: string) => void;
  solanaRpc?: string;
  setSolanaRpc?: (val: string) => void;
  solanaUsdtMint?: string;
  setSolanaUsdtMint?: (val: string) => void;
  baseRpc?: string;
  setBaseRpc?: (val: string) => void;
  baseUsdtContract?: string;
  setBaseUsdtContract?: (val: string) => void;
  ethereumRpc?: string;
  setEthereumRpc?: (val: string) => void;
  ethereumUsdtContract?: string;
  setEthereumUsdtContract?: (val: string) => void;
  isGaslessEnabled?: boolean;
  setIsGaslessEnabled?: (val: boolean) => void;
  onTransfer?: (recipient: string, amount: number, token: 'USDT' | 'TRX' | 'SOL' | 'ETH', chain: 'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM') => Promise<{ success: boolean; error?: string; txHash?: string }>;
}

type Tab = 'overview' | 'users' | 'ledger' | 'treasury' | 'settings';
type EntryKind = 'all' | 'deposit' | 'withdraw' | 'card' | 'fee' | 'adjust' | 'collateral';

const RAIN_EVM_ADMIN = '0x7E1c96bF6D3A1baa3AbCe896A10f53087AF22404';

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------
const fmt = (n: number, digits = 2) =>
  (Number.isFinite(n) ? n : 0).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

const shortAddr = (s: string, head = 6, tail = 6) =>
  !s ? '—' : s.length <= head + tail + 3 ? s : `${s.slice(0, head)}…${s.slice(-tail)}`;

const fmtDateTime = (iso: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
};

const BOOK_LABELS: Record<string, string> = {
  due: 'Saldo do cliente',
  card_pending: 'Retenção de cartão',
  card_posted: 'Compras liquidadas',
  fees: 'Tarifas',
  treasury_cash: 'Caixa da tesouraria',
  processor_cash: 'Colateral Visa Oficial'
};

const classifyEntry = (description: string): Exclude<EntryKind, 'all'> | 'other' => {
  const d = (description || '').toLowerCase();
  if (d.includes('ajuste')) return 'adjust';
  if (d.includes('colateral') || d.includes('collateral')) return 'collateral';
  if (d.includes('depósito') || d.includes('deposito') || d.includes('deposit')) return 'deposit';
  if (d.includes('saque') || d.includes('withdraw')) return 'withdraw';
  if (d.includes('tarifa') || d.includes('fee')) return 'fee';
  if (d.includes('cartão') || d.includes('cartao') || d.includes('card') || d.includes('compra') || d.includes('hold') || d.includes('autoriza')) return 'card';
  return 'other';
};

const KIND_META: Record<string, { label: string; tone: string }> = {
  deposit: { label: 'Depósito', tone: 'pos' },
  withdraw: { label: 'Saque', tone: 'neg' },
  card: { label: 'Cartão', tone: 'info' },
  fee: { label: 'Tarifa', tone: 'warn' },
  adjust: { label: 'Ajuste manual', tone: 'brand' },
  collateral: { label: 'Colateral', tone: 'info' },
  other: { label: 'Outro', tone: 'muted' }
};

// ---------------------------------------------------------------------------
// Scoped stylesheet (all classes prefixed with adm-)
// ---------------------------------------------------------------------------
const ADMIN_CSS = `
.adm-root{--bg:#07080a;--panel:#0d0f12;--panel-2:#12151a;--line:rgba(255,255,255,.07);--line-2:rgba(255,255,255,.12);
  --text:#eef0f3;--muted:#8b919c;--dim:#5d636d;--brand:#ff5e00;--brand-2:#ff884d;--brand-soft:rgba(255,94,0,.12);
  --pos:#22c55e;--pos-soft:rgba(34,197,94,.12);--neg:#f43f5e;--neg-soft:rgba(244,63,94,.12);--info:#38bdf8;--info-soft:rgba(56,189,248,.12);
  --warn:#f59e0b;--warn-soft:rgba(245,158,11,.12);
  position:fixed;inset:0;display:flex;background:var(--bg);color:var(--text);font-family:var(--font-sans);font-size:13px;z-index:1;}
.adm-root *{box-sizing:border-box}
.adm-root button{font-family:inherit}
.adm-mono{font-family:var(--font-mono);font-feature-settings:"tnum"}
.adm-num{font-variant-numeric:tabular-nums}

/* Sidebar */
.adm-side{width:248px;flex-shrink:0;background:#0a0b0e;border-right:1px solid var(--line);display:flex;flex-direction:column;height:100%;overflow-y:auto}
.adm-brand{display:flex;align-items:center;gap:12px;padding:22px 20px 18px;border-bottom:1px solid var(--line)}
.adm-brand-mark{width:34px;height:34px;border-radius:10px;background:linear-gradient(135deg,var(--brand),var(--brand-2));display:flex;align-items:center;justify-content:center;color:#fff;box-shadow:0 6px 18px rgba(255,94,0,.25)}
.adm-brand-name{font-family:var(--font-display);font-weight:800;font-size:15px;letter-spacing:-.2px}
.adm-brand-sub{font-size:10px;color:var(--muted);letter-spacing:.08em;text-transform:uppercase;font-weight:700;margin-top:2px}
.adm-nav{padding:14px 12px;display:flex;flex-direction:column;gap:2px;flex:1}
.adm-nav-label{font-size:10px;color:var(--dim);text-transform:uppercase;letter-spacing:.1em;font-weight:700;padding:14px 10px 6px}
.adm-nav-btn{display:flex;align-items:center;gap:11px;width:100%;padding:9px 10px;border-radius:8px;border:0;background:transparent;color:var(--muted);font-size:13px;font-weight:600;cursor:pointer;text-align:left;transition:background .15s,color .15s}
.adm-nav-btn:hover{background:rgba(255,255,255,.04);color:var(--text)}
.adm-nav-btn.active{background:var(--brand-soft);color:#fff}
.adm-nav-btn.active svg{color:var(--brand)}
.adm-nav-count{margin-left:auto;font-size:11px;color:var(--muted);background:rgba(255,255,255,.06);padding:1px 7px;border-radius:999px}
.adm-side-foot{padding:14px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:10px}
.adm-user{display:flex;align-items:center;gap:10px;padding:8px;border-radius:10px;background:rgba(255,255,255,.03)}
.adm-avatar{width:30px;height:30px;border-radius:8px;background:var(--panel-2);border:1px solid var(--line-2);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;color:var(--brand-2);flex-shrink:0;text-transform:uppercase}
.adm-user-mail{font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.adm-user-role{font-size:10px;color:var(--muted)}

/* Main */
.adm-main{flex:1;min-width:0;height:100%;overflow-y:auto;display:flex;flex-direction:column}
.adm-top{position:sticky;top:0;z-index:5;background:rgba(7,8,10,.85);backdrop-filter:blur(14px);border-bottom:1px solid var(--line);padding:18px 32px;display:flex;align-items:center;justify-content:space-between;gap:16px}
.adm-crumb{font-size:11px;color:var(--muted);font-weight:600;display:flex;align-items:center;gap:6px;margin-bottom:4px}
.adm-title{font-family:var(--font-display);font-size:21px;font-weight:800;letter-spacing:-.4px;margin:0}
.adm-top-actions{display:flex;align-items:center;gap:10px}
.adm-sync-meta{font-size:11px;color:var(--muted);display:flex;align-items:center;gap:6px}
.adm-dot{width:7px;height:7px;border-radius:50%;background:var(--pos);box-shadow:0 0 0 3px rgba(34,197,94,.15)}
.adm-content{padding:28px 32px 48px;max-width:1360px;width:100%;margin:0 auto;display:flex;flex-direction:column;gap:24px}

/* Buttons */
.adm-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:36px;padding:0 14px;border-radius:9px;border:1px solid var(--line-2);background:var(--panel-2);color:var(--text);font-size:12.5px;font-weight:700;cursor:pointer;transition:all .15s;white-space:nowrap}
.adm-btn:hover:not(:disabled){border-color:rgba(255,255,255,.22);background:#171b21}
.adm-btn:disabled{opacity:.45;cursor:not-allowed}
.adm-btn-primary{background:var(--brand);border-color:var(--brand);color:#fff}
.adm-btn-primary:hover:not(:disabled){background:#ff6f1a;border-color:#ff6f1a}
.adm-btn-ghost{background:transparent;border-color:transparent;color:var(--muted)}
.adm-btn-ghost:hover:not(:disabled){background:rgba(255,255,255,.05);color:var(--text);border-color:transparent}
.adm-btn-danger{background:transparent;border-color:rgba(244,63,94,.3);color:var(--neg)}
.adm-btn-danger:hover:not(:disabled){background:var(--neg-soft);border-color:rgba(244,63,94,.45)}
.adm-btn-sm{height:30px;padding:0 10px;font-size:12px;border-radius:8px}
.adm-btn-lg{height:44px;padding:0 18px;font-size:13.5px;border-radius:10px}
.adm-icon-btn{width:36px;padding:0}
.adm-spin{animation:adm-spin 1s linear infinite}
@keyframes adm-spin{to{transform:rotate(360deg)}}

/* Cards */
.adm-card{background:var(--panel);border:1px solid var(--line);border-radius:14px}
.adm-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:18px 20px;border-bottom:1px solid var(--line)}
.adm-card-title{font-size:14px;font-weight:800;margin:0;display:flex;align-items:center;gap:8px}
.adm-card-sub{font-size:12px;color:var(--muted);margin-top:4px;line-height:1.5}
.adm-card-body{padding:20px}

/* KPI */
.adm-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
.adm-kpi{padding:18px 18px 16px;position:relative;overflow:hidden}
.adm-kpi-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px}
.adm-kpi-label{font-size:11.5px;color:var(--muted);font-weight:700}
.adm-kpi-icon{width:28px;height:28px;border-radius:8px;display:flex;align-items:center;justify-content:center}
.adm-kpi-value{font-family:var(--font-mono);font-size:24px;font-weight:700;letter-spacing:-.5px;font-variant-numeric:tabular-nums}
.adm-kpi-value small{font-size:12px;color:var(--muted);font-weight:600;margin-left:6px;letter-spacing:0}
.adm-kpi-hint{font-size:11.5px;color:var(--muted);margin-top:8px;line-height:1.45}
.adm-kpi.accent::before{content:"";position:absolute;inset:0 0 auto 0;height:2px;background:linear-gradient(90deg,var(--brand),transparent)}

/* Tones */
.t-pos{color:var(--pos)} .t-neg{color:var(--neg)} .t-info{color:var(--info)} .t-warn{color:var(--warn)} .t-brand{color:var(--brand-2)} .t-muted{color:var(--muted)}
.bg-pos{background:var(--pos-soft)} .bg-neg{background:var(--neg-soft)} .bg-info{background:var(--info-soft)} .bg-warn{background:var(--warn-soft)} .bg-brand{background:var(--brand-soft)} .bg-muted{background:rgba(255,255,255,.06)}
.adm-pill{display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;white-space:nowrap}

/* Grid helpers */
.adm-grid-2{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(0,1fr);gap:16px}
.adm-grid-2-even{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.adm-grid-3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}

/* Reconciliation */
.adm-recon{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}
.adm-recon-sub{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-top:1px solid var(--line);background:rgba(255,255,255,.015)}
.adm-recon-cell{padding:18px 20px;border-right:1px solid var(--line)}
.adm-recon-cell:last-child{border-right:0}
.adm-recon-label{font-size:11.5px;color:var(--muted);font-weight:700;display:flex;align-items:center;gap:6px}
.adm-recon-val{font-family:var(--font-mono);font-size:19px;font-weight:700;margin-top:8px;font-variant-numeric:tabular-nums}
.adm-recon-note{font-size:11.5px;color:var(--muted);margin-top:6px;line-height:1.45}
.adm-bar{height:8px;border-radius:999px;background:rgba(255,255,255,.06);overflow:hidden;margin-top:12px}
.adm-bar > span{display:block;height:100%;border-radius:999px}

/* Lists */
.adm-list-row{display:flex;align-items:center;gap:12px;padding:12px 20px;border-bottom:1px solid var(--line)}
.adm-list-row:last-child{border-bottom:0}
.adm-list-icon{width:32px;height:32px;border-radius:9px;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.adm-list-main{flex:1;min-width:0}
.adm-list-title{font-size:12.5px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.adm-list-sub{font-size:11px;color:var(--muted);margin-top:2px}
.adm-empty{padding:40px 20px;text-align:center;color:var(--muted);font-size:12.5px;line-height:1.6}
.adm-empty svg{color:var(--dim);margin-bottom:8px}

/* Status */
.adm-status-row{display:flex;align-items:center;justify-content:space-between;padding:12px 20px;border-bottom:1px solid var(--line)}
.adm-status-row:last-child{border-bottom:0}

/* Toolbar / inputs */
.adm-toolbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.adm-input-wrap{position:relative;flex:1;min-width:220px}
.adm-input-wrap svg{position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--dim)}
.adm-input{width:100%;height:38px;background:#0a0c0f;border:1px solid var(--line-2);border-radius:9px;color:var(--text);font-size:13px;padding:0 12px;outline:none;transition:border-color .15s,box-shadow .15s;font-family:inherit}
.adm-input:focus{border-color:rgba(255,94,0,.6);box-shadow:0 0 0 3px rgba(255,94,0,.12)}
.adm-input.with-icon{padding-left:36px}
.adm-input.mono{font-family:var(--font-mono);font-size:12px}
.adm-input.lg{height:46px;font-size:15px}
.adm-label{display:block;font-size:11.5px;font-weight:700;color:var(--muted);margin-bottom:7px}
.adm-help{font-size:11.5px;color:var(--dim);margin-top:6px;line-height:1.45}
.adm-field-row{display:flex;gap:8px}
.adm-seg{display:inline-flex;background:#0a0c0f;border:1px solid var(--line-2);border-radius:9px;padding:3px;gap:2px}
.adm-seg button{border:0;background:transparent;color:var(--muted);font-size:12px;font-weight:700;padding:6px 11px;border-radius:7px;cursor:pointer}
.adm-seg button.on{background:var(--panel-2);color:#fff;box-shadow:inset 0 0 0 1px var(--line-2)}

/* Tables */
.adm-table-wrap{overflow-x:auto}
.adm-table{width:100%;border-collapse:collapse}
.adm-table th{font-size:11px;font-weight:700;color:var(--muted);text-align:left;padding:11px 16px;border-bottom:1px solid var(--line);background:#0b0d10;white-space:nowrap;position:sticky;top:0}
.adm-table td{padding:14px 16px;border-bottom:1px solid var(--line);vertical-align:middle}
.adm-table tr:last-child td{border-bottom:0}
.adm-table tbody tr:hover td{background:rgba(255,255,255,.015)}
.adm-right{text-align:right!important}

/* Ledger */
.adm-je{border-bottom:1px solid var(--line)}
.adm-je:last-child{border-bottom:0}
.adm-je-head{display:grid;grid-template-columns:20px 120px minmax(0,1fr) 120px 140px;align-items:center;gap:14px;padding:13px 20px;cursor:pointer;transition:background .15s}
.adm-je-head:hover{background:rgba(255,255,255,.02)}
.adm-je-body{padding:0 20px 16px 54px}
.adm-legs{width:100%;border-collapse:collapse;background:#0a0c0f;border:1px solid var(--line);border-radius:10px;overflow:hidden}
.adm-legs th{font-size:10.5px;color:var(--dim);font-weight:700;text-transform:uppercase;letter-spacing:.06em;text-align:left;padding:9px 14px;border-bottom:1px solid var(--line)}
.adm-legs td{padding:9px 14px;border-bottom:1px solid var(--line);font-size:12px}
.adm-legs tr:last-child td{border-bottom:0}
.adm-legs tfoot td{background:rgba(255,255,255,.02);font-weight:700}
.adm-explain{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}
.adm-explain > div{padding:18px 20px;border-right:1px solid var(--line)}
.adm-explain > div:last-child{border-right:0}
.adm-explain h5{margin:0 0 6px;font-size:12.5px;font-weight:800;display:flex;align-items:center;gap:7px}
.adm-explain p{margin:0;font-size:12px;color:var(--muted);line-height:1.55}

/* Key-value */
.adm-kv{display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px dashed var(--line)}
.adm-kv:last-child{border-bottom:0}
.adm-kv span:first-child{color:var(--muted);font-size:12px}

/* Callout */
.adm-callout{display:flex;gap:10px;padding:12px 14px;border-radius:10px;font-size:12px;line-height:1.55}
.adm-callout svg{flex-shrink:0;margin-top:1px}
.adm-callout.warn{background:var(--warn-soft);color:#fbbf24;border:1px solid rgba(245,158,11,.25)}
.adm-callout.neg{background:var(--neg-soft);color:#fb7185;border:1px solid rgba(244,63,94,.25)}
.adm-callout.info{background:rgba(255,255,255,.03);color:var(--muted);border:1px solid var(--line)}
.adm-callout.pos{background:var(--pos-soft);color:#4ade80;border:1px solid rgba(34,197,94,.25)}

/* Toggle */
.adm-switch{width:42px;height:24px;border-radius:999px;background:rgba(255,255,255,.12);position:relative;cursor:pointer;border:0;transition:background .2s;flex-shrink:0}
.adm-switch::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:left .2s}
.adm-switch.on{background:var(--brand)}
.adm-switch.on::after{left:21px}

/* Modal */
.adm-overlay{position:fixed;inset:0;background:rgba(0,0,0,.72);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;z-index:100;padding:20px}
.adm-modal{width:100%;max-width:480px;background:var(--panel);border:1px solid var(--line-2);border-radius:16px;box-shadow:0 30px 80px rgba(0,0,0,.6);overflow:hidden}
.adm-modal-head{display:flex;justify-content:space-between;align-items:flex-start;padding:20px 22px;border-bottom:1px solid var(--line)}
.adm-modal-body{padding:20px 22px;display:flex;flex-direction:column;gap:16px}
.adm-modal-foot{display:flex;gap:10px;justify-content:flex-end;padding:16px 22px;border-top:1px solid var(--line);background:#0b0d10}

/* Toasts */
.adm-toasts{position:fixed;bottom:24px;right:24px;z-index:200;display:flex;flex-direction:column;gap:8px;max-width:380px}
.adm-toast{display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border-radius:10px;background:#14171c;border:1px solid var(--line-2);box-shadow:0 12px 30px rgba(0,0,0,.5);font-size:12.5px;line-height:1.45;animation:adm-in .2s ease-out}
.adm-toast-bar{width:3px;align-self:stretch;border-radius:3px;flex-shrink:0}
@keyframes adm-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}

/* Responsive */
@media (max-width:1180px){.adm-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.adm-grid-2{grid-template-columns:1fr}.adm-je-head{grid-template-columns:20px 100px minmax(0,1fr) 110px}.adm-je-head > :nth-child(5){display:none}}
@media (max-width:900px){.adm-root{flex-direction:column}.adm-side{width:100%;height:auto;flex-direction:row;align-items:center;overflow-x:auto;border-right:0;border-bottom:1px solid var(--line)}
  .adm-brand{border-bottom:0;padding:12px 16px}.adm-brand-sub,.adm-nav-label,.adm-side-foot .adm-user{display:none}
  .adm-nav{flex-direction:row;padding:8px}.adm-nav-btn span.lbl{display:none}.adm-nav-count{display:none}.adm-side-foot{border-top:0;flex-direction:row;padding:8px}
  .adm-main{height:auto;flex:1}.adm-top{padding:14px 18px}.adm-content{padding:18px}
  .adm-grid-2-even,.adm-grid-3,.adm-recon,.adm-recon-sub,.adm-explain{grid-template-columns:1fr}.adm-recon-cell,.adm-explain > div{border-right:0;border-bottom:1px solid var(--line)}
  .adm-kpis{grid-template-columns:1fr}}
`;

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  userWallet,
  onLogout,
  onExportWallet,
  rpcUrl,
  setRpcUrl,
  privyAppId,
  setPrivyAppId,
  usdtContract,
  setUsdtContract,
  solanaRpc,
  setSolanaRpc,
  solanaUsdtMint,
  setSolanaUsdtMint,
  baseRpc,
  setBaseRpc,
  baseUsdtContract,
  setBaseUsdtContract,
  ethereumRpc,
  setEthereumRpc,
  ethereumUsdtContract,
  setEthereumUsdtContract,
  isGaslessEnabled,
  setIsGaslessEnabled,
  logAction,
  onTransfer
}) => {
  // Dummy reference to satisfy TS unused variables check
  if (false) {
    console.log(privyAppId, setPrivyAppId, ethereumRpc, setEthereumRpc, ethereumUsdtContract, setEthereumUsdtContract, logAction, onTransfer);
  }

  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const [users, setUsers] = useState<any[]>([]);
  const [ledgerAudit, setLedgerAudit] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [kycFilter, setKycFilter] = useState<'all' | 'APPROVED' | 'PENDING' | 'OTHER'>('all');

  // Ledger view state
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerKind, setLedgerKind] = useState<EntryKind>('all');
  const [expandedEntries, setExpandedEntries] = useState<Record<string, boolean>>({});
  const [ledgerLimit, setLedgerLimit] = useState(30);

  // General Ledger balances
  const [balances, setBalances] = useState({
    treasuryCash: 0,
    processorCash: 0,
    fees: 0,
    due: 0,
    cardPending: 0,
    cardPosted: 0
  });

  // Action states for user modal
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [actionType, setActionType] = useState<'card' | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [deduplicating, setDeduplicating] = useState(false);

  // User balance adjustment modal
  const [adjustModalUser, setAdjustModalUser] = useState<any | null>(null);
  const [adjustAmount, setAdjustAmount] = useState<string>('');
  const [adjustType, setAdjustType] = useState<'credit' | 'debit'>('credit');
  const [adjustReason, setAdjustReason] = useState<string>('');
  const [adjusting, setAdjusting] = useState<boolean>(false);

  // Admin Treasury Wallet derivation (Solana)
  const [adminSolAddress, setAdminSolAddress] = useState('');
  const [adminSecretKeyStr, setAdminSecretKeyStr] = useState('');
  const [adminBalances, setAdminBalances] = useState({ sol: 0, usdt: 0 });
  const [adminBalancesLoaded, setAdminBalancesLoaded] = useState(false);
  const [showSecretKey, setShowSecretKey] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  // Admin Treasury Wallet derivation (TRON)
  const [adminTronAddress, setAdminTronAddress] = useState('');
  const [adminTronPrivateKey, setAdminTronPrivateKey] = useState('');
  const [adminTronBalances, setAdminTronBalances] = useState({ trx: 0, usdt: 0 });
  const [adminTronLoaded, setAdminTronLoaded] = useState(false);
  const [showTronSecretKey, setShowTronSecretKey] = useState(false);

  // Live SOL/USDT market price quote (Binance / Coinbase)
  const [solPriceQuote, setSolPriceQuote] = useState<{
    symbol: string;
    price: number;
    source: string;
    timestamp: number;
    updatedAt: string;
    isFresh: boolean;
  } | null>(null);
  const [solPriceError, setSolPriceError] = useState<string | null>(null);

  const [sweepingUsers, setSweepingUsers] = useState<{ [userId: string]: boolean }>({});

  // Admin Force Sweep (manual)
  const [sweepSourceWallet, setSweepSourceWallet] = useState('');
  const [sweepCreditUser, setSweepCreditUser] = useState('');
  const [sweepLoading, setSweepLoading] = useState(false);
  const [sweepResult, setSweepResult] = useState<{ success?: boolean; amount?: number; txHash?: string; error?: string; hint?: string; onChainBalance?: number } | null>(null);
  const [sweepChecking, setSweepChecking] = useState(false);
  const [sweepCheckedBalance, setSweepCheckedBalance] = useState<{ usdt: number; address: string } | null>(null);

  const [toasts, setToasts] = useState<Array<{ id: string; type: 'success' | 'error' | 'info'; message: string }>>([]);

  const addToast = (type: 'success' | 'error' | 'info', message: string) => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  };

  const copyText = (key: string, value: string) => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopied(key);
    setTimeout(() => setCopied((c) => (c === key ? null : c)), 1800);
  };

  // -------------------------------------------------------------------------
  // Data loading
  // -------------------------------------------------------------------------
  const computeBalances = (db: any) => {
    let treasuryCash = 0;
    let processorCash = 0;
    let fees = 0;
    let due = 0;
    let cardPending = 0;
    let cardPosted = 0;

    for (const je of db.journalEntries || []) {
      for (const leg of je.entries || []) {
        const amount = leg.amount;
        if (leg.accountId === 'treasury') {
          if (leg.book === 'treasury_cash') treasuryCash += amount;
        } else if (leg.accountId === 'processor') {
          if (leg.book === 'processor_cash') processorCash += amount;
        } else if (leg.accountId.startsWith('user_')) {
          if (leg.book === 'due') due += amount;
          else if (leg.book === 'card_pending') cardPending += amount;
          else if (leg.book === 'card_posted') cardPosted += amount;
          else if (leg.book === 'fees') fees += amount;
        }
      }
    }

    setBalances({
      treasuryCash: Number(treasuryCash.toFixed(2)),
      processorCash: Number(processorCash.toFixed(2)),
      fees: Number(Math.abs(fees).toFixed(2)),
      due: Number(Math.abs(due).toFixed(2)),
      cardPending: Number(Math.abs(cardPending).toFixed(2)),
      cardPosted: Number(Math.abs(cardPosted).toFixed(2))
    });
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const [usersRes, auditRes] = await Promise.all([
        fetch('/api/rain-gateway?action=get-users'),
        fetch('/api/rain-gateway?action=get-ledger-audit')
      ]);
      const usersData = await usersRes.json();
      const auditData = await auditRes.json();

      if (usersRes.ok && usersData.users) {
        setUsers(usersData.users);
      }

      if (auditRes.ok && auditData.journalEntries) {
        setLedgerAudit(auditData);
        computeBalances(auditData);
      } else {
        addToast('error', 'Falha ao sincronizar o livro-razão.');
      }
      setLastSync(new Date());
    } catch (err: any) {
      console.error(err);
      addToast('error', 'Não foi possível conectar ao gateway.');
    } finally {
      setLoading(false);
    }
  };

  const fetchSolPrice = async () => {
    try {
      const res = await fetch('/api/rain-gateway?action=get-sol-price');
      if (res.ok) {
        const data = await res.json();
        setSolPriceQuote(data);
        setSolPriceError(null);
      } else {
        const err = await res.json().catch(() => ({}));
        setSolPriceError(err.error || 'Cotação de SOL indisponível');
      }
    } catch {
      setSolPriceError('Falha ao conectar com o oráculo de preços');
    }
  };

  useEffect(() => {
    fetchData();
    fetchSolPrice();
    const interval = setInterval(fetchSolPrice, 30_000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    let active = true;
    const deriveAdminTreasury = async () => {
      const seed = userWallet.email || userWallet.address;
      if (!seed) return;
      try {
        const msgUint8 = new TextEncoder().encode(seed);
        const hashBuffer = await window.crypto.subtle.digest('SHA-256', msgUint8);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
        const keypair = getSolanaKeypair(hashHex);

        const pubKeyStr = keypair.publicKey.toBase58();
        if (active) {
          setAdminSolAddress(pubKeyStr);
          setAdminSecretKeyStr(JSON.stringify(Array.from(keypair.secretKey)));
        }

        const res = await fetch(`/api/rain-gateway?action=get-solana-balance&address=${pubKeyStr}`);
        if (res.ok) {
          const bal = await res.json();
          if (active) {
            setAdminBalances({ sol: bal.sol || 0, usdt: bal.usdt || 0 });
            setAdminBalancesLoaded(true);
          }
        }

        // Fetch TRON treasury and on-chain balances
        const tronRes = await fetch('/api/rain-gateway?action=get-admin-tron-treasury');
        if (tronRes.ok) {
          const tData = await tronRes.json();
          if (active && tData.address) {
            setAdminTronAddress(tData.address);
            setAdminTronPrivateKey(tData.privateKeyHex || '');

            const balTronRes = await fetch(`/api/rain-gateway?action=get-tron-balance&address=${encodeURIComponent(tData.address)}`);
            if (balTronRes.ok) {
              const balT = await balTronRes.json();
              if (active) {
                setAdminTronBalances({ trx: balT.trx || 0, usdt: balT.usdt || 0 });
                setAdminTronLoaded(true);
              }
            }
          }
        }
      } catch (err: any) {
        console.error('Erro ao derivar tesouraria admin:', err.message);
      }
    };
    deriveAdminTreasury();
    return () => { active = false; };
  }, [userWallet.email]);

  // -------------------------------------------------------------------------
  // Actions
  // -------------------------------------------------------------------------
  const handleAdjustBalance = async () => {
    if (!adjustModalUser || !adjustAmount || parseFloat(adjustAmount) <= 0) {
      addToast('error', 'Informe um valor maior que zero.');
      return;
    }
    setAdjusting(true);
    try {
      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'admin-adjust-balance',
          userId: adjustModalUser.id,
          amount: parseFloat(adjustAmount),
          type: adjustType,
          reason: adjustReason || (adjustType === 'credit' ? 'Crédito manual de tesouraria' : 'Débito manual')
        })
      });
      const data = await res.json();
      if (res.ok) {
        addToast('success', data.message || 'Lançamento registrado no livro-razão.');
        setAdjustModalUser(null);
        setAdjustAmount('');
        setAdjustReason('');
        fetchData();
      } else {
        addToast('error', data.details || data.error || 'Falha ao ajustar saldo.');
      }
    } catch (e: any) {
      addToast('error', e.message || 'Erro de rede ao ajustar saldo.');
    } finally {
      setAdjusting(false);
    }
  };

  const handleDeduplicate = async () => {
    if (!window.confirm('Remover lançamentos duplicados (gerados com menos de 15 min de intervalo)? Esta ação é irreversível.')) {
      return;
    }
    setDeduplicating(true);
    try {
      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clear-ledger-duplicates' })
      });
      const data = await res.json();
      if (res.ok) {
        addToast('success', data.message || 'Duplicados removidos.');
        fetchData();
      } else {
        addToast('error', data.error || 'Erro ao remover duplicados.');
      }
    } catch (err: any) {
      addToast('error', 'Erro de conexão: ' + err.message);
    } finally {
      setDeduplicating(false);
    }
  };

  const handleForceSweep = async (userId: string) => {
    setSweepingUsers(prev => ({ ...prev, [userId]: true }));
    try {
      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'check-user-deposits', userId })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (data.amount > 0) {
          addToast('success', `${data.amount.toFixed(2)} USDT movidos para a tesouraria.`);
        } else {
          addToast('info', data.message || 'Nenhum USDT pendente na carteira de depósito.');
        }
        fetchData();
      } else {
        addToast('error', data.error || 'Erro ao reconciliar depósitos.');
      }
    } catch (err: any) {
      addToast('error', 'Erro de rede: ' + err.message);
    } finally {
      setSweepingUsers(prev => ({ ...prev, [userId]: false }));
    }
  };

  const handleAdminForceSweep = async () => {
    if (!sweepSourceWallet.trim()) {
      setSweepResult({ error: 'Informe o endereço de origem.' });
      return;
    }
    setSweepLoading(true);
    setSweepResult(null);
    try {
      const body: Record<string, string> = { action: 'admin-force-sweep', sourceWallet: sweepSourceWallet.trim() };
      if (sweepCreditUser.trim()) body.creditUserId = sweepCreditUser.trim();
      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSweepResult({ success: true, amount: data.amount, txHash: data.txHash });
        addToast('success', `${data.amount?.toFixed(4)} USDT transferidos para a tesouraria.`);
        fetchData();
        setSweepSourceWallet('');
        setSweepCreditUser('');
      } else {
        setSweepResult({ error: data.error || 'Erro desconhecido.', hint: data.hint || data.details, onChainBalance: data.onChainBalance });
        addToast('error', data.error || 'Falha na transferência.');
      }
    } catch (err: any) {
      setSweepResult({ error: 'Erro de rede: ' + err.message });
    } finally {
      setSweepLoading(false);
    }
  };

  const handleCheckSweepBalance = async () => {
    if (!sweepSourceWallet.trim()) return;
    setSweepChecking(true);
    setSweepCheckedBalance(null);
    try {
      const res = await fetch(`/api/rain-gateway?action=get-solana-balance&address=${encodeURIComponent(sweepSourceWallet.trim())}`);
      if (res.ok) {
        const data = await res.json();
        setSweepCheckedBalance({ usdt: data.usdt || 0, address: sweepSourceWallet.trim() });
      } else {
        setSweepCheckedBalance({ usdt: -1, address: sweepSourceWallet.trim() });
      }
    } catch {
      setSweepCheckedBalance({ usdt: -1, address: sweepSourceWallet.trim() });
    } finally {
      setSweepChecking(false);
    }
  };

  // Rain card onboarding
  const executeAction = async () => {
    if (!selectedUser) return;
    setActionLoading(true);

    try {
      if (actionType === 'card') {
        const kyc = selectedUser.kyc_data || {};
        const realFirstName = kyc.firstName || selectedUser.email.split('@')[0];
        const realLastName = kyc.lastName || 'Corporativo';

        let phoneCountry = '55';
        let phoneNum = '11999999999';
        const rawPhone = kyc.phone || '+5511999999999';
        const cleanPhone = rawPhone.replace('+', '');
        if (cleanPhone.startsWith('55')) {
          phoneCountry = '55';
          phoneNum = cleanPhone.substring(2);
        } else if (cleanPhone.length > 10) {
          phoneCountry = cleanPhone.substring(0, 2);
          phoneNum = cleanPhone.substring(2);
        } else {
          phoneNum = cleanPhone;
        }

        const res = await fetch('/api/rain-gateway', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'onboard-user',
            userData: {
              email: selectedUser.email,
              firstName: realFirstName,
              lastName: realLastName,
              phoneCountryCode: phoneCountry,
              phoneNumber: phoneNum,
              solanaAddress: selectedUser.solanaAddress || 'D27jXwYxpxw7vB2K8wZ6B87HhX6CgZdf111111111111'
            }
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erro ao iniciar cadastro no emissor Visa');

        if (data.id) {
          try {
            const approveRes = await fetch('/api/rain-gateway', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'approve-application', userId: data.id })
            });
            if (!approveRes.ok) {
              console.warn('[Admin] Failed to automatically approve Visa application:', await approveRes.text());
            }
          } catch (apprErr) {
            console.error('[Admin] Error calling approve-application:', apprErr);
          }

          try {
            await fetch('/api/rain-gateway', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'link-rain-user', email: selectedUser.email, rainUserId: data.id })
            });
          } catch (linkErr) {
            console.error('[Admin] Error linking Visa User ID:', linkErr);
          }
        }

        addToast('success', `Cliente habilitado para cartão Visa. ID: ${data.id || 'pendente'}`);
      }

      setActionType(null);
      setSelectedUser(null);
      await fetchData();
    } catch (err: any) {
      addToast('error', err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // -------------------------------------------------------------------------
  // Derived data
  // -------------------------------------------------------------------------
  const userById = useMemo(() => {
    const map: Record<string, any> = {};
    for (const u of users) map[u.id] = u;
    return map;
  }, [users]);

  const accountLabel = (accountId: string) => {
    if (accountId === 'treasury') return 'Tesouraria';
    if (accountId === 'processor') return 'Processadora Visa Oficial';
    if (accountId?.startsWith('user_')) {
      const id = accountId.slice(5);
      return userById[id]?.email || `Cliente ${shortAddr(id, 8, 4)}`;
    }
    return accountId;
  };

  const entries: any[] = useMemo(() => {
    const list = [...(ledgerAudit?.journalEntries || [])];
    list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    return list;
  }, [ledgerAudit]);

  const entryAmount = (je: any) =>
    (je.entries || []).reduce((acc: number, l: any) => acc + (l.amount > 0 ? l.amount : 0), 0);

  const entryBalanced = (je: any) =>
    Math.abs((je.entries || []).reduce((acc: number, l: any) => acc + l.amount, 0)) < 0.0001;

  const allBalanced = entries.every(entryBalanced);

  const filteredEntries = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return entries.filter((je) => {
      if (ledgerKind !== 'all' && classifyEntry(je.description) !== ledgerKind) return false;
      if (!q) return true;
      const haystack = [
        je.description,
        je.id,
        je.externalTxId,
        ...(je.entries || []).map((l: any) => `${l.accountId} ${accountLabel(l.accountId)}`)
      ].join(' ').toLowerCase();
      return haystack.includes(q);
    });
  }, [entries, ledgerSearch, ledgerKind, userById]);

  const totalDebits = filteredEntries.reduce((acc, je) => acc + entryAmount(je), 0);

  const filteredUsers = users.filter(u => {
    const q = searchTerm.toLowerCase();
    const cleanQ = q.startsWith('@') ? q.slice(1) : q;
    const matches = 
      u.email.toLowerCase().includes(q) || 
      (u.username || '').toLowerCase().includes(cleanQ) || 
      (u.fullName || '').toLowerCase().includes(q) || 
      (u.rain_user_id || '').toLowerCase().includes(q) || 
      (u.id || '').toLowerCase().includes(q);
    if (!matches) return false;
    if (kycFilter === 'all') return true;
    if (kycFilter === 'OTHER') return u.kyc_status !== 'APPROVED' && u.kyc_status !== 'PENDING';
    return u.kyc_status === kycFilter;
  });

  const kycApproved = users.filter(u => u.kyc_status === 'APPROVED').length;
  const kycPending = users.filter(u => u.kyc_status === 'PENDING').length;
  const withCard = users.filter(u => !!u.rain_user_id).length;
  const clientsAvailable = users.reduce((acc, u) => acc + (u.balance?.available || 0), 0);

  // ── Multi-currency Treasury & Reconciliation Calculations ──
  const liabilities = balances.due; // Passivo total devido aos clientes (sem dupla contagem)
  const totalOnChainUsdt = (adminBalancesLoaded ? adminBalances.usdt : 0) + (adminTronLoaded ? adminTronBalances.usdt : 0);

  // Cotação e valor da posição em SOL
  const hasValidQuote = solPriceQuote !== null && typeof solPriceQuote.price === 'number' && solPriceQuote.price > 0;
  const solHoldings = adminBalancesLoaded ? adminBalances.sol : 0;
  // Reserva técnica de gas operacional (0.02 SOL para transações on-chain)
  const solGasReserve = 0.02;
  const solNetAvailable = Math.max(0, solHoldings - solGasReserve);

  // Valor em USDT do saldo em SOL
  const solValueUsdt = hasValidQuote ? Number((solHoldings * solPriceQuote.price).toFixed(2)) : null;
  const solNetValueUsdt = hasValidQuote ? Number((solNetAvailable * solPriceQuote.price).toFixed(2)) : null;

  // 1. Patrimônio total da tesouraria (USDT): Saldo USDT + (Saldo SOL × Cotação)
  const totalTreasuryEquity = solValueUsdt !== null ? Number((totalOnChainUsdt + solValueUsdt).toFixed(2)) : null;

  // 2. Cobertura patrimonial (%): (Patrimônio total / Saldo devido aos clientes) × 100
  const patrimonialCoverage = (totalTreasuryEquity !== null && liabilities > 0)
    ? (totalTreasuryEquity / liabilities) * 100
    : (liabilities === 0 ? 100 : null);
  const patrimonialTone = patrimonialCoverage === null ? 'muted' : patrimonialCoverage >= 100 ? 'pos' : patrimonialCoverage >= 85 ? 'warn' : 'neg';

  // 3. Diferença patrimonial (USDT): Patrimônio total - Saldo devido aos clientes
  const patrimonialDiff = (totalTreasuryEquity !== null) ? Number((totalTreasuryEquity - liabilities).toFixed(2)) : null;

  // 4. Cobertura líquida em USDT (%): (USDT disponível / Saldo devido aos clientes) × 100
  const liquidCoverage = liabilities > 0 ? (totalOnChainUsdt / liabilities) * 100 : (liabilities === 0 ? 100 : 0);
  const liquidTone = liquidCoverage >= 100 ? 'pos' : liquidCoverage >= 70 ? 'warn' : 'neg';

  // 5. Exposição ao SOL (%): (Valor em SOL / Patrimônio total) × 100
  const solExposure = (totalTreasuryEquity && totalTreasuryEquity > 0 && solValueUsdt !== null)
    ? (solValueUsdt / totalTreasuryEquity) * 100
    : 0;

  // Identificação dos depósitos em SOL convertidos no livro-razão
  const solDeposits = useMemo(() => {
    return entries.filter(je => {
      const ext = je.externalTxId || '';
      return /convertido|sol.*depósito|depósito.*sol/i.test(ext) || /convertido/i.test(je.description);
    }).map(je => {
      const ext = je.externalTxId || '';
      const solMatch = ext.match(/([\d.]+)\s*SOL/i);
      const originalSol = solMatch ? parseFloat(solMatch[1]) : 0;
      const creditedUsdt = entryAmount(je);
      const entryRate = originalSol > 0 ? creditedUsdt / originalSol : 0;
      const currentMarketValue = (hasValidQuote && originalSol > 0) ? Number((originalSol * solPriceQuote.price).toFixed(2)) : null;
      const pnl = currentMarketValue !== null ? Number((currentMarketValue - creditedUsdt).toFixed(2)) : null;
      return {
        ...je,
        originalSol,
        creditedUsdt,
        entryRate,
        currentMarketValue,
        pnl
      };
    });
  }, [entries, solPriceQuote, hasValidQuote]);

  const renderChart = () => {
    const sorted = [...entries].reverse();
    let currentTreasury = 0;
    let currentLiabilities = 0;
    const points: { val: number; liabilities: number; label: string }[] = [{ val: 0, liabilities: 0, label: '' }];

    for (const je of sorted) {
      for (const leg of je.entries || []) {
        if (leg.accountId === 'treasury' && leg.book === 'treasury_cash') currentTreasury += leg.amount;
        else if (leg.accountId?.startsWith('user_') && leg.book === 'due') currentLiabilities -= leg.amount;
      }
      points.push({
        val: currentTreasury,
        liabilities: currentLiabilities,
        label: new Date(je.timestamp).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
      });
    }

    if (points.length < 2) {
      return (
        <div className="adm-empty">
          <Activity size={22} />
          <div>Ainda não há movimentações para exibir.</div>
        </div>
      );
    }

    const width = 720;
    const height = 220;
    const padL = 56;
    const padR = 16;
    const padY = 18;

    const maxVal = Math.max(...points.map(p => Math.max(p.val, p.liabilities)), 10);
    const minVal = Math.min(...points.map(p => Math.min(p.val, p.liabilities)), 0);
    const range = maxVal - minVal || 10;

    const getX = (idx: number) => padL + (idx / (points.length - 1)) * (width - padL - padR);
    const getY = (val: number) => height - padY - ((val - minVal) / range) * (height - 2 * padY);

    const line = (key: 'val' | 'liabilities') =>
      points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(p[key]).toFixed(1)}`).join(' ');
    const area = (key: 'val' | 'liabilities') =>
      `${line(key)} L ${getX(points.length - 1).toFixed(1)} ${getY(minVal)} L ${getX(0).toFixed(1)} ${getY(minVal)} Z`;

    const ticks = [maxVal, minVal + range / 2, minVal];
    const labelEvery = Math.max(1, Math.ceil(points.length / 6));

    return (
      <svg viewBox={`0 0 ${width} ${height + 18}`} width="100%" style={{ display: 'block' }} preserveAspectRatio="none">
        <defs>
          <linearGradient id="admTreasuryFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ff5e00" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#ff5e00" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={padL} x2={width - padR} y1={getY(t)} y2={getY(t)} stroke="rgba(255,255,255,0.06)" strokeDasharray={i === 2 ? '' : '3 4'} />
            <text x={padL - 10} y={getY(t) + 4} fill="#5d636d" fontSize="10" textAnchor="end" fontFamily="JetBrains Mono, monospace">
              {Math.abs(t) >= 1000 ? `${(t / 1000).toFixed(1)}k` : t.toFixed(0)}
            </text>
          </g>
        ))}
        <path d={area('val')} fill="url(#admTreasuryFill)" />
        <path d={line('liabilities')} fill="none" stroke="#38bdf8" strokeWidth={1.75} strokeDasharray="5 4" />
        <path d={line('val')} fill="none" stroke="#ff5e00" strokeWidth={2.25} strokeLinejoin="round" />
        {points.map((p, i) =>
          i > 0 && (i % labelEvery === 0 || i === points.length - 1) ? (
            <text key={i} x={getX(i)} y={height + 12} fill="#5d636d" fontSize="10" textAnchor="middle">{p.label}</text>
          ) : null
        )}
        <circle cx={getX(points.length - 1)} cy={getY(points[points.length - 1].val)} r={4} fill="#ff5e00" stroke="#0d0f12" strokeWidth={2} />
      </svg>
    );
  };

  // -------------------------------------------------------------------------
  // Small render helpers
  // -------------------------------------------------------------------------
  const KycPill = ({ status }: { status: string }) => {
    if (status === 'APPROVED') return <span className="adm-pill bg-pos t-pos"><ShieldCheck size={11} /> Verificado</span>;
    if (status === 'PENDING') return <span className="adm-pill bg-warn t-warn">Em análise</span>;
    if (!status || status === 'NOT_STARTED' || status === 'INIT') return <span className="adm-pill bg-muted t-muted">Não iniciado</span>;
    return <span className="adm-pill bg-neg t-neg">Reprovado</span>;
  };

  const CopyBtn = ({ k, value }: { k: string; value: string }) => (
    <button className="adm-btn adm-icon-btn" title="Copiar" onClick={() => copyText(k, value)} disabled={!value}>
      {copied === k ? <Check size={15} className="t-pos" /> : <Copy size={15} />}
    </button>
  );

  const NavBtn = ({ tab, icon, label, count }: { tab: Tab; icon: React.ReactNode; label: string; count?: number }) => (
    <button className={`adm-nav-btn ${activeTab === tab ? 'active' : ''}`} onClick={() => setActiveTab(tab)} title={label}>
      {icon}
      <span className="lbl">{label}</span>
      {typeof count === 'number' && <span className="adm-nav-count">{count}</span>}
    </button>
  );

  const PAGE_META: Record<Tab, { section: string; title: string }> = {
    overview: { section: 'Operação', title: 'Visão geral' },
    users: { section: 'Operação', title: 'Clientes' },
    ledger: { section: 'Operação', title: 'Livro-razão' },
    treasury: { section: 'Tesouraria', title: 'Tesouraria e liquidez' },
    settings: { section: 'Sistema', title: 'Configurações' }
  };

  const goHome = (e: React.MouseEvent) => {
    e.preventDefault();
    window.history.pushState({}, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  return (
    <div className="adm-root">
      <style>{ADMIN_CSS}</style>

      {/* ============================ SIDEBAR ============================ */}
      <aside className="adm-side">
        <div className="adm-brand">
          <img src="/korepay-logo.png" alt="KorePay" style={{ height: '26px', width: 'auto' }} />
        </div>

        <nav className="adm-nav">
          <div className="adm-nav-label">Operação</div>
          <NavBtn tab="overview" icon={<LayoutDashboard size={17} />} label="Visão geral" />
          <NavBtn tab="users" icon={<Users size={17} />} label="Clientes" count={users.length} />
          <NavBtn tab="ledger" icon={<BookOpen size={17} />} label="Livro-razão" count={entries.length} />
          <div className="adm-nav-label">Tesouraria</div>
          <NavBtn tab="treasury" icon={<Wallet size={17} />} label="Tesouraria e liquidez" />
          <div className="adm-nav-label">Sistema</div>
          <NavBtn tab="settings" icon={<Settings size={17} />} label="Configurações" />
        </nav>

        <div className="adm-side-foot">
          <div className="adm-user">
            <div className="adm-avatar">{(userWallet.email || 'A').charAt(0)}</div>
            <div style={{ minWidth: 0 }}>
              <div className="adm-user-mail">{userWallet.email || 'Administrador'}</div>
              <div className="adm-user-role">Administrador</div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <a href="/" onClick={goHome} className="adm-btn adm-btn-sm" style={{ flex: 1, textDecoration: 'none' }}>
              <ExternalLink size={13} /> <span className="lbl">Ver app</span>
            </a>
            <button className="adm-btn adm-btn-sm adm-btn-danger" onClick={onLogout} title="Sair">
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </aside>

      {/* ============================ MAIN ============================ */}
      <main className="adm-main">
        <header className="adm-top">
          <div>
            <div className="adm-crumb">{PAGE_META[activeTab].section} <ChevronRight size={12} /> {PAGE_META[activeTab].title}</div>
            <h1 className="adm-title">{PAGE_META[activeTab].title}</h1>
          </div>
          <div className="adm-top-actions">
            <div className="adm-sync-meta">
              <span className="adm-dot" style={loading ? { background: 'var(--warn)', boxShadow: '0 0 0 3px rgba(245,158,11,.15)' } : undefined} />
              {loading ? 'Sincronizando…' : lastSync ? `Atualizado às ${lastSync.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Aguardando'}
            </div>
            <button className="adm-btn" onClick={fetchData} disabled={loading}>
              <RefreshCw size={14} className={loading ? 'adm-spin' : ''} /> Atualizar
            </button>
          </div>
        </header>

        <div className="adm-content">
          {/* ====================== OVERVIEW ====================== */}
          {activeTab === 'overview' && (
            <>
              <div className="adm-kpis">
                <div className="adm-card adm-kpi accent">
                  <div className="adm-kpi-top">
                    <span className="adm-kpi-label">Caixa da tesouraria</span>
                    <span className="adm-kpi-icon bg-brand t-brand"><Landmark size={15} /></span>
                  </div>
                  <div className="adm-kpi-value">{fmt(balances.treasuryCash)}<small>USDT</small></div>
                  <div className="adm-kpi-hint">Dinheiro da empresa registrado no livro-razão.</div>
                </div>
                <div className="adm-card adm-kpi">
                  <div className="adm-kpi-top">
                    <span className="adm-kpi-label">Saldo devido aos clientes</span>
                    <span className="adm-kpi-icon bg-info t-info"><Users size={15} /></span>
                  </div>
                  <div className="adm-kpi-value">{fmt(liabilities)}<small>USDT</small></div>
                  <div className="adm-kpi-hint">Passivo: total que os clientes podem gastar ou sacar.</div>
                </div>
                <div className="adm-card adm-kpi">
                  <div className="adm-kpi-top">
                    <span className="adm-kpi-label">Retido em compras no cartão</span>
                    <span className="adm-kpi-icon bg-warn t-warn"><CreditCard size={15} /></span>
                  </div>
                  <div className="adm-kpi-value">{fmt(balances.cardPending)}<small>USDT</small></div>
                  <div className="adm-kpi-hint">Autorizado, aguardando liquidação. Liquidado: {fmt(balances.cardPosted)} USDT.</div>
                </div>
                <div className="adm-card adm-kpi">
                  <div className="adm-kpi-top">
                    <span className="adm-kpi-label">Receita de tarifas</span>
                    <span className="adm-kpi-icon bg-pos t-pos"><Coins size={15} /></span>
                  </div>
                  <div className="adm-kpi-value">{fmt(balances.fees)}<small>USDT</small></div>
                  <div className="adm-kpi-hint">Taxas cobradas em saques e operações.</div>
                </div>
              </div>

              {/* Reconciliation */}
              {/* Multicurrency Reconciliation */}
              <div className="adm-card">
                <div className="adm-card-head" style={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <h3 className="adm-card-title"><Scale size={16} className="t-brand" /> Conciliação Multimoeda: blockchain x livro-razão</h3>
                    <div className="adm-card-sub">
                      Compara os ativos mantidos em custódia na tesouraria (USDT + posição em SOL a mercado) com o saldo total devido aos clientes.
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    {hasValidQuote ? (
                      <span className="adm-pill bg-brand t-brand" title={`Atualizado às ${new Date(solPriceQuote.timestamp).toLocaleTimeString('pt-BR')} via ${solPriceQuote.source}`}>
                        <Activity size={11} /> SOL: ${fmt(solPriceQuote.price, 2)} ({solPriceQuote.source.toUpperCase()})
                      </span>
                    ) : (
                      <span className="adm-pill bg-warn t-warn" title={solPriceError || 'Cotação indisponível'}>
                        <TriangleAlert size={11} /> Cotação SOL pendente
                      </span>
                    )}
                    <span className={`adm-pill bg-${patrimonialTone} t-${patrimonialTone}`}>
                      {patrimonialCoverage !== null
                        ? (patrimonialCoverage >= 100 ? 'Totalmente coberto' : patrimonialCoverage >= 85 ? 'Cobertura parcial' : 'Cobertura insuficiente')
                        : 'Aguardando cotação'}
                    </span>
                  </div>
                </div>

                {/* Grid 1: 4 Indicadores Principais de Balanço */}
                <div className="adm-recon">
                  <div className="adm-recon-cell">
                    <div className="adm-recon-label"><Coins size={13} className="t-brand" /> Patrimônio total</div>
                    <div className="adm-recon-val">
                      {totalTreasuryEquity !== null ? fmt(totalTreasuryEquity) : '—'} <span className="t-muted" style={{ fontSize: 12 }}>USDT</span>
                    </div>
                    <div className="adm-recon-note">
                      Soma dos ativos on-chain: USDT disponível + posição em SOL convertida a mercado.
                    </div>
                  </div>

                  <div className="adm-recon-cell">
                    <div className="adm-recon-label"><Users size={13} className="t-info" /> Passivo dos clientes</div>
                    <div className="adm-recon-val">
                      {fmt(liabilities)} <span className="t-muted" style={{ fontSize: 12 }}>USDT</span>
                    </div>
                    <div className="adm-recon-note">
                      Total devido aos usuários no livro-razão (saldos disponíveis, sem dupla contagem).
                    </div>
                  </div>

                  <div className="adm-recon-cell">
                    <div className="adm-recon-label"><ShieldCheck size={13} className={`t-${patrimonialTone}`} /> Cobertura patrimonial</div>
                    <div className={`adm-recon-val t-${patrimonialTone}`}>
                      {patrimonialCoverage !== null ? `${fmt(patrimonialCoverage, 1)}%` : '—'}
                    </div>
                    <div className="adm-bar">
                      <span style={{ width: `${Math.min(100, patrimonialCoverage || 0)}%`, background: `var(--${patrimonialTone})` }} />
                    </div>
                    <div className="adm-recon-note">
                      Diferença: <strong className={patrimonialDiff !== null && patrimonialDiff >= 0 ? 't-pos' : 't-warn'}>
                        {patrimonialDiff !== null ? `${patrimonialDiff >= 0 ? '+' : ''}${fmt(patrimonialDiff)} USDT` : '—'}
                      </strong>
                    </div>
                  </div>

                  <div className="adm-recon-cell">
                    <div className="adm-recon-label"><Wallet size={13} className={`t-${liquidTone}`} /> Cobertura líquida (USDT)</div>
                    <div className={`adm-recon-val t-${liquidTone}`}>
                      {fmt(liquidCoverage, 1)}%
                    </div>
                    <div className="adm-bar">
                      <span style={{ width: `${Math.min(100, liquidCoverage)}%`, background: `var(--${liquidTone})` }} />
                    </div>
                    <div className="adm-recon-note">
                      Percentual coberto exclusivamente por USDT livre sem depender da oscilação do SOL.
                    </div>
                  </div>
                </div>

                {/* Grid 2: Sub-discriminação dos Ativos e Risco */}
                <div className="adm-recon-sub">
                  <div className="adm-recon-cell">
                    <div className="adm-recon-label"><Wallet size={13} /> Saldo em USDT</div>
                    <div className="adm-recon-val" style={{ fontSize: 16 }}>
                      {fmt(totalOnChainUsdt)} <span className="t-muted" style={{ fontSize: 12 }}>USDT</span>
                    </div>
                    <div className="adm-recon-note">
                      Solana: <strong>{fmt(adminBalances.usdt)} USDT</strong> · TRON: <strong>{fmt(adminTronBalances.usdt)} USDT</strong>
                    </div>
                  </div>

                  <div className="adm-recon-cell">
                    <div className="adm-recon-label"><Coins size={13} /> Saldo em SOL</div>
                    <div className="adm-recon-val" style={{ fontSize: 16 }}>
                      {fmt(adminBalances.sol, 4)} SOL <span className="t-muted" style={{ fontSize: 12 }}>({solValueUsdt !== null ? `≈ $${fmt(solValueUsdt)} USDT` : '—'})</span>
                    </div>
                    <div className="adm-recon-note">
                      Livre: <strong>{fmt(solNetAvailable, 4)} SOL</strong> (reserva operacional de gas: {solGasReserve} SOL).
                    </div>
                  </div>

                  <div className="adm-recon-cell">
                    <div className="adm-recon-label"><Activity size={13} /> Exposição ao SOL</div>
                    <div className="adm-recon-val" style={{ fontSize: 16 }}>
                      {fmt(solExposure, 1)}% <span className="t-muted" style={{ fontSize: 12 }}>do patrimônio</span>
                    </div>
                    <div className="adm-recon-note">
                      {solPriceQuote ? `Cotação atual: $${fmt(solPriceQuote.price, 2)} (${solPriceQuote.source.toUpperCase()})` : 'Aguardando cotação'}
                    </div>
                  </div>
                </div>

                {/* Histórico e Auditoria de Depósitos em SOL Convertidos */}
                {solDeposits.length > 0 && (
                  <div style={{ borderTop: '1px solid var(--line)', padding: '14px 20px', background: 'rgba(255,255,255,.01)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                      <div style={{ fontWeight: 700, fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <BookOpen size={13} className="t-brand" /> Depósitos recebidos em SOL e convertidos no livro-razão ({solDeposits.length})
                      </div>
                      <span className="t-muted" style={{ fontSize: 11 }}>Valores creditados aos clientes são imutáveis; valor patrimonial atualizado a mercado.</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {solDeposits.map((dep) => (
                        <div key={dep.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#0a0c0f', padding: '10px 14px', borderRadius: 8, border: '1px solid var(--line)', fontSize: 12 }}>
                          <div>
                            <div style={{ fontWeight: 600 }}>
                              {fmt(dep.originalSol, 4)} SOL depositados <span className="t-muted">→ Creditado {fmt(dep.creditedUsdt)} USDT</span>
                            </div>
                            <div className="adm-list-sub" style={{ marginTop: 2 }}>
                              Taxa de entrada: <strong>${fmt(dep.entryRate, 2)}/SOL</strong> · Data: {fmtDateTime(dep.timestamp)}
                            </div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div className="adm-mono" style={{ fontWeight: 700 }}>
                              {dep.currentMarketValue !== null ? `Valor a mercado: $${fmt(dep.currentMarketValue)} USDT` : '—'}
                            </div>
                            {dep.pnl !== null && (
                              <div className={`adm-list-sub ${dep.pnl >= 0 ? 't-pos' : 't-warn'}`} style={{ fontWeight: 600 }}>
                                Variação Mark-to-Market: {dep.pnl >= 0 ? '+' : ''}${fmt(dep.pnl)} USDT
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="adm-grid-2">
                {/* Chart */}
                <div className="adm-card">
                  <div className="adm-card-head">
                    <div>
                      <h3 className="adm-card-title">Evolução do caixa</h3>
                      <div className="adm-card-sub">Caixa da tesouraria comparado ao saldo devido aos clientes, lançamento a lançamento.</div>
                    </div>
                    <div style={{ display: 'flex', gap: 14, fontSize: 11.5, color: 'var(--muted)', flexShrink: 0 }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 14, height: 2, background: '#ff5e00' }} /> Tesouraria</span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 14, height: 0, borderTop: '2px dashed #38bdf8' }} /> Clientes</span>
                    </div>
                  </div>
                  <div className="adm-card-body">{renderChart()}</div>
                </div>

                {/* Recent activity */}
                <div className="adm-card" style={{ display: 'flex', flexDirection: 'column' }}>
                  <div className="adm-card-head">
                    <div>
                      <h3 className="adm-card-title">Movimentações recentes</h3>
                      <div className="adm-card-sub">Últimos lançamentos no livro-razão.</div>
                    </div>
                    <button className="adm-btn adm-btn-sm adm-btn-ghost" onClick={() => setActiveTab('ledger')}>Ver tudo <ChevronRight size={13} /></button>
                  </div>
                  <div style={{ flex: 1 }}>
                    {entries.length === 0 ? (
                      <div className="adm-empty"><BookOpen size={22} /><div>Nenhum lançamento ainda.</div></div>
                    ) : entries.slice(0, 6).map((je) => {
                      const kind = classifyEntry(je.description);
                      const meta = KIND_META[kind];
                      const inbound = kind === 'deposit' || (kind === 'adjust' && /crédit|credit|depósito/i.test(je.description));
                      return (
                        <div key={je.id} className="adm-list-row">
                          <div className={`adm-list-icon bg-${meta.tone} t-${meta.tone}`}>
                            {inbound ? <ArrowDownLeft size={15} /> : kind === 'card' ? <CreditCard size={15} /> : <ArrowUpRight size={15} />}
                          </div>
                          <div className="adm-list-main">
                            <div className="adm-list-title">{meta.label}</div>
                            <div className="adm-list-sub">{fmtDateTime(je.timestamp)}</div>
                          </div>
                          <div className="adm-mono" style={{ fontWeight: 700, fontSize: 12.5 }}>{fmt(entryAmount(je))}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="adm-grid-2-even">
                {/* Clients summary */}
                <div className="adm-card">
                  <div className="adm-card-head">
                    <div>
                      <h3 className="adm-card-title">Base de clientes</h3>
                      <div className="adm-card-sub">Situação cadastral e de cartões.</div>
                    </div>
                    <button className="adm-btn adm-btn-sm adm-btn-ghost" onClick={() => setActiveTab('users')}>Gerenciar <ChevronRight size={13} /></button>
                  </div>
                  <div className="adm-card-body" style={{ paddingTop: 8, paddingBottom: 8 }}>
                    <div className="adm-kv"><span>Clientes cadastrados</span><strong className="adm-mono">{users.length}</strong></div>
                    <div className="adm-kv"><span>Identidade verificada (KYC)</span><strong className="adm-mono t-pos">{kycApproved}</strong></div>
                    <div className="adm-kv"><span>Verificação em análise</span><strong className="adm-mono t-warn">{kycPending}</strong></div>
                    <div className="adm-kv"><span>Com cartão Visa habilitado</span><strong className="adm-mono">{withCard}</strong></div>
                  </div>
                </div>

                {/* Integrations */}
                <div className="adm-card">
                  <div className="adm-card-head">
                    <div>
                      <h3 className="adm-card-title">Integrações</h3>
                      <div className="adm-card-sub">Serviços que movimentam dinheiro e cadastros.</div>
                    </div>
                  </div>
                  <div>
                    <div className="adm-status-row">
                      <div>
                        <div style={{ fontWeight: 700 }}>Emissor Visa · Cartões Corporativos</div>
                        <div className="adm-list-sub">Autoriza compras em tempo real conforme o saldo do cliente</div>
                      </div>
                      <span className="adm-pill bg-pos t-pos">Conectado</span>
                    </div>
                    <div className="adm-status-row">
                      <div>
                        <div style={{ fontWeight: 700 }}>Validação de Identidade · KYC Oficial</div>
                        <div className="adm-list-sub">Resultado da verificação chega automaticamente</div>
                      </div>
                      <span className="adm-pill bg-pos t-pos">Conectado</span>
                    </div>
                    <div className="adm-status-row">
                      <div>
                        <div style={{ fontWeight: 700 }}>Solana · Combustível da tesouraria</div>
                        <div className="adm-list-sub">SOL necessário para pagar as taxas de rede</div>
                      </div>
                      {!adminBalancesLoaded ? (
                        <span className="adm-pill bg-muted t-muted">Verificando</span>
                      ) : adminBalances.sol < 0.015 ? (
                        <span className="adm-pill bg-neg t-neg">Baixo · {fmt(adminBalances.sol, 4)} SOL</span>
                      ) : (
                        <span className="adm-pill bg-pos t-pos">{fmt(adminBalances.sol, 4)} SOL</span>
                      )}
                    </div>
                    <div className="adm-status-row">
                      <div>
                        <div style={{ fontWeight: 700 }}>TRON · Combustível da tesouraria</div>
                        <div className="adm-list-sub">TRX necessário para pagar taxas e energia TRC-20</div>
                      </div>
                      {!adminTronLoaded ? (
                        <span className="adm-pill bg-muted t-muted">Verificando</span>
                      ) : adminTronBalances.trx < 15 ? (
                        <span className="adm-pill bg-neg t-neg">Baixo · {fmt(adminTronBalances.trx, 2)} TRX</span>
                      ) : (
                        <span className="adm-pill bg-pos t-pos">{fmt(adminTronBalances.trx, 2)} TRX</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ====================== USERS ====================== */}
          {activeTab === 'users' && (
            <>
              <div className="adm-kpis">
                <div className="adm-card adm-kpi">
                  <div className="adm-kpi-label">Clientes</div>
                  <div className="adm-kpi-value" style={{ marginTop: 10 }}>{users.length}</div>
                </div>
                <div className="adm-card adm-kpi">
                  <div className="adm-kpi-label">Verificados</div>
                  <div className="adm-kpi-value t-pos" style={{ marginTop: 10 }}>{kycApproved}</div>
                </div>
                <div className="adm-card adm-kpi">
                  <div className="adm-kpi-label">Com cartão</div>
                  <div className="adm-kpi-value" style={{ marginTop: 10 }}>{withCard}</div>
                </div>
                <div className="adm-card adm-kpi">
                  <div className="adm-kpi-label">Saldo disponível total</div>
                  <div className="adm-kpi-value" style={{ marginTop: 10 }}>{fmt(clientsAvailable)}<small>USDT</small></div>
                </div>
              </div>

              <div className="adm-card">
                <div className="adm-card-head" style={{ alignItems: 'center' }}>
                  <div className="adm-toolbar" style={{ flex: 1 }}>
                    <div className="adm-input-wrap" style={{ maxWidth: 380 }}>
                      <Search size={15} />
                      <input className="adm-input with-icon" placeholder="Buscar por @usuário, e-mail ou ID" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
                    </div>
                    <div className="adm-seg">
                      {([['all', 'Todos'], ['APPROVED', 'Verificados'], ['PENDING', 'Em análise'], ['OTHER', 'Outros']] as const).map(([k, l]) => (
                        <button key={k} className={kycFilter === k ? 'on' : ''} onClick={() => setKycFilter(k)}>{l}</button>
                      ))}
                    </div>
                  </div>
                  <span className="t-muted" style={{ fontSize: 12 }}>{filteredUsers.length} de {users.length}</span>
                </div>

                <div className="adm-table-wrap">
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th>Cliente</th>
                        <th>Identidade</th>
                        <th>Cartão Visa</th>
                        <th className="adm-right">Disponível</th>
                        <th className="adm-right">Retido</th>
                        <th className="adm-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.length === 0 ? (
                        <tr><td colSpan={6}><div className="adm-empty"><Users size={22} /><div>Nenhum cliente encontrado.</div></div></td></tr>
                      ) : filteredUsers.map((user) => (
                        <tr key={user.id}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <div className="adm-avatar">
                                {(user.username || user.email || 'U').charAt(0).toUpperCase()}
                              </div>
                              <div style={{ minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                  {user.username ? (
                                    <span style={{ fontWeight: 800, color: '#ff884d', fontFamily: 'var(--font-mono)', fontSize: 13 }}>
                                      @{user.username}
                                    </span>
                                  ) : (
                                    <span style={{ fontWeight: 700 }}>{user.email}</span>
                                  )}
                                  {user.fullName && (
                                    <span className="t-muted" style={{ fontSize: 11 }}>
                                      ({user.fullName})
                                    </span>
                                  )}
                                </div>
                                <div className="adm-mono t-muted" style={{ fontSize: 10.5, marginTop: 2 }} title={user.id}>
                                  {user.email && user.username ? `${user.email} · ` : ''}{shortAddr(user.id, 10, 4)}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td><KycPill status={user.kyc_status} /></td>
                          <td>
                            {user.rain_user_id ? (
                              <span className="adm-pill bg-info t-info" title={user.rain_user_id}><CreditCard size={11} /> Habilitado</span>
                            ) : (
                              <span className="adm-pill bg-muted t-muted">Sem cartão</span>
                            )}
                          </td>
                          <td className="adm-right">
                            <span className={`adm-mono ${user.balance.available < 0 ? 't-neg' : ''}`} style={{ fontWeight: 700 }}>{fmt(user.balance.available)}</span>
                            <span className="t-muted" style={{ fontSize: 11, marginLeft: 4 }}>USDT</span>
                          </td>
                          <td className="adm-right adm-mono t-muted">{fmt(user.balance.card_pending)}</td>
                          <td className="adm-right">
                            <div style={{ display: 'inline-flex', gap: 6 }}>
                              <button className="adm-btn adm-btn-sm" onClick={() => { setAdjustModalUser(user); setAdjustAmount(''); setAdjustType('credit'); setAdjustReason(''); }}>
                                <Scale size={13} /> Ajustar saldo
                              </button>
                              <button className="adm-btn adm-btn-sm adm-btn-ghost" onClick={() => handleForceSweep(user.id)} disabled={sweepingUsers[user.id]} title="Procura USDT parado na carteira de depósito do cliente e credita">
                                <RefreshCw size={13} className={sweepingUsers[user.id] ? 'adm-spin' : ''} /> Conciliar
                              </button>
                              {!user.rain_user_id && (
                                <button className="adm-btn adm-btn-sm adm-btn-ghost" onClick={() => { setSelectedUser(user); setActionType('card'); }} title="Habilitar emissão de cartão Visa para o cliente">
                                  <CreditCard size={13} /> Habilitar cartão
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* ====================== LEDGER ====================== */}
          {activeTab === 'ledger' && (
            <>
              <div className="adm-card">
                <div className="adm-card-head">
                  <div>
                    <h3 className="adm-card-title"><BookOpen size={16} className="t-brand" /> Como ler o livro-razão</h3>
                    <div className="adm-card-sub">Toda movimentação de dinheiro gera um lançamento com pelo menos duas pernas: uma de débito e outra de crédito.</div>
                  </div>
                  <span className={`adm-pill ${allBalanced ? 'bg-pos t-pos' : 'bg-neg t-neg'}`}>
                    {allBalanced ? <><Check size={11} /> Todos os lançamentos fecham em zero</> : <><TriangleAlert size={11} /> Há lançamentos desbalanceados</>}
                  </span>
                </div>
                <div className="adm-explain">
                  <div>
                    <h5><span className="adm-pill bg-info t-info" style={{ padding: '1px 7px' }}>D</span> Débito</h5>
                    <p>Em contas de <b style={{ color: '#fff' }}>caixa</b> (tesouraria, colateral), aumenta o saldo. Em contas de <b style={{ color: '#fff' }}>cliente</b>, reduz o que devemos a ele (saque, compra, tarifa).</p>
                  </div>
                  <div>
                    <h5><span className="adm-pill bg-pos t-pos" style={{ padding: '1px 7px' }}>C</span> Crédito</h5>
                    <p>Em contas de <b style={{ color: '#fff' }}>cliente</b>, aumenta o saldo disponível (depósito). Em contas de <b style={{ color: '#fff' }}>caixa</b>, representa dinheiro saindo da empresa.</p>
                  </div>
                  <div>
                    <h5><Scale size={14} className="t-brand" /> Regra da soma zero</h5>
                    <p>Débitos e créditos de um lançamento sempre se anulam. Se não fecharem, o banco de dados rejeita a gravação. Isso impede criar ou sumir com dinheiro.</p>
                  </div>
                </div>
              </div>

              <div className="adm-card">
                <div className="adm-card-head" style={{ alignItems: 'center' }}>
                  <div className="adm-toolbar" style={{ flex: 1 }}>
                    <div className="adm-input-wrap" style={{ maxWidth: 340 }}>
                      <Search size={15} />
                      <input className="adm-input with-icon" placeholder="Buscar descrição, cliente, ID ou hash" value={ledgerSearch} onChange={(e) => setLedgerSearch(e.target.value)} />
                    </div>
                    <div className="adm-seg">
                      {([['all', 'Todos'], ['deposit', 'Depósitos'], ['withdraw', 'Saques'], ['card', 'Cartão'], ['fee', 'Tarifas'], ['adjust', 'Ajustes']] as const).map(([k, l]) => (
                        <button key={k} className={ledgerKind === k ? 'on' : ''} onClick={() => setLedgerKind(k)}>{l}</button>
                      ))}
                    </div>
                  </div>
                  <button className="adm-btn adm-btn-sm adm-btn-danger" onClick={handleDeduplicate} disabled={deduplicating || loading} title="Remove lançamentos repetidos gerados em menos de 15 minutos">
                    <Trash2 size={13} className={deduplicating ? 'adm-spin' : ''} /> {deduplicating ? 'Removendo…' : 'Remover duplicados'}
                  </button>
                </div>

                <div className="adm-je-head" style={{ cursor: 'default', background: '#0b0d10', borderBottom: '1px solid var(--line)', paddingTop: 10, paddingBottom: 10 }}>
                  <span />
                  <span className="t-muted" style={{ fontSize: 11, fontWeight: 700 }}>Tipo</span>
                  <span className="t-muted" style={{ fontSize: 11, fontWeight: 700 }}>Descrição</span>
                  <span className="t-muted adm-right" style={{ fontSize: 11, fontWeight: 700 }}>Valor (USDT)</span>
                  <span className="t-muted adm-right" style={{ fontSize: 11, fontWeight: 700 }}>Data</span>
                </div>

                {filteredEntries.length === 0 ? (
                  <div className="adm-empty"><BookOpen size={22} /><div>Nenhum lançamento corresponde ao filtro.</div></div>
                ) : filteredEntries.slice(0, ledgerLimit).map((je) => {
                  const kind = classifyEntry(je.description);
                  const meta = KIND_META[kind];
                  const open = !!expandedEntries[je.id];
                  const legs = je.entries || [];
                  const debitSum = legs.reduce((a: number, l: any) => a + (l.amount > 0 ? l.amount : 0), 0);
                  const creditSum = legs.reduce((a: number, l: any) => a + (l.amount < 0 ? -l.amount : 0), 0);
                  const balanced = entryBalanced(je);
                  return (
                    <div key={je.id} className="adm-je">
                      <div className="adm-je-head" onClick={() => setExpandedEntries((p) => ({ ...p, [je.id]: !p[je.id] }))}>
                        {open ? <ChevronDown size={15} className="t-muted" /> : <ChevronRight size={15} className="t-muted" />}
                        <span><span className={`adm-pill bg-${meta.tone} t-${meta.tone}`}>{meta.label}</span></span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{je.description}</div>
                          <div className="adm-mono t-muted" style={{ fontSize: 10.5, marginTop: 2 }}>
                            {je.id}{je.externalTxId ? ` · ref ${shortAddr(je.externalTxId, 8, 6)}` : ''}
                          </div>
                        </div>
                        <span className="adm-mono adm-right" style={{ fontWeight: 700 }}>{fmt(entryAmount(je))}</span>
                        <span className="t-muted adm-right" style={{ fontSize: 12 }}>{fmtDateTime(je.timestamp)}</span>
                      </div>
                      {open && (
                        <div className="adm-je-body">
                          <table className="adm-legs">
                            <thead>
                              <tr>
                                <th>Conta</th>
                                <th>Livro</th>
                                <th className="adm-right">Débito</th>
                                <th className="adm-right">Crédito</th>
                              </tr>
                            </thead>
                            <tbody>
                              {legs.map((leg: any, idx: number) => (
                                <tr key={idx}>
                                  <td>
                                    <div style={{ fontWeight: 600 }}>{accountLabel(leg.accountId)}</div>
                                    <div className="adm-mono t-muted" style={{ fontSize: 10 }}>{leg.accountId}</div>
                                  </td>
                                  <td className="t-muted">{BOOK_LABELS[leg.book] || leg.book}</td>
                                  <td className="adm-right adm-mono t-info">{leg.amount > 0 ? fmt(leg.amount) : ''}</td>
                                  <td className="adm-right adm-mono t-pos">{leg.amount < 0 ? fmt(-leg.amount) : ''}</td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot>
                              <tr>
                                <td colSpan={2}>
                                  {balanced
                                    ? <span className="t-pos" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Check size={13} /> Balanceado</span>
                                    : <span className="t-neg" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><TriangleAlert size={13} /> Desbalanceado</span>}
                                </td>
                                <td className="adm-right adm-mono t-info">{fmt(debitSum)}</td>
                                <td className="adm-right adm-mono t-pos">{fmt(creditSum)}</td>
                              </tr>
                            </tfoot>
                          </table>
                          {je.externalTxId && /^[1-9A-HJ-NP-Za-km-z]{60,}$/.test(je.externalTxId) && (
                            <a href={`https://solscan.io/tx/${je.externalTxId}`} target="_blank" rel="noopener noreferrer" className="adm-btn adm-btn-sm adm-btn-ghost" style={{ marginTop: 10, textDecoration: 'none' }}>
                              <ExternalLink size={12} /> Ver transação no Solscan
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 20px', borderTop: '1px solid var(--line)', background: '#0b0d10', borderRadius: '0 0 14px 14px' }}>
                  <span className="t-muted" style={{ fontSize: 12 }}>
                    {Math.min(ledgerLimit, filteredEntries.length)} de {filteredEntries.length} lançamentos · Volume filtrado <b className="adm-mono" style={{ color: '#fff' }}>{fmt(totalDebits)} USDT</b>
                  </span>
                  {filteredEntries.length > ledgerLimit && (
                    <button className="adm-btn adm-btn-sm" onClick={() => setLedgerLimit((l) => l + 30)}>Carregar mais</button>
                  )}
                </div>
              </div>
            </>
          )}

          {/* ====================== TREASURY ====================== */}
          {activeTab === 'treasury' && (
            <>
              <div className="adm-grid-2">
                {/* Treasury wallet */}
                <div className="adm-card">
                  <div className="adm-card-head">
                    <div>
                      <h3 className="adm-card-title"><Wallet size={16} className="t-brand" /> Carteira da tesouraria (Solana)</h3>
                      <div className="adm-card-sub">Recebe os depósitos dos clientes e paga os saques. É gerada a partir do e-mail {userWallet.email || 'do administrador'}.</div>
                    </div>
                  </div>
                  <div className="adm-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                    <div className="adm-grid-2-even" style={{ gap: 12 }}>
                      <div style={{ background: '#0a0c0f', border: '1px solid var(--line)', borderRadius: 12, padding: 16 }}>
                        <div className="adm-kpi-label">USDT na blockchain</div>
                        <div className="adm-kpi-value" style={{ marginTop: 8 }}>{adminBalancesLoaded ? fmt(adminBalances.usdt) : '—'}<small>USDT</small></div>
                      </div>
                      <div style={{ background: '#0a0c0f', border: '1px solid var(--line)', borderRadius: 12, padding: 16 }}>
                        <div className="adm-kpi-label">SOL para taxas de rede</div>
                        <div className={`adm-kpi-value ${adminBalancesLoaded && adminBalances.sol < 0.015 ? 't-neg' : ''}`} style={{ marginTop: 8 }}>{adminBalancesLoaded ? fmt(adminBalances.sol, 4) : '—'}<small>SOL</small></div>
                      </div>
                    </div>

                    {adminBalancesLoaded && adminBalances.sol < 0.015 && (
                      <div className="adm-callout neg"><TriangleAlert size={15} /> Saldo de SOL baixo. Envie pelo menos 0,02 SOL para este endereço, senão depósitos e saques param de ser processados.</div>
                    )}

                    <div>
                      <label className="adm-label">Endereço público</label>
                      <div className="adm-field-row">
                        <input className="adm-input mono" readOnly value={adminSolAddress} />
                        <CopyBtn k="treasury-addr" value={adminSolAddress} />
                        <a className="adm-btn adm-icon-btn" href={`https://solscan.io/account/${adminSolAddress}`} target="_blank" rel="noopener noreferrer" title="Abrir no Solscan"><ExternalLink size={15} /></a>
                      </div>
                    </div>

                    <div>
                      <label className="adm-label">Chave privada</label>
                      <div className="adm-field-row">
                        <input className="adm-input mono" type={showSecretKey ? 'text' : 'password'} readOnly value={adminSecretKeyStr} />
                        <button className="adm-btn adm-icon-btn" onClick={() => setShowSecretKey(!showSecretKey)} title={showSecretKey ? 'Ocultar' : 'Mostrar'}>
                          {showSecretKey ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                        <CopyBtn k="treasury-key" value={adminSecretKeyStr} />
                      </div>
                      <div className="adm-help">Nunca compartilhe. Use apenas para configurar a variável ADMIN_PRIVATE_KEY_SOLANA na Vercel.</div>
                    </div>
                  </div>
                </div>

                {/* TRON Treasury */}
                <div className="adm-card">
                  <div className="adm-card-head">
                    <div>
                      <h3 className="adm-card-title"><Wallet size={16} className="t-brand" /> Carteira da tesouraria (TRON)</h3>
                      <div className="adm-card-sub">Recebe depósitos TRC-20 e liquida saques na rede TRON. Custódia direta da empresa.</div>
                    </div>
                  </div>
                  <div className="adm-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                    <div className="adm-grid-2-even" style={{ gap: 12 }}>
                      <div style={{ background: '#0a0c0f', border: '1px solid var(--line)', borderRadius: 12, padding: 16 }}>
                        <div className="adm-kpi-label">USDT (TRC-20) na blockchain</div>
                        <div className="adm-kpi-value" style={{ marginTop: 8 }}>{adminTronLoaded ? fmt(adminTronBalances.usdt) : '—'}<small>USDT</small></div>
                      </div>
                      <div style={{ background: '#0a0c0f', border: '1px solid var(--line)', borderRadius: 12, padding: 16 }}>
                        <div className="adm-kpi-label">TRX para taxas de rede</div>
                        <div className={`adm-kpi-value ${adminTronLoaded && adminTronBalances.trx < 15 ? 't-neg' : ''}`} style={{ marginTop: 8 }}>{adminTronLoaded ? fmt(adminTronBalances.trx, 2) : '—'}<small>TRX</small></div>
                      </div>
                    </div>

                    {adminTronLoaded && adminTronBalances.trx < 15 && (
                      <div className="adm-callout neg"><TriangleAlert size={15} /> Saldo de TRX baixo. Envie pelo menos 30 TRX para este endereço para custear a energia/banda de transferências TRC-20.</div>
                    )}

                    <div>
                      <label className="adm-label">Endereço público (TRC-20 / TRX)</label>
                      <div className="adm-field-row">
                        <input className="adm-input mono" readOnly value={adminTronAddress} />
                        <CopyBtn k="treasury-tron-addr" value={adminTronAddress} />
                        <a className="adm-btn adm-icon-btn" href={`https://tronscan.org/#/address/${adminTronAddress}`} target="_blank" rel="noopener noreferrer" title="Abrir no TronScan"><ExternalLink size={15} /></a>
                      </div>
                    </div>

                    <div>
                      <label className="adm-label">Chave privada TRON</label>
                      <div className="adm-field-row">
                        <input className="adm-input mono" type={showTronSecretKey ? 'text' : 'password'} readOnly value={adminTronPrivateKey} />
                        <button className="adm-btn adm-icon-btn" onClick={() => setShowTronSecretKey(!showTronSecretKey)} title={showTronSecretKey ? 'Ocultar' : 'Mostrar'}>
                          {showTronSecretKey ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                        <CopyBtn k="treasury-tron-key" value={adminTronPrivateKey} />
                      </div>
                      <div className="adm-help">Nunca compartilhe. Configure como ADMIN_PRIVATE_KEY_TRON na Vercel para assinar saques reais.</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="adm-grid-2">
                {/* Manual sweep */}
                <div className="adm-card">
                  <div className="adm-card-head">
                    <div>
                      <h3 className="adm-card-title"><RefreshCw size={16} className="t-warn" /> Recuperar USDT de uma carteira</h3>
                      <div className="adm-card-sub">Os depósitos são creditados automaticamente. Use isto só quando um valor ficou parado numa carteira de depósito e precisa ser levado à tesouraria.</div>
                    </div>
                  </div>
                  <div className="adm-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div>
                      <label className="adm-label">Carteira de origem (Solana)</label>
                      <div className="adm-field-row">
                        <input
                          className="adm-input mono"
                          placeholder="Endereço Solana"
                          value={sweepSourceWallet}
                          onChange={(e) => { setSweepSourceWallet(e.target.value); setSweepResult(null); setSweepCheckedBalance(null); }}
                        />
                        <button
                          className="adm-btn adm-icon-btn"
                          title="Colar"
                          onClick={async () => {
                            try {
                              const text = await navigator.clipboard.readText();
                              setSweepSourceWallet(text.trim());
                              setSweepResult(null);
                              setSweepCheckedBalance(null);
                            } catch { /* clipboard blocked */ }
                          }}
                        >
                          <Clipboard size={15} />
                        </button>
                        <button className="adm-btn" onClick={handleCheckSweepBalance} disabled={sweepChecking || !sweepSourceWallet.trim()}>
                          {sweepChecking ? <RefreshCw size={14} className="adm-spin" /> : <Search size={14} />} Consultar saldo
                        </button>
                      </div>
                      {sweepCheckedBalance && (
                        <div style={{ marginTop: 10 }}>
                          {sweepCheckedBalance.usdt < 0 ? (
                            <div className="adm-callout neg"><TriangleAlert size={15} /> Não foi possível consultar este endereço.</div>
                          ) : sweepCheckedBalance.usdt === 0 ? (
                            <div className="adm-callout warn"><Info size={15} /> Este endereço não tem USDT.</div>
                          ) : (
                            <div className="adm-callout pos"><Check size={15} /> {fmt(sweepCheckedBalance.usdt, 4)} USDT disponível para recuperar.</div>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="adm-label">Creditar para o cliente (opcional)</label>
                      <input className="adm-input mono" placeholder="E-mail ou ID do cliente" value={sweepCreditUser} onChange={(e) => setSweepCreditUser(e.target.value)} />
                      <div className="adm-help">Se informado, o valor recuperado entra no saldo deste cliente no livro-razão.</div>
                    </div>

                    {sweepResult && (sweepResult.success ? (
                      <div className="adm-callout pos">
                        <Check size={15} />
                        <div>
                          {fmt(sweepResult.amount || 0, 4)} USDT transferidos para a tesouraria.{' '}
                          <a href={`https://solscan.io/tx/${sweepResult.txHash}`} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', fontWeight: 700 }}>Ver transação</a>
                        </div>
                      </div>
                    ) : (
                      <div className="adm-callout neg">
                        <TriangleAlert size={15} />
                        <div>
                          <div style={{ fontWeight: 700 }}>{sweepResult.error}</div>
                          {typeof sweepResult.onChainBalance === 'number' && <div>Saldo encontrado: {fmt(sweepResult.onChainBalance, 6)} USDT</div>}
                          {sweepResult.hint && <div style={{ opacity: 0.85 }}>{sweepResult.hint}</div>}
                        </div>
                      </div>
                    ))}

                    <button className="adm-btn adm-btn-primary adm-btn-lg" onClick={handleAdminForceSweep} disabled={sweepLoading || !sweepSourceWallet.trim()}>
                      {sweepLoading ? <><RefreshCw size={15} className="adm-spin" /> Transferindo…</> : <>Transferir para a tesouraria</>}
                    </button>
                  </div>
                </div>

                {/* Rain admin wallet */}
                <div className="adm-card">
                  <div className="adm-card-head">
                    <div>
                      <h3 className="adm-card-title"><ShieldCheck size={16} className="t-info" /> Carteira administradora Visa</h3>
                      <div className="adm-card-sub">Carteira EVM (Base) dona do contrato de colateral Visa.</div>
                    </div>
                  </div>
                  <div className="adm-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div>
                      <label className="adm-label">Endereço EVM</label>
                      <div className="adm-field-row">
                        <input className="adm-input mono" readOnly value={RAIN_EVM_ADMIN} />
                        <CopyBtn k="rain-evm" value={RAIN_EVM_ADMIN} />
                      </div>
                    </div>
                    {onExportWallet ? (
                      <button className="adm-btn" onClick={onExportWallet}>
                        <Eye size={14} /> Exportar chave privada (Privy)
                      </button>
                    ) : (
                      <div className="adm-callout info"><Info size={15} /> Exportação de chave indisponível nesta sessão.</div>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ====================== SETTINGS ====================== */}
          {activeTab === 'settings' && (
            <>
              <div className="adm-card">
                <div className="adm-card-head">
                  <div>
                    <h3 className="adm-card-title">Redes e contratos</h3>
                    <div className="adm-card-sub">Endereços de RPC e contratos USDT usados pelo app. Ficam salvos neste navegador.</div>
                  </div>
                </div>
                <div className="adm-card-body">
                  <div className="adm-grid-2-even" style={{ rowGap: 18 }}>
                    <div>
                      <label className="adm-label">RPC Solana</label>
                      <input className="adm-input mono" value={solanaRpc || ''} onChange={(e) => setSolanaRpc?.(e.target.value)} />
                    </div>
                    <div>
                      <label className="adm-label">Mint USDT (Solana)</label>
                      <input className="adm-input mono" value={solanaUsdtMint || ''} onChange={(e) => setSolanaUsdtMint?.(e.target.value)} />
                    </div>
                    <div>
                      <label className="adm-label">RPC Base Sepolia</label>
                      <input className="adm-input mono" value={baseRpc || ''} onChange={(e) => setBaseRpc?.(e.target.value)} />
                    </div>
                    <div>
                      <label className="adm-label">Contrato USDT (Base Sepolia)</label>
                      <input className="adm-input mono" value={baseUsdtContract || ''} onChange={(e) => setBaseUsdtContract?.(e.target.value)} />
                    </div>
                    <div>
                      <label className="adm-label">RPC TRON</label>
                      <input className="adm-input mono" value={rpcUrl || ''} onChange={(e) => setRpcUrl?.(e.target.value)} />
                    </div>
                    <div>
                      <label className="adm-label">Contrato USDT (TRON)</label>
                      <input className="adm-input mono" value={usdtContract || ''} onChange={(e) => setUsdtContract?.(e.target.value)} />
                    </div>
                  </div>
                </div>
              </div>

              <div className="adm-card">
                <div className="adm-status-row" style={{ padding: '18px 20px' }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>Patrocinar taxas de rede</div>
                    <div className="adm-list-sub">A empresa paga o gás das transferências dos clientes.</div>
                  </div>
                  <button className={`adm-switch ${isGaslessEnabled ? 'on' : ''}`} onClick={() => setIsGaslessEnabled?.(!isGaslessEnabled)} aria-label="Alternar patrocínio de taxas" />
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      {/* ============================ MODAL: RAIN ONBOARDING ============================ */}
      {actionType && selectedUser && (
        <div className="adm-overlay" onClick={() => { if (!actionLoading) { setActionType(null); setSelectedUser(null); } }}>
          <div className="adm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="adm-modal-head">
              <div>
                <h3 className="adm-card-title" style={{ fontSize: 16 }}>Habilitar cartão Visa</h3>
                <div className="adm-card-sub">{selectedUser.email}</div>
              </div>
              <button className="adm-btn adm-icon-btn adm-btn-ghost" onClick={() => { setActionType(null); setSelectedUser(null); }}><X size={16} /></button>
            </div>
            <div className="adm-modal-body">
              <div className="adm-callout info">
                <Info size={15} />
                <div>Os dados verificados do cliente serão vinculados ao emissor Visa para criar o titular do cartão. Depois disso ele já pode emitir o cartão virtual no app.</div>
              </div>
              {selectedUser.kyc_status !== 'APPROVED' && (
                <div className="adm-callout warn"><TriangleAlert size={15} /> Este cliente ainda não concluiu a verificação de identidade.</div>
              )}
            </div>
            <div className="adm-modal-foot">
              <button className="adm-btn" onClick={() => { setActionType(null); setSelectedUser(null); }}>Cancelar</button>
              <button className="adm-btn adm-btn-primary" onClick={executeAction} disabled={actionLoading}>
                {actionLoading ? <RefreshCw size={14} className="adm-spin" /> : <CreditCard size={14} />} Habilitar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================ MODAL: BALANCE ADJUSTMENT ============================ */}
      {adjustModalUser && (
        <div className="adm-overlay" onClick={() => { if (!adjusting) setAdjustModalUser(null); }}>
          <div className="adm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="adm-modal-head">
              <div>
                <h3 className="adm-card-title" style={{ fontSize: 16 }}>Ajustar saldo</h3>
                <div className="adm-card-sub">{adjustModalUser.email}</div>
              </div>
              <button className="adm-btn adm-icon-btn adm-btn-ghost" onClick={() => setAdjustModalUser(null)}><X size={16} /></button>
            </div>
            <div className="adm-modal-body">
              <div className="adm-seg" style={{ width: '100%' }}>
                <button className={adjustType === 'credit' ? 'on' : ''} style={{ flex: 1 }} onClick={() => setAdjustType('credit')}>
                  <span className="t-pos" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Plus size={13} /> Creditar</span>
                </button>
                <button className={adjustType === 'debit' ? 'on' : ''} style={{ flex: 1 }} onClick={() => setAdjustType('debit')}>
                  <span className="t-neg" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Minus size={13} /> Debitar</span>
                </button>
              </div>

              <div>
                <label className="adm-label">Valor (USDT)</label>
                <input className="adm-input mono lg" type="number" min="0" step="0.01" placeholder="0.00" autoFocus value={adjustAmount} onChange={(e) => setAdjustAmount(e.target.value)} />
              </div>

              <div>
                <label className="adm-label">Motivo</label>
                <input className="adm-input" placeholder="Ex.: depósito recebido fora do app, estorno, correção" value={adjustReason} onChange={(e) => setAdjustReason(e.target.value)} />
                <div className="adm-help">Fica registrado no livro-razão para auditoria.</div>
              </div>

              {(() => {
                const current = adjustModalUser.balance?.available || 0;
                const amt = parseFloat(adjustAmount) || 0;
                const next = adjustType === 'credit' ? current + amt : current - amt;
                return (
                  <div style={{ background: '#0a0c0f', border: '1px solid var(--line)', borderRadius: 12, padding: '6px 16px' }}>
                    <div className="adm-kv"><span>Saldo atual</span><span className="adm-mono">{fmt(current)} USDT</span></div>
                    <div className="adm-kv">
                      <span>{adjustType === 'credit' ? 'Crédito' : 'Débito'}</span>
                      <span className={`adm-mono ${adjustType === 'credit' ? 't-pos' : 't-neg'}`}>{adjustType === 'credit' ? '+' : '−'}{fmt(amt)} USDT</span>
                    </div>
                    <div className="adm-kv"><span style={{ color: '#fff', fontWeight: 700 }}>Saldo após ajuste</span><strong className={`adm-mono ${next < 0 ? 't-neg' : ''}`}>{fmt(next)} USDT</strong></div>
                  </div>
                );
              })()}

              <div className="adm-callout info">
                <Scale size={15} />
                <div>
                  Lançamento gerado: {adjustType === 'credit'
                    ? <>débito em <b>Caixa da tesouraria</b> e crédito em <b>Saldo do cliente</b>.</>
                    : <>débito em <b>Saldo do cliente</b> e crédito em <b>Caixa da tesouraria</b>.</>}
                </div>
              </div>
            </div>
            <div className="adm-modal-foot">
              <button className="adm-btn" onClick={() => setAdjustModalUser(null)}>Cancelar</button>
              <button className="adm-btn adm-btn-primary" onClick={handleAdjustBalance} disabled={adjusting || !(parseFloat(adjustAmount) > 0)}>
                {adjusting ? <RefreshCw size={14} className="adm-spin" /> : <Check size={14} />} Confirmar lançamento
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================ TOASTS ============================ */}
      <div className="adm-toasts">
        {toasts.map((t) => (
          <div key={t.id} className="adm-toast">
            <span className="adm-toast-bar" style={{ background: t.type === 'success' ? 'var(--pos)' : t.type === 'error' ? 'var(--neg)' : 'var(--info)' }} />
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
