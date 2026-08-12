import { useState } from 'react';

interface DepositPanelProps {
  userId: string;
  userAddress?: string;
  onDepositSuccess?: (amount: number) => void;
}

export default function DepositPanel({ userId, userAddress, onDepositSuccess }: DepositPanelProps) {
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string; amount?: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const [network, setNetwork] = useState<'solana' | 'ethereum'>('solana');

  const depositAddress = userAddress || 'Carregando...';

  function copyAddress() {
    if (!userAddress) return;
    navigator.clipboard.writeText(userAddress);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleCheck() {
    if (!userId || !userAddress) return;
    setChecking(true);
    setResult(null);

    try {
      const body = { userId, userAddress };

      const resp = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'check-user-deposits', ...body })
      });
      const data = await resp.json();

      if (data.success && data.swept) {
        setResult({ success: true, message: `✅ $${data.amount.toFixed(2)} USDT creditados com sucesso!`, amount: data.amount });
        onDepositSuccess?.(data.amount);
      } else if (data.success && !data.swept) {
        setResult({ success: false, message: data.message || 'Nenhum depósito pendente encontrado ainda. Certifique-se de que enviou USDT na rede Solana.' });
      } else {
        setResult({ success: false, message: data.error || 'Erro ao verificar depósito.' });
      }
    } catch (err: any) {
      setResult({ success: false, message: 'Erro de conexão: ' + err.message });
    } finally {
      setChecking(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', padding: '8px 4px', maxWidth: '375px', margin: '0 auto', boxSizing: 'border-box' }}>
      
      {/* 1. Title & Subtitle */}
      <div style={{ textAlign: 'left', marginTop: '4px' }}>
        <h2 style={{ 
          fontSize: '25px', 
          fontWeight: 800, 
          color: 'var(--color-primary)', 
          margin: '0 0 6px',
          fontFamily: 'var(--font-display)',
          letterSpacing: '-0.02em',
          background: 'linear-gradient(135deg, #00e5a3 0%, #00b3ff 100%)',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent'
        }}>
          Receber Pagamento
        </h2>
        <p style={{ fontSize: '13px', color: 'var(--color-text-gray)', margin: 0, lineHeight: 1.4 }}>
          Selecione a rede e compartilhe seu QR Code.
        </p>
      </div>

      {/* 2. QR Code Box (Mesh Container) */}
      <div style={{
        background: 'rgba(0,0,0,0.4)',
        border: '1.5px solid rgba(0, 229, 163, 0.25)',
        boxShadow: '0 8px 32px rgba(0, 229, 163, 0.05), inset 0 1px 1px rgba(255,255,255,0.05)',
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
        <div style={{ position: 'absolute', top: 12, left: 12, width: 14, height: 14, borderTop: '2px solid var(--color-mint)', borderLeft: '2px solid var(--color-mint)', borderRadius: '4px 0 0 0' }} />
        <div style={{ position: 'absolute', top: 12, right: 12, width: 14, height: 14, borderTop: '2px solid var(--color-mint)', borderRight: '2px solid var(--color-mint)', borderRadius: '0 4px 0 0' }} />
        <div style={{ position: 'absolute', bottom: 12, left: 12, width: 14, height: 14, borderBottom: '2px solid var(--color-mint)', borderLeft: '2px solid var(--color-mint)', borderRadius: '0 0 0 4px' }} />
        <div style={{ position: 'absolute', bottom: 12, right: 12, width: 14, height: 14, borderBottom: '2px solid var(--color-mint)', borderRight: '2px solid var(--color-mint)', borderRadius: '0 0 4px 0' }} />

        {userAddress ? (
          <img 
            src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&color=ffffff&bgcolor=000000&qzone=1&data=${encodeURIComponent(depositAddress)}`} 
            alt="Solana Deposit QR Code"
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
          <div style={{ color: 'var(--color-text-muted)', fontSize: '13px', fontFamily: 'var(--font-mono)' }}>Gerando carteira...</div>
        )}
      </div>

      {/* 3. Network selector pill */}
      <div style={{
        display: 'flex',
        background: 'rgba(255,255,255,0.03)',
        border: '1px solid rgba(255,255,255,0.05)',
        borderRadius: '100px',
        padding: '3px',
        width: '100%',
        boxSizing: 'border-box'
      }}>
        <button
          onClick={() => setNetwork('solana')}
          style={{
            flex: 1,
            padding: '10px 0',
            borderRadius: '100px',
            border: 'none',
            background: network === 'solana' ? 'var(--color-mint)' : 'transparent',
            color: network === 'solana' ? '#000' : 'var(--color-text-gray)',
            fontSize: '13px',
            fontWeight: 700,
            cursor: 'pointer',
            transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)'
          }}
        >
          Solana
        </button>
        <button
          onClick={() => {
            alert('Ethereum (ERC-20) estará disponível em breve!');
          }}
          style={{
            flex: 1,
            padding: '10px 0',
            borderRadius: '100px',
            border: 'none',
            background: 'transparent',
            color: 'var(--color-text-muted)',
            fontSize: '13px',
            fontWeight: 700,
            cursor: 'pointer',
            transition: 'all 0.25s'
          }}
        >
          Ethereum
        </button>
      </div>

      {/* 4. Wallet Address Display */}
      <div style={{
        background: 'rgba(255,255,255,0.015)',
        border: '1px solid rgba(255,255,255,0.04)',
        borderRadius: '16px',
        padding: '12px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: '6px'
      }}>
        <div style={{ fontSize: '9px', fontWeight: 800, color: 'var(--color-text-gray)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
          Endereço da Carteira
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
            onClick={copyAddress}
            disabled={!userAddress}
            style={{
              padding: '6px 12px',
              borderRadius: '8px',
              border: 'none',
              background: copied ? 'rgba(0,229,163,0.15)' : 'rgba(255,255,255,0.05)',
              color: copied ? 'var(--color-mint)' : '#fff',
              fontSize: '11px',
              fontWeight: 700,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'all 0.2s ease'
            }}
          >
            {copied ? 'Copiado!' : 'Copiar'}
          </button>
        </div>
      </div>



      {/* 7. Action Button at the bottom (Verify Deposit) */}
      <button
        onClick={handleCheck}
        disabled={checking || !userAddress}
        style={{
          width: '100%',
          height: '50px',
          borderRadius: '16px',
          border: 'none',
          background: checking ? 'rgba(0,229,163,0.3)' : 'var(--color-mint)',
          boxShadow: '0 4px 18px rgba(0, 229, 163, 0.15)',
          color: '#000',
          fontSize: '13px',
          fontWeight: 800,
          cursor: checking ? 'not-allowed' : 'pointer',
          fontFamily: 'var(--font-sans)',
          transition: 'all 0.2s',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          marginTop: '6px'
        }}
      >
        {checking ? (
          <span>Buscando depósitos...</span>
        ) : (
          <>
            <span>🔍 Verificar Depósito On-Chain</span>
          </>
        )}
      </button>

      {/* 8. Result feedback toast-like */}
      {result && (
        <div style={{
          padding: '12px 14px',
          borderRadius: '14px',
          border: `1px solid ${result.success ? 'rgba(0,229,163,0.25)' : 'rgba(239,68,68,0.25)'}`,
          background: result.success ? 'rgba(0,229,163,0.05)' : 'rgba(239,68,68,0.05)',
          color: result.success ? 'var(--color-mint)' : '#ff3b30',
          fontSize: '12px',
          lineHeight: 1.5,
          fontWeight: 500,
          textAlign: 'center'
        }}>
          {result.message}
        </div>
      )}

    </div>
  );
}
