import React, { useState, useEffect, useRef } from 'react';
import { X, Send, AlertTriangle, ShieldCheck, CheckCircle, Info, ChevronRight, ArrowLeft } from 'lucide-react';
import confetti from 'canvas-confetti';
import { isValidTronAddress, isValidSolanaAddress, isValidBaseAddress } from '../utils/tronSim';
import type { MockWallet } from '../utils/tronSim';
import { TronIcon, SolanaIcon, BaseIcon, EthereumIcon } from './NetworkIcons';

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
  // Lifted state for inline mode – prevents reset on tab switch
  initialChain?: 'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM';
  initialToken?: 'USDT' | 'TRX' | 'SOL' | 'ETH';
  onChainChange?: (chain: 'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM', token: 'USDT' | 'TRX' | 'SOL' | 'ETH') => void;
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
  initialChain,
  initialToken,
  onChainChange,
}) => {
  const [chain, setChain] = useState<'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM'>(initialChain || 'SOLANA');
  const [token, setToken] = useState<'USDT' | 'TRX' | 'SOL' | 'ETH'>(initialToken || 'USDT');
  const [recipient, setRecipient] = useState('');
  const [amount, setAmount] = useState('');
  const [recipientError, setRecipientError] = useState('');
  const [amountError, setAmountError] = useState('');
  const [signingStatus, setSigningStatus] = useState<SigningStatus>('IDLE');
  const [txHashResult, setTxHashResult] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [step, setStep] = useState(1);
  const [showNetworkSelector, setShowNetworkSelector] = useState(false);
  const [payGasWithUsdt, setPayGasWithUsdt] = useState(false);

  // Track if user has manually changed the chain so auto-select doesn't override it
  const hasManuallySelected = useRef(!!initialChain);

  // Auto-select network with the highest USDT balance on mount, only if user hasn't manually selected one
  useEffect(() => {
    if (isOpen && !hasManuallySelected.current) {
      const solBal = userWallet.usdtSolBalance || 0;
      const baseBal = userWallet.usdtBaseBalance || 0;
      const tronBal = userWallet.usdtBalance || 0;
      const ethBal = userWallet.usdtEthBalance || 0;

      let highestChain: 'SOLANA' | 'BASE' | 'TRON' | 'ETHEREUM' = 'SOLANA';
      let highestBal = solBal;

      if (baseBal > highestBal) {
        highestChain = 'BASE';
        highestBal = baseBal;
      }
      if (tronBal > highestBal) {
        highestChain = 'TRON';
        highestBal = tronBal;
      }
      if (ethBal > highestBal) {
        highestChain = 'ETHEREUM';
        highestBal = ethBal;
      }

      setChain(highestChain);
      setToken('USDT');
      hasManuallySelected.current = true; // Mark as done so balance polling never overrides
      onChainChange?.(highestChain, 'USDT');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Responsive font size for numeral crypto inputs
  const amountFontSize = amount.length > 8 ? '36px' : amount.length > 6 ? '48px' : amount.length > 4 ? '58px' : '72px';

  // Helper to dynamically check gas balance vs gas required
  const getGasCheckResult = () => {
    let gasTokenName: 'TRX' | 'SOL' | 'ETH' = 'ETH';
    let gasBalance = 0;
    let gasFeeRequired = 0;
    let isGaslessResult = false;
    
    if (chain === 'TRON') {
      gasTokenName = 'TRX';
      gasBalance = userWallet.trxBalance || 0;
      isGaslessResult = isGaslessEnabled && token === 'USDT';
      gasFeeRequired = isGaslessResult ? 0 : (token === 'USDT' ? 5.2 : 0.1);
    } else if (chain === 'SOLANA') {
      gasTokenName = 'SOL';
      gasBalance = userWallet.solBalance || 0;
      isGaslessResult = isGaslessEnabled && token === 'USDT';
      gasFeeRequired = isGaslessResult ? 0 : 0.00005;
    } else if (chain === 'BASE') {
      gasTokenName = 'ETH';
      gasBalance = userWallet.ethBalance || 0;
      gasFeeRequired = token === 'USDT' ? 0.00015 : 0.00010;
    } else { // ETHEREUM
      gasTokenName = 'ETH';
      gasBalance = userWallet.ethMainnetBalance || 0;
      gasFeeRequired = token === 'USDT' ? 0.0015 : 0.00030;
    }

    const hasEnoughGas = isGaslessResult || (gasBalance >= gasFeeRequired);
    return {
      hasEnoughGas,
      gasTokenName,
      gasBalance,
      gasFeeRequired,
      isGasless: isGaslessResult
    };
  };

  const { hasEnoughGas, gasTokenName, gasBalance, gasFeeRequired, isGasless } = getGasCheckResult();

  const handleChainAndTokenChange = (newChain: 'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM', newToken: 'USDT' | 'TRX' | 'SOL' | 'ETH') => {
    const chainChanged = newChain !== chain;
    setChain(newChain);
    setToken(newToken);
    if (chainChanged) {
      setRecipient('');
      setRecipientError('');
    }

    // Mark as manually selected so auto-select never overrides the user's choice
    hasManuallySelected.current = true;
    // Notify parent (Dashboard) so the selection persists on tab switch
    onChainChange?.(newChain, newToken);
    
    // Validate amount with new chain/token balance
    const currentBal = 
      newChain === 'TRON' ? (newToken === 'USDT' ? userWallet.usdtBalance : userWallet.trxBalance) :
      newChain === 'SOLANA' ? (newToken === 'USDT' ? (userWallet.usdtSolBalance || 0) : userWallet.solBalance) :
      newChain === 'BASE' ? (newToken === 'USDT' ? (userWallet.usdtBaseBalance || 0) : userWallet.ethBalance) :
      (newToken === 'USDT' ? (userWallet.usdtEthBalance || 0) : (userWallet.ethMainnetBalance || 0));

    const num = parseFloat(amount);
    if (amount && !isNaN(num) && num > 0) {
      const requiredAmount = newToken === 'USDT' ? num + 0.50 : num;
      if (requiredAmount > currentBal) {
        setAmountError(newToken === 'USDT'
          ? `Saldo insuficiente. Envio + Taxa requer ${requiredAmount.toFixed(2)} USDT (Saldo: ${currentBal.toFixed(2)} USDT).`
          : `Saldo insuficiente. Você tem ${currentBal} ${newToken}.`
        );
      } else {
        setAmountError('');
      }
    } else {
      setAmountError('');
    }
  };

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

  const getFiatEquivalent = () => {
    const num = parseFloat(amount || '0');
    if (isNaN(num)) return '0.00';
    const price = 
      token === 'USDT' ? 1.0 :
      token === 'SOL' ? 152.4 :
      token === 'TRX' ? 0.124 :
      3120.5; // ETH
    return (num * price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const numAmount = parseFloat(amount || '0');
  const recipientAmount = isNaN(numAmount) || numAmount <= 0 ? 0 : numAmount;
  const appFee = token === 'USDT' ? 0.50 : 0;

  const paymasterFeeUsdt = 
    chain === 'TRON' ? 0.60 :
    chain === 'BASE' ? 0.50 :
    chain === 'ETHEREUM' ? 1.50 :
    0;

  const gasFeeDebited = payGasWithUsdt ? paymasterFeeUsdt : 0;
  const totalDebited = recipientAmount + appFee + gasFeeDebited;

  // Auto-enable Paymaster if native gas is insufficient and active token is USDT
  useEffect(() => {
    if (!hasEnoughGas && token === 'USDT' && !isGasless) {
      setPayGasWithUsdt(true);
    } else {
      setPayGasWithUsdt(false);
    }
  }, [hasEnoughGas, token, isGasless]);

  // Final gas check is satisfied if user has native gas OR paymaster is active and they have enough USDT to cover the total debited amount
  const hasEnoughGasFinal = hasEnoughGas || (payGasWithUsdt && currentBalance >= totalDebited);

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

    // Balance check — when paymaster is active, total = amount + appFee + paymasterFee
    const appFeeLocal = token === 'USDT' ? 0.50 : 0;
    const paymasterFeeLocal = payGasWithUsdt ? paymasterFeeUsdt : 0;
    const requiredAmount = numAmount + appFeeLocal + paymasterFeeLocal;
    if (requiredAmount > currentBalance) {
      setAmountError(token === 'USDT'
        ? `Saldo insuficiente. Total necessário: ${requiredAmount.toFixed(2)} USDT (Saldo: ${currentBalance.toFixed(2)} USDT).`
        : 'Saldo insuficiente.'
      );
      return;
    }

    // Gas fuel fee check — SKIP entirely when Paymaster is handling gas via USDT
    if (!payGasWithUsdt) {
      if (chain === 'TRON') {
        const fee = token === 'USDT' ? 5.2 : 0.1;
        const isGaslessLocal = isGaslessEnabled && token === 'USDT';
        if (!isGaslessLocal && token === 'USDT' && userWallet.trxBalance < fee) {
          setAmountError(`Saldo de TRX insuficiente para pagar taxas de gas (${fee} TRX necessários).`);
          return;
        }
      } else if (chain === 'SOLANA') {
        const fee = 0.00005;
        const isGaslessLocal = isGaslessEnabled && token === 'USDT';
        if (!isGaslessLocal && userWallet.solBalance < fee) {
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
    }

    // All checks passed — open Privy WaaS Signature Panel
    setAmountError('');
    setSigningStatus('AWAITING_PRIVY_SIGNATURE');
    logAction('info', `[${chain}] Iniciando transação: Enviar ${amount} ${token} de ${senderAddress} para ${recipient}${payGasWithUsdt ? ` (Paymaster ativo — taxa de gás: ${paymasterFeeUsdt.toFixed(2)} USDT)` : ''}`);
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
    setShowNetworkSelector(false);
    setPayGasWithUsdt(false);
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
        @keyframes fade-in {
          from { opacity: 0; transform: scale(0.96) translateY(10px); }
          to { opacity: 1; transform: scale(1) translateY(0); }
        }
      `}</style>

      {/* 3-STEP ANIMATED FLOW FORM */}
      <form onSubmit={handleSubmit} className="kast-campaign-container" style={{ display: 'flex', flexDirection: 'column', gap: '20px', width: '100%', position: 'relative' }}>
        
        {step === 1 && !showNetworkSelector && (
          <div className="mobile-step-transition" style={{ display: 'flex', flexDirection: 'column', gap: '20px', width: '100%' }}>
            <div>
              {/* Premium Title */}
              <div style={{ textAlign: 'center', marginBottom: '10px' }}>
                <h3 style={{ fontSize: '20px', fontWeight: 900, color: 'white', fontFamily: 'var(--font-display)', margin: '0 0 4px 0' }}>Qual o valor do envio?</h3>
                <span style={{ fontSize: '11.5px', color: 'var(--color-text-muted)' }}>
                  Enviando de sua carteira digital segura
                </span>
              </div>

              {/* CURRENCY SEGMENTED SELECTOR */}
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: '16px', marginBottom: '-25px' }}>
                <div style={{ 
                  display: 'inline-flex', 
                  background: 'rgba(255, 255, 255, 0.02)', 
                  border: '1px solid rgba(255, 255, 255, 0.06)', 
                  borderRadius: '20px', 
                  padding: '4px',
                  alignItems: 'center',
                  backdropFilter: 'blur(10px)'
                }}>
                  <button
                    type="button"
                    onClick={() => handleChainAndTokenChange(chain, 'USDT')}
                    style={{
                      background: token === 'USDT' ? 'var(--color-mint)' : 'transparent',
                      border: 'none',
                      borderRadius: '16px',
                      padding: '8px 20px',
                      color: token === 'USDT' ? '#06060c' : '#888',
                      fontWeight: 800,
                      fontSize: '12px',
                      cursor: 'pointer',
                      transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)'
                    }}
                  >
                    USDT
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const native = chain === 'SOLANA' ? 'SOL' : chain === 'TRON' ? 'TRX' : 'ETH';
                      handleChainAndTokenChange(chain, native);
                    }}
                    style={{
                      background: token !== 'USDT' ? 'var(--color-mint)' : 'transparent',
                      border: 'none',
                      borderRadius: '16px',
                      padding: '8px 20px',
                      color: token !== 'USDT' ? '#06060c' : '#888',
                      fontWeight: 800,
                      fontSize: '12px',
                      cursor: 'pointer',
                      transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)'
                    }}
                  >
                    {chain === 'SOLANA' ? 'SOL' : chain === 'TRON' ? 'TRX' : 'ETH'} (Nativo)
                  </button>
                </div>
              </div>

              {/* INPUT DE QUANTIA ULTRA GIGANTE */}
              <div style={{ textAlign: 'center', margin: '50px 0 35px 0' }}>
                <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '10px' }}>
                  <input
                    type="number"
                    step="any"
                    placeholder="0.00"
                    value={amount}
                    onChange={handleAmountChange}
                    className="kast-amount-input"
                    style={{
                      '--amount-font-size': amountFontSize,
                      background: 'transparent',
                      border: 'none',
                      outline: 'none',
                      textAlign: 'center',
                      fontWeight: 900,
                      color: 'white',
                      fontFamily: 'var(--font-display)',
                      width: '100%',
                      maxWidth: '300px',
                      caretColor: 'var(--color-mint)',
                      padding: 0,
                      transition: 'font-size 0.15s ease'
                    } as React.CSSProperties}
                  />
                  <span style={{ fontSize: '28px', fontWeight: 900, color: 'var(--color-mint)', flexShrink: 0 }}>{token}</span>
                </div>

                {token !== 'USDT' && (
                  <div style={{ fontSize: '15px', color: 'var(--color-text-gray)', marginTop: '8px', fontWeight: 600 }}>
                    ≈ $ {getFiatEquivalent()} USD
                  </div>
                )}

                <div style={{ marginTop: '14px' }}>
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

                {amountError ? (
                  <span style={{ fontSize: '11.5px', color: 'var(--color-red)', marginTop: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', fontWeight: 600 }}>
                    <AlertTriangle size={14} /> {amountError}
                  </span>
                ) : (
                  !hasEnoughGas && (
                    <span style={{ fontSize: '11.5px', color: '#ffb938', marginTop: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', fontWeight: 600 }}>
                      <AlertTriangle size={14} /> {token === 'USDT' ? `Gás insuficiente. Taxas de rede serão pagas em USDT via Paymaster ⚡` : `Gás insuficiente. Você precisa de ${gasTokenName} para pagar taxas na rede ${chain}.`}
                    </span>
                  )
                )}
              </div>

              {/* BEAUTIFUL TRIGGER CARD FOR NETWORK AND COIN SELECTION */}
              <div 
                onClick={() => setShowNetworkSelector(true)}
                style={{
                  background: 'rgba(255, 255, 255, 0.02)',
                  border: '1px solid rgba(255, 255, 255, 0.06)',
                  borderRadius: '24px',
                  padding: '16px 20px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                  marginTop: '24px'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                  <div style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '50%',
                    background: 'rgba(255, 255, 255, 0.04)',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    {chain === 'SOLANA' ? <SolanaIcon size={18} /> : chain === 'TRON' ? <TronIcon size={18} /> : chain === 'BASE' ? <BaseIcon size={18} /> : <EthereumIcon size={18} />}
                  </div>
                  <div style={{ textAlign: 'left' }}>
                    <span style={{ fontSize: '9px', color: 'var(--color-text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: '2px' }}>Rede de Envio</span>
                    <span style={{ fontSize: '14px', fontWeight: 800, color: 'white' }}>{chain === 'BASE' ? 'Base L2' : chain === 'ETHEREUM' ? 'Ethereum L1' : chain}</span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ textAlign: 'right' }}>
                    <span style={{ fontSize: '9px', color: 'var(--color-text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: '2px' }}>Ativo & Saldo</span>
                    <span style={{ fontSize: '13px', fontWeight: 'bold', color: 'var(--color-mint)', fontFamily: 'var(--font-mono)' }}>
                      {currentBalance.toFixed(chain === 'BASE' && token === 'ETH' ? 4 : 2)} <span style={{ fontSize: '11px', color: 'white', fontFamily: 'var(--font-sans)', fontWeight: 800 }}>{token}</span>
                    </span>
                  </div>
                  <ChevronRight size={16} style={{ color: 'rgba(255,255,255,0.4)', transform: 'rotate(90deg)' }} />
                </div>
              </div>
            </div>
            {/* CONTINUAR BOTÃO */}
            <button
              type="button"
              className="kast-btn-primary"
              style={{ width: '100%', padding: '18px', cursor: 'pointer', fontSize: '15px', fontWeight: 'bold', marginTop: 'auto' }}
              disabled={!amount || parseFloat(amount) <= 0 || !!amountError}
              onClick={() => setStep(2)}
            >
              <span>Inserir Destinatário</span>
              <ChevronRight size={18} />
            </button>
          </div>
        )}

        {/* PREMIUM NATIVE SELECTOR OVERLAY MODAL */}
        {showNetworkSelector && (
          <div className="mobile-step-transition" style={{
            width: '100%',
            background: 'rgba(7, 7, 10, 0.97)',
            borderRadius: '28px',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '20px',
            animation: 'fade-in 0.25s cubic-bezier(0.16, 1, 0.3, 1)'
          }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                <h4 style={{ fontSize: '18px', fontWeight: 900, color: 'white', fontFamily: 'var(--font-display)', margin: 0 }}>Selecione a Origem</h4>
                <button 
                  type="button" 
                  onClick={() => setShowNetworkSelector(false)}
                  style={{ background: 'rgba(255,255,255,0.06)', border: 'none', color: 'white', borderRadius: '50%', width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                >
                  <X size={16} />
                </button>
              </div>

              <p style={{ fontSize: '11.5px', color: 'var(--color-text-muted)', marginBottom: '20px', lineHeight: '1.4' }}>
                Selecione a rede blockchain de origem para pagar pelo envio. O USDT sempre será selecionado por padrão.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '20px' }}>
                {[
                  { 
                    id: 'SOLANA' as const, 
                    name: 'Solana', 
                    icon: <SolanaIcon size={20} />, 
                    color: 'rgba(0, 229, 163, 0.06)', 
                    borderColor: 'rgba(0, 229, 163, 0.25)',
                    feeInfo: 'Grátis (Gasless) ✨',
                    speedInfo: '~2s',
                    recommendation: 'Recomendado',
                    usdtBalance: userWallet.usdtSolBalance || 0
                  },
                  { 
                    id: 'TRON' as const, 
                    name: 'TRON Network', 
                    icon: <TronIcon size={20} />, 
                    color: 'rgba(235, 0, 40, 0.06)', 
                    borderColor: 'rgba(235, 0, 40, 0.25)',
                    feeInfo: 'Taxa: ~$1.00',
                    speedInfo: '~3s',
                    recommendation: 'Mais Usada',
                    usdtBalance: userWallet.usdtBalance || 0
                  },
                  { 
                    id: 'BASE' as const, 
                    name: 'Base Network', 
                    icon: <BaseIcon size={20} />, 
                    color: 'rgba(0, 82, 255, 0.06)', 
                    borderColor: 'rgba(0, 82, 255, 0.25)',
                    feeInfo: 'Taxa: ~$0.01',
                    speedInfo: '~2s',
                    recommendation: 'Ultra Barato L2',
                    usdtBalance: userWallet.usdtBaseBalance || 0
                  },
                  { 
                    id: 'ETHEREUM' as const, 
                    name: 'Ethereum L1', 
                    icon: <EthereumIcon size={20} />, 
                    color: 'rgba(98, 126, 234, 0.06)', 
                    borderColor: 'rgba(98, 126, 234, 0.25)',
                    feeInfo: 'Taxa: ~$1.50',
                    speedInfo: '~12s',
                    recommendation: 'Caro L1',
                    usdtBalance: userWallet.usdtEthBalance || 0
                  }
                ].map((item) => {
                  const isSelectedChain = chain === item.id;
                  
                  return (
                    <div
                      key={item.id}
                      onClick={() => {
                        handleChainAndTokenChange(item.id, 'USDT');
                        setShowNetworkSelector(false);
                      }}
                      style={{
                        borderRadius: '16px',
                        background: isSelectedChain ? item.color : 'rgba(255, 255, 255, 0.02)',
                        border: isSelectedChain ? `2px solid var(--color-mint)` : '1px solid rgba(255, 255, 255, 0.06)',
                        padding: '12px 16px',
                        cursor: 'pointer',
                        transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px',
                        textAlign: 'left',
                        boxShadow: isSelectedChain ? '0 4px 16px var(--color-mint-glow)' : 'none'
                      }}
                    >
                      {/* Left Block: Icon + Name + Recommendation + Balance */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, minWidth: 0 }}>
                        <div style={{
                          width: '40px',
                          height: '40px',
                          borderRadius: '50%',
                          background: isSelectedChain ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.03)',
                          border: isSelectedChain ? `1px solid var(--color-mint)` : '1px solid rgba(255, 255, 255, 0.08)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0
                        }}>
                          {item.icon}
                        </div>
                        
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '14px', fontWeight: 800, color: 'white' }}>
                              {item.name}
                            </span>
                            {item.recommendation && (
                              <span style={{ 
                                fontSize: '8px', 
                                color: isSelectedChain ? 'var(--color-mint)' : 'rgba(255,255,255,0.6)', 
                                fontWeight: 900, 
                                textTransform: 'uppercase', 
                                letterSpacing: '0.05em', 
                                background: isSelectedChain ? 'rgba(255, 102, 0, 0.15)' : 'rgba(255,255,255,0.06)', 
                                padding: '2px 6px', 
                                borderRadius: '6px',
                                display: 'inline-block',
                                whiteSpace: 'nowrap'
                              }}>
                                {item.recommendation}
                              </span>
                            )}
                          </div>
                          
                          <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                            <span style={{ fontSize: '9px', color: 'var(--color-text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                              Saldo:
                            </span>
                            <span style={{ fontSize: '13px', fontWeight: 800, color: 'white', fontFamily: 'var(--font-mono)' }}>
                              {item.usdtBalance.toFixed(2)}
                            </span>
                            <span style={{ fontSize: '9px', color: 'var(--color-text-gray)', fontWeight: 800 }}>USDT</span>
                          </div>
                        </div>
                      </div>

                      {/* Right Block: Fees + Speed */}
                      <div style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'flex-end',
                        justifyContent: 'center',
                        gap: '2px',
                        textAlign: 'right',
                        flexShrink: 0
                      }}>
                        <span style={{ fontSize: '11px', color: 'var(--color-text-muted)', fontWeight: 700 }}>
                          {item.feeInfo}
                        </span>
                        <span style={{ fontSize: '11px', color: 'var(--color-mint)', fontWeight: 800 }}>
                          {item.speedInfo}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              className="kast-btn-secondary"
              style={{ width: '100%' }}
              onClick={() => setShowNetworkSelector(false)}
            >
              Voltar
            </button>
          </div>
        )}


        {step === 2 && (
          <div className="mobile-step-transition" style={{ display: 'flex', flexDirection: 'column', gap: '20px', width: '100%' }}>
            <div>
              {/* iOS-STYLE BACK HEADER */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '50%',
                    background: 'rgba(255, 255, 255, 0.04)',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    color: 'white',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)'}
                  onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)'}
                >
                  <ArrowLeft size={18} />
                </button>
                <h3 style={{ fontSize: '18px', fontWeight: 900, color: 'white', fontFamily: 'var(--font-display)', margin: 0 }}>
                  Quem vai receber?
                </h3>
                <div style={{ width: '40px' }} /> {/* Visual spacer */}
              </div>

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
                      background: 'rgba(230, 255, 45, 0.1)',
                      border: '1px solid rgba(230, 255, 45, 0.3)',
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
                  <>
                    <span style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '10px', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                      <Info size={13} /> Certifique-se de usar um endereço compatível com a rede {chain}.
                    </span>

                    {/* REDUNDANCIA VISUAL PARA AÇÕES IRREVERSÍVEIS */}
                    <div style={{
                      background: 'rgba(255, 51, 68, 0.04)',
                      border: '1px solid rgba(255, 51, 68, 0.18)',
                      borderRadius: '16px',
                      padding: '12px 16px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      marginTop: '16px',
                      textAlign: 'left'
                    }}>
                      <AlertTriangle size={16} style={{ color: 'var(--color-red)', flexShrink: 0 }} />
                      <span style={{ fontSize: '11.5px', color: 'rgba(255, 255, 255, 0.85)', fontWeight: 600 }}>
                        Atenção: Envio irretratável. Certifique-se de que o destinatário pertence à rede **{chain}**.
                      </span>
                    </div>
                  </>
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
                    background: recipient && !recipientError ? 'rgba(230, 255, 45, 0.08)' : 'rgba(255, 255, 255, 0.01)',
                    border: recipient && !recipientError ? '1px solid rgba(230, 255, 45, 0.3)' : '1px solid rgba(255, 255, 255, 0.03)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: recipient && !recipientError ? 'var(--color-mint)' : 'rgba(255,255,255,0.2)',
                    transition: 'all 0.3s ease',
                    boxShadow: recipient && !recipientError ? '0 4px 15px var(--color-mint-glow)' : 'none'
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
              style={{ width: '100%', padding: '18px', cursor: 'pointer', fontSize: '15px', fontWeight: 'bold', marginTop: 'auto' }}
              disabled={!recipient || !!recipientError}
              onClick={() => setStep(3)}
            >
              <span>Revisar Envio</span>
              <ChevronRight size={18} />
            </button>
          </div>
        )}

        {step === 3 && (
          <div className="mobile-step-transition" style={{ display: 'flex', flexDirection: 'column', gap: '20px', width: '100%' }}>

            {/* iOS-STYLE BACK HEADER — fixed, never scrolls */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', flexShrink: 0 }}>
              <button
                type="button"
                onClick={() => setStep(2)}
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '50%',
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  color: 'white',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                  flexShrink: 0,
                }}
                onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)'}
                onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)'}
              >
                <ArrowLeft size={18} />
              </button>
              <h3 style={{ fontSize: '18px', fontWeight: 900, color: 'white', fontFamily: 'var(--font-display)', margin: 0 }}>
                Revisar Envio
              </h3>
              <div style={{ width: '40px' }} />
            </div>

            {/* SCROLLABLE CONTENT ZONE */}
            <div style={{ flex: 1, overflowY: 'auto', scrollbarWidth: 'none', minHeight: 0 }}>
              <style>{`.step3-scroll::-webkit-scrollbar { display: none; }`}</style>

              {/* SECURE SHIELD LOCK */}
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '10px' }}>
                <div style={{
                  background: 'rgba(0, 229, 163, 0.05)',
                  border: '1px solid rgba(0, 229, 163, 0.15)',
                  borderRadius: '50%',
                  width: '56px',
                  height: '56px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--color-mint)',
                  boxShadow: '0 0 20px rgba(0, 229, 163, 0.1)'
                }}>
                  <ShieldCheck size={28} />
                </div>
              </div>

              {/* GORGEOUS DIGITAL RECEIPT */}
              <div
                style={{
                  background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.03) 0%, rgba(255, 255, 255, 0.01) 100%)',
                  borderRadius: '24px',
                  padding: '20px 22px',
                  border: '1px solid rgba(255, 255, 255, 0.06)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '13px',
                  position: 'relative',
                  boxShadow: '0 12px 30px rgba(0,0,0,0.4)',
                  overflow: 'hidden',
                  marginBottom: '12px'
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

                <div style={{ borderBottom: '1px dashed rgba(255, 255, 255, 0.08)', paddingBottom: '12px', textAlign: 'center' }}>
                  <span style={{ fontSize: '10px', color: 'var(--color-text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: '4px' }}>Valor a Ser Enviado</span>
                  <span style={{ fontSize: '32px', fontWeight: 800, color: 'white', fontFamily: 'var(--font-display)' }}>
                    {recipientAmount.toFixed(chain === 'BASE' && token === 'ETH' ? 4 : 2)} <span style={{ color: 'var(--color-mint)' }}>{token}</span>
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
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
                    <span style={{ fontFamily: 'var(--font-mono)', color: payGasWithUsdt ? 'var(--color-mint)' : 'white', fontWeight: 700 }}>
                      {payGasWithUsdt ? 'Grátis (Via Paymaster) ⚡' : getFeeEstimate()}
                    </span>
                  </div>

                  {payGasWithUsdt && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px' }}>
                      <span style={{ color: 'var(--color-text-muted)', fontWeight: 800 }}>Taxa de Gás em USDT:</span>
                      <span style={{ color: '#f0b83f', fontWeight: 900 }}>{paymasterFeeUsdt.toFixed(2)} USDT</span>
                    </div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px' }}>
                    <span style={{ color: 'var(--color-text-muted)' }}>Tempo de Liquidação:</span>
                    <span style={{ color: 'var(--color-mint)', fontWeight: 800 }}>{getLiquidationTime()}</span>
                  </div>

                  <div style={{ borderTop: '1px dashed rgba(255, 255, 255, 0.08)', paddingTop: '12px', marginTop: '4px', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <span style={{ color: 'white', fontWeight: 'bold', fontSize: '14px' }}>Total a Debitar:</span>
                    <span style={{ fontSize: '22px', fontWeight: 900, color: 'var(--color-mint)', fontFamily: 'var(--font-display)' }}>
                      {totalDebited.toFixed(chain === 'BASE' && token === 'ETH' ? 4 : 2)} {token}
                    </span>
                  </div>
                </div>
              </div>

              {/* GAS WARNING (insufficient without paymaster) */}
              {!hasEnoughGasFinal && (
                <div style={{
                  background: 'rgba(255, 51, 68, 0.08)',
                  border: '1px solid rgba(255, 51, 68, 0.25)',
                  borderRadius: '16px',
                  padding: '14px',
                  textAlign: 'left',
                  marginBottom: '8px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-red)' }}>
                    <AlertTriangle size={16} />
                    <span style={{ fontWeight: 800, fontSize: '13px', fontFamily: 'var(--font-display)' }}>Taxa de Gás Insuficiente</span>
                  </div>
                  <p style={{ fontSize: '11px', color: 'rgba(255, 255, 255, 0.75)', lineHeight: '1.4', margin: 0, fontWeight: 500 }}>
                    Sua carteira possui apenas <strong>{gasBalance} {gasTokenName}</strong>. São necessários pelo menos <strong>{gasFeeRequired} {gasTokenName}</strong> de saldo nativo na rede {chain}.
                  </p>
                </div>
              )}
            </div>
            {/* END SCROLLABLE ZONE */}

            {/* PINNED FOOTER — always visible above nav bar */}
            <div style={{ flexShrink: 0, paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>

              {/* PRIMARY CTA — prominent and always reachable */}
              <button
                type="submit"
                className="kast-btn-primary"
                style={{
                  width: '100%',
                  padding: '18px',
                  cursor: hasEnoughGasFinal ? 'pointer' : 'not-allowed',
                  fontSize: '15px',
                  fontWeight: 'bold',
                  boxShadow: hasEnoughGasFinal ? '0 8px 25px var(--color-mint-glow)' : 'none',
                  background: hasEnoughGasFinal ? 'var(--color-mint)' : 'rgba(255, 255, 255, 0.05)',
                  color: hasEnoughGasFinal ? '#06060c' : 'rgba(255, 255, 255, 0.3)',
                  border: hasEnoughGasFinal ? 'none' : '1px solid rgba(255, 255, 255, 0.08)'
                }}
                disabled={!hasEnoughGasFinal}
              >
                <span>{hasEnoughGasFinal ? 'Assinar com Privy e Enviar' : `Gás Insuficiente (${gasTokenName})`}</span>
                <ChevronRight size={18} />
              </button>

              {/* PAYMASTER TOGGLE — secondary option, below button */}
              {token === 'USDT' && !isGasless && (
                <div
                  onClick={() => setPayGasWithUsdt(!payGasWithUsdt)}
                  style={{
                    background: payGasWithUsdt ? 'rgba(230, 255, 45, 0.07)' : 'rgba(255, 255, 255, 0.01)',
                    border: payGasWithUsdt ? '1.5px solid rgba(230, 255, 45, 0.4)' : '1px solid rgba(255, 255, 255, 0.06)',
                    borderRadius: '16px',
                    padding: '12px 14px',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                    textAlign: 'left',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px'
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontSize: '12.5px', fontWeight: 800, color: 'white' }}>
                        Pagar Gás com USDT ⚡
                      </span>
                      {payGasWithUsdt && (
                        <span style={{ fontSize: '8px', background: 'rgba(230, 255, 45, 0.15)', color: 'var(--color-mint)', padding: '1px 5px', borderRadius: '5px', fontWeight: 800 }}>
                          ATIVO
                        </span>
                      )}
                    </div>
                    <p style={{ fontSize: '10.5px', color: 'var(--color-text-muted)', margin: 0, lineHeight: '1.3' }}>
                      {payGasWithUsdt
                        ? `A taxa de rede de ${paymasterFeeUsdt.toFixed(2)} USDT será debitada do seu saldo.`
                        : `Sem ${gasTokenName}? Pague as taxas de rede em USDT.`}
                    </p>
                  </div>

                  {/* Toggle Switch */}
                  <div style={{
                    width: '38px',
                    height: '22px',
                    borderRadius: '11px',
                    background: payGasWithUsdt ? 'var(--color-mint)' : 'rgba(255, 255, 255, 0.1)',
                    position: 'relative',
                    transition: 'all 0.2s ease',
                    flexShrink: 0
                  }}>
                    <div style={{
                      width: '16px',
                      height: '16px',
                      borderRadius: '50%',
                      background: payGasWithUsdt ? '#06060c' : '#888',
                      position: 'absolute',
                      top: '3px',
                      left: payGasWithUsdt ? '19px' : '3px',
                      transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)'
                    }} />
                  </div>
                </div>
              )}
            </div>
            {/* END PINNED FOOTER */}

          </div>
        )}


      </form>
    </>
  );

  if (inline) {
    return (
      <div className="fade-in" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '20px' }}>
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
