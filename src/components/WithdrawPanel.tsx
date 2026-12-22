import React, { useEffect, useMemo, useState } from 'react';
import { usePrivy } from '@privy-io/react-auth';
import { VirtualAccountPanel } from './VirtualAccountPanel';
import { PixPanel } from './PixPanel';
import {
  ChevronLeft,
  ChevronRight,
  Check,
  Copy,
  ExternalLink,
  FileDown,
  Image as ImageIcon,
  Loader2,
  AlertCircle,
  Sparkles,
  Camera,
  Landmark,
  Lock
} from 'lucide-react';
import { SolanaIcon, TronIcon } from './NetworkIcons';
import { exportReceiptAsPng, exportReceiptAsPdf } from '../utils/receiptExport';
import { type UserSecurityPrefs, isWithinQuietHours, verifyUserBiometric } from '../utils/biometricGuard';
import { QrScannerModal } from './QrScannerModal';

interface WithdrawPanelProps {
  userId: string;
  availableBalance: number;
  transactions?: any[];
  userName?: string;
  securityPrefs?: UserSecurityPrefs;
  onWithdrawSuccess: () => void; // atualiza saldo/extrato sem fechar o comprovante
  onGoHome?: () => void;
  logAction?: (type: 'info' | 'success' | 'error' | 'web3', msg: string) => void;
}

type PayMode = 'korepay' | 'external' | 'pix';
type WithdrawNetwork = 'tron' | 'solana';
type Step = 1 | 2 | 3 | 4;

interface RecentPayee {
  id: string;
  mode: 'korepay' | 'external';
  label: string; // @username ou endereço resumido
  sublabel: string; // Nome completo ou "TRON (TRC-20)" / "Solana (SPL)"
  target: string; // username sem @ ou endereço completo
  network?: WithdrawNetwork;
  avatarUrl?: string | null;
  lastUsedAt?: string;
}

interface LookedUpUser {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string | null;
}

const PixIconSvg: React.FC<{ size?: number }> = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M16.24 7.76L13.12 10.88C12.5 11.5 11.5 11.5 10.88 10.88L7.76 7.76L10.59 4.93C11.37 4.15 12.63 4.15 13.41 4.93L16.24 7.76Z" fill="#32BCAD" />
    <path d="M7.76 16.24L10.88 13.12C11.5 12.5 12.5 12.5 13.12 13.12L16.24 16.24L13.41 19.07C12.63 19.85 11.37 19.85 10.59 19.07L7.76 16.24Z" fill="#32BCAD" />
    <path d="M4.93 10.59L7.05 8.47L9.88 11.3C10.27 11.69 10.27 12.31 9.88 12.7L7.05 15.53L4.93 13.41C4.15 12.63 4.15 11.37 4.93 10.59Z" fill="#32BCAD" />
    <path d="M19.07 13.41L16.95 15.53L14.12 12.7C13.73 12.31 13.73 11.69 14.12 11.3L16.95 8.47L19.07 10.59C19.85 11.37 19.85 12.63 19.07 13.41Z" fill="#32BCAD" />
  </svg>
);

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

function isValidTronAddress(addr: string): boolean {
  return /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(addr.trim());
}

function isValidSolanaAddress(addr: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr.trim()) && !addr.trim().startsWith('T');
}

