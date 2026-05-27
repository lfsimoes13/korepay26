import React, { useState, useEffect } from 'react';
import { X, RefreshCw, AlertTriangle, ShieldCheck, CheckCircle, ArrowRight, ArrowLeftRight, ChevronRight, Copy, Check } from 'lucide-react';
import confetti from 'canvas-confetti';
import type { MockWallet } from '../utils/tronSim';
import { BaseIcon, SolanaIcon } from './NetworkIcons';
import { createPublicClient, createWalletClient, http, custom, getAddress } from 'viem';
import { base, baseSepolia, mainnet } from 'viem/chains';

import { useWallets } from '@privy-io/react-auth';

interface BridgePanelProps {
  isOpen: boolean;
  onClose: () => void;
  userWallet: MockWallet;
  logAction: (type: 'info' | 'success' | 'error' | 'web3', msg: string) => void;
  inline?: boolean;
  baseRpc: string;
  baseUsdtContract: string;
  ethereumRpc?: string;
  ethereumUsdtContract?: string;
}

type BridgeStatus = 'IDLE' | 'FETCHING_QUOTE' | 'NEEDS_APPROVAL' | 'APPROVING' | 'AWAITING_BRIDGE_SIGNATURE' | 'BROADCASTING' | 'SUCCESS' | 'ERROR';

const erc20Abi = [
  {
    name: 'decimals',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: 'decimals', type: 'uint8' }],
  },
  {
    name: 'allowance',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'spender', type: 'address' }
    ],
    outputs: [{ name: 'remaining', type: 'uint256' }],
  },
  {
    name: 'approve',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'value', type: 'uint256' }
    ],
    outputs: [{ name: 'success', type: 'boolean' }],
  }
] as const;

