import React, { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, CreditCard, History, RefreshCw, LogOut, Eye, EyeOff, ChevronRight, Search, Bell } from 'lucide-react';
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

  const [int, dec] = display.toFixed(2).split('.');
  return (
    <span>
      <span style={{ fontSize: 34, fontWeight: 800, fontFamily: 'var(--font-display)', letterSpacing: '-0.02em', color: '#fff' }}>${int}</span>
      <span style={{ fontSize: 20, fontWeight: 600, color: 'rgba(255,255,255,0.45)', fontFamily: 'var(--font-display)' }}>.{dec}</span>
    </span>
  );
}

// ─── Transaction Item ─────────────────────────────────────────────────────────

function TxItem({ tx }: { tx: Transaction }) {
  const isIn = tx.impact > 0;
  const date = new Date(tx.timestamp);
  const timeStr = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const dateStr = date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 12,
      padding: '12px 14px',
      background: 'rgba(255, 255, 255, 0.02)',
      borderRadius: '16px',
      border: '1px solid rgba(255, 255, 255, 0.04)',
      marginBottom: '8px'
    }}>
      <div style={{
        width: 38, height: 38, borderRadius: '50%', flexShrink: 0,
        background: isIn ? 'rgba(0,229,163,0.1)' : 'rgba(255,255,255,0.05)',
        border: `1px solid ${isIn ? 'rgba(0,229,163,0.25)' : 'rgba(255,255,255,0.08)'}`,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: isIn ? 'var(--color-mint)' : 'rgba(255,255,255,0.7)'
      }}>
        {isIn ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: '#fff', marginBottom: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {tx.description}
        </div>
        <div style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>{dateStr} · {timeStr}</div>
      </div>
      <div style={{ textAlign: 'right', flexShrink: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: isIn ? 'var(--color-mint)' : '#fff' }}>
          {isIn ? '+' : ''}{tx.impact.toFixed(2)}
        </div>
        <div style={{ fontSize: 10, color: 'var(--color-text-muted)' }}>USDT</div>
      </div>
    </div>
  );
}

// ─── Bottom Nav ───────────────────────────────────────────────────────────────

