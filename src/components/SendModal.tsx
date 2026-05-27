import React, { useState, useEffect } from 'react';
import { X, Send, AlertTriangle, ShieldCheck, CheckCircle, Info, ChevronRight } from 'lucide-react';
import confetti from 'canvas-confetti';
import { isValidTronAddress, isValidSolanaAddress, isValidBaseAddress } from '../utils/tronSim';
import type { MockWallet } from '../utils/tronSim';
import { TronIcon, SolanaIcon, BaseIcon, UsdtIcon, EthereumIcon } from './NetworkIcons';

interface SendModalProps {
  isOpen: boolean;
  onClose: () => void;
  userWallet: MockWallet;
  onTransfer?: (recipient: string, amount: number, token: 'USDT' | 'TRX' | 'SOL' | 'ETH', chain: 'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM') => Promise<{ success: boolean; error?: string; txHash?: string }>;
  logAction: (type: 'info' | 'success' | 'error' | 'web3', msg: string) => void;
  isGaslessEnabled?: boolean;
  inline?: boolean;
  rpcUrl?: string;
  usdtContract?: string;
  solanaRpc?: string;
  solanaUsdtMint?: string;
  baseRpc?: string;
  baseUsdtContract?: string;
  solanaFeePayerAddress?: string;
  solanaFeePayerBalance?: number;
}

type SigningStatus = 'IDLE' | 'AWAITING_PRIVY_SIGNATURE' | 'BROADCASTING' | 'SUCCESS' | 'ERROR';

