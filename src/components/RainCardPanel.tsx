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

  // Fetch cards on mount
  useEffect(() => {
    fetchCardStatus();
  }, []);

  const fetchCardStatus = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      logAction('info', 'Consultando status de cartões ativos na rede Rain...');
      
      // Look up if we have a saved Rain User ID in localStorage for this email
      const savedRainUserId = localStorage.getItem(`rain_user_id_${userWallet.email || 'user'}`);
      const lookupId = savedRainUserId || userWallet.email || 'user';
      
      const res = await fetch(`/api/rain-gateway?action=get-cards&userId=${lookupId}`);
      const data = await res.json();

      if (res.status === 401 || (data.error && data.error.includes('Licença'))) {
        setIsPendingLicense(true);
        setLoading(false);
        return;
      }

      // Handle 404 (User/Route not found) or data errors containing "not found" gracefully.
      // This means the user has not been created yet in the Rain sandbox environment.
      if (res.status === 404 || res.status === 400 || (data.error && data.error.toLowerCase().includes('not found'))) {
        setCard(null);
        logAction('info', 'Usuário ainda não cadastrado na infraestrutura Visa. Pronto para onboarding.');
        setLoading(false);
        return;
      }

      if (!res.ok) {
        throw new Error(data.message || data.error || 'Erro desconhecido ao carregar cartões.');
      }

      if (data && Array.isArray(data) && data.length > 0) {
        // Encontrou um cartão ativo
        const activeCard = data[0];
        setCard(activeCard);
        logAction('success', `Cartão Visa Virtual ${activeCard.cardNumber} carregado com sucesso.`);
        // Busca transações
        fetchTransactions(activeCard.id);
      } else if (data && data.id) {
        // Retorno de objeto único
        setCard(data);
        fetchTransactions(data.id);
      } else {
        // Nenhum cartão emitido
        setCard(null);
        logAction('info', 'Nenhum cartão emitido ainda para esta conta Privy.');
      }
    } catch (err: any) {
      console.error(err);
      setErrorMessage(err.message || 'Falha ao sincronizar com o provedor Rain.');
      logAction('error', `Falha de sincronização Rain: ${err.message}`);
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
        email: userWallet.email || 'usuario@shiftpay.io',
        phone,
        dateOfBirth: '1995-01-01', // Placeholder exigido
        address: {
          street,
          city,
          state,
          postalCode,
          country: 'BR'
        },
        document: {
          type: 'CPF',
          number: documentNumber.replace(/\D/g, '')
        }
      };

      // 1. Cadastra usuário KYC na Rain
      const userRes = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'onboard-user', userData })
      });

      const userResData = await userRes.json();
      if (!userRes.ok) {
        throw new Error(userResData.message || userResData.error || 'Erro no processamento do KYC.');
      }

      logAction('success', `KYC aprovado na rede Visa da Rain! Usuário ID: ${userResData.id || 'criado'}.`);

      // Persist the generated Rain User ID in localStorage for future refreshes
      if (userResData.id) {
        localStorage.setItem(`rain_user_id_${userWallet.email || 'user'}`, userResData.id);
      }

      // 2. Emite o cartão virtual Visa
      logAction('info', 'Solicitando emissão de Cartão de Crédito Visa Virtual...');
      const cardData = {
        type: 'VIRTUAL',
        brand: 'VISA',
        spendingLimit: {
          amount: 2500.00,
          currency: 'USD',
          interval: 'MONTHLY'
        },
        displayName: `${firstName.toUpperCase()} ${lastName.toUpperCase()} (SHIFTPAY)`
      };

      const cardRes = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          action: 'create-card', 
          userId: userResData.id || userWallet.email || 'user', 
          cardData 
        })
      });

      const cardResData = await cardRes.json();
      if (!cardRes.ok) {
        throw new Error(cardResData.message || cardResData.error || 'Falha ao emitir cartão na Visa.');
      }

      logAction('success', `Parabéns! Seu cartão virtual Visa ${cardResData.cardNumber} foi emitido com sucesso.`);
      setCard(cardResData);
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
    const newStatus = card.status === 'ACTIVE' ? 'FROZEN' : 'ACTIVE';
    logAction('info', `${newStatus === 'ACTIVE' ? 'Reativando' : 'Bloqueando'} cartão na rede Visa...`);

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

      setCard({ ...card, status: newStatus });
      logAction('success', `Cartão Visa ${newStatus === 'ACTIVE' ? 'ATIVADO' : 'BLOQUEADO/CONGELADO'} instantaneamente.`);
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

  // ONBOARDING KYC FORM (If card is null)
  if (!card) {
    return (
      <form onSubmit={handleOnboardSubmit} className="fade-in" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ textAlign: 'center', marginBottom: '8px' }}>
          <div style={{ width: '48px', height: '48px', borderRadius: '16px', background: 'rgba(230, 255, 45, 0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px auto', color: 'var(--color-mint)' }}>
            <CreditCard size={22} />
          </div>
          <h4 style={{ fontSize: '16px', fontWeight: 800, color: '#fff', margin: 0, fontFamily: 'var(--font-display)' }}>Solicitar Cartão Visa Virtual</h4>
          <p style={{ fontSize: '12px', color: 'var(--color-text-gray)', marginTop: '4px' }}>Preencha seus dados reais PJ para aprovação imediata na Visa.</p>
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
            <label className="kast-label">CPF PJ/Sócio</label>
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
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '6px' }}>
            <QrCode size={14} style={{ color: '#ff6600' }} />
            <span style={{ fontSize: '12px', fontWeight: 'bold', color: 'white' }}>Recarga Imediata</span>
          </div>
          <span style={{ fontSize: '11px', color: '#8c8e8d', display: 'block', lineHeight: '1.4', marginBottom: '12px' }}>
            Transfira USDT para o endereço do cartão para aumentar o limite on-chain instantaneamente:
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

      {/* 3. Stack of other cards list */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', padding: '0 4px' }}>
          <span style={{ fontSize: '11px', fontWeight: 800, color: '#8c8e8d', letterSpacing: '0.08em', textTransform: 'uppercase' }}>TODOS OS CARTÕES</span>
          <span 
            onClick={() => alert("Solicitação de novo cartão corporativo enviada para análise de conformidade de risco.")} 
            style={{ fontSize: '12px', fontWeight: 700, color: '#ff6600', cursor: 'pointer' }}
          >
            + Solicitar novo
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Shift Orange */}
          <div className="ativo-card" onClick={() => alert("Cartão Shift Orange: 1% cashback ativado em todas as compras.")}>
            <div className="ativo-left">
              <div className="ativo-logo-circle card-preview-orange" style={{ width: '42px', height: '28px', borderRadius: '4px' }}>
                <span style={{ fontSize: '8px', color: '#fff', fontStyle: 'italic', fontWeight: 800 }}>VISA</span>
              </div>
              <div style={{ marginLeft: '4px' }}>
                <span className="ativo-name">Shift Orange</span>
                <span className="ativo-symbol">1% cashback • Grátis</span>
              </div>
            </div>
            <div className="ativo-right">
              <span className="ativo-price" style={{ color: '#ff6600' }}>→</span>
            </div>
          </div>

          {/* Shift Gray */}
          <div className="ativo-card" onClick={() => alert("Cartão Shift Gray: 2% cashback. Assinatura mensal de $9.90 USD.")}>
            <div className="ativo-left">
              <div className="ativo-logo-circle card-preview-gray" style={{ width: '42px', height: '28px', borderRadius: '4px' }}>
                <span style={{ fontSize: '8px', color: '#fff', fontStyle: 'italic', fontWeight: 800 }}>VISA</span>
              </div>
              <div style={{ marginLeft: '4px' }}>
                <span className="ativo-name">Shift Gray</span>
                <span className="ativo-symbol">2% cashback • $9.90</span>
              </div>
            </div>
            <div className="ativo-right">
              <span className="ativo-price" style={{ color: '#8c8e8d' }}>→</span>
            </div>
          </div>

          {/* Shift Black */}
          <div className="ativo-card" onClick={() => alert("Cartão Shift Black: 3% cashback. Apenas para membros selecionados.")}>
            <div className="ativo-left">
              <div className="ativo-logo-circle card-preview-black" style={{ width: '42px', height: '28px', borderRadius: '4px' }}>
                <span style={{ fontSize: '8px', color: '#fff', fontStyle: 'italic', fontWeight: 800 }}>VISA</span>
              </div>
              <div style={{ marginLeft: '4px' }}>
                <span className="ativo-name">Shift Black</span>
                <span className="ativo-symbol">3% cashback • $19.90</span>
              </div>
            </div>
            <div className="ativo-right">
              <span className="ativo-price" style={{ color: '#8c8e8d' }}>→</span>
            </div>
          </div>

          {/* Shift Silver */}
          <div className="ativo-card" onClick={() => alert("Cartão Shift Silver: 1.5% cashback. Disponível para recargas acima de $5.000 USD.")}>
            <div className="ativo-left">
              <div className="ativo-logo-circle card-preview-silver" style={{ width: '42px', height: '28px', borderRadius: '4px' }}>
                <span style={{ fontSize: '8px', color: '#000', fontStyle: 'italic', fontWeight: 800 }}>VISA</span>
              </div>
              <div style={{ marginLeft: '4px' }}>
                <span className="ativo-name">Shift Silver</span>
                <span className="ativo-symbol">1.5% cashback • Grátis</span>
              </div>
            </div>
            <div className="ativo-right">
              <span className="ativo-price" style={{ color: '#8c8e8d' }}>→</span>
            </div>
          </div>
        </div>
      </div>

    </div>
  );
};
