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
import type { MockWallet } from '../utils/tronSim';
import { getStoredWallets, saveWallets } from '../utils/tronSim';

interface RainCardPanelProps {
  userWallet: MockWallet;
  logAction: (type: 'info' | 'success' | 'error' | 'web3', msg: string) => void;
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
}) => {
  // UI states
  const [loading, setLoading] = useState(true);
  const [isPendingLicense, setIsPendingLicense] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [card, setCard] = useState<RainCardData | null>(null);
  const [pendingKyc, setPendingKyc] = useState<{
    userId: string;
    verificationUrl: string;
    status: string;
  } | null>(null);
  const [checkingKyc, setCheckingKyc] = useState(false);
  
  // Onboarding form state
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [documentNumber, setDocumentNumber] = useState('');
  const [street, setStreet] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [submittingOnboard, setSubmittingOnboard] = useState(false);

  // Card reveal states
  const [revealSensitive, setRevealSensitive] = useState(false);
  const [copiedText, setCopiedText] = useState<'NUMBER' | 'ADDRESS' | null>(null);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [_cardTransactions, setCardTransactions] = useState<any[]>([]);
  const [emailInput, setEmailInput] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);

  const handleSaveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError(null);
    
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(emailInput)) {
      setEmailError('Por favor, insira um e-mail válido.');
      return;
    }

    try {
      logAction('info', `Associando e-mail: ${emailInput} à sua conta...`);
      
      const wallets = getStoredWallets();
      const walletIdx = wallets.findIndex(w => w.address === userWallet.address);
      if (walletIdx !== -1) {
        wallets[walletIdx].email = emailInput;
        saveWallets(wallets);
      }
      
      userWallet.email = emailInput;
      logAction('success', `E-mail associado com sucesso!`);
      
      fetchCardStatus();
    } catch (err: any) {
      console.error(err);
      setEmailError('Erro ao associar e-mail.');
    }
  };

  // Fetch cards on mount
  useEffect(() => {
    fetchCardStatus();
  }, []);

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
        const userRes = await fetch(`/api/rain-gateway?action=get-user-by-email&email=${encodeURIComponent(userWallet.email)}`);
        const userData = await userRes.json();
        
        if (userRes.ok && Array.isArray(userData) && userData.length > 0) {
          const user = userData[0];
          if (user && user.id) {
            realUserId = user.id;
            localStorage.setItem(`rain_user_id_${userWallet.email}`, user.id);
            logAction('success', `Usuário encontrado na Rain Sandbox! ID: ${user.id}`);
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
      
      if (!realUserId) {
        setCard(null);
        setPendingKyc(null);
        logAction('info', 'Usuário ainda não cadastrado na infraestrutura Visa. Pronto para onboarding.');
        setLoading(false);
        return;
      }

      // Check application status first to see if they are approved
      const appRes = await fetch(`/api/rain-gateway?action=check-application&userId=${realUserId}`);
      const appData = await appRes.json();
      
      if (appRes.ok && appData.applicationStatus && appData.applicationStatus !== 'approved') {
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
        logAction('info', `Status da verificação KYC pendente na Visa: "${appData.applicationStatus}".`);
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
        logAction('success', `Cartão Visa Virtual Shift Carbon carregado com sucesso (Final: ${rawCard.last4 || 'N/A'}).`);
        fetchTransactions(rawCard.id);
      } else {
        setCard(null);
        logAction('info', 'Nenhum cartão emitido ainda para esta conta.');
      }
    } catch (err: any) {
      console.error(err);
      setErrorMessage(err.message || 'Falha ao sincronizar com o provedor Rain.');
      logAction('error', `Falha de sincronização Rain: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };
 
  const checkApplicationStatus = async (userId: string) => {
    setCheckingKyc(true);
    logAction('info', 'Verificando status de aprovação de KYC na Visa / Rain...');
    try {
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
        alert(`Seu status de KYC atual é: "${data.applicationStatus}". Por favor, conclua a verificação no portal da Rain.`);
        logAction('info', `KYC ainda pendente. Status: ${data.applicationStatus}`);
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
    logAction('info', 'Iniciando emissão de Cartão Visa Virtual para o usuário aprovado...');
    try {
      const cardData = {
        type: 'virtual',
        limit: {
          amount: 250000,
          frequency: 'per30DayPeriod'
        },
        configuration: {
          displayName: `${firstName || 'MEMBRO'} ${lastName || 'CORPORATIVO'} SHIFTPAY`.toUpperCase().slice(0, 26).replace(/[^a-zA-Z0-9 .-]/g, '')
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
 
  const handleOnboardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName || !lastName || !phone || !documentNumber || !street || !city || !state || !postalCode) {
      alert('Por favor, preencha todos os campos cadastrais.');
      return;
    }
 
    setSubmittingOnboard(true);
    setErrorMessage(null);
    logAction('info', `Iniciando Onboarding de KYC para ${firstName} ${lastName}...`);
 
    try {
      const userData = {
        firstName,
        lastName,
        email: userWallet.email,
        walletAddress: userWallet.baseAddress || '0x0000000000000000000000000000000000000000'
      };
 
      // 1. Cadastra usuário na Rain via initiate endpoint
      const userRes = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'onboard-user', userData })
      });
 
      const userResData = await userRes.json();
      if (!userRes.ok) {
        throw new Error(userResData.message || userResData.error || 'Erro no processamento do KYC.');
      }
 
      logAction('success', `Registro de aplicação KYC inicializado na Visa! ID: ${userResData.id}.`);
 
      if (userResData.id) {
        localStorage.setItem(`rain_user_id_${userWallet.email || 'user'}`, userResData.id);
      }
 
      // Check status of returned application
      if (userResData.applicationStatus && userResData.applicationStatus !== 'approved') {
        const completionLinkObj = userResData.applicationCompletionLink || userResData.applicationExternalVerificationLink;
        let completionUrl = '';
        if (completionLinkObj) {
          completionUrl = `${completionLinkObj.url}?userId=${completionLinkObj.params?.userId || userResData.id}&signature=${completionLinkObj.params?.signature || ''}`;
        }
        setPendingKyc({
          userId: userResData.id,
          verificationUrl: completionUrl,
          status: userResData.applicationStatus
        });
        logAction('info', 'Verificação de KYC necessária. Redirecionando para portal da Rain.');
        return;
      }

      // If already approved, proceed directly to card creation
      await emitCardForApprovedUser(userResData.id);
    } catch (err: any) {
      console.error(err);
      setErrorMessage(err.message || 'Falha técnica ao processar cartão.');
      logAction('error', `Erro na emissão: ${err.message}`);
    } finally {
      setSubmittingOnboard(false);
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
        <span style={{ fontSize: '13.5px', color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)' }}>Sincronizando com a rede Visa / Rain...</span>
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
          
          <h4 style={{ fontSize: '18px', fontWeight: 800, color: 'white', marginBottom: '8px', fontFamily: 'var(--font-display)' }}>E-mail Requerido para Cartão Visa</h4>
          <p style={{ fontSize: '13px', color: 'var(--color-text-gray)', lineHeight: '1.5', margin: '0 auto 20px auto', maxWidth: '320px' }}>
            Para solicitar o seu cartão Visa Virtual corporativo, a conformidade regulatória exige um endereço de e-mail associado à sua conta.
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
                <div style={{ fontSize: '13px', fontWeight: 800, color: 'rgba(255,255,255,0.8)', letterSpacing: '0.01em' }}>3. Emissão do Cartão Visa Shift Carbon</div>
                <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '3px', lineHeight: '1.4' }}>Geração de número virtual on-chain com limite corporativo ativo.</div>
              </div>
            </div>
          </div>

          {/* Verification portal anchor */}
          {pendingKyc.verificationUrl ? (
            <a 
              href={pendingKyc.verificationUrl} 
              target="_blank" 
              rel="noopener noreferrer" 
              className="btn btn-primary"
              style={{ 
                width: '100%', 
                height: '52px', 
                fontWeight: 'bold', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center', 
                gap: '8px', 
                textDecoration: 'none', 
                marginBottom: '14px', 
                borderRadius: '16px',
                boxShadow: '0 4px 18px rgba(255, 102, 0, 0.22)'
              }}
            >
              <Unlock size={16} />
              Ir para o Portal de KYC da Rain
            </a>
          ) : (
            <div style={{ background: 'rgba(255, 51, 68, 0.04)', border: '1px solid rgba(255, 51, 68, 0.12)', borderRadius: '16px', padding: '12px', color: 'var(--color-red)', fontSize: '12px', marginBottom: '14px', display: 'flex', gap: '8px', alignItems: 'center' }}>
              <AlertCircle size={14} style={{ flexShrink: 0 }} />
              <span>Link de verificação temporariamente indisponível. Aguarde alguns instantes...</span>
            </div>
          )}

          {/* Control Actions */}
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
    );
  }

  // ONBOARDING KYC FORM (If card is null)
  if (!card) {
    return (
      <form onSubmit={handleOnboardSubmit} className="fade-in" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ textAlign: 'center', marginBottom: '8px' }}>
          <div style={{ width: '48px', height: '48px', borderRadius: '16px', background: 'rgba(230, 255, 45, 0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px auto', color: 'var(--color-mint)' }}>
            <CreditCard size={22} />
          </div>
          <h4 style={{ fontSize: '16px', fontWeight: 800, color: '#fff', margin: 0, fontFamily: 'var(--font-display)' }}>Solicitar Cartão Visa Virtual</h4>
          <p style={{ fontSize: '12px', color: 'var(--color-text-gray)', marginTop: '4px' }}>Preencha seus dados reais para aprovação imediata na Visa.</p>
        </div>

        {errorMessage && (
          <div style={{ background: 'rgba(255, 51, 68, 0.05)', border: '1px solid rgba(255, 51, 68, 0.15)', borderRadius: '12px', padding: '12px', color: 'var(--color-red)', fontSize: '12px', display: 'flex', gap: '8px', alignItems: 'center' }}>
            <AlertCircle size={14} style={{ flexShrink: 0 }} />
            <span>{errorMessage}</span>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          <div className="kast-form-group">
            <label className="kast-label">Nome</label>
            <input 
              type="text" 
              className="kast-input" 
              placeholder="Ex: Lucas"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              disabled={submittingOnboard}
            />
          </div>
          <div className="kast-form-group">
            <label className="kast-label">Sobrenome</label>
            <input 
              type="text" 
              className="kast-input" 
              placeholder="Ex: Simoes"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              disabled={submittingOnboard}
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '12px' }}>
          <div className="kast-form-group">
            <label className="kast-label">Celular (com DDI)</label>
            <input 
              type="text" 
              className="kast-input" 
              placeholder="+5511999999999"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={submittingOnboard}
            />
          </div>
          <div className="kast-form-group">
            <label className="kast-label">CPF do Titular</label>
            <input 
              type="text" 
              className="kast-input" 
              placeholder="Apenas números"
              value={documentNumber}
              onChange={(e) => setDocumentNumber(e.target.value)}
              disabled={submittingOnboard}
            />
          </div>
        </div>

        <div className="kast-form-group">
          <label className="kast-label">Logradouro / Endereço</label>
          <input 
            type="text" 
            className="kast-input" 
            placeholder="Ex: Rua, Número, Bloco"
            value={street}
            onChange={(e) => setStreet(e.target.value)}
            disabled={submittingOnboard}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '12px' }}>
          <div className="kast-form-group">
            <label className="kast-label">Cidade</label>
            <input 
              type="text" 
              className="kast-input" 
              placeholder="Ex: São Paulo"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              disabled={submittingOnboard}
            />
          </div>
          <div className="kast-form-group">
            <label className="kast-label">UF</label>
            <input 
              type="text" 
              className="kast-input" 
              placeholder="Ex: SP"
              value={state}
              onChange={(e) => setState(e.target.value)}
              disabled={submittingOnboard}
            />
          </div>
        </div>

        <div className="kast-form-group">
          <label className="kast-label">CEP / Código Postal</label>
          <input 
            type="text" 
            className="kast-input" 
            placeholder="Ex: 01310-100"
            value={postalCode}
            onChange={(e) => setPostalCode(e.target.value)}
            disabled={submittingOnboard}
          />
        </div>

        <button 
          type="submit" 
          className="btn btn-primary"
          style={{ width: '100%', height: '52px', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', marginTop: '8px' }}
          disabled={submittingOnboard}
        >
          {submittingOnboard ? (
            <>
              <RefreshCw size={16} className="spin-animation" />
              Processando Onboarding Visa...
            </>
          ) : (
            'Emitir Meu Cartão Visa Virtual'
          )}
        </button>
      </form>
    );
  }

  // ACTIVE CARD DASHBOARD VIEW
  return (
    <div className="fade-in" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      <div style={{ fontSize: '11px', fontWeight: 800, color: '#8c8e8d', letterSpacing: '0.12em', textTransform: 'uppercase', paddingLeft: '4px' }}>
        SEU CARTÃO
      </div>

      {/* 1. Shift Carbon Mesh Card Texture */}
      <div 
        className="shift-carbon-card"
        style={{ 
          padding: '24px', 
          position: 'relative',
          overflow: 'hidden',
          aspectRatio: '1.586/1',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between'
        }}
      >
        {/* Holographic clean card shimmer sheen overlay */}
        <div className="shift-card-sheen" />

        {/* Subtle geometric watermark */}
        <div className="shift-carbon-watermark">S</div>
        
        {/* Glow effect */}
        <div style={{ position: 'absolute', top: '-40px', right: '-40px', width: '140px', height: '140px', borderRadius: '50%', background: 'rgba(255, 102, 0, 0.12)', filter: 'blur(30px)', pointerEvents: 'none' }} />
        
        {/* Top bar: Chip & Brand */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', zIndex: 2 }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <div style={{ width: '36px', height: '26px', borderRadius: '6px', background: 'rgba(255, 255, 255, 0.08)', border: '1px solid rgba(255,255,255,0.12)', position: 'relative' }}>
              <div style={{ position: 'absolute', width: '14px', height: '10px', background: 'rgba(255, 102, 0, 0.2)', top: '8px', left: '11px', borderRadius: '2px' }} />
            </div>
            <span style={{ fontSize: '10px', fontWeight: 800, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>SHIFT CARBON</span>
          </div>
        </div>

        {/* Card Number */}
        <div 
          onClick={() => copyToClipboard(card.cardNumber, 'NUMBER')}
          title="Clique para copiar"
          style={{ 
            fontSize: '18px', 
            fontWeight: 'bold', 
            color: '#fff', 
            fontFamily: 'var(--font-mono)', 
            letterSpacing: '0.12em', 
            margin: '20px 0',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            zIndex: 2
          }}
        >
          <span>{revealSensitive ? card.cardNumber : `•••• •••• •••• ${card.cardNumber.slice(-4)}`}</span>
          {copiedText === 'NUMBER' ? <Check size={14} style={{ color: 'var(--color-mint)' }} /> : <Copy size={12} style={{ opacity: 0.4 }} />}
        </div>

        {/* Bottom Metadata & Visa Silver Logo */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', zIndex: 2 }}>
          <div>
            <span style={{ fontSize: '7px', color: 'rgba(255,255,255,0.3)', display: 'block', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Titular</span>
            <span style={{ fontSize: '12px', fontWeight: 700, color: '#fff', textTransform: 'uppercase' }}>{card.displayName}</span>
          </div>
          <div style={{ display: 'flex', gap: '16px' }}>
            <div>
              <span style={{ fontSize: '7px', color: 'rgba(255,255,255,0.3)', display: 'block', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Validade</span>
              <span style={{ fontSize: '11px', fontWeight: 'bold', color: '#fff', fontFamily: 'var(--font-mono)' }}>{card.expiryDate}</span>
            </div>
            <div>
              <span style={{ fontSize: '7px', color: 'rgba(255,255,255,0.3)', display: 'block', textTransform: 'uppercase', letterSpacing: '0.05em' }}>CVV</span>
              <span 
                onClick={() => setRevealSensitive(!revealSensitive)}
                style={{ fontSize: '11px', fontWeight: 'bold', color: '#fff', fontFamily: 'var(--font-mono)', cursor: 'pointer', borderBottom: '1px dotted rgba(255,255,255,0.4)' }}
              >
                {revealSensitive ? card.cvv : '•••'}
              </span>
            </div>
          </div>
          <div style={{ fontStyle: 'italic', fontWeight: 900, fontSize: '20px', color: '#e5e5ea', opacity: 0.8, letterSpacing: '-0.05em', lineHeight: 1 }}>
            VISA
          </div>
        </div>
      </div>

      {/* Card Info label row */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 4px', marginTop: '-4px' }}>
        <div>
          <div style={{ fontSize: '16px', fontWeight: 800, color: '#ffffff', fontFamily: 'var(--font-display)' }}>Shift Carbon</div>
          <div style={{ fontSize: '11px', color: '#8c8e8d', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>•••• •••• •••• {card.cardNumber.slice(-4)}</div>
        </div>
        <span 
          style={{ 
            fontSize: '9px', 
            fontWeight: 800, 
            color: card.status === 'ACTIVE' ? '#34c759' : '#ff3b30', 
            background: card.status === 'ACTIVE' ? 'rgba(52, 199, 89, 0.08)' : 'rgba(255, 59, 48, 0.08)', 
            border: card.status === 'ACTIVE' ? '1px solid rgba(52, 199, 89, 0.15)' : '1px solid rgba(255, 59, 48, 0.15)', 
            borderRadius: '12px', 
            padding: '4px 10px',
            textTransform: 'uppercase',
            letterSpacing: '0.05em'
          }}
        >
          {card.status === 'ACTIVE' ? 'ATIVO' : 'BLOQUEADO'}
        </span>
      </div>

      {/* 2. Utility action buttons */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
        <button 
          onClick={handleToggleFreeze}
          disabled={togglingStatus}
          style={{ 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center', 
            gap: '8px', 
            height: '46px', 
            borderRadius: '14px', 
            background: 'rgba(255,255,255,0.02)', 
            border: '1px solid rgba(255,255,255,0.05)', 
            color: '#ffffff', 
            fontSize: '12px', 
            fontWeight: 600, 
            cursor: 'pointer',
            transition: 'all 0.2s'
          }}
          onMouseEnter={(e) => e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)'}
          onMouseLeave={(e) => e.currentTarget.style.borderColor = 'rgba(255,255,255,0.05)'}
        >
          <Lock size={14} style={{ color: card.status === 'ACTIVE' ? '#ff3b30' : '#34c759' }} />
          <span>{card.status === 'ACTIVE' ? 'Bloquear' : 'Desbloquear'}</span>
        </button>

        <button 
          onClick={() => {
            setRevealSensitive(!revealSensitive);
            logAction('info', 'Exibindo dados sensíveis do cartão Visa.');
          }}
          style={{ 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center', 
            gap: '8px', 
            height: '46px', 
            borderRadius: '14px', 
            background: 'rgba(255,255,255,0.02)', 
            border: '1px solid rgba(255,255,255,0.05)', 
            color: '#ffffff', 
            fontSize: '12px', 
            fontWeight: 600, 
            cursor: 'pointer',
            transition: 'all 0.2s'
          }}
          onMouseEnter={(e) => e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)'}
          onMouseLeave={(e) => e.currentTarget.style.borderColor = 'rgba(255,255,255,0.05)'}
        >
          <Unlock size={14} />
          <span>Detalhes</span>
        </button>

        <button 
          onClick={() => alert(`Seu limite de crédito atual é de $${card.spendingLimit.toFixed(2)} USD mensais. Para aumentar o limite, recarregue saldo na carteira.`)}
          style={{ 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center', 
            gap: '8px', 
            height: '46px', 
            borderRadius: '14px', 
            background: 'rgba(255,255,255,0.02)', 
            border: '1px solid rgba(255,255,255,0.05)', 
            color: '#ffffff', 
            fontSize: '12px', 
            fontWeight: 600, 
            cursor: 'pointer',
            transition: 'all 0.2s'
          }}
          onMouseEnter={(e) => e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)'}
          onMouseLeave={(e) => e.currentTarget.style.borderColor = 'rgba(255,255,255,0.05)'}
        >
          <CreditCard size={14} />
          <span>Limites</span>
        </button>
      </div>

      {/* Credit Limit Progress Indicator */}
      <div style={{ background: 'rgba(255,255,255,0.015)', border: '1px solid rgba(255, 255, 255, 0.04)', borderRadius: '18px', padding: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
          <span style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 600 }}>LIMITE UTILIZADO</span>
          <span style={{ fontSize: '12px', fontWeight: 'bold', color: 'white' }}>
            ${card.spentAmount.toFixed(2)} <span style={{ fontSize: '10px', color: '#8c8e8d', fontWeight: 500 }}>de ${card.spendingLimit.toFixed(2)}</span>
          </span>
        </div>
        <div style={{ width: '100%', height: '5px', background: 'rgba(255,255,255,0.04)', borderRadius: '3px', overflow: 'hidden' }}>
          <div 
            style={{ 
              width: `${Math.min((card.spentAmount / card.spendingLimit) * 100, 100)}%`, 
              height: '100%', 
              background: '#ff6600', 
              boxShadow: '0 0 6px rgba(255, 102, 0, 0.1)',
              borderRadius: '3px',
              transition: 'width 0.4s ease'
            }} 
          />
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
