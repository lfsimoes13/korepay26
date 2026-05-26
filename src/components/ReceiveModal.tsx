import React, { useState, useEffect } from 'react';
import { X, Copy, Check, QrCode, AlertCircle, Landmark, ArrowRight, Loader2, CheckCircle2, History } from 'lucide-react';
import type { MockWallet } from '../utils/tronSim';
import { TronIcon, SolanaIcon, BaseIcon, EthereumIcon, UsdtIcon } from './NetworkIcons';
import { fetchUSDTPrice, createPixCharge, checkPixStatus, withdrawUsdtFromCex } from '../utils/brasilBitcoinApi';

interface ReceiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  userWallet: MockWallet;
  inline?: boolean;
}

export const ReceiveModal: React.FC<ReceiveModalProps> = ({ 
  isOpen, 
  onClose, 
  userWallet, 
  inline = false
}) => {
  const brasilBitcoinApiKey = import.meta.env.VITE_BRASIL_BITCOIN_API_KEY || '';
  const brasilBitcoinApiSecret = import.meta.env.VITE_BRASIL_BITCOIN_API_SECRET || '';
  const [modalTab, setModalTab] = useState<'CRYPTO' | 'PIX'>('CRYPTO');
  
  // Crypto standard tab states
  const [activeChain, setActiveChain] = useState<'SOLANA' | 'TRON' | 'BASE' | 'ETHEREUM'>('SOLANA');
  const [copied, setCopied] = useState(false);

  // PIX Deposit tab states
  const [pixChain, setPixChain] = useState<'SOLANA' | 'TRON' | 'BASE' | 'ETHEREUM'>('SOLANA');
  const [amountBrl, setAmountBrl] = useState<string>('');
  const [exchangeRate, setExchangeRate] = useState<number>(5.24);
  const [loadingRate, setLoadingRate] = useState<boolean>(false);
  
  const [pixLoading, setPixLoading] = useState<boolean>(false);
  const [pixCharge, setPixCharge] = useState<any | null>(null);
  const [pixCopied, setPixCopied] = useState<boolean>(false);
  
  // Status & Simulator polling
  const [paymentStatus, setPaymentStatus] = useState<'PENDING' | 'PAID' | 'EXPIRED'>('PENDING');
  const [withdrawStatus, setWithdrawStatus] = useState<'NONE' | 'PROCESSING' | 'SUCCESS' | 'FAILED'>('NONE');
  const [withdrawTxHash, setWithdrawTxHash] = useState<string>('');
  const [withdrawError, setWithdrawError] = useState<string>('');
  const [statusLogs, setStatusLogs] = useState<string[]>([]);
  const [countdown, setCountdown] = useState<number>(5); // Auto payout countdown for simulator
  // Reset PIX state when closing or tab changes
  useEffect(() => {
    if (!isOpen) {
      setPixCharge(null);
      setAmountBrl('');
      setPaymentStatus('PENDING');
      setWithdrawStatus('NONE');
      setWithdrawTxHash('');
      setWithdrawError('');
      setStatusLogs([]);
    }
  }, [isOpen, modalTab]);

  // Load exchange rate on mount & when PIX tab active
  useEffect(() => {
    if (isOpen && modalTab === 'PIX') {
      const getRate = async () => {
        setLoadingRate(true);
        try {
          const rate = await fetchUSDTPrice();
          setExchangeRate(rate);
        } catch (e) {
          console.error(e);
        } finally {
          setLoadingRate(false);
        }
      };
      getRate();
    }
  }, [isOpen, modalTab]);

  // PIX Status Polling or Simulated Auto-Payout trigger
  useEffect(() => {
    if (!pixCharge || paymentStatus !== 'PENDING') return;

    let intervalId: any = null;
    let timeoutId: any = null;

    const addLog = (msg: string) => {
      setStatusLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] ${msg}`]);
    };

    if (pixCharge.isSimulated) {
      addLog('🛠️ Simulador: Cobrança PIX criada. Aguardando pagamento de teste...');
      
      // Auto success countdown simulation
      let currentSeconds = 5;
      setCountdown(5);
      
      intervalId = setInterval(() => {
        currentSeconds -= 1;
        setCountdown(currentSeconds);
        if (currentSeconds <= 0) {
          clearInterval(intervalId);
          triggerSimulatedPayout();
        }
      }, 1000);

      const triggerSimulatedPayout = async () => {
        addLog('✅ PIX Pago! Simulando autorização de pagamento...');
        setPaymentStatus('PAID');
        setWithdrawStatus('PROCESSING');
        addLog(`🏦 CEX Brasil Bitcoin: Creditando saldo BRL e executando ordem de compra a R$ ${exchangeRate.toFixed(2)}...`);
        
        // Wait 1.5 seconds for premium effect
        setTimeout(async () => {
          addLog(`💱 Conversão concluída: Gerado ${pixCharge.estimatedUsdt.toFixed(2)} USDT.`);
          const destination = getAddressForChain(pixChain);
          addLog(`📤 Disparando saque automático via rede ${pixChain} para o endereço: ${destination}...`);
          
          try {
            const res = await withdrawUsdtFromCex('', '', pixCharge.estimatedUsdt, destination, pixChain);
            if (res.success) {
              setWithdrawStatus('SUCCESS');
              setWithdrawTxHash(res.txHash || '');
              addLog(`🎉 Saque simulado liquidado com sucesso! Hash: ${res.txHash}`);
            } else {
              setWithdrawStatus('FAILED');
              setWithdrawError(res.error || 'Erro desconhecido');
              addLog(`❌ Erro no saque: ${res.error}`);
            }
          } catch (e: any) {
            setWithdrawStatus('FAILED');
            setWithdrawError(e.message || 'Falha de rede');
            addLog(`❌ Erro de processamento: ${e.message}`);
          }
        }, 1500);
      };

    } else {
      // REAL CEX POLLING
      addLog('🟢 Modo Real: Monitorando status de pagamento do PIX no gateway da CEX...');
      
      intervalId = setInterval(async () => {
        try {
          const check = await checkPixStatus(brasilBitcoinApiKey, brasilBitcoinApiSecret, pixCharge.txId);
          if (check.success && check.status === 'PAID') {
            clearInterval(intervalId);
            addLog('✅ PIX Recebido e Confirmado na CEX!');
            setPaymentStatus('PAID');
            setWithdrawStatus('PROCESSING');
            executeRealWithdrawal();
          }
        } catch (err: any) {
          console.error('Real CEX status poll failed:', err);
        }
      }, 3000);

      const executeRealWithdrawal = async () => {
        const destination = getAddressForChain(pixChain);
        addLog(`💱 CEX: Executando compra automática de USDT e processando saque para a carteira Web3...`);
        addLog(`📤 Enviando para a rede ${pixChain} -> ${destination}...`);

        try {
          const res = await withdrawUsdtFromCex(
            brasilBitcoinApiKey,
            brasilBitcoinApiSecret,
            pixCharge.estimatedUsdt,
            destination,
            pixChain
          );

          if (res.success) {
            setWithdrawStatus('SUCCESS');
            setWithdrawTxHash(res.txHash || '');
            addLog(`🎉 Payout real liquidado! Hash da transação: ${res.txHash}`);
          } else {
            setWithdrawStatus('FAILED');
            setWithdrawError(res.error || 'Erro de saque na corretora');
            addLog(`❌ Erro no saque CEX PJ: ${res.error}`);
          }
        } catch (e: any) {
          setWithdrawStatus('FAILED');
          setWithdrawError(e.message || 'Falha de conexão com a API');
          addLog(`❌ Falha crítica de requisição: ${e.message}`);
        }
      };
    }

    return () => {
      if (intervalId) clearInterval(intervalId);
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [pixCharge, paymentStatus]);

  if (!isOpen && !inline) return null;

  // Helper address mapper
  const getAddressForChain = (chainName: 'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM') => {
    switch (chainName) {
      case 'TRON': return userWallet.address;
      case 'SOLANA': return userWallet.solAddress || '';
      case 'BASE': return userWallet.baseAddress || '';
      case 'ETHEREUM': return userWallet.baseAddress || ''; // EVMs share address
    }
  };

  const getActiveAddress = () => getAddressForChain(activeChain);
  const address = getActiveAddress();

  const handleCopy = () => {
    if (!address) return;
    navigator.clipboard.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyPix = () => {
    if (!pixCharge?.pixCode) return;
    navigator.clipboard.writeText(pixCharge.pixCode);
    setPixCopied(true);
    setTimeout(() => setPixCopied(false), 2000);
  };

  const getSafetyWarning = () => {
    if (activeChain === 'TRON') {
      return (
        <p style={{ fontSize: '11px', color: 'var(--color-text-muted)', lineHeight: '1.4', margin: 0 }}>
          <strong>Atenção TRON:</strong> Envie apenas <strong>TRX</strong> ou <strong>USDT (TRC-20)</strong> para este endereço. 
          O envio de tokens de outras redes (como ERC-20 ou BEP-20) resultará em perda permanente.
        </p>
      );
    } else if (activeChain === 'SOLANA') {
      return (
        <p style={{ fontSize: '11px', color: 'var(--color-text-muted)', lineHeight: '1.4', margin: 0 }}>
          <strong>Atenção Solana:</strong> Envie apenas <strong>SOL</strong> ou <strong>USDT (SPL Solana)</strong> para este endereço. 
          O envio de fundos de outras redes para este endereço poderá resultar em perda irreversível.
        </p>
      );
    } else if (activeChain === 'BASE') {
      return (
        <p style={{ fontSize: '11px', color: 'var(--color-text-muted)', lineHeight: '1.4', margin: 0 }}>
          <strong>Atenção Base EVM:</strong> Envie apenas <strong>ETH</strong> ou <strong>USDT (Base L2 ERC-20)</strong> para este endereço. 
          Certifique-se de selecionar a rede <strong>Base</strong> ao transferir de sua exchange.
        </p>
      );
    } else {
      return (
        <p style={{ fontSize: '11px', color: 'var(--color-text-muted)', lineHeight: '1.4', margin: 0 }}>
          <strong>Atenção Ethereum Mainnet:</strong> Envie apenas <strong>ETH</strong> ou <strong>USDT (ERC-20)</strong> para este endereço. 
          As transferências na L1 Ethereum possuem taxas de gás mais elevadas (gwei).
        </p>
      );
    }
  };

  // Get network withdraw fee in BRL
  const getWithdrawFeeBrl = (chain: 'SOLANA' | 'TRON' | 'BASE' | 'ETHEREUM') => {
    switch (chain) {
      case 'SOLANA': return 5.02;
      case 'TRON': return 9.04;
      case 'BASE': return 0.50;
      case 'ETHEREUM': return 0.50;
    }
  };

  const currentFeeBrl = getWithdrawFeeBrl(pixChain);
  const parsedAmountBrl = parseFloat(amountBrl || '0');
  const netBrl = Math.max(0, parsedAmountBrl - currentFeeBrl);
  const calculatedNetUsdt = netBrl / exchangeRate;

  // Handle PIX Submission
  const handleGeneratePix = async (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedAmountBrl <= currentFeeBrl) {
      alert(`O valor do depósito deve ser superior à taxa de saque da rede (R$ ${currentFeeBrl.toFixed(2)})`);
      return;
    }

    setPixLoading(true);
    try {
      const charge = await createPixCharge(
        brasilBitcoinApiKey,
        brasilBitcoinApiSecret,
        parsedAmountBrl,
        exchangeRate,
        calculatedNetUsdt
      );
      if (charge.success) {
        setPixCharge(charge);
      } else {
        alert('Falha ao gerar cobrança de depósito na corretora.');
      }
    } catch (err: any) {
      alert(`Erro ao gerar PIX: ${err.message || err}`);
    } finally {
      setPixLoading(false);
    }
  };

  // Force simulated paid state immediately for testing
  const handleForcePaySimulation = () => {
    if (!pixCharge || paymentStatus !== 'PENDING') return;
    setStatusLogs(prev => [...prev, `⚡ [AÇÃO MANUAL] Forçando simulação de confirmação de pagamento...`]);
    setCountdown(0);
    setPaymentStatus('PAID');
    setWithdrawStatus('PROCESSING');
    
    setTimeout(async () => {
      const destination = getAddressForChain(pixChain);
      try {
        const res = await withdrawUsdtFromCex('', '', pixCharge.estimatedUsdt, destination, pixChain);
        if (res.success) {
          setWithdrawStatus('SUCCESS');
          setWithdrawTxHash(res.txHash || '');
        } else {
          setWithdrawStatus('FAILED');
          setWithdrawError(res.error || 'Erro simulado');
        }
      } catch (e: any) {
        setWithdrawStatus('FAILED');
        setWithdrawError(e.message);
      }
    }, 1000);
  };

  const mainContent = (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: '480px' }}>
      
      {/* Top Modal Sub Tabs */}
      <div 
        style={{ 
          display: 'grid', 
          gridTemplateColumns: '1fr 1fr', 
          background: 'rgba(255,255,255,0.02)', 
          border: '1px solid var(--border-glass)', 
          borderRadius: '14px', 
          padding: '4px',
          marginBottom: '20px'
        }}
      >
        <button
          type="button"
          onClick={() => setModalTab('CRYPTO')}
          style={{
            background: modalTab === 'CRYPTO' ? 'rgba(255,255,255,0.06)' : 'transparent',
            border: 'none',
            borderRadius: '10px',
            color: modalTab === 'CRYPTO' ? '#fff' : '#888',
            padding: '10px',
            fontSize: '12px',
            fontWeight: 'bold',
            cursor: 'pointer',
            transition: 'all 0.2s',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px'
          }}
        >
          <QrCode size={14} />
          <span>Receber Cripto</span>
        </button>
        <button
          type="button"
          onClick={() => setModalTab('PIX')}
          style={{
            background: modalTab === 'PIX' ? 'rgba(255,255,255,0.06)' : 'transparent',
            border: 'none',
            borderRadius: '10px',
            color: modalTab === 'PIX' ? '#fff' : '#888',
            padding: '10px',
            fontSize: '12px',
            fontWeight: 'bold',
            cursor: 'pointer',
            transition: 'all 0.2s',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px'
          }}
        >
          <Landmark size={14} />
          <span>PIX Deposit</span>
        </button>
      </div>

      {/* CRYPTO TAB CONTENT */}
      {modalTab === 'CRYPTO' && (
        <div className="fade-in">
          {/* Chain selector inside modal */}
          <div className="kast-pill-container" style={{ marginBottom: '20px', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px', padding: '2px' }}>
            {(['SOLANA', 'TRON', 'BASE', 'ETHEREUM'] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                className={`kast-pill-btn ${activeChain === ch ? 'active' : ''}`}
                onClick={() => {
                  setActiveChain(ch);
                  setCopied(false);
                }}
                style={{ textTransform: 'none', display: 'flex', alignItems: 'center', gap: '4px', justifyContent: 'center', fontSize: '10px', padding: '8px 2px' }}
              >
                {ch === 'TRON' && <TronIcon size={12} />}
                {ch === 'SOLANA' && <SolanaIcon size={12} />}
                {ch === 'BASE' && <BaseIcon size={12} />}
                {ch === 'ETHEREUM' && <EthereumIcon size={12} />}
                <span>{ch === 'BASE' ? 'Base' : ch === 'ETHEREUM' ? 'Ethereum' : ch}</span>
              </button>
            ))}
          </div>

          <div style={{ textAlign: 'center' }}>
            <p className="kast-label" style={{ marginBottom: '16px', textAlign: 'center', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              QR Code da Rede {activeChain === 'BASE' ? 'Base L2' : activeChain === 'ETHEREUM' ? 'Ethereum Mainnet' : activeChain}
            </p>

            <div className="qr-container" style={{ width: '180px', height: '180px', margin: '0 auto', background: '#fff', padding: '12px', borderRadius: '24px', border: '1px solid var(--border-glass)', boxShadow: '0 8px 32px rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {address ? (
                <img 
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&color=0-0-0&bgcolor=255-255-255&data=${encodeURIComponent(
                    activeChain === 'TRON' ? `tron:${address}` : activeChain === 'SOLANA' ? `solana:${address}` : `ethereum:${address}`
                  )}`} 
                  alt={`QR Code ${activeChain}`} 
                  style={{ width: '100%', height: '100%', borderRadius: '12px' }}
                />
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#000', fontSize: '12px', fontWeight: 'bold' }}>
                  Endereço não disponível
                </div>
              )}
            </div>

            <div className="kast-form-group" style={{ textAlign: 'left', marginTop: '24px' }}>
              <label className="kast-label">Seu Endereço de Recebimento ({activeChain})</label>
              <div style={{ marginBottom: '12px', padding: '14px 16px', background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-glass)', borderRadius: '18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10.5px', color: '#fff', wordBreak: 'break-all', lineHeight: 1.4, userSelect: 'all' }}>
                  {address || 'Carregando endereço...'}
                </span>
                <button 
                  type="button"
                  onClick={handleCopy} 
                  title="Copiar Endereço"
                  style={{ flexShrink: 0, width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '12px', border: '1px solid var(--border-glass)', background: 'rgba(255,255,255,0.02)', color: '#fff', cursor: 'pointer', transition: 'all 0.2s' }}
                >
                  {copied ? <Check size={14} style={{ color: 'var(--color-primary)' }} /> : <Copy size={14} />}
                </button>
              </div>
              {copied && (
                <span style={{ fontSize: '11px', color: 'var(--color-primary)', display: 'block', textAlign: 'center', fontWeight: 600, marginTop: '-4px', marginBottom: '8px' }}>
                  Endereço copiado para área de transferência!
                </span>
              )}
            </div>

            <div 
              style={{
                display: 'flex',
                gap: '12px',
                background: 'rgba(255,255,255,0.01)',
                border: '1px solid var(--border-glass)',
                padding: '16px',
                borderRadius: '20px',
                textAlign: 'left',
                marginTop: '16px'
              }}
            >
              <AlertCircle size={18} style={{ color: 'var(--color-text-muted)', flexShrink: 0, marginTop: '2px' }} />
              {getSafetyWarning()}
            </div>
          </div>
        </div>
      )}

      {/* PIX DEPOSIT TAB CONTENT */}
      {modalTab === 'PIX' && (
        <div className="fade-in" style={{ flex: 1 }}>
          {!pixCharge ? (
            /* Formulário Inicial */
            <form onSubmit={handleGeneratePix} className="fade-in">
              <div style={{ background: 'rgba(0, 229, 163, 0.05)', border: '1px solid rgba(0, 229, 163, 0.15)', borderRadius: '14px', padding: '12px 14px', marginBottom: '20px', fontSize: '12px', color: 'var(--color-primary)', lineHeight: '1.4' }}>
                🏦 <strong>Depósito instantâneo BRL via PIX:</strong> O valor em Reais depositado é automaticamente convertido para USDT pela CEX Brasil Bitcoin e transferido no mesmo instante para sua carteira Web3.
              </div>

              {/* Target Chain Selection */}
              <div className="kast-form-group">
                <label className="kast-label">Rede de Recebimento</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' }}>
                  {(['SOLANA', 'TRON', 'BASE', 'ETHEREUM'] as const).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setPixChain(ch)}
                      style={{
                        background: pixChain === ch ? 'rgba(0, 229, 163, 0.1)' : 'rgba(255,255,255,0.02)',
                        border: pixChain === ch ? '1px solid var(--color-primary)' : '1px solid var(--border-glass)',
                        borderRadius: '12px',
                        color: pixChain === ch ? '#fff' : 'var(--color-text-secondary)',
                        padding: '10px 4px',
                        fontSize: '10px',
                        fontWeight: 'bold',
                        cursor: 'pointer',
                        transition: 'all 0.2s',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      {ch === 'TRON' && <TronIcon size={14} />}
                      {ch === 'SOLANA' && <SolanaIcon size={14} />}
                      {ch === 'BASE' && <BaseIcon size={14} />}
                      {ch === 'ETHEREUM' && <EthereumIcon size={14} />}
                      <span>{ch === 'BASE' ? 'Base' : ch === 'ETHEREUM' ? 'Ethereum' : ch}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* BRL Amount Input */}
              <div className="kast-form-group" style={{ marginTop: '16px' }}>
                <label className="kast-label" htmlFor="amount-brl">Valor para Depositar (BRL)</label>
                <div className="kast-input-container" style={{ position: 'relative' }}>
                  <input
                    type="number"
                    step="0.01"
                    min="1.00"
                    placeholder="0,00"
                    className="kast-input"
                    id="amount-brl"
                    value={amountBrl}
                    onChange={(e) => setAmountBrl(e.target.value)}
                    style={{ paddingLeft: '45px', fontSize: '18px', fontWeight: 'bold' }}
                    required
                  />
                  <div style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', fontWeight: 'bold', color: 'var(--color-text-secondary)', fontSize: '15px' }}>
                    R$
                  </div>
                </div>
              </div>

              {/* Dynamic Rates and Estimate Panel */}
              <div 
                style={{ 
                  background: 'rgba(255,255,255,0.01)', 
                  border: '1px solid var(--border-glass)', 
                  borderRadius: '16px', 
                  padding: '16px', 
                  marginTop: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                  <span style={{ color: 'var(--color-text-secondary)' }}>Cotação USDT/BRL CEX:</span>
                  <span style={{ fontWeight: 'bold', color: '#fff', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    {loadingRate ? <Loader2 size={12} className="spin-animation" /> : `R$ ${exchangeRate.toFixed(2)}`}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                  <span style={{ color: 'var(--color-text-secondary)' }}>Taxa de Saque ({pixChain}):</span>
                  <span style={{ color: '#ff6b6b', fontWeight: 'bold' }}>
                    - R$ {currentFeeBrl.toFixed(2)}
                  </span>
                </div>
                <div style={{ height: '1px', background: 'var(--border-glass)', margin: '4px 0' }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '13px', fontWeight: '600', color: '#fff' }}>Você Receberá Líquido:</span>
                  <span style={{ fontSize: '16px', fontWeight: '900', color: 'var(--color-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <UsdtIcon size={16} />
                    {parsedAmountBrl > currentFeeBrl ? calculatedNetUsdt.toFixed(4) : '0.0000'} USDT
                  </span>
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                className="kast-action-btn"
                disabled={pixLoading || parsedAmountBrl <= currentFeeBrl}
                style={{
                  width: '100%',
                  height: '52px',
                  background: 'var(--color-primary)',
                  color: '#000',
                  borderRadius: '14px',
                  fontWeight: 700,
                  fontSize: '14px',
                  border: 'none',
                  cursor: 'pointer',
                  marginTop: '20px',
                  boxShadow: '0 4px 15px rgba(0, 229, 163, 0.15)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px'
                }}
              >
                {pixLoading ? (
                  <>
                    <Loader2 size={16} className="spin-animation" />
                    <span>Gerando cobrança PIX...</span>
                  </>
                ) : (
                  <>
                    <span>Confirmar & Gerar QR Code PIX</span>
                    <ArrowRight size={16} />
                  </>
                )}
              </button>
            </form>
          ) : (
            /* PIX Gerado e Acompanhamento de Status */
            <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {paymentStatus === 'PENDING' ? (
                /* Cobrança Pendente: Mostra QR Code e PIX Copia e Cola */
                <div className="fade-in" style={{ textAlign: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', marginBottom: '16px' }}>
                    <Loader2 size={14} className="spin-animation" style={{ color: 'var(--color-primary)' }} />
                    <span style={{ fontSize: '12px', color: 'var(--color-primary)', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                      Aguardando Pagamento do PIX
                    </span>
                  </div>

                  {/* QR Code */}
                  <div className="qr-container" style={{ width: '180px', height: '180px', margin: '0 auto', background: '#fff', padding: '12px', borderRadius: '24px', border: '1px solid var(--border-glass)', boxShadow: '0 8px 32px rgba(0,0,0,0.4)' }}>
                    <img 
                      src={pixCharge.qrCodeUrl} 
                      alt="PIX QR Code" 
                      style={{ width: '100%', height: '100%', borderRadius: '12px' }}
                    />
                  </div>

                  {/* Pix Copia e Cola Code Box */}
                  <div className="kast-form-group" style={{ textAlign: 'left', marginTop: '20px' }}>
                    <label className="kast-label">Código PIX Copia e Cola</label>
                    <div style={{ padding: '12px 14px', background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-glass)', borderRadius: '14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: '#aaa', wordBreak: 'break-all', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: 1 }}>
                        {pixCharge.pixCode}
                      </span>
                      <button 
                        type="button"
                        onClick={handleCopyPix} 
                        style={{ flexShrink: 0, width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px', border: '1px solid var(--border-glass)', background: 'rgba(255,255,255,0.02)', color: '#fff', cursor: 'pointer' }}
                      >
                        {pixCopied ? <Check size={12} style={{ color: 'var(--color-primary)' }} /> : <Copy size={12} />}
                      </button>
                    </div>
                  </div>

                  {/* Deposit parameters review */}
                  <div style={{ background: 'rgba(255,255,255,0.01)', border: '1px solid var(--border-glass)', borderRadius: '14px', padding: '12px 16px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 16px', textAlign: 'left', fontSize: '11px', marginTop: '16px' }}>
                    <div>
                      <span style={{ color: 'var(--color-text-secondary)' }}>Valor Depósito:</span>
                      <span style={{ color: '#fff', fontWeight: 'bold', display: 'block' }}>R$ {pixCharge.amountBrl.toFixed(2)}</span>
                    </div>
                    <div>
                      <span style={{ color: 'var(--color-text-secondary)' }}>Cotação USDT:</span>
                      <span style={{ color: '#fff', fontWeight: 'bold', display: 'block' }}>R$ {exchangeRate.toFixed(2)}</span>
                    </div>
                    <div>
                      <span style={{ color: 'var(--color-text-secondary)' }}>Endereço Destino:</span>
                      <span style={{ color: '#fff', fontWeight: 'bold', display: 'block', wordBreak: 'break-all', fontFamily: 'var(--font-mono)', fontSize: '9px' }}>
                        {getAddressForChain(pixChain).substring(0,6)}...{getAddressForChain(pixChain).substring(getAddressForChain(pixChain).length-6)}
                      </span>
                    </div>
                    <div>
                      <span style={{ color: 'var(--color-text-secondary)' }}>Receberá na Carteira:</span>
                      <span style={{ color: 'var(--color-primary)', fontWeight: 'bold', display: 'block' }}>{pixCharge.estimatedUsdt.toFixed(4)} USDT</span>
                    </div>
                  </div>

                  {/* Simulation Helpers */}
                  {pixCharge.isSimulated && (
                    <div style={{ marginTop: '20px', borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '16px' }}>
                      <p style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginBottom: '10px' }}>
                        💡 <strong>Simulação Ativa:</strong> O PIX será liquidado e pago automaticamente em: <span style={{ color: 'var(--color-primary)', fontWeight: 'bold' }}>{countdown}s</span>
                      </p>
                      <button
                        type="button"
                        onClick={handleForcePaySimulation}
                        style={{
                          background: 'rgba(255,255,255,0.05)',
                          color: '#fff',
                          border: '1px solid rgba(255,255,255,0.08)',
                          borderRadius: '10px',
                          padding: '6px 12px',
                          fontSize: '11px',
                          cursor: 'pointer',
                          fontWeight: 'bold'
                        }}
                      >
                        Pagar PIX Agora (Simulado)
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                /* Pagamento Confirmado / Liquidando */
                <div className="fade-in" style={{ textAlign: 'center', padding: '20px 0' }}>
                  {withdrawStatus === 'SUCCESS' ? (
                    <div className="fade-in">
                      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
                        <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'rgba(0, 229, 163, 0.1)', color: 'var(--color-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <CheckCircle2 size={36} />
                        </div>
                      </div>
                      <h4 style={{ fontSize: '18px', fontWeight: 'bold', color: '#fff', marginBottom: '6px' }}>Depósito Concluído!</h4>
                      <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', maxWidth: '280px', margin: '0 auto 20px auto', lineHeight: '1.4' }}>
                        Seu depósito via PIX foi pago e a CEX Brasil Bitcoin PJ realizou o envio de <strong>{pixCharge.estimatedUsdt.toFixed(4)} USDT</strong> para a sua carteira Web3.
                      </p>

                      <div style={{ background: 'rgba(255,255,255,0.01)', border: '1px solid var(--border-glass)', borderRadius: '16px', padding: '16px', textAlign: 'left', fontSize: '11px', display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '24px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: 'var(--color-text-secondary)' }}>Moeda Enviada:</span>
                          <span style={{ color: '#fff', fontWeight: 'bold' }}>USDT ({pixChain})</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: 'var(--color-text-secondary)' }}>Quantidade:</span>
                          <span style={{ color: 'var(--color-primary)', fontWeight: 'bold' }}>{pixCharge.estimatedUsdt.toFixed(4)} USDT</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: 'var(--color-text-secondary)' }}>Rede Destino:</span>
                          <span style={{ color: '#fff', fontWeight: 'bold' }}>{pixChain === 'BASE' ? 'Base L2' : pixChain === 'ETHEREUM' ? 'Ethereum' : pixChain}</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: 'var(--color-text-secondary)' }}>Carteira Destino:</span>
                          <span style={{ color: '#fff', fontFamily: 'var(--font-mono)', fontSize: '9px' }}>{getAddressForChain(pixChain)}</span>
                        </div>
                        <div style={{ height: '1px', background: 'var(--border-glass)', margin: '4px 0' }} />
                        <div>
                          <span style={{ color: 'var(--color-text-secondary)', display: 'block', marginBottom: '4px' }}>Hash da Transação (on-chain):</span>
                          <span style={{ color: 'var(--color-primary)', fontFamily: 'var(--font-mono)', fontSize: '9px', wordBreak: 'break-all', display: 'block', background: 'rgba(0,0,0,0.2)', padding: '6px 8px', borderRadius: '6px', border: '1px solid var(--border-glass)' }}>
                            {withdrawTxHash}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        className="kast-action-btn"
                        onClick={() => setPixCharge(null)}
                        style={{
                          width: '100%',
                          height: '46px',
                          background: 'rgba(255,255,255,0.06)',
                          color: '#fff',
                          border: '1px solid rgba(255,255,255,0.08)',
                          borderRadius: '12px',
                          fontWeight: 'bold',
                          cursor: 'pointer'
                        }}
                      >
                        Novo Depósito
                      </button>
                    </div>
                  ) : withdrawStatus === 'FAILED' ? (
                    <div className="fade-in">
                      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
                        <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'rgba(239, 68, 68, 0.1)', color: '#ef4444', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <AlertCircle size={36} />
                        </div>
                      </div>
                      <h4 style={{ fontSize: '18px', fontWeight: 'bold', color: '#fff', marginBottom: '6px' }}>Depósito Realizado, Saque Pendente</h4>
                      <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', maxWidth: '280px', margin: '0 auto 20px auto', lineHeight: '1.4' }}>
                        Seu PIX foi liquidado, mas ocorreu um erro ao realizar a transferência de USDT para a sua carteira Web3.
                      </p>

                      <div style={{ background: 'rgba(239, 68, 68, 0.05)', border: '1px solid rgba(239, 68, 68, 0.15)', borderRadius: '12px', padding: '14px', fontSize: '11px', color: '#ff8888', textAlign: 'left', lineHeight: '1.5', marginBottom: '24px' }}>
                        <strong>Detalhes do Erro:</strong> {withdrawError}
                        <br /><br />
                        Você pode acessar sua conta na Brasil Bitcoin para transferir manualmente seu saldo de <strong>{pixCharge.estimatedUsdt.toFixed(4)} USDT</strong>.
                      </div>

                      <button
                        type="button"
                        className="kast-action-btn"
                        onClick={() => setPixCharge(null)}
                        style={{
                          width: '100%',
                          height: '46px',
                          background: 'var(--color-primary)',
                          color: '#000',
                          borderRadius: '12px',
                          fontWeight: 'bold',
                          cursor: 'pointer'
                        }}
                      >
                        Tentar Novamente
                      </button>
                    </div>
                  ) : (
                    /* Processing Payout */
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '30px 0' }}>
                      <Loader2 size={36} className="spin-animation" style={{ color: 'var(--color-primary)', marginBottom: '16px' }} />
                      <h4 style={{ fontSize: '15px', fontWeight: 'bold', color: '#fff', marginBottom: '6px' }}>Saque Automático em Andamento...</h4>
                      <p style={{ fontSize: '11px', color: 'var(--color-text-secondary)', maxWidth: '240px', lineHeight: '1.4' }}>
                        A CEX está processando a transferência de {pixCharge.estimatedUsdt.toFixed(4)} USDT para sua carteira Web3.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Status logs tracer for premium look */}
              {statusLogs.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left', gap: '6px' }}>
                  <span style={{ fontSize: '10px', color: 'var(--color-text-muted)', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '4px', textTransform: 'uppercase' }}>
                    <History size={10} /> logs de liquidação (CEX + Web3)
                  </span>
                  <div 
                    style={{ 
                      maxHeight: '120px', 
                      overflowY: 'auto', 
                      background: 'rgba(0,0,0,0.3)', 
                      border: '1px solid var(--border-glass)', 
                      borderRadius: '12px', 
                      padding: '10px', 
                      fontFamily: 'var(--font-mono)', 
                      fontSize: '9.5px', 
                      color: '#aaa',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px'
                    }}
                  >
                    {statusLogs.map((log, idx) => (
                      <div key={idx} style={{ lineBreak: 'anywhere' }}>{log}</div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

    </div>
  );

  if (inline) {
    return mainContent;
  }

  return (
    <div className="kast-drawer-overlay" onClick={onClose}>
      <div className="kast-drawer" onClick={(e) => e.stopPropagation()} style={{ background: 'var(--bg-dark-app)' }}>
        <div className="kast-drawer-header">
          <h3 className="kast-drawer-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <QrCode size={18} style={{ color: 'var(--color-mint)' }} />
            <span>Receber Recurso</span>
          </h3>
          <button className="kast-drawer-close" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        {mainContent}
      </div>
    </div>
  );
};
