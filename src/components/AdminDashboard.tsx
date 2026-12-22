import { calculateLiquidity, resolveLiquidityPolicy, NO_TREASURY_OPERATION, type LiquiditySnapshot, type LiquidityPolicy, type TreasuryOperation } from '../utils/liquidityPolicy';
import { getTreasuryDisplay } from '../utils/treasuryDisplay';
import type { RainBalances } from '../utils/rainBalances';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { exportAffiliateReportAsPdf } from '../utils/receiptExport';
import { AdminUserCombobox } from './AdminUserCombobox';
import { AdminOnRampTester } from './AdminOnRampTester';
import { AdminEarnVaultPanel } from './AdminEarnVaultPanel';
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
  ArrowLeftRight,
  ArrowRight,
  Fuel,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Calendar,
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
  Clipboard,
  FileDown,
  Sparkles,
  Fingerprint,
  KeyRound,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  TrendingUp
} from 'lucide-react';
import {
  computeLedgerSummary,
  computeTreasuryReconciliation,
  GAS_THRESHOLDS
} from '../utils/treasuryReconciliation';
import {
  type MetricsPeriodMode,
  getCurrentYearMonth,
  getLocalDateStr,
  shiftYearMonth,
  formatYearMonthPtBr,
  formatYearMonthShortPtBr,
  toLocalYearMonth,
  resolveMetricsDateWindow,
  isTimestampInWindow,
  downloadCsv
} from '../utils/metricsPeriod';
import {
  isPlatformPasskeySupported,
  getStoredPasskeyId,
  registerAdminPasskey,
  verifyAdminPasskey
} from '../utils/adminPasskey';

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

type Tab = 'overview' | 'metrics' | 'users' | 'kyc' | 'invites' | 'partners' | 'cards' | 'global_accounts' | 'earn_vault' | 'consumption' | 'ledger' | 'support' | 'treasury' | 'refill' | 'refill-history' | 'settings';
type TreasuryPolicyState = { snapshot: LiquiditySnapshot; policy: LiquidityPolicy; analysis: ReturnType<typeof calculateLiquidity>; policySource?: string; solPriceUsd?: number; trxPriceUsd?: number; pendingExecution?: boolean };
type TreasuryQuotePolicy = TreasuryPolicyState & { operation: TreasuryOperation; quotedAt: number; nativeGasSufficient: boolean };
type EntryKind = 'all' | 'deposit' | 'withdraw' | 'internal' | 'card' | 'fee' | 'adjust' | 'collateral';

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

const BOOK_META: Record<string, { label: string; tone: string; tip: string }> = {
  due: {
    label: 'Saldo do cliente',
    tone: 'pos',
    tip: 'Conta do saldo disponível que a plataforma deve ao cliente. Aumenta em depósitos/estornos e diminui em saques.'
  },
  card_pending: {
    label: 'Retenção no cartão (Hold)',
    tone: 'warn',
    tip: 'Valor bloqueado temporariamente enquanto a compra feita na maquininha/site aguarda confirmação final da Visa.'
  },
  card_posted: {
    label: 'Compra confirmada (Visa)',
    tone: 'info',
    tip: 'Valor definitivo da compra no cartão após a liquidação oficial enviada pela Visa.'
  },
  fees: {
    label: 'Receita de taxas',
    tone: 'brand',
    tip: 'Taxa de serviço (ex.: 1% no cartão ou taxa de saque) cobrada do cliente e registrada como receita da empresa.'
  },
  treasury_cash: {
    label: 'Caixa da tesouraria',
    tone: 'pos',
    tip: 'Saldo real em USDT guardado nas carteiras da empresa (Solana e TRON).'
  },
  processor_cash: {
    label: 'Colateral Visa Oficial',
    tone: 'info',
    tip: 'Fundo de garantia em dólar/USDC depositado na Base junto à Rain para pagar compras liquidadas na Visa.'
  },
  processor_auth: {
    label: 'Reserva de autorização Visa',
    tone: 'muted',
    tip: 'Espelho contábil das autorizações em aberto na processadora Visa antes da liquidação definitiva.'
  }
};

const BOOK_LABELS: Record<string, string> = Object.fromEntries(
  Object.entries(BOOK_META).map(([k, v]) => [k, v.label])
);

const classifyEntry = (description: string): Exclude<EntryKind, 'all'> | 'other' => {
  const d = (description || '').toLowerCase();
  if (d.includes('ajuste')) return 'adjust';
  if (d.includes('colateral') || d.includes('collateral')) return 'collateral';
  if (d.includes('transferência interna') || d.includes('korepay → korepay')) return 'internal';
  if (d.includes('depósito') || d.includes('deposito') || d.includes('deposit')) return 'deposit';
  if (d.includes('saque') || d.includes('withdraw')) return 'withdraw';
  if (d.includes('tarifa') || d.includes('fee')) return 'fee';
  if (d.includes('cartão') || d.includes('cartao') || d.includes('card') || d.includes('compra') || d.includes('hold') || d.includes('autoriza')) return 'card';
  return 'other';
};

const KIND_META: Record<string, { label: string; tone: string }> = {
  deposit: { label: 'Depósito', tone: 'pos' },
  withdraw: { label: 'Saque', tone: 'neg' },
  internal: { label: 'Interna (P2P)', tone: 'brand' },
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
.adm-root{--bg:#08090b;--panel:#101216;--panel-2:#161920;--line:rgba(255,255,255,.045);--line-2:rgba(255,255,255,.09);
  --text:#f4f5f7;--muted:#858b97;--dim:#555b66;--brand:#ff5e00;--brand-2:#ff853d;--brand-soft:rgba(255,94,0,.11);
  --pos:#22c55e;--pos-soft:rgba(34,197,94,.11);--neg:#f43f5e;--neg-soft:rgba(244,63,94,.11);--info:#38bdf8;--info-soft:rgba(56,189,248,.11);
  --warn:#f59e0b;--warn-soft:rgba(245,158,11,.11);
  position:fixed;inset:0;display:flex;background:var(--bg);color:var(--text);font-family:var(--font-sans);font-size:13.5px;-webkit-font-smoothing:antialiased;z-index:1;}
.adm-root *{box-sizing:border-box}
.adm-root button{font-family:inherit}
.adm-mono{font-family:var(--font-mono);font-feature-settings:"tnum"}
.adm-num{font-variant-numeric:tabular-nums}

/* Sidebar */
.adm-side{width:252px;flex-shrink:0;background:#0a0b0e;border-right:1px solid var(--line);display:flex;flex-direction:column;height:100%;overflow-y:auto;transition:width .22s cubic-bezier(.22,1,.36,1),border-color .22s ease}
.adm-side.collapsed{width:0;min-width:0;overflow:hidden;border-right:0}
.adm-brand{display:flex;align-items:center;gap:12px;padding:24px 20px 18px}
.adm-brand-mark{width:34px;height:34px;border-radius:10px;background:linear-gradient(135deg,var(--brand),var(--brand-2));display:flex;align-items:center;justify-content:center;color:#fff;box-shadow:0 6px 18px rgba(255,94,0,.22)}
.adm-brand-name{font-family:var(--font-display);font-weight:700;font-size:15px;letter-spacing:-.2px}
.adm-brand-sub{font-size:10px;color:var(--muted);letter-spacing:.08em;text-transform:uppercase;font-weight:600;margin-top:2px}
.adm-nav{padding:8px 12px 16px;display:flex;flex-direction:column;gap:3px;flex:1}
.adm-nav-label{font-size:10.5px;color:#5c626e;text-transform:uppercase;letter-spacing:.08em;font-weight:600;padding:16px 14px 6px}
.adm-nav-btn{display:flex;align-items:center;gap:12px;width:100%;padding:9.5px 14px;border-radius:9px;border:0;background:transparent;color:#e8eaee;font-size:14px;font-weight:500;letter-spacing:-.01em;cursor:pointer;text-align:left;transition:background .15s,color .15s}
.adm-nav-btn svg{color:#e8eaee;flex-shrink:0;opacity:.88}
.adm-nav-btn:hover{background:rgba(255,255,255,.055);color:#fff}
.adm-nav-btn.active{background:rgba(255,255,255,.09);color:#fff;font-weight:600}
.adm-nav-btn.active svg{color:#fff;opacity:1}
.adm-nav-count{margin-left:auto;font-size:11px;font-weight:600;color:#9aa0ac;background:rgba(255,255,255,.06);padding:2px 8px;border-radius:999px}
.adm-side-foot{padding:14px 12px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:10px}
.adm-user{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.03)}
.adm-avatar{width:30px;height:30px;border-radius:8px;background:var(--panel-2);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;color:var(--brand-2);flex-shrink:0;text-transform:uppercase}
.adm-user-mail{font-size:12px;font-weight:600;color:#eceef2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.adm-user-role{font-size:10.5px;color:var(--muted)}

/* Main & Compact Header */
.adm-main{flex:1;min-width:0;height:100%;overflow-y:auto;display:flex;flex-direction:column}
.adm-top{position:sticky;top:0;z-index:5;background:rgba(8,9,11,.8);backdrop-filter:blur(16px);border-bottom:1px solid var(--line);padding:14px 32px;display:flex;align-items:center;justify-content:space-between;gap:16px}
.adm-crumb{font-size:11px;color:#6c727f;font-weight:500;display:flex;align-items:center;gap:5px;margin-bottom:2px}
.adm-title{font-family:var(--font-display);font-size:19px;font-weight:700;letter-spacing:-.025em;margin:0;color:#fff}
.adm-top-actions{display:flex;align-items:center;gap:8px}
.adm-sync-meta{font-size:11.5px;color:var(--muted);display:flex;align-items:center;gap:7px;padding:4px 10px;border-radius:999px;background:rgba(255,255,255,.03)}
.adm-dot{width:6px;height:6px;border-radius:50%;background:var(--pos);box-shadow:0 0 0 3px rgba(34,197,94,.16)}
.adm-content{padding:24px 32px 56px;max-width:1380px;width:100%;margin:0 auto;display:flex;flex-direction:column;gap:20px}

/* Buttons */
.adm-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:35px;padding:0 14px;border-radius:9px;border:1px solid var(--line-2);background:var(--panel-2);color:#eef0f4;font-size:12.5px;font-weight:600;cursor:pointer;transition:all .15s;white-space:nowrap}
.adm-btn:hover:not(:disabled){border-color:rgba(255,255,255,.16);background:#1d212a}
.adm-btn:disabled{opacity:.42;cursor:not-allowed}
.adm-btn-primary{background:var(--brand);border-color:transparent;color:#fff;box-shadow:0 1px 2px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.16)}
.adm-btn-primary:hover:not(:disabled){background:#ff6d18;border-color:transparent}
.adm-btn-ghost{background:transparent;border-color:transparent;color:var(--muted)}
.adm-btn-ghost:hover:not(:disabled){background:rgba(255,255,255,.06);color:#fff;border-color:transparent}
.adm-btn-danger{background:rgba(244,63,94,.08);border-color:transparent;color:#fb7185}
.adm-btn-danger:hover:not(:disabled){background:rgba(244,63,94,.16);color:#fda4af}
.adm-btn-sm{height:30px;padding:0 11px;font-size:12px;border-radius:8px}
.adm-btn-lg{height:44px;padding:0 18px;font-size:13.5px;border-radius:10px}
.adm-icon-btn{width:34px;padding:0}
.adm-spin{animation:adm-spin 1s linear infinite}
@keyframes adm-spin{to{transform:rotate(360deg)}}
@keyframes kpSwapBeam{0%{transform:translateX(-110%);opacity:.15}50%{opacity:1}100%{transform:translateX(210%);opacity:.15}}
@keyframes kpPulseDot{0%,100%{transform:scale(1);box-shadow:0 0 0 0 rgba(34,197,94,.45)}50%{transform:scale(1.15);box-shadow:0 0 0 6px rgba(34,197,94,0)}}
@keyframes kpShimmer{0%{background-position:-200% 0}100%{background-position:200% 0}}
@keyframes kpFlipPop{0%{transform:rotate(0deg) scale(1)}50%{transform:rotate(180deg) scale(1.14)}100%{transform:rotate(360deg) scale(1)}}

.kp-live-dot{width:8px;height:8px;border-radius:50%;background:#22c55e;display:inline-block;animation:kpPulseDot 2s ease-in-out infinite;flex-shrink:0}
.kp-swap-studio{background:radial-gradient(120% 90% at 50% 0%,rgba(255,94,0,.07) 0%,rgba(16,18,22,.96) 55%),var(--panel);border:1px solid var(--line-2);border-radius:20px;padding:22px;display:flex;flex-direction:column;gap:18px;position:relative;overflow:hidden}
.kp-swap-grid{display:grid;grid-template-columns:1fr 84px 1fr;gap:14px;align-items:stretch}
.kp-swap-box{background:#0b0d11;border:1px solid rgba(255,255,255,.07);border-radius:16px;padding:16px;display:flex;flex-direction:column;gap:12px}
.kp-asset-tile{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.08);background:rgba(255,255,255,.02);color:#e4e4e7;cursor:pointer;text-align:left;transition:all .18s cubic-bezier(.22,1,.36,1);position:relative}
.kp-asset-tile:hover:not(:disabled){border-color:rgba(255,255,255,.2);background:rgba(255,255,255,.045);transform:translateY(-1px)}
.kp-asset-tile.active{border-color:rgba(255,94,0,.75);background:linear-gradient(135deg,rgba(255,94,0,.14),rgba(255,94,0,.04));box-shadow:0 0 0 1px rgba(255,94,0,.25),0 8px 20px rgba(255,94,0,.1)}
.kp-asset-tile:disabled{opacity:.48;cursor:not-allowed}
.kp-flow-col{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;position:relative}
.kp-flow-track{width:100%;height:3px;border-radius:999px;background:rgba(255,255,255,.08);position:relative;overflow:hidden}
.kp-flow-beam{position:absolute;top:0;left:0;width:48%;height:100%;border-radius:999px;background:linear-gradient(90deg,transparent,#ff5e00,#34d399,transparent);animation:kpSwapBeam 1.65s ease-in-out infinite}
.kp-flow-badge{width:46px;height:46px;border-radius:14px;background:linear-gradient(145deg,#1d212b,#12141a);border:1px solid rgba(255,94,0,.45);display:flex;align-items:center;justify-content:center;color:#ff853d;box-shadow:0 6px 20px rgba(0,0,0,.45),0 0 18px rgba(255,94,0,.18);transition:all .2s ease;z-index:2}
.kp-flip-btn{cursor:pointer}
.kp-flip-btn:hover{border-color:#ff5e00;background:#232836;transform:scale(1.08);color:#fff}
.kp-flip-btn.flipping{animation:kpFlipPop .45s ease}
.kp-quote-shimmer{height:24px;width:180px;border-radius:8px;background:linear-gradient(90deg,rgba(255,255,255,.04) 25%,rgba(255,255,255,.11) 50%,rgba(255,255,255,.04) 75%);background-size:200% 100%;animation:kpShimmer 1.2s infinite}
@media (max-width:960px){.kp-swap-grid{grid-template-columns:1fr}.kp-flow-col{flex-direction:row;padding:4px 0}.kp-flow-track{height:2px;flex:1}}

/* Bento Cards (surface depth > borders) */
.adm-card{background:var(--panel);border:1px solid var(--line);border-radius:16px;box-shadow:inset 0 1px 0 rgba(255,255,255,.025)}
.adm-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:20px 24px 14px;border-bottom:0}
.adm-card-title{font-size:14.5px;font-weight:700;letter-spacing:-.015em;color:#fff;margin:0;display:flex;align-items:center;gap:8px}
.adm-card-sub{font-size:12.5px;color:var(--muted);margin-top:4px;line-height:1.5}
.adm-card-body{padding:16px 24px 22px}

/* KPI Bento */
.adm-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
.adm-kpi{padding:20px 22px 18px;position:relative;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;background:linear-gradient(180deg,rgba(255,255,255,.022) 0%,rgba(255,255,255,0) 100%),var(--panel);border:1px solid var(--line);border-radius:16px;transition:background .15s,border-color .15s,transform .15s}
.adm-kpi:hover{background:linear-gradient(180deg,rgba(255,255,255,.032) 0%,rgba(255,255,255,.006) 100%),var(--panel);border-color:var(--line-2)}
.adm-kpi-click{cursor:pointer}
.adm-kpi-click::after{content:"Clique p/ ver cálculo";position:absolute;top:10px;right:12px;font-size:10px;font-weight:600;color:#fff;background:rgba(255,94,0,.92);padding:2px 8px;border-radius:999px;opacity:0;transform:translateY(-3px);transition:opacity .15s,transform .15s;pointer-events:none;z-index:2;letter-spacing:.01em}
.adm-kpi-click:hover{border-color:rgba(255,94,0,.35);transform:translateY(-1px)}
.adm-kpi-click:hover::after{opacity:1;transform:translateY(0)}
.adm-kpi-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:14px}
.adm-kpi-label,.adm-kpi-lbl{font-size:12px;color:#8c92a0;font-weight:500;letter-spacing:-.005em}
.adm-kpi-icon{width:28px;height:28px;border-radius:8px;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.adm-kpi-value,.adm-kpi-val{font-family:var(--font-mono);font-size:28px;font-weight:700;letter-spacing:-.035em;font-variant-numeric:tabular-nums;line-height:1.1;color:#fff}
.adm-kpi-value small{font-size:12px;color:var(--muted);font-weight:500;margin-left:6px;letter-spacing:0}
.adm-kpi-hint,.adm-kpi-sub{font-size:12px;color:#737986;margin-top:8px;line-height:1.45}
.adm-kpi-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:14px;padding-top:12px;border-top:1px solid var(--line);font-size:11.5px;color:#737986;font-variant-numeric:tabular-nums}
.adm-kpi-foot strong{color:#e2e5eb;font-family:var(--font-mono);font-weight:600}
.adm-kpi.accent::before{content:"";position:absolute;inset:0 0 auto 0;height:2px;background:linear-gradient(90deg,var(--brand),rgba(255,94,0,.05))}

/* Vaults & Minimalist Overview Bento */
.adm-vault-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;padding:0 20px 16px}
.adm-vault-card{padding:18px 20px;border-radius:13px;border:0;display:flex;flex-direction:column;justify-content:space-between;gap:14px;background:var(--panel-2);transition:background .15s}
.adm-vault-card:hover{background:#1b1f28}
.adm-vault-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.adm-vault-title{font-size:12.5px;font-weight:600;color:#d6dae2;display:flex;align-items:center;gap:7px}
.adm-vault-badge{font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:.05em;padding:2px 8px;border-radius:999px;background:rgba(255,255,255,.06);color:#9aa0ac}
.adm-vault-val{font-family:var(--font-mono);font-size:25px;font-weight:700;letter-spacing:-.03em;font-variant-numeric:tabular-nums;line-height:1.15;color:#fff}
.adm-vault-val small{font-size:12px;color:var(--muted);font-weight:500;margin-left:5px}
.adm-vault-meta{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:10px;border-top:1px solid var(--line);font-size:11.5px;color:#7c828f}
.adm-vault-meta strong{color:#e2e5eb;font-family:var(--font-mono);font-weight:600}
.adm-meters-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:0 20px 16px}
.adm-meter-cell{padding:16px 20px;border-radius:13px;background:rgba(255,255,255,.022);border:0}
.adm-meter-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px}
.adm-meter-label{font-size:12px;font-weight:600;color:#9aa0ac;display:flex;align-items:center;gap:6px}
.adm-meter-val{font-family:var(--font-mono);font-size:15px;font-weight:700;font-variant-numeric:tabular-nums;color:#fff}
.adm-meter-sub{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;font-size:11.5px;color:#7c828f}
.adm-sol-strip{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 24px;background:rgba(255,255,255,.018);border-top:1px solid var(--line);font-size:12px;color:#858b97;flex-wrap:wrap;border-radius:0 0 16px 16px}
.adm-bento-3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.adm-radar-list{display:flex;flex-direction:column;padding:0 6px 8px}
.adm-radar-item{padding:14px 18px;border-bottom:1px solid var(--line);display:flex;flex-direction:column;gap:4px}
.adm-radar-item:last-child{border-bottom:0}
.adm-radar-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.adm-radar-title{font-size:12.5px;font-weight:600;color:#eef0f4;display:flex;align-items:center;gap:7px}
.adm-radar-desc{font-size:12px;color:#7c828f;line-height:1.5}
.adm-radar-action{font-size:11.5px;font-weight:600;color:var(--brand-2);margin-top:4px;display:flex;align-items:center;gap:5px}
.adm-step-num{width:19px;height:19px;border-radius:6px;background:rgba(255,94,0,.12);color:var(--brand-2);font-family:var(--font-mono);font-size:10.5px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}
.adm-rule-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 22px;border-bottom:1px solid var(--line);font-size:12px}
.adm-rule-row:last-child{border-bottom:0}
.adm-rule-name{display:flex;align-items:center;gap:8px;color:#d6dae2;font-weight:500}

/* Microbadges & Tones */
.t-pos{color:var(--pos)} .t-neg{color:var(--neg)} .t-info{color:var(--info)} .t-warn{color:var(--warn)} .t-brand{color:var(--brand-2)} .t-muted{color:var(--muted)}
.bg-pos{background:var(--pos-soft)} .bg-neg{background:var(--neg-soft)} .bg-info{background:var(--info-soft)} .bg-warn{background:var(--warn-soft)} .bg-brand{background:var(--brand-soft)} .bg-muted{background:rgba(255,255,255,.06)}
.adm-pill{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:600;letter-spacing:-.01em;padding:3px 10px;border-radius:999px;white-space:nowrap}

/* Grid helpers */
.adm-grid-2{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(0,1fr);gap:16px}
.adm-grid-2-even{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.adm-grid-3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.adm-grid-4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}

/* Reconciliation */
.adm-recon{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;padding:0 20px 16px}
.adm-recon-sub{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;padding:0 20px 18px}
.adm-recon-sub.cols-4{grid-template-columns:repeat(4,minmax(0,1fr))}
.adm-recon-cell{padding:16px 18px;border-radius:12px;background:var(--panel-2);border:0}
.adm-recon-label{font-size:11.5px;color:#8c92a0;font-weight:500;display:flex;align-items:center;gap:6px}
.adm-recon-val{font-family:var(--font-mono);font-size:21px;font-weight:700;letter-spacing:-.025em;margin-top:8px;font-variant-numeric:tabular-nums;color:#fff}
.adm-recon-note{font-size:11.5px;color:#737986;margin-top:6px;line-height:1.45}
.adm-bar{height:6px;border-radius:999px;background:rgba(255,255,255,.06);overflow:hidden;margin-top:12px}
.adm-bar > span{display:block;height:100%;border-radius:999px}

/* Lists */
.adm-list-row{display:flex;align-items:center;gap:12px;padding:13px 22px;border-bottom:1px solid var(--line)}
.adm-list-row:last-child{border-bottom:0}
.adm-list-icon{width:32px;height:32px;border-radius:9px;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.adm-list-main{flex:1;min-width:0}
.adm-list-title{font-size:13px;font-weight:600;color:#eef0f4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.adm-list-sub{font-size:11.5px;color:#7c828f;margin-top:2px}
.adm-empty{padding:44px 20px;text-align:center;color:var(--muted);font-size:13px;line-height:1.6}
.adm-empty svg{color:var(--dim);margin-bottom:8px}

/* Status */
.adm-status-row{display:flex;align-items:center;justify-content:space-between;padding:13px 22px;border-bottom:1px solid var(--line)}
.adm-status-row:last-child{border-bottom:0}

/* Toolbar / inputs */
.adm-toolbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.adm-search{position:relative;display:flex;align-items:center}
.adm-search svg{position:absolute;left:12px;color:#6c727f;pointer-events:none}
.adm-search input{width:100%;height:34px;background:var(--panel-2);border:1px solid var(--line-2);border-radius:9px;color:var(--text);font-size:12.5px;padding:0 12px 0 34px;outline:none;transition:border-color .15s,box-shadow .15s}
.adm-search input:focus{border-color:rgba(255,94,0,.5);box-shadow:0 0 0 3px rgba(255,94,0,.1)}
.adm-input-wrap{position:relative;flex:1;min-width:220px}
.adm-input-wrap svg{position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--dim)}
.adm-input{width:100%;height:38px;background:#0c0e12;border:1px solid var(--line-2);border-radius:9px;color:var(--text);font-size:13px;padding:0 12px;outline:none;transition:border-color .15s,box-shadow .15s;font-family:inherit}
.adm-input:focus{border-color:rgba(255,94,0,.55);box-shadow:0 0 0 3px rgba(255,94,0,.1)}
.adm-input.with-icon{padding-left:36px}
.adm-input.mono{font-family:var(--font-mono);font-size:12px}
.adm-input.lg{height:46px;font-size:15px}
.adm-label{display:block;font-size:12px;font-weight:600;color:#9aa0ac;margin-bottom:7px}
.adm-help{font-size:11.5px;color:#6c727f;margin-top:6px;line-height:1.45}
.adm-field-row{display:flex;gap:8px}
.adm-seg{display:inline-flex;background:#0c0e12;border:1px solid var(--line-2);border-radius:9px;padding:3px;gap:2px}
.adm-seg button{border:0;background:transparent;color:var(--muted);font-size:12px;font-weight:600;padding:6px 11px;border-radius:7px;cursor:pointer;transition:all .15s}
.adm-seg button.on{background:var(--panel-2);color:#fff}

/* Tables */
.adm-table-wrap{overflow-x:auto}
.adm-table{width:100%;border-collapse:collapse}
.adm-table th{font-size:11.5px;font-weight:500;color:#737986;text-align:left;padding:12px 24px;border-bottom:1px solid var(--line);background:transparent;white-space:nowrap;position:sticky;top:0}
.adm-table td{padding:16px 24px;border-bottom:1px solid var(--line);vertical-align:middle;font-size:13.5px}
.adm-table tr:last-child td{border-bottom:0}
.adm-table tbody tr:hover td{background:rgba(255,255,255,.02)}
.adm-table tbody tr.adm-row-click{cursor:pointer;transition:background .15s}
.adm-table tbody tr.adm-row-click:hover td{background:rgba(255,94,0,.04)}
.adm-right{text-align:right!important}

/* Ledger */
.adm-je{border-bottom:1px solid var(--line)}
.adm-je:last-child{border-bottom:0}
.adm-je-head{display:grid;grid-template-columns:20px 120px minmax(0,1fr) 120px 140px;align-items:center;gap:14px;padding:14px 24px;cursor:pointer;transition:background .15s}
.adm-je-head:hover{background:rgba(255,255,255,.02)}
.adm-je-body{padding:0 24px 18px 58px;display:flex;flex-direction:column;gap:12px}
.adm-je-summary{background:rgba(255,94,0,.05);border:1px solid rgba(255,94,0,.15);border-radius:12px;padding:12px 16px;display:flex;flex-direction:column;gap:8px}
.adm-je-summary-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
.adm-je-metrics{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.adm-legs-wrap{background:#0c0e12;border:1px solid var(--line);border-radius:12px;overflow:visible}
.adm-legs{width:100%;border-collapse:collapse;overflow:visible}
.adm-legs th{font-size:10.5px;color:#6c727f;font-weight:600;text-transform:uppercase;letter-spacing:.06em;text-align:left;padding:10px 14px;border-bottom:1px solid var(--line);background:transparent;white-space:nowrap}
.adm-legs td{padding:11px 14px;border-bottom:1px solid var(--line);font-size:12px;vertical-align:middle}
.adm-legs tr:last-child td{border-bottom:0}
.adm-legs tfoot td{background:rgba(255,255,255,.02);font-weight:600}

/* Tooltips PT-BR */
.adm-tip{position:relative;display:inline-flex;align-items:center;gap:4px;cursor:help}
.adm-tip-icon{display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;border-radius:999px;background:rgba(255,255,255,.07);color:var(--muted);font-size:10px;font-weight:700;line-height:1;transition:background .15s,color .15s;flex-shrink:0}
.adm-tip:hover .adm-tip-icon,.adm-tip:focus-within .adm-tip-icon{background:var(--brand-soft);color:var(--brand-2)}
.adm-tip-pop{position:absolute;left:50%;bottom:calc(100% + 8px);transform:translateX(-50%) translateY(4px);width:240px;padding:10px 12px;border-radius:10px;background:#181c24;border:1px solid var(--line-2);color:var(--text);font-size:11.5px;font-weight:500;line-height:1.45;text-transform:none;letter-spacing:0;text-align:left;box-shadow:0 16px 36px rgba(0,0,0,.65);opacity:0;pointer-events:none;transition:opacity .15s,transform .15s;z-index:40;white-space:normal}
.adm-tip-pop.down{bottom:auto;top:calc(100% + 8px);transform:translateX(-50%) translateY(-4px)}
.adm-tip-pop.right{left:auto;right:0;transform:translateY(4px)}
.adm-tip-pop.right.down{transform:translateY(-4px)}
.adm-tip:hover .adm-tip-pop,.adm-tip:focus-within .adm-tip-pop{opacity:1;transform:translateX(-50%) translateY(0)}
.adm-tip:hover .adm-tip-pop.right,.adm-tip:focus-within .adm-tip-pop.right{transform:translateY(0)}
.adm-explain{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;padding:0 20px 20px}
.adm-explain > div{padding:16px 18px;border-radius:12px;background:var(--panel-2);border:0}
.adm-explain h5{margin:0 0 6px;font-size:12.5px;font-weight:700;color:#fff;display:flex;align-items:center;gap:7px}
.adm-explain p{margin:0;font-size:12px;color:#858b97;line-height:1.55}

/* Key-value */
.adm-kv{display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--line)}
.adm-kv:last-child{border-bottom:0}
.adm-kv span:first-child{color:#7c828f;font-size:12.5px}

/* Callout (Linear/Stripe refined) */
.adm-callout{display:flex;gap:12px;align-items:flex-start;padding:13px 16px;border-radius:12px;font-size:12.5px;line-height:1.55;border:1px solid transparent;position:relative;overflow:hidden}
.adm-callout::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px}
.adm-callout svg{flex-shrink:0;margin-top:2px}
.adm-callout.warn{background:rgba(245,158,11,.07);color:#fcd34d;border-color:rgba(245,158,11,.14)}
.adm-callout.warn::before{background:#f59e0b}
.adm-callout.neg{background:rgba(244,63,94,.07);color:#fda4af;border-color:rgba(244,63,94,.14)}
.adm-callout.neg::before{background:#f43f5e}
.adm-callout.info{background:rgba(255,255,255,.03);color:#a1a7b3;border-color:rgba(255,255,255,.06)}
.adm-callout.info::before{background:#64748b}
.adm-callout.pos{background:rgba(34,197,94,.07);color:#86efac;border-color:rgba(34,197,94,.14)}
.adm-callout.pos::before{background:#22c55e}

/* Toggle */
.adm-switch{width:42px;height:24px;border-radius:999px;background:rgba(255,255,255,.12);position:relative;cursor:pointer;border:0;transition:background .2s;flex-shrink:0}
.adm-switch::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:left .2s}
.adm-switch.on{background:var(--brand)}
.adm-switch.on::after{left:21px}

/* Modal (Linear/Stripe floating depth) */
.adm-overlay{position:fixed;inset:0;background:rgba(4,5,7,.76);backdrop-filter:blur(12px);display:flex;align-items:center;justify-content:center;z-index:100;padding:24px}
.adm-modal{width:100%;max-width:480px;background:#111318;border:1px solid rgba(255,255,255,.08);border-radius:20px;box-shadow:0 32px 90px rgba(0,0,0,.75),inset 0 1px 0 rgba(255,255,255,.04);overflow:hidden}
.adm-modal.adm-modal-lg{max-width:740px;max-height:90vh;display:flex;flex-direction:column}
.adm-modal.adm-modal-lg .adm-modal-body{overflow-y:auto}
.adm-detail-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.adm-detail-box{background:var(--panel-2);border:0;border-radius:12px;padding:14px 16px}
.adm-detail-section{background:var(--panel-2);border:0;border-radius:14px;padding:16px 18px}
.adm-detail-title{font-size:11px;font-weight:600;color:#7c828f;text-transform:uppercase;letter-spacing:.08em;margin:0 0 10px;display:flex;align-items:center;gap:6px}
.adm-modal-head{display:flex;justify-content:space-between;align-items:flex-start;padding:22px 24px 14px;border-bottom:0}
.adm-modal-body{padding:8px 24px 22px;display:flex;flex-direction:column;gap:14px}
.adm-modal-foot{display:flex;gap:10px;justify-content:flex-end;padding:16px 24px;border-top:1px solid var(--line);background:rgba(255,255,255,.015)}

/* Toasts */
.adm-toasts{position:fixed;bottom:24px;right:24px;z-index:200;display:flex;flex-direction:column;gap:8px;max-width:380px}
.adm-toast{display:flex;gap:10px;align-items:flex-start;padding:13px 16px;border-radius:12px;background:#161920;border:1px solid var(--line-2);box-shadow:0 16px 40px rgba(0,0,0,.6);font-size:12.5px;line-height:1.45;animation:adm-in .2s ease-out}
.adm-toast-bar{width:3px;align-self:stretch;border-radius:3px;flex-shrink:0}
@keyframes adm-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}

/* Responsive */
@media (max-width:1180px){.adm-kpis,.adm-grid-4{grid-template-columns:repeat(2,minmax(0,1fr))}.adm-bento-3{grid-template-columns:1fr}.adm-grid-2{grid-template-columns:1fr}.adm-je-head{grid-template-columns:20px 100px minmax(0,1fr) 110px}.adm-je-head > :nth-child(5){display:none}}
@media (max-width:900px){.adm-root{flex-direction:column}.adm-side{width:100%;height:auto;flex-direction:row;align-items:center;overflow-x:auto;border-right:0;border-bottom:1px solid var(--line)}
  .adm-brand{border-bottom:0;padding:12px 16px}.adm-brand-sub,.adm-nav-label,.adm-side-foot .adm-user{display:none}
  .adm-nav{flex-direction:row;padding:8px}.adm-nav-btn span.lbl{display:none}.adm-nav-count{display:none}.adm-side-foot{border-top:0;flex-direction:row;padding:8px}
  .adm-main{height:auto;flex:1}.adm-top{padding:14px 18px}.adm-content{padding:18px}
  .adm-grid-2-even,.adm-grid-3,.adm-recon,.adm-recon-sub,.adm-explain,.adm-vault-grid,.adm-meters-grid{grid-template-columns:1fr}
  .adm-detail-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .adm-kpis,.adm-grid-4{grid-template-columns:1fr}}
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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [users, setUsers] = useState<any[]>([]);
  const [ledgerAudit, setLedgerAudit] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [kycFilter, setKycFilter] = useState<'all' | 'APPROVED' | 'PENDING' | 'OTHER'>('all');
  const [kycTabSearch, setKycTabSearch] = useState('');
  const [kycTabFilter, setKycTabFilter] = useState<'KOREPAY_REVIEW' | 'all' | 'DENIED' | 'PENDING' | 'NONE' | 'APPROVED'>('KOREPAY_REVIEW');
  // Afiliados & Convites state
  const [invitesList, setInvitesList] = useState<any[]>([]);
  const [inviteRedemptions, setInviteRedemptions] = useState<any[]>([]);
  const [invitesLoaded, setInvitesLoaded] = useState(false);
  const [inviteSearch, setInviteSearch] = useState('');
  const [inviteSaving, setInviteSaving] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [selectedAffiliate, setSelectedAffiliate] = useState<any | null>(null);
  const [partnersList, setPartnersList] = useState<any[]>([]);
  const [partnersLoaded, setPartnersLoaded] = useState(false);
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [partnerSaving, setPartnerSaving] = useState(false);
  const [partnerForm, setPartnerForm] = useState<{
    id: string;
    userId: string;
    ownerLabel: string;
    slug: string;
    authorizedEmail: string;
    commissionRate: string;
    active: boolean;
    notes: string;
  }>({ id: '', userId: '', ownerLabel: '', slug: '', authorizedEmail: '', commissionRate: '', active: true, notes: '' });

  const loadPartners = async () => {
    try {
      const r = await fetch('/api/rain-gateway?action=get-partners');
      if (r.ok) {
        const d = await r.json();
        setPartnersList(Array.isArray(d.partners) ? d.partners : []);
        setPartnersLoaded(true);
      }
    } catch {}
  };
  const [inviteForm, setInviteForm] = useState<{
    id: string;
    code: string;
    ownerUserId: string;
    ownerLabel: string;
    maxUses: string;
    active: boolean;
    notes: string;
  }>({ id: '', code: '', ownerUserId: '', ownerLabel: 'Campanha / KorePay', maxUses: '', active: true, notes: '' });

  const loadInvites = async () => {
    try {
      const [r] = await Promise.all([
        fetch('/api/rain-gateway?action=get-invites'),
        loadPartners()
      ]);
      if (r.ok) {
        const d = await r.json();
        setInvitesList(Array.isArray(d.codes) ? d.codes : []);
        setInviteRedemptions(Array.isArray(d.redemptions) ? d.redemptions : []);
        setInvitesLoaded(true);
      }
    } catch {}
  };

  useEffect(() => {
    if (activeTab === 'invites') {
      loadInvites();
    }
  }, [activeTab]);
  const [resettingKycUserId, setResettingKycUserId] = useState<string | null>(null);
  const [syncingKyc, setSyncingKyc] = useState(false);
  const [refillHistorySubTab, setRefillHistorySubTab] = useState<'manual' | 'autopilot'>('manual');
  const [metricModal, setMetricModal] = useState<{
    title: string;
    value: string;
    summary: string;
    formula: string;
    breakdown: { label: string; value: string; tone?: 'pos' | 'neg' | 'warn' | 'info' }[];
    rule: string;
  } | null>(null);

  const [platformSettings, setPlatformSettings] = useState<any>({
    fees: {
      cardPurchase: { enabled: true, type: 'percent', value: 3.0, minUsd: 0, label: 'Compra no Cartão Visa' },
      withdrawal: { enabled: true, type: 'percent_or_min', value: 1.0, minUsd: 3.5, label: 'Saque On-Chain (TRON / Solana)' },
      cardIssuance: { enabled: false, type: 'fixed', value: 0, minUsd: 0, label: 'Emissão de Cartão' },
      custom: []
    },
    treasury: {
      autopilotEnabled: true,
      minWithdrawalReservePct: 30,
      baseRefillTriggerUsd: 500,
      baseRefillAmountUsd: 400,
      baseRefillDailyCapUsd: 2500,
      solGasTrigger: 0.05,
      trxGasTrigger: 60
    },
    limits: {
      defaultCardLimitUsd: 2500,
      minWithdrawalUsd: 5,
      maxWithdrawalUsd: 50000
    },
    metricsConfig: {
      monthlyFixedCostUsd: 15000,
      interchangeRatePct: 1.5,
      costPerCardIssuedUsd: 5,
      costPerKycUsd: 2,
      variableGasCostPct: 0.25
    },
    clientFeeOverrides: {}
  });
  const [metricsPeriod, setMetricsPeriod] = useState<MetricsPeriodMode>('30d');
  const [metricsSelectedMonth, setMetricsSelectedMonth] = useState<string>(() => getCurrentYearMonth());
  const [metricsCustomStart, setMetricsCustomStart] = useState<string>(() => {
    const n = new Date();
    return getLocalDateStr(new Date(n.getFullYear(), n.getMonth(), 1));
  });
  const [metricsCustomEnd, setMetricsCustomEnd] = useState<string>(() => getLocalDateStr(new Date()));
  const [showMetricsConfig, setShowMetricsConfig] = useState(false);
  const [includeInterchange, setIncludeInterchange] = useState<boolean>(() => {
    try {
      return localStorage.getItem('korepay_metrics_include_interchange') !== 'false';
    } catch {
      return true;
    }
  });
  const [savingClientFee, setSavingClientFee] = useState(false);
  const [profitNet, setProfitNet] = useState<'tron' | 'solana'>('tron');
  const [profitDest, setProfitDest] = useState('');
  const [profitAmount, setProfitAmount] = useState('');
  const [profitNote, setProfitNote] = useState('');
  const [withdrawingProfit, setWithdrawingProfit] = useState(false);
  const [clientFeeDraft, setClientFeeDraft] = useState<{ cardFeePct: string; withdrawalFeePct: string; withdrawalMinUsd: string; note: string }>({
    cardFeePct: '',
    withdrawalFeePct: '',
    withdrawalMinUsd: '',
    note: ''
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [newFeeName, setNewFeeName] = useState('');
  const [newFeeScope, setNewFeeScope] = useState('Cartão');
  const [newFeeType, setNewFeeType] = useState<'percent' | 'fixed'>('percent');
  const [newFeeValue, setNewFeeValue] = useState('');

  // WebAuthn / Touch ID (Passkey) state
  const [passkeySupported, setPasskeySupported] = useState(false);
  const [passkeyRegistered, setPasskeyRegistered] = useState(false);
  const [passkeyLocked, setPasskeyLocked] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [passkeyError, setPasskeyError] = useState<string | null>(null);
  const [passkeyAutoFailed, setPasskeyAutoFailed] = useState(false);
  const passkeyAutoTriedRef = React.useRef(false);

  // Command Palette (⌘K) & Card Limit Editor
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [editCardLimitVal, setEditCardLimitVal] = useState('');
  const [updatingCardLimit, setUpdatingCardLimit] = useState(false);

  const adminEmailKey = (userWallet?.email || 'admin@korepay.io').toLowerCase().trim();

  useEffect(() => {
    let active = true;
    isPlatformPasskeySupported().then((supported) => {
      if (!active) return;
      setPasskeySupported(supported);
      const hasCred = !!getStoredPasskeyId(adminEmailKey);
      setPasskeyRegistered(hasCred);
      if (supported) {
        setPasskeyLocked(true);
      }
    });
    return () => { active = false; };
  }, [adminEmailKey]);

  // Dispara Touch ID automaticamente ao abrir o /admin quando já cadastrado
  useEffect(() => {
    if (!passkeyLocked || !passkeySupported || !passkeyRegistered || passkeyAutoTriedRef.current) return;
    passkeyAutoTriedRef.current = true;
    let active = true;
    (async () => {
      setPasskeyBusy(true);
      setPasskeyError(null);
      try {
        await verifyAdminPasskey(adminEmailKey);
        if (active) setPasskeyLocked(false);
      } catch (err: any) {
        if (active) {
          setPasskeyAutoFailed(true);
          setPasskeyError(err?.message || 'Autenticação biométrica cancelada.');
        }
      } finally {
        if (active) setPasskeyBusy(false);
      }
    })();
    return () => { active = false; };
  }, [passkeyLocked, passkeySupported, passkeyRegistered, adminEmailKey]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen(prev => !prev);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const requireTouchId = async (reason: string): Promise<boolean> => {
    if (!passkeySupported) return true;
    try {
      await verifyAdminPasskey(adminEmailKey);
      setPasskeyRegistered(true);
      return true;
    } catch (err: any) {
      addToast('error', `Touch ID necessário para ${reason}: ${err?.message || 'cancelado'}`);
      return false;
    }
  };

  useEffect(() => {
    fetch('/api/rain-gateway?action=get-platform-settings')
      .then(r => r.json())
      .then(d => {
        if (d?.settings) setPlatformSettings(d.settings);
      })
      .catch(() => {});
  }, []);

  const syncAllKycWithRain = async (silent = false) => {
    if (syncingKyc) return;
    setSyncingKyc(true);
    try {
      const res = await fetch('/api/rain-gateway?action=sync-all-kyc', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      if (data.updates && typeof data.updates === 'object') {
        setUsers(prev =>
          prev.map(u => {
            const upd = data.updates[u.id];
            return upd ? { ...u, kyc_status: upd.kyc_status, rain_user_id: upd.rain_user_id } : u;
          })
        );
      }
      if (!silent) {
        addToast('success', `KYC sincronizado com a Rain (${data.totalRainUsers || 0} perfis · ${data.updatedCount || 0} atualizados).`);
      }
    } catch (err: any) {
      if (!silent) addToast('error', `Falha ao sincronizar KYC com a Rain: ${err.message}`);
    } finally {
      setSyncingKyc(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'kyc') {
      syncAllKycWithRain(true);
    }
  }, [activeTab]);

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

  // User balance adjustment & detail modals
  const [adjustModalUser, setAdjustModalUser] = useState<any | null>(null);
  const [detailModalUser, setDetailModalUser] = useState<any | null>(null);

  useEffect(() => {
    if (detailModalUser) {
      const ov = platformSettings?.clientFeeOverrides?.[detailModalUser.id] || {};
      setClientFeeDraft({
        cardFeePct: ov.cardFeePct !== undefined && ov.cardFeePct !== null ? String(ov.cardFeePct) : '',
        withdrawalFeePct: ov.withdrawalFeePct !== undefined && ov.withdrawalFeePct !== null ? String(ov.withdrawalFeePct) : '',
        withdrawalMinUsd: ov.withdrawalMinUsd !== undefined && ov.withdrawalMinUsd !== null ? String(ov.withdrawalMinUsd) : '',
        note: ov.note || ''
      });
    }
  }, [detailModalUser?.id, platformSettings?.clientFeeOverrides]);

  // Cards tab & card detail modal
  const [allCards, setAllCards] = useState<any[]>([]);
  const [cardsSummary, setCardsSummary] = useState<{
    totalCards: number;
    activeCards: number;
    lockedCards: number;
    totalCompletedUsd: number;
    totalPendingUsd: number;
  }>({ totalCards: 0, activeCards: 0, lockedCards: 0, totalCompletedUsd: 0, totalPendingUsd: 0 });
  const [cardsLoaded, setCardsLoaded] = useState(false);
  const [cardSearch, setCardSearch] = useState('');
  const [cardStatusFilter, setCardStatusFilter] = useState<'all' | 'active' | 'locked' | 'canceled'>('all');
  const [detailModalCard, setDetailModalCard] = useState<any | null>(null);
  const [togglingCardId, setTogglingCardId] = useState<string | null>(null);
  const [cancelingDuplicates, setCancelingDuplicates] = useState(false);
  const [txDestinations, setTxDestinations] = useState<Record<string, { destination: string; network: 'tron' | 'solana' | null }>>({});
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

  // Admin Treasury Wallet (TRON)
  const [adminTronAddress, setAdminTronAddress] = useState('');
  const [adminTronPrivateKey, setAdminTronPrivateKey] = useState('');
  const [adminTronBalances, setAdminTronBalances] = useState({ trx: 0, usdt: 0 });
  const [adminTronLoaded, setAdminTronLoaded] = useState(false);
  const [showTronSecretKey, setShowTronSecretKey] = useState(false);
  const [backupKeys, setBackupKeys] = useState<{
    solana: { address: string; configured: boolean; privateKeyBase58: string | null; privateKeyArray: string | null };
    tron: { address: string; privateKeyHex: string };
  } | null>(null);
  const [loadingBackupKeys, setLoadingBackupKeys] = useState(false);
  const [adminAuthBlockedId, setAdminAuthBlockedId] = useState<string | null>(null);

  // Rebalance Solana USDT -> Base USDC (Rain Collateral) via deBridge DLN
  const [rebalanceModalOpen, setRebalanceModalOpen] = useState(false);
  const [rebalanceAmount, setRebalanceAmount] = useState('25');
  const [rebalanceQuote, setRebalanceQuote] = useState<{
    liquidity?: TreasuryQuotePolicy;
    amountInUsdt: number;
    estimatedOutUsdc: number;
    fixFeeSol: number;
    protocolFeeUsd: number;
    usdtBalance: number;
    solBalance: number;
    senderSolana: string;
    recipient: string;
  } | null>(null);
  const [rebalanceLoading, setRebalanceLoading] = useState(false);
  const [rebalanceExecuting, setRebalanceExecuting] = useState(false);
  const [rebalanceError, setRebalanceError] = useState<string | null>(null);
  const [rebalanceResult, setRebalanceResult] = useState<{
    signature: string;
    orderId: string;
    amountInUsdt: number;
    estimatedOutUsdc: number;
    recipient: string;
    explorerSolana: string;
    explorerDebridge: string | null;
  } | null>(null);

  // Central Visual de Swaps & Abastecimento Multi-Rede (sem travas)
  type SwapOriginNet = 'tron' | 'solana';
  type SwapDestTarget = 'visa_base' | 'sol_usdt' | 'tron_usdt' | 'sol_gas' | 'trx_gas';
  const [swapFrom, setSwapFrom] = useState<SwapOriginNet>('tron');
  const [swapTo, setSwapTo] = useState<SwapDestTarget>('visa_base');
  const [swapAmount, setSwapAmount] = useState('50');
  const [swapQuote, setSwapQuote] = useState<{
    key: string;
    estimatedOut: number;
    outSymbol: string;
    minAmount: number;
    provider: string;
    error?: string;
  } | null>(null);
  const [swapQuoting, setSwapQuoting] = useState(false);
  const [swapFlipAnim, setSwapFlipAnim] = useState(false);
  const [bundleExecuting, setBundleExecuting] = useState(false);
  const [bundleLogs, setBundleLogs] = useState<Array<{ step: string; ok: boolean; detail: string; link?: string }>>([]);

  useEffect(() => {
    if (activeTab !== 'refill') return;
    const amt = Number(swapAmount);
    const minNeeded =
      swapFrom === 'solana' && swapTo === 'visa_base'
        ? 5
        : swapFrom === 'solana' && swapTo === 'sol_gas'
          ? 2
          : 12;

    if (!Number.isFinite(amt) || amt < minNeeded) {
      setSwapQuote(null);
      setSwapQuoting(false);
      return;
    }

    const qKey = `${swapFrom}_${swapTo}_${amt}`;
    let cancelled = false;
    setSwapQuoting(true);

    const timer = setTimeout(async () => {
      try {
        let url = '';
        let provider = 'SimpleSwap';
        let outSym = 'USDC';

        if (swapTo === 'visa_base') {
          url = `/api/rain-gateway?action=quote-rebalance-base&sourceNetwork=${swapFrom}&amountUsdt=${encodeURIComponent(amt)}`;
          provider = swapFrom === 'tron' ? 'SimpleSwap · ~3 min' : 'deBridge DLN · ~1 min';
          outSym = 'USDC (Base)';
        } else if (swapFrom === 'solana' && swapTo === 'sol_gas') {
          url = `/api/rain-gateway?action=quote-swap-sol-gas&amountUsdt=${encodeURIComponent(amt)}`;
          provider = 'Jupiter · Instantâneo';
          outSym = 'SOL';
        } else if (swapFrom === 'tron' && swapTo === 'trx_gas') {
          url = `/api/rain-gateway?action=quote-swap-tron-gas&amountUsdt=${encodeURIComponent(amt)}`;
          provider = 'SimpleSwap · ~2 min';
          outSym = 'TRX';
        } else {
          const bridgeRoute =
            swapFrom === 'tron' && swapTo === 'sol_usdt'
              ? 'tron_to_sol_usdt'
              : swapFrom === 'solana' && swapTo === 'tron_usdt'
                ? 'sol_to_tron_usdt'
                : swapFrom === 'tron' && swapTo === 'sol_gas'
                  ? 'tron_to_sol_gas'
                  : 'sol_to_tron_gas';
          url = `/api/rain-gateway?action=quote-treasury-bridge&route=${bridgeRoute}&amountUsdt=${encodeURIComponent(amt)}`;
          provider = 'SimpleSwap · ~3 min';
          outSym = swapTo === 'sol_gas' ? 'SOL' : swapTo === 'trx_gas' ? 'TRX' : swapTo === 'sol_usdt' ? 'USDT (Solana)' : 'USDT (TRON)';
        }

        const r = await fetch(url);
        const d = await r.json().catch(() => ({}));
        if (cancelled) return;

        if (!r.ok) {
          setSwapQuote({
            key: qKey,
            estimatedOut: 0,
            outSymbol: outSym,
            minAmount: minNeeded,
            provider,
            error: d?.error || 'Cotação indisponível',
          });
          return;
        }

        const outVal = Number(d.estimatedOutUsdc ?? d.estimatedOutSol ?? d.estimatedOutTrx ?? d.estimatedOut ?? 0);
        setSwapQuote({
          key: qKey,
          estimatedOut: outVal,
          outSymbol: d.outSymbol || outSym,
          minAmount: Number(d.minAmount || minNeeded),
          provider,
        });
      } catch (err: any) {
        if (!cancelled) {
          setSwapQuote({
            key: qKey,
            estimatedOut: 0,
            outSymbol: '',
            minAmount: minNeeded,
            provider: 'SimpleSwap',
            error: err?.message || 'Erro ao cotar',
          });
        }
      } finally {
        if (!cancelled) setSwapQuoting(false);
      }
    }, 420);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeTab, swapFrom, swapTo, swapAmount]);

  // Consumo & Inteligência IA
  const [consumptionSegment, setConsumptionSegment] = useState<'all' | 'whales' | 'recurring' | 'explorers'>('all');
  const [consumptionUserId, setConsumptionUserId] = useState<string>('all');

  const openRebalanceModal = (suggestedUsdt?: number) => {
    const defaultAmt = suggestedUsdt && suggestedUsdt >= 5 ? Math.min(5000, Math.floor(suggestedUsdt * 100) / 100).toString() : '25';
    setRebalanceAmount(defaultAmt);
    setRebalanceQuote(null);
    setRebalanceError(null);
    setRebalanceResult(null);
    setRebalanceModalOpen(true);
  };

  const fetchRebalanceQuote = async () => {
    const amt = Number(rebalanceAmount);
    if (!Number.isFinite(amt) || amt < 5) {
      setRebalanceError('Valor mínimo para teste/swap: $5 USDT.');
      return;
    }
    setRebalanceLoading(true);
    setRebalanceError(null);
    setRebalanceQuote(null);
    try {
      const res = await fetch(`/api/rain-gateway?action=quote-rebalance-base&amountUsdt=${encodeURIComponent(amt)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao cotar swap');
      setRebalanceQuote(data);
    } catch (err: any) {
      setRebalanceError(err?.message || 'Erro ao consultar cotação.');
    } finally {
      setRebalanceLoading(false);
    }
  };

  const executeRebalanceSwap = async () => {
    const amt = Number(rebalanceAmount);
    if (!Number.isFinite(amt) || amt < 5) return;
    setRebalanceExecuting(true);
    setRebalanceError(null);
    try {
      const res = await fetch('/api/rain-gateway?action=execute-rebalance-base', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amountUsdt: amt, manualOverride: true })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao executar swap');
      setRebalanceResult(data);
      fetchData();
    } catch (err: any) {
      setRebalanceError(err?.message || 'Erro ao enviar transação Solana.');
    } finally {
      setRebalanceExecuting(false);
    }
  };

  const [rainBalances, setRainBalances] = useState<RainBalances | null>(null);

  const [treasuryPolicyState, setTreasuryPolicyState] = useState<TreasuryPolicyState | null>(null);
  const [treasuryPolicyError, setTreasuryPolicyError] = useState<string | null>(null);
  const [policyClock, setPolicyClock] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setPolicyClock(Date.now()), 5000); return () => clearInterval(timer); }, []);
  const policy = resolveLiquidityPolicy(treasuryPolicyState?.policy || platformSettings.treasury);
  const liquidityNow = treasuryPolicyState ? calculateLiquidity({ ...treasuryPolicyState.snapshot, complete: treasuryPolicyState.snapshot.complete && !treasuryPolicyError }, policy, undefined, policyClock) : null;

  const policyRequest = useRef<Promise<void> | null>(null);
  const fetchTreasuryPolicy = useCallback(() => {
    if (policyRequest.current) return policyRequest.current;
    const request = fetch('/api/rain-gateway?action=get-treasury-policy', { cache: 'no-store', signal: AbortSignal.timeout(25_000) })
      .then(async r => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || 'Política indisponível');
        setTreasuryPolicyState(data);
        setTreasuryPolicyError(null);
        setPolicyClock(Date.now());
      })
      .catch(e => {
        // Keep the last read-only balances, but invalidate authorization on refresh failure.
        setTreasuryPolicyError(e.message || 'Não foi possível atualizar a tesouraria.');
      })
      .finally(() => { policyRequest.current = null; });
    policyRequest.current = request;
    return request;
  }, []);
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) void fetchTreasuryPolicy(); }, 90_000);
    const onVisible = () => { if (!document.hidden) void fetchTreasuryPolicy(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [fetchTreasuryPolicy]);

  // Rain Base Tenant Collateral
  const [baseCollateral, setBaseCollateral] = useState<{
    address: string;
    usdc: number;
    usdt: number;
    totalUsd: number;
    loaded: boolean;
  }>({
    address: '0xCa820854233E7afb001F7e7aFE5145a3104C7dae',
    usdc: 0,
    usdt: 0,
    totalUsd: 0,
    loaded: false
  });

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
  const [sweepResult, setSweepResult] = useState<{ success?: boolean; amount?: number; txHash?: string; network?: 'solana' | 'tron'; gasTopUpTrx?: number; error?: string; hint?: string; onChainBalance?: number } | null>(null);
  const [sweepChecking, setSweepChecking] = useState(false);
  const [sweepCheckedBalance, setSweepCheckedBalance] = useState<{ usdt: number; trx?: number; network?: 'solana' | 'tron'; address: string } | null>(null);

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
    const summary = computeLedgerSummary(db?.journalEntries || []);
    setBalances({
      treasuryCash: Number(summary.treasuryCash.toFixed(2)),
      processorCash: Number(summary.processorCash.toFixed(2)),
      fees: Number(summary.fees.toFixed(2)),
      due: Number(summary.due.toFixed(2)),
      cardPending: Number(summary.cardPending.toFixed(2)),
      cardPosted: Number(summary.cardPosted.toFixed(2))
    });
  };

  const fetchData = async () => {
    setLoading(true);
    setRainBalances(null);
    try {
      const [usersRes, auditRes, cardsRes, baseColRes] = await Promise.all([
        fetch('/api/rain-gateway?action=get-users'),
        fetch('/api/rain-gateway?action=get-ledger-audit'),
        fetch('/api/rain-gateway?action=get-all-cards').catch(() => null),
        fetch('/api/rain-gateway?action=get-base-collateral-balance').catch(() => null),
        fetchTreasuryPolicy(),
        fetch('/api/rain-gateway?action=get-rain-balances', { cache: 'no-store' })
          .then(async r => { if (r.ok) setRainBalances(await r.json()); })
          .catch(() => setRainBalances(null)),
        adminSolAddress
          ? fetch(`/api/rain-gateway?action=get-solana-balance&address=${encodeURIComponent(adminSolAddress)}`)
              .then(r => r.ok ? r.json() : null)
              .then(bal => { if (bal) { setAdminBalances({ sol: bal.sol || 0, usdt: bal.usdt || 0 }); setAdminBalancesLoaded(true); } })
              .catch(() => null)
          : Promise.resolve(null),
        adminTronAddress
          ? fetch(`/api/rain-gateway?action=get-tron-balance&address=${encodeURIComponent(adminTronAddress)}`)
              .then(r => r.ok ? r.json() : null)
              .then(balT => { if (balT) { setAdminTronBalances({ trx: balT.trx || 0, usdt: balT.usdt || 0 }); setAdminTronLoaded(true); } })
              .catch(() => null)
          : Promise.resolve(null)
      ]);
      const usersData = await usersRes.json();
      const auditData = await auditRes.json();

      if (usersRes.ok && usersData.users) {
        setUsers(usersData.users);
      }

      if (auditRes.ok && auditData.journalEntries) {
        setAdminAuthBlockedId(null);
        setLedgerAudit(auditData);
        computeBalances(auditData);
      } else {
        if (auditRes.status === 403) {
          setAdminAuthBlockedId(auditData?.userId || userWallet?.userId || null);
        }
        addToast('error', 'Falha ao sincronizar o livro-razão.');
      }

      if (cardsRes && cardsRes.ok) {
        const cardsData = await cardsRes.json();
        if (Array.isArray(cardsData.cards)) {
          setAllCards(cardsData.cards);
          if (cardsData.summary) setCardsSummary(cardsData.summary);
          setCardsLoaded(true);
          setDetailModalCard((prev: any) => prev ? (cardsData.cards.find((c: any) => c.id === prev.id) || prev) : null);
        }
      }

      if (baseColRes && baseColRes.ok) {
        const bcData = await baseColRes.json();
        if (typeof bcData.totalUsd === 'number') {
          setBaseCollateral({
            address: bcData.address || '0xCa820854233E7afb001F7e7aFE5145a3104C7dae',
            usdc: bcData.usdc || 0,
            usdt: bcData.usdt || 0,
            totalUsd: bcData.totalUsd || 0,
            loaded: true
          });
        }
      }
      setLastSync(new Date());
    } catch (err: any) {
      console.error(err);
      addToast('error', 'Não foi possível conectar ao gateway.');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleCardStatus = async (card: any) => {
    const nextStatus = (card.status || '').toLowerCase() === 'active' ? 'locked' : 'active';
    setTogglingCardId(card.id);
    try {
      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle-status', cardId: card.id, status: nextStatus })
      });
      if (res.ok) {
        addToast('success', `Cartão •••• ${card.last4} ${nextStatus === 'active' ? 'desbloqueado' : 'bloqueado'} com sucesso.`);
        fetchData();
      } else {
        const err = await res.json().catch(() => ({}));
        addToast('error', err.message || err.error || 'Falha ao alterar status do cartão.');
      }
    } catch (e: any) {
      addToast('error', e.message || 'Erro de rede ao alterar status do cartão.');
    } finally {
      setTogglingCardId(null);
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
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchSolPrice();
    }, 120_000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    let active = true;
    const loadCompanyTreasuries = async () => {
      try {
        // Fetch official Solana treasury from server (identical across all admins)
        const solTreasuryRes = await fetch('/api/rain-gateway?action=get-admin-solana-treasury');
        if (solTreasuryRes.ok) {
          const sData = await solTreasuryRes.json();
          if (active && sData.address) {
            setAdminSolAddress(sData.address);
            setAdminSecretKeyStr(sData.secretKey || '');

            const res = await fetch(`/api/rain-gateway?action=get-solana-balance&address=${encodeURIComponent(sData.address)}`);
            if (res.ok) {
              const bal = await res.json();
              if (active) {
                setAdminBalances({ sol: bal.sol || 0, usdt: bal.usdt || 0 });
                setAdminBalancesLoaded(true);
              }
            }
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

        // Fetch Rain Base Tenant Collateral balance live on-chain
        const baseColRes = await fetch('/api/rain-gateway?action=get-base-collateral-balance');
        if (baseColRes.ok) {
          const bcData = await baseColRes.json();
          if (active && typeof bcData.totalUsd === 'number') {
            setBaseCollateral({
              address: bcData.address || '0xCa820854233E7afb001F7e7aFE5145a3104C7dae',
              usdc: bcData.usdc || 0,
              usdt: bcData.usdt || 0,
              totalUsd: bcData.totalUsd || 0,
              loaded: true
            });
          }
        }
      } catch (err: any) {
        console.error('Erro ao carregar tesourarias admin:', err.message);
      }
    };
    loadCompanyTreasuries();
    return () => { active = false; };
  }, []);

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
      const [solRes, tronRes] = await Promise.all([
        fetch('/api/rain-gateway', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'check-user-deposits', userId })
        }),
        fetch('/api/rain-gateway', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'check-user-deposits-tron', userId })
        })
      ]);
      const solData = await solRes.json().catch(() => ({}));
      const tronData = await tronRes.json().catch(() => ({}));

      const totalCredited = (solRes.ok && solData.success ? (solData.amount || 0) : 0) +
                            (tronRes.ok && tronData.success ? (tronData.amount || 0) : 0);
      const tronSwept = tronRes.ok && tronData.onChainSwept ? (tronData.amountSwept || 0) : 0;

      if (totalCredited > 0 || tronSwept > 0) {
        const parts: string[] = [];
        if (totalCredited > 0) parts.push(`${totalCredited.toFixed(2)} USDT creditados/movidos para a tesouraria`);
        if (tronSwept > 0 && totalCredited === 0) parts.push(`${tronSwept.toFixed(2)} USDT varridos na TRON para a tesouraria`);
        addToast('success', parts.join(' • ') + '.');
        fetchData();
      } else if (tronData?.sweepWarning) {
        addToast('error', `TRON: ${tronData.sweepWarning}`);
      } else if (!solRes.ok && !tronRes.ok) {
        addToast('error', solData.error || tronData.error || 'Erro ao reconciliar depósitos.');
      } else {
        addToast('info', tronData.message || solData.message || 'Nenhum USDT pendente nas carteiras de depósito.');
      }
    } catch (err: any) {
      addToast('error', 'Erro de rede: ' + err.message);
    } finally {
      setSweepingUsers(prev => ({ ...prev, [userId]: false }));
    }
  };

  const handleAdminForceSweep = async () => {
    const addr = sweepSourceWallet.trim();
    if (!addr) {
      setSweepResult({ error: 'Informe o endereço de origem.' });
      return;
    }
    const isTron = /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(addr);
    setSweepLoading(true);
    setSweepResult(null);
    try {
      const body: Record<string, string> = { action: 'admin-force-sweep', sourceWallet: addr };
      if (sweepCreditUser.trim()) body.creditUserId = sweepCreditUser.trim();
      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSweepResult({
          success: true,
          amount: data.amount,
          txHash: data.txHash,
          network: data.network || (isTron ? 'tron' : 'solana'),
          gasTopUpTrx: data.gasTopUpTrx
        });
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
    const addr = sweepSourceWallet.trim();
    if (!addr) return;
    const isTron = /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(addr);
    setSweepChecking(true);
    setSweepCheckedBalance(null);
    try {
      const action = isTron ? 'get-tron-balance' : 'get-solana-balance';
      const res = await fetch(`/api/rain-gateway?action=${action}&address=${encodeURIComponent(addr)}`);
      if (res.ok) {
        const data = await res.json();
        setSweepCheckedBalance({
          usdt: data.usdt || 0,
          trx: isTron ? (data.trx || 0) : undefined,
          network: isTron ? 'tron' : 'solana',
          address: addr
        });
      } else {
        setSweepCheckedBalance({ usdt: -1, network: isTron ? 'tron' : 'solana', address: addr });
      }
    } catch {
      setSweepCheckedBalance({ usdt: -1, network: isTron ? 'tron' : 'solana', address: addr });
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
    for (const u of users) {
      if (u.id) map[u.id] = u;
      if (u.rain_user_id) map[u.rain_user_id] = u;
    }
    return map;
  }, [users]);

  const getUserIdentity = (u: any) => {
    if (!u) return { fullName: '', handle: '', email: '' };
    const kd = u.kyc_data || {};
    const fullName = (
      u.fullName ||
      kd.fullName ||
      kd.name ||
      [kd.firstName, kd.lastName].filter(Boolean).join(' ')
    ).trim();
    const rawHandle = (u.username || kd.username || kd.telegram_username || '').trim().replace(/^@+/, '');
    const handle = rawHandle ? `@${rawHandle}` : '';
    const email = (kd.real_email || kd.email || u.email || '').trim();
    return { fullName, handle, email };
  };

  const getEntryUser = (je: any) => {
    for (const leg of je.entries || []) {
      if (leg.accountId?.startsWith('user_')) {
        const id = leg.accountId.slice(5);
        const u = userById[id];
        if (u) return { user: u, rawId: id, ...getUserIdentity(u) };
        return { user: null, rawId: id, fullName: '', handle: '', email: '' };
      }
    }
    return null;
  };

  const accountLabel = (accountId: string) => {
    if (accountId === 'treasury') return 'Tesouraria';
    if (accountId === 'processor') return 'Processadora Visa Oficial';
    if (accountId?.startsWith('user_')) {
      const id = accountId.slice(5);
      const u = userById[id];
      if (!u) return `Cliente ${shortAddr(id, 8, 4)}`;
      const { fullName, handle, email } = getUserIdentity(u);
      const parts = [fullName, handle, email].filter(Boolean);
      return parts.length > 0 ? parts.join(' · ') : `Cliente ${shortAddr(id, 8, 4)}`;
    }
    return accountId;
  };

  const explainLeg = (leg: any) => {
    const isDebit = leg.amount > 0;
    const isUser = leg.accountId?.startsWith('user_');
    const isTreasury = leg.accountId === 'treasury';
    const isProcessor = leg.accountId === 'processor';

    if (isUser) {
      if (leg.book === 'due') return isDebit ? 'Desconta do saldo disponível do cliente' : 'Credita saldo disponível para o cliente';
      if (leg.book === 'card_pending') return isDebit ? 'Reserva valor em Hold no cartão' : 'Libera/encerra reserva antiga (Hold)';
      if (leg.book === 'card_posted') return isDebit ? 'Registra compra confirmada definitivamente' : 'Estorna compra confirmada no cartão';
      if (leg.book === 'fees') return isDebit ? 'Cobra taxa de serviço do cliente' : 'Devolve taxa cobrada ao cliente';
    }
    if (isTreasury) {
      if (leg.book === 'treasury_cash') return isDebit ? 'Entra USDT no caixa da Tesouraria' : 'Sai USDT do caixa da Tesouraria';
      if (leg.book === 'fees') return isDebit ? 'Estorna/libera previsão de taxa' : 'Receita de taxa ganha pela plataforma';
    }
    if (isProcessor) {
      if (leg.book === 'processor_auth') return isDebit ? 'Encerra reserva pendente na Visa' : 'Abre reserva pendente na Visa';
      if (leg.book === 'processor_cash') return isDebit ? 'Devolve/reembolsa para o Colateral Visa' : 'Debita do Colateral Visa para pagar a loja';
    }
    return isDebit ? 'Lançamento a débito nesta conta' : 'Lançamento a crédito nesta conta';
  };

  const explainEntrySummary = (je: any) => {
    const desc = (je.description || '').toLowerCase();
    const legs = je.entries || [];
    const postedLeg = legs.find((l: any) => l.accountId?.startsWith('user_') && l.book === 'card_posted');
    const feeRevenueLeg = legs.find((l: any) => l.accountId === 'treasury' && l.book === 'fees' && l.amount < 0);
    const pendingDebitLeg = legs.find((l: any) => l.accountId?.startsWith('user_') && l.book === 'card_pending' && l.amount > 0);
    const depositLeg = legs.find((l: any) => l.accountId?.startsWith('user_') && l.book === 'due' && l.amount < 0);
    const withdrawLeg = legs.find((l: any) => l.accountId === 'treasury' && l.book === 'treasury_cash' && l.amount < 0);

    if (desc.includes('consolidada') || je.externalTxId?.startsWith('clear_')) {
      const purchaseVal = postedLeg ? Math.abs(postedLeg.amount) : 0;
      const feeVal = feeRevenueLeg ? Math.abs(feeRevenueLeg.amount) : 0;
      const totalClient = Number((purchaseVal + feeVal).toFixed(2));
      return {
        title: 'Compra confirmada pela Visa (Liquidação em 2 etapas)',
        detail: 'A reserva temporária (Hold) foi encerrada e a compra foi lançada em definitivo: o valor da loja saiu do Colateral Visa e a taxa virou receita da plataforma.',
        chips: [
          { label: 'Compra na loja', value: `${fmt(purchaseVal)} USDT`, tone: 'info' },
          { label: 'Taxa da empresa', value: `${fmt(feeVal)} USDT`, tone: 'brand' },
          { label: 'Total real cobrado', value: `${fmt(totalClient)} USDT`, tone: 'pos' }
        ],
        note: `Por que a soma contábil da tabela dá ${fmt(entryAmount(je))} USDT? Porque este lançamento junta 2 movimentos: (1) libera a reserva antiga (~${fmt(totalClient)} USDT) e (2) registra a compra definitiva (${fmt(totalClient)} USDT).`
      };
    }
    if (desc.includes('auth hold')) {
      const holdVal = pendingDebitLeg ? pendingDebitLeg.amount : entryAmount(je);
      return {
        title: 'Autorização em tempo real na maquininha (Hold)',
        detail: 'O saldo do cliente foi bloqueado temporariamente para garantir a compra. O dinheiro ainda não saiu do Colateral até a Visa enviar a confirmação final.',
        chips: [{ label: 'Valor retido', value: `${fmt(holdVal)} USDT`, tone: 'warn' }],
        note: null
      };
    }
    if (desc.includes('reversão') || desc.includes('reversao')) {
      return {
        title: 'Estorno / Cancelamento de reserva (Hold liberado)',
        detail: 'A compra não foi concluída ou foi cancelada antes da liquidação. O valor reservado e a taxa voltaram 100% para o saldo disponível do cliente.',
        chips: [{ label: 'Valor devolvido', value: `${fmt(entryAmount(je))} USDT`, tone: 'pos' }],
        note: null
      };
    }
    if (desc.includes('depósito') || desc.includes('deposito')) {
      const depVal = depositLeg ? Math.abs(depositLeg.amount) : entryAmount(je);
      return {
        title: 'Entrada de depósito confirmada',
        detail: 'Os fundos entraram na Tesouraria da empresa e o mesmo valor ficou imediatamente disponível na conta do cliente.',
        chips: [{ label: 'Creditado ao cliente', value: `${fmt(depVal)} USDT`, tone: 'pos' }],
        note: null
      };
    }
    if (desc.includes('saque')) {
      const sentVal = withdrawLeg ? Math.abs(withdrawLeg.amount) : entryAmount(je);
      const feeVal = feeRevenueLeg ? Math.abs(feeRevenueLeg.amount) : 0;
      return {
        title: 'Transferência / Saque on-chain enviado',
        detail: 'O valor principal saiu do caixa da Tesouraria para a carteira externa do cliente e a taxa cobrada ficou como receita da plataforma.',
        chips: [
          { label: 'Enviado on-chain', value: `${fmt(sentVal)} USDT`, tone: 'info' },
          ...(feeVal > 0 ? [{ label: 'Taxa retida (lucro)', value: `${fmt(feeVal)} USDT`, tone: 'brand' }] : [])
        ],
        note: null
      };
    }
    return {
      title: 'Movimentação contábil de partidas dobradas',
      detail: 'Todo lançamento registra de onde o valor saiu (Crédito) e para onde foi (Débito), garantindo fechamento exato em zero.',
      chips: [],
      note: null
    };
  };

  const entries: any[] = useMemo(() => {
    const list = (ledgerAudit?.journalEntries || []).filter((je: any) => {
      const desc = String(je?.description || '');
      const ref = String(je?.externalTxId || '');
      if (
        /^\[[A-Z0-9_]+_JSON(?:[:\]])/.test(desc) ||
        ref.startsWith('invites_registry_') ||
        ref.startsWith('user_prefs_') ||
        ref.startsWith('platform_settings_')
      ) {
        return false;
      }
      return true;
    });
    list.sort((a: any, b: any) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    return list;
  }, [ledgerAudit]);

  const extractDescDest = (desc: string) => {
    const m = (desc || '').match(/Destino:\s*([1-9A-HJ-NP-Za-km-z]{32,44})(?:\s*\((TRON|Solana)\))?/i);
    if (!m) return null;
    const address = m[1];
    const netHint = m[2]?.toLowerCase();
    const network: 'tron' | 'solana' = netHint === 'tron' || (address.startsWith('T') && address.length === 34) ? 'tron' : 'solana';
    return { destination: address, network };
  };

  const getWithdrawDestination = (je: any) => {
    const fromDesc = extractDescDest(je.description || '');
    if (fromDesc) return fromDesc;
    if (je.externalTxId && txDestinations[je.externalTxId]) {
      return txDestinations[je.externalTxId];
    }
    return null;
  };

  // Resolve on-chain destination wallet for historical withdrawals (audit trail)
  useEffect(() => {
    let cancelled = false;
    const toResolve = entries.filter((je) => {
      if (classifyEntry(je.description) !== 'withdraw') return false;
      if (extractDescDest(je.description || '')) return false;
      const h = je.externalTxId || '';
      if (!h || txDestinations[h]) return false;
      return /^[a-fA-F0-9]{64}$/.test(h) || /^[1-9A-HJ-NP-Za-km-z]{60,}$/.test(h);
    });
    if (toResolve.length === 0) return;

    (async () => {
      for (const je of toResolve) {
        if (cancelled) break;
        const h = je.externalTxId;
        try {
          const res = await fetch(`/api/rain-gateway?action=get-tx-destination&txHash=${encodeURIComponent(h)}`);
          if (res.ok) {
            const data = await res.json();
            if (!cancelled && data.destination) {
              setTxDestinations((prev) => ({
                ...prev,
                [h]: { destination: data.destination, network: data.network || null }
              }));
            }
          }
        } catch {}
      }
    })();

    return () => { cancelled = true; };
  }, [entries]);

  const entryAmount = (je: any) => {
    const legs: any[] = je.entries || [];
    // Em liquidações de cartão (Compra consolidada), o lançamento encerra o Hold e registra a compra definitiva
    // no mesmo bloco; exibe o valor real cobrado do cliente (card_posted + taxa) em vez do dobro contábil.
    const hasCardPosted = legs.some((l) => l.book === 'card_posted' && String(l.accountId || '').startsWith('user_'));
    const hasCardPending = legs.some((l) => l.book === 'card_pending' && String(l.accountId || '').startsWith('user_'));
    if (hasCardPosted && hasCardPending) {
      const realCharge = legs
        .filter((l) => String(l.accountId || '').startsWith('user_') && (l.book === 'card_posted' || l.book === 'fees') && l.amount > 0)
        .reduce((acc, l) => acc + l.amount, 0);
      if (realCharge > 0) return realCharge;
    }
    return legs.reduce((acc: number, l: any) => acc + (l.amount > 0 ? l.amount : 0), 0);
  };

  const entryBalanced = (je: any) =>
    Math.abs((je.entries || []).reduce((acc: number, l: any) => acc + l.amount, 0)) < 0.0001;

  const allBalanced = entries.every(entryBalanced);

  const filteredEntries = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return entries.filter((je) => {
      const desc = String(je.description || '');
      if (
        desc.startsWith('[PLATFORM_SETTINGS_JSON]') ||
        desc.startsWith('[BIZ_LEDGER_JSON]') ||
        desc.startsWith('[BIZ_ARCHIVE_JSON]') ||
        desc.startsWith('[BIZ_AU_CONSENT_JSON]') ||
        desc.startsWith('[ABASTECIMENTO]') ||
        desc.startsWith('[AUTOPILOT]') ||
        desc.startsWith('[BACKUP_KEY_ACCESS]')
      ) {
        return false;
      }
      if (ledgerKind !== 'all' && classifyEntry(je.description) !== ledgerKind) return false;
      if (!q) return true;
      const entryOwner = getEntryUser(je);
      const destInfo = getWithdrawDestination(je);
      const haystack = [
        je.description,
        je.id,
        je.externalTxId,
        destInfo?.destination,
        entryOwner?.fullName,
        entryOwner?.handle,
        entryOwner?.email,
        ...(je.entries || []).map((l: any) => `${l.accountId} ${accountLabel(l.accountId)}`)
      ].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(q);
    });
  }, [entries, ledgerSearch, ledgerKind, userById, txDestinations]);

  const totalDebits = filteredEntries.reduce((acc, je) => acc + entryAmount(je), 0);

  const [userCreatedFilter, setUserCreatedFilter] = useState<'all' | 'today' | '7d' | '30d' | '90d'>('all');
  const [userSort, setUserSort] = useState<'newest' | 'oldest' | 'balance'>('newest');

  const filteredUsers = users.filter(u => {
    const q = searchTerm.toLowerCase();
    const cleanQ = q.startsWith('@') ? q.slice(1) : q;
    const kd = u.kyc_data || {};
    const matches =
      (u.email || '').toLowerCase().includes(q) ||
      (kd.real_email || '').toLowerCase().includes(q) ||
      (u.username || '').toLowerCase().includes(cleanQ) ||
      (kd.telegram_username || '').toLowerCase().includes(cleanQ) ||
      (u.fullName || '').toLowerCase().includes(q) ||
      (u.rain_user_id || '').toLowerCase().includes(q) ||
      (kd.solana_deposit_address || '').toLowerCase().includes(q) ||
      (kd.tron_deposit_address || '').toLowerCase().includes(q) ||
      (u.id || '').toLowerCase().includes(q);
    if (!matches) return false;

    if (userCreatedFilter !== 'all') {
      const createdMs = u.created_at ? new Date(u.created_at).getTime() : 0;
      if (!createdMs || Number.isNaN(createdMs)) return false;
      const now = Date.now();
      if (userCreatedFilter === 'today') {
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);
        if (createdMs < startOfDay.getTime()) return false;
      } else if (userCreatedFilter === '7d' && now - createdMs > 7 * 86400000) return false;
      else if (userCreatedFilter === '30d' && now - createdMs > 30 * 86400000) return false;
      else if (userCreatedFilter === '90d' && now - createdMs > 90 * 86400000) return false;
    }

    if (kycFilter === 'all') return true;
    if (kycFilter === 'OTHER') return u.kyc_status !== 'APPROVED' && u.kyc_status !== 'PENDING';
    return u.kyc_status === kycFilter;
  }).sort((a, b) => {
    if (userSort === 'balance') return (Number(b.balance) || 0) - (Number(a.balance) || 0);
    const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
    const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
    return userSort === 'oldest' ? ta - tb : tb - ta;
  });

  const cardsByUserId = useMemo(() => {
    const map: Record<string, any[]> = {};
    for (const c of allCards) {
      const ownerId = c.owner?.id;
      const rainUid = c.userId || c.owner?.rain_user_id;
      if (ownerId) {
        map[ownerId] = map[ownerId] || [];
        map[ownerId].push(c);
      }
      if (rainUid && rainUid !== ownerId) {
        map[rainUid] = map[rainUid] || [];
        map[rainUid].push(c);
      }
    }
    return map;
  }, [allCards]);

  const filteredCards = useMemo(() => {
    const q = cardSearch.trim().toLowerCase();
    const cleanQ = q.startsWith('@') ? q.slice(1) : q;
    return allCards.filter((c) => {
      const st = (c.status || '').toLowerCase();
      const isCanceled = st === 'canceled' || st === 'cancelled' || st === 'terminated';
      if (cardStatusFilter === 'all' && isCanceled) return false;
      if (cardStatusFilter === 'canceled' && !isCanceled) return false;
      if (cardStatusFilter !== 'all' && cardStatusFilter !== 'canceled' && st !== cardStatusFilter) return false;
      if (!q) return true;
      const haystack = [
        c.id,
        c.last4,
        c.userId,
        c.type,
        c.owner?.fullName,
        c.owner?.username,
        c.owner?.email,
        c.owner?.accountEmail,
        c.owner?.id
      ].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(q) || haystack.includes(cleanQ);
    });
  }, [allCards, cardSearch, cardStatusFilter]);

  const totalCardDeclined = useMemo(
    () => allCards.reduce((acc, c) => acc + (c.stats?.declinedCount || 0), 0),
    [allCards]
  );

  const kycApproved = users.filter(u => u.kyc_status === 'APPROVED').length;
  const kycPending = users.filter(u => u.kyc_status === 'PENDING').length;
  const withCard = cardsLoaded
    ? users.filter(u => (cardsByUserId[u.id] || cardsByUserId[u.rain_user_id] || []).length > 0).length
    : users.filter(u => u.kyc_status === 'APPROVED' && !!u.rain_user_id).length;
  const clientsAvailable = users.reduce((acc, u) => acc + (u.balance?.available || 0), 0);

  // ── Multi-currency Treasury & Reconciliation Calculations (Single Source of Truth) ──
  const recon = useMemo(() => computeTreasuryReconciliation({
    journalEntries: ledgerAudit?.journalEntries || [],
    usersAvailableSum: users.length > 0 ? clientsAvailable : null,
    tron: { usdt: adminTronBalances.usdt, trx: adminTronBalances.trx, loaded: adminTronLoaded },
    solana: { usdt: adminBalances.usdt, sol: adminBalances.sol, loaded: adminBalancesLoaded },
    baseCollateral,
    solQuote: solPriceQuote,
    liquidityPolicy: policy
  }), [ledgerAudit, users.length, clientsAvailable, adminTronBalances, adminTronLoaded, adminBalances, adminBalancesLoaded, baseCollateral, solPriceQuote, treasuryPolicyState, platformSettings.treasury]);

  const treasuryDisplay = getTreasuryDisplay(treasuryPolicyState?.snapshot ?? null, policy, {
    solanaUsdt: adminBalancesLoaded ? adminBalances.usdt : null,
    tronUsdt: adminTronLoaded ? adminTronBalances.usdt : null,
    baseCollateralUsd: baseCollateral.loaded ? baseCollateral.totalUsd : null,
    solanaOperational: adminBalances.sol >= 0.003,
    tronOperational: adminTronBalances.trx >= 15,
  }, policyClock);
  const totalOnChainUsdt = treasuryDisplay.cashUsd;
  const hasValidQuote = recon.hasValidQuote && solPriceQuote !== null;
  const solGasReserve = recon.solGasReserve;
  const solNetAvailable = recon.solNetAvailable;
  const solValueUsdt = recon.solValueUsdt;
  const solNetValueUsdt = recon.solNetValueUsdt;
  const solExposure = recon.solExposurePct;

  const netClientLiability = treasuryPolicyState?.snapshot.withdrawalLiabilityUsd ?? recon.ledger.netClientLiability;
  const totalClientCommitment = liquidityNow?.obligationsUsd ?? recon.ledger.totalClientCommitment;
  const globalTreasuryEquity = treasuryDisplay.assetsUsd;
  const globalCoverage = treasuryDisplay.solvencyPct;
  const globalDiff = treasuryDisplay.equityUsd;
  const globalTone = globalCoverage === null ? 'muted' : globalCoverage >= 100 ? 'pos' : globalCoverage >= 90 ? 'warn' : 'neg';
  const withdrawalCoverage = treasuryDisplay.coveragePct;
  const withdrawalSurplus = treasuryDisplay.surplusUsd;
  const operationalSafetyBuffer = liquidityNow ? liquidityNow.idealReserveUsd - netClientLiability : 0;
  const requiredUsdtWithBuffer = liquidityNow?.idealReserveUsd ?? 0;
  const safeTransferableUsdt = liquidityNow?.valid ? liquidityNow.maxIdealTransferUsd : null;
  const collateralCushion = recon.collateralCushion;
  const collateralCoveragePct = recon.collateralCoveragePct;
  const collateralMultiple = recon.collateralMultiple;
  const collateralShortfallToTarget = liquidityNow?.valid ? liquidityNow.collateralShortfallUsd : null;
  const strongerNetwork = recon.strongerNetwork;
  const strongerNetworkFull = recon.strongerNetworkFull;
  const strongerBalance = recon.strongerBalance;
  const strongerPct = recon.strongerPct;
  const cardTpV = recon.cardTpV;
  const tronSharePct = recon.tronSharePct;
  const solanaSharePct = recon.solanaSharePct;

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
  const KycPill = ({ status, kycData }: { status: string; kycData?: any }) => {
    const s = (status || '').toUpperCase().trim();
    const kd = kycData || {};
    const hasStartedSumsub = Boolean(kd.sumsub_applicant_id || kd.sumsub_review_status);
    if (s === 'APPROVED') return <span className="adm-pill bg-pos t-pos"><ShieldCheck size={11} /> Approved</span>;
    if (s === 'NEEDS_INFORMATION') return <span className="adm-pill bg-warn t-warn">Needs Information</span>;
    if (s === 'NEEDS_VERIFICATION' || !s || s === 'NOT_STARTED' || s === 'INIT') {
      if (hasStartedSumsub) {
        return <span className="adm-pill bg-warn t-warn">Iniciou (incompleto)</span>;
      }
      return <span className="adm-pill bg-muted t-muted">Não iniciado</span>;
    }
    if (s === 'MANUAL_REVIEW') return <span className="adm-pill bg-warn t-warn">Manual Review</span>;
    if (s === 'PENDING') return <span className="adm-pill bg-warn t-warn">Em análise</span>;
    return <span className="adm-pill bg-neg t-neg">Denied</span>;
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
    metrics: { section: 'Operação', title: 'Métricas & Metas' },
    users: { section: 'Operação', title: 'Clientes' },
    kyc: { section: 'Operação', title: 'Verificação KYC' },
    invites: { section: 'Operação', title: 'Afiliados & Convites' },
    partners: { section: 'Operação', title: 'Representantes Comerciais' },
    cards: { section: 'Operação', title: 'Cartões Visa' },
    global_accounts: { section: 'Operação', title: 'Contas Globais (USD)' },
    earn_vault: { section: 'Tesouraria', title: 'Cofre USD' },
    consumption: { section: 'Operação', title: 'Consumo · Inteligência' },
    ledger: { section: 'Operação', title: 'Livro-razão' },
    support: { section: 'Operação', title: 'Atendimento 24/7' },
    treasury: { section: 'Tesouraria', title: 'Tesouraria e liquidez' },
    refill: { section: 'Tesouraria', title: 'Abastecimento' },
    'refill-history': { section: 'Tesouraria · Abastecimento', title: 'Histórico' },
    settings: { section: 'Sistema', title: 'Configurações' }
  };

  const goHome = (e: React.MouseEvent) => {
    e.preventDefault();
    window.history.pushState({}, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  // Exporta exclusivamente os dados da Visão Geral em um relatório PDF tabelado, auditável e com data/hora
  const exportOverviewPdf = () => {
    const now = new Date();
    const dateStr = now.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const timeStr = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const fileStamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}h${String(now.getMinutes()).padStart(2, '0')}`;
    const solQuoteStr = hasValidQuote
      ? `$${fmt(solPriceQuote.price, 2)} USD/SOL (${solPriceQuote.source.toUpperCase()} às ${new Date(solPriceQuote.timestamp).toLocaleTimeString('pt-BR')})`
      : 'Indisponível no momento';

    const gasBadge = recon.rules.gasStatus === 'OK'
      ? { cls: 'pos', label: 'APROVADO' }
      : recon.rules.gasStatus === 'CRITICO'
        ? { cls: 'neg', label: 'CRÍTICO' }
        : recon.rules.gasStatus === 'REPOR_GAS'
          ? { cls: 'warn', label: 'REPOR GÁS' }
          : { cls: 'warn', label: 'PENDENTE' };

    const solDepositsRows = solDeposits.length === 0
      ? `<tr><td colspan="7" style="text-align:center;color:#64748b;">Nenhum depósito em SOL convertido no histórico.</td></tr>`
      : solDeposits.map((dep, i) => `
          <tr>
            <td>#${i + 1} · ${fmtDateTime(dep.timestamp)}</td>
            <td class="num">${fmt(dep.originalSol, 4)} SOL</td>
            <td class="num">$${fmt(dep.entryRate, 2)} / SOL</td>
            <td class="num"><strong>$${fmt(dep.creditedUsdt)} USDT</strong></td>
            <td class="num">${hasValidQuote ? `$${fmt(solPriceQuote.price, 2)} / SOL` : '—'}</td>
            <td class="num">${dep.currentMarketValue !== null ? `$${fmt(dep.currentMarketValue)} USDT` : '—'}</td>
            <td class="num ${dep.pnl !== null && dep.pnl < 0 ? 'neg' : 'pos'}"><strong>${dep.pnl !== null ? `${dep.pnl >= 0 ? '+' : ''}$${fmt(dep.pnl)} USDT` : '—'}</strong></td>
          </tr>
        `).join('');

    const recentRows = entries.slice(0, 8).map((je) => {
      const kind = classifyEntry(je.description);
      const meta = KIND_META[kind];
      const owner = getEntryUser(je);
      const clientLabel = owner
        ? `${owner.fullName || 'Sem nome'} (${owner.handle || '@sem-arroba'}) · ${owner.email || shortAddr(owner.rawId, 6, 4)}`
        : 'Operação interna / Tesouraria';
      return `
        <tr>
          <td>${fmtDateTime(je.timestamp)}</td>
          <td><strong>${meta.label}</strong></td>
          <td>${je.description}</td>
          <td>${clientLabel}</td>
          <td class="num"><strong>$${fmt(entryAmount(je))} USDT</strong></td>
        </tr>
      `;
    }).join('');

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>KorePay_Relatorio_Visao_Geral_${fileStamp}</title>
  <style>
    @page { size: A4 portrait; margin: 11mm 12mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 0;
      font-size: 10.5px;
      line-height: 1.45;
    }
    .toolbar {
      background: #0f172a;
      color: #f8fafc;
      padding: 10px 18px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 2px solid #ff5e00;
      margin-bottom: 14px;
    }
    .toolbar-btn {
      background: #ff5e00;
      color: #fff;
      border: 0;
      padding: 7px 14px;
      border-radius: 6px;
      font-weight: 700;
      font-size: 12px;
      cursor: pointer;
    }
    .toolbar-btn.sec {
      background: transparent;
      border: 1px solid #475569;
      color: #cbd5e1;
      margin-left: 8px;
    }
    @media print {
      .toolbar { display: none !important; }
    }
    .page { max-width: 100%; margin: 0 auto; }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 10px;
      margin-bottom: 12px;
    }
    .brand { font-size: 18px; font-weight: 900; letter-spacing: -0.5px; color: #0f172a; }
    .brand span { color: #ff5e00; }
    .doc-title { font-size: 13px; font-weight: 800; margin-top: 2px; color: #1e293b; }
    .doc-sub { font-size: 10px; color: #475569; margin-top: 2px; }
    .meta-box {
      text-align: right;
      font-size: 9.8px;
      color: #334155;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 6px 10px;
    }
    .meta-box div { margin-bottom: 2px; }
    .meta-box div:last-child { margin-bottom: 0; }
    .section { margin-bottom: 13px; break-inside: avoid; }
    .sec-head {
      background: #0f172a;
      color: #ffffff;
      font-weight: 800;
      font-size: 10.5px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      padding: 5px 9px;
      border-radius: 4px 4px 0 0;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .sec-head span.sub { font-weight: 500; font-size: 9.5px; color: #cbd5e1; text-transform: none; letter-spacing: 0; }
    table {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid #cbd5e1;
      font-size: 10px;
    }
    th {
      background: #f1f5f9;
      color: #334155;
      font-weight: 800;
      text-align: left;
      padding: 5px 8px;
      border-bottom: 1px solid #cbd5e1;
      border-right: 1px solid #e2e8f0;
      font-size: 9.5px;
      text-transform: uppercase;
    }
    td {
      padding: 5.5px 8px;
      border-bottom: 1px solid #e2e8f0;
      border-right: 1px solid #e2e8f0;
      vertical-align: top;
      color: #1e293b;
    }
    tr:last-child td { border-bottom: 0; }
    th:last-child, td:last-child { border-right: 0; }
    .num { font-family: "SFMono-Regular", Menlo, Consolas, monospace; text-align: right; white-space: nowrap; }
    .pos { color: #15803d; }
    .neg { color: #be123c; }
    .info { color: #0369a1; }
    .warn { color: #b45309; }
    .note-box {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-left: 3px solid #ff5e00;
      padding: 7px 10px;
      font-size: 9.8px;
      color: #334155;
      margin-top: 5px;
      border-radius: 0 4px 4px 0;
    }
    .foot {
      margin-top: 14px;
      padding-top: 8px;
      border-top: 1px solid #cbd5e1;
      display: flex;
      justify-content: space-between;
      font-size: 9px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div>
      <strong>Relatório de Auditoria & Visão Geral pronto para PDF</strong> · Escolha <em>"Salvar como PDF"</em> na janela de impressão.
    </div>
    <div>
      <button class="toolbar-btn" onclick="window.print()">Salvar como PDF / Imprimir</button>
      <button class="toolbar-btn sec" onclick="window.close()">Fechar</button>
    </div>
  </div>

  <div class="page">
    <div class="header">
      <div>
        <div class="brand">Kore<span>Pay</span> · Tesouraria & Conciliação</div>
        <div class="doc-title">Relatório Executivo de Visão Geral, Liquidez e Conciliação Auditável (3 Cofres)</div>
        <div class="doc-sub">Documento tabelado de conciliação on-chain (Solana, TRON e Base) vs. obrigações do livro-razão</div>
      </div>
      <div class="meta-box">
        <div><strong>Data e Hora da Emissão:</strong> ${dateStr} às ${timeStr}</div>
        <div><strong>Emitido por:</strong> ${userWallet.email || 'Administrador'}</div>
        <div><strong>Cotação Unitária SOL:</strong> ${solQuoteStr}</div>
      </div>
    </div>

    <!-- 1. OS 4 PILARES CONTÁBEIS -->
    <div class="section">
      <div class="sec-head">
        <span>1. Os 4 Pilares Contábeis da Visão Geral</span>
        <span class="sub">Separação estrita entre solvência, caixa sacável, colateral e receita</span>
      </div>
      <table>
        <thead>
          <tr>
            <th style="width:22%">Pilar Contábil</th>
            <th style="width:15%;text-align:right">Valor Atual</th>
            <th style="width:14%;text-align:right">Cobertura / Status</th>
            <th style="width:49%">Fórmula, Base de Cálculo e O Que Significa</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>1. Solvência Patrimonial Global (3 Cofres)</strong></td>
            <td class="num"><strong>$${globalTreasuryEquity !== null ? fmt(globalTreasuryEquity) : '—'} USD</strong></td>
            <td class="num pos"><strong>${globalCoverage !== null ? `${fmt(globalCoverage, 1)}%` : '—'}</strong><br/>(${globalDiff !== null ? `${globalDiff >= 0 ? '+' : ''}$${fmt(globalDiff)}` : '—'})</td>
            <td>Soma os ativos reais nos 3 cofres (TRON $${fmt(adminTronBalances.usdt)} + Solana $${fmt(adminBalances.usdt)} + SOL $${solValueUsdt !== null ? fmt(solValueUsdt) : '—'} + Base $${fmt(baseCollateral.totalUsd)}) frente ao compromisso total com clientes ($${fmt(totalClientCommitment)}).</td>
          </tr>
          <tr>
            <td><strong>2. Liquidez Sacável Imediata (Solana + TRON)</strong></td>
            <td class="num"><strong>${totalOnChainUsdt !== null ? `$${fmt(totalOnChainUsdt)} USDT` : '—'}</strong></td>
            <td class="num pos"><strong>${withdrawalCoverage !== null ? `${fmt(withdrawalCoverage, 1)}%` : '—'}</strong><br/>(${withdrawalSurplus !== null ? `${withdrawalSurplus >= 0 ? '+' : ''}$${fmt(withdrawalSurplus)} USDT` : '—'})</td>
            <td>Considera exclusivamente o USDT livre nos Cofres 1 e 2 (${totalOnChainUsdt !== null ? `$${fmt(totalOnChainUsdt)}` : '—'}) contra o saldo disponível para saque imediato dos clientes ($${fmt(netClientLiability)}). Não mistura o colateral preso na Base nem o SOL.</td>
          </tr>
          <tr>
            <td><strong>3. Colateral Visa Comprometido (Base · Rain)</strong></td>
            <td class="num info"><strong>${baseCollateral.loaded ? `$${fmt(baseCollateral.totalUsd)} USDC` : '—'}</strong></td>
            <td class="num ${collateralCushion !== null && collateralCushion >= 0 ? 'pos' : 'neg'}"><strong>${collateralCoveragePct !== null ? `${fmt(collateralCoveragePct, 0)}% dos holds` : '—'}</strong><br/>(${collateralCushion !== null ? `${collateralCushion >= 0 ? '+' : ''}$${fmt(collateralCushion)} folga` : '—'})</td>
            <td>Saldo depositado no contrato inteligente da Rain na rede Base para garantir aprovações de cartão. Cobre os holds ativos ($${fmt(balances.cardPending)}) com folga de ${collateralCushion !== null ? `${collateralCushion >= 0 ? '+' : ''}$${fmt(collateralCushion)} USDC` : '—'}. Total já liquidado no livro: $${fmt(balances.cardPosted)}.</td>
          </tr>
          <tr>
            <td><strong>4. Receita Operacional Realizada (Tarifas)</strong></td>
            <td class="num pos"><strong>+$${fmt(balances.fees)} USDT</strong></td>
            <td class="num">Já inclusa no caixa</td>
            <td>Lucro realizado com tarifas de saques e cartões. <strong>Atenção contábil:</strong> este valor já foi abatido do saldo dos clientes e o USDT correspondente já está dentro dos ${totalOnChainUsdt !== null ? `$${fmt(totalOnChainUsdt)} USDT` : '—'} dos Cofres 1 e 2 (não somar em duplicidade).</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 2. ARQUITETURA DETALHADA DOS 3 COFRES ON-CHAIN -->
    <div class="section">
      <div class="sec-head">
        <span>2. Posição Detalhada dos 3 Cofres em Custódia (On-Chain)</span>
        <span class="sub">Saldos verificados diretamente nas blockchains TRON, Solana e Base</span>
      </div>
      <table>
        <thead>
          <tr>
            <th style="width:20%">Cofre / Rede</th>
            <th style="width:16%;text-align:right">Saldo Principal</th>
            <th style="width:18%;text-align:right">Ativo Secundário / Gás</th>
            <th style="width:12%;text-align:right">Piso Saque</th>
            <th style="width:34%"> Papel Operacional & Observações</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>Cofre 1 · Tesouraria TRON</strong><br/><span style="color:#64748b;font-size:9px">${adminTronAddress || 'TRC-20'}</span></td>
            <td class="num"><strong>$${fmt(adminTronBalances.usdt)} USDT</strong><br/><span style="color:#64748b;font-size:9px">(${fmt(tronSharePct, 1)}% do USDT livre)</span></td>
            <td class="num">${fmt(adminTronBalances.trx, 2)} TRX<br/><span style="color:#64748b;font-size:9px">(Meta ideal: ≥ 60 TRX)</span></td>
            <td class="num">$3.50 USDT</td>
            <td>Liquidez principal para depósitos e saques TRC-20. Concentra a maior fatia do caixa livre, sendo a fonte prioritária para futuros aportes no Colateral Base.</td>
          </tr>
          <tr>
            <td><strong>Cofre 2 · Tesouraria Solana</strong><br/><span style="color:#64748b;font-size:9px">${adminSolAddress || userWallet.address || 'SPL'}</span></td>
            <td class="num"><strong>$${fmt(adminBalances.usdt)} USDT</strong><br/><span style="color:#64748b;font-size:9px">(${fmt(solanaSharePct, 1)}% do USDT livre)</span></td>
            <td class="num">${fmt(adminBalances.sol, 4)} SOL (≈ $${solValueUsdt !== null ? fmt(solValueUsdt) : '—'})<br/><span style="color:#64748b;font-size:9px">Livre: ${fmt(solNetAvailable, 4)} SOL ($${solNetValueUsdt !== null ? fmt(solNetValueUsdt) : '—'}) · Gás: ${solGasReserve} SOL</span></td>
            <td class="num">$2.00 USDT</td>
            <td>Liquidez de saques rápidos SPL e recepção de depósitos em SOL convertidos. Exposição cambial em SOL equivale a ${fmt(solExposure, 1)}% da tesouraria on-chain.</td>
          </tr>
          <tr>
            <td><strong>Cofre 3 · Colateral Visa (Rain)</strong><br/><span style="color:#64748b;font-size:9px">${ baseCollateral.address || '0xCa820854233E7afb001F7e7aFE5145a3104C7dae' }</span></td>
            <td class="num info"><strong>${baseCollateral.loaded ? `$${fmt(baseCollateral.totalUsd)} USDC` : '—'}</strong><br/><span style="color:#64748b;font-size:9px">USDC: ${fmt(baseCollateral.usdc)} · USDT: ${fmt(baseCollateral.usdt)}</span></td>
            <td class="num">Holds: $${fmt(balances.cardPending)}<br/><span style="color:#15803d;font-size:9px">Margem contábil vs holds: ${collateralCushion !== null ? `${collateralCushion >= 0 ? '+' : ''}$${fmt(collateralCushion)}` : '—'}</span></td>
            <td class="num">N/A (Liquidação)</td>
            <td>Garantia exigida pela processadora Visa/Rain na rede Base. Cobre ${collateralMultiple !== null ? `${fmt(collateralMultiple, 2)}×` : (balances.cardPending === 0 ? '100% (sem holds)' : '—')} das compras autorizadas pendentes de liquidação.</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 3. DECOMPOSIÇÃO DO PASSIVO, DO SUPERÁVIT E DOS LIMITES DE REBALANCEAMENTO -->
    <div class="section">
      <div class="sec-head">
        <span>3. Conciliação do Passivo, Decomposição do Superávit (+$${globalDiff !== null ? fmt(globalDiff) : '—'}) e Reserva de Saques</span>
        <span class="sub">Demonstração matemática item a item sem dupla contagem</span>
      </div>
      <table>
        <thead>
          <tr>
            <th style="width:32%">Rubrica / Indicador</th>
            <th style="width:16%;text-align:right">Valor (USD / USDT)</th>
            <th style="width:52%">Explicação Contábil e Operacional</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>A. Depósitos Brutos Creditados (Livro-Razão)</strong></td>
            <td class="num">$${fmt(balances.due)} USDT</td>
            <td>Total bruto histórico creditado nas contas dos clientes antes de descontar compras no cartão e tarifas.</td>
          </tr>
          <tr>
            <td><strong>B. (−) Compras Liquidadas & (−) Tarifas Cobradas</strong></td>
            <td class="num neg">−$${fmt(balances.cardPosted + balances.fees)} USDT</td>
            <td>Compras já liquidadas definitivamente no cartão ($${fmt(balances.cardPosted)}) + tarifas de serviço retidas ($${fmt(balances.fees)}).</td>
          </tr>
          <tr>
            <td><strong>C. (−) Retido em Holds de Cartão Ativos</strong></td>
            <td class="num warn">−$${fmt(balances.cardPending)} USDT</td>
            <td>Compras já autorizadas na maquininha e já bloqueadas do saldo disponível do cliente, aguardando liquidação final Visa.</td>
          </tr>
          <tr>
            <td><strong>D. (=) Passivo Exigível p/ Saque Imediato (A − B − C)</strong></td>
            <td class="num"><strong>$${fmt(netClientLiability)} USDT</strong></td>
            <td>Valor máximo exato que todos os clientes juntos podem sacar ou gastar agora.</td>
          </tr>
          <tr>
            <td><strong>E. (=) Compromisso Total c/ Clientes (D + C)</strong></td>
            <td class="num"><strong>$${fmt(totalClientCommitment)} USDT</strong></td>
            <td>Soma do saldo disponível dos clientes ($${fmt(netClientLiability)}) + compras em hold que serão liquidadas na Rain ($${fmt(balances.cardPending)}).</td>
          </tr>
          <tr>
            <td><strong>F. Decomposição do Superávit Contábil (${globalDiff !== null ? `${globalDiff >= 0 ? '+' : ''}$${fmt(globalDiff)}` : '—'})</strong></td>
            <td class="num pos"><strong>${globalDiff !== null ? `${globalDiff >= 0 ? '+' : ''}$${fmt(globalDiff)} USD` : '—'}</strong></td>
            <td><strong>Indicadores separados:</strong> ${withdrawalSurplus !== null ? `${withdrawalSurplus >= 0 ? '+' : ''}$${fmt(withdrawalSurplus)}` : '—'} USDT (excedente no caixa Solana+TRON, já incluindo os $${fmt(balances.fees)} de taxas) + ${collateralCushion !== null ? `${collateralCushion >= 0 ? '+' : ''}$${fmt(collateralCushion)}` : '—'} USDC (margem contábil no Colateral Base) + $${solValueUsdt !== null ? fmt(solValueUsdt) : '—'} USD (posição em SOL). <em>Não é lucro livre para retirada pessoal.</em></td>
          </tr>
          <tr>
            <td><strong>G. Colchão Operacional de Saques (+10%) & Valor Transferível</strong></td>
            <td class="num pos"><strong>${safeTransferableUsdt !== null ? `$${fmt(safeTransferableUsdt)} USDT livres` : '—'}</strong></td>
            <td>Para manter cobertura mínima de <strong>110%</strong> sobre os saques ($${fmt(requiredUsdtWithBuffer)} USDT = $${fmt(netClientLiability)} + colchão de 10% de $${fmt(operationalSafetyBuffer)}), você pode transferir com segurança até <strong>${safeTransferableUsdt !== null ? `$${fmt(safeTransferableUsdt)} USDT` : '—'}</strong> hoje (saindo da ${strongerNetworkFull}, que detém ${fmt(strongerPct, 0)}% do caixa) ou no máximo <strong>${withdrawalSurplus !== null ? `$${fmt(liquidityNow?.maxAuthorizedTransferUsd ?? 0)} USDT` : '—'}</strong> mantendo 100% de cobertura.</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 4. AUDITORIA DE DEPÓSITOS EM SOL E MARK-TO-MARKET -->
    <div class="section">
      <div class="sec-head">
        <span>4. Auditoria de Depósitos Recebidos em SOL e Marcação a Mercado (MtM)</span>
        <span class="sub">Distinção explícita entre cotação unitária de 1 SOL e valor de mercado do lote</span>
      </div>
      <table>
        <thead>
          <tr>
            <th>Data do Depósito</th>
            <th style="text-align:right">Volume do Lote</th>
            <th style="text-align:right">Cotação Entrada (1 SOL)</th>
            <th style="text-align:right">Valor Creditado (Fixo)</th>
            <th style="text-align:right">Cotação Hoje (1 SOL)</th>
            <th style="text-align:right">Valor Hoje do Lote</th>
            <th style="text-align:right">Variação MtM</th>
          </tr>
        </thead>
        <tbody>
          ${solDepositsRows}
        </tbody>
      </table>
    </div>

    <!-- 5. CHECKLIST DE REGRAS DE OURO & RESUMO OPERACIONAL -->
    <div class="section">
      <div class="sec-head">
        <span>5. Checklist das 5 Regras de Ouro (Anti-Prejuízo) & Base Operacional</span>
        <span class="sub">Verificação automática de conformidade no momento da emissão</span>
      </div>
      <table>
        <thead>
          <tr>
            <th style="width:28%">Regra de Segurança</th>
            <th style="width:14%;text-align:right">Métrica Atual</th>
            <th style="width:12%;text-align:right">Status</th>
            <th style="width:46%">Critério Técnico & Ação Recomendada</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>1. Solvência Global ≥ 100%</strong></td>
            <td class="num">${globalCoverage !== null ? `${fmt(globalCoverage, 1)}%` : '—'}</td>
            <td class="num ${globalCoverage !== null && globalCoverage >= 100 ? 'pos' : 'neg'}"><strong>${globalCoverage !== null && globalCoverage >= 100 ? 'APROVADO' : 'ATENÇÃO'}</strong></td>
            <td>A soma dos 3 cofres deve ser sempre ≥ 100% do compromisso total com clientes ($${fmt(totalClientCommitment)}).</td>
          </tr>
          <tr>
            <td><strong>2. Colateral Base ≥ 1,5× Holds</strong></td>
            <td class="num">${collateralMultiple !== null ? `${fmt(collateralMultiple, 2)}× (${fmt(collateralCoveragePct || 0, 0)}%)` : (baseCollateral.loaded ? 'Sem holds' : '—')}</td>
            <td class="num ${recon.rules.collateralStatus === 'APROVADO' || recon.rules.collateralStatus === 'SEM_HOLDS' ? 'pos' : 'warn'}"><strong>${recon.rules.collateralStatus === 'APROVADO' ? 'APROVADO' : recon.rules.collateralStatus === 'SEM_HOLDS' ? 'SEM HOLDS' : recon.rules.collateralStatus === 'PENDENTE' ? 'PENDENTE' : 'REFORÇAR'}</strong></td>
            <td>Meta operacional de spending power calculada com o saldo oficial da Rain e a política configurada.${collateralShortfallToTarget !== null && collateralShortfallToTarget > 0 ? ` Déficit da meta operacional: <strong>+$${fmt(collateralShortfallToTarget)} USDC</strong>.` : ''}</td>
          </tr>
          <tr>
            <td><strong>3. Liquidez de Saques ≥ 110%</strong></td>
            <td class="num">${withdrawalCoverage !== null ? `${fmt(withdrawalCoverage, 1)}%` : '—'}</td>
            <td class="num ${recon.rules.withdrawalLiquidityStatus === 'APROVADO' ? 'pos' : recon.rules.withdrawalLiquidityStatus === 'ACEITAVEL' ? 'info' : 'neg'}"><strong>${recon.rules.withdrawalLiquidityStatus === 'APROVADO' ? 'APROVADO' : recon.rules.withdrawalLiquidityStatus === 'ACEITAVEL' ? 'ACEITÁVEL' : recon.rules.withdrawalLiquidityStatus === 'PENDENTE' ? 'PENDENTE' : 'BAIXO'}</strong></td>
            <td>Manter USDT em Solana+TRON ≥ 110% do passivo disponível para saques ($${fmt(requiredUsdtWithBuffer)} USDT).</td>
          </tr>
          <tr>
            <td><strong>4. Reserva de Gás (TRX / SOL)</strong></td>
            <td class="num">${adminTronLoaded ? fmt(adminTronBalances.trx, 2) : '—'} TRX / ${adminBalancesLoaded ? fmt(adminBalances.sol, 4) : '—'} SOL</td>
            <td class="num ${gasBadge.cls}"><strong>${gasBadge.label}</strong></td>
            <td>Manter ≥ ${GAS_THRESHOLDS.TRX_TARGET_RESERVE} TRX na TRON (mín. operacional ${GAS_THRESHOLDS.TRX_MIN_OPERATIONAL} TRX) e ≥ ${GAS_THRESHOLDS.SOL_TARGET_RESERVE} SOL na Solana para não travar saques nem sweeps automáticos.</td>
          </tr>
          <tr>
            <td><strong>5. Piso de Taxa em Saques</strong></td>
            <td class="num">$3.50 TRON / $2.00 SOL</td>
            <td class="num pos"><strong>ATIVO</strong></td>
            <td>Impede prejuízo operacional com taxas de rede em saques de pequeno valor. Clientes: ${users.length} (${kycApproved} verificados, ${withCard} c/ cartão ativo, TPV cartão: $${fmt(cardTpV)}).</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 6. ÚLTIMAS MOVIMENTAÇÕES DO LIVRO-RAZÃO -->
    <div class="section">
      <div class="sec-head">
        <span>6. Últimas Movimentações Registradas no Livro-Razão</span>
        <span class="sub">Amostra dos lançamentos mais recentes até ${dateStr} ${timeStr}</span>
      </div>
      <table>
        <thead>
          <tr>
            <th style="width:14%">Data / Hora</th>
            <th style="width:12%">Tipo</th>
            <th style="width:32%">Descrição do Lançamento</th>
            <th style="width:28%">Cliente (Nome · @Arroba · E-mail)</th>
            <th style="width:14%;text-align:right">Valor</th>
          </tr>
        </thead>
        <tbody>
          ${recentRows || '<tr><td colspan="5" style="text-align:center">Nenhuma movimentação.</td></tr>'}
        </tbody>
      </table>
    </div>

    <div class="foot">
      <div><strong>KorePay Admin</strong> · Relatório Auditável da Visão Geral</div>
      <div>Gerado em ${dateStr} às ${timeStr} · Dados on-chain verificados em tempo real</div>
    </div>
  </div>

  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 250);
    };
  </script>
</body>
</html>`;

    const win = window.open('', '_blank');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
    } else {
      addToast('info', 'Permita pop-ups no navegador para abrir e salvar o PDF.');
    }
  };

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  return (
    <div className="adm-root">
      <style>{ADMIN_CSS}</style>

      {/* ============================ SIDEBAR ============================ */}
      <aside className={`adm-side ${sidebarCollapsed ? 'collapsed' : ''}`}>
        <div className="adm-brand">
          <img src="/korepay-logo.png" alt="KorePay" style={{ height: '38px', width: 'auto' }} />
        </div>

        <nav className="adm-nav">
          <div className="adm-nav-label">Operação</div>
          <NavBtn tab="overview" icon={<LayoutDashboard size={17} />} label="Visão geral" />
          <NavBtn tab="metrics" icon={<Activity size={17} />} label="Métricas" />
          <NavBtn tab="users" icon={<Users size={17} />} label="Clientes" count={users.length} />
          {(() => {
            const pendingKorepayCount = users.filter((u: any) => {
              const rainOk = String(u.kyc_status || '').toUpperCase().trim() === 'APPROVED';
              if (!rainOk) return false;
              const kda = u.kyc_data?.korepay_card_approval;
              if (kda === 'APPROVED' || kda === 'REJECTED') return false;
              const hasCard = allCards.some(c =>
                !['canceled', 'cancelled', 'terminated'].includes(String(c.status || '').toLowerCase()) &&
                (
                  (u.rain_user_id && (c.rainUserId === u.rain_user_id || c.userId === u.rain_user_id || c.user_id === u.rain_user_id)) ||
                  (u.email && c.userEmail?.toLowerCase() === u.email.toLowerCase()) ||
                  (u.username && c.userHandle?.replace(/^@/, '').toLowerCase() === u.username.replace(/^@/, '').toLowerCase())
                )
              );
              return !hasCard;
            }).length;
            return (
              <NavBtn
                tab="kyc"
                icon={<ShieldCheck size={17} style={pendingKorepayCount > 0 ? { color: '#f59e0b' } : undefined} />}
                label={pendingKorepayCount > 0 ? `KYC (${pendingKorepayCount} pend.)` : 'KYC'}
                count={pendingKorepayCount > 0 ? pendingKorepayCount : undefined}
              />
            );
          })()}
          <NavBtn tab="invites" icon={<Users size={17} />} label="Afiliados & Convites" count={inviteRedemptions.length > 0 ? inviteRedemptions.length : undefined} />
          <div style={{ paddingLeft: 14 }}>
            <NavBtn tab="partners" icon={<ShieldCheck size={15} />} label="Representantes" count={partnersList.length > 0 ? partnersList.length : undefined} />
          </div>
          <NavBtn tab="cards" icon={<CreditCard size={17} />} label="Cartões" count={allCards.filter(c => (c.status || '').toLowerCase() === 'active').length} />
          <NavBtn tab="global_accounts" icon={<CreditCard size={17} />} label="Contas Globais" count={users.filter((u: any) => u.kyc_data?.va_enabled || (u.email || '').toLowerCase() === 'lucas@simoes.tec.br').length} />
          <button
            type="button"
            className="adm-nav-btn"
            onClick={() => {
              window.location.href = '/admin/business/accounts';
            }}
          >
            <Landmark size={17} />
            <span style={{ flex: 1, textAlign: 'left' }}>Contas PJ & Colateral</span>
            <ArrowUpRight size={13} style={{ opacity: 0.55 }} />
          </button>
          <NavBtn tab="earn_vault" icon={<TrendingUp size={17} />} label="Cofre USD" count={users.filter((u: any) => u.kyc_data?.earn_enabled || (u.email || '').toLowerCase() === 'lucas@simoes.tec.br').length} />
          <NavBtn tab="consumption" icon={<Sparkles size={17} />} label="Consumo" />
          <NavBtn tab="ledger" icon={<BookOpen size={17} />} label="Livro-razão" count={entries.length} />
          <NavBtn tab="support" icon={<MessageCircle size={17} />} label="Atendimento 24/7" />
          <div className="adm-nav-label">Tesouraria</div>
          <NavBtn tab="treasury" icon={<Wallet size={17} />} label="Tesouraria e liquidez" />
          <NavBtn tab="refill" icon={<RefreshCw size={17} />} label="Abastecimento" />
          {(activeTab === 'refill' || activeTab === 'refill-history') && (
            <div style={{ paddingLeft: 18, marginTop: -2, marginBottom: 4, borderLeft: '1px solid var(--adm-border)', marginLeft: 18 }}>
              <button
                className={`adm-nav-btn ${activeTab === 'refill-history' ? 'active' : ''}`}
                style={{ fontSize: 12.5, padding: '7px 10px' }}
                onClick={() => setActiveTab('refill-history')}
                title="Histórico de abastecimentos e automações"
              >
                <Activity size={14} />
                <span className="lbl">Histórico</span>
                <span className="adm-nav-count">
                  {entries.filter((e: any) => (e.description || '').startsWith('[ABASTECIMENTO]') || (e.description || '').startsWith('[AUTOPILOT]')).length}
                </span>
              </button>
            </div>
          )}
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
      <main className="adm-main" style={activeTab === 'support' ? { overflow: 'hidden' } : undefined}>
        <header className="adm-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button
              type="button"
              className="adm-btn adm-btn-sm"
              onClick={() => setSidebarCollapsed((v) => !v)}
              title={sidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
              style={{ padding: '7px 9px', color: '#c8cdd6' }}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
            <div>
              <div className="adm-crumb">{PAGE_META[activeTab].section} <ChevronRight size={12} /> {PAGE_META[activeTab].title}</div>
              <h1 className="adm-title">{PAGE_META[activeTab].title}</h1>
            </div>
          </div>
          <div className="adm-top-actions">
            {activeTab === 'support' && (
              <a
                href="https://atendimentokorepay.lovable.app/"
                target="_blank"
                rel="noopener noreferrer"
                className="adm-btn adm-btn-sm"
                style={{ textDecoration: 'none' }}
              >
                <ExternalLink size={13} /> Abrir em nova aba
              </a>
            )}
            <button
              className="adm-btn adm-btn-sm"
              style={{ color: 'var(--muted)', gap: 8 }}
              onClick={() => { setCmdQuery(''); setCmdOpen(true); }}
              title="Busca rápida de clientes e cartões (⌘K)"
            >
              <Search size={13} />
              <span>Buscar…</span>
              <kbd style={{ fontSize: 10.5, padding: '1px 5px', borderRadius: 5, background: 'rgba(255,255,255,.07)', color: '#c8cdd6', fontFamily: 'var(--font-mono)' }}>⌘K</kbd>
            </button>
            <div className="adm-sync-meta">
              <span className="adm-dot" style={loading ? { background: 'var(--warn)', boxShadow: '0 0 0 3px rgba(245,158,11,.15)' } : undefined} />
              {loading ? 'Sincronizando…' : lastSync ? `Atualizado às ${lastSync.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Aguardando'}
            </div>
            {activeTab === 'overview' && (
              <button
                className="adm-btn"
                onClick={exportOverviewPdf}
                disabled={loading}
                title="Exportar relatório completo da Visão Geral em PDF (tabelado com números, explicações, data e horário)"
              >
                <FileDown size={14} className="t-brand" /> Exportar PDF
              </button>
            )}
            <button className="adm-btn" onClick={fetchData} disabled={loading}>
              <RefreshCw size={14} className={loading ? 'adm-spin' : ''} /> Atualizar
            </button>
          </div>
        </header>

        {activeTab === 'support' ? (
          <div style={{ flex: 1, width: '100%', height: '100%', display: 'flex', minHeight: 0 }}>
            <iframe
              src="https://atendimentokorepay.lovable.app/"
              title="Atendimento 24/7 KorePay"
              style={{
                width: '100%',
                height: '100%',
                border: 'none',
                display: 'block',
                background: '#08090b'
              }}
              allow="clipboard-read; clipboard-write; microphone; camera; fullscreen"
            />
          </div>
        ) : (
        <div className="adm-content">
          {/* ====================== OVERVIEW ====================== */}
          {activeTab === 'overview' && (
            <>
              {/* 0. Alertas Críticos de Urgência (aparece somente quando há risco real de recusa ou bloqueio) */}
              {(() => {
                const urgentAlerts: { key: string; level: 'neg' | 'warn'; title: string; detail: string; copyKey?: string; copyValue?: string }[] = [];

                const recentCollateralDeclines = entries.filter((je) => {
                  const ageMs = Date.now() - new Date(je.timestamp).getTime();
                  return ageMs <= 24 * 60 * 60 * 1000 && /Recusada/i.test(je.description || '') && !/INSUFFICIENT_FUNDS/i.test(je.description || '');
                });

                const needsCollateralTopUp = Boolean(liquidityNow?.valid && (liquidityNow.collateralShortfallUsd ?? 0) > 0);

                if (baseCollateral.loaded && needsCollateralTopUp) {
                  const lowMargin = collateralCushion !== null && collateralCushion < 25;
                  const isCritical = lowMargin || recentCollateralDeclines.length > 0;
                  const baseAddr = baseCollateral.address || '0xCa820854233E7afb001F7e7aFE5145a3104C7dae';
                  const transferableStr = safeTransferableUsdt !== null ? `$${fmt(safeTransferableUsdt)}` : '—';
                  const suggestedMin = liquidityNow?.recommendedRefillUsd ?? 0;
                  const suggestedCapped = safeTransferableUsdt !== null ? Math.min(safeTransferableUsdt, suggestedMin) : 0;
                  const title = lowMargin
                    ? 'URGENTE: Colateral Visa (Base) quase esgotado — compras no cartão podem ser recusadas!'
                    : recentCollateralDeclines.length > 0
                      ? 'URGENTE: Compra recusada recentemente na Rain por falta de colateral/limite'
                      : 'Atenção: Spending power Rain abaixo da meta operacional';
                  const detail = recentCollateralDeclines.length > 0 && !lowMargin
                    ? `Saldo on-chain na Base: $${fmt(baseCollateral.totalUsd)} USDC · Holds pendentes: $${fmt(balances.cardPending)} · Liquidado no livro: $${fmt(balances.cardPosted)} (parte já liquidada ainda consome limite na Rain). Quanto repor da ${strongerNetwork}: envie entre $${fmt(suggestedCapped)} e ${transferableStr} USDC (teto seguro mantendo colchão de 10% nos saques).`
                    : `Saldo na Base: $${fmt(baseCollateral.totalUsd)} USDC · Holds ativos: $${fmt(balances.cardPending)} · Margem vs holds: ${collateralCushion !== null ? `${collateralCushion >= 0 ? '+' : ''}$${fmt(collateralCushion)}` : '—'} USDC. Quanto repor da ${strongerNetwork}: mínimo $${fmt(suggestedCapped)} USDC${safeTransferableUsdt !== null ? ` (até o teto seguro de ${transferableStr} USDC)` : ''}.`;
                  urgentAlerts.push({
                    key: 'collateral',
                    level: isCritical ? 'neg' : 'warn',
                    title,
                    detail,
                    copyKey: 'urgent-base-addr',
                    copyValue: baseAddr
                  });
                }

                if (recon.rules.gasStatus === 'CRITICO') {
                  urgentAlerts.push({
                    key: 'gas-critical',
                    level: 'neg',
                    title: 'URGENTE: Gás crítico na Tesouraria — saques/sweeps bloqueados!',
                    detail: `TRON: ${adminTronLoaded ? fmt(adminTronBalances.trx, 2) : '—'} TRX (mínimo operacional: ${GAS_THRESHOLDS.TRX_MIN_OPERATIONAL} TRX; meta: ${GAS_THRESHOLDS.TRX_TARGET_RESERVE} TRX) · Solana: ${adminBalancesLoaded ? fmt(adminBalances.sol, 4) : '—'} SOL (mínimo: ${GAS_THRESHOLDS.SOL_MIN_CRITICAL} SOL).`,
                    copyKey: adminTronAddress ? 'urgent-tron-addr' : undefined,
                    copyValue: adminTronAddress || undefined
                  });
                } else if (recon.rules.gasStatus === 'REPOR_GAS') {
                  urgentAlerts.push({
                    key: 'gas-warn',
                    level: 'warn',
                    title: 'Atenção: Reserva de gás abaixo da meta recomendada',
                    detail: `TRON: ${fmt(adminTronBalances.trx, 2)} TRX (meta ≥ ${GAS_THRESHOLDS.TRX_TARGET_RESERVE} TRX) · Solana: ${fmt(adminBalances.sol, 4)} SOL (meta ≥ ${GAS_THRESHOLDS.SOL_TARGET_RESERVE} SOL).`,
                    copyKey: adminTronAddress ? 'urgent-tron-addr' : undefined,
                    copyValue: adminTronAddress || undefined
                  });
                }

                if (adminAuthBlockedId) {
                  urgentAlerts.push({
                    key: 'admin-unlinked',
                    level: 'warn',
                    title: 'Conta admin ainda não vinculada no banco',
                    detail: `Envie este ID ao administrador para liberar os dados: ${adminAuthBlockedId}`,
                    copyKey: 'copy-own-did',
                    copyValue: adminAuthBlockedId
                  });
                }

                if (recon.hasLedgerUsersMismatch) {
                  const knownAccs = new Set<string>();
                  const rainOwners = new Map<string, string[]>();
                  users.forEach((u) => {
                    if (u.id) knownAccs.add(`user_${u.id}`);
                    if (u.rain_user_id) {
                      knownAccs.add(`user_${u.rain_user_id}`);
                      const arr = rainOwners.get(u.rain_user_id) || [];
                      arr.push(u.email || u.id);
                      rainOwners.set(u.rain_user_id, arr);
                    }
                  });
                  const accSums = new Map<string, number>();
                  (ledgerAudit?.journalEntries || []).forEach((je: any) => {
                    (je.entries || []).forEach((leg: any) => {
                      if (!leg.accountId?.startsWith('user_')) return;
                      if (!['due', 'card_pending', 'card_posted', 'fees'].includes(leg.book)) return;
                      accSums.set(leg.accountId, (accSums.get(leg.accountId) || 0) - Number(leg.amount || 0));
                    });
                  });
                  const orphanList: string[] = [];
                  accSums.forEach((val, accId) => {
                    if (!knownAccs.has(accId) && Math.abs(val) > 0.005) {
                      orphanList.push(`${accId}: $${fmt(val)}`);
                    }
                  });
                  const dupRain = Array.from(rainOwners.entries())
                    .filter(([, owners]) => owners.length > 1)
                    .map(([rid, owners]) => `${rid} (${owners.join(' + ')})`);
                  const uMismatches: string[] = [];
                  users.forEach((u) => {
                    const uBal = Number(u.balance?.available || 0);
                    const lBal = (accSums.get(`user_${u.id}`) || 0) + (u.rain_user_id ? (accSums.get(`user_${u.rain_user_id}`) || 0) : 0);
                    if (Math.abs(uBal - lBal) > 0.01) {
                      uMismatches.push(`${u.email || u.id} (users=$${fmt(uBal)} vs razão=$${fmt(lBal)})`);
                    }
                  });
                  const extraNotes = [
                    orphanList.length > 0 ? `Órfãs: ${orphanList.join(', ')}` : '',
                    dupRain.length > 0 ? `rain_user_id duplicado: ${dupRain.join(', ')}` : '',
                    uMismatches.length > 0 ? `Usuários divergentes: ${uMismatches.join(', ')}` : ''
                  ].filter(Boolean).join(' · ');
                  urgentAlerts.push({
                    key: 'ledger-mismatch',
                    level: 'neg',
                    title: 'Divergência detectada entre Livro-Razão e tabela de Usuários',
                    detail: `Diferença de $${fmt(Math.abs(recon.ledgerUsersDiscrepancy || 0))} USDT entre o somatório de lançamentos e os saldos individuais.${extraNotes ? ` [${extraNotes}]` : ''}`
                  });
                }

                if (urgentAlerts.length === 0) return null;

                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {urgentAlerts.map((a) => (
                      <div key={a.key} className={`adm-callout ${a.level}`} style={{ justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                          <TriangleAlert size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                          <div>
                            <div style={{ fontWeight: 700, fontSize: 13 }}>{a.title}</div>
                            <div style={{ fontSize: 12, opacity: 0.92, marginTop: 2 }}>{a.detail}</div>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                          {a.key === 'collateral' && (
                            <button
                              className="adm-btn adm-btn-sm adm-btn-primary"
                              disabled={!liquidityNow?.valid || liquidityNow.recommendedRefillUsd < 5}
                              onClick={() => openRebalanceModal(Math.min(adminBalances.usdt || 0, liquidityNow?.recommendedRefillUsd ?? 0))}
                            >
                              <ArrowUpRight size={13} /> Rebalancear p/ Base
                            </button>
                          )}
                          {a.key === 'ledger-mismatch' && (
                            <button
                              className="adm-btn adm-btn-sm adm-btn-primary"
                              onClick={async () => {
                                try {
                                  const r = await fetch('/api/rain-gateway?action=reconcile-ledger-mismatch', { method: 'POST' });
                                  const d = await r.json();
                                  if (!r.ok) throw new Error(d.error || 'Erro ao conciliar');
                                  if (d.fixed?.length) {
                                    alert(`Conciliadas ${d.fixed.length} conta(s) órfã(s).`);
                                  } else {
                                    const parts = [
                                      `Razão: $${d.ledgerTotal} vs Usuários: $${d.usersTotal}`,
                                      d.duplicateRainIds?.length ? `rain_user_id duplicado: ${d.duplicateRainIds.join('; ')}` : '',
                                      d.userMismatches?.length ? `Divergência individual: ${d.userMismatches.map((m: any) => `${m.email} (users=$${m.usersBal}, razão=$${m.ledgerBal})`).join('; ')}` : ''
                                    ].filter(Boolean);
                                    alert(parts.join('\n'));
                                  }
                                  fetchData();
                                } catch (err: any) {
                                  alert(err?.message || 'Erro ao conciliar');
                                }
                              }}
                            >
                              <Check size={13} /> Conciliar Agora
                            </button>
                          )}
                          {a.copyKey && a.copyValue && (
                            <button
                              className="adm-btn adm-btn-sm"
                              onClick={() => copyText(a.copyKey!, a.copyValue!)}
                            >
                              {copied === a.copyKey ? <><Check size={13} className="t-pos" /> Copiado</> : <><Copy size={13} /> Copiar endereço</>}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}

              <div className="adm-card" role="status" style={{ padding: '12px 16px', marginBottom: 16 }}>
                {treasuryDisplay.source === 'snapshot'
                  ? <>Saldos consultados em {new Date(treasuryDisplay.timestamp!).toLocaleString('pt-BR')}. </>
                  : <>Saldos on-chain consultados separadamente; o patrimônio abaixo inclui somente USDT e colateral Base, sem valorizar SOL/TRX. </>}
                {liquidityNow?.valid
                  ? 'Movimentações dependem de cotação e revalidação no servidor.'
                  : 'Validação de movimentações indisponível ou vencida. Os saldos exibidos são informativos; transferências permanecem bloqueadas até nova validação.'}
                {treasuryPolicyError && <span> Motivo: {treasuryPolicyError}</span>}
              </div>

              {/* 1. Executive KPI Strip: Os 4 Pilares Auditáveis (Solvência, Liquidez Sacável, Colateral Comprometido, Resultado Realizado) */}
              <div className="adm-kpis">
                <div
                  className="adm-card adm-kpi accent adm-kpi-click"
                  title="Clique para ver a explicação e o cálculo ao vivo"
                  onClick={() => setMetricModal({
                    title: treasuryDisplay.source === 'snapshot' ? '1. Solvência Patrimonial (3 Cofres)' : '1. Saldos em stablecoins (3 Cofres)',
                    value: globalTreasuryEquity !== null ? `$${fmt(globalTreasuryEquity)} USD` : '—',
                    summary: treasuryDisplay.source === 'snapshot' ? 'Patrimônio e obrigações da última consulta completa. Confira a data da consulta antes de interpretar os valores.' : 'Saldos de USDT e colateral Base obtidos separadamente. Sem valorizar SOL/TRX ou confirmar a solvência; a validação completa está indisponível.',
                    formula: treasuryDisplay.source === 'snapshot' ? 'Solana USDT + TRON USDT + Base + SOL/TRX (USD)' : 'Solana USDT + TRON USDT + colateral Base',
                    breakdown: [
                      { label: 'Patrimônio Real (3 Cofres)', value: globalTreasuryEquity !== null ? `$${fmt(globalTreasuryEquity)} USD` : '—', tone: 'info' },
                      { label: '(-) Passivo Total dos Clientes', value: `$${fmt(totalClientCommitment)} USDT` },
                      { label: '(=) Superávit Contábil', value: globalDiff !== null ? `${globalDiff >= 0 ? '+' : ''}$${fmt(globalDiff)} USD` : '—', tone: globalDiff !== null && globalDiff >= 0 ? 'pos' : 'neg' }
                    ],
                    rule: 'Enquanto o Patrimônio Real for maior ou igual ao Passivo Total (superávit ≥ $0), a operação está 100% solvente.'
                  })}
                >
                  <div>
                    <div className="adm-kpi-top">
                      <span className="adm-kpi-label">{treasuryDisplay.source === 'snapshot' ? '1. Solvência Patrimonial (3 Cofres)' : '1. Saldos em stablecoins (3 Cofres)'}</span>
                      <span className="adm-kpi-icon bg-brand t-brand"><Landmark size={15} /></span>
                    </div>
                    <div className="adm-kpi-value">
                      {globalTreasuryEquity !== null ? fmt(globalTreasuryEquity) : '—'}<small>USD</small>
                    </div>
                  </div>
                  <div className="adm-kpi-foot">
                    <span>Passivo total: <strong>${fmt(totalClientCommitment)}</strong></span>
                    <span>Superávit contábil: <strong className={`t-${globalTone}`}>{globalDiff !== null ? `${globalDiff >= 0 ? '+' : ''}$${fmt(globalDiff)}` : '—'}</strong></span>
                  </div>
                </div>

                <div
                  className="adm-card adm-kpi adm-kpi-click"
                  title="Clique para ver a explicação e o cálculo ao vivo"
                  onClick={() => setMetricModal({
                    title: '2. Liquidez Sacável (Solana + TRON)',
                    value: totalOnChainUsdt !== null ? `$${fmt(totalOnChainUsdt)} USDT` : '—',
                    summary: 'USDT líquido pronto para atender saques on-chain dos clientes nas redes Solana e TRON.',
                    formula: 'Cofre Solana (USDT) + Cofre TRON (USDT)',
                    breakdown: [
                      { label: 'Cofre Solana (USDT)', value: `$${fmt(adminBalances.usdt || 0)} USDT` },
                      { label: 'Cofre TRON (USDT)', value: `$${fmt(adminTronBalances.usdt || 0)} USDT` },
                      { label: 'Exigível de Saques (Saldos)', value: `$${fmt(netClientLiability)} USDT` },
                      { label: 'Cobertura de Saques', value: withdrawalCoverage !== null ? `${fmt(withdrawalCoverage, 1)}%` : '—', tone: (withdrawalCoverage ?? 0) >= policy.authorizedWithdrawalReservePct ? 'pos' : 'neg' }
                    ],
                    rule: `Piso autorizado de ${policy.authorizedWithdrawalReservePct}%; ideal ${policy.idealWithdrawalReservePct}%. A reserva mínima informativa não libera transferências.`
                  })}
                >
                  <div>
                    <div className="adm-kpi-top">
                      <span className="adm-kpi-label">2. Liquidez Sacável (Solana + TRON)</span>
                      <span className="adm-kpi-icon bg-pos t-pos"><Wallet size={15} /></span>
                    </div>
                    <div className="adm-kpi-value">{totalOnChainUsdt !== null ? fmt(totalOnChainUsdt) : '—'}<small>USDT</small></div>
                  </div>
                  <div className="adm-kpi-foot">
                    <span>Exigível saques: <strong>${fmt(netClientLiability)}</strong></span>
                    <span>Excedente: <strong className={withdrawalSurplus === null ? 't-muted' : withdrawalSurplus >= 0 ? 't-pos' : 't-warn'}>{withdrawalSurplus !== null && withdrawalCoverage !== null ? `${withdrawalSurplus >= 0 ? '+' : ''}$${fmt(withdrawalSurplus)} (${fmt(withdrawalCoverage, 1)}%)` : '—'}</strong></span>
                  </div>
                </div>

                <div
                  className="adm-card adm-kpi adm-kpi-click"
                  title="Clique para ver a explicação e o cálculo ao vivo"
                  onClick={() => setMetricModal({
                    title: '3. Colateral Visa (Base · Rain)',
                    value: baseCollateral.loaded ? `$${fmt(baseCollateral.totalUsd)} USDC` : '—',
                    summary: 'USDC depositado no contrato da Rain na rede Base que garante todas as autorizações e liquidações dos cartões Visa.',
                    formula: 'Spending power informado pela Rain (limite menos saldo utilizado e cobranças pendentes).',
                    breakdown: [
                      { label: 'Limite de crédito Rain', value: rainBalances ? `$${fmt(rainBalances.creditLimit)}` : 'Indisponível', tone: 'info' },
                      { label: 'Saldo utilizado Rain (posted charges)', value: rainBalances ? `$${fmt(rainBalances.postedCharges)}` : 'Indisponível' },
                      { label: 'Cobranças pendentes Rain', value: rainBalances ? `$${fmt(rainBalances.pendingCharges)}` : 'Indisponível' },
                      { label: 'Spending power Rain', value: rainBalances ? `$${fmt(rainBalances.spendingPower)}` : 'Indisponível', tone: rainBalances && rainBalances.spendingPower >= 0 ? 'pos' : 'neg' }
                    ],
                    rule: 'Fonte: saldo oficial da Rain. A margem contábil Base menos holds locais não representa o spending power. A aprovação de uma compra também depende das demais regras do cartão.'
                  })}
                >
                  <div>
                    <div className="adm-kpi-top">
                      <span className="adm-kpi-label">3. Colateral Visa (Base · Rain)</span>
                      <span className="adm-kpi-icon bg-info t-info"><CreditCard size={15} /></span>
                    </div>
                    <div className="adm-kpi-value t-info">
                      {baseCollateral.loaded ? fmt(baseCollateral.totalUsd) : '—'}<small>USDC</small>
                    </div>
                  </div>
                  <div className="adm-kpi-foot">
                    <span>Pendentes Rain: <strong>{rainBalances ? `$${fmt(rainBalances.pendingCharges)}` : '—'}</strong></span>
                    <span>Spending power: <strong className={!rainBalances ? 't-muted' : rainBalances.spendingPower >= 0 ? 't-pos' : 't-neg'}>{rainBalances ? `$${fmt(rainBalances.spendingPower)}` : 'Indisponível'}</strong></span>
                  </div>
                </div>

                <div
                  className="adm-card adm-kpi adm-kpi-click"
                  title="Clique para ver a explicação e o cálculo ao vivo"
                  onClick={() => setMetricModal({
                    title: '4. Receita Realizada (Taxas)',
                    value: `+$${fmt(balances.fees)} USDT`,
                    summary: `Total acumulado de taxas cobradas pela KorePay (${platformSettings.fees?.cardPurchase?.value ?? 3}% em compras no cartão e taxas de saque/transferência), já creditadas no livro-razão.`,
                    formula: 'Soma líquida dos lançamentos de taxas (treasury + platform)',
                    breakdown: [
                      { label: 'Receita de Taxas Acumulada', value: `+$${fmt(balances.fees)} USDT`, tone: 'pos' },
                      { label: 'Volume Liquidado no Cartão', value: `$${fmt(balances.cardPosted)} USDT` },
                      { label: 'Livro Bruto (Tesouraria)', value: `$${fmt(balances.treasuryCash)} USDT` }
                    ],
                    rule: 'Receita bruta da plataforma antes de custos de gás on-chain e taxas de bridge.'
                  })}
                >
                  <div>
                    <div className="adm-kpi-top">
                      <span className="adm-kpi-label">4. Receita Realizada (Já no Caixa)</span>
                      <span className="adm-kpi-icon bg-pos t-pos"><Coins size={15} /></span>
                    </div>
                    <div className="adm-kpi-value t-pos">+{fmt(balances.fees)}<small>USDT</small></div>
                  </div>
                  <div className="adm-kpi-foot">
                    <span>Liquidado cartão: <strong>${fmt(balances.cardPosted)}</strong></span>
                    <span>Livro bruto: <strong>${fmt(balances.treasuryCash)}</strong></span>
                  </div>
                </div>
              </div>

              {/* 2. Arquitetura dos 3 Cofres & Conciliação On-Chain */}
              <div className="adm-card">
                <div className="adm-card-head" style={{ alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
                  <div style={{ minWidth: 0 }}>
                    <h3 className="adm-card-title"><Scale size={15} className="t-brand" /> Arquitetura dos 3 Cofres & Conciliação Auditável</h3>
                    <div className="adm-card-sub">
                      Separação estrita entre caixa sacável (Cofres 1 e 2), colateral comprometido para liquidação Visa (Cofre 3) e passivo exigível.
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    {hasValidQuote ? (
                      <span className="adm-pill bg-muted t-muted" title={`Cotação unitária de 1 SOL atualizada às ${new Date(solPriceQuote.timestamp).toLocaleTimeString('pt-BR')} via ${solPriceQuote.source}`}>
                        <Activity size={11} className="t-brand" /> 1 SOL = ${fmt(solPriceQuote.price, 2)}
                      </span>
                    ) : (
                      <span className="adm-pill bg-warn t-warn" title={solPriceError || 'Cotação indisponível'}>
                        <TriangleAlert size={11} /> SOL pendente
                      </span>
                    )}
                    {(() => {
                      const nowMs = Date.now();
                      const recentBridgeUsd = entries
                        .filter((je: any) => {
                          const desc = String(je.description || '');
                          if (!desc.startsWith('[ABASTECIMENTO]') || !/Base Colateral/i.test(desc)) return false;
                          const ts = new Date(je.timestamp).getTime();
                          return Number.isFinite(ts) && (nowMs - ts) <= 25 * 60 * 1000;
                        })
                        .reduce((acc: number, je: any) => {
                          const m = String(je.description || '').match(/\(\$([0-9,.]+)\s*USDT/i);
                          return acc + (m ? Number(m[1].replace(/,/g, '')) || 0 : 0);
                        }, 0);

                      if (recentBridgeUsd > 0 && globalCoverage !== null && globalCoverage < 100) {
                        return (
                          <span className="adm-pill bg-info t-info">
                            Em trânsito p/ Base (+${fmt(recentBridgeUsd)})
                          </span>
                        );
                      }
                      return (
                        <span className={`adm-pill bg-${globalTone} t-${globalTone}`}>
                          {globalCoverage !== null
                            ? (globalCoverage >= 100 ? `Solvência · ${fmt(globalCoverage, 1)}%` : globalCoverage >= 90 ? `Atenção · ${fmt(globalCoverage, 1)}%` : 'Em ajuste')
                            : 'Calculando…'}
                        </span>
                      );
                    })()}
                  </div>
                </div>

                {/* 3 Sleek Horizontal Vaults */}
                <div className="adm-vault-grid">
                  {/* Cofre 1: TRON */}
                  <div className="adm-vault-card">
                    <div>
                      <div className="adm-vault-top">
                        <span className="adm-vault-title">
                          <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--brand)' }} />
                          Cofre 1 · Tesouraria TRON
                        </span>
                        <span className="adm-vault-badge">TRC-20 · Liquidez Principal</span>
                      </div>
                      <div className="adm-vault-val" style={{ marginTop: 12 }}>
                        {adminTronLoaded ? fmt(adminTronBalances.usdt) : '—'}<small>USDT</small>
                      </div>
                    </div>
                    <div className="adm-vault-meta">
                      <span>Gás: <strong className={!adminTronLoaded ? 't-muted' : adminTronBalances.trx >= GAS_THRESHOLDS.TRX_TARGET_RESERVE ? 't-pos' : adminTronBalances.trx >= GAS_THRESHOLDS.TRX_MIN_OPERATIONAL ? 't-warn' : 't-neg'}>{adminTronLoaded ? `${fmt(adminTronBalances.trx, 2)} TRX` : '—'}</strong></span>
                      <span>Fatia USDT: <strong>{totalOnChainUsdt !== null && totalOnChainUsdt > 0 ? `${fmt(tronSharePct, 0)}%` : '0%'}</strong> · Piso: <strong>$3.50</strong></span>
                    </div>
                  </div>

                  {/* Cofre 2: Solana */}
                  <div className="adm-vault-card">
                    <div>
                      <div className="adm-vault-top">
                        <span className="adm-vault-title">
                          <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--pos)' }} />
                          Cofre 2 · Tesouraria Solana
                        </span>
                        <span className="adm-vault-badge">SPL · Saques Rápidos</span>
                      </div>
                      <div className="adm-vault-val" style={{ marginTop: 12 }}>
                        {adminBalancesLoaded ? fmt(adminBalances.usdt) : '—'}<small>USDT</small>
                        <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 500, marginLeft: 8 }} title={hasValidQuote ? `${fmt(adminBalances.sol, 4)} SOL × $${fmt(solPriceQuote.price, 2)}/SOL` : undefined}>
                          + {adminBalancesLoaded ? fmt(adminBalances.sol, 4) : '—'} SOL {solValueUsdt !== null ? `(≈ $${fmt(solValueUsdt)})` : ''}
                        </span>
                      </div>
                    </div>
                    <div className="adm-vault-meta">
                      <span>SOL livre: <strong>{adminBalancesLoaded ? fmt(solNetAvailable, 4) : '—'}</strong> {solNetValueUsdt !== null ? `($${fmt(solNetValueUsdt)})` : ''}</span>
                      <span>Gás: <strong>{solGasReserve} SOL</strong> · Piso: <strong>$2.00</strong></span>
                    </div>
                  </div>

                  {/* Cofre 3: Colateral Visa (Base) */}
                  <div className="adm-vault-card">
                    <div>
                      <div className="adm-vault-top">
                        <span className="adm-vault-title">
                          <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--info)' }} />
                          Cofre 3 · Colateral Visa (Rain)
                        </span>
                        <span className="adm-vault-badge">Base · Liquidação Cartão</span>
                      </div>
                      <div className="adm-vault-val t-info" style={{ marginTop: 12 }}>
                        {baseCollateral.loaded ? fmt(baseCollateral.totalUsd) : '—'}<small>USDC</small>
                      </div>
                    </div>
                    <div className="adm-vault-meta">
                      <span>Holds: <strong>${fmt(balances.cardPending)}</strong> · Liquidado: <strong>${fmt(balances.cardPosted)}</strong></span>
                      <span>Margem contábil vs holds: <strong className={collateralCushion === null ? 't-muted' : collateralCushion >= 0 ? 't-pos' : 't-neg'}>{collateralCushion !== null ? `${collateralCushion >= 0 ? '+' : ''}$${fmt(collateralCushion)}` : '—'}</strong></span>
                    </div>
                  </div>
                </div>

                {/* Dual Progress Meters: Profitability/Equilibrium vs 30% Withdrawal Reserve */}
                <div className="adm-meters-grid">
                  {(() => {
                    const totalCardVol = (balances.cardPosted || 0) + (balances.cardPending || 0);
                    const feeYieldPct = totalCardVol > 0 ? ((balances.fees || 0) / totalCardVol) * 100 : 1.0;
                    return (
                      <div
                        className="adm-meter-cell"
                        style={{ cursor: 'pointer' }}
                        title="Clique para ver o cálculo de lucratividade e equilíbrio"
                        onClick={() => setMetricModal({
                          title: 'Índice de Lucratividade & Equilíbrio',
                          value: `+$${fmt(balances.fees)} USDT`,
                          summary: 'Separa o lucro real gerado pelas taxas (cartão 1% + saques 1% ou $3.50) das oscilações temporárias de dinheiro em trânsito entre cofres.',
                          formula: 'Receita de Taxas ÷ Volume Total de Cartão',
                          breakdown: [
                            { label: 'Receita Realizada (Taxas)', value: `+$${fmt(balances.fees)} USDT`, tone: 'pos' },
                            { label: 'Volume Cartão (Liquidado + Holds)', value: `$${fmt(totalCardVol)} USDT`, tone: 'info' },
                            { label: 'Solvência dos 3 Cofres agora', value: globalCoverage !== null ? `${fmt(globalCoverage, 1)}%` : '—', tone: (globalCoverage ?? 0) >= 100 ? 'pos' : 'warn' }
                          ],
                          rule: 'Dinheiro em trânsito na SimpleSwap/deBridge reduz temporariamente o saldo dos cofres por 5–15 min, mas NÃO representa prejuízo.'
                        })}
                      >
                        <div className="adm-meter-head">
                          <span className="adm-meter-label"><Coins size={13} className="t-pos" /> Índice de Lucratividade & Equilíbrio</span>
                          <span className="adm-meter-val t-pos">+${fmt(balances.fees)} USDT</span>
                        </div>
                        <div className="adm-bar" style={{ marginTop: 6, height: 6 }}>
                          <span style={{ width: '100%', background: 'var(--pos)' }} />
                        </div>
                        <div className="adm-meter-sub" style={{ flexWrap: 'wrap', gap: 6 }}>
                          <span>
                            Status: <strong className="t-pos">Operação lucrativa</strong> · Yield médio <strong className="adm-mono">{fmt(feeYieldPct, 2)}%</strong>
                          </span>
                          <span className="t-muted">
                            Solvência 3 cofres: <strong className={`adm-mono t-${globalTone}`}>{globalCoverage !== null ? `${fmt(globalCoverage, 1)}%` : '—'}</strong>
                          </span>
                        </div>
                      </div>
                    );
                  })()}

                  {(() => {
                    const minReserve30 = liquidityNow?.minimumReserveUsd ?? 0;
                    const availToMoveBase = liquidityNow?.valid ? liquidityNow.maxAuthorizedTransferUsd : 0;
                    const reserveHealthy = withdrawalCoverage !== null && withdrawalCoverage >= policy.authorizedWithdrawalReservePct;
                    return (
                      <div
                        className="adm-meter-cell"
                        style={{ cursor: 'pointer' }}
                        title="Clique para ver a política de liquidez"
                        onClick={() => setMetricModal({
                          title: `Liquidez de saque (piso autorizado ${policy.authorizedWithdrawalReservePct}%)`,
                          value: withdrawalCoverage !== null ? `${fmt(withdrawalCoverage, 1)}%` : '—',
                          summary: 'Percentual dos saldos dos clientes mantido em USDT líquido (TRON + Solana) para saques on-chain imediatos.',
                          formula: '(TRON + Solana) ÷ Exigível de Saques × 100',
                          breakdown: [
                            { label: 'Caixa Sacável (TRON + Solana)', value: totalOnChainUsdt !== null ? `$${fmt(totalOnChainUsdt)} USDT` : '—' },
                            { label: 'Exigível Total de Saques', value: `$${fmt(netClientLiability)} USDT` },
                            { label: `Reserva mínima informativa (${policy.minWithdrawalReservePct}%)`, value: `$${fmt(minReserve30)} USDT`, tone: 'info' },
                            { label: 'Limite teórico antes da cotação', value: `$${fmt(availToMoveBase)} USDT`, tone: availToMoveBase > 0 ? 'pos' : 'warn' }
                          ],
                          rule: `Limite teórico sujeito a cotação. Exige ${policy.authorizedWithdrawalReservePct}% de liquidez, custos e solvência; ideal ${policy.idealWithdrawalReservePct}%.`
                        })}
                      >
                        <div className="adm-meter-head">
                          <span className="adm-meter-label"><Wallet size={13} className={reserveHealthy ? 't-pos' : 't-warn'} /> Liquidez de Saque (piso {policy.authorizedWithdrawalReservePct}%)</span>
                          <span className={`adm-meter-val ${reserveHealthy ? 't-pos' : 't-warn'}`}>{withdrawalCoverage !== null ? `${fmt(withdrawalCoverage, 1)}%` : '—'}</span>
                        </div>
                        <div className="adm-bar" style={{ marginTop: 6, height: 6 }}>
                          <span style={{ width: `${Math.min(100, withdrawalCoverage || 0)}%`, background: reserveHealthy ? 'var(--pos)' : 'var(--warn)' }} />
                        </div>
                        <div className="adm-meter-sub" style={{ flexWrap: 'wrap', gap: 6 }}>
                          <span>
                            Caixa: <strong className="adm-mono" style={{ color: 'var(--text)' }}>{totalOnChainUsdt !== null ? `$${fmt(totalOnChainUsdt)}` : '—'}</strong> · Mín. informativa {policy.minWithdrawalReservePct}%: <strong className="adm-mono" style={{ color: 'var(--text)' }}>${fmt(minReserve30)}</strong>
                          </span>
                          <span>
                            Limite teórico (antes de custos): <strong className="adm-mono t-pos">${fmt(availToMoveBase)} USDT</strong>
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Compact 1-Line Audit Strip for Historical SOL Deposits (Explicit Unit Price vs Lot Value) */}
                {solDeposits.length > 0 && (() => {
                  const dep = solDeposits[0];
                  return (
                    <div className="adm-sol-strip">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <BookOpen size={13} className="t-brand" />
                        <span>
                          <strong style={{ color: 'var(--text)' }}>Auditoria Depósito SOL ({solDeposits.length}):</strong> Lote de <strong>{fmt(dep.originalSol, 4)} SOL</strong> convertido a ${fmt(dep.entryRate, 2)}/SOL → <strong style={{ color: 'var(--text)' }}>{fmt(dep.creditedUsdt)} USDT</strong> creditados ({fmtDateTime(dep.timestamp)})
                        </span>
                      </div>
                      <div className="adm-mono" style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 11 }}>
                        <span>
                          Valor atual dos {fmt(dep.originalSol, 4)} SOL {hasValidQuote ? `(@ $${fmt(solPriceQuote.price, 2)}/SOL)` : ''}: <strong style={{ color: 'var(--text)' }}>{dep.currentMarketValue !== null ? `$${fmt(dep.currentMarketValue)} USDT` : '—'}</strong>
                        </span>
                        {dep.pnl !== null && (
                          <span className={dep.pnl >= 0 ? 't-pos' : 't-warn'} style={{ fontWeight: 700 }}>
                            MtM: {dep.pnl >= 0 ? '+' : ''}${fmt(dep.pnl)} USDT
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* 3. Radar do Tesoureiro · 3-Column Minimalist Bento Grid */}
              {(() => {
                const gasTone = recon.rules.gasStatus === 'OK' ? 't-pos' : recon.rules.gasStatus === 'CRITICO' ? 't-neg' : recon.rules.gasStatus === 'REPOR_GAS' ? 't-warn' : 't-muted';
                const gasText = recon.rules.gasStatus === 'OK' ? 'OK' : recon.rules.gasStatus === 'CRITICO' ? 'CRÍTICO' : recon.rules.gasStatus === 'REPOR_GAS' ? 'REPOR GÁS' : '—';

                return (
                  <div className="adm-bento-3">
                    {/* Coluna 1: Diagnóstico Operacional */}
                    <div className="adm-card" style={{ display: 'flex', flexDirection: 'column' }}>
                      <div className="adm-card-head" style={{ padding: '15px 18px' }}>
                        <div>
                          <h3 className="adm-card-title" style={{ fontSize: 13 }}><Activity size={14} className="t-brand" /> Diagnóstico em Tempo Real</h3>
                          <div className="adm-card-sub" style={{ fontSize: 11 }}>Separação entre colateral, caixa sacável e gás.</div>
                        </div>
                        <span className="adm-pill bg-pos t-pos" style={{ fontSize: 10 }}>Auditado</span>
                      </div>
                      <div className="adm-radar-list" style={{ flex: 1 }}>
                        <div className="adm-radar-item">
                          <div className="adm-radar-head">
                            <span className="adm-radar-title">
                              <span style={{ width: 6, height: 6, borderRadius: '50%', background: recon.rules.collateralStatus === 'APROVADO' || recon.rules.collateralStatus === 'SEM_HOLDS' ? 'var(--pos)' : 'var(--warn)' }} />
                              Colateral Visa (Base · Rain)
                            </span>
                            <span className={`adm-pill bg-${recon.rules.collateralStatus === 'APROVADO' || recon.rules.collateralStatus === 'SEM_HOLDS' ? 'pos' : 'warn'} t-${recon.rules.collateralStatus === 'APROVADO' || recon.rules.collateralStatus === 'SEM_HOLDS' ? 'pos' : 'warn'}`} style={{ fontSize: 10, padding: '2px 7px' }}>
                              {collateralCushion === null ? 'Carregando' : collateralCushion >= 0 ? `+$${fmt(collateralCushion)} margem` : 'Abaixo do hold'}
                            </span>
                          </div>
                          <div className="adm-radar-desc">
                            <strong>{baseCollateral.loaded ? `$${fmt(baseCollateral.totalUsd)} USDC` : '—'}</strong> na Base cobrem <strong>{collateralCoveragePct !== null ? `${fmt(collateralCoveragePct, 0)}%` : '—'}</strong> dos holds ativos (<strong>${fmt(balances.cardPending)}</strong>). Compras já liquidadas no livro: <strong>${fmt(balances.cardPosted)}</strong>.
                          </div>
                          {liquidityNow?.valid && (liquidityNow.collateralShortfallUsd ?? 0) > 0 && (
                            <div className="adm-radar-action">→ Reforço recomendado para spending power: +${fmt(liquidityNow?.recommendedRefillUsd ?? 0)} USDC{safeTransferableUsdt !== null ? ` (livre p/ transferir: $${fmt(safeTransferableUsdt)} da ${strongerNetwork})` : ''}</div>
                          )}
                        </div>

                        <div className="adm-radar-item">
                          <div className="adm-radar-head">
                            <span className="adm-radar-title">
                              <span style={{ width: 6, height: 6, borderRadius: '50%', background: withdrawalSurplus !== null && withdrawalSurplus >= 0 ? 'var(--pos)' : 'var(--neg)' }} />
                              Liquidez Sacável & Reserva ({policy.idealWithdrawalReservePct}%)
                            </span>
                            <span className={`adm-pill bg-${withdrawalSurplus !== null && withdrawalSurplus >= 0 ? 'pos' : 'neg'} t-${withdrawalSurplus !== null && withdrawalSurplus >= 0 ? 'pos' : 'neg'}`} style={{ fontSize: 10, padding: '2px 7px' }}>
                              {safeTransferableUsdt !== null ? `+$${fmt(safeTransferableUsdt)} livre (c/ buffer)` : '—'}
                            </span>
                          </div>
                          <div className="adm-radar-desc">
                            Excedente bruto sobre 100% dos saques: <strong>{withdrawalSurplus !== null ? `${withdrawalSurplus >= 0 ? '+' : ''}$${fmt(withdrawalSurplus)} USDT` : '—'}</strong>. Descontando colchão operacional de 10% (<strong>${fmt(operationalSafetyBuffer)}</strong>), restam <strong>{safeTransferableUsdt !== null ? `$${fmt(safeTransferableUsdt)} USDT` : '—'}</strong> de margem ideal antes de cotação e revalidação.
                          </div>
                        </div>

                        <div className="adm-radar-item">
                          <div className="adm-radar-head">
                            <span className="adm-radar-title">
                              <span style={{ width: 6, height: 6, borderRadius: '50%', background: recon.rules.gasStatus === 'OK' ? 'var(--pos)' : recon.rules.gasStatus === 'CRITICO' ? 'var(--neg)' : 'var(--warn)' }} />
                              Combustível de Rede (Gás)
                            </span>
                            <span className="adm-mono" style={{ fontSize: 11, color: 'var(--muted)' }}>
                              {adminTronLoaded ? fmt(adminTronBalances.trx, 2) : '—'} TRX · {adminBalancesLoaded ? fmt(adminBalances.sol, 4) : '—'} SOL
                            </span>
                          </div>
                          <div className="adm-radar-desc">
                            Reserva técnica deduzida: <strong>{solGasReserve} SOL</strong> (~${hasValidQuote ? fmt(solGasReserve * solPriceQuote.price, 2) : '—'}) e <strong>{adminTronLoaded ? fmt(adminTronBalances.trx, 2) : '—'} TRX</strong> para sweeps/saques (meta: ≥ {GAS_THRESHOLDS.TRX_TARGET_RESERVE} TRX).
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Coluna 2: Oportunidades & Eficiência */}
                    <div className="adm-card" style={{ display: 'flex', flexDirection: 'column' }}>
                      <div className="adm-card-head" style={{ padding: '15px 18px' }}>
                        <div>
                          <h3 className="adm-card-title" style={{ fontSize: 13 }}><Coins size={14} className="t-pos" /> Estratégia & Limites Operacionais</h3>
                          <div className="adm-card-sub" style={{ fontSize: 11 }}>Cálculos exatos para alocação e proteção cambial.</div>
                        </div>
                      </div>
                      <div className="adm-radar-list" style={{ flex: 1 }}>
                        <div className="adm-radar-item">
                          <div className="adm-radar-head" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                            <span className="adm-radar-title"><span className="adm-step-num">01</span> Capacidade de Rebalanceamento p/ Base</span>
                            <button
                              className="adm-btn adm-btn-sm adm-btn-primary"
                              disabled={!liquidityNow?.valid || liquidityNow.recommendedRefillUsd < 5}
                              onClick={() => openRebalanceModal(Math.min(adminBalances.usdt || 0, liquidityNow?.recommendedRefillUsd ?? 0))}
                            >
                              <ArrowUpRight size={13} /> Swap Solana → Base
                            </button>
                          </div>
                          <div className="adm-radar-desc">
                            A <strong>{strongerNetwork} (${fmt(strongerBalance)} USDT · {fmt(strongerPct, 0)}% do caixa)</strong> tem o maior saldo. A margem ideal teórica, antes da cotação, é de <strong>{safeTransferableUsdt !== null ? `$${fmt(safeTransferableUsdt)} USDT` : '—'}</strong> mantendo {policy.idealWithdrawalReservePct}% dos saques cobertos (piso {policy.authorizedWithdrawalReservePct}%; teto teórico <strong>{withdrawalSurplus !== null ? `$${fmt(liquidityNow?.maxAuthorizedTransferUsd ?? 0)} USDT` : '—'}</strong> sujeito a custos, gás e revalidação).
                          </div>
                        </div>

                        <div className="adm-radar-item">
                          <div className="adm-radar-head">
                            <span className="adm-radar-title"><span className="adm-step-num">02</span> Proteção Cambial ({fmt(solNetAvailable, 4)} SOL livres)</span>
                          </div>
                          <div className="adm-radar-desc">
                            Excluindo {solGasReserve} SOL de gás, seus <strong>{fmt(solNetAvailable, 4)} SOL</strong> valem <strong>{solNetValueUsdt !== null ? `$${fmt(solNetValueUsdt)} USDT` : '—'}</strong> {hasValidQuote ? `(@ $${fmt(solPriceQuote.price, 2)}/SOL)` : ''}. Converter o excedente para USDT elimina risco de mercado.
                          </div>
                        </div>

                        <div className="adm-radar-item">
                          <div className="adm-radar-head">
                            <span className="adm-radar-title"><span className="adm-step-num">03</span> Conciliação da Receita (+${fmt(balances.fees)} USDT)</span>
                          </div>
                          <div className="adm-radar-desc">
                            Os <strong>${fmt(balances.fees)} USDT</strong> de tarifas (sobre <strong>${fmt(cardTpV)}</strong> em cartões e saques) <strong>já estão contidos</strong> nos {totalOnChainUsdt !== null ? `$${fmt(totalOnChainUsdt)} USDT` : '—'} dos Cofres 1 e 2 (sem dupla contagem).
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Coluna 3: Checklist Anti-Prejuízo */}
                    <div className="adm-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                      <div>
                        <div className="adm-card-head" style={{ padding: '15px 18px' }}>
                          <div>
                            <h3 className="adm-card-title" style={{ fontSize: 13 }}><ShieldCheck size={14} className="t-info" /> Regras de Ouro (Anti-Prejuízo)</h3>
                            <div className="adm-card-sub" style={{ fontSize: 11 }}>Checklist vivo de segurança patrimonial.</div>
                          </div>
                        </div>
                        <div>
                          <div className="adm-rule-row">
                            <span className="adm-rule-name">
                              <Check size={13} className={globalCoverage !== null && globalCoverage >= 100 ? 't-pos' : 't-warn'} />
                              1. Solvência Patrimonial (3 Cofres ≥ 100%)
                            </span>
                            <span className={`adm-mono t-${globalTone}`} style={{ fontWeight: 700, fontSize: 11 }}>
                              {globalCoverage !== null ? `${fmt(globalCoverage, 1)}%` : '—'}
                            </span>
                          </div>
                          <div className="adm-rule-row">
                            <span className="adm-rule-name">
                              <Check size={13} className={recon.rules.collateralStatus === 'APROVADO' || recon.rules.collateralStatus === 'SEM_HOLDS' ? 't-pos' : 't-warn'} />
                              2. Colateral Base ≥ 1,5× Holds Ativos
                            </span>
                            <span className={`adm-mono ${recon.rules.collateralStatus === 'APROVADO' || recon.rules.collateralStatus === 'SEM_HOLDS' ? 't-pos' : 't-warn'}`} style={{ fontWeight: 700, fontSize: 11 }}>
                              {collateralMultiple !== null ? `${fmt(collateralMultiple, 2)}×` : (baseCollateral.loaded ? 'Sem holds' : '—')}
                            </span>
                          </div>
                          <div className="adm-rule-row">
                            <span className="adm-rule-name">
                              <Check size={13} className={withdrawalCoverage !== null && withdrawalCoverage >= policy.idealWithdrawalReservePct ? 't-pos' : withdrawalCoverage !== null && withdrawalCoverage >= policy.authorizedWithdrawalReservePct ? 't-info' : 't-warn'} />
                              3. Liquidez Saques ≥ {policy.idealWithdrawalReservePct}% (ideal)
                            </span>
                            <span className={`adm-mono ${withdrawalCoverage === null ? 't-muted' : withdrawalCoverage >= policy.authorizedWithdrawalReservePct ? 't-pos' : 't-warn'}`} style={{ fontWeight: 700, fontSize: 11 }}>
                              {withdrawalCoverage !== null ? `${fmt(withdrawalCoverage, 1)}%` : '—'}
                            </span>
                          </div>
                          <div className="adm-rule-row">
                            <span className="adm-rule-name">
                              <Check size={13} className={gasTone} />
                              4. Reserva de Gás (TRX / SOL)
                            </span>
                            <span className={`adm-mono ${gasTone}`} style={{ fontWeight: 700, fontSize: 11 }}>
                              {adminTronLoaded ? `${fmt(adminTronBalances.trx, 2)} TRX` : '—'} · {gasText}
                            </span>
                          </div>
                          <div className="adm-rule-row">
                            <span className="adm-rule-name">
                              <Check size={13} className="t-pos" />
                              5. Piso de Taxa em Saques
                            </span>
                            <span className="adm-mono t-pos" style={{ fontWeight: 700, fontSize: 11 }}>
                              $3.50 / $2.00
                            </span>
                          </div>
                        </div>
                      </div>
                      <div style={{ padding: '10px 18px', borderTop: '1px solid var(--line)', background: 'rgba(56,189,248,.04)', fontSize: 11, color: 'var(--muted)', lineHeight: 1.45 }}>
                        <strong style={{ color: 'var(--text)' }}>Critério contábil:</strong> O superávit patrimonial de <strong>{globalDiff !== null ? `${globalDiff >= 0 ? '+' : ''}$${fmt(globalDiff)}` : '—'}</strong> é a diferença entre ativos liquidados e obrigações totais (clientes, Visa e pendências). O colateral Base e os ativos de gás não são liquidez imediata de saque. A margem contábil contra holds não representa spending power nem valor resgatável.
                      </div>
                    </div>
                  </div>
                );
              })()}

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
                      const owner = getEntryUser(je);
                      return (
                        <div key={je.id} className="adm-list-row">
                          <div className={`adm-list-icon bg-${meta.tone} t-${meta.tone}`}>
                            {inbound ? <ArrowDownLeft size={15} /> : kind === 'card' ? <CreditCard size={15} /> : <ArrowUpRight size={15} />}
                          </div>
                          <div className="adm-list-main">
                            <div className="adm-list-title">{meta.label} · {je.description}</div>
                            <div className="adm-list-sub">
                              {owner
                                ? `${owner.fullName || 'Sem nome'} · ${owner.handle || '@sem-arroba'} · ${owner.email || shortAddr(owner.rawId, 8, 4)} · ${fmtDateTime(je.timestamp)}`
                                : fmtDateTime(je.timestamp)}
                            </div>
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

          {/* ====================== MÉTRICAS & METAS ====================== */}
          {activeTab === 'metrics' && (() => {
            const mc = platformSettings.metricsConfig || {
              monthlyFixedCostUsd: 15000,
              interchangeRatePct: 1.5,
              costPerCardIssuedUsd: 5,
              costPerKycUsd: 2,
              variableGasCostPct: 0.25
            };
            const cardFeeDefaultPct = platformSettings.fees?.cardPurchase?.enabled ? Number(platformSettings.fees.cardPurchase.value || 3) : 0;
            const interchangePct = Number(mc.interchangeRatePct || 0);
            const monthlyGoalUsd = Number(mc.monthlyFixedCostUsd || 15000);

            const now = new Date();
            const dateWin = resolveMetricsDateWindow(
              metricsPeriod,
              metricsSelectedMonth,
              metricsCustomStart,
              metricsCustomEnd,
              now
            );
            const inPeriod = (ts?: string) => isTimestampInWindow(ts, dateWin);

            // 1. Transações de cartão (aprovadas/hold e recusadas) no período
            const allCardTxs: any[] = [];
            const declinedCardTxs: any[] = [];
            for (const c of allCards) {
              const txs = Array.isArray(c.transactions) ? c.transactions : [];
              for (const tx of txs) {
                const ts = tx.authorizedAt || tx.postedAt || tx.createdAt || tx.timestamp;
                if (!inPeriod(ts)) continue;
                const st = String(tx.status || '').toLowerCase();
                if (st === 'declined' || st === 'reversed') {
                  if (st === 'declined') declinedCardTxs.push({ ...tx, card: c });
                } else {
                  allCardTxs.push({ ...tx, card: c });
                }
              }
            }

            const cardVolumeUsd = allCardTxs.reduce((s, t) => s + Math.abs(Number(t.amountUsd || 0)), 0);
            const avgTicketPurchase = allCardTxs.length > 0 ? cardVolumeUsd / allCardTxs.length : 0;
            const totalCardAttempts = allCardTxs.length + declinedCardTxs.length;
            const approvalRatePct = totalCardAttempts > 0 ? (allCardTxs.length / totalCardAttempts) * 100 : 100;

            // 2. Lançamentos do livro-razão no período (para receitas de taxas, depósitos e transferências)
            const periodEntries = entries.filter((je: any) => {
              const desc = String(je.description || '');
              if (
                desc.startsWith('[PLATFORM_SETTINGS_JSON]') ||
                desc.startsWith('[BIZ_LEDGER_JSON]') ||
                desc.startsWith('[BIZ_ARCHIVE_JSON]') ||
                desc.startsWith('[BIZ_AU_CONSENT_JSON]') ||
                desc.startsWith('[ABASTECIMENTO]') ||
                desc.startsWith('[AUTOPILOT]') ||
                desc.startsWith('[BACKUP_KEY_ACCESS]') ||
                desc.startsWith('[PROFIT_WITHDRAWAL]')
              ) return false;
              return inPeriod(je.timestamp);
            });

            let cardFeeRevenue = 0;
            let transferFeeRevenue = 0;
            let depositVolume = 0;
            let transferVolume = 0;
            let depositCount = 0;
            let withdrawalCount = 0;
            const depositClients = new Set<string>();
            const transferClients = new Set<string>();
            const clientDepositMap = new Map<string, number>();
            const clientTransferMap = new Map<string, number>();
            const clientCardSpendMap = new Map<string, number>();
            const clientProfitMap = new Map<string, { userId: string; cardFees: number; transferFees: number; interchange: number; volume: number }>();

            const canonicalUid = (rawId: string) => {
              if (!rawId) return '';
              const u = userById[rawId] || users.find((x: any) => x.rain_user_id === rawId);
              return u ? u.id : rawId;
            };

            const addClientProfit = (uid: string, patch: { cardFees?: number; transferFees?: number; interchange?: number; volume?: number }) => {
              const cid = canonicalUid(uid);
              if (!cid) return;
              const cur = clientProfitMap.get(cid) || { userId: cid, cardFees: 0, transferFees: 0, interchange: 0, volume: 0 };
              cur.cardFees += patch.cardFees || 0;
              cur.transferFees += patch.transferFees || 0;
              cur.interchange += patch.interchange || 0;
              cur.volume += patch.volume || 0;
              clientProfitMap.set(cid, cur);
            };

            for (const je of periodEntries) {
              const kind = classifyEntry(je.description);
              const legs = Array.isArray(je.entries) ? je.entries : [];
              // Em partidas dobradas, receita de taxa entra com sinal negativo em book='fees' (estornos entram positivo e abatem)
              const feeAmt = legs
                .filter((l: any) => l.book === 'fees' && l.accountId !== 'user_' && !String(l.accountId || '').startsWith('user_'))
                .reduce((s: number, l: any) => s + (-Number(l.amount || 0)), 0);
              const userLeg = legs.find((l: any) => String(l.accountId || '').startsWith('user_'));
              const uid = userLeg ? String(userLeg.accountId).replace(/^user_/, '') : '';

              if (kind === 'deposit') {
                const amt = entryAmount(je);
                depositVolume += amt;
                depositCount += 1;
                if (uid) {
                  depositClients.add(uid);
                  clientDepositMap.set(uid, (clientDepositMap.get(uid) || 0) + amt);
                }
              } else if (kind === 'withdraw' || kind === 'internal') {
                const amt = entryAmount(je);
                transferVolume += amt;
                withdrawalCount += 1;
                transferFeeRevenue += feeAmt;
                if (uid) {
                  transferClients.add(uid);
                  clientTransferMap.set(uid, (clientTransferMap.get(uid) || 0) + amt);
                  addClientProfit(uid, { transferFees: feeAmt });
                }
              } else if (kind === 'card' || kind === 'fee') {
                cardFeeRevenue += feeAmt;
                if (uid && feeAmt !== 0) {
                  addClientProfit(uid, { cardFees: feeAmt });
                }
              }
            }

            // Interchange esperado + consumo por cliente + categorias
            const categoryTotals = new Map<string, number>();
            for (const tx of allCardTxs) {
              const amt = Math.abs(Number(tx.amountUsd || 0));
              const ownerId = tx.card?.owner?.id || tx.card?.userId || '';
              if (ownerId) {
                clientCardSpendMap.set(ownerId, (clientCardSpendMap.get(ownerId) || 0) + amt);
                addClientProfit(ownerId, { interchange: amt * (interchangePct / 100), volume: amt });
              }
              const cat = String(tx.merchantCategory || tx.category || 'Outros').split('-')[0].trim() || 'Outros';
              categoryTotals.set(cat, (categoryTotals.get(cat) || 0) + amt);
            }

            const expectedInterchangeUsd = cardVolumeUsd * (interchangePct / 100);
            const activeInterchangeUsd = includeInterchange ? expectedInterchangeUsd : 0;
            const totalRevenueUsd = cardFeeRevenue + transferFeeRevenue + activeInterchangeUsd;

            // Custos variáveis & fixos no período
            const variableCostsUsd = (cardVolumeUsd + transferVolume) * (Number(mc.variableGasCostPct || 0) / 100);
            const cardsInPeriod = allCards.filter((c: any) => inPeriod(c.createdAt || c.issuedAt)).length;
            const kycsInPeriod = users.filter((u: any) => u.kyc_status === 'APPROVED' && inPeriod(u.created_at)).length;
            const fixedCostsPeriodUsd = cardsInPeriod * Number(mc.costPerCardIssuedUsd || 5) + kycsInPeriod * Number(mc.costPerKycUsd || 2);
            const netEstimatedProfitUsd = totalRevenueUsd - variableCostsUsd - fixedCostsPeriodUsd;

            // Ticket médio por cliente (depósitos + transferências)
            const activeMoneyClients = new Set<string>([...depositClients, ...transferClients]);
            const avgTicketPerClientDepTransf = activeMoneyClients.size > 0
              ? (depositVolume + transferVolume) / activeMoneyClients.size
              : 0;

            // % média que cada cliente transfere e consome no cartão do seu saldo total (baseado no volume creditado)
            const isClosedHistoricalRange = metricsPeriod === 'calendar_month' || metricsPeriod === 'custom';
            const pctTransferList: number[] = [];
            const pctCardList: number[] = [];
            for (const u of users) {
              const depositedInPeriod = clientDepositMap.get(u.id) || 0;
              const totalDeposited = isClosedHistoricalRange
                ? depositedInPeriod
                : (depositedInPeriod || Number(u.balance?.due || 0));
              if (totalDeposited <= 0) continue;
              const tVol = clientTransferMap.get(u.id) || 0;
              const cVol = (clientCardSpendMap.get(u.id) || 0) + (clientCardSpendMap.get(u.rain_user_id) || 0);
              pctTransferList.push(Math.min(100, (tVol / totalDeposited) * 100));
              pctCardList.push(Math.min(100, (cVol / totalDeposited) * 100));
            }
            const avgPctTransfer = pctTransferList.length > 0 ? pctTransferList.reduce((a, b) => a + b, 0) / pctTransferList.length : 0;
            const avgPctCardSpend = pctCardList.length > 0 ? pctCardList.reduce((a, b) => a + b, 0) / pctCardList.length : 0;

            // Break-even & Meta
            const combinedTakeRatePct = cardFeeDefaultPct + (includeInterchange ? interchangePct : 0);
            const breakEvenVolumeUsd = combinedTakeRatePct > 0 ? monthlyGoalUsd / (combinedTakeRatePct / 100) : 0;
            const goalProgressPct = monthlyGoalUsd > 0 ? Math.min(100, (totalRevenueUsd / monthlyGoalUsd) * 100) : 0;

            // Top categorias e Ranking de lucro
            const topCategories = Array.from(categoryTotals.entries())
              .sort((a, b) => b[1] - a[1])
              .slice(0, 6);

            const profitRanking = Array.from(clientProfitMap.values())
              .map(row => {
                const u = userById[row.userId] || users.find((x: any) => x.rain_user_id === row.userId);
                const totalProfit = row.cardFees + row.transferFees + (includeInterchange ? row.interchange : 0);
                return { ...row, user: u, totalProfit };
              })
              .sort((a, b) => b.totalProfit - a.totalProfit)
              .slice(0, 10);

            const totalMovedVolumeUsd = depositVolume + transferVolume + cardVolumeUsd;
            const totalTxCount = allCardTxs.length + depositCount + withdrawalCount;
            const newUsersInPeriod = users.filter((u: any) => inPeriod(u.created_at)).length;
            const activeCardClientsInPeriod = new Set(
              allCardTxs
                .map((tx) => canonicalUid(tx.card?.owner?.id || tx.card?.userId || ''))
                .filter(Boolean)
            ).size;
            const dailyAvgMovedUsd = dateWin.daysCount && dateWin.daysCount > 0 ? totalMovedVolumeUsd / dateWin.daysCount : null;
            const dailyAvgRevenueUsd = dateWin.daysCount && dateWin.daysCount > 0 ? totalRevenueUsd / dateWin.daysCount : null;

            // Agrupamento concreto Mês a Mês (YYYY-MM) com as mesmas regras de negócio do painel
            type MonthlyBucket = {
              ym: string;
              depositVolume: number;
              depositCount: number;
              transferVolume: number;
              withdrawalCount: number;
              cardVolumeUsd: number;
              cardTxCount: number;
              declinedCount: number;
              cardFeeRevenue: number;
              transferFeeRevenue: number;
              cardsIssued: number;
              newUsers: number;
              kycsApproved: number;
            };
            const monthMap = new Map<string, MonthlyBucket>();
            const ensureMonth = (ym: string): MonthlyBucket => {
              let bucket = monthMap.get(ym);
              if (!bucket) {
                bucket = {
                  ym,
                  depositVolume: 0,
                  depositCount: 0,
                  transferVolume: 0,
                  withdrawalCount: 0,
                  cardVolumeUsd: 0,
                  cardTxCount: 0,
                  declinedCount: 0,
                  cardFeeRevenue: 0,
                  transferFeeRevenue: 0,
                  cardsIssued: 0,
                  newUsers: 0,
                  kycsApproved: 0
                };
                monthMap.set(ym, bucket);
              }
              return bucket;
            };

            for (const je of entries) {
              const desc = String(je.description || '');
              if (
                desc.startsWith('[PLATFORM_SETTINGS_JSON]') ||
                desc.startsWith('[BIZ_LEDGER_JSON]') ||
                desc.startsWith('[BIZ_ARCHIVE_JSON]') ||
                desc.startsWith('[BIZ_AU_CONSENT_JSON]') ||
                desc.startsWith('[ABASTECIMENTO]') ||
                desc.startsWith('[AUTOPILOT]') ||
                desc.startsWith('[BACKUP_KEY_ACCESS]') ||
                desc.startsWith('[PROFIT_WITHDRAWAL]')
              ) continue;
              const ym = toLocalYearMonth(je.timestamp);
              if (!ym) continue;
              const b = ensureMonth(ym);
              const kind = classifyEntry(desc);
              const legs = Array.isArray(je.entries) ? je.entries : [];
              const feeAmt = legs
                .filter((l: any) => l.book === 'fees' && l.accountId !== 'user_' && !String(l.accountId || '').startsWith('user_'))
                .reduce((s: number, l: any) => s + (-Number(l.amount || 0)), 0);

              if (kind === 'deposit') {
                b.depositVolume += entryAmount(je);
                b.depositCount += 1;
              } else if (kind === 'withdraw' || kind === 'internal') {
                b.transferVolume += entryAmount(je);
                b.withdrawalCount += 1;
                b.transferFeeRevenue += feeAmt;
              } else if (kind === 'card' || kind === 'fee') {
                b.cardFeeRevenue += feeAmt;
              }
            }

            for (const c of allCards) {
              const issueYm = toLocalYearMonth(c.createdAt || c.issuedAt);
              if (issueYm) ensureMonth(issueYm).cardsIssued += 1;

              const txs = Array.isArray(c.transactions) ? c.transactions : [];
              for (const tx of txs) {
                const ym = toLocalYearMonth(tx.authorizedAt || tx.postedAt || tx.createdAt || tx.timestamp);
                if (!ym) continue;
                const b = ensureMonth(ym);
                const st = String(tx.status || '').toLowerCase();
                if (st === 'declined' || st === 'reversed') {
                  if (st === 'declined') b.declinedCount += 1;
                } else {
                  b.cardVolumeUsd += Math.abs(Number(tx.amountUsd || 0));
                  b.cardTxCount += 1;
                }
              }
            }

            for (const u of users) {
              const uYm = toLocalYearMonth(u.created_at);
              if (!uYm) continue;
              const b = ensureMonth(uYm);
              b.newUsers += 1;
              if (u.kyc_status === 'APPROVED') b.kycsApproved += 1;
            }

            const varGasPct = Number(mc.variableGasCostPct || 0);
            const cardIssueCostUsd = Number(mc.costPerCardIssuedUsd || 5);
            const kycUnitCostUsd = Number(mc.costPerKycUsd || 2);

            const monthlyRows = Array.from(monthMap.values())
              .sort((a, b) => b.ym.localeCompare(a.ym))
              .map((b) => {
                const totalMoved = b.depositVolume + b.transferVolume + b.cardVolumeUsd;
                const cashFees = b.cardFeeRevenue + b.transferFeeRevenue;
                const interchangeUsd = b.cardVolumeUsd * (interchangePct / 100);
                const totalRevenue = cashFees + (includeInterchange ? interchangeUsd : 0);
                const variableCosts = (b.cardVolumeUsd + b.transferVolume) * (varGasPct / 100);
                const fixedCosts = b.cardsIssued * cardIssueCostUsd + b.kycsApproved * kycUnitCostUsd;
                const netProfit = totalRevenue - variableCosts - fixedCosts;
                return {
                  ...b,
                  totalMoved,
                  cashFees,
                  interchangeUsd,
                  totalRevenue,
                  variableCosts,
                  fixedCosts,
                  netProfit
                };
              });

            const monthlyTotals = monthlyRows.reduce(
              (acc, r) => ({
                depositVolume: acc.depositVolume + r.depositVolume,
                depositCount: acc.depositCount + r.depositCount,
                transferVolume: acc.transferVolume + r.transferVolume,
                withdrawalCount: acc.withdrawalCount + r.withdrawalCount,
                cardVolumeUsd: acc.cardVolumeUsd + r.cardVolumeUsd,
                cardTxCount: acc.cardTxCount + r.cardTxCount,
                totalMoved: acc.totalMoved + r.totalMoved,
                cashFees: acc.cashFees + r.cashFees,
                interchangeUsd: acc.interchangeUsd + r.interchangeUsd,
                totalRevenue: acc.totalRevenue + r.totalRevenue,
                newUsers: acc.newUsers + r.newUsers,
                kycsApproved: acc.kycsApproved + r.kycsApproved,
                cardsIssued: acc.cardsIssued + r.cardsIssued,
                netProfit: acc.netProfit + r.netProfit
              }),
              {
                depositVolume: 0,
                depositCount: 0,
                transferVolume: 0,
                withdrawalCount: 0,
                cardVolumeUsd: 0,
                cardTxCount: 0,
                totalMoved: 0,
                cashFees: 0,
                interchangeUsd: 0,
                totalRevenue: 0,
                newUsers: 0,
                kycsApproved: 0,
                cardsIssued: 0,
                netProfit: 0
              }
            );

            const availableMonths = monthlyRows.map((r) => r.ym).slice(0, 6);

            const handleExportPeriodCsv = () => {
              const slug = metricsPeriod === 'calendar_month'
                ? metricsSelectedMonth
                : metricsPeriod === 'custom'
                  ? `${metricsCustomStart}_a_${metricsCustomEnd}`
                  : metricsPeriod;
              const rows: Array<Array<string | number>> = [
                ['Período', dateWin.label, dateWin.rangeText],
                ['Dias no período', dateWin.daysCount ?? 'Histórico completo', ''],
                ['Depósitos (Volume USDT)', depositVolume.toFixed(2), `${depositCount} operações`],
                ['Saques / P2P (Volume USDT)', transferVolume.toFixed(2), `${withdrawalCount} operações`],
                ['Compras no Cartão (Volume USD)', cardVolumeUsd.toFixed(2), `${allCardTxs.length} compras (${declinedCardTxs.length} recusadas)`],
                ['Montante Geral Movimentado (USD)', totalMovedVolumeUsd.toFixed(2), `${totalTxCount} transações`],
                ['Receita Taxas Cartão (USDT)', cardFeeRevenue.toFixed(2), ''],
                ['Receita Taxas Transferência (USDT)', transferFeeRevenue.toFixed(2), ''],
                ['Interchange Esperado (USD)', expectedInterchangeUsd.toFixed(2), includeInterchange ? 'Somado na receita' : 'Oculto na receita'],
                ['Receita Total no Período (USD)', totalRevenueUsd.toFixed(2), ''],
                ['Custos Variáveis Gás/Bridge (USD)', variableCostsUsd.toFixed(2), `${varGasPct}%`],
                ['Custos Fixos Cartões + KYC (USD)', fixedCostsPeriodUsd.toFixed(2), `${cardsInPeriod} cartões · ${kycsInPeriod} KYCs`],
                ['Resultado Líquido Estimado (USD)', netEstimatedProfitUsd.toFixed(2), ''],
                ['Novos Cadastros no Período', newUsersInPeriod, `${activeCardClientsInPeriod} ativos no cartão`],
                ['Ticket Médio / Compra Cartão (USD)', avgTicketPurchase.toFixed(2), `Aprovação: ${approvalRatePct.toFixed(1)}%`],
                ['Ticket Médio / Cliente Dep.+Transf. (USD)', avgTicketPerClientDepTransf.toFixed(2), `${activeMoneyClients.size} clientes`],
                ['', '', ''],
                ['TOP CLIENTES POR LUCRO', 'Receita Total (USD)', 'Volume Cartão (USD)']
              ];
              for (const row of profitRanking) {
                rows.push([
                  row.user?.fullName || row.user?.username || row.user?.email || row.userId,
                  row.totalProfit.toFixed(2),
                  row.volume.toFixed(2)
                ]);
              }
              rows.push(['', '', '']);
              rows.push(['CATEGORIAS DE CONSUMO', 'Volume (USD)', '% do Cartão']);
              for (const [cat, val] of topCategories) {
                rows.push([cat, val.toFixed(2), cardVolumeUsd > 0 ? `${((val / cardVolumeUsd) * 100).toFixed(1)}%` : '0%']);
              }
              downloadCsv(`korepay-metricas-${slug}.csv`, ['Indicador', 'Valor', 'Detalhes'], rows);
              addToast('success', 'Relatório CSV do período exportado.');
            };

            const handleExportMonthlyCsv = () => {
              const headers = [
                'Mês (YYYY-MM)',
                'Mês (Descrição)',
                'Depósitos (USDT)',
                'Qtd Depósitos',
                'Saques/Transf. (USDT)',
                'Qtd Saques/Transf.',
                'Vol. Cartão (USD)',
                'Qtd Compras Cartão',
                'Montante Total Movimentado (USD)',
                'Taxas Caixa (USDT)',
                'Interchange Estimado (USD)',
                'Receita Total (USD)',
                'Novos Cadastros',
                'KYCs Aprovados',
                'Cartões Emitidos',
                'Lucro Líquido Estimado (USD)'
              ];
              const rows = monthlyRows.map((r) => [
                r.ym,
                formatYearMonthPtBr(r.ym),
                r.depositVolume.toFixed(2),
                r.depositCount,
                r.transferVolume.toFixed(2),
                r.withdrawalCount,
                r.cardVolumeUsd.toFixed(2),
                r.cardTxCount,
                r.totalMoved.toFixed(2),
                r.cashFees.toFixed(2),
                r.interchangeUsd.toFixed(2),
                r.totalRevenue.toFixed(2),
                r.newUsers,
                r.kycsApproved,
                r.cardsIssued,
                r.netProfit.toFixed(2)
              ]);
              rows.push([
                'TOTAL',
                'Total Histórico',
                monthlyTotals.depositVolume.toFixed(2),
                monthlyTotals.depositCount,
                monthlyTotals.transferVolume.toFixed(2),
                monthlyTotals.withdrawalCount,
                monthlyTotals.cardVolumeUsd.toFixed(2),
                monthlyTotals.cardTxCount,
                monthlyTotals.totalMoved.toFixed(2),
                monthlyTotals.cashFees.toFixed(2),
                monthlyTotals.interchangeUsd.toFixed(2),
                monthlyTotals.totalRevenue.toFixed(2),
                monthlyTotals.newUsers,
                monthlyTotals.kycsApproved,
                monthlyTotals.cardsIssued,
                monthlyTotals.netProfit.toFixed(2)
              ]);
              downloadCsv('korepay-resumo-mensal.csv', headers, rows);
              addToast('success', 'Tabela mensal exportada em CSV.');
            };

            return (
              <>
                {/* Barra de Período + Botões de Ação */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div className="adm-seg" style={{ flexWrap: 'wrap' }}>
                    {([
                      ['today', 'Hoje'],
                      ['7d', '7 dias'],
                      ['30d', '30 dias'],
                      ['month', 'Este mês'],
                      ['calendar_month', 'Por mês'],
                      ['custom', 'Personalizado'],
                      ['all', 'Tudo']
                    ] as const).map(([key, lbl]) => (
                      <button key={key} className={metricsPeriod === key ? 'on' : ''} onClick={() => setMetricsPeriod(key)}>
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="adm-btn adm-btn-sm"
                      onClick={() => {
                        setIncludeInterchange(v => {
                          const next = !v;
                          try { localStorage.setItem('korepay_metrics_include_interchange', String(next)); } catch {}
                          return next;
                        });
                      }}
                      style={{
                        background: includeInterchange ? 'rgba(34,197,94,0.14)' : 'rgba(255,255,255,0.04)',
                        borderColor: includeInterchange ? 'rgba(34,197,94,0.4)' : 'rgba(255,255,255,0.12)',
                        color: includeInterchange ? '#4ADE80' : '#A1A1AA'
                      }}
                      title="Incluir ou excluir o Interchange estimado das métricas somadas"
                    >
                      {includeInterchange ? '✓ Interchange somado' : '○ Sem Interchange'}
                    </button>
                    <button type="button" className="adm-btn adm-btn-sm" onClick={handleExportPeriodCsv} title="Baixar métricas deste período em CSV">
                      <FileDown size={13} /> Exportar CSV
                    </button>
                    <button className="adm-btn adm-btn-sm" onClick={() => setShowMetricsConfig(v => !v)}>
                      <Settings size={13} /> {showMetricsConfig ? 'Ocultar parâmetros' : 'Ajustar Metas & Custos'}
                    </button>
                  </div>
                </div>

                {/* Sub-barra de Calendário por Mês / Datas Personalizadas + Resumo do Recorte */}
                <div
                  style={{
                    background: '#101216',
                    border: '1px solid var(--line-2)',
                    borderRadius: 10,
                    padding: '10px 14px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10
                  }}
                >
                  {metricsPeriod === 'calendar_month' && (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="adm-btn adm-btn-sm"
                          onClick={() => setMetricsSelectedMonth((m) => shiftYearMonth(m, -1))}
                          title="Mês anterior"
                          style={{ padding: '0 8px' }}
                        >
                          <ChevronLeft size={14} />
                        </button>
                        <input
                          type="month"
                          className="adm-input mono"
                          value={metricsSelectedMonth}
                          onChange={(e) => e.target.value && setMetricsSelectedMonth(e.target.value)}
                          style={{ width: 170, height: 34, colorScheme: 'dark' }}
                        />
                        <button
                          type="button"
                          className="adm-btn adm-btn-sm"
                          onClick={() => setMetricsSelectedMonth((m) => shiftYearMonth(m, 1))}
                          title="Próximo mês"
                          style={{ padding: '0 8px' }}
                        >
                          <ChevronRight size={14} />
                        </button>

                        {availableMonths.length > 0 && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', marginLeft: 4 }}>
                            {availableMonths.map((ym) => {
                              const active = metricsSelectedMonth === ym;
                              return (
                                <button
                                  key={ym}
                                  type="button"
                                  className="adm-btn adm-btn-sm"
                                  onClick={() => setMetricsSelectedMonth(ym)}
                                  style={{
                                    height: 28,
                                    padding: '0 9px',
                                    fontSize: 11.5,
                                    background: active ? 'rgba(255,94,0,0.16)' : 'rgba(255,255,255,0.03)',
                                    borderColor: active ? 'rgba(255,94,0,0.5)' : 'var(--line-2)',
                                    color: active ? '#FF8B47' : 'var(--muted)'
                                  }}
                                >
                                  {formatYearMonthShortPtBr(ym)}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                      <span className="adm-pill bg-muted t-muted adm-mono">
                        {dateWin.rangeText} · {dateWin.daysCount} dias
                      </span>
                    </div>
                  )}

                  {metricsPeriod === 'custom' && (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span className="t-muted" style={{ fontSize: 12, fontWeight: 600 }}>De</span>
                        <input
                          type="date"
                          className="adm-input mono"
                          value={metricsCustomStart}
                          onChange={(e) => setMetricsCustomStart(e.target.value)}
                          style={{ width: 152, height: 34, colorScheme: 'dark' }}
                        />
                        <span className="t-muted" style={{ fontSize: 12, fontWeight: 600 }}>Até</span>
                        <input
                          type="date"
                          className="adm-input mono"
                          value={metricsCustomEnd}
                          onChange={(e) => setMetricsCustomEnd(e.target.value)}
                          style={{ width: 152, height: 34, colorScheme: 'dark' }}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', marginLeft: 4 }}>
                          <button
                            type="button"
                            className="adm-btn adm-btn-sm"
                            style={{ height: 28, padding: '0 9px', fontSize: 11.5 }}
                            onClick={() => {
                              const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
                              const prevEnd = new Date(now.getFullYear(), now.getMonth(), 0);
                              setMetricsCustomStart(getLocalDateStr(prevStart));
                              setMetricsCustomEnd(getLocalDateStr(prevEnd));
                            }}
                          >
                            Mês passado
                          </button>
                          <button
                            type="button"
                            className="adm-btn adm-btn-sm"
                            style={{ height: 28, padding: '0 9px', fontSize: 11.5 }}
                            onClick={() => {
                              const qStartMonth = Math.floor(now.getMonth() / 3) * 3;
                              const qStart = new Date(now.getFullYear(), qStartMonth, 1);
                              setMetricsCustomStart(getLocalDateStr(qStart));
                              setMetricsCustomEnd(getLocalDateStr(now));
                            }}
                          >
                            Trimestre atual
                          </button>
                          <button
                            type="button"
                            className="adm-btn adm-btn-sm"
                            style={{ height: 28, padding: '0 9px', fontSize: 11.5 }}
                            onClick={() => {
                              const yStart = new Date(now.getFullYear(), 0, 1);
                              setMetricsCustomStart(getLocalDateStr(yStart));
                              setMetricsCustomEnd(getLocalDateStr(now));
                            }}
                          >
                            Ano atual
                          </button>
                        </div>
                      </div>
                      {dateWin.isInvalidCustom ? (
                        <span className="adm-pill bg-neg t-neg">
                          Data inicial deve ser menor ou igual à data final
                        </span>
                      ) : (
                        <span className="adm-pill bg-muted t-muted adm-mono">
                          {dateWin.rangeText} · {dateWin.daysCount} dia(s)
                        </span>
                      )}
                    </div>
                  )}

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, fontSize: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, color: 'var(--muted)' }}>
                      <Calendar size={13} className="t-brand" />
                      <span>
                        Período: <strong style={{ color: 'var(--text)' }}>{dateWin.label}</strong>{' '}
                        <span className="adm-mono">
                          ({dateWin.rangeText}{dateWin.daysCount ? ` · ${dateWin.daysCount} dia(s)` : ''})
                        </span>
                      </span>
                    </div>
                    {!dateWin.isInvalidCustom && (
                      <div className="adm-mono t-muted" style={{ fontSize: 11.5 }}>
                        {dailyAvgMovedUsd !== null && (
                          <>Média/dia: <span style={{ color: 'var(--text)' }}>${fmt(dailyAvgMovedUsd)}</span> mov. · <span className="t-pos">${fmt(dailyAvgRevenueUsd || 0)}</span> receita · </>
                        )}
                        <span style={{ color: 'var(--text)' }}>{newUsersInPeriod}</span> novos cad. · <span style={{ color: 'var(--text)' }}>{activeCardClientsInPeriod}</span> ativos no cartão
                      </div>
                    )}
                  </div>
                </div>

                {/* Painel editável de Metas & Custos */}
                {showMetricsConfig && (
                  <div className="adm-card">
                    <div className="adm-card-head" style={{ alignItems: 'center' }}>
                      <div>
                        <h3 className="adm-card-title">Parâmetros de Metas, Interchange & Custos</h3>
                        <div className="adm-card-sub">Altere qualquer premissa para recalcular o break-even e o lucro em tempo real.</div>
                      </div>
                      <button
                        className="adm-btn adm-btn-primary adm-btn-sm"
                        disabled={savingSettings}
                        onClick={async () => {
                          setSavingSettings(true);
                          try {
                            const res = await fetch('/api/rain-gateway?action=update-platform-settings', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ settings: platformSettings })
                            });
                            const d = await res.json().catch(() => ({}));
                            if (!res.ok) throw new Error(d.error || `HTTP ${res.status}`);
                            if (d.settings) setPlatformSettings(d.settings);
                            addToast('success', 'Parâmetros de métricas e metas salvos!');
                          } catch (err: any) {
                            addToast('error', `Erro ao salvar: ${err.message}`);
                          } finally {
                            setSavingSettings(false);
                          }
                        }}
                      >
                        <Check size={13} /> {savingSettings ? 'Salvando...' : 'Salvar parâmetros'}
                      </button>
                    </div>
                    <div className="adm-card-body" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 12 }}>
                      <div>
                        <label className="adm-label">Custo Mensal / Meta ($)</label>
                        <input type="number" className="adm-input mono" value={mc.monthlyFixedCostUsd}
                          onChange={(e) => setPlatformSettings((p: any) => ({ ...p, metricsConfig: { ...mc, monthlyFixedCostUsd: Number(e.target.value) } }))} />
                      </div>
                      <div>
                        <label className="adm-label">Interchange Esperado (%)</label>
                        <input type="number" step="0.1" className="adm-input mono" value={mc.interchangeRatePct}
                          onChange={(e) => setPlatformSettings((p: any) => ({ ...p, metricsConfig: { ...mc, interchangeRatePct: Number(e.target.value) } }))} />
                      </div>
                      <div>
                        <label className="adm-label">Custo Emissão Cartão ($)</label>
                        <input type="number" step="0.5" className="adm-input mono" value={mc.costPerCardIssuedUsd}
                          onChange={(e) => setPlatformSettings((p: any) => ({ ...p, metricsConfig: { ...mc, costPerCardIssuedUsd: Number(e.target.value) } }))} />
                      </div>
                      <div>
                        <label className="adm-label">Custo por KYC ($)</label>
                        <input type="number" step="0.5" className="adm-input mono" value={mc.costPerKycUsd}
                          onChange={(e) => setPlatformSettings((p: any) => ({ ...p, metricsConfig: { ...mc, costPerKycUsd: Number(e.target.value) } }))} />
                      </div>
                      <div>
                        <label className="adm-label">Custo Variável Gás (%)</label>
                        <input type="number" step="0.05" className="adm-input mono" value={mc.variableGasCostPct}
                          onChange={(e) => setPlatformSettings((p: any) => ({ ...p, metricsConfig: { ...mc, variableGasCostPct: Number(e.target.value) } }))} />
                      </div>
                    </div>
                  </div>
                )}

                {/* Meta Mensal & Break-Even */}
                <div className="adm-card">
                  <div className="adm-card-head" style={{ alignItems: 'center' }}>
                    <div>
                      <h3 className="adm-card-title"><Scale size={16} className="t-brand" /> Meta Mensal & Break-Even</h3>
                      <div className="adm-card-sub">
                        Período: <strong>{dateWin.label}</strong> · Baseado na meta mensal de <strong>${fmt(monthlyGoalUsd)} USD</strong> · Take-rate combinado: <strong>{fmt(combinedTakeRatePct, 2)}%</strong> ({fmt(cardFeeDefaultPct, 1)}% taxa cartão + {fmt(interchangePct, 1)}% interchange).
                      </div>
                    </div>
                    <span className={`adm-pill ${goalProgressPct >= 100 ? 'bg-pos t-pos' : 'bg-brand t-brand'}`}>
                      {fmt(goalProgressPct, 1)}% da meta
                    </span>
                  </div>
                  <div className="adm-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div className="adm-bar" style={{ height: 10, marginTop: 0 }}>
                      <span style={{ width: `${goalProgressPct}%`, background: goalProgressPct >= 100 ? 'var(--pos)' : 'var(--brand)' }} />
                    </div>
                    <div className="adm-grid-4">
                      <div className="adm-detail-box">
                        <div className="adm-kpi-label">{includeInterchange ? 'Receita Total (Taxas + Interchange)' : 'Receita Total (Somente Taxas)'}</div>
                        <div className="adm-mono t-pos" style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>${fmt(totalRevenueUsd)}</div>
                        <div className="adm-kpi-sub">
                          {includeInterchange
                            ? `No caixa: $${fmt(cardFeeRevenue + transferFeeRevenue)} · Interchange: $${fmt(expectedInterchangeUsd)}`
                            : `Cartão: $${fmt(cardFeeRevenue)} · Transferências: $${fmt(transferFeeRevenue)} (Interchange oculto)`}
                        </div>
                      </div>
                      <div className="adm-detail-box">
                        <div className="adm-kpi-label">Meta Break-Even Mensal</div>
                        <div className="adm-mono" style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>${fmt(monthlyGoalUsd)}</div>
                        <div className="adm-kpi-sub">Custo médio mensal estimado</div>
                      </div>
                      <div className="adm-detail-box">
                        <div className="adm-kpi-label">Volume Cartão p/ Break-Even</div>
                        <div className="adm-mono t-info" style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>${fmt(breakEvenVolumeUsd)}</div>
                        <div className="adm-kpi-sub">Com {fmt(combinedTakeRatePct, 2)}% de receita total</div>
                      </div>
                      <div className="adm-detail-box">
                        <div className="adm-kpi-label">Resultado Líquido (Período)</div>
                        <div className={`adm-mono ${netEstimatedProfitUsd >= 0 ? 't-pos' : 't-neg'}`} style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>
                          {netEstimatedProfitUsd >= 0 ? '+' : ''}${fmt(netEstimatedProfitUsd)}
                        </div>
                        <div className="adm-kpi-sub">Receita − custos variáveis e fixos</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Grid 0: Montante Geral Movimentado & Contagens de Operações */}
                <div className="adm-kpis">
                  <div
                    className="adm-kpi adm-kpi-click"
                    onClick={() => setMetricModal({
                      title: 'Montante Movimentado (Geral)',
                      value: `$${fmt(totalMovedVolumeUsd)} USD`,
                      summary: 'Soma total de tudo que os clientes movimentaram na KorePay dentro do período selecionado (Depósitos + Saques/P2P + Compras no Cartão).',
                      formula: 'Depósitos + Saques/Transferências + Compras no Cartão',
                      breakdown: [
                        { label: `Depósitos (${depositCount})`, value: `$${fmt(depositVolume)} USDT`, tone: 'pos' },
                        { label: `Saques / Transferências (${withdrawalCount})`, value: `$${fmt(transferVolume)} USDT`, tone: 'warn' },
                        { label: `Compras no Cartão (${allCardTxs.length})`, value: `$${fmt(cardVolumeUsd)} USD`, tone: 'info' },
                        { label: 'Total Geral Movimentado', value: `$${fmt(totalMovedVolumeUsd)} USD`, tone: 'pos' }
                      ],
                      rule: 'Respeita o filtro de período selecionado no topo da aba Métricas.'
                    })}
                  >
                    <span className="adm-kpi-label">Montante Movimentado (Geral)</span>
                    <div className="adm-kpi-val t-brand">${fmt(totalMovedVolumeUsd)}</div>
                    <div className="adm-kpi-foot">Depósitos + Saques + Cartão no período</div>
                  </div>
                  <div
                    className="adm-kpi adm-kpi-click"
                    onClick={() => setMetricModal({
                      title: 'Quantidade de Transações',
                      value: `${totalTxCount}`,
                      summary: 'Total de operações concluídas pelos clientes no período selecionado.',
                      formula: 'Compras Cartão + Depósitos + Saques/P2P',
                      breakdown: [
                        { label: 'Compras no Cartão (aprovadas/hold)', value: `${allCardTxs.length}`, tone: 'info' },
                        { label: 'Depósitos creditados', value: `${depositCount}`, tone: 'pos' },
                        { label: 'Saques & Transferências', value: `${withdrawalCount}`, tone: 'warn' }
                      ],
                      rule: 'Inclui todas as movimentações financeiras do período.'
                    })}
                  >
                    <span className="adm-kpi-label">Quantidade de Transações</span>
                    <div className="adm-kpi-val">{totalTxCount}</div>
                    <div className="adm-kpi-foot">{allCardTxs.length} cartão · {depositCount} dep. · {withdrawalCount} saques</div>
                  </div>
                  <div className="adm-kpi">
                    <span className="adm-kpi-label">Quantidade de Depósitos</span>
                    <div className="adm-kpi-val t-pos">{depositCount}</div>
                    <div className="adm-kpi-foot">Volume: ${fmt(depositVolume)} USDT</div>
                  </div>
                  <div className="adm-kpi">
                    <span className="adm-kpi-label">Quantidade de Saques</span>
                    <div className="adm-kpi-val t-warn">{withdrawalCount}</div>
                    <div className="adm-kpi-foot">Volume: ${fmt(transferVolume)} USDT</div>
                  </div>
                </div>

                {/* Grid 1: Volume & Receitas */}
                <div className="adm-kpis">
                  <div className="adm-kpi adm-kpi-click" onClick={() => setMetricModal({ title: 'Volume de Compras no Cartão', value: `$${fmt(cardVolumeUsd)} USD`, summary: 'Soma de todas as compras aprovadas e em hold no cartão Visa dentro do período selecionado.', formula: 'SUM(compras aprovadas + holds)', breakdown: [{ label: 'Volume no período', value: `$${fmt(cardVolumeUsd)} USD`, tone: 'info' }, { label: 'Transações', value: `${allCardTxs.length}` }], rule: 'Base principal para cálculo de receita de cartão e interchange.' })}>
                    <span className="adm-kpi-label">Volume Compras Cartão</span>
                    <div className="adm-kpi-val">${fmt(cardVolumeUsd)}</div>
                    <div className="adm-kpi-foot">{allCardTxs.length} compras no período</div>
                  </div>
                  <div className="adm-kpi adm-kpi-click" onClick={() => setMetricModal({ title: 'Receita de Holds + Liquidações', value: `$${fmt(cardFeeRevenue)} USDT`, summary: 'Taxas de compra no cartão já lançadas no livro-razão (holds + liquidadas).', formula: 'SUM(taxas de cartão no período)', breakdown: [{ label: 'Receita cartão', value: `$${fmt(cardFeeRevenue)} USDT`, tone: 'pos' }], rule: 'Reflete a taxa configurada (padrão ou individual VIP/PJ).' })}>
                    <span className="adm-kpi-label">Receita Holds + Liquidação</span>
                    <div className="adm-kpi-val t-pos">+${fmt(cardFeeRevenue)}</div>
                    <div className="adm-kpi-foot">Taxa cartão ({fmt(cardFeeDefaultPct, 1)}% padrão)</div>
                  </div>
                  <div className="adm-kpi adm-kpi-click" onClick={() => setMetricModal({ title: 'Receita de Taxas de Transferência', value: `$${fmt(transferFeeRevenue)} USDT`, summary: 'Total arrecadado em taxas de saques on-chain e transferências internas.', formula: 'SUM(taxas de saque/transferência no período)', breakdown: [{ label: 'Receita transferências', value: `$${fmt(transferFeeRevenue)} USDT`, tone: 'pos' }, { label: 'Volume transferido', value: `$${fmt(transferVolume)} USDT` }], rule: 'Regra atual: 1% ou mínimo $3.50 USDT.' })}>
                    <span className="adm-kpi-label">Receita Taxas Transferência</span>
                    <div className="adm-kpi-val t-pos">+${fmt(transferFeeRevenue)}</div>
                    <div className="adm-kpi-foot">Sobre ${fmt(transferVolume)} transferidos</div>
                  </div>
                  {includeInterchange && (
                    <div className="adm-kpi adm-kpi-click" onClick={() => setMetricModal({ title: 'Receita Esperada do Interchange', value: `$${fmt(expectedInterchangeUsd)} USD`, summary: 'Receita estimada paga pela bandeira Visa/Rain sobre o volume transacionado no cartão.', formula: `Volume Cartão × ${interchangePct}%`, breakdown: [{ label: 'Volume Cartão', value: `$${fmt(cardVolumeUsd)} USD` }, { label: 'Taxa Interchange', value: `${interchangePct}%` }, { label: 'Interchange Esperado', value: `+$${fmt(expectedInterchangeUsd)} USD`, tone: 'info' }], rule: 'Percentual editável em "Ajustar Metas & Custos".' })}>
                      <span className="adm-kpi-label">Interchange Esperado ({interchangePct}%)</span>
                      <div className="adm-kpi-val t-info">+${fmt(expectedInterchangeUsd)}</div>
                      <div className="adm-kpi-foot">Repasse estimado Visa / Rain</div>
                    </div>
                  )}
                </div>

                {/* Grid 2: Custos, Aprovação & Tickets */}
                <div className="adm-kpis">
                  <div className="adm-kpi adm-kpi-click" onClick={() => setMetricModal({ title: 'Custos Variáveis (Gás & Bridge)', value: `$${fmt(variableCostsUsd)} USD`, summary: 'Estimativa de custos variáveis de rede (SOL, TRX, SimpleSwap/deBridge) sobre o volume movimentado.', formula: `(Volume Cartão + Transferências) × ${mc.variableGasCostPct}%`, breakdown: [{ label: 'Volume movimentado', value: `$${fmt(cardVolumeUsd + transferVolume)} USD` }, { label: 'Custo variável estimado', value: `$${fmt(variableCostsUsd)} USD`, tone: 'warn' }], rule: 'Ajustável em "Ajustar Metas & Custos".' })}>
                    <span className="adm-kpi-label">Custos Variáveis (Gás/Bridge)</span>
                    <div className="adm-kpi-val t-warn">-${fmt(variableCostsUsd)}</div>
                    <div className="adm-kpi-foot">{mc.variableGasCostPct}% sobre volume</div>
                  </div>
                  <div className="adm-kpi adm-kpi-click" onClick={() => setMetricModal({ title: 'Custos Fixos (Cartões + KYC)', value: `$${fmt(fixedCostsPeriodUsd)} USD`, summary: 'Custos diretos de emissão de cartões e aprovações de KYC no período.', formula: `(Cartões × $${mc.costPerCardIssuedUsd}) + (KYCs × $${mc.costPerKycUsd})`, breakdown: [{ label: `Cartões emitidos (${cardsInPeriod})`, value: `$${fmt(cardsInPeriod * Number(mc.costPerCardIssuedUsd || 5))}` }, { label: `KYCs aprovados (${kycsInPeriod})`, value: `$${fmt(kycsInPeriod * Number(mc.costPerKycUsd || 2))}` }], rule: 'Valores unitários editáveis em "Ajustar Metas & Custos".' })}>
                    <span className="adm-kpi-label">Custos Fixos (Cartão + KYC)</span>
                    <div className="adm-kpi-val t-warn">-${fmt(fixedCostsPeriodUsd)}</div>
                    <div className="adm-kpi-foot">{cardsInPeriod} cartões · {kycsInPeriod} KYCs</div>
                  </div>
                  <div className="adm-kpi adm-kpi-click" onClick={() => setMetricModal({ title: 'Taxa de Aprovação dos Cartões', value: `${fmt(approvalRatePct, 1)}%`, summary: 'Percentual de compras aprovadas sobre o total de tentativas no período.', formula: 'Aprovadas ÷ (Aprovadas + Recusadas) × 100', breakdown: [{ label: 'Aprovadas / Hold', value: `${allCardTxs.length}`, tone: 'pos' }, { label: 'Recusadas', value: `${declinedCardTxs.length}`, tone: 'neg' }], rule: 'Ideal manter acima de 85%.' })}>
                    <span className="adm-kpi-label">Taxa de Aprovação Cartões</span>
                    <div className={`adm-kpi-val ${approvalRatePct >= 85 ? 't-pos' : 't-warn'}`}>{fmt(approvalRatePct, 1)}%</div>
                    <div className="adm-kpi-foot">{declinedCardTxs.length} recusada(s)</div>
                  </div>
                  <div className="adm-kpi adm-kpi-click" onClick={() => setMetricModal({ title: 'Ticket Médio por Compra', value: `$${fmt(avgTicketPurchase)} USD`, summary: 'Valor médio de cada compra aprovada no cartão Visa no período.', formula: 'Volume Cartão ÷ Qtd. Compras', breakdown: [{ label: 'Volume Cartão', value: `$${fmt(cardVolumeUsd)} USD` }, { label: 'Compras', value: `${allCardTxs.length}` }], rule: 'Mede o perfil de gasto dos titulares.' })}>
                    <span className="adm-kpi-label">Ticket Médio / Compra</span>
                    <div className="adm-kpi-val">${fmt(avgTicketPurchase)}</div>
                    <div className="adm-kpi-foot">Média por transação Visa</div>
                  </div>
                </div>

                {/* Grid 3: Comportamento de Saldo & Ticket por Cliente */}
                <div className="adm-grid-3">
                  <div className="adm-kpi">
                    <span className="adm-kpi-label">Ticket Médio / Cliente (Dep. + Transf.)</span>
                    <div className="adm-kpi-val">${fmt(avgTicketPerClientDepTransf)}</div>
                    <div className="adm-kpi-foot">{activeMoneyClients.size} cliente(s) movimentaram no período</div>
                  </div>
                  <div className="adm-kpi">
                    <span className="adm-kpi-label">% Média Transferida do Saldo Total</span>
                    <div className="adm-kpi-val t-info">{fmt(avgPctTransfer, 1)}%</div>
                    <div className="adm-kpi-foot">Quanto do depositado sai por saque/P2P</div>
                  </div>
                  <div className="adm-kpi">
                    <span className="adm-kpi-label">% Média Consumida no Cartão</span>
                    <div className="adm-kpi-val t-pos">{fmt(avgPctCardSpend, 1)}%</div>
                    <div className="adm-kpi-foot">Quanto do depositado é gasto no Visa</div>
                  </div>
                </div>

                {/* Resumo Mensal Concreto (Mês a Mês) */}
                <div className="adm-card">
                  <div className="adm-card-head" style={{ alignItems: 'center' }}>
                    <div>
                      <h3 className="adm-card-title">Resumo Mensal (Mês a Mês)</h3>
                      <div className="adm-card-sub">
                        Dados concretos agrupados por mês do calendário. Clique em qualquer mês para filtrar todo o painel acima.
                      </div>
                    </div>
                    <button
                      type="button"
                      className="adm-btn adm-btn-sm"
                      onClick={handleExportMonthlyCsv}
                      disabled={monthlyRows.length === 0}
                    >
                      <FileDown size={13} /> Exportar meses (CSV)
                    </button>
                  </div>
                  <div className="adm-table-wrap">
                    <table className="adm-table">
                      <thead>
                        <tr>
                          <th>Mês</th>
                          <th className="num">Depósitos</th>
                          <th className="num">Saques / Transf.</th>
                          <th className="num">Vol. Cartão</th>
                          <th className="num">Montante Total</th>
                          <th className="num">Taxas (Caixa)</th>
                          {includeInterchange && <th className="num">Interchange</th>}
                          <th className="num">Receita Total</th>
                          <th className="num">Cad. / KYC / Cartões</th>
                          <th className="num">Lucro Líq. Est.</th>
                        </tr>
                      </thead>
                      <tbody>
                        {monthlyRows.length === 0 ? (
                          <tr>
                            <td colSpan={includeInterchange ? 10 : 9} style={{ textAlign: 'center', padding: 28, color: 'var(--muted)' }}>
                              Sem movimentações registradas no histórico.
                            </td>
                          </tr>
                        ) : (
                          monthlyRows.map((row) => {
                            const isSelected = metricsPeriod === 'calendar_month' && metricsSelectedMonth === row.ym;
                            return (
                              <tr
                                key={row.ym}
                                className="adm-row-click"
                                onClick={() => {
                                  setMetricsSelectedMonth(row.ym);
                                  setMetricsPeriod('calendar_month');
                                }}
                                style={isSelected ? { background: 'rgba(255,94,0,0.06)' } : undefined}
                              >
                                <td>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                                    <span>{formatYearMonthPtBr(row.ym)}</span>
                                    {isSelected && <span className="adm-pill bg-brand t-brand">Selecionado</span>}
                                  </div>
                                  <div className="adm-mono t-muted" style={{ fontSize: 11 }}>{row.ym}</div>
                                </td>
                                <td className="num">
                                  <div className="adm-mono">${fmt(row.depositVolume)}</div>
                                  <div className="t-muted" style={{ fontSize: 11 }}>{row.depositCount} op.</div>
                                </td>
                                <td className="num">
                                  <div className="adm-mono">${fmt(row.transferVolume)}</div>
                                  <div className="t-muted" style={{ fontSize: 11 }}>{row.withdrawalCount} op.</div>
                                </td>
                                <td className="num">
                                  <div className="adm-mono">${fmt(row.cardVolumeUsd)}</div>
                                  <div className="t-muted" style={{ fontSize: 11 }}>{row.cardTxCount} compras</div>
                                </td>
                                <td className="num adm-mono" style={{ fontWeight: 700 }}>${fmt(row.totalMoved)}</td>
                                <td className="num adm-mono t-pos">+${fmt(row.cashFees)}</td>
                                {includeInterchange && (
                                  <td className="num adm-mono t-info">+${fmt(row.interchangeUsd)}</td>
                                )}
                                <td className="num adm-mono t-pos" style={{ fontWeight: 700 }}>+${fmt(row.totalRevenue)}</td>
                                <td className="num adm-mono" style={{ fontSize: 12 }}>
                                  {row.newUsers} · {row.kycsApproved} · {row.cardsIssued}
                                </td>
                                <td className={`num adm-mono ${row.netProfit >= 0 ? 't-pos' : 't-neg'}`} style={{ fontWeight: 700 }}>
                                  {row.netProfit >= 0 ? '+' : ''}${fmt(row.netProfit)}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                      {monthlyRows.length > 0 && (
                        <tfoot>
                          <tr style={{ background: 'rgba(255,255,255,0.025)', fontWeight: 700 }}>
                            <td style={{ borderTop: '1px solid var(--line-2)', fontWeight: 700 }}>
                              Total Histórico ({monthlyRows.length} {monthlyRows.length === 1 ? 'mês' : 'meses'})
                            </td>
                            <td className="num adm-mono" style={{ borderTop: '1px solid var(--line-2)' }}>
                              <div>${fmt(monthlyTotals.depositVolume)}</div>
                              <div className="t-muted" style={{ fontSize: 11, fontWeight: 500 }}>{monthlyTotals.depositCount} op.</div>
                            </td>
                            <td className="num adm-mono" style={{ borderTop: '1px solid var(--line-2)' }}>
                              <div>${fmt(monthlyTotals.transferVolume)}</div>
                              <div className="t-muted" style={{ fontSize: 11, fontWeight: 500 }}>{monthlyTotals.withdrawalCount} op.</div>
                            </td>
                            <td className="num adm-mono" style={{ borderTop: '1px solid var(--line-2)' }}>
                              <div>${fmt(monthlyTotals.cardVolumeUsd)}</div>
                              <div className="t-muted" style={{ fontSize: 11, fontWeight: 500 }}>{monthlyTotals.cardTxCount} compras</div>
                            </td>
                            <td className="num adm-mono" style={{ borderTop: '1px solid var(--line-2)' }}>${fmt(monthlyTotals.totalMoved)}</td>
                            <td className="num adm-mono t-pos" style={{ borderTop: '1px solid var(--line-2)' }}>+${fmt(monthlyTotals.cashFees)}</td>
                            {includeInterchange && (
                              <td className="num adm-mono t-info" style={{ borderTop: '1px solid var(--line-2)' }}>+${fmt(monthlyTotals.interchangeUsd)}</td>
                            )}
                            <td className="num adm-mono t-pos" style={{ borderTop: '1px solid var(--line-2)' }}>+${fmt(monthlyTotals.totalRevenue)}</td>
                            <td className="num adm-mono" style={{ borderTop: '1px solid var(--line-2)', fontSize: 12 }}>
                              {monthlyTotals.newUsers} · {monthlyTotals.kycsApproved} · {monthlyTotals.cardsIssued}
                            </td>
                            <td className={`num adm-mono ${monthlyTotals.netProfit >= 0 ? 't-pos' : 't-neg'}`} style={{ borderTop: '1px solid var(--line-2)' }}>
                              {monthlyTotals.netProfit >= 0 ? '+' : ''}${fmt(monthlyTotals.netProfit)}
                            </td>
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                </div>

                {/* Tipos de Consumo + Ranking de Clientes que Mais Geram Lucro */}
                <div className="adm-grid-2">
                  <div className="adm-card">
                    <div className="adm-card-head">
                      <div>
                        <h3 className="adm-card-title">Ranking de Clientes que Mais Geram Lucro</h3>
                        <div className="adm-card-sub">Soma de taxas de cartão + taxas de transferência + interchange esperado ({interchangePct}%).</div>
                      </div>
                    </div>
                    <div className="adm-table-wrap">
                      <table className="adm-table">
                        <thead>
                          <tr>
                            <th>Cliente</th>
                            <th className="num">Taxas Cartão</th>
                            <th className="num">Taxas Transf.</th>
                            <th className="num">Interchange</th>
                            <th className="num">Lucro Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {profitRanking.length === 0 ? (
                            <tr><td colSpan={5} style={{ textAlign: 'center', padding: 28, color: 'var(--muted)' }}>Sem receita registrada neste período.</td></tr>
                          ) : (
                            profitRanking.map((row, idx) => (
                              <tr key={row.userId} className="adm-row-click" onClick={() => row.user && setDetailModalUser(row.user)}>
                                <td>
                                  <div style={{ fontWeight: 600 }}>#{idx + 1} {row.user?.fullName || row.user?.username || shortAddr(row.userId, 8, 4)}</div>
                                  <div className="t-muted" style={{ fontSize: 11.5 }}>{row.user?.email || row.userId}</div>
                                </td>
                                <td className="num adm-mono">${fmt(row.cardFees)}</td>
                                <td className="num adm-mono">${fmt(row.transferFees)}</td>
                                <td className="num adm-mono t-info">${fmt(row.interchange)}</td>
                                <td className="num adm-mono t-pos" style={{ fontWeight: 700 }}>+${fmt(row.totalProfit)}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="adm-card">
                    <div className="adm-card-head">
                      <div>
                        <h3 className="adm-card-title">Tipos de Consumo</h3>
                        <div className="adm-card-sub">Categorias mais usadas no período.</div>
                      </div>
                    </div>
                    <div className="adm-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      {topCategories.length === 0 ? (
                        <div className="t-muted" style={{ textAlign: 'center', padding: 24 }}>Sem compras no período.</div>
                      ) : (
                        topCategories.map(([cat, val]) => {
                          const pct = cardVolumeUsd > 0 ? (val / cardVolumeUsd) * 100 : 0;
                          return (
                            <div key={cat}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 4 }}>
                                <span style={{ fontWeight: 600 }}>{cat}</span>
                                <span className="adm-mono"><strong>${fmt(val)}</strong> <span className="t-muted">({fmt(pct, 1)}%)</span></span>
                              </div>
                              <div className="adm-bar" style={{ marginTop: 0, height: 6 }}>
                                <span style={{ width: `${pct}%`, background: 'var(--brand)' }} />
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              </>
            );
          })()}

          {/* ====================== USERS ====================== */}
          {activeTab === 'users' && (
            <>
              <div className="adm-kpis">
                <div
                  className="adm-card adm-kpi adm-kpi-click"
                  title="Clique para ver a explicação e o cálculo ao vivo"
                  onClick={() => setMetricModal({
                    title: 'Total de Clientes',
                    value: `${users.length}`,
                    summary: 'Quantidade total de contas criadas na plataforma KorePay (tabela users no Supabase).',
                    formula: 'COUNT(users)',
                    breakdown: [
                      { label: 'Total cadastrados', value: `${users.length}` },
                      { label: 'KYC Aprovados', value: `${kycApproved}`, tone: 'pos' },
                      { label: 'KYC Pendentes / Outros', value: `${users.length - kycApproved}`, tone: 'warn' }
                    ],
                    rule: 'Inclui todos os clientes ativos, em onboarding ou sem KYC iniciado.'
                  })}
                >
                  <div className="adm-kpi-label">Clientes</div>
                  <div className="adm-kpi-value" style={{ marginTop: 10 }}>{users.length}</div>
                </div>
                <div
                  className="adm-card adm-kpi adm-kpi-click"
                  title="Clique para ver a explicação e o cálculo ao vivo"
                  onClick={() => setMetricModal({
                    title: 'Clientes Verificados (KYC)',
                    value: `${kycApproved}`,
                    summary: 'Clientes com KYC aprovado na Rain e liberados para emitir e usar cartão Visa.',
                    formula: 'COUNT(users WHERE kyc_status = APPROVED)',
                    breakdown: [
                      { label: 'Aprovados', value: `${kycApproved}`, tone: 'pos' },
                      { label: 'Taxa de aprovação da base', value: users.length > 0 ? `${fmt((kycApproved / users.length) * 100, 1)}%` : '0%' }
                    ],
                    rule: 'Você pode gerenciar e resetar KYCs recusados pela aba KYC no menu lateral.'
                  })}
                >
                  <div className="adm-kpi-label">Verificados</div>
                  <div className="adm-kpi-value t-pos" style={{ marginTop: 10 }}>{kycApproved}</div>
                </div>
                <div
                  className="adm-card adm-kpi adm-kpi-click"
                  title="Clique para ver a explicação e o cálculo ao vivo"
                  onClick={() => setMetricModal({
                    title: 'Clientes com Cartão',
                    value: `${withCard}`,
                    summary: 'Clientes que já emitiram pelo menos um cartão Visa ativo ou bloqueado na Rain.',
                    formula: 'COUNT(DISTINCT clientes com cartão emitido)',
                    breakdown: [
                      { label: 'Com cartão emitido', value: `${withCard}`, tone: 'info' },
                      { label: 'Conversão pós-KYC', value: kycApproved > 0 ? `${fmt((withCard / kycApproved) * 100, 1)}%` : '0%' }
                    ],
                    rule: 'Mede quantos clientes aprovados no KYC já ativaram o produto de cartão.'
                  })}
                >
                  <div className="adm-kpi-label">Com cartão</div>
                  <div className="adm-kpi-value" style={{ marginTop: 10 }}>{withCard}</div>
                </div>
                <div
                  className="adm-card adm-kpi adm-kpi-click"
                  title="Clique para ver a explicação e o cálculo ao vivo"
                  onClick={() => setMetricModal({
                    title: 'Saldo Disponível Total dos Clientes',
                    value: `$${fmt(clientsAvailable)} USDT`,
                    summary: 'Soma do saldo livre de todos os clientes na KorePay — representa o exigível total de saques/gastos.',
                    formula: 'SUM(saldo_disponivel de cada cliente)',
                    breakdown: [
                      { label: 'Saldo livre total', value: `$${fmt(clientsAvailable)} USDT`, tone: 'info' },
                      { label: 'Média por cliente', value: users.length > 0 ? `$${fmt(clientsAvailable / users.length)} USDT` : '$0.00' }
                    ],
                    rule: '100% deste valor precisa estar coberto pela soma dos 3 cofres (TRON + Solana + Base).'
                  })}
                >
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
                    <div className="adm-seg" title="Filtrar por data de cadastro">
                      {([['all', 'Qualquer data'], ['today', 'Hoje'], ['7d', '7d'], ['30d', '30d'], ['90d', '90d']] as const).map(([k, l]) => (
                        <button key={k} className={userCreatedFilter === k ? 'on' : ''} onClick={() => setUserCreatedFilter(k)}>{l}</button>
                      ))}
                    </div>
                    <select
                      className="adm-input"
                      style={{ width: 'auto', height: 34, fontSize: 12, padding: '0 10px' }}
                      value={userSort}
                      onChange={(e) => setUserSort(e.target.value as any)}
                      title="Ordenar usuários"
                    >
                      <option value="newest">Mais recentes</option>
                      <option value="oldest">Mais antigos</option>
                      <option value="balance">Maior saldo</option>
                    </select>
                  </div>
                  <span className="t-muted" style={{ fontSize: 12 }}>{filteredUsers.length} de {users.length}</span>
                </div>

                <div className="adm-table-wrap">
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th>Cliente</th>
                        <th>Cadastro</th>
                        <th>Identidade</th>
                        <th>Cartão Visa</th>
                        <th className="adm-right">Disponível</th>
                        <th className="adm-right">Retido</th>
                        <th className="adm-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.length === 0 ? (
                        <tr><td colSpan={7}><div className="adm-empty"><Users size={22} /><div>Nenhum cliente encontrado.</div></div></td></tr>
                      ) : filteredUsers.map((user) => (
                        <tr
                          key={user.id}
                          className="adm-row-click"
                          onClick={() => setDetailModalUser(user)}
                          title="Clique para abrir todas as informações do cliente"
                        >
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
                          <td className="t-muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                            {user.created_at ? fmtDateTime(user.created_at) : '—'}
                          </td>
                          <td><KycPill status={user.kyc_status} kycData={user.kyc_data} /></td>
                          <td>
                            {(() => {
                              const userCards = cardsByUserId[user.id] || (user.rain_user_id ? cardsByUserId[user.rain_user_id] : []) || [];
                              const activeCards = userCards.filter((c: any) => (c.status || '').toLowerCase() === 'active');
                              if (activeCards.length > 0) {
                                return (
                                  <span className="adm-pill bg-pos t-pos" title={activeCards.map((c: any) => `•••• ${c.last4}`).join(', ')}>
                                    <CreditCard size={11} /> {activeCards.length === 1 ? `Ativo •••• ${activeCards[0].last4}` : `${activeCards.length} ativos`}
                                  </span>
                                );
                              }
                              if (userCards.length > 0) {
                                return (
                                  <span className="adm-pill bg-warn t-warn" title={userCards.map((c: any) => `•••• ${c.last4} (${c.status})`).join(', ')}>
                                    <CreditCard size={11} /> Bloqueado / Inativo
                                  </span>
                                );
                              }
                              if (user.kyc_status === 'APPROVED' && user.rain_user_id) {
                                return (
                                  <span className="adm-pill bg-info t-info" title={`KYC aprovado · Rain ID: ${user.rain_user_id}`}>
                                    Liberado · Sem cartão
                                  </span>
                                );
                              }
                              if (user.rain_user_id) {
                                return (
                                  <span className="adm-pill bg-muted t-muted" title={`Pré-cadastro KYC iniciado (${user.rain_user_id}), aguardando aprovação`}>
                                    KYC pendente · Sem cartão
                                  </span>
                                );
                              }
                              return <span className="adm-pill bg-muted t-muted">Sem cartão</span>;
                            })()}
                          </td>
                          <td className="adm-right">
                            <span className={`adm-mono ${user.balance.available < 0 ? 't-neg' : ''}`} style={{ fontWeight: 700 }}>{fmt(user.balance.available)}</span>
                            <span className="t-muted" style={{ fontSize: 11, marginLeft: 4 }}>USDT</span>
                          </td>
                          <td className="adm-right adm-mono t-muted">{fmt(user.balance.card_pending)}</td>
                          <td className="adm-right">
                            <div style={{ display: 'inline-flex', gap: 6 }} onClick={(e) => e.stopPropagation()}>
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
                              {(Number(user.balance) || 0) <= 0.001 && (Number(user.reserved) || 0) <= 0.001 && (
                                <button
                                  className="adm-btn adm-btn-sm adm-btn-ghost"
                                  title="Mesclar esta conta vazia em outra conta principal (vincula login)"
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    const srcLabel = user.username ? `@${user.username}` : user.email || user.id;
                                    const targetInput = window.prompt(`Mesclar "${srcLabel}" (${user.id}) em qual conta principal?\nDigite o @username ou did:privy:... da conta destino:`);
                                    if (!targetInput || !targetInput.trim()) return;
                                    const cleanTarget = targetInput.trim().replace(/^@/, '').toLowerCase();
                                    const targetUser = users.find((u: any) =>
                                      String(u.id || '').toLowerCase() === cleanTarget ||
                                      String(u.username || '').replace(/^@/, '').toLowerCase() === cleanTarget
                                    );
                                    if (!targetUser) {
                                      addToast('error', `Conta destino "${targetInput}" não encontrada.`);
                                      return;
                                    }
                                    if (targetUser.id === user.id) {
                                      addToast('error', 'A conta destino deve ser diferente da origem.');
                                      return;
                                    }
                                    const tgtLabel = targetUser.username ? `@${targetUser.username}` : targetUser.email || targetUser.id;
                                    if (!window.confirm(`Confirmar mesclagem de "${srcLabel}" -> "${tgtLabel}"?\nO login da conta vazia passará a abrir "${tgtLabel}".`)) return;
                                    try {
                                      const r = await fetch('/api/rain-gateway?action=admin-merge-accounts', {
                                        method: 'POST',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({ sourceUserId: user.id, targetUserId: targetUser.id })
                                      });
                                      const d = await r.json();
                                      if (!r.ok) throw new Error(d.error || 'Falha ao mesclar contas.');
                                      addToast('success', `Conta "${srcLabel}" mesclada em "${tgtLabel}" com sucesso!`);
                                      setUsers((prev: any[]) => prev.filter((u: any) => u.id !== user.id));
                                    } catch (err: any) {
                                      addToast('error', err.message || 'Erro ao mesclar contas.');
                                    }
                                  }}
                                >
                                  Mesclar
                                </button>
                              )}
                              {(Number(user.balance) || 0) <= 0.001 && (Number(user.reserved) || 0) <= 0.001 && (
                                <button
                                  className="adm-btn adm-btn-sm adm-btn-danger"
                                  title="Excluir usuário permanentemente"
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    const label = user.full_name || user.username || user.email || user.id;
                                    if (!window.confirm(`Excluir permanentemente o usuário "${label}"? Esta ação não pode ser desfeita.`)) return;
                                    try {
                                      const r = await fetch('/api/rain-gateway?action=admin-delete-user', {
                                        method: 'POST',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({ userId: user.id })
                                      });
                                      const d = await r.json();
                                      if (!r.ok) throw new Error(d.error || 'Falha ao excluir usuário.');
                                      addToast('success', `Usuário "${label}" excluído com sucesso!`);
                                      setUsers((prev: any[]) => prev.filter((u: any) => u.id !== user.id));
                                    } catch (err: any) {
                                      addToast('error', err.message || 'Erro ao excluir usuário.');
                                    }
                                  }}
                                >
                                  Excluir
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

          {/* ====================== KYC ====================== */}
          {activeTab === 'kyc' && (() => {
            const normalizeKycBucket = (status?: string | null): 'APPROVED' | 'PENDING' | 'DENIED' | 'NONE' => {
              const s = (status || '').toUpperCase().trim();
              if (!s) return 'NONE';
              if (s === 'APPROVED') return 'APPROVED';
              if (s === 'DENIED' || s === 'REJECTED' || s === 'DECLINED' || s === 'LOCKED' || s === 'CANCELED' || s === 'CANCELLED') return 'DENIED';
              return 'PENDING';
            };

            const hasUserActiveCard = (u: any) => allCards.some(c =>
              !['canceled', 'cancelled', 'terminated'].includes(String(c.status || '').toLowerCase()) &&
              (
                (u.rain_user_id && (c.rainUserId === u.rain_user_id || c.userId === u.rain_user_id || c.user_id === u.rain_user_id)) ||
                (u.email && c.userEmail?.toLowerCase() === u.email.toLowerCase()) ||
                (u.username && c.userHandle?.replace(/^@/, '').toLowerCase() === u.username.replace(/^@/, '').toLowerCase())
              )
            );

            const getKorepayStatus = (u: any): 'APPROVED' | 'REJECTED' | 'KOREPAY_REVIEW' | 'PENDING_RAIN' | 'NONE' => {
              const bucket = normalizeKycBucket(u.kyc_status);
              const kda = u.kyc_data?.korepay_card_approval;
              if (kda === 'REJECTED' || bucket === 'DENIED') return 'REJECTED';
              if (kda === 'APPROVED' || hasUserActiveCard(u)) return 'APPROVED';
              if (bucket === 'APPROVED') return 'KOREPAY_REVIEW'; // Passou na Rain, falta aprovação KorePay!
              if (bucket === 'PENDING' || u.rain_user_id) return 'PENDING_RAIN';
              return 'NONE';
            };

            const countKorepayReview = users.filter(u => getKorepayStatus(u) === 'KOREPAY_REVIEW').length;
            const countApproved = users.filter(u => getKorepayStatus(u) === 'APPROVED').length;
            const countPending = users.filter(u => getKorepayStatus(u) === 'PENDING_RAIN').length;
            const countDenied = users.filter(u => getKorepayStatus(u) === 'REJECTED').length;
            const countNone = users.filter(u => getKorepayStatus(u) === 'NONE').length;

            const kycFilteredUsers = users.filter(u => {
              const ks = getKorepayStatus(u);
              if (kycTabFilter === 'KOREPAY_REVIEW' && ks !== 'KOREPAY_REVIEW') return false;
              if (kycTabFilter === 'APPROVED' && ks !== 'APPROVED') return false;
              if (kycTabFilter === 'PENDING' && ks !== 'PENDING_RAIN') return false;
              if (kycTabFilter === 'DENIED' && ks !== 'REJECTED') return false;
              if (kycTabFilter === 'NONE' && ks !== 'NONE') return false;
              const q = kycTabSearch.trim().toLowerCase();
              if (!q) return true;
              return (
                (u.full_name || '').toLowerCase().includes(q) ||
                (u.email || '').toLowerCase().includes(q) ||
                (u.username || '').toLowerCase().includes(q) ||
                (u.rain_user_id || '').toLowerCase().includes(q) ||
                (u.kyc_status || '').toLowerCase().includes(q)
              );
            });

            const handleApproveCardKyc = async (u: any) => {
              const label = u.full_name || u.email || u.id;
              if (!window.confirm(`Aprovar "${label}" e liberar/emitir o Cartão Visa?\n\nO cartão será emitido automaticamente na Rain (se o KYC na Rain já estiver aprovado) e o cliente será notificado no Telegram.`)) {
                return;
              }
              setResettingKycUserId(u.id);
              try {
                const res = await fetch('/api/rain-gateway?action=admin-approve-card-kyc', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ userId: u.id, rainUserId: u.rain_user_id })
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
                setUsers(prev => prev.map(item => item.id === u.id ? {
                  ...item,
                  kyc_status: 'APPROVED',
                  kyc_data: { ...(item.kyc_data || {}), korepay_card_approval: 'APPROVED' }
                } : item));
                if (data.cardWarning) {
                  addToast('info', data.cardWarning);
                } else {
                  addToast(
                    'success',
                    data.card?.last4
                      ? `Aprovado! Cartão •••• ${data.card.last4} emitido para ${label}${data.telegramNotified ? ' e avisado no Telegram' : ''}.`
                      : `Aprovado na KorePay para ${label}${data.telegramNotified ? ' e avisado no Telegram' : ''}.`
                  );
                }
                fetchData();
              } catch (err: any) {
                addToast('error', `Falha ao aprovar cartão: ${err.message}`);
              } finally {
                setResettingKycUserId(null);
              }
            };

            const handleRejectCardKyc = async (u: any) => {
              const label = u.full_name || u.email || u.id;
              const reason = window.prompt(`Recusar emissão de cartão para "${label}"?\n\n(O cliente continuará podendo usar a conta e carteira USDT normalmente, apenas sem cartão Visa.)\nMotivo opcional:`, '');
              if (reason === null) return;
              setResettingKycUserId(u.id);
              try {
                const res = await fetch('/api/rain-gateway?action=admin-reject-card-kyc', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ userId: u.id, reason })
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
                setUsers(prev => prev.map(item => item.id === u.id ? {
                  ...item,
                  kyc_data: { ...(item.kyc_data || {}), korepay_card_approval: 'REJECTED', korepay_card_reject_reason: reason }
                } : item));
                addToast(
                  'success',
                  `Cartão recusado para ${label} (conta USDT mantida)${data.telegramNotified ? ' · avisado no Telegram' : ''}.`
                );
              } catch (err: any) {
                addToast('error', `Falha ao recusar cartão: ${err.message}`);
              } finally {
                setResettingKycUserId(null);
              }
            };

            const handleResetKyc = async (u: any) => {
              const label = u.full_name || u.email || u.id;
              if (!window.confirm(`Resetar o KYC de "${label}"?\n\nIsso limpa o status atual (${u.kyc_status || 'sem status'}) e o rain_user_id no banco para que o cliente possa refazer a verificação do zero.`)) {
                return;
              }
              setResettingKycUserId(u.id);
              try {
                const res = await fetch('/api/rain-gateway?action=admin-reset-kyc', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ userId: u.id })
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
                setUsers(prev => prev.map(item => item.id === u.id ? { ...item, kyc_status: null, rain_user_id: null, kyc_data: null } : item));
                addToast(
                  'success',
                  data.telegramNotified
                    ? `KYC de ${label} resetado e cliente notificado no Telegram.`
                    : `KYC de ${label} resetado com sucesso (Telegram não vinculado para este cliente).`
                );
              } catch (err: any) {
                addToast('error', `Falha ao resetar KYC: ${err.message}`);
              } finally {
                setResettingKycUserId(null);
              }
            };

            return (
              <>
                <div className="adm-kpis">
                  <div className="adm-card adm-kpi" style={{ cursor: 'pointer', borderColor: countKorepayReview > 0 ? 'rgba(245,158,11,0.45)' : undefined }} onClick={() => setKycTabFilter('KOREPAY_REVIEW')}>
                    <div className="adm-kpi-top">
                      <span className="adm-kpi-label">Aguardando KorePay</span>
                      <div className="adm-kpi-icon bg-warn t-warn"><Activity size={15} /></div>
                    </div>
                    <div className="adm-kpi-val t-warn">{countKorepayReview}</div>
                    <div className="adm-kpi-sub">Rain OK · Prontos p/ aprovar cartão</div>
                  </div>
                  <div className="adm-card adm-kpi" style={{ cursor: 'pointer' }} onClick={() => setKycTabFilter('PENDING')}>
                    <div className="adm-kpi-top">
                      <span className="adm-kpi-label">Pendentes na Rain</span>
                      <div className="adm-kpi-icon bg-info t-info"><RefreshCw size={15} /></div>
                    </div>
                    <div className="adm-kpi-val t-info">{countPending}</div>
                    <div className="adm-kpi-sub">Ainda não concluíram KYC na Rain</div>
                  </div>
                  <div className="adm-card adm-kpi" style={{ cursor: 'pointer' }} onClick={() => setKycTabFilter('APPROVED')}>
                    <div className="adm-kpi-top">
                      <span className="adm-kpi-label">Cartão Liberado</span>
                      <div className="adm-kpi-icon bg-pos t-pos"><ShieldCheck size={15} /></div>
                    </div>
                    <div className="adm-kpi-val t-pos">{countApproved}</div>
                    <div className="adm-kpi-sub">Aprovados Rain + KorePay</div>
                  </div>
                  <div className="adm-card adm-kpi" style={{ cursor: 'pointer' }} onClick={() => setKycTabFilter('DENIED')}>
                    <div className="adm-kpi-top">
                      <span className="adm-kpi-label">Recusados</span>
                      <div className="adm-kpi-icon bg-neg t-neg"><TriangleAlert size={15} /></div>
                    </div>
                    <div className="adm-kpi-val t-neg">{countDenied}</div>
                    <div className="adm-kpi-sub">Elegíveis para resetar KYC</div>
                  </div>
                  <div className="adm-card adm-kpi" style={{ cursor: 'pointer' }} onClick={() => setKycTabFilter('NONE')}>
                    <div className="adm-kpi-top">
                      <span className="adm-kpi-label">Não iniciado</span>
                      <div className="adm-kpi-icon"><Users size={15} /></div>
                    </div>
                    <div className="adm-kpi-val">{countNone}</div>
                    <div className="adm-kpi-sub">Ainda sem aplicação Rain</div>
                  </div>
                </div>

                <div className="adm-card">
                  <div className="adm-card-head" style={{ flexWrap: 'wrap', gap: 12 }}>
                    <div>
                      <div className="adm-card-title">Status de KYC dos Clientes</div>
                      <div className="adm-card-sub">Acompanhe aprovações, pendências e resete aplicações recusadas ou travadas para o cliente refazer.</div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <button
                        className="adm-btn adm-btn-sm adm-btn-ghost"
                        onClick={() => syncAllKycWithRain(false)}
                        disabled={syncingKyc}
                        title="Buscar status ao vivo direto na API da Rain"
                      >
                        <RefreshCw size={13} className={syncingKyc ? 'adm-spin' : ''} />
                        {syncingKyc ? 'Sincronizando Rain...' : 'Sincronizar Rain'}
                      </button>
                      <div className="adm-search" style={{ minWidth: 230 }}>
                        <Search size={14} />
                        <input
                          placeholder="Buscar nome, @handle, e-mail ou Rain ID..."
                          value={kycTabSearch}
                          onChange={(e) => setKycTabSearch(e.target.value)}
                        />
                      </div>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {([
                          ['KOREPAY_REVIEW', `⏳ Aguardando KorePay (${countKorepayReview})`],
                          ['PENDING', `Pendentes Rain (${countPending})`],
                          ['APPROVED', `Cartão Liberado (${countApproved})`],
                          ['DENIED', `Recusados (${countDenied})`],
                          ['NONE', `Sem KYC (${countNone})`],
                          ['all', `Todos (${users.length})`]
                        ] as const).map(([key, label]) => (
                          <button
                            key={key}
                            className={`adm-btn adm-btn-sm ${kycTabFilter === key ? 'adm-btn-primary' : 'adm-btn-ghost'}`}
                            onClick={() => setKycTabFilter(key)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="adm-table-wrap">
                    <table className="adm-table">
                      <thead>
                        <tr>
                          <th>Cliente</th>
                          <th>Status KYC</th>
                          <th>Rain User ID</th>
                          <th>Cadastro</th>
                          <th style={{ textAlign: 'right' }}>Ações</th>
                        </tr>
                      </thead>
                      <tbody>
                        {kycFilteredUsers.length === 0 ? (
                          <tr>
                            <td colSpan={5} style={{ textAlign: 'center', padding: 32, color: 'var(--adm-muted)' }}>
                              Nenhum cliente encontrado neste filtro.
                            </td>
                          </tr>
                        ) : (
                          kycFilteredUsers.map((u) => {
                            const bucket = normalizeKycBucket(u.kyc_status);
                            const isResetting = resettingKycUserId === u.id;
                            const kd = u.kyc_data || {};
                            const fullName = (
                              u.full_name ||
                              u.name ||
                              kd.fullName ||
                              kd.full_name ||
                              [kd.firstName || kd.first_name, kd.lastName || kd.last_name].filter(Boolean).join(' ') ||
                              ''
                            ).trim();
                            const handle = (u.username || kd.username || '').trim().replace(/^@+/, '');
                            const primaryLabel = fullName || (handle ? `@${handle}` : (u.email || shortAddr(u.id, 6, 4)));
                            const secondaryLabel = fullName
                              ? [handle ? `@${handle}` : '', u.email || shortAddr(u.id, 6, 4)].filter(Boolean).join(' · ')
                              : handle
                                ? (u.email || shortAddr(u.id, 6, 4))
                                : '';
                            const hasExistingCard = allCards.some(c =>
                              !['canceled', 'cancelled', 'terminated'].includes(String(c.status || '').toLowerCase()) &&
                              (
                                (u.rain_user_id && (c.rainUserId === u.rain_user_id || c.userId === u.rain_user_id || c.user_id === u.rain_user_id)) ||
                                (u.email && c.userEmail?.toLowerCase() === u.email.toLowerCase()) ||
                                (u.username && c.userHandle?.replace(/^@/, '').toLowerCase() === u.username.replace(/^@/, '').toLowerCase())
                              )
                            );
                            const koreApproval = kd.korepay_card_approval || (hasExistingCard ? 'APPROVED' : (u.rain_user_id || u.kyc_status ? 'PENDING_ADMIN' : 'NONE'));
                            const kycPhone = kd.phoneNumber ? `+${kd.phoneCountryCode || '55'} ${kd.phoneNumber}` : '';
                            const kycDoc = kd.nationalId ? `Doc: ${kd.nationalId}` : '';

                            return (
                              <tr key={u.id}>
                                <td>
                                  <div style={{ fontWeight: 600, color: '#fff' }}>{primaryLabel}</div>
                                  {secondaryLabel && (
                                    <div className="t-muted" style={{ fontSize: 12 }}>
                                      {secondaryLabel}
                                    </div>
                                  )}
                                  {(kycPhone || kycDoc) && (
                                    <div className="t-muted" style={{ fontSize: 11, marginTop: 2 }}>
                                      {[kycPhone, kycDoc].filter(Boolean).join(' · ')}
                                    </div>
                                  )}
                                </td>
                                <td>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                                    {bucket === 'NONE' ? (
                                      <span className="adm-pill bg-muted t-muted">Rain: Não iniciado</span>
                                    ) : (
                                      <KycPill status={u.kyc_status} kycData={u.kyc_data} />
                                    )}
                                    {koreApproval === 'APPROVED' && (
                                      <span className="adm-pill bg-pos t-pos" style={{ fontSize: 10.5 }}>✓ KorePay: Cartão Liberado</span>
                                    )}
                                    {koreApproval === 'REJECTED' && (
                                      <span className="adm-pill bg-neg t-neg" style={{ fontSize: 10.5 }}>✕ KorePay: Cartão Recusado</span>
                                    )}
                                    {koreApproval === 'PENDING_ADMIN' && (
                                      <span className="adm-pill bg-warn t-warn" style={{ fontSize: 10.5 }}>⏳ KorePay: Aguardando revisão</span>
                                    )}
                                  </div>
                                </td>
                                <td>
                                  {u.rain_user_id ? (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                      <span className="adm-mono" style={{ fontSize: 11.5 }}>{shortAddr(u.rain_user_id, 8, 6)}</span>
                                      <CopyBtn k={`kyc-rain-${u.id}`} value={u.rain_user_id} />
                                    </div>
                                  ) : (
                                    <span className="t-muted" style={{ fontSize: 12 }}>—</span>
                                  )}
                                </td>
                                <td className="t-muted" style={{ fontSize: 12 }}>
                                  {u.created_at ? fmtDateTime(u.created_at) : '—'}
                                </td>
                                <td style={{ textAlign: 'right' }}>
                                  <div style={{ display: 'inline-flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                                    <button
                                      className="adm-btn adm-btn-sm adm-btn-ghost"
                                      onClick={() => setDetailModalUser(u)}
                                      title="Ver ficha completa do cliente"
                                    >
                                      <Eye size={13} /> Ficha
                                    </button>
                                    {bucket === 'APPROVED' && (koreApproval !== 'APPROVED' || !hasExistingCard) && (
                                      <button
                                        className="adm-btn adm-btn-sm"
                                        style={{ background: 'rgba(34,197,94,0.16)', color: '#4ade80', borderColor: 'rgba(34,197,94,0.35)' }}
                                        onClick={() => handleApproveCardKyc(u)}
                                        disabled={isResetting}
                                        title={koreApproval === 'APPROVED' ? 'Cliente sem cartão ativo · Emitir novo Cartão Visa na Rain' : 'Rain já aprovou · Clique para liberar e emitir o Cartão Visa'}
                                      >
                                        <Check size={13} /> {koreApproval === 'APPROVED' ? 'Reemitir Cartão' : 'Aprovar Cartão'}
                                      </button>
                                    )}
                                    {bucket === 'APPROVED' && koreApproval !== 'REJECTED' && koreApproval !== 'APPROVED' && (
                                      <button
                                        className="adm-btn adm-btn-sm adm-btn-danger"
                                        onClick={() => handleRejectCardKyc(u)}
                                        disabled={isResetting}
                                        title="Recusar cartão (mantém conta USDT ativa) e notificar no Telegram"
                                      >
                                        <X size={13} /> Recusar
                                      </button>
                                    )}
                                    {bucket === 'DENIED' ? (
                                      <span
                                        style={{ fontSize: 11, color: '#F87171', fontWeight: 600, padding: '4px 8px', borderRadius: 8, background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)' }}
                                        title="KYCs recusados pela Rain são definitivos na emissora e não podem ser resetados"
                                      >
                                        Encerrado na Rain
                                      </span>
                                    ) : (u.kyc_status || u.rain_user_id) ? (
                                      <button
                                        className="adm-btn adm-btn-sm adm-btn-ghost"
                                        onClick={() => handleResetKyc(u)}
                                        disabled={isResetting}
                                        title="Limpa kyc_status pendente e rain_user_id e avisa o cliente no Telegram"
                                      >
                                        <RefreshCw size={13} className={isResetting ? 'adm-spin' : ''} />
                                        {isResetting ? '...' : 'Resetar'}
                                      </button>
                                    ) : (
                                      <button
                                        className="adm-btn adm-btn-sm adm-btn-ghost"
                                        disabled={isResetting}
                                        onClick={async () => {
                                          setResettingKycUserId(u.id);
                                          try {
                                            const res = await fetch('/api/rain-gateway?action=admin-notify-kyc-reset', {
                                              method: 'POST',
                                              headers: { 'Content-Type': 'application/json' },
                                              body: JSON.stringify({ userId: u.id })
                                            });
                                            const d = await res.json().catch(() => ({}));
                                            if (d.telegramNotified) {
                                              addToast('success', `Notificação enviada no Telegram de ${primaryLabel}.`);
                                            } else {
                                              addToast('info', `${primaryLabel} não possui Telegram vinculado.`);
                                            }
                                          } finally {
                                            setResettingKycUserId(null);
                                          }
                                        }}
                                        title="Enviar aviso no Telegram para o cliente refazer o KYC"
                                      >
                                        <ArrowUpRight size={13} /> Avisar Telegram
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

              </>
            );
          })()}

          {/* ====================== AFILIADOS & CONVITES ====================== */}
          {activeTab === 'invites' && (() => {
            const activeCodesCount = invitesList.filter(c => c.active !== false).length;
            const totalRedemptionsCount = inviteRedemptions.length;
            const topAffiliate = [...invitesList].sort((a, b) => Number(b.usesCount || 0) - Number(a.usesCount || 0))[0];
            const q = inviteSearch.trim().toLowerCase();
            const filteredInvites = invitesList.filter(c => {
              if (!q) return true;
              return (
                String(c.code || '').toLowerCase().includes(q) ||
                String(c.ownerLabel || '').toLowerCase().includes(q) ||
                String(c.notes || '').toLowerCase().includes(q)
              );
            });

            const handleSaveInvite = async (e: React.FormEvent) => {
              e.preventDefault();
              if (!inviteForm.code.trim()) {
                addToast('error', 'Informe o código de convite (ex.: KORE2026).');
                return;
              }
              setInviteSaving(true);
              try {
                const r = await fetch('/api/rain-gateway?action=upsert-invite', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    id: inviteForm.id || undefined,
                    code: inviteForm.code,
                    ownerUserId: inviteForm.ownerUserId || undefined,
                    ownerLabel: inviteForm.ownerLabel || 'Campanha / KorePay',
                    maxUses: inviteForm.maxUses ? Number(inviteForm.maxUses) : null,
                    active: inviteForm.active,
                    notes: inviteForm.notes
                  })
                });
                const d = await r.json();
                if (!r.ok) throw new Error(d.error || 'Erro ao salvar código.');
                addToast('success', `Código ${d.invite?.code} salvo com sucesso!`);
                setInviteForm({ id: '', code: '', ownerUserId: '', ownerLabel: 'Campanha / KorePay', maxUses: '', active: true, notes: '' });
                setInviteModalOpen(false);
                await loadInvites();
              } catch (err: any) {
                addToast('error', err.message || 'Falha ao salvar código.');
              } finally {
                setInviteSaving(false);
              }
            };

            const handleToggleInvite = async (inv: any) => {
              try {
                const r = await fetch('/api/rain-gateway?action=upsert-invite', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    id: inv.id,
                    code: inv.code,
                    ownerUserId: inv.ownerUserId,
                    ownerLabel: inv.ownerLabel,
                    maxUses: inv.maxUses,
                    active: !inv.active,
                    notes: inv.notes || ''
                  })
                });
                if (r.ok) {
                  addToast('success', `Código ${inv.code} ${!inv.active ? 'ativado' : 'pausado'}.`);
                  await loadInvites();
                }
              } catch {}
            };

            const handleDeleteInvite = async (inv: any) => {
              if (!window.confirm(`Deletar o código "${inv.code}" (${inv.ownerLabel})?`)) return;
              try {
                const r = await fetch('/api/rain-gateway?action=delete-invite', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ id: inv.id, code: inv.code })
                });
                if (r.ok) {
                  addToast('success', `Código ${inv.code} removido.`);
                  await loadInvites();
                }
              } catch {}
            };

            return (
              <>
                <div className="adm-kpis">
                  <div className="adm-kpi">
                    <span className="adm-kpi-label">Códigos Ativos</span>
                    <div className="adm-kpi-val t-pos">{activeCodesCount}</div>
                    <div className="adm-kpi-foot">De {invitesList.length} códigos cadastrados</div>
                  </div>
                  <div className="adm-kpi">
                    <span className="adm-kpi-label">Total de Indicações</span>
                    <div className="adm-kpi-val t-brand">{totalRedemptionsCount}</div>
                    <div className="adm-kpi-foot">Validações confirmadas via Bot Telegram</div>
                  </div>
                  <div className="adm-kpi">
                    <span className="adm-kpi-label">Top Afiliado</span>
                    <div className="adm-kpi-val" style={{ fontSize: 18 }}>
                      {topAffiliate && topAffiliate.usesCount > 0 ? topAffiliate.code : '—'}
                    </div>
                    <div className="adm-kpi-foot">
                      {topAffiliate && topAffiliate.usesCount > 0
                        ? `${topAffiliate.ownerLabel} · ${topAffiliate.usesCount} indicação(ões)`
                        : 'Aguardando primeiras indicações'}
                    </div>
                  </div>
                  <div className="adm-kpi">
                    <span className="adm-kpi-label">Endpoint Bot Telegram</span>
                    <div className="adm-mono t-info" style={{ fontSize: 12, marginTop: 6, wordBreak: 'break-all' }}>
                      POST /api/invites/validate
                    </div>
                    <div className="adm-kpi-foot" style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                      <span>Header: x-api-key / Bearer</span>
                      <CopyBtn k="invite-endpoint" value="https://lcweb3.vercel.app/api/invites/validate" />
                    </div>
                  </div>
                </div>

                {/* Tabela de Códigos */}
                <div className="adm-card" style={{ marginBottom: 16 }}>
                  <div className="adm-card-head" style={{ alignItems: 'center', gap: 12 }}>
                    <div className="adm-toolbar" style={{ flex: 1 }}>
                      <div className="adm-input-wrap" style={{ maxWidth: 340 }}>
                        <Search size={15} />
                        <input
                          className="adm-input with-icon"
                          placeholder="Buscar por código, afiliado ou observação..."
                          value={inviteSearch}
                          onChange={(e) => setInviteSearch(e.target.value)}
                        />
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <span className="t-muted" style={{ fontSize: 12 }}>{filteredInvites.length} código(s)</span>
                      <button
                        type="button"
                        className="adm-btn adm-btn-primary adm-btn-sm"
                        onClick={() => {
                          setInviteForm({ id: '', code: '', ownerUserId: '', ownerLabel: 'Campanha / KorePay', maxUses: '', active: true, notes: '' });
                          setInviteModalOpen(true);
                        }}
                      >
                        + Novo Código
                      </button>
                    </div>
                  </div>
                  <div className="adm-table-wrap">
                    <table className="adm-table">
                      <thead>
                        <tr>
                          <th>Código</th>
                          <th>Afiliado / Dono</th>
                          <th>Indicações</th>
                          <th>Status</th>
                          <th>Observação</th>
                          <th style={{ textAlign: 'right' }}>Ações</th>
                        </tr>
                      </thead>
                      <tbody>
                        {!invitesLoaded ? (
                          <tr><td colSpan={6}><div className="adm-empty">Carregando códigos de convite...</div></td></tr>
                        ) : filteredInvites.length === 0 ? (
                          <tr><td colSpan={6}><div className="adm-empty">Nenhum código encontrado.</div></td></tr>
                        ) : filteredInvites.map((inv: any) => (
                          <tr key={inv.id}>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span className="adm-mono" style={{ fontWeight: 700, color: '#FF6B2B', fontSize: 13 }}>{inv.code}</span>
                                <CopyBtn k={`inv-${inv.id}`} value={inv.code} />
                              </div>
                            </td>
                            <td>
                              <button
                                type="button"
                                onClick={() => setSelectedAffiliate(inv)}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  padding: 0,
                                  textAlign: 'left',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 2
                                }}
                                title="Clique para ver o dashboard completo deste afiliado"
                              >
                                <span style={{ fontWeight: 600, color: '#fff', textDecoration: 'underline', textDecorationColor: 'rgba(255,107,43,0.45)', textUnderlineOffset: 3 }}>
                                  {inv.ownerLabel}
                                </span>
                                <span className="t-muted" style={{ fontSize: 11 }}>
                                  {inv.isAuto ? 'Gerado automaticamente · Ver dashboard →' : 'Ver dashboard →'}
                                </span>
                              </button>
                            </td>
                            <td>
                              <span className="adm-mono" style={{ fontWeight: 700 }}>
                                {inv.usesCount || 0}{inv.maxUses ? ` / ${inv.maxUses}` : ' / ∞'}
                              </span>
                            </td>
                            <td>
                              {inv.active !== false ? (
                                <span className="adm-pill bg-pos t-pos">Ativo</span>
                              ) : (
                                <span className="adm-pill bg-neg t-neg">Pausado</span>
                              )}
                            </td>
                            <td className="t-muted" style={{ fontSize: 12 }}>{inv.notes || '—'}</td>
                            <td style={{ textAlign: 'right' }}>
                              <div style={{ display: 'inline-flex', gap: 6 }}>
                                <button
                                  className="adm-btn adm-btn-sm adm-btn-ghost"
                                  onClick={() => {
                                    setInviteForm({
                                      id: inv.id,
                                      code: inv.code,
                                      ownerUserId: inv.ownerUserId || '',
                                      ownerLabel: inv.ownerLabel || 'Campanha / KorePay',
                                      maxUses: inv.maxUses ? String(inv.maxUses) : '',
                                      active: inv.active !== false,
                                      notes: inv.notes || ''
                                    });
                                    setInviteModalOpen(true);
                                  }}
                                >
                                  Editar
                                </button>
                                <button
                                  className="adm-btn adm-btn-sm adm-btn-ghost"
                                  onClick={() => handleToggleInvite(inv)}
                                >
                                  {inv.active !== false ? 'Pausar' : 'Ativar'}
                                </button>
                                <button
                                  className="adm-btn adm-btn-sm adm-btn-danger"
                                  onClick={() => handleDeleteInvite(inv)}
                                >
                                  Deletar
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Histórico de Indicações (Resgates pelo Bot) */}
                <div className="adm-card">
                  <div className="adm-card-head">
                    <div>
                      <h3 className="adm-card-title">Histórico de Indicações (Telegram Bot)</h3>
                      <div className="adm-card-sub">Registro de todos os usuários que validaram um código de entrada no Telegram.</div>
                    </div>
                  </div>
                  <div className="adm-table-wrap">
                    <table className="adm-table">
                      <thead>
                        <tr>
                          <th>Data / Hora</th>
                          <th>Código Usado</th>
                          <th>Convidado</th>
                          <th>Telegram ID</th>
                          <th>Indicado por (Afiliado)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {inviteRedemptions.length === 0 ? (
                          <tr><td colSpan={5}><div className="adm-empty">Nenhuma indicação registrada ainda.</div></td></tr>
                        ) : inviteRedemptions.map((r: any) => (
                          <tr key={r.id}>
                            <td className="t-muted" style={{ fontSize: 12 }}>{fmtDateTime(r.redeemedAt)}</td>
                            <td><span className="adm-mono" style={{ color: '#FF6B2B', fontWeight: 700 }}>{r.code}</span></td>
                            <td>
                              <div style={{ fontWeight: 600, color: '#fff' }}>
                                {[r.firstName, r.lastName].filter(Boolean).join(' ') || (r.username ? `@${r.username}` : 'Usuário Telegram')}
                              </div>
                              {r.username && <div className="t-muted" style={{ fontSize: 11.5 }}>@{r.username}</div>}
                            </td>
                            <td className="adm-mono t-muted" style={{ fontSize: 12 }}>{r.telegramId}</td>
                            <td style={{ fontWeight: 600 }}>{r.ownerLabel}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Modal Criar / Editar Código de Convite */}
                {inviteModalOpen && (
                  <div
                    onClick={() => !inviteSaving && setInviteModalOpen(false)}
                    style={{
                      position: 'fixed',
                      inset: 0,
                      zIndex: 9999,
                      background: 'rgba(0, 0, 0, 0.72)',
                      backdropFilter: 'blur(6px)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 16
                    }}
                  >
                    <div
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        width: '100%',
                        maxWidth: 480,
                        background: '#111214',
                        border: '1px solid rgba(255,255,255,0.1)',
                        borderRadius: 16,
                        boxShadow: '0 24px 64px rgba(0,0,0,0.65)',
                        overflow: 'hidden'
                      }}
                    >
                      <div style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'space-between',
                        padding: '18px 20px',
                        borderBottom: '1px solid rgba(255,255,255,0.07)'
                      }}>
                        <div>
                          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#fff' }}>
                            {inviteForm.id ? 'Editar Código de Convite' : 'Novo Código de Convite'}
                          </h3>
                          <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'rgba(255,255,255,0.52)' }}>
                            {inviteForm.id
                              ? 'Altere o código, o afiliado vinculado, limite de usos ou status.'
                              : 'Crie um código avulso (ex.: KORE2026) ou personalize o código de um cliente.'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => !inviteSaving && setInviteModalOpen(false)}
                          style={{
                            background: 'rgba(255,255,255,0.06)',
                            border: 'none',
                            color: 'rgba(255,255,255,0.7)',
                            width: 30,
                            height: 30,
                            borderRadius: 8,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 16
                          }}
                          aria-label="Fechar modal"
                        >
                          ✕
                        </button>
                      </div>

                      <form onSubmit={handleSaveInvite} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                        <div>
                          <label className="adm-label" style={{ display: 'block', marginBottom: 6 }}>Código de Acesso</label>
                          <input
                            className="adm-input adm-mono"
                            style={{ width: '100%', fontSize: 15, fontWeight: 700, letterSpacing: '0.04em' }}
                            placeholder="Ex.: KORE2026"
                            value={inviteForm.code}
                            onChange={(e) => setInviteForm(f => ({ ...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') }))}
                            autoFocus
                            required
                          />
                        </div>

                        <div>
                          <label className="adm-label" style={{ display: 'block', marginBottom: 6 }}>Vincular a Cliente (Afiliado)</label>
                          <AdminUserCombobox
                            options={users.map((u: any) => ({
                              id: u.id,
                              label: u.full_name || (u.username ? `@${u.username}` : u.email || u.id),
                              username: u.username || null,
                              email: u.kyc_data?.real_email || (u.email && !String(u.email).endsWith('@korepay.com') ? u.email : null),
                            }))}
                            value={inviteForm.ownerUserId}
                            emptyValue=""
                            emptyLabel="Campanha / Avulso (KorePay)"
                            placeholder="Digite o nome, @arroba ou e-mail do afiliado..."
                            onChange={(uid) => {
                              const matched = users.find((u: any) => u.id === uid);
                              setInviteForm(f => ({
                                ...f,
                                ownerUserId: uid,
                                ownerLabel: matched ? (matched.full_name || (matched.username ? `@${matched.username}` : matched.email)) : 'Campanha / KorePay'
                              }));
                            }}
                          />
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                          <div>
                            <label className="adm-label" style={{ display: 'block', marginBottom: 6 }}>Limite de Usos</label>
                            <input
                              className="adm-input"
                              style={{ width: '100%' }}
                              type="number"
                              min={1}
                              placeholder="Ilimitado"
                              value={inviteForm.maxUses}
                              onChange={(e) => setInviteForm(f => ({ ...f, maxUses: e.target.value }))}
                            />
                          </div>
                          <div>
                            <label className="adm-label" style={{ display: 'block', marginBottom: 6 }}>Status</label>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                type="button"
                                onClick={() => setInviteForm(f => ({ ...f, active: true }))}
                                style={{
                                  flex: 1,
                                  height: 38,
                                  borderRadius: 8,
                                  border: inviteForm.active ? '1px solid rgba(34,197,94,0.5)' : '1px solid rgba(255,255,255,0.08)',
                                  background: inviteForm.active ? 'rgba(34,197,94,0.16)' : 'rgba(255,255,255,0.03)',
                                  color: inviteForm.active ? '#4ade80' : 'rgba(255,255,255,0.55)',
                                  fontWeight: 600,
                                  fontSize: 12.5,
                                  cursor: 'pointer'
                                }}
                              >
                                Ativo
                              </button>
                              <button
                                type="button"
                                onClick={() => setInviteForm(f => ({ ...f, active: false }))}
                                style={{
                                  flex: 1,
                                  height: 38,
                                  borderRadius: 8,
                                  border: !inviteForm.active ? '1px solid rgba(239,68,68,0.5)' : '1px solid rgba(255,255,255,0.08)',
                                  background: !inviteForm.active ? 'rgba(239,68,68,0.16)' : 'rgba(255,255,255,0.03)',
                                  color: !inviteForm.active ? '#f87171' : 'rgba(255,255,255,0.55)',
                                  fontWeight: 600,
                                  fontSize: 12.5,
                                  cursor: 'pointer'
                                }}
                              >
                                Pausado
                              </button>
                            </div>
                          </div>
                        </div>

                        <div>
                          <label className="adm-label" style={{ display: 'block', marginBottom: 6 }}>Observação (opcional)</label>
                          <input
                            className="adm-input"
                            style={{ width: '100%' }}
                            placeholder="Ex.: Afiliado VIP, Campanha Instagram..."
                            value={inviteForm.notes}
                            onChange={(e) => setInviteForm(f => ({ ...f, notes: e.target.value }))}
                          />
                        </div>

                        <div style={{
                          display: 'flex',
                          justifyContent: 'flex-end',
                          gap: 10,
                          marginTop: 6,
                          paddingTop: 14,
                          borderTop: '1px solid rgba(255,255,255,0.07)'
                        }}>
                          <button
                            type="button"
                            className="adm-btn adm-btn-ghost"
                            disabled={inviteSaving}
                            onClick={() => setInviteModalOpen(false)}
                          >
                            Cancelar
                          </button>
                          <button
                            type="submit"
                            className="adm-btn adm-btn-primary"
                            disabled={inviteSaving}
                          >
                            {inviteSaving ? 'Salvando...' : inviteForm.id ? 'Salvar Alterações' : '+ Criar Código'}
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>
                )}

                {/* Modal Dashboard do Afiliado + Exportar PDF */}
                {selectedAffiliate && (() => {
                  const affCode = String(selectedAffiliate.code || '').toUpperCase();
                  const affOwnerId = selectedAffiliate.ownerUserId;
                  const affRedemptions = inviteRedemptions.filter((r: any) =>
                    String(r.code || '').toUpperCase() === affCode ||
                    (affOwnerId && r.ownerUserId && r.ownerUserId === affOwnerId)
                  );
                  const nowMs = Date.now();
                  const last7d = affRedemptions.filter((r: any) => nowMs - new Date(r.redeemedAt).getTime() <= 7 * 86400000).length;
                  const last30d = affRedemptions.filter((r: any) => nowMs - new Date(r.redeemedAt).getTime() <= 30 * 86400000).length;
                  const sharePct = inviteRedemptions.length > 0 ? ((affRedemptions.length / inviteRedemptions.length) * 100).toFixed(1) : '0.0';

                  // Série dos últimos 14 dias
                  const days: { key: string; label: string; count: number }[] = [];
                  for (let i = 13; i >= 0; i--) {
                    const d = new Date(nowMs - i * 86400000);
                    const key = d.toISOString().slice(0, 10);
                    const label = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
                    days.push({ key, label, count: 0 });
                  }
                  const dayMap = new Map(days.map(d => [d.key, d]));
                  for (const r of affRedemptions) {
                    const k = String(r.redeemedAt || '').slice(0, 10);
                    const bucket = dayMap.get(k);
                    if (bucket) bucket.count += 1;
                  }
                  const maxDay = Math.max(1, ...days.map(d => d.count));

                  const handleExportPdf = () => {
                    exportAffiliateReportAsPdf({
                      ownerLabel: selectedAffiliate.ownerLabel,
                      codes: [affCode],
                      periodLabel: 'Histórico Geral',
                      kpis: [
                        { label: 'Total de Indicações', value: String(affRedemptions.length), sub: `${sharePct}% da plataforma` },
                        { label: 'Últimos 7 dias', value: String(last7d), sub: 'Novos usuários' },
                        { label: 'Últimos 30 dias', value: String(last30d), sub: 'Ritmo mensal' },
                        { label: 'Limite de Usos', value: `${affRedemptions.length} / ${selectedAffiliate.maxUses || '∞'}`, sub: selectedAffiliate.maxUses ? 'Com teto' : 'Ilimitado' }
                      ],
                      dailySeries: days.map((d) => ({ label: d.label, count: d.count })),
                      rows: affRedemptions.map((r: any) => ({
                        date: fmtDateTime(r.redeemedAt),
                        name: `${[r.firstName, r.lastName].filter(Boolean).join(' ') || (r.username ? `@${r.username}` : 'Usuário Telegram')}${r.username ? ` (@${r.username})` : ''}`,
                        code: r.code,
                        extra: `ID ${r.telegramId}`
                      }))
                    });
                  };

                  return (
                    <div
                      onClick={() => setSelectedAffiliate(null)}
                      style={{
                        position: 'fixed',
                        inset: 0,
                        zIndex: 9999,
                        background: 'rgba(0, 0, 0, 0.76)',
                        backdropFilter: 'blur(6px)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: 16
                      }}
                    >
                      <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          width: '100%',
                          maxWidth: 820,
                          maxHeight: '90vh',
                          display: 'flex',
                          flexDirection: 'column',
                          background: '#111214',
                          border: '1px solid rgba(255,255,255,0.1)',
                          borderRadius: 16,
                          boxShadow: '0 24px 64px rgba(0,0,0,0.7)',
                          overflow: 'hidden'
                        }}
                      >
                        {/* Header */}
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 12,
                          padding: '18px 22px',
                          borderBottom: '1px solid rgba(255,255,255,0.08)'
                        }}>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#fff' }}>
                                {selectedAffiliate.ownerLabel}
                              </h3>
                              <span className="adm-mono" style={{
                                padding: '3px 8px',
                                borderRadius: 6,
                                background: 'rgba(255,107,43,0.14)',
                                color: '#FF6B2B',
                                fontWeight: 700,
                                fontSize: 12
                              }}>
                                {affCode}
                              </span>
                              {selectedAffiliate.active !== false ? (
                                <span className="adm-pill bg-pos t-pos">Ativo</span>
                              ) : (
                                <span className="adm-pill bg-neg t-neg">Pausado</span>
                              )}
                            </div>
                            <div className="t-muted" style={{ fontSize: 12, marginTop: 4 }}>
                              Dashboard individual de performance e indicações via Bot Telegram
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <button
                              type="button"
                              className="adm-btn adm-btn-primary adm-btn-sm"
                              onClick={handleExportPdf}
                            >
                              Exportar PDF
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedAffiliate(null)}
                              style={{
                                background: 'rgba(255,255,255,0.06)',
                                border: 'none',
                                color: 'rgba(255,255,255,0.75)',
                                width: 32,
                                height: 32,
                                borderRadius: 8,
                                cursor: 'pointer',
                                fontSize: 16
                              }}
                              aria-label="Fechar dashboard"
                            >
                              ✕
                            </button>
                          </div>
                        </div>

                        {/* Body scrollable */}
                        <div style={{ padding: 22, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
                          {/* 4 KPIs */}
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
                            <div className="adm-kpi" style={{ margin: 0 }}>
                              <span className="adm-kpi-label">Total de Indicações</span>
                              <div className="adm-kpi-val" style={{ color: '#FF6B2B' }}>{affRedemptions.length}</div>
                              <div className="adm-kpi-foot">{sharePct}% do total da plataforma</div>
                            </div>
                            <div className="adm-kpi" style={{ margin: 0 }}>
                              <span className="adm-kpi-label">Últimos 7 dias</span>
                              <div className="adm-kpi-val">{last7d}</div>
                              <div className="adm-kpi-foot">Ativações na semana</div>
                            </div>
                            <div className="adm-kpi" style={{ margin: 0 }}>
                              <span className="adm-kpi-label">Últimos 30 dias</span>
                              <div className="adm-kpi-val">{last30d}</div>
                              <div className="adm-kpi-foot">Ritmo mensal</div>
                            </div>
                            <div className="adm-kpi" style={{ margin: 0 }}>
                              <span className="adm-kpi-label">Limite de Usos</span>
                              <div className="adm-kpi-val adm-mono" style={{ fontSize: 20 }}>
                                {affRedemptions.length} / {selectedAffiliate.maxUses || '∞'}
                              </div>
                              <div className="adm-kpi-foot">
                                {selectedAffiliate.maxUses ? 'Com limite configurado' : 'Sem limite de usos'}
                              </div>
                            </div>
                          </div>

                          {/* Gráfico 14 dias */}
                          <div style={{
                            background: 'rgba(255,255,255,0.02)',
                            border: '1px solid rgba(255,255,255,0.07)',
                            borderRadius: 12,
                            padding: 16
                          }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                              <span style={{ fontWeight: 600, fontSize: 13.5, color: '#fff' }}>
                                Evolução de Indicações (Últimos 14 dias)
                              </span>
                              <span className="t-muted" style={{ fontSize: 11.5 }}>
                                Pico diário: {Math.max(0, ...days.map(d => d.count))}
                              </span>
                            </div>
                            <svg viewBox="0 0 660 156" style={{ width: '100%', height: 156, display: 'block' }}>
                              {days.map((d, idx) => {
                                const barH = Math.max(4, Math.round((d.count / maxDay) * 108));
                                const x = idx * 46 + 12;
                                const y = 128 - barH;
                                return (
                                  <g key={d.key}>
                                    <rect
                                      x={x}
                                      y={y}
                                      width={26}
                                      height={barH}
                                      rx={5}
                                      fill={d.count > 0 ? '#FF6B2B' : 'rgba(255,255,255,0.08)'}
                                    />
                                    {d.count > 0 && (
                                      <text x={x + 13} y={y - 6} textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff">
                                        {d.count}
                                      </text>
                                    )}
                                    <text x={x + 13} y={146} textAnchor="middle" fontSize="10" fill="rgba(255,255,255,0.48)">
                                      {d.label}
                                    </text>
                                  </g>
                                );
                              })}
                            </svg>
                          </div>

                          {/* Lista de quem ele trouxe */}
                          <div style={{
                            background: 'rgba(255,255,255,0.02)',
                            border: '1px solid rgba(255,255,255,0.07)',
                            borderRadius: 12,
                            overflow: 'hidden'
                          }}>
                            <div style={{ padding: '12px 16px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span style={{ fontWeight: 600, fontSize: 13.5, color: '#fff' }}>
                                Usuários Trazidos por {selectedAffiliate.ownerLabel}
                              </span>
                              <span className="t-muted" style={{ fontSize: 12 }}>{affRedemptions.length} usuário(s)</span>
                            </div>
                            <div className="adm-table-wrap">
                              <table className="adm-table">
                                <thead>
                                  <tr>
                                    <th>Data / Hora</th>
                                    <th>Usuário Telegram</th>
                                    <th>Telegram ID</th>
                                    <th>Código</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {affRedemptions.length === 0 ? (
                                    <tr>
                                      <td colSpan={4}>
                                        <div className="adm-empty">Este afiliado ainda não trouxe nenhum usuário.</div>
                                      </td>
                                    </tr>
                                  ) : affRedemptions.map((r: any) => (
                                    <tr key={r.id}>
                                      <td className="t-muted" style={{ fontSize: 12 }}>{fmtDateTime(r.redeemedAt)}</td>
                                      <td>
                                        <div style={{ fontWeight: 600, color: '#fff' }}>
                                          {[r.firstName, r.lastName].filter(Boolean).join(' ') || (r.username ? `@${r.username}` : 'Usuário Telegram')}
                                        </div>
                                        {r.username && <div className="t-muted" style={{ fontSize: 11.5 }}>@{r.username}</div>}
                                      </td>
                                      <td className="adm-mono t-muted" style={{ fontSize: 12 }}>{r.telegramId}</td>
                                      <td><span className="adm-mono" style={{ color: '#FF6B2B', fontWeight: 700 }}>{r.code}</span></td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </>
            );
          })()}

          {/* ====================== REPRESENTANTES / PARCEIROS ====================== */}
          {activeTab === 'partners' && (() => {
            const activePartners = partnersList.filter((p: any) => p.active !== false).length;
            const totalPartnerRefs = partnersList.reduce((acc: number, p: any) => acc + (Number(p.referralsCount) || 0), 0);

            const handleSavePartner = async (e: React.FormEvent) => {
              e.preventDefault();
              if (!partnerForm.userId) {
                addToast('error', 'Selecione um usuário para promover a representante.');
                return;
              }
              setPartnerSaving(true);
              try {
                const r = await fetch('/api/rain-gateway?action=upsert-partner', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    id: partnerForm.id || undefined,
                    userId: partnerForm.userId,
                    ownerLabel: partnerForm.ownerLabel,
                    slug: partnerForm.slug,
                    authorizedEmail: partnerForm.authorizedEmail.trim().toLowerCase() || undefined,
                    commissionRate: partnerForm.commissionRate ? Number(partnerForm.commissionRate) : 0,
                    active: partnerForm.active,
                    notes: partnerForm.notes
                  })
                });
                const d = await r.json();
                if (!r.ok) throw new Error(d.error || 'Erro ao salvar representante.');
                addToast('success', `Representante ${d.partner?.ownerLabel} salvo! Portal: /partner/${d.partner?.slug}`);
                setPartnerModalOpen(false);
                await loadPartners();
              } catch (err: any) {
                addToast('error', err.message || 'Falha ao salvar representante.');
              } finally {
                setPartnerSaving(false);
              }
            };

            const handleTogglePartner = async (p: any) => {
              try {
                const r = await fetch('/api/rain-gateway?action=upsert-partner', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    id: p.id,
                    userId: p.userId,
                    ownerLabel: p.ownerLabel,
                    slug: p.slug,
                    authorizedEmail: p.authorizedEmail || undefined,
                    commissionRate: p.commissionRate || 0,
                    active: !(p.active !== false),
                    notes: p.notes || ''
                  })
                });
                if (!r.ok) throw new Error('Falha ao alterar status.');
                addToast('success', p.active !== false ? `Acesso de ${p.ownerLabel} revogado.` : `Acesso de ${p.ownerLabel} reativado.`);
                await loadPartners();
              } catch (err: any) {
                addToast('error', err.message);
              }
            };

            const handleDeletePartner = async (p: any) => {
              if (!window.confirm(`Remover "${p.ownerLabel}" da lista de representantes comerciais?`)) return;
              try {
                const r = await fetch('/api/rain-gateway?action=delete-partner', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ id: p.id })
                });
                if (!r.ok) throw new Error('Falha ao remover representante.');
                addToast('success', `Representante ${p.ownerLabel} removido.`);
                await loadPartners();
              } catch (err: any) {
                addToast('error', err.message);
              }
            };

            const partnerBaseUrl = 'https://partner.korepay.us.com';

            return (
              <>
                <div className="adm-kpis">
                  <div className="adm-kpi">
                    <span className="adm-kpi-label">Representantes Ativos</span>
                    <div className="adm-kpi-val">{activePartners}</div>
                    <div className="adm-kpi-foot">{partnersList.length} cadastrados no total</div>
                  </div>
                  <div className="adm-kpi">
                    <span className="adm-kpi-label">Indicações via Representantes</span>
                    <div className="adm-kpi-val" style={{ color: '#FF6B2B' }}>{totalPartnerRefs}</div>
                    <div className="adm-kpi-foot">Vinculadas aos códigos dos parceiros</div>
                  </div>
                  <div className="adm-kpi">
                    <span className="adm-kpi-label">Segurança do Portal</span>
                    <div className="adm-kpi-val" style={{ fontSize: 16 }}>100% Read-Only</div>
                    <div className="adm-kpi-foot">Login + Touch ID / Face ID obrigatório</div>
                  </div>
                </div>

                <div className="adm-card">
                  <div className="adm-card-head" style={{ alignItems: 'center', gap: 12 }}>
                    <div>
                      <h3 className="adm-card-title">Representantes Comerciais & Parceiros</h3>
                      <div className="adm-card-sub">
                        Cada representante recebe um portal exclusivo em <span className="adm-mono">/partner/&lt;slug&gt;</span> somente leitura, com KPIs agregados e privacidade total dos extratos.
                      </div>
                    </div>
                    <button
                      type="button"
                      className="adm-btn adm-btn-primary adm-btn-sm"
                      onClick={() => {
                        setPartnerForm({ id: '', userId: '', ownerLabel: '', slug: '', authorizedEmail: '', commissionRate: '', active: true, notes: '' });
                        setPartnerModalOpen(true);
                      }}
                    >
                      + Adicionar Representante
                    </button>
                  </div>

                  <div className="adm-table-wrap">
                    <table className="adm-table">
                      <thead>
                        <tr>
                          <th>Representante</th>
                          <th>Link do Portal</th>
                          <th>Indicações</th>
                          <th>Comissão</th>
                          <th>Status</th>
                          <th style={{ textAlign: 'right' }}>Ações</th>
                        </tr>
                      </thead>
                      <tbody>
                        {!partnersLoaded ? (
                          <tr><td colSpan={6}><div className="adm-empty">Carregando representantes...</div></td></tr>
                        ) : partnersList.length === 0 ? (
                          <tr><td colSpan={6}><div className="adm-empty">Nenhum representante cadastrado ainda. Clique em "+ Adicionar Representante".</div></td></tr>
                        ) : partnersList.map((p: any) => {
                          const portalUrl = `${partnerBaseUrl}/partner/${p.slug}`;
                          return (
                            <tr key={p.id}>
                              <td>
                                <div style={{ fontWeight: 600, color: '#fff' }}>{p.ownerLabel}</div>
                                {p.authorizedEmail && (
                                  <div className="adm-mono" style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.62)' }}>
                                    Login: {p.authorizedEmail}
                                  </div>
                                )}
                                {p.notes && <div className="t-muted" style={{ fontSize: 11.5 }}>{p.notes}</div>}
                              </td>
                              <td>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                  <a
                                    href={portalUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="adm-mono"
                                    style={{ color: '#FF6B2B', fontWeight: 600, fontSize: 12.5, textDecoration: 'none' }}
                                  >
                                    https://partner.korepay.us.com/partner/{p.slug} ↗
                                  </a>
                                  <CopyBtn k={`prt-${p.id}`} value={portalUrl} />
                                </div>
                              </td>
                              <td><span className="adm-mono" style={{ fontWeight: 700 }}>{p.referralsCount || 0}</span></td>
                              <td className="adm-mono">{p.commissionRate ? `${p.commissionRate}%` : '—'}</td>
                              <td>
                                {p.active !== false ? (
                                  <span className="adm-pill bg-pos t-pos">Ativo</span>
                                ) : (
                                  <span className="adm-pill bg-neg t-neg">Revogado</span>
                                )}
                              </td>
                              <td style={{ textAlign: 'right' }}>
                                <div style={{ display: 'inline-flex', gap: 6 }}>
                                  <button
                                    className="adm-btn adm-btn-sm adm-btn-ghost"
                                    onClick={() => {
                                      setPartnerForm({
                                        id: p.id,
                                        userId: p.userId,
                                        ownerLabel: p.ownerLabel,
                                        slug: p.slug,
                                        authorizedEmail: p.authorizedEmail || '',
                                        commissionRate: p.commissionRate ? String(p.commissionRate) : '',
                                        active: p.active !== false,
                                        notes: p.notes || ''
                                      });
                                      setPartnerModalOpen(true);
                                    }}
                                  >
                                    Editar
                                  </button>
                                  <button
                                    className="adm-btn adm-btn-sm adm-btn-ghost"
                                    onClick={() => handleTogglePartner(p)}
                                  >
                                    {p.active !== false ? 'Revogar' : 'Reativar'}
                                  </button>
                                  <button
                                    className="adm-btn adm-btn-sm adm-btn-danger"
                                    onClick={() => handleDeletePartner(p)}
                                  >
                                    Remover
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Modal Adicionar / Editar Representante */}
                {partnerModalOpen && (
                  <div
                    onClick={() => !partnerSaving && setPartnerModalOpen(false)}
                    style={{
                      position: 'fixed',
                      inset: 0,
                      zIndex: 9999,
                      background: 'rgba(0, 0, 0, 0.72)',
                      backdropFilter: 'blur(6px)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 16
                    }}
                  >
                    <div
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        width: '100%',
                        maxWidth: 480,
                        background: '#111214',
                        border: '1px solid rgba(255,255,255,0.1)',
                        borderRadius: 16,
                        boxShadow: '0 24px 64px rgba(0,0,0,0.65)',
                        overflow: 'hidden'
                      }}
                    >
                      <div style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'space-between',
                        padding: '18px 20px',
                        borderBottom: '1px solid rgba(255,255,255,0.07)'
                      }}>
                        <div>
                          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#fff' }}>
                            {partnerForm.id ? 'Editar Representante' : 'Adicionar Representante Comercial'}
                          </h3>
                          <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'rgba(255,255,255,0.52)' }}>
                            Promova um usuário a parceiro com acesso somente leitura ao portal próprio.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => !partnerSaving && setPartnerModalOpen(false)}
                          style={{
                            background: 'rgba(255,255,255,0.06)',
                            border: 'none',
                            color: 'rgba(255,255,255,0.7)',
                            width: 30,
                            height: 30,
                            borderRadius: 8,
                            cursor: 'pointer',
                            fontSize: 16
                          }}
                        >
                          ✕
                        </button>
                      </div>

                      <form onSubmit={handleSavePartner} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                        <div>
                          <label className="adm-label" style={{ display: 'block', marginBottom: 6 }}>Usuário</label>
                          <AdminUserCombobox
                            options={users.map((u: any) => ({
                              id: u.id,
                              label: u.full_name || (u.username ? `@${u.username}` : u.email || u.id),
                              username: u.username || null,
                              email: u.kyc_data?.real_email || (u.email && !String(u.email).endsWith('@korepay.com') ? u.email : null),
                            }))}
                            value={partnerForm.userId}
                            disabled={!!partnerForm.id}
                            required
                            placeholder="Digite o nome, @arroba ou e-mail do usuário..."
                            onChange={(uid) => {
                              const matched = users.find((u: any) => u.id === uid);
                              const label = matched ? (matched.full_name || (matched.username ? `@${matched.username}` : matched.email)) : '';
                              const suggestedSlug = matched
                                ? String(matched.username || matched.full_name?.split(' ')[0] || matched.email?.split('@')[0] || '')
                                    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9_-]/g, '')
                                : '';
                              setPartnerForm(f => ({
                                ...f,
                                userId: uid,
                                ownerLabel: label,
                                slug: f.slug || suggestedSlug
                              }));
                            }}
                          />
                        </div>

                        <div>
                          <label className="adm-label" style={{ display: 'block', marginBottom: 6 }}>Link do Portal (/partner/...)</label>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span className="adm-mono t-muted" style={{ fontSize: 12.5 }}>/partner/</span>
                            <input
                              className="adm-input adm-mono"
                              style={{ flex: 1 }}
                              placeholder="ex: parceiro"
                              value={partnerForm.slug}
                              onChange={(e) => setPartnerForm(f => ({ ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') }))}
                              required
                            />
                          </div>
                        </div>

                        <div>
                          <label className="adm-label" style={{ display: 'block', marginBottom: 6 }}>E-mail autorizado para login (opcional)</label>
                          <input
                            className="adm-input"
                            style={{ width: '100%' }}
                            type="email"
                            placeholder="ex: parceiro@empresa.com"
                            value={partnerForm.authorizedEmail}
                            onChange={(e) => setPartnerForm(f => ({ ...f, authorizedEmail: e.target.value.trim().toLowerCase() }))}
                          />
                          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)', marginTop: 4 }}>
                            Permite que o representante entre em partner.korepay.us.com usando este e-mail, mesmo que a conta tenha sido criada pelo Telegram.
                          </div>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                          <div>
                            <label className="adm-label" style={{ display: 'block', marginBottom: 6 }}>Comissão % (opcional)</label>
                            <input
                              className="adm-input"
                              style={{ width: '100%' }}
                              type="number"
                              min={0}
                              max={100}
                              step="0.5"
                              placeholder="Ex.: 10"
                              value={partnerForm.commissionRate}
                              onChange={(e) => setPartnerForm(f => ({ ...f, commissionRate: e.target.value }))}
                            />
                          </div>
                          <div>
                            <label className="adm-label" style={{ display: 'block', marginBottom: 6 }}>Status de Acesso</label>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                type="button"
                                onClick={() => setPartnerForm(f => ({ ...f, active: true }))}
                                style={{
                                  flex: 1, height: 38, borderRadius: 8, cursor: 'pointer', fontWeight: 600, fontSize: 12.5,
                                  border: partnerForm.active ? '1px solid rgba(34,197,94,0.5)' : '1px solid rgba(255,255,255,0.08)',
                                  background: partnerForm.active ? 'rgba(34,197,94,0.16)' : 'rgba(255,255,255,0.03)',
                                  color: partnerForm.active ? '#4ade80' : 'rgba(255,255,255,0.55)'
                                }}
                              >
                                Ativo
                              </button>
                              <button
                                type="button"
                                onClick={() => setPartnerForm(f => ({ ...f, active: false }))}
                                style={{
                                  flex: 1, height: 38, borderRadius: 8, cursor: 'pointer', fontWeight: 600, fontSize: 12.5,
                                  border: !partnerForm.active ? '1px solid rgba(239,68,68,0.5)' : '1px solid rgba(255,255,255,0.08)',
                                  background: !partnerForm.active ? 'rgba(239,68,68,0.16)' : 'rgba(255,255,255,0.03)',
                                  color: !partnerForm.active ? '#f87171' : 'rgba(255,255,255,0.55)'
                                }}
                              >
                                Revogado
                              </button>
                            </div>
                          </div>
                        </div>

                        <div>
                          <label className="adm-label" style={{ display: 'block', marginBottom: 6 }}>Observação (opcional)</label>
                          <input
                            className="adm-input"
                            style={{ width: '100%' }}
                            placeholder="Ex.: Parceiro Regional SP"
                            value={partnerForm.notes}
                            onChange={(e) => setPartnerForm(f => ({ ...f, notes: e.target.value }))}
                          />
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6, paddingTop: 14, borderTop: '1px solid rgba(255,255,255,0.07)' }}>
                          <button type="button" className="adm-btn adm-btn-ghost" disabled={partnerSaving} onClick={() => setPartnerModalOpen(false)}>
                            Cancelar
                          </button>
                          <button type="submit" className="adm-btn adm-btn-primary" disabled={partnerSaving}>
                            {partnerSaving ? 'Salvando...' : partnerForm.id ? 'Salvar Alterações' : '+ Criar Representante'}
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>
                )}
              </>
            );
          })()}

          {/* ====================== COFRE USD (YIELD VAULT) ====================== */}
          {activeTab === 'earn_vault' && (
            <AdminEarnVaultPanel users={users} setUsers={setUsers} />
          )}

          {/* ====================== CARDS ====================== */}
          {activeTab === 'global_accounts' && (
            <div className="adm-section">
              <div className="adm-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: 16 }}>Contas Globais (Virtual Accounts USD)</h3>
                    <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#A1A1AA' }}>
                      Gerencie quem tem acesso ao depósito/saque USD (ACH / Wire).
                    </p>
                  </div>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#0B0B0F', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: 4 }}>
                    <span style={{ fontSize: 11.5, fontWeight: 700, padding: '5px 10px', borderRadius: 7, background: 'rgba(245, 158, 11, 0.18)', color: '#FBBF24' }}>
                      Sandbox (api-dev.rain.xyz)
                    </span>
                    <span style={{ fontSize: 11.5, fontWeight: 600, padding: '5px 10px', borderRadius: 7, color: '#71717A', cursor: 'not-allowed' }} title="Disponível após aprovação dos vídeos de sandbox pela Rain">
                      Production
                    </span>
                  </div>
                </div>
                <div className="adm-table-wrap">
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th>Usuário</th>
                        <th>KYC</th>
                        <th>Virtual Account</th>
                        <th>Status</th>
                        <th>Ação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.map((u: any) => {
                        const emailLower = (u.email || '').toLowerCase();
                        const isAuto = emailLower === 'lucas@simoes.tec.br';
                        const isEnabled = isAuto || Boolean(u.kyc_data?.va_enabled);
                        const va = u.kyc_data?.virtual_account;
                        return (
                          <tr key={u.id}>
                            <td>
                              <div style={{ fontWeight: 600 }}>{u.kyc_data?.username ? `@${u.kyc_data.username}` : (u.email || u.id)}</div>
                              <div style={{ fontSize: 11.5, color: '#71717A' }}>{u.email}</div>
                            </td>
                            <td><KycPill status={u.kyc_status} kycData={u.kyc_data} /></td>
                            <td className="adm-mono" style={{ fontSize: 12 }}>
                              {va?.id ? `${va.status || 'active'} (${va.depositAddresses?.[0]?.accountNumber || va.id.slice(0, 8)})` : 'Não criada'}
                            </td>
                            <td>
                              <span className={`adm-pill ${isEnabled ? 'bg-pos t-pos' : 'bg-muted t-muted'}`}>
                                {isEnabled ? (isAuto ? 'Habilitado (Auto)' : 'Habilitado') : 'Desabilitado'}
                              </span>
                            </td>
                            <td>
                              <button
                                className="adm-btn"
                                disabled={isAuto}
                                onClick={async () => {
                                  const next = !isEnabled;
                                  const r = await fetch('/api/rain-gateway', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ action: 'admin-toggle-va', userId: u.id, enabled: next }),
                                  });
                                  if (r.ok) {
                                    addToast('success', `Contas Globais ${next ? 'habilitada' : 'desabilitada'} para ${u.email || u.id}`);
                                    setUsers((prev: any[]) => prev.map((row: any) => row.id === u.id ? { ...row, kyc_data: { ...(row.kyc_data || {}), va_enabled: next } } : row));
                                  } else {
                                    addToast('error', 'Erro ao atualizar permissão.');
                                  }
                                }}
                              >
                                {isAuto ? 'Padrão' : isEnabled ? 'Desabilitar' : 'Habilitar'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'cards' && (
            <>
              <div className="adm-kpis">
                <div
                  className="adm-card adm-kpi accent adm-kpi-click"
                  title="Clique para ver a explicação e o cálculo ao vivo"
                  onClick={() => setMetricModal({
                    title: 'Cartões Ativos',
                    value: cardsLoaded ? `${cardsSummary.activeCards}` : '—',
                    summary: 'Cartões Visa emitidos na Rain atualmente com status active.',
                    formula: 'COUNT(cards WHERE status = active)',
                    breakdown: [
                      { label: 'Ativos', value: `${cardsSummary.activeCards}`, tone: 'pos' },
                      { label: 'Bloqueados / Travados', value: `${cardsSummary.lockedCards}`, tone: 'warn' },
                      { label: 'Total Emitidos', value: `${cardsSummary.totalCards}` }
                    ],
                    rule: 'Cartões ativos podem realizar compras respeitando o limite mensal, saldo do titular e folga na Base.'
                  })}
                >
                  <div className="adm-kpi-top">
                    <span className="adm-kpi-label">Cartões Ativos</span>
                    <div className="adm-kpi-icon bg-pos t-pos"><CreditCard size={15} /></div>
                  </div>
                  <div className="adm-kpi-value t-pos">{cardsLoaded ? cardsSummary.activeCards : '—'}</div>
                  <div className="adm-kpi-hint">Total emitidos na Rain: <strong>{cardsSummary.totalCards}</strong> ({cardsSummary.lockedCards} bloqueados)</div>
                </div>
                <div
                  className="adm-card adm-kpi adm-kpi-click"
                  title="Clique para ver a explicação e o cálculo ao vivo"
                  onClick={() => setMetricModal({
                    title: 'Total Gasto Liquidado',
                    value: cardsLoaded ? `$${fmt(cardsSummary.totalCompletedUsd)} USDT` : '—',
                    summary: 'Soma de todas as compras no cartão Visa já liquidadas (settled/completed) na rede.',
                    formula: 'SUM(transações liquidadas de todos os cartões)',
                    breakdown: [
                      { label: 'Total Liquidado', value: `$${fmt(cardsSummary.totalCompletedUsd)} USDT`, tone: 'info' },
                      { label: 'Receita estimada (1%)', value: `+$${fmt(cardsSummary.totalCompletedUsd * 0.01)} USDT`, tone: 'pos' }
                    ],
                    rule: 'Compras liquidadas já foram debitadas definitivamente do cliente e pagas à Visa pela Rain.'
                  })}
                >
                  <div className="adm-kpi-top">
                    <span className="adm-kpi-label">Total Gasto Liquidado</span>
                    <div className="adm-kpi-icon bg-info t-info"><ArrowUpRight size={15} /></div>
                  </div>
                  <div className="adm-kpi-value">{cardsLoaded ? fmt(cardsSummary.totalCompletedUsd) : '—'}<small>USDT</small></div>
                  <div className="adm-kpi-hint">Compras já confirmadas na rede Visa</div>
                </div>
                <div
                  className="adm-card adm-kpi adm-kpi-click"
                  title="Clique para ver a explicação e o cálculo ao vivo"
                  onClick={() => setMetricModal({
                    title: 'Pendente em Hold',
                    value: cardsLoaded ? `$${fmt(cardsSummary.totalPendingUsd)} USDT` : '—',
                    summary: 'Compras autorizadas na Visa que ainda aguardam liquidação final pelo estabelecimento (normalmente 1 a 3 dias).',
                    formula: 'SUM(autorizações pendentes / holds ativos)',
                    breakdown: [
                      { label: 'Total em Hold', value: `$${fmt(cardsSummary.totalPendingUsd)} USDT`, tone: 'warn' },
                      { label: 'Meta de Colateral Base (1.5×)', value: `$${fmt(cardsSummary.totalPendingUsd * 1.5)} USDC`, tone: 'info' }
                    ],
                    rule: 'O colateral na Base precisa sempre cobrir os holds ativos com folga para novas compras passarem.'
                  })}
                >
                  <div className="adm-kpi-top">
                    <span className="adm-kpi-label">Pendente em Hold</span>
                    <div className="adm-kpi-icon bg-warn t-warn"><Activity size={15} /></div>
                  </div>
                  <div className="adm-kpi-value t-warn">{cardsLoaded ? fmt(cardsSummary.totalPendingUsd) : '—'}<small>USDT</small></div>
                  <div className="adm-kpi-hint">Autorizações aguardando liquidação</div>
                </div>
                <div
                  className="adm-card adm-kpi adm-kpi-click"
                  title="Clique para ver a explicação e o cálculo ao vivo"
                  onClick={() => setMetricModal({
                    title: 'Tentativas Recusadas',
                    value: cardsLoaded ? `${totalCardDeclined}` : '—',
                    summary: 'Quantidade de tentativas de compra negadas pela Visa/Rain por saldo insuficiente, limite do cartão ou bloqueio.',
                    formula: 'COUNT(transações recusadas)',
                    breakdown: [
                      { label: 'Total Recusadas', value: `${totalCardDeclined}`, tone: 'neg' }
                    ],
                    rule: 'Clique em qualquer cartão na tabela abaixo para inspecionar o motivo exato das recusas.'
                  })}
                >
                  <div className="adm-kpi-top">
                    <span className="adm-kpi-label">Tentativas Recusadas</span>
                    <div className="adm-kpi-icon bg-neg t-neg"><TriangleAlert size={15} /></div>
                  </div>
                  <div className="adm-kpi-value t-neg">{cardsLoaded ? totalCardDeclined : '—'}</div>
                  <div className="adm-kpi-hint">Compras bloqueadas por limite ou saldo</div>
                </div>
              </div>

              {(() => {
                // Detecta usuários com mais de 1 cartão ativo/não-cancelado
                const byUser = new Map<string, any[]>();
                for (const c of allCards) {
                  const st = String(c.status || '').toLowerCase();
                  if (['canceled', 'cancelled', 'terminated'].includes(st)) continue;
                  const uid = String(c.userEmail || c.userId || c.rainUserId || c.userName || '');
                  if (!uid) continue;
                  const arr = byUser.get(uid) || [];
                  arr.push(c);
                  byUser.set(uid, arr);
                }
                const dupCardIds: string[] = [];
                const dupSummary: string[] = [];
                for (const [, list] of byUser.entries()) {
                  if (list.length > 1) {
                    const sorted = [...list].sort((a, b) => Number(b.totalSpent || 0) - Number(a.totalSpent || 0));
                    dupSummary.push(`${sorted[0].userName || sorted[0].userEmail}: ${list.length} ativos`);
                    for (let i = 1; i < sorted.length; i++) {
                      if (sorted[i]?.id) dupCardIds.push(String(sorted[i].id));
                    }
                  }
                }
                if (dupCardIds.length === 0) return null;
                return (
                  <div
                    className="adm-card"
                    style={{
                      marginBottom: 14,
                      padding: '12px 16px',
                      borderColor: 'rgba(245, 158, 11, 0.45)',
                      background: 'rgba(245, 158, 11, 0.08)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      flexWrap: 'wrap'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <TriangleAlert size={18} style={{ color: '#f59e0b', flexShrink: 0 }} />
                      <div style={{ fontSize: 13 }}>
                        <strong style={{ color: '#fbbf24' }}>
                          {dupCardIds.length} cartão(ões) duplicado(s) detectado(s)
                        </strong>
                        <span className="t-muted" style={{ marginLeft: 8 }}>
                          ({dupSummary.join(' · ')})
                        </span>
                      </div>
                    </div>
                    <button
                      className="adm-btn"
                      disabled={cancelingDuplicates}
                      style={{
                        background: '#d97706',
                        color: '#fff',
                        borderColor: '#f59e0b',
                        fontWeight: 600,
                        fontSize: 12,
                        padding: '7px 14px'
                      }}
                      onClick={async () => {
                        if (!window.confirm(`Cancelar ${dupCardIds.length} cartão(ões) duplicado(s) na Rain e deixar apenas 1 cartão ativo por cliente?`)) return;
                        setCancelingDuplicates(true);
                        try {
                          const r = await fetch('/api/rain-gateway', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ action: 'admin-cancel-duplicate-cards', cardIds: dupCardIds })
                          });
                          const d = await r.json();
                          if (r.ok && d.canceledCount > 0) {
                            const canceledSet = new Set<string>(Array.isArray(d.canceled) ? d.canceled : []);
                            setAllCards(prev => prev.map(c => canceledSet.has(String(c.id)) ? { ...c, status: 'canceled' } : c));
                            addToast('success', `${d.canceledCount} cartão(ões) duplicado(s) cancelado(s) na Rain! Apenas 1 cartão ativo mantido por cliente.`);
                            fetchData();
                          } else {
                            addToast('error', d.firstError || d.error || 'A Rain não permitiu cancelar os cartões.');
                          }
                        } catch (e: any) {
                          addToast('error', e?.message || 'Erro de rede ao cancelar cartões.');
                        } finally {
                          setCancelingDuplicates(false);
                        }
                      }}
                    >
                      {cancelingDuplicates ? 'Cancelando na Rain…' : `Cancelar ${dupCardIds.length} duplicados (deixar só 1)`}
                    </button>
                  </div>
                );
              })()}

              <div className="adm-card">
                <div className="adm-card-head" style={{ alignItems: 'center' }}>
                  <div className="adm-toolbar" style={{ flex: 1 }}>
                    <div className="adm-input-wrap" style={{ maxWidth: 360 }}>
                      <Search size={15} />
                      <input
                        className="adm-input with-icon"
                        placeholder="Buscar por titular, @arroba, e-mail ou últimos 4 dígitos"
                        value={cardSearch}
                        onChange={(e) => setCardSearch(e.target.value)}
                      />
                    </div>
                    <div className="adm-seg">
                      {([['all', 'Todos'], ['active', 'Ativos'], ['locked', 'Bloqueados'], ['canceled', 'Cancelados']] as const).map(([k, l]) => (
                        <button key={k} className={cardStatusFilter === k ? 'on' : ''} onClick={() => setCardStatusFilter(k)}>{l}</button>
                      ))}
                    </div>
                  </div>
                  <span className="t-muted" style={{ fontSize: 12 }}>{filteredCards.length} de {allCards.length} cartões</span>
                </div>

                <div className="adm-table-wrap">
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th>Titular</th>
                        <th>Cartão Visa</th>
                        <th>Status</th>
                        <th>Limite</th>
                        <th className="adm-right">Total Gasto</th>
                        <th>Última compra</th>
                        <th className="adm-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {!cardsLoaded ? (
                        <tr><td colSpan={7}><div className="adm-empty"><RefreshCw size={20} className="adm-spin" /><div>Consultando cartões emitidos na Rain…</div></div></td></tr>
                      ) : filteredCards.length === 0 ? (
                        <tr><td colSpan={7}><div className="adm-empty"><CreditCard size={22} /><div>Nenhum cartão encontrado.</div></div></td></tr>
                      ) : filteredCards.map((card) => {
                        const st = (card.status || '').toLowerCase();
                        const stPill = st === 'active'
                          ? <span className="adm-pill bg-pos t-pos"><Check size={11} /> Ativo</span>
                          : st === 'locked'
                            ? <span className="adm-pill bg-warn t-warn">Bloqueado</span>
                            : <span className="adm-pill bg-neg t-neg">{card.status || 'Inativo'}</span>;
                        const limitUsd = card.limit?.amount ? Number((card.limit.amount / 100).toFixed(2)) : 0;
                        const lastTx = card.transactions?.[0];
                        const exp = `${String(card.expirationMonth || '').padStart(2, '0')}/${card.expirationYear || ''}`;
                        const ownerHandle = card.owner?.username ? `@${String(card.owner.username).replace(/^@+/, '')}` : '';
                        return (
                          <tr
                            key={card.id}
                            className="adm-row-click"
                            onClick={() => setDetailModalCard(card)}
                            title="Clique para abrir todos os detalhes e histórico do cartão"
                          >
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <div className="adm-avatar">
                                  {(ownerHandle.replace(/^@/, '') || card.owner?.fullName || card.owner?.email || 'C').charAt(0).toUpperCase()}
                                </div>
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                    <span style={{ fontWeight: 700, color: '#fff' }}>{card.owner?.fullName || 'Titular'}</span>
                                    {ownerHandle && (
                                      <span className="adm-mono t-brand" style={{ fontWeight: 800, fontSize: 12 }}>{ownerHandle}</span>
                                    )}
                                  </div>
                                  <div className="t-muted" style={{ fontSize: 11, marginTop: 2 }}>
                                    {card.owner?.email || shortAddr(card.owner?.id, 10, 4)}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <span className="adm-pill bg-info t-info adm-mono" style={{ fontWeight: 800 }}>
                                  <CreditCard size={11} /> •••• {card.last4 || '0000'}
                                </span>
                                <span className="t-muted" style={{ fontSize: 11 }}>
                                  {card.type === 'physical' ? 'Físico' : 'Virtual'} · Val. {exp}
                                </span>
                              </div>
                            </td>
                            <td>{stPill}</td>
                            <td>
                              <div className="adm-mono" style={{ fontWeight: 600 }}>${fmt(limitUsd)}</div>
                              <div className="t-muted" style={{ fontSize: 10.5 }}>
                                {card.limit?.frequency === 'per30DayPeriod' ? 'por 30 dias' : (card.limit?.frequency || 'limite ativo')}
                              </div>
                            </td>
                            <td className="adm-right">
                              <div className="adm-mono" style={{ fontWeight: 800, color: '#fff' }}>
                                ${fmt(card.stats?.completedUsd || 0)} <span className="t-muted" style={{ fontSize: 10.5 }}>USDT</span>
                              </div>
                              <div className="t-muted" style={{ fontSize: 10.5 }}>
                                {card.stats?.approvedCount || 0} aprov.
                                {(card.stats?.pendingUsd || 0) > 0 ? ` · $${fmt(card.stats.pendingUsd)} hold` : ''}
                              </div>
                            </td>
                            <td>
                              {lastTx ? (
                                <div style={{ minWidth: 0, maxWidth: 210 }}>
                                  <div style={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {lastTx.merchantName}
                                  </div>
                                  <div className="t-muted" style={{ fontSize: 10.5 }}>
                                    ${fmt(lastTx.amountUsd)} · {lastTx.authorizedAt ? fmtDateTime(lastTx.authorizedAt) : '—'}
                                  </div>
                                </div>
                              ) : (
                                <span className="t-muted" style={{ fontSize: 11.5 }}>Sem compras ainda</span>
                              )}
                            </td>
                            <td className="adm-right">
                              <div style={{ display: 'inline-flex', gap: 6 }} onClick={(e) => e.stopPropagation()}>
                                <button className="adm-btn adm-btn-sm" onClick={() => setDetailModalCard(card)}>
                                  Detalhes
                                </button>
                                {(st === 'active' || st === 'locked') && (
                                  <button
                                    className={`adm-btn adm-btn-sm ${st === 'active' ? 'adm-btn-ghost' : ''}`}
                                    onClick={() => handleToggleCardStatus(card)}
                                    disabled={togglingCardId === card.id}
                                    title={st === 'active' ? 'Bloquear cartão temporariamente' : 'Desbloquear cartão'}
                                  >
                                    {togglingCardId === card.id ? '...' : st === 'active' ? 'Bloquear' : 'Desbloquear'}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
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
                      <input className="adm-input with-icon" placeholder="Buscar descrição, nome, @arroba, e-mail, ID ou hash" value={ledgerSearch} onChange={(e) => setLedgerSearch(e.target.value)} />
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
                  const entryOwner = getEntryUser(je);
                  const withdrawDest = kind === 'withdraw' ? getWithdrawDestination(je) : null;
                  return (
                    <div key={je.id} className="adm-je">
                      <div className="adm-je-head" onClick={() => setExpandedEntries((p) => ({ ...p, [je.id]: !p[je.id] }))}>
                        {open ? <ChevronDown size={15} className="t-muted" /> : <ChevronRight size={15} className="t-muted" />}
                        <span><span className={`adm-pill bg-${meta.tone} t-${meta.tone}`}>{meta.label}</span></span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{je.description}</div>
                          {entryOwner && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 11.5, marginTop: 3 }}>
                              <span style={{ fontWeight: 700, color: entryOwner.fullName ? '#fff' : 'var(--muted)' }}>
                                {entryOwner.fullName || 'Nome não cadastrado'}
                              </span>
                              <span className="t-muted">·</span>
                              <span style={{ fontWeight: 700, color: entryOwner.handle ? 'var(--brand-2)' : 'var(--muted)', fontFamily: 'var(--font-mono)' }}>
                                {entryOwner.handle || '@sem-arroba'}
                              </span>
                              <span className="t-muted">·</span>
                              <span className="t-muted" style={{ fontSize: 11 }}>
                                {entryOwner.email || shortAddr(entryOwner.rawId, 10, 4)}
                              </span>
                            </div>
                          )}
                          {withdrawDest && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 11, marginTop: 3 }}>
                              <span className="adm-pill bg-info t-info" style={{ padding: '1px 7px', fontSize: 10 }}>
                                Destino {withdrawDest.network === 'tron' ? 'TRON' : withdrawDest.network === 'solana' ? 'Solana' : 'Wallet'}
                              </span>
                              <span className="adm-mono" style={{ color: '#fff', fontWeight: 600 }} title={withdrawDest.destination}>
                                {withdrawDest.destination}
                              </span>
                            </div>
                          )}
                          <div className="adm-mono t-muted" style={{ fontSize: 10.5, marginTop: 2 }}>
                            {je.id}{je.externalTxId ? ` · ref ${shortAddr(je.externalTxId, 8, 6)}` : ''}
                          </div>
                        </div>
                        <span className="adm-mono adm-right" style={{ fontWeight: 700 }}>{fmt(entryAmount(je))}</span>
                        <span className="t-muted adm-right" style={{ fontSize: 12 }}>{fmtDateTime(je.timestamp)}</span>
                      </div>
                      {open && (() => {
                        const summary = explainEntrySummary(je);
                        const isSolTx = je.externalTxId && /^[1-9A-HJ-NP-Za-km-z]{60,}$/.test(je.externalTxId);
                        const isTronTx = je.externalTxId && /^[a-fA-F0-9]{64}$/.test(je.externalTxId);
                        const destAddrExplorer = withdrawDest
                          ? (withdrawDest.network === 'tron'
                              ? `https://tronscan.org/#/address/${withdrawDest.destination}`
                              : `https://solscan.io/account/${withdrawDest.destination}`)
                          : null;
                        return (
                          <div className="adm-je-body">
                            {/* Resumo explicativo em PT-BR */}
                            <div className="adm-je-summary">
                              <div className="adm-je-summary-top">
                                <div style={{ flex: 1, minWidth: 240 }}>
                                  <div style={{ fontWeight: 800, fontSize: 12.5, color: '#fff', display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <Info size={14} className="t-brand" /> {summary.title}
                                  </div>
                                  <div className="t-muted" style={{ fontSize: 11.5, marginTop: 4, lineHeight: 1.45 }}>
                                    {summary.detail}
                                  </div>
                                </div>
                                {summary.chips.length > 0 && (
                                  <div className="adm-je-metrics">
                                    {summary.chips.map((c) => (
                                      <div key={c.label} style={{ background: '#0a0c0f', border: '1px solid var(--line)', borderRadius: 8, padding: '5px 10px' }}>
                                        <div style={{ fontSize: 10, color: 'var(--muted)', fontWeight: 700 }}>{c.label}</div>
                                        <div className={`adm-mono t-${c.tone}`} style={{ fontSize: 12, fontWeight: 800 }}>{c.value}</div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                              {withdrawDest && (
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', background: '#0a0c0f', border: '1px solid rgba(56,189,248,.25)', borderRadius: 9, padding: '8px 12px' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
                                    <span className="adm-pill bg-info t-info">
                                      Carteira de Destino ({withdrawDest.network === 'tron' ? 'TRON TRC-20' : 'Solana SPL'})
                                    </span>
                                    <span className="adm-mono" style={{ fontSize: 12, fontWeight: 700, color: '#fff', wordBreak: 'break-all' }}>
                                      {withdrawDest.destination}
                                    </span>
                                  </div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <CopyBtn k={`dest-${je.id}`} value={withdrawDest.destination} />
                                    {destAddrExplorer && (
                                      <a href={destAddrExplorer} target="_blank" rel="noopener noreferrer" className="adm-btn adm-btn-sm adm-btn-ghost" style={{ textDecoration: 'none' }} title="Ver carteira de destino no explorer">
                                        <ExternalLink size={12} /> Ver carteira
                                      </a>
                                    )}
                                  </div>
                                </div>
                              )}
                              {summary.note && (
                                <div style={{ fontSize: 11, color: 'var(--brand-2)', background: 'rgba(0,0,0,.28)', padding: '7px 10px', borderRadius: 8, border: '1px dashed rgba(255,94,0,.25)', lineHeight: 1.45 }}>
                                  💡 {summary.note}
                                </div>
                              )}
                            </div>

                            {/* Tabela contábil com explicações e tooltips */}
                            <div className="adm-legs-wrap">
                              <table className="adm-legs">
                                <thead>
                                  <tr>
                                    <th>
                                      <span className="adm-tip">
                                        Participante
                                        <span className="adm-tip-icon">?</span>
                                        <span className="adm-tip-pop down">Quem é o dono da conta envolvida nesta linha: Cliente, Tesouraria da empresa ou Processadora Visa (Rain).</span>
                                      </span>
                                    </th>
                                    <th>
                                      <span className="adm-tip">
                                        Livro contábil
                                        <span className="adm-tip-icon">?</span>
                                        <span className="adm-tip-pop down">Gaveta financeira onde o valor foi movimentado (ex.: Hold, Compra confirmada, Colateral Visa ou Receita de taxas).</span>
                                      </span>
                                    </th>
                                    <th>
                                      <span className="adm-tip">
                                        O que significa
                                        <span className="adm-tip-icon">?</span>
                                        <span className="adm-tip-pop down">Tradução em português simples do efeito prático desta linha no saldo ou na reserva.</span>
                                      </span>
                                    </th>
                                    <th className="adm-right">
                                      <span className="adm-tip">
                                        Débito (D)
                                        <span className="adm-tip-icon">?</span>
                                        <span className="adm-tip-pop right down">Em contas de caixa/ativo = entrada ou reserva. Em contas de cliente = desconto ou registro de gasto.</span>
                                      </span>
                                    </th>
                                    <th className="adm-right">
                                      <span className="adm-tip">
                                        Crédito (C)
                                        <span className="adm-tip-icon">?</span>
                                        <span className="adm-tip-pop right down">Em contas de cliente = entra saldo ou libera Hold. Em contas de caixa/receita = dinheiro que saiu ou taxa ganha.</span>
                                      </span>
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {legs.map((leg: any, idx: number) => {
                                    const bookInfo = BOOK_META[leg.book] || { label: leg.book, tone: 'muted', tip: 'Conta auxiliar do sistema contábil.' };
                                    const isUserLeg = leg.accountId?.startsWith('user_');
                                    const legUser = isUserLeg ? userById[leg.accountId.slice(5)] : null;
                                    const legIdentity = legUser ? getUserIdentity(legUser) : null;
                                    return (
                                      <tr key={idx}>
                                        <td>
                                          {leg.accountId === 'treasury' ? (
                                            <>
                                              <div style={{ fontWeight: 700, color: '#fff' }}>Tesouraria da Empresa</div>
                                              <div className="adm-mono t-muted" style={{ fontSize: 10 }}>Caixa & Receitas (Solana / TRON)</div>
                                            </>
                                          ) : leg.accountId === 'processor' ? (
                                            <>
                                              <div style={{ fontWeight: 700, color: 'var(--info)' }}>Processadora Visa (Rain)</div>
                                              <div className="adm-mono t-muted" style={{ fontSize: 10 }}>Emissor & Colateral Base</div>
                                            </>
                                          ) : legIdentity ? (
                                            <>
                                              <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                                                <span style={{ fontWeight: 700, color: '#fff' }}>{legIdentity.fullName || 'Cliente'}</span>
                                                {legIdentity.handle && <span className="adm-mono t-brand" style={{ fontSize: 11, fontWeight: 700 }}>{legIdentity.handle}</span>}
                                              </div>
                                              <div className="t-muted" style={{ fontSize: 10.5 }}>{legIdentity.email || shortAddr(leg.accountId, 12, 4)}</div>
                                            </>
                                          ) : (
                                            <>
                                              <div style={{ fontWeight: 600 }}>{accountLabel(leg.accountId)}</div>
                                              <div className="adm-mono t-muted" style={{ fontSize: 10 }}>{leg.accountId}</div>
                                            </>
                                          )}
                                        </td>
                                        <td>
                                          <span className="adm-tip">
                                            <span className={`adm-pill bg-${bookInfo.tone} t-${bookInfo.tone}`}>{bookInfo.label}</span>
                                            <span className="adm-tip-icon">?</span>
                                            <span className="adm-tip-pop">{bookInfo.tip}</span>
                                          </span>
                                        </td>
                                        <td className="t-muted" style={{ fontSize: 11.5, lineHeight: 1.35 }}>
                                          {explainLeg(leg)}
                                        </td>
                                        <td className="adm-right adm-mono t-info" style={{ fontWeight: 700 }}>{leg.amount > 0 ? `${fmt(leg.amount)}` : '—'}</td>
                                        <td className="adm-right adm-mono t-pos" style={{ fontWeight: 700 }}>{leg.amount < 0 ? `${fmt(-leg.amount)}` : '—'}</td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                                <tfoot>
                                  <tr>
                                    <td colSpan={3}>
                                      <span className="adm-tip">
                                        {balanced
                                          ? <span className="t-pos" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Check size={13} /> Lançamento balanceado (soma zero)</span>
                                          : <span className="t-neg" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><TriangleAlert size={13} /> Desbalanceado</span>}
                                        <span className="adm-tip-icon">?</span>
                                        <span className="adm-tip-pop">Regra das partidas dobradas: o total de Débitos tem que ser exatamente igual ao total de Créditos para garantir que nenhum centavo foi criado ou perdido.</span>
                                      </span>
                                    </td>
                                    <td className="adm-right adm-mono t-info">{fmt(debitSum)}</td>
                                    <td className="adm-right adm-mono t-pos">{fmt(creditSum)}</td>
                                  </tr>
                                </tfoot>
                              </table>
                            </div>

                            {(isSolTx || isTronTx) && (
                              <div style={{ display: 'flex', gap: 8 }}>
                                {isSolTx && (
                                  <a href={`https://solscan.io/tx/${je.externalTxId}`} target="_blank" rel="noopener noreferrer" className="adm-btn adm-btn-sm adm-btn-ghost" style={{ textDecoration: 'none' }}>
                                    <ExternalLink size={12} /> Ver transação no Solscan
                                  </a>
                                )}
                                {isTronTx && (
                                  <a href={`https://tronscan.org/#/transaction/${je.externalTxId}`} target="_blank" rel="noopener noreferrer" className="adm-btn adm-btn-sm adm-btn-ghost" style={{ textDecoration: 'none' }}>
                                    <ExternalLink size={12} /> Ver transação no TronScan
                                  </a>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}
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
              <AdminOnRampTester defaultAddress={adminSolAddress || userWallet?.address || ''} />
              <div className="adm-grid-2">
                {/* Treasury wallet */}
                <div className="adm-card">
                  <div className="adm-card-head">
                    <div>
                      <h3 className="adm-card-title"><Wallet size={16} className="t-brand" /> Carteira da tesouraria (Solana)</h3>
                      <div className="adm-card-sub">Recebe os depósitos dos clientes e paga os saques na rede Solana. Custódia central da empresa.</div>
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

                    <div className="adm-callout info">
                      <ShieldCheck size={15} /> Chave privada protegida exclusivamente no servidor (variável <code className="adm-mono">ADMIN_PRIVATE_KEY_SOLANA</code> na Vercel).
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

                    <div className="adm-callout info">
                      <ShieldCheck size={15} /> Chave privada protegida exclusivamente no servidor (variável <code className="adm-mono">ADMIN_PRIVATE_KEY_TRON</code> na Vercel).
                    </div>
                  </div>
                </div>
              </div>

              {/* Retirada de Lucro da Tesouraria (Touch ID + Auditoria completa) */}
              {(() => {
                const availProfit = Math.max(0, Number(balances.fees || 0));
                const profitLogs = entries.filter((je: any) =>
                  String(je.description || '').startsWith('[PROFIT_WITHDRAWAL]')
                );
                const extractUrl = (s: string) => {
                  const m = s.match(/https?:\/\/[^\s)]+/);
                  return m ? m[0] : null;
                };

                return (
                  <div className="adm-grid-2">
                    <div className="adm-card">
                      <div className="adm-card-head" style={{ alignItems: 'center' }}>
                        <div>
                          <h3 className="adm-card-title"><Coins size={16} className="t-pos" /> Sacar Lucro da Tesouraria</h3>
                          <div className="adm-card-sub">Transfere lucro realizado (taxas) direto da tesouraria para outra carteira. Exige Touch ID + registra admin, data/hora e IP.</div>
                        </div>
                        <span className="adm-pill bg-pos t-pos">Disponível: ${fmt(availProfit)} USDT</span>
                      </div>
                      <div className="adm-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            type="button"
                            className={`adm-btn adm-btn-sm ${profitNet === 'tron' ? 'adm-btn-primary' : 'adm-btn-ghost'}`}
                            onClick={() => setProfitNet('tron')}
                          >
                            Rede TRON (TRC-20 · ${fmt(adminTronBalances.usdt || 0)})
                          </button>
                          <button
                            type="button"
                            className={`adm-btn adm-btn-sm ${profitNet === 'solana' ? 'adm-btn-primary' : 'adm-btn-ghost'}`}
                            onClick={() => setProfitNet('solana')}
                          >
                            Rede Solana (SPL · ${fmt(adminBalances.usdt || 0)})
                          </button>
                        </div>

                        <div>
                          <label className="adm-label">Carteira de destino ({profitNet === 'tron' ? 'TRON T...' : 'Solana'})</label>
                          <input
                            className="adm-input mono"
                            placeholder={profitNet === 'tron' ? 'Endereço TRON (T...)' : 'Endereço Solana...'}
                            value={profitDest}
                            onChange={(e) => setProfitDest(e.target.value)}
                          />
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 10 }}>
                          <div>
                            <label className="adm-label">Valor do saque (USDT)</label>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <input
                                type="number"
                                step="0.01"
                                min="1"
                                max={availProfit}
                                className="adm-input mono"
                                placeholder="0.00"
                                value={profitAmount}
                                onChange={(e) => setProfitAmount(e.target.value)}
                              />
                              <button
                                type="button"
                                className="adm-btn adm-btn-sm adm-btn-ghost"
                                onClick={() => setProfitAmount(availProfit.toFixed(2))}
                                disabled={availProfit <= 0}
                              >
                                Máx
                              </button>
                            </div>
                          </div>
                          <div>
                            <label className="adm-label">Observação (opcional)</label>
                            <input
                              className="adm-input"
                              placeholder="Ex.: Retirada mensal / distribuição"
                              value={profitNote}
                              onChange={(e) => setProfitNote(e.target.value)}
                            />
                          </div>
                        </div>

                        <button
                          className="adm-btn adm-btn-primary adm-btn-lg"
                          disabled={withdrawingProfit || !profitDest.trim() || !profitAmount || Number(profitAmount) < 1 || Number(profitAmount) > availProfit + 0.01}
                          onClick={async () => {
                            const amt = Number(profitAmount);
                            if (!Number.isFinite(amt) || amt < 1) return;
                            const okBio = await requireTouchId(`sacar $${fmt(amt)} USDT de lucro da tesouraria`);
                            if (!okBio) return;
                            setWithdrawingProfit(true);
                            try {
                              const res = await fetch('/api/rain-gateway?action=admin-withdraw-profit', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  network: profitNet,
                                  recipientAddress: profitDest.trim(),
                                  amount: amt,
                                  note: profitNote.trim()
                                })
                              });
                              const d = await res.json().catch(() => ({}));
                              if (!res.ok) throw new Error(d.error || `HTTP ${res.status}`);
                              setProfitAmount('');
                              setProfitNote('');
                              addToast('success', `Lucro de $${fmt(amt)} USDT enviado! Tx: ${shortAddr(d.txHash, 8, 6)}`);
                              fetchData();
                            } catch (err: any) {
                              addToast('error', `Falha ao sacar lucro: ${err.message}`);
                            } finally {
                              setWithdrawingProfit(false);
                            }
                          }}
                        >
                          <Fingerprint size={16} />
                          {withdrawingProfit ? 'Enviando na blockchain…' : `Confirmar com Touch ID e Sacar (${profitAmount ? `$${fmt(Number(profitAmount))}` : '$0.00'})`}
                        </button>
                      </div>
                    </div>

                    <div className="adm-card">
                      <div className="adm-card-head">
                        <div>
                          <h3 className="adm-card-title"><KeyRound size={16} className="t-info" /> Histórico de Retiradas de Lucro</h3>
                          <div className="adm-card-sub">Registro auditável de quem sacou, data/hora, IP e comprovante on-chain.</div>
                        </div>
                        <span className="adm-pill bg-muted t-muted">{profitLogs.length}</span>
                      </div>
                      <div className="adm-table-wrap">
                        <table className="adm-table">
                          <thead>
                            <tr>
                              <th>Data / Hora</th>
                              <th>Detalhes (Admin · IP · Destino)</th>
                              <th style={{ textAlign: 'right' }}>Tx</th>
                            </tr>
                          </thead>
                          <tbody>
                            {profitLogs.length === 0 ? (
                              <tr>
                                <td colSpan={3} style={{ textAlign: 'center', padding: 28, color: 'var(--muted)' }}>
                                  Nenhuma retirada de lucro realizada ainda.
                                </td>
                              </tr>
                            ) : (
                              profitLogs.map((log: any) => {
                                const raw = String(log.description || '');
                                const url = extractUrl(raw);
                                const clean = raw.replace(/^\[PROFIT_WITHDRAWAL\]\s*/i, '').replace(/\s*·\s*https?:\/\/[^\s)]+/g, '');
                                return (
                                  <tr key={log.id}>
                                    <td className="t-muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{fmtDateTime(log.timestamp)}</td>
                                    <td style={{ fontSize: 12.5, lineHeight: 1.45 }}>{clean}</td>
                                    <td style={{ textAlign: 'right' }}>
                                      {url ? (
                                        <a href={url} target="_blank" rel="noreferrer" className="adm-btn adm-btn-sm adm-btn-ghost" style={{ textDecoration: 'none' }}>
                                          <ExternalLink size={12} /> Ver
                                        </a>
                                      ) : '—'}
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {(false as boolean) && (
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
                      <label className="adm-label">Carteira de origem (Solana ou TRON)</label>
                      <div className="adm-field-row">
                        <input
                          className="adm-input mono"
                          placeholder="Endereço Solana ou TRON (T...)"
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
                            <div className="adm-callout warn"><Info size={15} /> Este endereço não tem USDT ({sweepCheckedBalance.network === 'tron' ? `TRON • ${fmt(sweepCheckedBalance.trx || 0, 2)} TRX` : 'Solana'}).</div>
                          ) : (
                            <div className="adm-callout pos">
                              <Check size={15} />{' '}
                              <div>
                                {fmt(sweepCheckedBalance.usdt, 4)} USDT disponível para recuperar ({sweepCheckedBalance.network === 'tron' ? 'TRON TRC-20' : 'Solana SPL'}).
                                {sweepCheckedBalance.network === 'tron' && (sweepCheckedBalance.trx || 0) < 15 && (
                                  <div style={{ fontSize: 12, opacity: 0.85 }}>
                                    Saldo TRX na origem: {fmt(sweepCheckedBalance.trx || 0, 2)} TRX — a tesouraria enviará TRX de gás automaticamente ao transferir.
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="adm-label">Creditar para o cliente (opcional)</label>
                      <input className="adm-input mono" placeholder="E-mail ou ID do cliente" value={sweepCreditUser} onChange={(e) => setSweepCreditUser(e.target.value)} />
                      <div className="adm-help">Deixe em branco se o depósito já foi creditado ao cliente e você só quer mover o USDT on-chain para a tesouraria.</div>
                    </div>

                    {sweepResult && (sweepResult.success ? (
                      <div className="adm-callout pos">
                        <Check size={15} />
                        <div>
                          {fmt(sweepResult.amount || 0, 4)} USDT transferidos para a tesouraria{sweepResult.gasTopUpTrx ? ` (gás patrocinado: ${sweepResult.gasTopUpTrx} TRX)` : ''}.{' '}
                          <a
                            href={sweepResult.network === 'tron' ? `https://tronscan.org/#/transaction/${sweepResult.txHash}` : `https://solscan.io/tx/${sweepResult.txHash}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: 'inherit', fontWeight: 700 }}
                          >
                            Ver transação
                          </a>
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
              )}
            </>
          )}

          {/* ====================== ABASTECIMENTO (SWAP STUDIO VISUAL & SEM TRAVAS) ====================== */}
          {activeTab === 'refill' && (() => {
            const snapshot = treasuryPolicyState?.snapshot;
            const solUsdt = snapshot ? snapshot.solanaUsdt : (adminBalances.usdt || 0);
            const tronUsdt = snapshot ? snapshot.tronUsdt : (adminTronBalances.usdt || 0);
            const solActual = adminBalances.sol || 0;
            const trxActual = adminTronBalances.trx || 0;
            const solTarget = platformSettings.treasury.solGasTrigger;
            const trxTarget = platformSettings.treasury.trxGasTrigger;
            const baseActual = snapshot?.baseCollateralUsd ?? baseCollateral.totalUsd ?? 0;
            const spendingPowerNow = snapshot?.rainSpendingPowerUsd ?? rainBalances?.spendingPower ?? null;
            const coveragePct = liquidityNow?.coverageCurrentPct ?? null;
            const totalLiability = snapshot?.withdrawalLiabilityUsd ?? 0;
            const autopilotOn = platformSettings.treasury?.autopilotEnabled !== false;

            const amtNum = Number(swapAmount);
            const sourceUsdt = swapFrom === 'tron' ? tronUsdt : solUsdt;
            const minAmount =
              swapFrom === 'solana' && swapTo === 'visa_base'
                ? 5
                : swapFrom === 'solana' && swapTo === 'sol_gas'
                  ? 2
                  : 12;

            const requiredGasOk =
              swapFrom === 'tron'
                ? trxActual >= 15
                : swapTo === 'visa_base'
                  ? solActual >= 0.022
                  : swapTo === 'sol_gas'
                    ? solActual >= 0.003
                    : solActual >= 0.005;

            const requiredGasMsg =
              swapFrom === 'tron'
                ? `TRON precisa de >= 15 TRX para enviar (atual: ${fmt(trxActual, 1)} TRX).`
                : swapTo === 'visa_base'
                  ? `Solana precisa de >= 0.022 SOL para ponte deBridge (atual: ${fmt(solActual, 4)} SOL).`
                  : `Solana precisa de >= ${swapTo === 'sol_gas' ? '0.003' : '0.005'} SOL (atual: ${fmt(solActual, 4)} SOL).`;

            const routeReady =
              !bundleExecuting &&
              Number.isFinite(amtNum) &&
              amtNum >= minAmount &&
              amtNum <= sourceUsdt + 0.0001 &&
              requiredGasOk;

            const isUsdtBridgePair = swapTo === 'sol_usdt' || swapTo === 'tron_usdt';
            const qKey = `${swapFrom}_${swapTo}_${amtNum}`;
            const activeQuote = swapQuote && swapQuote.key === qKey ? swapQuote : null;

            const providerMeta =
              swapTo === 'visa_base'
                ? swapFrom === 'tron'
                  ? 'SimpleSwap · ~3 min'
                  : 'deBridge DLN · ~1 min'
                : swapFrom === 'solana' && swapTo === 'sol_gas'
                  ? 'Jupiter Swap · Instantâneo'
                  : 'SimpleSwap · ~3 min';

            const SolanaIcon = ({ size = 24 }: { size?: number }) => (
              <svg width={size} height={size} viewBox="0 0 397.7 311.7" style={{ display: 'block', flexShrink: 0 }}>
                <defs>
                  <linearGradient id="kpSolGrad" x1="360.8" y1="351.4" x2="141.2" y2="-69.3" gradientUnits="userSpaceOnUse">
                    <stop offset="0" stopColor="#00FFA3" />
                    <stop offset="1" stopColor="#DC1FFF" />
                  </linearGradient>
                </defs>
                <path fill="url(#kpSolGrad)" d="M64.6 237.9c2.4-2.4 5.7-3.8 9.2-3.8h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1l62.7-62.7z" />
                <path fill="url(#kpSolGrad)" d="M64.6 3.8C67.1 1.4 70.4 0 73.8 0h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1L64.6 3.8z" />
                <path fill="url(#kpSolGrad)" d="M333.1 120.1c-2.4-2.4-5.7-3.8-9.2-3.8H6.5c-5.8 0-8.7 7-4.6 11.1l62.7 62.7c2.4 2.4 5.7 3.8 9.2 3.8h317.4c5.8 0 8.7-7 4.6-11.1l-62.7-62.7z" />
              </svg>
            );

            const VisaBadge = ({ size = 34 }: { size?: number }) => (
              <div
                style={{
                  width: size,
                  height: size,
                  borderRadius: 10,
                  background: '#161b26',
                  border: '1px solid rgba(59,130,246,0.35)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative',
                  flexShrink: 0,
                  padding: 4,
                }}
              >
                <img src="/visa-logo.png" alt="Visa" style={{ width: '100%', height: 'auto', objectFit: 'contain' }} />
                <span
                  title="Rede Base USDC"
                  style={{
                    position: 'absolute',
                    bottom: -2,
                    right: -2,
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    background: '#0052FF',
                    border: '2px solid #0b0d11',
                  }}
                />
              </div>
            );

            const ChainUsdtBadge = ({ chain, size = 34 }: { chain: 'tron' | 'solana'; size?: number }) => (
              <div style={{ position: 'relative', width: size, height: size, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {chain === 'tron' ? (
                  <img src="/tron_icon.png" alt="TRON" style={{ width: size, height: size, borderRadius: 10, objectFit: 'cover' }} />
                ) : (
                  <div style={{ width: size, height: size, borderRadius: 10, background: '#111622', border: '1px solid rgba(0,255,163,0.28)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <SolanaIcon size={Math.round(size * 0.6)} />
                  </div>
                )}
                <img
                  src="/usdt_icon.png"
                  alt="USDT"
                  style={{
                    position: 'absolute',
                    bottom: -3,
                    right: -3,
                    width: Math.round(size * 0.52),
                    height: Math.round(size * 0.52),
                    borderRadius: '50%',
                    border: '2px solid #0b0d11',
                    background: '#0b0d11',
                  }}
                />
              </div>
            );

            const GasBadge = ({ chain, size = 34 }: { chain: 'tron' | 'solana'; size?: number }) => (
              <div
                style={{
                  width: size,
                  height: size,
                  borderRadius: 10,
                  background: chain === 'tron' ? 'rgba(239,68,68,0.12)' : 'rgba(0,255,163,0.08)',
                  border: chain === 'tron' ? '1px solid rgba(239,68,68,0.32)' : '1px solid rgba(0,255,163,0.3)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative',
                  flexShrink: 0,
                }}
              >
                {chain === 'tron' ? (
                  <img src="/tron_icon.png" alt="TRX" style={{ width: Math.round(size * 0.68), height: Math.round(size * 0.68), borderRadius: 6 }} />
                ) : (
                  <SolanaIcon size={Math.round(size * 0.58)} />
                )}
                <span
                  style={{
                    position: 'absolute',
                    bottom: -3,
                    right: -3,
                    width: 15,
                    height: 15,
                    borderRadius: '50%',
                    background: '#161920',
                    border: '1px solid rgba(255,255,255,0.2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#fbbf24',
                  }}
                >
                  <Fuel size={8} />
                </span>
              </div>
            );

            const selectOrigin = (nextFrom: SwapOriginNet) => {
              setSwapFrom(nextFrom);
              if (nextFrom === 'tron' && swapTo === 'tron_usdt') setSwapTo('sol_usdt');
              if (nextFrom === 'solana' && swapTo === 'sol_usdt') setSwapTo('tron_usdt');
            };

            const flipNetworks = () => {
              setSwapFlipAnim(true);
              setTimeout(() => setSwapFlipAnim(false), 450);
              if (swapFrom === 'tron') {
                setSwapFrom('solana');
                if (swapTo === 'sol_usdt') setSwapTo('tron_usdt');
              } else {
                setSwapFrom('tron');
                if (swapTo === 'tron_usdt') setSwapTo('sol_usdt');
              }
            };

            const executeCurrentSwap = async () => {
              let actionName = '';
              let payload: Record<string, any> = {};
              let label = '';

              if (swapTo === 'visa_base') {
                actionName = 'execute-rebalance-base';
                payload = { sourceNetwork: swapFrom, amountUsdt: amtNum };
                label = `Colateral Visa (${swapFrom === 'tron' ? 'TRON' : 'Solana'} → Base USDC)`;
              } else if (swapFrom === 'solana' && swapTo === 'sol_gas') {
                actionName = 'execute-swap-sol-gas';
                payload = { amountUsdt: amtNum };
                label = 'Gás Solana (USDT → SOL via Jupiter)';
              } else if (swapFrom === 'tron' && swapTo === 'trx_gas') {
                actionName = 'execute-swap-tron-gas';
                payload = { amountUsdt: amtNum };
                label = 'Gás TRON (USDT → TRX via SimpleSwap)';
              } else {
                const route =
                  swapFrom === 'tron' && swapTo === 'sol_usdt'
                    ? 'tron_to_sol_usdt'
                    : swapFrom === 'solana' && swapTo === 'tron_usdt'
                      ? 'sol_to_tron_usdt'
                      : swapFrom === 'tron' && swapTo === 'sol_gas'
                        ? 'tron_to_sol_gas'
                        : 'sol_to_tron_gas';
                actionName = 'execute-treasury-bridge';
                payload = { route, amountUsdt: amtNum };
                label =
                  route === 'tron_to_sol_usdt'
                    ? 'Bridge TRON USDT → Solana USDT'
                    : route === 'sol_to_tron_usdt'
                      ? 'Bridge Solana USDT → TRON USDT'
                      : route === 'tron_to_sol_gas'
                        ? 'TRON USDT → Gás SOL'
                        : 'Solana USDT → Gás TRX';
              }

              const okBio = await requireTouchId(`executar ${label.toLowerCase()}`);
              if (!okBio) return;
              setBundleExecuting(true);
              try {
                const res = await fetch(`/api/rain-gateway?action=${actionName}`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ ...payload, manualOverride: true }),
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) {
                  setBundleLogs((prev) => [{ step: label, ok: false, detail: data.error || `Erro HTTP ${res.status}` }, ...prev]);
                  addToast('error', data.error || 'Falha na operação');
                  return;
                }
                const outDetail =
                  swapTo === 'visa_base'
                    ? `$${fmt(data.amountInUsdt)} USDT → ~${fmt(data.estimatedOutUsdc, 2)} USDC na Base`
                    : data.estimatedOutSol !== undefined
                      ? `$${fmt(data.amountInUsdt)} USDT → +${fmt(data.estimatedOutSol, 4)} SOL`
                      : data.estimatedOutTrx !== undefined
                        ? `$${fmt(data.amountInUsdt)} USDT → ~${fmt(data.estimatedOutTrx, 1)} TRX`
                        : `$${fmt(data.amountInUsdt)} USDT → ~${fmt(data.estimatedOut, data.outSymbol === 'SOL' ? 4 : 2)} ${data.outSymbol || ''}`;
                const link = data.explorerDebridge || data.explorerSimpleSwap || data.explorerSolana || data.explorerTron;
                setBundleLogs((prev) => [{ step: label, ok: true, detail: outDetail, link }, ...prev]);
                addToast('success', `${label} enviado!`);
                await Promise.allSettled([fetchTreasuryPolicy(), Promise.resolve(fetchData())]);
              } catch (err: any) {
                const msg = err?.message || 'Erro de rede';
                setBundleLogs((prev) => [{ step: label, ok: false, detail: msg }, ...prev]);
                addToast('error', msg);
              } finally {
                setBundleExecuting(false);
              }
            };

            const destTitle =
              swapTo === 'visa_base'
                ? 'Colateral Visa (Base USDC)'
                : swapTo === 'sol_usdt'
                  ? 'Cofre Solana (USDT SPL)'
                  : swapTo === 'tron_usdt'
                    ? 'Cofre TRON (USDT TRC-20)'
                    : swapTo === 'sol_gas'
                      ? 'Gás Solana (SOL)'
                      : 'Gás TRON (TRX)';

            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* Barra superior limpa — sempre livre, sem botão de Destravar Tesouraria */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 16px', background: 'rgba(255,255,255,0.025)', border: '1px solid var(--line-2)', borderRadius: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <span className="kp-live-dot" />
                    <span className={`adm-pill ${autopilotOn ? 'bg-pos t-pos' : 'bg-warn t-warn'}`}>
                      {autopilotOn ? 'Piloto Automático Ativo' : 'Piloto Automático Pausado'}
                    </span>
                    <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                      Dispara abaixo de <strong>${fmt(platformSettings.treasury?.baseRefillTriggerUsd ?? 500, 0)}</strong> na Base · Reserva mín. <strong>{platformSettings.treasury?.minWithdrawalReservePct ?? 30}%</strong> · Swaps manuais <strong>sempre livres</strong>
                    </span>
                  </div>
                  <button
                    className="adm-btn adm-btn-sm"
                    disabled={bundleExecuting}
                    onClick={async () => {
                      const okBio = await requireTouchId('rodar checagem do piloto automático');
                      if (!okBio) return;
                      setBundleExecuting(true);
                      try {
                        const r = await fetch('/api/treasury-autopilot', { method: 'POST' });
                        const d = await r.json();
                        if (!r.ok) throw new Error(d.error || 'Erro ao rodar piloto automático');
                        if (d.actions?.length) {
                          setBundleLogs((prev) => [
                            ...d.actions.map((a: any) => ({
                              step: `Piloto (${a.type})`,
                              ok: a.status === 'executed',
                              detail: `${a.status}: ${a.detail}`,
                              link: a.link,
                            })),
                            ...prev,
                          ]);
                        } else {
                          addToast('success', `Tudo saudável! Spending Power: $${d.snapshot?.baseFreeCushion ?? '?'} · SOL: ${d.snapshot?.solBalance ?? '?'} · TRX: ${d.snapshot?.tronTrx ?? '?'}`);
                        }
                        fetchData();
                      } catch (err: any) {
                        addToast('error', err?.message || 'Erro no piloto automático');
                      } finally {
                        setBundleExecuting(false);
                      }
                    }}
                  >
                    <RefreshCw size={13} className={bundleExecuting ? 'adm-spin' : ''} /> Rodar Piloto Agora
                  </button>
                </div>

                {/* 4 Cards visuais de Saldo com Logos Oficiais */}
                <div className="adm-kpis">
                  <div className="adm-kpi" style={{ cursor: 'pointer' }} onClick={() => setSwapTo('visa_base')}>
                    <div className="adm-kpi-top">
                      <span className="adm-kpi-label">Colateral Visa (Rain)</span>
                      <VisaBadge size={30} />
                    </div>
                    <div className={`adm-kpi-val ${(spendingPowerNow ?? 0) < (platformSettings.treasury?.baseRefillTriggerUsd ?? 500) ? 't-warn' : 't-pos'}`}>
                      {spendingPowerNow === null ? '—' : `$${fmt(spendingPowerNow)}`} <span className="adm-kpi-unit">USD</span>
                    </div>
                    <div className="adm-kpi-foot">On-chain Base: ${fmt(baseActual)} USDC</div>
                  </div>

                  <div className="adm-kpi" style={{ cursor: 'pointer' }} onClick={() => selectOrigin('tron')}>
                    <div className="adm-kpi-top">
                      <span className="adm-kpi-label">Cofre TRON (TRC-20)</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {adminTronAddress && (
                          <button
                            type="button"
                            className="adm-btn adm-btn-sm adm-btn-ghost"
                            style={{ height: 24, padding: '0 6px' }}
                            title="Copiar endereço TRON"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyText('refill-tron-addr', adminTronAddress);
                            }}
                          >
                            {copied === 'refill-tron-addr' ? <Check size={11} className="t-pos" /> : <Copy size={11} />}
                          </button>
                        )}
                        <ChainUsdtBadge chain="tron" size={30} />
                      </div>
                    </div>
                    <div className="adm-kpi-val">${fmt(tronUsdt)} <span className="adm-kpi-unit">USDT</span></div>
                    <div className="adm-kpi-foot">Gás: {fmt(trxActual, 1)} TRX · Meta {trxTarget} TRX</div>
                  </div>

                  <div className="adm-kpi" style={{ cursor: 'pointer' }} onClick={() => selectOrigin('solana')}>
                    <div className="adm-kpi-top">
                      <span className="adm-kpi-label">Cofre Solana (SPL)</span>
                      <ChainUsdtBadge chain="solana" size={30} />
                    </div>
                    <div className="adm-kpi-val">${fmt(solUsdt)} <span className="adm-kpi-unit">USDT</span></div>
                    <div className="adm-kpi-foot">Gás: {fmt(solActual, 4)} SOL · Meta {solTarget} SOL</div>
                  </div>

                  <div className="adm-kpi">
                    <div className="adm-kpi-top">
                      <span className="adm-kpi-label">Cobertura de Saques</span>
                      <div className="adm-kpi-icon bg-info t-info"><ShieldCheck size={15} /></div>
                    </div>
                    <div className="adm-kpi-val">{coveragePct === null ? '—' : `${fmt(coveragePct, 1)}%`}</div>
                    <div className="adm-kpi-foot">Passivo clientes: ${fmt(totalLiability)}</div>
                  </div>
                </div>

                {/* Central Visual de Swaps Animada */}
                <div className="kp-swap-studio">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                        Central Visual de Swaps &amp; Pontes
                      </h3>
                      <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 3 }}>
                        Escolha a origem e o destino com 1 clique: colateral Visa, ponte TRON ⇄ Solana ou gás SOL/TRX.
                      </div>
                    </div>

                    {/* Atalhos rápidos por objetivo */}
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className={`adm-btn adm-btn-sm ${swapTo === 'visa_base' ? 'adm-btn-primary' : ''}`}
                        onClick={() => setSwapTo('visa_base')}
                      >
                        <img src="/visa-logo.png" alt="Visa" style={{ height: 11, width: 'auto' }} /> Colateral Visa
                      </button>
                      <button
                        type="button"
                        className={`adm-btn adm-btn-sm ${isUsdtBridgePair ? 'adm-btn-primary' : ''}`}
                        onClick={() => setSwapTo(swapFrom === 'tron' ? 'sol_usdt' : 'tron_usdt')}
                      >
                        <ArrowLeftRight size={13} /> TRON ⇄ Solana USDT
                      </button>
                      <button
                        type="button"
                        className={`adm-btn adm-btn-sm ${swapTo === 'sol_gas' ? 'adm-btn-primary' : ''}`}
                        onClick={() => {
                          setSwapTo('sol_gas');
                          if (solUsdt < 5 && tronUsdt >= 15) setSwapFrom('tron');
                          else if (solUsdt >= 5) setSwapFrom('solana');
                        }}
                      >
                        <SolanaIcon size={12} /> Comprar SOL
                      </button>
                      <button
                        type="button"
                        className={`adm-btn adm-btn-sm ${swapTo === 'trx_gas' ? 'adm-btn-primary' : ''}`}
                        onClick={() => {
                          setSwapTo('trx_gas');
                          if (tronUsdt >= 15 && trxActual >= 15) setSwapFrom('tron');
                          else if (solUsdt >= 15) setSwapFrom('solana');
                        }}
                      >
                        <img src="/tron_icon.png" alt="TRX" style={{ width: 13, height: 13, borderRadius: 4 }} /> Comprar TRX
                      </button>
                    </div>
                  </div>

                  {/* Grid Animado: DE (Origem) -> Conector Energia -> PARA (Destino) */}
                  <div className="kp-swap-grid">
                    {/* Coluna Esquerda: Origem */}
                    <div className="kp-swap-box">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.07em', color: '#858b97' }}>DE · ORIGEM (USDT)</span>
                        <span style={{ fontSize: 11.5, color: '#a1a1aa' }}>
                          Disp.: <strong className="adm-mono" style={{ color: '#fff' }}>${fmt(sourceUsdt)}</strong>
                        </span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <button
                          type="button"
                          className={`kp-asset-tile ${swapFrom === 'tron' ? 'active' : ''}`}
                          disabled={bundleExecuting}
                          onClick={() => selectOrigin('tron')}
                        >
                          <ChainUsdtBadge chain="tron" size={32} />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12.5, fontWeight: 700, color: '#fff' }}>TRON</div>
                            <div className="adm-mono" style={{ fontSize: 11, color: '#a1a1aa' }}>${fmt(tronUsdt, 0)} USDT</div>
                          </div>
                        </button>

                        <button
                          type="button"
                          className={`kp-asset-tile ${swapFrom === 'solana' ? 'active' : ''}`}
                          disabled={bundleExecuting}
                          onClick={() => selectOrigin('solana')}
                        >
                          <ChainUsdtBadge chain="solana" size={32} />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12.5, fontWeight: 700, color: '#fff' }}>Solana</div>
                            <div className="adm-mono" style={{ fontSize: 11, color: '#a1a1aa' }}>${fmt(solUsdt, 0)} USDT</div>
                          </div>
                        </button>
                      </div>

                      <div style={{ position: 'relative' }}>
                        <input
                          className="adm-input adm-mono"
                          type="number"
                          min={minAmount}
                          max={50000}
                          step="0.01"
                          placeholder="0.00"
                          value={swapAmount}
                          disabled={bundleExecuting}
                          onChange={(e) => setSwapAmount(e.target.value)}
                          style={{
                            width: '100%',
                            height: 52,
                            fontSize: 22,
                            fontWeight: 700,
                            paddingLeft: 14,
                            paddingRight: 72,
                            background: '#08090b',
                            border: '1px solid rgba(255,255,255,0.1)',
                            borderRadius: 12,
                          }}
                        />
                        <div style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', display: 'flex', alignItems: 'center', gap: 5, pointerEvents: 'none' }}>
                          <img src="/usdt_icon.png" alt="USDT" style={{ width: 16, height: 16, borderRadius: '50%' }} />
                          <span style={{ fontSize: 12, fontWeight: 700, color: '#a1a1aa' }}>USDT</span>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {[15, 50, 100, 250, 500].map((v) => (
                          <button
                            key={v}
                            type="button"
                            className={`adm-btn adm-btn-sm ${Number(swapAmount) === v ? 'adm-btn-primary' : ''}`}
                            style={{ flex: 1, minWidth: 48, height: 28, fontSize: 11.5 }}
                            disabled={bundleExecuting}
                            onClick={() => setSwapAmount(String(v))}
                          >
                            ${v}
                          </button>
                        ))}
                        <button
                          type="button"
                          className="adm-btn adm-btn-sm"
                          style={{ height: 28, fontSize: 11.5 }}
                          disabled={bundleExecuting || sourceUsdt < minAmount}
                          onClick={() => setSwapAmount(String(Math.floor(sourceUsdt * 100) / 100))}
                        >
                          Máx
                        </button>
                      </div>
                    </div>

                    {/* Coluna Central: Conector Animado */}
                    <div className="kp-flow-col">
                      <div className="kp-flow-track">
                        <div className="kp-flow-beam" />
                      </div>
                      {isUsdtBridgePair ? (
                        <button
                          type="button"
                          onClick={flipNetworks}
                          title="Inverter TRON ⇄ Solana"
                          className={`kp-flow-badge kp-flip-btn ${swapFlipAnim ? 'flipping' : ''}`}
                        >
                          <ArrowLeftRight size={18} />
                        </button>
                      ) : (
                        <div className="kp-flow-badge" aria-hidden="true">
                          <ArrowRight size={18} />
                        </div>
                      )}
                      <span style={{ fontSize: 10, fontWeight: 600, color: '#858b97', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                        {isUsdtBridgePair ? 'Inverter' : swapTo === 'visa_base' ? 'Depósito' : 'Gás'}
                      </span>
                      <div className="kp-flow-track">
                        <div className="kp-flow-beam" />
                      </div>
                    </div>

                    {/* Coluna Direita: Destino */}
                    <div className="kp-swap-box">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.07em', color: '#858b97' }}>PARA · DESTINO</span>
                        <span style={{ fontSize: 11, color: '#34d399', fontWeight: 600 }}>{providerMeta}</span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                        <button
                          type="button"
                          className={`kp-asset-tile ${swapTo === 'visa_base' ? 'active' : ''}`}
                          disabled={bundleExecuting}
                          onClick={() => setSwapTo('visa_base')}
                        >
                          <VisaBadge size={32} />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>Colateral Visa</div>
                            <div style={{ fontSize: 10.5, color: '#a1a1aa' }}>Base USDC · Só depósito</div>
                          </div>
                        </button>

                        {swapFrom === 'tron' ? (
                          <button
                            type="button"
                            className={`kp-asset-tile ${swapTo === 'sol_usdt' ? 'active' : ''}`}
                            disabled={bundleExecuting}
                            onClick={() => setSwapTo('sol_usdt')}
                          >
                            <ChainUsdtBadge chain="solana" size={32} />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>Solana USDT</div>
                              <div style={{ fontSize: 10.5, color: '#a1a1aa' }}>SPL · Kamino</div>
                            </div>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={`kp-asset-tile ${swapTo === 'tron_usdt' ? 'active' : ''}`}
                            disabled={bundleExecuting}
                            onClick={() => setSwapTo('tron_usdt')}
                          >
                            <ChainUsdtBadge chain="tron" size={32} />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>TRON USDT</div>
                              <div style={{ fontSize: 10.5, color: '#a1a1aa' }}>TRC-20 · Saques</div>
                            </div>
                          </button>
                        )}

                        <button
                          type="button"
                          className={`kp-asset-tile ${swapTo === 'sol_gas' ? 'active' : ''}`}
                          disabled={bundleExecuting}
                          onClick={() => setSwapTo('sol_gas')}
                        >
                          <GasBadge chain="solana" size={32} />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>Gás SOL</div>
                            <div className="adm-mono" style={{ fontSize: 10.5, color: '#a1a1aa' }}>{fmt(solActual, 3)} SOL</div>
                          </div>
                        </button>

                        <button
                          type="button"
                          className={`kp-asset-tile ${swapTo === 'trx_gas' ? 'active' : ''}`}
                          disabled={bundleExecuting}
                          onClick={() => setSwapTo('trx_gas')}
                        >
                          <GasBadge chain="tron" size={32} />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>Gás TRX</div>
                            <div className="adm-mono" style={{ fontSize: 10.5, color: '#a1a1aa' }}>{fmt(trxActual, 1)} TRX</div>
                          </div>
                        </button>
                      </div>

                      {/* Caixa de Cotação em Tempo Real */}
                      <div style={{ background: '#08090b', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: '12px 14px', minHeight: 58, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                        <div>
                          <div style={{ fontSize: 10.5, color: '#71717A', marginBottom: 3 }}>Você recebe (estimado)</div>
                          {swapQuoting ? (
                            <div className="kp-quote-shimmer" />
                          ) : activeQuote?.error ? (
                            <div style={{ fontSize: 12, color: '#fbbf24' }}>{activeQuote.error}</div>
                          ) : activeQuote && activeQuote.estimatedOut > 0 ? (
                            <div className="adm-mono" style={{ fontSize: 18, fontWeight: 700, color: '#4ADE80' }}>
                              ~{fmt(activeQuote.estimatedOut, swapTo === 'sol_gas' ? 4 : swapTo === 'trx_gas' ? 1 : 2)} {activeQuote.outSymbol}
                            </div>
                          ) : (
                            <div style={{ fontSize: 12.5, color: '#71717A' }}>
                              Informe a partir de ${minAmount} USDT para cotar automaticamente
                            </div>
                          )}
                        </div>
                        {swapTo === 'visa_base' ? (
                          <VisaBadge size={30} />
                        ) : swapTo === 'sol_usdt' ? (
                          <ChainUsdtBadge chain="solana" size={30} />
                        ) : swapTo === 'tron_usdt' ? (
                          <ChainUsdtBadge chain="tron" size={30} />
                        ) : (
                          <GasBadge chain={swapTo === 'sol_gas' ? 'solana' : 'tron'} size={30} />
                        )}
                      </div>
                      {swapTo === 'visa_base' && (
                        <div style={{ fontSize: 11, color: '#858b97', lineHeight: 1.4 }}>
                          Colateral Visa (contrato Rain na Base) aceita apenas reforço por aqui; saques de colateral são feitos pelo painel Rain.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Avisos de Gás / Valor Mínimo + Botão Único de Execução */}
                  {(!requiredGasOk || (Number.isFinite(amtNum) && amtNum > sourceUsdt + 0.0001)) && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 14px', borderRadius: 12, background: 'rgba(244,63,94,0.1)', border: '1px solid rgba(244,63,94,0.28)', fontSize: 12.5, color: '#fda4af' }}>
                      <span>{!requiredGasOk ? requiredGasMsg : `Saldo USDT insuficiente na ${swapFrom === 'tron' ? 'TRON' : 'Solana'} ($${fmt(sourceUsdt)} disponíveis).`}</span>
                      {!requiredGasOk && (
                        <button
                          type="button"
                          className="adm-btn adm-btn-sm"
                          onClick={() => {
                            if (swapFrom === 'tron') {
                              setSwapFrom(solUsdt >= 15 ? 'solana' : 'tron');
                              setSwapTo('trx_gas');
                              setSwapAmount('15');
                            } else {
                              setSwapFrom('tron');
                              setSwapTo('sol_gas');
                              setSwapAmount('15');
                            }
                          }}
                        >
                          Comprar Gás Agora
                        </button>
                      )}
                    </div>
                  )}

                  <button
                    className="adm-btn adm-btn-primary adm-btn-lg"
                    style={{ width: '100%', justifyContent: 'center', fontSize: 14.5 }}
                    disabled={!routeReady}
                    onClick={executeCurrentSwap}
                  >
                    {bundleExecuting ? (
                      <>
                        <RefreshCw size={16} className="adm-spin" /> Executando operação na blockchain...
                      </>
                    ) : (
                      <>
                        <ArrowUpRight size={17} /> Converter ${fmt(Number.isFinite(amtNum) ? amtNum : 0)} USDT → {destTitle}
                      </>
                    )}
                  </button>
                </div>

                {/* Logs da sessão */}
                {bundleLogs.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {bundleLogs.map((l, idx) => (
                      <div key={idx} className={`adm-callout ${l.ok ? 'pos' : 'neg'}`} style={{ justifyContent: 'space-between', fontSize: 12.5 }}>
                        <div><strong>{l.step}:</strong> {l.detail}</div>
                        {l.link && (
                          <a href={l.link} target="_blank" rel="noreferrer" className="adm-btn adm-btn-sm">
                            Acompanhar <ExternalLink size={11} />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* ====================== CONSUMO (IA ANALYTICS) ====================== */}
          {/* ====================== HISTÓRICO DE ABASTECIMENTO & AUTOMAÇÕES ====================== */}
          {activeTab === 'refill-history' && (() => {
            const manualRefillLogs = entries.filter((je: any) =>
              String(je.description || '').startsWith('[ABASTECIMENTO]')
            );
            const autopilotLogs = entries.filter((je: any) =>
              String(je.description || '').startsWith('[AUTOPILOT]')
            );

            const extractUrl = (text: string): string | null => {
              const m = text.match(/https?:\/\/[^\s)]+/);
              return m ? m[0] : null;
            };

            const cleanDescription = (text: string) =>
              text
                .replace(/^\[(ABASTECIMENTO|AUTOPILOT)\]\s*/i, '')
                .replace(/\s*·\s*https?:\/\/[^\s)]+/g, '')
                .trim();

            const activeRows = refillHistorySubTab === 'manual' ? manualRefillLogs : autopilotLogs;
            const lastAutopilotRun = autopilotLogs[0]?.timestamp ? fmtDateTime(autopilotLogs[0].timestamp) : 'Nenhuma execução ainda';
            const lastManualRun = manualRefillLogs[0]?.timestamp ? fmtDateTime(manualRefillLogs[0].timestamp) : 'Nenhuma movimentação registrada';

            return (
              <>
                <div className="adm-kpis">
                  <div className="adm-card adm-kpi" style={{ cursor: 'pointer' }} onClick={() => setRefillHistorySubTab('manual')}>
                    <div className="adm-kpi-top">
                      <span className="adm-kpi-label">Abastecimentos Manuais</span>
                      <div className="adm-kpi-icon bg-info t-info"><RefreshCw size={15} /></div>
                    </div>
                    <div className="adm-kpi-val">{manualRefillLogs.length}</div>
                    <div className="adm-kpi-sub">Último: {lastManualRun}</div>
                  </div>

                  <div className="adm-card adm-kpi" style={{ cursor: 'pointer' }} onClick={() => setRefillHistorySubTab('autopilot')}>
                    <div className="adm-kpi-top">
                      <span className="adm-kpi-label">Execuções do Piloto Automático</span>
                      <div className="adm-kpi-icon bg-pos t-pos"><Sparkles size={15} /></div>
                    </div>
                    <div className="adm-kpi-val t-pos">{autopilotLogs.length}</div>
                    <div className="adm-kpi-sub">Última: {lastAutopilotRun}</div>
                  </div>
                </div>

                <div className="adm-card">
                  <div className="adm-card-head" style={{ flexWrap: 'wrap', gap: 12 }}>
                    <div>
                      <div className="adm-card-title">
                        {refillHistorySubTab === 'manual'
                          ? 'Histórico de Movimentações de Abastecimento'
                          : 'Histórico das Automações (Piloto Automático 24/7)'}
                      </div>
                      <div className="adm-card-sub">
                        {refillHistorySubTab === 'manual'
                          ? 'Registro persistido de todos os swaps e pontes executados manualmente pela aba Abastecimento.'
                          : 'Registro persistido de todas as recargas automáticas disparadas pelo Piloto Automático (gás SOL/TRX e colateral Base).'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        className={`adm-btn adm-btn-sm ${refillHistorySubTab === 'manual' ? 'adm-btn-primary' : 'adm-btn-ghost'}`}
                        onClick={() => setRefillHistorySubTab('manual')}
                      >
                        <RefreshCw size={13} /> Movimentações ({manualRefillLogs.length})
                      </button>
                      <button
                        className={`adm-btn adm-btn-sm ${refillHistorySubTab === 'autopilot' ? 'adm-btn-primary' : 'adm-btn-ghost'}`}
                        onClick={() => setRefillHistorySubTab('autopilot')}
                      >
                        <Sparkles size={13} /> Automações ({autopilotLogs.length})
                      </button>
                    </div>
                  </div>

                  <div className="adm-table-wrap">
                    <table className="adm-table">
                      <thead>
                        <tr>
                          <th>Data / Hora</th>
                          <th>Tipo</th>
                          <th>Detalhes da Operação</th>
                          <th>Referência</th>
                          <th style={{ textAlign: 'right' }}>Rastreio</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeRows.length === 0 ? (
                          <tr>
                            <td colSpan={5} style={{ textAlign: 'center', padding: 36, color: 'var(--adm-muted)' }}>
                              {refillHistorySubTab === 'manual'
                                ? 'Nenhuma movimentação de abastecimento registrada ainda. Novos envios feitos pela aba Abastecimento aparecerão aqui automaticamente.'
                                : 'Nenhuma execução automática registrada ainda. Quando o Piloto Automático disparar um reabastecimento de gás ou colateral, o log aparecerá aqui.'}
                            </td>
                          </tr>
                        ) : (
                          activeRows.map((je: any) => {
                            const rawDesc = String(je.description || '');
                            const link = extractUrl(rawDesc);
                            const desc = cleanDescription(rawDesc);
                            const isAutopilot = rawDesc.startsWith('[AUTOPILOT]');
                            const isBase = /base|colateral|usdc/i.test(desc);
                            return (
                              <tr key={je.id}>
                                <td className="t-muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                                  {fmtDateTime(je.timestamp)}
                                </td>
                                <td>
                                  <span className={`adm-pill ${isAutopilot ? 'bg-pos t-pos' : isBase ? 'bg-info t-info' : 'bg-warn t-warn'}`}>
                                    {isAutopilot ? 'Piloto Automático' : isBase ? 'Colateral Base' : 'Gás / Rede'}
                                  </span>
                                </td>
                                <td style={{ fontWeight: 500, fontSize: 13 }}>{desc}</td>
                                <td>
                                  <span className="adm-mono t-muted" style={{ fontSize: 11.5 }}>
                                    {je.referenceId ? shortAddr(je.referenceId, 12, 6) : shortAddr(je.id, 8, 4)}
                                  </span>
                                </td>
                                <td style={{ textAlign: 'right' }}>
                                  {link ? (
                                    <a
                                      href={link}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="adm-btn adm-btn-sm adm-btn-ghost"
                                      style={{ textDecoration: 'none' }}
                                    >
                                      <ExternalLink size={12} /> Abrir
                                    </a>
                                  ) : (
                                    <span className="t-muted" style={{ fontSize: 12 }}>—</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

              </>
            );
          })()}

          {activeTab === 'consumption' && (() => {
            const CATEGORIES = [
              { id: 'mobility', label: 'Mobilidade & Postos', color: '#38bdf8', match: /uber|99|taxi|cab|limo|fuel|gas|posto|parking|transport|transit|toll/i },
              { id: 'food', label: 'Alimentação & Mercado', color: '#f97316', match: /food|eat|restaur|ifood|rappi|cafe|coffee|bakery|padaria|super|grocer|market|bar|drink|pizza|burger/i },
              { id: 'health', label: 'Beleza, Saúde & Bem-estar', color: '#ec4899', match: /beauty|barber|salon|hair|pharm|drug|health|medic|clinic|dent|gym|fitness|spa|lady/i },
              { id: 'tech', label: 'Tech, Apps & Assinaturas', color: '#a855f7', match: /apple|google|openai|chatgpt|claude|anthropic|aws|amazon|netflix|spotify|software|cloud|digital|telecom|steam|meta|ads/i },
              { id: 'retail', label: 'Varejo & Compras', color: '#10b981', match: /shop|store|retail|cloth|apparel|fashion|mall|depart|electro|mercadolivre|shopee|shein/i },
              { id: 'travel', label: 'Viagem & Hospedagem', color: '#eab308', match: /air|flight|hotel|resort|book|airbnb|travel|lodg|igu|park/i },
            ];
            const classifyCategory = (mcc?: string, merchant?: string) => {
              const hay = `${mcc || ''} ${merchant || ''}`;
              for (const c of CATEGORIES) {
                if (c.match.test(hay)) return c;
              }
              return { id: 'other', label: 'Outros Serviços', color: '#64748b' };
            };

            // Extrai todas as transações reais dos cartões Rain
            type ParsedCardTx = {
              id: string;
              userId: string;
              userName: string;
              userHandle: string;
              merchant: string;
              mcc: string;
              category: { id: string; label: string; color: string };
              amount: number;
              status: string;
              isDeclined: boolean;
              ts: number;
              city: string;
              country: string;
            };

            const allCardTxs: ParsedCardTx[] = [];
            for (const c of allCards) {
              const uid = c.localUserId || c.userId || c.id;
              const uName = c.userName || c.userEmail || 'Cliente';
              const uHandle = c.userUsername ? `@${c.userUsername}` : (c.userEmail || '');
              for (const tx of c.transactions || []) {
                const st = String(tx.status || '').toLowerCase();
                const isDeclined = ['declined', 'rejected', 'failed', 'reversed', 'canceled', 'cancelled'].includes(st);
                const amt = Math.abs(Number(tx.amount || 0));
                if (!Number.isFinite(amt) || amt <= 0) continue;
                const ts = new Date(tx.authorizedAt || tx.postedAt || tx.createdAt || Date.now()).getTime();
                allCardTxs.push({
                  id: tx.id || `${c.id}_${ts}_${amt}`,
                  userId: uid,
                  userName: uName,
                  userHandle: uHandle,
                  merchant: tx.merchantName || 'Estabelecimento Visa',
                  mcc: tx.merchantCategory || '',
                  category: classifyCategory(tx.merchantCategory, tx.merchantName),
                  amount: amt,
                  status: st,
                  isDeclined,
                  ts: Number.isFinite(ts) ? ts : Date.now(),
                  city: tx.merchantCity || '',
                  country: tx.merchantCountry || '',
                });
              }
            }

            // Fallback principal: extrai compras reais diretamente do Livro-Razão (entries) quando get-all-cards não traz c.transactions
            if (allCardTxs.length === 0 && entries.length > 0) {
              const userLookup = new Map<string, any>();
              for (const u of users) {
                if (u.id) userLookup.set(u.id, u);
                if (u.rain_user_id) userLookup.set(u.rain_user_id, u);
              }
              const settledTxIds = new Set<string>();
              const reversedTxIds = new Set<string>();
              for (const je of entries) {
                const desc = String(je.description || '');
                const ext = String(je.externalTxId || '').replace(/^(clear_|settle_|rev_|auth_)/i, '');
                if (/Revers[aã]o/i.test(desc)) {
                  if (ext) reversedTxIds.add(ext);
                }
                const hasPosted = (je.entries || []).some((l: any) => l.accountId?.startsWith('user_') && l.book === 'card_posted' && Number(l.amount) > 0);
                if (hasPosted && ext) settledTxIds.add(ext);
              }

              for (const je of entries) {
                const desc = String(je.description || '');
                const ext = String(je.externalTxId || '').replace(/^(clear_|settle_|rev_|auth_)/i, '');
                const userLeg = (je.entries || []).find((l: any) => l.accountId?.startsWith('user_'));
                if (!userLeg) continue;
                const rawUid = String(userLeg.accountId).replace(/^user_/, '');
                const uObj = userLookup.get(rawUid);
                const uid = uObj?.id || rawUid;
                const uName = uObj?.fullName || uObj?.username || uObj?.email || rawUid;
                const uHandle = uObj?.username ? `@${uObj.username}` : (uObj?.email || '');
                const ts = new Date(je.timestamp || Date.now()).getTime();

                if (/Recusada/i.test(desc)) {
                  const mAmt = desc.match(/\$([\d.,]+)/);
                  const amt = mAmt ? Number(mAmt[1].replace(/,/g, '')) : 0;
                  const merchant = desc.replace(/^❌?\s*Recusada:\s*/i, '').replace(/\s*\(\$[\d.,]+\)\s*$/, '').trim() || 'Estabelecimento Visa';
                  allCardTxs.push({
                    id: je.id,
                    userId: uid,
                    userName: uName,
                    userHandle: uHandle,
                    merchant,
                    mcc: '',
                    category: classifyCategory('', merchant),
                    amount: amt > 0 ? amt : 1,
                    status: 'declined',
                    isDeclined: true,
                    ts: Number.isFinite(ts) ? ts : Date.now(),
                    city: '',
                    country: '',
                  });
                  continue;
                }

                const postedLeg = (je.entries || []).find((l: any) => l.accountId?.startsWith('user_') && l.book === 'card_posted' && Number(l.amount) > 0);
                const pendingLeg = (je.entries || []).find((l: any) => l.accountId?.startsWith('user_') && l.book === 'card_pending' && Number(l.amount) > 0);

                if (postedLeg) {
                  const amt = Number(postedLeg.amount);
                  const merchant = desc.replace(/^Compra consolidada\s*-\s*/i, '').trim() || 'Estabelecimento Visa';
                  allCardTxs.push({
                    id: je.id,
                    userId: uid,
                    userName: uName,
                    userHandle: uHandle,
                    merchant,
                    mcc: '',
                    category: classifyCategory('', merchant),
                    amount: amt,
                    status: 'completed',
                    isDeclined: false,
                    ts: Number.isFinite(ts) ? ts : Date.now(),
                    city: '',
                    country: '',
                  });
                } else if (pendingLeg && !settledTxIds.has(ext) && !reversedTxIds.has(ext)) {
                  const amt = Number(pendingLeg.amount);
                  const merchant = desc.replace(/^Auth Hold:\s*/i, '').trim() || 'Estabelecimento Visa';
                  allCardTxs.push({
                    id: je.id,
                    userId: uid,
                    userName: uName,
                    userHandle: uHandle,
                    merchant,
                    mcc: '',
                    category: classifyCategory('', merchant),
                    amount: amt,
                    status: 'pending',
                    isDeclined: false,
                    ts: Number.isFinite(ts) ? ts : Date.now(),
                    city: '',
                    country: '',
                  });
                }
              }
            }

            const approvedTxsAll = allCardTxs.filter(t => !t.isDeclined);
            const declinedTxsAll = allCardTxs.filter(t => t.isDeclined);

            // Agrega perfil por cliente
            type ClientProfile = {
              userId: string;
              userName: string;
              userHandle: string;
              totalSpent: number;
              txCount: number;
              avgTicket: number;
              segment: 'whales' | 'recurring' | 'explorers';
              topCategory: { id: string; label: string; color: string };
              lastMerchant: string;
              lastTs: number;
            };

            const byUserMap = new Map<string, ParsedCardTx[]>();
            for (const tx of approvedTxsAll) {
              const arr = byUserMap.get(tx.userId) || [];
              arr.push(tx);
              byUserMap.set(tx.userId, arr);
            }

            const clientProfiles: ClientProfile[] = Array.from(byUserMap.entries()).map(([uid, txs]) => {
              const totalSpent = txs.reduce((s, t) => s + t.amount, 0);
              const avgTicket = totalSpent / txs.length;
              const segment: 'whales' | 'recurring' | 'explorers' =
                totalSpent >= 400 || avgTicket >= 150 ? 'whales' : txs.length >= 3 ? 'recurring' : 'explorers';

              const catTotals = new Map<string, { cat: { id: string; label: string; color: string }; sum: number }>();
              let latest = txs[0];
              for (const t of txs) {
                const prev = catTotals.get(t.category.id);
                catTotals.set(t.category.id, { cat: t.category, sum: (prev?.sum || 0) + t.amount });
                if (t.ts > latest.ts) latest = t;
              }
              const topCat = Array.from(catTotals.values()).sort((a, b) => b.sum - a.sum)[0]?.cat || { id: 'other', label: 'Outros Serviços', color: '#64748b' };
              return {
                userId: uid,
                userName: txs[0].userName,
                userHandle: txs[0].userHandle,
                totalSpent,
                txCount: txs.length,
                avgTicket,
                segment,
                topCategory: topCat,
                lastMerchant: latest.merchant,
                lastTs: latest.ts,
              };
            }).sort((a, b) => b.totalSpent - a.totalSpent);

            const profileById = new Map(clientProfiles.map(p => [p.userId, p]));

            // Aplica filtros de grupo e cliente
            const filteredApproved = approvedTxsAll.filter((tx) => {
              if (consumptionUserId !== 'all' && tx.userId !== consumptionUserId) return false;
              if (consumptionSegment !== 'all') {
                const prof = profileById.get(tx.userId);
                if (!prof || prof.segment !== consumptionSegment) return false;
              }
              return true;
            });

            const filteredDeclined = declinedTxsAll.filter((tx) => {
              if (consumptionUserId !== 'all' && tx.userId !== consumptionUserId) return false;
              if (consumptionSegment !== 'all') {
                const prof = profileById.get(tx.userId);
                if (!prof || prof.segment !== consumptionSegment) return false;
              }
              return true;
            });

            const totalVolume = filteredApproved.reduce((s, t) => s + t.amount, 0);
            const txCount = filteredApproved.length;
            const avgTicket = txCount > 0 ? totalVolume / txCount : 0;
            const sortedAmounts = [...filteredApproved].map(t => t.amount).sort((a, b) => a - b);
            const medianTicket = sortedAmounts.length > 0 ? sortedAmounts[Math.floor(sortedAmounts.length / 2)] : 0;
            const activeUsersCount = new Set(filteredApproved.map(t => t.userId)).size;
            const avgPerUser = activeUsersCount > 0 ? totalVolume / activeUsersCount : 0;
            const approvalRate = (txCount + filteredDeclined.length) > 0 ? (txCount / (txCount + filteredDeclined.length)) * 100 : 100;

            // Categorias agregadas
            const catAggMap = new Map<string, { id: string; label: string; color: string; sum: number; count: number }>();
            for (const tx of filteredApproved) {
              const cur = catAggMap.get(tx.category.id) || { ...tx.category, sum: 0, count: 0 };
              cur.sum += tx.amount;
              cur.count += 1;
              catAggMap.set(tx.category.id, cur);
            }
            const catBreakdown = Array.from(catAggMap.values()).sort((a, b) => b.sum - a.sum);
            const dominantCat = catBreakdown[0];

            // Série diária (últimos dias com movimento)
            const dayMap = new Map<string, number>();
            for (const tx of filteredApproved) {
              const d = new Date(tx.ts);
              const key = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
              dayMap.set(key, (dayMap.get(key) || 0) + tx.amount);
            }
            const dailySeries = Array.from(dayMap.entries()).slice(-10);
            const maxDayVal = Math.max(1, ...dailySeries.map(([, v]) => v));

            // Horário de pico
            const hourBuckets = new Array(24).fill(0);
            for (const tx of filteredApproved) {
              const h = new Date(tx.ts).getHours();
              hourBuckets[h] += tx.amount;
            }
            const peakHour = hourBuckets.indexOf(Math.max(...hourBuckets));

            // Donut SVG geometry
            const donutRadius = 58;
            const donutCircumference = 2 * Math.PI * donutRadius;
            let donutOffset = 0;

            const segmentCounts = {
              whales: clientProfiles.filter(p => p.segment === 'whales'),
              recurring: clientProfiles.filter(p => p.segment === 'recurring'),
              explorers: clientProfiles.filter(p => p.segment === 'explorers'),
            };

            const visibleProfiles = clientProfiles.filter(p => {
              if (consumptionUserId !== 'all' && p.userId !== consumptionUserId) return false;
              if (consumptionSegment !== 'all' && p.segment !== consumptionSegment) return false;
              return true;
            });

            return (
              <>
                {/* Hero Banner IA */}
                <div
                  className="adm-card"
                  style={{
                    background: 'linear-gradient(135deg, rgba(168,85,247,0.12) 0%, rgba(56,189,248,0.08) 55%, rgba(249,115,22,0.08) 100%)',
                    borderColor: 'rgba(168,85,247,0.35)',
                  }}
                >
                  <div className="adm-card-body" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, maxWidth: 740 }}>
                      <div style={{ width: 38, height: 38, borderRadius: 12, background: 'rgba(168,85,247,0.2)', border: '1px solid rgba(168,85,247,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: '#d8b4fe' }}>
                        <Sparkles size={18} />
                      </div>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                          Leitura Inteligente de Consumo (Rain Visa)
                          <span className="adm-pill" style={{ background: 'rgba(168,85,247,0.2)', color: '#e9d5ff', borderColor: 'rgba(168,85,247,0.4)' }}>IA Live</span>
                        </div>
                        <div style={{ fontSize: 12.5, opacity: 0.9, marginTop: 4, lineHeight: 1.5 }}>
                          {txCount === 0
                            ? 'Ainda não há compras aprovadas no filtro selecionado.'
                            : `Ticket médio de $${fmt(avgTicket)} (mediana $${fmt(medianTicket)}) em ${txCount} compra(s) de ${activeUsersCount} cliente(s). ${dominantCat ? `Categoria dominante: ${dominantCat.label} (${fmt((dominantCat.sum / Math.max(1, totalVolume)) * 100, 1)}% do volume). ` : ''}Horário de maior gasto: ${String(peakHour).padStart(2, '0')}h.`}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <AdminUserCombobox
                        style={{ minWidth: 260, width: 280 }}
                        options={clientProfiles.map((p) => {
                          const u = users.find((x: any) => x.id === p.userId);
                          return {
                            id: p.userId,
                            label: p.userName,
                            username: u?.username || null,
                            email: u?.kyc_data?.real_email || null,
                            meta: `${fmt(p.totalSpent)} USDT`,
                          };
                        })}
                        value={consumptionUserId}
                        emptyValue="all"
                        emptyLabel={`Todos os clientes (${clientProfiles.length})`}
                        placeholder="Filtrar cliente por nome ou @..."
                        onChange={(uid) => setConsumptionUserId(uid || 'all')}
                      />
                      {(consumptionSegment !== 'all' || consumptionUserId !== 'all') && (
                        <button
                          className="adm-btn adm-btn-sm adm-btn-ghost"
                          style={{ border: '1px solid var(--adm-border)' }}
                          onClick={() => { setConsumptionSegment('all'); setConsumptionUserId('all'); }}
                        >
                          Limpar filtros
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* 4 KPIs de Consumo */}
                <div className="adm-kpis">
                  <div
                    className="adm-kpi adm-kpi-click"
                    title="Clique para ver a explicação e o cálculo ao vivo"
                    onClick={() => setMetricModal({
                      title: 'Volume Total no Cartão',
                      value: `$${fmt(totalVolume)} USDT`,
                      summary: 'Soma de todas as compras aprovadas e em hold no período filtrado.',
                      formula: 'SUM(valor das compras aprovadas/hold no recorte)',
                      breakdown: [
                        { label: 'Volume no período', value: `$${fmt(totalVolume)} USDT`, tone: 'info' },
                        { label: 'Qtd. de transações', value: `${txCount}` },
                        { label: 'Receita estimada (1%)', value: `+$${fmt(totalVolume * 0.01)} USDT`, tone: 'pos' }
                      ],
                      rule: 'Reflete o TPV (Total Payment Volume) real transacionado nos cartões.'
                    })}
                  >
                    <span className="adm-kpi-label">Volume Total no Cartão</span>
                    <div className="adm-kpi-val">${fmt(totalVolume)} <span className="adm-kpi-unit">USDT</span></div>
                    <div className="adm-kpi-foot">{txCount} transações aprovadas/hold</div>
                  </div>
                  <div
                    className="adm-kpi adm-kpi-click"
                    title="Clique para ver a explicação e o cálculo ao vivo"
                    onClick={() => setMetricModal({
                      title: 'Consumo Médio / Compra',
                      value: `$${fmt(avgTicket)} USDT`,
                      summary: 'Ticket médio por transação no cartão, acompanhado da mediana para eliminar distorção de compras muito altas.',
                      formula: 'Volume Total ÷ Quantidade de Transações',
                      breakdown: [
                        { label: 'Volume Total', value: `$${fmt(totalVolume)} USDT` },
                        { label: '(÷) Transações', value: `${txCount}` },
                        { label: '(=) Ticket Médio', value: `$${fmt(avgTicket)} USDT`, tone: 'info' },
                        { label: 'Mediana', value: `$${fmt(medianTicket)} USDT` }
                      ],
                      rule: 'Quando a média é muito maior que a mediana, indica presença de compras de ticket alto.'
                    })}
                  >
                    <span className="adm-kpi-label">Consumo Médio / Compra</span>
                    <div className="adm-kpi-val">${fmt(avgTicket)} <span className="adm-kpi-unit">USDT</span></div>
                    <div className="adm-kpi-foot">Mediana: ${fmt(medianTicket)} USDT</div>
                  </div>
                  <div
                    className="adm-kpi adm-kpi-click"
                    title="Clique para ver a explicação e o cálculo ao vivo"
                    onClick={() => setMetricModal({
                      title: 'Consumo Médio / Cliente',
                      value: `$${fmt(avgPerUser)} USDT`,
                      summary: 'Quanto cada cliente ativo no cartão gastou em média no recorte selecionado.',
                      formula: 'Volume Total ÷ Clientes Ativos no Período',
                      breakdown: [
                        { label: 'Volume Total', value: `$${fmt(totalVolume)} USDT` },
                        { label: '(÷) Clientes Ativos', value: `${activeUsersCount}` },
                        { label: '(=) Média por Cliente', value: `$${fmt(avgPerUser)} USDT`, tone: 'pos' }
                      ],
                      rule: 'Ajuda a projetar necessidade de colateral na Base conforme a base de clientes cresce.'
                    })}
                  >
                    <span className="adm-kpi-label">Consumo Médio / Cliente</span>
                    <div className="adm-kpi-val">${fmt(avgPerUser)} <span className="adm-kpi-unit">USDT</span></div>
                    <div className="adm-kpi-foot">{activeUsersCount} cliente(s) ativo(s)</div>
                  </div>
                  <div
                    className="adm-kpi adm-kpi-click"
                    title="Clique para ver a explicação e o cálculo ao vivo"
                    onClick={() => setMetricModal({
                      title: 'Taxa de Aprovação Visa',
                      value: `${fmt(approvalRate, 1)}%`,
                      summary: 'Percentual de tentativas de compra aprovadas em relação ao total de tentativas (aprovadas + recusadas).',
                      formula: 'Aprovadas ÷ (Aprovadas + Recusadas) × 100',
                      breakdown: [
                        { label: 'Aprovadas / Hold', value: `${txCount}`, tone: 'pos' },
                        { label: 'Recusadas', value: `${filteredDeclined.length}`, tone: 'neg' },
                        { label: 'Taxa de Aprovação', value: `${fmt(approvalRate, 1)}%`, tone: approvalRate >= 85 ? 'pos' : 'warn' }
                      ],
                      rule: 'Saudável acima de 85%. Quedas bruscas geralmente indicam falta de colateral na Base ou limite baixo nos cartões.'
                    })}
                  >
                    <span className="adm-kpi-label">Taxa de Aprovação Visa</span>
                    <div className={`adm-kpi-val ${approvalRate >= 85 ? 't-pos' : 't-warn'}`}>{fmt(approvalRate, 1)}%</div>
                    <div className="adm-kpi-foot">{filteredDeclined.length} recusada(s) no recorte</div>
                  </div>
                </div>

                {/* Gráficos IA: Donut de Categorias + Evolução Diária */}
                <div className="adm-grid-2-even">
                  <div className="adm-card">
                    <div className="adm-card-head">
                      <div>
                        <h3 className="adm-card-title">Distribuição por Tipo de Consumo</h3>
                        <div className="adm-card-sub">Classificação automática por MCC e estabelecimento</div>
                      </div>
                    </div>
                    <div className="adm-card-body" style={{ display: 'flex', alignItems: 'center', gap: 22, flexWrap: 'wrap' }}>
                      <div style={{ position: 'relative', width: 156, height: 156, flexShrink: 0 }}>
                        <svg width="156" height="156" viewBox="0 0 156 156">
                          <circle cx="78" cy="78" r={donutRadius} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="18" />
                          {catBreakdown.map((cat) => {
                            const frac = totalVolume > 0 ? cat.sum / totalVolume : 0;
                            const len = frac * donutCircumference;
                            const dashArray = `${len} ${donutCircumference - len}`;
                            const dashOffset = -donutOffset;
                            donutOffset += len;
                            return (
                              <circle
                                key={cat.id}
                                cx="78"
                                cy="78"
                                r={donutRadius}
                                fill="none"
                                stroke={cat.color}
                                strokeWidth="18"
                                strokeDasharray={dashArray}
                                strokeDashoffset={dashOffset}
                                transform="rotate(-90 78 78)"
                                strokeLinecap="butt"
                              />
                            );
                          })}
                        </svg>
                        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                          <span style={{ fontSize: 11, opacity: 0.65 }}>Total</span>
                          <strong className="mono" style={{ fontSize: 15 }}>${fmt(totalVolume, 0)}</strong>
                        </div>
                      </div>

                      <div style={{ flex: 1, minWidth: 200, display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {catBreakdown.length === 0 ? (
                          <div className="adm-list-sub">Sem compras aprovadas neste recorte.</div>
                        ) : catBreakdown.map((cat) => {
                          const pct = totalVolume > 0 ? (cat.sum / totalVolume) * 100 : 0;
                          return (
                            <div key={cat.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: cat.color }} />
                                  {cat.label} <span style={{ opacity: 0.55 }}>({cat.count}x)</span>
                                </span>
                                <span className="mono"><strong>${fmt(cat.sum)}</strong> ({fmt(pct, 0)}%)</span>
                              </div>
                              <div className="adm-progress" style={{ height: 5 }}>
                                <div style={{ width: `${pct}%`, height: '100%', background: cat.color, borderRadius: 999 }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="adm-card">
                    <div className="adm-card-head">
                      <div>
                        <h3 className="adm-card-title">Pulso Diário de Consumo</h3>
                        <div className="adm-card-sub">Evolução do volume gasto por dia (USDT)</div>
                      </div>
                    </div>
                    <div className="adm-card-body">
                      {dailySeries.length === 0 ? (
                        <div className="adm-list-sub">Sem histórico diário neste filtro.</div>
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: 170, paddingTop: 18 }}>
                          {dailySeries.map(([day, val]) => {
                            const hPct = Math.max(8, (val / maxDayVal) * 100);
                            return (
                              <div key={day} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, height: '100%', justifyContent: 'flex-end' }}>
                                <span className="mono" style={{ fontSize: 10, opacity: 0.8 }}>${fmt(val, 0)}</span>
                                <div
                                  style={{
                                    width: '100%',
                                    maxWidth: 34,
                                    height: `${hPct}%`,
                                    borderRadius: '8px 8px 4px 4px',
                                    background: 'linear-gradient(180deg, #a855f7 0%, #38bdf8 100%)',
                                    boxShadow: '0 0 14px rgba(168,85,247,0.28)',
                                  }}
                                />
                                <span className="mono" style={{ fontSize: 10, opacity: 0.6 }}>{day}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Grupos / Clusters de Clientes */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                  {[
                    { key: 'all' as const, title: 'Todos os Grupos', sub: `${clientProfiles.length} clientes com compras`, sum: clientProfiles.reduce((s, p) => s + p.totalSpent, 0), accent: '#e2e8f0' },
                    { key: 'whales' as const, title: 'High-Ticket / Whales', sub: `${segmentCounts.whales.length} clientes (≥ $400 ou ticket ≥ $150)`, sum: segmentCounts.whales.reduce((s, p) => s + p.totalSpent, 0), accent: '#a855f7' },
                    { key: 'recurring' as const, title: 'Recorrentes (Dia a dia)', sub: `${segmentCounts.recurring.length} clientes (≥ 3 compras)`, sum: segmentCounts.recurring.reduce((s, p) => s + p.totalSpent, 0), accent: '#38bdf8' },
                    { key: 'explorers' as const, title: 'Exploradores / Início', sub: `${segmentCounts.explorers.length} clientes (1–2 compras)`, sum: segmentCounts.explorers.reduce((s, p) => s + p.totalSpent, 0), accent: '#10b981' },
                  ].map((grp) => {
                    const active = consumptionSegment === grp.key;
                    return (
                      <button
                        key={grp.key}
                        onClick={() => setConsumptionSegment(grp.key)}
                        className="adm-card"
                        style={{
                          textAlign: 'left',
                          padding: 16,
                          cursor: 'pointer',
                          borderColor: active ? grp.accent : undefined,
                          background: active ? 'rgba(255,255,255,0.04)' : undefined,
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: 13, color: active ? grp.accent : '#fff' }}>{grp.title}</div>
                        <div className="adm-list-sub" style={{ marginTop: 3 }}>{grp.sub}</div>
                        <div className="mono" style={{ fontWeight: 800, fontSize: 17, marginTop: 10 }}>${fmt(grp.sum)} <span style={{ fontSize: 11, opacity: 0.6 }}>USDT</span></div>
                      </button>
                    );
                  })}
                </div>

                {/* Tabela de Perfil Individual */}
                <div className="adm-card">
                  <div className="adm-card-head">
                    <div>
                      <h3 className="adm-card-title">Perfil de Consumo por Cliente</h3>
                      <div className="adm-card-sub">Clique em um cliente para filtrar os gráficos acima pelo consumo dele</div>
                    </div>
                  </div>
                  <div style={{ overflowX: 'auto' }}>
                    <table className="adm-table">
                      <thead>
                        <tr>
                          <th>Cliente</th>
                          <th>Grupo (Cluster)</th>
                          <th>Categoria Principal</th>
                          <th>Compras</th>
                          <th>Ticket Médio</th>
                          <th>Total Gasto</th>
                          <th>Última Compra</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleProfiles.length === 0 ? (
                          <tr>
                            <td colSpan={7} style={{ textAlign: 'center', padding: 24, opacity: 0.6 }}>Nenhum cliente com compras nesse grupo.</td>
                          </tr>
                        ) : visibleProfiles.map((p) => (
                          <tr
                            key={p.userId}
                            style={{ cursor: 'pointer', background: consumptionUserId === p.userId ? 'rgba(168,85,247,0.1)' : undefined }}
                            onClick={() => setConsumptionUserId(consumptionUserId === p.userId ? 'all' : p.userId)}
                          >
                            <td>
                              <div style={{ fontWeight: 600 }}>{p.userName}</div>
                              <div className="adm-list-sub">{p.userHandle}</div>
                            </td>
                            <td>
                              <span className={`adm-pill ${p.segment === 'whales' ? 'brand' : p.segment === 'recurring' ? 'info' : 'pos'}`}>
                                {p.segment === 'whales' ? 'High-Ticket' : p.segment === 'recurring' ? 'Recorrente' : 'Explorador'}
                              </span>
                            </td>
                            <td>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                                <span style={{ width: 8, height: 8, borderRadius: '50%', background: p.topCategory.color }} />
                                {p.topCategory.label}
                              </span>
                            </td>
                            <td className="mono">{p.txCount}</td>
                            <td className="mono">${fmt(p.avgTicket)}</td>
                            <td className="mono" style={{ fontWeight: 700 }}>${fmt(p.totalSpent)}</td>
                            <td>
                              <div style={{ fontSize: 12 }}>{p.lastMerchant}</div>
                              <div className="adm-list-sub">{new Date(p.lastTs).toLocaleDateString('pt-BR')}</div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

              </>
            );
          })()}

          {/* ====================== SETTINGS ====================== */}
          {activeTab === 'settings' && (
            <>
              {(false as boolean) && (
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

              <div className="adm-card">
                <div className="adm-card-head" style={{ alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <h3 className="adm-card-title"><Coins size={16} className="t-brand" /> Taxas da Plataforma</h3>
                    <div className="adm-card-sub">
                      Ajuste percentuais, mínimos em USDT, ative/desative ou adicione novas taxas sem precisar de deploy.
                      {platformSettings.updatedAt ? ` · Última atualização: ${fmtDateTime(platformSettings.updatedAt)}` : ''}
                    </div>
                  </div>
                  <button
                    className="adm-btn adm-btn-primary"
                    disabled={savingSettings}
                    onClick={async () => {
                      const okBio = await requireTouchId('salvar alterações de regras e taxas');
                      if (!okBio) return;
                      setSavingSettings(true);
                      try {
                        const res = await fetch('/api/rain-gateway?action=update-platform-settings', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ settings: platformSettings })
                        });
                        const d = await res.json().catch(() => ({}));
                        if (!res.ok) throw new Error(d.error || `HTTP ${res.status}`);
                        if (d.settings) setPlatformSettings(d.settings);
                        addToast('success', 'Regras e taxas salvas com sucesso!');
                      } catch (err: any) {
                        addToast('error', `Erro ao salvar configurações: ${err.message}`);
                      } finally {
                        setSavingSettings(false);
                      }
                    }}
                  >
                    <Check size={14} /> {savingSettings ? 'Salvando...' : 'Salvar todas as alterações'}
                  </button>
                </div>

                <div className="adm-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="adm-grid-3">
                    {/* Taxa 1: Compra no Cartão */}
                    <div className="adm-detail-section" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontWeight: 700, fontSize: 13 }}>Compra no Cartão Visa</span>
                        <button
                          className={`adm-switch ${platformSettings.fees.cardPurchase.enabled ? 'on' : ''}`}
                          onClick={() => setPlatformSettings((prev: any) => ({
                            ...prev,
                            fees: { ...prev.fees, cardPurchase: { ...prev.fees.cardPurchase, enabled: !prev.fees.cardPurchase.enabled } }
                          }))}
                        />
                      </div>
                      <div>
                        <label className="adm-label">Taxa percentual (%)</label>
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          max="10"
                          className="adm-input mono"
                          value={platformSettings.fees.cardPurchase.value}
                          onChange={(e) => setPlatformSettings((prev: any) => ({
                            ...prev,
                            fees: { ...prev.fees, cardPurchase: { ...prev.fees.cardPurchase, value: Number(e.target.value) } }
                          }))}
                        />
                      </div>
                      <div className="adm-help">Cobra {platformSettings.fees.cardPurchase.value}% sobre cada compra aprovada no cartão.</div>
                    </div>

                    {/* Taxa 2: Saque On-Chain */}
                    <div className="adm-detail-section" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontWeight: 700, fontSize: 13 }}>Saque On-Chain</span>
                        <button
                          className={`adm-switch ${platformSettings.fees.withdrawal.enabled ? 'on' : ''}`}
                          onClick={() => setPlatformSettings((prev: any) => ({
                            ...prev,
                            fees: { ...prev.fees, withdrawal: { ...prev.fees.withdrawal, enabled: !prev.fees.withdrawal.enabled } }
                          }))}
                        />
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <div>
                          <label className="adm-label">Percentual (%)</label>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="10"
                            className="adm-input mono"
                            value={platformSettings.fees.withdrawal.value}
                            onChange={(e) => setPlatformSettings((prev: any) => ({
                              ...prev,
                              fees: { ...prev.fees, withdrawal: { ...prev.fees.withdrawal, value: Number(e.target.value) } }
                            }))}
                          />
                        </div>
                        <div>
                          <label className="adm-label">Mínimo (USDT)</label>
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            max="50"
                            className="adm-input mono"
                            value={platformSettings.fees.withdrawal.minUsd}
                            onChange={(e) => setPlatformSettings((prev: any) => ({
                              ...prev,
                              fees: { ...prev.fees, withdrawal: { ...prev.fees.withdrawal, minUsd: Number(e.target.value) } }
                            }))}
                          />
                        </div>
                      </div>
                      <div className="adm-help">Cobra o maior entre {platformSettings.fees.withdrawal.value}% ou ${fmt(platformSettings.fees.withdrawal.minUsd)} USDT.</div>
                    </div>

                    {/* Taxa 3: Emissão de Cartão */}
                    <div className="adm-detail-section" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontWeight: 700, fontSize: 13 }}>Emissão de Cartão</span>
                        <button
                          className={`adm-switch ${platformSettings.fees.cardIssuance.enabled ? 'on' : ''}`}
                          onClick={() => setPlatformSettings((prev: any) => ({
                            ...prev,
                            fees: { ...prev.fees, cardIssuance: { ...prev.fees.cardIssuance, enabled: !prev.fees.cardIssuance.enabled } }
                          }))}
                        />
                      </div>
                      <div>
                        <label className="adm-label">Valor fixo (USDT)</label>
                        <input
                          type="number"
                          step="1"
                          min="0"
                          max="200"
                          className="adm-input mono"
                          value={platformSettings.fees.cardIssuance.value}
                          onChange={(e) => setPlatformSettings((prev: any) => ({
                            ...prev,
                            fees: { ...prev.fees, cardIssuance: { ...prev.fees.cardIssuance, value: Number(e.target.value) } }
                          }))}
                        />
                      </div>
                      <div className="adm-help">Cobrança única na emissão (ex.: cartão físico).</div>
                    </div>
                  </div>

                  {/* Taxas Personalizadas (Adicionar / Remover) */}
                  <div className="adm-detail-section" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div className="adm-detail-title">Taxas Personalizadas ({(platformSettings.fees.custom || []).length})</div>
                    {(platformSettings.fees.custom || []).length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {platformSettings.fees.custom.map((cf: any) => (
                          <div key={cf.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 12px', borderRadius: 10, background: 'rgba(255,255,255,.03)' }}>
                            <div>
                              <div style={{ fontWeight: 600, fontSize: 13 }}>{cf.name}</div>
                              <div className="t-muted" style={{ fontSize: 11.5 }}>
                                {cf.scope} · {cf.type === 'percent' ? `${cf.value}%` : `$${fmt(cf.value)} USDT fixo`}
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <button
                                className={`adm-switch ${cf.enabled ? 'on' : ''}`}
                                onClick={() => setPlatformSettings((prev: any) => ({
                                  ...prev,
                                  fees: {
                                    ...prev.fees,
                                    custom: prev.fees.custom.map((item: any) => item.id === cf.id ? { ...item, enabled: !item.enabled } : item)
                                  }
                                }))}
                              />
                              <button
                                className="adm-btn adm-btn-sm adm-btn-danger"
                                title="Remover taxa"
                                onClick={() => setPlatformSettings((prev: any) => ({
                                  ...prev,
                                  fees: { ...prev.fees, custom: prev.fees.custom.filter((item: any) => item.id !== cf.id) }
                                }))}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr 1fr 0.9fr auto', gap: 8, alignItems: 'end' }}>
                      <div>
                        <label className="adm-label">Nome da nova taxa</label>
                        <input className="adm-input" placeholder="Ex.: Taxa Cartão Físico" value={newFeeName} onChange={(e) => setNewFeeName(e.target.value)} />
                      </div>
                      <div>
                        <label className="adm-label">Escopo</label>
                        <select className="adm-input" value={newFeeScope} onChange={(e) => setNewFeeScope(e.target.value)}>
                          <option value="Cartão">Cartão</option>
                          <option value="Saque">Saque</option>
                          <option value="Depósito">Depósito</option>
                          <option value="Conta">Conta</option>
                        </select>
                      </div>
                      <div>
                        <label className="adm-label">Tipo</label>
                        <select className="adm-input" value={newFeeType} onChange={(e) => setNewFeeType(e.target.value as 'percent' | 'fixed')}>
                          <option value="percent">Percentual (%)</option>
                          <option value="fixed">Fixo (USDT)</option>
                        </select>
                      </div>
                      <div>
                        <label className="adm-label">Valor</label>
                        <input type="number" step="0.1" min="0" className="adm-input mono" placeholder="0.0" value={newFeeValue} onChange={(e) => setNewFeeValue(e.target.value)} />
                      </div>
                      <button
                        className="adm-btn adm-btn-primary"
                        disabled={!newFeeName.trim() || !newFeeValue}
                        onClick={() => {
                          const val = Number(newFeeValue);
                          if (!newFeeName.trim() || !Number.isFinite(val) || val < 0) return;
                          setPlatformSettings((prev: any) => ({
                            ...prev,
                            fees: {
                              ...prev.fees,
                              custom: [
                                ...(prev.fees.custom || []),
                                { id: `fee_${Date.now()}`, name: newFeeName.trim(), scope: newFeeScope, type: newFeeType, value: val, enabled: true }
                              ]
                            }
                          }));
                          setNewFeeName('');
                          setNewFeeValue('');
                        }}
                      >
                        <Plus size={14} /> Adicionar
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="adm-grid-2-even">
                {/* Regras de Tesouraria & Piloto Automático */}
                <div className="adm-card">
                  <div className="adm-card-head" style={{ alignItems: 'center' }}>
                    <div>
                      <h3 className="adm-card-title"><Sparkles size={16} className="t-pos" /> Regras de Tesouraria & Autopilot</h3>
                      <div className="adm-card-sub">Parâmetros do Piloto Automático 24/7 e reserva de liquidez.</div>
                    </div>
                    <button
                      className={`adm-switch ${platformSettings.treasury.autopilotEnabled ? 'on' : ''}`}
                      onClick={() => setPlatformSettings((prev: any) => ({
                        ...prev,
                        treasury: { ...prev.treasury, autopilotEnabled: !prev.treasury.autopilotEnabled }
                      }))}
                    />
                  </div>
                  <div className="adm-card-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div>
                      <label className="adm-label">Reserva mínima informativa (%)</label>
                      <input type="number" min="10" max="100" className="adm-input mono" value={platformSettings.treasury.minWithdrawalReservePct}
                        onChange={(e) => setPlatformSettings((prev: any) => ({ ...prev, treasury: { ...prev.treasury, minWithdrawalReservePct: Number(e.target.value) } }))} />
                    </div>
                    <div>
                      <label className="adm-label">Piso de autorização / reserva ideal</label>
                      <div>{policy.authorizedWithdrawalReservePct}% / {policy.idealWithdrawalReservePct}% (travas protegidas)</div>
                    </div>
                    <div>
                      <label className="adm-label">Meta mínima de spending power Rain ($)</label>
                      <input type="number" min="50" className="adm-input mono" value={platformSettings.treasury.baseRefillTriggerUsd}
                        onChange={(e) => setPlatformSettings((prev: any) => ({ ...prev, treasury: { ...prev.treasury, baseRefillTriggerUsd: Number(e.target.value) } }))} />
                    </div>
                    <div>
                      <label className="adm-label">Valor Recarga Base ($)</label>
                      <input type="number" min="50" className="adm-input mono" value={platformSettings.treasury.baseRefillAmountUsd}
                        onChange={(e) => setPlatformSettings((prev: any) => ({ ...prev, treasury: { ...prev.treasury, baseRefillAmountUsd: Number(e.target.value) } }))} />
                    </div>
                    <div>
                      <label className="adm-label">Teto Diário Base ($)</label>
                      <input type="number" min="100" className="adm-input mono" value={platformSettings.treasury.baseRefillDailyCapUsd}
                        onChange={(e) => setPlatformSettings((prev: any) => ({ ...prev, treasury: { ...prev.treasury, baseRefillDailyCapUsd: Number(e.target.value) } }))} />
                    </div>
                    <div>
                      <label className="adm-label">Gatilho Gás SOL</label>
                      <input type="number" step="0.01" min="0.01" className="adm-input mono" value={platformSettings.treasury.solGasTrigger}
                        onChange={(e) => setPlatformSettings((prev: any) => ({ ...prev, treasury: { ...prev.treasury, solGasTrigger: Number(e.target.value) } }))} />
                    </div>
                    <div>
                      <label className="adm-label">Gatilho Gás TRX</label>
                      <input type="number" min="15" className="adm-input mono" value={platformSettings.treasury.trxGasTrigger}
                        onChange={(e) => setPlatformSettings((prev: any) => ({ ...prev, treasury: { ...prev.treasury, trxGasTrigger: Number(e.target.value) } }))} />
                    </div>
                  </div>
                </div>

                {/* Limites de Cartão & Saques */}
                <div className="adm-card">
                  <div className="adm-card-head">
                    <div>
                      <h3 className="adm-card-title"><ShieldCheck size={16} className="t-info" /> Limites de Cartão & Saques</h3>
                      <div className="adm-card-sub">Limites operacionais padrão para novos cartões e saques on-chain.</div>
                    </div>
                  </div>
                  <div className="adm-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div>
                      <label className="adm-label">Limite inicial de novos cartões Visa (USD / 30 dias)</label>
                      <input type="number" min="100" className="adm-input mono" value={platformSettings.limits.defaultCardLimitUsd}
                        onChange={(e) => setPlatformSettings((prev: any) => ({ ...prev, limits: { ...prev.limits, defaultCardLimitUsd: Number(e.target.value) } }))} />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                      <div>
                        <label className="adm-label">Saque mínimo (USDT)</label>
                        <input type="number" min="1" className="adm-input mono" value={platformSettings.limits.minWithdrawalUsd}
                          onChange={(e) => setPlatformSettings((prev: any) => ({ ...prev, limits: { ...prev.limits, minWithdrawalUsd: Number(e.target.value) } }))} />
                      </div>
                      <div>
                        <label className="adm-label">Saque máximo (USDT)</label>
                        <input type="number" min="10" className="adm-input mono" value={platformSettings.limits.maxWithdrawalUsd}
                          onChange={(e) => setPlatformSettings((prev: any) => ({ ...prev, limits: { ...prev.limits, maxWithdrawalUsd: Number(e.target.value) } }))} />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="adm-card">
                <div className="adm-card-head">
                  <div>
                    <h3 className="adm-card-title">Backup Offline dos Cofres (Chaves Privadas)</h3>
                    <div className="adm-card-sub">Exibe as chaves privadas dos cofres Solana e TRON exclusivamente para administradores autenticados salvarem offline.</div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {backupKeys ? (
                      <button className="adm-btn adm-btn-ghost" onClick={() => setBackupKeys(null)}>
                        <EyeOff size={14} /> Ocultar chaves
                      </button>
                    ) : (
                      <button
                        className="adm-btn adm-btn-primary"
                        disabled={loadingBackupKeys}
                        onClick={async () => {
                          setLoadingBackupKeys(true);
                          try {
                            const okBio = await requireTouchId('revelar chaves privadas de backup');
                            if (!okBio) return;
                            const res = await fetch('/api/rain-gateway?action=get-treasury-backup-keys');
                            const data = await res.json();
                            if (!res.ok) throw new Error(data.error || 'Falha ao carregar chaves');
                            setBackupKeys(data);
                          } catch (err: any) {
                            alert(err?.message || 'Erro ao buscar chaves.');
                          } finally {
                            setLoadingBackupKeys(false);
                          }
                        }}
                      >
                        <Eye size={14} /> {loadingBackupKeys ? 'Carregando...' : 'Revelar chaves para backup'}
                      </button>
                    )}
                  </div>
                </div>
                {backupKeys && (
                  <div className="adm-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div className="adm-callout warn">
                      <TriangleAlert size={15} />
                      <div>Salve em local offline (papel/cofre/gerenciador criptografado). Nunca compartilhe essas chaves.</div>
                    </div>
                    <div className="adm-grid-2-even" style={{ rowGap: 14 }}>
                      <div>
                        <label className="adm-label">Cofre 1 — Endereço TRON (TRC-20)</label>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <input className="adm-input mono" readOnly value={backupKeys.tron.address} />
                          <button className="adm-btn adm-btn-ghost" onClick={() => { navigator.clipboard.writeText(backupKeys.tron.address); setCopied('tron_addr'); setTimeout(() => setCopied(null), 2000); }}>
                            {copied === 'tron_addr' ? <Check size={14} /> : <Copy size={14} />}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="adm-label">Cofre 1 — Chave Privada TRON (Hex / TronLink)</label>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <input className="adm-input mono" readOnly value={backupKeys.tron.privateKeyHex} />
                          <button className="adm-btn adm-btn-ghost" onClick={() => { navigator.clipboard.writeText(backupKeys.tron.privateKeyHex); setCopied('tron_pk'); setTimeout(() => setCopied(null), 2000); }}>
                            {copied === 'tron_pk' ? <Check size={14} /> : <Copy size={14} />}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="adm-label">Cofre 2 — Endereço Solana (SPL)</label>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <input className="adm-input mono" readOnly value={backupKeys.solana.address} />
                          <button className="adm-btn adm-btn-ghost" onClick={() => { navigator.clipboard.writeText(backupKeys.solana.address); setCopied('sol_addr'); setTimeout(() => setCopied(null), 2000); }}>
                            {copied === 'sol_addr' ? <Check size={14} /> : <Copy size={14} />}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="adm-label">Cofre 2 — Chave Privada Solana (Base58 / Phantom)</label>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <input className="adm-input mono" readOnly value={backupKeys.solana.privateKeyBase58 || 'Não configurada no servidor'} />
                          {backupKeys.solana.privateKeyBase58 && (
                            <button className="adm-btn adm-btn-ghost" onClick={() => { navigator.clipboard.writeText(backupKeys.solana.privateKeyBase58!); setCopied('sol_b58'); setTimeout(() => setCopied(null), 2000); }}>
                              {copied === 'sol_b58' ? <Check size={14} /> : <Copy size={14} />}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    {backupKeys.solana.privateKeyArray && (
                      <div>
                        <label className="adm-label">Cofre 2 — Chave Privada Solana (Array JSON / Solana CLI)</label>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <input className="adm-input mono" readOnly value={backupKeys.solana.privateKeyArray} />
                          <button className="adm-btn adm-btn-ghost" onClick={() => { navigator.clipboard.writeText(backupKeys.solana.privateKeyArray!); setCopied('sol_arr'); setTimeout(() => setCopied(null), 2000); }}>
                            {copied === 'sol_arr' ? <Check size={14} /> : <Copy size={14} />}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Histórico de Resgate das Chaves de Backup */}
              {(() => {
                const backupLogs = entries.filter((je: any) =>
                  String(je.description || '').startsWith('[BACKUP_KEY_ACCESS]')
                );
                return (
                  <div className="adm-card">
                    <div className="adm-card-head">
                      <div>
                        <h3 className="adm-card-title"><KeyRound size={16} className="t-neg" /> Histórico de Resgate das Chaves de Backup</h3>
                        <div className="adm-card-sub">Registro imutável de quem revelou as chaves privadas dos cofres + alerta automático no Telegram.</div>
                      </div>
                      <span className="adm-pill bg-muted t-muted">{backupLogs.length} acesso(s)</span>
                    </div>
                    <div className="adm-table-wrap">
                      <table className="adm-table">
                        <thead>
                          <tr>
                            <th>Data / Hora</th>
                            <th>Evento / Admin / IP</th>
                            <th>Referência</th>
                          </tr>
                        </thead>
                        <tbody>
                          {backupLogs.length === 0 ? (
                            <tr>
                              <td colSpan={3} style={{ textAlign: 'center', padding: 28, color: 'var(--adm-muted)' }}>
                                Nenhum resgate de chave privada registrado até o momento.
                              </td>
                            </tr>
                          ) : (
                            backupLogs.map((log: any) => (
                              <tr key={log.id}>
                                <td className="t-muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{fmtDateTime(log.timestamp)}</td>
                                <td style={{ fontWeight: 500, fontSize: 13 }}>{String(log.description || '').replace(/^\[BACKUP_KEY_ACCESS\]\s*/i, '')}</td>
                                <td className="adm-mono t-muted" style={{ fontSize: 11.5 }}>{shortAddr(log.externalTxId || log.id, 12, 6)}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}
            </>
          )}
        </div>
        )}
      </main>

      {/* ============================ MODAL: REBALANCE SOLANA -> BASE ============================ */}
      {rebalanceModalOpen && (
        <div className="adm-overlay" onClick={() => { if (!rebalanceExecuting) setRebalanceModalOpen(false); }}>
          <div className="adm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="adm-modal-head">
              <div>
                <h3 className="adm-card-title" style={{ fontSize: 16 }}>Rebalancear Colateral: Solana USDT → Base USDC</h3>
                <div className="adm-card-sub">Swap cross-chain automático via deBridge DLN direto para a Rain/Visa</div>
              </div>
              <button className="adm-btn adm-icon-btn adm-btn-ghost" onClick={() => { if (!rebalanceExecuting) setRebalanceModalOpen(false); }}><X size={16} /></button>
            </div>
            <div className="adm-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="adm-callout info">
                <Info size={15} />
                <div>
                  Envia <strong>USDT da Tesouraria Solana</strong> e deposita <strong>USDC nativo na Base</strong> diretamente no contrato de colateral:
                  <div className="mono" style={{ fontSize: 11, marginTop: 4 }}>{baseCollateral.address || '0xCa820854233E7afb001F7e7aFE5145a3104C7dae'}</div>
                </div>
              </div>

              <div>
                <label className="adm-label">Valor em USDT (Solana) — mínimo $5</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="adm-input mono"
                    type="number"
                    min={5}
                    max={5000}
                    step="1"
                    value={rebalanceAmount}
                    onChange={(e) => { setRebalanceAmount(e.target.value); setRebalanceQuote(null); }}
                    disabled={rebalanceExecuting}
                  />
                  <button
                    className="adm-btn adm-btn-ghost"
                    onClick={fetchRebalanceQuote}
                    disabled={rebalanceLoading || rebalanceExecuting}
                  >
                    {rebalanceLoading ? 'Cotando...' : 'Simular Cotação'}
                  </button>
                </div>
                <div className="adm-list-sub" style={{ marginTop: 4 }}>
                  Saldo Solana disponível: <strong>${fmt(adminBalances.usdt)} USDT</strong> · <strong>{fmt(adminBalances.sol, 4)} SOL</strong>
                </div>
              </div>

              {rebalanceQuote?.liquidity && <div className="adm-callout info"><div>
                Cobertura atual → após: {fmt(rebalanceQuote.liquidity.analysis.coverageCurrentPct ?? 0, 4)}% → {fmt(rebalanceQuote.liquidity.analysis.coverageAfterPct ?? 0, 4)}%.
                <br/>Piso: {rebalanceQuote.liquidity.policy.authorizedWithdrawalReservePct}% · ideal: {rebalanceQuote.liquidity.policy.idealWithdrawalReservePct}%.
                <br/>{rebalanceQuote.liquidity.analysis.errors.join(' ')}
              </div></div>}
              {rebalanceError && (
                <div className="adm-callout neg">
                  <TriangleAlert size={15} />
                  <div>{rebalanceError}</div>
                </div>
              )}

              {rebalanceQuote && !rebalanceResult && (
                <div className="adm-card" style={{ padding: 14, background: 'rgba(16,185,129,0.06)', borderColor: 'rgba(16,185,129,0.25)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                    <span>Você envia (Solana):</span>
                    <strong className="mono">{fmt(rebalanceQuote.amountInUsdt)} USDT</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                    <span>Rain recebe na Base (estimado):</span>
                    <strong className="mono t-pos">{fmt(rebalanceQuote.estimatedOutUsdc, 4)} USDC</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, opacity: 0.8 }}>
                    <span>Taxa fixa deBridge (SOL):</span>
                    <span className="mono">{fmt(rebalanceQuote.fixFeeSol, 5)} SOL</span>
                  </div>
                </div>
              )}

              {rebalanceResult && (
                <div className="adm-callout pos" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}>
                  <div style={{ fontWeight: 700 }}>Envio confirmado na Solana. Aguarde e acompanhe o crédito efetivo na Base.</div>
                  <div style={{ fontSize: 12 }}>
                    Enviado: <strong>{fmt(rebalanceResult.amountInUsdt)} USDT</strong> → Estimado: <strong>{fmt(rebalanceResult.estimatedOutUsdc, 4)} USDC</strong>
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <a href={rebalanceResult.explorerSolana} target="_blank" rel="noreferrer" className="adm-btn adm-btn-sm">
                      Ver no Solscan <ExternalLink size={12} />
                    </a>
                    {rebalanceResult.explorerDebridge && (
                      <a href={rebalanceResult.explorerDebridge} target="_blank" rel="noreferrer" className="adm-btn adm-btn-sm">
                        Acompanhar na deBridge <ExternalLink size={12} />
                      </a>
                    )}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                <button className="adm-btn adm-btn-ghost" onClick={() => setRebalanceModalOpen(false)} disabled={rebalanceExecuting}>
                  Fechar
                </button>
                {!rebalanceResult && (
                  <button
                    className="adm-btn adm-btn-primary"
                    disabled={rebalanceExecuting || rebalanceLoading || !Number.isFinite(Number(rebalanceAmount)) || Number(rebalanceAmount) < 5}
                    onClick={executeRebalanceSwap}
                  >
                    {rebalanceExecuting ? 'Assinando e enviando...' : 'Executar Swap Solana → Base'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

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

      {/* ============================ MODAL: CLIENT DETAILS ============================ */}
      {detailModalUser && (() => {
        const kd = detailModalUser.kyc_data || {};
        const identity = getUserIdentity(detailModalUser);
        const bal = detailModalUser.balance || { due: 0, card_pending: 0, card_posted: 0, fees: 0, available: 0 };
        const userEntries = entries.filter((je) =>
          (je.entries || []).some((l: any) =>
            l.accountId === `user_${detailModalUser.id}` ||
            (detailModalUser.rain_user_id && l.accountId === `user_${detailModalUser.rain_user_id}`)
          )
        );
        const knownKycKeys = new Set([
          'fullName', 'name', 'firstName', 'lastName', 'username',
          'email', 'real_email', 'telegram_id', 'telegram_username',
          'solana_deposit_address', 'tron_deposit_address',
          'passkey', 'current_challenge'
        ]);
        const extraKycFields = Object.entries(kd).filter(([k, v]) => !knownKycKeys.has(k) && v !== null && v !== undefined && v !== '');

        return (
          <div className="adm-overlay" onClick={() => setDetailModalUser(null)}>
            <div className="adm-modal adm-modal-lg" onClick={(e) => e.stopPropagation()}>
              <div className="adm-modal-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <div className="adm-avatar" style={{ width: 42, height: 42, fontSize: 16 }}>
                    {(identity.handle.replace(/^@/, '') || identity.fullName || identity.email || 'U').charAt(0).toUpperCase()}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <h3 className="adm-card-title" style={{ fontSize: 16 }}>
                        {identity.fullName || identity.email || 'Cliente'}
                      </h3>
                      {identity.handle && (
                        <span style={{ fontWeight: 800, color: 'var(--brand-2)', fontFamily: 'var(--font-mono)', fontSize: 13 }}>
                          {identity.handle}
                        </span>
                      )}
                      <KycPill status={detailModalUser.kyc_status} kycData={detailModalUser.kyc_data} />
                      {detailModalUser.rain_user_id ? (
                        <span className="adm-pill bg-info t-info"><CreditCard size={11} /> Cartão ativo</span>
                      ) : (
                        <span className="adm-pill bg-muted t-muted">Sem cartão</span>
                      )}
                    </div>
                    <div className="adm-card-sub" style={{ marginTop: 4 }}>
                      {identity.email || detailModalUser.email || 'Sem e-mail'} · Cadastrado em {fmtDateTime(detailModalUser.created_at)}
                    </div>
                  </div>
                </div>
                <button className="adm-btn adm-icon-btn adm-btn-ghost" onClick={() => setDetailModalUser(null)} aria-label="Fechar"><X size={16} /></button>
              </div>

              <div className="adm-modal-body">
                {/* 1. Saldos no Ledger */}
                <div className="adm-detail-grid">
                  <div className="adm-detail-box">
                    <div className="adm-kpi-label">Disponível</div>
                    <div className={`adm-mono ${bal.available < 0 ? 't-neg' : 't-pos'}`} style={{ fontSize: 17, fontWeight: 800, marginTop: 4 }}>
                      {fmt(bal.available)} <span className="t-muted" style={{ fontSize: 11 }}>USDT</span>
                    </div>
                  </div>
                  <div className="adm-detail-box">
                    <div className="adm-kpi-label">Retido (Hold)</div>
                    <div className="adm-mono t-warn" style={{ fontSize: 17, fontWeight: 800, marginTop: 4 }}>
                      {fmt(bal.card_pending)} <span className="t-muted" style={{ fontSize: 11 }}>USDT</span>
                    </div>
                  </div>
                  <div className="adm-detail-box">
                    <div className="adm-kpi-label">Gasto Liquidado</div>
                    <div className="adm-mono" style={{ fontSize: 17, fontWeight: 800, marginTop: 4 }}>
                      {fmt(bal.card_posted)} <span className="t-muted" style={{ fontSize: 11 }}>USDT</span>
                    </div>
                  </div>
                  <div className="adm-detail-box">
                    <div className="adm-kpi-label">Taxas Pagas</div>
                    <div className="adm-mono t-muted" style={{ fontSize: 17, fontWeight: 800, marginTop: 4 }}>
                      {fmt(bal.fees)} <span className="t-muted" style={{ fontSize: 11 }}>USDT</span>
                    </div>
                  </div>
                </div>

                {/* 2. Identificação & Cadastro */}
                <div className="adm-detail-section">
                  <div className="adm-detail-title"><Users size={13} className="t-brand" /> Dados Cadastrais & Identificação</div>
                  <div className="adm-kv"><span>Nome completo</span><strong>{identity.fullName || '—'}</strong></div>
                  {(kd.firstName || kd.lastName) && (
                    <div className="adm-kv"><span>Nome / Sobrenome</span><span>{[kd.firstName, kd.lastName].filter(Boolean).join(' ') || '—'}</span></div>
                  )}
                  <div className="adm-kv"><span>Arroba (@)</span><strong className="adm-mono t-brand">{identity.handle || '—'}</strong></div>
                  <div className="adm-kv"><span>E-mail da conta</span><span className="adm-mono" style={{ fontSize: 12 }}>{detailModalUser.email || '—'}</span></div>
                  {kd.real_email && kd.real_email !== detailModalUser.email && (
                    <div className="adm-kv"><span>E-mail real informado</span><span className="adm-mono" style={{ fontSize: 12 }}>{kd.real_email}</span></div>
                  )}
                  <div className="adm-kv">
                    <span>Privy DID (ID interno)</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span className="adm-mono" style={{ fontSize: 11.5 }}>{detailModalUser.id}</span>
                      <CopyBtn k={`detail-id-${detailModalUser.id}`} value={detailModalUser.id} />
                    </span>
                  </div>
                  <div className="adm-kv">
                    <span>Rain User ID (Emissor Visa)</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span className="adm-mono" style={{ fontSize: 11.5 }}>{detailModalUser.rain_user_id || 'Não vinculado'}</span>
                      {detailModalUser.rain_user_id && <CopyBtn k={`detail-rain-${detailModalUser.rain_user_id}`} value={detailModalUser.rain_user_id} />}
                    </span>
                  </div>
                  <div className="adm-kv"><span>Volume total creditado (Due)</span><span className="adm-mono">{fmt(bal.due)} USDT</span></div>
                </div>

                {/* 2.5. Controle de Cartões Adicionais (0..3 além do principal) */}
                {(() => {
                  const curMaxAdditional = Math.min(3, Math.max(0, Number(kd.max_additional_cards ?? 1)));
                  return (
                    <div className="adm-detail-section">
                      <div className="adm-detail-title" style={{ justifyContent: 'space-between', width: '100%' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <CreditCard size={13} className="t-brand" /> Cartões Adicionais Permitidos (além do principal)
                        </span>
                        <span className="adm-mono" style={{ fontSize: 11, color: '#8C929C' }}>Máx. 3 adicionais</span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginTop: 8 }}>
                        {[0, 1, 2, 3].map((val) => {
                          const isSelected = curMaxAdditional === val;
                          return (
                            <button
                              key={val}
                              type="button"
                              onClick={async () => {
                                try {
                                  const r = await fetch('/api/rain-gateway', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                      action: 'admin-set-max-additional-cards',
                                      userId: detailModalUser.id,
                                      maxAdditionalCards: val,
                                    }),
                                  });
                                  const d = await r.json().catch(() => ({}));
                                  if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
                                  const nextKyc = { ...(detailModalUser.kyc_data || {}), max_additional_cards: val };
                                  setDetailModalUser((prev: any) => prev ? { ...prev, kyc_data: nextKyc } : prev);
                                  setUsers((prev: any[]) => prev.map((row: any) => row.id === detailModalUser.id ? { ...row, kyc_data: nextKyc } : row));
                                  addToast('success', `Cartões adicionais ajustados para ${val} para ${identity.handle || identity.email || detailModalUser.id}`);
                                } catch (err: any) {
                                  addToast('error', err?.message || 'Erro ao ajustar cartões adicionais.');
                                }
                              }}
                              className={`adm-btn ${isSelected ? 'adm-btn-primary' : ''}`}
                              style={{ justifyContent: 'center', padding: '8px 6px', fontSize: 12, fontWeight: 700 }}
                            >
                              {val === 0 ? '0 (Bloq.)' : val === 3 ? '3 (Máx.)' : `${val} adicional`}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {/* 3. Telegram & Segurança */}
                <div className="adm-grid-2-even" style={{ gap: 12 }}>
                  <div className="adm-detail-section">
                    <div className="adm-detail-title"><Activity size={13} className="t-info" /> Telegram</div>
                    <div className="adm-kv">
                      <span>Usuário Telegram</span>
                      <strong className="adm-mono">{kd.telegram_username ? `@${String(kd.telegram_username).replace(/^@+/, '')}` : '—'}</strong>
                    </div>
                    <div className="adm-kv">
                      <span>Telegram ID</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <span className="adm-mono" style={{ fontSize: 12 }}>{kd.telegram_id ? String(kd.telegram_id) : 'Não vinculado'}</span>
                        {kd.telegram_id && <CopyBtn k={`detail-tg-${detailModalUser.id}`} value={String(kd.telegram_id)} />}
                      </span>
                    </div>
                  </div>

                  <div className="adm-detail-section">
                    <div className="adm-detail-title"><ShieldCheck size={13} className="t-pos" /> Segurança (Passkey)</div>
                    <div className="adm-kv">
                      <span>Biometria / WebAuthn</span>
                      <span className={`adm-pill ${kd.passkey ? 'bg-pos t-pos' : 'bg-muted t-muted'}`}>
                        {kd.passkey ? 'Configurada' : 'Não configurada'}
                      </span>
                    </div>
                    {kd.passkey?.credentialID && (
                      <div className="adm-kv">
                        <span>Credential ID</span>
                        <span className="adm-mono t-muted" style={{ fontSize: 11 }}>{shortAddr(kd.passkey.credentialID, 10, 6)}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* 4. Carteiras de Depósito (Blockchain) */}
                <div className="adm-detail-section">
                  <div className="adm-detail-title"><Wallet size={13} className="t-brand" /> Carteiras de Depósito On-Chain</div>
                  <div className="adm-kv">
                    <span>Solana (SPL)</span>
                    {kd.solana_deposit_address ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <span className="adm-mono" style={{ fontSize: 11.5 }}>{shortAddr(kd.solana_deposit_address, 12, 8)}</span>
                        <CopyBtn k={`detail-sol-${detailModalUser.id}`} value={kd.solana_deposit_address} />
                        <a className="adm-btn adm-btn-sm adm-icon-btn adm-btn-ghost" href={`https://solscan.io/account/${kd.solana_deposit_address}`} target="_blank" rel="noopener noreferrer" title="Abrir no Solscan"><ExternalLink size={13} /></a>
                      </span>
                    ) : <span className="t-muted">—</span>}
                  </div>
                  <div className="adm-kv">
                    <span>TRON (TRC-20)</span>
                    {(detailModalUser.tron_address || kd.tron_deposit_address) ? (() => {
                      const tronAddr = detailModalUser.tron_address || kd.tron_deposit_address;
                      return (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span className="adm-mono" style={{ fontSize: 11.5 }}>{shortAddr(tronAddr, 10, 8)}</span>
                          <CopyBtn k={`detail-tron-${detailModalUser.id}`} value={tronAddr} />
                          <a className="adm-btn adm-btn-sm adm-icon-btn adm-btn-ghost" href={`https://tronscan.org/#/address/${tronAddr}`} target="_blank" rel="noopener noreferrer" title="Abrir no TronScan"><ExternalLink size={13} /></a>
                        </span>
                      );
                    })() : <span className="t-muted">Ainda não gerada / salva</span>}
                  </div>
                </div>

                {/* 4.5 Taxa Individual do Cliente (VIP / PJ) */}
                <div className="adm-detail-section" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div className="adm-detail-title" style={{ margin: 0 }}><Coins size={13} className="t-brand" /> Taxa Individual (VIP / Conta PJ)</div>
                    {platformSettings?.clientFeeOverrides?.[detailModalUser.id] && (
                      <span className="adm-pill bg-brand t-brand">Taxa personalizada ativa</span>
                    )}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                    <div>
                      <label className="adm-label">Cartão (%)</label>
                      <input type="number" step="0.1" min="0" max="10" className="adm-input mono" placeholder={`Padrão (${platformSettings.fees?.cardPurchase?.value ?? 3}%)`}
                        value={clientFeeDraft.cardFeePct} onChange={(e) => setClientFeeDraft(d => ({ ...d, cardFeePct: e.target.value }))} />
                    </div>
                    <div>
                      <label className="adm-label">Saque (%)</label>
                      <input type="number" step="0.1" min="0" max="10" className="adm-input mono" placeholder={`Padrão (${platformSettings.fees?.withdrawal?.value ?? 1}%)`}
                        value={clientFeeDraft.withdrawalFeePct} onChange={(e) => setClientFeeDraft(d => ({ ...d, withdrawalFeePct: e.target.value }))} />
                    </div>
                    <div>
                      <label className="adm-label">Mín. Saque ($)</label>
                      <input type="number" step="0.5" min="0" max="50" className="adm-input mono" placeholder={`Padrão ($${platformSettings.fees?.withdrawal?.minUsd ?? 3.5})`}
                        value={clientFeeDraft.withdrawalMinUsd} onChange={(e) => setClientFeeDraft(d => ({ ...d, withdrawalMinUsd: e.target.value }))} />
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input className="adm-input" style={{ flex: 1 }} placeholder="Observação (ex.: Conta PJ · Acordo comercial)"
                      value={clientFeeDraft.note} onChange={(e) => setClientFeeDraft(d => ({ ...d, note: e.target.value }))} />
                    <button
                      className="adm-btn adm-btn-primary adm-btn-sm"
                      disabled={savingClientFee}
                      onClick={async () => {
                        const okBio = await requireTouchId('alterar taxa individual do cliente');
                        if (!okBio) return;
                        setSavingClientFee(true);
                        try {
                          const nextOverrides = { ...(platformSettings.clientFeeOverrides || {}) };
                          const hasAny = clientFeeDraft.cardFeePct !== '' || clientFeeDraft.withdrawalFeePct !== '' || clientFeeDraft.withdrawalMinUsd !== '';
                          if (hasAny) {
                            nextOverrides[detailModalUser.id] = {
                              cardFeePct: clientFeeDraft.cardFeePct !== '' ? Number(clientFeeDraft.cardFeePct) : null,
                              withdrawalFeePct: clientFeeDraft.withdrawalFeePct !== '' ? Number(clientFeeDraft.withdrawalFeePct) : null,
                              withdrawalMinUsd: clientFeeDraft.withdrawalMinUsd !== '' ? Number(clientFeeDraft.withdrawalMinUsd) : null,
                              note: clientFeeDraft.note.trim() || undefined
                            };
                          } else {
                            delete nextOverrides[detailModalUser.id];
                          }
                          const nextSettings = { ...platformSettings, clientFeeOverrides: nextOverrides };
                          const res = await fetch('/api/rain-gateway?action=update-platform-settings', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ settings: nextSettings })
                          });
                          const d = await res.json().catch(() => ({}));
                          if (!res.ok) throw new Error(d.error || `HTTP ${res.status}`);
                          if (d.settings) setPlatformSettings(d.settings);
                          addToast('success', hasAny ? 'Taxa individual salva e ativa para este cliente!' : 'Taxa individual removida (voltou para o padrão).');
                        } catch (err: any) {
                          addToast('error', `Erro ao salvar taxa individual: ${err.message}`);
                        } finally {
                          setSavingClientFee(false);
                        }
                      }}
                    >
                      {savingClientFee ? 'Salvando...' : 'Salvar taxa'}
                    </button>
                  </div>
                </div>

                {/* 5. Metadados extras de KYC (se existirem) */}
                {extraKycFields.length > 0 && (
                  <div className="adm-detail-section">
                    <div className="adm-detail-title"><Info size={13} className="t-muted" /> Outros Dados Registrados</div>
                    {extraKycFields.map(([k, v]) => (
                      <div key={k} className="adm-kv">
                        <span>{k}</span>
                        <span className="adm-mono" style={{ fontSize: 11.5, maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* 6. Movimentações do Cliente no Livro-razão */}
                <div className="adm-detail-section">
                  <div className="adm-detail-title"><BookOpen size={13} className="t-brand" /> Movimentações no Livro-razão ({userEntries.length})</div>
                  {userEntries.length === 0 ? (
                    <div className="t-muted" style={{ fontSize: 12, padding: '6px 0' }}>Nenhuma movimentação registrada para este cliente.</div>
                  ) : (
                    <div style={{ maxHeight: 210, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {userEntries.slice(0, 25).map((je) => {
                        const kind = classifyEntry(je.description);
                        const meta = KIND_META[kind];
                        return (
                          <div key={je.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '8px 10px', borderRadius: 8, background: '#101318', border: '1px solid var(--line)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                              <span className={`adm-pill bg-${meta.tone} t-${meta.tone}`}>{meta.label}</span>
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{je.description}</div>
                                <div className="t-muted" style={{ fontSize: 10.5 }}>{fmtDateTime(je.timestamp)}</div>
                              </div>
                            </div>
                            <div className="adm-mono" style={{ fontWeight: 700, fontSize: 12.5, whiteSpace: 'nowrap' }}>{fmt(entryAmount(je))} USDT</div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="adm-modal-foot" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    className="adm-btn adm-btn-sm"
                    onClick={() => {
                      const target = detailModalUser;
                      setDetailModalUser(null);
                      setAdjustModalUser(target);
                      setAdjustAmount('');
                      setAdjustType('credit');
                      setAdjustReason('');
                    }}
                  >
                    <Scale size={13} /> Ajustar saldo
                  </button>
                  <button
                    className="adm-btn adm-btn-sm"
                    onClick={() => handleForceSweep(detailModalUser.id)}
                    disabled={sweepingUsers[detailModalUser.id]}
                  >
                    <RefreshCw size={13} className={sweepingUsers[detailModalUser.id] ? 'adm-spin' : ''} /> Conciliar depósitos
                  </button>
                  {!detailModalUser.rain_user_id && (
                    <button
                      className="adm-btn adm-btn-sm"
                      onClick={() => {
                        const target = detailModalUser;
                        setDetailModalUser(null);
                        setSelectedUser(target);
                        setActionType('card');
                      }}
                    >
                      <CreditCard size={13} /> Habilitar cartão
                    </button>
                  )}
                </div>
                <button className="adm-btn adm-btn-primary adm-btn-sm" onClick={() => setDetailModalUser(null)}>Fechar</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ============================ MODAL: CARD DETAILS ============================ */}
      {detailModalCard && (() => {
        const card = detailModalCard;
        const st = (card.status || '').toLowerCase();
        const limitUsd = card.limit?.amount ? Number((card.limit.amount / 100).toFixed(2)) : 0;
        const exp = `${String(card.expirationMonth || '').padStart(2, '0')}/${card.expirationYear || ''}`;
        const ownerHandle = card.owner?.username ? `@${String(card.owner.username).replace(/^@+/, '')}` : '';
        const txs = card.transactions || [];
        const txStatusPill = (status: string) => {
          const s = (status || '').toLowerCase();
          if (s === 'completed') return <span className="adm-pill bg-pos t-pos">Liquidada</span>;
          if (s === 'pending' || s === 'authorized') return <span className="adm-pill bg-warn t-warn">Pendente (Hold)</span>;
          if (s === 'reversed') return <span className="adm-pill bg-info t-info">Estornada</span>;
          if (s === 'declined') return <span className="adm-pill bg-neg t-neg">Recusada</span>;
          return <span className="adm-pill bg-muted t-muted">{status || '—'}</span>;
        };

        return (
          <div className="adm-overlay" onClick={() => setDetailModalCard(null)}>
            <div className="adm-modal adm-modal-lg" onClick={(e) => e.stopPropagation()}>
              <div className="adm-modal-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <div className="adm-brand-mark" style={{ width: 42, height: 42, flexShrink: 0 }}>
                    <CreditCard size={20} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <h3 className="adm-card-title" style={{ fontSize: 16 }}>
                        Cartão Visa •••• {card.last4 || '0000'}
                      </h3>
                      <span className="adm-pill bg-info t-info">
                        {card.type === 'physical' ? 'Físico' : 'Virtual'} · Val. {exp}
                      </span>
                      {st === 'active'
                        ? <span className="adm-pill bg-pos t-pos"><Check size={11} /> Ativo</span>
                        : st === 'locked'
                          ? <span className="adm-pill bg-warn t-warn">Bloqueado</span>
                          : <span className="adm-pill bg-neg t-neg">{card.status || 'Inativo'}</span>}
                    </div>
                    <div className="adm-card-sub" style={{ marginTop: 4 }}>
                      Titular: <strong style={{ color: '#fff' }}>{card.owner?.fullName || 'Cliente'}</strong>
                      {ownerHandle ? <> · <strong className="t-brand">{ownerHandle}</strong></> : null}
                      {card.owner?.email ? ` · ${card.owner.email}` : ''}
                    </div>
                  </div>
                </div>
                <button className="adm-btn adm-icon-btn adm-btn-ghost" onClick={() => setDetailModalCard(null)} aria-label="Fechar"><X size={16} /></button>
              </div>

              <div className="adm-modal-body">
                {/* 1. Métricas do Cartão */}
                <div className="adm-detail-grid">
                  <div className="adm-detail-box">
                    <div className="adm-kpi-label">Gasto Liquidado</div>
                    <div className="adm-mono t-pos" style={{ fontSize: 17, fontWeight: 800, marginTop: 4 }}>
                      ${fmt(card.stats?.completedUsd || 0)} <span className="t-muted" style={{ fontSize: 11 }}>USDT</span>
                    </div>
                  </div>
                  <div className="adm-detail-box">
                    <div className="adm-kpi-label">Em Hold (Pendente)</div>
                    <div className="adm-mono t-warn" style={{ fontSize: 17, fontWeight: 800, marginTop: 4 }}>
                      ${fmt(card.stats?.pendingUsd || 0)} <span className="t-muted" style={{ fontSize: 11 }}>USDT</span>
                    </div>
                  </div>
                  <div className="adm-detail-box">
                    <div className="adm-kpi-label">Limite do Cartão</div>
                    <div className="adm-mono" style={{ fontSize: 17, fontWeight: 800, marginTop: 4 }}>
                      ${fmt(limitUsd)} <span className="t-muted" style={{ fontSize: 11 }}>USD</span>
                    </div>
                  </div>
                  <div className="adm-detail-box">
                    <div className="adm-kpi-label">Saldo do Titular</div>
                    <div className="adm-mono t-info" style={{ fontSize: 17, fontWeight: 800, marginTop: 4 }}>
                      ${fmt(card.owner?.availableBalance || 0)} <span className="t-muted" style={{ fontSize: 11 }}>USDT</span>
                    </div>
                  </div>
                </div>

                {/* 2. Detalhes Técnicos & Configuração Visa/Rain */}
                <div className="adm-detail-section">
                  <div className="adm-detail-title"><CreditCard size={13} className="t-brand" /> Dados do Cartão & Configuração Rain</div>
                  <div className="adm-kv">
                    <span>Card ID (Rain)</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span className="adm-mono" style={{ fontSize: 11.5 }}>{card.id}</span>
                      <CopyBtn k={`card-id-${card.id}`} value={card.id} />
                    </span>
                  </div>
                  <div className="adm-kv">
                    <span>Rain User ID</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span className="adm-mono" style={{ fontSize: 11.5 }}>{card.userId}</span>
                      <CopyBtn k={`card-ruid-${card.id}`} value={card.userId} />
                    </span>
                  </div>
                  <div className="adm-kv">
                    <span>Bandeira / Trilho / Moeda</span>
                    <span className="adm-mono" style={{ fontWeight: 700 }}>
                      {(card.configuration?.scheme || 'visa').toUpperCase()} · {(card.configuration?.rail || 'credit').toUpperCase()} · {(card.configuration?.currency || 'usd').toUpperCase()}
                    </span>
                  </div>
                  <div className="adm-kv">
                    <span>Frequência do limite</span>
                    <span>{card.limit?.frequency === 'per30DayPeriod' ? 'Por período de 30 dias' : (card.limit?.frequency || '—')}</span>
                  </div>
                  <div className="adm-kv">
                    <span>Compras aprovadas / recusadas</span>
                    <span>
                      <strong className="t-pos">{card.stats?.approvedCount || 0} liquidadas</strong> · <strong className="t-warn">{card.stats?.pendingCount || 0} pendentes</strong> · <strong className="t-neg">{card.stats?.declinedCount || 0} recusadas</strong>
                    </span>
                  </div>
                  <div className="adm-kv"><span>Emitido em</span><span>{fmtDateTime(card.createdAt)}</span></div>
                  <div className="adm-kv"><span>Última atualização</span><span>{fmtDateTime(card.updatedAt)}</span></div>
                </div>

                {/* 3. Histórico Completo de Transações do Cartão */}
                <div className="adm-detail-section">
                  <div className="adm-detail-title"><BookOpen size={13} className="t-info" /> Histórico de Compras do Cartão ({txs.length})</div>
                  {txs.length === 0 ? (
                    <div className="t-muted" style={{ fontSize: 12, padding: '6px 0' }}>Nenhuma transação registrada neste cartão ainda.</div>
                  ) : (
                    <div style={{ maxHeight: 260, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {txs.map((tx: any) => (
                        <div key={tx.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 12px', borderRadius: 9, background: '#101318', border: '1px solid var(--line)' }}>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: 12.5, color: '#fff' }}>{tx.merchantName}</strong>
                              {txStatusPill(tx.status)}
                            </div>
                            <div className="t-muted" style={{ fontSize: 11, marginTop: 3 }}>
                              {[tx.merchantCity, tx.merchantCountry, tx.merchantCategory].filter(Boolean).join(' · ')}
                              {tx.authorizedAt ? ` · ${fmtDateTime(tx.authorizedAt)}` : ''}
                            </div>
                            {tx.declinedReason && (
                              <div className="t-neg" style={{ fontSize: 11, marginTop: 3 }}>
                                Motivo da recusa: {tx.declinedReason}
                              </div>
                            )}
                          </div>
                          <div style={{ textAlign: 'right', flexShrink: 0 }}>
                            <div className="adm-mono" style={{ fontWeight: 800, fontSize: 13, color: '#fff' }}>
                              ${fmt(tx.amountUsd)} <span className="t-muted" style={{ fontSize: 10 }}>USD</span>
                            </div>
                            {tx.localAmount !== null && tx.localCurrency && tx.localCurrency !== 'USD' && (
                              <div className="adm-mono t-muted" style={{ fontSize: 10.5 }}>
                                {fmt(tx.localAmount)} {tx.localCurrency}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Alterar limite do cartão direto na Rain */}
                <div className="adm-detail-section" style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <div className="adm-detail-title">Alterar Limite do Cartão (USD / 30 dias)</div>
                    <input
                      type="number"
                      min="10"
                      max="250000"
                      step="100"
                      className="adm-input mono"
                      placeholder={card.limit?.amount ? `Atual: $${fmt(Number(card.limit.amount) / 100)}` : 'Ex.: 6000'}
                      value={editCardLimitVal}
                      onChange={(e) => setEditCardLimitVal(e.target.value)}
                    />
                  </div>
                  <button
                    className="adm-btn adm-btn-primary"
                    disabled={updatingCardLimit || !editCardLimitVal || Number(editCardLimitVal) < 10}
                    onClick={async () => {
                      const val = Number(editCardLimitVal);
                      if (!Number.isFinite(val) || val < 10) return;
                      const okBio = await requireTouchId(`alterar o limite do cartão para $${fmt(val)} USD`);
                      if (!okBio) return;
                      setUpdatingCardLimit(true);
                      try {
                        const res = await fetch('/api/rain-gateway?action=admin-update-card-limit', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            cardId: card.id,
                            limitUsd: val,
                            frequency: card.limit?.frequency || 'per30DayPeriod'
                          })
                        });
                        const d = await res.json().catch(() => ({}));
                        if (!res.ok) throw new Error(d.error || `HTTP ${res.status}`);
                        const newLimitObj = { ...(card.limit || { frequency: 'per30DayPeriod' }), amount: Math.round(val * 100) };
                        setAllCards(prev => prev.map(c => c.id === card.id ? { ...c, limit: newLimitObj } : c));
                        setDetailModalCard((prev: any) => prev ? { ...prev, limit: newLimitObj } : prev);
                        setEditCardLimitVal('');
                        addToast('success', `Limite do cartão atualizado na Rain para $${fmt(val)} USD!`);
                      } catch (err: any) {
                        addToast('error', `Falha ao alterar limite na Rain: ${err.message}`);
                      } finally {
                        setUpdatingCardLimit(false);
                      }
                    }}
                  >
                    {updatingCardLimit ? 'Atualizando...' : 'Atualizar Limite na Rain'}
                  </button>
                </div>
              </div>

              <div className="adm-modal-foot" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {(st === 'active' || st === 'locked') && (
                    <button
                      className={`adm-btn adm-btn-sm ${st === 'active' ? 'adm-btn-danger' : ''}`}
                      onClick={() => handleToggleCardStatus(card)}
                      disabled={togglingCardId === card.id}
                    >
                      {togglingCardId === card.id
                        ? 'Processando...'
                        : st === 'active'
                          ? 'Bloquear cartão'
                          : 'Desbloquear cartão'}
                    </button>
                  )}
                  {card.owner?.id && userById[card.owner.id] && (
                    <button
                      className="adm-btn adm-btn-sm"
                      onClick={() => {
                        const ownerUser = userById[card.owner.id];
                        setDetailModalCard(null);
                        setDetailModalUser(ownerUser);
                      }}
                    >
                      <Users size={13} /> Ver ficha do cliente
                    </button>
                  )}
                </div>
                <button className="adm-btn adm-btn-primary adm-btn-sm" onClick={() => setDetailModalCard(null)}>Fechar</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ============================ MODAL DE AUDITORIA / CÁLCULO ============================ */}
      {metricModal && (
        <div className="adm-overlay" onClick={() => setMetricModal(null)}>
          <div className="adm-modal" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
            <div className="adm-modal-head">
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--brand-2)', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 4 }}>
                  Explicação & Cálculo ao Vivo
                </div>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#fff' }}>{metricModal.title}</h3>
              </div>
              <button className="adm-btn adm-btn-ghost adm-icon-btn" onClick={() => setMetricModal(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="adm-modal-body">
              <div className="adm-detail-box" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>Valor atual</span>
                <span className="adm-mono" style={{ fontSize: 22, fontWeight: 700, color: '#fff' }}>{metricModal.value}</span>
              </div>

              <div style={{ fontSize: 13, color: '#c8cdd6', lineHeight: 1.55 }}>
                {metricModal.summary}
              </div>

              <div className="adm-detail-section">
                <div className="adm-detail-title">Fórmula</div>
                <div className="adm-mono" style={{ fontSize: 12.5, color: 'var(--brand-2)' }}>{metricModal.formula}</div>
              </div>

              <div className="adm-detail-section">
                <div className="adm-detail-title">Composição agora</div>
                {metricModal.breakdown.map((row, idx) => (
                  <div key={idx} className="adm-kv">
                    <span>{row.label}</span>
                    <strong className={`adm-mono ${row.tone ? `t-${row.tone}` : ''}`} style={{ fontSize: 13 }}>{row.value}</strong>
                  </div>
                ))}
              </div>

              <div className="adm-callout info" style={{ fontSize: 12 }}>
                <Info size={14} />
                <div>{metricModal.rule}</div>
              </div>
            </div>
            <div className="adm-modal-foot">
              <button className="adm-btn adm-btn-primary adm-btn-sm" onClick={() => setMetricModal(null)}>Entendi</button>
            </div>
          </div>
        </div>
      )}

      {/* ============================ TOUCH ID / PASSKEY LOCK GATE ============================ */}
      {passkeyLocked && passkeySupported && (
        <div className="adm-overlay" style={{ zIndex: 300, background: 'radial-gradient(circle at 50% 35%, rgba(255,94,0,.08), rgba(6,7,10,.96) 65%)', backdropFilter: 'blur(24px)' }}>
          <div className="adm-modal" style={{ maxWidth: 400, textAlign: 'center', background: 'linear-gradient(180deg, #14171f 0%, #0e1015 100%)', border: '1px solid rgba(255,255,255,.08)' }}>
            <div className="adm-modal-body" style={{ padding: '36px 28px 30px', alignItems: 'center', gap: 18 }}>
              <img src="/korepay-logo.png" alt="KorePay" style={{ height: 26, width: 'auto', opacity: 0.9 }} />

              <div style={{
                width: 68,
                height: 68,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, rgba(255,94,0,.18), rgba(255,133,61,.06))',
                border: '1px solid rgba(255,94,0,.28)',
                boxShadow: '0 0 0 10px rgba(255,94,0,.04), 0 12px 32px rgba(255,94,0,.18)',
                color: 'var(--brand-2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <Fingerprint size={32} strokeWidth={1.75} />
              </div>

              <div>
                <h3 style={{ margin: '0 0 6px', fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em', color: '#fff' }}>
                  {passkeyRegistered ? 'Touch ID Necessário' : 'Vincular Touch ID'}
                </h3>
                <div style={{ fontSize: 13, color: '#8b919e', lineHeight: 1.55, maxWidth: 310, margin: '0 auto' }}>
                  {passkeyRegistered
                    ? 'Use sua biometria do MacBook para desbloquear o painel administrativo.'
                    : 'Cadastre o Touch ID deste MacBook para proteger acesso, abastecimentos e chaves de backup.'}
                </div>
              </div>

              <div style={{
                fontSize: 12,
                color: '#c8cdd6',
                background: 'rgba(255,255,255,.04)',
                border: '1px solid rgba(255,255,255,.06)',
                padding: '5px 12px',
                borderRadius: 999,
                fontFamily: 'var(--font-mono)'
              }}>
                {adminEmailKey}
              </div>

              {passkeyError && (
                <div className="adm-callout neg" style={{ width: '100%', textAlign: 'left', fontSize: 12 }}>
                  <TriangleAlert size={14} />
                  <div>{passkeyError}</div>
                </div>
              )}

              {passkeyRegistered && !passkeyAutoFailed ? (
                <div style={{
                  width: '100%',
                  marginTop: 4,
                  padding: '13px 16px',
                  borderRadius: 12,
                  background: 'rgba(255,107,43,0.1)',
                  border: '1px solid rgba(255,107,43,0.28)',
                  color: '#FFB088',
                  fontSize: 13.5,
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8
                }}>
                  <Fingerprint size={18} />
                  Aguardando Touch ID…
                </div>
              ) : (
                <button
                  className="adm-btn adm-btn-primary adm-btn-lg"
                  style={{ width: '100%', marginTop: 4 }}
                  disabled={passkeyBusy}
                  onClick={async () => {
                    setPasskeyBusy(true);
                    setPasskeyError(null);
                    try {
                      if (passkeyRegistered) {
                        await verifyAdminPasskey(adminEmailKey);
                      } else {
                        await registerAdminPasskey(adminEmailKey);
                        setPasskeyRegistered(true);
                      }
                      setPasskeyLocked(false);
                    } catch (err: any) {
                      setPasskeyAutoFailed(true);
                      setPasskeyError(err?.message || 'Autenticação biométrica cancelada.');
                    } finally {
                      setPasskeyBusy(false);
                    }
                  }}
                >
                  <Fingerprint size={18} />
                  {passkeyBusy
                    ? 'Aguardando Touch ID…'
                    : passkeyRegistered
                      ? 'Tentar Touch ID novamente'
                      : 'Cadastrar Touch ID agora'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================ BUSCA GLOBAL RÁPIDA (⌘K) ============================ */}
      {cmdOpen && (() => {
        const q = cmdQuery.trim().toLowerCase();
        const matchedUsers = q
          ? users.filter((u: any) =>
              (u.full_name || '').toLowerCase().includes(q) ||
              (u.username || '').toLowerCase().includes(q) ||
              (u.email || '').toLowerCase().includes(q)
            ).slice(0, 6)
          : users.slice(0, 5);
        const matchedCards = q
          ? allCards.filter((c: any) =>
              String(c.last4 || '').includes(q) ||
              (c.owner?.full_name || '').toLowerCase().includes(q) ||
              (c.owner?.email || '').toLowerCase().includes(q)
            ).slice(0, 5)
          : [];
        return (
          <div className="adm-overlay" style={{ alignItems: 'flex-start', paddingTop: '10vh' }} onClick={() => setCmdOpen(false)}>
            <div className="adm-modal" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
              <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--line)', display: 'flex', alignItems: 'center', gap: 10 }}>
                <Search size={16} className="t-muted" />
                <input
                  autoFocus
                  style={{ flex: 1, background: 'transparent', border: 0, outline: 'none', color: '#fff', fontSize: 14.5 }}
                  placeholder="Buscar cliente por nome, @handle, e-mail ou últimos 4 dígitos do cartão…"
                  value={cmdQuery}
                  onChange={(e) => setCmdQuery(e.target.value)}
                />
                <kbd style={{ fontSize: 11, padding: '2px 6px', borderRadius: 6, background: 'rgba(255,255,255,.06)', color: 'var(--muted)' }}>ESC</kbd>
              </div>
              <div style={{ maxHeight: 380, overflowY: 'auto', padding: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
                {matchedUsers.length > 0 && (
                  <>
                    <div style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.08em', padding: '6px 10px' }}>Clientes</div>
                    {matchedUsers.map((u: any) => (
                      <button
                        key={u.id}
                        className="adm-nav-btn"
                        style={{ justifyContent: 'space-between', padding: '9px 12px' }}
                        onClick={() => {
                          setCmdOpen(false);
                          setDetailModalUser(u);
                        }}
                      >
                        <div style={{ textAlign: 'left' }}>
                          <div style={{ fontWeight: 600, fontSize: 13.5, color: '#fff' }}>{u.full_name || (u.username ? `@${u.username}` : u.email)}</div>
                          <div className="t-muted" style={{ fontSize: 11.5 }}>{u.email}</div>
                        </div>
                        <span className="adm-mono t-pos" style={{ fontSize: 12.5, fontWeight: 600 }}>${fmt(Number(u.balance?.available ?? u.balance ?? 0))}</span>
                      </button>
                    ))}
                  </>
                )}
                {matchedCards.length > 0 && (
                  <>
                    <div style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.08em', padding: '10px 10px 6px' }}>Cartões Visa</div>
                    {matchedCards.map((c: any) => (
                      <button
                        key={c.id}
                        className="adm-nav-btn"
                        style={{ justifyContent: 'space-between', padding: '9px 12px' }}
                        onClick={() => {
                          setCmdOpen(false);
                          setDetailModalCard(c);
                        }}
                      >
                        <div style={{ textAlign: 'left' }}>
                          <div style={{ fontWeight: 600, fontSize: 13.5, color: '#fff' }}>Visa •••• {c.last4 || '????'}</div>
                          <div className="t-muted" style={{ fontSize: 11.5 }}>{c.owner?.full_name || c.owner?.email || c.userId}</div>
                        </div>
                        <span className={`adm-pill ${(c.status || '').toLowerCase() === 'active' ? 'bg-pos t-pos' : 'bg-warn t-warn'}`}>{c.status}</span>
                      </button>
                    ))}
                  </>
                )}
                {matchedUsers.length === 0 && matchedCards.length === 0 && (
                  <div style={{ padding: 28, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>Nenhum resultado encontrado para "{cmdQuery}".</div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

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
