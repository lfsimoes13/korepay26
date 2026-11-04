import React, { useState, useEffect } from 'react';
import { 
  CreditCard, 
  Lock, 
  Unlock, 
  Copy, 
  Check, 
  RefreshCw, 
  AlertCircle, 
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  Sparkles
} from 'lucide-react';
import { CardSkeleton } from './Skeletons';
// Minimal wallet info needed by RainCardPanel
interface WalletInfo {
  address: string;
  email?: string;
  username?: string;
  fullName?: string;
}

interface RainCardPanelProps {
  userWallet: WalletInfo;
  logAction: (type: 'info' | 'success' | 'error' | 'web3', msg: string) => void;
  kycStatus?: string;
  onStartKYC?: () => void;
  onBack?: () => void;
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
  depositAddress?: string;
}

export const RainCardPanel: React.FC<RainCardPanelProps> = ({
  userWallet,
  logAction,
  kycStatus,
  onStartKYC,
  onBack,
}) => {
  // UI states
  const [loading, setLoading] = useState(true);
  const [isPendingLicense, setIsPendingLicense] = useState(false);
  const [cardTheme, setCardTheme] = useState<'flame' | 'silver'>('flame');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (kycStatus !== 'APPROVED') {
    return (
      <div style={{ padding: '24px', background: 'rgba(251, 191, 36, 0.02)', border: '1px dashed rgba(251, 191, 36, 0.2)', borderRadius: '20px', textAlign: 'center', margin: '16px 8px' }}>
        <div style={{ width: '48px', height: '48px', borderRadius: '14px', background: 'rgba(251,191,36,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', color: '#facc15' }}>
          <Lock size={20} />
        </div>
        <h4 style={{ fontSize: '15px', fontWeight: 800, color: '#fff', margin: '0 0 8px' }}>Módulo de Cartão Bloqueado</h4>
        <p style={{ fontSize: '12px', color: '#8c8e8d', lineHeight: 1.5, margin: '0 0 8px' }}>
          ⚠️ <strong>Atenção:</strong> Para emitir e utilizar o Cartão Visa Virtual, a comprovação oficial de identidade é obrigatória.
        </p>
        <p style={{ fontSize: '11px', color: '#666', lineHeight: 1.4, margin: '0 0 20px' }}>
          Conclua a verificação oficial de identidade (KYC) para liberar a emissão do seu cartão Visa Corporativo.
        </p>
        <button 
          onClick={onStartKYC}
          className="fintech-btn-primary"
          style={{
            width: '100%',
            height: '50px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            fontSize: '14px',
            cursor: 'pointer'
          }}
        >
          Iniciar Verificação de Identidade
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
  const [copiedText, setCopiedText] = useState<'NUMBER' | 'ADDRESS' | 'NAME' | 'EXP' | 'CVV' | null>(null);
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
    logAction('info', 'Cadastrando titular no emissor Visa...');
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
        logAction('success', `Titular cadastrado com sucesso no emissor Visa! ID: ${onboardData.id}`);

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
        throw new Error(onboardData.message || onboardData.error || 'Falha ao registrar titular no emissor Visa.');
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
      logAction('info', 'Consultando status de cartões ativos no emissor Visa...');
      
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
      let appRes = await fetch(`/api/rain-gateway?action=check-application&userId=${realUserId}`);
      let appData = await appRes.json();
      
      // Se o ID salvo não estiver aprovado, busca na Rain se o usuário já possui outra aplicação APROVADA
      if (appRes.ok && appData.applicationStatus && appData.applicationStatus !== 'approved' && userWallet.email) {
        try {
          const userRes = await fetch(`/api/rain-gateway?action=get-user-by-email&email=${encodeURIComponent(userWallet.email)}`);
          const userData = await userRes.json();
          if (userRes.ok && Array.isArray(userData)) {
            const approvedUser = userData.find((u: any) => u.applicationStatus === 'approved');
            if (approvedUser && approvedUser.id && approvedUser.id !== realUserId) {
              realUserId = approvedUser.id;
              localStorage.setItem(`rain_user_id_${userWallet.email}`, approvedUser.id);
              fetch('/api/rain-gateway', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'link-rain-user', email: userWallet.email, rainUserId: approvedUser.id })
              }).catch(() => {});
              appRes = await fetch(`/api/rain-gateway?action=check-application&userId=${realUserId}`);
              appData = await appRes.json();
            }
          }
        } catch (_) {}
      }

      if (!realUserId) {
        await handleAutoOnboard();
        return;
      }

      // If user ID from old sandbox is not found in Rain production, wipe it and auto-onboard!
      if (appRes.status === 404 || (appData.message && appData.message.toLowerCase().includes('not found'))) {
        logAction('info', 'ID salvo pertencia ao ambiente anterior (não encontrado na Produção). Criando novo usuário...');
        await handleAutoOnboard();
        return;
      }

      if (appRes.ok && appData.applicationStatus && appData.applicationStatus !== 'approved') {
        logAction('info', `Status da solicitação: "${appData.applicationStatus}". Sincronizando verificação de conformidade...`);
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
          cardNumber: rawCard.last4 ? `•••• •••• •••• ${rawCard.last4}` : '•••• •••• •••• ••••',
          expiryDate: (rawCard.expirationMonth && rawCard.expirationYear) 
            ? `${String(rawCard.expirationMonth).padStart(2, '0')}/${String(rawCard.expirationYear).slice(-2)}`
            : '--/--',
          cvv: '•••',
          displayName: rawCard.configuration?.displayName || rawCard.displayName || 'Membro Corporativo',
          status: (rawCard.status || '').toLowerCase() === 'active' ? 'ACTIVE' : 'FROZEN',
          spendingLimit: rawCard.limit?.amount ? rawCard.limit.amount / 100 : 2500.00,
          spentAmount: 0.00,
          depositAddress: rawCard.depositAddress || undefined
        };
        
        setCard(normalizedCard);
        logAction('success', `Cartão Virtual Kore Titanium carregado com sucesso (Final: ${rawCard.last4 || 'N/A'}).`);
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
      // 1. Tenta sincronizar KYC para o emissor Visa primeiro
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
          displayName: `${(userWallet.email || 'membro').split('@')[0].toUpperCase()} KOREPAY`.slice(0, 26).replace(/[^a-zA-Z0-9 .-]/g, '')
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
          logAction('info', 'ID de titular expirado no emissor Visa. Renovando cadastro...');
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
        cardNumber: cardResData.last4 ? `•••• •••• •••• ${cardResData.last4}` : '•••• •••• •••• ••••',
        expiryDate: (cardResData.expirationMonth && cardResData.expirationYear) 
          ? `${String(cardResData.expirationMonth).padStart(2, '0')}/${String(cardResData.expirationYear).slice(-2)}`
          : '--/--',
        cvv: '•••',
        displayName: cardResData.configuration?.displayName || cardResData.displayName || 'MEMBRO CORPORATIVO',
        status: (cardResData.status || '').toLowerCase() === 'active' ? 'ACTIVE' : 'FROZEN',
        spendingLimit: cardResData.limit?.amount ? cardResData.limit.amount / 100 : 2500.00,
        spentAmount: 0.00,
        depositAddress: cardResData.depositAddress || undefined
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
    logAction('info', 'Consultando chaves criptografadas do cartão Visa...');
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

  const copyToClipboard = (text: string, type: 'NUMBER' | 'ADDRESS' | 'NAME' | 'EXP' | 'CVV') => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedText(type);
    logAction('success', `Copiado para área de transferência.`);
    setTimeout(() => setCopiedText(null), 2000);
  };

  const getCardholderName = (): string => {
    if (userWallet.fullName?.trim()) return userWallet.fullName.trim().toUpperCase();
    if (userWallet.username?.trim()) return userWallet.username.replace('@', '').trim().toUpperCase();
    if (card?.displayName && !card.displayName.toLowerCase().includes('didprivy')) return card.displayName.toUpperCase();
    if (userWallet.email && !userWallet.email.startsWith('didprivy') && !userWallet.email.endsWith('@korepay.com')) {
      return userWallet.email.split('@')[0].toUpperCase();
    }
    return 'TITULAR DO CARTÃO';
  };

  // UI rendering blocks
  if (loading) {
    return <CardSkeleton />;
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
          <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: 'rgba(255, 94, 0, 0.08)', border: '1px solid rgba(255, 94, 0, 0.2)', display: 'flex', alignItems: 'center', margin: '0 auto 16px auto', color: '#ff6600', justifyContent: 'center' }}>
            <ShieldCheck size={28} />
          </div>
          <h4 style={{ fontSize: '17px', fontWeight: 800, color: 'white', marginBottom: '8px', fontFamily: 'var(--font-display)' }}>Cartão Corporativo Visa KorePay</h4>
          <p style={{ fontSize: '13px', color: 'var(--color-text-gray)', lineHeight: '1.5', margin: 0 }}>
            Sua solicitação de infraestrutura empresarial está ativa. O programa corporativo com a bandeira <strong>Visa</strong> está em fase final de conformidade regulatória.
          </p>
        </div>

        {/* Dynamic status pipeline */}
        <h5 style={{ fontSize: '12px', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '16px', paddingLeft: '4px' }}>Pipeline de Ativação Visa</h5>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '24px' }}>
          <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', padding: '12px 16px', background: 'rgba(255, 94, 0, 0.03)', border: '1px solid rgba(255, 94, 0, 0.12)', borderRadius: '16px' }}>
            <CheckCircle2 size={16} style={{ color: '#ff6600', marginTop: '2px', flexShrink: 0 }} />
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
              <div style={{ fontSize: '13px', fontWeight: 'bold', color: 'white' }}>3. Ativação de Emissão de Produção</div>
              <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '2px' }}>Disponibilização da infraestrutura criptografada de cartões.</div>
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
    const isNeedsVerification = !pendingKyc.status || pendingKyc.status === 'NEEDSVERIFICATION' || pendingKyc.status === 'PENDING_VERIFICATION';
    
    return (
      <div className="fade-in" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '18px', paddingTop: '16px', paddingBottom: '140px', maxWidth: '380px', margin: '0 auto', boxSizing: 'border-box' }}>
        
        {/* Visual Showcase: Floating Horizontal Card Mockup with Amber Lock */}
        <div style={{ position: 'relative', width: '100%', maxWidth: '342px', margin: '0 auto' }}>
          <div 
            className="horizontal-card-container horizontal-card-flame"
            style={{ 
              height: '190px', 
              boxShadow: '0 16px 40px rgba(0,0,0,0.85), 0 0 30px rgba(255, 94, 0, 0.25)',
              position: 'relative',
              filter: 'brightness(0.95)'
            }}
          >
            <div className="horizontal-card-sheen" />
            
            {/* Top row */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 20px 0 20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div className="golden-emv-chip" style={{ width: '36px', height: '28px' }} />
                <span style={{ fontSize: '15px', opacity: 0.85, color: '#fff' }}>📶</span>
              </div>
              <div style={{ fontSize: '13px', fontWeight: 900, letterSpacing: '2px', color: 'rgba(255, 255, 255, 0.9)', fontFamily: 'var(--font-display)' }}>
                KOREPAY
              </div>
            </div>

            {/* Masked Card Number */}
            <div style={{ padding: '22px 20px 0 20px', fontFamily: 'var(--font-mono)', fontSize: '15px', letterSpacing: '0.14em', color: 'rgba(255, 255, 255, 0.95)', fontWeight: 800 }}>
              ••••  ••••  ••••  4829
            </div>

            {/* Bottom row */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', padding: '16px 20px 0 20px' }}>
              <div>
                <div style={{ fontSize: '8px', color: 'rgba(255, 255, 255, 0.6)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>TITULAR</div>
                <div style={{ fontSize: '11px', fontWeight: 800, color: '#ffffff', letterSpacing: '0.05em' }}>
                  {getCardholderName()}
                </div>
              </div>
              <div style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif', fontWeight: 900, fontStyle: 'italic', fontSize: '24px', letterSpacing: '1px', color: '#ffffff', lineHeight: 1 }}>
                VISA
              </div>
            </div>

            {/* Glowing Frosted Amber Lock Overlay Badge */}
            <div style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(8, 8, 12, 0.42)',
              backdropFilter: 'blur(3px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexDirection: 'column',
              gap: '8px',
              borderRadius: '22px'
            }}>
              <div style={{
                background: 'rgba(255, 94, 0, 0.18)',
                border: '1.5px solid rgba(255, 140, 0, 0.45)',
                borderRadius: '100px',
                padding: '7px 16px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: '0 8px 24px rgba(0,0,0,0.6), 0 0 16px rgba(255, 94, 0, 0.3)'
              }}>
                <Lock size={14} color="#ff9d5c" />
                <span style={{ fontSize: '11px', fontWeight: 800, color: '#ffbd80', letterSpacing: '0.04em' }}>
                  Aguardando Validação de Identidade
                </span>
              </div>
            </div>
          </div>
        </div>
        
        {/* Premium obsidian glassmorphic card body */}
        <div 
          style={{ 
            background: 'linear-gradient(180deg, rgba(255, 255, 255, 0.03) 0%, rgba(14, 14, 18, 0.95) 100%)', 
            border: '1px solid rgba(255, 255, 255, 0.07)', 
            borderRadius: '28px', 
            padding: '24px 20px', 
            textAlign: 'center', 
            position: 'relative', 
            overflow: 'hidden',
            boxShadow: '0 20px 48px rgba(0, 0, 0, 0.65)'
          }}
        >
          {/* Top orange radial ambient glow */}
          <div style={{ position: 'absolute', top: '-70px', right: '-70px', width: '220px', height: '220px', borderRadius: '50%', background: 'radial-gradient(circle, rgba(255, 94, 0, 0.15) 0%, transparent 70%)', filter: 'blur(30px)', pointerEvents: 'none' }} />
          <div style={{ position: 'absolute', bottom: '-80px', left: '-80px', width: '200px', height: '200px', borderRadius: '50%', background: 'radial-gradient(circle, rgba(255, 140, 0, 0.08) 0%, transparent 70%)', filter: 'blur(35px)', pointerEvents: 'none' }} />
          
          <h4 style={{ fontSize: '19px', fontWeight: 800, color: '#ffffff', marginBottom: '8px', fontFamily: 'var(--font-display)', letterSpacing: '0.01em' }}>
            Validação Oficial de Identidade
          </h4>
          
          <p style={{ fontSize: '12.5px', color: 'rgba(255, 255, 255, 0.65)', lineHeight: '1.55', margin: '0 auto 18px auto', maxWidth: '330px' }}>
            Para liberar seu Cartão Visa Kore Titanium, é necessário confirmar seus dados de titularidade e biometria de segurança.
          </p>

          {/* Clean Formatted Status Badge */}
          <div style={{ 
            display: 'inline-flex', 
            alignItems: 'center', 
            gap: '8px', 
            padding: '6px 16px', 
            background: isNeedsVerification ? 'rgba(255, 140, 0, 0.08)' : 'rgba(34, 197, 94, 0.08)', 
            border: `1px solid ${isNeedsVerification ? 'rgba(255, 140, 0, 0.25)' : 'rgba(34, 197, 94, 0.25)'}`, 
            borderRadius: '100px', 
            marginBottom: '22px' 
          }}>
            <span style={{ 
              width: '7px', 
              height: '7px', 
              borderRadius: '50%', 
              background: isNeedsVerification ? '#ff884d' : '#22c55e', 
              display: 'inline-block', 
              boxShadow: isNeedsVerification ? '0 0 10px #ff884d' : '0 0 10px #22c55e' 
            }} />
            <span style={{ 
              fontSize: '11px', 
              fontWeight: 800, 
              color: isNeedsVerification ? '#ff9d5c' : '#4ade80', 
              letterSpacing: '0.04em', 
              fontFamily: 'var(--font-sans)' 
            }}>
              {isNeedsVerification ? 'Aguardando Validação Cadastral' : 'Validação em Análise'}
            </span>
          </div>

          {/* High-fidelity Stepper Timeline */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', margin: '4px 0 24px 0', textAlign: 'left' }}>
            {/* Step 1: Completed */}
            <div style={{ 
              display: 'flex', 
              gap: '14px', 
              alignItems: 'center', 
              padding: '14px 16px', 
              background: 'rgba(34, 197, 94, 0.04)', 
              border: '1px solid rgba(34, 197, 94, 0.16)', 
              borderRadius: '18px' 
            }}>
              <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'rgba(34, 197, 94, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <CheckCircle2 size={16} style={{ color: '#22c55e' }} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: '#ffffff' }}>1. Cadastro do Titular</div>
                  <span style={{ fontSize: '10px', fontWeight: 800, color: '#22c55e' }}>Concluído ✓</span>
                </div>
                <div style={{ fontSize: '11px', color: 'rgba(255, 255, 255, 0.5)', marginTop: '2px', lineHeight: '1.4' }}>
                  Dados cadastrais vinculados com sucesso à sua conta KorePay.
                </div>
              </div>
            </div>

            {/* Step 2: In Progress (Action Required) */}
            <div style={{ 
              display: 'flex', 
              gap: '14px', 
              alignItems: 'center', 
              padding: '14px 16px', 
              background: 'linear-gradient(135deg, rgba(255, 94, 0, 0.08) 0%, rgba(255, 140, 0, 0.02) 100%)', 
              border: '1.5px solid rgba(255, 94, 0, 0.28)', 
              borderRadius: '18px', 
              boxShadow: '0 0 20px rgba(255, 94, 0, 0.08)' 
            }}>
              <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'rgba(255, 94, 0, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Sparkles size={16} className="pulse-animation" style={{ color: '#ff7722' }} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: '#ffffff' }}>2. Validação Oficial com Foto</div>
                  <span style={{ 
                    fontSize: '9px', 
                    fontWeight: 900, 
                    color: '#ff884d', 
                    background: 'rgba(255, 140, 0, 0.12)', 
                    padding: '2px 8px', 
                    borderRadius: '8px', 
                    textTransform: 'uppercase', 
                    letterSpacing: '0.04em' 
                  }}>
                    Ação Requerida
                  </span>
                </div>
                <div style={{ fontSize: '11px', color: 'rgba(255, 255, 255, 0.55)', marginTop: '2px', lineHeight: '1.4' }}>
                  Envio de documento oficial com foto e biometria facial de segurança.
                </div>
              </div>
            </div>

            {/* Step 3: Locked */}
            <div style={{ 
              display: 'flex', 
              gap: '14px', 
              alignItems: 'center', 
              padding: '14px 16px', 
              background: 'rgba(255, 255, 255, 0.015)', 
              border: '1px solid rgba(255, 255, 255, 0.04)', 
              borderRadius: '18px', 
              opacity: 0.5 
            }}>
              <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'rgba(255, 255, 255, 0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Lock size={15} style={{ color: 'rgba(255, 255, 255, 0.4)' }} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: 'rgba(255, 255, 255, 0.7)' }}>3. Emissão do Cartão Visa Titanium</div>
                  <span style={{ fontSize: '9px', fontWeight: 700, color: 'rgba(255, 255, 255, 0.35)' }}>Aguardando</span>
                </div>
                <div style={{ fontSize: '11px', color: 'rgba(255, 255, 255, 0.4)', marginTop: '2px', lineHeight: '1.4' }}>
                  Liberação instantânea do cartão virtual no app e limites ativos.
                </div>
              </div>
            </div>
          </div>

          {/* Control Actions */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {pendingKyc.verificationUrl && (
              <button 
                type="button"
                onClick={() => {
                  const url = pendingKyc.verificationUrl;
                  if (!url) return;
                  if (typeof window !== 'undefined' && (window as any).Telegram?.WebApp?.openLink) {
                    (window as any).Telegram.WebApp.openLink(url, { try_instant_view: false });
                  } else {
                    window.location.href = url;
                  }
                }}
                className="fintech-btn-primary"
                style={{
                  height: '52px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  fontSize: '14px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  width: '100%',
                  borderRadius: '16px',
                  boxShadow: '0 8px 24px rgba(255, 94, 0, 0.35)'
                }}
              >
                <span>Iniciar Validação de Identidade Visa</span>
                <ArrowRight size={16} />
              </button>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '10px' }}>
              <button 
                type="button"
                className="btn btn-secondary" 
                onClick={() => checkApplicationStatus(pendingKyc.userId)}
                disabled={checkingKyc}
                style={{ 
                  height: '46px', 
                  fontWeight: 700, 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'center', 
                  gap: '8px', 
                  borderRadius: '14px',
                  fontSize: '12.5px'
                }}
              >
                <RefreshCw size={14} className={checkingKyc ? 'spin-animation' : ''} />
                {checkingKyc ? 'Atualizando...' : 'Atualizar Status'}
              </button>

              <button 
                type="button"
                className="btn btn-secondary" 
                onClick={() => {
                  if (confirm('Deseja reiniciar seu cadastro para preencher novamente?')) {
                    localStorage.removeItem(`rain_user_id_${userWallet.email || 'user'}`);
                    setPendingKyc(null);
                    setCard(null);
                    logAction('info', 'Cadastro de cartão reiniciado pelo titular.');
                  }
                }}
                style={{ 
                  height: '46px', 
                  fontWeight: 700, 
                  background: 'rgba(255, 51, 68, 0.04)', 
                  borderColor: 'rgba(255, 51, 68, 0.15)', 
                  color: 'var(--color-red)', 
                  borderRadius: '14px',
                  fontSize: '12.5px'
                }}
              >
                Recomeçar
              </button>
            </div>

            {/* Security Guarantee */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', marginTop: '6px', color: 'rgba(255, 255, 255, 0.35)', fontSize: '11px' }}>
              <Lock size={12} />
              <span>Ambiente criptografado · Emissão Oficial Visa</span>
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
        <div style={{ width: '56px', height: '56px', borderRadius: '18px', background: 'rgba(255, 94, 0, 0.08)', border: '1px solid rgba(255, 94, 0, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', color: '#ff6600' }}>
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
          className="fintech-btn-primary"
          style={{ width: '100%', height: '52px', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', borderRadius: '16px', cursor: 'pointer' }}
          disabled={loading}
        >
          {loading ? (
            <>
              <div className="fintech-spinner" style={{ width: 18, height: 18, borderWidth: 2 }} />
              Sincronizando com a Visa...
            </>
          ) : (
            'Emitir / Sincronizar Cartão'
          )}
        </button>
      </div>
    );
  }

  // ACTIVE CARD DASHBOARD VIEW (Reference: Horizontal Orange Visa Card)
  return (
    <div className="fade-in" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '18px', maxWidth: '375px', margin: '0 auto', boxSizing: 'border-box', paddingBottom: '140px' }}>
      
      {/* ── 1. Horizontal Visa Card (Aspect Ratio ~ 1.586, Orange Flame Only) ── */}
      <div style={{ position: 'relative', margin: '4px auto 0 auto', width: '100%', maxWidth: '342px' }}>
        <div 
          className="horizontal-card-container horizontal-card-flame"
          onClick={() => {
            setSecretsModalOpen(true);
            if (!cardSecrets) handleFetchSecrets();
          }}
          style={{ cursor: 'pointer', zIndex: 1 }}
          title="Toque no cartão para ver os dados confidenciais"
        >
          <div className="horizontal-card-sheen" />

          {/* Top Row: Chip, Contactless & Brand */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '22px 24px 0 24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div className="golden-emv-chip" style={{ width: '40px', height: '30px' }} />
              <span style={{ fontSize: '16px', opacity: 0.85, color: '#fff' }}>📶</span>
            </div>
            <div style={{ 
              fontSize: '14px', 
              fontWeight: 900, 
              letterSpacing: '2.5px', 
              color: 'rgba(255, 255, 255, 0.95)', 
              fontFamily: 'var(--font-display)' 
            }}>
              KOREPAY
            </div>
          </div>

          {/* Card Middle: Masked PAN (NEVER revealed directly on card front) */}
          <div style={{
            padding: '26px 24px 0 24px',
            textAlign: 'left',
            fontFamily: 'var(--font-mono)',
            fontSize: '18px',
            fontWeight: 800,
            letterSpacing: '0.14em',
            color: '#ffffff',
            textShadow: '0 2px 8px rgba(0,0,0,0.6)'
          }}>
            ••••  ••••  ••••  {card.cardNumber.slice(-4)}
          </div>

          {/* Bottom Row: Titular, Exp & VISA Logo */}
          <div style={{ 
            display: 'flex', 
            justifyContent: 'space-between', 
            alignItems: 'flex-end', 
            padding: '18px 24px 0 24px' 
          }}>
            <div>
              <div style={{ fontSize: '8px', color: 'rgba(255, 255, 255, 0.6)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '2px' }}>
                TITULAR
              </div>
              <div style={{ fontSize: '12px', fontWeight: 800, color: '#ffffff', letterSpacing: '0.04em' }}>
                {getCardholderName()}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
              <div>
                <div style={{ fontSize: '8px', color: 'rgba(255, 255, 255, 0.6)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '2px' }}>
                  VALIDADE
                </div>
                <div style={{ fontSize: '11px', fontWeight: 800, color: '#ffffff', fontFamily: 'var(--font-mono)' }}>
                  {card.expiryDate}
                </div>
              </div>

              <div style={{ 
                fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif', 
                fontWeight: 900, 
                fontStyle: 'italic', 
                fontSize: '26px', 
                letterSpacing: '1px', 
                color: '#ffffff',
                lineHeight: 1
              }}>
                VISA
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── 2. Card Title & Description ── */}
      <div style={{ textAlign: 'center', margin: '4px 0 2px 0' }}>
        <h3 style={{ fontSize: '20px', fontWeight: 800, color: '#ffffff', margin: '0 0 6px 0', fontFamily: 'var(--font-display)', letterSpacing: '-0.02em' }}>
          Cartão Virtual Visa
        </h3>
        <p style={{ fontSize: '12.5px', color: '#8c929c', lineHeight: 1.5, margin: '0 auto', maxWidth: '290px', fontFamily: 'var(--font-sans)' }}>
          Pagamentos internacionais no débito usando seu saldo em USDT com aprovação instantânea.
        </p>
      </div>

      {/* ── 3. Main Action Button: Ver Detalhes do Cartão (Solid Pill) ── */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <button
          type="button"
          onClick={() => {
            setSecretsModalOpen(true);
            if (!cardSecrets) handleFetchSecrets();
          }}
          disabled={fetchingSecrets}
          style={{
            width: '100%',
            height: '50px',
            background: '#ffffff',
            color: '#06070a',
            border: 'none',
            borderRadius: '25px',
            fontSize: '14px',
            fontWeight: 800,
            cursor: fetchingSecrets ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            fontFamily: 'var(--font-display)',
            boxShadow: '0 4px 20px rgba(255, 255, 255, 0.18)',
            transition: 'all 0.2s',
            opacity: fetchingSecrets ? 0.7 : 1
          }}
        >
          {fetchingSecrets ? (
            <>
              <div className="fintech-spinner" style={{ width: 15, height: 15, borderWidth: 2 }} />
              <span>Descriptografando Dados...</span>
            </>
          ) : (
            'Ver Detalhes do Cartão'
          )}
        </button>

        {/* Apple Wallet Quick CTA */}
        <button
          type="button"
          onClick={() => {
            setSecretsModalOpen(true);
            if (!cardSecrets) handleFetchSecrets();
          }}
          style={{
            width: '100%',
            height: '46px',
            background: '#0a0b0e',
            color: '#ffffff',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            borderRadius: '23px',
            fontSize: '13px',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            transition: 'background 0.2s'
          }}
        >
          <span style={{ fontSize: '16px' }}></span>
          <span>Adicionar à Apple Wallet</span>
        </button>
      </div>

      {/* ── 4. Quick Controls: Bloquear & Alterar PIN ── */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
        
        {/* Action: Bloquear */}
        <div 
          onClick={handleToggleFreeze}
          style={{ 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center', 
            gap: '8px', 
            padding: '12px 14px',
            borderRadius: '16px', 
            background: 'rgba(255,255,255,0.02)', 
            border: '1px solid rgba(255,255,255,0.05)', 
            color: '#ffffff', 
            cursor: togglingStatus ? 'not-allowed' : 'pointer',
            transition: 'all 0.2s'
          }}
        >
          <Lock size={15} color={card.status === 'ACTIVE' ? '#ff3b30' : '#ff884d'} />
          <span style={{ fontSize: '12.5px', fontWeight: 700 }}>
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
            alignItems: 'center', 
            justifyContent: 'center', 
            gap: '8px', 
            padding: '12px 14px',
            borderRadius: '16px', 
            background: isChangingPin ? 'rgba(255,85,0,0.1)' : 'rgba(255,255,255,0.02)', 
            border: isChangingPin ? '1px solid rgba(255,85,0,0.3)' : '1px solid rgba(255,255,255,0.05)', 
            color: '#ffffff', 
            cursor: 'pointer',
            transition: 'all 0.2s'
          }}
        >
          <ShieldCheck size={15} color="#ffffff" />
          <span style={{ fontSize: '12.5px', fontWeight: 700 }}>Alterar PIN</span>
        </div>

      </div>

      {/* ── 5. Fixed Modal: Detalhes do Cartão com Cópia Individual ── */}
      {secretsModalOpen && (
        <div 
          className="fade-in"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(0, 0, 0, 0.85)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
          onClick={() => setSecretsModalOpen(false)}
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '380px',
              background: '#0d0d12',
              border: '1px solid rgba(255, 94, 0, 0.3)',
              borderRadius: '24px',
              padding: '24px 20px',
              boxShadow: '0 24px 60px rgba(0,0,0,0.9), 0 0 30px rgba(255,94,0,0.15)',
              textAlign: 'left',
              color: '#ffffff',
              boxSizing: 'border-box'
            }}
          >
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{ width: '32px', height: '32px', borderRadius: '10px', background: 'rgba(255, 94, 0, 0.12)', border: '1px solid rgba(255, 94, 0, 0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <ShieldCheck size={18} color="#ff6600" />
                </div>
                <div>
                  <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 800, fontFamily: 'var(--font-display)', color: '#ffffff' }}>Dados do Cartão</h4>
                  <span style={{ fontSize: '11px', color: '#888' }}>Copie individualmente cada campo</span>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setSecretsModalOpen(false)}
                style={{ 
                  background: 'rgba(255,255,255,0.06)', 
                  border: 'none', 
                  color: '#fff', 
                  cursor: 'pointer', 
                  width: '32px', 
                  height: '32px', 
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '16px' 
                }}
              >
                ✕
              </button>
            </div>

            {fetchingSecrets && !cardSecrets ? (
              <div style={{ padding: '40px 0', textAlign: 'center' }}>
                <div className="fintech-spinner" style={{ width: 28, height: 28, margin: '0 auto 14px' }} />
                <div style={{ fontSize: '13px', color: '#888' }}>Descriptografando dados de segurança...</div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {/* 1. Número do Cartão */}
                <div style={{ background: 'rgba(255,255,255,0.03)', padding: '12px 14px', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <div style={{ fontSize: '10px', color: '#8c929c', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}>
                    Número do Cartão (16 Dígitos)
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '15px', fontWeight: 800, letterSpacing: '0.08em', fontFamily: 'var(--font-mono)', color: '#ffffff' }}>
                      {cardSecrets?.pan ? cardSecrets.pan.replace(/(\d{4})/g, '$1 ').trim() : card.cardNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(cardSecrets?.pan || card.cardNumber, 'NUMBER')}
                      style={{
                        background: copiedText === 'NUMBER' ? 'rgba(255,94,0,0.25)' : 'rgba(255,255,255,0.08)',
                        border: '1px solid rgba(255,94,0,0.3)',
                        color: copiedText === 'NUMBER' ? '#ff9d5c' : '#ffffff',
                        borderRadius: '8px',
                        padding: '6px 10px',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      {copiedText === 'NUMBER' ? <Check size={12} color="#ff884d" /> : <Copy size={12} />}
                      {copiedText === 'NUMBER' ? 'Copiado!' : 'Copiar'}
                    </button>
                  </div>
                </div>

                {/* 2. Nome do Titular */}
                <div style={{ background: 'rgba(255,255,255,0.03)', padding: '12px 14px', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <div style={{ fontSize: '10px', color: '#8c929c', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}>
                    Nome do Titular
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '13px', fontWeight: 800, color: '#ffffff', letterSpacing: '0.04em' }}>
                      {getCardholderName()}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(getCardholderName(), 'NAME')}
                      style={{
                        background: copiedText === 'NAME' ? 'rgba(255,94,0,0.25)' : 'rgba(255,255,255,0.08)',
                        border: '1px solid rgba(255,94,0,0.3)',
                        color: copiedText === 'NAME' ? '#ff9d5c' : '#ffffff',
                        borderRadius: '8px',
                        padding: '6px 10px',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      {copiedText === 'NAME' ? <Check size={12} color="#ff884d" /> : <Copy size={12} />}
                      {copiedText === 'NAME' ? 'Copiado!' : 'Copiar'}
                    </button>
                  </div>
                </div>

                {/* 3. Grid: Validade & CVV */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  {/* Validade */}
                  <div style={{ background: 'rgba(255,255,255,0.03)', padding: '12px 14px', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.06)' }}>
                    <div style={{ fontSize: '10px', color: '#8c929c', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}>
                      Validade
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '15px', fontWeight: 800, fontFamily: 'var(--font-mono)', color: '#ffffff' }}>
                        {card.expiryDate}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(card.expiryDate, 'EXP')}
                        style={{
                          background: copiedText === 'EXP' ? 'rgba(255,94,0,0.25)' : 'rgba(255,255,255,0.08)',
                          border: '1px solid rgba(255,94,0,0.3)',
                          color: copiedText === 'EXP' ? '#ff9d5c' : '#ffffff',
                          borderRadius: '8px',
                          padding: '4px 8px',
                          fontSize: '10px',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        {copiedText === 'EXP' ? '✓' : 'Copiar'}
                      </button>
                    </div>
                  </div>

                  {/* CVV */}
                  <div style={{ background: 'rgba(255,255,255,0.03)', padding: '12px 14px', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.06)' }}>
                    <div style={{ fontSize: '10px', color: '#8c929c', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}>
                      Código CVV
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '15px', fontWeight: 800, fontFamily: 'var(--font-mono)', color: '#ffffff' }}>
                        {cardSecrets?.cvc || card.cvv || '•••'}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(cardSecrets?.cvc || card.cvv || '', 'CVV')}
                        style={{
                          background: copiedText === 'CVV' ? 'rgba(255,94,0,0.25)' : 'rgba(255,255,255,0.08)',
                          border: '1px solid rgba(255,94,0,0.3)',
                          color: copiedText === 'CVV' ? '#ff9d5c' : '#ffffff',
                          borderRadius: '8px',
                          padding: '4px 8px',
                          fontSize: '10px',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        {copiedText === 'CVV' ? '✓' : 'Copiar'}
                      </button>
                    </div>
                  </div>
                </div>

                <div style={{ fontSize: '11px', color: '#8a8f98', lineHeight: 1.5, background: 'rgba(255, 94, 0, 0.05)', padding: '10px 12px', borderRadius: '10px', border: '1px solid rgba(255, 94, 0, 0.15)', marginTop: '4px' }}>
                  🔒 <strong>Segurança:</strong> Nunca compartilhe os dados com terceiros. Use para compras digitais ou vincule à sua <strong>Apple Wallet</strong>.
                </div>
              </div>
            )}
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
            className="fintech-btn-primary"
            style={{ width: '100%', height: '44px', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', borderRadius: '12px', cursor: 'pointer' }}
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
              background: 'linear-gradient(90deg, #ff5e00, #ff884d)', 
              boxShadow: '0 0 10px rgba(255, 94, 0, 0.4)',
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

    </div>
  );
};
