import React, { useState } from 'react';

interface WithdrawPanelProps {
  userId: string;
  availableBalance: number;
  onWithdrawSuccess: () => void;
  logAction?: (type: 'info' | 'success' | 'error' | 'web3', msg: string) => void;
}

export const WithdrawPanel: React.FC<WithdrawPanelProps> = ({
  userId,
  availableBalance,
  onWithdrawSuccess,
  logAction
}) => {
  // Steps: 'amount' | 'address'
  const [step, setStep] = useState<'amount' | 'address'>('amount');
  const [amountStr, setAmountStr] = useState('0'); // typed amount
  const [recipient, setRecipient] = useState('');
  const [loading, setLoading] = useState(false);
  const [successData, setSuccessData] = useState<{ amount: number; fee: number; txHash: string; simulated: boolean } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const amount = parseFloat(amountStr) || 0;
  const fee = amount * 0.01;
  const totalDeducted = amount + fee;

  // Handle Numeric Keypad
  const handleKeyPress = (num: string) => {
    setErrorMsg(null);
    if (amountStr === '0') {
      if (num === '0' || num === '.') return;
      setAmountStr(num);
    } else {
      if (num === '.' && amountStr.includes('.')) return;
      // Limit to 2 decimal places
      if (amountStr.includes('.')) {
        const parts = amountStr.split('.');
        if (parts[1].length >= 2) return;
      }
      setAmountStr(amountStr + num);
    }
  };

  const handleBackspace = () => {
    setErrorMsg(null);
    if (amountStr.length <= 1) {
      setAmountStr('0');
    } else {
      setAmountStr(amountStr.slice(0, -1));
    }
  };

  const handleProceedToAddress = () => {
    if (amount <= 0) {
      setErrorMsg('Insira um valor maior que zero.');
      return;
    }
    if (totalDeducted > availableBalance) {
      setErrorMsg('Saldo insuficiente para cobrir o valor + taxa.');
      return;
    }
    setStep('address');
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessData(null);

    if (!recipient.trim()) { setErrorMsg('Insira o endereço Solana de destino.'); return; }
    if (amount <= 0) { setErrorMsg('O valor do pagamento deve ser maior que zero.'); return; }
    if (totalDeducted > availableBalance) {
      setErrorMsg(`Saldo insuficiente. Necessário: $${totalDeducted.toFixed(2)} USDT. Disponível: $${availableBalance.toFixed(2)} USDT.`);
      return;
    }

    setLoading(true);
    logAction?.('info', `Iniciando saque de ${amount} USDT → ${recipient.slice(0, 8)}... (Solana)`);

    try {
      const resp = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'withdraw', userId, recipientAddress: recipient.trim(), amount })
      });
      const data = await resp.json();

      if (resp.status === 402) {
        // Tesouraria sem saldo on-chain suficiente
        const onChain = data.treasuryOnChainBalance ?? 0;
        const msg = `⚠️ A Tesouraria on-chain tem apenas ${onChain.toFixed(2)} USDT disponível para saques no momento. Seu saldo contábil (${availableBalance.toFixed(2)} USDT) está seguro. Tente novamente em alguns minutos após o próximo ciclo de sweep.`;
        setErrorMsg(msg);
        logAction?.('error', msg);
        return;
      }

      if (!resp.ok) throw new Error(data.message || data.error || 'Falha ao processar pagamento.');

      setSuccessData({ amount, fee, txHash: data.txHash, simulated: !!data.simulated });
      logAction?.('success', `Pagamento de ${amount} USDT enviado! Tx: ${data.txHash}`);
      onWithdrawSuccess();
      setAmountStr('0');
      setRecipient('');
    } catch (err: any) {
      setErrorMsg(err.message);
      logAction?.('error', `Falha: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  // ─── Render SUCCESS state ───
  if (successData) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '8px 4px', maxWidth: '375px', margin: '0 auto' }}>
        <div style={{ textAlign: 'center', padding: '28px 16px' }}>
          <div style={{
            width: 60, height: 60, borderRadius: '50%',
            background: 'rgba(0,229,163,0.1)', border: '2px solid var(--color-mint)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            margin: '0 auto 16px', fontSize: 24, color: 'var(--color-mint)'
          }}>✓</div>
          <h4 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 8px', fontFamily: 'var(--font-display)' }}>Pagamento Enviado!</h4>
          <p style={{ fontSize: '13px', color: 'var(--color-text-gray)', lineHeight: 1.5 }}>
            Os <strong style={{ color: '#fff' }}>{successData.amount.toFixed(2)} USDT</strong> foram transferidos para a carteira externa.
          </p>
        </div>

        <div style={{
          background: 'rgba(255,255,255,0.02)',
          border: '1px solid rgba(255,255,255,0.06)',
          borderRadius: 18, padding: 16
        }}>
          {[
            { label: 'Valor Solicitado', value: `${successData.amount.toFixed(2)} USDT`, color: '#fff' },
            { label: 'Taxa da Rede (1%)', value: `${successData.fee.toFixed(2)} USDT`, color: 'var(--color-text-gray)' },
            { label: 'Total Debitado', value: `${(successData.amount + successData.fee).toFixed(2)} USDT`, color: 'var(--color-mint)' },
          ].map(({ label, value, color }) => (
            <div key={label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 10 }}>
              <span style={{ color: 'var(--color-text-gray)' }}>{label}</span>
              <span style={{ fontWeight: 700, color }}>{value}</span>
            </div>
          ))}
          <div style={{ height: 1, background: 'rgba(255,255,255,0.05)', margin: '10px 0' }} />
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--color-text-muted)', wordBreak: 'break-all', textAlign: 'center', lineHeight: 1.4 }}>
            Tx: {successData.txHash}
            {successData.simulated && <span style={{ display: 'block', color: '#facc15', marginTop: 4, fontWeight: 700 }}>[SANDBOX – Simulado]</span>}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          {!successData.simulated && (
            <a
              href={`https://solscan.io/tx/${successData.txHash}`}
              target="_blank"
              rel="noreferrer"
              style={{
                flex: 1, height: 48, display: 'flex', alignItems: 'center', justifyContent: 'center',
                textDecoration: 'none',
                background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)',
                borderRadius: 14, color: '#fff', fontSize: 13, fontWeight: 700
              }}
            >
              Ver Solscan ↗
            </a>
          )}
          <button
            onClick={() => { setSuccessData(null); setStep('amount'); }}
            style={{
              flex: 1, height: 48, background: 'var(--color-mint)', border: 'none',
              borderRadius: 14, color: '#000', fontSize: 13, fontWeight: 700, cursor: 'pointer'
            }}
          >
            Novo Saque
          </button>
        </div>
      </div>
    );
  }

  // ─── Step 1: AMOUNT typing ───
  if (step === 'amount') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20, padding: '4px 0', maxWidth: '375px', margin: '0 auto', boxSizing: 'border-box' }}>
        
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#fff', margin: 0, fontFamily: 'var(--font-display)' }}>Pagar</h2>
          <span style={{ fontSize: '18px', cursor: 'pointer', opacity: 0.8 }}>🔲</span>
        </div>

        {/* Big Amount display */}
        <div style={{ textAlign: 'center', margin: '14px 0' }}>
          <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--color-text-gray)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6 }}>
            VALOR DO PAGAMENTO
          </div>
          <div style={{ fontSize: '48px', fontWeight: 900, color: '#fff', display: 'flex', alignItems: 'baseline', justifyContent: 'center', fontFamily: 'var(--font-display)' }}>
            <span style={{ fontSize: '24px', marginRight: '4px', fontWeight: 500, color: 'var(--color-text-muted)' }}>$</span>
            <span>{amountStr}</span>
          </div>
          
          {/* Available balance badge */}
          <div style={{
            display: 'inline-flex',
            padding: '6px 16px',
            background: 'rgba(0, 229, 163, 0.08)',
            border: '1px solid rgba(0, 229, 163, 0.15)',
            borderRadius: '100px',
            color: 'var(--color-primary)',
            fontSize: '12px',
            fontWeight: 700,
            marginTop: '12px'
          }}>
            Saldo disponível: ${availableBalance.toFixed(2)}
          </div>
        </div>

        {/* Payment Methods */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          
          {/* Active Crypto Option */}
          <div 
            onClick={handleProceedToAddress}
            style={{
              background: 'rgba(0, 229, 163, 0.04)',
              border: '1.5px solid rgba(0, 229, 163, 0.25)',
              borderRadius: '18px',
              padding: '16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              cursor: 'pointer',
              transition: 'all 0.2s'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 34, height: 34, borderRadius: '50%', background: 'rgba(0,229,163,0.1)', border: '1px solid rgba(0,229,163,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-mint)', fontSize: 16 }}>
                ₿
              </div>
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontSize: '13px', fontWeight: 800, color: '#fff' }}>Crypto (USDT/SOL)</div>
                <div style={{ fontSize: '10px', color: 'var(--color-text-gray)', marginTop: '2px' }}>Taxas baixas e instantâneo</div>
              </div>
            </div>
            <span style={{ fontSize: '14px', color: 'var(--color-mint)' }}>▶</span>
          </div>

          {/* Dummy Pix / TED Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div style={{ background: 'rgba(255,255,255,0.015)', border: '1px solid rgba(255,255,255,0.04)', borderRadius: '16px', padding: '12px 14px', display: 'flex', gap: 8, alignItems: 'center', opacity: 0.5, cursor: 'not-allowed' }}>
              <span style={{ fontSize: 16 }}>📱</span>
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#fff' }}>Pix</div>
                <div style={{ fontSize: '9px', color: 'var(--color-text-muted)' }}>24/7 Brasil</div>
              </div>
            </div>
            <div style={{ background: 'rgba(255,255,255,0.015)', border: '1px solid rgba(255,255,255,0.04)', borderRadius: '16px', padding: '12px 14px', display: 'flex', gap: 8, alignItems: 'center', opacity: 0.5, cursor: 'not-allowed' }}>
              <span style={{ fontSize: 16 }}>🏦</span>
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#fff' }}>TED/DOC</div>
                <div style={{ fontSize: '9px', color: 'var(--color-text-muted)' }}>Contas bancárias</div>
              </div>
            </div>
          </div>

        </div>

        {/* Recent Contacts */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 12 }}>
            <span style={{ color: 'var(--color-text-gray)' }}>CONTATOS RECENTES</span>
            <span style={{ color: 'var(--color-mint)', cursor: 'pointer' }}>Ver todos</span>
          </div>
          <div style={{ display: 'flex', gap: 14, overflowX: 'auto', paddingBottom: 6 }}>
            {/* Novo */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              <div style={{ width: 44, height: 44, borderRadius: '50%', border: '1.5px dashed rgba(255,255,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, color: 'var(--color-text-muted)', cursor: 'pointer' }}>+</div>
              <span style={{ fontSize: '10px', color: 'var(--color-text-gray)' }}>Novo</span>
            </div>
            {/* Marcos */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'rgba(255,255,255,0.04)', border: '1.5px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, color: '#fff', fontWeight: 700 }}>M</div>
              <span style={{ fontSize: '10px', color: 'var(--color-text-gray)' }}>Marcos</span>
            </div>
            {/* Elena */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'rgba(255,255,255,0.04)', border: '1.5px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, color: '#fff', fontWeight: 700 }}>E</div>
              <span style={{ fontSize: '10px', color: 'var(--color-text-gray)' }}>Elena</span>
            </div>
            {/* Ricardo */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'rgba(255,255,255,0.04)', border: '1.5px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, color: '#fff', fontWeight: 700 }}>R</div>
              <span style={{ fontSize: '10px', color: 'var(--color-text-gray)' }}>Ricardo</span>
            </div>
          </div>
        </div>

        {/* Error message */}
        {errorMsg && (
          <div style={{ padding: '10px 12px', background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '12px', color: '#ff3b30', fontSize: '11px', textAlign: 'center' }}>
            {errorMsg}
          </div>
        )}

        {/* 3. Numeric Keypad */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: '12px',
          padding: '4px 0',
          marginTop: 'auto'
        }}>
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(num => (
            <button
              key={num}
              type="button"
              onClick={() => handleKeyPress(num)}
              style={{
                height: '46px',
                borderRadius: '12px',
                border: 'none',
                background: 'rgba(255,255,255,0.03)',
                color: '#fff',
                fontSize: '18px',
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'background 0.2s',
              }}
              onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.06)'}
              onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.03)'}
            >
              {num}
            </button>
          ))}
          <button
            type="button"
            onClick={() => handleKeyPress('.')}
            style={{
              height: '46px', borderRadius: '12px', border: 'none',
              background: 'rgba(255,255,255,0.03)', color: '#fff',
              fontSize: '18px', fontWeight: 700, cursor: 'pointer'
            }}
          >
            .
          </button>
          <button
            type="button"
            onClick={() => handleKeyPress('0')}
            style={{
              height: '46px', borderRadius: '12px', border: 'none',
              background: 'rgba(255,255,255,0.03)', color: '#fff',
              fontSize: '18px', fontWeight: 700, cursor: 'pointer'
            }}
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            style={{
              height: '46px', borderRadius: '12px', border: 'none',
              background: 'rgba(255,255,255,0.03)', color: '#fff',
              fontSize: '15px', fontWeight: 700, cursor: 'pointer'
            }}
          >
            ⌫
          </button>
        </div>

      </div>
    );
  }

  // ─── Step 2: ADDRESS and confirmation ───
  return (
    <form onSubmit={handleWithdraw} style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: '375px', margin: '0 auto', boxSizing: 'border-box' }}>
      
      {/* Header */}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <button 
          type="button" 
          onClick={() => setStep('amount')}
          style={{ background: 'none', border: 'none', color: 'var(--color-mint)', cursor: 'pointer', fontSize: 16, padding: 0 }}
        >
          ◀ Voltar
        </button>
        <h2 style={{ fontSize: '20px', fontWeight: 800, color: '#fff', margin: 0, fontFamily: 'var(--font-display)' }}>Confirmar Envio</h2>
      </div>

      {/* Solana badge */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '10px 14px',
        background: 'rgba(153,69,255,0.06)',
        border: '1px solid rgba(153,69,255,0.2)',
        borderRadius: 12,
      }}>
        <span style={{ fontSize: 18, color: 'rgb(153,69,255)' }}>◎</span>
        <div style={{ textAlign: 'left' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(153,69,255,0.9)' }}>Rede Solana</div>
          <div style={{ fontSize: 10, color: 'var(--color-text-muted)' }}>Único destino suportado para pagamentos USDT</div>
        </div>
      </div>

      {/* Recipient address */}
      <div>
        <label style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-text-gray)', letterSpacing: '0.1em', textTransform: 'uppercase', display: 'block', marginBottom: 8, textAlign: 'left' }}>
          Endereço Solana de Destino
        </label>
        <input
          type="text"
          placeholder="Insira a carteira Solana receptora"
          value={recipient}
          onChange={e => setRecipient(e.target.value)}
          style={{
            width: '100%', padding: '12px 14px',
            background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 12, color: '#fff', fontSize: 13, outline: 'none',
            fontFamily: 'var(--font-mono)', boxSizing: 'border-box'
          }}
        />
      </div>

      {/* Breakdown Card */}
      <div style={{
        background: 'rgba(255,255,255,0.015)',
        border: '1px solid rgba(255,255,255,0.04)',
        borderRadius: 14, padding: 14
      }}>
        {[
          { label: 'Valor solicitado', value: `${amount.toFixed(2)} USDT` },
          { label: 'Taxa de processamento (1%)', value: `${fee.toFixed(2)} USDT` },
        ].map(({ label, value }) => (
          <div key={label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 8 }}>
            <span style={{ color: 'var(--color-text-gray)' }}>{label}</span>
            <span style={{ fontWeight: 600, color: '#fff' }}>{value}</span>
          </div>
        ))}
        <div style={{ height: 1, background: 'rgba(255,255,255,0.05)', margin: '8px 0' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 800 }}>
          <span style={{ color: '#fff' }}>Total debitado</span>
          <span style={{ color: 'var(--color-mint)' }}>{totalDeducted.toFixed(2)} USDT</span>
        </div>
      </div>

      {/* Error message */}
      {errorMsg && (
        <div style={{ padding: '10px 12px', background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '12px', color: '#ff3b30', fontSize: '11px', textAlign: 'center' }}>
          {errorMsg}
        </div>
      )}

      {/* Submit Button */}
      <button
        type="submit"
        disabled={loading}
        style={{
          width: '100%', height: '50px', background: loading ? 'rgba(0,229,163,0.3)' : 'var(--color-mint)',
          boxShadow: '0 4px 18px rgba(0, 229, 163, 0.15)', border: 'none',
          borderRadius: 16, color: '#000', fontSize: 13, fontWeight: 800, cursor: loading ? 'not-allowed' : 'pointer',
          fontFamily: 'var(--font-sans)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px'
        }}
      >
        {loading ? 'Processando saque...' : '↑ Confirmar Pagamento USDT'}
      </button>

    </form>
  );
};
