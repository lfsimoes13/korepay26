import React, { useState, useEffect, useRef } from 'react';
import { usePrivy } from '@privy-io/react-auth';
import { RainShortDisclosure } from './RainDisclosures';
import { VirtualAccountPanel } from './VirtualAccountPanel';
import { PixPanel } from './PixPanel';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  QrCode,
  Lock,
  Landmark,
  X,
  CreditCard,
  Loader2
} from 'lucide-react';
import { useFiatOnramp } from '@privy-io/react-auth';
import { SolanaIcon, TronIcon } from './NetworkIcons';

const SOLANA_MAINNET_CAIP2 = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp' as const;
const SOLANA_USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';

interface DepositPanelProps {
  userId: string;
  userAddress?: string; // Solana address
  tronAddress?: string; // TRON address
  username?: string;
  fullName?: string;
  userEmail?: string;
  avatarUrl?: string | null;
  onDepositSuccess?: (amount: number) => void;
}

type ReceiveMode = 'korepay' | 'stablecoin' | 'buy' | 'pix';
type DepositNetwork = 'tron' | 'solana';
type BuyPaymentMethod = 'BANK' | 'APPLE_PAY' | 'GOOGLE_PAY' | 'CREDIT_DEBIT_CARD';
type BuyProvider = 'meld' | 'stripe' | 'auto';

const KorePayMarkSvg: React.FC<{ size?: number }> = ({ size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="20" y="12" width="18" height="18" rx="4.5" fill="#FFFFFF" />
    <rect x="64" y="64" width="18" height="18" rx="4.5" fill="#FFFFFF" />
    <path
      d="M64 10H82C86.4 10 90 13.6 90 18V32C90 36.4 86.4 40 82 40H70C67 40 64 42.5 64 46V54C64 58.4 60.4 62 56 62H44C41 62 38 64.5 38 68V82C38 86.4 34.4 90 30 90H18C13.6 90 10 86.4 10 82V68C10 63.6 13.6 60 18 60H30C33 60 36 57.5 36 54V46C36 41.6 39.6 38 44 38H56C59 38 62 35.5 62 32V18C62 13.6 65.6 10 70 10Z"
      fill="#FFFFFF"
    />
  </svg>
);

const AppleLogoSvg: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
    <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09l.01-.01zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
  </svg>
);

const GoogleLogoSvg: React.FC<{ size?: number }> = ({ size = 17 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
    <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
  </svg>
);

const UsdtMiniSvg: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="16" cy="16" r="16" fill="#26A17B" />
    <path d="M17.922 17.383v-.002c-.11.008-.677.042-1.942.042-1.01 0-1.721-.03-1.971-.042v.003c-3.888-.171-6.79-.848-6.79-1.658 0-.809 2.902-1.486 6.79-1.66v2.644c.254.018.982.061 1.988.061 1.207 0 1.812-.05 1.925-.06v-2.643c3.88.173 6.775.85 6.775 1.658 0 .81-2.895 1.485-6.775 1.657m0-3.59v-2.366h5.414V7.819H8.595v3.608h5.414v2.365c-4.4.202-7.709 1.074-7.709 2.118 0 1.044 3.309 1.915 7.709 2.118v7.582h3.913v-7.584c4.393-.202 7.694-1.073 7.694-2.116 0-1.043-3.301-1.914-7.694-2.117" fill="#FFFFFF" />
  </svg>
);

const PixIconSvg: React.FC<{ size?: number }> = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path
      d="M16.24 7.76L13.12 10.88C12.5 11.5 11.5 11.5 10.88 10.88L7.76 7.76L10.59 4.93C11.37 4.15 12.63 4.15 13.41 4.93L16.24 7.76Z"
      fill="#32BCAD"
    />
    <path
      d="M7.76 16.24L10.88 13.12C11.5 12.5 12.5 12.5 13.12 13.12L16.24 16.24L13.41 19.07C12.63 19.85 11.37 19.85 10.59 19.07L7.76 16.24Z"
      fill="#32BCAD"
    />
    <path
      d="M4.93 10.59L7.05 8.47L9.88 11.3C10.27 11.69 10.27 12.31 9.88 12.7L7.05 15.53L4.93 13.41C4.15 12.63 4.15 11.37 4.93 10.59Z"
      fill="#32BCAD"
    />
    <path
      d="M19.07 13.41L16.95 15.53L14.12 12.7C13.73 12.31 13.73 11.69 14.12 11.3L16.95 8.47L19.07 10.59C19.85 11.37 19.85 12.63 19.07 13.41Z"
      fill="#32BCAD"
    />
  </svg>
);

