import React, { useState } from 'react';
import { 
  ArrowDownLeft, 
  ArrowUpRight, 
  History, 
  Terminal,
  RefreshCw,
  Bell,
  Home,
  Wallet,
  Settings as SettingsIcon,
  Eye,
  EyeOff,
  X,
  CreditCard,
  User,
  CheckCircle2,
  AlertCircle,
  Info,
  Shield
} from 'lucide-react';
import type { MockWallet, MockTransaction } from '../utils/tronSim';
import { LogsConsole } from './LogsConsole';
import type { LogEntry } from './LogsConsole';
// SettingsPanel is now rendered in a dedicated /admin view
import { SendModal } from './SendModal';
import { ReceiveModal } from './ReceiveModal';
import { BridgePanel } from './BridgePanel';
import { RainCardPanel } from './RainCardPanel';
import { TronIcon, SolanaIcon, BaseIcon, EthereumIcon, UsdtIcon } from './NetworkIcons';

interface DashboardProps {
  userWallet: MockWallet;
  transactions: MockTransaction[];
  onLogout: () => void;
  onOpenSend: () => void;
  onOpenReceive: () => void;
  logs: LogEntry[];
  onClearLogs: () => void;
  rpcUrl: string;
  setRpcUrl: (val: string) => void;
  privyAppId: string;
  setPrivyAppId: (val: string) => void;
  activeTab: 'overview' | 'swap' | 'settings';
  setActiveTab: (tab: 'overview' | 'swap' | 'settings') => void;
  balanceLoading: boolean;
  handleManualRefresh: () => void;
  usdtContract: string;
  setUsdtContract: (val: string) => void;
  solanaRpc: string;
  setSolanaRpc: (val: string) => void;
  solanaUsdtMint: string;
  setSolanaUsdtMint: (val: string) => void;
  baseRpc: string;
  setBaseRpc: (val: string) => void;
  baseUsdtContract: string;
  setBaseUsdtContract: (val: string) => void;
  ethereumRpc: string;
  setEthereumRpc: (val: string) => void;
  ethereumUsdtContract: string;
  setEthereumUsdtContract: (val: string) => void;
  isGaslessEnabled: boolean;
  setIsGaslessEnabled: (val: boolean) => void;
  solanaFeePayerPrivateKey?: string;

  onSwap: (
    chain: 'TRON' | 'SOLANA' | 'BASE',
    fromToken: 'USDT' | 'TRX' | 'SOL' | 'ETH',
    toToken: 'USDT' | 'TRX' | 'SOL' | 'ETH',
    fromAmount: number,
    toAmount: number,
    quoteResponse?: any
  ) => Promise<{ success: boolean; error?: string; txHash?: string }>;
  logAction: (type: 'info' | 'success' | 'error' | 'web3', msg: string) => void;
  onTransfer?: (recipient: string, amount: number, token: 'USDT' | 'TRX' | 'SOL' | 'ETH', chain: 'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM') => Promise<{ success: boolean; error?: string; txHash?: string }>;
}

type TabType = 'home' | 'card' | 'swap' | 'activity' | 'profile';

interface AnimatedCounterProps {
  value: number;
  duration?: number;
  decimals?: number;
}

export const AnimatedCounter: React.FC<AnimatedCounterProps> = ({
  value,
  duration = 800,
  decimals = 2,
}) => {
  const [displayValue, setDisplayValue] = React.useState(value);
  const previousValueRef = React.useRef(value);
  const animationRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    const start = previousValueRef.current;
    const end = value;
    if (start === end) return;

    const startTime = performance.now();

    const animate = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);

      // Easing function: easeOutQuad
      const easeProgress = progress * (2 - progress);

      const currentVal = start + (end - start) * easeProgress;
      setDisplayValue(currentVal);

      if (progress < 1) {
        animationRef.current = requestAnimationFrame(animate);
      } else {
        previousValueRef.current = end;
      }
    };

    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
    }
    
    animationRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [value, duration]);

  const formatted = displayValue.toFixed(decimals);
  
  if (decimals === 2) {
    const [integerPart, decimalPart] = formatted.split('.');
    return (
      <>
        <span className="karta-balance-integer">{Number(integerPart).toLocaleString('pt-BR')}</span>
        <span className="karta-balance-decimals">,{decimalPart}</span>
      </>
    );
  }

  return (
    <span>
      {displayValue.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
    </span>
  );
};

