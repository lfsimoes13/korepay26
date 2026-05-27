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
  FileText, 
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
  const [cardTransactions, setCardTransactions] = useState<any[]>([]);

  // Fetch cards on mount
  useEffect(() => {
    fetchCardStatus();
  }, []);

  const fetchCardStatus = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      logAction('info', 'Consultando status de cartões ativos na rede Rain...');
      
      const res = await fetch(`/api/rain-gateway?action=get-cards&userId=${userWallet.email || 'user'}`);
      const data = await res.json();

      if (res.status === 401 || (data.error && data.error.includes('Licença'))) {
        setIsPendingLicense(true);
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
        email: userWallet.email || 'usuario@veloce.bank',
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
        displayName: `${firstName.toUpperCase()} ${lastName.toUpperCase()} (VELOCE)`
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
          <h4 style={{ fontSize: '17px', fontWeight: 800, color: 'white', marginBottom: '8px', fontFamily: 'var(--font-display)' }}>Cartão Corporativo Visa Veloce</h4>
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
    <div className="fade-in" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      
      {/* 1. Premium Glassmorphic Virtual Card Display */}
      <div 
        style={{ 
          background: 'linear-gradient(135deg, rgba(230, 255, 45, 0.05) 0%, rgba(230, 255, 45, 0.01) 100%)', 
          border: '1px solid rgba(255,255,255,0.06)', 
          borderRadius: '24px', 
          padding: '24px', 
          position: 'relative',
          overflow: 'hidden',
          boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
          aspectRatio: '1.586/1'
        }}
      >
        {/* Glow effect */}
        <div style={{ position: 'absolute', top: '-40px', right: '-40px', width: '140px', height: '140px', borderRadius: '50%', background: 'rgba(230, 255, 45, 0.15)', filter: 'blur(30px)', pointerEvents: 'none' }} />
        
        {/* Top bar: Chip & Status */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '28px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <div style={{ width: '36px', height: '26px', borderRadius: '6px', background: 'rgba(255, 255, 255, 0.08)', border: '1px solid rgba(255,255,255,0.12)', position: 'relative' }}>
              <div style={{ position: 'absolute', width: '14px', height: '10px', background: 'rgba(230, 255, 45, 0.2)', top: '8px', left: '11px', borderRadius: '2px' }} />
            </div>
            <span style={{ fontSize: '11px', fontWeight: 800, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>VELOCE VISA</span>
          </div>
          <span 
            style={{ 
              fontSize: '10px', 
              fontWeight: 800, 
              color: card.status === 'ACTIVE' ? 'var(--color-mint)' : 'var(--color-red)', 
              background: card.status === 'ACTIVE' ? 'rgba(230, 255, 45, 0.08)' : 'rgba(255, 51, 68, 0.08)', 
              border: card.status === 'ACTIVE' ? '1px solid rgba(230, 255, 45, 0.15)' : '1px solid rgba(255, 51, 68, 0.15)', 
              borderRadius: '8px', 
              padding: '4px 10px',
              textTransform: 'uppercase'
            }}
          >
            {card.status === 'ACTIVE' ? 'Ativo' : 'Bloqueado'}
          </span>
        </div>

        {/* Card Number */}
        <div 
          onClick={() => copyToClipboard(card.cardNumber, 'NUMBER')}
          title="Clique para copiar"
          style={{ 
            fontSize: '19px', 
            fontWeight: 'bold', 
            color: '#fff', 
            fontFamily: 'var(--font-mono)', 
            letterSpacing: '0.12em', 
            marginBottom: '28px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <span>{revealSensitive ? card.cardNumber : `•••• •••• •••• ${card.cardNumber.slice(-4)}`}</span>
          {copiedText === 'NUMBER' ? <Check size={14} style={{ color: 'var(--color-mint)' }} /> : <Copy size={12} style={{ opacity: 0.4 }} />}
        </div>

        {/* Bottom Metadata */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div>
            <span style={{ fontSize: '8px', color: 'rgba(255,255,255,0.3)', display: 'block', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Titular</span>
            <span style={{ fontSize: '13px', fontWeight: 700, color: '#fff', textTransform: 'uppercase' }}>{card.displayName}</span>
          </div>
          <div style={{ display: 'flex', gap: '20px' }}>
            <div>
              <span style={{ fontSize: '8px', color: 'rgba(255,255,255,0.3)', display: 'block', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Validade</span>
              <span style={{ fontSize: '12px', fontWeight: 'bold', color: '#fff', fontFamily: 'var(--font-mono)' }}>{card.expiryDate}</span>
            </div>
            <div>
              <span style={{ fontSize: '8px', color: 'rgba(255,255,255,0.3)', display: 'block', textTransform: 'uppercase', letterSpacing: '0.05em' }}>CVV</span>
              <span 
                onClick={() => setRevealSensitive(!revealSensitive)}
                style={{ fontSize: '12px', fontWeight: 'bold', color: '#fff', fontFamily: 'var(--font-mono)', cursor: 'pointer', borderBottom: '1px dotted rgba(255,255,255,0.4)' }}
              >
                {revealSensitive ? card.cvv : '•••'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Lock Card Switch Controller & Limit Tracker (Clean Side-by-Side Grid) */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '14px' }}>
        
        {/* Toggle Freeze Switch (Sleek & borderless layout) */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.015)', border: '1px solid rgba(255, 255, 255, 0.04)', borderRadius: '16px', padding: '16px' }}>
          <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
            <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: card.status === 'ACTIVE' ? 'rgba(230, 255, 45, 0.04)' : 'rgba(255, 51, 68, 0.04)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: card.status === 'ACTIVE' ? 'var(--color-mint)' : 'var(--color-red)' }}>
              {card.status === 'ACTIVE' ? <Unlock size={15} /> : <Lock size={15} />}
            </div>
            <div>
              <span style={{ fontSize: '13px', fontWeight: 'bold', color: 'white', display: 'block' }}>Congelar Cartão</span>
              <span style={{ fontSize: '11px', color: 'var(--color-text-muted)', display: 'block', marginTop: '2px' }}>Pausa compras na rede Visa instantaneamente.</span>
            </div>
          </div>

          <label style={{ position: 'relative', display: 'inline-block', width: '44px', height: '24px', flexShrink: 0 }}>
            <input 
              type="checkbox" 
              checked={card.status === 'FROZEN'}
              onChange={handleToggleFreeze}
              disabled={togglingStatus}
              style={{ opacity: 0, width: 0, height: 0 }}
            />
            <span 
              style={{
                position: 'absolute',
                cursor: 'pointer',
                top: 0, left: 0, right: 0, bottom: 0,
                backgroundColor: card.status === 'FROZEN' ? 'var(--color-red)' : 'rgba(255,255,255,0.08)',
                borderRadius: '20px',
                transition: '0.3s',
                display: 'block',
                opacity: togglingStatus ? 0.6 : 1
              }}
            >
              <span 
                style={{
                  position: 'absolute',
                  content: '""',
                  height: '18px', width: '18px',
                  left: card.status === 'FROZEN' ? '22px' : '4px',
                  bottom: '3px',
                  backgroundColor: 'white',
                  borderRadius: '50%',
                  transition: '0.3s'
                }}
              />
            </span>
          </label>
        </div>

        {/* Spend Limit Progress Tracker */}
        <div style={{ background: 'rgba(255,255,255,0.015)', border: '1px solid rgba(255, 255, 255, 0.04)', borderRadius: '16px', padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', color: 'var(--color-text-secondary)', fontWeight: 600 }}>Limite de Crédito Disponível</span>
            <span style={{ fontSize: '13px', fontWeight: 'bold', color: 'white' }}>
              ${card.spentAmount.toFixed(2)} <span style={{ fontSize: '11px', color: 'var(--color-text-muted)', fontWeight: 500 }}>de ${card.spendingLimit.toFixed(2)}</span>
            </span>
          </div>
          <div style={{ width: '100%', height: '5px', background: 'rgba(255,255,255,0.04)', borderRadius: '3px', overflow: 'hidden' }}>
            <div 
              style={{ 
                width: `${Math.min((card.spentAmount / card.spendingLimit) * 100, 100)}%`, 
                height: '100%', 
                background: 'var(--color-mint)', 
                boxShadow: '0 0 6px rgba(230, 255, 45, 0.1)',
                borderRadius: '3px',
                transition: 'width 0.4s ease'
              }} 
            />
          </div>
        </div>

      </div>

      {/* 3. On-Chain Stablecoin Recarga Box (Minimalist Clean Card) */}
      {card.depositAddress && (
        <div style={{ background: 'rgba(255, 255, 255, 0.015)', border: '1px solid rgba(255, 255, 255, 0.04)', borderRadius: '18px', padding: '16px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '8px' }}>
            <QrCode size={15} style={{ color: 'var(--color-mint)' }} />
            <span style={{ fontSize: '12px', fontWeight: 'bold', color: 'white' }}>Recarga com Cripto</span>
          </div>
          <span style={{ fontSize: '11px', color: 'var(--color-text-muted)', display: 'block', lineHeight: '1.4', marginBottom: '12px' }}>
            Transfira USDT SPL (Solana) ou USDT ERC-20 (Base L2) para o endereço abaixo para aumentar o limite do seu cartão Visa instantaneamente:
          </span>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <span 
              style={{ 
                fontFamily: 'var(--font-mono)', 
                fontSize: '11px', 
                color: '#fff', 
                background: 'rgba(0,0,0,0.2)', 
                padding: '8px 12px', 
                borderRadius: '10px', 
                border: '1px solid rgba(255,255,255,0.04)',
                wordBreak: 'break-all',
                flex: 1
              }}
            >
              {card.depositAddress}
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '8px 12px', fontSize: '11.5px', flexShrink: 0, height: '34px', minHeight: '34px', borderRadius: '10px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.06)' }}
              onClick={() => copyToClipboard(card.depositAddress, 'ADDRESS')}
            >
              {copiedText === 'ADDRESS' ? <Check size={12} style={{ color: 'var(--color-mint)' }} /> : <Copy size={12} />}
            </button>
          </div>
        </div>
      )}

      {/* 4. Real-Time Purchases List (Elegant Separators, No Emojis) */}
      <div>
        <h5 style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '10px', paddingLeft: '4px' }}>Histórico do Cartão</h5>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {cardTransactions.length === 0 ? (
            <div style={{ padding: '24px', background: 'rgba(255,255,255,0.01)', border: '1px solid var(--border-fine)', borderRadius: '16px', color: 'var(--color-text-muted)', fontSize: '12.5px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '6px', alignItems: 'center' }}>
              <FileText size={18} style={{ opacity: 0.4 }} />
              <span>Nenhuma compra registrada ainda.</span>
            </div>
          ) : (
            cardTransactions.map((tx: any, idx: number) => (
              <div 
                key={idx}
                style={{ 
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  alignItems: 'center', 
                  padding: '14px 4px', 
                  borderBottom: '1px solid rgba(255, 255, 255, 0.04)',
                  animationDelay: `${idx * 0.05}s`
                }}
              >
                <div>
                  <span style={{ fontSize: '13px', fontWeight: 'bold', color: 'white', display: 'block' }}>{tx.merchantName || 'Estabelecimento Visa'}</span>
                  <span style={{ fontSize: '10.5px', color: 'var(--color-text-muted)', display: 'block', marginTop: '2px' }}>{new Date(tx.timestamp).toLocaleDateString()}</span>
                </div>
                <span style={{ fontSize: '13.5px', fontWeight: 800, color: 'white', fontFamily: 'var(--font-mono)' }}>
                  -${parseFloat(tx.amount).toFixed(2)} USD
                </span>
              </div>
            ))
          )}
        </div>
      </div>

    </div>
  );
};
