import React, { useState } from 'react';
import { 
  ArrowDownLeft, 
  ArrowUpRight, 
  CreditCard, 
  RefreshCw, 
  LogOut, 
  Eye, 
  EyeOff, 
  Home, 
  ChevronLeft,
  ShieldCheck,
  ChevronRight 
} from 'lucide-react';
import type { AppUser, LedgerData, Transaction } from '../types';
import DepositPanel from './DepositPanel';
import { WithdrawPanel } from './WithdrawPanel';
import { RainCardPanel } from './RainCardPanel';

// ─── Types ───────────────────────────────────────────────────────────────────

interface DashboardProps {
  user: AppUser;
  ledger: LedgerData;
  balanceLoading: boolean;
  kycStatus: string;
  onLogout: () => void;
  onRefresh: () => void;
  onStartKYC?: () => void;
  logAction: (type: 'info' | 'success' | 'error' | 'web3', msg: string) => void;
}

type Tab = 'home' | 'deposit' | 'withdraw' | 'card';

// ─── Animated Balance ─────────────────────────────────────────────────────────

function AnimatedBalance({ value }: { value: number }) {
  const [display, setDisplay] = React.useState(value);
  const prev = React.useRef(value);

  React.useEffect(() => {
    const start = prev.current;
    const end = value;
    if (start === end) return;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min((t - t0) / 700, 1);
      setDisplay(start + (end - start) * (p * (2 - p)));
      if (p < 1) requestAnimationFrame(tick);
      else prev.current = end;
    };
    requestAnimationFrame(tick);
  }, [value]);

  const parts = display.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split('.');
  const int = parts[0];
  const dec = parts[1] || '00';

  return (
    <div style={{ display: 'inline-flex', alignItems: 'baseline', justifyContent: 'center' }}>
      <span style={{ fontSize: 44, fontWeight: 900, fontFamily: 'var(--font-display)', letterSpacing: '-0.03em', color: '#ffffff', lineHeight: 1 }}>
        ${int}
      </span>
      <span style={{ fontSize: 24, fontWeight: 700, color: 'rgba(255,255,255,0.4)', fontFamily: 'var(--font-display)', letterSpacing: '-0.02em', lineHeight: 1 }}>
        .{dec}
      </span>
    </div>
  );
}

// ─── Floating Bottom Dock ────────────────────────────────────────────────────

function FloatingBottomDock({ active, onChange }: { active: Tab; onChange: (t: Tab) => void }) {
  return (
    <div className="floating-bottom-dock">
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button 
          type="button"
          onClick={() => onChange('home')} 
          className={`dock-nav-item ${active === 'home' ? 'active' : ''}`}
        >
          <Home size={15} />
          <span>Início</span>
        </button>

        <button 
          type="button"
          onClick={() => onChange('deposit')} 
          className={`dock-nav-item ${active === 'deposit' ? 'active' : ''}`}
        >
          <ArrowDownLeft size={15} />
          <span>Receber</span>
        </button>

        <button 
          type="button"
          onClick={() => onChange('withdraw')} 
          className={`dock-nav-item ${active === 'withdraw' ? 'active' : ''}`}
        >
          <ArrowUpRight size={15} />
          <span>Pagar</span>
        </button>
      </div>

      <button 
        type="button"
        onClick={() => onChange('card')} 
        className={`dock-orange-card-btn ${active === 'card' ? 'active' : ''}`}
        title="Ver Cartão Visa"
      >
        <CreditCard size={20} color="#ffffff" />
      </button>
    </div>
  );
}

// ─── Main Dashboard ───────────────────────────────────────────────────────────