export const BridgePanel: React.FC<BridgePanelProps> = ({
  isOpen,
  onClose,
  userWallet,
  logAction,
  inline = false,
  baseRpc,
  baseUsdtContract,
  ethereumRpc,
  ethereumUsdtContract
}) => {
  const { wallets } = useWallets();
  const [sourceChain, setSourceChain] = useState<'BASE' | 'ETHEREUM'>('BASE');
  const [fromAmount, setFromAmount] = useState('');
  const [toAmount, setToAmount] = useState('');
  const [status, setStatus] = useState<BridgeStatus>('IDLE');
  const [quoteResponse, setQuoteResponse] = useState<any>(null);
  
  const [amountError, setAmountError] = useState('');
  const [quoteError, setQuoteError] = useState<string | null>(null);
  
  const [txHashResult, setTxHashResult] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [priceLoading, setPriceLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  // Hover states for premium custom buttons
  const [isHoveredAction, setIsHoveredAction] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);

  const isBase = sourceChain === 'BASE';
  const fromChainId = isBase ? '8453' : '1';
  const fromTokenContract = isBase ? baseUsdtContract : (ethereumUsdtContract || '0xdAC17F958D2ee523a2206206994597C13d831ec7');
  const currentRpc = isBase ? baseRpc : (ethereumRpc || 'https://ethereum-rpc.publicnode.com');
  const currentBalance = isBase ? (userWallet.usdtBaseBalance || 0) : (userWallet.usdtEthBalance || 0);
  const currentNativeBalance = isBase ? (userWallet.ethBalance || 0) : (userWallet.ethMainnetBalance || 0);

  useEffect(() => {
    setFromAmount('');
    setToAmount('');
    setAmountError('');
    setQuoteError(null);
    setStatus('IDLE');
  }, [isOpen]);

  // Fetch Li.Fi Quote programmatically
  useEffect(() => {
    if (!isOpen && !inline) return;
    if (!fromAmount || parseFloat(fromAmount) <= 0) {
      setToAmount('');
      setQuoteError(null);
      return;
    }

    let active = true;
    const timer = setTimeout(async () => {
      setPriceLoading(true);
      setStatus('FETCHING_QUOTE');
      setQuoteError(null);

      try {
        const amountVal = parseFloat(fromAmount);
        const amountInDecimals = Math.round(amountVal * 1_000_000); // 6 decimals for EVM USDT

        // Query official Li.Fi Quote API
        const url = `https://li.quest/v1/quote?fromChain=${fromChainId}&toChain=1151111081099710&fromToken=${fromTokenContract}&toToken=Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB&fromAddress=${userWallet.baseAddress}&toAddress=${userWallet.solAddress}&fromAmount=${amountInDecimals}&slippage=0.005`;
        
        const lifiKey = import.meta.env.VITE_LIFI_API_KEY || '';
        const headers: Record<string, string> = {
          'Content-Type': 'application/json'
        };
        if (lifiKey) {
          headers['x-lifi-api-key'] = lifiKey;
        }

        const res = await fetch(url, { headers });
        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.message || `Erro da API do Li.Fi (${res.status})`);
        }

        const quote = await res.json();

        if (!active) return;

        setQuoteResponse(quote);
        const outAmountNum = Number(quote.estimate.toAmount) / 1_000_000; // 6 decimals Solana USDT
        setToAmount(outAmountNum.toFixed(4));
        
        // Check allowance programmatically
        const publicClient = createPublicClient({
          transport: http(currentRpc),
        });
        const owner = getAddress(userWallet.baseAddress);
        const spender = getAddress(quote.transactionRequest.to);
        const usdtAddress = getAddress(fromTokenContract);

        const currentAllowance = await publicClient.readContract({
          address: usdtAddress,
          abi: erc20Abi,
          functionName: 'allowance',
          args: [owner, spender],
        });

        if (Number(currentAllowance) < amountInDecimals) {
          setStatus('NEEDS_APPROVAL');
        } else {
          setStatus('IDLE');
        }
      } catch (e: any) {
        console.error('Li.Fi Quote fetch failed:', e);
        if (active) {
          setQuoteError(e.message || String(e));
          setStatus('IDLE');
        }
      } finally {
        if (active) {
          setPriceLoading(false);
        }
      }
    }, 500);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [fromAmount, isOpen, inline, baseRpc, baseUsdtContract, ethereumRpc, ethereumUsdtContract, sourceChain, userWallet.baseAddress, userWallet.solAddress]);

  if (!isOpen && !inline) return null;

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setFromAmount(val);
    const num = parseFloat(val);
    const available = currentBalance;

    if (!val) {
      setAmountError('Quantia é obrigatória.');
    } else if (isNaN(num) || num <= 0) {
      setAmountError('Digite um valor maior do que zero.');
    } else if (num > available) {
      setAmountError(`Saldo insuficiente. Você tem ${available.toFixed(2)} USDT no ${isBase ? 'Base' : 'Ethereum'}.`);
    } else {
      setAmountError('');
    }
  };

  const handleConfirmAction = async () => {
    if (!quoteResponse) return;
    
    try {
      const embeddedWallet = wallets.find((w) => w.walletClientType === 'privy');
      if (!embeddedWallet) {
        throw new Error('Carteira Privy não conectada.');
      }

      const provider = await embeddedWallet.getEthereumProvider();
      const amountVal = parseFloat(fromAmount);
      const amountInDecimals = Math.round(amountVal * 1_000_000);

      let chainObj = !isBase ? mainnet : (baseRpc.includes('sepolia') ? baseSepolia : base);
      const owner = getAddress(userWallet.baseAddress);
      const spender = getAddress(quoteResponse.transactionRequest.to);
      const usdtAddress = getAddress(fromTokenContract);

      const walletClient = createWalletClient({
        account: owner,
        chain: chainObj,
        transport: custom(provider),
      });

      const publicClient = createPublicClient({
        transport: http(currentRpc),
      });

      // Step 1: Execute ERC-20 Approve if needed
      if (status === 'NEEDS_APPROVAL') {
        setStatus('APPROVING');
        logAction('info', `[Li.Fi] Solicitando aprovação no Privy para permitir que o contrato da ponte movimente seus USDT...`);

        const approveTx = await walletClient.writeContract({
          address: usdtAddress,
          abi: erc20Abi,
          functionName: 'approve',
          args: [spender, BigInt(amountInDecimals)],
        });

        logAction('info', `Transação de aprovação enviada. Aguardando confirmação no bloco de origem...`);
        
        // Wait for tx confirmation
        const receipt = await publicClient.waitForTransactionReceipt({ hash: approveTx });
        if (receipt.status !== 'success') {
          throw new Error('Aprovação do contrato de USDT falhou.');
        }

        logAction('success', `[Li.Fi] Permissão concedida com sucesso! Prosseguindo para a ponte...`);
        setStatus('IDLE'); // Allowed, now ready to bridge
        return;
      }

      // Step 2: Execute Bridge transaction Request returned by Li.Fi API
      setStatus('AWAITING_BRIDGE_SIGNATURE');
      logAction('info', `[Li.Fi] Solicitando assinatura no Privy para efetuar a ponte cross-chain...`);

      const txReq = quoteResponse.transactionRequest;
      const bridgeTx = await walletClient.sendTransaction({
        account: owner,
        to: getAddress(txReq.to),
        data: txReq.data as `0x${string}`,
        value: txReq.value ? BigInt(txReq.value) : undefined,
      });

      setStatus('BROADCASTING');
      logAction('info', `Transação cross-chain transmitida! Aguardando confirmação on-chain da ponte...`);
      
      const receipt = await publicClient.waitForTransactionReceipt({ hash: bridgeTx });
      if (receipt.status !== 'success') {
        throw new Error('A transação da ponte falhou na rede de origem.');
      }

      setTxHashResult(bridgeTx);
      setStatus('SUCCESS');
      logAction('success', `[Li.Fi] Ponte cross-chain processada com sucesso! Seus USDT Solana serão creditados em ~60 segundos. Hash: ${bridgeTx}`);
      
      confetti({
        particleCount: 120,
        spread: 80,
        origin: { y: 0.6 },
        colors: ['#ffffff', '#E6FF2D', 'rgba(230, 255, 45, 0.8)', '#0052FF']
      });
    } catch (err: any) {
      console.error(err);
      let friendlyMsg = err.message || 'Erro inesperado na ponte.';
      if (err.message && (err.message.includes('insufficient funds') || err.message.includes('exceeds the balance'))) {
        friendlyMsg = `Saldo de ETH insuficiente para pagar a taxa de gás da rede ${isBase ? 'Base' : 'Ethereum'}. Por favor, deposite um pouco de ETH nesta rede e tente novamente.`;
      }
      setErrorMessage(friendlyMsg);
      setStatus('ERROR');
      logAction('error', `Falha na ponte Li.Fi: ${friendlyMsg}`);
    }
  };

  const handleReset = () => {
    setStatus('IDLE');
    setFromAmount('');
    setToAmount('');
    setAmountError('');
    setQuoteError(null);
    setTxHashResult('');
    setErrorMessage('');
    setQuoteResponse(null);
    setStep(1);
  };

  const handleModalClose = () => {
    if (status === 'APPROVING' || status === 'AWAITING_BRIDGE_SIGNATURE' || status === 'BROADCASTING') return;
    handleReset();
    onClose();
  };

  const formContent = (
    <>
      {/* SIGNING & BROADCAST OVERLAYS */}
      {(status === 'APPROVING' || status === 'AWAITING_BRIDGE_SIGNATURE' || status === 'BROADCASTING') && (
        <div className="sig-overlay" style={{ background: 'rgba(5,6,5,0.95)' }}>
          <div className="sig-spin" />
          <h4 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '8px', fontFamily: 'var(--font-display)', color: 'white' }}>
            {status === 'APPROVING' ? 'Concedendo Permissão' : status === 'AWAITING_BRIDGE_SIGNATURE' ? 'Assinando Transação' : 'Processando na Blockchain'}
          </h4>
          <p style={{ fontSize: '11px', color: 'var(--color-text-gray)', maxWidth: '260px', lineHeight: '1.4', textAlign: 'center', margin: 0 }}>
            {status === 'APPROVING' 
              ? 'Por favor, assine a aprovação de limite do contrato USDT L2 no Privy para que possamos prosseguir com a ponte.'
              : status === 'AWAITING_BRIDGE_SIGNATURE' 
                ? 'Assine a transferência cross-chain do Li.Fi em sua carteira Privy para mover seus fundos para a Solana.'
                : 'A transação foi transmitida para a rede Base Sepolia/L2. Aguardando confirmação rápida do bloco...'}
          </p>
        </div>
      )}

      {/* BRIDGE SUCCESS OVERLAY */}
      {status === 'SUCCESS' && (
        <div className="sig-overlay" style={{ background: 'rgba(5,6,5,0.98)' }}>
          <div className="sig-success-icon">
            <CheckCircle size={32} />
          </div>
          <h4 style={{ fontSize: '20px', fontWeight: 800, marginBottom: '8px', color: '#ffffff', fontFamily: 'var(--font-display)' }}>Ponte Iniciada!</h4>
          <p style={{ fontSize: '11px', color: 'var(--color-text-gray)', marginBottom: '20px', maxWidth: '300px', lineHeight: '1.4', textAlign: 'center' }}>
            A ponte cross-chain foi autorizada com sucesso! Seus dólares estão a caminho e serão creditados como **USDT Solana** em sua carteira em **aproximadamente 60 segundos**.
          </p>
          
          <div style={{ width: '100%', background: 'rgba(255,255,255,0.01)', borderRadius: '24px', padding: '16px', textAlign: 'left', marginBottom: '24px', border: '1px solid var(--border-fine)', fontSize: '12px' }}>
            <span style={{ color: 'var(--color-text-muted)', display: 'block', fontWeight: 700, fontSize: '9px', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>Transação na L2 (TxHash)</span>
            <span style={{ fontFamily: 'var(--font-mono)', color: 'white', wordBreak: 'break-all', display: 'block', fontSize: '10px' }}>{txHashResult}</span>
          </div>

          <div style={{ display: 'flex', gap: '12px', width: '100%' }}>
            <button className="kast-btn-primary" style={{ width: '100%' }} onClick={handleModalClose}>Concluir</button>
          </div>
        </div>
      )}

      {/* BRIDGE ERROR OVERLAY */}
      {status === 'ERROR' && (
        <div className="sig-overlay" style={{ background: 'rgba(5,6,5,0.98)' }}>
          <div className="sig-success-icon" style={{ background: 'rgba(255, 51, 68, 0.08)', color: 'var(--color-red)', borderColor: 'var(--color-red)', boxShadow: 'none' }}>
            <AlertTriangle size={32} />
          </div>
          <h4 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '8px', color: 'var(--color-red)', fontFamily: 'var(--font-display)' }}>Erro na Ponte</h4>
          <p style={{ fontSize: '11px', color: 'var(--color-text-gray)', marginBottom: '20px', maxWidth: '280px', lineHeight: '1.4', textAlign: 'center' }}>{errorMessage}</p>
          <button className="kast-btn-primary" style={{ width: '100%' }} onClick={handleReset}>Tentar Novamente</button>
        </div>
      )}

      {step === 1 ? (
        <>
          {/* Description card */}
          <div 
            style={{ 
              background: 'rgba(0, 82, 255, 0.04)', 
              border: '1px solid rgba(0, 82, 255, 0.15)', 
              borderRadius: '24px', 
              padding: '16px', 
              marginBottom: '20px', 
              fontSize: '11.5px', 
              color: '#8cb1ff', 
              lineHeight: '1.4',
              display: 'flex',
              gap: '12px',
              alignItems: 'flex-start'
            }}
          >
            <ArrowLeftRight size={24} style={{ color: '#0052FF', flexShrink: 0, marginTop: '2px' }} />
            <span>
              <strong>Transferência de Rede (Ponte Cross-Chain)</strong>:
              Mova seus dólares de forma segura de redes EVM (<strong>Base L2</strong> ou <strong>Ethereum Mainnet</strong>) para a rede <strong>Solana</strong> usando o roteamento otimizado inteligente da <strong>Li.Fi</strong>.
            </span>
          </div>

          <div className="kast-campaign-container">
            {/* GAS ALERT WARNING */}
            {currentNativeBalance <= 0.0001 && (
              <div 
                style={{ 
                  background: 'rgba(255, 102, 0, 0.04)', 
                  border: '1px solid rgba(255, 102, 0, 0.2)', 
                  borderRadius: '24px', 
                  padding: '16px', 
                  marginBottom: '20px', 
                  fontSize: '11.5px', 
                  color: '#ffb380', 
                  lineHeight: '1.5'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 'bold', marginBottom: '8px', color: '#ff8833' }}>
                  <AlertTriangle size={16} />
                  <span>Sem Gás para Transações (Saldo de ETH Zero)</span>
                </div>
                <p style={{ margin: '0 0 12px 0', color: 'rgba(255, 255, 255, 0.7)' }}>
                  Você possui **{currentNativeBalance.toFixed(6)} ETH** na rede **{isBase ? 'Base L2' : 'Ethereum Mainnet'}**. 
                  Para processar a ponte e autorizar seu USDT, a blockchain exige que você pague uma pequena taxa de gás em **ETH**.
                </p>
                <div style={{ background: 'rgba(0,0,0,0.3)', padding: '10px 12px', borderRadius: '16px', border: '1px solid rgba(255, 102, 0, 0.1)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span style={{ fontSize: '9px', color: '#aaa', fontWeight: 600 }}>Endereço para Depósito de ETH:</span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10.5px', color: 'white' }}>
                      {userWallet.baseAddress.substring(0, 8)}...{userWallet.baseAddress.substring(userWallet.baseAddress.length - 8)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(userWallet.baseAddress);
                      logAction('success', 'Endereço EVM copiado para a área de transferência!');
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    style={{
                      background: 'rgba(255,102,0,0.1)',
                      border: '1px solid rgba(255,102,0,0.3)',
                      color: '#ff8833',
                      borderRadius: '10px',
                      padding: '6px 10px',
                      fontSize: '10px',
                      cursor: 'pointer',
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    {copied ? <Check size={10} /> : <Copy size={10} />}
                    {copied ? 'Copiado!' : 'Copiar'}
                  </button>
                </div>
                <p style={{ margin: '8px 0 0 0', fontSize: '10.5px', color: '#ffb380', fontStyle: 'italic' }}>
                  💡 *Dica: Deposite apenas de $2 a $5 dólares em ETH nesta rede para liberar todas as suas pontes de USDT.*
                </p>
              </div>
            )}

            {/* NETWORK SELECTOR (Base vs Ethereum) */}
            <div className="kast-form-group" style={{ marginBottom: '20px' }}>
              <label className="kast-label" style={{ marginBottom: '8px', display: 'block' }}>Rede de Origem</label>
              <div style={{ display: 'flex', gap: '10px' }}>
                {/* Base Button */}
                <button
                  type="button"
                  onClick={() => {
                    setSourceChain('BASE');
                    setFromAmount('');
                    setAmountError('');
                    setQuoteError(null);
                    setQuoteResponse(null);
                    setToAmount('');
                  }}
                  style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    padding: '12px',
                    borderRadius: '16px',
                    background: sourceChain === 'BASE' ? 'rgba(0, 82, 255, 0.15)' : 'rgba(255, 255, 255, 0.02)',
                    border: sourceChain === 'BASE' ? '1px solid rgba(0, 82, 255, 0.4)' : '1px solid rgba(255, 255, 255, 0.05)',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                    color: sourceChain === 'BASE' ? 'white' : '#888'
                  }}
                >
                  <BaseIcon size={16} />
                  <span style={{ fontSize: '12px', fontWeight: 700 }}>Base L2</span>
                </button>

                {/* Ethereum Button */}
                <button
                  type="button"
                  onClick={() => {
                    setSourceChain('ETHEREUM');
                    setFromAmount('');
                    setAmountError('');
                    setQuoteError(null);
                    setQuoteResponse(null);
                    setToAmount('');
                  }}
                  style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    padding: '12px',
                    borderRadius: '16px',
                    background: sourceChain === 'ETHEREUM' ? 'rgba(98, 126, 234, 0.15)' : 'rgba(255, 255, 255, 0.02)',
                    border: sourceChain === 'ETHEREUM' ? '1px solid rgba(98, 126, 234, 0.4)' : '1px solid rgba(255, 255, 255, 0.05)',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                    color: sourceChain === 'ETHEREUM' ? 'white' : '#888'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', color: '#627eea' }}>
                    <svg width="14" height="14" viewBox="0 0 784 1277" fill="currentColor">
                      <path d="M392 0L383 31v836l9 9 392-232z" fill="#627EEA"/>
                      <path d="M392 0L0 643l392 232V0z" fill="#39519F"/>
                      <path d="M392 906l-5 6v354l5 11 392-550z" fill="#627EEA"/>
                      <path d="M392 1277V906L0 727z" fill="#39519F"/>
                      <path d="M392 836l392-232-392-181z" fill="#C0CBF6"/>
                      <path d="M0 604l392 232V423z" fill="#8C9FDB"/>
                    </svg>
                  </div>
                  <span style={{ fontSize: '12px', fontWeight: 700 }}>Ethereum</span>
                </button>
              </div>
            </div>

            {/* ORIGIN BALANCE */}
            <div className="kast-form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                <label className="kast-label" style={{ margin: 0 }}>De (Origem)</label>
                <span 
                  style={{ fontSize: '11px', color: 'var(--color-mint)', cursor: 'pointer', fontWeight: 700 }}
                  onClick={() => {
                    setFromAmount(currentBalance.toString());
                    setAmountError('');
                  }}
                >
                  Saldo {isBase ? 'Base' : 'Ethereum'}: {currentBalance.toFixed(2)} USDT
                </span>
              </div>

              <div className="kast-huge-input-box" style={{ borderColor: amountError ? 'var(--color-red)' : 'rgba(0, 82, 255, 0.15)' }}>
                <div className="kast-huge-input-row" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input
                    type="number"
                    step="any"
                    placeholder="0.00"
                    className="kast-huge-input"
                    value={fromAmount}
                    onChange={handleAmountChange}
                    disabled={status === 'FETCHING_QUOTE'}
                    style={{ flex: 1 }}
                  />
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: isBase ? 'rgba(0, 82, 255, 0.08)' : 'rgba(98, 126, 234, 0.08)', padding: '6px 12px', borderRadius: '14px', border: isBase ? '1px solid rgba(0, 82, 255, 0.15)' : '1px solid rgba(98, 126, 234, 0.15)' }}>
                    {isBase ? (
                      <BaseIcon size={14} />
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', color: '#627eea' }}>
                        <svg width="12" height="12" viewBox="0 0 784 1277" fill="currentColor">
                          <path d="M392 0L383 31v836l9 9 392-232z" fill="#627EEA"/>
                          <path d="M392 0L0 643l392 232V0z" fill="#39519F"/>
                          <path d="M392 906l-5 6v354l5 11 392-550z" fill="#627EEA"/>
                          <path d="M392 1277V906L0 727z" fill="#39519F"/>
                          <path d="M392 836l392-232-392-181z" fill="#C0CBF6"/>
                          <path d="M0 604l392 232V423z" fill="#8C9FDB"/>
                        </svg>
                      </div>
                    )}
                    <span style={{ color: 'white', fontWeight: 700, fontSize: '11px' }}>USDT {isBase ? 'Base' : 'Ethereum'}</span>
                  </div>
                </div>
              </div>
              {fromAmount && !isNaN(parseFloat(fromAmount)) && (
                <div style={{ textAlign: 'left', marginTop: '6px', paddingLeft: '4px', fontSize: '12px', color: 'var(--color-text-gray)' }}>
                  Equivalente: <span style={{ color: 'white', fontWeight: 600 }}>${parseFloat(fromAmount).toFixed(2)} USD</span>
                </div>
              )}
            </div>

            {/* BRIDGING PATH ARROW */}
            <div style={{ margin: '-14px 0 -14px 0', zIndex: 10, position: 'relative', display: 'flex', justifyContent: 'center' }}>
              <div style={{
                background: '#090a09',
                border: '1px solid var(--border-glass)',
                color: 'var(--color-mint)',
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 4px 12px rgba(0,0,0,0.5)'
              }}>
                <ArrowRight size={16} />
              </div>
            </div>

            {/* DESTINATION BALANCE (USDT SOLANA) */}
            <div className="kast-form-group" style={{ marginTop: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                <label className="kast-label" style={{ margin: 0 }}>Para (Destino)</label>
                <span style={{ fontSize: '11px', color: 'var(--color-text-gray)' }}>
                  Saldo Solana: {(userWallet.usdtSolBalance || 0).toFixed(2)} USDT
                </span>
              </div>

              <div className="kast-huge-input-box" style={{ borderColor: 'rgba(230, 255, 45, 0.15)' }}>
                <div className="kast-huge-input-row" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input
                    type="text"
                    placeholder="0.00"
                    className="kast-huge-input"
                    style={{ flex: 1, color: priceLoading || status === 'FETCHING_QUOTE' ? 'var(--color-text-muted)' : 'var(--color-mint)' }}
                    value={status === 'FETCHING_QUOTE' ? 'Buscando Rota...' : toAmount}
                    readOnly
                  />
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'rgba(230, 255, 45, 0.08)', padding: '6px 12px', borderRadius: '14px', border: '1px solid rgba(230, 255, 45, 0.15)' }}>
                    <SolanaIcon size={14} />
                    <span style={{ color: 'white', fontWeight: 700, fontSize: '11px' }}>USDT Solana</span>
                  </div>
                </div>
              </div>
              {toAmount && !isNaN(parseFloat(toAmount)) && (
                <div style={{ textAlign: 'left', marginTop: '6px', paddingLeft: '4px', fontSize: '12px', color: 'var(--color-text-gray)' }}>
                  Equivalente: <span style={{ color: 'white', fontWeight: 600 }}>${parseFloat(toAmount).toFixed(2)} USD</span>
                </div>
              )}
              {amountError && (
                <span style={{ fontSize: '11px', color: 'var(--color-red)', marginTop: '8px', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 500 }}>
                  <AlertTriangle size={10} /> {amountError}
                </span>
              )}
            </div>

            {quoteError && (
              <div 
                style={{ 
                  background: 'rgba(255, 51, 68, 0.05)', 
                  border: '1px solid rgba(255, 51, 68, 0.25)', 
                  borderRadius: '20px', 
                  padding: '14px 16px', 
                  marginBottom: '16px', 
                  fontSize: '11.5px', 
                  color: '#ff8894', 
                  lineHeight: '1.4',
                  textAlign: 'left'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 'bold', marginBottom: '4px', color: '#ff4d5a' }}>
                  <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                  <span>Falha ao consultar Bridge Li.Fi</span>
                </div>
                <div>
                  {quoteError}
                </div>
              </div>
            )}

            {/* Proceed to step 2 review */}
            <button
              type="button"
              onClick={() => setStep(2)}
              className="kast-btn-primary"
              style={{
                width: '100%',
                padding: '18px',
                cursor: 'pointer',
                background: 'var(--color-primary)',
                color: 'black',
                fontSize: '15px',
                fontWeight: 'bold',
                boxShadow: '0 8px 24px var(--color-mint-glow)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                height: '52px',
                borderRadius: '14px'
              }}
              disabled={
                !!amountError || 
                !fromAmount || 
                parseFloat(fromAmount) <= 0 || 
                status === 'FETCHING_QUOTE' ||
                priceLoading ||
                !!quoteError
              }
            >
              {priceLoading || status === 'FETCHING_QUOTE' ? (
                <>
                  <RefreshCw size={16} className="spin-animation" />
                  <span>Cotando Rota Li.Fi...</span>
                </>
              ) : (
                <>
                  <span>Revisar Operação de Ponte</span>
                  <ChevronRight size={16} />
                </>
              )}
            </button>
          </div>
        </>
      ) : (
        /* STEP 2: REVIEW OPERATION */
        <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px', animationDuration: '0.3s' }}>
          {/* BACK BUTTON */}
          <button
            type="button"
            onClick={() => setStep(1)}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--color-text-gray)',
              fontSize: '13px',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: 0,
              width: 'fit-content'
            }}
          >
            <span>← Voltar para Ajustes</span>
          </button>

          {/* Shield check header */}
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '4px' }}>
            <div style={{
              background: 'rgba(230, 255, 45, 0.05)',
              border: '1px solid rgba(230, 255, 45, 0.15)',
              borderRadius: '50%',
              width: '56px',
              height: '56px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--color-mint)',
              boxShadow: '0 0 20px rgba(230, 255, 45, 0.15)'
            }}>
              <ShieldCheck size={28} />
            </div>
          </div>

          <h3 style={{ fontSize: '18px', fontWeight: 900, color: 'white', fontFamily: 'var(--font-display)', margin: 0, textAlign: 'center' }}>Revisar Operação de Ponte</h3>

          {/* RECEIPT PREVIEW */}
          <div 
            style={{ 
              background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.03) 0%, rgba(255, 255, 255, 0.01) 100%)', 
              borderRadius: '24px', 
              padding: '20px 24px', 
              border: '1px solid rgba(255, 255, 255, 0.06)',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              boxShadow: '0 12px 30px rgba(0,0,0,0.4)',
              textAlign: 'left'
            }}
          >
            <div style={{ borderBottom: '1px dashed rgba(255, 255, 255, 0.08)', paddingBottom: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <span style={{ fontSize: '9px', color: 'var(--color-text-muted)', display: 'block', fontWeight: 800 }}>ORIGEM (DE)</span>
                <span style={{ fontSize: '18px', fontWeight: 800, color: 'white', fontFamily: 'var(--font-mono)' }}>
                  {parseFloat(fromAmount).toFixed(2)} <span style={{ color: 'var(--color-mint)', fontSize: '14px' }}>USDT</span>
                </span>
                <span style={{ fontSize: '10px', color: 'var(--color-text-gray)', display: 'block', marginTop: '2px' }}>
                  {isBase ? 'Base L2 Network' : 'Ethereum L1 Network'}
                </span>
              </div>
              <ArrowRight size={18} style={{ color: 'var(--color-text-muted)' }} />
              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '9px', color: 'var(--color-text-muted)', display: 'block', fontWeight: 800 }}>DESTINO (PARA)</span>
                <span style={{ fontSize: '18px', fontWeight: 800, color: 'white', fontFamily: 'var(--font-mono)' }}>
                  {parseFloat(toAmount).toFixed(2)} <span style={{ color: 'var(--color-mint)', fontSize: '14px' }}>USDT</span>
                </span>
                <span style={{ fontSize: '10px', color: 'var(--color-text-gray)', display: 'block', marginTop: '2px' }}>
                  Solana Network
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12.5px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--color-text-muted)' }}>Provedor Bridge:</span>
                <span style={{ color: 'white', fontWeight: 700, textTransform: 'capitalize' }}>
                  {quoteResponse?.tool || 'Li.Fi Smart Route'}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--color-text-muted)' }}>Taxa de Câmbio:</span>
                <span style={{ color: 'white', fontFamily: 'var(--font-mono)' }}>
                  1 USDT {isBase ? 'Base' : 'Ethereum'} ≈ {quoteResponse ? (Number(quoteResponse.estimate.toAmount) / Number(quoteResponse.action.fromAmount)).toFixed(5) : '1.00'} USDT Solana
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--color-text-muted)' }}>Taxa de Gás Blockchain:</span>
                <span style={{ color: 'var(--color-mint)', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                  ${quoteResponse?.estimate.gasCosts?.[0]?.amountUsd ? parseFloat(quoteResponse.estimate.gasCosts[0].amountUsd).toFixed(2) : '0.05'} {isBase ? 'L2 Gas' : 'L1 Gas'}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--color-text-muted)' }}>Tempo de Roteamento:</span>
                <span style={{ color: 'white', fontWeight: 700 }}>
                  ~60 segundos (Fast-path 🚀)
                </span>
              </div>
            </div>

            {/* CAUTION BOX */}
            <div style={{
              background: 'rgba(255, 51, 68, 0.04)',
              border: '1px solid rgba(255, 51, 68, 0.18)',
              borderRadius: '16px',
              padding: '12px 16px',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              marginTop: '6px'
            }}>
              <AlertTriangle size={16} style={{ color: 'var(--color-red)', flexShrink: 0 }} />
              <span style={{ fontSize: '11.5px', color: 'rgba(255, 255, 255, 0.85)', fontWeight: 600 }}>
                Atenção: A transação cross-chain exige validação de pontes. Uma vez iniciada, a operação é irretratável.
              </span>
            </div>
          </div>

          {/* Action Trigger Button */}
          <button
            type="button"
            onClick={handleConfirmAction}
            onMouseEnter={() => setIsHoveredAction(true)}
            onMouseLeave={() => setIsHoveredAction(false)}
            className="kast-btn-primary"
            style={{ 
              width: '100%', 
              padding: '18px', 
              cursor: 'pointer',
              background: isHoveredAction ? 'var(--color-primary-hover)' : 'var(--color-primary)',
              color: 'black',
              boxShadow: '0 8px 24px rgba(230, 255, 45, 0.15)',
              fontSize: '15px',
              fontWeight: 'bold',
              height: '52px',
              borderRadius: '14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px'
            }}
          >
            {status === 'NEEDS_APPROVAL' ? (
              <>
                <ShieldCheck size={16} />
                <span>Aprovar USDT e Iniciar</span>
              </>
            ) : (
              <>
                <RefreshCw size={16} />
                <span>Confirmar e Iniciar Ponte</span>
              </>
            )}
          </button>
        </div>
      )}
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
            <ArrowLeftRight size={18} style={{ color: 'var(--color-mint)' }} />
            <span>Ponte Cross-Chain (Li.Fi)</span>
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
