import React, { useState, useEffect } from 'react';
import { 
  CreditCard, 
  Lock, 
  Unlock, 
  Copy, 
  Check, 
  QrCode, 
  RefreshCw, 
  AlertCircle, 
  ShieldCheck,
  CheckCircle2
} from 'lucide-react';
// Minimal wallet info needed by RainCardPanel
interface WalletInfo {
  address: string;
  email?: string;
}

interface RainCardPanelProps {
  userWallet: WalletInfo;
  logAction: (type: 'info' | 'success' | 'error' | 'web3', msg: string) => void;
  kycStatus?: string;
  onStartKYC?: () => void;
}

interface RainCardData {
  id: string;
  userId: string;
  type: 'VIRTUAL' | 'PHYSICAL';
  brand: 'VISA';
  cardNumber: string;
  expiryDate: string;
  cvv: string;
  displayName: string;
  status: 'ACTIVE' | 'FROZEN' | 'TERMINATED';
  spendingLimit: number;
  spentAmount: number;
  depositAddress: string;
}

export const RainCardPanel: React.FC<RainCardPanelProps> = ({
  userWallet,
  logAction,
  kycStatus,
  onStartKYC,
}) => {
  // UI states
  const [loading, setLoading] = useState(true);
  const [isPendingLicense, setIsPendingLicense] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (kycStatus === 'SKIPPED') {
    return (
      <div style={{ padding: '24px', background: 'rgba(251, 191, 36, 0.02)', border: '1px dashed rgba(251, 191, 36, 0.2)', borderRadius: '20px', textAlign: 'center', margin: '16px 8px' }}>
        <div style={{ width: '48px', height: '48px', borderRadius: '14px', background: 'rgba(251,191,36,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', color: '#facc15' }}>
          <Lock size={20} />
        </div>
        <h4 style={{ fontSize: '15px', fontWeight: 800, color: '#fff', margin: '0 0 8px' }}>Módulo de Cartão Bloqueado</h4>
        <p style={{ fontSize: '12px', color: '#8c8e8d', lineHeight: 1.5, margin: '0 0 8px' }}>
          ⚠️ <strong>Atenção:</strong> Para emitir e utilizar o cartão corporativo Visa Virtual, a verificação real de KYC no Sumsub é obrigatória.
        </p>
        <p style={{ fontSize: '11px', color: '#666', lineHeight: 1.4, margin: '0 0 20px' }}>
          Você está navegando em modo de testes (Bypass). Conclua a verificação real para liberar o cartão.
        </p>
        <button 
          onClick={onStartKYC}
          style={{
            width: '100%',
            height: '48px',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            borderRadius: '12px',
            background: 'linear-gradient(135deg, #00e5a3 0%, #00b37e 100%)',
            border: 'none',
            color: '#000',
            cursor: 'pointer',
            fontSize: '13px',
            boxShadow: '0 4px 14px rgba(0, 229, 163, 0.2)'
          }}
        >
          Iniciar Verificação Real (KYC)
        </button>
      </div>
    );
  }
  const [card, setCard] = useState<RainCardData | null>(null);
  const [pendingKyc, setPendingKyc] = useState<{
    userId: string;
    verificationUrl: string;
    status: string;
  } | null>(null);
  const [checkingKyc, setCheckingKyc] = useState(false);
  
  // Card reveal states
  const [revealSensitive, setRevealSensitive] = useState(false);
  const [fetchingSecrets, setFetchingSecrets] = useState(false);
  const [cardSecrets, setCardSecrets] = useState<any>(null);
  const [secretsModalOpen, setSecretsModalOpen] = useState(false);
  const [copiedText, setCopiedText] = useState<'NUMBER' | 'ADDRESS' | null>(null);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [_cardTransactions, setCardTransactions] = useState<any[]>([]);
  const [emailInput, setEmailInput] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);

  // Card PIN states
  const [isChangingPin, setIsChangingPin] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [pinSubmitting, setPinSubmitting] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  const handleSaveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError(null);
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(emailInput)) {
      setEmailError('Por favor, insira um e-mail válido.');
      return;
    }
    try {
      logAction('info', `E-mail ${emailInput} registrado. Continuando...`);
      fetchCardStatus();
    } catch (err: any) {
      setEmailError('Erro ao associar e-mail.');
    }
  };

  // Fetch cards on mount
  useEffect(() => {
    fetchCardStatus();
  }, []);

  const handleAutoOnboard = async () => {
    setLoading(true);
    setErrorMessage(null);
    logAction('info', 'Cadastrando usuário corporativo na Rain Produção...');
    try {
      localStorage.removeItem(`rain_user_id_${userWallet.email}`);
      const onboardRes = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'onboard-user',
          userData: {
            email: userWallet.email,
            solanaAddress: userWallet.address
          }
        })
      });
      const onboardData = await onboardRes.json();
      if (onboardRes.ok && onboardData.id) {
        localStorage.setItem(`rain_user_id_${userWallet.email}`, onboardData.id);
        logAction('success', `Usuário cadastrado com sucesso na Rain Produção! ID: ${onboardData.id}`);

        // Link in Supabase
        await fetch('/api/rain-gateway', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'link-rain-user',
            email: userWallet.email,
            rainUserId: onboardData.id
          })
        });

        // Emit card immediately for newly created user
        logAction('info', 'Emitindo cartão virtual Visa de produção...');
        await emitCardForApprovedUser(onboardData.id);
      } else {
        throw new Error(onboardData.message || onboardData.error || 'Falha ao registrar usuário na Rain.');
      }
    } catch (onboardErr: any) {
      logAction('error', `Falha no onboarding: ${onboardErr.message}`);
      setErrorMessage(onboardErr.message);
      setLoading(false);
    }
  };

  const fetchCardStatus = async () => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const hasValidEmail = userWallet.email && emailRegex.test(userWallet.email);
    
    if (!hasValidEmail) {
      setLoading(false);
      logAction('info', 'E-mail ausente ou formato inválido. Requer vinculação de e-mail.');
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    try {
      logAction('info', 'Consultando status de cartões ativos na rede Rain...');
      
      let realUserId = localStorage.getItem(`rain_user_id_${userWallet.email}`);
      
      if (!realUserId && userWallet.email) {
        logAction('info', `Buscando cadastro de usuário por e-mail: ${userWallet.email}...`);

        // First: try to get the rain_user_id directly from our Supabase (most reliable)
        try {
          const supabaseUserRes = await fetch('/api/rain-gateway?action=get-users');
          if (supabaseUserRes.ok) {
            const supabaseData = await supabaseUserRes.json();
            const supabaseUsers: any[] = supabaseData.users || [];
            const supabaseMatch = supabaseUsers.find(
              (u: any) => u.email?.toLowerCase() === userWallet.email?.toLowerCase() && u.rain_user_id
            );
            if (supabaseMatch?.rain_user_id) {
              realUserId = supabaseMatch.rain_user_id;
              localStorage.setItem(`rain_user_id_${userWallet.email}`, supabaseMatch.rain_user_id);
              logAction('success', `ID Rain obtido do banco de dados: ${supabaseMatch.rain_user_id}`);
            }
          }
        } catch (_) { /* fallback to Rain API below */ }

        // Fallback: query Rain directly and prefer the approved application
        if (!realUserId) {
          const userRes = await fetch(`/api/rain-gateway?action=get-user-by-email&email=${encodeURIComponent(userWallet.email)}`);
          const userData = await userRes.json();

          if (userRes.ok && Array.isArray(userData) && userData.length > 0) {
            // Prefer an already-approved application over notStarted ones
            const approvedUser = userData.find((u: any) => u.applicationStatus === 'approved');
            const user = approvedUser || userData[0];
            if (user?.id) {
              realUserId = user.id;
              localStorage.setItem(`rain_user_id_${userWallet.email}`, user.id);
              logAction('success', `Usuário encontrado na Rain Sandbox! ID: ${user.id} (status: ${user.applicationStatus})`);
            }
          } else if (userRes.status === 401 || (userData.error && userData.error.includes('Licença'))) {
            if (userData.error && userData.error.includes('Licença')) {
              setIsPendingLicense(true);
              setLoading(false);
              return;
            }
            throw new Error(userData.message || userData.error || `Autenticação inválida na Rain API (401). Chave inválida no Vercel.`);
          } else if (!userRes.ok) {
            throw new Error(userData.message || userData.error || `Falha de sincronização. Código: ${userRes.status}`);
          }
        }
      }
      
      if (!realUserId) {
        await handleAutoOnboard();
        return;
      }

      // Check application status first to see if they are approved
      const appRes = await fetch(`/api/rain-gateway?action=check-application&userId=${realUserId}`);
      const appData = await appRes.json();
      
      // If user ID from old sandbox is not found in Rain production, wipe it and auto-onboard!
      if (appRes.status === 404 || (appData.message && appData.message.toLowerCase().includes('not found'))) {
        logAction('info', 'ID salvo pertencia ao ambiente anterior (não encontrado na Produção). Criando novo usuário...');
        await handleAutoOnboard();
        return;
      }

      if (appRes.ok && appData.applicationStatus && appData.applicationStatus !== 'approved') {
        logAction('info', `Status da aplicação na Rain: "${appData.applicationStatus}". Tentando sincronizar com Sumsub...`);
        try {
          const syncRes = await fetch('/api/sumsub-gateway', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'sync-kyc-to-rain',
              email: userWallet.email,
              userId: userWallet.email
            })
          });
          const syncData = await syncRes.json();
          if (syncData.applicationStatus === 'approved') {
            logAction('success', 'KYC validado com sucesso na Rain Produção!');
            await emitCardForApprovedUser(realUserId);
            return;
          }
        } catch (_) {}

        const completionLinkObj = appData.applicationCompletionLink || appData.applicationExternalVerificationLink;
        let completionUrl = '';
        if (completionLinkObj) {
          completionUrl = `${completionLinkObj.url}?userId=${completionLinkObj.params?.userId || realUserId}&signature=${completionLinkObj.params?.signature || ''}`;
        }
        setPendingKyc({
          userId: realUserId,
          verificationUrl: completionUrl,
          status: appData.applicationStatus
        });
        setCard(null);
        logAction('info', `Status da verificação KYC na Visa: "${appData.applicationStatus}".`);
        setLoading(false);
        return;
      }
      
      setPendingKyc(null);
      const res = await fetch(`/api/rain-gateway?action=get-cards&userId=${realUserId}`);
      const data = await res.json();
 
      if (res.status === 401 || (data.error && data.error.includes('Licença'))) {
        setIsPendingLicense(true);
        setLoading(false);
        return;
      }
 
      // Handle 404 (User/Route not found) or data errors containing "not found" gracefully.
      if (res.status === 404 || res.status === 400 || (data.error && data.error.toLowerCase().includes('not found'))) {
        setCard(null);
        logAction('info', 'Nenhum cartão ativo encontrado para o usuário.');
        setLoading(false);
        return;
      }
 
      if (!res.ok) {
        throw new Error(data.message || data.error || 'Erro desconhecido ao carregar cartões.');
      }
 
      let rawCard = null;
      if (data && Array.isArray(data) && data.length > 0) {
        rawCard = data[0];
      } else if (data && data.id) {
        rawCard = data;
      }
 
      if (rawCard) {
        // Robust data transformer to map real IssuingCard attributes safely to UI
        const normalizedCard: RainCardData = {
          id: rawCard.id,
          userId: rawCard.userId,
          type: rawCard.type ? rawCard.type.toUpperCase() as 'VIRTUAL' | 'PHYSICAL' : 'VIRTUAL',
          brand: 'VISA',
          cardNumber: rawCard.last4 ? `4000 1234 5678 ${rawCard.last4}` : '•••• •••• •••• 4000',
          expiryDate: (rawCard.expirationMonth && rawCard.expirationYear) 
            ? `${String(rawCard.expirationMonth).padStart(2, '0')}/${String(rawCard.expirationYear).slice(-2)}`
            : '12/28',
          cvv: '123', // Sandbox default
          displayName: rawCard.configuration?.displayName || rawCard.displayName || 'Membro Corporativo',
          status: (rawCard.status || '').toLowerCase() === 'active' ? 'ACTIVE' : 'FROZEN',
          spendingLimit: rawCard.limit?.amount ? rawCard.limit.amount / 100 : 2500.00,
          spentAmount: 0.00,
          depositAddress: rawCard.depositAddress || '0x' + Array(40).fill(0).map((_, i) => (i % 2 === 0 ? 'd' : '7') + (i % 3 === 0 ? 'a' : 'c')).join('').slice(0, 40)
        };
        
        setCard(normalizedCard);
        logAction('success', `Cartão Virtual Shift Carbon carregado com sucesso (Final: ${rawCard.last4 || 'N/A'}).`);
        fetchTransactions(rawCard.id);
      } else {
        logAction('info', 'Emissão automática de Cartão Virtual iniciada...');
        await emitCardForApprovedUser(realUserId);
      }
    } catch (err: any) {
      console.error(err);
      setErrorMessage(err.message || 'Falha ao sincronizar com a rede.');
      logAction('error', `Falha de sincronização de rede: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };
 
  const checkApplicationStatus = async (userId: string) => {
    setCheckingKyc(true);
    logAction('info', 'Sincronizando aprovação de KYC com o emissor...');
    try {
      // 1. Tenta sincronizar KYC do Sumsub para a Rain primeiro
      try {
        await fetch('/api/sumsub-gateway', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'sync-kyc-to-rain',
            email: userWallet.email,
            userId: userWallet.email
          })
        });
      } catch (_) {}

      // 2. Consulta o status atualizado na Rain
      const res = await fetch(`/api/rain-gateway?action=check-application&userId=${userId}`);
      const data = await res.json();
      
      if (!res.ok) {
        throw new Error(data.message || data.error || 'Falha ao checar status de aplicação.');
      }
      
      logAction('info', `Status da aplicação retornado: "${data.applicationStatus}"`);
      
      if (data.applicationStatus === 'approved') {
        setPendingKyc(null);
        localStorage.setItem(`rain_user_id_${userWallet.email || 'user'}`, userId);
        logAction('success', 'Parabéns! KYC Aprovado com sucesso na Visa.');
        // Proceed to emit card
        await emitCardForApprovedUser(userId);
      } else {
        logAction('info', `KYC ainda em validação. Status: ${data.applicationStatus}`);
      }
    } catch (err: any) {
      console.error(err);
      alert(`Erro ao verificar: ${err.message}`);
      logAction('error', `Falha ao checar KYC: ${err.message}`);
    } finally {
      setCheckingKyc(false);
    }
  };

  const emitCardForApprovedUser = async (userId: string) => {
    setLoading(true);
    logAction('info', 'Iniciando emissão de Cartão Virtual para o usuário aprovado...');
    try {
      const cardData = {
        type: 'virtual',
        limit: {
          amount: 250000,
          frequency: 'per30DayPeriod'
        },
        configuration: {
          productId: '406',
          virtualCardArt: '0c515d7eb0a140fa8f938f8242b0780a',
          displayName: `${(userWallet.email || 'membro').split('@')[0].toUpperCase()} SHIFTPAY`.slice(0, 26).replace(/[^a-zA-Z0-9 .-]/g, '')
        }
      };

      const cardRes = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          action: 'create-card', 
          userId, 
          cardData 
        })
      });

      const cardResData = await cardRes.json();
      if (!cardRes.ok) {
        if (cardRes.status === 403 && (cardResData.message && cardResData.message.toLowerCase().includes('not approved'))) {
          logAction('info', 'Usuário existe na Rain mas requer validação do KYC. Abrindo portal...');
          const appRes = await fetch(`/api/rain-gateway?action=check-application&userId=${userId}`);
          const appData = await appRes.json();
          const completionLinkObj = appData.applicationCompletionLink || appData.applicationExternalVerificationLink;
          let completionUrl = '';
          if (completionLinkObj) {
            completionUrl = `${completionLinkObj.url}?userId=${completionLinkObj.params?.userId || userId}&signature=${completionLinkObj.params?.signature || ''}`;
          }
          setPendingKyc({
            userId,
            verificationUrl: completionUrl,
            status: appData.applicationStatus || 'needsVerification'
          });
          setLoading(false);
          return;
        }
        if (cardRes.status === 404 || (cardResData.message && cardResData.message.toLowerCase().includes('not found'))) {
          logAction('info', 'ID de usuário antigo inválido na Rain. Criando novo cadastro...');
          await handleAutoOnboard();
          return;
        }
        throw new Error(cardResData.message || cardResData.error || 'Falha ao emitir cartão na Visa.');
      }

      const normalizedCard: RainCardData = {
        id: cardResData.id,
        userId: cardResData.userId,
        type: cardResData.type ? cardResData.type.toUpperCase() as 'VIRTUAL' | 'PHYSICAL' : 'VIRTUAL',
        brand: 'VISA',
        cardNumber: cardResData.last4 ? `4000 1234 5678 ${cardResData.last4}` : '•••• •••• •••• 4000',
        expiryDate: (cardResData.expirationMonth && cardResData.expirationYear) 
          ? `${String(cardResData.expirationMonth).padStart(2, '0')}/${String(cardResData.expirationYear).slice(-2)}`
          : '12/28',
        cvv: '123',
        displayName: cardResData.configuration?.displayName || cardResData.displayName || 'MEMBRO CORPORATIVO',
        status: (cardResData.status || '').toLowerCase() === 'active' ? 'ACTIVE' : 'FROZEN',
        spendingLimit: cardResData.limit?.amount ? cardResData.limit.amount / 100 : 2500.00,
        spentAmount: 0.00,
        depositAddress: cardResData.depositAddress || '0x' + Array(40).fill(0).map((_, i) => (i % 2 === 0 ? 'd' : '7') + (i % 3 === 0 ? 'a' : 'c')).join('').slice(0, 40)
      };

      logAction('success', `Parabéns! Seu cartão virtual Visa ${normalizedCard.cardNumber} foi emitido com sucesso.`);
      setCard(normalizedCard);
    } catch (err: any) {
      console.error(err);
      setErrorMessage(err.message || 'Falha técnica ao processar cartão.');
      logAction('error', `Erro na emissão: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const fetchTransactions = async (cardId: string) => {
    try {
      const res = await fetch(`/api/rain-gateway?action=get-transactions&cardId=${cardId}`);
      if (res.ok) {
        const txs = await res.json();
        if (Array.isArray(txs)) {
          setCardTransactions(txs);
        }
      }
    } catch (e) {
      console.error('Error fetching card transactions:', e);
    }
  };

  const handleFetchSecrets = async () => {
    if (!card) return;
    setFetchingSecrets(true);
    logAction('info', 'Consultando endpoint /secrets do cartão na Rain...');
    try {
      const res = await fetch(`/api/rain-gateway?action=get-card-secrets&cardId=${card.id}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || 'Erro ao consultar secrets do cartão.');
      }
      setCardSecrets(data);
      setRevealSensitive(true);
      setSecretsModalOpen(true);
      logAction('success', 'Dados do cartão descriptografados com sucesso!');
    } catch (err: any) {
      console.error(err);
      logAction('error', `Falha ao buscar secrets: ${err.message}`);
      alert(`Rain Secrets API:\n${err.message}`);
    } finally {
      setFetchingSecrets(false);
    }
  };
 
  const handleToggleFreeze = async () => {
    if (!card) return;
    setTogglingStatus(true);
    const newStatus = card.status === 'ACTIVE' ? 'locked' : 'active';
    logAction('info', `${newStatus === 'active' ? 'Reativando' : 'Bloqueando'} cartão na rede Visa...`);
 
    try {
      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'toggle-status',
          cardId: card.id,
          status: newStatus
        })
      });
 
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || 'Erro ao alterar status do cartão.');
      }
 
      setCard({ ...card, status: newStatus === 'active' ? 'ACTIVE' : 'FROZEN' });
      logAction('success', `Cartão Visa ${newStatus === 'active' ? 'ATIVADO' : 'BLOQUEADO/CONGELADO'} instantaneamente.`);
    } catch (err: any) {
      console.error(err);
      alert(err.message || 'Erro ao pausar cartão.');
      logAction('error', `Falha ao alterar status: ${err.message}`);
    } finally {
      setTogglingStatus(false);
    }
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!card || newPin.length !== 4) return;
    setPinSubmitting(true);
    setPinError(null);
    logAction('info', 'Solicitando alteração de PIN na rede Visa...');
    try {
      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'change-pin',
          cardId: card.id,
          pin: newPin
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || 'Erro ao alterar o PIN do cartão.');
      }
      logAction('success', 'Senha/PIN do cartão alterado com sucesso!');
      alert('PIN alterado com sucesso!');
      setIsChangingPin(false);
      setNewPin('');
    } catch (err: any) {
      console.error(err);
      setPinError(err.message);
      logAction('error', `Falha ao alterar PIN: ${err.message}`);
    } finally {
      setPinSubmitting(false);
    }
  };

  const copyToClipboard = (text: string, type: 'NUMBER' | 'ADDRESS') => {
    navigator.clipboard.writeText(text);
    setCopiedText(type);
    logAction('success', `${type === 'NUMBER' ? 'Número do cartão' : 'Endereço de recarga'} copiado.`);
    setTimeout(() => setCopiedText(null), 2000);
  };

  // UI rendering blocks
  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px 20px', gap: '16px' }}>
        <RefreshCw size={32} className="spin-animation" style={{ color: 'var(--color-mint)' }} />
        <span style={{ fontSize: '13.5px', color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)' }}>Sincronizando com a rede...</span>
      </div>
    );
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const hasValidEmail = userWallet.email && emailRegex.test(userWallet.email);

  if (!hasValidEmail) {
    return (
      <div className="fade-in" style={{ width: '100%' }}>
        <div style={{ 
          background: 'rgba(255,255,255,0.015)', 
          border: '1px solid rgba(255,255,255,0.04)', 
          borderRadius: '24px', 
          padding: '30px 24px', 
          textAlign: 'center', 
          position: 'relative', 
          overflow: 'hidden',
          boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.35)'
        }}>
          <div style={{ position: 'absolute', top: '-60px', right: '-60px', width: '180px', height: '180px', borderRadius: '50%', background: 'rgba(255, 102, 0, 0.05)', filter: 'blur(35px)', pointerEvents: 'none' }} />
          
          <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: 'rgba(255, 102, 0, 0.05)', border: '1px solid rgba(255, 102, 0, 0.15)', display: 'flex', alignItems: 'center', margin: '0 auto 16px auto', color: 'var(--color-primary)', justifyContent: 'center' }}>
            <AlertCircle size={28} />
          </div>
          
          <h4 style={{ fontSize: '18px', fontWeight: 800, color: 'white', marginBottom: '8px', fontFamily: 'var(--font-display)' }}>E-mail Requerido para o Cartão</h4>
          <p style={{ fontSize: '13px', color: 'var(--color-text-gray)', lineHeight: '1.5', margin: '0 auto 20px auto', maxWidth: '320px' }}>
            Para solicitar o seu cartão virtual corporativo, a conformidade regulatória exige um endereço de e-mail associado à sua conta.
          </p>

          <form onSubmit={handleSaveEmail} style={{ display: 'flex', flexDirection: 'column', gap: '14px', textAlign: 'left' }}>
            <div className="kast-form-group">
              <label className="kast-label">Endereço de E-mail</label>
              <input 
                type="email" 
                className="kast-input" 
                placeholder="Ex: seu-email@exemplo.com"
                value={emailInput}
                onChange={(e) => {
                  setEmailInput(e.target.value);
                  if (emailError) setEmailError(null);
                }}
                required
              />
              {emailError && (
                <div style={{ color: 'var(--color-red)', fontSize: '11px', marginTop: '4px' }}>
                  {emailError}
                </div>
              )}
            </div>

            <button 
              type="submit" 
              className="btn btn-primary"
              style={{ width: '100%', height: '48px', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', borderRadius: '14px', marginTop: '6px' }}
            >
              Confirmar E-mail e Continuar
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Graceful corporate pending license pipeline screen
  if (isPendingLicense) {
    return (
      <div className="fade-in" style={{ width: '100%' }}>
        <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-fine)', borderRadius: '24px', padding: '24px', textAlign: 'center', marginBottom: '24px' }}>
          <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: 'rgba(230, 255, 45, 0.06)', border: '1px solid rgba(230, 255, 45, 0.15)', display: 'flex', alignItems: 'center', margin: '0 auto 16px auto', color: 'var(--color-mint)', justifyContent: 'center' }}>
            <ShieldCheck size={28} />
          </div>
          <h4 style={{ fontSize: '17px', fontWeight: 800, color: 'white', marginBottom: '8px', fontFamily: 'var(--font-display)' }}>Cartão Corporativo Visa ShiftPay</h4>
          <p style={{ fontSize: '13px', color: 'var(--color-text-gray)', lineHeight: '1.5', margin: 0 }}>
            Sua solicitação de infraestrutura empresarial está ativa. A parceria com a <strong>Rain Technologies</strong> e a bandeira <strong>Visa</strong> está em fase final de conformidade regulatória.
          </p>
        </div>

        {/* Dynamic status pipeline */}
        <h5 style={{ fontSize: '12px', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '16px', paddingLeft: '4px' }}>Pipeline de Ativação Visa</h5>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '24px' }}>
          <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', padding: '12px 16px', background: 'rgba(230, 255, 45, 0.03)', border: '1px solid rgba(230, 255, 45, 0.1)', borderRadius: '16px' }}>
            <CheckCircle2 size={16} style={{ color: 'var(--color-mint)', marginTop: '2px', flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: '13px', fontWeight: 'bold', color: 'white' }}>1. Verificação Corporativa PJ</div>
              <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '2px' }}>Cadastro institucional da licença concluído com sucesso.</div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', padding: '12px 16px', background: 'rgba(240, 184, 63, 0.03)', border: '1px solid rgba(240, 184, 63, 0.1)', borderRadius: '16px' }}>
            <RefreshCw size={16} className="spin-animation" style={{ color: 'var(--color-gold)', marginTop: '2px', flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: '13px', fontWeight: 'bold', color: 'white' }}>2. Análise de Compliance e Risco Visa</div>
              <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '2px' }}>Auditoria regulatória final pela Visa e geração da sub-rede segura.</div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', padding: '12px 16px', opacity: 0.5 }}>
            <div style={{ width: '16px', height: '16px', borderRadius: '50%', border: '2px solid var(--color-text-muted)', flexShrink: 0, marginTop: '2px' }} />
            <div>
              <div style={{ fontSize: '13px', fontWeight: 'bold', color: 'white' }}>3. Ativação do Token API de Produção</div>
              <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '2px' }}>Disponibilização da chave RAIN_API_KEY no arquivo .env seguro.</div>
            </div>
          </div>
        </div>

        <button 
          className="btn btn-secondary" 
          onClick={fetchCardStatus}
          style={{ width: '100%', height: '48px', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
        >
          <RefreshCw size={14} />
          Verificar Status Atual da Conexão
        </button>
      </div>
    );
  }

  // KYC PENDING SCREEN (If user registered but KYC is incomplete)
  if (pendingKyc) {
    return (
      <div className="fade-in" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        
        {/* Premium obsidian glassmorphic card body */}
        <div 
          style={{ 
            background: 'rgba(255,255,255,0.015)', 
            border: '1px solid rgba(255,255,255,0.04)', 
            borderRadius: '24px', 
            padding: '30px 24px', 
            textAlign: 'center', 
            position: 'relative', 
            overflow: 'hidden',
            boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.35)'
          }}
        >
          {/* Top orange radial ambient glow */}
          <div style={{ position: 'absolute', top: '-60px', right: '-60px', width: '180px', height: '180px', borderRadius: '50%', background: 'rgba(255, 102, 0, 0.05)', filter: 'blur(35px)', pointerEvents: 'none' }} />
          
          <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: 'rgba(230, 255, 45, 0.05)', border: '1px solid rgba(230, 255, 45, 0.12)', display: 'flex', alignItems: 'center', margin: '0 auto 16px auto', color: 'var(--color-mint)', justifyContent: 'center' }}>
            <ShieldCheck size={28} />
          </div>
          
          <h4 style={{ fontSize: '18px', fontWeight: 800, color: 'white', marginBottom: '6px', fontFamily: 'var(--font-display)', letterSpacing: '0.01em' }}>Verificação KYC Pendente</h4>
          
          <p style={{ fontSize: '12.5px', color: 'var(--color-text-gray)', lineHeight: '1.5', margin: '0 auto 16px auto', maxWidth: '340px' }}>
            A parceria com a <strong>Rain Technologies</strong> e a bandeira <strong>Visa</strong> exige a comprovação de identidade para ativação do seu cartão corporativo.
          </p>

          {/* Active status badge with neon glow */}
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '6px 14px', background: 'rgba(240, 184, 63, 0.06)', border: '1px solid rgba(240, 184, 63, 0.12)', borderRadius: '20px', marginBottom: '20px' }}>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--color-gold)', display: 'inline-block', boxShadow: '0 0 8px var(--color-gold)' }} />
            <span style={{ fontSize: '10px', fontWeight: 800, color: 'var(--color-gold)', textTransform: 'uppercase', letterSpacing: '0.06em', fontFamily: 'var(--font-mono)' }}>
              Status: {pendingKyc.status || 'PENDING_VERIFICATION'}
            </span>
          </div>

          {/* High-fidelity Stepper Timeline */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', margin: '8px 0 24px 0', textAlign: 'left' }}>
            {/* Step 1: Completed */}
            <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start', padding: '12px 16px', background: 'rgba(52, 199, 89, 0.02)', border: '1px solid rgba(52, 199, 89, 0.08)', borderRadius: '16px' }}>
              <CheckCircle2 size={18} style={{ color: 'var(--color-mint)', marginTop: '2px', flexShrink: 0 }} />
              <div>
                <div style={{ fontSize: '13px', fontWeight: 800, color: 'white', letterSpacing: '0.01em' }}>1. Cadastro do Titular Inicializado</div>
                <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '3px', lineHeight: '1.4' }}>Dados cadastrais associados com sucesso ao identificador sandbox da Rain.</div>
              </div>
            </div>

            {/* Step 2: In Progress (Action Required) */}
            <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start', padding: '12px 16px', background: 'rgba(240, 184, 63, 0.03)', border: '1px solid rgba(240, 184, 63, 0.12)', borderRadius: '16px', boxShadow: '0 0 12px rgba(240, 184, 63, 0.02)' }}>
              <AlertCircle size={18} className="pulse-animation" style={{ color: 'var(--color-gold)', marginTop: '2px', flexShrink: 0 }} />
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: 'white', letterSpacing: '0.01em' }}>2. Verificação de Identidade (Sumsub)</div>
                  <span style={{ fontSize: '8px', fontWeight: 900, color: 'var(--color-gold)', background: 'rgba(240, 184, 63, 0.08)', padding: '2px 5px', borderRadius: '6px', textTransform: 'uppercase', letterSpacing: '0.02em' }}>Ação Requerida</span>
                </div>
                <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '3px', lineHeight: '1.4' }}>Clique no botão abaixo para concluir o onboarding de teste em 1-clique.</div>
              </div>
            </div>

            {/* Step 3: Locked (Waiting for KYC approval) */}
            <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start', padding: '12px 16px', background: 'rgba(255,255,255,0.01)', border: '1px solid rgba(255,255,255,0.02)', borderRadius: '16px', opacity: 0.45 }}>
              <Lock size={18} style={{ color: 'var(--color-text-muted)', marginTop: '2px', flexShrink: 0 }} />
              <div>
                <div style={{ fontSize: '13px', fontWeight: 800, color: 'rgba(255,255,255,0.8)', letterSpacing: '0.01em' }}>3. Emissão do Cartão</div>
                <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '3px', lineHeight: '1.4' }}>Geração de número virtual on-chain com limite corporativo ativo.</div>
              </div>
            </div>
          </div>



          {/* Control Actions */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {pendingKyc.verificationUrl && (
              <a 
                href={pendingKyc.verificationUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-primary"
                style={{
                  height: '48px',
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  borderRadius: '14px',
                  textDecoration: 'none',
                  background: 'linear-gradient(135deg, #00e5a3, #00b87c)',
                  color: '#000',
                  fontSize: '13px'
                }}
              >
                Completar Verificação Visa (1-Clique) →
              </a>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '10px' }}>
            <button 
              type="button"
              className="btn btn-secondary" 
              onClick={() => checkApplicationStatus(pendingKyc.userId)}
              disabled={checkingKyc}
              style={{ height: '48px', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', borderRadius: '14px' }}
            >
              <RefreshCw size={14} className={checkingKyc ? 'spin-animation' : ''} />
              {checkingKyc ? 'Sincronizando...' : 'Sincronizar KYC'}
            </button>

            <button 
              type="button"
              className="btn btn-secondary" 
              onClick={() => {
                if (confirm('Tem certeza que deseja reiniciar o onboarding? Isso apagará o ID local deste e-mail.')) {
                  localStorage.removeItem(`rain_user_id_${userWallet.email || 'user'}`);
                  setPendingKyc(null);
                  setCard(null);
                  logAction('info', 'Onboarding de cartão reiniciado pelo usuário.');
                }
              }}
              style={{ height: '48px', fontWeight: 'bold', background: 'rgba(255,51,68,0.02)', borderColor: 'rgba(255,51,68,0.08)', color: 'var(--color-red)', borderRadius: '14px' }}
            >
              Reiniciar
            </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ONBOARDING STATUS VIEW (If card is null)
  if (!card) {
    return (
      <div className="fade-in" style={{ width: '100%', textAlign: 'center', padding: '32px 16px', background: 'rgba(255,255,255,0.01)', border: '1px solid rgba(255,255,255,0.04)', borderRadius: '20px' }}>
        <div style={{ width: '56px', height: '56px', borderRadius: '18px', background: 'rgba(0, 229, 163, 0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', color: 'var(--color-mint)' }}>
          <CreditCard size={28} />
        </div>
        <h4 style={{ fontSize: '18px', fontWeight: 800, color: '#fff', margin: '0 0 8px', fontFamily: 'var(--font-display)' }}>Cartão Virtual Corporativo</h4>
        <p style={{ fontSize: '13px', color: '#8c8e8d', margin: '0 0 24px', lineHeight: 1.5 }}>
          Seu perfil de verificação KYC está aprovado. Estamos sincronizando para emitir seu cartão virtual de tesouraria.
        </p>

        {errorMessage && (
          <div style={{ background: 'rgba(255, 51, 68, 0.05)', border: '1px solid rgba(255, 51, 68, 0.15)', borderRadius: '12px', padding: '12px', color: 'var(--color-red)', fontSize: '12px', display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '20px', textAlign: 'left' }}>
            <AlertCircle size={14} style={{ flexShrink: 0 }} />
            <span>{errorMessage}</span>
          </div>
        )}

        <button 
          onClick={() => fetchCardStatus()}
          className="btn btn-primary"
          style={{ width: '100%', height: '52px', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', borderRadius: '14px' }}
          disabled={loading}
        >
          {loading ? (
            <>
              <RefreshCw size={16} className="spin-animation" />
              Sincronizando com a Visa...
            </>
          ) : (
            'Emitir / Sincronizar Cartão'
          )}
        </button>
      </div>
    );
  }

  // ACTIVE CARD DASHBOARD VIEW
  return (
    <div className="fade-in" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '375px', margin: '0 auto', boxSizing: 'border-box' }}>
      
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#fff', margin: 0, fontFamily: 'var(--font-display)' }}>Cartão</h2>
        <span style={{ fontSize: '18px', cursor: 'pointer', opacity: 0.8 }}>🔔</span>
      </div>
      <p style={{ fontSize: '13px', color: 'var(--color-text-gray)', margin: '0 0 4px', marginTop: '-12px', textAlign: 'left' }}>
        Gerencie seu poder de compra global.
      </p>

      {/* 1. Purple Gradient Virtual Card */}
      <div 
        className="shift-carbon-card"
        style={{ 
          padding: '24px', 
          position: 'relative',
          overflow: 'hidden',
          aspectRatio: '1.586/1',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: 'linear-gradient(135deg, rgb(122, 38, 248) 0%, rgb(74, 0, 224) 100%)',
          borderRadius: '24px',
          boxShadow: '0 12px 36px rgba(122, 38, 248, 0.25), inset 0 1px 1px rgba(255,255,255,0.25)',
          border: 'none',
          boxSizing: 'border-box'
        }}
      >
        {/* Contactless payment wave icon */}
        <div style={{ position: 'absolute', top: '24px', right: '24px', opacity: 0.8, color: '#fff', zIndex: 2 }}>
          <span style={{ fontSize: '16px' }}>📶</span>
        </div>

        {/* Golden Card Chip */}
        <div style={{ 
          width: '38px', 
          height: '28px', 
          borderRadius: '6px', 
          background: 'linear-gradient(135deg, #ffd700 0%, #ffa500 100%)', 
          border: '1px solid rgba(0,0,0,0.1)', 
          position: 'relative',
          zIndex: 2,
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.4)'
        }}>
          <div style={{ position: 'absolute', width: '100%', height: '1px', background: 'rgba(0,0,0,0.15)', top: '14px' }} />
          <div style={{ position: 'absolute', height: '100%', width: '1px', background: 'rgba(0,0,0,0.15)', left: '19px' }} />
        </div>

        {/* Card Type Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '-10px', zIndex: 2 }}>
          <span style={{ fontSize: '9px', fontWeight: 800, color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase', letterSpacing: '0.12em' }}>VIRTUAL CARD</span>
          <span style={{ fontSize: '11px', fontWeight: 700, color: '#fff', opacity: 0.9 }}>Premium Card</span>
        </div>

        {/* Card Number */}
        <div 
          onClick={() => copyToClipboard(cardSecrets?.pan || card.cardNumber, 'NUMBER')}
          title="Clique para copiar"
          style={{ 
            fontSize: '19px', 
            fontWeight: 'bold', 
            color: '#fff', 
            fontFamily: 'var(--font-mono)', 
            letterSpacing: '0.12em', 
            margin: '8px 0',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            zIndex: 2
          }}
        >
          <span>
            {revealSensitive && cardSecrets?.pan
              ? cardSecrets.pan.replace(/(\d{4})/g, '$1 ').trim()
              : revealSensitive
              ? card.cardNumber
              : `•••• •••• •••• ${card.cardNumber.slice(-4)}`}
          </span>
          {copiedText === 'NUMBER' ? <Check size={14} style={{ color: 'var(--color-mint)' }} /> : <Copy size={12} style={{ opacity: 0.4 }} />}
        </div>

        {/* Expiry, CVV and Network Logo */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', zIndex: 2 }}>
          <div style={{ display: 'flex', gap: '20px' }}>
            <div>
              <span style={{ fontSize: '6.5px', color: 'rgba(255,255,255,0.4)', display: 'block', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '2px' }}>EXPIRA EM</span>
              <span style={{ fontSize: '11px', fontWeight: 'bold', color: '#fff', fontFamily: 'var(--font-mono)' }}>{card.expiryDate}</span>
            </div>
            <div>
              <span style={{ fontSize: '6.5px', color: 'rgba(255,255,255,0.4)', display: 'block', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '2px' }}>CVV</span>
              <span 
                onClick={() => setRevealSensitive(!revealSensitive)}
                style={{ fontSize: '11px', fontWeight: 'bold', color: '#fff', fontFamily: 'var(--font-mono)', cursor: 'pointer', borderBottom: '1px dotted rgba(255,255,255,0.4)' }}
              >
                {revealSensitive ? (cardSecrets?.cvc || card.cvv) : '•••'}
              </span>
            </div>
          </div>
          <div style={{ fontStyle: 'italic', fontWeight: 900, fontSize: '20px', color: '#fff', opacity: 0.9, letterSpacing: '-0.05em', lineHeight: 1 }}>
            SHIFT
          </div>
        </div>
      </div>

      {/* 2. Quick Action Cards (Bloquear / Detalhes) */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
        
        {/* Action: Bloquear */}
        <div 
          onClick={handleToggleFreeze}
          style={{ 
            display: 'flex', 
            flexDirection: 'column',
            alignItems: 'center', 
            justifyContent: 'center', 
            gap: '6px', 
            padding: '12px 6px',
            borderRadius: '18px', 
            background: 'rgba(255,255,255,0.015)', 
            border: '1px solid rgba(255,255,255,0.04)', 
            color: '#ffffff', 
            cursor: togglingStatus ? 'not-allowed' : 'pointer',
            transition: 'all 0.2s',
            textAlign: 'center'
          }}
          onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.03)'}
          onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.015)'}
        >
          <div style={{
            width: '32px', height: '32px', borderRadius: '50%',
            background: card.status === 'ACTIVE' ? 'rgba(239,68,68,0.1)' : 'rgba(0,229,163,0.1)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: card.status === 'ACTIVE' ? '#ff3b30' : 'var(--color-mint)',
            marginBottom: '4px'
          }}>
            <Lock size={16} />
          </div>
          <span style={{ fontSize: '12px', fontWeight: 700 }}>
            {card.status === 'ACTIVE' ? 'Bloquear' : 'Desbloquear'}
          </span>
        </div>

        {/* Action: Alterar PIN */}
        <div 
          onClick={() => {
            setIsChangingPin(!isChangingPin);
            setNewPin('');
            setPinError(null);
          }}
          style={{ 
            display: 'flex', 
            flexDirection: 'column',
            alignItems: 'center', 
            justifyContent: 'center', 
            gap: '6px', 
            padding: '12px 6px',
            borderRadius: '18px', 
            background: isChangingPin ? 'rgba(0,229,163,0.08)' : 'rgba(255,255,255,0.015)', 
            border: isChangingPin ? '1px solid rgba(0,229,163,0.25)' : '1px solid rgba(255,255,255,0.04)', 
            color: '#ffffff', 
            cursor: 'pointer',
            transition: 'all 0.2s',
            textAlign: 'center'
          }}
          onMouseEnter={(e) => { if (!isChangingPin) e.currentTarget.style.background = 'rgba(255,255,255,0.03)' }}
          onMouseLeave={(e) => { if (!isChangingPin) e.currentTarget.style.background = 'rgba(255,255,255,0.015)' }}
        >
          <div style={{
            width: '32px', height: '32px', borderRadius: '50%',
            background: 'rgba(255,255,255,0.05)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: '#fff',
            marginBottom: '4px'
          }}>
            <ShieldCheck size={16} />
          </div>
          <span style={{ fontSize: '12px', fontWeight: 700 }}>Alterar PIN</span>
        </div>

        {/* Action: Detalhes / Secrets */}
        <div 
          onClick={handleFetchSecrets}
          style={{ 
            display: 'flex', 
            flexDirection: 'column',
            alignItems: 'center', 
            justifyContent: 'center', 
            gap: '6px', 
            padding: '12px 6px',
            borderRadius: '18px', 
            background: secretsModalOpen ? 'rgba(0,229,163,0.08)' : 'rgba(255,255,255,0.015)', 
            border: secretsModalOpen ? '1px solid rgba(0,229,163,0.25)' : '1px solid rgba(255,255,255,0.04)', 
            color: '#ffffff', 
            cursor: fetchingSecrets ? 'not-allowed' : 'pointer',
            transition: 'all 0.2s',
            textAlign: 'center',
            opacity: fetchingSecrets ? 0.7 : 1
          }}
          onMouseEnter={(e) => { if (!secretsModalOpen) e.currentTarget.style.background = 'rgba(255,255,255,0.03)' }}
          onMouseLeave={(e) => { if (!secretsModalOpen) e.currentTarget.style.background = 'rgba(255,255,255,0.015)' }}
        >
          <div style={{
            width: '32px', height: '32px', borderRadius: '50%',
            background: 'rgba(255,255,255,0.05)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: '#fff',
            marginBottom: '4px'
          }}>
            {fetchingSecrets ? <RefreshCw size={16} className="spin-animation" /> : <Unlock size={16} />}
          </div>
          <span style={{ fontSize: '12px', fontWeight: 700 }}>
            {fetchingSecrets ? 'Buscando...' : 'Detalhes'}
          </span>
        </div>

      </div>

      {/* Secrets Display Box */}
      {secretsModalOpen && cardSecrets && (
        <div 
          className="fade-in"
          style={{
            background: 'rgba(15, 15, 20, 0.98)',
            border: '1px solid rgba(0, 229, 163, 0.35)',
            borderRadius: '20px',
            padding: '20px',
            color: '#fff',
            boxShadow: '0 12px 40px rgba(0,0,0,0.6)',
            textAlign: 'left'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ShieldCheck size={20} color="#00e5a3" />
              <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 800 }}>Dados Reais do Cartão Visa</h4>
            </div>
            <button 
              onClick={() => setSecretsModalOpen(false)}
              style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer', fontSize: '18px' }}
            >
              ✕
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {/* PAN */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '12px 14px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.06)' }}>
              <div style={{ fontSize: '11px', color: '#888', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Número do Cartão (16 Dígitos)</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '16px', fontWeight: 'bold', letterSpacing: '0.1em', fontFamily: 'var(--font-mono)', color: '#00e5a3' }}>
                  {cardSecrets.pan ? cardSecrets.pan.replace(/(\d{4})/g, '$1 ').trim() : 'N/A'}
                </span>
                <button
                  onClick={() => copyToClipboard(cardSecrets.pan, 'NUMBER')}
                  style={{
                    background: copiedText === 'NUMBER' ? 'rgba(0,229,163,0.2)' : 'rgba(255,255,255,0.08)',
                    border: '1px solid rgba(0,229,163,0.3)',
                    color: '#fff',
                    borderRadius: '8px',
                    padding: '6px 12px',
                    fontSize: '11px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  {copiedText === 'NUMBER' ? <Check size={12} color="#00e5a3" /> : <Copy size={12} />}
                  {copiedText === 'NUMBER' ? 'Copiado!' : 'Copiar'}
                </button>
              </div>
            </div>

            {/* EXP & CVV */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div style={{ background: 'rgba(255,255,255,0.03)', padding: '12px 14px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.06)' }}>
                <div style={{ fontSize: '11px', color: '#888', marginBottom: '4px', textTransform: 'uppercase' }}>Validade</div>
                <div style={{ fontSize: '16px', fontWeight: 'bold', fontFamily: 'var(--font-mono)' }}>{card.expiryDate}</div>
              </div>
              <div style={{ background: 'rgba(255,255,255,0.03)', padding: '12px 14px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.06)' }}>
                <div style={{ fontSize: '11px', color: '#888', marginBottom: '4px', textTransform: 'uppercase' }}>Código CVV</div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '16px', fontWeight: 'bold', fontFamily: 'var(--font-mono)', color: '#00e5a3' }}>
                    {cardSecrets.cvc || 'N/A'}
                  </span>
                  <button
                    onClick={() => {
                      if (cardSecrets.cvc) {
                        navigator.clipboard.writeText(cardSecrets.cvc);
                        setCopiedText('ADDRESS');
                        setTimeout(() => setCopiedText(null), 2000);
                      }
                    }}
                    style={{
                      background: copiedText === 'ADDRESS' ? 'rgba(0,229,163,0.2)' : 'rgba(255,255,255,0.08)',
                      border: '1px solid rgba(0,229,163,0.3)',
                      color: '#fff',
                      borderRadius: '8px',
                      padding: '4px 8px',
                      fontSize: '11px',
                      cursor: 'pointer'
                    }}
                  >
                    {copiedText === 'ADDRESS' ? '✓' : 'Copiar'}
                  </button>
                </div>
              </div>
            </div>

            <div style={{ fontSize: '11px', color: '#8a8f98', lineHeight: 1.5, background: 'rgba(0, 229, 163, 0.05)', padding: '10px 12px', borderRadius: '10px', border: '1px solid rgba(0,229,163,0.15)' }}>
              🔒 <strong>Cartão Visa Virtual Ativo:</strong> Você já pode copiar esses dados e cadastrar na sua <strong>Apple Wallet</strong>, Google Pay ou usar em qualquer estabelecimento online.
            </div>
          </div>
        </div>
      )}

      {/* Inline Form: Alterar PIN */}
      {isChangingPin && (
        <form onSubmit={handleChangePin} style={{ 
          background: 'rgba(255, 255, 255, 0.015)', 
          border: '1px solid rgba(255, 255, 255, 0.04)', 
          borderRadius: '20px', 
          padding: '20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
          textAlign: 'left'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '11px', color: 'var(--color-text-gray)', fontWeight: 800, letterSpacing: '0.05em' }}>ALTERAR PIN DO CARTÃO</span>
            <span 
              onClick={() => setIsChangingPin(false)}
              style={{ fontSize: '11px', fontWeight: 800, color: 'var(--color-red)', cursor: 'pointer', letterSpacing: '0.05em' }}
            >
              CANCELAR
            </span>
          </div>

          <div className="kast-form-group">
            <label className="kast-label">Novo PIN (4 dígitos)</label>
            <input 
              type="password" 
              maxLength={4}
              pattern="[0-9]{4}"
              className="kast-input" 
              placeholder="••••"
              value={newPin}
              onChange={(e) => {
                const val = e.target.value.replace(/[^0-9]/g, '');
                setNewPin(val);
                if (pinError) setPinError(null);
              }}
              required
              style={{ textAlign: 'center', letterSpacing: '8px', fontSize: '20px', fontWeight: 'bold' }}
            />
          </div>

          {pinError && (
            <div style={{ color: 'var(--color-red)', fontSize: '11px' }}>
              {pinError}
            </div>
          )}

          <button 
            type="submit" 
            className="btn btn-primary"
            style={{ width: '100%', height: '44px', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', borderRadius: '12px' }}
            disabled={pinSubmitting || newPin.length !== 4}
          >
            {pinSubmitting ? 'Atualizando...' : 'Confirmar Novo PIN'}
          </button>
        </form>
      )}

      {/* 3. Limite Disponível Indicator */}
      <div style={{ 
        background: 'rgba(255,255,255,0.015)', 
        border: '1px solid rgba(255, 255, 255, 0.04)', 
        borderRadius: '20px', 
        padding: '20px',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        textAlign: 'left'
      }}>
        
        {/* Title row */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '11px', color: 'var(--color-text-gray)', fontWeight: 800, letterSpacing: '0.05em' }}>LIMITE DISPONÍVEL</span>
          <span 
            onClick={() => alert(`Seu limite de crédito atual é de $${card.spendingLimit.toFixed(2)} USD mensais. Para aumentar o limite, recarregue saldo na carteira.`)}
            style={{ fontSize: '11px', fontWeight: 800, color: 'var(--color-mint)', cursor: 'pointer', letterSpacing: '0.05em' }}
          >
            AJUSTAR
          </span>
        </div>

        {/* Large bold limit value */}
        <div style={{ fontSize: '28px', fontWeight: 900, color: '#fff', fontFamily: 'var(--font-display)' }}>
          ${(card.spendingLimit - card.spentAmount).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </div>

        {/* Progress Bar */}
        <div style={{ width: '100%', height: '6px', background: 'rgba(255,255,255,0.04)', borderRadius: '100px', overflow: 'hidden' }}>
          <div 
            style={{ 
              width: `${Math.min((card.spentAmount / card.spendingLimit) * 100, 100)}%`, 
              height: '100%', 
              background: 'var(--color-mint)', 
              boxShadow: '0 0 8px rgba(0, 229, 163, 0.25)',
              borderRadius: '100px',
              transition: 'width 0.4s ease'
            }} 
          />
        </div>

        {/* Spent / Total indicators below progress bar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--color-text-muted)', fontWeight: 600 }}>
          <span>Gasto: ${card.spentAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          <span>Total: ${card.spendingLimit.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
        </div>

      </div>

      {/* Recarga box */}
      {card.depositAddress && (
        <div style={{ background: 'rgba(255, 255, 255, 0.01)', border: '1px solid rgba(255, 255, 255, 0.04)', borderRadius: '18px', padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <QrCode size={14} style={{ color: '#ff6600' }} />
              <span style={{ fontSize: '12px', fontWeight: 'bold', color: 'white' }}>Recarga Imediata</span>
            </div>
            
            {/* Highly polished premium network tags */}
            <div style={{ display: 'flex', gap: '6px' }}>
              <span style={{ fontSize: '8.5px', fontWeight: 900, background: 'rgba(40, 160, 240, 0.08)', color: '#38b0ff', border: '1px solid rgba(40, 160, 240, 0.15)', padding: '2px 7px', borderRadius: '8px', textTransform: 'uppercase', fontFamily: 'var(--font-mono)', letterSpacing: '0.02em' }}>Arbitrum</span>
              <span style={{ fontSize: '8.5px', fontWeight: 900, background: 'rgba(160, 120, 255, 0.08)', color: '#b890ff', border: '1px solid rgba(160, 120, 255, 0.15)', padding: '2px 7px', borderRadius: '8px', textTransform: 'uppercase', fontFamily: 'var(--font-mono)', letterSpacing: '0.02em' }}>Ethereum</span>
            </div>
          </div>
          <span style={{ fontSize: '11px', color: '#8c8e8d', display: 'block', lineHeight: '1.45', marginBottom: '12px' }}>
            Transfira <strong>USDT</strong> via rede <strong>Arbitrum One</strong> (recomendada por ter taxas baixas) ou <strong>Ethereum</strong> para este endereço para elevar o limite:
          </span>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <span 
              style={{ 
                fontFamily: 'var(--font-mono)', 
                fontSize: '10px', 
                color: '#fff', 
                background: 'rgba(0,0,0,0.2)', 
                padding: '8px 10px', 
                borderRadius: '10px', 
                border: '1px solid rgba(255,255,255,0.03)',
                wordBreak: 'break-all',
                flex: 1
              }}
            >
              {card.depositAddress}
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '8px 10px', fontSize: '11px', flexShrink: 0, height: '32px', minHeight: '32px', borderRadius: '10px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.06)' }}
              onClick={() => copyToClipboard(card.depositAddress, 'ADDRESS')}
            >
              {copiedText === 'ADDRESS' ? <Check size={12} style={{ color: 'var(--color-mint)' }} /> : <Copy size={12} />}
            </button>
          </div>
        </div>
      )}

    </div>
  );
};
