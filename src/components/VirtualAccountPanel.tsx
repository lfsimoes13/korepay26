import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useWallets } from '@privy-io/react-auth';
import {
  Building2,
  Check,
  Copy,
  Loader2,
  ArrowUpRight,
  ArrowDownLeft,
  ShieldCheck,
  RefreshCw,
  FileText,
  X,
  CheckCircle2,
  ChevronDown,
  AlertTriangle,
  Clock,
  RotateCcw,
  FlaskConical,
} from 'lucide-react';
import { RainLongDisclosure, RAIN_STABLECOIN_DISTINCTION } from './RainDisclosures';
import { LEGAL_DOCUMENTS } from '../constants/legalAgreements';

interface VirtualAccountPanelProps {
  mode: 'deposit' | 'withdraw';
  evmAddress?: string;
  onSuccessToast?: (msg: string) => void;
}

interface VaTransferItem {
  id: string;
  event?: string;
  status: string;
  refundReason?: string | null;
  amount: number;
  currency: string;
  rail?: string;
  direction?: 'onramp' | 'offramp';
  memo?: string | null;
  updatedAt?: string;
}

function getTransferStatusBadge(rawStatus?: string) {
  const st = String(rawStatus || 'processing').toLowerCase();
  if (st === 'settled' || st === 'completed') {
    return { label: 'Liquidado', color: '#34D399', bg: 'rgba(16,185,129,0.14)', border: 'rgba(52,211,153,0.3)', icon: <Check size={11} /> };
  }
  if (st === 'pending_review') {
    return { label: 'Em revisão (Compliance)', color: '#FBBF24', bg: 'rgba(245,158,11,0.14)', border: 'rgba(251,191,36,0.35)', icon: <AlertTriangle size={11} /> };
  }
  if (st === 'refunded' || st === 'returned' || st === 'failed') {
    return { label: 'Devolvido', color: '#F87171', bg: 'rgba(239,68,68,0.14)', border: 'rgba(248,113,113,0.35)', icon: <RotateCcw size={11} /> };
  }
  if (st === 'micro_deposit') {
    return { label: 'Micro-depósito (< $2)', color: '#60A5FA', bg: 'rgba(59,130,246,0.14)', border: 'rgba(96,165,250,0.35)', icon: <ArrowDownLeft size={11} /> };
  }
  return { label: 'Processando', color: '#D4D4D8', bg: 'rgba(255,255,255,0.08)', border: 'rgba(255,255,255,0.14)', icon: <Clock size={11} /> };
}

