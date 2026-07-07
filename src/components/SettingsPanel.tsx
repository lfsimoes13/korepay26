import React, { useState, useEffect } from 'react';
import { X, Settings, Cpu, RefreshCw, Send, CheckCircle2, AlertCircle, Shield, ArrowDownRight } from 'lucide-react';
import { TronIcon, SolanaIcon, BaseIcon, UsdtIcon, EthereumIcon } from './NetworkIcons';
import type { MockWallet } from '../utils/tronSim';

interface SettingsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  privyAppId: string;
  setPrivyAppId: (val: string) => void;
  usdtContract: string;
  setUsdtContract: (val: string) => void;
  rpcUrl: string;
  setRpcUrl: (val: string) => void;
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
  inline?: boolean;
  userWallet: MockWallet;
  logAction: (type: 'info' | 'success' | 'error' | 'web3', msg: string) => void;
  onRefreshLedger?: () => void;
  onTransfer?: (recipient: string, amount: number, token: 'USDT' | 'TRX' | 'SOL' | 'ETH', chain: 'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM') => Promise<{ success: boolean; error?: string; txHash?: string }>;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  isOpen,
  onClose,
  privyAppId: _privyAppId,
  setPrivyAppId: _setPrivyAppId,
  usdtContract,
  setUsdtContract: _setUsdtContract,
  rpcUrl,
  setRpcUrl: _setRpcUrl,
  solanaRpc,
  setSolanaRpc: _setRpcUrlSolana,
  solanaUsdtMint,
  setSolanaUsdtMint: _setUsdtMintSolana,
  baseRpc,
  setBaseRpc: _setRpcUrlBase,
  baseUsdtContract,
  setBaseUsdtContract: _setUsdtContractBase,
  ethereumRpc,
  setEthereumRpc: _setRpcUrlEth,
  ethereumUsdtContract,
  setEthereumUsdtContract: _setUsdtContractEth,
  isGaslessEnabled,
  setIsGaslessEnabled,
  inline = false,
  userWallet,
  logAction,
  onRefreshLedger,
  onTransfer,
}) => {
  const [activeTab, setActiveTab] = useState<'GENERAL' | 'TRON' | 'SOLANA' | 'BASE' | 'ETH_CEX' | 'SANDBOX'>('GENERAL');
  
  // Sandbox states
  const [corporateId, setCorporateId] = useState<string>(localStorage.getItem('rain_corporate_id') || '');
  const [userId, setUserId] = useState<string>('');
  const [depositAmount, setDepositAmount] = useState<string>('100');
  const [feeAmount, setFeeAmount] = useState<string>('5.00');
  const [feeName, setFeeName] = useState<string>('Mensalidade de Cartão');
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [ledgerAudit, setLedgerAudit] = useState<any>(null);
  const [loadingAudit, setLoadingAudit] = useState(false);

  // Default EVM Admin Treasury wallet address
  const EVM_TREASURY_ADDRESS = import.meta.env.VITE_ADMIN_FEE_ADDRESS_EVM || '0xF69E2fE185ea59c30D8aC996f98A37BFAd4E2000';

  // Sync userId state from localStorage
  useEffect(() => {
    if (userWallet.email) {
      const storedUserId = localStorage.getItem(`rain_user_id_${userWallet.email}`) || '';
      setUserId(storedUserId);
    }
  }, [userWallet.email]);

  const [collateralData, setCollateralData] = useState<{ balance: number; currency: string; status: string } | null>(null);
  const [collateralAmount, setCollateralAmount] = useState<string>('1000');
  const [loadingCollateral, setLoadingCollateral] = useState(false);

  // Load audit data when sandbox tab is open
  useEffect(() => {
    if (activeTab === 'SANDBOX') {
      fetchAudit();
      fetchCollateral();
    }
  }, [activeTab]);

  const fetchCollateral = async () => {
    try {
      const res = await fetch('/api/rain-gateway?action=get-collateral');
      if (res.ok) {
        const data = await res.json();
        setCollateralData(data);
      }
    } catch (err) {
      console.error('Error fetching collateral:', err);
    }
  };

  const fetchAudit = async () => {
    setLoadingAudit(true);
    try {
      const res = await fetch('/api/rain-gateway?action=get-ledger-audit');
      if (res.ok) {
        const data = await res.json();
        setLedgerAudit(data);
      }
    } catch (e) {
      console.error('Error fetching audit:', e);
    } finally {
      setLoadingAudit(false);
    }
  };

  const handleDepositCollateral = async () => {
    const amt = parseFloat(collateralAmount);
    if (isNaN(amt) || amt <= 0) {
      logAction('error', 'Valor de colateral inválido.');
      return;
    }
    setLoadingCollateral(true);
    logAction('info', `Simulando depósito on-chain de colateral de $${amt} no smart contract da Rain...`);
    try {
      const res = await fetch('/api/rain-gateway?action=deposit-collateral', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: amt })
      });
      if (res.ok) {
        logAction('success', `Depósito de colateral de $${amt} consolidado e refletido na processadora Rain.`);
        fetchAudit();
        fetchCollateral();
      } else {
        const err = await res.json();
        logAction('error', `Falha ao depositar colateral: ${err.message || 'Erro no gateway'}`);
      }
    } catch (err: any) {
      logAction('error', `Erro na chamada do gateway: ${err.message}`);
    } finally {
      setLoadingCollateral(false);
    }
  };

  const handleWithdrawCollateral = async () => {
    const amt = parseFloat(collateralAmount);
    if (isNaN(amt) || amt <= 0) {
      logAction('error', 'Valor de resgate inválido.');
      return;
    }
    setLoadingCollateral(true);
    logAction('info', `Solicitando resgate de colateral de $${amt} do Smart Contract da Rain...`);
    try {
      const res = await fetch('/api/rain-gateway?action=withdraw-collateral', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: amt })
      });
      if (res.ok) {
        logAction('success', `Resgate de colateral de $${amt} concluído. Fundos devolvidos à Tesouraria.`);
        fetchAudit();
        fetchCollateral();
      } else {
        const err = await res.json();
        logAction('error', `Falha ao resgatar colateral: ${err.message || 'Erro no gateway'}`);
      }
    } catch (err: any) {
      logAction('error', `Erro na chamada do gateway: ${err.message}`);
    } finally {
      setLoadingCollateral(false);
    }
  };

  const handleCreateCorporate = async () => {
    setLoadingAction('corporate');
    logAction('info', 'Iniciando Onboarding Corporativo de Sandbox na Rain API...');
    try {
      const corporateData = {
        legalName: 'ShiftPay Holding Ltda',
        dba: 'ShiftPay',
        incorporationDate: '2024-01-10',
        country: 'BR',
        type: 'LLC',
        taxId: '33.456.789/0001-99',
        address: {
          street: 'Avenida Paulista, 1000',
          city: 'São Paulo',
          state: 'SP',
          postalCode: '01310-100',
          country: 'BR'
        }
      };

      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create-corporate-application', corporateData })
      });
      const data = await res.json();

      if (res.ok && data.id) {
        localStorage.setItem('rain_corporate_id', data.id);
        setCorporateId(data.id);
        logAction('success', `Empresa Corporate registrada no sandbox! ID: ${data.id}`);
      } else {
        throw new Error(data.message || data.error || 'Erro ao registrar corporate.');
      }
    } catch (err: any) {
      logAction('error', `Falha no registro corporate: ${err.message}`);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleCreateAuthorizedUser = async () => {
    if (!userWallet.email) {
      logAction('error', 'Vincule um e-mail no painel de cartões antes de criar o usuário.');
      return;
    }
    setLoadingAction('user');
    logAction('info', `Registrando Authorized User para o e-mail: ${userWallet.email}...`);
    try {
      const userData = {
        firstName: 'Diego',
        lastName: 'Silva',
        email: userWallet.email,
        phone: '+5511999999999',
        dateOfBirth: '1990-01-01',
        address: {
          street: 'Avenida Paulista, 1000',
          city: 'São Paulo',
          state: 'SP',
          postalCode: '01310-100',
          country: 'BR'
        },
        document: {
          type: 'CPF',
          number: '12345678909'
        }
      };

      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create-authorized-user', userData })
      });
      const data = await res.json();

      if (res.ok && data.id) {
        localStorage.setItem(`rain_user_id_${userWallet.email}`, data.id);
        setUserId(data.id);
        logAction('success', `Authorized User criado e associado ao e-mail! ID: ${data.id}`);
        if (onRefreshLedger) onRefreshLedger();
      } else {
        throw new Error(data.message || data.error || 'Erro ao registrar usuário.');
      }
    } catch (err: any) {
      logAction('error', `Falha ao criar usuário: ${err.message}`);
    } finally {
      setLoadingAction(null);
    }
  };

  /**
   * Simula um depósito no ledger off-chain (mock sem movimentação real on-chain)
   */
  const handleSimulateDeposit = async () => {
    const amountVal = parseFloat(depositAmount);
    if (isNaN(amountVal) || amountVal <= 0) {
      logAction('error', 'Valor de depósito inválido.');
      return;
    }
    if (!userId) {
      logAction('error', 'Authorized User ID pendente no sandbox. Crie o usuário primeiro.');
      return;
    }

    setLoadingAction('deposit');
    logAction('info', `Simulando Depósito de $${amountVal.toFixed(2)} USDT no Ledger...`);
    try {
      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          action: 'simulate-deposit', 
          userId, 
          amount: amountVal 
        })
      });
      const data = await res.json();

      if (res.ok) {
        logAction('success', `Lançamento contábil de depósito USDT registrado no Ledger!`);
        if (onRefreshLedger) onRefreshLedger();
        fetchAudit();
      } else {
        throw new Error(data.message || data.error || 'Erro ao depositar.');
      }
    } catch (err: any) {
      logAction('error', `Falha ao simular depósito: ${err.message}`);
    } finally {
      setLoadingAction(null);
    }
  };

  /**
   * Simula a varredura real on-chain (USDT na rede Base Sepolia)
   * Executa a transação real na blockchain e credita no Ledger com idempotência baseada no txHash.
   */
  const handleRealSweepDeposit = async () => {
    const amountVal = parseFloat(depositAmount);
    if (isNaN(amountVal) || amountVal <= 0) {
      logAction('error', 'Valor de depósito inválido.');
      return;
    }
    if (!userId) {
      logAction('error', 'Authorized User ID pendente no sandbox.');
      return;
    }
    if (!onTransfer) {
      logAction('error', 'Função de transferência Web3 não disponível.');
      return;
    }
    if (!EVM_TREASURY_ADDRESS || !EVM_TREASURY_ADDRESS.startsWith('0x')) {
      logAction('error', `Erro de Configuração: O endereço de tesouraria EVM configurado (${EVM_TREASURY_ADDRESS}) é inválido. Deve ser um endereço EVM válido (iniciando com 0x). Corrija suas variáveis de ambiente na Vercel.`);
      return;
    }

    setLoadingAction('real-sweep');
    logAction('info', `Iniciando Varredura Real: Transferindo ${amountVal} USDT (Base Sepolia) da sua carteira para a Tesouraria...`);
    
    try {
      // 1. Executa a transferência real na rede Base Sepolia
      const txResult = await onTransfer(EVM_TREASURY_ADDRESS, amountVal, 'USDT', 'BASE');
      
      if (!txResult.success || !txResult.txHash) {
        throw new Error(txResult.error || 'A transação foi rejeitada ou falhou.');
      }

      logAction('web3', `Transação on-chain confirmada na Base! Hash: ${txResult.txHash}`);
      logAction('info', 'Varrendo fundos: Reconciliando com o Ledger Contábil...');

      // 2. Registra o crédito no ledger com o txHash como chave de idempotência
      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          action: 'simulate-deposit', 
          userId, 
          amount: amountVal,
          externalTxId: txResult.txHash
        })
      });
      const data = await res.json();

      if (res.ok) {
        logAction('success', `Varredura bem-sucedida! R$ ${amountVal.toFixed(2)} USDT creditados no seu saldo spendável.`);
        if (onRefreshLedger) onRefreshLedger();
        fetchAudit();
      } else {
        throw new Error(data.message || data.error || 'Falha ao creditar saldo no ledger.');
      }
    } catch (err: any) {
      logAction('error', `Falha ao processar varredura on-chain: ${err.message}`);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleSimulateFee = async () => {
    const amountVal = parseFloat(feeAmount);
    if (isNaN(amountVal) || amountVal <= 0) {
      logAction('error', 'Valor de tarifa inválido.');
      return;
    }
    if (!userId) {
      logAction('error', 'Authorized User ID pendente no sandbox.');
      return;
    }

    setLoadingAction('fee');
    logAction('info', `Simulando cobrança contábil de tarifa: "${feeName}" no valor de $${amountVal.toFixed(2)}...`);
    try {
      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'simulate-fee', userId, amount: amountVal, feeName })
      });
      const data = await res.json();

      if (res.ok) {
        logAction('success', `Tarifa debitada do saldo e gravada no Ledger!`);
        if (onRefreshLedger) onRefreshLedger();
        fetchAudit();
      } else {
        throw new Error(data.message || data.error || 'Erro ao cobrar tarifa.');
      }
    } catch (err: any) {
      logAction('error', `Falha ao simular tarifa: ${err.message}`);
    } finally {
      setLoadingAction(null);
    }
  };

  if (!isOpen && !inline) return null;

  const innerContent = (
    <>
      <div className="settings-title-row">
        <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '18px' }}>
          <Settings size={20} style={{ color: 'var(--color-primary)' }} />
          <span>Configurações & Sandbox</span>
        </h3>
        {!inline && (
          <button className="close-btn" onClick={onClose}>
            <X size={18} />
          </button>
        )}
      </div>

      {/* Tabs list inside settings */}
      <div style={{ display: 'flex', overflowX: 'auto', borderBottom: '1px solid var(--border-glass)', marginBottom: '20px', padding: '0 4px', gap: '6px', whiteSpace: 'nowrap' }} className="no-scrollbar">
        {([
          { id: 'GENERAL', label: 'Segurança' },
          { id: 'SANDBOX', label: '⚡ Sandbox Rain' },
          { id: 'TRON', label: 'TRON' },
          { id: 'SOLANA', label: 'Solana' },
          { id: 'BASE', label: 'Base L2' },
          { id: 'ETH_CEX', label: 'ETH L1' }
        ] as const).map((tabObj) => (
          <button
            key={tabObj.id}
            onClick={() => setActiveTab(tabObj.id)}
            style={{
              background: 'transparent',
              border: 'none',
              borderBottom: activeTab === tabObj.id ? '2px solid white' : '2px solid transparent',
              color: activeTab === tabObj.id ? '#ffffff' : '#888888',
              padding: '8px 12px',
              fontSize: '11px',
              fontWeight: 'bold',
              cursor: 'pointer',
              fontFamily: 'var(--font-mono)',
              transition: 'all 0.2s',
              marginBottom: '-1px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            {tabObj.id === 'TRON' && <TronIcon size={12} />}
            {tabObj.id === 'SOLANA' && <SolanaIcon size={12} />}
            {tabObj.id === 'BASE' && <BaseIcon size={12} />}
            {tabObj.id === 'ETH_CEX' && <EthereumIcon size={12} />}
            {tabObj.label}
          </button>
        ))}
      </div>

      <div className={inline ? "" : "settings-scroll"} style={inline ? { marginTop: '10px' } : { height: 'calc(100% - 110px)' }}>
        
        {/* GENERAL SETTINGS */}
        {activeTab === 'GENERAL' && (
          <>
            <div className="settings-section-title">Status da Conexão</div>
            <div style={{ background: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.2)', borderRadius: '12px', padding: '14px', marginBottom: '24px', fontSize: '12px', color: '#10b981', lineHeight: '1.5' }}>
              <strong>Modelo de Banco Ativo:</strong> ShiftPay está configurado com <strong>Ledger Off-chain de Partidas Dobradas</strong>. O saldo do seu cartão Visa é centralizado e reconciliado com a Tesouraria.
            </div>

            <div 
              style={{ 
                background: 'rgba(255, 255, 255, 0.02)', 
                border: '1px solid var(--border-glass)', 
                borderRadius: '16px', 
                padding: '16px',
                marginTop: '20px'
              }}
            >
              <h4 style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px', color: '#fff' }}>
                <Cpu size={14} style={{ color: 'var(--color-primary)' }} />
                <span>Segurança Privy WaaS</span>
              </h4>
              <p style={{ fontSize: '11px', color: 'var(--color-text-secondary)', lineHeight: '1.5', margin: 0 }}>
                A sua carteira foi criada usando criptografia MPC não-custodial via Privy. Suas chaves de segurança permanecem seguras em seu dispositivo, derivando de forma invisível as contas TRX, Solana e Base. O Privy App ID está rodando de forma segura em background e oculto no frontend.
              </p>
            </div>
          </>
        )}

        {/* SANDBOX RAIN INTEGRATION TAB */}
        {activeTab === 'SANDBOX' && (
          <div className="tab-slide-fade">
            <div className="settings-section-title">Onboarding e Criação de Entidades (Sandbox)</div>
            <p style={{ fontSize: '11px', color: '#8c8e8d', lineHeight: '1.4', marginBottom: '16px' }}>
              Configure a sua Corporate (empresa) e Authorized User de teste de acordo com o roteiro do Rocketlane. Os IDs criados no Sandbox serão armazenados no navegador.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '24px' }}>
              {/* Box Corporate */}
              <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '14px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <span style={{ fontSize: '10px', color: '#8c8e8d', fontWeight: 800 }}>PASSO 1: CORPORATE</span>
                <span style={{ fontSize: '12px', color: '#fff', fontWeight: 700 }}>Company Application</span>
                <div style={{ fontSize: '10px', fontFamily: 'var(--font-mono)', color: 'var(--color-mint)', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                  {corporateId ? `ID: ${corporateId}` : 'Pendente...'}
                </div>
                <button
                  onClick={handleCreateCorporate}
                  disabled={loadingAction !== null || corporateId.length > 0}
                  className="sidebar-footer-btn logs-btn"
                  style={{ 
                    marginTop: 'auto', 
                    background: corporateId ? 'rgba(0,229,163,0.1)' : 'rgba(255,255,255,0.03)',
                    color: corporateId ? 'var(--color-mint)' : '#fff',
                    border: corporateId ? '1px solid rgba(0,229,163,0.2)' : '1px solid rgba(255,255,255,0.08)',
                    opacity: corporateId ? 0.7 : 1,
                    cursor: corporateId ? 'not-allowed' : 'pointer',
                    width: '100%',
                    height: '32px',
                    borderRadius: '8px',
                    fontSize: '11px'
                  }}
                >
                  {loadingAction === 'corporate' ? 'Registrando...' : corporateId ? 'Empresa Criada' : 'Registrar Empresa'}
                </button>
              </div>

              {/* Box Authorized User */}
              <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '14px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <span style={{ fontSize: '10px', color: '#8c8e8d', fontWeight: 800 }}>PASSO 2: ADMIN USER</span>
                <span style={{ fontSize: '12px', color: '#fff', fontWeight: 700 }}>Authorized User</span>
                <div style={{ fontSize: '10px', fontFamily: 'var(--font-mono)', color: 'var(--color-mint)', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                  {userId ? `ID: ${userId}` : 'Pendente...'}
                </div>
                <button
                  onClick={handleCreateAuthorizedUser}
                  disabled={loadingAction !== null || userId.length > 0}
                  className="sidebar-footer-btn logs-btn"
                  style={{ 
                    marginTop: 'auto', 
                    background: userId ? 'rgba(0,229,163,0.1)' : 'rgba(255,255,255,0.03)',
                    color: userId ? 'var(--color-mint)' : '#fff',
                    border: userId ? '1px solid rgba(0,229,163,0.2)' : '1px solid rgba(255,255,255,0.08)',
                    opacity: userId ? 0.7 : 1,
                    cursor: userId ? 'not-allowed' : 'pointer',
                    width: '100%',
                    height: '32px',
                    borderRadius: '8px',
                    fontSize: '11px'
                  }}
                >
                  {loadingAction === 'user' ? 'Criando...' : userId ? 'Usuário Criado' : 'Registrar Usuário'}
                </button>
              </div>
            </div>

            {/* Simulação de Lançamentos de Ledger */}
            <div className="settings-section-title">Painel de Depósitos e Varredura (USDT)</div>
            <div style={{ background: 'rgba(255,255,255,0.01)', border: '1px solid rgba(255,255,255,0.03)', borderRadius: '16px', padding: '16px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              
              {/* Depositar USDT */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span style={{ fontSize: '12px', color: '#fff', fontWeight: 700 }}>Depositar USDT no Ledger</span>
                    <span style={{ fontSize: '10px', color: '#8c8e8d' }}>Define o saldo spendável off-chain de cartões</span>
                  </div>
                  <div style={{ position: 'relative', width: '100px' }}>
                    <span style={{ position: 'absolute', left: '8px', top: '9px', fontSize: '12px', color: '#8c8e8d' }}>$</span>
                    <input 
                      type="number"
                      value={depositAmount}
                      onChange={(e) => setDepositAmount(e.target.value)}
                      style={{ width: '100%', height: '32px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '8px', color: '#fff', fontSize: '12px', paddingLeft: '18px', textAlign: 'right' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '6px' }}>
                  {/* Opção 1: Depósito Rápido Mock */}
                  <button 
                    onClick={handleSimulateDeposit}
                    disabled={loadingAction !== null}
                    style={{ height: '36px', borderRadius: '10px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', color: '#fff', fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', cursor: 'pointer', transition: 'all 0.2s' }}
                  >
                    <Send size={12} />
                    <span>Depósito Rápido (Mock)</span>
                  </button>

                  {/* Opção 2: Varredura Real On-chain */}
                  <button 
                    onClick={handleRealSweepDeposit}
                    disabled={loadingAction !== null}
                    style={{ height: '36px', borderRadius: '10px', background: 'rgba(0, 229, 163, 0.08)', border: '1px solid rgba(0, 229, 163, 0.15)', color: 'var(--color-mint)', fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', cursor: 'pointer', transition: 'all 0.2s' }}
                    title="Faz uma transferência real de USDT da sua carteira para a tesouraria e credita automaticamente no ledger contábil"
                  >
                    <Shield size={12} />
                    <span>Varredura Real (Base)</span>
                  </button>
                </div>
              </div>

              {/* Cobrar Tarifa */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', borderTop: '1px solid rgba(255,255,255,0.03)', paddingTop: '14px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <span style={{ fontSize: '12px', color: '#fff', fontWeight: 700 }}>Simular Cobrança de Tarifa</span>
                  <span style={{ fontSize: '10px', color: '#8c8e8d' }}>Lança despesa de tarifa (fees book) e envia receita para a Tesouraria</span>
                </div>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <input 
                    type="text"
                    placeholder="Descrição da tarifa"
                    value={feeName}
                    onChange={(e) => setFeeName(e.target.value)}
                    style={{ flex: 1, height: '32px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '8px', color: '#fff', fontSize: '11px', padding: '0 8px' }}
                  />
                  <div style={{ position: 'relative', width: '90px' }}>
                    <span style={{ position: 'absolute', left: '8px', top: '9px', fontSize: '12px', color: '#8c8e8d' }}>$</span>
                    <input 
                      type="number"
                      value={feeAmount}
                      onChange={(e) => setFeeAmount(e.target.value)}
                      style={{ width: '100%', height: '32px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '8px', color: '#fff', fontSize: '12px', paddingLeft: '18px', textAlign: 'right' }}
                    />
                  </div>
                  <button 
                    onClick={handleSimulateFee}
                    disabled={loadingAction !== null}
                    style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                  >
                    <Send size={12} />
                  </button>
                </div>
              </div>

              {/* Contrato de Colateral da Processadora (Garantia Visa) */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', borderTop: '1px solid rgba(255,255,255,0.03)', paddingTop: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span style={{ fontSize: '12px', color: '#fff', fontWeight: 700 }}>Contrato de Colateral (Garantia Rain/Visa)</span>
                    <span style={{ fontSize: '10px', color: '#8c8e8d' }}>
                      Status: <span style={{ color: 'var(--color-mint)', fontWeight: 'bold' }}>{collateralData?.status || 'ACTIVE'}</span> | 
                      Moeda: <span style={{ color: '#fff' }}>{collateralData?.currency || 'USD'}</span>
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                    <span style={{ fontSize: '14px', fontWeight: 'bold', color: 'var(--color-mint)' }}>
                      ${collateralData?.balance !== undefined ? collateralData.balance.toFixed(2) : '0.00'}
                    </span>
                    <span style={{ fontSize: '9px', color: '#8c8e8d' }}>Garantia Depositada</span>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '4px' }}>
                  <div style={{ position: 'relative', flex: 1 }}>
                    <span style={{ position: 'absolute', left: '8px', top: '9px', fontSize: '12px', color: '#8c8e8d' }}>$</span>
                    <input 
                      type="number"
                      value={collateralAmount}
                      onChange={(e) => setCollateralAmount(e.target.value)}
                      style={{ width: '100%', height: '32px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '8px', color: '#fff', fontSize: '12px', paddingLeft: '18px', paddingRight: '8px', textAlign: 'left' }}
                    />
                  </div>
                  
                  <button 
                    onClick={handleDepositCollateral}
                    disabled={loadingCollateral}
                    style={{ height: '32px', borderRadius: '8px', background: 'rgba(0, 229, 163, 0.08)', border: '1px solid rgba(0, 229, 163, 0.15)', color: 'var(--color-mint)', fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 12px', gap: '4px', cursor: 'pointer' }}
                  >
                    <Shield size={12} />
                    <span>Depositar</span>
                  </button>

                  <button 
                    onClick={handleWithdrawCollateral}
                    disabled={loadingCollateral}
                    style={{ height: '32px', borderRadius: '8px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', color: '#fff', fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 12px', gap: '4px', cursor: 'pointer' }}
                  >
                    <ArrowDownRight size={12} />
                    <span>Resgatar</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Balancete Geral de Contas da Tesouraria (GL Summary) */}
            <div className="settings-section-title" style={{ marginTop: '24px', marginBottom: '10px' }}>Balancete Geral (General Ledger Summary)</div>
            {(() => {
              const balances = {
                treasuryCash: 0,
                processorCollateral: 0,
                clientDeposits: 0,
                clientPendingHolds: 0,
                clientSpentPosted: 0,
                collectedFees: 0
              };

              if (ledgerAudit && ledgerAudit.journalEntries) {
                for (const je of ledgerAudit.journalEntries) {
                  for (const leg of je.entries) {
                    if (leg.accountId === 'treasury' && leg.book === 'treasury_cash') {
                      balances.treasuryCash += leg.amount;
                    } else if (leg.accountId === 'processor' && leg.book === 'processor_cash') {
                      balances.processorCollateral += leg.amount;
                    } else if (leg.book === 'due') {
                      balances.clientDeposits += leg.amount;
                    } else if (leg.book === 'card_pending') {
                      balances.clientPendingHolds += leg.amount;
                    } else if (leg.book === 'card_posted') {
                      balances.clientSpentPosted += leg.amount;
                    } else if (leg.book === 'fees') {
                      balances.collectedFees += leg.amount;
                    }
                  }
                }
              }

              return (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginBottom: '24px' }}>
                  <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '12px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <span style={{ fontSize: '8px', color: '#8c8e8d', fontWeight: 800 }}>CAIXA TESOURARIA</span>
                    <span style={{ fontSize: '14px', fontWeight: 'bold', color: '#fff', fontFamily: 'var(--font-mono)' }}>${balances.treasuryCash.toFixed(2)}</span>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '12px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <span style={{ fontSize: '8px', color: '#8c8e8d', fontWeight: 800 }}>GARANTIA VISA</span>
                    <span style={{ fontSize: '14px', fontWeight: 'bold', color: 'var(--color-mint)', fontFamily: 'var(--font-mono)' }}>${balances.processorCollateral.toFixed(2)}</span>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '12px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <span style={{ fontSize: '8px', color: '#8c8e8d', fontWeight: 800 }}>TARIFAS RECEITAS</span>
                    <span style={{ fontSize: '14px', fontWeight: 'bold', color: '#fff', fontFamily: 'var(--font-mono)' }}>${balances.collectedFees.toFixed(2)}</span>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '12px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <span style={{ fontSize: '8px', color: '#8c8e8d', fontWeight: 800 }}>DEPOSÍTOS CLIENTES</span>
                    <span style={{ fontSize: '14px', fontWeight: 'bold', color: '#fff', fontFamily: 'var(--font-mono)' }}>${balances.clientDeposits.toFixed(2)}</span>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '12px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <span style={{ fontSize: '8px', color: '#8c8e8d', fontWeight: 800 }}>HOLDS BLOQUEADOS</span>
                    <span style={{ fontSize: '14px', fontWeight: 'bold', color: '#ef4444', fontFamily: 'var(--font-mono)' }}>${balances.clientPendingHolds.toFixed(2)}</span>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '12px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <span style={{ fontSize: '8px', color: '#8c8e8d', fontWeight: 800 }}>COMPRAS LIQUIDADAS</span>
                    <span style={{ fontSize: '14px', fontWeight: 'bold', color: '#fff', fontFamily: 'var(--font-mono)' }}>${balances.clientSpentPosted.toFixed(2)}</span>
                  </div>
                </div>
              );
            })()}
 
            {/* AUDITORIA CONTÁBIL COMPLETA */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <div className="settings-section-title" style={{ marginBottom: 0 }}>Livro Contábil (Double-Entry Ledger Audit)</div>
              <button 
                onClick={fetchAudit} 
                disabled={loadingAudit}
                style={{ background: 'transparent', border: 'none', color: 'var(--color-mint)', fontSize: '10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', textDecoration: 'underline' }}
              >
                <RefreshCw size={10} className={loadingAudit ? 'spin-animation' : ''} />
                Atualizar
              </button>
            </div>

            <div style={{ background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '16px', padding: '16px', overflow: 'hidden' }}>
              {!ledgerAudit || ledgerAudit.journalEntries.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '20px', color: '#8c8e8d', fontSize: '11px' }}>
                  Nenhum lançamento no diário de diário de partidas dobradas registrado.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxHeight: '320px', overflowY: 'auto' }} className="no-scrollbar">
                  {ledgerAudit.journalEntries.map((je: any) => {
                    const sum = je.entries.reduce((acc: number, leg: any) => acc + leg.amount, 0);
                    const isBalanced = Math.abs(sum) < 0.0001;

                    return (
                      <div key={je.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.03)', paddingBottom: '12px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                          <span style={{ fontSize: '11px', fontWeight: 'bold', color: '#fff' }}>{je.description}</span>
                          <span style={{ fontSize: '9px', color: '#8c8e8d' }}>{new Date(je.timestamp).toLocaleTimeString()}</span>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', background: 'rgba(255,255,255,0.01)', padding: '8px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.02)' }}>
                          {je.entries.map((leg: any, idx: number) => (
                            <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', fontFamily: 'var(--font-mono)' }}>
                              <span style={{ color: leg.accountId.startsWith('user_') ? 'var(--color-mint)' : '#8c8e8d' }}>
                                {leg.accountId} <span style={{ color: '#555' }}>({leg.book})</span>
                              </span>
                              <span style={{ color: leg.amount >= 0 ? '#10b981' : '#ef4444', fontWeight: 600 }}>
                                {leg.amount >= 0 ? `+$${leg.amount.toFixed(2)}` : `-$${Math.abs(leg.amount).toFixed(2)}`}
                              </span>
                            </div>
                          ))}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px', fontSize: '9px' }}>
                          <span style={{ color: '#8c8e8d' }}>Lançamento: {je.id}</span>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '3px', color: isBalanced ? '#10b981' : '#ef4444' }}>
                            {isBalanced ? <CheckCircle2 size={10} /> : <AlertCircle size={10} />}
                            {isBalanced ? 'Soma Zero: OK' : 'Desbalanceado!'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TRON SETTINGS */}
        {activeTab === 'TRON' && (
          <>
            <div className="settings-section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <TronIcon size={16} /> Rede TRON Cripto
            </div>
            <div className="kast-form-group">
              <label className="kast-label">Rede</label>
              <div 
                className="kast-input"
                style={{ 
                  background: 'rgba(16, 185, 129, 0.05)', 
                  border: '1px solid rgba(16, 185, 129, 0.2)', 
                  color: '#10b981', 
                  display: 'flex', 
                  alignItems: 'center', 
                  fontSize: '12px',
                  fontWeight: 'bold',
                  height: '42px',
                  padding: '0 12px',
                  borderRadius: '10px'
                }}
              >
                🟢 TRON Mainnet (Rede Principal - Produção)
              </div>
            </div>

            <div style={{ background: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.15)', borderRadius: '8px', padding: '10px', fontSize: '11px', color: '#88ff88', marginBottom: '16px', lineHeight: '1.4' }}>
              🟢 <strong>Modo TRON Mainnet Ativo:</strong> Esta rede utiliza fundos <strong>reais</strong>. Certifique-se de carregar TRX para cobrir taxas de energia da rede.
            </div>

            <div className="kast-form-group">
              <label className="kast-label" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <UsdtIcon size={12} /> Contrato USDT TRC-20
              </label>
              <input
                type="text"
                className="kast-input"
                style={{ fontFamily: 'var(--font-mono)', opacity: 0.6, cursor: 'not-allowed' }}
                value={usdtContract}
                disabled={true}
              />
            </div>

            <div className="kast-form-group">
              <label className="kast-label">TRON FullNode RPC Node</label>
              <input
                type="text"
                className="kast-input"
                style={{ fontFamily: 'var(--font-mono)', opacity: 0.6, cursor: 'not-allowed' }}
                value={rpcUrl}
                disabled={true}
              />
            </div>
          </>
        )}

        {/* SOLANA SETTINGS */}
        {activeTab === 'SOLANA' && (
          <>
            <div className="settings-section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <SolanaIcon size={16} /> Rede Solana Cripto
            </div>
            <div className="kast-form-group">
              <label className="kast-label">Rede</label>
              <div 
                className="kast-input"
                style={{ 
                  background: 'rgba(16, 185, 129, 0.05)', 
                  border: '1px solid rgba(16, 185, 129, 0.2)', 
                  color: '#10b981', 
                  display: 'flex', 
                  alignItems: 'center', 
                  fontSize: '12px',
                  fontWeight: 'bold',
                  height: '42px',
                  padding: '0 12px',
                  borderRadius: '10px'
                }}
              >
                🟢 Solana Mainnet (Rede Principal - Produção)
              </div>
            </div>

            <div style={{ background: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.15)', borderRadius: '8px', padding: '10px', fontSize: '11px', color: '#88ff88', marginBottom: '16px', lineHeight: '1.4' }}>
              🟢 <strong>Modo Solana Mainnet Ativo:</strong> Esta rede utiliza fundos <strong>reais</strong>. Certifique-se de carregar SOL para cobrir taxas de gás de rede.
            </div>

            <div className="kast-form-group">
              <label className="kast-label" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <UsdtIcon size={12} /> Contrato USDT Solana (SPL Mint)
              </label>
              <input
                type="text"
                className="kast-input"
                style={{ fontFamily: 'var(--font-mono)', opacity: 0.6, cursor: 'not-allowed' }}
                value={solanaUsdtMint}
                disabled={true}
              />
            </div>

            <div className="kast-form-group">
              <label className="kast-label">Solana RPC Endpoint</label>
              <input
                type="text"
                className="kast-input"
                style={{ fontFamily: 'var(--font-mono)', opacity: 0.6, cursor: 'not-allowed' }}
                value={solanaRpc}
                disabled={true}
              />
            </div>

            {/* Gasless / Sponsored section */}
            <div 
              style={{ 
                background: 'rgba(255, 255, 255, 0.02)', 
                border: '1px solid var(--border-glass)', 
                borderRadius: '12px', 
                padding: '16px',
                marginTop: '20px'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <div>
                  <h4 style={{ fontSize: '13px', color: '#fff', fontWeight: '700', margin: 0 }}>
                    ✨ Patrocínio de Gás (Gasless)
                  </h4>
                  <p style={{ fontSize: '11px', color: 'var(--color-text-secondary)', margin: '4px 0 0 0', lineHeight: '1.3' }}>
                    Permite que usuários enviem USDT SPL com exatamente 0 SOL de saldo na carteira.
                  </p>
                </div>
                <label style={{ position: 'relative', display: 'inline-block', width: '40px', height: '20px', flexShrink: 0 }}>
                  <input 
                    type="checkbox" 
                    checked={isGaslessEnabled}
                    onChange={(e) => setIsGaslessEnabled(e.target.checked)}
                    style={{ opacity: 0, width: 0, height: 0 }}
                  />
                  <span 
                    style={{
                      position: 'absolute',
                      cursor: 'pointer',
                      top: 0, left: 0, right: 0, bottom: 0,
                      backgroundColor: isGaslessEnabled ? 'var(--color-primary-hover)' : 'rgba(255,255,255,0.1)',
                      borderRadius: '20px',
                      transition: '0.3s',
                      display: 'block'
                    }}
                  >
                    <span 
                      style={{
                        position: 'absolute',
                        content: '""',
                        height: '14px', width: '14px',
                        left: isGaslessEnabled ? '22px' : '4px',
                        bottom: '3px',
                        backgroundColor: 'white',
                        borderRadius: '50%',
                        transition: '0.3s'
                      }}
                    />
                  </span>
                </label>
              </div>
            </div>
          </>
        )}

        {/* BASE SETTINGS */}
        {activeTab === 'BASE' && (
          <>
            <div className="settings-section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <BaseIcon size={16} /> Rede Base L2 (EVM)
            </div>
            <div className="kast-form-group">
              <label className="kast-label">Rede</label>
              <div 
                className="kast-input"
                style={{ 
                  background: 'rgba(16, 185, 129, 0.05)', 
                  border: '1px solid rgba(16, 185, 129, 0.2)', 
                  color: '#10b981', 
                  display: 'flex', 
                  alignItems: 'center', 
                  fontSize: '12px',
                  fontWeight: 'bold',
                  height: '42px',
                  padding: '0 12px',
                  borderRadius: '10px'
                }}
              >
                🟢 Base Mainnet (Rede Principal - Produção)
              </div>
            </div>

            <div style={{ background: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.15)', borderRadius: '8px', padding: '10px', fontSize: '11px', color: '#88ff88', marginBottom: '16px', lineHeight: '1.4' }}>
              🟢 <strong>Modo Base Mainnet Ativo:</strong> Esta rede utiliza fundos <strong>reais</strong>. Certifique-se de carregar ETH para cobrir taxas de gás de rede.
            </div>

            <div className="kast-form-group">
              <label className="kast-label" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <UsdtIcon size={12} /> Contrato USDT Base ERC-20
              </label>
              <input
                type="text"
                className="kast-input"
                style={{ fontFamily: 'var(--font-mono)', opacity: 0.6, cursor: 'not-allowed' }}
                value={baseUsdtContract}
                disabled={true}
              />
            </div>

            <div className="kast-form-group">
              <label className="kast-label">Base RPC Endpoint</label>
              <input
                type="text"
                className="kast-input"
                style={{ fontFamily: 'var(--font-mono)', opacity: 0.6, cursor: 'not-allowed' }}
                value={baseRpc}
                disabled={true}
              />
            </div>
          </>
        )}

        {/* ETH & CEX SETTINGS */}
        {activeTab === 'ETH_CEX' && (
          <>
            <div className="settings-section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <EthereumIcon size={16} /> Rede Ethereum Mainnet (L1)
            </div>
            <div className="kast-form-group">
              <label className="kast-label">Rede</label>
              <div 
                className="kast-input"
                style={{ 
                  background: 'rgba(16, 185, 129, 0.05)', 
                  border: '1px solid rgba(16, 185, 129, 0.2)', 
                  color: '#10b981', 
                  display: 'flex', 
                  alignItems: 'center', 
                  fontSize: '12px',
                  fontWeight: 'bold',
                  height: '42px',
                  padding: '0 12px',
                  borderRadius: '10px'
                }}
              >
                🟢 Ethereum Mainnet (Rede Principal - Produção)
              </div>
            </div>

            <div style={{ background: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.15)', borderRadius: '8px', padding: '10px', fontSize: '11px', color: '#88ff88', marginBottom: '16px', lineHeight: '1.4' }}>
              🟢 <strong>Modo Ethereum Mainnet Ativo:</strong> Esta rede utiliza fundos <strong>reais</strong>. Certifique-se de carregar ETH para cobrir taxas de gás (gwei) da rede L1.
            </div>

            <div className="kast-form-group">
              <label className="kast-label" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <UsdtIcon size={12} /> Contrato USDT Ethereum (ERC-20)
              </label>
              <input
                type="text"
                className="kast-input"
                style={{ fontFamily: 'var(--font-mono)', opacity: 0.6, cursor: 'not-allowed' }}
                value={ethereumUsdtContract}
                disabled={true}
              />
            </div>

            <div className="kast-form-group">
              <label className="kast-label">Ethereum RPC Endpoint</label>
              <input
                type="text"
                className="kast-input"
                style={{ fontFamily: 'var(--font-mono)', opacity: 0.6, cursor: 'not-allowed' }}
                value={ethereumRpc}
                disabled={true}
              />
            </div>
          </>
        )}

      </div>
    </>
  );

  if (inline) {
    return (
      <div className="glass-card" style={{ maxWidth: '640px', margin: '0 auto', background: 'var(--bg-secondary)', border: '1px solid var(--border-glass)', borderRadius: '20px', padding: '30px', display: 'flex', flexDirection: 'column' }}>
        {innerContent}
      </div>
    );
  }

  return (
    <>
      <div className="settings-overlay" onClick={onClose} />
      <div className="settings-panel">
        {innerContent}
      </div>
    </>
  );
};
