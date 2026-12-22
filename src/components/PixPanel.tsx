import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  Copy,
  History,
  Loader2,
  RefreshCw,
} from 'lucide-react';

interface PixPanelProps {
  mode: 'deposit' | 'withdraw';
  tronAddress?: string;
  fullName?: string;
  availableBalance?: number;
}

interface PixOrder {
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
  expiresAt?: string | null;
  history?: Array<{ status: string; at: string; detail?: string }>;
  createdAt?: string;
  updatedAt?: string;
}

interface PixQuote {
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

type KeyType = 'CPF' | 'CNPJ' | 'EMAIL' | 'PHONE' | 'EVP';

const TERMINAL_STATUSES = new Set(['completed', 'cancelled', 'expired', 'failed', 'refunded']);

const KEY_TYPE_OPTIONS: Array<{ value: KeyType; label: string }> = [
  { value: 'CPF', label: 'CPF' },
  { value: 'CNPJ', label: 'CNPJ' },
  { value: 'EMAIL', label: 'E-mail' },
  { value: 'PHONE', label: 'Celular' },
  { value: 'EVP', label: 'EVP' },
];

const STATUS_RAIL_BUY = [
  { key: 'deposit_received', label: 'PIX recebido' },
  { key: 'converting', label: 'Conversão' },
  { key: 'payout_processing', label: 'Envio TRON' },
  { key: 'completed', label: 'Concluído' },
];

const STATUS_RAIL_SELL = [
  { key: 'deposit_received', label: 'USDT recebido' },
  { key: 'converting', label: 'Conversão' },
  { key: 'payout_processing', label: 'Envio PIX' },
  { key: 'completed', label: 'Concluído' },
];

function statusIndex(status: string): number {
  const s = String(status || '').toLowerCase();
  if (s === 'completed') return 3;
  if (s === 'payout_processing') return 2;
  if (s === 'converting') return 1;
  if (s === 'deposit_received') return 0;
  return -1;
}

function getStatusInfo(rawStatus?: string): { label: string; dot: string; text: string } {
  const s = String(rawStatus || 'awaiting_deposit').toLowerCase();
  if (s === 'completed') return { label: 'Concluída', dot: '#34D399', text: '#34D399' };
  if (s === 'deposit_received') return { label: 'Recebido', dot: '#60A5FA', text: '#93C5FD' };
  if (s === 'converting') return { label: 'Convertendo', dot: '#60A5FA', text: '#93C5FD' };
  if (s === 'payout_processing') return { label: 'Enviando', dot: '#60A5FA', text: '#93C5FD' };
  if (s === 'cancelled') return { label: 'Cancelada', dot: '#52525B', text: '#71717A' };
  if (s === 'expired') return { label: 'Expirada', dot: '#52525B', text: '#71717A' };
  if (s === 'refunded') return { label: 'Devolvida', dot: '#F87171', text: '#F87171' };
  if (s === 'failed') return { label: 'Falhou', dot: '#F87171', text: '#F87171' };
  return { label: 'Aguardando', dot: '#FBBF24', text: '#E4E4E7' };
}

function fmtBrl(n?: number | null): string {
  return Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function fmtUsdt(n?: number | null, maxDecimals = 2): string {
  return `${Number(n || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: Math.max(2, maxDecimals),
  })} USDT`;
}

function shortId(val?: string | null, start = 8, end = 6): string {
  const s = String(val || '');
  if (s.length <= start + end + 3) return s;
  return `${s.slice(0, start)}…${s.slice(-end)}`;
}

const HAIRLINE = '#26282D';
const SURFACE = '#141518';
const INPUT_BG = '#0C0D0F';
const ACCENT = '#FF6B2B';

export const PixPanel: React.FC<PixPanelProps> = ({
  mode,
  fullName,
  availableBalance,
}) => {
  const isDeposit = mode === 'deposit';
  const totalSteps = isDeposit ? 3 : 4;

  const [step, setStep] = useState<number>(1);
  const [animDir, setAnimDir] = useState<'fwd' | 'back'>('fwd');
  const [showHistory, setShowHistory] = useState(false);

  const [amountStr, setAmountStr] = useState(isDeposit ? '100' : '25');
  const [payerDocument, setPayerDocument] = useState('');

  const [keyType, setKeyType] = useState<KeyType>('CPF');
  const [pixKey, setPixKey] = useState('');
  const [beneficiaryName, setBeneficiaryName] = useState(fullName || '');
  const [beneficiaryDocument, setBeneficiaryDocument] = useState('');

  const [quote, setQuote] = useState<PixQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');

  const [activeOrder, setActiveOrder] = useState<PixOrder | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [orders, setOrders] = useState<PixOrder[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [simBusy, setSimBusy] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [error, setError] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [isSandbox, setIsSandbox] = useState(true);

  const pollTimerRef = useRef<number | null>(null);

  const amountNum = parseFloat(amountStr.replace(',', '.')) || 0;
  const isAmountValid = isDeposit
    ? amountNum >= 50 && amountNum <= 500_000
    : amountNum >= 10 && amountNum <= 100_000;

  const cleanBenDoc = beneficiaryDocument.replace(/\D/g, '');
  const isRecipientValid =
    pixKey.trim().length > 0 &&
    beneficiaryName.trim().length > 1 &&
    (cleanBenDoc.length === 11 || cleanBenDoc.length === 14);

  const goStep = (next: number, dir: 'fwd' | 'back') => {
    setError('');
    setAnimDir(dir);
    setShowHistory(false);
    setStep(next);
  };

  const copyText = (k: string, val: string) => {
    if (!val) return;
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedKey(k);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const loadOrders = async (silent = false) => {
    if (!silent) setHistoryLoading(true);
    try {
      const res = await fetch('/api/rain-gateway?action=pix-status');
      const data = await res.json();
      if (res.ok) {
        const list: PixOrder[] = Array.isArray(data.orders) ? data.orders : [];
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
      const res = await fetch(`/api/rain-gateway?action=pix-status&orderId=${encodeURIComponent(orderId)}`);
      const data = await res.json();
      if (res.ok && data.order) {
        setActiveOrder(data.order);
        setOrders((prev) => [data.order, ...prev.filter((o) => o.orderId !== data.order.orderId)]);
      }
    } catch {
      // silent
    }
  };

  useEffect(() => {
    loadOrders();
  }, []);

  // Generate QR code locally in-browser (no third-party QR server)
  useEffect(() => {
    const code = activeOrder?.depositInstructions?.pixCopyPaste || '';
    if (!code) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(code, {
      width: 220,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0C0D0F', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [activeOrder?.depositInstructions?.pixCopyPaste]);

  // Debounced live quote on amount/review steps
  useEffect(() => {
    const quoteActive = isDeposit ? step === 1 || step === 2 : step === 2 || step === 3;
    if (!quoteActive || showHistory) return;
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
          `/api/rain-gateway?action=pix-quote&direction=${direction}&amount=${amountNum.toFixed(2)}&network=TRON`
        );
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) throw new Error(data.error || 'Cotação indisponível.');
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
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [amountNum, amountStr, isDeposit, isAmountValid, step, showHistory]);

  // Auto-poll active non-terminal order every 5s (only when visible)
  useEffect(() => {
    if (pollTimerRef.current) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (!activeOrder?.orderId || step !== totalSteps || showHistory) return;
    if (TERMINAL_STATUSES.has(String(activeOrder.status || '').toLowerCase())) return;

    pollTimerRef.current = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      refreshSingleOrder(activeOrder.orderId);
    }, 5000);

    return () => {
      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [activeOrder?.orderId, activeOrder?.status, step, totalSteps, showHistory]);

  const handleCreateOrder = async () => {
    setError('');
    if (!isAmountValid) {
      setError(isDeposit ? 'Informe entre R$ 50,00 e R$ 500.000,00.' : 'Informe entre 10 e 100.000 USDT.');
      return;
    }
    setBusy(true);
    try {
      if (isDeposit) {
        const cleanDoc = payerDocument.replace(/\D/g, '');
        if (cleanDoc && cleanDoc.length !== 11 && cleanDoc.length !== 14) {
          throw new Error('CPF/CNPJ inválido (11 ou 14 dígitos).');
        }
        const res = await fetch('/api/rain-gateway', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'pix-deposit',
            amountBrl: amountNum,
            payerDocument: cleanDoc || undefined,
            payerName: fullName || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erro ao gerar QR Code PIX.');
        setActiveOrder(data.order);
        setOrders((prev) => [data.order, ...prev.filter((o) => o.orderId !== data.order.orderId)]);
        goStep(3, 'fwd');
      } else {
        if (!isRecipientValid) throw new Error('Revise os dados da chave PIX.');
        const res = await fetch('/api/rain-gateway', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'pix-withdraw',
            amountUsdt: amountNum,
            keyType,
            key: pixKey.trim(),
            beneficiaryName: beneficiaryName.trim(),
            beneficiaryDocument: cleanBenDoc,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erro ao criar saque PIX.');
        setActiveOrder(data.order);
        setOrders((prev) => [data.order, ...prev.filter((o) => o.orderId !== data.order.orderId)]);
        goStep(4, 'fwd');
      }
    } catch (err: any) {
      setError(err?.message || 'Não foi possível concluir a solicitação.');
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
        body: JSON.stringify({ action: 'pix-simulate', orderId: activeOrder.orderId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha na simulação.');
      setActiveOrder(data.order);
      setOrders((prev) => [data.order, ...prev.filter((o) => o.orderId !== data.order.orderId)]);
    } catch (err: any) {
      setError(err?.message || 'Falha na simulação.');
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
        body: JSON.stringify({ action: 'pix-cancel', orderId: activeOrder.orderId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao cancelar ordem.');
      setActiveOrder(data.order);
      setOrders((prev) => [data.order, ...prev.filter((o) => o.orderId !== data.order.orderId)]);
    } catch (err: any) {
      setError(err?.message || 'Falha ao cancelar ordem.');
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

  const handleBackClick = () => {
    if (showHistory) {
      setShowHistory(false);
      setAnimDir('back');
      return;
    }
    if (step === totalSteps && activeOrder) {
      setActiveOrder(null);
      goStep(1, 'back');
      return;
    }
    if (step > 1) {
      goStep(step - 1, 'back');
    }
  };

  const filteredOrders = orders.filter((o) =>
    isDeposit ? o.direction === 'BRL_TO_USDT' : o.direction === 'USDT_TO_BRL'
  );

  const progressPct = showHistory ? 100 : Math.round((step / totalSteps) * 100);

  const primaryBtn = (disabled: boolean): React.CSSProperties => ({
    width: '100%',
    height: 44,
    borderRadius: 10,
    border: 'none',
    background: disabled ? '#202227' : ACCENT,
    color: disabled ? '#71717A' : '#FFFFFF',
    fontSize: 13.5,
    fontWeight: 600,
    cursor: disabled ? 'not-allowed' : 'pointer',
    transition: 'opacity 0.15s ease, background 0.15s ease',
  });

  const secondaryBtn: React.CSSProperties = {
    height: 36,
    padding: '0 12px',
    borderRadius: 8,
    border: `1px solid ${HAIRLINE}`,
    background: 'transparent',
    color: '#D4D4D8',
    fontSize: 12.5,
    fontWeight: 500,
    cursor: 'pointer',
  };

  const fieldInput: React.CSSProperties = {
    width: '100%',
    height: 42,
    padding: '0 12px',
    borderRadius: 10,
    border: `1px solid ${HAIRLINE}`,
    background: INPUT_BG,
    color: '#FAFAFA',
    fontSize: 13.5,
    outline: 'none',
    boxSizing: 'border-box',
  };

  const rowStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: '11px 0',
    fontSize: 13,
  };

  const renderStatusRail = (status: string, isBuy: boolean) => {
    const rail = isBuy ? STATUS_RAIL_BUY : STATUS_RAIL_SELL;
    const idx = statusIndex(status);
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 0, padding: '6px 0' }}>
        {rail.map((item, i) => {
          const done = i <= idx;
          const current = i === idx + 1 && !TERMINAL_STATUSES.has(status);
          return (
            <div key={item.key} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0' }}>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: done ? '#34D399' : current ? ACCENT : '#2A2D35',
                  flexShrink: 0,
                  transition: 'background 0.2s ease',
                }}
              />
              <span
                style={{
                  fontSize: 13,
                  fontWeight: done || current ? 600 : 400,
                  color: done ? '#FAFAFA' : current ? '#E4E4E7' : '#71717A',
                  flex: 1,
                }}
              >
                {item.label}
              </span>
              {done && <Check size={13} color="#34D399" />}
              {current && <Loader2 size={13} color={ACCENT} className="animate-spin" />}
            </div>
          );
        })}
      </div>
    );
  };

  const renderOrderTracking = (order: PixOrder) => {
    const isBuy = order.direction === 'BRL_TO_USDT';
    const isAwaiting = order.status === 'awaiting_deposit';
    const isDone = order.status === 'completed';
    const isProcessing = ['deposit_received', 'converting', 'payout_processing'].includes(order.status);
    const st = getStatusInfo(order.status);
    const copyPaste = order.depositInstructions?.pixCopyPaste || '';
    const depositAddr = order.depositInstructions?.address || '';
    const finalRate = order.execution?.rate ?? order.rate;
    const finalTarget = order.execution?.targetAmount ?? order.payout?.amount ?? order.targetAmount;
    const e2eId = order.payout?.endToEndId || order.deposit?.endToEndId;
    const txHash = order.payout?.txHash || order.deposit?.txHash;

    return (
      <div
        key={`track-${order.orderId}`}
        className={animDir === 'fwd' ? 'kp-pix-fwd' : 'kp-pix-back'}
        style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
      >
        {/* Deposit awaiting QR */}
        {isBuy && isAwaiting && (
          <div
            style={{
              background: SURFACE,
              border: `1px solid ${HAIRLINE}`,
              borderRadius: 14,
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 16,
            }}
          >
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 12, color: '#8C929C', marginBottom: 4 }}>Pague via PIX</div>
              <div style={{ fontSize: 30, fontWeight: 600, color: '#FAFAFA', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>
                {fmtBrl(order.sourceAmount)}
              </div>
              {finalTarget ? (
                <div style={{ fontSize: 12.5, color: '#8C929C', marginTop: 3, fontVariantNumeric: 'tabular-nums' }}>
                  Estimativa ≈ {fmtUsdt(finalTarget)} · TRON
                </div>
              ) : null}
            </div>

            {qrDataUrl ? (
              <div style={{ background: '#FFFFFF', padding: 10, borderRadius: 12 }}>
                <img
                  src={qrDataUrl}
                  alt="QR Code PIX"
                  style={{ width: 188, height: 188, display: 'block' }}
                />
              </div>
            ) : (
              <div style={{ width: 208, height: 208, borderRadius: 12, background: '#1B1D22', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Loader2 size={18} color="#71717A" className="animate-spin" />
              </div>
            )}

            <button
              type="button"
              onClick={() => copyText('pix', copyPaste)}
              disabled={!copyPaste}
              style={{
                ...primaryBtn(!copyPaste),
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 7,
              }}
            >
              {copiedKey === 'pix' ? (
                <>
                  <Check size={15} /> Código copiado
                </>
              ) : (
                <>
                  <Copy size={15} /> Copiar código PIX
                </>
              )}
            </button>

            <div style={{ fontSize: 11.5, color: '#71717A', textAlign: 'center', lineHeight: 1.45 }}>
              {order.depositInstructions?.beneficiaryName || 'Destinatário PIX'}
              {order.expiresAt ? (
                <> · Expira às {new Date(order.expiresAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</>
              ) : null}
            </div>
          </div>
        )}

        {/* Withdraw awaiting USDT deposit */}
        {!isBuy && isAwaiting && (
          <div
            style={{
              background: SURFACE,
              border: `1px solid ${HAIRLINE}`,
              borderRadius: 14,
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <div>
              <div style={{ fontSize: 12, color: '#8C929C', marginBottom: 4 }}>Aguardando envio em TRON</div>
              <div style={{ fontSize: 28, fontWeight: 600, color: '#FAFAFA', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>
                {fmtUsdt(order.sourceAmount)}
              </div>
              <div style={{ fontSize: 12.5, color: '#8C929C', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                Pagamento previsto ≈ {fmtBrl(finalTarget)}
              </div>
            </div>

            {depositAddr && (
              <div
                style={{
                  background: INPUT_BG,
                  border: `1px solid ${HAIRLINE}`,
                  borderRadius: 10,
                  padding: '10px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 11, color: '#71717A', marginBottom: 2 }}>Endereço TRON (TRC-20)</div>
                  <div style={{ fontSize: 12.5, color: '#E4E4E7', fontFamily: 'var(--font-mono)', wordBreak: 'break-all' }}>
                    {depositAddr}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => copyText('tron', depositAddr)}
                  style={{ ...secondaryBtn, height: 32, padding: '0 9px', flexShrink: 0 }}
                  aria-label="Copiar endereço TRON"
                >
                  {copiedKey === 'tron' ? <Check size={13} color="#34D399" /> : <Copy size={13} />}
                </button>
              </div>
            )}

            {order.destination?.pix && (
              <div style={{ borderTop: `1px solid ${HAIRLINE}`, paddingTop: 10 }}>
                <div style={{ ...rowStyle, padding: '4px 0' }}>
                  <span style={{ color: '#8C929C' }}>Beneficiário</span>
                  <span style={{ color: '#FAFAFA', fontWeight: 500 }}>{order.destination.pix.beneficiaryName}</span>
                </div>
                <div style={{ ...rowStyle, padding: '4px 0' }}>
                  <span style={{ color: '#8C929C' }}>{order.destination.pix.keyType}</span>
                  <span style={{ color: '#E4E4E7', fontFamily: 'var(--font-mono)', fontSize: 12 }}>{order.destination.pix.key}</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Processing status rail */}
        {isProcessing && (
          <div
            style={{
              background: SURFACE,
              border: `1px solid ${HAIRLINE}`,
              borderRadius: 14,
              padding: '18px 20px',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 14, fontWeight: 600, color: '#FAFAFA' }}>
                Processando {isBuy ? 'depósito' : 'saque'}
              </span>
              <button
                type="button"
                onClick={() => refreshSingleOrder(order.orderId)}
                style={{ background: 'none', border: 'none', color: '#8C929C', cursor: 'pointer', padding: 4 }}
                aria-label="Atualizar status"
              >
                <RefreshCw size={14} />
              </button>
            </div>
            <div style={{ height: 1, background: HAIRLINE }} />
            {renderStatusRail(order.status, isBuy)}
          </div>
        )}

        {/* Completed receipt */}
        {isDone && (
          <div
            style={{
              background: SURFACE,
              border: `1px solid ${HAIRLINE}`,
              borderRadius: 14,
              padding: '20px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  background: 'rgba(52,211,153,0.14)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Check size={14} color="#34D399" />
              </span>
              <div>
                <div style={{ fontSize: 14.5, fontWeight: 600, color: '#FAFAFA' }}>
                  {isBuy ? 'Depósito liquidado' : 'Saque PIX concluído'}
                </div>
                <div style={{ fontSize: 11.5, color: '#71717A', fontVariantNumeric: 'tabular-nums' }}>
                  {order.updatedAt
                    ? new Date(order.updatedAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
                    : ''}
                </div>
              </div>
            </div>

            <div style={{ borderTop: `1px solid ${HAIRLINE}` }}>
              <div style={{ ...rowStyle, borderBottom: `1px solid ${HAIRLINE}` }}>
                <span style={{ color: '#8C929C' }}>{isBuy ? 'Pago' : 'Enviado'}</span>
                <span style={{ color: '#FAFAFA', fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>
                  {isBuy ? fmtBrl(order.sourceAmount) : fmtUsdt(order.sourceAmount)}
                </span>
              </div>
              <div style={{ ...rowStyle, borderBottom: finalRate || e2eId || txHash ? `1px solid ${HAIRLINE}` : 'none' }}>
                <span style={{ color: '#8C929C' }}>{isBuy ? 'Entregue' : 'Recebido'}</span>
                <span style={{ color: '#34D399', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                  {isBuy ? fmtUsdt(finalTarget) : fmtBrl(finalTarget)}
                </span>
              </div>
              {finalRate ? (
                <div style={{ ...rowStyle, borderBottom: e2eId || txHash ? `1px solid ${HAIRLINE}` : 'none' }}>
                  <span style={{ color: '#8C929C' }}>Cotação</span>
                  <span style={{ color: '#E4E4E7', fontVariantNumeric: 'tabular-nums' }}>
                    1 USDT = {fmtBrl(finalRate)}
                  </span>
                </div>
              ) : null}
              {e2eId && (
                <div style={{ ...rowStyle, borderBottom: txHash ? `1px solid ${HAIRLINE}` : 'none' }}>
                  <span style={{ color: '#8C929C' }}>EndToEndId</span>
                  <button
                    type="button"
                    onClick={() => copyText('e2e', e2eId)}
                    style={{ background: 'none', border: 'none', color: '#E4E4E7', fontFamily: 'var(--font-mono)', fontSize: 12, cursor: 'pointer', padding: 0 }}
                  >
                    {copiedKey === 'e2e' ? 'Copiado' : shortId(e2eId, 10, 6)}
                  </button>
                </div>
              )}
              {txHash && (
                <div style={{ ...rowStyle, paddingBottom: 0 }}>
                  <span style={{ color: '#8C929C' }}>TxHash TRON</span>
                  <button
                    type="button"
                    onClick={() => copyText('tx', txHash)}
                    style={{ background: 'none', border: 'none', color: '#E4E4E7', fontFamily: 'var(--font-mono)', fontSize: 12, cursor: 'pointer', padding: 0 }}
                  >
                    {copiedKey === 'tx' ? 'Copiado' : shortId(txHash, 10, 6)}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Cancelled / Failed / Expired */}
        {!isAwaiting && !isProcessing && !isDone && (
          <div
            style={{
              background: SURFACE,
              border: `1px solid ${HAIRLINE}`,
              borderRadius: 14,
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: st.dot }} />
              <span style={{ fontSize: 14, fontWeight: 600, color: st.text }}>{st.label}</span>
            </div>
            <div style={{ fontSize: 12.5, color: '#8C929C' }}>
              {order.statusReason || 'Esta ordem não está mais ativa.'}
            </div>
          </div>
        )}

        {error && <div style={{ fontSize: 12.5, color: '#F87171' }}>{error}</div>}

        {/* Quiet Sandbox controls row */}
        {isSandbox && isAwaiting && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              paddingTop: 4,
              borderTop: `1px solid ${HAIRLINE}`,
            }}
          >
            <button
              type="button"
              disabled={simBusy || cancelBusy}
              onClick={handleSimulate}
              style={{ ...secondaryBtn, color: '#E4E4E7', flex: 1 }}
            >
              {simBusy ? 'Simulando…' : isBuy ? 'Simular pagamento' : 'Simular envio de USDT'}
            </button>
            <button
              type="button"
              disabled={simBusy || cancelBusy}
              onClick={handleCancel}
              style={{ ...secondaryBtn, color: '#8C929C' }}
            >
              {cancelBusy ? 'Cancelando…' : 'Cancelar'}
            </button>
          </div>
        )}

        {TERMINAL_STATUSES.has(order.status) && (
          <button
            type="button"
            onClick={() => {
              setActiveOrder(null);
              goStep(1, 'back');
            }}
            style={secondaryBtn}
          >
            {isBuy ? 'Novo depósito PIX' : 'Novo saque PIX'}
          </button>
        )}
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <style>{`
        @keyframes kpPixFwd { from { opacity: 0; transform: translateX(18px); } to { opacity: 1; transform: translateX(0); } }
        @keyframes kpPixBack { from { opacity: 0; transform: translateX(-18px); } to { opacity: 1; transform: translateX(0); } }
        .kp-pix-fwd { animation: kpPixFwd 0.24s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .kp-pix-back { animation: kpPixBack 0.24s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .kp-pix-hero {
          background: transparent !important;
          border: none !important;
          box-shadow: none !important;
          outline: none !important;
          padding: 0 !important;
          margin: 0 !important;
          font-size: 38px !important;
          font-weight: 600 !important;
          line-height: 1.05 !important;
          letter-spacing: -0.025em !important;
          color: #FAFAFA !important;
          font-variant-numeric: tabular-nums !important;
          width: 100% !important;
        }
        .kp-pix-hero::placeholder { color: #3F3F46 !important; }
      `}</style>

      {/* Minimal Header + Progress Hairline */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {(step > 1 || showHistory) && (
              <button
                type="button"
                onClick={handleBackClick}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  color: '#A1A1AA',
                  fontSize: 12.5,
                  fontWeight: 500,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <ArrowLeft size={14} /> Voltar
              </button>
            )}
            <span style={{ fontSize: 12, color: '#71717A', fontVariantNumeric: 'tabular-nums' }}>
              {showHistory ? 'Histórico' : `Etapa ${step} de ${totalSteps}`}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {!showHistory && step === 1 && filteredOrders.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setAnimDir('fwd');
                  setShowHistory(true);
                  loadOrders(true);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  color: '#A1A1AA',
                  fontSize: 12,
                  fontWeight: 500,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <History size={13} /> Histórico ({filteredOrders.length})
              </button>
            )}
            {isSandbox && (
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 500,
                  color: '#71717A',
                  border: `1px solid ${HAIRLINE}`,
                  borderRadius: 6,
                  padding: '2px 6px',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                Sandbox
              </span>
            )}
          </div>
        </div>

        <div style={{ height: 2, width: '100%', background: '#1F2127', borderRadius: 2, overflow: 'hidden' }}>
          <div
            style={{
              height: '100%',
              width: `${progressPct}%`,
              background: ACCENT,
              transition: 'width 0.25s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
        </div>
      </div>

      {/* History View (on-demand) */}
      {showHistory ? (
        <div
          key="pix-history"
          className={animDir === 'fwd' ? 'kp-pix-fwd' : 'kp-pix-back'}
          style={{
            background: SURFACE,
            border: `1px solid ${HAIRLINE}`,
            borderRadius: 14,
            overflow: 'hidden',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: `1px solid ${HAIRLINE}` }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: '#FAFAFA' }}>
              {isDeposit ? 'Depósitos PIX' : 'Saques PIX'}
            </span>
            <button
              type="button"
              onClick={() => loadOrders()}
              style={{ background: 'none', border: 'none', color: '#8C929C', fontSize: 12, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, padding: 0 }}
            >
              <RefreshCw size={12} /> Atualizar
            </button>
          </div>
          {historyLoading ? (
            <div style={{ padding: 24, textAlign: 'center', fontSize: 12.5, color: '#71717A' }}>Carregando…</div>
          ) : filteredOrders.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', fontSize: 12.5, color: '#71717A' }}>Nenhuma ordem registrada.</div>
          ) : (
            filteredOrders.map((o, idx) => {
              const st = getStatusInfo(o.status);
              const isBuy = o.direction === 'BRL_TO_USDT';
              return (
                <button
                  key={o.orderId}
                  type="button"
                  onClick={() => {
                    setActiveOrder(o);
                    setShowHistory(false);
                    setAnimDir('fwd');
                    setStep(totalSteps);
                    refreshSingleOrder(o.orderId);
                  }}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '13px 16px',
                    background: 'transparent',
                    border: 'none',
                    borderTop: idx > 0 ? `1px solid ${HAIRLINE}` : 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 500, color: '#FAFAFA', fontVariantNumeric: 'tabular-nums' }}>
                      {isBuy ? fmtBrl(o.sourceAmount) : fmtUsdt(o.sourceAmount)}
                    </div>
                    <div style={{ fontSize: 11.5, color: '#71717A', marginTop: 2, display: 'flex', alignItems: 'center', gap: 6, fontVariantNumeric: 'tabular-nums' }}>
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: st.dot }} />
                      <span>{st.label}</span>
                      {o.createdAt && (
                        <span>
                          · {new Date(o.createdAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={{ fontSize: 12.5, color: '#A1A1AA', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                    {o.targetAmount ? (isBuy ? `≈ ${fmtUsdt(o.targetAmount)}` : `≈ ${fmtBrl(o.targetAmount)}`) : '—'}
                  </div>
                </button>
              );
            })
          )}
        </div>
      ) : isDeposit ? (
        /* ── DEPOSIT FLOW (3 STEPS) ── */
        step === 1 ? (
          <div key="dep-1" className={animDir === 'fwd' ? 'kp-pix-fwd' : 'kp-pix-back'} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div style={{ paddingTop: 4 }}>
              <div style={{ fontSize: 12.5, color: '#8C929C', marginBottom: 12 }}>Quanto deseja depositar?</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, paddingBottom: 12, borderBottom: `1px solid ${HAIRLINE}` }}>
                <span style={{ fontSize: 22, fontWeight: 500, color: '#71717A' }}>R$</span>
                <input
                  type="text"
                  inputMode="decimal"
                  className="kp-pix-hero"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value.replace(/[^0-9.,]/g, ''))}
                  placeholder="0,00"
                  autoFocus
                />
              </div>

              <div style={{ minHeight: 20, marginTop: 10, fontSize: 12.5, color: '#8C929C', fontVariantNumeric: 'tabular-nums', display: 'flex', alignItems: 'center', gap: 6 }}>
                {quoteLoading ? (
                  <>
                    <Loader2 size={12} className="animate-spin" /> Cotando…
                  </>
                ) : quote ? (
                  <span>
                    ≈ <strong style={{ color: '#FAFAFA', fontWeight: 600 }}>{fmtUsdt(quote.targetAmount)}</strong> · 1 USDT = {fmtBrl(quote.rate)}
                  </span>
                ) : (
                  <span style={{ color: quoteError ? '#F87171' : '#71717A' }}>
                    {quoteError || 'Mínimo R$ 50,00'}
                  </span>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginTop: 16 }}>
                {['50', '100', '250', '500'].map((v) => {
                  const active = amountNum === Number(v);
                  return (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setAmountStr(v)}
                      style={{
                        height: 36,
                        borderRadius: 8,
                        border: `1px solid ${active ? '#FAFAFA' : HAIRLINE}`,
                        background: active ? '#1D1F24' : 'transparent',
                        color: active ? '#FAFAFA' : '#A1A1AA',
                        fontSize: 12.5,
                        fontWeight: 500,
                        cursor: 'pointer',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      R$ {v}
                    </button>
                  );
                })}
              </div>
            </div>

            <button type="button" disabled={!isAmountValid} onClick={() => goStep(2, 'fwd')} style={primaryBtn(!isAmountValid)}>
              Continuar
            </button>
          </div>
        ) : step === 2 ? (
          <div key="dep-2" className={animDir === 'fwd' ? 'kp-pix-fwd' : 'kp-pix-back'} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ background: SURFACE, border: `1px solid ${HAIRLINE}`, borderRadius: 14, padding: '6px 16px' }}>
              <div style={{ ...rowStyle, borderBottom: `1px solid ${HAIRLINE}` }}>
                <span style={{ color: '#8C929C' }}>Depósito em BRL</span>
                <span style={{ color: '#FAFAFA', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{fmtBrl(amountNum)}</span>
              </div>
              <div style={{ ...rowStyle, borderBottom: `1px solid ${HAIRLINE}` }}>
                <span style={{ color: '#8C929C' }}>Cotação</span>
                <span style={{ color: '#E4E4E7', fontVariantNumeric: 'tabular-nums' }}>
                  {quote ? `1 USDT = ${fmtBrl(quote.rate)}` : '—'}
                </span>
              </div>
              <div style={{ ...rowStyle, borderBottom: `1px solid ${HAIRLINE}` }}>
                <span style={{ color: '#8C929C' }}>Taxa de rede TRON</span>
                <span style={{ color: '#E4E4E7', fontVariantNumeric: 'tabular-nums' }}>
                  {quote ? fmtUsdt(quote.networkFee) : '—'}
                </span>
              </div>
              <div style={rowStyle}>
                <span style={{ color: '#8C929C' }}>Estimativa em USDT</span>
                <span style={{ color: '#34D399', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                  {quote ? fmtUsdt(quote.targetAmount) : '—'}
                </span>
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12, color: '#8C929C', marginBottom: 6 }}>
                CPF ou CNPJ do pagador (opcional)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={payerDocument}
                onChange={(e) => setPayerDocument(e.target.value)}
                placeholder="Somente números"
                style={{ ...fieldInput, fontFamily: 'var(--font-mono)' }}
              />
            </div>

            {error && <div style={{ fontSize: 12.5, color: '#F87171' }}>{error}</div>}

            <button type="button" disabled={busy} onClick={handleCreateOrder} style={primaryBtn(busy)}>
              {busy ? 'Gerando QR Code…' : 'Gerar QR Code PIX'}
            </button>
          </div>
        ) : activeOrder ? (
          renderOrderTracking(activeOrder)
        ) : null
      ) : (
        /* ── WITHDRAW FLOW (4 STEPS) ── */
        step === 1 ? (
          <div key="wd-1" className={animDir === 'fwd' ? 'kp-pix-fwd' : 'kp-pix-back'} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 12.5, color: '#8C929C' }}>Destino PIX</span>
              {isSandbox && (
                <button
                  type="button"
                  onClick={fillSandboxTestWithdraw}
                  style={{ background: 'none', border: 'none', padding: 0, fontSize: 12, color: '#A1A1AA', textDecoration: 'underline', cursor: 'pointer' }}
                >
                  Dados de teste
                </button>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 4, background: SURFACE, border: `1px solid ${HAIRLINE}`, borderRadius: 10, padding: 3 }}>
              {KEY_TYPE_OPTIONS.map((opt) => {
                const active = keyType === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setKeyType(opt.value)}
                    style={{
                      height: 30,
                      borderRadius: 7,
                      border: 'none',
                      background: active ? '#26282F' : 'transparent',
                      color: active ? '#FAFAFA' : '#71717A',
                      fontSize: 11.5,
                      fontWeight: active ? 600 : 500,
                      cursor: 'pointer',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                type="text"
                value={pixKey}
                onChange={(e) => setPixKey(e.target.value)}
                placeholder={`Chave ${keyType}`}
                style={fieldInput}
              />
              <input
                type="text"
                value={beneficiaryName}
                onChange={(e) => setBeneficiaryName(e.target.value)}
                placeholder="Nome completo ou razão social"
                style={fieldInput}
              />
              <input
                type="text"
                inputMode="numeric"
                value={beneficiaryDocument}
                onChange={(e) => setBeneficiaryDocument(e.target.value)}
                placeholder="CPF ou CNPJ do beneficiário"
                style={{ ...fieldInput, fontFamily: 'var(--font-mono)' }}
              />
            </div>

            <button type="button" disabled={!isRecipientValid} onClick={() => goStep(2, 'fwd')} style={primaryBtn(!isRecipientValid)}>
              Continuar
            </button>
          </div>
        ) : step === 2 ? (
          <div key="wd-2" className={animDir === 'fwd' ? 'kp-pix-fwd' : 'kp-pix-back'} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div style={{ paddingTop: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <span style={{ fontSize: 12.5, color: '#8C929C' }}>Quanto deseja enviar?</span>
                {availableBalance !== undefined && (
                  <span style={{ fontSize: 11.5, color: '#71717A', fontVariantNumeric: 'tabular-nums' }}>
                    Saldo: ${availableBalance.toFixed(2)}
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, paddingBottom: 12, borderBottom: `1px solid ${HAIRLINE}` }}>
                <span style={{ fontSize: 22, fontWeight: 500, color: '#71717A' }}>$</span>
                <input
                  type="text"
                  inputMode="decimal"
                  className="kp-pix-hero"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value.replace(/[^0-9.,]/g, ''))}
                  placeholder="0.00"
                  autoFocus
                />
                <span style={{ fontSize: 13, fontWeight: 500, color: '#71717A', flexShrink: 0 }}>USDT</span>
              </div>

              <div style={{ minHeight: 20, marginTop: 10, fontSize: 12.5, color: '#8C929C', fontVariantNumeric: 'tabular-nums', display: 'flex', alignItems: 'center', gap: 6 }}>
                {quoteLoading ? (
                  <>
                    <Loader2 size={12} className="animate-spin" /> Cotando…
                  </>
                ) : quote ? (
                  <span>
                    ≈ <strong style={{ color: '#FAFAFA', fontWeight: 600 }}>{fmtBrl(quote.targetAmount)}</strong> · 1 USDT = {fmtBrl(quote.rate)}
                  </span>
                ) : (
                  <span style={{ color: quoteError ? '#F87171' : '#71717A' }}>
                    {quoteError || 'Mínimo 10 USDT'}
                  </span>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginTop: 16 }}>
                {['10', '25', '50', '100'].map((v) => {
                  const active = amountNum === Number(v);
                  return (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setAmountStr(v)}
                      style={{
                        height: 36,
                        borderRadius: 8,
                        border: `1px solid ${active ? '#FAFAFA' : HAIRLINE}`,
                        background: active ? '#1D1F24' : 'transparent',
                        color: active ? '#FAFAFA' : '#A1A1AA',
                        fontSize: 12.5,
                        fontWeight: 500,
                        cursor: 'pointer',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      ${v}
                    </button>
                  );
                })}
              </div>
            </div>

            <button type="button" disabled={!isAmountValid} onClick={() => goStep(3, 'fwd')} style={primaryBtn(!isAmountValid)}>
              Revisar saque
            </button>
          </div>
        ) : step === 3 ? (
          <div key="wd-3" className={animDir === 'fwd' ? 'kp-pix-fwd' : 'kp-pix-back'} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ background: SURFACE, border: `1px solid ${HAIRLINE}`, borderRadius: 14, padding: '6px 16px' }}>
              <div style={{ ...rowStyle, borderBottom: `1px solid ${HAIRLINE}` }}>
                <span style={{ color: '#8C929C' }}>Beneficiário</span>
                <span style={{ color: '#FAFAFA', fontWeight: 500 }}>{beneficiaryName}</span>
              </div>
              <div style={{ ...rowStyle, borderBottom: `1px solid ${HAIRLINE}` }}>
                <span style={{ color: '#8C929C' }}>Chave ({keyType})</span>
                <span style={{ color: '#E4E4E7', fontFamily: 'var(--font-mono)', fontSize: 12 }}>{pixKey}</span>
              </div>
              <div style={{ ...rowStyle, borderBottom: `1px solid ${HAIRLINE}` }}>
                <span style={{ color: '#8C929C' }}>Documento</span>
                <span style={{ color: '#E4E4E7', fontFamily: 'var(--font-mono)', fontSize: 12 }}>{cleanBenDoc}</span>
              </div>
              <div style={{ ...rowStyle, borderBottom: `1px solid ${HAIRLINE}` }}>
                <span style={{ color: '#8C929C' }}>Envio</span>
                <span style={{ color: '#FAFAFA', fontVariantNumeric: 'tabular-nums' }}>{fmtUsdt(amountNum)}</span>
              </div>
              <div style={{ ...rowStyle, borderBottom: `1px solid ${HAIRLINE}` }}>
                <span style={{ color: '#8C929C' }}>Cotação</span>
                <span style={{ color: '#E4E4E7', fontVariantNumeric: 'tabular-nums' }}>
                  {quote ? `1 USDT = ${fmtBrl(quote.rate)}` : '—'}
                </span>
              </div>
              <div style={rowStyle}>
                <span style={{ color: '#8C929C' }}>Total em BRL</span>
                <span style={{ color: '#34D399', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                  {quote ? fmtBrl(quote.targetAmount) : '—'}
                </span>
              </div>
            </div>

            {error && <div style={{ fontSize: 12.5, color: '#F87171' }}>{error}</div>}

            <button type="button" disabled={busy} onClick={handleCreateOrder} style={primaryBtn(busy)}>
              {busy ? 'Gerando saque…' : 'Confirmar saque PIX'}
            </button>
          </div>
        ) : activeOrder ? (
          renderOrderTracking(activeOrder)
        ) : null
      )}
    </div>
  );
};
