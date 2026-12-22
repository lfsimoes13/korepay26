import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FlaskConical,
  Loader2,
  RefreshCw,
  RotateCcw,
  XCircle,
} from 'lucide-react';

interface BePayPixPanelProps {
  mode: 'deposit' | 'withdraw';
  tronAddress?: string;
  fullName?: string;
  availableBalance?: number;
}

interface BePayOrder {
  orderId: string;
  externalId?: string;
  direction: 'BRL_TO_USDT' | 'USDT_TO_BRL';
  status: string;
  statusReason?: string | null;
  sourceAsset: string;
  targetAsset: string;
  sourceAmount: number;
  targetAmount?: number | null;
  rate?: number | null;
  spreadPercent?: number | null;
  networkFee?: number | null;
  depositInstructions?: {
    type?: string;
    asset?: string;
    amount?: number;
    pixCopyPaste?: string;
    pixTxId?: string;
    beneficiaryName?: string;
    beneficiaryDocument?: string;
    network?: string;
    address?: string;
    expiresAt?: string;
  } | null;
  destination?: {
    type?: string;
    pix?: {
      keyType?: string;
      key?: string;
      beneficiaryName?: string;
      beneficiaryDocument?: string;
    } | null;
    crypto?: {
      network?: string;
      address?: string;
    } | null;
  } | null;
  deposit?: {
    amount?: number;
    receivedAt?: string;
    payerName?: string;
    payerDocument?: string;
    endToEndId?: string;
    txHash?: string;
  } | null;
  execution?: {
    rate?: number;
    sourceAmount?: number;
    networkFee?: number;
    targetAmount?: number;
    executedAt?: string;
  } | null;
  payout?: {
    status?: string;
    asset?: string;
    amount?: number;
    endToEndId?: string;
    txHash?: string;
    network?: string;
    completedAt?: string;
    failureReason?: string | null;
  } | null;
  refund?: any;
  expiresAt?: string | null;
  history?: Array<{ status: string; at: string; detail?: string }>;
  createdAt?: string;
  updatedAt?: string;
}

interface BePayQuote {
  direction: string;
  sourceAsset: string;
  targetAsset: string;
  sourceAmount: number;
  rate: number;
  spreadPercent: number;
  network: string;
  networkFee: number;
  targetAmount: number;
  validUntil?: string;
}

const TERMINAL_STATUSES = new Set(['completed', 'cancelled', 'expired', 'failed', 'refunded']);

const PixBadgeSvg: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M16.24 7.76L13.12 10.88C12.5 11.5 11.5 11.5 10.88 10.88L7.76 7.76L10.59 4.93C11.37 4.15 12.63 4.15 13.41 4.93L16.24 7.76Z" fill="#32BCAD" />
    <path d="M7.76 16.24L10.88 13.12C11.5 12.5 12.5 12.5 13.12 13.12L16.24 16.24L13.41 19.07C12.63 19.85 11.37 19.85 10.59 19.07L7.76 16.24Z" fill="#32BCAD" />
    <path d="M4.93 10.59L7.05 8.47L9.88 11.3C10.27 11.69 10.27 12.31 9.88 12.7L7.05 15.53L4.93 13.41C4.15 12.63 4.15 11.37 4.93 10.59Z" fill="#32BCAD" />
    <path d="M19.07 13.41L16.95 15.53L14.12 12.7C13.73 12.31 13.73 11.69 14.12 11.3L16.95 8.47L19.07 10.59C19.85 11.37 19.85 12.63 19.07 13.41Z" fill="#32BCAD" />
  </svg>
);

function getOrderStatusMeta(rawStatus?: string) {
  const s = String(rawStatus || 'awaiting_deposit').toLowerCase();
  if (s === 'completed') {
    return { label: 'Concluída', color: '#34D399', bg: 'rgba(16,185,129,0.14)', border: 'rgba(52,211,153,0.32)', icon: <CheckCircle2 size={12} /> };
  }
  if (s === 'deposit_received' || s === 'converting' || s === 'payout_processing') {
    const label = s === 'deposit_received' ? 'Depósito recebido' : s === 'converting' ? 'Convertendo' : 'Enviando destino';
    return { label, color: '#60A5FA', bg: 'rgba(59,130,246,0.14)', border: 'rgba(96,165,250,0.35)', icon: <Loader2 size={12} className="animate-spin" /> };
  }
  if (s === 'cancelled' || s === 'expired') {
    return { label: s === 'cancelled' ? 'Cancelada' : 'Expirada', color: '#A1A1AA', bg: 'rgba(255,255,255,0.06)', border: 'rgba(255,255,255,0.12)', icon: <XCircle size={12} /> };
  }
  if (s === 'failed' || s === 'refunded') {
    return { label: s === 'refunded' ? 'Devolvida' : 'Falhou', color: '#F87171', bg: 'rgba(239,68,68,0.14)', border: 'rgba(248,113,113,0.35)', icon: <RotateCcw size={12} /> };
  }
  return { label: 'Aguardando depósito', color: '#FBBF24', bg: 'rgba(245,158,11,0.14)', border: 'rgba(251,191,36,0.35)', icon: <Clock size={12} /> };
}