export const VirtualAccountPanel: React.FC<VirtualAccountPanelProps> = ({
  mode,
  evmAddress,
  onSuccessToast,
}) => {
  const { wallets } = useWallets();
  const resolvedEvmAddress =
    evmAddress ||
    wallets.find((w) => /^0x[a-fA-F0-9]{40}$/.test(w.address || ''))?.address ||
    '';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [simBusy, setSimBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [termsModalOpen, setTermsModalOpen] = useState(false);
  const [termsScrolledToEnd, setTermsScrolledToEnd] = useState(false);
  const [termsReadProgress, setTermsReadProgress] = useState(0);
  const termsScrollRef = useRef<HTMLDivElement>(null);
  const vaTermsDoc = LEGAL_DOCUMENTS.virtual_account_terms;

  const [virtualAccount, setVirtualAccount] = useState<any>(null);
  const [paymentAccounts, setPaymentAccounts] = useState<any[]>([]);
  const [offrampRoutes, setOfframpRoutes] = useState<any[]>([]);
  const [transfers, setTransfers] = useState<VaTransferItem[]>([]);
  const [isSandbox, setIsSandbox] = useState(false);

  // Offramp bank form
  const [nickname, setNickname] = useState('Conta Bancária EUA');
  const [rail, setRail] = useState<'ach' | 'wire'>('ach');
  const [bankAccountType, setBankAccountType] = useState<'checking' | 'savings'>('checking');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [routingNumber, setRoutingNumber] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [city, setCity] = useState('');
  const [region, setRegion] = useState('');
  const [postalCode, setPostalCode] = useState('');

  const loadData = async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/rain-gateway?action=get-virtual-account');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao carregar Virtual Account.');
      setVirtualAccount(data.virtualAccount || null);
      setPaymentAccounts(Array.isArray(data.paymentAccounts) ? data.paymentAccounts : []);
      setOfframpRoutes(Array.isArray(data.offrampRoutes) ? data.offrampRoutes : []);
      setTransfers(Array.isArray(data.transfers) ? data.transfers : []);
      setIsSandbox(Boolean(data.isSandbox));
      if (data.vaTermsAccepted) setTermsAccepted(true);
    } catch (err: any) {
      setError(err?.message || 'Falha ao carregar dados.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openTermsModal = () => {
    if (!termsScrolledToEnd) {
      setTermsReadProgress(0);
    }
    setTermsModalOpen(true);
  };

  const handleTermsScroll = () => {
    const el = termsScrollRef.current;
    if (!el) return;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    const pct = Math.min(100, Math.max(0, Math.round((el.scrollTop / maxScroll) * 100)));
    setTermsReadProgress(pct);
    if (!termsScrolledToEnd && (pct >= 92 || el.scrollTop + el.clientHeight >= el.scrollHeight - 16)) {
      setTermsScrolledToEnd(true);
      setTermsReadProgress(100);
    }
  };

  useEffect(() => {
    if (!termsModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTermsModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);

    const frame = requestAnimationFrame(() => {
      const el = termsScrollRef.current;
      if (!el) return;
      if (!termsScrolledToEnd) {
        el.scrollTop = 0;
        if (el.scrollHeight <= el.clientHeight + 24) {
          setTermsReadProgress(100);
          setTermsScrolledToEnd(true);
        }
      } else {
        setTermsReadProgress(100);
      }
    });

    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [termsModalOpen, termsScrolledToEnd]);

  const renderTermsModal = () => {
    if (!termsModalOpen || typeof document === 'undefined') return null;
    return createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="va-terms-modal-title"
        onClick={() => setTermsModalOpen(false)}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9999,
          background: 'rgba(0,0,0,0.78)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 16,
        }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            width: '100%',
            maxWidth: 460,
            maxHeight: '82dvh',
            display: 'flex',
            flexDirection: 'column',
            background: '#111216',
            border: '1px solid #26282F',
            borderRadius: 20,
            overflow: 'hidden',
            boxShadow: '0 24px 64px rgba(0,0,0,0.65)',
          }}
        >
          {/* Header */}
          <div style={{ background: '#0E0F13', borderBottom: '1px solid #23252C' }}>
            <div
              style={{
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    background: 'rgba(255,107,43,0.14)',
                    border: '1px solid rgba(255,107,43,0.34)',
                    color: '#FF854F',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <FileText size={16} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div
                    id="va-terms-modal-title"
                    style={{
                      fontSize: 13.5,
                      fontWeight: 700,
                      color: '#FAFAFA',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {vaTermsDoc.title}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      color: '#9CA3AF',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      marginTop: 1,
                    }}
                  >
                    {vaTermsDoc.subtitle} · Atualizado em {vaTermsDoc.lastUpdated}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: termsScrolledToEnd ? '#34D399' : '#A1A1AA',
                    fontVariantNumeric: 'tabular-nums',
                    padding: '2px 7px',
                    borderRadius: 999,
                    background: termsScrolledToEnd ? 'rgba(52,211,153,0.12)' : 'rgba(255,255,255,0.06)',
                  }}
                >
                  {termsReadProgress}%
                </span>
                <button
                  type="button"
                  aria-label="Fechar termos"
                  onClick={() => setTermsModalOpen(false)}
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 8,
                    border: '1px solid #26282F',
                    background: '#171920',
                    color: '#D4D4D8',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <X size={15} />
                </button>
              </div>
            </div>
            <div style={{ height: 3, width: '100%', background: '#1A1C22' }}>
              <div
                style={{
                  height: '100%',
                  width: `${termsReadProgress}%`,
                  background: termsScrolledToEnd ? '#34D399' : '#FF6B2B',
                  transition: 'width 0.12s ease-out, background 0.2s ease',
                }}
              />
            </div>
          </div>

          {/* Scrollable Body */}
          <div
            ref={termsScrollRef}
            onScroll={handleTermsScroll}
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '18px 20px',
              WebkitOverflowScrolling: 'touch',
              display: 'flex',
              flexDirection: 'column',
              gap: 18,
            }}
          >
            {vaTermsDoc.sections.map((section, idx) => (
              <section key={idx}>
                <h3 style={{ margin: '0 0 7px', fontSize: 13.5, fontWeight: 700, color: '#FFFFFF' }}>
                  {section.heading}
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {section.paragraphs.map((p, pIdx) => (
                    <p
                      key={pIdx}
                      style={{
                        margin: 0,
                        fontSize: 13,
                        lineHeight: 1.65,
                        color: '#D4D4D8',
                      }}
                    >
                      {p}
                    </p>
                  ))}
                </div>
              </section>
            ))}

            <div
              style={{
                padding: '12px 14px',
                borderRadius: 12,
                background: termsScrolledToEnd ? 'rgba(52,211,153,0.08)' : '#171920',
                border: termsScrolledToEnd ? '1px solid rgba(52,211,153,0.35)' : '1px solid #262932',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12,
                color: termsScrolledToEnd ? '#6EE7B7' : '#9CA3AF',
                fontWeight: 600,
              }}
            >
              <CheckCircle2 size={15} color={termsScrolledToEnd ? '#34D399' : '#71717A'} style={{ flexShrink: 0 }} />
              <span>Fim do documento — Termos de Uso de Virtual Accounts</span>
            </div>
          </div>

          {/* Footer */}
          <div
            style={{
              borderTop: '1px solid #23252C',
              padding: '14px 18px',
              background: '#0E0F13',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 11.5,
                fontWeight: 600,
                color: termsScrolledToEnd ? '#34D399' : '#A1A1AA',
              }}
            >
              {termsScrolledToEnd ? (
                <>
                  <CheckCircle2 size={13} color="#34D399" style={{ flexShrink: 0 }} />
                  <span>Leitura concluída — você já pode aceitar os termos</span>
                </>
              ) : (
                <>
                  <ChevronDown size={13} color="#FF854F" style={{ flexShrink: 0 }} />
                  <span>Role até o final do documento para liberar o aceite</span>
                </>
              )}
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                onClick={() => setTermsModalOpen(false)}
                style={{
                  height: 42,
                  padding: '0 16px',
                  borderRadius: 11,
                  border: '1px solid #2D3039',
                  background: '#1C1D22',
                  color: '#E4E4E7',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                Fechar
              </button>
              <button
                type="button"
                disabled={!termsScrolledToEnd}
                onClick={() => {
                  setTermsAccepted(true);
                  setError('');
                  setTermsModalOpen(false);
                }}
                style={{
                  flex: 1,
                  height: 42,
                  borderRadius: 11,
                  border: 'none',
                  background: termsScrolledToEnd
                    ? 'linear-gradient(135deg, #FF6B2B 0%, #FF8447 100%)'
                    : '#26282F',
                  color: termsScrolledToEnd ? '#FFFFFF' : '#71717A',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: termsScrolledToEnd ? 'pointer' : 'not-allowed',
                  transition: 'background 0.2s ease, color 0.2s ease',
                }}
              >
                Aceitar Termos e Continuar
              </button>
            </div>
          </div>
        </div>
      </div>,
      document.body
    );
  };

  const copyField = (k: string, val: string) => {
    if (!val) return;
    navigator.clipboard.writeText(val);
    setCopiedKey(k);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const handleCreateVa = async () => {
    if (!termsAccepted) {
      setError('Aceite os Termos de Uso de Virtual Accounts para continuar.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create-virtual-account',
          acceptTerms: true,
          destinationAddress: resolvedEvmAddress,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Não foi possível ativar sua Virtual Account.');
      setVirtualAccount(data.virtualAccount);
      await loadData(true);
      onSuccessToast?.('Virtual Account USD ativada com sucesso!');
    } catch (err: any) {
      setError(err?.message || 'Erro ao criar Virtual Account.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateOfframp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const paRes = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create-payment-account',
          nickname,
          rail,
          bankAccountType,
          beneficiaryFirstName: firstName,
          beneficiaryLastName: lastName,
          routingNumber,
          accountNumber,
          addressLine1,
          city,
          region,
          postalCode,
          countryCode: 'US',
        }),
      });
      const paData = await paRes.json();
      if (!paRes.ok || !paData.paymentAccount?.id) {
        throw new Error(paData.error || 'Erro ao cadastrar conta bancária.');
      }

      const routeRes = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create-offramp-route',
          paymentAccountId: paData.paymentAccount.id,
          rail,
          refundAddress: resolvedEvmAddress,
        }),
      });
      const routeData = await routeRes.json();
      if (!routeRes.ok) throw new Error(routeData.error || 'Erro ao criar rota de saque.');

      await loadData(true);
      onSuccessToast?.('Rota de saque USD criada com sucesso!');
    } catch (err: any) {
      setError(err?.message || 'Erro ao configurar saque USD.');
    } finally {
      setBusy(false);
    }
  };

  const handleSimulateTransfer = async (
    paymentRouteId: string,
    amount: string,
    direction: 'onramp' | 'offramp',
    label: string,
    memo?: string
  ) => {
    if (!paymentRouteId) return;
    setSimBusy(`${direction}-${amount}`);
    setError('');
    try {
      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'simulate-va-transfer',
          paymentRouteId,
          amount,
          direction,
          ...(memo ? { memo } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.message || 'Erro ao simular transferência.');
      await loadData(true);
      onSuccessToast?.(`${label} enviado para processamento na sandbox!`);
    } catch (err: any) {
      setError(err?.message || 'Falha ao simular transferência.');
    } finally {
      setSimBusy(null);
    }
  };

  const renderTransfersSection = () => (
    <div
      style={{
        background: 'rgba(255,255,255,0.03)',
        border: '1px solid rgba(255,255,255,0.09)',
        borderRadius: 16,
        padding: 14,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: '#FAFAFA' }}>
          Transferências Conta Global USD
        </span>
        <button
          type="button"
          onClick={() => loadData(true)}
          disabled={refreshing}
          style={{
            background: 'rgba(255,255,255,0.06)',
            border: 'none',
            borderRadius: 8,
            padding: '5px 8px',
            color: '#E4E4E7',
            cursor: refreshing ? 'wait' : 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 11,
            fontWeight: 600,
          }}
        >
          <RefreshCw size={12} className={refreshing ? 'spin' : ''} /> Atualizar
        </button>
      </div>

      {transfers.length === 0 ? (
        <div style={{ fontSize: 12, color: '#71717A', textAlign: 'center', padding: '12px 8px' }}>
          Nenhuma transferência ACH / Wire registrada ainda.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {transfers.map((tx) => {
            const badge = getTransferStatusBadge(tx.status);
            const isOut = tx.direction === 'offramp';
            return (
              <div
                key={tx.id}
                style={{
                  background: '#0B0B0F',
                  border: '1px solid rgba(255,255,255,0.07)',
                  borderRadius: 12,
                  padding: '10px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    {isOut ? (
                      <ArrowUpRight size={15} color="#FCA5A5" style={{ flexShrink: 0 }} />
                    ) : (
                      <ArrowDownLeft size={15} color="#34D399" style={{ flexShrink: 0 }} />
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 600, color: '#FAFAFA', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {tx.memo || (isOut ? 'Saque USD (Offramp)' : 'Depósito USD (Onramp)')}
                      </div>
                      <div style={{ fontSize: 10.5, color: '#71717A', marginTop: 1 }}>
                        {(tx.rail || 'ach').toUpperCase()}
                        {tx.updatedAt ? ` · ${new Date(tx.updatedAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : ''}
                      </div>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#FAFAFA', fontVariantNumeric: 'tabular-nums' }}>
                      {isOut ? '-' : '+'}${Number(tx.amount || 0).toFixed(2)} {tx.currency || 'USD'}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 10.5,
                      fontWeight: 600,
                      padding: '2px 8px',
                      borderRadius: 999,
                      color: badge.color,
                      background: badge.bg,
                      border: `1px solid ${badge.border}`,
                    }}
                  >
                    {badge.icon} {badge.label}
                  </span>
                  {tx.refundReason && (
                    <span style={{ fontSize: 10.5, color: '#FCA5A5' }}>
                      Motivo: {tx.refundReason}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const renderLongDisclosures = () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <RainLongDisclosure />
      <div
        style={{
          fontSize: 11.5,
          lineHeight: 1.45,
          color: '#71717A',
          padding: '0 4px',
        }}
      >
        {RAIN_STABLECOIN_DISTINCTION}
      </div>
    </div>
  );

  if (loading) {
    return (
      <div style={{ padding: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, color: '#A1A1AA', fontSize: 13 }}>
        <Loader2 size={16} className="animate-spin" /> Carregando dados bancários USD...
      </div>
    );
  }

  if (mode === 'deposit') {
    const bankDetails = virtualAccount?.depositAddresses?.[0] || null;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {!virtualAccount ? (
          <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.09)', borderRadius: 16, padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Building2 size={20} color="#FF6B2B" />
              <div>
                <div style={{ fontSize: 14.5, fontWeight: 700, color: '#FAFAFA' }}>Conta Virtual USD (ACH / Wire)</div>
                <div style={{ fontSize: 12, color: '#A1A1AA' }}>Receba dólares de bancos americanos direto na sua conta.</div>
              </div>
            </div>

            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 12.5, color: '#D4D4D8', cursor: 'pointer', lineHeight: 1.45 }}>
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => {
                  if (e.target.checked && !termsScrolledToEnd) {
                    openTermsModal();
                    return;
                  }
                  setTermsAccepted(e.target.checked);
                  if (e.target.checked) setError('');
                }}
                style={{ marginTop: 3, accentColor: '#FF6B2B' }}
              />
              <span>
                Li e aceito os{' '}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    openTermsModal();
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    cursor: 'pointer',
                    color: '#FF854F',
                    fontWeight: 700,
                    fontSize: 'inherit',
                    fontFamily: 'inherit',
                    textDecoration: 'underline',
                    textUnderlineOffset: 3,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  Termos de Uso de Virtual Accounts
                  <FileText size={12} />
                </button>{' '}
                (serviços bancários fornecidos por SSB, Member FDIC).
                {termsScrolledToEnd && termsAccepted && (
                  <CheckCircle2
                    size={13}
                    color="#34D399"
                    style={{ display: 'inline', verticalAlign: 'middle', marginLeft: 5 }}
                  />
                )}
              </span>
            </label>

            {error && <div style={{ fontSize: 12.5, color: '#F87171' }}>{error}</div>}

            <button
              type="button"
              onClick={handleCreateVa}
              disabled={busy}
              style={{
                width: '100%',
                height: 44,
                borderRadius: 12,
                border: 'none',
                background: 'linear-gradient(135deg, #FF6B2B 0%, #FF8447 100%)',
                color: '#FFF',
                fontSize: 14,
                fontWeight: 700,
                cursor: busy ? 'not-allowed' : 'pointer',
              }}
            >
              {busy ? 'Ativando...' : 'Ativar Conta Virtual USD'}
            </button>
          </div>
        ) : (
          <>
            <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.09)', borderRadius: 16, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: '#FAFAFA' }}>Dados Bancários USD (ACH / Wire)</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#34D399', background: 'rgba(16,185,129,0.14)', padding: '3px 8px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <ShieldCheck size={12} /> Ativa
                </span>
              </div>

              {[
                { k: 'beneficiary', label: 'Beneficiário', val: bankDetails?.beneficiaryName || '—' },
                { k: 'bank', label: 'Banco', val: bankDetails?.beneficiaryBankName || '—' },
                { k: 'routing', label: 'Routing Number (ACH / Wire)', val: bankDetails?.routingNumber || '—' },
                { k: 'account', label: 'Account Number', val: bankDetails?.accountNumber || '—' },
              ].map((item) => (
                <div key={item.k} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#0B0B0F', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 10, padding: '10px 12px' }}>
                  <div>
                    <div style={{ fontSize: 11, color: '#71717A' }}>{item.label}</div>
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: '#FAFAFA', fontFamily: 'JetBrains Mono, monospace' }}>{item.val}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyField(item.k, item.val)}
                    style={{ background: 'rgba(255,255,255,0.06)', border: 'none', borderRadius: 8, padding: '6px 8px', color: '#E4E4E7', cursor: 'pointer' }}
                  >
                    {copiedKey === item.k ? <Check size={14} color="#34D399" /> : <Copy size={14} />}
                  </button>
                </div>
              ))}

              <div style={{ fontSize: 11.5, color: '#A1A1AA', lineHeight: 1.45 }}>
                Aceita apenas transferências domésticas nos EUA (ACH ou FedWire). Mínimo prático: US$ 2,00.
              </div>
            </div>

            {isSandbox && virtualAccount?.id && (
              <div
                style={{
                  background: 'rgba(255,107,43,0.06)',
                  border: '1px solid rgba(255,107,43,0.28)',
                  borderRadius: 14,
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 11.5, fontWeight: 700, color: '#FF9E75', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <FlaskConical size={13} /> Testes em Sandbox (Simulação)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <button
                    type="button"
                    disabled={simBusy !== null}
                    onClick={() => handleSimulateTransfer(virtualAccount.id, '100', 'onramp', 'Depósito ACH $100', 'Simulação ACH $100')}
                    style={{
                      padding: '10px 8px',
                      borderRadius: 10,
                      border: 'none',
                      background: '#FF6B2B',
                      color: '#FFF',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: simBusy ? 'wait' : 'pointer',
                    }}
                  >
                    {simBusy === 'onramp-100' ? 'Simulando...' : 'Simular Depósito ACH ($100)'}
                  </button>
                  <button
                    type="button"
                    disabled={simBusy !== null}
                    onClick={() => handleSimulateTransfer(virtualAccount.id, '0.50', 'onramp', 'Micro-depósito $0.50', 'Micro-depósito $0.50')}
                    style={{
                      padding: '10px 8px',
                      borderRadius: 10,
                      border: '1px solid rgba(96,165,250,0.4)',
                      background: 'rgba(59,130,246,0.14)',
                      color: '#93C5FD',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: simBusy ? 'wait' : 'pointer',
                    }}
                  >
                    {simBusy === 'onramp-0.50' ? 'Simulando...' : 'Simular Micro-depósito ($0.50)'}
                  </button>
                </div>
              </div>
            )}

            {error && <div style={{ fontSize: 12.5, color: '#F87171' }}>{error}</div>}
          </>
        )}

        {renderTransfersSection()}
        {renderLongDisclosures()}
        {renderTermsModal()}
      </div>
    );
  }

  // Withdraw (Offramp) mode
  const activeRoute = offrampRoutes[0] || null;
  const activeDepositAddr = activeRoute?.depositAddresses?.[0]?.address || activeRoute?.depositAddress?.address || '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {activeRoute && activeDepositAddr ? (
        <>
          <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.09)', borderRadius: 16, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#FAFAFA', display: 'flex', alignItems: 'center', gap: 8 }}>
              <ArrowUpRight size={16} color="#FF6B2B" /> Saque USD (USDC Base → Banco EUA)
            </div>
            <div style={{ fontSize: 12, color: '#A1A1AA' }}>
              Envie <strong>USDC na rede Base</strong> para o endereço abaixo. O valor será liquidado em USD na sua conta bancária cadastrada:
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#0B0B0F', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 10, padding: '10px 12px', gap: 8 }}>
              <span style={{ fontSize: 12, color: '#FAFAFA', fontFamily: 'JetBrains Mono, monospace', wordBreak: 'break-all' }}>{activeDepositAddr}</span>
              <button
                type="button"
                onClick={() => copyField('offramp', activeDepositAddr)}
                style={{ background: 'rgba(255,255,255,0.06)', border: 'none', borderRadius: 8, padding: '6px 8px', color: '#E4E4E7', cursor: 'pointer', flexShrink: 0 }}
              >
                {copiedKey === 'offramp' ? <Check size={14} color="#34D399" /> : <Copy size={14} />}
              </button>
            </div>
          </div>

          {isSandbox && activeRoute?.id && (
            <div
              style={{
                background: 'rgba(255,107,43,0.06)',
                border: '1px solid rgba(255,107,43,0.28)',
                borderRadius: 14,
                padding: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 11.5, fontWeight: 700, color: '#FF9E75', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <FlaskConical size={13} /> Teste em Sandbox (Simulação)
              </div>
              <button
                type="button"
                disabled={simBusy !== null}
                onClick={() => handleSimulateTransfer(activeRoute.id, '50', 'offramp', 'Saque USD $50', 'Simulação Saque USD $50')}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: 'none',
                  background: '#FF6B2B',
                  color: '#FFF',
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: simBusy ? 'wait' : 'pointer',
                }}
              >
                {simBusy === 'offramp-50' ? 'Simulando Saque...' : 'Simular Saque USD ($50)'}
              </button>
            </div>
          )}

          {error && <div style={{ fontSize: 12.5, color: '#F87171' }}>{error}</div>}
        </>
      ) : (
        <form onSubmit={handleCreateOfframp} style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.09)', borderRadius: 16, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#FAFAFA' }}>Cadastrar Conta Bancária EUA (ACH / Wire)</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <input placeholder="Nome" value={firstName} onChange={(e) => setFirstName(e.target.value)} required style={{ padding: '10px', borderRadius: 10, background: '#0B0B0F', border: '1px solid rgba(255,255,255,0.1)', color: '#FFF', fontSize: 13 }} />
            <input placeholder="Sobrenome" value={lastName} onChange={(e) => setLastName(e.target.value)} required style={{ padding: '10px', borderRadius: 10, background: '#0B0B0F', border: '1px solid rgba(255,255,255,0.1)', color: '#FFF', fontSize: 13 }} />
          </div>
          <input placeholder="Apelido da conta" value={nickname} onChange={(e) => setNickname(e.target.value)} required style={{ padding: '10px', borderRadius: 10, background: '#0B0B0F', border: '1px solid rgba(255,255,255,0.1)', color: '#FFF', fontSize: 13 }} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <select value={rail} onChange={(e) => setRail(e.target.value as 'ach' | 'wire')} style={{ padding: '10px', borderRadius: 10, background: '#0B0B0F', border: '1px solid rgba(255,255,255,0.1)', color: '#FFF', fontSize: 13 }}>
              <option value="ach">ACH</option>
              <option value="wire">FedWire</option>
            </select>
            <select value={bankAccountType} onChange={(e) => setBankAccountType(e.target.value as 'checking' | 'savings')} style={{ padding: '10px', borderRadius: 10, background: '#0B0B0F', border: '1px solid rgba(255,255,255,0.1)', color: '#FFF', fontSize: 13 }}>
              <option value="checking">Checking</option>
              <option value="savings">Savings</option>
            </select>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <input placeholder="Routing Number (9 dígitos)" value={routingNumber} onChange={(e) => setRoutingNumber(e.target.value)} required style={{ padding: '10px', borderRadius: 10, background: '#0B0B0F', border: '1px solid rgba(255,255,255,0.1)', color: '#FFF', fontSize: 13 }} />
            <input placeholder="Account Number" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} required style={{ padding: '10px', borderRadius: 10, background: '#0B0B0F', border: '1px solid rgba(255,255,255,0.1)', color: '#FFF', fontSize: 13 }} />
          </div>
          <input placeholder="Endereço (EUA)" value={addressLine1} onChange={(e) => setAddressLine1(e.target.value)} required style={{ padding: '10px', borderRadius: 10, background: '#0B0B0F', border: '1px solid rgba(255,255,255,0.1)', color: '#FFF', fontSize: 13 }} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 70px 90px', gap: 8 }}>
            <input placeholder="Cidade" value={city} onChange={(e) => setCity(e.target.value)} required style={{ padding: '10px', borderRadius: 10, background: '#0B0B0F', border: '1px solid rgba(255,255,255,0.1)', color: '#FFF', fontSize: 13 }} />
            <input placeholder="UF (NY)" value={region} onChange={(e) => setRegion(e.target.value)} required style={{ padding: '10px', borderRadius: 10, background: '#0B0B0F', border: '1px solid rgba(255,255,255,0.1)', color: '#FFF', fontSize: 13 }} />
            <input placeholder="CEP" value={postalCode} onChange={(e) => setPostalCode(e.target.value)} required style={{ padding: '10px', borderRadius: 10, background: '#0B0B0F', border: '1px solid rgba(255,255,255,0.1)', color: '#FFF', fontSize: 13 }} />
          </div>
          {error && <div style={{ fontSize: 12.5, color: '#F87171' }}>{error}</div>}
          <button type="submit" disabled={busy} style={{ width: '100%', height: 44, borderRadius: 12, border: 'none', background: 'linear-gradient(135deg, #FF6B2B 0%, #FF8447 100%)', color: '#FFF', fontSize: 14, fontWeight: 700, cursor: busy ? 'not-allowed' : 'pointer' }}>
            {busy ? 'Salvando...' : 'Criar Rota de Saque USD'}
          </button>
        </form>
      )}

      {paymentAccounts.length > 0 && !activeRoute && (
        <div style={{ fontSize: 12, color: '#A1A1AA' }}>
          {paymentAccounts.length} conta(s) bancária(s) cadastrada(s).
        </div>
      )}

      {renderTransfersSection()}
      {renderLongDisclosures()}
      {renderTermsModal()}
    </div>
  );
};
