import React, { useState } from 'react';
import { useFiatOnramp } from '@privy-io/react-auth';
import { CreditCard, ExternalLink, CheckCircle2, AlertCircle } from 'lucide-react';

const SOLANA_MAINNET_CAIP2 = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp' as const;
const SOLANA_USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const SOLANA_USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';

interface AdminOnRampTesterProps {
  defaultAddress?: string;
}

export const AdminOnRampTester: React.FC<AdminOnRampTesterProps> = ({ defaultAddress = '' }) => {
  const [address, setAddress] = useState(defaultAddress);
  const [amount, setAmount] = useState('25');
  const [fiatCurrency, setFiatCurrency] = useState<'usd' | 'brl'>('usd');
  const [asset, setAsset] = useState<'USDC' | 'USDT'>('USDC');
  const [paymentMethod, setPaymentMethod] = useState<'CREDIT_DEBIT_CARD' | 'APPLE_PAY' | 'GOOGLE_PAY'>('CREDIT_DEBIT_CARD');
  const [provider, setProvider] = useState<'stripe' | 'auto' | 'moonpay'>('stripe');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err' | 'info'; text: string } | null>(null);

  const { fund } = useFiatOnramp();

  React.useEffect(() => {
    if (!address && defaultAddress) setAddress(defaultAddress);
  }, [defaultAddress, address]);

  const handleOpen = async () => {
    const cleanAddr = address.trim();
    if (!cleanAddr || cleanAddr.length < 32) {
      setStatusMsg({ kind: 'err', text: 'Informe um endereço Solana válido (Base58) de destino.' });
      return;
    }
    const cleanAmt = String(Number(amount) || 25);
    setLoading(true);
    setStatusMsg(null);
    try {
      const opts: any = {
        source: {
          defaultAsset: fiatCurrency,
          assets: ['usd', 'brl', 'eur']
        },
        destination: {
          chain: SOLANA_MAINNET_CAIP2,
          asset: asset === 'USDT' ? SOLANA_USDT_MINT : SOLANA_USDC_MINT,
          address: cleanAddr
        },
        defaultAmount: cleanAmt,
        preferredPaymentMethod: paymentMethod,
      };
      if (provider !== 'auto') {
        opts.preferredProvider = provider;
      }
      const result = await fund(opts);
      setStatusMsg({
        kind: 'ok',
        text: `Fluxo On-Ramp concluído (${JSON.stringify(result || {})}).`
      });
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      if (/exited|closed|cancel/i.test(msg)) {
        setStatusMsg({ kind: 'info', text: 'Modal de On-Ramp fechado pelo usuário.' });
      } else {
        setStatusMsg({ kind: 'err', text: msg || 'Erro ao abrir o On-Ramp Privy.' });
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="adm-card"
      style={{
        padding: 20,
        marginBottom: 18,
        border: '1px solid rgba(249,115,22,0.28)',
        background: 'linear-gradient(180deg, rgba(249,115,22,0.06) 0%, rgba(18,18,22,0.95) 100%)'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: 'rgba(249,115,22,0.16)',
              color: '#fb923c',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <CreditCard size={17} />
          </div>
          <div>
            <div style={{ fontSize: 14.5, fontWeight: 700, color: '#fafafa', display: 'flex', alignItems: 'center', gap: 8 }}>
              Privy Fiat On-Ramp Direto (Stripe / Cartão / Apple Pay)
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 700,
                  padding: '2px 7px',
                  borderRadius: 999,
                  background: 'rgba(34,197,94,0.14)',
                  color: '#4ade80',
                  border: '1px solid rgba(34,197,94,0.25)'
                }}
              >
                SOMENTE ADMIN
              </span>
            </div>
            <div style={{ fontSize: 12, color: '#a1a1aa', marginTop: 2 }}>
              Abre direto no fluxo Fiat (Stripe, Meld, MoonPay) com Cartão, Apple Pay ou Google Pay — sem menu de carteira/Coinbase.
            </div>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 12, marginBottom: 14 }}>
        <div style={{ gridColumn: 'span 2' }}>
          <label className="adm-label" style={{ display: 'block', marginBottom: 6 }}>Endereço Solana de Destino</label>
          <input
            className="adm-input adm-mono"
            style={{ width: '100%' }}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Endereço Solana Base58"
          />
        </div>

        <div>
          <label className="adm-label" style={{ display: 'block', marginBottom: 6 }}>Valor ({fiatCurrency.toUpperCase()})</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              className="adm-input adm-mono"
              type="number"
              min={5}
              step={5}
              style={{ width: '100%' }}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            {['25', '50', '100'].map((v) => (
              <button
                key={v}
                type="button"
                className="adm-btn adm-btn-sm adm-btn-ghost"
                style={{
                  border: amount === v ? '1px solid rgba(249,115,22,0.5)' : '1px solid var(--adm-border)',
                  padding: '0 8px'
                }}
                onClick={() => setAmount(v)}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="adm-label" style={{ display: 'block', marginBottom: 6 }}>Moeda / Ativo</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <select
              className="adm-input"
              style={{ flex: 1 }}
              value={fiatCurrency}
              onChange={(e) => setFiatCurrency(e.target.value as 'usd' | 'brl')}
            >
              <option value="usd">USD</option>
              <option value="brl">BRL</option>
            </select>
            <select
              className="adm-input"
              style={{ flex: 1 }}
              value={asset}
              onChange={(e) => setAsset(e.target.value as 'USDC' | 'USDT')}
            >
              <option value="USDC">USDC</option>
              <option value="USDT">USDT</option>
            </select>
          </div>
        </div>

        <div>
          <label className="adm-label" style={{ display: 'block', marginBottom: 6 }}>Método Preferido</label>
          <select
            className="adm-input"
            style={{ width: '100%' }}
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as any)}
          >
            <option value="CREDIT_DEBIT_CARD">Cartão de Crédito/Débito</option>
            <option value="APPLE_PAY">Apple Pay</option>
            <option value="GOOGLE_PAY">Google Pay</option>
          </select>
        </div>

        <div>
          <label className="adm-label" style={{ display: 'block', marginBottom: 6 }}>Provedor Preferencial</label>
          <select
            className="adm-input"
            style={{ width: '100%' }}
            value={provider}
            onChange={(e) => setProvider(e.target.value as any)}
          >
            <option value="stripe">Stripe (Prioritário)</option>
            <option value="auto">Automático (Stripe / Meld / MoonPay)</option>
            <option value="moonpay">MoonPay</option>
          </select>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="adm-btn adm-btn-primary"
          disabled={loading}
          onClick={handleOpen}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
        >
          <ExternalLink size={14} />
          {loading ? 'Abrindo On-Ramp Fiat...' : 'Abrir On-Ramp (Stripe / Cartão / Apple Pay)'}
        </button>

        {statusMsg && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              color: statusMsg.kind === 'err' ? '#f87171' : statusMsg.kind === 'ok' ? '#4ade80' : '#a1a1aa'
            }}
          >
            {statusMsg.kind === 'err' ? <AlertCircle size={14} /> : <CheckCircle2 size={14} />}
            <span>{statusMsg.text}</span>
          </div>
        )}
      </div>
    </div>
  );
};