export const SendModal: React.FC<SendModalProps> = ({
  isOpen,
  onClose,
  userWallet,
  onTransfer,
  logAction,
  isGaslessEnabled = false,
  inline = false,
}) => {
  const [chain, setChain] = useState<'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM'>('SOLANA');
  const [token, setToken] = useState<'USDT' | 'TRX' | 'SOL' | 'ETH'>('USDT');
  const [recipient, setRecipient] = useState('');
  const [amount, setAmount] = useState('');
  const [recipientError, setRecipientError] = useState('');
  const [amountError, setAmountError] = useState('');
  const [signingStatus, setSigningStatus] = useState<SigningStatus>('IDLE');
  const [txHashResult, setTxHashResult] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [step, setStep] = useState(1);

  // Auto-switch token when active chain changes to avoid out-of-bounds selection
  useEffect(() => {
    setToken('USDT');
    setRecipient('');
    setAmount('');
    setRecipientError('');
    setAmountError('');
  }, [chain]);

  if (!isOpen && !inline) return null;

  // Active sender address depending on chain
  const senderAddress = 
    chain === 'TRON' ? userWallet.address : 
    chain === 'SOLANA' ? userWallet.solAddress : 
    userWallet.baseAddress;

  // Active user balances depending on active chain and token selection
  const getActiveBalance = () => {
    if (chain === 'TRON') {
      return token === 'USDT' ? userWallet.usdtBalance : userWallet.trxBalance;
    } else if (chain === 'SOLANA') {
      return token === 'USDT' ? (userWallet.usdtSolBalance || 0) : userWallet.solBalance;
    } else if (chain === 'BASE') {
      return token === 'USDT' ? (userWallet.usdtBaseBalance || 0) : userWallet.ethBalance;
    } else {
      return token === 'USDT' ? (userWallet.usdtEthBalance || 0) : (userWallet.ethMainnetBalance || 0);
    }
  };

  const currentBalance = getActiveBalance();

  const numAmount = parseFloat(amount || '0');
  const recipientAmount = isNaN(numAmount) || numAmount <= 0 ? 0 : numAmount;
  const appFee = token === 'USDT' ? 0.50 : 0;
  const totalDebited = recipientAmount + appFee;

  const handleRecipientChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setRecipient(val);
    if (!val) {
      setRecipientError('Endereço do destinatário é obrigatório.');
      return;
    }

    if (val.includes('@')) {
      // Allow simulated email identities in sandbox mode
      setRecipientError('');
      return;
    }

    if (chain === 'TRON') {
      if (!isValidTronAddress(val)) {
        setRecipientError('Endereço inválido. Deve iniciar com "T" e possuir 34 caracteres.');
      } else {
        setRecipientError('');
      }
    } else if (chain === 'SOLANA') {
      if (!isValidSolanaAddress(val)) {
        setRecipientError('Endereço inválido. Deve ser Base58 (32 a 44 caracteres).');
      } else {
        setRecipientError('');
      }
    } else if (chain === 'BASE' || chain === 'ETHEREUM') {
      if (!isValidBaseAddress(val)) {
        setRecipientError('Endereço inválido. Deve iniciar com "0x" e possuir 42 hex caracteres.');
      } else {
        setRecipientError('');
      }
    }
  };

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setAmount(val);
    const num = parseFloat(val);

    if (!val) {
      setAmountError('Quantia é obrigatória.');
    } else if (isNaN(num) || num <= 0) {
      setAmountError('Digite um valor maior do que zero.');
    } else {
      const requiredAmount = token === 'USDT' ? num + 0.50 : num;
      if (requiredAmount > currentBalance) {
        setAmountError(token === 'USDT'
          ? `Saldo insuficiente. Envio + Taxa requer ${requiredAmount.toFixed(2)} USDT (Saldo: ${currentBalance.toFixed(2)} USDT).`
          : `Saldo insuficiente. Você tem ${currentBalance} ${token}.`
        );
      } else {
        setAmountError('');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Final checks
    if (!recipient) {
      setRecipientError('Endereço é obrigatório.');
      return;
    }

    if (!recipient.includes('@')) {
      if (chain === 'TRON' && !isValidTronAddress(recipient)) {
        setRecipientError('Endereço TRON inválido.');
        return;
      }
      if (chain === 'SOLANA' && !isValidSolanaAddress(recipient)) {
        setRecipientError('Endereço Solana inválido.');
        return;
      }
      if (chain === 'BASE' && !isValidBaseAddress(recipient)) {
        setRecipientError('Endereço Base/EVM inválido.');
        return;
      }
      if (chain === 'ETHEREUM' && !isValidBaseAddress(recipient)) {
        setRecipientError('Endereço Ethereum/EVM inválido.');
        return;
      }
    }

    const numAmount = parseFloat(amount);
    if (!amount || isNaN(numAmount) || numAmount <= 0) {
      setAmountError('Quantia inválida.');
      return;
    }

    const requiredAmount = token === 'USDT' ? numAmount + 0.50 : numAmount;
    if (requiredAmount > currentBalance) {
      setAmountError(token === 'USDT' 
        ? `Saldo insuficiente. Envio + Taxa requer ${requiredAmount.toFixed(2)} USDT.`
        : 'Saldo insuficiente.'
      );
      return;
    }

    // Gas fuel fee checking
    if (chain === 'TRON') {
      const fee = token === 'USDT' ? 5.2 : 0.1;
      const isGasless = isGaslessEnabled && token === 'USDT';
      if (!isGasless && token === 'USDT' && userWallet.trxBalance < fee) {
        setAmountError(`Saldo de TRX insuficiente para pagar taxas de gas (${fee} TRX necessários).`);
        return;
      }
    } else if (chain === 'SOLANA') {
      const fee = 0.00005;
      const isGasless = isGaslessEnabled && token === 'USDT';
      if (!isGasless && userWallet.solBalance < fee) {
        setAmountError(`Saldo de SOL insuficiente para pagar taxas de gas (${fee} SOL necessários).`);
        return;
      }
    } else if (chain === 'BASE') {
      const fee = 0.00015;
      if (token === 'USDT' && userWallet.ethBalance < fee) {
        setAmountError(`Saldo de ETH insuficiente para pagar taxas de gas (${fee} ETH necessários).`);
        return;
      }
    } else if (chain === 'ETHEREUM') {
      const fee = 0.0015;
      if (token === 'USDT' && (userWallet.ethMainnetBalance || 0) < fee) {
        setAmountError(`Saldo de ETH insuficiente para pagar taxas de gas (${fee} ETH necessários).`);
        return;
      }
    }

    // Open Privy Waas Signature Panel
    setSigningStatus('AWAITING_PRIVY_SIGNATURE');
    logAction('info', `[${chain}] Iniciando transação: Enviar ${amount} ${token} de ${senderAddress} para ${recipient}`);
  };

  const handleConfirmSignature = async () => {
    setSigningStatus('BROADCASTING');
    logAction('info', `Assinatura criptográfica concedida. Transmitindo transação para a rede ${chain}...`);

    try {
      if (!onTransfer) {
        throw new Error("Serviço de transferência indisponível.");
      }
      const result = await onTransfer(recipient, parseFloat(amount), token, chain);
      if (result.success && result.txHash) {
        setTxHashResult(result.txHash);
        setSigningStatus('SUCCESS');
        logAction('success', `[${chain}] Transação enviada com sucesso no bloco! Hash: ${result.txHash}`);
        
        // Premium monochrome celebrate confetti
        confetti({
          particleCount: 80,
          spread: 60,
          origin: { y: 0.6 },
          colors: ['#ffffff', '#e0e0e0', '#00e5a3', '#092c1c']
        });
      } else {
        throw new Error(result.error || `Erro desconhecido na blockchain ${chain}.`);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Erro na transação.');
      setSigningStatus('ERROR');
      logAction('error', `Falha ao processar transferência: ${err.message || 'Erro de rede'}`);
    }
  };

  const handleReset = () => {
    setSigningStatus('IDLE');
    setRecipient('');
    setAmount('');
    setRecipientError('');
    setAmountError('');
    setTxHashResult('');
    setErrorMessage('');
    setStep(1);
  };

  const handleModalClose = () => {
    if (signingStatus === 'AWAITING_PRIVY_SIGNATURE' || signingStatus === 'BROADCASTING') {
      // Do not allow closing while operations are pending
      return;
    }
    handleReset();
    onClose();
  };

  // Fees details depending on selected chain and token
  const getFeeEstimate = () => {
    if (chain === 'TRON') {
      return isGaslessEnabled && token === 'USDT'
        ? 'Grátis (Patrocinada ✨)'
        : token === 'USDT' ? '5.2 TRX (~$0.60)' : '0.1 TRX (~$0.01)';
    } else if (chain === 'SOLANA') {
      return isGaslessEnabled && token === 'USDT'
        ? 'Grátis (Patrocinada ✨)'
        : '0.00005 SOL (<$0.01)';
    } else if (chain === 'BASE') {
      return token === 'USDT' ? '0.00015 ETH (~$0.50)' : '0.00010 ETH (~$0.33)';
    } else {
      return token === 'USDT' ? '0.00045 ETH (~$1.50)' : '0.00030 ETH (~$1.00)';
    }
  };

  // Liquidation times depending on selected chain
  const getLiquidationTime = () => {
    if (chain === 'TRON') return '~3s (Instantâneo)';
    if (chain === 'SOLANA') return '~2s (Ultra-rápido)';
    if (chain === 'BASE') return '~5s (L2)';
    return '~12s (L1)';
  };

  // Get active block explorer name
  const getExplorerName = () => {
    if (chain === 'TRON') return 'TronScan';
    if (chain === 'SOLANA') return 'SolScan';
    if (chain === 'BASE') return 'BaseScan';
    return 'Etherscan';
  };

  // Get active block explorer transaction details link
  const getExplorerLink = () => {
    if (chain === 'TRON') {
      return `https://nile.tronscan.org/#/transaction/${txHashResult}`;
    } else if (chain === 'SOLANA') {
      return `https://solscan.io/tx/${txHashResult}?cluster=devnet`;
    } else if (chain === 'BASE') {
      return `https://sepolia.basescan.org/tx/${txHashResult}`;
    } else {
      return `https://etherscan.io/tx/${txHashResult}`;
    }
  };

  const formContent = (
    <>
      {/* PRIVY WAAS INTERACTIVE SIGNATURE OVERLAY */}
      {signingStatus === 'AWAITING_PRIVY_SIGNATURE' && (
        <div className="sig-overlay">
          {isGaslessEnabled && chain === 'SOLANA' && token === 'USDT' && (
            <div 
              style={{ 
                background: 'rgba(0, 229, 163, 0.08)', 
                border: '1px solid var(--color-mint)', 
                borderRadius: '20px', 
                padding: '6px 16px', 
                fontSize: '11px', 
                color: 'var(--color-mint)', 
                marginBottom: '16px', 
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                width: 'fit-content'
              }}
            >
              <span>✨ Transação Patrocinada (Gasless)</span>
            </div>
          )}

          <div 
            style={{
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid var(--border-fine)',
              padding: '18px',
              borderRadius: '24px',
              width: '100%',
              marginBottom: '20px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', marginBottom: '8px' }}>
              <ShieldCheck size={20} style={{ color: 'var(--color-mint)' }} />
              <span style={{ fontSize: '15px', fontWeight: 700, color: 'white', fontFamily: 'var(--font-display)' }}>
                Assinatura do Privy WaaS
              </span>
            </div>
            <p style={{ fontSize: '11px', color: 'var(--color-text-gray)', lineHeight: '1.4' }}>
              O Veloce Bank solicita assinatura digital segura para enviar a transação na rede {chain}.
            </p>
          </div>

          <div style={{ width: '100%', background: 'var(--bg-dark-card)', borderRadius: '24px', padding: '16px', textAlign: 'left', marginBottom: '24px', border: '1px solid var(--border-fine)' }}>
            <div style={{ marginBottom: '10px', fontSize: '12px' }}>
              <span style={{ color: 'var(--color-text-muted)', display: 'block', fontWeight: 700, fontSize: '9px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Rede</span>
              <span style={{ fontFamily: 'var(--font-mono)', color: 'white', fontWeight: 600 }}>
                {chain} Network
              </span>
            </div>
            <div style={{ marginBottom: '10px', fontSize: '12px' }}>
              <span style={{ color: 'var(--color-text-muted)', display: 'block', fontWeight: 700, fontSize: '9px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Operação</span>
              <span style={{ fontFamily: 'var(--font-mono)', color: 'white', fontWeight: 600 }}>
                {token === 'USDT' ? 'Smart Contract Transfer' : `${token} Native Transfer`}
              </span>
            </div>
            <div style={{ marginBottom: '10px', fontSize: '12px' }}>
              <span style={{ color: 'var(--color-text-muted)', display: 'block', fontWeight: 700, fontSize: '9px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Origem</span>
              <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--color-text-gray)', wordBreak: 'break-all', fontSize: '10px' }}>{senderAddress}</span>
            </div>
            <div style={{ marginBottom: '10px', fontSize: '12px' }}>
              <span style={{ color: 'var(--color-text-muted)', display: 'block', fontWeight: 700, fontSize: '9px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Destino</span>
              <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--color-text-gray)', wordBreak: 'break-all', fontSize: '10px' }}>{recipient}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '1px dashed var(--border-fine)', paddingTop: '10px', marginTop: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                <span style={{ color: 'var(--color-text-muted)' }}>Destinatário Recebe:</span>
                <span style={{ color: 'white', fontWeight: 'bold' }}>{recipientAmount.toFixed(2)} {token}</span>
              </div>
              {token === 'USDT' && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                  <span style={{ color: 'var(--color-text-muted)' }}>Taxa do Aplicativo:</span>
                  <span style={{ color: '#f0b83f', fontWeight: 'bold' }}>0.50 USDT</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', borderTop: '1px dashed var(--border-fine)', paddingTop: '8px', marginTop: '2px' }}>
                <span style={{ color: 'white', fontWeight: 'bold' }}>Total a Debitar:</span>
                <span style={{ fontSize: '16px', fontWeight: 800, color: 'var(--color-mint)', fontFamily: 'var(--font-display)' }}>
                  {totalDebited.toFixed(2)} {token}
                </span>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '12px', width: '100%' }}>
            <button className="kast-btn-secondary" style={{ flex: 1 }} onClick={handleReset}>
              Rejeitar
            </button>
            <button className="kast-btn-primary" style={{ flex: 1 }} onClick={handleConfirmSignature}>
              Confirmar e Assinar
            </button>
          </div>
        </div>
      )}

      {/* BROADCASTING ONBLOCKCHAIN OVERLAY */}
      {signingStatus === 'BROADCASTING' && (
        <div className="sig-overlay">
          <div className="sig-spin" />
          <h4 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '8px', fontFamily: 'var(--font-display)' }}>Transmitindo Transação</h4>
          <p style={{ fontSize: '11px', color: 'var(--color-text-gray)', maxWidth: '240px', lineHeight: '1.4' }}>
            Divulgando assinatura criptográfica segura para os validadores da rede {chain}...
          </p>
        </div>
      )}

      {/* TRANSACTION SUCCESS OVERLAY */}
      {signingStatus === 'SUCCESS' && (
        <div className="sig-overlay">
          <div className="sig-success-icon">
            <CheckCircle size={32} />
          </div>
          <h4 style={{ fontSize: '20px', fontWeight: 800, marginBottom: '8px', color: '#ffffff', fontFamily: 'var(--font-display)' }}>
            Sucesso Criptográfico!
          </h4>
          <p style={{ fontSize: '11px', color: 'var(--color-text-gray)', marginBottom: '20px', maxWidth: '280px', lineHeight: '1.4' }}>
            Seus **{amount} {token}** foram liquidados e enviados com sucesso para **{recipient}** na rede {chain}!
          </p>
          
          <div 
            style={{
              width: '100%', 
              background: 'var(--bg-dark-card)', 
              borderRadius: '24px', 
              padding: '16px', 
              textAlign: 'left', 
              marginBottom: '24px', 
              border: '1px solid var(--border-fine)',
              fontSize: '12px'
            }}
          >
            <span style={{ color: 'var(--color-text-muted)', display: 'block', fontWeight: 700, fontSize: '9px', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>
              Identificador (TxHash / Signature)
            </span>
            <span style={{ fontFamily: 'var(--font-mono)', color: 'white', wordBreak: 'break-all', display: 'block', fontSize: '10px' }}>
              {txHashResult}
            </span>
          </div>

          <div style={{ display: 'flex', gap: '12px', width: '100%' }}>
            <a 
              href={getExplorerLink()} 
              target="_blank" 
              rel="noreferrer" 
              className="kast-btn-secondary" 
              style={{ flex: 1, textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
            >
              <span>Ver no {getExplorerName()}</span>
            </a>
            <button className="kast-btn-primary" style={{ flex: 1 }} onClick={handleModalClose}>
              Concluir
            </button>
          </div>
        </div>
      )}

      {/* ERROR OVERLAY */}
      {signingStatus === 'ERROR' && (
        <div className="sig-overlay">
          <div className="sig-success-icon" style={{ background: 'rgba(255, 51, 68, 0.08)', color: 'var(--color-red)', borderColor: 'var(--color-red)', boxShadow: 'none' }}>
            <AlertTriangle size={32} />
          </div>
          <h4 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '8px', color: 'var(--color-red)', fontFamily: 'var(--font-display)' }}>
            Erro de Execução
          </h4>
          <p style={{ fontSize: '11px', color: 'var(--color-text-gray)', marginBottom: '20px', maxWidth: '280px', lineHeight: '1.4' }}>
            {errorMessage}
          </p>
          <button className="kast-btn-primary" style={{ width: '100%' }} onClick={handleReset}>
            Tentar Novamente
          </button>
        </div>
      )}

      {/* DYNAMIC STYLE INJECTION FOR ANIMATIONS */}
      <style>{`
        @keyframes move-right {
          0% { left: 0%; opacity: 0.15; }
          15% { opacity: 1; }
          85% { opacity: 1; }
          100% { left: 100%; opacity: 0.15; }
        }
      `}</style>

      {/* 3-STEP ANIMATED FLOW FORM */}
      <form onSubmit={handleSubmit} className="kast-campaign-container" style={{ minHeight: '520px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '24px' }}>
        
        {step === 1 && (
          <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '24px', animationDuration: '0.3s', flex: 1, justifyContent: 'space-between' }}>
            <div>
              {/* Premium Title */}
              <div style={{ textAlign: 'center', marginBottom: '20px' }}>
                <h3 style={{ fontSize: '20px', fontWeight: 900, color: 'white', fontFamily: 'var(--font-display)', margin: '0 0 6px 0' }}>Qual o valor do envio?</h3>
                <span style={{ fontSize: '12px', color: 'var(--color-text-muted)', background: 'rgba(255,255,255,0.03)', padding: '4px 10px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.04)' }}>
                  Enviando {token} via rede {chain}
                </span>
              </div>

              {/* INPUT DE QUANTIA ULTRA GIGANTE */}
              <div style={{ textAlign: 'center', margin: '40px 0 20px 0' }}>
                <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'baseline', gap: '8px' }}>
                  <span style={{ fontSize: '28px', fontWeight: 800, color: 'var(--color-text-muted)' }}>$</span>
                  <input
                    type="number"
                    step="any"
                    placeholder="0.00"
                    value={amount}
                    onChange={handleAmountChange}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      outline: 'none',
                      textAlign: 'center',
                      fontSize: '56px',
                      fontWeight: 900,
                      color: 'white',
                      fontFamily: 'var(--font-display)',
                      width: '260px',
                      caretColor: 'var(--color-mint)'
                    }}
                  />
                  <span style={{ fontSize: '24px', fontWeight: 900, color: 'var(--color-mint)' }}>{token}</span>
                </div>

                <div style={{ marginTop: '20px' }}>
                  <span 
                    style={{ 
                      fontSize: '11.5px', 
                      color: '#8cb1ff', 
                      cursor: 'pointer', 
                      fontWeight: 800, 
                      background: 'rgba(0, 82, 255, 0.08)',
                      padding: '8px 18px',
                      borderRadius: '24px',
                      border: '1px solid rgba(0, 82, 255, 0.15)',
                      display: 'inline-block'
                    }}
                    onClick={() => {
                      const maxAmount = token === 'USDT' 
                        ? Math.max(0, currentBalance - 0.50) 
                        : Math.max(0, currentBalance - (chain === 'TRON' ? 0.1 : chain === 'SOLANA' ? 0.0001 : 0.0002));
                      setAmount(maxAmount.toString());
                      setAmountError('');
                    }}
                  >
                    Usar Saldo Máximo
                  </span>
                </div>

                {amountError && (
                  <span style={{ fontSize: '11.5px', color: 'var(--color-red)', marginTop: '18px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', fontWeight: 600 }}>
                    <AlertTriangle size={14} /> {amountError}
                  </span>
                )}
              </div>

              {/* Balance Badge Card */}
              <div style={{
                background: 'rgba(255, 255, 255, 0.02)',
                border: '1px solid rgba(255, 255, 255, 0.05)',
                borderRadius: '16px',
                padding: '14px 18px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginTop: '40px'
              }}>
                <span style={{ fontSize: '12px', color: 'var(--color-text-muted)', fontWeight: 600 }}>Saldo Disponível:</span>
                <span style={{ fontSize: '13.5px', fontWeight: 'bold', color: 'white', fontFamily: 'var(--font-mono)' }}>
                  {currentBalance.toFixed(chain === 'BASE' && token === 'ETH' ? 4 : 2)} {token}
                </span>
              </div>
            </div>

            {/* CONTINUAR BOTÃO */}
            <button
              type="button"
              className="kast-btn-primary"
              style={{ width: '100%', padding: '18px', cursor: 'pointer', fontSize: '15px', fontWeight: 'bold' }}
              disabled={!amount || parseFloat(amount) <= 0 || !!amountError}
              onClick={() => setStep(2)}
            >
              <span>Selecionar Rede & Moeda</span>
              <ChevronRight size={18} />
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '24px', animationDuration: '0.3s', flex: 1, justifyContent: 'space-between' }}>
            <div>
              {/* BACK BUTTON */}
              <button
                type="button"
                onClick={() => setStep(1)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--color-text-muted)',
                  fontSize: '13px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: 0,
                  width: 'fit-content',
                  marginBottom: '16px'
                }}
              >
                <span>← Voltar para Quantia</span>
              </button>

              <h3 style={{ fontSize: '18px', fontWeight: 900, color: 'white', fontFamily: 'var(--font-display)', margin: '0 0 16px 0', textAlign: 'center' }}>Origem dos Fundos</h3>

              {/* 1. SELECIONAR REDE */}
              <div style={{ marginBottom: '20px' }}>
                <label className="kast-label" style={{ marginBottom: '10px', display: 'block', fontSize: '13.5px', fontWeight: 800 }}>Selecione a Rede de Envio</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  {[
                    { id: 'SOLANA' as const, name: 'Solana', icon: <SolanaIcon size={18} />, color: 'rgba(230, 255, 45, 0.15)', borderColor: 'rgba(230, 255, 45, 0.4)' },
                    { id: 'TRON' as const, name: 'TRON', icon: <TronIcon size={18} />, color: 'rgba(255, 51, 68, 0.15)', borderColor: 'rgba(255, 51, 68, 0.4)' },
                    { id: 'BASE' as const, name: 'Base L2', icon: <BaseIcon size={18} />, color: 'rgba(0, 82, 255, 0.15)', borderColor: 'rgba(0, 82, 255, 0.4)' },
                    { id: 'ETHEREUM' as const, name: 'Ethereum', icon: <EthereumIcon size={18} />, color: 'rgba(98, 126, 234, 0.15)', borderColor: 'rgba(98, 126, 234, 0.4)' }
                  ].map((item) => {
                    const isSelected = chain === item.id;
                    return (
                      <button
                        type="button"
                        key={item.id}
                        onClick={() => setChain(item.id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '14px 12px',
                          borderRadius: '16px',
                          background: isSelected ? item.color : 'rgba(255, 255, 255, 0.02)',
                          border: isSelected ? `1px solid ${item.borderColor}` : '1px solid rgba(255, 255, 255, 0.05)',
                          cursor: 'pointer',
                          transition: 'all 0.25s ease',
                          color: isSelected ? 'white' : '#aaa',
                          boxShadow: isSelected ? `0 0 15px ${item.borderColor}` : 'none'
                        }}
                      >
                        {item.icon}
                        <span style={{ fontSize: '13px', fontWeight: 800 }}>{item.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. SELECIONAR ATIVO */}
              <div style={{ marginBottom: '20px' }}>
                <label className="kast-label" style={{ marginBottom: '10px', display: 'block', fontSize: '13.5px', fontWeight: 800 }}>Selecione a Moeda</label>
                <div style={{ display: 'flex', gap: '10px' }}>
                  {(chain === 'SOLANA' ? ['USDT', 'SOL'] : chain === 'TRON' ? ['USDT', 'TRX'] : ['USDT', 'ETH']).map((t) => {
                    const isSelected = token === t;
                    return (
                      <button
                        type="button"
                        key={t}
                        onClick={() => setToken(t as any)}
                        style={{
                          flex: 1,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '8px',
                          padding: '12px',
                          borderRadius: '14px',
                          background: isSelected ? 'rgba(0, 229, 163, 0.12)' : 'rgba(255, 255, 255, 0.02)',
                          border: isSelected ? '1px solid rgba(0, 229, 163, 0.35)' : '1px solid rgba(255, 255, 255, 0.05)',
                          cursor: 'pointer',
                          transition: 'all 0.2s ease',
                          color: isSelected ? 'white' : '#aaa',
                          fontWeight: 800,
                          fontSize: '13px'
                        }}
                      >
                        {t === 'USDT' ? <UsdtIcon size={16} /> : chain === 'SOLANA' ? <SolanaIcon size={16} /> : chain === 'TRON' ? <TronIcon size={16} /> : <EthereumIcon size={16} />}
                        {t}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. VIRTUAL CREDIT CARD GRAPHIC */}
              <div style={{
                background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.04) 0%, rgba(255, 255, 255, 0.01) 100%)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '24px',
                padding: '18px 22px',
                position: 'relative',
                boxShadow: '0 12px 30px rgba(0,0,0,0.5)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                height: '135px',
                overflow: 'hidden',
                marginTop: '16px'
              }}>
                <div style={{
                  position: 'absolute',
                  top: '-40px',
                  right: '-40px',
                  width: '110px',
                  height: '110px',
                  borderRadius: '50%',
                  background: chain === 'SOLANA' ? 'rgba(230, 255, 45, 0.15)' : chain === 'TRON' ? 'rgba(255, 51, 68, 0.15)' : chain === 'BASE' ? 'rgba(0, 82, 255, 0.15)' : 'rgba(98, 126, 234, 0.15)',
                  filter: 'blur(30px)',
                  zIndex: 0
                }} />

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', zIndex: 1 }}>
                  <div>
                    <span style={{ fontSize: '8px', color: 'rgba(255,255,255,0.4)', display: 'block', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.12em' }}>CARTÃO VIRTUAL VELOCE</span>
                    <h4 style={{ fontSize: '13.5px', fontWeight: 800, color: 'white', margin: '4px 0 0 0', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {chain === 'SOLANA' ? <SolanaIcon size={14} /> : chain === 'TRON' ? <TronIcon size={14} /> : chain === 'BASE' ? <BaseIcon size={14} /> : <EthereumIcon size={14} />}
                      Carteira {chain}
                    </h4>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', padding: '4px 10px', borderRadius: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <UsdtIcon size={12} />
                    <span style={{ fontSize: '10.5px', fontWeight: 900, color: 'white' }}>{token}</span>
                  </div>
                </div>

                <div style={{ zIndex: 1 }}>
                  <span style={{ fontSize: '8px', color: 'rgba(255,255,255,0.3)', display: 'block', fontWeight: 700, marginBottom: '2px' }}>SALDO DISPONÍVEL</span>
                  <div style={{ fontSize: '22px', fontWeight: 900, color: 'white', fontFamily: 'var(--font-mono)' }}>
                    {currentBalance.toFixed(chain === 'BASE' && token === 'ETH' ? 4 : 2)} <span style={{ fontSize: '14px', color: 'rgba(255,255,255,0.5)', fontFamily: 'var(--font-sans)', fontWeight: 700 }}>{token}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* CONTINUAR BOTÃO */}
            <button
              type="button"
              className="kast-btn-primary"
              style={{ width: '100%', padding: '18px', cursor: 'pointer', fontSize: '15px', fontWeight: 'bold' }}
              onClick={() => setStep(3)}
            >
              <span>Inserir Destinatário</span>
              <ChevronRight size={18} />
            </button>
          </div>
        )}

        {step === 3 && (
          <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '24px', animationDuration: '0.3s', flex: 1, justifyContent: 'space-between' }}>
            <div>
              {/* BACK BUTTON */}
              <button
                type="button"
                onClick={() => setStep(2)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--color-text-muted)',
                  fontSize: '13px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: 0,
                  width: 'fit-content',
                  marginBottom: '16px'
                }}
              >
                <span>← Voltar para Rede</span>
              </button>

              <h3 style={{ fontSize: '18px', fontWeight: 900, color: 'white', fontFamily: 'var(--font-display)', margin: '0 0 16px 0', textAlign: 'center' }}>Quem vai receber?</h3>

              {/* RECIPIENT INPUT */}
              <div className="kast-form-group" style={{ marginBottom: '24px' }}>
                <label className="kast-label" htmlFor="recipient" style={{ fontSize: '13.5px', fontWeight: 800, marginBottom: '12px', display: 'block' }}>Endereço do Destinatário</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    id="recipient"
                    placeholder={
                      chain === 'TRON' ? "Endereço Nile (ex: TYsN...)" :
                      chain === 'SOLANA' ? "Endereço Solana (ex: 8Sol...)" :
                      "Endereço EVM (ex: 0x3c4...)"
                    }
                    className="kast-input"
                    style={{ 
                      fontFamily: 'var(--font-mono)', 
                      fontSize: '13.5px', 
                      borderColor: recipientError ? 'var(--color-red)' : 'rgba(255, 255, 255, 0.1)',
                      background: 'rgba(255,255,255,0.01)',
                      padding: '16px 70px 16px 16px',
                      borderRadius: '16px'
                    }}
                    value={recipient}
                    onChange={handleRecipientChange}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const text = await navigator.clipboard.readText();
                        if (text) {
                          setRecipient(text);
                          const mockEvent = { target: { value: text } } as React.ChangeEvent<HTMLInputElement>;
                          handleRecipientChange(mockEvent);
                        }
                      } catch (err) {
                        console.error('Falha ao colar:', err);
                      }
                    }}
                    style={{
                      position: 'absolute',
                      right: '12px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'rgba(0, 229, 163, 0.1)',
                      border: '1px solid rgba(0, 229, 163, 0.3)',
                      color: 'var(--color-mint)',
                      borderRadius: '10px',
                      padding: '6px 12px',
                      fontSize: '10.5px',
                      fontWeight: 800,
                      cursor: 'pointer'
                    }}
                  >
                    Colar
                  </button>
                </div>
                
                {recipientError ? (
                  <span style={{ fontSize: '11px', color: 'var(--color-red)', marginTop: '10px', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                    <AlertTriangle size={13} /> {recipientError}
                  </span>
                ) : (
                  <span style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '10px', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                    <Info size={13} /> Certifique-se de usar um endereço compatível com a rede {chain}.
                  </span>
                )}
              </div>

              {/* SENDER TO RECIPIENT VISUAL DIAGRAM */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '24px 32px',
                background: 'rgba(255, 255, 255, 0.01)',
                border: '1px solid rgba(255, 255, 255, 0.03)',
                borderRadius: '24px',
                height: '135px',
                position: 'relative',
                overflow: 'hidden',
                marginBottom: '24px'
              }}>
                {/* Sender Node */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', zIndex: 1, width: '90px' }}>
                  <div style={{
                    width: '52px',
                    height: '52px',
                    borderRadius: '50%',
                    background: 'rgba(255, 255, 255, 0.03)',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'white',
                    boxShadow: '0 4px 15px rgba(0,0,0,0.3)'
                  }}>
                    {chain === 'SOLANA' ? <SolanaIcon size={20} /> : chain === 'TRON' ? <TronIcon size={20} /> : chain === 'BASE' ? <BaseIcon size={20} /> : <EthereumIcon size={20} />}
                  </div>
                  <span style={{ fontSize: '11.5px', fontWeight: 800, color: 'rgba(255,255,255,0.6)', textAlign: 'center' }}>Você</span>
                </div>

                {/* Connecting animated path */}
                <div style={{ flex: 1, height: '4px', background: 'rgba(255,255,255,0.03)', position: 'relative', margin: '0 12px', borderRadius: '2px' }}>
                  <div 
                    className="pulse-dot"
                    style={{
                      position: 'absolute',
                      top: '-4px',
                      left: 0,
                      width: '12px',
                      height: '12px',
                      borderRadius: '50%',
                      background: 'var(--color-mint)',
                      boxShadow: '0 0 10px var(--color-mint)',
                      animation: 'move-right 1.8s infinite linear'
                    }}
                  />
                </div>

                {/* Recipient Node */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', zIndex: 1, width: '90px' }}>
                  <div style={{
                    width: '52px',
                    height: '52px',
                    borderRadius: '50%',
                    background: recipient && !recipientError ? 'rgba(0, 229, 163, 0.08)' : 'rgba(255, 255, 255, 0.01)',
                    border: recipient && !recipientError ? '1px solid rgba(0, 229, 163, 0.3)' : '1px solid rgba(255, 255, 255, 0.03)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: recipient && !recipientError ? 'var(--color-mint)' : 'rgba(255,255,255,0.2)',
                    transition: 'all 0.3s ease',
                    boxShadow: recipient && !recipientError ? '0 4px 15px rgba(0, 229, 163, 0.2)' : 'none'
                  }}>
                    <Send size={20} />
                  </div>
                  <span style={{ fontSize: '11.5px', fontWeight: 800, color: recipient && !recipientError ? 'white' : 'rgba(255,255,255,0.3)', textAlign: 'center', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden', width: '80px' }}>
                    {recipient && !recipientError ? 'Destino' : 'Aguardando'}
                  </span>
                </div>
              </div>
            </div>

            {/* CONTINUAR BOTÃO */}
            <button
              type="button"
              className="kast-btn-primary"
              style={{ width: '100%', padding: '18px', cursor: 'pointer', fontSize: '15px', fontWeight: 'bold' }}
              disabled={!recipient || !!recipientError}
              onClick={() => setStep(4)}
            >
              <span>Revisar Envio</span>
              <ChevronRight size={18} />
            </button>
          </div>
        )}

        {step === 4 && (
          <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '24px', animationDuration: '0.3s', flex: 1, justifyContent: 'space-between' }}>
            <div>
              {/* BACK BUTTON */}
              <button
                type="button"
                onClick={() => setStep(3)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--color-text-muted)',
                  fontSize: '13px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: 0,
                  width: 'fit-content',
                  marginBottom: '10px'
                }}
              >
                <span>← Voltar para Destinatário</span>
              </button>

              {/* SECURE SHIELD LOCK */}
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '8px' }}>
                <div style={{
                  background: 'rgba(0, 229, 163, 0.05)',
                  border: '1px solid rgba(0, 229, 163, 0.15)',
                  borderRadius: '50%',
                  width: '64px',
                  height: '64px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--color-mint)',
                  boxShadow: '0 0 20px rgba(0, 229, 163, 0.1)'
                }}>
                  <ShieldCheck size={32} />
                </div>
              </div>

              {/* GORGEOUS DIGITAL RECEIPT */}
              <div 
                style={{ 
                  background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.03) 0%, rgba(255, 255, 255, 0.01) 100%)', 
                  borderRadius: '28px', 
                  padding: '24px 28px', 
                  border: '1px solid rgba(255, 255, 255, 0.06)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '16px',
                  position: 'relative',
                  boxShadow: '0 12px 30px rgba(0,0,0,0.4)',
                  overflow: 'hidden',
                  marginBottom: '10px'
                }}
              >
                <div style={{
                  position: 'absolute',
                  top: '-30px',
                  right: '-30px',
                  width: '80px',
                  height: '80px',
                  borderRadius: '50%',
                  background: 'var(--color-mint)',
                  filter: 'blur(45px)',
                  opacity: 0.15
                }} />

                <div style={{ borderBottom: '1px dashed rgba(255, 255, 255, 0.08)', paddingBottom: '14px', textAlign: 'center' }}>
                  <span style={{ fontSize: '11px', color: 'var(--color-text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: '6px' }}>Valor a Ser Enviado</span>
                  <span style={{ fontSize: '36px', fontWeight: 800, color: 'white', fontFamily: 'var(--font-display)' }}>
                    {recipientAmount.toFixed(chain === 'BASE' && token === 'ETH' ? 4 : 2)} <span style={{ color: 'var(--color-mint)' }}>{token}</span>
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '11px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px' }}>
                    <span style={{ color: 'var(--color-text-muted)' }}>Destinatário:</span>
                    <span style={{ fontFamily: 'var(--font-mono)', color: 'white', fontWeight: 700 }}>
                      {recipient.substring(0, 10)}...{recipient.substring(recipient.length - 10)}
                    </span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', alignItems: 'center' }}>
                    <span style={{ color: 'var(--color-text-muted)' }}>Rede de Envio:</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px', background: 'rgba(255,255,255,0.04)', padding: '4px 8px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.05)' }}>
                      {chain === 'SOLANA' ? <SolanaIcon size={12} /> : chain === 'TRON' ? <TronIcon size={12} /> : chain === 'BASE' ? <BaseIcon size={12} /> : <EthereumIcon size={12} />}
                      <span style={{ color: 'white', fontWeight: 800, fontSize: '10.5px' }}>{chain}</span>
                    </div>
                  </div>

                  {token === 'USDT' && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px' }}>
                      <span style={{ color: 'var(--color-text-muted)', fontWeight: 800 }}>Taxa do Banco:</span>
                      <span style={{ color: '#f0b83f', fontWeight: 900 }}>0.50 USDT</span>
                    </div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px' }}>
                    <span style={{ color: 'var(--color-text-muted)' }}>Taxa de Gás Blockchain:</span>
                    <span style={{ fontFamily: 'var(--font-mono)', color: 'white', fontWeight: 700 }}>{getFeeEstimate()}</span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px' }}>
                    <span style={{ color: 'var(--color-text-muted)' }}>Tempo de Liquidação:</span>
                    <span style={{ color: 'var(--color-mint)', fontWeight: 800 }}>{getLiquidationTime()}</span>
                  </div>

                  <div style={{ borderTop: '1px dashed rgba(255, 255, 255, 0.08)', paddingTop: '14px', marginTop: '6px', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <span style={{ color: 'white', fontWeight: 'bold', fontSize: '14px' }}>Total a Debitar:</span>
                    <span style={{ fontSize: '22px', fontWeight: 900, color: 'var(--color-mint)', fontFamily: 'var(--font-display)' }}>
                      {totalDebited.toFixed(chain === 'BASE' && token === 'ETH' ? 4 : 2)} {token}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* CONFIRM AND SUBMIT */}
            <button
              type="submit"
              className="kast-btn-primary"
              style={{ width: '100%', padding: '18px', cursor: 'pointer', marginTop: '10px', fontSize: '15px', fontWeight: 'bold', boxShadow: '0 8px 25px var(--color-mint-glow)' }}
            >
              <span>Assinar com Privy e Enviar</span>
              <ChevronRight size={18} />
            </button>
          </div>
        )}

      </form>
    </>
  );

  if (inline) {
    return (
      <div className="fade-in" style={{ width: '100%' }}>
        {formContent}
      </div>
    );
  }

  return (
    <div className="kast-drawer-overlay" onClick={handleModalClose}>
      <div className="kast-drawer" onClick={(e) => e.stopPropagation()} style={{ background: 'var(--bg-dark-app)' }}>
        <div className="kast-drawer-handle" />
        <div className="kast-drawer-header">
          <h3 className="kast-drawer-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Send size={18} style={{ color: 'var(--color-mint)' }} />
            <span>Enviar Cripto</span>
          </h3>
          <button className="kast-drawer-close" onClick={handleModalClose}>
            <X size={16} />
          </button>
        </div>
        {formContent}
      </div>
    </div>
  );
};
