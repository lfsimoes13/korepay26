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

      {/* Chain Selector Tab Controls */}
      <div className="kast-pill-container" style={{ marginBottom: '20px' }}>
        {(['TRON', 'SOLANA', 'BASE', 'ETHEREUM'] as const).map((ch) => (
          <button
            key={ch}
            type="button"
            className={`kast-pill-btn ${chain === ch ? 'active' : ''}`}
            onClick={() => setChain(ch)}
            style={{ textTransform: 'none', display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center' }}
          >
            {ch === 'TRON' && <TronIcon size={12} />}
            {ch === 'SOLANA' && <SolanaIcon size={12} />}
            {ch === 'BASE' && <BaseIcon size={12} />}
            {ch === 'ETHEREUM' && <EthereumIcon size={12} />}
            <span>{ch === 'BASE' ? 'BASE (EVM)' : ch === 'ETHEREUM' ? 'ETH (L1)' : ch}</span>
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="kast-campaign-container">
        {/* Token Selection */}
        <div className="kast-form-group">
          <label className="kast-label">Selecionar Moeda</label>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              className={`kast-pill-btn ${token === 'USDT' ? 'active' : ''}`}
              style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: '6px' }}
              onClick={() => {
                setToken('USDT');
                setAmountError('');
              }}
            >
              <UsdtIcon size={14} />
              <span>USDT (Stable)</span>
            </button>
            
            {chain === 'TRON' && (
              <button
                type="button"
                className={`kast-pill-btn ${token === 'TRX' ? 'active' : ''}`}
                style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: '6px' }}
                onClick={() => {
                  setToken('TRX');
                  setAmountError('');
                }}
              >
                <TronIcon size={14} />
                <span>TRX (Nativo)</span>
              </button>
            )}

            {chain === 'SOLANA' && (
              <button
                type="button"
                className={`kast-pill-btn ${token === 'SOL' ? 'active' : ''}`}
                style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: '6px' }}
                onClick={() => {
                  setToken('SOL');
                  setAmountError('');
                }}
              >
                <SolanaIcon size={14} />
                <span>SOL (Nativo)</span>
              </button>
            )}

            {chain === 'BASE' && (
              <button
                type="button"
                className={`kast-pill-btn ${token === 'ETH' ? 'active' : ''}`}
                style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: '6px' }}
                onClick={() => {
                  setToken('ETH');
                  setAmountError('');
                }}
              >
                <BaseIcon size={14} />
                <span>ETH (Nativo)</span>
              </button>
            )}

            {chain === 'ETHEREUM' && (
              <button
                type="button"
                className={`kast-pill-btn ${token === 'ETH' ? 'active' : ''}`}
                style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: '6px' }}
                onClick={() => {
                  setToken('ETH');
                  setAmountError('');
                }}
              >
                <EthereumIcon size={14} />
                <span>ETH (Nativo)</span>
              </button>
            )}
          </div>
        </div>

        {/* Recipient Input */}
        <div className="kast-form-group">
          <label className="kast-label" htmlFor="recipient">
            Destinatário ({chain})
          </label>
          <div className="kast-input-container">
            <input
              type="text"
              id="recipient"
              placeholder={
                chain === 'TRON' ? "Endereço Nile (ex: TYsN...)" :
                chain === 'SOLANA' ? "Endereço Solana (ex: 8Sol...)" :
                "Endereço EVM (ex: 0x3c4...)"
              }
              className="kast-input"
              style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', borderColor: recipientError ? 'var(--color-red)' : '' }}
              value={recipient}
              onChange={handleRecipientChange}
            />
          </div>
          {recipientError && (
            <span style={{ fontSize: '10px', color: 'var(--color-red)', marginTop: '6px', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 500 }}>
              <AlertTriangle size={10} /> {recipientError}
            </span>
          )}
          <span style={{ fontSize: '10px', color: 'var(--color-text-muted)', marginTop: '6px', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 500 }}>
            <Info size={10} /> Suporta endereços reais das testnets conectadas.
          </span>
        </div>

        {/* Amount Input (Clean Elegant Huge Numeric Input) */}
        <div className="kast-form-group">
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <label className="kast-label" htmlFor="amount" style={{ margin: 0 }}>Quantia a Enviar</label>
            <span 
              style={{ fontSize: '11px', color: 'var(--color-mint)', cursor: 'pointer', fontWeight: 700 }}
              onClick={() => {
                const maxAmount = token === 'USDT' 
                  ? Math.max(0, currentBalance - 0.50) 
                  : Math.max(0, currentBalance - (chain === 'TRON' ? 0.1 : chain === 'SOLANA' ? 0.0001 : 0.0002));
                setAmount(maxAmount.toString());
                setAmountError('');
              }}
            >
              Disponível: {currentBalance.toFixed(chain === 'BASE' && token === 'ETH' ? 5 : 2)} {token}
            </span>
          </div>
          
          <div className="kast-huge-input-box" style={{ borderColor: amountError ? 'var(--color-red)' : '' }}>
            <div className="kast-huge-input-row">
              <input
                type="number"
                step="any"
                id="amount"
                placeholder="0.00"
                className="kast-huge-input"
                value={amount}
                onChange={handleAmountChange}
              />
              <span style={{ fontSize: '16px', fontWeight: 800, fontFamily: 'var(--font-display)', color: 'white' }}>
                {token}
              </span>
            </div>
          </div>
          {amountError && (
            <span style={{ fontSize: '10px', color: 'var(--color-red)', marginTop: '6px', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 500 }}>
              <AlertTriangle size={10} /> {amountError}
            </span>
          )}
        </div>

        {/* Fee & Network Information */}
        <div 
          style={{ 
            background: 'var(--bg-dark-card)', 
            borderRadius: '24px', 
            padding: '16px', 
            fontSize: '11px', 
            color: 'var(--color-text-gray)', 
            marginBottom: '20px',
            border: '1px solid var(--border-fine)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>Destinatário Recebe:</span>
            <span style={{ color: 'white', fontWeight: 700 }}>
              {recipientAmount.toFixed(chain === 'BASE' && token === 'ETH' ? 5 : 2)} {token}
            </span>
          </div>

          {token === 'USDT' && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700 }}>Taxa do Aplicativo:</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 800, color: '#f0b83f' }}>
                0.50 USDT (Fixa ✨)
              </span>
            </div>
          )}

          <div style={{ height: '1px', background: 'var(--border-fine)', margin: '2px 0' }} />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px' }}>
            <span style={{ color: 'white', fontWeight: 'bold' }}>Total a Debitar:</span>
            <span style={{ fontWeight: 900, color: 'var(--color-mint)' }}>
              {totalDebited.toFixed(chain === 'BASE' && token === 'ETH' ? 5 : 2)} {token}
            </span>
          </div>

          <div style={{ height: '1px', background: 'var(--border-fine)', margin: '2px 0' }} />

          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Taxa de Gás Estimada:</span>
            <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'white' }}>{getFeeEstimate()}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Tempo de Liquidação:</span>
            <span style={{ color: 'var(--color-mint)', fontWeight: 700 }}>{getLiquidationTime()}</span>
          </div>
        </div>

        {/* Submit Action */}
        <button
          type="submit"
          className="kast-btn-primary"
          style={{ width: '100%', padding: '16px', cursor: 'pointer' }}
          disabled={!!recipientError || !!amountError || !recipient || !amount}
        >
          <span>Assinar Transação com Privy</span>
          <ChevronRight size={16} />
        </button>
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
