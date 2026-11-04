import React, { useState } from 'react';
import { SolanaIcon, TronIcon } from './NetworkIcons';

interface WithdrawPanelProps {
  userId: string;
  availableBalance: number;
  onWithdrawSuccess: () => void;
  logAction?: (type: 'info' | 'success' | 'error' | 'web3', msg: string) => void;
}

type WithdrawNetwork = 'solana' | 'tron';

export const WithdrawPanel: React.FC<WithdrawPanelProps> = ({
  userId,
  availableBalance,
  onWithdrawSuccess,
  logAction
}) => {
  const [selectedNetwork, setSelectedNetwork] = useState<WithdrawNetwork>('solana');
  const [amountStr, setAmountStr] = useState('');
  const [recipient, setRecipient] = useState('');
  const [loading, setLoading] = useState(false);
  const [successData, setSuccessData] = useState<{
    amount: number;
    fee: number;
    txHash: string;
    simulated: boolean;
    network: WithdrawNetwork;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedTx, setCopiedTx] = useState(false);

  const amount = parseFloat(amountStr) || 0;
  const fee = amount > 0 ? amount * 0.01 : 0;
  const totalDeducted = amount + fee;

  const handleSetPercent = (pct: number) => {
    setErrorMsg(null);
    if (availableBalance <= 0) {
      setAmountStr('0');
      return;
    }
    // Calculate amount such that amount + 1% fee <= availableBalance
    const maxSendable = availableBalance / 1.01;
    const target = (maxSendable * pct);
    setAmountStr(Math.max(0, target).toFixed(2));
  };

  const handlePasteAddress = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        const clean = text.trim();
        setRecipient(clean);
        setErrorMsg(null);
        // Auto-detect network if user pastes a TRON address while in Solana or vice-versa
        if (clean.startsWith('T') && clean.length === 34) {
          setSelectedNetwork('tron');
        } else if (clean.length >= 32 && clean.length <= 44 && !clean.startsWith('T')) {
          setSelectedNetwork('solana');
        }
      }
    } catch {
      // Fallback if clipboard permission is denied
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessData(null);

    const cleanRecipient = recipient.trim();
    if (!cleanRecipient) {
      setErrorMsg(`Insira o endereço da carteira ${selectedNetwork === 'solana' ? 'Solana' : 'TRON'} receptora.`);
      return;
    }

    if (selectedNetwork === 'solana') {
      if (cleanRecipient.length < 32 || cleanRecipient.length > 44) {
        setErrorMsg('Endereço Solana inválido. Deve conter entre 32 e 44 caracteres Base58.');
        return;
      }
    } else {
      if (!cleanRecipient.startsWith('T') || cleanRecipient.length !== 34) {
        setErrorMsg('Endereço TRON inválido. Deve começar com T e conter exatamente 34 caracteres.');
        return;
      }
    }

    if (amount <= 0) {
      setErrorMsg('Insira um valor maior que zero.');
      return;
    }
    if (totalDeducted > availableBalance) {
      setErrorMsg(`Saldo insuficiente. Necessário: $${totalDeducted.toFixed(2)} USDT (com taxa). Disponível: $${availableBalance.toFixed(2)} USDT.`);
      return;
    }

    const netTitle = selectedNetwork === 'solana' ? 'Solana (SPL)' : 'TRON (TRC-20)';
    setLoading(true);
    logAction?.('info', `Iniciando transferência de ${amount.toFixed(2)} USDT → ${cleanRecipient.slice(0, 6)}...${cleanRecipient.slice(-4)} (${netTitle})`);

    try {
      const resp = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'withdraw',
          userId,
          recipientAddress: cleanRecipient,
          amount,
          network: selectedNetwork
        })
      });
      const data = await resp.json();

      if (resp.status === 402) {
        const onChain = data.treasuryOnChainBalance ?? 0;
        const msg = `⚠️ A Tesouraria on-chain tem ${onChain.toFixed(2)} USDT disponível para saques no momento. Seu saldo contábil (${availableBalance.toFixed(2)} USDT) está seguro. Tente novamente em instantes após o próximo sweep.`;
        setErrorMsg(msg);
        logAction?.('error', msg);
        return;
      }

      if (!resp.ok) throw new Error(data.message || data.error || 'Falha ao processar pagamento.');

      setSuccessData({
        amount,
        fee,
        txHash: data.txHash,
        simulated: !!data.simulated,
        network: selectedNetwork
      });
      logAction?.('success', `Transferência de ${amount.toFixed(2)} USDT confirmada! Tx: ${data.txHash}`);
      onWithdrawSuccess();
      setAmountStr('');
      setRecipient('');
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro inesperado ao transferir.');
      logAction?.('error', `Falha no saque: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  // ─── Render SUCCESS state ───
  if (successData) {
    const isTron = successData.network === 'tron';
    const explorerUrl = isTron
      ? `https://tronscan.org/#/transaction/${successData.txHash}`
      : `https://solscan.io/tx/${successData.txHash}`;
    const explorerName = isTron ? 'Ver no TronScan ↗' : 'Ver no Solscan ↗';
    const netLabel = isTron ? 'TRON (TRC-20)' : 'Solana (SPL)';

    return (
      <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 18, padding: '4px 2px', maxWidth: '375px', margin: '0 auto' }}>
        <div style={{ textAlign: 'center', padding: '24px 16px 12px' }}>
          <div style={{
            width: 64, height: 64, borderRadius: '50%',
            background: 'rgba(255, 94, 0, 0.1)', border: '2px solid #ff5e00',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            margin: '0 auto 16px', fontSize: 26, color: '#ff6600',
            boxShadow: '0 0 28px rgba(255, 94, 0, 0.25)'
          }}>✓</div>
          <h4 style={{ fontSize: '20px', fontWeight: 800, margin: '0 0 8px', fontFamily: 'var(--font-display)', color: '#ffffff' }}>
            Transferência Concluída!
          </h4>
          <p style={{ fontSize: '13px', color: 'var(--color-text-gray)', lineHeight: 1.5, margin: 0 }}>
            Os <strong style={{ color: '#fff' }}>{successData.amount.toFixed(2)} USDT</strong> foram enviados on-chain na rede <strong style={{ color: '#fff' }}>{netLabel}</strong>.
          </p>
        </div>

        <div style={{
          background: 'rgba(255,255,255,0.02)',
          border: '1px solid rgba(255,255,255,0.06)',
          borderRadius: 20, padding: 18
        }}>
          {[
            { label: 'Valor Enviado', value: `${successData.amount.toFixed(2)} USDT`, color: '#ffffff' },
            { label: `Taxa da Rede ${isTron ? 'TRON' : 'Solana'} (1%)`, value: `${successData.fee.toFixed(2)} USDT`, color: 'var(--color-text-gray)' },
            { label: 'Total Debitado', value: `${(successData.amount + successData.fee).toFixed(2)} USDT`, color: '#ff884d' },
          ].map(({ label, value, color }) => (
            <div key={label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 12 }}>
              <span style={{ color: 'var(--color-text-gray)' }}>{label}</span>
              <span style={{ fontWeight: 700, color }}>{value}</span>
            </div>
          ))}

          <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '12px 0' }} />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>ID da Transação:</span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(successData.txHash);
                setCopiedTx(true);
                setTimeout(() => setCopiedTx(false), 2000);
              }}
              style={{
                background: 'none', border: 'none', color: '#ff884d',
                fontFamily: 'var(--font-mono)', fontSize: 11, cursor: 'pointer',
                fontWeight: 700, padding: 0
              }}
            >
              {copiedTx ? 'Copiado!' : `${successData.txHash.slice(0, 8)}...${successData.txHash.slice(-6)} 📋`}
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          {!successData.simulated && (
            <a
              href={explorerUrl}
              target="_blank"
              rel="noreferrer"
              style={{
                flex: 1, height: 50, display: 'flex', alignItems: 'center', justifyContent: 'center',
                textDecoration: 'none',
                background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 16, color: '#fff', fontSize: 13, fontWeight: 700,
                fontFamily: 'var(--font-display)'
              }}
            >
              {explorerName}
            </a>
          )}
          <button
            type="button"
            onClick={() => { setSuccessData(null); setAmountStr(''); }}
            className="fintech-btn-primary"
            style={{
              flex: 1, height: 50, fontSize: 13, cursor: 'pointer', borderRadius: 16
            }}
          >
            Nova Transferência
          </button>
        </div>
      </div>
    );
  }

  // ─── Native Transfer Form ───
  return (
    <form onSubmit={handleWithdraw} className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: '375px', margin: '0 auto', boxSizing: 'border-box' }}>
      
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
          onClick={() => { setSelectedNetwork('solana'); setErrorMsg(null); }}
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
          onClick={() => { setSelectedNetwork('tron'); setErrorMsg(null); }}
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

      {/* 2. Header Info */}
      <div style={{ textAlign: 'left' }}>
        <p style={{ fontSize: '13px', color: 'var(--color-text-gray)', margin: 0, lineHeight: 1.4 }}>
          Transfira USDT instantaneamente para qualquer carteira na rede <strong>{selectedNetwork === 'solana' ? 'Solana (SPL)' : 'TRON (TRC-20)'}</strong>.
        </p>
      </div>

      {/* 3. Amount Input Box */}
      <div style={{
        background: 'rgba(255, 255, 255, 0.02)',
        border: '1px solid rgba(255, 255, 255, 0.06)',
        borderRadius: 22,
        padding: '18px 20px',
        display: 'flex',
        flexDirection: 'column',
        gap: 12
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            Valor a Transferir
          </span>
          <div style={{ fontSize: 12, color: 'var(--color-text-gray)', fontWeight: 600 }}>
            Disponível: <strong style={{ color: '#ffffff' }}>${availableBalance.toFixed(2)}</strong>
          </div>
        </div>

        {/* Big Native Input */}
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, margin: '4px 0' }}>
          <span style={{ fontSize: 32, fontWeight: 800, color: '#ff6600', fontFamily: 'var(--font-display)' }}>$</span>
          <input
            type="number"
            className="big-amount-input"
            step="any"
            min="0"
            inputMode="decimal"
            placeholder="0.00"
            value={amountStr}
            onChange={(e) => {
              setErrorMsg(null);
              setAmountStr(e.target.value);
            }}
            style={{
              width: '100%',
              background: 'transparent',
              border: 'none',
              outline: 'none',
              fontSize: '40px',
              fontWeight: 900,
              color: '#ffffff',
              fontFamily: 'var(--font-display)',
              letterSpacing: '-0.02em',
              padding: 0
            }}
          />
          <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--color-text-muted)' }}>USDT</span>
        </div>

        {/* Quick Percent Buttons */}
        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          {[
            { label: '25%', pct: 0.25 },
            { label: '50%', pct: 0.50 },
            { label: '75%', pct: 0.75 },
            { label: 'MAX', pct: 1.00 },
          ].map(({ label, pct }) => (
            <button
              key={label}
              type="button"
              onClick={() => handleSetPercent(pct)}
              style={{
                flex: 1,
                padding: '8px 0',
                borderRadius: 10,
                border: label === 'MAX' ? '1px solid rgba(255, 94, 0, 0.4)' : '1px solid rgba(255, 255, 255, 0.06)',
                background: label === 'MAX' ? 'rgba(255, 94, 0, 0.12)' : 'rgba(255, 255, 255, 0.03)',
                color: label === 'MAX' ? '#ff884d' : 'var(--color-text-gray)',
                fontSize: 11,
                fontWeight: 800,
                cursor: 'pointer',
                fontFamily: 'var(--font-display)',
                transition: 'all 0.15s'
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* 4. Recipient Wallet Input */}
      <div style={{
        background: 'rgba(255, 255, 255, 0.02)',
        border: '1px solid rgba(255, 255, 255, 0.06)',
        borderRadius: 20,
        padding: '16px 18px',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        textAlign: 'left'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <label style={{ fontSize: 11, fontWeight: 800, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            Carteira {selectedNetwork === 'solana' ? 'Solana' : 'TRON'} Receptora
          </label>
          <button
            type="button"
            onClick={handlePasteAddress}
            style={{
              background: 'rgba(255, 94, 0, 0.08)',
              border: '1px solid rgba(255, 94, 0, 0.2)',
              color: '#ff884d',
              padding: '4px 10px',
              borderRadius: 8,
              fontSize: 10,
              fontWeight: 800,
              cursor: 'pointer',
              fontFamily: 'var(--font-display)'
            }}
          >
            📋 Colar
          </button>
        </div>

        <input
          type="text"
          placeholder={selectedNetwork === 'solana' ? 'Cole ou insira o endereço Solana (Base58)' : 'Cole ou insira o endereço TRON (inicia com T...)'}
          value={recipient}
          onChange={(e) => {
            setErrorMsg(null);
            setRecipient(e.target.value);
          }}
          style={{
            width: '100%',
            background: 'rgba(0, 0, 0, 0.3)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 14,
            padding: '14px',
            color: '#ffffff',
            fontSize: 12.5,
            fontFamily: 'var(--font-mono)',
            outline: 'none',
            boxSizing: 'border-box'
          }}
        />

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
          {selectedNetwork === 'solana' ? <SolanaIcon size={13} /> : <TronIcon size={13} />}
          <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>
            Rede: <strong>{selectedNetwork === 'solana' ? 'Solana (SPL Token)' : 'TRON (TRC-20 Token)'}</strong> · Envio direto on-chain
          </span>
        </div>
      </div>

      {/* 5. Real-Time Cost Breakdown */}
      {amount > 0 && (
        <div className="fade-in" style={{
          background: 'rgba(255, 94, 0, 0.04)',
          border: '1px solid rgba(255, 94, 0, 0.15)',
          borderRadius: 16,
          padding: '14px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          textAlign: 'left'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
            <span style={{ color: 'var(--color-text-gray)' }}>Valor a enviar:</span>
            <span style={{ color: '#ffffff', fontWeight: 600 }}>${amount.toFixed(2)} USDT</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
            <span style={{ color: 'var(--color-text-gray)' }}>Taxa de processamento (1%):</span>
            <span style={{ color: 'var(--color-text-gray)', fontWeight: 600 }}>${fee.toFixed(2)} USDT</span>
          </div>
          <div style={{ height: 1, background: 'rgba(255, 255, 255, 0.06)', margin: '4px 0' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 800 }}>
            <span style={{ color: '#ffffff' }}>Total debitado do saldo:</span>
            <span style={{ color: '#ff884d' }}>${totalDeducted.toFixed(2)} USDT</span>
          </div>
        </div>
      )}

      {/* 6. Error Alert */}
      {errorMsg && (
        <div className="fade-in" style={{
          padding: '12px 14px',
          background: 'rgba(239, 68, 68, 0.08)',
          border: '1px solid rgba(239, 68, 68, 0.25)',
          borderRadius: 14,
          color: '#ff4d5a',
          fontSize: 12,
          lineHeight: 1.4,
          textAlign: 'left'
        }}>
          ⚠️ {errorMsg}
        </div>
      )}

      {/* 7. Action Button */}
      <button
        type="submit"
        disabled={loading || amount <= 0 || !recipient.trim()}
        className="fintech-btn-primary"
        style={{
          width: '100%',
          height: '52px',
          fontSize: '14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          borderRadius: 16,
          cursor: (loading || amount <= 0 || !recipient.trim()) ? 'not-allowed' : 'pointer'
        }}
      >
        {loading ? (
          <>
            <div className="fintech-spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
            <span>Processando saque on-chain ({selectedNetwork === 'solana' ? 'Solana' : 'TRON'})...</span>
          </>
        ) : (
          <span>Confirmar Transferência USDT ({selectedNetwork === 'solana' ? 'Solana' : 'TRON'})</span>
        )}
      </button>

    </form>
  );
};
