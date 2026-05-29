import React, { useState } from 'react';
import { 
  ArrowDownLeft, 
  ArrowUpRight, 
  ArrowLeft,
  Copy, 
  Check, 
  History, 
  Terminal,
  RefreshCw,
  Bell,
  Home,
  Wallet,
  Settings as SettingsIcon,
  Eye,
  X,
  Lock,
  ArrowLeftRight,
  CreditCard
} from 'lucide-react';
import type { MockWallet, MockTransaction } from '../utils/tronSim';
import { LogsConsole } from './LogsConsole';
import type { LogEntry } from './LogsConsole';
import { SwapPanel } from './SwapPanel';
import { SettingsPanel } from './SettingsPanel';
import { SendModal } from './SendModal';
import { ReceiveModal } from './ReceiveModal';
import { BridgePanel } from './BridgePanel';
import { RainCardPanel } from './RainCardPanel';
import { TronIcon, SolanaIcon, BaseIcon, EthereumIcon } from './NetworkIcons';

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
  solanaFeePayerAddress: string;
  solanaFeePayerBalance: number;
  regenerateFeePayer: () => string;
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

type TabType = 'home' | 'accounts' | 'pay' | 'bridge' | 'swap' | 'settings';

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
        <span className="karta-balance-integer">{Number(integerPart).toLocaleString()}</span>
        <span className="karta-balance-decimals">.{decimalPart}</span>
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
  solanaFeePayerAddress,
  solanaFeePayerBalance,
  regenerateFeePayer,
  onSwap,
  logAction,
  onTransfer,
}) => {
  const [currentTab, setCurrentTab] = useState<TabType>('home');
  const [copiedAddress, setCopiedAddress] = useState<string | null>(null);
  const [showLogsDrawer, setShowLogsDrawer] = useState(false);
  const [showTxsDrawer, setShowTxsDrawer] = useState(false);
  const [showReceiveDrawer, setShowReceiveDrawer] = useState(false);
  const [revealedPrivateKeyChain, setRevealedPrivateKeyChain] = useState<'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM' | null>(null);
  const [showAvatarDrawer, setShowAvatarDrawer] = useState(false);
  const [showRainCardDrawer, setShowRainCardDrawer] = useState(false);
  // Lifted Pay tab state so the selected chain/token persists across tab switches
  const [payChain, setPayChain] = useState<'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM' | undefined>(undefined);
  const [payToken, setPayToken] = useState<'USDT' | 'TRX' | 'SOL' | 'ETH' | undefined>(undefined);

  // Total balance summation
  const totalUsdt = 
    userWallet.usdtBalance + 
    (userWallet.usdtSolBalance || 0) + 
    (userWallet.usdtBaseBalance || 0) +
    (userWallet.usdtEthBalance || 0);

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

  const handleCopy = (address: string, chain: string) => {
    if (!address || address === 'Não derivada') return;
    navigator.clipboard.writeText(address);
    setCopiedAddress(chain);
    logAction('success', `Endereço ${chain} copiado com sucesso.`);
    setTimeout(() => setCopiedAddress(null), 2000);
  };

  const truncateAddress = (addr: string) => {
    if (!addr || addr === 'Não derivada') return '';
    return `${addr.substring(0, 8)}...${addr.substring(addr.length - 8)}`;
  };

  // Faucet rewards button logic removed as requested

  return (
    <div className="kast-backdrop">
      {/* Phone Mockup Frame / Widescreen App Container */}
      <div className="kast-phone-frame kast-widescreen-frame">
        {/* Dynamic Island Notch */}
        <div className="kast-dynamic-island"></div>

        {/* Desktop Sidebar (Visible on screens > 1024px) */}
        <aside className="desktop-sidebar">
          {/* Brand Logo */}
          <div className="sidebar-brand" style={{ padding: '20px 24px', display: 'flex', alignItems: 'center', justifyContent: 'flex-start', borderBottom: '1px solid rgba(255, 255, 255, 0.03)', marginBottom: '16px', gap: '8px' }}>
            <img src="/logo.png" alt="ShiftPay Logo" style={{ height: '28px', objectFit: 'contain' }} />
          </div>

          {/* Mini-Widget Profile */}
          <div className="sidebar-profile" onClick={() => setShowAvatarDrawer(true)} title="Opções de Conta">
            <div className="sidebar-avatar">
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
              className={`sidebar-nav-item ${currentTab === 'accounts' ? 'active' : ''}`} 
              onClick={() => setCurrentTab('accounts')}
            >
              <Wallet size={18} />
              <span>Contas</span>
            </button>
            <button 
              className={`sidebar-nav-item ${currentTab === 'pay' ? 'active' : ''}`} 
              onClick={() => setCurrentTab('pay')}
            >
              <ArrowUpRight size={18} />
              <span>Pay</span>
            </button>
            <button 
              className={`sidebar-nav-item ${currentTab === 'bridge' ? 'active' : ''}`} 
              onClick={() => setCurrentTab('bridge')}
            >
              <ArrowLeftRight size={18} />
              <span>Ponte (Bridge)</span>
            </button>
             {/* Ocultei a funcionalidade de Swap conforme solicitação estratégica (gás é 100% patrocinado e opera apenas USDT) */}
             {/*
             <button 
               className={`sidebar-nav-item ${currentTab === 'swap' ? 'active' : ''}`} 
               onClick={() => setCurrentTab('swap')}
             >
               <RefreshCw size={18} className={balanceLoading && currentTab === 'swap' ? "spin-animation" : ""} />
               <span>Swap</span>
             </button>
             */}
             {/* Ocultei a aba de Ajustes conforme solicitação do usuário, já que não há ações operacionais diretas necessárias para o cliente final */}
             {/*
             <button 
               className={`sidebar-nav-item ${currentTab === 'settings' ? 'active' : ''}`} 
               onClick={() => setCurrentTab('settings')}
             >
               <SettingsIcon size={18} />
               <span>Ajustes</span>
             </button>
             */}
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
          
          {/* Header section matching Karta.social */}
          <header className="karta-header">
            {currentTab === 'home' || currentTab === 'accounts' ? (
              <div 
                className="karta-avatar-btn" 
                onClick={() => setShowAvatarDrawer(true)}
                style={{ background: 'transparent', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}
              >
                <img src="/icon.png" alt="ShiftPay Icon" style={{ width: '40px', height: '40px', borderRadius: '12px', objectFit: 'contain' }} />
                <div className="karta-avatar-badge" style={{ bottom: '-4px', right: '-4px' }}>
                  <SettingsIcon size={8} />
                </div>
              </div>
            ) : (
              <button 
                className="karta-avatar-btn" 
                onClick={() => setCurrentTab('home')}
                style={{ background: 'rgba(255, 255, 255, 0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', border: '1px solid rgba(255, 255, 255, 0.1)' }}
              >
                <ArrowLeft size={16} />
              </button>
            )}

            <div className="karta-header-title">
              {currentTab === 'home' || currentTab === 'accounts' ? 'SALDO SHIFTPAY (USDT)' : 
               currentTab === 'pay' ? 'ENVIAR CRIPTO' : 
               currentTab === 'swap' ? 'CÂMBIO / SWAP' : 
               currentTab === 'bridge' ? 'PONTE / BRIDGE' : 
               currentTab === 'settings' ? 'AJUSTES / CONFIGS' : ''}
            </div>

            <button 
              className="karta-chat-btn" 
              onClick={() => setShowLogsDrawer(!showLogsDrawer)}
              title="Mostrar Logs Técnicos"
              style={{ color: logs.some(l => l.type === 'error') ? 'var(--color-red)' : 'var(--color-mint)' }}
            >
              <Bell size={18} />
            </button>
          </header>

          {/* TAB 1: HOME (KARTA STYLE REDESIGN) */}
          {currentTab === 'home' && (() => {
            const userGreeting = userWallet.email ? userWallet.email.split('@')[0] : 'Membro Veloce';

            return (
              <div className="fade-in">
                {/* Fintech Welcome Box */}
                <div className="karta-welcome-box">
                  <h1 className="karta-welcome-title">Olá, {userGreeting}! 👋</h1>
                  <p className="karta-welcome-subtitle">Seja bem-vindo ao banco inteligente multichain.</p>
                </div>

                {/* Balance display exactly like Karta */}
                <div className="karta-balance-container">
                  <div className="karta-balance-row">
                    <span className="karta-balance-symbol">$</span>
                    {balanceLoading ? (
                      <div className="skeleton-loading" style={{ width: '160px', height: '42px', borderRadius: '12px', verticalAlign: 'middle', marginLeft: '6px' }} />
                    ) : (
                      <AnimatedCounter value={totalUsdt} />
                    )}
                  </div>
                </div>

                {/* Premium Mobile-First 4-Button Grid Action Row */}
                <div className="karta-grid-actions">
                  <button className="karta-grid-action-btn" onClick={() => setShowReceiveDrawer(true)}>
                    <div className="karta-grid-action-icon">
                      <ArrowDownLeft size={20} />
                    </div>
                    <span className="karta-grid-action-text">Depositar</span>
                  </button>
                  <button className="karta-grid-action-btn" onClick={() => setCurrentTab('pay')}>
                    <div className="karta-grid-action-icon">
                      <ArrowUpRight size={20} />
                    </div>
                    <span className="karta-grid-action-text">Enviar</span>
                  </button>
                  <button className="karta-grid-action-btn" onClick={() => setCurrentTab('bridge')}>
                    <div className="karta-grid-action-icon">
                      <ArrowLeftRight size={20} />
                    </div>
                    <span className="karta-grid-action-text">Ponte/Bridge</span>
                  </button>
                  <button className="karta-grid-action-btn" onClick={() => setCurrentTab('accounts')}>
                    <div className="karta-grid-action-icon">
                      <CreditCard size={20} />
                    </div>
                    <span className="karta-grid-action-text">Cartão Visa</span>
                  </button>
                </div>

                {/* Visa Virtual & Metal Cards Grid */}
                <div className="karta-cards-grid">
                  <div className="karta-visa-mini-card" onClick={() => setShowRainCardDrawer(true)}>
                    <div className="karta-visa-mini-top">
                      <div className="karta-visa-chip-icon"></div>
                      <span className="karta-visa-mini-status">Virtual</span>
                    </div>
                    <div className="karta-visa-mini-title">Visa Virtual</div>
                  </div>

                  <div className="karta-visa-mini-card" onClick={() => alert("Cartão de Crédito Visa Metal em breve! Aguarde o lançamento oficial da funcionalidade.")}>
                    <div className="karta-visa-mini-top">
                      <div className="karta-visa-chip-icon metal"></div>
                      <span className="karta-visa-mini-status">Metal</span>
                    </div>
                    <div className="karta-visa-mini-title">Visa Metal</div>
                    <div className="karta-visa-padlock-overlay">
                      <Lock size={20} style={{ color: 'var(--color-primary)' }} />
                    </div>
                  </div>
                </div>

                {/* Transactions Row Header */}
                <div className="karta-transactions-title-row">
                  <span className="karta-tx-section-title">Transações</span>
                  <span className="karta-tx-view-all" onClick={() => setShowTxsDrawer(true)}>
                    Ver Todas ({userTxs.length})
                  </span>
                </div>

                {/* Transactions Card Box */}
                <div className="karta-transactions-box">
                  {userTxs.length === 0 ? (
                    <div className="karta-tx-empty-state">
                      <span className="karta-tx-empty-emoji">🧐</span>
                      <div className="karta-tx-empty-title">Nenhum Histórico</div>
                      <div className="karta-tx-empty-desc">
                        Assim que realizar transações, elas aparecerão aqui.
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      {userTxs.slice(0, 3).map((tx) => {
                        const isSend = 
                          tx.from === userWallet.address || 
                          tx.from === userWallet.solAddress || 
                          tx.from === userWallet.baseAddress;
                        const dateStr = new Date(tx.timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' });
                        
                        return (
                          <div 
                            key={tx.hash}
                            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,0.03)' }}
                          >
                            <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                              <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: isSend ? 'rgba(255,51,68,0.08)' : 'rgba(230,255,45,0.08)', color: isSend ? 'var(--color-red)' : 'var(--color-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                {isSend ? '↑' : '↓'}
                              </div>
                              <div>
                                <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#fff' }}>
                                  {isSend ? 'USDT Enviado' : 'USDT Recebido'}
                                </div>
                                <div style={{ fontSize: '10px', color: '#8e8e93', marginTop: '2px' }}>{dateStr} • {tx.chain}</div>
                              </div>
                            </div>
                            <div style={{ textAlign: 'right' }}>
                              <div style={{ fontSize: '14px', fontWeight: 'bold', color: isSend ? '#fff' : '#E6FF2D' }}>
                                {isSend ? '-' : '+'}{tx.amount.toFixed(2)} USDT
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Manual Faucet Sync Helper (kept small below logs) */}
                <div style={{ display: 'flex', justifyContent: 'center', marginTop: '24px', gap: '12px' }}>
                  <button 
                    onClick={handleManualRefresh} 
                    style={{ background: 'transparent', border: 'none', color: '#8e8e93', fontSize: '10px', textDecoration: 'underline', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                  >
                    <RefreshCw size={10} className={balanceLoading ? "spin-animation" : ""} />
                    Sincronizar saldos on-chain
                  </button>
                </div>
              </div>
            );
          })()}

          {/* TAB 2: ACCOUNTS */}
          {currentTab === 'accounts' && (
            <div className="fade-in">
              <h2 style={{ fontSize: '20px', fontWeight: 800, fontFamily: 'var(--font-display)', marginBottom: '18px' }}>Minhas Contas</h2>
              
              <div className="asset-hub-container">
                {/* TRON Asset Row */}
                <div className="asset-row tron">
                  <div className="asset-info">
                    <div className="asset-logo-container tron">
                      <TronIcon size={20} />
                    </div>
                    <div className="asset-meta">
                      <span className="asset-name">TRON Wallet</span>
                      <span className="asset-badge tron">TRC-20</span>
                    </div>
                  </div>
                  
                  <div>
                    <div 
                      className="asset-address-box" 
                      onClick={() => handleCopy(userWallet.address, 'TRON')}
                      title="Clique para copiar o endereço"
                    >
                      <span>{truncateAddress(userWallet.address)}</span>
                      {copiedAddress === 'TRON' ? <Check size={12} style={{ color: 'var(--color-mint)' }} /> : <Copy size={12} style={{ opacity: 0.6 }} />}
                    </div>
                  </div>
                  
                  <div className="asset-financials" style={{ minWidth: '100px', display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                    {balanceLoading ? (
                      <>
                        <div className="skeleton-loading" style={{ width: '60px', height: '18px', borderRadius: '6px', marginBottom: '4px' }} />
                        <div className="skeleton-loading" style={{ width: '85px', height: '14px', borderRadius: '4px' }} />
                      </>
                    ) : (
                      <>
                        <div className="asset-usdt-balance">${userWallet.usdtBalance.toFixed(2)}</div>
                        <div className="asset-gas-info">
                          <span className={`asset-gas-dot ${userWallet.trxBalance < 15 ? 'low' : ''}`} />
                          <span>{userWallet.trxBalance.toFixed(2)} TRX (Gás)</span>
                        </div>
                      </>
                    )}
                  </div>
                  
                  <div className="asset-actions">
                    {revealedPrivateKeyChain === 'TRON' ? (
                      <div 
                        className="asset-key-container"
                        onClick={() => {
                          navigator.clipboard.writeText(userWallet.privateKey);
                          logAction('success', 'Chave privada TRON copiada.');
                        }}
                        title="Passe o mouse para revelar a chave. Clique para copiar."
                      >
                        <span className="asset-key-blur">{userWallet.privateKey.substring(0, 12)}...</span>
                        <Copy size={10} />
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            setRevealedPrivateKeyChain(null);
                          }}
                          style={{ background: 'none', border: 'none', color: '#ff3344', cursor: 'pointer', marginLeft: '6px', fontSize: '10px', fontWeight: 'bold' }}
                        >
                          Fechar
                        </button>
                      </div>
                    ) : (
                      <button 
                        onClick={(e) => {
                          e.stopPropagation();
                          const confirmReveal = confirm("🚨 ATENÇÃO: Nunca compartilhe esta chave privada. Qualquer pessoa com acesso a ela pode roubar todos os seus ativos em TRON. Deseja revelar a chave?");
                          if (confirmReveal) setRevealedPrivateKeyChain('TRON');
                        }}
                        className="asset-reveal-btn"
                      >
                        <Eye size={12} />
                        <span>Revelar Chave</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Solana Asset Row */}
                <div className="asset-row solana">
                  <div className="asset-info">
                    <div className="asset-logo-container solana">
                      <SolanaIcon size={20} />
                    </div>
                    <div className="asset-meta">
                      <span className="asset-name">Solana Wallet</span>
                      <span className="asset-badge solana">SPL</span>
                    </div>
                  </div>
                  
                  <div>
                    <div 
                      className="asset-address-box" 
                      onClick={() => handleCopy(userWallet.solAddress || '', 'Solana')}
                      title="Clique para copiar o endereço"
                    >
                      <span>{truncateAddress(userWallet.solAddress || '')}</span>
                      {copiedAddress === 'Solana' ? <Check size={12} style={{ color: 'var(--color-mint)' }} /> : <Copy size={12} style={{ opacity: 0.6 }} />}
                    </div>
                  </div>
                  
                  <div className="asset-financials" style={{ minWidth: '100px', display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                    {balanceLoading ? (
                      <>
                        <div className="skeleton-loading" style={{ width: '60px', height: '18px', borderRadius: '6px', marginBottom: '4px' }} />
                        <div className="skeleton-loading" style={{ width: '85px', height: '14px', borderRadius: '4px' }} />
                      </>
                    ) : (
                      <>
                        <div className="asset-usdt-balance">${(userWallet.usdtSolBalance || 0).toFixed(2)}</div>
                        <div className="asset-gas-info">
                          <span className={`asset-gas-dot ${userWallet.solBalance < 0.005 ? 'low' : ''}`} />
                          <span>{(userWallet.solBalance || 0).toFixed(4)} SOL (Gás)</span>
                        </div>
                      </>
                    )}
                  </div>
                  
                  <div className="asset-actions">
                    {revealedPrivateKeyChain === 'SOLANA' ? (
                      <div 
                        className="asset-key-container"
                        onClick={() => {
                          if (userWallet.solPrivateKey) {
                            navigator.clipboard.writeText(userWallet.solPrivateKey);
                            logAction('success', 'Chave privada Solana copiada.');
                          }
                        }}
                        title="Passe o mouse para revelar a chave. Clique para copiar."
                      >
                        <span className="asset-key-blur">{userWallet.solPrivateKey ? `${userWallet.solPrivateKey.substring(0, 12)}...` : 'N/A'}</span>
                        <Copy size={10} />
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            setRevealedPrivateKeyChain(null);
                          }}
                          style={{ background: 'none', border: 'none', color: '#ff3344', cursor: 'pointer', marginLeft: '6px', fontSize: '10px', fontWeight: 'bold' }}
                        >
                          Fechar
                        </button>
                      </div>
                    ) : (
                      <button 
                        onClick={(e) => {
                          e.stopPropagation();
                          const confirmReveal = confirm("🚨 ATENÇÃO: Nunca compartilhe esta chave privada. Qualquer pessoa com acesso a ela pode roubar todos os seus ativos em Solana. Deseja revelar a chave?");
                          if (confirmReveal) setRevealedPrivateKeyChain('SOLANA');
                        }}
                        className="asset-reveal-btn"
                      >
                        <Eye size={12} />
                        <span>Revelar Chave</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Base Asset Row */}
                <div className="asset-row base">
                  <div className="asset-info">
                    <div className="asset-logo-container base">
                      <BaseIcon size={20} />
                    </div>
                    <div className="asset-meta">
                      <span className="asset-name">Base EVM Wallet</span>
                      <span className="asset-badge base">ERC-20</span>
                    </div>
                  </div>
                  
                  <div>
                    <div 
                      className="asset-address-box" 
                      onClick={() => handleCopy(userWallet.baseAddress || '', 'Base')}
                      title="Clique para copiar o endereço"
                    >
                      <span>{truncateAddress(userWallet.baseAddress || '')}</span>
                      {copiedAddress === 'Base' ? <Check size={12} style={{ color: 'var(--color-mint)' }} /> : <Copy size={12} style={{ opacity: 0.6 }} />}
                    </div>
                  </div>
                  
                  <div className="asset-financials" style={{ minWidth: '100px', display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                    {balanceLoading ? (
                      <>
                        <div className="skeleton-loading" style={{ width: '60px', height: '18px', borderRadius: '6px', marginBottom: '4px' }} />
                        <div className="skeleton-loading" style={{ width: '85px', height: '14px', borderRadius: '4px' }} />
                      </>
                    ) : (
                      <>
                        <div className="asset-usdt-balance">${(userWallet.usdtBaseBalance || 0).toFixed(2)}</div>
                        <div className="asset-gas-info">
                          <span className={`asset-gas-dot ${userWallet.ethBalance < 0.0005 ? 'low' : ''}`} />
                          <span>{(userWallet.ethBalance || 0).toFixed(4)} ETH (Gás)</span>
                        </div>
                      </>
                    )}
                  </div>
                  
                  <div className="asset-actions">
                    {revealedPrivateKeyChain === 'BASE' ? (
                      <div 
                        className="asset-key-container"
                        onClick={() => {
                          if (userWallet.basePrivateKey) {
                            navigator.clipboard.writeText(userWallet.basePrivateKey);
                            logAction('success', 'Chave privada Base copiada.');
                          }
                        }}
                        title="Passe o mouse para revelar a chave. Clique para copiar."
                      >
                        <span className="asset-key-blur">{userWallet.basePrivateKey ? `${userWallet.basePrivateKey.substring(0, 12)}...` : 'N/A'}</span>
                        <Copy size={10} />
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            setRevealedPrivateKeyChain(null);
                          }}
                          style={{ background: 'none', border: 'none', color: '#ff3344', cursor: 'pointer', marginLeft: '6px', fontSize: '10px', fontWeight: 'bold' }}
                        >
                          Fechar
                        </button>
                      </div>
                    ) : (
                      <button 
                        onClick={(e) => {
                          e.stopPropagation();
                          const confirmReveal = confirm("🚨 ATENÇÃO: Nunca compartilhe esta chave privada. Qualquer pessoa com acesso a ela pode roubar todos os seus ativos em Base. Deseja revelar a chave?");
                          if (confirmReveal) setRevealedPrivateKeyChain('BASE');
                        }}
                        className="asset-reveal-btn"
                      >
                        <Eye size={12} />
                        <span>Revelar Chave</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Ethereum Asset Row */}
                <div className="asset-row ethereum">
                  <div className="asset-info">
                    <div className="asset-logo-container base">
                      <EthereumIcon size={20} />
                    </div>
                    <div className="asset-meta">
                      <span className="asset-name">Ethereum Wallet</span>
                      <span className="asset-badge base">ERC-20</span>
                    </div>
                  </div>
                  
                  <div>
                    <div 
                      className="asset-address-box" 
                      onClick={() => handleCopy(userWallet.baseAddress || '', 'Ethereum')}
                      title="Clique para copiar o endereço"
                    >
                      <span>{truncateAddress(userWallet.baseAddress || '')}</span>
                      {copiedAddress === 'Ethereum' ? <Check size={12} style={{ color: 'var(--color-mint)' }} /> : <Copy size={12} style={{ opacity: 0.6 }} />}
                    </div>
                  </div>
                  
                  <div className="asset-financials" style={{ minWidth: '100px', display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                    {balanceLoading ? (
                      <>
                        <div className="skeleton-loading" style={{ width: '60px', height: '18px', borderRadius: '6px', marginBottom: '4px' }} />
                        <div className="skeleton-loading" style={{ width: '85px', height: '14px', borderRadius: '4px' }} />
                      </>
                    ) : (
                      <>
                        <div className="asset-usdt-balance">${(userWallet.usdtEthBalance || 0).toFixed(2)}</div>
                        <div className="asset-gas-info">
                          <span className={`asset-gas-dot ${userWallet.ethMainnetBalance < 0.003 ? 'low' : ''}`} />
                          <span>{(userWallet.ethMainnetBalance || 0).toFixed(4)} ETH (Gás)</span>
                        </div>
                      </>
                    )}
                  </div>
                  
                  <div className="asset-actions">
                    {revealedPrivateKeyChain === 'ETHEREUM' ? (
                      <div 
                        className="asset-key-container"
                        onClick={() => {
                          if (userWallet.basePrivateKey) {
                            navigator.clipboard.writeText(userWallet.basePrivateKey);
                            logAction('success', 'Chave privada Ethereum copiada.');
                          }
                        }}
                        title="Passe o mouse para revelar a chave. Clique para copiar."
                      >
                        <span className="asset-key-blur">{userWallet.basePrivateKey ? `${userWallet.basePrivateKey.substring(0, 12)}...` : 'N/A'}</span>
                        <Copy size={10} />
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            setRevealedPrivateKeyChain(null);
                          }}
                          style={{ background: 'none', border: 'none', color: '#ff3344', cursor: 'pointer', marginLeft: '6px', fontSize: '10px', fontWeight: 'bold' }}
                        >
                          Fechar
                        </button>
                      </div>
                    ) : (
                      <button 
                        onClick={(e) => {
                          e.stopPropagation();
                          const confirmReveal = confirm("🚨 ATENÇÃO: Nunca compartilhe esta chave privada. Qualquer pessoa com acesso a ela pode roubar todos os seus ativos em Ethereum. Deseja revelar a chave?");
                          if (confirmReveal) setRevealedPrivateKeyChain('ETHEREUM');
                        }}
                        className="asset-reveal-btn"
                      >
                        <Eye size={12} />
                        <span>Revelar Chave</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: PAY (Send Form Inline) */}
          {currentTab === 'pay' && (
            <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <SendModal 
                isOpen={true}
                onClose={() => setCurrentTab('home')}
                userWallet={userWallet}
                onTransfer={onTransfer}
                logAction={logAction}
                inline={true}
                rpcUrl={rpcUrl}
                usdtContract={usdtContract}
                solanaRpc={solanaRpc}
                solanaUsdtMint={solanaUsdtMint}
                baseRpc={baseRpc}
                baseUsdtContract={baseUsdtContract}
                isGaslessEnabled={isGaslessEnabled}
                solanaFeePayerAddress={solanaFeePayerAddress}
                solanaFeePayerBalance={solanaFeePayerBalance}
                initialChain={payChain}
                initialToken={payToken}
                onChainChange={(c, t) => { setPayChain(c); setPayToken(t); }}
              />
            </div>
          )}

          {/* TAB 4: SWAP (Swap Panel Inline) */}
          {currentTab === 'swap' && (
            <div className="fade-in">
              <SwapPanel 
                isOpen={true}
                onClose={() => setCurrentTab('home')}
                userWallet={userWallet}
                onSwap={onSwap}
                logAction={logAction}
                inline={true}
                rpcUrl={rpcUrl}
                usdtContract={usdtContract}
              />
            </div>
          )}

          {/* TAB 6: BRIDGE (Bridge Panel Inline) */}
          {currentTab === 'bridge' && (
            <div className="fade-in">
              <BridgePanel 
                isOpen={true}
                onClose={() => setCurrentTab('home')}
                userWallet={userWallet}
                logAction={logAction}
                inline={true}
                baseRpc={baseRpc}
                baseUsdtContract={baseUsdtContract}
                ethereumRpc={ethereumRpc}
                ethereumUsdtContract={ethereumUsdtContract}
              />
            </div>
          )}

          {/* TAB 5: SETTINGS */}
          {currentTab === 'settings' && (
            <div className="fade-in">
              <SettingsPanel 
                isOpen={true}
                onClose={() => setCurrentTab('home')}
                privyAppId={privyAppId}
                setPrivyAppId={setPrivyAppId}
                usdtContract={usdtContract}
                setUsdtContract={setUsdtContract}
                rpcUrl={rpcUrl}
                setRpcUrl={setRpcUrl}
                solanaRpc={solanaRpc}
                setSolanaRpc={setSolanaRpc}
                solanaUsdtMint={solanaUsdtMint}
                setSolanaUsdtMint={setSolanaUsdtMint}
                baseRpc={baseRpc}
                setBaseRpc={setBaseRpc}
                baseUsdtContract={baseUsdtContract}
                setBaseUsdtContract={setBaseUsdtContract}
                ethereumRpc={ethereumRpc}
                setEthereumRpc={setEthereumRpc}
                ethereumUsdtContract={ethereumUsdtContract}
                setEthereumUsdtContract={setEthereumUsdtContract}
                isGaslessEnabled={isGaslessEnabled}
                setIsGaslessEnabled={setIsGaslessEnabled}
                solanaFeePayerAddress={solanaFeePayerAddress}
                solanaFeePayerBalance={solanaFeePayerBalance}
                regenerateFeePayer={regenerateFeePayer}
                inline={true}
              />
            </div>
          )}

        </div>

        {/* BOTTOM TAB BAR NAVIGATION */}
        <nav className="kast-bottom-nav">
          <button className={`kast-nav-item ${currentTab === 'home' ? 'active' : ''}`} onClick={() => setCurrentTab('home')}>
            <Home size={20} />
            <span className="kast-nav-text">Home</span>
            {currentTab === 'home' && <div className="kast-nav-dot" />}
          </button>

          <button className={`kast-nav-item ${currentTab === 'accounts' ? 'active' : ''}`} onClick={() => setCurrentTab('accounts')}>
            <Wallet size={20} />
            <span className="kast-nav-text">Contas</span>
            {currentTab === 'accounts' && <div className="kast-nav-dot" />}
          </button>

          <button className={`kast-nav-item ${currentTab === 'pay' ? 'active' : ''}`} onClick={() => setCurrentTab('pay')}>
            <ArrowUpRight size={20} />
            <span className="kast-nav-text">Pay</span>
            {currentTab === 'pay' && <div className="kast-nav-dot" />}
          </button>
          
          <button className={`kast-nav-item ${currentTab === 'bridge' ? 'active' : ''}`} onClick={() => setCurrentTab('bridge')}>
            <ArrowLeftRight size={20} />
            <span className="kast-nav-text">Ponte</span>
            {currentTab === 'bridge' && <div className="kast-nav-dot" />}
          </button>

          {/* Ocultei a funcionalidade de Swap conforme solicitação estratégica (gás é 100% patrocinado e opera apenas USDT) */}
          {/*
          <button className={`kast-nav-item ${currentTab === 'swap' ? 'active' : ''}`} onClick={() => setCurrentTab('swap')}>
            <RefreshCw size={20} className={balanceLoading ? "spin-animation" : ""} />
            <span className="kast-nav-text">Swap</span>
            {currentTab === 'swap' && <div className="kast-nav-dot" />}
          </button>
          */}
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
                      setCurrentTab('accounts');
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

                  {/* Ocultei o redirecionamento de Ajustes no drawer do perfil a pedido do usuário */}
                  {/*
                  <button 
                    className="kast-action-btn"
                    onClick={() => {
                      setCurrentTab('settings');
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
                  */}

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
                  <span>Cartão Visa Veloce</span>
                </h3>
                <button className="kast-drawer-close" onClick={() => setShowRainCardDrawer(false)}>
                  <X size={16} />
                </button>
              </div>
              <div style={{ padding: '8px 4px 16px 4px', maxHeight: '520px', overflowY: 'auto' }}>
                <RainCardPanel 
                  userWallet={userWallet}
                  logAction={logAction}
                />
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