export const WithdrawPanel: React.FC<WithdrawPanelProps> = ({
  userId,
  availableBalance,
  transactions = [],
  userName,
  securityPrefs,
  onWithdrawSuccess,
  onGoHome,
  logAction
}) => {
  const [step, setStep] = useState<Step>(1);
  const [animDir, setAnimDir] = useState<'forward' | 'back'>('forward');
  const [mode, setMode] = useState<PayMode>('korepay');

  // KorePay P2P state
  const [usernameInput, setUsernameInput] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookedUpUser, setLookedUpUser] = useState<LookedUpUser | null>(null);
  const [lookupError, setLookupError] = useState('');

  // External wallet state
  const { user: privyUser } = usePrivy();
  const [selectedNetwork, setSelectedNetwork] = useState<'tron' | 'solana' | 'usd_va'>('tron');
  const resolvedVaEmail = (
    privyUser?.email?.address ||
    privyUser?.google?.email ||
    (privyUser?.linkedAccounts?.find((a: any) => (a.type === 'email' || a.type === 'google_oauth') && a.email) as any)?.email ||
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
  const [walletAddress, setWalletAddress] = useState('');

  // Amount & submit state
  const [amountStr, setAmountStr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [copiedTx, setCopiedTx] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  // 2FA por E-mail (OTP 6 dígitos)
  const [otpModalOpen, setOtpModalOpen] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpMaskedEmail, setOtpMaskedEmail] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpError, setOtpError] = useState('');

  // Success payload
  const [successData, setSuccessData] = useState<{
    mode: PayMode;
    amount: number;
    fee: number;
    txHash: string;
    network?: WithdrawNetwork;
    recipientLabel: string;
    recipientSub?: string;
    timestamp: string;
    simulated?: boolean;
  } | null>(null);

  const recentStorageKey = `korepay_recent_payees_${userId || 'anon'}`;

  const [savedRecents, setSavedRecents] = useState<RecentPayee[]>(() => {
    try {
      const raw = localStorage.getItem(recentStorageKey);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const saveRecentPayee = (payee: RecentPayee) => {
    setSavedRecents((prev) => {
      const next = [payee, ...prev.filter((p) => !(p.mode === payee.mode && p.target.toLowerCase() === payee.target.toLowerCase()))].slice(0, 8);
      try {
        localStorage.setItem(recentStorageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // Combina contatos salvos no localStorage com saques/transferências recentes do extrato
  const recentPayees = useMemo<RecentPayee[]>(() => {
    const map = new Map<string, RecentPayee>();
    for (const p of savedRecents) {
      map.set(`${p.mode}:${p.target.toLowerCase()}`, p);
    }
    for (const tx of transactions || []) {
      const desc = String(tx.description || '');
      const sub = String(tx.subtitle || '');
      const isOut = tx.kind === 'withdraw' || /saque|envio korepay|transferência interna/i.test(desc);
      if (!isOut) continue;

      const atMatch = desc.match(/@([a-zA-Z0-9_.-]{2,32})/);
      if (atMatch) {
        const un = atMatch[1];
        const key = `korepay:${un.toLowerCase()}`;
        if (!map.has(key)) {
          map.set(key, {
            id: `tx_${tx.id}`,
            mode: 'korepay',
            label: `@${un}`,
            sublabel: 'Usuário KorePay',
            target: un,
            lastUsedAt: tx.timestamp
          });
        }
        continue;
      }

      const tronMatch = `${desc} ${sub}`.match(/\b(T[1-9A-HJ-NP-Za-km-z]{33})\b/);
      if (tronMatch) {
        const addr = tronMatch[1];
        const key = `external:${addr.toLowerCase()}`;
        if (!map.has(key)) {
          map.set(key, {
            id: `tx_${tx.id}`,
            mode: 'external',
            label: `${addr.slice(0, 6)}...${addr.slice(-6)}`,
            sublabel: 'TRON (TRC-20)',
            target: addr,
            network: 'tron',
            lastUsedAt: tx.timestamp
          });
        }
        continue;
      }

      const solMatch = `${desc} ${sub}`.match(/\b([1-9A-HJ-NP-Za-km-z]{32,44})\b/);
      if (solMatch && !solMatch[1].startsWith('T') && !/^p2p_/i.test(solMatch[1])) {
        const addr = solMatch[1];
        const key = `external:${addr.toLowerCase()}`;
        if (!map.has(key)) {
          map.set(key, {
            id: `tx_${tx.id}`,
            mode: 'external',
            label: `${addr.slice(0, 6)}...${addr.slice(-6)}`,
            sublabel: 'Solana (SPL)',
            target: addr,
            network: 'solana',
            lastUsedAt: tx.timestamp
          });
        }
      }
    }
    return Array.from(map.values()).slice(0, 6);
  }, [savedRecents, transactions]);

  // Busca animada de @username com debounce
  useEffect(() => {
    if (mode !== 'korepay' || step !== 2) return;
    const clean = usernameInput.trim().replace(/^@/, '');
    if (clean.length < 2) {
      setLookedUpUser(null);
      setLookupError('');
      setLookupLoading(false);
      return;
    }

    let cancelled = false;
    setLookupLoading(true);
    setLookupError('');
    const timer = setTimeout(async () => {
      try {
        const r = await fetch(`/api/rain-gateway?action=lookup-korepay-user&username=${encodeURIComponent(clean)}`);
        const d = await r.json();
        if (cancelled) return;
        if (d.found && d.user) {
          setLookedUpUser(d.user);
          setLookupError('');
        } else {
          setLookedUpUser(null);
          setLookupError(d.error || 'Usuário não encontrado na KorePay.');
        }
      } catch {
        if (!cancelled) {
          setLookedUpUser(null);
          setLookupError('Erro ao verificar usuário.');
        }
      } finally {
        if (!cancelled) setLookupLoading(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [usernameInput, mode, step]);

  const goToStep = (next: Step, dir: 'forward' | 'back') => {
    setAnimDir(dir);
    setSubmitError('');
    setStep(next);
  };

  const formatUsdInput = (raw: string): string => {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.');
    const intPart = (parts[0] || '').replace(/^0+(?=\d)/, '');
    const decPart = parts.length > 1 ? parts.slice(1).join('').slice(0, 2) : null;
    const formattedInt = intPart ? intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : (decPart !== null ? '0' : '');
    return decPart !== null ? `${formattedInt}.${decPart}` : formattedInt;
  };

  const amount = parseFloat(amountStr.replace(/,/g, '')) || 0;
  const minFee = mode === 'korepay' ? 0 : selectedNetwork === 'tron' ? 3.5 : 2.0;
  const fee = mode === 'korepay' ? 0 : amount > 0 ? Number(Math.max(amount * 0.01, minFee).toFixed(2)) : 0;
  const totalDeducted = Number((amount + fee).toFixed(2));

  const cleanWallet = walletAddress.trim();
  const isAddressValid =
    mode === 'external' &&
    cleanWallet.length > 0 &&
    (selectedNetwork === 'tron' ? isValidTronAddress(cleanWallet) : isValidSolanaAddress(cleanWallet));

  const addressValidationMsg = useMemo(() => {
    if (!cleanWallet) return '';
    if (selectedNetwork === 'tron' && !isValidTronAddress(cleanWallet)) {
      return 'Endereço TRON inválido (deve começar com T e ter 34 caracteres).';
    }
    if (selectedNetwork === 'solana' && !isValidSolanaAddress(cleanWallet)) {
      return 'Endereço Solana inválido (32 a 44 caracteres Base58).';
    }
    return '';
  }, [cleanWallet, selectedNetwork]);

  const canProceedToReview =
    amount > 0 &&
    totalDeducted <= availableBalance + 0.0001 &&
    (mode === 'korepay' ? !!lookedUpUser : isAddressValid);

  const handleSetPercent = (pct: number) => {
    setSubmitError('');
    if (mode === 'korepay') {
      const target = Math.floor(Math.max(0, availableBalance * pct) * 100) / 100;
      setAmountStr(formatUsdInput(target.toFixed(2)));
      return;
    }
    if (availableBalance <= minFee) {
      setAmountStr('0.00');
      return;
    }
    const maxSendable = Math.min(availableBalance / 1.01, Math.max(0, availableBalance - minFee));
    const target = Math.floor(Math.max(0, maxSendable * pct) * 100) / 100;
    setAmountStr(formatUsdInput(target.toFixed(2)));
  };

  const handlePasteAddress = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        const clean = text.trim();
        setWalletAddress(clean);
        if (isValidTronAddress(clean)) setSelectedNetwork('tron');
        else if (isValidSolanaAddress(clean)) setSelectedNetwork('solana');
      }
    } catch {}
  };

  const handleSelectRecent = (payee: RecentPayee) => {
    setAmountStr('');
    setSubmitError('');
    setMode(payee.mode);
    if (payee.mode === 'korepay') {
      setUsernameInput(payee.target);
      if (payee.avatarUrl !== undefined) {
        setLookedUpUser({
          id: payee.id,
          username: payee.target,
          fullName: payee.sublabel,
          avatarUrl: payee.avatarUrl || null
        });
      }
    } else {
      setSelectedNetwork(payee.network || 'tron');
      setWalletAddress(payee.target);
    }
    goToStep(2, 'forward');
  };

  const requestWithdrawEmailOtp = async (): Promise<boolean> => {
    setOtpBusy(true);
    setOtpError('');
    try {
      const r = await fetch('/api/rain-gateway?action=send-email-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ purpose: 'withdraw' })
      });
      const d = await r.json();
      if (!r.ok) {
        setSubmitError(d.error || 'Falha ao enviar código 2FA por e-mail.');
        setOtpError(d.error || 'Falha ao enviar código 2FA por e-mail.');
        return false;
      }
      setOtpMaskedEmail(d.maskedEmail || 'seu e-mail');
      setOtpCode('');
      setOtpModalOpen(true);
      return true;
    } catch {
      setSubmitError('Erro de conexão ao enviar código 2FA.');
      return false;
    } finally {
      setOtpBusy(false);
    }
  };

  const handleVerifyWithdrawEmailOtp = async () => {
    const clean = otpCode.replace(/\D/g, '');
    if (clean.length !== 6) {
      setOtpError('Digite os 6 dígitos enviados para seu e-mail.');
      return;
    }
    setOtpBusy(true);
    setOtpError('');
    try {
      const r = await fetch('/api/rain-gateway?action=verify-email-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ purpose: 'withdraw', code: clean })
      });
      const d = await r.json();
      if (!r.ok || !d.otpToken) {
        setOtpError(d.error || 'Código inválido.');
        return;
      }
      setOtpModalOpen(false);
      setOtpCode('');
      await handleConfirmPayment(d.otpToken);
    } catch {
      setOtpError('Erro de conexão ao validar código.');
    } finally {
      setOtpBusy(false);
    }
  };

  const handleConfirmPayment = async (verifiedEmailOtpToken?: string) => {
    setSubmitError('');

    // Travas de segurança configuradas pelo próprio usuário
    if (securityPrefs?.freezeWithdrawals) {
      setSubmitError('Trava de Emergência ativa: saques e envios estão bloqueados. Destrave em Perfil → Biometria e Segurança.');
      return;
    }
    if (securityPrefs && isWithinQuietHours(securityPrefs)) {
      setSubmitError(`Horário Seguro ativo (${securityPrefs.quietStart} – ${securityPrefs.quietEnd}): envios bloqueados neste período.`);
      return;
    }
    if (securityPrefs?.maxPerTransferUsd && amount > securityPrefs.maxPerTransferUsd) {
      setSubmitError(`Valor acima do seu limite pessoal de segurança ($${securityPrefs.maxPerTransferUsd.toFixed(2)} USDT por envio).`);
      return;
    }
    if (!verifiedEmailOtpToken && (securityPrefs?.biometricEnabled || securityPrefs?.pinHash) && securityPrefs?.requireBioForWithdraw) {
      const bio = await verifyUserBiometric(userId, securityPrefs);
      if (!bio.ok) {
        setSubmitError(bio.error || 'Confirmação por biometria ou PIN obrigatória para concluir o envio.');
        return;
      }
    }
    if (securityPrefs?.email2faEnabled && !verifiedEmailOtpToken) {
      await requestWithdrawEmailOtp();
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'korepay') {
        if (!lookedUpUser) throw new Error('Selecione um usuário KorePay válido.');
        logAction?.('info', `Enviando $${amount.toFixed(2)} USDT para @${lookedUpUser.username} (KorePay Interno)...`);

        const r = await fetch('/api/rain-gateway?action=transfer-p2p', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipientUsername: lookedUpUser.username,
            amount,
            ...(verifiedEmailOtpToken ? { emailOtpToken: verifiedEmailOtpToken } : {})
          })
        });
        const d = await r.json();
        if (r.status === 403 && d.requireEmailOtp) {
          setSubmitting(false);
          await requestWithdrawEmailOtp();
          return;
        }
        if (!r.ok) throw new Error(d.error || d.message || 'Falha ao processar envio interno.');

        saveRecentPayee({
          id: lookedUpUser.id,
          mode: 'korepay',
          label: `@${lookedUpUser.username}`,
          sublabel: lookedUpUser.fullName,
          target: lookedUpUser.username,
          avatarUrl: lookedUpUser.avatarUrl,
          lastUsedAt: new Date().toISOString()
        });

        setSuccessData({
          mode: 'korepay',
          amount,
          fee: 0,
          txHash: d.txHash,
          recipientLabel: `@${lookedUpUser.username}`,
          recipientSub: lookedUpUser.fullName,
          timestamp: d.timestamp || new Date().toISOString()
        });
        logAction?.('success', `Envio interno de $${amount.toFixed(2)} USDT para @${lookedUpUser.username} concluído!`);
        onWithdrawSuccess();
        goToStep(4, 'forward');
      } else {
        const netTitle = selectedNetwork === 'tron' ? 'TRON (TRC-20)' : 'Solana (SPL)';
        logAction?.('info', `Iniciando saque de $${amount.toFixed(2)} USDT → ${cleanWallet.slice(0, 6)}...${cleanWallet.slice(-4)} (${netTitle})`);

        const r = await fetch('/api/rain-gateway', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'withdraw',
            userId,
            recipientAddress: cleanWallet,
            amount,
            network: selectedNetwork as any,
            ...(verifiedEmailOtpToken ? { emailOtpToken: verifiedEmailOtpToken } : {})
          })
        });
        const d = await r.json();
        if (r.status === 403 && d.requireEmailOtp) {
          setSubmitting(false);
          await requestWithdrawEmailOtp();
          return;
        }

        if (r.status === 402) {
          const netName = selectedNetwork === 'tron' ? 'TRON' : 'Solana';
          const altNet = selectedNetwork === 'tron' ? 'Solana' : 'TRON';
          throw new Error(`Rede ${netName} temporariamente indisponível. Seu saldo está seguro. Tente pela rede ${altNet} ou aguarde alguns instantes.`);
        }
        if (!r.ok) throw new Error(d.message || d.error || 'Falha ao processar transferência.');

        saveRecentPayee({
          id: `ext_${cleanWallet}`,
          mode: 'external',
          label: `${cleanWallet.slice(0, 6)}...${cleanWallet.slice(-6)}`,
          sublabel: netTitle,
          target: cleanWallet,
          network: selectedNetwork as any,
          lastUsedAt: new Date().toISOString()
        });

        setSuccessData({
          mode: 'external',
          amount,
          fee,
          txHash: d.txHash,
          network: selectedNetwork as any,
          recipientLabel: `${cleanWallet.slice(0, 8)}...${cleanWallet.slice(-6)}`,
          recipientSub: netTitle,
          timestamp: new Date().toISOString(),
          simulated: !!d.simulated
        });
        logAction?.('success', `Saque de $${amount.toFixed(2)} USDT confirmado! Tx: ${d.txHash}`);
        onWithdrawSuccess();
        goToStep(4, 'forward');
      }
    } catch (err: any) {
      setSubmitError(err?.message || 'Erro inesperado ao concluir o pagamento.');
      logAction?.('error', err?.message || 'Erro no pagamento.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ maxWidth: 400, margin: '0 auto', paddingBottom: 110, boxSizing: 'border-box' }}>
      <style>{`
        @keyframes kpSlideLeft {
          from { opacity: 0; transform: translateX(26px); }
          to { opacity: 1; transform: translateX(0); }
        }
        @keyframes kpSlideRight {
          from { opacity: 0; transform: translateX(-26px); }
          to { opacity: 1; transform: translateX(0); }
        }
        @keyframes kpPopIn {
          0% { opacity: 0; transform: scale(0.92) translateY(6px); }
          100% { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes kpCheckCircle {
          0% { transform: scale(0.5); opacity: 0; }
          65% { transform: scale(1.08); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes kpCheckStroke {
          from { stroke-dashoffset: 60; }
          to { stroke-dashoffset: 0; }
        }
        .kp-step-forward { animation: kpSlideLeft 0.28s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .kp-step-back { animation: kpSlideRight 0.28s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .kp-pop { animation: kpPopIn 0.24s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .kp-check-wrap { animation: kpCheckCircle 0.45s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .kp-check-path { stroke-dasharray: 60; stroke-dashoffset: 0; animation: kpCheckStroke 0.45s 0.15s ease-out both; }
        .kp-usd-amount-input {
          font-size: 34px !important;
          font-weight: 800 !important;
          line-height: 1.05 !important;
          letter-spacing: -0.02em !important;
          padding: 0 !important;
          margin: 0 !important;
          height: 40px !important;
          background: transparent !important;
          border: none !important;
          box-shadow: none !important;
          color: #FAFAFA !important;
          font-variant-numeric: tabular-nums !important;
        }
        .kp-usd-amount-input::placeholder { color: #3F3F46 !important; }
      `}</style>

      {/* ── Botão Voltar discreto nos passos 2 e 3 (sem barra de progresso) ── */}
      {(step === 2 || step === 3) && (
        <div style={{ marginBottom: 14 }}>
          <button
            type="button"
            onClick={() => goToStep((step - 1) as Step, 'back')}
            disabled={submitting}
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

      {/* ── PASSO 1: ESCOLHER MODALIDADE + RECENTES ── */}
      {step === 1 && (
        <div key="step-1" className={animDir === 'forward' ? 'kp-step-forward' : 'kp-step-back'} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#71717A', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Enviar para
          </div>

          <div style={{ background: '#141417', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 18, overflow: 'hidden' }}>
            {/* Opção 1: Usuário KorePay */}
            <button
              type="button"
              onClick={() => {
                setMode('korepay');
                setAmountStr('');
                goToStep(2, 'forward');
              }}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: '16px 16px',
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
                  <span style={{ fontSize: 15, fontWeight: 700, color: '#FAFAFA' }}>Usuário KorePay</span>
                  <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 999, background: 'rgba(34,197,94,0.14)', color: '#4ADE80' }}>
                    Grátis
                  </span>
                </div>
                <div style={{ fontSize: 12.5, color: '#8C929C', marginTop: 2 }}>
                  Envio instantâneo via @usuário · Taxa zero
                </div>
              </div>
              <ChevronRight size={18} color="#52525B" />
            </button>

            <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '0 16px' }} />

            {/* Opção 2: Wallet Externa */}
            <button
              type="button"
              onClick={() => {
                setMode('external');
                setAmountStr('');
                goToStep(2, 'forward');
              }}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: '16px 16px',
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
                background: '#1E1E22',
                border: '1px solid rgba(255,255,255,0.08)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 2,
                flexShrink: 0
              }}>
                <TronIcon size={17} />
                <SolanaIcon size={17} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#FAFAFA' }}>Wallet Externa</div>
                <div style={{ fontSize: 12.5, color: '#8C929C', marginTop: 2 }}>
                  Transferir USDT on-chain · TRON ou Solana
                </div>
              </div>
              <ChevronRight size={18} color="#52525B" />
            </button>

            <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '0 16px' }} />

            {/* Opção PIX (Sandbox liberado para conta autorizada) */}
            {canUsePix && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMode('pix');
                    setAmountStr('');
                    goToStep(2, 'forward');
                  }}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    padding: '16px 16px',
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
                      <span style={{ fontSize: 15, fontWeight: 700, color: '#FAFAFA' }}>PIX (Brasil)</span>
                      <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 999, background: 'rgba(255,107,43,0.16)', border: '1px solid rgba(255,107,43,0.35)', color: '#FF9E75' }}>
                        Sandbox
                      </span>
                    </div>
                    <div style={{ fontSize: 12.5, color: '#8C929C', marginTop: 2 }}>
                      Transferência instantânea em Reais (BRL)
                    </div>
                  </div>
                  <ChevronRight size={18} color="#52525B" />
                </button>
                <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '0 16px' }} />
              </>
            )}

            {/* Opção 3: Conta Bancária dos EUA — ACH / Wire (Em breve) */}
            <div
              aria-disabled="true"
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: '16px 16px',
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
                <div style={{ fontSize: 15, fontWeight: 700, color: '#FAFAFA' }}>Conta Bancária (EUA)</div>
                <div style={{ fontSize: 12.5, color: '#8C929C', marginTop: 2 }}>
                  Transferência em dólar · ACH ou Wire
                </div>
              </div>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 600, color: '#8C929C', padding: '4px 9px', borderRadius: 999, background: 'rgba(255,255,255,0.06)', flexShrink: 0 }}>
                <Lock size={11} /> Em breve
              </span>
            </div>
          </div>

          {/* Pagamentos Recentes */}
          <div style={{ marginTop: 6 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#71717A', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>
              Pagamentos Recentes
            </div>
            {recentPayees.length === 0 ? (
              <div style={{
                background: '#141417',
                border: '1px dashed rgba(255,255,255,0.08)',
                borderRadius: 16,
                padding: '20px 16px',
                textAlign: 'center',
                fontSize: 13,
                color: '#71717A'
              }}>
                Seus contatos e carteiras recentes aparecerão aqui para repetir em 1 toque.
              </div>
            ) : (
              <div style={{ background: '#141417', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 18, overflow: 'hidden' }}>
                {recentPayees.map((p, idx) => (
                  <React.Fragment key={`${p.mode}-${p.target}`}>
                    {idx > 0 && <div style={{ height: 1, background: 'rgba(255,255,255,0.05)', margin: '0 16px' }} />}
                    <button
                      type="button"
                      onClick={() => handleSelectRecent(p)}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: '13px 16px',
                        background: 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                        textAlign: 'left'
                      }}
                    >
                      <div style={{
                        width: 38,
                        height: 38,
                        borderRadius: '50%',
                        overflow: 'hidden',
                        background: p.mode === 'korepay' ? 'rgba(255,107,43,0.16)' : '#1E1E22',
                        border: '1px solid rgba(255,255,255,0.09)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        color: '#FF6B2B',
                        fontWeight: 700,
                        fontSize: 14
                      }}>
                        {p.mode === 'korepay' ? (
                          p.avatarUrl ? (
                            <img src={p.avatarUrl} alt={p.label} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            p.target.charAt(0).toUpperCase()
                          )
                        ) : p.network === 'tron' ? (
                          <TronIcon size={18} />
                        ) : (
                          <SolanaIcon size={18} />
                        )}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 600, color: '#FAFAFA', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontFamily: p.mode === 'external' ? 'var(--font-mono)' : 'inherit' }}>
                          {p.label}
                        </div>
                        <div style={{ fontSize: 12, color: '#8C929C', marginTop: 1 }}>{p.sublabel}</div>
                      </div>
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: '#FF6B2B' }}>Enviar ›</span>
                    </button>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── PASSO 2 (PIX SANDBOX) ── */}
      {step === 2 && mode === 'pix' && (
        <div key="step-2-pix" className={animDir === 'forward' ? 'kp-step-forward' : 'kp-step-back'}>
          <PixPanel mode="withdraw" availableBalance={availableBalance} fullName={userName} />
        </div>
      )}

      {/* ── PASSO 2: DADOS DO DESTINATÁRIO + VALOR ── */}
      {step === 2 && mode !== 'pix' && (
        <div key="step-2" className={animDir === 'forward' ? 'kp-step-forward' : 'kp-step-back'} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {mode === 'korepay' ? (
            <>
              {/* Input @usuário KorePay */}
              <div style={{ background: '#141417', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 18, padding: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <label style={{ fontSize: 12.5, fontWeight: 600, color: '#A1A1AA' }}>
                    Digite o @ do usuário KorePay
                  </label>
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    style={{
                      background: 'rgba(255,107,43,0.12)',
                      border: '1px solid rgba(255,107,43,0.3)',
                      color: '#FF6B2B',
                      borderRadius: 8,
                      padding: '4px 10px',
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5
                    }}
                  >
                    <Camera size={13} /> Ler QR
                  </button>
                </div>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <span style={{ position: 'absolute', left: 14, fontSize: 16, fontWeight: 700, color: '#FF6B2B' }}>@</span>
                  <input
                    type="text"
                    value={usernameInput}
                    onChange={(e) => setUsernameInput(e.target.value.replace(/^@+/, '').replace(/\s/g, ''))}
                    placeholder="ex: usuario"
                    autoFocus={!usernameInput}
                    style={{
                      width: '100%',
                      height: 46,
                      paddingLeft: 34,
                      paddingRight: 38,
                      borderRadius: 12,
                      border: '1px solid rgba(255,255,255,0.1)',
                      background: '#0C0C0E',
                      color: '#FAFAFA',
                      fontSize: 15,
                      fontWeight: 600,
                      outline: 'none'
                    }}
                  />
                  {lookupLoading && (
                    <Loader2 size={16} color="#FF6B2B" className="adm-spin" style={{ position: 'absolute', right: 12 }} />
                  )}
                </div>

                {/* Card animado do usuário encontrado */}
                {lookedUpUser && !lookupLoading && (
                  <div
                    className="kp-pop"
                    style={{
                      marginTop: 12,
                      padding: '12px 14px',
                      borderRadius: 14,
                      background: 'rgba(34, 197, 94, 0.08)',
                      border: '1px solid rgba(34, 197, 94, 0.28)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12
                    }}
                  >
                    <div style={{
                      width: 44,
                      height: 44,
                      borderRadius: '50%',
                      overflow: 'hidden',
                      background: 'linear-gradient(135deg, #FF6B2B, #FF914D)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 800,
                      fontSize: 17,
                      color: '#fff',
                      flexShrink: 0
                    }}>
                      {lookedUpUser.avatarUrl ? (
                        <img src={lookedUpUser.avatarUrl} alt={lookedUpUser.fullName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        lookedUpUser.fullName.charAt(0).toUpperCase()
                      )}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14.5, fontWeight: 700, color: '#FAFAFA', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {lookedUpUser.fullName}
                      </div>
                      <div style={{ fontSize: 12.5, color: '#4ADE80', fontWeight: 600 }}>
                        @{lookedUpUser.username} · Confirmado ✓
                      </div>
                    </div>
                  </div>
                )}

                {lookupError && !lookupLoading && (
                  <div style={{ marginTop: 10, fontSize: 12.5, color: '#F87171', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <AlertCircle size={14} /> {lookupError}
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Seletor em lista TRON vs Solana */}
              <div style={{ background: '#141417', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 18, padding: 14 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#A1A1AA', marginBottom: 10 }}>
                  Escolha a rede de envio
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {([
                    { id: 'tron' as const, title: 'TRON (TRC-20)', sub: 'Taxa 1% · mín. $3.50 USDT', icon: <TronIcon size={20} /> },
                    { id: 'solana' as const, title: 'Solana (SPL)', sub: 'Taxa 1% · mín. $2.00 USDT', icon: <SolanaIcon size={20} /> },
                    ...(canUseVa ? [{ id: 'usd_va' as const, title: 'USD (ACH / Wire)', sub: 'Saque para conta bancária nos EUA', icon: <span style={{ fontSize: 16 }}>🏦</span> }] : [])
                  ]).map((net) => {
                    const active = selectedNetwork === net.id;
                    return (
                      <button
                        key={net.id}
                        type="button"
                        onClick={() => setSelectedNetwork(net.id)}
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
                <VirtualAccountPanel mode="withdraw" />
              ) : (
                <>
              {/* Endereço da Carteira com pré-validação */}
              <div style={{ background: '#141417', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 18, padding: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <label style={{ fontSize: 12.5, fontWeight: 600, color: '#A1A1AA' }}>
                    Carteira {selectedNetwork === 'tron' ? 'TRON' : 'Solana'} de destino
                  </label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => setScannerOpen(true)}
                      style={{
                        background: 'rgba(255,255,255,0.06)',
                        border: '1px solid rgba(255,255,255,0.12)',
                        color: '#FAFAFA',
                        borderRadius: 8,
                        padding: '3px 9px',
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4
                      }}
                      title="Escanear QR Code com a câmera"
                    >
                      <Camera size={13} /> QR
                    </button>
                    <button
                      type="button"
                      onClick={handlePasteAddress}
                      style={{
                        background: 'rgba(255,107,43,0.12)',
                        border: '1px solid rgba(255,107,43,0.3)',
                        color: '#FF6B2B',
                        borderRadius: 8,
                        padding: '3px 10px',
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      Colar
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={walletAddress}
                  onChange={(e) => setWalletAddress(e.target.value.trim())}
                  placeholder={selectedNetwork === 'tron' ? 'Endereço TRON (inicia com T...)' : 'Endereço Solana (Base58)'}
                  style={{
                    width: '100%',
                    height: 46,
                    padding: '0 14px',
                    borderRadius: 12,
                    border: isAddressValid
                      ? '1px solid rgba(34,197,94,0.5)'
                      : addressValidationMsg
                        ? '1px solid rgba(239,68,68,0.5)'
                        : '1px solid rgba(255,255,255,0.1)',
                    background: '#0C0C0E',
                    color: '#FAFAFA',
                    fontFamily: 'var(--font-mono)',
                    fontSize: 13,
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
                {isAddressValid && (
                  <div style={{ marginTop: 8, fontSize: 12, color: '#4ADE80', display: 'flex', alignItems: 'center', gap: 5 }}>
                    <Check size={14} /> Endereço {selectedNetwork === 'tron' ? 'TRON' : 'Solana'} válido
                  </div>
                )}
                {addressValidationMsg && (
                  <div style={{ marginTop: 8, fontSize: 12, color: '#F87171', display: 'flex', alignItems: 'center', gap: 5 }}>
                    <AlertCircle size={14} /> {addressValidationMsg}
                  </div>
                )}
              </div>
                </>
              )}
            </>
          )}

          {/* Input de Valor em USD(T) */}
          <div style={{ background: '#141417', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 18, padding: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: '#A1A1AA' }}>Valor a enviar</span>
              <span style={{ fontSize: 12, color: '#8C929C' }}>
                Disponível: <strong style={{ color: '#FAFAFA' }}>${availableBalance.toFixed(2)}</strong>
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 14 }}>
              <span style={{ fontSize: 34, fontWeight: 800, lineHeight: 1.05, color: '#71717A' }}>$</span>
              <input
                type="text"
                inputMode="decimal"
                className="kp-usd-amount-input"
                value={amountStr}
                onChange={(e) => setAmountStr(formatUsdInput(e.target.value.replace(',', '.')))}
                placeholder="0.00"
                style={{
                  flex: 1,
                  width: '100%',
                  minWidth: 0,
                  outline: 'none'
                }}
              />
              <span style={{ fontSize: 13, fontWeight: 700, color: '#71717A', flexShrink: 0 }}>USDT</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              {[
                { label: '25%', pct: 0.25 },
                { label: '50%', pct: 0.5 },
                { label: '75%', pct: 0.75 },
                { label: 'Máx', pct: 1 }
              ].map((b) => (
                <button
                  key={b.label}
                  type="button"
                  onClick={() => handleSetPercent(b.pct)}
                  style={{
                    height: 34,
                    borderRadius: 10,
                    border: '1px solid rgba(255,255,255,0.08)',
                    background: '#1E1E22',
                    color: b.label === 'Máx' ? '#FF6B2B' : '#E4E4E7',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  {b.label}
                </button>
              ))}
            </div>

            {amount > 0 && totalDeducted > availableBalance + 0.0001 && (
              <div style={{ marginTop: 10, fontSize: 12, color: '#F87171' }}>
                Saldo insuficiente (total com taxa: ${totalDeducted.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT).
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!canProceedToReview}
            onClick={() => goToStep(3, 'forward')}
            style={{
              width: '100%',
              height: 52,
              borderRadius: 14,
              border: 'none',
              background: canProceedToReview ? '#FF6B2B' : '#26262A',
              color: canProceedToReview ? '#FFFFFF' : '#71717A',
              fontSize: 15,
              fontWeight: 700,
              cursor: canProceedToReview ? 'pointer' : 'not-allowed'
            }}
          >
            Revisar Pagamento →
          </button>
        </div>
      )}

      {/* ── PASSO 3: REVISÃO DO PAGAMENTO ── */}
      {step === 3 && (
        <div key="step-3" className={animDir === 'forward' ? 'kp-step-forward' : 'kp-step-back'} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ textAlign: 'center', padding: '10px 0 4px' }}>
            <div style={{ fontSize: 12.5, color: '#8C929C', fontWeight: 600, marginBottom: 4 }}>Você está enviando</div>
            <div style={{ fontSize: 38, fontWeight: 800, color: '#FAFAFA', letterSpacing: '-0.03em', fontVariantNumeric: 'tabular-nums' }}>
              ${amount.toFixed(2)} <span style={{ fontSize: 16, color: '#71717A' }}>USDT</span>
            </div>
          </div>

          <div style={{ background: '#141417', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 18, padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 13 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 13, color: '#8C929C' }}>Para</span>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#FAFAFA', fontFamily: mode === 'external' ? 'var(--font-mono)' : 'inherit' }}>
                  {mode === 'korepay' ? `@${lookedUpUser?.username}` : `${cleanWallet.slice(0, 8)}...${cleanWallet.slice(-6)}`}
                </div>
                {mode === 'korepay' && lookedUpUser?.fullName && (
                  <div style={{ fontSize: 11.5, color: '#8C929C' }}>{lookedUpUser.fullName}</div>
                )}
              </div>
            </div>

            <div style={{ height: 1, background: 'rgba(255,255,255,0.06)' }} />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, color: '#8C929C' }}>Rede / Canal</span>
              <span style={{ fontSize: 13.5, fontWeight: 600, color: '#FAFAFA', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                {mode === 'korepay' ? (
                  <>KorePay Interno · Instantâneo</>
                ) : selectedNetwork === 'tron' ? (
                  <><TronIcon size={15} /> TRON (TRC-20)</>
                ) : (
                  <><SolanaIcon size={15} /> Solana (SPL)</>
                )}
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, color: '#8C929C' }}>Momento</span>
              <span style={{ fontSize: 13, fontWeight: 500, color: '#E4E4E7' }}>
                Agora · {new Date().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, color: '#8C929C' }}>Taxa</span>
              <span style={{ fontSize: 13.5, fontWeight: 600, color: fee === 0 ? '#4ADE80' : '#FAFAFA' }}>
                {fee === 0 ? 'Grátis ($0.00)' : `$${fee.toFixed(2)} USDT`}
              </span>
            </div>

            <div style={{ height: 1, background: 'rgba(255,255,255,0.06)' }} />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: '#FAFAFA' }}>Total debitado</span>
              <span style={{ fontSize: 16, fontWeight: 800, color: '#FF6B2B', fontVariantNumeric: 'tabular-nums' }}>
                ${totalDeducted.toFixed(2)} USDT
              </span>
            </div>
          </div>

          {submitError && (
            <div style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: 12, padding: 12, fontSize: 12.5, color: '#FCA5A5' }}>
              {submitError}
            </div>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={() => handleConfirmPayment()}
            style={{
              width: '100%',
              height: 54,
              borderRadius: 14,
              border: 'none',
              background: '#FF6B2B',
              color: '#FFFFFF',
              fontSize: 15.5,
              fontWeight: 700,
              cursor: submitting ? 'wait' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              boxShadow: '0 10px 26px rgba(255,107,43,0.32)'
            }}
          >
            {submitting ? (
              <><Loader2 size={18} className="adm-spin" /> Processando pagamento...</>
            ) : (
              <><Sparkles size={17} /> Confirmar e Pagar</>
            )}
          </button>
        </div>
      )}

      {/* ── PASSO 4: SUCESSO COM CHECK ANIMADO + COMPROVANTE PNG/PDF + HASH ── */}
      {step === 4 && successData && (
        <div key="step-4" className="kp-step-forward" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ textAlign: 'center', padding: '16px 8px 4px' }}>
            <div
              className="kp-check-wrap"
              style={{
                width: 72,
                height: 72,
                borderRadius: '50%',
                background: 'rgba(34, 197, 94, 0.14)',
                border: '2px solid rgba(34, 197, 94, 0.45)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 14px',
                boxShadow: '0 0 36px rgba(34, 197, 94, 0.25)'
              }}
            >
              <svg width="36" height="36" viewBox="0 0 36 36" fill="none">
                <path
                  className="kp-check-path"
                  d="M9 18.5L15.5 25L27.5 11.5"
                  stroke="#22C55E"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <h3 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 800, color: '#FAFAFA', letterSpacing: '-0.02em' }}>
              Pagamento realizado!
            </h3>
            <p style={{ margin: 0, fontSize: 14, color: '#A1A1AA' }}>
              <strong style={{ color: '#FAFAFA' }}>${successData.amount.toFixed(2)} USDT</strong> enviados para <strong style={{ color: '#FAFAFA' }}>{successData.recipientLabel}</strong>
            </p>
          </div>

          <div style={{ background: '#141417', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 18, padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 11 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
              <span style={{ color: '#8C929C' }}>Canal</span>
              <span style={{ fontWeight: 600, color: '#FAFAFA' }}>
                {successData.mode === 'korepay' ? 'KorePay Interno' : successData.recipientSub}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
              <span style={{ color: '#8C929C' }}>Taxa</span>
              <span style={{ fontWeight: 600, color: successData.fee === 0 ? '#4ADE80' : '#FAFAFA' }}>
                {successData.fee === 0 ? 'Grátis' : `$${successData.fee.toFixed(2)} USDT`}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
              <span style={{ color: '#8C929C' }}>Data / Hora</span>
              <span style={{ fontWeight: 500, color: '#E4E4E7' }}>
                {new Date(successData.timestamp).toLocaleString('pt-BR')}
              </span>
            </div>

            {successData.txHash && (
              <>
                <div style={{ height: 1, background: 'rgba(255,255,255,0.06)' }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 12.5, color: '#8C929C' }}>
                    {successData.mode === 'external' ? 'Hash da Transação' : 'ID da Transação'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(successData.txHash);
                      setCopiedTx(true);
                      setTimeout(() => setCopiedTx(false), 1800);
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: copiedTx ? '#4ADE80' : '#FF6B2B',
                      fontFamily: 'var(--font-mono)',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: 0
                    }}
                  >
                    {copiedTx ? 'Copiado ✓' : `${successData.txHash.slice(0, 8)}...${successData.txHash.slice(-6)}`}
                    <Copy size={12} />
                  </button>
                </div>

                {successData.mode === 'external' && !successData.simulated && (
                  <a
                    href={
                      successData.network === 'tron'
                        ? `https://tronscan.org/#/transaction/${successData.txHash}`
                        : `https://solscan.io/tx/${successData.txHash}`
                    }
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      marginTop: 4,
                      height: 40,
                      borderRadius: 10,
                      background: 'rgba(255,255,255,0.05)',
                      border: '1px solid rgba(255,255,255,0.1)',
                      color: '#FAFAFA',
                      textDecoration: 'none',
                      fontSize: 12.5,
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6
                    }}
                  >
                    Ver no {successData.network === 'tron' ? 'TronScan' : 'Solscan'} <ExternalLink size={13} />
                  </a>
                )}
              </>
            )}
          </div>

          {/* Compartilhar / Exportar Comprovante */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <button
              type="button"
              onClick={() =>
                exportReceiptAsPng({
                  id: successData.txHash || `tx_${Date.now()}`,
                  title: `Envio para ${successData.recipientLabel}`,
                  statusLabel: 'Pagamento confirmado',
                  amountText: `-$${successData.amount.toFixed(2)} USDT`,
                  isPositive: false,
                  dateTime: new Date(successData.timestamp).toLocaleString('pt-BR'),
                  subtitle: successData.mode === 'korepay' ? 'KorePay Interno' : successData.recipientSub,
                  feeText: successData.fee > 0 ? `$${successData.fee.toFixed(2)} USDT` : 'Grátis ($0.00)',
                  txHash: successData.txHash,
                  userName
                })
              }
              style={{
                height: 46,
                borderRadius: 12,
                border: '1px solid rgba(255,107,43,0.4)',
                background: 'rgba(255,107,43,0.14)',
                color: '#FF6B2B',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6
              }}
            >
              <ImageIcon size={15} /> Comprovante IMG
            </button>
            <button
              type="button"
              onClick={() =>
                exportReceiptAsPdf({
                  id: successData.txHash || `tx_${Date.now()}`,
                  title: `Envio para ${successData.recipientLabel}`,
                  statusLabel: 'Pagamento confirmado',
                  amountText: `-$${successData.amount.toFixed(2)} USDT`,
                  isPositive: false,
                  dateTime: new Date(successData.timestamp).toLocaleString('pt-BR'),
                  subtitle: successData.mode === 'korepay' ? 'KorePay Interno' : successData.recipientSub,
                  feeText: successData.fee > 0 ? `$${successData.fee.toFixed(2)} USDT` : 'Grátis ($0.00)',
                  txHash: successData.txHash,
                  userName
                })
              }
              style={{
                height: 46,
                borderRadius: 12,
                border: '1px solid rgba(255,255,255,0.12)',
                background: 'rgba(255,255,255,0.06)',
                color: '#FAFAFA',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6
              }}
            >
              <FileDown size={15} /> Comprovante PDF
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              if (onGoHome) onGoHome();
              else {
                setSuccessData(null);
                setAmountStr('');
                goToStep(1, 'back');
              }
            }}
            style={{
              width: '100%',
              height: 50,
              borderRadius: 14,
              border: 'none',
              background: '#FAFAFA',
              color: '#09090B',
              fontSize: 14.5,
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            Voltar para a tela principal
          </button>
        </div>
      )}
      {/* Modal 2FA por E-mail (Código OTP 6 dígitos) */}
      {otpModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(0,0,0,0.78)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 340,
              background: '#141418',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: 20,
              padding: 22,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              color: '#FAFAFA'
            }}
          >
            <div>
              <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>Verificação em 2 etapas</div>
              <div style={{ fontSize: 12.5, color: '#A1A1AA', lineHeight: 1.45 }}>
                Enviamos um código de 6 dígitos para <strong style={{ color: '#FAFAFA' }}>{otpMaskedEmail}</strong> para confirmar seu envio de <strong style={{ color: '#FF6B2B' }}>${amount.toFixed(2)} USDT</strong>.
              </div>
            </div>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              autoFocus
              placeholder="000000"
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              style={{
                width: '100%',
                height: 48,
                borderRadius: 12,
                border: '1px solid rgba(255,107,43,0.45)',
                background: '#09090B',
                color: '#FFFFFF',
                fontSize: 22,
                fontWeight: 800,
                letterSpacing: '0.24em',
                textAlign: 'center',
                fontFamily: 'var(--font-mono)',
                boxSizing: 'border-box'
              }}
            />
            {otpError && (
              <div style={{ fontSize: 12, color: '#F87171', textAlign: 'center' }}>{otpError}</div>
            )}
            <button
              type="button"
              disabled={otpBusy || otpCode.length !== 6}
              onClick={handleVerifyWithdrawEmailOtp}
              style={{
                width: '100%',
                height: 46,
                borderRadius: 12,
                border: 'none',
                background: '#FF6B2B',
                color: '#FFFFFF',
                fontSize: 14,
                fontWeight: 700,
                cursor: otpBusy ? 'wait' : 'pointer',
                opacity: otpCode.length !== 6 ? 0.5 : 1
              }}
            >
              {otpBusy ? 'Verificando...' : 'Confirmar e enviar'}
            </button>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <button
                type="button"
                disabled={otpBusy}
                onClick={requestWithdrawEmailOtp}
                style={{ background: 'none', border: 'none', color: '#FF8A4C', fontSize: 12, cursor: 'pointer', padding: 0 }}
              >
                Reenviar código
              </button>
              <button
                type="button"
                onClick={() => { setOtpModalOpen(false); setOtpCode(''); setOtpError(''); }}
                style={{ background: 'none', border: 'none', color: '#8C929C', fontSize: 12, cursor: 'pointer', padding: 0 }}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Scanner de QR Code */}
      <QrScannerModal
        open={scannerOpen}
        title={mode === 'korepay' ? 'Escanear tag KorePay' : 'Escanear carteira USDT'}
        onClose={() => setScannerOpen(false)}
        onScan={(raw) => {
          const clean = raw.trim();
          if (mode === 'korepay') {
            setUsernameInput(clean.replace(/^@+/, '').replace(/\s/g, ''));
          } else {
            const addr = clean.replace(/^(tron|solana|usdt):/i, '').split('?')[0].trim();
            setWalletAddress(addr);
            if (isValidTronAddress(addr)) setSelectedNetwork('tron');
            else if (isValidSolanaAddress(addr)) setSelectedNetwork('solana');
          }
        }}
      />
    </div>
  );
};