export const Dashboard: React.FC<DashboardProps> = ({
  userWallet,
  transactions,
  onLogout,
  logs,
  onClearLogs,
  rpcUrl,
  setRpcUrl,
  privyAppId,
  setPrivyAppId,
  balanceLoading,
  handleManualRefresh,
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
  solanaFeePayerPrivateKey,

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  onSwap: _onSwap,
  logAction,
  onTransfer,
}) => {
  // Dummy reference to satisfy TS unused variables check
  if (false) {
    console.log(setRpcUrl, privyAppId, setPrivyAppId, setUsdtContract, setSolanaRpc, setSolanaUsdtMint, setBaseRpc, setBaseUsdtContract, setEthereumRpc, setEthereumUsdtContract, setIsGaslessEnabled);
  }
  const [currentTab, setCurrentTab] = useState<TabType>('home');
  const [balanceVisible, setBalanceVisible] = useState(true);
  const [showLogsDrawer, setShowLogsDrawer] = useState(false);
  const [showTxsDrawer, setShowTxsDrawer] = useState(false);
  const [showReceiveDrawer, setShowReceiveDrawer] = useState(false);
  const [showSendDrawer, setShowSendDrawer] = useState(false);
  const [revealedPrivateKeyChain, setRevealedPrivateKeyChain] = useState<'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM' | null>(null);
  const [showAvatarDrawer, setShowAvatarDrawer] = useState(false);
  const [showRainCardDrawer, setShowRainCardDrawer] = useState(false);
  // Lifted Pay tab state so the selected chain/token persists across tab switches
  const [payChain, setPayChain] = useState<'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM' | undefined>(undefined);
  const [payToken, setPayToken] = useState<'USDT' | 'TRX' | 'SOL' | 'ETH' | undefined>(undefined);

  // Ledger off-chain states
  const [ledgerBalance, setLedgerBalance] = useState<{
    due: number;
    card_pending: number;
    card_posted: number;
    fees: number;
    available: number;
  }>({ due: 0, card_pending: 0, card_posted: 0, fees: 0, available: 0 });
  const [ledgerTransactions, setLedgerTransactions] = useState<any[]>([]);
  const [loadingLedger, setLoadingLedger] = useState(false);

  const fetchLedger = async () => {
    if (!userWallet.email) {
      setLedgerBalance({ due: 0, card_pending: 0, card_posted: 0, fees: 0, available: 0 });
      setLedgerTransactions([]);
      return;
    }
    const email = userWallet.email;
    const realUserId = localStorage.getItem(`rain_user_id_${email}`);
    if (!realUserId) {
      setLedgerBalance({ due: 0, card_pending: 0, card_posted: 0, fees: 0, available: 0 });
      setLedgerTransactions([]);
      return;
    }
    setLoadingLedger(true);
    try {
      const res = await fetch(`/api/rain-gateway?action=get-ledger-balance&userId=${realUserId}`);
      if (res.ok) {
        const data = await res.json();
        if (data.balance) {
          setLedgerBalance(data.balance);
        }
        if (data.transactions) {
          setLedgerTransactions(data.transactions);
        }
      }
    } catch (err) {
      console.error('Error fetching ledger:', err);
    } finally {
      setLoadingLedger(false);
    }
  };

  React.useEffect(() => {
    fetchLedger();
  }, [userWallet.email]);

  const onRefreshAll = () => {
    handleManualRefresh();
    fetchLedger();
  };

  const handleInterceptTransfer = async (
    recipient: string,
    amount: number,
    token: 'USDT' | 'TRX' | 'SOL' | 'ETH',
    chain: 'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM'
  ) => {
    if (realUserId && ledgerBalance.available < 0) {
      wrappedLogAction('error', 'Saque bloqueado: Seu saldo do Ledger está negativo.');
      return {
        success: false,
        error: 'Saque bloqueado. Seu saldo da Conta ShiftPay (Ledger) está negativo. Deposite USDT para regularizar.'
      };
    }
    if (onTransfer) {
      return onTransfer(recipient, amount, token, chain);
    }
    return { success: false, error: 'Função de transferência não configurada.' };
  };

  // Toast UI notifications state
  interface Toast {
    id: string;
    type: 'info' | 'success' | 'error' | 'web3';
    message: string;
    removing?: boolean;
  }

  const [toasts, setToasts] = useState<Toast[]>([]);

  const addToast = (type: 'info' | 'success' | 'error' | 'web3', message: string) => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, type, message }]);
    
    setTimeout(() => {
      setToasts((prev) =>
        prev.map((t) => (t.id === id ? { ...t, removing: true } : t))
      );
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 300);
    }, 2900);
  };

  const wrappedLogAction = (type: 'info' | 'success' | 'error' | 'web3', msg: string) => {
    logAction(type, msg);
    
    const lowercaseMsg = msg.toLowerCase();
    const isVerboseInfo = type === 'info' && (
      lowercaseMsg.includes('consultando') ||
      lowercaseMsg.includes('pipeline') ||
      lowercaseMsg.includes('iniciando derivação') ||
      lowercaseMsg.includes('sincronizando') ||
      lowercaseMsg.includes('aguarde')
    );
    if (!isVerboseInfo) {
      addToast(type, msg);
    }
  };

  const email = userWallet.email;
  const realUserId = localStorage.getItem(`rain_user_id_${email}`);

  // Total balance summation:
  // Se o usuário está cadastrado no sandbox (banking mode), o saldo principal é o saldo contábil disponível.
  // Caso contrário, somamos os saldos on-chain das carteiras Web3 do Privy.
  const totalUsdt = realUserId 
    ? ledgerBalance.available 
    : (userWallet.usdtBalance + 
       (userWallet.usdtSolBalance || 0) + 
       (userWallet.usdtBaseBalance || 0) +
       (userWallet.usdtEthBalance || 0));

  // Filter transactions belonging to this user
  const userTxs = transactions.filter((tx) => {
    const isFromMe = 
      tx.from === userWallet.address || 
      tx.from === userWallet.solAddress || 
      tx.from === userWallet.baseAddress;
    const isToMe = 
      tx.to === userWallet.address || 
      tx.to === userWallet.solAddress || 
      tx.to === userWallet.baseAddress;
    return isFromMe || isToMe;
  });


  const truncateAddress = (addr: string) => {
    if (!addr || addr === 'Não derivada') return '';
    return `${addr.substring(0, 8)}...${addr.substring(addr.length - 8)}`;
  };

  const ShiftPayLogo = () => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      <img src="/logo.png" alt="ShiftPay Logo" style={{ height: '22px', objectFit: 'contain' }} />
    </div>
  );

  return (
    <div className="kast-backdrop">
      {/* Phone Mockup Frame / Widescreen App Container */}
      <div className="kast-phone-frame kast-widescreen-frame">
        {/* Dynamic Island Notch */}
        <div className="kast-dynamic-island"></div>

        {/* Floating Toast Container */}
        {toasts.length > 0 && (
          <div className="shift-toast-container">
            {toasts.map((toast) => (
              <div 
                key={toast.id} 
                className={`shift-toast-item ${toast.removing ? 'removing' : ''}`}
              >
                <div className={`shift-toast-icon ${toast.type}`}>
                  {toast.type === 'success' && <CheckCircle2 size={14} />}
                  {toast.type === 'error' && <AlertCircle size={14} />}
                  {toast.type === 'info' && <Info size={14} />}
                  {toast.type === 'web3' && <Terminal size={14} />}
                </div>
                <div className="shift-toast-message">{toast.message}</div>
              </div>
            ))}
          </div>
        )}

        {/* Desktop Sidebar (Visible on screens > 1024px) */}
        <aside className="desktop-sidebar">
          {/* Brand Logo */}
          <div className="sidebar-brand" style={{ padding: '20px 24px', display: 'flex', alignItems: 'center', justifyContent: 'flex-start', borderBottom: '1px solid rgba(255, 255, 255, 0.03)', marginBottom: '16px', gap: '8px' }}>
            <ShiftPayLogo />
          </div>

          {/* Mini-Widget Profile */}
          <div className="sidebar-profile" onClick={() => setCurrentTab('profile')} title="Opções de Conta">
            <div className="sidebar-avatar" style={{ border: '1px solid var(--color-mint)' }}>
              {userWallet.email ? userWallet.email.charAt(0).toUpperCase() : 'U'}
            </div>
            <div className="sidebar-profile-info">
              <span className="profile-name">Minha Conta</span>
              <span className="profile-email">{userWallet.email || 'Usuário Web3'}</span>
            </div>
          </div>

          {/* Nav vertical options */}
          <nav className="sidebar-nav">
            <button 
              className={`sidebar-nav-item ${currentTab === 'home' ? 'active' : ''}`} 
              onClick={() => setCurrentTab('home')}
            >
              <Home size={18} />
              <span>Home</span>
            </button>
            <button 
              className={`sidebar-nav-item ${currentTab === 'card' ? 'active' : ''}`} 
              onClick={() => setCurrentTab('card')}
            >
              <CreditCard size={18} />
              <span>Cartão</span>
            </button>

            <button 
              className={`sidebar-nav-item ${currentTab === 'activity' ? 'active' : ''}`} 
              onClick={() => setCurrentTab('activity')}
            >
              <History size={18} />
              <span>Atividade</span>
            </button>
            <button 
              className={`sidebar-nav-item ${currentTab === 'profile' ? 'active' : ''}`} 
              onClick={() => setCurrentTab('profile')}
            >
              <User size={18} />
              <span>Perfil</span>
            </button>
          </nav>

          {/* Footer Actions */}
          <div className="sidebar-footer">
            <button 
              className="sidebar-footer-btn logs-btn" 
              onClick={() => setShowLogsDrawer(true)}
              style={{ color: logs.some(l => l.type === 'error') ? 'var(--color-red)' : 'var(--color-mint)' }}
            >
              <Terminal size={14} />
              <span>Logs Técnicos</span>
            </button>
            <button 
              className="sidebar-footer-btn logout-btn" 
              onClick={onLogout}
            >
              <ArrowUpRight size={14} style={{ transform: 'rotate(90deg)' }} />
              <span>Desconectar / Sair</span>
            </button>
          </div>
        </aside>

        {/* Screen Scroll Container */}
        <div className="kast-screen fade-in">
          
          {/* Header section matching high fidelity mockups */}
          <header className="karta-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', height: '52px', marginBottom: '24px' }}>
            <div onClick={() => setCurrentTab('home')} style={{ cursor: 'pointer' }}>
              <ShiftPayLogo />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              {/* Scan / Maximize button */}
              <button 
                onClick={() => alert("Leitor de QR Code para pagamentos em desenvolvimento para a próxima versão.")}
                style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)', width: '36px', height: '36px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ffffff', cursor: 'pointer' }}
                title="Scan QR Code"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 7V5a2 2 0 0 1 2-2h2" />
                  <path d="M17 3h2a2 2 0 0 1 2 2v2" />
                  <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
                  <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
                </svg>
              </button>

              <button 
                className="karta-chat-btn" 
                onClick={() => setShowLogsDrawer(!showLogsDrawer)}
                title="Mostrar Logs Técnicos"
                style={{ 
                  width: '36px',
                  height: '36px',
                  borderRadius: '50%',
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(255,255,255,0.05)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: logs.some(l => l.type === 'error') ? 'var(--color-red)' : '#ffffff',
                  position: 'relative'
                }}
              >
                <Bell size={18} />
                {logs.length > 0 && (
                  <span style={{ position: 'absolute', top: '2px', right: '2px', width: '8px', height: '8px', borderRadius: '50%', background: '#ff6600' }} />
                )}
              </button>
            </div>
          </header>

          {/* TAB 1: HOME (KARTA STYLE REDESIGN) */}
          {currentTab === 'home' && (() => {

            return (
              <div className="tab-slide-fade">
                {/* Total Balance Card */}
                <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.04)', borderRadius: '24px', padding: '24px', position: 'relative', marginBottom: '24px' }}>
                  <div style={{ fontSize: '10px', fontWeight: 800, color: '#8c8e8d', letterSpacing: '0.12em', marginBottom: '8px', textTransform: 'uppercase' }}>
                    {realUserId ? 'Saldo Disponível (Cartão/Ledger)' : 'Saldo Total Cripto'}
                  </div>
                  
                  <div style={{ display: 'flex', alignItems: 'baseline' }}>
                    <span style={{ fontSize: '24px', fontWeight: 500, color: '#ffffff', marginRight: '6px', fontFamily: 'var(--font-display)' }}>$</span>
                    {balanceLoading ? (
                      <div className="skeleton-loading" style={{ width: '140px', height: '42px', borderRadius: '12px' }} />
                    ) : (
                      <span style={{ fontSize: '42px', fontWeight: 800, fontFamily: 'var(--font-display)', color: '#ffffff', letterSpacing: '-0.02em', lineHeight: '1' }}>
                        {balanceVisible ? (
                          <AnimatedCounter value={totalUsdt} />
                        ) : (
                          '••••••'
                        )}
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '20px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'rgba(0, 229, 163, 0.08)', padding: '4px 12px', borderRadius: '12px', border: '1px solid rgba(0, 229, 163, 0.15)' }}>
                      <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--color-mint)' }} />
                      <span style={{ fontSize: '11px', color: 'var(--color-mint)', fontWeight: 800 }}>Conexão Segura</span>
                    </div>

                    <button 
                      onClick={() => setBalanceVisible(!balanceVisible)}
                      style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)', width: '36px', height: '36px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#8c8e8d', cursor: 'pointer', transition: 'all 0.2s' }}
                      onMouseEnter={(e) => e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)'}
                      onMouseLeave={(e) => e.currentTarget.style.borderColor = 'rgba(255,255,255,0.05)'}
                    >
                      {balanceVisible ? <Eye size={16} /> : <EyeOff size={16} />}
                    </button>
                  </div>
                </div>

                {/* Quick Actions Row */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '14px', marginBottom: '28px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', cursor: 'pointer' }} onClick={() => setShowSendDrawer(true)}>
                    <div style={{ width: '60px', height: '60px', borderRadius: '20px', background: '#ff6600', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ffffff', transition: 'all 0.2s ease', boxShadow: '0 4px 12px rgba(255, 102, 0, 0.2)' }}>
                      <ArrowUpRight size={22} style={{ transform: 'rotate(45deg)' }} />
                    </div>
                    <span style={{ fontSize: '11px', fontWeight: 600, color: '#8c8e8d' }}>Enviar</span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', cursor: 'pointer' }} onClick={() => setShowReceiveDrawer(true)}>
                    <div style={{ width: '60px', height: '60px', borderRadius: '20px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ffffff', transition: 'all 0.2s ease' }}>
                      <ArrowDownLeft size={22} style={{ transform: 'rotate(45deg)' }} />
                    </div>
                    <span style={{ fontSize: '11px', fontWeight: 600, color: '#8c8e8d' }}>Receber</span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', cursor: 'pointer' }} onClick={() => setCurrentTab('card')}>
                    <div style={{ width: '60px', height: '60px', borderRadius: '20px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.2s ease' }}>
                      <span style={{ fontStyle: 'italic', fontWeight: 900, fontSize: '15px', color: '#ffffff', letterSpacing: '-0.05em' }}>VISA</span>
                    </div>
                    <span style={{ fontSize: '11px', fontWeight: 600, color: '#8c8e8d' }}>Visa Card</span>
                  </div>
                </div>

                {/* Assets List Section */}
                <div className="ativos-section-header">
                  <span className="ativos-title">ATIVOS</span>
                  <span className="ativos-view-all" onClick={() => setCurrentTab('activity')}>Ver todos</span>
                </div>

                <div className="ativos-list">
                  {/* ShiftPay Ledger Wallet (Off-chain bank balance) */}
                  {realUserId && (
                    <div className="ativo-card" style={{ cursor: 'default', background: 'rgba(0, 229, 163, 0.02)', border: '1px solid rgba(0, 229, 163, 0.08)' }}>
                      <div className="ativo-left">
                        <div className="ativo-logo-circle" style={{ background: 'rgba(0, 229, 163, 0.08)', border: '1px solid rgba(0, 229, 163, 0.15)', color: 'var(--color-mint)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Shield size={16} />
                        </div>
                        <div>
                          <span className="ativo-name" style={{ color: '#fff', fontWeight: 'bold' }}>Conta ShiftPay (Ledger)</span>
                          <span className="ativo-symbol">{ledgerBalance.available.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} USD</span>
                        </div>
                      </div>
                      <div className="ativo-right">
                        <span className="ativo-price" style={{ color: 'var(--color-mint)', fontWeight: 'bold' }}>$ {ledgerBalance.available.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        <span className="ativo-change up" style={{ color: 'var(--color-mint)', fontSize: '10px' }}>OFF-CHAIN</span>
                      </div>
                    </div>
                  )}

                  {/* TRON USDT Card */}
                  <div className="ativo-card" style={{ cursor: 'default' }}>
                    <div className="ativo-left">
                      <div className="ativo-logo-circle" style={{ background: 'rgba(38, 161, 123, 0.08)', border: '1px solid rgba(38, 161, 123, 0.15)', color: '#26a17b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <UsdtIcon size={16} />
                      </div>
                      <div>
                        <span className="ativo-name">USDT (TRON)</span>
                        <span className="ativo-symbol">{(userWallet.usdtBalance || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} USDT</span>
                      </div>
                    </div>
                    <div className="ativo-right">
                      <span className="ativo-price">$ {(userWallet.usdtBalance || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      <span className="ativo-change up" style={{ color: 'var(--color-mint)', fontSize: '10px' }}>TRC-20</span>
                    </div>
                  </div>

                  {/* Solana USDT Card */}
                  <div className="ativo-card" style={{ cursor: 'default' }}>
                    <div className="ativo-left">
                      <div className="ativo-logo-circle" style={{ background: 'rgba(38, 161, 123, 0.08)', border: '1px solid rgba(38, 161, 123, 0.15)', color: '#26a17b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <UsdtIcon size={16} />
                      </div>
                      <div>
                        <span className="ativo-name">USDT (Solana)</span>
                        <span className="ativo-symbol">{(userWallet.usdtSolBalance || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} USDT</span>
                      </div>
                    </div>
                    <div className="ativo-right">
                      <span className="ativo-price">$ {(userWallet.usdtSolBalance || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      <span className="ativo-change up" style={{ color: 'var(--color-mint)', fontSize: '10px' }}>SPL</span>
                    </div>
                  </div>

                  {/* Base USDT Card */}
                  <div className="ativo-card" style={{ cursor: 'default' }}>
                    <div className="ativo-left">
                      <div className="ativo-logo-circle" style={{ background: 'rgba(38, 161, 123, 0.08)', border: '1px solid rgba(38, 161, 123, 0.15)', color: '#26a17b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <UsdtIcon size={16} />
                      </div>
                      <div>
                        <span className="ativo-name">USDT (Base)</span>
                        <span className="ativo-symbol">{(userWallet.usdtBaseBalance || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} USDT</span>
                      </div>
                    </div>
                    <div className="ativo-right">
                      <span className="ativo-price">$ {(userWallet.usdtBaseBalance || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      <span className="ativo-change up" style={{ color: 'var(--color-mint)', fontSize: '10px' }}>ERC-20 L2</span>
                    </div>
                  </div>

                  {/* Ethereum USDT Card */}
                  <div className="ativo-card" style={{ cursor: 'default' }}>
                    <div className="ativo-left">
                      <div className="ativo-logo-circle" style={{ background: 'rgba(38, 161, 123, 0.08)', border: '1px solid rgba(38, 161, 123, 0.15)', color: '#26a17b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <UsdtIcon size={16} />
                      </div>
                      <div>
                        <span className="ativo-name">USDT (Ethereum)</span>
                        <span className="ativo-symbol">{(userWallet.usdtEthBalance || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} USDT</span>
                      </div>
                    </div>
                    <div className="ativo-right">
                      <span className="ativo-price">$ {(userWallet.usdtEthBalance || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      <span className="ativo-change up" style={{ color: 'var(--color-mint)', fontSize: '10px' }}>ERC-20 L1</span>
                    </div>
                  </div>

                  {/* Native TRX Card */}
                  <div className="ativo-card" onClick={() => alert(`Você tem ${(userWallet.trxBalance || 0).toFixed(2)} TRX para taxas de rede na TRON.`)}>
                    <div className="ativo-left">
                      <div className="ativo-logo-circle" style={{ background: 'rgba(235, 0, 40, 0.08)', border: '1px solid rgba(235, 0, 40, 0.15)', color: '#eb0028', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <TronIcon size={16} />
                      </div>
                      <div>
                        <span className="ativo-name">TRON (TRX)</span>
                        <span className="ativo-symbol">{(userWallet.trxBalance || 0).toFixed(2)} TRX</span>
                      </div>
                    </div>
                    <div className="ativo-right">
                      <span className="ativo-price">$ {((userWallet.trxBalance || 0) * 0.12).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      <span className="ativo-change up" style={{ color: '#eb0028', fontSize: '10px' }}>Taxas TRON</span>
                    </div>
                  </div>

                  {/* Native SOL Card */}
                  <div className="ativo-card" onClick={() => alert(`Você tem ${(userWallet.solBalance || 0).toFixed(4)} SOL para taxas de rede na Solana.`)}>
                    <div className="ativo-left">
                      <div className="ativo-logo-circle" style={{ background: 'rgba(20, 241, 149, 0.08)', border: '1px solid rgba(20, 241, 149, 0.15)', color: '#14f195', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <SolanaIcon size={16} />
                      </div>
                      <div>
                        <span className="ativo-name">Solana (SOL)</span>
                        <span className="ativo-symbol">{(userWallet.solBalance || 0).toFixed(4)} SOL</span>
                      </div>
                    </div>
                    <div className="ativo-right">
                      <span className="ativo-price">$ {((userWallet.solBalance || 0) * 150).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      <span className="ativo-change up" style={{ color: '#14f195', fontSize: '10px' }}>Taxas SOL</span>
                    </div>
                  </div>

                  {/* Native ETH Card */}
                  <div className="ativo-card" onClick={() => alert(`Você tem ${(userWallet.ethBalance || 0).toFixed(4)} ETH na Base e ${(userWallet.ethMainnetBalance || 0).toFixed(4)} ETH no Ethereum.`)}>
                    <div className="ativo-left">
                      <div className="ativo-logo-circle" style={{ background: 'rgba(98, 126, 234, 0.08)', border: '1px solid rgba(98, 126, 234, 0.15)', color: '#627eea', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <EthereumIcon size={16} />
                      </div>
                      <div>
                        <span className="ativo-name">Ethereum (ETH)</span>
                        <span className="ativo-symbol">{((userWallet.ethBalance || 0) + (userWallet.ethMainnetBalance || 0)).toFixed(4)} ETH</span>
                      </div>
                    </div>
                    <div className="ativo-right">
                      <span className="ativo-price">$ {(((userWallet.ethBalance || 0) + (userWallet.ethMainnetBalance || 0)) * 3400).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      <span className="ativo-change up" style={{ color: '#627eea', fontSize: '10px' }}>Taxas L1/L2</span>
                    </div>
                  </div>
                </div>

                {/* Manual Faucet Sync Helper */}
                <div style={{ display: 'flex', justifyContent: 'center', marginTop: '24px', gap: '12px' }}>
                  <button 
                    onClick={onRefreshAll} 
                    style={{ background: 'transparent', border: 'none', color: '#8c8e8d', fontSize: '10px', textDecoration: 'underline', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                  >
                    <RefreshCw size={10} className={(balanceLoading || loadingLedger) ? "spin-animation" : ""} />
                    Reatualizar Saldos
                  </button>
                </div>
              </div>
            );
          })()}

          {/* TAB 2: CARTÃO (MANAGEMENT SYSTEM) */}
          {currentTab === 'card' && (
            <div className="tab-slide-fade">
              <RainCardPanel 
                userWallet={userWallet}
                logAction={wrappedLogAction}
              />
            </div>
          )}

          {/* TAB 3: SWAP/BRIDGE (UNIFIED SYSTEM) */}
          {currentTab === 'swap' && (
            <div className="tab-slide-fade">
              <BridgePanel 
                isOpen={true}
                onClose={() => setCurrentTab('home')}
                userWallet={userWallet}
                logAction={wrappedLogAction}
                inline={true}
                baseRpc={baseRpc}
                baseUsdtContract={baseUsdtContract}
                ethereumRpc={ethereumRpc}
                ethereumUsdtContract={ethereumUsdtContract}
                rpcUrl={rpcUrl}
                usdtContract={usdtContract}
                solanaRpc={solanaRpc}
                solanaUsdtMint={solanaUsdtMint}
                solanaFeePayerPrivateKey={solanaFeePayerPrivateKey}
                isGaslessEnabled={isGaslessEnabled}
              />
            </div>
          )}

          {/* TAB 4: CONSOLIDATED REAL-TIME HISTORY */}
          {currentTab === 'activity' && (
            <div className="tab-slide-fade" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <div>
                <h2 style={{ fontSize: '20px', fontWeight: 800, fontFamily: 'var(--font-display)', marginBottom: '4px' }}>Minhas Transações</h2>
                <p style={{ fontSize: '12px', color: 'var(--color-text-gray)', marginBottom: '12px', lineHeight: '1.4' }}>Histórico consolidado de transações contábeis do cartão e transferências on-chain.</p>
              </div>

              {/* SECTION 1: LEDGER TRANSACTION HISTORY (OFF-CHAIN) */}
              {realUserId && (
                <div>
                  <h3 style={{ fontSize: '12px', fontWeight: 'bold', color: 'var(--color-mint)', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: '10px' }}>Cartão Visa & Ledger (Off-Chain)</h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {ledgerTransactions.length === 0 ? (
                      <div style={{ textAlign: 'center', padding: '24px 0', color: '#8c8e8d', background: 'rgba(255,255,255,0.01)', border: '1px solid rgba(255,255,255,0.03)', borderRadius: '14px', fontSize: '11px' }}>
                        Nenhuma movimentação contábil no Ledger de cartões.
                      </div>
                    ) : (
                      ledgerTransactions.map((lt: any) => {
                        const isNegative = lt.impact < 0;
                        const dateStr = new Date(lt.timestamp).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
                        return (
                          <div key={lt.id} className="ativo-card" style={{ cursor: 'default' }}>
                            <div className="ativo-left">
                              <div className="ativo-logo-circle" style={{ color: isNegative ? 'var(--color-red)' : 'var(--color-mint)', background: isNegative ? 'rgba(255, 51, 68, 0.05)' : 'rgba(0, 229, 163, 0.05)' }}>
                                {isNegative ? '↑' : '↓'}
                              </div>
                              <div>
                                <span className="ativo-name" style={{ fontWeight: 600 }}>{lt.description}</span>
                                <span className="ativo-symbol">{dateStr} • Ledger ID: {lt.id}</span>
                              </div>
                            </div>
                            <div className="ativo-right">
                              <span className="ativo-price" style={{ color: isNegative ? '#ffffff' : 'var(--color-mint)', fontWeight: 600 }}>
                                {isNegative ? '-' : '+'}${Math.abs(lt.impact).toFixed(2)}
                              </span>
                              <span className="ativo-change" style={{ fontSize: '9px', color: '#8c8e8d' }}>USD</span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* SECTION 2: WEB3 TRANSACTION HISTORY (ON-CHAIN) */}
              <div>
                <h3 style={{ fontSize: '12px', fontWeight: 'bold', color: '#ff6600', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: '10px', marginTop: realUserId ? '14px' : '0' }}>Carteiras Cripto (On-Chain)</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {userTxs.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '24px 0', color: 'var(--color-text-muted)', background: 'rgba(255,255,255,0.01)', border: '1px solid rgba(255,255,255,0.03)', borderRadius: '14px', fontSize: '11px' }}>
                      Nenhuma transação on-chain registrada.
                    </div>
                  ) : (
                    userTxs.map((tx) => {
                      const isSend = 
                        tx.from === userWallet.address || 
                        tx.from === userWallet.solAddress || 
                        tx.from === userWallet.baseAddress;
                      const dateStr = new Date(tx.timestamp).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
                      
                      let scanUrl = '#';
                      if (tx.chain === 'TRON') scanUrl = `https://nile.tronscan.org/#/transaction/${tx.hash}`;
                      else if (tx.chain === 'SOLANA') scanUrl = `https://solscan.io/tx/${tx.hash}?cluster=devnet`;
                      else if (tx.chain === 'BASE') scanUrl = `https://sepolia.basescan.org/tx/${tx.hash}`;

                      return (
                        <a 
                          key={tx.hash}
                          href={scanUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="ativo-card"
                          style={{ textDecoration: 'none', color: '#fff' }}
                        >
                          <div className="ativo-left">
                            <div className="ativo-logo-circle" style={{ color: isSend ? 'var(--color-red)' : '#34c759' }}>
                              {isSend ? '↑' : '↓'}
                            </div>
                            <div>
                              <span className="ativo-name">{isSend ? `Envio ${tx.token}` : `Recebimento ${tx.token}`}</span>
                              <span className="ativo-symbol">{dateStr} • {tx.chain}</span>
                            </div>
                          </div>
                          <div className="ativo-right">
                            <span className="ativo-price" style={{ color: isSend ? '#ffffff' : '#34c759' }}>
                              {isSend ? '-' : '+'}{tx.amount.toFixed(2)} {tx.token}
                            </span>
                            {tx.fee > 0 && (
                              <span className="ativo-symbol" style={{ fontSize: '9px' }}>taxa: {tx.fee.toFixed(4)}</span>
                            )}
                          </div>
                        </a>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: UNIFIED PROFILE SETTINGS */}
          {currentTab === 'profile' && (
            <div className="tab-slide-fade" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <div style={{ 
                background: 'rgba(255,255,255,0.015)', 
                border: '1px solid rgba(255,255,255,0.04)', 
                borderRadius: '24px', 
                padding: '20px', 
                textAlign: 'center'
              }}>
                <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: 'rgba(255, 102, 0, 0.08)', border: '1px solid rgba(255, 102, 0, 0.2)', display: 'flex', alignItems: 'center', margin: '0 auto 12px auto', color: '#ff6600', justifyContent: 'center', fontSize: '18px', fontWeight: 'bold' }}>
                  {userWallet.email ? userWallet.email.charAt(0).toUpperCase() : 'U'}
                </div>
                <div style={{ fontSize: '11px', color: '#8c8e8d', marginBottom: '4px' }}>Conectado via Privy</div>
                <div style={{ fontSize: '15px', fontWeight: 700, color: '#fff', wordBreak: 'break-all' }}>{userWallet.email || 'Usuário Web3'}</div>
              </div>

              {/* Private Keys Reveal section */}
              <div style={{ background: 'rgba(255,255,255,0.015)', border: '1px solid rgba(255,255,255,0.04)', borderRadius: '24px', padding: '20px' }}>
                <h4 style={{ fontSize: '13px', fontWeight: 800, color: 'white', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '14px' }}>Minhas Chaves Privadas</h4>
                
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {(['TRON', 'SOLANA', 'BASE', 'ETHEREUM'] as const).map((ch) => {
                    const addrMap = {
                      TRON: userWallet.address,
                      SOLANA: userWallet.solAddress || '',
                      BASE: userWallet.baseAddress || '',
                      ETHEREUM: userWallet.baseAddress || ''
                    };
                    const keyMap = {
                      TRON: userWallet.privateKey,
                      SOLANA: userWallet.solPrivateKey || '',
                      BASE: userWallet.basePrivateKey || '',
                      ETHEREUM: userWallet.basePrivateKey || ''
                    };
                    const address = addrMap[ch];
                    const privKey = keyMap[ch];

                    return (
                      <div key={ch} style={{ padding: '12px', background: 'rgba(0,0,0,0.15)', borderRadius: '16px', border: '1px solid rgba(255,255,255,0.02)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                          <span style={{ fontSize: '11px', fontWeight: 700, color: '#ff6600' }}>{ch} Wallet</span>
                          <span style={{ fontSize: '10px', color: '#8c8e8d', fontFamily: 'var(--font-mono)' }}>{truncateAddress(address)}</span>
                        </div>

                        {revealedPrivateKeyChain === ch ? (
                          <div 
                            style={{ display: 'flex', gap: '8px', alignItems: 'center', background: 'rgba(255, 51, 68, 0.05)', padding: '8px 12px', borderRadius: '10px', border: '1px solid rgba(255, 51, 68, 0.15)' }}
                            onClick={() => {
                              navigator.clipboard.writeText(privKey);
                              logAction('success', `Chave privada ${ch} copiada.`);
                            }}
                          >
                            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'white', wordBreak: 'break-all', flex: 1, cursor: 'pointer' }}>{privKey.substring(0, 16)}... (Copiar)</span>
                            <button 
                              onClick={(e) => { e.stopPropagation(); setRevealedPrivateKeyChain(null); }}
                              style={{ background: 'none', border: 'none', color: '#ff3344', cursor: 'pointer', fontSize: '10px', fontWeight: 'bold' }}
                            >
                              Fechar
                            </button>
                          </div>
                        ) : (
                          <button 
                            onClick={() => {
                              const confirmReveal = confirm(`🚨 CUIDADO: Revelar a chave privada de ${ch} expõe seus fundos. Nunca a compartilhe. Deseja revelar?`);
                              if (confirmReveal) setRevealedPrivateKeyChain(ch);
                            }}
                            style={{ width: '100%', height: '32px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '10px', color: '#ffffff', fontSize: '11px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                          >
                            <Eye size={12} />
                            <span>Revelar Chave Privada</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* RPC & Network settings link */}
              {userWallet.email === 'lucas@simoes.tec.br' ? (
                <div style={{ background: 'rgba(0, 229, 163, 0.03)', border: '1px solid rgba(0, 229, 163, 0.15)', borderRadius: '24px', padding: '28px', textAlign: 'center', marginTop: '10px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px' }}>
                  <span style={{ fontSize: '24px' }}>⚙️</span>
                  <div>
                    <span style={{ fontSize: '14px', fontWeight: 'bold', color: '#fff', display: 'block', marginBottom: '4px' }}>Painel do Administrador</span>
                    <span style={{ fontSize: '12px', color: '#8c8e8d', lineHeight: '1.5', display: 'block' }}>Você está conectado como o administrador principal. Os controles contábeis, Smart Contracts de garantia e simuladores do sandbox foram movidos para a consola separada.</span>
                  </div>
                  <button 
                    onClick={() => {
                      window.history.pushState({}, '', '/admin');
                      window.dispatchEvent(new PopStateEvent('popstate'));
                    }}
                    className="kast-action-btn"
                    style={{ background: 'var(--color-primary)', color: '#000', border: 'none', padding: '12px 24px', borderRadius: '12px', fontSize: '13px', fontWeight: 700, cursor: 'pointer', transition: 'all 0.2s', width: '100%', maxWidth: '220px' }}
                  >
                    Acessar Backoffice ShiftPay
                  </button>
                </div>
              ) : (
                <div style={{ background: 'rgba(255,255,255,0.015)', border: '1px solid rgba(255,255,255,0.04)', borderRadius: '24px', padding: '24px', textAlign: 'center', marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <span style={{ fontSize: '12px', fontWeight: 'bold', color: 'rgba(255,255,255,0.85)' }}>Ajustes de Conta</span>
                  <span style={{ fontSize: '11px', color: '#8c8e8d', lineHeight: '1.4' }}>As configurações e chaves técnicas do sistema são gerenciadas exclusivamente pela equipe de tesouraria ShiftPay.</span>
                </div>
              )}

              <button 
                onClick={onLogout}
                style={{ width: '100%', height: '52px', background: 'rgba(255, 51, 68, 0.08)', color: '#ff3344', border: '1px solid rgba(255, 51, 68, 0.15)', borderRadius: '16px', fontWeight: 700, fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', transition: 'all 0.2s', marginBottom: '16px' }}
              >
                Desconectar Carteira / Sair
              </button>
            </div>
          )}

        </div>

        {/* BOTTOM TAB BAR NAVIGATION — 5 Tabs: Home, Cartão, Swap, Atividade, Perfil */}
        <nav className="kast-bottom-nav">
          <button className={`kast-nav-item ${currentTab === 'home' ? 'active' : ''}`} onClick={() => setCurrentTab('home')}>
            <Home size={20} />
            <span className="kast-nav-text">Home</span>
            {currentTab === 'home' && <div className="kast-nav-dot" />}
          </button>

          <button className={`kast-nav-item ${currentTab === 'card' ? 'active' : ''}`} onClick={() => setCurrentTab('card')}>
            <CreditCard size={20} />
            <span className="kast-nav-text">Cartão</span>
            {currentTab === 'card' && <div className="kast-nav-dot" />}
          </button>



          <button className={`kast-nav-item ${currentTab === 'activity' ? 'active' : ''}`} onClick={() => setCurrentTab('activity')}>
            <History size={20} />
            <span className="kast-nav-text">Atividade</span>
            {currentTab === 'activity' && <div className="kast-nav-dot" />}
          </button>

          <button className={`kast-nav-item ${currentTab === 'profile' ? 'active' : ''}`} onClick={() => setCurrentTab('profile')}>
            <User size={20} />
            <span className="kast-nav-text">Perfil</span>
            {currentTab === 'profile' && <div className="kast-nav-dot" />}
          </button>
        </nav>

        {/* DRAWER 1: DEPOSIT / RECEIVE DRAWER */}
        {showReceiveDrawer && (
          <div className="kast-drawer-overlay" onClick={() => setShowReceiveDrawer(false)}>
            <div className="kast-drawer" onClick={(e) => e.stopPropagation()}>
              <div className="kast-drawer-handle" />
              <div className="kast-drawer-header">
                <h3 className="kast-drawer-title">Seu Endereço</h3>
                <button className="kast-drawer-close" onClick={() => setShowReceiveDrawer(false)}>
                  <X size={16} />
                </button>
              </div>
              <ReceiveModal 
                isOpen={true}
                onClose={() => setShowReceiveDrawer(false)}
                userWallet={userWallet}
                inline={true}
              />
            </div>
          </div>
        )}

        {/* DRAWER 2: DETAILED TRANSACTIONS LIST DRAWER */}
        {showTxsDrawer && (
          <div className="kast-drawer-overlay" onClick={() => setShowTxsDrawer(false)}>
            <div className="kast-drawer" onClick={(e) => e.stopPropagation()}>
              <div className="kast-drawer-handle" />
              <div className="kast-drawer-header">
                <h3 className="kast-drawer-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <History size={18} style={{ color: 'var(--color-mint)' }} />
                  <span>Histórico Consolidado</span>
                </h3>
                <button className="kast-drawer-close" onClick={() => setShowTxsDrawer(false)}>
                  <X size={16} />
                </button>
              </div>
              
              <div className="kast-logs-content" style={{ maxHeight: '420px', background: '#050605', border: '1px solid var(--border-fine)' }}>
                {userTxs.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--color-text-muted)' }}>
                    Nenhuma transação registrada.
                  </div>
                ) : (
                  userTxs.map((tx) => {
                    const isSend = 
                      tx.from === userWallet.address || 
                      tx.from === userWallet.solAddress || 
                      tx.from === userWallet.baseAddress;
                    const dateStr = new Date(tx.timestamp).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
                    
                    let scanUrl = '#';
                    if (tx.chain === 'TRON') scanUrl = `https://nile.tronscan.org/#/transaction/${tx.hash}`;
                    else if (tx.chain === 'SOLANA') scanUrl = `https://solscan.io/tx/${tx.hash}?cluster=devnet`;
                    else if (tx.chain === 'BASE') scanUrl = `https://sepolia.basescan.org/tx/${tx.hash}`;

                    return (
                      <a 
                        key={tx.hash}
                        href={scanUrl}
                        target="_blank"
                        rel="noreferrer"
                        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px', background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-fine)', borderRadius: '14px', textDecoration: 'none', color: '#fff', transition: 'var(--transition-fast)' }}
                        onMouseEnter={(e) => e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)'}
                        onMouseLeave={(e) => e.currentTarget.style.borderColor = 'var(--border-fine)'}
                      >
                        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                          <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: isSend ? 'rgba(255,51,68,0.08)' : 'rgba(0,229,163,0.08)', color: isSend ? 'var(--color-red)' : 'var(--color-mint)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            {isSend ? <ArrowUpRight size={14} /> : <ArrowDownLeft size={14} />}
                          </div>
                          <div>
                            <div style={{ fontSize: '11px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                              {tx.chain === 'TRON' && <TronIcon size={12} />}
                              {tx.chain === 'SOLANA' && <SolanaIcon size={12} />}
                              {tx.chain === 'BASE' && <BaseIcon size={12} />}
                              <span className={`kast-tx-badge ${tx.chain.toLowerCase()}`}>{tx.chain}</span>
                              <span style={{ color: '#fff' }}>{isSend ? 'Envio' : 'Depósito'}</span>
                            </div>
                            <div style={{ fontSize: '9px', color: 'var(--color-text-muted)', marginTop: '2px' }}>{dateStr}</div>
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: '13px', fontWeight: 800, color: isSend ? '#fff' : 'var(--color-mint)' }}>
                            {isSend ? '-' : '+'}{tx.amount.toFixed(2)} {tx.token}
                          </div>
                          {tx.fee > 0 && (
                            <div style={{ fontSize: '8px', color: 'var(--color-text-muted)' }}>taxa: {tx.fee.toFixed(5)}</div>
                          )}
                        </div>
                      </a>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* DRAWER 3: TECHNICAL LOGS CONSOLE (Toggled via Notification Bell icon) */}
        {showLogsDrawer && (
          <div className="kast-drawer-overlay" onClick={() => setShowLogsDrawer(false)}>
            <div className="kast-drawer kast-logs-drawer" onClick={(e) => e.stopPropagation()}>
              <div className="kast-drawer-handle" />
              <div className="kast-drawer-header">
                <h3 className="kast-logs-title">
                  <Terminal size={14} />
                  <span>Technical Web3 Console Logs</span>
                </h3>
                <button className="kast-drawer-close" onClick={() => setShowLogsDrawer(false)}>
                  <X size={16} />
                </button>
              </div>
              <div style={{ marginBottom: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '9px', color: 'var(--color-text-muted)' }}>Depuração em tempo real de requisições e assinaturas on-chain</span>
                <button onClick={onClearLogs} style={{ background: 'transparent', border: 'none', color: 'var(--color-mint)', fontSize: '10px', cursor: 'pointer', textDecoration: 'underline' }}>Limpar Logs</button>
              </div>
              <LogsConsole logs={logs} onClear={onClearLogs} inline={true} />
            </div>
          </div>
        )}

        {/* DRAWER 4: AVATAR / PROFILE MENU DRAWER */}
        {showAvatarDrawer && (
          <div className="kast-drawer-overlay" onClick={() => setShowAvatarDrawer(false)}>
            <div className="kast-drawer" onClick={(e) => e.stopPropagation()}>
              <div className="kast-drawer-handle" />
              <div className="kast-drawer-header">
                <h3 className="kast-drawer-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <div className="kast-avatar" style={{ width: '28px', height: '28px', fontSize: '12px', cursor: 'default' }}>
                    {userWallet.email ? userWallet.email.charAt(0).toUpperCase() : 'U'}
                  </div>
                  <span>Opções de Conta</span>
                </h3>
                <button className="kast-drawer-close" onClick={() => setShowAvatarDrawer(false)}>
                  <X size={16} />
                </button>
              </div>

              <div style={{ padding: '8px 4px 16px 4px' }}>
                <div style={{ 
                  background: 'rgba(255,255,255,0.02)', 
                  border: '1px solid var(--border-fine)', 
                  borderRadius: '14px', 
                  padding: '16px', 
                  marginBottom: '20px',
                  textAlign: 'center'
                }}>
                  <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginBottom: '4px' }}>
                    Conectado via Privy
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 700, color: '#fff', wordBreak: 'break-all' }}>
                    {userWallet.email || 'Usuário Web3'}
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <button 
                    className="kast-action-btn"
                    onClick={() => {
                      setCurrentTab('profile');
                      setShowAvatarDrawer(false);
                    }}
                    style={{ 
                      width: '100%', 
                      height: '48px', 
                      background: 'rgba(255, 255, 255, 0.05)', 
                      color: '#fff', 
                      borderRadius: '12px', 
                      fontWeight: 600, 
                      fontSize: '13px', 
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      transition: 'all 0.2s'
                    }}
                  >
                    <Wallet size={16} style={{ color: 'var(--color-mint)' }} />
                    Visualizar Minhas Contas
                  </button>

                  <button 
                    className="kast-action-btn"
                    onClick={() => {
                      setCurrentTab('profile');
                      setShowAvatarDrawer(false);
                    }}
                    style={{ 
                      width: '100%', 
                      height: '48px', 
                      background: 'rgba(255, 255, 255, 0.05)', 
                      color: '#fff', 
                      borderRadius: '12px', 
                      fontWeight: 600, 
                      fontSize: '13px', 
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      transition: 'all 0.2s'
                    }}
                  >
                    <SettingsIcon size={16} style={{ color: 'var(--color-mint)' }} />
                    Ir para Ajustes & Redes
                  </button>

                  <div style={{ height: '1px', background: 'var(--border-fine)', margin: '8px 0' }} />

                  <button 
                    className="kast-action-btn"
                    onClick={() => {
                      setShowAvatarDrawer(false);
                      onLogout();
                    }}
                    style={{ 
                      width: '100%', 
                      height: '48px', 
                      background: 'rgba(255, 51, 68, 0.1)', 
                      color: 'var(--color-red)', 
                      borderRadius: '12px', 
                      fontWeight: 700, 
                      fontSize: '13px', 
                      border: '1px solid rgba(255, 51, 68, 0.2)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      transition: 'all 0.2s'
                    }}
                  >
                    Desconectar Carteira / Sair
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* DRAWER 5: RAIN VISA CARD MANAGEMENT DRAWER */}
        {showRainCardDrawer && (
          <div className="kast-drawer-overlay" onClick={() => setShowRainCardDrawer(false)}>
            <div className="kast-drawer" onClick={(e) => e.stopPropagation()} style={{ background: 'var(--bg-dark-app)' }}>
              <div className="kast-drawer-handle" />
              <div className="kast-drawer-header">
                <h3 className="kast-drawer-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <CreditCard size={18} style={{ color: 'var(--color-mint)' }} />
                  <span>Cartão Visa ShiftPay</span>
                </h3>
                <button className="kast-drawer-close" onClick={() => setShowRainCardDrawer(false)}>
                  <X size={16} />
                </button>
              </div>
              <div style={{ padding: '8px 4px 16px 4px', maxHeight: '520px', overflowY: 'auto' }}>
                <RainCardPanel 
                  userWallet={userWallet}
                  logAction={wrappedLogAction}
                />
              </div>
            </div>
          </div>
        )}

        {/* DRAWER 6: SEND USDT / ENVIAR DRAWER */}
        {showSendDrawer && (
          <div className="kast-drawer-overlay" onClick={() => setShowSendDrawer(false)}>
            <div className="kast-drawer" onClick={(e) => e.stopPropagation()} style={{ background: 'var(--bg-dark-app)' }}>
              <div className="kast-drawer-handle" />
              <div className="kast-drawer-header">
                <h3 className="kast-drawer-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <ArrowUpRight size={18} style={{ color: 'var(--color-mint)' }} />
                  <span>Enviar Cripto</span>
                </h3>
                <button className="kast-drawer-close" onClick={() => setShowSendDrawer(false)}>
                  <X size={16} />
                </button>
              </div>
              <div style={{ padding: '8px 4px 16px 4px', maxHeight: '520px', overflowY: 'auto' }}>
                <SendModal 
                  isOpen={true}
                  onClose={() => setShowSendDrawer(false)}
                  userWallet={userWallet}
                  onTransfer={handleInterceptTransfer}
                  logAction={wrappedLogAction}
                  inline={true}
                  rpcUrl={rpcUrl}
                  usdtContract={usdtContract}
                  solanaRpc={solanaRpc}
                  solanaUsdtMint={solanaUsdtMint}
                  baseRpc={baseRpc}
                  baseUsdtContract={baseUsdtContract}
                  isGaslessEnabled={isGaslessEnabled}
                  initialChain={payChain}
                  initialToken={payToken}
                  onChainChange={(c, t) => { setPayChain(c); setPayToken(t); }}
                />
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