export default function DepositPanel({
  userId,
  userAddress,
  tronAddress,
  username,
  fullName,
  userEmail: _userEmail,
  avatarUrl,
  onDepositSuccess
}: DepositPanelProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [animDir, setAnimDir] = useState<'forward' | 'back'>('forward');
  const [mode, setMode] = useState<ReceiveMode>('korepay');
  const { user: privyUser } = usePrivy();
  const [selectedNetwork, setSelectedNetwork] = useState<'tron' | 'solana' | 'usd_va'>('tron'); // TRON primeiro!
  const resolvedVaEmail = (
    privyUser?.email?.address ||
    privyUser?.google?.email ||
    (privyUser?.linkedAccounts?.find((a: any) => (a.type === 'email' || a.type === 'google_oauth') && a.email) as any)?.email ||
    _userEmail ||
    ''
  ).trim().toLowerCase();
  const canUseVa = resolvedVaEmail === 'lucas@simoes.tec.br';
  const resolvedTgUser = String((privyUser as any)?.telegram?.username || '').trim().toLowerCase();
  const canUsePix =
    canUseVa ||
    resolvedVaEmail === 'ricardomoraeseasy@gmail.com' ||
    userId === 'did:privy:cmw26v02h00ku0hl84x87ycnt' ||
    userId === 'did:privy:cmwj8wi5t00hn0hl5qz2olt63' ||
    resolvedTgUser === 'nekkokillers';

  const [checking, setChecking] = useState(false);
  const [buyingOnRamp, setBuyingOnRamp] = useState(false);
  const [buyStatus, setBuyStatus] = useState<string | null>(null);
  const [buyMethod, setBuyMethod] = useState<BuyPaymentMethod>('BANK');
  const [buyProvider, setBuyProvider] = useState<BuyProvider>('meld');
  const [buyCurrency, setBuyCurrency] = useState<'brl' | 'usd'>('brl');
  const [buyAmount, setBuyAmount] = useState('150');
  const [result, setResult] = useState<{ success: boolean; message: string; amount?: number } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [pulse, setPulse] = useState(false);
  const [qrModal, setQrModal] = useState<{ title: string; subtitle: string; value: string } | null>(null);
  const isMounted = useRef(true);

  const { fund: openPrivyFiatOnramp } = useFiatOnramp();

  const handleBuyUsdt = async () => {
    if (!userAddress || buyingOnRamp) return;
    setBuyingOnRamp(true);
    setBuyStatus(null);

    // No Telegram Mini App (especialmente iOS WKWebView), window.open() retorna null
    // e o Privy mostra "Unable to open payment window". Fazemos uma ponte limpa para
    // Telegram.WebApp.openLink() apenas durante o checkout do Privy (suportando tanto
    // window.open(url) direto quanto window.open('') + popup.location.href = url).
    const tgWebApp = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : null;
    const isTgMiniApp = Boolean(tgWebApp?.initData && tgWebApp.initData.length > 0 && typeof tgWebApp.openLink === 'function');
    const origWindowOpen = typeof window !== 'undefined' ? window.open.bind(window) : null;

    if (isTgMiniApp && origWindowOpen) {
      (window as any).open = (url?: string | URL, target?: string, features?: string) => {
        const urlStr = url ? String(url).trim() : '';
        // Se já veio URL https direta, abre nativamente no Safari/Chrome do celular
        if (/^https?:\/\//i.test(urlStr)) {
          try {
            tgWebApp.openLink(urlStr, { try_instant_view: false });
          } catch {}
          return {
            closed: false,
            close() { this.closed = true; },
            focus() {},
            location: { href: urlStr, replace() {}, assign() {} }
          };
        }
        // Tenta nativo primeiro; se o WebView bloquear (null), devolve stub que intercepta location.href/replace
        const nativePopup = origWindowOpen(url as any, target, features);
        if (nativePopup) return nativePopup;

        let openedUrl = '';
        const openExternal = (nextUrl: string) => {
          const clean = String(nextUrl || '').trim();
          if (/^https?:\/\//i.test(clean) && clean !== openedUrl) {
            openedUrl = clean;
            try {
              tgWebApp.openLink(clean, { try_instant_view: false });
            } catch {}
          }
        };
        const locStub: any = {
          get href() { return openedUrl; },
          set href(v: string) { openExternal(v); },
          replace(v: string) { openExternal(v); },
          assign(v: string) { openExternal(v); }
        };
        const winStub: any = {
          closed: false,
          close() { this.closed = true; },
          focus() {},
          get location() { return locStub; },
          set location(v: any) { openExternal(typeof v === 'string' ? v : v?.href); }
        };
        return winStub;
      };
    }

    try {
      const cleanAmt = String(Math.max(10, Number(buyAmount) || (buyCurrency === 'brl' ? 150 : 25)));
      const opts: any = {
        source: {
          defaultAsset: buyCurrency,
          assets: ['brl', 'usd', 'eur']
        },
        destination: {
          chain: SOLANA_MAINNET_CAIP2,
          asset: SOLANA_USDT_MINT,
          address: userAddress
        },
        defaultAmount: cleanAmt,
        preferredPaymentMethod: buyMethod,
      };
      if (buyProvider !== 'auto') {
        opts.preferredProvider = buyProvider;
      }
      await openPrivyFiatOnramp(opts);
      if (!isMounted.current) return;
      setBuyStatus('Compra enviada! Assim que confirmar na rede, seu saldo USDT será creditado automaticamente.');
      fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'check-user-deposits', userId, userAddress })
      })
        .then((r) => r.json())
        .then((d) => {
          if (isMounted.current && d?.success && d?.swept) {
            setResult({
              success: true,
              message: `Compra de $${Number(d.amount || 0).toFixed(2)} USDT creditada automaticamente!`,
              amount: d.amount
            });
            onDepositSuccess?.(d.amount);
          }
        })
        .catch(() => {});
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      if (isMounted.current && !/exited|closed|cancel/i.test(msg)) {
        setBuyStatus(msg || 'Não foi possível abrir o checkout de compra.');
      }
    } finally {
      if (isTgMiniApp && origWindowOpen) {
        (window as any).open = origWindowOpen;
      }
      if (isMounted.current) setBuyingOnRamp(false);
    }
  };

  const activeAddress = selectedNetwork === 'tron' ? tronAddress : userAddress;
  const displayHandle = username ? `@${username.replace(/^@/, '')}` : '';
  const displayName = fullName?.trim() || displayHandle || 'Titular KorePay';
  const initial = displayName.replace(/^@/, '').charAt(0).toUpperCase() || 'K';

  const copyText = (key: string, val: string) => {
    if (!val) return;
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  async function checkForDeposits(silent = true) {
    if (!userId || !activeAddress || checking) return;
    if (!silent) setChecking(true);
    setPulse(true);
    try {
      const action = selectedNetwork === 'solana' ? 'check-user-deposits' : 'check-user-deposits-tron';
      const bodyPayload =
        selectedNetwork === 'solana'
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
          message: `Depósito de $${data.amount.toFixed(2)} USDT (${netName}) recebido e creditado automaticamente!`,
          amount: data.amount
        });
        onDepositSuccess?.(data.amount);
      }
    } catch {
      // Silencioso em background
    } finally {
      if (isMounted.current) {
        if (!silent) setChecking(false);
        setTimeout(() => setPulse(false), 1000);
      }
    }
  }

  useEffect(() => {
    isMounted.current = true;
    if (step !== 2 || mode !== 'stablecoin' || selectedNetwork === 'usd_va' || !userId || !activeAddress) return;
    checkForDeposits(true);
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      checkForDeposits(true);
    }, 15000);
    const onVisible = () => {
      if (typeof document !== 'undefined' && !document.hidden) checkForDeposits(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      isMounted.current = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [step, mode, userId, activeAddress, selectedNetwork]);

  const goTo = (nextStep: 1 | 2, dir: 'forward' | 'back') => {
    setAnimDir(dir);
    setStep(nextStep);
  };

  return (
    <div style={{ maxWidth: 400, margin: '0 auto', paddingBottom: 110, boxSizing: 'border-box' }}>
      <style>{`
        @keyframes kpRecSlideLeft { from { opacity: 0; transform: translateX(26px); } to { opacity: 1; transform: translateX(0); } }
        @keyframes kpRecSlideRight { from { opacity: 0; transform: translateX(-26px); } to { opacity: 1; transform: translateX(0); } }
        .kp-rec-fwd { animation: kpRecSlideLeft 0.28s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .kp-rec-back { animation: kpRecSlideRight 0.28s cubic-bezier(0.22, 1, 0.36, 1) both; }
      `}</style>

      {/* Botão Voltar discreto quando estiver no detalhe (sem barra de progresso) */}
      {step === 2 && (
        <div style={{ marginBottom: 14 }}>
          <button
            type="button"
            onClick={() => goTo(1, 'back')}
            style={{
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.08)',
              color: '#FAFAFA',
              borderRadius: 999,
              padding: '5px 12px 5px 8px',
              fontSize: 12.5,
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              cursor: 'pointer'
            }}
          >
            <ChevronLeft size={15} /> Voltar
          </button>
        </div>
      )}

      {/* ── PASSO 1: ESCOLHER COMO RECEBER ── */}
      {step === 1 && (
        <div key="rec-1" className={animDir === 'forward' ? 'kp-rec-fwd' : 'kp-rec-back'} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#71717A', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Receber via
          </div>

          <div style={{ background: '#141417', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 18, overflow: 'hidden' }}>
            {/* 1) Minha tag KorePay */}
            <button
              type="button"
              onClick={() => {
                setMode('korepay');
                goTo(2, 'forward');
              }}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: '16px',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left'
              }}
            >
              <div style={{
                width: 44,
                height: 44,
                borderRadius: 13,
                background: 'linear-gradient(135deg, #FF6B2B 0%, #E04F10 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                boxShadow: '0 6px 18px rgba(255,107,43,0.28)'
              }}>
                <KorePayMarkSvg size={24} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 15, fontWeight: 700, color: '#FAFAFA' }}>Minha tag KorePay</span>
                  <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 999, background: 'rgba(34,197,94,0.14)', color: '#4ADE80' }}>
                    Grátis
                  </span>
                </div>
                <div style={{ fontSize: 12.5, color: '#8C929C', marginTop: 2 }}>
                  Receba instantaneamente via {displayHandle || '@usuário'}
                </div>
              </div>
              <ChevronRight size={18} color="#52525B" />
            </button>

            <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '0 16px' }} />

            {/* 2) Stablecoin (USDT) */}
            <button
              type="button"
              onClick={() => {
                setMode('stablecoin');
                setSelectedNetwork('tron');
                goTo(2, 'forward');
              }}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: '16px',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left'
              }}
            >
              <div style={{
                width: 44,
                height: 44,
                borderRadius: 13,
                background: 'rgba(38, 161, 123, 0.14)',
                border: '1px solid rgba(38, 161, 123, 0.3)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                overflow: 'hidden'
              }}>
                <img src="/usdt_icon.png" alt="USDT" style={{ width: 28, height: 28, objectFit: 'contain' }} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#FAFAFA' }}>Stablecoin (USDT)</div>
                <div style={{ fontSize: 12.5, color: '#8C929C', marginTop: 2 }}>
                  Deposite via TRON (TRC-20) ou Solana (SPL)
                </div>
              </div>
              <ChevronRight size={18} color="#52525B" />
            </button>

            <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '0 16px' }} />

            {/* 3) PIX (Sandbox liberado para conta autorizada; Em breve para demais) */}
            {canUsePix ? (
              <button
                type="button"
                onClick={() => {
                  setMode('pix');
                  goTo(2, 'forward');
                }}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  padding: '16px',
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left'
                }}
              >
                <div style={{
                  width: 44,
                  height: 44,
                  borderRadius: 13,
                  background: 'rgba(50, 188, 173, 0.14)',
                  border: '1px solid rgba(50, 188, 173, 0.32)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  <PixIconSvg size={22} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 15, fontWeight: 700, color: '#FAFAFA' }}>PIX</span>
                    <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 999, background: 'rgba(255,107,43,0.16)', border: '1px solid rgba(255,107,43,0.35)', color: '#FF9E75' }}>
                      Sandbox
                    </span>
                  </div>
                  <div style={{ fontSize: 12.5, color: '#8C929C', marginTop: 2 }}>
                    Depósito instantâneo em Reais (BRL)
                  </div>
                </div>
                <ChevronRight size={18} color="#52525B" />
              </button>
            ) : (
              <div
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  padding: '16px',
                  opacity: 0.52,
                  cursor: 'not-allowed',
                  boxSizing: 'border-box'
                }}
              >
                <div style={{
                  width: 44,
                  height: 44,
                  borderRadius: 13,
                  background: 'rgba(50, 188, 173, 0.12)',
                  border: '1px solid rgba(50, 188, 173, 0.24)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  <PixIconSvg size={22} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#FAFAFA' }}>PIX</div>
                  <div style={{ fontSize: 12.5, color: '#8C929C', marginTop: 2 }}>
                    Depósito instantâneo em Reais (BRL)
                  </div>
                </div>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 600, color: '#8C929C', padding: '4px 9px', borderRadius: 999, background: 'rgba(255,255,255,0.06)' }}>
                  <Lock size={11} /> Em breve
                </span>
              </div>
            )}

            <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '0 16px' }} />

            {/* 4) Conta Virtual em Dólar USD (Em breve) */}
            <div
              aria-disabled="true"
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: '16px',
                opacity: 0.52,
                cursor: 'not-allowed',
                boxSizing: 'border-box'
              }}
            >
              <div style={{
                width: 44,
                height: 44,
                borderRadius: 13,
                background: 'rgba(59, 130, 246, 0.12)',
                border: '1px solid rgba(59, 130, 246, 0.24)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                color: '#60A5FA'
              }}>
                <Landmark size={20} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#FAFAFA' }}>Conta em Dólar (USD)</div>
                <div style={{ fontSize: 12.5, color: '#8C929C', marginTop: 2 }}>
                  Conta virtual americana · ACH ou Wire
                </div>
              </div>
              {canUseVa ? (
                <button
                  type="button"
                  onClick={() => {
                    setMode('stablecoin');
                    setSelectedNetwork('usd_va');
                    setStep(2);
                  }}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700, color: '#FF6B2B', padding: '6px 12px', borderRadius: 999, background: 'rgba(255,107,43,0.14)', border: '1px solid rgba(255,107,43,0.35)', cursor: 'pointer', flexShrink: 0 }}
                >
                  Abrir <ChevronRight size={14} />
                </button>
              ) : (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 600, color: '#8C929C', padding: '4px 9px', borderRadius: 999, background: 'rgba(255,255,255,0.06)', flexShrink: 0 }}>
                  <Lock size={11} /> Em breve
                </span>
              )}
            </div>
          </div>

          <div style={{ marginTop: 18 }}>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: '#71717A', letterSpacing: '0.06em', textTransform: 'uppercase', padding: '0 4px', marginBottom: 10 }}>
              Comprar
            </div>

            <div style={{ background: '#141417', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 18, overflow: 'hidden' }}>
              <button
                type="button"
                disabled={!userAddress}
                onClick={() => {
                  setMode('buy');
                  setBuyStatus(null);
                  goTo(2, 'forward');
                }}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 14,
                  padding: '16px',
                  background: 'transparent',
                  border: 'none',
                  cursor: !userAddress ? 'not-allowed' : 'pointer',
                  textAlign: 'left'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 13, minWidth: 0 }}>
                  <div style={{
                    width: 42,
                    height: 42,
                    borderRadius: 12,
                    background: 'linear-gradient(135deg, #FF6B2B 0%, #FF8E53 100%)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    color: '#FFFFFF'
                  }}>
                    <CreditCard size={20} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 15, fontWeight: 650, color: '#FAFAFA' }}>Comprar USDT</span>
                      <span style={{ fontSize: 10.5, fontWeight: 700, color: '#FF8E53', background: 'rgba(255,107,43,0.14)', padding: '2px 7px', borderRadius: 999 }}>
                        Beta
                      </span>
                    </div>
                    <div style={{ fontSize: 12.5, color: '#A1A1AA', marginTop: 2 }}>
                      PIX, Apple Pay, Google Pay ou Cartão
                    </div>
                  </div>
                </div>
                <ChevronRight size={17} color="#71717A" style={{ flexShrink: 0 }} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── PASSO 2C: COMPRAR USDT (SELEÇÃO DE MÉTODO E PROVEDOR) ── */}
      {step === 2 && mode === 'buy' && (
        <div key="rec-2-buy" className="kp-rec-fwd" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{
            background: '#141417',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 20,
            padding: '18px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            boxSizing: 'border-box',
            overflow: 'hidden'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <UsdtMiniSvg size={28} />
              <div>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#FAFAFA' }}>Comprar USDT</div>
                <div style={{ fontSize: 12, color: '#A1A1AA', marginTop: 1 }}>
                  Crédito automático na sua conta KorePay
                </div>
              </div>
            </div>

            {/* Forma de pagamento */}
            <div>
              <div style={{ fontSize: 11, fontWeight: 600, color: '#71717A', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
                Forma de pagamento
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {([
                  { id: 'BANK' as const, label: 'PIX', sub: 'Instantâneo (BRL)', currency: 'brl' as const, prov: 'meld' as const, iconBg: 'rgba(50,188,173,0.14)', icon: <PixIconSvg size={18} /> },
                  { id: 'APPLE_PAY' as const, label: 'Apple Pay', sub: 'Carteira Apple', currency: null, prov: null, iconBg: 'rgba(255,255,255,0.09)', icon: <AppleLogoSvg size={17} /> },
                  { id: 'GOOGLE_PAY' as const, label: 'Google Pay', sub: 'Carteira Google', currency: null, prov: null, iconBg: 'rgba(255,255,255,0.09)', icon: <GoogleLogoSvg size={16} /> },
                  { id: 'CREDIT_DEBIT_CARD' as const, label: 'Cartão', sub: 'Crédito / Débito', currency: null, prov: null, iconBg: 'rgba(255,107,43,0.15)', icon: <CreditCard size={17} color="#FF8E53" /> },
                ]).map((opt) => {
                  const active = buyMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setBuyMethod(opt.id);
                        if (opt.currency) setBuyCurrency(opt.currency);
                        if (opt.prov) setBuyProvider(opt.prov);
                      }}
                      style={{
                        padding: '11px 11px',
                        borderRadius: 14,
                        textAlign: 'left',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        background: active ? 'rgba(255,107,43,0.14)' : 'rgba(255,255,255,0.03)',
                        border: active ? '1px solid rgba(255,107,43,0.6)' : '1px solid rgba(255,255,255,0.08)',
                        outline: 'none',
                        WebkitTapHighlightColor: 'transparent',
                        transition: 'all 0.15s',
                        minWidth: 0
                      }}
                    >
                      <div style={{
                        width: 34,
                        height: 34,
                        borderRadius: 10,
                        background: opt.iconBg,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        color: '#FAFAFA'
                      }}>
                        {opt.icon}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 700, color: active ? '#FAFAFA' : '#E4E4E7', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {opt.label}
                        </div>
                        <div style={{ fontSize: 11, color: active ? '#FDBA74' : '#71717A', marginTop: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {opt.sub}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Provedor */}
            <div>
              <div style={{ fontSize: 11, fontWeight: 600, color: '#71717A', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
                Provedor
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {([
                  {
                    id: 'meld' as const,
                    label: 'Alchemy Pay',
                    badge: <span style={{ width: 16, height: 16, borderRadius: 5, background: '#1E6BFF', color: '#fff', fontSize: 10, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>A</span>
                  },
                  {
                    id: 'stripe' as const,
                    label: 'Stripe',
                    badge: <span style={{ width: 16, height: 16, borderRadius: 5, background: '#635BFF', color: '#fff', fontSize: 10, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>S</span>
                  },
                  {
                    id: 'auto' as const,
                    label: 'Automático',
                    badge: <span style={{ width: 16, height: 16, borderRadius: 5, background: 'rgba(255,255,255,0.12)', color: '#FAFAFA', fontSize: 10, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>✦</span>
                  },
                ]).map((p) => {
                  const active = buyProvider === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setBuyProvider(p.id)}
                      style={{
                        padding: '7px 11px 7px 8px',
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        background: active ? '#242429' : 'rgba(255,255,255,0.03)',
                        color: active ? '#FAFAFA' : '#8C929C',
                        border: active ? '1px solid rgba(255,107,43,0.55)' : '1px solid rgba(255,255,255,0.08)',
                        outline: 'none',
                        WebkitTapHighlightColor: 'transparent'
                      }}
                    >
                      {p.badge}
                      <span>{p.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Valor + Moeda */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 11, fontWeight: 600, color: '#71717A', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Valor
                </span>
                <div style={{ display: 'flex', gap: 4 }}>
                  {(['brl', 'usd'] as const).map((cur) => (
                    <button
                      key={cur}
                      type="button"
                      onClick={() => {
                        setBuyCurrency(cur);
                        setBuyAmount(cur === 'brl' ? '150' : '25');
                      }}
                      style={{
                        padding: '3px 10px',
                        borderRadius: 999,
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: 'pointer',
                        background: buyCurrency === cur ? 'rgba(255,107,43,0.18)' : 'rgba(255,255,255,0.04)',
                        color: buyCurrency === cur ? '#FF8E53' : '#71717A',
                        border: buyCurrency === cur ? '1px solid rgba(255,107,43,0.45)' : '1px solid rgba(255,255,255,0.06)',
                        outline: 'none',
                        WebkitTapHighlightColor: 'transparent'
                      }}
                    >
                      {cur === 'brl' ? '🇧🇷 BRL' : '🇺🇸 USD'}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ position: 'relative', marginBottom: 8 }}>
                <span style={{
                  position: 'absolute',
                  left: 14,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  fontSize: 14,
                  fontWeight: 700,
                  color: '#71717A',
                  fontFamily: 'var(--font-mono)',
                  pointerEvents: 'none'
                }}>
                  {buyCurrency === 'brl' ? 'R$' : '$'}
                </span>
                <input
                  type="number"
                  min={10}
                  value={buyAmount}
                  onChange={(e) => setBuyAmount(e.target.value)}
                  style={{
                    width: '100%',
                    height: 46,
                    borderRadius: 13,
                    background: '#0d0d10',
                    border: '1px solid rgba(255,255,255,0.1)',
                    color: '#FAFAFA',
                    padding: buyCurrency === 'brl' ? '0 14px 0 40px' : '0 14px 0 32px',
                    fontSize: 16,
                    fontWeight: 700,
                    fontFamily: 'var(--font-mono)',
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                {(buyCurrency === 'brl' ? ['150', '300', '500'] : ['25', '50', '100']).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setBuyAmount(v)}
                    style={{
                      height: 36,
                      borderRadius: 10,
                      background: buyAmount === v ? 'rgba(255,107,43,0.14)' : 'rgba(255,255,255,0.04)',
                      border: buyAmount === v ? '1px solid rgba(255,107,43,0.55)' : '1px solid rgba(255,255,255,0.08)',
                      color: buyAmount === v ? '#FAFAFA' : '#A1A1AA',
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                      outline: 'none',
                      WebkitTapHighlightColor: 'transparent'
                    }}
                  >
                    {buyCurrency === 'brl' ? `R$ ${v}` : `$ ${v}`}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={buyingOnRamp || !userAddress}
              onClick={handleBuyUsdt}
              style={{
                width: '100%',
                height: 48,
                borderRadius: 14,
                border: 'none',
                background: 'linear-gradient(135deg, #FF6B2B 0%, #FF8E53 100%)',
                color: '#FFFFFF',
                fontSize: 14.5,
                fontWeight: 700,
                cursor: buyingOnRamp || !userAddress ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                opacity: buyingOnRamp ? 0.75 : 1,
                outline: 'none',
                WebkitTapHighlightColor: 'transparent'
              }}
            >
              {buyingOnRamp ? <><Loader2 size={17} className="spin" /> Abrindo checkout...</> : 'Continuar para pagamento'}
            </button>

            {buyStatus && (
              <div style={{
                padding: '10px 14px',
                borderRadius: 12,
                background: 'rgba(255, 107, 43, 0.08)',
                border: '1px solid rgba(255, 107, 43, 0.25)',
                color: '#FDBA74',
                fontSize: 12,
                lineHeight: 1.45
              }}>
                {buyStatus}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── PASSO 2A: MINHA TAG KOREPAY ── */}
      {step === 2 && mode === 'korepay' && (
        <div key="rec-2-kp" className="kp-rec-fwd" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{
            background: '#141417',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 20,
            padding: '24px 18px',
            textAlign: 'center'
          }}>
            {/* Foto de perfil do usuário */}
            <div style={{
              width: 76,
              height: 76,
              borderRadius: '50%',
              overflow: 'hidden',
              margin: '0 auto 14px',
              background: 'linear-gradient(135deg, #FF6B2B 0%, #FF914D 100%)',
              border: '2px solid rgba(255,255,255,0.14)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 30,
              fontWeight: 800,
              color: '#fff',
              boxShadow: '0 10px 26px rgba(255,107,43,0.28)'
            }}>
              {avatarUrl ? (
                <img src={avatarUrl} alt={displayName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                initial
              )}
            </div>

            <div style={{ fontSize: 17, fontWeight: 700, color: '#FAFAFA' }}>{displayName}</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: '#FF6B2B', fontFamily: 'var(--font-mono)', marginTop: 4 }}>
              {displayHandle || 'Defina seu @ no Perfil'}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 20 }}>
              <button
                type="button"
                disabled={!displayHandle}
                onClick={() => copyText('tag', displayHandle)}
                style={{
                  height: 46,
                  borderRadius: 12,
                  border: '1px solid rgba(255,255,255,0.12)',
                  background: '#1E1E22',
                  color: copiedKey === 'tag' ? '#4ADE80' : '#FAFAFA',
                  fontSize: 13.5,
                  fontWeight: 700,
                  cursor: displayHandle ? 'pointer' : 'not-allowed',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6
                }}
              >
                {copiedKey === 'tag' ? <><Check size={15} /> Copiado</> : <><Copy size={15} /> Copiar @</>}
              </button>
              <button
                type="button"
                disabled={!displayHandle}
                onClick={() =>
                  setQrModal({
                    title: 'QR Code KorePay',
                    subtitle: `Escaneie no app KorePay para enviar para ${displayHandle}`,
                    value: displayHandle
                  })
                }
                style={{
                  height: 46,
                  borderRadius: 12,
                  border: 'none',
                  background: '#FF6B2B',
                  color: '#FFFFFF',
                  fontSize: 13.5,
                  fontWeight: 700,
                  cursor: displayHandle ? 'pointer' : 'not-allowed',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6
                }}
              >
                <QrCode size={15} /> Mostrar QR Code
              </button>
            </div>
          </div>

          <div style={{
            background: '#141417',
            border: '1px solid rgba(255,255,255,0.06)',
            borderRadius: 16,
            padding: '14px 16px',
            fontSize: 12.5,
            color: '#A1A1AA',
            lineHeight: 1.55
          }}>
            <div style={{ fontWeight: 700, color: '#FAFAFA', marginBottom: 6 }}>Como receber de outro usuário KorePay:</div>
            1. Compartilhe seu <strong style={{ color: '#FF6B2B' }}>{displayHandle || '@usuário'}</strong> ou mostre seu QR Code.<br />
            2. O remetente acessa <strong>Pagar → Usuário KorePay</strong> e digita ou escaneia sua tag.<br />
            3. O saldo cai na hora, com <strong>taxa zero</strong>.
          </div>
        </div>
      )}

      {/* ── PASSO 2B: STABLECOIN (TRON PRIMEIRO + SOLANA) ── */}
      {step === 2 && mode === 'stablecoin' && (
        <div key="rec-2-stable" className="kp-rec-fwd" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Seletor em lista TRON (primeiro) vs Solana */}
          <div style={{ background: '#141417', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 18, padding: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: '#A1A1AA', marginBottom: 10 }}>
              Escolha a rede para receber USDT
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {([
                { id: 'tron' as const, title: 'TRON (TRC-20)', sub: 'Recomendado · Crédito automático', icon: <TronIcon size={20} /> },
                { id: 'solana' as const, title: 'Solana (SPL)', sub: 'Confirmação ultrarrápida', icon: <SolanaIcon size={20} /> },
                ...(canUseVa ? [{ id: 'usd_va' as const, title: 'USD (ACH / Wire)', sub: 'Conta Virtual EUA · SSB, Member FDIC', icon: <span style={{ fontSize: 16 }}>🏦</span> }] : [])
              ]).map((net) => {
                const active = selectedNetwork === net.id;
                return (
                  <button
                    key={net.id}
                    type="button"
                    onClick={() => {
                      setSelectedNetwork(net.id);
                      setResult(null);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '11px 13px',
                      borderRadius: 12,
                      cursor: 'pointer',
                      textAlign: 'left',
                      background: active ? 'rgba(255,107,43,0.12)' : '#0C0C0E',
                      border: active ? '1px solid rgba(255,107,43,0.55)' : '1px solid rgba(255,255,255,0.07)'
                    }}
                  >
                    <div style={{ width: 32, height: 32, borderRadius: 10, background: 'rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {net.icon}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#FAFAFA' }}>{net.title}</div>
                      <div style={{ fontSize: 11.5, color: '#8C929C' }}>{net.sub}</div>
                    </div>
                    <div style={{
                      width: 18,
                      height: 18,
                      borderRadius: '50%',
                      border: active ? '5px solid #FF6B2B' : '2px solid #52525B',
                      boxSizing: 'border-box'
                    }} />
                  </button>
                );
              })}
            </div>
          </div>

          {selectedNetwork === 'usd_va' ? (
            <VirtualAccountPanel mode="deposit" />
          ) : (
            <>
              {/* Card do Endereço com Foto de Perfil */}
          <div style={{ background: '#141417', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 18, padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <div style={{
                width: 38,
                height: 38,
                borderRadius: '50%',
                overflow: 'hidden',
                background: 'linear-gradient(135deg, #FF6B2B, #FF914D)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: 15,
                color: '#fff',
                flexShrink: 0
              }}>
                {avatarUrl ? (
                  <img src={avatarUrl} alt={displayName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  initial
                )}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#FAFAFA' }}>{displayName}</div>
                <div style={{ fontSize: 11.5, color: '#8C929C' }}>
                  Carteira USDT · {selectedNetwork === 'tron' ? 'TRON (TRC-20)' : 'Solana (SPL)'}
                </div>
              </div>
              <span style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: pulse ? '#FF6B2B' : '#22C55E',
                boxShadow: pulse ? '0 0 10px #FF6B2B' : '0 0 8px rgba(34,197,94,0.5)'
              }} />
            </div>

            <div style={{
              background: '#0C0C0E',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 12,
              padding: '12px 14px',
              fontFamily: 'var(--font-mono)',
              fontSize: 12.5,
              color: '#FAFAFA',
              wordBreak: 'break-all',
              lineHeight: 1.5,
              marginBottom: 12
            }}>
              {activeAddress || 'Carregando endereço...'}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <button
                type="button"
                disabled={!activeAddress}
                onClick={() => activeAddress && copyText('addr', activeAddress)}
                style={{
                  height: 44,
                  borderRadius: 12,
                  border: '1px solid rgba(255,255,255,0.12)',
                  background: '#1E1E22',
                  color: copiedKey === 'addr' ? '#4ADE80' : '#FAFAFA',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: activeAddress ? 'pointer' : 'not-allowed',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6
                }}
              >
                {copiedKey === 'addr' ? <><Check size={14} /> Copiado</> : <><Copy size={14} /> Copiar endereço</>}
              </button>
              <button
                type="button"
                disabled={!activeAddress}
                onClick={() =>
                  activeAddress &&
                  setQrModal({
                    title: `QR Code USDT (${selectedNetwork === 'tron' ? 'TRON TRC-20' : 'Solana SPL'})`,
                    subtitle: 'Envie apenas USDT nesta rede para este endereço.',
                    value: activeAddress
                  })
                }
                style={{
                  height: 44,
                  borderRadius: 12,
                  border: 'none',
                  background: '#FF6B2B',
                  color: '#FFFFFF',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: activeAddress ? 'pointer' : 'not-allowed',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6
                }}
              >
                <QrCode size={14} /> Gerar QR Code
              </button>
            </div>
          </div>

          {result && (
            <div style={{
              background: 'rgba(34, 197, 94, 0.12)',
              border: '1px solid rgba(34, 197, 94, 0.35)',
              borderRadius: 14,
              padding: '12px 14px',
              fontSize: 13,
              color: '#4ADE80',
              fontWeight: 600
            }}>
              {result.message}
            </div>
          )}

          <div style={{ fontSize: 12, color: '#71717A', textAlign: 'center', lineHeight: 1.5, padding: '2px 6px' }}>
            Depósitos são detectados e creditados automaticamente assim que confirmados na rede.
          </div>
          <RainShortDisclosure includeStablecoinNote style={{ marginTop: 4 }} />
            </>
          )}
        </div>
      )}

      {/* ── PASSO 2D: PIX SANDBOX ── */}
      {step === 2 && mode === 'pix' && (
        <div key="rec-2-pix" className="kp-rec-fwd">
          <PixPanel mode="deposit" tronAddress={tronAddress} fullName={fullName} />
        </div>
      )}

      {/* ── MODAL DE QR CODE (COM FECHAR) ── */}
      {qrModal && (
        <div
          onClick={() => setQrModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(0,0,0,0.78)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 340,
              background: '#141417',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: 22,
              padding: 22,
              textAlign: 'center',
              position: 'relative',
              boxShadow: '0 24px 64px rgba(0,0,0,0.7)'
            }}
          >
            <button
              type="button"
              onClick={() => setQrModal(null)}
              style={{
                position: 'absolute',
                top: 14,
                right: 14,
                width: 32,
                height: 32,
                borderRadius: '50%',
                border: 'none',
                background: 'rgba(255,255,255,0.08)',
                color: '#FAFAFA',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer'
              }}
              aria-label="Fechar QR Code"
            >
              <X size={16} />
            </button>

            <h3 style={{ margin: '2px 24px 6px', fontSize: 16.5, fontWeight: 700, color: '#FAFAFA' }}>
              {qrModal.title}
            </h3>
            <p style={{ margin: '0 0 18px', fontSize: 12.5, color: '#8C929C', lineHeight: 1.45 }}>
              {qrModal.subtitle}
            </p>

            <div style={{
              background: '#FFFFFF',
              borderRadius: 16,
              padding: 14,
              display: 'inline-block',
              marginBottom: 14
            }}>
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=6&data=${encodeURIComponent(qrModal.value)}`}
                alt="QR Code"
                style={{ width: 210, height: 210, display: 'block' }}
              />
            </div>

            <div style={{
              background: '#0C0C0E',
              borderRadius: 10,
              padding: '8px 12px',
              fontFamily: 'var(--font-mono)',
              fontSize: 12,
              color: '#FF6B2B',
              wordBreak: 'break-all',
              marginBottom: 14
            }}>
              {qrModal.value}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                type="button"
                onClick={() => copyText('modal-qr', qrModal.value)}
                style={{
                  height: 42,
                  borderRadius: 12,
                  border: '1px solid rgba(255,255,255,0.12)',
                  background: '#1E1E22',
                  color: copiedKey === 'modal-qr' ? '#4ADE80' : '#FAFAFA',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                {copiedKey === 'modal-qr' ? 'Copiado ✓' : 'Copiar'}
              </button>
              <button
                type="button"
                onClick={() => setQrModal(null)}
                style={{
                  height: 42,
                  borderRadius: 12,
                  border: 'none',
                  background: '#FF6B2B',
                  color: '#fff',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
