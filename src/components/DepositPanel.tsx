import { useState, useEffect, useRef } from 'react';
import { SolanaIcon, TronIcon } from './NetworkIcons';

interface DepositPanelProps {
  userId: string;
  userAddress?: string; // Solana address
  tronAddress?: string; // TRON address
  onDepositSuccess?: (amount: number) => void;
}

type DepositNetwork = 'solana' | 'tron';

export default function DepositPanel({ userId, userAddress, tronAddress, onDepositSuccess }: DepositPanelProps) {
  const [selectedNetwork, setSelectedNetwork] = useState<DepositNetwork>('solana');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string; amount?: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const [pulse, setPulse] = useState(false);
  const isMounted = useRef(true);

  const activeAddress = selectedNetwork === 'solana' ? userAddress : tronAddress;
  const depositAddress = activeAddress || 'Carregando...';

  function copyAddress() {
    if (!activeAddress) return;
    navigator.clipboard.writeText(activeAddress);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  // Automatic on-chain listener (polls every 5 seconds for the active network)
  async function checkForDeposits(silent = true) {
    if (!userId || !activeAddress || checking) return;
    if (!silent) setChecking(true);
    setPulse(true);

    try {
      const action = selectedNetwork === 'solana' ? 'check-user-deposits' : 'check-user-deposits-tron';
      const bodyPayload = selectedNetwork === 'solana'
        ? { action, userId, userAddress: activeAddress }
        : { action, userId, tronAddress: activeAddress };

      const resp = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload)
      });
      const data = await resp.json();

      if (!isMounted.current) return;

      if (data.success && data.swept) {
        const netName = selectedNetwork === 'solana' ? 'Solana (SPL)' : 'TRON (TRC-20)';
        setResult({
          success: true,
          message: `🎉 Depósito de $${data.amount.toFixed(2)} USDT (${netName}) recebido e creditado automaticamente!`,
          amount: data.amount
        });
        onDepositSuccess?.(data.amount);
      }
    } catch {
      // Background checks fail silently without interrupting the user
    } finally {
      if (isMounted.current) {
        if (!silent) setChecking(false);
        setTimeout(() => setPulse(false), 1000);
      }
    }
  }

  useEffect(() => {
    isMounted.current = true;
    if (!userId || !activeAddress) return;

    // Run first check immediately on mount or when switching network
    checkForDeposits(true);

    // Auto-listen every 5 seconds
    const interval = setInterval(() => {
      checkForDeposits(true);
    }, 5000);

    return () => {
      isMounted.current = false;
      clearInterval(interval);
    };
  }, [userId, activeAddress, selectedNetwork]);

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '4px 2px', maxWidth: '375px', margin: '0 auto', boxSizing: 'border-box' }}>
      
      {/* 1. Network Selector Tabs */}
      <div style={{
        display: 'flex',
        gap: '6px',
        background: 'rgba(255, 255, 255, 0.03)',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: '16px',
        padding: '4px'
      }}>
        <button
          type="button"
          onClick={() => { setSelectedNetwork('solana'); setResult(null); }}
          style={{
            flex: 1,
            padding: '10px 8px',
            borderRadius: '12px',
            border: selectedNetwork === 'solana' ? '1px solid rgba(255, 94, 0, 0.4)' : '1px solid transparent',
            background: selectedNetwork === 'solana' ? 'rgba(255, 94, 0, 0.16)' : 'transparent',
            color: selectedNetwork === 'solana' ? '#ff884d' : 'var(--color-text-muted)',
            fontWeight: 800,
            fontSize: '12px',
            fontFamily: 'var(--font-display)',
            cursor: 'pointer',
            transition: 'all 0.2s ease',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px'
          }}
        >
          <SolanaIcon size={16} />
          <span>Solana (SPL)</span>
        </button>

        <button
          type="button"
          onClick={() => { setSelectedNetwork('tron'); setResult(null); }}
          style={{
            flex: 1,
            padding: '10px 8px',
            borderRadius: '12px',
            border: selectedNetwork === 'tron' ? '1px solid rgba(255, 94, 0, 0.4)' : '1px solid transparent',
            background: selectedNetwork === 'tron' ? 'rgba(255, 94, 0, 0.16)' : 'transparent',
            color: selectedNetwork === 'tron' ? '#ff884d' : 'var(--color-text-muted)',
            fontWeight: 800,
            fontSize: '12px',
            fontFamily: 'var(--font-display)',
            cursor: 'pointer',
            transition: 'all 0.2s ease',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px'
          }}
        >
          <TronIcon size={16} />
          <span>TRON (TRC-20)</span>
        </button>
      </div>

      {/* 2. Subtitle Instruction */}
      <div style={{ textAlign: 'left' }}>
        <p style={{ fontSize: '12px', color: 'var(--color-text-gray)', margin: 0, lineHeight: 1.4 }}>
          Envie <strong>USDT {selectedNetwork === 'solana' ? '(SPL)' : '(TRC-20)'}</strong> para este endereço. O saldo é detectado e creditado <strong>automaticamente</strong> na sua conta.
        </p>
      </div>

      {/* 3. QR Code Box (Obsidian Ember Mesh Container) */}
      <div style={{
        background: 'rgba(0,0,0,0.5)',
        border: '1.5px solid rgba(255, 94, 0, 0.25)',
        boxShadow: '0 8px 32px rgba(255, 94, 0, 0.08), inset 0 1px 1px rgba(255,255,255,0.05)',
        borderRadius: '24px',
        padding: '24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        aspectRatio: '1/1',
        position: 'relative',
        overflow: 'hidden'
      }}>
        {/* Decorative corner borders */}
        <div style={{ position: 'absolute', top: 12, left: 12, width: 14, height: 14, borderTop: '2px solid #ff5e00', borderLeft: '2px solid #ff5e00', borderRadius: '4px 0 0 0' }} />
        <div style={{ position: 'absolute', top: 12, right: 12, width: 14, height: 14, borderTop: '2px solid #ff5e00', borderRight: '2px solid #ff5e00', borderRadius: '0 4px 0 0' }} />
        <div style={{ position: 'absolute', bottom: 12, left: 12, width: 14, height: 14, borderBottom: '2px solid #ff5e00', borderLeft: '2px solid #ff5e00', borderRadius: '0 0 0 4px' }} />
        <div style={{ position: 'absolute', bottom: 12, right: 12, width: 14, height: 14, borderBottom: '2px solid #ff5e00', borderRight: '2px solid #ff5e00', borderRadius: '0 0 4px 0' }} />

        {activeAddress ? (
          <img 
            src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&color=ffffff&bgcolor=000000&qzone=1&data=${encodeURIComponent(depositAddress)}`} 
            alt={`${selectedNetwork.toUpperCase()} Deposit QR Code`}
            style={{
              width: '85%',
              height: '85%',
              objectFit: 'contain',
              borderRadius: '16px',
              border: '2px solid rgba(255,255,255,0.08)',
              padding: '6px',
              background: '#000'
            }}
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            <div className="fintech-spinner" />
            <span style={{ color: 'var(--color-text-muted)', fontSize: '12px', fontFamily: 'var(--font-sans)', fontWeight: 600 }}>
              Gerando carteira {selectedNetwork === 'solana' ? 'Solana' : 'TRON'}...
            </span>
          </div>
        )}
      </div>

      {/* 4. Automatic Real-Time Listener Status Banner */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        background: 'rgba(255, 94, 0, 0.05)',
        border: '1px solid rgba(255, 94, 0, 0.2)',
        borderRadius: '16px',
        padding: '12px 14px',
        textAlign: 'left'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{
            width: 8, height: 8, borderRadius: '50%',
            background: pulse ? '#ff884d' : '#ff5e00',
            boxShadow: pulse ? '0 0 12px #ff884d' : '0 0 6px #ff5e00',
            display: 'inline-block',
            transition: 'all 0.3s'
          }} />
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: 11, fontWeight: 800, color: '#ffffff', fontFamily: 'var(--font-display)' }}>
              Detecção On-Chain Automática Ativa
            </span>
            <span style={{ fontSize: 10, color: 'var(--color-text-muted)' }}>
              Escutando a rede {selectedNetwork === 'solana' ? 'Solana' : 'TRON'} a cada 5 segundos...
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => checkForDeposits(false)}
          disabled={checking}
          title="Verificar agora"
          style={{
            background: 'rgba(255, 255, 255, 0.04)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            color: '#ff884d',
            padding: '5px 9px',
            borderRadius: '8px',
            fontSize: '10px',
            fontWeight: 800,
            cursor: checking ? 'not-allowed' : 'pointer'
          }}
        >
          {checking ? '...' : '↺'}
        </button>
      </div>

      {/* 5. Wallet Address Display */}
      <div style={{
        background: 'rgba(255,255,255,0.015)',
        border: '1px solid rgba(255,255,255,0.04)',
        borderRadius: '18px',
        padding: '14px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
        textAlign: 'left'
      }}>
        <div style={{ fontSize: '10px', fontWeight: 800, color: 'var(--color-text-muted)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
          Endereço para Depósito ({selectedNetwork === 'solana' ? 'Solana USDT - SPL' : 'TRON USDT - TRC-20'})
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
          <span style={{ 
            fontFamily: 'var(--font-mono)', 
            fontSize: '12px', 
            color: '#fff',
            letterSpacing: '0.02em',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            flex: 1
          }}>
            {depositAddress}
          </span>
          <button 
            type="button"
            onClick={copyAddress}
            disabled={!activeAddress}
            style={{
              padding: '8px 14px',
              borderRadius: '10px',
              border: '1px solid rgba(255, 94, 0, 0.3)',
              background: copied ? 'rgba(255, 94, 0, 0.25)' : 'rgba(255, 94, 0, 0.1)',
              color: '#ff884d',
              fontSize: '11px',
              fontWeight: 800,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'all 0.2s ease',
              fontFamily: 'var(--font-display)'
            }}
          >
            {copied ? 'Copiado!' : 'Copiar'}
          </button>
        </div>
      </div>

      {/* 6. Strict Network Warning */}
      <div style={{
        background: 'rgba(239, 68, 68, 0.08)',
        border: '1px solid rgba(239, 68, 68, 0.25)',
        borderRadius: '14px',
        padding: '10px 14px',
        textAlign: 'left',
        display: 'flex',
        alignItems: 'center',
        gap: '10px'
      }}>
        <span style={{ fontSize: '16px' }}>⚠️</span>
        <span style={{ fontSize: '11px', color: '#fca5a5', lineHeight: 1.4, fontWeight: 500 }}>
          {selectedNetwork === 'solana'
            ? 'Envie exclusivamente USDT na rede Solana (SPL). O envio de SOL nativo ou de tokens de outras redes pode resultar em perda.'
            : 'Envie exclusivamente USDT na rede TRON (TRC-20). O envio de TRX nativo ou de tokens de outras redes pode resultar em perda.'
          }
        </span>
      </div>

      {/* 7. Success Toast Banner */}
      {result && (
        <div className="fade-in" style={{
          padding: '14px 16px',
          borderRadius: '16px',
          border: `1px solid ${result.success ? 'rgba(255, 94, 0, 0.4)' : 'rgba(239, 68, 68, 0.25)'}`,
          background: result.success ? 'rgba(255, 94, 0, 0.12)' : 'rgba(239, 68, 68, 0.06)',
          color: result.success ? '#ffffff' : '#ff4d5a',
          fontSize: '13px',
          lineHeight: 1.5,
          fontWeight: 700,
          textAlign: 'center',
          boxShadow: result.success ? '0 4px 20px rgba(255, 94, 0, 0.2)' : 'none'
        }}>
          {result.message}
        </div>
      )}

    </div>
  );
}
