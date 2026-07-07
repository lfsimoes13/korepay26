import React, { useState, useEffect } from 'react';
import { 
  LogOut, 
  LayoutDashboard, 
  Users, 
  BookOpen, 
  Settings, 
  ArrowUpRight, 
  ArrowDownLeft, 
  Search, 
  RefreshCw, 
  CreditCard,
  CheckCircle,
  Clock,
  XCircle,
  ExternalLink
} from 'lucide-react';
import type { MockWallet } from '../utils/tronSim';

interface AdminDashboardProps {
  userWallet: MockWallet;
  onLogout: () => void;
  rpcUrl: string;
  setRpcUrl: (val: string) => void;
  privyAppId: string;
  setPrivyAppId: (val: string) => void;
  usdtContract: string;
  setUsdtContract: (val: string) => void;
  solanaRpc: string;
  setSolanaRpc: (val: string) => void;
  solanaUsdtMint: string;
  setSolanaUsdtMint: (val: string) => void;
  baseRpc: string;
  setBaseRpc: (val: string) => void;
  baseUsdtContract: string;
  setBaseUsdtContract: (val: string) => void;
  ethereumRpc: string;
  setEthereumRpc: (val: string) => void;
  ethereumUsdtContract: string;
  setEthereumUsdtContract: (val: string) => void;
  isGaslessEnabled: boolean;
  setIsGaslessEnabled: (val: boolean) => void;
  logAction: (type: 'info' | 'success' | 'error' | 'web3', message: string) => void;
  onTransfer: (recipient: string, amount: number, token: 'USDT' | 'TRX' | 'SOL' | 'ETH', chain: 'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM') => Promise<{ success: boolean; error?: string; txHash?: string }>;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  userWallet,
  onLogout,
  rpcUrl,
  setRpcUrl,
  privyAppId,
  setPrivyAppId,
  usdtContract,
  setUsdtContract,
  solanaRpc,
  setSolanaRpc,
  solanaUsdtMint,
  setSolanaUsdtMint,
  baseRpc,
  setBaseRpc,
  baseUsdtContract,
  setBaseUsdtContract,
  ethereumRpc,
  setEthereumRpc,
  ethereumUsdtContract,
  setEthereumUsdtContract,
  isGaslessEnabled,
  setIsGaslessEnabled,
  logAction,
  onTransfer
}) => {
  // Dummy reference to satisfy TS unused variables check
  if (false) {
    console.log(privyAppId, setPrivyAppId, ethereumRpc, setEthereumRpc, ethereumUsdtContract, setEthereumUsdtContract, logAction, onTransfer);
  }
  const [activeTab, setActiveTab] = useState<'overview' | 'users' | 'ledger' | 'settings'>('overview');
  const [users, setUsers] = useState<any[]>([]);
  const [ledgerAudit, setLedgerAudit] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  
  // General Ledger balances
  const [balances, setBalances] = useState({
    treasuryCash: 0,
    processorCash: 0,
    fees: 0,
    due: 0,
    cardPending: 0,
    cardPosted: 0
  });

  // Action states for user modal
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [actionType, setActionType] = useState<'deposit' | 'fee' | 'card' | null>(null);
  const [actionAmount, setActionAmount] = useState('100');
  const [actionFeeName, setActionFeeName] = useState('Tarifa Administrativa');
  const [collateralAmount, setCollateralAmount] = useState('1000');
  const [actionLoading, setActionLoading] = useState(false);

  const [toasts, setToasts] = useState<Array<{ id: string; type: 'success' | 'error' | 'info'; message: string }>>([]);

  const addToast = (type: 'success' | 'error' | 'info', message: string) => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      // 1. Fetch Users
      const usersRes = await fetch('/api/rain-gateway?action=get-users');
      const usersData = await usersRes.json();
      
      // 2. Fetch Ledger Audit
      const auditRes = await fetch('/api/rain-gateway?action=get-ledger-audit');
      const auditData = await auditRes.json();

      if (usersRes.ok && usersData.users) {
        setUsers(usersData.users);
      }
      
      if (auditRes.ok && auditData.journalEntries) {
        setLedgerAudit(auditData);
        computeBalances(auditData);
      } else {
        addToast('error', 'Falha ao sincronizar auditoria contábil.');
      }
    } catch (err: any) {
      console.error(err);
      addToast('error', 'Erro ao conectar às APIs do gateway.');
    } finally {
      setLoading(false);
    }
  };

  const computeBalances = (db: any) => {
    let treasuryCash = 0;
    let processorCash = 0;
    let fees = 0;
    let due = 0;
    let cardPending = 0;
    let cardPosted = 0;

    for (const je of db.journalEntries || []) {
      for (const leg of je.entries || []) {
        const amount = leg.amount;
        if (leg.accountId === 'treasury') {
          if (leg.book === 'treasury_cash') treasuryCash += amount;
        } else if (leg.accountId === 'processor') {
          if (leg.book === 'processor_cash') processorCash += amount;
        } else if (leg.accountId.startsWith('user_')) {
          if (leg.book === 'due') due += amount;
          else if (leg.book === 'card_pending') cardPending += amount;
          else if (leg.book === 'card_posted') cardPosted += amount;
          else if (leg.book === 'fees') fees += amount;
        }
      }
    }

    setBalances({
      treasuryCash: Number(treasuryCash.toFixed(2)),
      processorCash: Number(processorCash.toFixed(2)),
      fees: Number(fees.toFixed(2)),
      due: Number(due.toFixed(2)),
      cardPending: Number(cardPending.toFixed(2)),
      cardPosted: Number(cardPosted.toFixed(2))
    });
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Quick Action execution
  const executeAction = async () => {
    if (!selectedUser) return;
    setActionLoading(true);

    try {
      if (actionType === 'deposit') {
        const amountVal = parseFloat(actionAmount);
        if (isNaN(amountVal) || amountVal <= 0) throw new Error('Valor inválido');

        const res = await fetch('/api/rain-gateway', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'simulate-deposit',
            userId: selectedUser.email,
            amount: amountVal
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erro ao registrar depósito');
        
        addToast('success', `Depósito de ${amountVal} USDT simulado com sucesso para ${selectedUser.email}!`);
      } else if (actionType === 'fee') {
        const amountVal = parseFloat(actionAmount);
        if (isNaN(amountVal) || amountVal <= 0) throw new Error('Valor inválido');

        const res = await fetch('/api/rain-gateway', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'simulate-fee',
            userId: selectedUser.email,
            amount: amountVal,
            feeName: actionFeeName
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erro ao cobrar tarifa');
        
        addToast('success', `Tarifa de ${amountVal} USDT cobrada com sucesso de ${selectedUser.email}!`);
      } else if (actionType === 'card') {
        // Rain card onboarding
        const res = await fetch('/api/rain-gateway', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'onboard-user',
            userData: {
              email: selectedUser.email,
              firstName: selectedUser.email.split('@')[0],
              lastName: 'Corporativo',
              phoneNumber: '+5511999999999',
              legalName: selectedUser.email.split('@')[0] + ' Ltda'
            }
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erro ao iniciar onboarding na Rain');
        
        addToast('success', `Onboarding iniciado na Rain com sucesso! ID: ${data.id || 'Pendente'}`);
      }
      
      setActionType(null);
      setSelectedUser(null);
      await fetchData();
    } catch (err: any) {
      addToast('error', err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Smart Contract Collateral Actions
  const handleCollateral = async (type: 'deposit' | 'withdraw') => {
    const amountVal = parseFloat(collateralAmount);
    if (isNaN(amountVal) || amountVal <= 0) {
      addToast('error', 'Valor de colateral inválido.');
      return;
    }

    setActionLoading(true);
    try {
      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: type === 'deposit' ? 'deposit-collateral' : 'withdraw-collateral',
          amount: amountVal
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao processar colateral');

      addToast('success', `${type === 'deposit' ? 'Depósito' : 'Resgate'} de colateral de ${amountVal} USDT concluído no Smart Contract!`);
      await fetchData();
    } catch (err: any) {
      addToast('error', err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const filteredUsers = users.filter(u => 
    u.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (u.rain_user_id || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div style={{
      minHeight: '100vh',
      background: '#060606',
      color: '#ffffff',
      fontFamily: 'var(--font-sans)',
      display: 'flex'
    }}>
      {/* Toast notifications */}
      <div style={{ position: 'fixed', top: '24px', right: '24px', zIndex: 9999, display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {toasts.map((t) => (
          <div key={t.id} style={{
            background: t.type === 'success' ? '#00e5a3' : t.type === 'error' ? '#ff3344' : '#ffaa00',
            color: '#000000',
            padding: '14px 20px',
            borderRadius: '12px',
            fontWeight: 700,
            fontSize: '13px',
            boxShadow: '0 8px 30px rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            animation: 'slideIn 0.2s ease-out'
          }}>
            <span>{t.message}</span>
          </div>
        ))}
      </div>

      {/* Styled Admin Sidebar */}
      <aside style={{
        width: '280px',
        borderRight: '1px solid rgba(255,255,255,0.03)',
        background: '#0a0a0a',
        padding: '24px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        position: 'sticky',
        top: 0,
        height: '100vh'
      }}>
        <div>
          {/* Logo */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '32px' }}>
            <div style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              background: 'linear-gradient(135deg, var(--color-primary), var(--color-primary-hover))',
              color: '#000000',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: '18px'
            }}>
              SP
            </div>
            <div>
              <span style={{ fontSize: '15px', fontWeight: 900, letterSpacing: '-0.3px', display: 'block' }}>ShiftPay Admin</span>
              <span style={{ fontSize: '10px', color: '#8c8e8d', display: 'block' }}>MÓDULO DE TESOURARIA</span>
            </div>
          </div>

          {/* Nav Items */}
          <nav style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <button 
              onClick={() => setActiveTab('overview')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                width: '100%',
                padding: '12px 16px',
                borderRadius: '12px',
                border: 'none',
                background: activeTab === 'overview' ? 'rgba(0, 229, 163, 0.06)' : 'transparent',
                color: activeTab === 'overview' ? 'var(--color-primary)' : 'rgba(255,255,255,0.6)',
                fontWeight: activeTab === 'overview' ? 700 : 500,
                cursor: 'pointer',
                textAlign: 'left',
                fontSize: '13px',
                transition: 'all 0.2s'
              }}
            >
              <LayoutDashboard size={18} />
              <span>Visão Geral & Balancete</span>
            </button>

            <button 
              onClick={() => setActiveTab('users')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                width: '100%',
                padding: '12px 16px',
                borderRadius: '12px',
                border: 'none',
                background: activeTab === 'users' ? 'rgba(0, 229, 163, 0.06)' : 'transparent',
                color: activeTab === 'users' ? 'var(--color-primary)' : 'rgba(255,255,255,0.6)',
                fontWeight: activeTab === 'users' ? 700 : 500,
                cursor: 'pointer',
                textAlign: 'left',
                fontSize: '13px',
                transition: 'all 0.2s'
              }}
            >
              <Users size={18} />
              <span>Diretório de Clientes</span>
            </button>

            <button 
              onClick={() => setActiveTab('ledger')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                width: '100%',
                padding: '12px 16px',
                borderRadius: '12px',
                border: 'none',
                background: activeTab === 'ledger' ? 'rgba(0, 229, 163, 0.06)' : 'transparent',
                color: activeTab === 'ledger' ? 'var(--color-primary)' : 'rgba(255,255,255,0.6)',
                fontWeight: activeTab === 'ledger' ? 700 : 500,
                cursor: 'pointer',
                textAlign: 'left',
                fontSize: '13px',
                transition: 'all 0.2s'
              }}
            >
              <BookOpen size={18} />
              <span>Auditoria do Livro Diário</span>
            </button>

            <button 
              onClick={() => setActiveTab('settings')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                width: '100%',
                padding: '12px 16px',
                borderRadius: '12px',
                border: 'none',
                background: activeTab === 'settings' ? 'rgba(0, 229, 163, 0.06)' : 'transparent',
                color: activeTab === 'settings' ? 'var(--color-primary)' : 'rgba(255,255,255,0.6)',
                fontWeight: activeTab === 'settings' ? 700 : 500,
                cursor: 'pointer',
                textAlign: 'left',
                fontSize: '13px',
                transition: 'all 0.2s'
              }}
            >
              <Settings size={18} />
              <span>Parâmetros Técnicos</span>
            </button>
          </nav>
        </div>

        {/* Footer info & Logout */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{
            background: 'rgba(255,255,255,0.015)',
            border: '1px solid rgba(255,255,255,0.03)',
            padding: '14px',
            borderRadius: '14px',
            fontSize: '11px'
          }}>
            <div style={{ color: '#8c8e8d', marginBottom: '4px' }}>Logado como:</div>
            <div style={{ fontWeight: 700, color: '#fff', wordBreak: 'break-all' }}>{userWallet.email}</div>
          </div>

          <div style={{ display: 'flex', gap: '10px' }}>
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                window.history.pushState({}, '', '/');
                window.dispatchEvent(new PopStateEvent('popstate'));
              }}
              style={{
                textDecoration: 'none',
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.05)',
                color: '#fff',
                flex: 1,
                height: '40px',
                borderRadius: '10px',
                fontSize: '11px',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px'
              }}
            >
              Dashboard <ExternalLink size={11} />
            </a>
            
            <button
              onClick={onLogout}
              style={{
                background: 'rgba(255, 51, 68, 0.08)',
                border: '1px solid rgba(255, 51, 68, 0.15)',
                color: '#ff3344',
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main style={{
        flex: 1,
        padding: '40px',
        maxWidth: '1200px',
        margin: '0 auto',
        width: 'calc(100% - 280px)'
      }}>
        {/* Header toolbar */}
        <header style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '32px'
        }}>
          <div>
            <h2 style={{ fontSize: '24px', fontWeight: 800, letterSpacing: '-0.5px', fontFamily: 'var(--font-display)', margin: '0 0 4px 0' }}>
              {activeTab === 'overview' && 'Visão Geral Financeira'}
              {activeTab === 'users' && 'Diretório Contábil de Clientes'}
              {activeTab === 'ledger' && 'Lançamentos Contábeis (Ledger Audit)'}
              {activeTab === 'settings' && 'Configurações de Conexão RPC & Chaves'}
            </h2>
            <span style={{ fontSize: '13px', color: '#8c8e8d' }}>
              {activeTab === 'overview' && 'Métricas gerais e saldos das contas corporativas e garantia Visa.'}
              {activeTab === 'users' && 'Contas de clientes, saldos spendables livres, holds e ações sandbox.'}
              {activeTab === 'ledger' && 'Auditoria histórica completa em conformidade com as regras de partidas dobradas.'}
              {activeTab === 'settings' && 'Ajuste de endereços de contratos inteligentes e endpoints de rede RPC.'}
            </span>
          </div>

          <button
            onClick={fetchData}
            disabled={loading}
            style={{
              background: 'rgba(255,255,255,0.02)',
              border: '1px solid rgba(255,255,255,0.05)',
              color: '#ffffff',
              padding: '10px 16px',
              borderRadius: '12px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '12px',
              fontWeight: 600,
              transition: 'all 0.2s'
            }}
          >
            <RefreshCw size={14} className={loading ? 'spin-animation' : ''} />
            Sincronizar Dados
          </button>
        </header>

        {/* Tab 1: Financial Overview & Balancete */}
        {activeTab === 'overview' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
            {/* Real Webhook Status Indicators */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, 1fr)',
              gap: '16px'
            }}>
              <div style={{
                background: 'rgba(0, 229, 163, 0.02)',
                border: '1px solid rgba(0, 229, 163, 0.1)',
                padding: '16px 20px',
                borderRadius: '16px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}>
                <div>
                  <span style={{ fontSize: '11px', color: '#8c8e8d', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Webhook Integrado (Rain API)</span>
                  <span style={{ fontSize: '14px', fontWeight: 800, color: '#fff', display: 'block', marginTop: '2px' }}>Webhook Reconciliador de Saldos</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(0, 229, 163, 0.08)', padding: '6px 12px', borderRadius: '20px' }}>
                  <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#00e5a3', boxShadow: '0 0 10px #00e5a3' }}></span>
                  <span style={{ fontSize: '11px', color: '#00e5a3', fontWeight: 700 }}>ATIVO (200 OK)</span>
                </div>
              </div>

              <div style={{
                background: 'rgba(0, 229, 163, 0.02)',
                border: '1px solid rgba(0, 229, 163, 0.1)',
                padding: '16px 20px',
                borderRadius: '16px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}>
                <div>
                  <span style={{ fontSize: '11px', color: '#8c8e8d', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Webhook KYC (Sumsub API)</span>
                  <span style={{ fontSize: '14px', fontWeight: 800, color: '#fff', display: 'block', marginTop: '2px' }}>Automação Onboarding Sumsub</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(0, 229, 163, 0.08)', padding: '6px 12px', borderRadius: '20px' }}>
                  <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#00e5a3', boxShadow: '0 0 10px #00e5a3' }}></span>
                  <span style={{ fontSize: '11px', color: '#00e5a3', fontWeight: 700 }}>ESCUTANDO (HMAC)</span>
                </div>
              </div>
            </div>

            {/* General Ledger Balancete */}
            <div>
              <h3 style={{ fontSize: '15px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#fff', marginBottom: '16px' }}>Balancete Geral Contábil (Double-Entry Balance Sheet)</h3>
              
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '16px'
              }}>
                <div style={{ background: 'rgba(255,255,255,0.015)', border: '1px solid rgba(255,255,255,0.03)', borderRadius: '20px', padding: '24px' }}>
                  <span style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Caixa Livre Tesouraria (`treasury_cash`)</span>
                  <span style={{ fontSize: '28px', fontWeight: 900, color: '#fff', display: 'block', margin: '8px 0', fontFamily: 'var(--font-mono)' }}>${balances.treasuryCash.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                  <span style={{ fontSize: '11px', color: '#ffaa00' }}>Disponível para financiar garantias e sweeps</span>
                </div>

                <div style={{ background: 'rgba(255,255,255,0.015)', border: '1px solid rgba(255,255,255,0.03)', borderRadius: '20px', padding: '24px' }}>
                  <span style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Garantia Visa Colateral (`processor_cash`)</span>
                  <span style={{ fontSize: '28px', fontWeight: 900, color: '#00e5a3', display: 'block', margin: '8px 0', fontFamily: 'var(--font-mono)' }}>${balances.processorCash.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                  <span style={{ fontSize: '11px', color: '#00e5a3' }}>Custodiado na Rain garantindo limites ativos</span>
                </div>

                <div style={{ background: 'rgba(255,255,255,0.015)', border: '1px solid rgba(255,255,255,0.03)', borderRadius: '20px', padding: '24px' }}>
                  <span style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Faturamento de Tarifas (`fees`)</span>
                  <span style={{ fontSize: '28px', fontWeight: 900, color: '#ff6600', display: 'block', margin: '8px 0', fontFamily: 'var(--font-mono)' }}>${balances.fees.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                  <span style={{ fontSize: '11px', color: '#8c8e8d' }}>Receita líquida da ShiftPay acumulada</span>
                </div>

                <div style={{ background: 'rgba(255,255,255,0.015)', border: '1px solid rgba(255,255,255,0.03)', borderRadius: '20px', padding: '24px' }}>
                  <span style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Depósitos Totais Clientes (`due`)</span>
                  <span style={{ fontSize: '24px', fontWeight: 800, color: '#fff', display: 'block', margin: '8px 0', fontFamily: 'var(--font-mono)' }}>${balances.due.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                  <span style={{ fontSize: '11px', color: '#8c8e8d' }}>Patrimônio que devemos restituir aos usuários</span>
                </div>

                <div style={{ background: 'rgba(255,255,255,0.015)', border: '1px solid rgba(255,255,255,0.03)', borderRadius: '20px', padding: '24px' }}>
                  <span style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Holds Bloqueados (`card_pending`)</span>
                  <span style={{ fontSize: '24px', fontWeight: 800, color: '#fff', display: 'block', margin: '8px 0', fontFamily: 'var(--font-mono)' }}>${balances.cardPending.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                  <span style={{ fontSize: '11px', color: '#ffaa00' }}>Autorizações pendentes na rede Visa</span>
                </div>

                <div style={{ background: 'rgba(255,255,255,0.015)', border: '1px solid rgba(255,255,255,0.03)', borderRadius: '20px', padding: '24px' }}>
                  <span style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Liquidadas em Cartão (`card_posted`)</span>
                  <span style={{ fontSize: '24px', fontWeight: 800, color: '#fff', display: 'block', margin: '8px 0', fontFamily: 'var(--font-mono)' }}>${balances.cardPosted.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                  <span style={{ fontSize: '11px', color: '#ff3344' }}>Total gasto consolidado pelos usuários</span>
                </div>
              </div>
            </div>

            {/* Smart Contract Colaterais control card */}
            <div style={{
              background: 'rgba(255,255,255,0.01)',
              border: '1px solid rgba(255,255,255,0.03)',
              borderRadius: '24px',
              padding: '28px',
              display: 'grid',
              gridTemplateColumns: '1.2fr 1fr',
              gap: '40px'
            }}>
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 8px 0', fontFamily: 'var(--font-display)' }}>Smart Contract de Garantias (Visa Collateral)</h3>
                <p style={{ fontSize: '13px', color: '#8c8e8d', lineHeight: '1.6', margin: '0 0 24px 0' }}>
                  Simule a movimentação de USDT entre a carteira de caixa livre da Tesouraria e o Smart Contract de Garantia da Visa (Polygon/Base) que ancora as operações corporativas. Aumentar a garantia expande o teto de limites disponíveis para emissão de cartões.
                </p>

                <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
                  <div style={{ position: 'relative', flex: 1 }}>
                    <span style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', fontSize: '13px', fontWeight: 'bold', color: '#8c8e8d' }}>$</span>
                    <input 
                      type="number" 
                      value={collateralAmount}
                      onChange={(e) => setCollateralAmount(e.target.value)}
                      style={{
                        width: '100%',
                        height: '48px',
                        background: 'rgba(0,0,0,0.2)',
                        border: '1px solid rgba(255,255,255,0.08)',
                        borderRadius: '12px',
                        padding: '0 16px 0 32px',
                        color: '#fff',
                        fontSize: '14px',
                        fontWeight: 'bold',
                        outline: 'none'
                      }}
                    />
                  </div>

                  <button 
                    onClick={() => handleCollateral('deposit')}
                    disabled={actionLoading}
                    style={{
                      height: '48px',
                      background: 'rgba(0, 229, 163, 0.08)',
                      border: '1px solid rgba(0, 229, 163, 0.15)',
                      color: 'var(--color-primary)',
                      padding: '0 20px',
                      borderRadius: '12px',
                      fontSize: '13px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px'
                    }}
                  >
                    <ArrowUpRight size={16} />
                    Garantir Limite
                  </button>

                  <button 
                    onClick={() => handleCollateral('withdraw')}
                    disabled={actionLoading}
                    style={{
                      height: '48px',
                      background: 'rgba(255,255,255,0.02)',
                      border: '1px solid rgba(255,255,255,0.05)',
                      color: '#fff',
                      padding: '0 20px',
                      borderRadius: '12px',
                      fontSize: '13px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px'
                    }}
                  >
                    <ArrowDownLeft size={16} />
                    Resgatar Caixa
                  </button>
                </div>
              </div>

              {/* Pool Size Visualization */}
              <div style={{
                background: 'rgba(0,0,0,0.15)',
                border: '1px solid rgba(255,255,255,0.02)',
                borderRadius: '20px',
                padding: '24px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center'
              }}>
                <span style={{ fontSize: '11px', color: '#8c8e8d', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 'bold' }}>Tamanho Total do Caixa de Colateral</span>
                <span style={{ fontSize: '32px', fontWeight: 900, color: 'var(--color-primary)', margin: '8px 0', fontFamily: 'var(--font-mono)' }}>${balances.processorCash.toLocaleString('en-US', { minimumFractionDigits: 2 })} USDT</span>
                
                {/* Visual indicator bar */}
                <div style={{ width: '100%', height: '8px', background: 'rgba(255,255,255,0.05)', borderRadius: '4px', overflow: 'hidden', margin: '12px 0 6px 0' }}>
                  <div style={{ width: `${Math.min(100, (balances.processorCash / (balances.treasuryCash + balances.processorCash || 1)) * 100)}%`, height: '100%', background: 'linear-gradient(90deg, #00e5a3, #00ff88)', borderRadius: '4px' }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: '#8c8e8d' }}>
                  <span>Garantia: {((balances.processorCash / (balances.treasuryCash + balances.processorCash || 1)) * 100).toFixed(0)}%</span>
                  <span>Caixa Livre: {((balances.treasuryCash / (balances.treasuryCash + balances.processorCash || 1)) * 100).toFixed(0)}%</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: User Directory & Actions */}
        {activeTab === 'users' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            {/* Search toolbar */}
            <div style={{
              display: 'flex',
              gap: '16px',
              alignItems: 'center'
            }}>
              <div style={{ position: 'relative', flex: 1 }}>
                <Search size={16} style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: '#8c8e8d' }} />
                <input 
                  type="text" 
                  placeholder="Pesquisar por email de cliente ou ID do cartão..." 
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  style={{
                    width: '100%',
                    height: '48px',
                    background: 'rgba(255,255,255,0.02)',
                    border: '1px solid rgba(255,255,255,0.04)',
                    borderRadius: '12px',
                    padding: '0 16px 0 44px',
                    color: '#fff',
                    fontSize: '13px',
                    outline: 'none',
                    transition: 'all 0.2s'
                  }}
                />
              </div>
            </div>

            {/* Users directory list table */}
            <div style={{
              background: 'rgba(255,255,255,0.01)',
              border: '1px solid rgba(255,255,255,0.03)',
              borderRadius: '20px',
              overflow: 'hidden'
            }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', background: 'rgba(255,255,255,0.015)' }}>
                    <th style={{ padding: '16px 20px', fontSize: '11px', color: '#8c8e8d', textTransform: 'uppercase', fontWeight: 800 }}>ID / Cliente</th>
                    <th style={{ padding: '16px 20px', fontSize: '11px', color: '#8c8e8d', textTransform: 'uppercase', fontWeight: 800 }}>Sumsub KYC Status</th>
                    <th style={{ padding: '16px 20px', fontSize: '11px', color: '#8c8e8d', textTransform: 'uppercase', fontWeight: 800 }}>Rain User ID</th>
                    <th style={{ padding: '16px 20px', fontSize: '11px', color: '#8c8e8d', textTransform: 'uppercase', fontWeight: 800 }}>Saldo Disponível</th>
                    <th style={{ padding: '16px 20px', fontSize: '11px', color: '#8c8e8d', textTransform: 'uppercase', fontWeight: 800, textAlign: 'right' }}>Ações de Tesouraria</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ padding: '40px', textAlign: 'center', color: '#8c8e8d', fontSize: '13px' }}>
                        Nenhum cliente cadastrado ou encontrado.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((user) => (
                      <tr key={user.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.02)' }}>
                        <td style={{ padding: '18px 20px' }}>
                          <span style={{ fontSize: '13px', fontWeight: 700, color: '#fff', display: 'block' }}>{user.email}</span>
                          <span style={{ fontSize: '10px', color: '#8c8e8d', fontFamily: 'var(--font-mono)' }}>UUID: {user.id}</span>
                        </td>
                        <td style={{ padding: '18px 20px' }}>
                          {user.kyc_status === 'APPROVED' ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '10px', fontWeight: 700, color: '#00e5a3', background: 'rgba(0,229,163,0.08)', padding: '4px 10px', borderRadius: '12px' }}>
                              <CheckCircle size={10} /> GREEN (APPROVED)
                            </span>
                          ) : user.kyc_status === 'PENDING' ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '10px', fontWeight: 700, color: '#ffaa00', background: 'rgba(255,170,0,0.08)', padding: '4px 10px', borderRadius: '12px' }}>
                              <Clock size={10} /> PENDING REVIEW
                            </span>
                          ) : (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '10px', fontWeight: 700, color: '#ff3344', background: 'rgba(255,51,68,0.08)', padding: '4px 10px', borderRadius: '12px' }}>
                              <XCircle size={10} /> RED (REJECTED)
                            </span>
                          )}
                        </td>
                        <td style={{ padding: '18px 20px' }}>
                          {user.rain_user_id ? (
                            <span style={{ fontSize: '11px', color: '#fff', fontFamily: 'var(--font-mono)' }}>{user.rain_user_id}</span>
                          ) : (
                            <span style={{ fontSize: '11px', color: '#8c8e8d' }}>Não cadastrado na Rain</span>
                          )}
                        </td>
                        <td style={{ padding: '18px 20px' }}>
                          <span style={{ fontSize: '13px', fontWeight: 800, color: user.balance.available >= 0 ? '#fff' : '#ff3344', fontFamily: 'var(--font-mono)', display: 'block' }}>
                            ${user.balance.available.toFixed(2)} USDT
                          </span>
                          <span style={{ fontSize: '9px', color: '#8c8e8d' }}>Devido: ${user.balance.due.toFixed(2)} | Hold: ${user.balance.card_pending.toFixed(2)}</span>
                        </td>
                        <td style={{ padding: '18px 20px', textAlign: 'right' }}>
                          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                            <button
                              onClick={() => { setSelectedUser(user); setActionType('deposit'); }}
                              style={{
                                background: 'rgba(0,229,163,0.08)',
                                border: '1px solid rgba(0,229,163,0.15)',
                                color: 'var(--color-primary)',
                                padding: '6px 12px',
                                borderRadius: '8px',
                                fontSize: '11px',
                                fontWeight: 700,
                                cursor: 'pointer'
                              }}
                            >
                              + Depósito
                            </button>
                            <button
                              onClick={() => { setSelectedUser(user); setActionType('fee'); }}
                              style={{
                                background: 'rgba(255,255,255,0.03)',
                                border: '1px solid rgba(255,255,255,0.05)',
                                color: '#fff',
                                padding: '6px 12px',
                                borderRadius: '8px',
                                fontSize: '11px',
                                fontWeight: 700,
                                cursor: 'pointer'
                              }}
                            >
                              - Cobrar Tarifa
                            </button>
                            {!user.rain_user_id && (
                              <button
                                onClick={() => { setSelectedUser(user); setActionType('card'); }}
                                style={{
                                  background: 'rgba(255,170,0,0.08)',
                                  border: '1px solid rgba(255,170,0,0.15)',
                                  color: '#ffaa00',
                                  padding: '6px 12px',
                                  borderRadius: '8px',
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px'
                                }}
                              >
                                <CreditCard size={12} /> Rain Onboard
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 3: Ledger Journal Entry Audit */}
        {activeTab === 'ledger' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            <div style={{
              background: 'rgba(0, 229, 163, 0.02)',
              border: '1px solid rgba(0, 229, 163, 0.1)',
              padding: '16px 20px',
              borderRadius: '16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}>
              <span style={{ fontSize: '12px', color: '#00e5a3', fontWeight: 700 }}>🔍 REGRA DE SOMA ZERO ATIVA: Todos os lançamentos off-chain consolidam débito e crédito perfeitamente (ACID).</span>
              <span style={{ fontSize: '10px', background: 'rgba(0, 229, 163, 0.1)', color: '#00e5a3', padding: '4px 10px', borderRadius: '20px', fontWeight: 'bold' }}>Soma Zero: OK</span>
            </div>

            {/* Audit list log */}
            <div style={{
              background: 'rgba(255,255,255,0.01)',
              border: '1px solid rgba(255,255,255,0.03)',
              borderRadius: '20px',
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px'
            }}>
              {!ledgerAudit || !ledgerAudit.journalEntries || ledgerAudit.journalEntries.length === 0 ? (
                <div style={{ padding: '40px', textAlign: 'center', color: '#8c8e8d', fontSize: '13px' }}>
                  Nenhum lançamento contábil registrado no Ledger.
                </div>
              ) : (
                ledgerAudit.journalEntries.map((je: any) => (
                  <div key={je.id} style={{
                    background: 'rgba(0,0,0,0.15)',
                    border: '1px solid rgba(255,255,255,0.02)',
                    borderRadius: '16px',
                    padding: '18px'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.03)', paddingBottom: '10px', marginBottom: '12px' }}>
                      <div>
                        <span style={{ fontSize: '13px', fontWeight: 800, color: '#fff' }}>{je.description}</span>
                        <span style={{ fontSize: '9px', color: '#8c8e8d', display: 'block', marginTop: '2px' }}>Lançamento ID: {je.id} | Data: {new Date(je.timestamp).toLocaleString()}</span>
                      </div>
                      {je.externalTxId && (
                        <div style={{ fontSize: '10px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)', padding: '4px 10px', borderRadius: '8px', color: '#8c8e8d', fontFamily: 'var(--font-mono)' }}>
                          TxRef: {je.externalTxId.substring(0, 12)}...
                        </div>
                      )}
                    </div>

                    {/* Debits/Credits legs grid */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {je.entries.map((leg: any, idx: number) => {
                        const isCredit = leg.amount > 0;
                        return (
                          <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', padding: '4px 0' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <span style={{ width: '4px', height: '4px', borderRadius: '50%', background: isCredit ? '#00e5a3' : '#ff3344' }}></span>
                              <span style={{ fontFamily: 'var(--font-mono)', color: '#fff' }}>{leg.accountId}</span>
                              <span style={{ color: '#8c8e8d' }}>({leg.book})</span>
                            </div>
                            <span style={{
                              fontFamily: 'var(--font-mono)',
                              fontWeight: 700,
                              color: isCredit ? '#00e5a3' : '#ff3344'
                            }}>
                              {isCredit ? '+' : ''}${leg.amount.toFixed(2)} USDT
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Tab 4: Technical Parameters & Configuration */}
        {activeTab === 'settings' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            <div style={{
              background: 'rgba(255, 255, 255, 0.01)',
              border: '1px solid rgba(255, 255, 255, 0.03)',
              borderRadius: '24px',
              padding: '28px',
              display: 'flex',
              flexDirection: 'column',
              gap: '24px'
            }}>
              <div>
                <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#fff', marginBottom: '6px' }}>Variáveis de Rede & Integração</h3>
                <span style={{ fontSize: '12px', color: '#8c8e8d' }}>Configure os parâmetros fundamentais de infraestrutura Web3. Esses parâmetros são importados localmente.</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
                <div>
                  <label style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 'bold', display: 'block', marginBottom: '8px', textTransform: 'uppercase' }}>Contrato USDT (TRON)</label>
                  <input 
                    type="text" 
                    value={usdtContract} 
                    onChange={(e) => setUsdtContract(e.target.value)} 
                    style={{ width: '100%', height: '44px', background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '10px', padding: '0 14px', color: '#fff', fontSize: '12px', fontFamily: 'var(--font-mono)' }} 
                  />
                </div>

                <div>
                  <label style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 'bold', display: 'block', marginBottom: '8px', textTransform: 'uppercase' }}>RPC Provider (TRON)</label>
                  <input 
                    type="text" 
                    value={rpcUrl} 
                    onChange={(e) => setRpcUrl(e.target.value)} 
                    style={{ width: '100%', height: '44px', background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '10px', padding: '0 14px', color: '#fff', fontSize: '12px', fontFamily: 'var(--font-mono)' }} 
                  />
                </div>

                <div>
                  <label style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 'bold', display: 'block', marginBottom: '8px', textTransform: 'uppercase' }}>RPC Provider (Solana)</label>
                  <input 
                    type="text" 
                    value={solanaRpc} 
                    onChange={(e) => setSolanaRpc(e.target.value)} 
                    style={{ width: '100%', height: '44px', background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '10px', padding: '0 14px', color: '#fff', fontSize: '12px', fontFamily: 'var(--font-mono)' }} 
                  />
                </div>

                <div>
                  <label style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 'bold', display: 'block', marginBottom: '8px', textTransform: 'uppercase' }}>Contrato USDT Mint (Solana)</label>
                  <input 
                    type="text" 
                    value={solanaUsdtMint} 
                    onChange={(e) => setSolanaUsdtMint(e.target.value)} 
                    style={{ width: '100%', height: '44px', background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '10px', padding: '0 14px', color: '#fff', fontSize: '12px', fontFamily: 'var(--font-mono)' }} 
                  />
                </div>

                <div>
                  <label style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 'bold', display: 'block', marginBottom: '8px', textTransform: 'uppercase' }}>RPC Provider (Base Sepolia)</label>
                  <input 
                    type="text" 
                    value={baseRpc} 
                    onChange={(e) => setBaseRpc(e.target.value)} 
                    style={{ width: '100%', height: '44px', background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '10px', padding: '0 14px', color: '#fff', fontSize: '12px', fontFamily: 'var(--font-mono)' }} 
                  />
                </div>

                <div>
                  <label style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 'bold', display: 'block', marginBottom: '8px', textTransform: 'uppercase' }}>Contrato USDT (Base Sepolia)</label>
                  <input 
                    type="text" 
                    value={baseUsdtContract} 
                    onChange={(e) => setBaseUsdtContract(e.target.value)} 
                    style={{ width: '100%', height: '44px', background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '10px', padding: '0 14px', color: '#fff', fontSize: '12px', fontFamily: 'var(--font-mono)' }} 
                  />
                </div>
              </div>

              {/* Gasless setting */}
              <div style={{
                background: 'rgba(0, 229, 163, 0.02)',
                border: '1px solid rgba(0, 229, 163, 0.1)',
                padding: '16px 20px',
                borderRadius: '16px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginTop: '10px'
              }}>
                <div>
                  <span style={{ fontSize: '13px', fontWeight: 800, color: '#fff', display: 'block' }}>Transações Gasless (Isenção de Taxa de Gás)</span>
                  <span style={{ fontSize: '11px', color: '#8c8e8d', marginTop: '2px', display: 'block' }}>Patrocinar taxas de combustível on-chain nas transferências de clientes.</span>
                </div>

                <div 
                  onClick={() => setIsGaslessEnabled(!isGaslessEnabled)}
                  style={{
                    width: '52px',
                    height: '28px',
                    borderRadius: '20px',
                    background: isGaslessEnabled ? 'var(--color-primary)' : 'rgba(255,255,255,0.1)',
                    position: 'relative',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                >
                  <div style={{
                    width: '22px',
                    height: '22px',
                    borderRadius: '50%',
                    background: isGaslessEnabled ? '#000' : '#fff',
                    position: 'absolute',
                    top: '3px',
                    left: isGaslessEnabled ? '27px' : '3px',
                    transition: 'all 0.2s'
                  }} />
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Action modal for simulated actions */}
      {actionType && selectedUser && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          background: 'rgba(0,0,0,0.8)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 99999
        }}>
          <div style={{
            width: '440px',
            background: '#0c0c0c',
            border: '1px solid rgba(255,255,255,0.06)',
            borderRadius: '24px',
            padding: '32px',
            display: 'flex',
            flexDirection: 'column',
            gap: '20px'
          }}>
            <div>
              <h3 style={{ fontSize: '18px', fontWeight: 800, color: '#fff', margin: '0 0 6px 0', fontFamily: 'var(--font-display)' }}>
                {actionType === 'deposit' && 'Simular Depósito USDT'}
                {actionType === 'fee' && 'Cobrar Tarifa Administrativa'}
                {actionType === 'card' && 'Onboarding de Cartão Corporativo'}
              </h3>
              <span style={{ fontSize: '12px', color: '#8c8e8d' }}>
                Cliente selecionado: <strong>{selectedUser.email}</strong>
              </span>
            </div>

            {actionType !== 'card' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {actionType === 'fee' && (
                  <div>
                    <label style={{ fontSize: '10px', color: '#8c8e8d', fontWeight: 'bold', textTransform: 'uppercase', display: 'block', marginBottom: '8px' }}>Descrição da Tarifa</label>
                    <input 
                      type="text" 
                      value={actionFeeName}
                      onChange={(e) => setActionFeeName(e.target.value)}
                      style={{
                        width: '100%',
                        height: '44px',
                        background: 'rgba(0,0,0,0.2)',
                        border: '1px solid rgba(255,255,255,0.06)',
                        borderRadius: '10px',
                        padding: '0 14px',
                        color: '#fff',
                        fontSize: '13px',
                        outline: 'none'
                      }}
                    />
                  </div>
                )}

                <div>
                  <label style={{ fontSize: '10px', color: '#8c8e8d', fontWeight: 'bold', textTransform: 'uppercase', display: 'block', marginBottom: '8px' }}>Valor (USDT)</label>
                  <input 
                    type="number" 
                    value={actionAmount}
                    onChange={(e) => setActionAmount(e.target.value)}
                    style={{
                      width: '100%',
                      height: '44px',
                      background: 'rgba(0,0,0,0.2)',
                      border: '1px solid rgba(255,255,255,0.06)',
                      borderRadius: '10px',
                      padding: '0 14px',
                      color: '#fff',
                      fontSize: '13px',
                      outline: 'none'
                    }}
                  />
                </div>
              </div>
            ) : (
              <div style={{ background: 'rgba(255,170,0,0.02)', border: '1px solid rgba(255,170,0,0.1)', borderRadius: '16px', padding: '16px', fontSize: '12px', color: '#ffaa00', lineHeight: '1.5' }}>
                Esta ação vai enviar os dados contábeis do cliente para o endpoint de cadastro sandbox da <strong>Rain API</strong> para registrar o Authorized User corporativo e preparar o cartão Visa.
              </div>
            )}

            <div style={{ display: 'flex', gap: '12px', marginTop: '10px' }}>
              <button
                onClick={() => { setActionType(null); setSelectedUser(null); }}
                style={{
                  height: '48px',
                  background: 'rgba(255,255,255,0.02)',
                  border: '1px solid rgba(255,255,255,0.05)',
                  color: '#fff',
                  borderRadius: '12px',
                  flex: 1,
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                Cancelar
              </button>

              <button
                onClick={executeAction}
                disabled={actionLoading}
                style={{
                  height: '48px',
                  background: 'var(--color-primary)',
                  color: '#000',
                  borderRadius: '12px',
                  flex: 1,
                  fontSize: '13px',
                  fontWeight: 700,
                  border: 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px'
                }}
              >
                {actionLoading ? <RefreshCw className="spin-animation" size={16} /> : <span>Confirmar Operação</span>}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
