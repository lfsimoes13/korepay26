import React, { useState } from 'react';
import { 
  ArrowDownLeft, 
  ArrowUpRight, 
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
  EyeOff,
  X,
  Fingerprint,
  ArrowRight,
  Lock,
  Gem
} from 'lucide-react';
import type { MockWallet, MockTransaction } from '../utils/tronSim';
import { LogsConsole } from './LogsConsole';
import type { LogEntry } from './LogsConsole';
import { SwapPanel } from './SwapPanel';
import { SettingsPanel } from './SettingsPanel';
import { SendModal } from './SendModal';
import { ReceiveModal } from './ReceiveModal';
import { TronIcon, SolanaIcon, BaseIcon, UsdtIcon, EthereumIcon } from './NetworkIcons';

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
  brasilBitcoinApiKey: string;
  setBrasilBitcoinApiKey: (val: string) => void;
  brasilBitcoinApiSecret: string;
  setBrasilBitcoinApiSecret: (val: string) => void;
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

type TabType = 'home' | 'accounts' | 'pay' | 'swap' | 'settings';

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
  brasilBitcoinApiKey,
  setBrasilBitcoinApiKey,
  brasilBitcoinApiSecret,
  setBrasilBitcoinApiSecret,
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
          <div className="sidebar-brand">
            <div className="sidebar-brand-logo">
              <UsdtIcon size={20} />
            </div>
            <span className="sidebar-brand-name">VELOCE BANK</span>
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
              className={`sidebar-nav-item ${currentTab === 'swap' ? 'active' : ''}`} 
              onClick={() => setCurrentTab('swap')}
            >
              <RefreshCw size={18} className={balanceLoading && currentTab === 'swap' ? "spin-animation" : ""} />
              <span>Swap</span>
            </button>
            <button 
              className={`sidebar-nav-item ${currentTab === 'settings' ? 'active' : ''}`} 
              onClick={() => setCurrentTab('settings')}
            >
              <SettingsIcon size={18} />
              <span>Ajustes</span>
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
          
          {/* Header section matching Karta.social */}
          {(currentTab === 'home' || currentTab === 'accounts') && (
            <header className="karta-header">
              <div className="karta-avatar-btn" onClick={() => setShowAvatarDrawer(true)}>
                <span>🐶</span>
                <div className="karta-avatar-badge">
                  <SettingsIcon size={8} />
                </div>
              </div>

              <div className="karta-header-title">
                VELOCE BALANCE (USDT)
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
          )}

          {/* TAB 1: HOME (KARTA STYLE REDESIGN) */}
          {currentTab === 'home' && (() => {
            const formattedBalance = totalUsdt.toFixed(2);
            const [integerPart, decimalPart] = formattedBalance.split('.');

            return (
              <div className="fade-in">
                {/* Balance display exactly like Karta */}
                <div className="karta-balance-container">
                  <div className="karta-balance-row">
                    <span className="karta-balance-symbol">$</span>
                    <span className="karta-balance-integer">{Number(integerPart).toLocaleString()}</span>
                    <span className="karta-balance-decimals">.{decimalPart}</span>
                  </div>
                </div>

                {/* Large capsule action buttons */}
                <div className="karta-action-row">
                  <button className="karta-action-btn-capsule" onClick={() => setShowReceiveDrawer(true)}>
                    <span style={{ fontSize: '20px', fontWeight: 'bold' }}>+</span> Top up
                  </button>
                  <button className="karta-action-btn-capsule" onClick={() => setCurrentTab('pay')}>
                    <span style={{ fontSize: '20px', fontWeight: 'bold' }}>↑</span> Send
                  </button>
                </div>

                {/* Verify Identity Banner Card */}
                <div 
                  className="karta-kyc-card" 
                  onClick={() => alert("Verificação de Identidade (KYC) em breve! No momento, você pode realizar transações livremente no modo descentralizado.")}
                >
                  <div style={{ width: '100%' }}>
                    <div className="karta-kyc-left">
                      <div className="karta-kyc-icon-circle">
                        <Fingerprint size={28} />
                      </div>
                      <div>
                        <div className="karta-kyc-tag">GET YOUR CRYPTO CARD</div>
                        <div className="karta-kyc-title">Verify Your Identity</div>
                        <div className="karta-kyc-subtitle">Unlock full power of Veloce</div>
                      </div>
                    </div>
                    
                    <div className="karta-kyc-progress-row">
                      <div className="karta-kyc-progress-bar">
                        <div className="karta-kyc-progress-seg done"></div>
                        <div className="karta-kyc-progress-seg"></div>
                        <div className="karta-kyc-progress-seg"></div>
                        <div className="karta-kyc-progress-seg"></div>
                      </div>
                      <div className="karta-kyc-progress-text">1 of 4 STEPS DONE</div>
                    </div>
                  </div>
                  <div className="karta-kyc-arrow">
                    <ArrowRight size={18} />
                  </div>
                </div>

                {/* Visa Virtual & Metal Cards Grid */}
                <div className="karta-cards-grid">
                  <div className="karta-visa-mini-card" onClick={() => alert("Cartão de Crédito Visa Virtual em breve! Aguarde o lançamento oficial da funcionalidade.")}>
                    <div className="karta-visa-mini-top">
                      <div className="karta-visa-chip-icon"></div>
                      <span className="karta-visa-mini-status">Virtual</span>
                    </div>
                    <div className="karta-visa-mini-title">Visa Virtual</div>
                    <div className="karta-visa-padlock-overlay">
                      <Lock size={20} style={{ color: 'var(--color-primary)' }} />
                    </div>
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

                {/* Karat Rewards Referral Card */}
                <div className="karta-rewards-card" onClick={() => alert("Sistema de Pontos Karat em breve! Ganhe convidando amigos e realizando swaps.")}>
                  <div className="karta-rewards-left">
                    <div className="karta-rewards-diamond-circle">
                      <Gem size={20} />
                    </div>
                    <div>
                      <div className="karta-rewards-title">Karat</div>
                      <div className="karta-rewards-desc">Invite Friends to Earn</div>
                    </div>
                  </div>
                  <div className="karta-rewards-right">
                    <div className="karta-rewards-points">0.00 💎</div>
                    <div className="karta-rewards-value">0.00 USDT</div>
                  </div>
                </div>

                {/* Transactions Row Header */}
                <div className="karta-transactions-title-row">
                  <span className="karta-tx-section-title">Transactions</span>
                  <span className="karta-tx-view-all" onClick={() => setShowTxsDrawer(true)}>
                    View All ({userTxs.length})
                  </span>
                </div>

                {/* Transactions Card Box */}
                <div className="karta-transactions-box">
                  {userTxs.length === 0 ? (
                    <div className="karta-tx-empty-state">
                      <span className="karta-tx-empty-emoji">🧐</span>
                      <div className="karta-tx-empty-title">No History Yet</div>
                      <div className="karta-tx-empty-desc">
                        Once you start making transactions, they will appear here.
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
                                  {isSend ? 'Sent USDT' : 'Received USDT'}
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
              
              <div className="kast-card-stack">
                {/* TRON Account Card */}
                <div className="kast-stack-card active tron" onClick={() => handleCopy(userWallet.address, 'TRON')}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 700, color: 'var(--color-text-white)' }}>
                      <TronIcon size={18} />
                      <span style={{ letterSpacing: '0.5px' }}>TRON Wallet</span>
                    </span>
                    <span className="kast-card-network-badge tron">TRC-20</span>
                  </div>

                  {/* Card Chip & Contactless signal */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '20px' }}>
                    <div className="kast-card-chip" />
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: 'rotate(90deg)', opacity: 0.75 }}>
                      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10" />
                      <path d="M8.5 5a15.3 15.3 0 0 1 2.5 7 15.3 15.3 0 0 1-2.5 7" />
                      <path d="M5 8a15.3 15.3 0 0 1 1 4 15.3 15.3 0 0 1-1 4" />
                    </svg>
                  </div>

                  <div className="kast-card-number">
                    <span>{truncateAddress(userWallet.address)}</span>
                    {copiedAddress === 'TRON' ? <Check size={13} style={{ color: 'var(--color-mint)' }} /> : <Copy size={13} style={{ opacity: 0.6 }} />}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: '20px' }}>
                    <div>
                      <div className="kast-card-balance-label">Saldo USDT</div>
                      <div className="kast-card-balance-value">${userWallet.usdtBalance.toFixed(2)}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="kast-card-gas-label">Gás (TRX)</div>
                      <div className="kast-card-gas-value">{userWallet.trxBalance.toFixed(2)} TRX</div>
                    </div>
                  </div>
                  
                  {/* Private key copy section */}
                  <div style={{ marginTop: '16px', borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <button 
                      onClick={(e) => {
                        e.stopPropagation();
                        if (revealedPrivateKeyChain === 'TRON') {
                          setRevealedPrivateKeyChain(null);
                        } else {
                          const confirmReveal = confirm("🚨 ATENÇÃO: Nunca compartilhe esta chave privada. Qualquer pessoa com acesso a ela pode roubar todos os seus ativos em TRON Nile/Mainnet. Deseja revelar a chave?");
                          if (confirmReveal) setRevealedPrivateKeyChain('TRON');
                        }
                      }}
                      className="kast-card-reveal-btn"
                    >
                      {revealedPrivateKeyChain === 'TRON' ? <EyeOff size={11} /> : <Eye size={11} />}
                      {revealedPrivateKeyChain === 'TRON' ? 'Ocultar' : 'Revelar Chave'}
                    </button>
                    {revealedPrivateKeyChain === 'TRON' && (
                      <span 
                        onClick={(e) => {
                          e.stopPropagation();
                          navigator.clipboard.writeText(userWallet.privateKey);
                          logAction('success', 'Chave privada TRON copiada com sucesso.');
                        }}
                        className="kast-card-key-display"
                      >
                        <span>{userWallet.privateKey.substring(0, 10)}...</span>
                        <Copy size={10} />
                      </span>
                    )}
                  </div>
                </div>

                {/* Solana Account Card */}
                <div className="kast-stack-card active solana" onClick={() => handleCopy(userWallet.solAddress || '', 'Solana')}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 700, color: 'var(--color-text-white)' }}>
                      <SolanaIcon size={18} />
                      <span style={{ letterSpacing: '0.5px' }}>Solana Wallet</span>
                    </span>
                    <span className="kast-card-network-badge solana">SPL</span>
                  </div>

                  {/* Card Chip & Contactless signal */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '20px' }}>
                    <div className="kast-card-chip" />
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: 'rotate(90deg)', opacity: 0.75 }}>
                      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10" />
                      <path d="M8.5 5a15.3 15.3 0 0 1 2.5 7 15.3 15.3 0 0 1-2.5 7" />
                      <path d="M5 8a15.3 15.3 0 0 1 1 4 15.3 15.3 0 0 1-1 4" />
                    </svg>
                  </div>

                  <div className="kast-card-number">
                    <span>{truncateAddress(userWallet.solAddress || '')}</span>
                    {copiedAddress === 'Solana' ? <Check size={13} style={{ color: 'var(--color-mint)' }} /> : <Copy size={13} style={{ opacity: 0.6 }} />}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: '20px' }}>
                    <div>
                      <div className="kast-card-balance-label">Saldo USDT</div>
                      <div className="kast-card-balance-value">${(userWallet.usdtSolBalance || 0).toFixed(2)}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="kast-card-gas-label">Gás (SOL)</div>
                      <div className="kast-card-gas-value">{(userWallet.solBalance || 0).toFixed(4)} SOL</div>
                    </div>
                  </div>

                  {/* Private key copy section */}
                  <div style={{ marginTop: '16px', borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <button 
                      onClick={(e) => {
                        e.stopPropagation();
                        if (revealedPrivateKeyChain === 'SOLANA') {
                          setRevealedPrivateKeyChain(null);
                        } else {
                          const confirmReveal = confirm("🚨 ATENÇÃO: Nunca compartilhe esta chave privada. Qualquer pessoa com acesso a ela pode roubar todos os seus ativos em Solana Devnet/Mainnet. Deseja revelar a chave?");
                          if (confirmReveal) setRevealedPrivateKeyChain('SOLANA');
                        }
                      }}
                      className="kast-card-reveal-btn"
                    >
                      {revealedPrivateKeyChain === 'SOLANA' ? <EyeOff size={11} /> : <Eye size={11} />}
                      {revealedPrivateKeyChain === 'SOLANA' ? 'Ocultar' : 'Revelar Chave'}
                    </button>
                    {revealedPrivateKeyChain === 'SOLANA' && (
                      <span 
                        onClick={(e) => {
                          e.stopPropagation();
                          if (userWallet.solPrivateKey) {
                            navigator.clipboard.writeText(userWallet.solPrivateKey);
                            logAction('success', 'Chave privada Solana copiada.');
                          }
                        }}
                        className="kast-card-key-display"
                      >
                        <span>{userWallet.solPrivateKey ? `${userWallet.solPrivateKey.substring(0, 10)}...` : 'N/A'}</span>
                        <Copy size={10} />
                      </span>
                    )}
                  </div>
                </div>

                {/* Base Account Card */}
                <div className="kast-stack-card active base" onClick={() => handleCopy(userWallet.baseAddress || '', 'Base')}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 700, color: 'var(--color-text-white)' }}>
                      <BaseIcon size={18} />
                      <span style={{ letterSpacing: '0.5px' }}>Base EVM Wallet</span>
                    </span>
                    <span className="kast-card-network-badge base">ERC-20</span>
                  </div>

                  {/* Card Chip & Contactless signal */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '20px' }}>
                    <div className="kast-card-chip" />
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: 'rotate(90deg)', opacity: 0.75 }}>
                      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10" />
                      <path d="M8.5 5a15.3 15.3 0 0 1 2.5 7 15.3 15.3 0 0 1-2.5 7" />
                      <path d="M5 8a15.3 15.3 0 0 1 1 4 15.3 15.3 0 0 1-1 4" />
                    </svg>
                  </div>

                  <div className="kast-card-number">
                    <span>{truncateAddress(userWallet.baseAddress || '')}</span>
                    {copiedAddress === 'Base' ? <Check size={13} style={{ color: 'var(--color-mint)' }} /> : <Copy size={13} style={{ opacity: 0.6 }} />}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: '20px' }}>
                    <div>
                      <div className="kast-card-balance-label">Saldo USDT</div>
                      <div className="kast-card-balance-value">${(userWallet.usdtBaseBalance || 0).toFixed(2)}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="kast-card-gas-label">Gás (ETH)</div>
                      <div className="kast-card-gas-value">{(userWallet.ethBalance || 0).toFixed(4)} ETH</div>
                    </div>
                  </div>

                  {/* Private key copy section */}
                  <div style={{ marginTop: '16px', borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <button 
                      onClick={(e) => {
                        e.stopPropagation();
                        if (revealedPrivateKeyChain === 'BASE') {
                          setRevealedPrivateKeyChain(null);
                        } else {
                          const confirmReveal = confirm("🚨 ATENÇÃO: Nunca compartilhe esta chave privada. Qualquer pessoa com acesso a ela pode roubar todos os seus ativos em Base Sepolia/Mainnet. Deseja revelar a chave?");
                          if (confirmReveal) setRevealedPrivateKeyChain('BASE');
                        }
                      }}
                      className="kast-card-reveal-btn"
                    >
                      {revealedPrivateKeyChain === 'BASE' ? <EyeOff size={11} /> : <Eye size={11} />}
                      {revealedPrivateKeyChain === 'BASE' ? 'Ocultar' : 'Revelar Chave'}
                    </button>
                    {revealedPrivateKeyChain === 'BASE' && (
                      <span 
                        onClick={(e) => {
                          e.stopPropagation();
                          if (userWallet.basePrivateKey) {
                            navigator.clipboard.writeText(userWallet.basePrivateKey);
                            logAction('success', 'Chave privada Base copiada.');
                          }
                        }}
                        className="kast-card-key-display"
                      >
                        <span>{userWallet.basePrivateKey ? `${userWallet.basePrivateKey.substring(0, 10)}...` : 'N/A'}</span>
                        <Copy size={10} />
                      </span>
                    )}
                  </div>
                </div>

                {/* Ethereum Account Card */}
                <div className="kast-stack-card active ethereum" onClick={() => handleCopy(userWallet.baseAddress || '', 'Ethereum')}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 700, color: 'var(--color-text-white)' }}>
                      <EthereumIcon size={18} />
                      <span style={{ letterSpacing: '0.5px' }}>Ethereum Wallet</span>
                    </span>
                    <span className="kast-card-network-badge ethereum">ERC-20</span>
                  </div>

                  {/* Card Chip & Contactless signal */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '20px' }}>
                    <div className="kast-card-chip" />
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: 'rotate(90deg)', opacity: 0.75 }}>
                      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10" />
                      <path d="M8.5 5a15.3 15.3 0 0 1 2.5 7 15.3 15.3 0 0 1-2.5 7" />
                      <path d="M5 8a15.3 15.3 0 0 1 1 4 15.3 15.3 0 0 1-1 4" />
                    </svg>
                  </div>

                  <div className="kast-card-number">
                    <span>{truncateAddress(userWallet.baseAddress || '')}</span>
                    {copiedAddress === 'Ethereum' ? <Check size={13} style={{ color: 'var(--color-mint)' }} /> : <Copy size={13} style={{ opacity: 0.6 }} />}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: '20px' }}>
                    <div>
                      <div className="kast-card-balance-label">Saldo USDT</div>
                      <div className="kast-card-balance-value">${(userWallet.usdtEthBalance || 0).toFixed(2)}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="kast-card-gas-label">Gás (ETH)</div>
                      <div className="kast-card-gas-value">{(userWallet.ethMainnetBalance || 0).toFixed(4)} ETH</div>
                    </div>
                  </div>

                  {/* Private key copy section */}
                  <div style={{ marginTop: '16px', borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <button 
                      onClick={(e) => {
                        e.stopPropagation();
                        if (revealedPrivateKeyChain === 'ETHEREUM') {
                          setRevealedPrivateKeyChain(null);
                        } else {
                          const confirmReveal = confirm("🚨 ATENÇÃO: Nunca compartilhe esta chave privada. Qualquer pessoa com acesso a ela pode roubar todos os seus ativos em Ethereum. Deseja revelar a chave?");
                          if (confirmReveal) setRevealedPrivateKeyChain('ETHEREUM');
                        }
                      }}
                      className="kast-card-reveal-btn"
                    >
                      {revealedPrivateKeyChain === 'ETHEREUM' ? <EyeOff size={11} /> : <Eye size={11} />}
                      {revealedPrivateKeyChain === 'ETHEREUM' ? 'Ocultar' : 'Revelar Chave'}
                    </button>
                    {revealedPrivateKeyChain === 'ETHEREUM' && (
                      <span 
                        onClick={(e) => {
                          e.stopPropagation();
                          if (userWallet.basePrivateKey) {
                            navigator.clipboard.writeText(userWallet.basePrivateKey);
                            logAction('success', 'Chave privada Ethereum copiada.');
                          }
                        }}
                        className="kast-card-key-display"
                      >
                        <span>{userWallet.basePrivateKey ? `${userWallet.basePrivateKey.substring(0, 10)}...` : 'N/A'}</span>
                        <Copy size={10} />
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: PAY (Send Form Inline) */}
          {currentTab === 'pay' && (
            <div className="fade-in">
              <h2 style={{ fontSize: '20px', fontWeight: 800, fontFamily: 'var(--font-display)', marginBottom: '18px' }}>Enviar Cripto</h2>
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
              />
            </div>
          )}

          {/* TAB 4: SWAP (Swap Panel Inline) */}
          {currentTab === 'swap' && (
            <div className="fade-in">
              <h2 style={{ fontSize: '20px', fontWeight: 800, fontFamily: 'var(--font-display)', marginBottom: '18px' }}>Realizar Swap</h2>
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

          {/* TAB 5: SETTINGS */}
          {currentTab === 'settings' && (
            <div className="fade-in">
              <h2 style={{ fontSize: '20px', fontWeight: 800, fontFamily: 'var(--font-display)', marginBottom: '18px' }}>Configurações</h2>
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
                brasilBitcoinApiKey={brasilBitcoinApiKey}
                setBrasilBitcoinApiKey={setBrasilBitcoinApiKey}
                brasilBitcoinApiSecret={brasilBitcoinApiSecret}
                setBrasilBitcoinApiSecret={setBrasilBitcoinApiSecret}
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

          <button className={`kast-nav-item ${currentTab === 'swap' ? 'active' : ''}`} onClick={() => setCurrentTab('swap')}>
            <RefreshCw size={20} className={balanceLoading ? "spin-animation" : ""} />
            <span className="kast-nav-text">Swap</span>
            {currentTab === 'swap' && <div className="kast-nav-dot" />}
          </button>

          <button className={`kast-nav-item ${currentTab === 'settings' ? 'active' : ''}`} onClick={() => setCurrentTab('settings')}>
            <SettingsIcon size={20} />
            <span className="kast-nav-text">Ajustes</span>
            {currentTab === 'settings' && <div className="kast-nav-dot" />}
          </button>
        </nav>

        {/* DRAWER 1: DEPOSIT / RECEIVE DRAWER */}
        {showReceiveDrawer && (
          <div className="kast-drawer-overlay" onClick={() => setShowReceiveDrawer(false)}>
            <div className="kast-drawer" onClick={(e) => e.stopPropagation()}>
              <div className="kast-drawer-header">
                <h3 className="kast-drawer-title">Receber Cripto</h3>
                <button className="kast-drawer-close" onClick={() => setShowReceiveDrawer(false)}>
                  <X size={16} />
                </button>
              </div>
              <ReceiveModal 
                isOpen={true}
                onClose={() => setShowReceiveDrawer(false)}
                userWallet={userWallet}
                inline={true}
                brasilBitcoinApiKey={brasilBitcoinApiKey}
                brasilBitcoinApiSecret={brasilBitcoinApiSecret}
              />
            </div>
          </div>
        )}

        {/* DRAWER 2: DETAILED TRANSACTIONS LIST DRAWER */}
        {showTxsDrawer && (
          <div className="kast-drawer-overlay" onClick={() => setShowTxsDrawer(false)}>
            <div className="kast-drawer" onClick={(e) => e.stopPropagation()}>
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

      </div>
    </div>
  );
};