export const Dashboard: React.FC<DashboardProps> = ({
  user, ledger, balanceLoading, kycStatus, onLogout, onRefresh, onStartKYC, logAction
}) => {
  const [tab, setTab] = useState<Tab>('home');
  const [hideBalance, setHideBalance] = useState(false);
  const [depositBanner, setDepositBanner] = useState(false);

  // User profile states (Nome + @username)
  const isCleanHandle = (u?: string) => {
    if (!u) return false;
    const clean = u.trim().toLowerCase();
    if (clean.startsWith('didprivy') || clean.startsWith('did:privy') || clean.includes('@korepay.com') || clean.length > 20) {
      return false;
    }
    return true;
  };

  const tgUser = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp?.initDataUnsafe?.user : null;
  const initialTgName = tgUser ? [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ') : '';
  const initialTgUsername = tgUser?.username || '';

  const initialUsername = isCleanHandle(user.username) ? user.username! : (isCleanHandle(initialTgUsername) ? initialTgUsername : '');
  const initialFullName = user.fullName || initialTgName || '';

  const [userUsername, setUserUsername] = useState(initialUsername);
  const [userFullName, setUserFullName] = useState(initialFullName);
  const [showUsernameModal, setShowUsernameModal] = useState(!isCleanHandle(user.username));
  const [modalName, setModalName] = useState(initialFullName);
  const [modalInput, setModalInput] = useState(initialUsername);
  const [modalError, setModalError] = useState('');
  const [modalLoading, setModalLoading] = useState(false);

  // Detect Telegram WebApp or iframe embedding where Permissions Policy blocks WebAuthn
  const isTelegramOrIframe = typeof window !== 'undefined' && (
    window.self !== window.top ||
    !!(window as any).Telegram?.WebApp ||
    /Telegram/i.test(navigator.userAgent)
  );

  // Passkey states - completely disabled if inside Telegram/iframe or if previously skipped
  const [userHasPasskey, setUserHasPasskey] = useState(() => {
    if (user.hasPasskey) return true;
    if (isTelegramOrIframe) return true;
    if (typeof localStorage !== 'undefined' && localStorage.getItem(`korepay_skip_passkey_${user.userId}`) === 'true') return true;
    return false;
  });
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [passkeyError, setPasskeyError] = useState('');

  const { available } = ledger.balance;
  const displayUsername = userUsername 
    ? `@${userUsername}` 
    : (userFullName ? userFullName : (user.email && !user.email.startsWith('didprivy') && !user.email.endsWith('@korepay.com') ? `@${user.email.split('@')[0]}` : 'Cadastrar @perfil'));

  const initials = (() => {
    if (userFullName && userFullName.trim()) {
      const parts = userFullName.trim().split(' ').filter(Boolean);
      if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
      return parts[0].slice(0, 2).toUpperCase();
    }
    if (userUsername && isCleanHandle(userUsername)) return userUsername.slice(0, 2).toUpperCase();
    return 'KP';
  })();
  const recentTxs = [...ledger.transactions].slice(0, 8);

  function handleDepositSuccess(amount: number) {
    setDepositBanner(true);
    logAction('success', `Depósito de ${amount} USDT creditado!`);
    onRefresh();
    setTimeout(() => setDepositBanner(false), 4000);
  }

  return (
    <div className="kast-backdrop">
      <div className="kast-phone-frame" style={{ background: '#06070a' }}>
        
        {/* Glow ambient background effects */}
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: '240px',
          background: 'radial-gradient(circle at 50% -10%, rgba(255, 85, 0, 0.14), rgba(255, 50, 0, 0.04) 55%, transparent)',
          pointerEvents: 'none', zIndex: 1
        }} />
        
        <div className="kast-dynamic-island" style={{ zIndex: 10 }} />

        <div className="kast-screen tab-slide-fade" style={{ zIndex: 2, display: 'flex', flexDirection: 'column' }}>

          {/* ── Tab Header for Non-Home Screens ── */}
          {tab !== 'home' ? (
            <div className="kast-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 22, zIndex: 10 }}>
              <button 
                type="button"
                onClick={() => setTab('home')}
                style={{
                  width: 38, height: 38, borderRadius: '50%',
                  background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
                  color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  transition: 'background 0.2s', flexShrink: 0
                }}
              >
                <ChevronLeft size={18} />
              </button>
              
              <div style={{ fontSize: 17, fontWeight: 800, fontFamily: 'var(--font-display)', color: '#fff', letterSpacing: '-0.01em', textAlign: 'center', flex: 1 }}>
                {{ deposit: 'Receber USDT', withdraw: 'Pagar / Enviar', card: 'Cartão Visa' }[tab]}
              </div>

              <div style={{ width: 38, flexShrink: 0 }} />
            </div>
          ) : (
            /* ── Header for Home Screen (Reference Screen Left) ── */
            <div className="kast-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, zIndex: 10 }}>
              <div 
                onClick={() => {
                  setModalName(userFullName);
                  setModalInput(userUsername);
                  setModalError('');
                  setShowUsernameModal(true);
                }}
                style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1, marginRight: 8, cursor: 'pointer' }}
                title="Toque para editar Nome e @Username"
              >
                {/* User Avatar with Green/Online Indicator */}
                <div style={{ position: 'relative', flexShrink: 0 }}>
                  <div style={{
                    width: 38, height: 38, borderRadius: '50%',
                    background: 'linear-gradient(135deg, #1f2026, #121318)',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 13, fontWeight: 800, color: '#fff', fontFamily: 'var(--font-display)',
                    boxShadow: '0 2px 10px rgba(0,0,0,0.5)'
                  }}>
                    {initials}
                  </div>
                  <div style={{
                    position: 'absolute', bottom: 0, right: 0,
                    width: 9, height: 9, borderRadius: '50%',
                    background: '#10b981', border: '2px solid #06070a'
                  }} />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
                  <span style={{ fontSize: 13, fontWeight: 800, color: '#ffffff', letterSpacing: '-0.01em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {displayUsername}
                  </span>
                  {kycStatus === 'APPROVED' ? (
                    <span style={{ fontSize: 10, color: '#10b981', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10b981' }} />
                      Conta Verificada
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={onStartKYC}
                      style={{
                        background: 'rgba(255, 140, 0, 0.12)',
                        border: '1px solid rgba(255, 140, 0, 0.3)',
                        borderRadius: '100px',
                        padding: '2px 8px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        cursor: 'pointer',
                        alignSelf: 'flex-start',
                        marginTop: 2
                      }}
                    >
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#ff884d', boxShadow: '0 0 6px #ff884d' }} />
                      <span style={{ fontSize: 9.5, fontWeight: 800, color: '#ff9d5c', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        Verificação Pendente →
                      </span>
                    </button>
                  )}
                </div>
              </div>
              
              {/* Right Controls: Refresh + Quick Logout */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                <button 
                  type="button"
                  onClick={onRefresh} 
                  style={iconBtnStyle} 
                  title="Atualizar Saldo"
                >
                  <RefreshCw size={13} style={{ animation: balanceLoading ? 'spin 1s linear infinite' : 'none' }} />
                </button>

                <button 
                  type="button"
                  onClick={onLogout} 
                  style={iconBtnStyle} 
                  title="Sair"
                >
                  <LogOut size={13} />
                </button>
              </div>
            </div>
          )}

          {/* ══════════════════════════ HOME ══════════════════════════ */}
          {tab === 'home' && (
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, paddingBottom: 100 }} className="hide-scrollbar tab-slide-fade">
              
              {/* Top Vertical Card Peek Hero */}
              <div 
                onClick={() => setTab('card')}
                style={{
                  position: 'relative',
                  margin: '-4px auto 18px auto',
                  width: '180px',
                  height: '34px',
                  borderRadius: '16px 16px 0 0',
                  background: 'radial-gradient(ellipse 130% 90% at 75% 30%, #ff5500 0%, #cc2600 45%, #180500 85%, #08080c 100%)',
                  border: '1px solid rgba(255, 110, 30, 0.25)',
                  borderBottom: 'none',
                  boxShadow: '0 -6px 28px rgba(255, 85, 0, 0.35)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'transform 0.2s',
                }}
                title="Toque para abrir seu Cartão Visa"
              >
                <div style={{ width: '28px', height: '3px', background: 'rgba(255,255,255,0.4)', borderRadius: '2px' }} />
              </div>

              {/* Balance centralizado */}
              <div style={{ textAlign: 'center', marginBottom: 26, zIndex: 5 }}>
                <div style={{ fontSize: 11, color: '#8e95a0', marginBottom: 8, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                  Saldo Disponível · USD
                </div>
                
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  {hideBalance ? (
                    <span style={{ fontSize: 36, fontWeight: 900, letterSpacing: 4, color: '#8e95a0' }}>••••••</span>
                  ) : balanceLoading ? (
                    <span style={{ fontSize: 36, fontWeight: 900, color: '#8e95a0' }}>···</span>
                  ) : (
                    <AnimatedBalance value={available} />
                  )}
                  <button 
                    type="button"
                    onClick={() => setHideBalance(!hideBalance)} 
                    style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.3)', cursor: 'pointer', padding: 4 }}
                  >
                    {hideBalance ? <Eye size={16} /> : <EyeOff size={16} />}
                  </button>
                </div>
              </div>

              {/* 3 Circular Action Buttons: Receber, Pagar, Cartão */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 28, zIndex: 5, padding: '0 8px' }}>
                {/* 1. Receber */}
                <div className="quick-action-col" onClick={() => setTab('deposit')}>
                  <div className="quick-action-circle-btn">
                    <ArrowDownLeft size={20} color="#ffffff" />
                  </div>
                  <span className="quick-action-label">Receber</span>
                </div>

                {/* 2. Pagar */}
                <div className="quick-action-col" onClick={() => setTab('withdraw')}>
                  <div className="quick-action-circle-btn">
                    <ArrowUpRight size={20} color="#ffffff" />
                  </div>
                  <span className="quick-action-label">Pagar</span>
                </div>

                {/* 3. Cartão */}
                <div className="quick-action-col" onClick={() => setTab('card')}>
                  <div className="quick-action-circle-btn">
                    <CreditCard size={20} color="#ffffff" />
                  </div>
                  <span className="quick-action-label">Cartão</span>
                </div>
              </div>

              {/* ── KYC Verification Announcement Banner (when not approved) ── */}
              {kycStatus !== 'APPROVED' && (
                <div
                  onClick={() => onStartKYC ? onStartKYC() : setTab('card')}
                  style={{
                    background: 'linear-gradient(135deg, rgba(255, 94, 0, 0.16) 0%, rgba(200, 50, 0, 0.08) 100%)',
                    border: '1.5px solid rgba(255, 94, 0, 0.35)',
                    borderRadius: '22px',
                    padding: '18px',
                    marginBottom: '16px',
                    cursor: 'pointer',
                    boxShadow: '0 12px 30px rgba(255, 85, 0, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.1)',
                    transition: 'transform 0.15s ease',
                    position: 'relative'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div style={{
                        width: '42px',
                        height: '42px',
                        borderRadius: '14px',
                        background: 'rgba(255, 94, 0, 0.22)',
                        border: '1px solid rgba(255, 94, 0, 0.45)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#ff5e00',
                        flexShrink: 0
                      }}>
                        <ShieldCheck size={22} />
                      </div>
                      <div style={{ textAlign: 'left' }}>
                        <div style={{ fontSize: '10px', fontWeight: 800, color: '#ff884d', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                          PEÇA SEU CARTÃO VISA
                        </div>
                        <div style={{ fontSize: '15px', fontWeight: 800, color: '#ffffff', letterSpacing: '-0.01em', marginTop: '1px' }}>
                          Verifique sua Identidade
                        </div>
                        <div style={{ fontSize: '11.5px', color: 'rgba(255,255,255,0.65)', marginTop: '2px' }}>
                          Desbloqueie o poder total da KorePay
                        </div>
                      </div>
                    </div>

                    <div style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '50%',
                      background: 'rgba(255, 255, 255, 0.08)',
                      border: '1px solid rgba(255, 255, 255, 0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#ffffff',
                      flexShrink: 0
                    }}>
                      <ChevronRight size={17} />
                    </div>
                  </div>

                  {/* Steps Progress Bar */}
                  <div style={{ display: 'flex', gap: '6px', marginBottom: '6px' }}>
                    <div style={{ flex: 1, height: '4px', borderRadius: '2px', background: userUsername ? '#ff5e00' : 'rgba(255, 255, 255, 0.18)' }} />
                    <div style={{ flex: 1, height: '4px', borderRadius: '2px', background: 'rgba(255, 255, 255, 0.18)' }} />
                  </div>
                  <div style={{ fontSize: '10px', fontWeight: 800, color: 'rgba(255, 255, 255, 0.55)', letterSpacing: '0.06em', textTransform: 'uppercase', textAlign: 'left' }}>
                    {userUsername ? '1 de 2 ETAPAS CONCLUÍDAS' : '0 de 2 ETAPAS CONCLUÍDAS'}
                  </div>
                </div>
              )}

              {/* ── Visa Virtual Preview Card (Physical card hidden) ── */}
              <div 
                onClick={() => setTab('card')}
                style={{
                  background: 'linear-gradient(135deg, rgba(255, 94, 0, 0.08) 0%, rgba(255, 255, 255, 0.02) 100%)',
                  border: '1px solid rgba(255, 94, 0, 0.22)',
                  borderRadius: '20px',
                  padding: '16px 18px',
                  cursor: 'pointer',
                  textAlign: 'left',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '20px',
                  boxShadow: '0 8px 24px rgba(0, 0, 0, 0.3)',
                  transition: 'transform 0.15s ease'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                  <div style={{
                    width: '42px', height: '28px', borderRadius: '7px',
                    background: 'linear-gradient(135deg, #ff5e00 0%, #d83d00 100%)',
                    boxShadow: '0 4px 14px rgba(255,94,0,0.35)',
                    display: 'flex', alignItems: 'center', justifyContent: 'flex-end', paddingRight: '6px'
                  }}>
                    <div style={{ width: '5px', height: '5px', borderRadius: '50%', background: '#fff' }} />
                  </div>
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: 800, color: '#ffffff' }}>Cartão Visa Virtual</div>
                    <div style={{ fontSize: '11px', color: '#ff884d', fontWeight: 700, marginTop: '2px' }}>Instantâneo · Débito Internacional USDT</div>
                  </div>
                </div>
                <div style={{ fontSize: '12px', fontWeight: 800, color: 'rgba(255, 255, 255, 0.5)' }}>
                  Acessar →
                </div>
              </div>

              {/* Deposit Banner */}
              {depositBanner && (
                <div style={{ padding: '10px 14px', marginBottom: 16, background: 'rgba(255, 94, 0, 0.08)', border: '1px solid rgba(255, 94, 0, 0.25)', borderRadius: 14, color: '#ff884d', fontSize: 12, fontWeight: 700, animation: 'fadeIn 0.3s ease' }}>
                  ✅ Recebimento creditado com sucesso!
                </div>
              )}

              {/* Transactions Container */}
              <div className="transactions-panel">
                <div className="transactions-header-row">
                  <span className="transactions-title">Transações</span>
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#8c929c' }}>
                    {recentTxs.length > 0 ? `${recentTxs.length} recente${recentTxs.length > 1 ? 's' : ''}` : ''}
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {recentTxs.length > 0 ? (
                    recentTxs.map(tx => {
                      const isIn = tx.impact > 0;
                      const date = new Date(tx.timestamp);
                      const timeStr = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
                      const isApple = tx.description.toLowerCase().includes('apple');
                      const isDeclined = tx.description.toLowerCase().includes('recusad') || tx.description.toLowerCase().includes('declin');
                      const match = tx.description.match(/\(\$([0-9.]+)\)/);
                      const displayAmount = (isDeclined && tx.impact === 0 && match)
                        ? parseFloat(match[1])
                        : Math.abs(tx.impact);
                      return (
                        <div key={tx.id} className="transactions-row-item">
                          <div className="transactions-logo-circle">
                            {isApple ? (
                              <span style={{ fontSize: 16 }}></span>
                            ) : isIn ? (
                              <ArrowDownLeft size={16} color="#10b981" />
                            ) : isDeclined ? (
                              <CreditCard size={16} color="#ef4444" />
                            ) : (
                              <CreditCard size={16} color="#ff5500" />
                            )}
                          </div>
                          <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                            <div className="transactions-meta-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: isDeclined ? '#ef4444' : '#ffffff' }}>
                              {tx.description}
                            </div>
                            <div className="transactions-meta-sub">
                              {isIn ? 'Depósito Solana USDT' : isDeclined ? 'Cartão Visa · Recusada' : 'Cartão Visa'} · {timeStr}
                            </div>
                          </div>
                          <div style={{ textAlign: 'right', flexShrink: 0 }}>
                            <div className="transactions-amount-val" style={{ color: isIn ? '#10b981' : isDeclined ? '#ef4444' : '#ffffff' }}>
                              {isIn ? '+' : isDeclined ? '× ' : '-'}${displayAmount.toFixed(2)}
                            </div>
                            <div style={{ fontSize: 10, color: '#717782', fontWeight: 600 }}>USD</div>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div style={{ textAlign: 'center', padding: '28px 16px', color: '#717782' }}>
                      <div style={{ fontSize: '24px', marginBottom: '8px' }}>💳</div>
                      <div style={{ fontSize: '13px', fontWeight: 700, color: '#fff', marginBottom: '4px' }}>
                        Nenhuma transação ainda
                      </div>
                      <div style={{ fontSize: '11px', color: '#717782', lineHeight: 1.5, maxWidth: '240px', margin: '0 auto' }}>
                        As compras realizadas no seu cartão Visa e depósitos aparecerão aqui em tempo real.
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ══════════════════════════ DEPOSIT ══════════════════════════ */}
          {tab === 'deposit' && (
            <div className="tab-slide-fade" style={{ paddingBottom: 100 }}>
              <DepositPanel
                userId={user.userId}
                userAddress={user.solanaAddress}
                tronAddress={user.tronAddress}
                onDepositSuccess={handleDepositSuccess}
              />
            </div>
          )}

          {/* ══════════════════════════ WITHDRAW ══════════════════════════ */}
          {tab === 'withdraw' && (
            <div className="tab-slide-fade" style={{ paddingBottom: 100 }}>
              <WithdrawPanel
                userId={user.userId}
                availableBalance={available}
                onWithdrawSuccess={() => { onRefresh(); setTab('home'); }}
                logAction={logAction}
              />
            </div>
          )}

          {/* ══════════════════════════ CARD ══════════════════════════ */}
          {tab === 'card' && (
            <div className="tab-slide-fade" style={{ paddingBottom: 100 }}>
              <RainCardPanel
                userWallet={{ 
                  address: user.solanaAddress, 
                  email: user.email,
                  username: user.username,
                  fullName: user.fullName
                } as any}
                logAction={logAction}
                kycStatus={kycStatus}
                onStartKYC={onStartKYC}
                onBack={() => setTab('home')}
              />
            </div>
          )}

        </div>

        <FloatingBottomDock active={tab} onChange={setTab} />
      </div>

      {/* ── Nome + @Username Registration Modal ── */}
      {showUsernameModal && (
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.88)', backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '20px', zIndex: 99999, animation: 'fadeIn 0.25s ease-out'
        }}>
          <div style={{
            background: 'linear-gradient(135deg, rgba(25,25,35,0.98) 0%, rgba(10,10,15,0.99) 100%)',
            border: '1px solid rgba(255, 94, 0, 0.25)',
            borderRadius: '30px', padding: '28px 22px',
            width: '100%', maxWidth: '350px', textAlign: 'center',
            boxShadow: '0 24px 60px rgba(0,0,0,0.85), 0 0 32px rgba(255, 94, 0, 0.12)',
            position: 'relative'
          }}>
            {/* Fechar button (if already has clean username) */}
            {isCleanHandle(userUsername) && (
              <button
                type="button"
                onClick={() => setShowUsernameModal(false)}
                style={{
                  position: 'absolute', top: 16, right: 16,
                  background: 'rgba(255,255,255,0.06)', border: 'none',
                  color: 'rgba(255,255,255,0.6)', width: 28, height: 28,
                  borderRadius: '50%', cursor: 'pointer', display: 'flex',
                  alignItems: 'center', justifyContent: 'center', fontSize: 13
                }}
              >
                ✕
              </button>
            )}

            {/* Icon */}
            <div style={{
              width: '56px', height: '56px', borderRadius: '18px',
              background: 'rgba(255, 94, 0, 0.1)', border: '1px solid rgba(255, 94, 0, 0.3)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 16px', fontSize: '24px', color: '#ff5e00',
              boxShadow: '0 0 20px rgba(255, 94, 0, 0.2)'
            }}>
              @
            </div>

            <h3 style={{ fontSize: '19px', fontWeight: 800, color: '#fff', margin: '0 0 6px', fontFamily: 'var(--font-display)' }}>
              Identidade KorePay
            </h3>
            <p style={{ fontSize: '12px', color: 'rgba(255,255,255,0.6)', lineHeight: 1.45, margin: '0 0 20px' }}>
              Cadastre seu nome e seu handle @ para ativar e personalizar sua conta no Telegram.
            </p>

            {/* Campo 1: Nome Completo */}
            <div style={{ textAlign: 'left', marginBottom: '14px' }}>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'rgba(255,255,255,0.7)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '6px' }}>
                Nome Completo
              </label>
              <input
                type="text"
                placeholder="Seu Nome Completo"
                value={modalName}
                onChange={(e) => {
                  setModalName(e.target.value);
                  setModalError('');
                }}
                disabled={modalLoading}
                style={{
                  width: '100%', height: '48px',
                  background: 'rgba(0,0,0,0.4)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: '14px',
                  padding: '0 14px',
                  color: '#fff', fontSize: '14px', fontWeight: 600,
                  outline: 'none', boxSizing: 'border-box'
                }}
              />
            </div>

            {/* Campo 2: @username */}
            <div style={{ textAlign: 'left', marginBottom: '18px' }}>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'rgba(255,255,255,0.7)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '6px' }}>
                Seu @username KorePay
              </label>
              <div style={{ position: 'relative' }}>
                <span style={{
                  position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)',
                  fontSize: '15px', fontWeight: 700, color: '#ff884d'
                }}>
                  @
                </span>
                <input
                  type="text"
                  placeholder="seu_handle"
                  value={modalInput}
                  onChange={(e) => {
                    setModalInput(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''));
                    setModalError('');
                  }}
                  disabled={modalLoading}
                  style={{
                    width: '100%', height: '48px',
                    background: 'rgba(0,0,0,0.4)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '14px',
                    padding: '0 14px 0 32px',
                    color: '#fff', fontSize: '14px', fontWeight: 600,
                    outline: 'none', transition: 'border-color 0.2s',
                    borderColor: modalError ? '#ff3344' : 'rgba(255,255,255,0.1)',
                    boxSizing: 'border-box'
                  }}
                />
              </div>
            </div>

            {modalError && (
              <p style={{ fontSize: '11px', color: '#ff4d5a', margin: '-10px 0 14px', fontWeight: 600, textAlign: 'left' }}>
                ⚠️ {modalError}
              </p>
            )}

            <button
              type="button"
              onClick={async () => {
                const handle = modalInput.trim().toLowerCase().replace(/^@/, '');
                const name = modalName.trim();
                if (!name) {
                  setModalError('Por favor, informe seu nome completo.');
                  return;
                }
                if (handle.length < 3 || handle.length > 15) {
                  setModalError('O username deve ter entre 3 e 15 caracteres.');
                  return;
                }
                setModalLoading(true);
                try {
                  const tgUser = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp?.initDataUnsafe?.user : null;
                  const res = await fetch('/api/sumsub-gateway', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ 
                      action: 'save-username', 
                      userId: user.userId, 
                      username: handle, 
                      fullName: name,
                      telegramId: tgUser?.id,
                      telegramUsername: tgUser?.username
                    })
                  });
                  const data = await res.json();
                  if (!res.ok) throw new Error(data.error || 'Erro ao salvar perfil.');
                  
                  setUserUsername(data.username);
                  if (data.fullName || name) setUserFullName(data.fullName || name);
                  user.username = data.username;
                  user.fullName = data.fullName || name;
                  setShowUsernameModal(false);
                  logAction('success', `Perfil de @${data.username} cadastrado com sucesso!`);
                } catch (err: any) {
                  setModalError(err.message);
                } finally {
                  setModalLoading(false);
                }
              }}
              disabled={modalLoading || modalInput.trim().length < 3 || !modalName.trim()}
              className="fintech-btn-primary"
              style={{
                width: '100%', height: '50px',
                fontSize: '14px',
                cursor: (modalLoading || modalInput.trim().length < 3 || !modalName.trim()) ? 'not-allowed' : 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                borderRadius: '14px'
              }}
            >
              {modalLoading ? 'Salvando Perfil...' : 'Confirmar e Ativar →'}
            </button>
          </div>
        </div>
      )}

      {/* ── Passkey / Device Registration Modal (Hidden in Telegram/iframe) ── */}
      {!showUsernameModal && !userHasPasskey && !isTelegramOrIframe && (
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(16px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '24px', zIndex: 99998, animation: 'fadeIn 0.25s ease-out'
        }}>
          <div style={{
            background: 'linear-gradient(135deg, rgba(25,25,35,0.95) 0%, rgba(10,10,15,0.98) 100%)',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: '32px', padding: '32px 24px',
            width: '100%', maxWidth: '340px', textAlign: 'center',
            boxShadow: '0 24px 60px rgba(0,0,0,0.8), 0 0 32px rgba(255,94,0,0.08)'
          }}>
            {/* High-tech Fingerprint Lock Icon */}
            <div style={{
              width: '60px', height: '60px', borderRadius: '20px',
              background: 'rgba(255, 94, 0, 0.08)', border: '1px solid rgba(255, 94, 0, 0.25)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 20px', fontSize: '24px', color: '#ff6600',
              boxShadow: '0 0 20px rgba(255, 94, 0, 0.15)'
            }}>
              🔑
            </div>

            <h3 style={{ fontSize: '18px', fontWeight: 800, color: '#fff', margin: '0 0 8px', fontFamily: 'var(--font-display)' }}>Dispositivo Confiável</h3>
            <p style={{ fontSize: '12px', color: 'rgba(255,255,255,0.5)', lineHeight: 1.5, margin: '0 0 24px' }}>
              Ative a biometria nativa deste dispositivo (Face ID, Touch ID ou PIN). Isso garante o acesso rápido e seguro apenas por este celular/computador.
            </p>

            {passkeyError && (
              <p style={{ fontSize: '11px', color: '#ff3344', margin: '0 0 16px', fontWeight: 500 }}>
                ⚠️ {passkeyError}
              </p>
            )}

            <button
              onClick={async () => {
                setPasskeyLoading(true);
                setPasskeyError('');
                try {
                  // 1. Get registration options from backend
                  const optRes = await fetch('/api/sumsub-gateway', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'webauthn-register-options', userId: user.userId, email: user.email })
                  });
                  const options = await optRes.json();
                  if (!optRes.ok) throw new Error(options.error || 'Erro ao iniciar registro de passkey.');

                  // 2. start registration with browser WebAuthn API
                  const { startRegistration } = await import('@simplewebauthn/browser');
                  const regResult = await startRegistration({ optionsJSON: options });

                  // 3. verify registration response on backend
                  const verRes = await fetch('/api/sumsub-gateway', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'webauthn-verify-registration', userId: user.userId, credential: regResult })
                  });
                  const verData = await verRes.json();
                  if (!verRes.ok) throw new Error(verData.error || 'Erro ao salvar credencial.');

                  setUserHasPasskey(true);
                  // Update parent session as well
                  user.hasPasskey = true;
                  logAction('success', 'Dispositivo confiável registrado com sucesso!');
                } catch (err: any) {
                  console.error('[WebAuthn Reg] Error:', err);
                  setPasskeyError(err.message || 'Falha ao registrar biometria.');
                } finally {
                  setPasskeyLoading(false);
                }
              }}
              disabled={passkeyLoading}
              className="fintech-btn-primary"
              style={{
                width: '100%', height: '50px',
                fontSize: '14px',
                cursor: passkeyLoading ? 'not-allowed' : 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center'
              }}
            >
              {passkeyLoading ? 'Verificando...' : 'Ativar Biometria / Face ID'}
            </button>

            <button
              type="button"
              onClick={() => {
                setUserHasPasskey(true);
                try {
                  localStorage.setItem(`korepay_skip_passkey_${user.userId}`, 'true');
                } catch {}
              }}
              style={{
                background: 'none', border: 'none',
                color: '#ff5e00', fontSize: '12px', fontWeight: 700,
                cursor: 'pointer', fontFamily: 'var(--font-sans)',
                marginTop: '14px', textDecoration: 'underline'
              }}
            >
              Pular / Continuar sem Biometria →
            </button>

            <button
              onClick={onLogout}
              style={{
                background: 'none', border: 'none',
                color: 'rgba(255, 255, 255, 0.4)', fontSize: '11px',
                cursor: 'pointer', fontFamily: 'var(--font-sans)',
                marginTop: '12px'
              }}
            >
              Cancelar e Sair
            </button>
          </div>
        </div>
      )}

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
    </div>
  );
};

// ─── Styles & sub-components ─────────────────────────────────────────────────

const iconBtnStyle: React.CSSProperties = {
  width: 32, height: 32, borderRadius: '50%',
  background: 'rgba(255,255,255,0.04)',
  border: '1px solid rgba(255,255,255,0.06)',
  color: 'rgba(255,255,255,0.7)', cursor: 'pointer',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  transition: 'all 0.15s'
};

const actionCircleStyle: React.CSSProperties = {
  width: 54, height: 54, borderRadius: '50%',
  background: 'rgba(255, 255, 255, 0.03)',
  border: '1px solid rgba(255, 255, 255, 0.08)',
  cursor: 'pointer',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  transition: 'all 0.2s',
  boxShadow: '0 4px 15px rgba(0, 0, 0, 0.2)'
};