function BottomNav({ active, onChange }: { active: Tab; onChange: (t: Tab) => void }) {
  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'home', label: 'Início', icon: <span style={{ fontSize: 18 }}>⌂</span> },
    { id: 'deposit', label: 'Receber', icon: <ArrowDownLeft size={18} /> },
    { id: 'withdraw', label: 'Pagar', icon: <ArrowUpRight size={18} /> },
    { id: 'card', label: 'Cartão', icon: <CreditCard size={18} /> },
  ];

  return (
    <div style={{
      position: 'absolute', bottom: 0, left: 0, right: 0, height: 68,
      background: 'rgba(5, 7, 12, 0.95)', backdropFilter: 'blur(30px)',
      borderTop: '1px solid rgba(255,255,255,0.06)',
      display: 'flex', alignItems: 'center', padding: '0 4px', zIndex: 100
    }}>
      {tabs.map(t => {
        const isActive = active === t.id;
        return (
          <button key={t.id} onClick={() => onChange(t.id)}
            style={{
              flex: 1, height: '100%', display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center', gap: 4,
              background: 'none', border: 'none', cursor: 'pointer',
              color: isActive ? 'var(--color-mint)' : 'var(--color-text-muted)',
              transition: 'color 0.2s', padding: 0
            }}
          >
            <div style={{
              width: 36, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center',
              borderRadius: 8, background: isActive ? 'rgba(0,229,163,0.12)' : 'transparent',
              transition: 'background 0.2s'
            }}>
              {t.icon}
            </div>
            <span style={{ fontSize: 10, fontWeight: isActive ? 700 : 500, fontFamily: 'var(--font-sans)' }}>
              {t.label}
            </span>
          </button>
        );
      })}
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

  // Username states
  const [userUsername, setUserUsername] = useState(user.username || '');
  const [showUsernameModal, setShowUsernameModal] = useState(!user.username);
  const [modalInput, setModalInput] = useState('');
  const [modalError, setModalError] = useState('');
  const [modalLoading, setModalLoading] = useState(false);

  // Passkey states
  const [userHasPasskey, setUserHasPasskey] = useState(user.hasPasskey || false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [passkeyError, setPasskeyError] = useState('');

  const { available } = ledger.balance;
  const displayUsername = userUsername ? `@${userUsername}` : user.email.split('@')[0];
  const initials = (userUsername || user.email || 'SH').slice(0, 2).toUpperCase();
  const recentTxs = [...ledger.transactions].slice(0, 8);

  function handleDepositSuccess(amount: number) {
    setDepositBanner(true);
    logAction('success', `Depósito de ${amount} USDT creditado!`);
    onRefresh();
    setTimeout(() => setDepositBanner(false), 4000);
  }

  return (
    <div className="kast-backdrop">
      <div className="kast-phone-frame" style={{ background: '#05070c' }}>
        
        {/* Glow ambient background effects */}
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: '220px',
          background: 'radial-gradient(circle at 50% -20%, rgba(59, 130, 246, 0.2), rgba(139, 92, 246, 0.05) 60%, transparent)',
          pointerEvents: 'none', zIndex: 1
        }} />
        
        <div className="kast-dynamic-island" style={{ zIndex: 10 }} />

        <div className="kast-screen" style={{ zIndex: 2, display: 'flex', flexDirection: 'column' }}>

          {/* ── Header ── */}
          <div className="kast-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28, zIndex: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{
                width: 36, height: 36, borderRadius: '50%',
                background: 'linear-gradient(135deg, #10b981, #059669)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 13, fontWeight: 800, color: '#fff', fontFamily: 'var(--font-display)',
                boxShadow: '0 4px 10px rgba(16, 185, 129, 0.2)'
              }}>
                {initials}
              </div>
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>Bem-vindo de volta,</div>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#fff', maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {displayUsername}
                </div>
              </div>
            </div>
            
            <div style={{ display: 'flex', gap: 8 }}>
              <button style={iconBtnStyle}><Search size={14} /></button>
              <button style={iconBtnStyle}><Bell size={14} /></button>
              <button onClick={onRefresh} style={iconBtnStyle}>
                <RefreshCw size={14} style={{ animation: balanceLoading ? 'spin 1s linear infinite' : 'none' }} />
              </button>
              <button onClick={onLogout} style={iconBtnStyle}><LogOut size={14} /></button>
            </div>
          </div>

          {/* ── Tab title (non-home) ── */}
          {tab !== 'home' && (
            <div style={{ fontSize: 18, fontWeight: 800, fontFamily: 'var(--font-display)', marginBottom: 20, color: '#fff', zIndex: 10 }}>
              {{ deposit: 'Receber USDT', withdraw: 'Pagar / Sacar', card: 'Cartão Virtual' }[tab]}
            </div>
          )}

          {/* ══════════════════════════ HOME ══════════════════════════ */}
          {tab === 'home' && (
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflowY: 'auto', paddingBottom: 72 }} className="hide-scrollbar">
              
              {/* Balance centralizado */}
              <div style={{ textAlign: 'center', marginBottom: 28, zIndex: 5 }}>
                <div style={{ fontSize: 12, color: 'var(--color-text-muted)', marginBottom: 6, fontWeight: 500, letterSpacing: '0.05em' }}>
                  Saldo Total
                </div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, justifyContent: 'center' }}>
                  {hideBalance
                    ? <span style={{ fontSize: 32, fontWeight: 800, letterSpacing: 4, color: 'var(--color-text-muted)' }}>••••••</span>
                    : balanceLoading
                      ? <span style={{ fontSize: 32, fontWeight: 800, color: 'var(--color-text-muted)' }}>···</span>
                      : <AnimatedBalance value={available} />
                  }
                  <button onClick={() => setHideBalance(!hideBalance)} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.3)', cursor: 'pointer', padding: 4 }}>
                    {hideBalance ? <Eye size={16} /> : <EyeOff size={16} />}
                  </button>
                </div>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: 10 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-mint)', background: 'rgba(16, 185, 129, 0.08)', padding: '2px 8px', borderRadius: 12, border: '1px solid rgba(16, 185, 129, 0.15)' }}>
                    ↗ +0.00%
                  </div>
                </div>
              </div>

              {/* Action buttons (Receber, Pagar, Cartão) - Premium Circular Pills */}
              <div style={{ display: 'flex', justifyContent: 'center', gap: 20, marginBottom: 26, zIndex: 5 }}>
                
                {/* RECEBER */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                  <button onClick={() => setTab('deposit')} style={actionCircleStyle}>
                    <ArrowDownLeft size={20} color="var(--color-mint)" />
                  </button>
                  <span style={{ fontSize: 11, fontWeight: 600, color: '#fff' }}>Receber</span>
                </div>

                {/* PAGAR */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                  <button onClick={() => setTab('withdraw')} style={actionCircleStyle}>
                    <ArrowUpRight size={20} color="#fff" />
                  </button>
                  <span style={{ fontSize: 11, fontWeight: 600, color: '#fff' }}>Pagar</span>
                </div>

                {/* CARTÃO */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                  <button onClick={() => setTab('card')} style={actionCircleStyle}>
                    <CreditCard size={18} color="#60a5fa" />
                  </button>
                  <span style={{ fontSize: 11, fontWeight: 600, color: '#fff' }}>Cartão</span>
                </div>

              </div>

              {/* Glowing Card (Portfolio Highlight / Banner) */}
              <div style={{
                background: 'linear-gradient(135deg, rgba(79, 70, 229, 0.15) 0%, rgba(124, 58, 237, 0.15) 100%)',
                border: '1px solid rgba(139, 92, 246, 0.25)',
                borderRadius: 22, padding: '18px 20px', marginBottom: 24, position: 'relative', overflow: 'hidden',
                boxShadow: '0 8px 32px rgba(124, 58, 237, 0.08)'
              }}>
                <div style={{
                  position: 'absolute', top: -30, right: -30, width: 90, height: 90, borderRadius: '50%',
                  background: 'radial-gradient(circle, rgba(124, 58, 237, 0.3) 0%, transparent 70%)', pointerEvents: 'none'
                }} />
                
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                  <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#818cf8' }} />
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#818cf8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Cartão Virtual
                  </span>
                </div>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#fff', lineHeight: 1.4, marginBottom: 6 }}>
                  Pague com seu saldo USDT
                </div>
                <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', lineHeight: 1.5, marginBottom: 12 }}>
                  Use o seu saldo contábil instantaneamente para fazer compras físicas ou online em milhões de estabelecimentos de forma segura.
                </div>
                
                <button onClick={() => setTab('card')} style={{
                  background: 'rgba(255,255,255,0.08)', border: 'none', color: '#fff',
                  padding: '6px 12px', borderRadius: 10, fontSize: 10, fontWeight: 700,
                  cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, transition: 'all 0.2s'
                }}>
                  Ativar ou ver meu cartão <ChevronRight size={10} />
                </button>
              </div>

              {/* Ativos / Portfólio */}
              <div style={{ marginBottom: 24 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 12 }}>
                  Ativos
                </div>
                
                {/* USDT Row */}
                <div style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '14px 16px', background: 'rgba(255,255,255,0.02)',
                  border: '1px solid rgba(255,255,255,0.05)', borderRadius: 18
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{
                      width: 36, height: 36, borderRadius: '50%',
                      background: 'rgba(16, 185, 129, 0.1)',
                      border: '1px solid rgba(16, 185, 129, 0.2)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 16, color: 'var(--color-mint)'
                    }}>
                      T
                    </div>
                    <div style={{ textAlign: 'left' }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#fff' }}>USDT (Tether)</div>
                      <div style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>Solana Network</div>
                    </div>
                  </div>
                  
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#fff' }}>
                      {available.toFixed(2)} USDT
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--color-text-gray)' }}>
                      $ {available.toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Deposit banner */}
              {depositBanner && (
                <div style={{ padding: '10px 14px', marginBottom: 14, background: 'rgba(0,229,163,0.08)', border: '1px solid rgba(0,229,163,0.25)', borderRadius: 12, color: 'var(--color-mint)', fontSize: 12, fontWeight: 600, animation: 'fadeIn 0.3s ease' }}>
                  ✅ Recebimento creditado com sucesso!
                </div>
              )}

              {/* Transactions */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.4)', letterSpacing: '0.05em', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <History size={13} /> Histórico Contábil
                  </div>
                  {recentTxs.length > 0 && (
                    <span style={{ fontSize: 10, color: 'var(--color-text-muted)' }}>{recentTxs.length} registros</span>
                  )}
                </div>

                {recentTxs.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '28px 20px', background: 'rgba(255,255,255,0.01)', border: '1px solid rgba(255,255,255,0.04)', borderRadius: 16 }}>
                    <div style={{ fontSize: 26, marginBottom: 10 }}>🌱</div>
                    <p style={{ fontSize: 12, color: 'var(--color-text-muted)', lineHeight: 1.6, margin: 0 }}>
                      Nenhuma transação ainda.<br />Faça seu primeiro recebimento USDT!
                    </p>
                  </div>
                ) : (
                  recentTxs.map(tx => <TxItem key={tx.id} tx={tx} />)
                )}
              </div>
            </div>
          )}

          {/* ══════════════════════════ DEPOSIT ══════════════════════════ */}
          {tab === 'deposit' && (
            <DepositPanel
              userId={user.userId}
              userAddress={user.solanaAddress}
              onDepositSuccess={handleDepositSuccess}
            />
          )}

          {/* ══════════════════════════ WITHDRAW ══════════════════════════ */}
          {tab === 'withdraw' && (
            <WithdrawPanel
              userId={user.userId}
              availableBalance={available}
              onWithdrawSuccess={() => { onRefresh(); setTab('home'); }}
              logAction={logAction}
            />
          )}

          {/* ══════════════════════════ CARD ══════════════════════════ */}
          {tab === 'card' && (
            <RainCardPanel
              userWallet={{ address: user.solanaAddress, email: user.email } as any}
              logAction={logAction}
              kycStatus={kycStatus}
              onStartKYC={onStartKYC}
            />
          )}

        </div>

        <BottomNav active={tab} onChange={setTab} />
      </div>

      {/* ── Instagram-Style Username Registration Modal ── */}
      {showUsernameModal && (
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(16px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '24px', zIndex: 99999, animation: 'fadeIn 0.25s ease-out'
        }}>
          <div style={{
            background: 'linear-gradient(135deg, rgba(25,25,35,0.95) 0%, rgba(10,10,15,0.98) 100%)',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: '32px', padding: '32px 24px',
            width: '100%', maxWidth: '340px', textAlign: 'center',
            boxShadow: '0 24px 60px rgba(0,0,0,0.8), 0 0 32px rgba(0,229,163,0.05)'
          }}>
            {/* High-tech Icon */}
            <div style={{
              width: '60px', height: '60px', borderRadius: '20px',
              background: 'rgba(0,229,163,0.08)', border: '1px solid rgba(0,229,163,0.15)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 20px', fontSize: '24px', color: 'var(--color-mint)',
              boxShadow: '0 0 20px rgba(0,229,163,0.05)'
            }}>
              @
            </div>

            <h3 style={{ fontSize: '18px', fontWeight: 800, color: '#fff', margin: '0 0 8px', fontFamily: 'var(--font-display)' }}>Escolha seu @username</h3>
            <p style={{ fontSize: '12px', color: 'rgba(255,255,255,0.5)', lineHeight: 1.5, margin: '0 0 24px' }}>
              Crie sua identidade de pagamentos. Seus contatos poderão enviar USDT para você usando seu handle.
            </p>

            <div style={{ position: 'relative', marginBottom: '18px' }}>
              <span style={{
                position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)',
                fontSize: '15px', fontWeight: 700, color: 'var(--color-mint)'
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
                  width: '100%', height: '50px',
                  background: 'rgba(0,0,0,0.3)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: '14px',
                  padding: '0 16px 0 32px',
                  color: '#fff', fontSize: '15px', fontWeight: 600,
                  outline: 'none', transition: 'border-color 0.2s',
                  borderColor: modalError ? '#ff3344' : 'rgba(255,255,255,0.08)'
                }}
              />
            </div>

            {modalError && (
              <p style={{ fontSize: '11px', color: '#ff3344', margin: '-10px 0 16px', fontWeight: 500 }}>
                ⚠️ {modalError}
              </p>
            )}

            <button
              onClick={async () => {
                const handle = modalInput.trim();
                if (handle.length < 3 || handle.length > 15) {
                  setModalError('O username deve ter entre 3 e 15 caracteres.');
                  return;
                }
                setModalLoading(true);
                try {
                  const res = await fetch('/api/sumsub-gateway', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'save-username', userId: user.userId, username: handle })
                  });
                  const data = await res.json();
                  if (!res.ok) throw new Error(data.error || 'Erro ao salvar username.');
                  
                  setUserUsername(data.username);
                  setShowUsernameModal(false);
                  logAction('success', `Username @${data.username} registrado!`);
                } catch (err: any) {
                  setModalError(err.message);
                } finally {
                  setModalLoading(false);
                }
              }}
              disabled={modalLoading || modalInput.trim().length < 3}
              style={{
                width: '100%', height: '48px',
                background: 'linear-gradient(135deg, #00e5a3, #00b87c)',
                border: 'none', borderRadius: '14px',
                color: '#000', fontSize: '14px', fontWeight: 800,
                cursor: 'pointer', display: 'flex', alignItems: 'center',
                justifyContent: 'center', boxShadow: '0 4px 16px rgba(0,229,163,0.2)',
                transition: 'opacity 0.2s',
                opacity: (modalLoading || modalInput.trim().length < 3) ? 0.6 : 1
              }}
            >
              {modalLoading ? 'Salvando...' : 'Confirmar Username'}
            </button>
          </div>
        </div>
      )}

      {/* ── Passkey / Device Registration Modal ── */}
      {!showUsernameModal && !userHasPasskey && (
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
            boxShadow: '0 24px 60px rgba(0,0,0,0.8), 0 0 32px rgba(0,229,163,0.05)'
          }}>
            {/* High-tech Fingerprint Lock Icon */}
            <div style={{
              width: '60px', height: '60px', borderRadius: '20px',
              background: 'rgba(0,229,163,0.08)', border: '1px solid rgba(0,229,163,0.15)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 20px', fontSize: '24px', color: 'var(--color-mint)',
              boxShadow: '0 0 20px rgba(0,229,163,0.05)'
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
              style={{
                width: '100%', height: '48px',
                background: 'linear-gradient(135deg, #00e5a3, #00b87c)',
                border: 'none', borderRadius: '14px',
                color: '#000', fontSize: '14px', fontWeight: 800,
                cursor: 'pointer', display: 'flex', alignItems: 'center',
                justifyContent: 'center', boxShadow: '0 4px 16px rgba(0,229,163,0.2)',
                transition: 'opacity 0.2s',
                opacity: passkeyLoading ? 0.6 : 1
              }}
            >
              {passkeyLoading ? 'Verificando...' : 'Ativar Biometria / Face ID'}
            </button>

            <button
              onClick={onLogout}
              style={{
                background: 'none', border: 'none',
                color: 'rgba(255, 255, 255, 0.4)', fontSize: '11px',
                cursor: 'pointer', fontFamily: 'var(--font-sans)',
                marginTop: '16px'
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