function fmtBrl(n?: number | null) {
  const v = Number(n || 0);
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function fmtUsdt(n?: number | null, decimals = 2) {
  const v = Number(n || 0);
  return `${v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: Math.max(decimals, 4) })} USDT`;
}

export const BePayPixPanel: React.FC<BePayPixPanelProps> = ({
  mode,
  tronAddress,
  fullName,
  availableBalance,
}) => {
  const isDeposit = mode === 'deposit';
  const [amountStr, setAmountStr] = useState(isDeposit ? '100' : '25');
  const [payerDocument, setPayerDocument] = useState('');

  // Withdraw PIX destination fields
  const [keyType, setKeyType] = useState<'CPF' | 'CNPJ' | 'EMAIL' | 'PHONE' | 'EVP'>('CPF');
  const [pixKey, setPixKey] = useState('');
  const [beneficiaryName, setBeneficiaryName] = useState(fullName || '');
  const [beneficiaryDocument, setBeneficiaryDocument] = useState('');

  const [quote, setQuote] = useState<BePayQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');

  const [activeOrder, setActiveOrder] = useState<BePayOrder | null>(null);
  const [orders, setOrders] = useState<BePayOrder[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [simBusy, setSimBusy] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [error, setError] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [isSandbox, setIsSandbox] = useState(true);

  const pollTimerRef = useRef<number | null>(null);

  const amountNum = parseFloat(amountStr.replace(',', '.')) || 0;
  const minAmount = isDeposit ? 50 : 10;
  const isAmountValid = isDeposit
    ? amountNum >= 50 && amountNum <= 500_000
    : amountNum >= 10 && amountNum <= 100_000;

  const copyField = (k: string, val: string) => {
    if (!val) return;
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedKey(k);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const loadOrders = async (silent = false) => {
    if (!silent) setHistoryLoading(true);
    try {
      const res = await fetch('/api/rain-gateway?action=bepay-pix-status');
      const data = await res.json();
      if (res.ok) {
        const list: BePayOrder[] = Array.isArray(data.orders) ? data.orders : [];
        setOrders(list);
        if (typeof data.isSandbox === 'boolean') setIsSandbox(data.isSandbox);
        if (activeOrder?.orderId) {
          const updated = list.find((o) => o.orderId === activeOrder.orderId);
          if (updated) setActiveOrder(updated);
        }
      }
    } catch {
      // silent
    } finally {
      if (!silent) setHistoryLoading(false);
    }
  };

  const refreshSingleOrder = async (orderId: string) => {
    try {
      const res = await fetch(`/api/rain-gateway?action=bepay-pix-status&orderId=${encodeURIComponent(orderId)}`);
      const data = await res.json();
      if (res.ok && data.order) {
        setActiveOrder(data.order);
        setOrders((prev) => [
          data.order,
          ...prev.filter((o) => o.orderId !== data.order.orderId),
        ]);
      }
    } catch {
      // ignore transient error
    }
  };

  useEffect(() => {
    loadOrders();
  }, []);

  // Debounced live quote
  useEffect(() => {
    if (activeOrder) return;
    if (!isAmountValid) {
      setQuote(null);
      setQuoteError(amountStr.trim() ? (isDeposit ? 'Mínimo R$ 50,00' : 'Mínimo 10 USDT') : '');
      return;
    }

    let cancelled = false;
    setQuoteLoading(true);
    setQuoteError('');
    const direction = isDeposit ? 'BRL_TO_USDT' : 'USDT_TO_BRL';
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/rain-gateway?action=bepay-pix-quote&direction=${direction}&amount=${amountNum.toFixed(2)}&network=TRON`
        );
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) throw new Error(data.error || 'Erro ao cotar.');
        setQuote(data.quote || null);
        if (typeof data.isSandbox === 'boolean') setIsSandbox(data.isSandbox);
      } catch (err: any) {
        if (!cancelled) {
          setQuote(null);
          setQuoteError(err?.message || 'Cotação indisponível.');
        }
      } finally {
        if (!cancelled) setQuoteLoading(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [amountNum, amountStr, isDeposit, isAmountValid, activeOrder]);

  // Automatic 3s polling while active order is non-terminal
  useEffect(() => {
    if (pollTimerRef.current) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (!activeOrder?.orderId) return;
    if (TERMINAL_STATUSES.has(String(activeOrder.status || '').toLowerCase())) return;

    pollTimerRef.current = window.setInterval(() => {
      refreshSingleOrder(activeOrder.orderId);
    }, 3000);

    return () => {
      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [activeOrder?.orderId, activeOrder?.status]);

  const handleCreateOrder = async () => {
    setError('');
    if (!isAmountValid) {
      setError(isDeposit ? 'Informe um valor entre R$ 50,00 e R$ 500.000,00.' : 'Informe um valor entre 10 e 100.000 USDT.');
      return;
    }
    setBusy(true);
    try {
      if (isDeposit) {
        const res = await fetch('/api/rain-gateway', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'bepay-pix-deposit',
            amountBrl: amountNum,
            tronAddress,
            payerDocument: payerDocument.replace(/\D/g, '') || undefined,
            payerName: fullName || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erro ao gerar QR Code PIX.');
        setActiveOrder(data.order);
        setOrders((prev) => [data.order, ...prev.filter((o) => o.orderId !== data.order.orderId)]);
      } else {
        const cleanDoc = beneficiaryDocument.replace(/\D/g, '');
        if (!pixKey.trim()) throw new Error('Informe a chave PIX de destino.');
        if (!beneficiaryName.trim()) throw new Error('Informe o nome do beneficiário.');
        if (cleanDoc.length !== 11 && cleanDoc.length !== 14) {
          throw new Error('CPF/CNPJ do beneficiário deve ter 11 ou 14 dígitos.');
        }

        const res = await fetch('/api/rain-gateway', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'bepay-pix-withdraw',
            amountUsdt: amountNum,
            keyType,
            key: pixKey.trim(),
            beneficiaryName: beneficiaryName.trim(),
            beneficiaryDocument: cleanDoc,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erro ao criar saque PIX.');
        setActiveOrder(data.order);
        setOrders((prev) => [data.order, ...prev.filter((o) => o.orderId !== data.order.orderId)]);
      }
    } catch (err: any) {
      setError(err?.message || 'Erro inesperado.');
    } finally {
      setBusy(false);
    }
  };

  const handleSimulate = async () => {
    if (!activeOrder?.orderId) return;
    setSimBusy(true);
    setError('');
    try {
      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bepay-pix-simulate',
          orderId: activeOrder.orderId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao simular liquidação.');
      setActiveOrder(data.order);
      setOrders((prev) => [data.order, ...prev.filter((o) => o.orderId !== data.order.orderId)]);
    } catch (err: any) {
      setError(err?.message || 'Erro ao simular pagamento.');
    } finally {
      setSimBusy(false);
    }
  };

  const handleCancel = async () => {
    if (!activeOrder?.orderId) return;
    setCancelBusy(true);
    setError('');
    try {
      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bepay-pix-cancel',
          orderId: activeOrder.orderId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao cancelar ordem.');
      setActiveOrder(data.order);
      setOrders((prev) => [data.order, ...prev.filter((o) => o.orderId !== data.order.orderId)]);
    } catch (err: any) {
      setError(err?.message || 'Erro ao cancelar ordem.');
    } finally {
      setCancelBusy(false);
    }
  };

  const fillSandboxTestWithdraw = () => {
    setKeyType('CNPJ');
    setPixKey('11222333000181');
    setBeneficiaryName('Cliente Final Teste LTDA');
    setBeneficiaryDocument('11222333000181');
    setError('');
  };

  const filteredOrders = orders.filter((o) =>
    isDeposit ? o.direction === 'BRL_TO_USDT' : o.direction === 'USDT_TO_BRL'
  );

  const inputStyle: React.CSSProperties = {
    width: '100%',
    height: 44,
    padding: '0 12px',
    borderRadius: 12,
    background: '#0C0C0E',
    border: '1px solid rgba(255,255,255,0.1)',
    color: '#FAFAFA',
    fontSize: 13.5,
    outline: 'none',
    boxSizing: 'border-box',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Sandbox Banner */}
      <div
        style={{
          background: 'rgba(50,188,173,0.08)',
          border: '1px solid rgba(50,188,173,0.28)',
          borderRadius: 14,
          padding: '10px 12px',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <div
          style={{
            width: 34,
            height: 34,
            borderRadius: 10,
            background: 'rgba(50,188,173,0.16)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <PixBadgeSvg size={18} />
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#FAFAFA' }}>
              PIX · BePay Sandbox
            </span>
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                padding: '2px 7px',
                borderRadius: 999,
                background: 'rgba(255,107,43,0.16)',
                border: '1px solid rgba(255,107,43,0.35)',
                color: '#FF9E75',
              }}
            >
              Simulação
            </span>
          </div>
          <div style={{ fontSize: 11.5, color: '#A1A1AA', marginTop: 2 }}>
            {isDeposit
              ? 'BRL → USDT (TRON). Ambiente de teste: não movimenta dinheiro real.'
              : 'USDT → BRL (PIX). Ambiente de teste: não debita seu saldo real.'}
          </div>
        </div>
      </div>

      {/* Active Order View */}
      {activeOrder ? (() => {
        const st = getOrderStatusMeta(activeOrder.status);
        const isBuy = activeOrder.direction === 'BRL_TO_USDT';
        const isAwaiting = activeOrder.status === 'awaiting_deposit';
        const isDone = activeOrder.status === 'completed';
        const copyPaste = activeOrder.depositInstructions?.pixCopyPaste || '';
        const depositCryptoAddr = activeOrder.depositInstructions?.address || '';
        const finalRate = activeOrder.execution?.rate ?? activeOrder.rate;
        const finalTarget = activeOrder.execution?.targetAmount ?? activeOrder.payout?.amount ?? activeOrder.targetAmount;
        const e2eId = activeOrder.payout?.endToEndId || activeOrder.deposit?.endToEndId;
        const txHash = activeOrder.payout?.txHash || activeOrder.deposit?.txHash;

        return (
          <div
            style={{
              background: '#141417',
              border: '1px solid rgba(255,255,255,0.09)',
              borderRadius: 18,
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: st.color,
                  background: st.bg,
                  border: `1px solid ${st.border}`,
                  padding: '4px 10px',
                  borderRadius: 999,
                }}
              >
                {st.icon} {st.label}
              </span>
              <button
                type="button"
                onClick={() => refreshSingleOrder(activeOrder.orderId)}
                style={{
                  background: 'rgba(255,255,255,0.06)',
                  border: 'none',
                  borderRadius: 8,
                  padding: '6px 9px',
                  color: '#E4E4E7',
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <RefreshCw size={12} /> Atualizar
              </button>
            </div>

            {/* Deposit QR Code */}
            {isBuy && isAwaiting && copyPaste && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 11.5, color: '#8C929C' }}>Valor exato do PIX</div>
                  <div style={{ fontSize: 28, fontWeight: 800, color: '#FAFAFA', fontVariantNumeric: 'tabular-nums' }}>
                    {fmtBrl(activeOrder.sourceAmount)}
                  </div>
                  {finalTarget ? (
                    <div style={{ fontSize: 12, color: '#32BCAD', fontWeight: 600, marginTop: 2 }}>
                      Estimativa: ≈ {fmtUsdt(finalTarget, 2)} (TRON)
                    </div>
                  ) : null}
                </div>

                <div style={{ background: '#FFFFFF', padding: 12, borderRadius: 14 }}>
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=6&data=${encodeURIComponent(copyPaste)}`}
                    alt="QR Code PIX"
                    style={{ width: 190, height: 190, display: 'block' }}
                  />
                </div>

                <div
                  style={{
                    width: '100%',
                    background: '#0C0C0E',
                    border: '1px solid rgba(255,255,255,0.08)',
                    borderRadius: 10,
                    padding: '10px 12px',
                    fontSize: 11,
                    color: '#A1A1AA',
                    fontFamily: 'var(--font-mono)',
                    wordBreak: 'break-all',
                    lineHeight: 1.45,
                    boxSizing: 'border-box',
                  }}
                >
                  {copyPaste}
                </div>

                <button
                  type="button"
                  onClick={() => copyField('pix-code', copyPaste)}
                  style={{
                    width: '100%',
                    height: 44,
                    borderRadius: 12,
                    border: '1px solid rgba(50,188,173,0.4)',
                    background: 'rgba(50,188,173,0.14)',
                    color: copiedKey === 'pix-code' ? '#34D399' : '#5EEAD4',
                    fontSize: 13.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  {copiedKey === 'pix-code' ? <><Check size={15} /> Código PIX Copiado</> : <><Copy size={15} /> Copiar PIX Copia e Cola</>}
                </button>

                <div style={{ width: '100%', fontSize: 11.5, color: '#71717A', lineHeight: 1.45, textAlign: 'center' }}>
                  Favorecido: <strong style={{ color: '#D4D4D8' }}>{activeOrder.depositInstructions?.beneficiaryName || '—'}</strong>
                  {activeOrder.expiresAt ? (
                    <> · Expira às {new Date(activeOrder.expiresAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</>
                  ) : null}
                </div>
              </div>
            )}

            {/* Withdraw USDT Deposit Address */}
            {!isBuy && isAwaiting && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 11.5, color: '#8C929C' }}>Envie exatamente (TRON TRC-20)</div>
                  <div style={{ fontSize: 26, fontWeight: 800, color: '#FAFAFA', fontVariantNumeric: 'tabular-nums' }}>
                    {fmtUsdt(activeOrder.sourceAmount, 2)}
                  </div>
                  <div style={{ fontSize: 12.5, color: '#32BCAD', fontWeight: 600, marginTop: 2 }}>
                    Receberá ≈ {fmtBrl(finalTarget)} via PIX
                  </div>
                </div>

                {depositCryptoAddr && (
                  <div
                    style={{
                      background: '#0C0C0E',
                      border: '1px solid rgba(255,255,255,0.08)',
                      borderRadius: 12,
                      padding: '10px 12px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 10.5, color: '#71717A', marginBottom: 2 }}>Endereço de depósito TRON</div>
                      <div style={{ fontSize: 12, color: '#FAFAFA', fontFamily: 'var(--font-mono)', wordBreak: 'break-all' }}>
                        {depositCryptoAddr}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyField('tron-dep', depositCryptoAddr)}
                      style={{
                        background: 'rgba(255,255,255,0.08)',
                        border: 'none',
                        borderRadius: 8,
                        padding: '7px 9px',
                        color: '#E4E4E7',
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      {copiedKey === 'tron-dep' ? <Check size={14} color="#34D399" /> : <Copy size={14} />}
                    </button>
                  </div>
                )}

                {activeOrder.destination?.pix && (
                  <div style={{ background: '#0C0C0E', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: '10px 12px', fontSize: 12, color: '#A1A1AA', lineHeight: 1.5 }}>
                    <strong style={{ color: '#FAFAFA' }}>Destino PIX:</strong> {activeOrder.destination.pix.beneficiaryName}<br />
                    {activeOrder.destination.pix.keyType}: <span style={{ color: '#D4D4D8', fontFamily: 'var(--font-mono)' }}>{activeOrder.destination.pix.key}</span>
                  </div>
                )}
              </div>
            )}

            {/* Completed Summary */}
            {isDone && (
              <div
                style={{
                  background: 'rgba(16,185,129,0.08)',
                  border: '1px solid rgba(52,211,153,0.28)',
                  borderRadius: 14,
                  padding: '14px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  fontSize: 12.5,
                  color: '#D4D4D8',
                }}
              >
                <div style={{ fontSize: 14, fontWeight: 700, color: '#34D399', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <CheckCircle2 size={16} />
                  {isBuy ? 'Depósito PIX Liquidado!' : 'Saque PIX Pago!'}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#A1A1AA' }}>{isBuy ? 'Pago em BRL' : 'Enviado em USDT'}</span>
                  <strong style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {isBuy ? fmtBrl(activeOrder.sourceAmount) : fmtUsdt(activeOrder.sourceAmount, 2)}
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#A1A1AA' }}>{isBuy ? 'Entregue em USDT' : 'Pago em BRL'}</span>
                  <strong style={{ color: '#34D399', fontVariantNumeric: 'tabular-nums' }}>
                    {isBuy ? fmtUsdt(finalTarget, 2) : fmtBrl(finalTarget)}
                  </strong>
                </div>
                {finalRate ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#A1A1AA' }}>Cotação</span>
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>1 USDT = {fmtBrl(finalRate)}</span>
                  </div>
                ) : null}
                {e2eId && (
                  <div style={{ fontSize: 11, color: '#A1A1AA', wordBreak: 'break-all', marginTop: 4 }}>
                    EndToEndId: <span style={{ fontFamily: 'var(--font-mono)', color: '#FAFAFA' }}>{e2eId}</span>
                  </div>
                )}
                {txHash && (
                  <div style={{ fontSize: 11, color: '#A1A1AA', wordBreak: 'break-all' }}>
                    TxHash (TRON): <span style={{ fontFamily: 'var(--font-mono)', color: '#FAFAFA' }}>{txHash}</span>
                  </div>
                )}
              </div>
            )}

            {/* Status Reason if cancelled/failed */}
            {activeOrder.statusReason && !isDone && (
              <div style={{ fontSize: 12, color: '#F87171', display: 'flex', alignItems: 'center', gap: 6 }}>
                <AlertTriangle size={14} /> {activeOrder.statusReason}
              </div>
            )}

            {/* Sandbox Actions */}
            {isSandbox && isAwaiting && (
              <div
                style={{
                  background: 'rgba(255,107,43,0.07)',
                  border: '1px solid rgba(255,107,43,0.28)',
                  borderRadius: 12,
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 11.5, fontWeight: 700, color: '#FF9E75', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <FlaskConical size={13} /> Ações de Sandbox
                </div>
                <button
                  type="button"
                  disabled={simBusy || cancelBusy}
                  onClick={handleSimulate}
                  style={{
                    width: '100%',
                    height: 42,
                    borderRadius: 10,
                    border: 'none',
                    background: '#FF6B2B',
                    color: '#FFFFFF',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: simBusy ? 'wait' : 'pointer',
                  }}
                >
                  {simBusy
                    ? 'Simulando...'
                    : isBuy
                      ? 'Simular Pagamento PIX (Sandbox)'
                      : 'Simular Envio de USDT (Sandbox)'}
                </button>
                <button
                  type="button"
                  disabled={simBusy || cancelBusy}
                  onClick={handleCancel}
                  style={{
                    width: '100%',
                    height: 36,
                    borderRadius: 10,
                    border: '1px solid rgba(255,255,255,0.12)',
                    background: 'transparent',
                    color: '#A1A1AA',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: cancelBusy ? 'wait' : 'pointer',
                  }}
                >
                  {cancelBusy ? 'Cancelando...' : 'Cancelar Ordem'}
                </button>
              </div>
            )}

            {/* Timeline */}
            {Array.isArray(activeOrder.history) && activeOrder.history.length > 0 && (
              <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#71717A', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Andamento da ordem
                </div>
                {activeOrder.history.map((h, i) => (
                  <div key={`${h.status}-${i}`} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12 }}>
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: '50%',
                        background: h.status === 'completed' ? '#34D399' : '#FF6B2B',
                        marginTop: 5,
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ color: '#E4E4E7', lineHeight: 1.4 }}>{h.detail || h.status}</div>
                      {h.at && (
                        <div style={{ fontSize: 10.5, color: '#71717A', fontVariantNumeric: 'tabular-nums' }}>
                          {new Date(h.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {error && <div style={{ fontSize: 12.5, color: '#F87171' }}>{error}</div>}

            <button
              type="button"
              onClick={() => {
                setActiveOrder(null);
                setError('');
              }}
              style={{
                width: '100%',
                height: 40,
                borderRadius: 11,
                border: '1px solid rgba(255,255,255,0.12)',
                background: '#1C1D22',
                color: '#FAFAFA',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {isBuy ? 'Novo Depósito PIX' : 'Novo Saque PIX'}
            </button>
          </div>
        );
      })() : (
        /* Order Creation Form */
        <div
          style={{
            background: '#141417',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 18,
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          {/* Amount Input */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#A1A1AA' }}>
                {isDeposit ? 'Valor em Reais (BRL)' : 'Valor em USDT'}
              </label>
              <span style={{ fontSize: 11.5, color: '#71717A' }}>
                {isDeposit
                  ? 'Mín. R$ 50,00'
                  : availableBalance !== undefined
                    ? `Saldo real: $${availableBalance.toFixed(2)}`
                    : 'Mín. 10 USDT'}
              </span>
            </div>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <span style={{ position: 'absolute', left: 13, fontSize: 14, fontWeight: 700, color: '#71717A' }}>
                {isDeposit ? 'R$' : '$'}
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value.replace(/[^0-9.,]/g, ''))}
                placeholder={isDeposit ? '100.00' : '25.00'}
                style={{
                  ...inputStyle,
                  paddingLeft: isDeposit ? 38 : 28,
                  paddingRight: 54,
                  height: 48,
                  fontSize: 18,
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                }}
              />
              <span style={{ position: 'absolute', right: 12, fontSize: 12, fontWeight: 700, color: '#71717A' }}>
                {isDeposit ? 'BRL' : 'USDT'}
              </span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginTop: 8 }}>
              {(isDeposit ? ['50', '100', '250', '500'] : ['10', '25', '50', '100']).map((v) => {
                const active = Number(amountNum) === Number(v);
                return (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setAmountStr(v)}
                    style={{
                      height: 32,
                      borderRadius: 9,
                      border: active ? '1px solid rgba(50,188,173,0.6)' : '1px solid rgba(255,255,255,0.08)',
                      background: active ? 'rgba(50,188,173,0.14)' : '#0C0C0E',
                      color: active ? '#5EEAD4' : '#D4D4D8',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {isDeposit ? `R$ ${v}` : `$${v}`}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Deposit optional payer CPF/CNPJ */}
          {isDeposit && (
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#A1A1AA', marginBottom: 6 }}>
                CPF ou CNPJ de quem vai pagar (opcional)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={payerDocument}
                onChange={(e) => setPayerDocument(e.target.value)}
                placeholder="Ex: 52998224725"
                style={{ ...inputStyle, fontFamily: 'var(--font-mono)' }}
              />
            </div>
          )}

          {/* Withdraw PIX destination fields */}
          {!isDeposit && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: '#A1A1AA' }}>Dados da chave PIX destino</span>
                <button
                  type="button"
                  onClick={fillSandboxTestWithdraw}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    color: '#FF9E75',
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                    textDecoration: 'underline',
                  }}
                >
                  Preencher teste sandbox
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 8 }}>
                <select
                  value={keyType}
                  onChange={(e) => setKeyType(e.target.value as any)}
                  style={inputStyle}
                >
                  <option value="CPF">CPF</option>
                  <option value="CNPJ">CNPJ</option>
                  <option value="EMAIL">E-mail</option>
                  <option value="PHONE">Telefone</option>
                  <option value="EVP">Aleatória</option>
                </select>
                <input
                  type="text"
                  value={pixKey}
                  onChange={(e) => setPixKey(e.target.value)}
                  placeholder="Chave PIX"
                  style={inputStyle}
                />
              </div>
              <input
                type="text"
                value={beneficiaryName}
                onChange={(e) => setBeneficiaryName(e.target.value)}
                placeholder="Nome completo ou Razão Social"
                style={inputStyle}
              />
              <input
                type="text"
                inputMode="numeric"
                value={beneficiaryDocument}
                onChange={(e) => setBeneficiaryDocument(e.target.value)}
                placeholder="CPF / CNPJ do beneficiário (somente números)"
                style={{ ...inputStyle, fontFamily: 'var(--font-mono)' }}
              />
            </div>
          )}

          {/* Live Quote Box */}
          <div
            style={{
              background: '#0C0C0E',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 12,
              padding: '11px 13px',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              fontSize: 12,
            }}
          >
            {quoteLoading ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#A1A1AA' }}>
                <Loader2 size={14} className="animate-spin" /> Consultando cotação BePay...
              </div>
            ) : quote ? (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#8C929C' }}>Cotação (validade 30s)</span>
                  <strong style={{ color: '#FAFAFA', fontVariantNumeric: 'tabular-nums' }}>
                    1 USDT = {fmtBrl(quote.rate)}
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#8C929C' }}>Spread / Taxa de rede (TRON)</span>
                  <span style={{ color: '#D4D4D8', fontVariantNumeric: 'tabular-nums' }}>
                    {Number(quote.spreadPercent || 0).toFixed(2)}% · {Number(quote.networkFee || 0).toFixed(2)} USDT
                  </span>
                </div>
                <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '2px 0' }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#A1A1AA', fontWeight: 600 }}>Você recebe (estimado)</span>
                  <strong style={{ color: '#32BCAD', fontSize: 14, fontVariantNumeric: 'tabular-nums' }}>
                    {isDeposit ? fmtUsdt(quote.targetAmount, 2) : fmtBrl(quote.targetAmount)}
                  </strong>
                </div>
              </>
            ) : (
              <div style={{ color: quoteError ? '#F87171' : '#71717A' }}>
                {quoteError || `Informe um valor mínimo de ${isDeposit ? 'R$ 50,00' : '10 USDT'} para ver a cotação.`}
              </div>
            )}
          </div>

          {error && <div style={{ fontSize: 12.5, color: '#F87171' }}>{error}</div>}

          <button
            type="button"
            disabled={busy || !isAmountValid}
            onClick={handleCreateOrder}
            style={{
              width: '100%',
              height: 46,
              borderRadius: 12,
              border: 'none',
              background: isAmountValid
                ? 'linear-gradient(135deg, #FF6B2B 0%, #FF8447 100%)'
                : '#26282F',
              color: isAmountValid ? '#FFFFFF' : '#71717A',
              fontSize: 14,
              fontWeight: 700,
              cursor: busy ? 'wait' : isAmountValid ? 'pointer' : 'not-allowed',
            }}
          >
            {busy
              ? 'Gerando ordem...'
              : isDeposit
                ? 'Gerar QR Code PIX'
                : 'Gerar Saque PIX (Sandbox)'}
          </button>
          <div style={{ fontSize: 11, color: '#71717A', textAlign: 'center' }}>
            {isDeposit
              ? `Mínimo R$ 50,00 · Destino: ${tronAddress ? `${tronAddress.slice(0, 6)}...${tronAddress.slice(-5)}` : 'TRON sandbox'}`
              : `Mínimo ${minAmount} USDT · Depósito na rede TRON (TRC-20)`}
          </div>
        </div>
      )}

      {/* Orders History */}
      <div
        style={{
          background: '#141417',
          border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 16,
          padding: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#FAFAFA' }}>
            Histórico de Ordens PIX (Sandbox)
          </span>
          <button
            type="button"
            onClick={() => loadOrders()}
            style={{
              background: 'rgba(255,255,255,0.06)',
              border: 'none',
              borderRadius: 8,
              padding: '5px 8px',
              color: '#E4E4E7',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <RefreshCw size={11} /> Atualizar
          </button>
        </div>

        {historyLoading ? (
          <div style={{ fontSize: 12, color: '#71717A', textAlign: 'center', padding: '10px 0' }}>
            Carregando ordens...
          </div>
        ) : filteredOrders.length === 0 ? (
          <div style={{ fontSize: 12, color: '#71717A', textAlign: 'center', padding: '10px 0' }}>
            Nenhuma ordem PIX sandbox ainda.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {filteredOrders.map((o) => {
              const st = getOrderStatusMeta(o.status);
              const isBuy = o.direction === 'BRL_TO_USDT';
              return (
                <button
                  key={o.orderId}
                  type="button"
                  onClick={() => {
                    setActiveOrder(o);
                    refreshSingleOrder(o.orderId);
                  }}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    background: '#0C0C0E',
                    border: activeOrder?.orderId === o.orderId ? '1px solid rgba(50,188,173,0.55)' : '1px solid rgba(255,255,255,0.07)',
                    borderRadius: 12,
                    padding: '10px 12px',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                      {isBuy ? <ArrowDownLeft size={14} color="#34D399" /> : <ArrowUpRight size={14} color="#FCA5A5" />}
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: '#FAFAFA', fontVariantNumeric: 'tabular-nums' }}>
                        {isBuy ? `${fmtBrl(o.sourceAmount)} → USDT` : `${fmtUsdt(o.sourceAmount, 2)} → BRL`}
                      </span>
                    </div>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 10.5,
                        fontWeight: 600,
                        color: st.color,
                        background: st.bg,
                        border: `1px solid ${st.border}`,
                        padding: '2px 7px',
                        borderRadius: 999,
                      }}
                    >
                      {st.label}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#71717A', fontVariantNumeric: 'tabular-nums' }}>
                    <span>
                      {o.createdAt
                        ? new Date(o.createdAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
                        : '—'}
                    </span>
                    {o.targetAmount ? (
                      <span style={{ color: '#A1A1AA' }}>
                        ≈ {isBuy ? fmtUsdt(o.targetAmount, 2) : fmtBrl(o.targetAmount)}
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
