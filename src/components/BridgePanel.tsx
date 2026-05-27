import React, { useState, useEffect } from 'react';
import { X, RefreshCw, AlertTriangle, ShieldCheck, CheckCircle, ArrowRight, ArrowLeftRight, ChevronRight } from 'lucide-react';
import confetti from 'canvas-confetti';
import type { MockWallet } from '../utils/tronSim';
import { BaseIcon, SolanaIcon } from './NetworkIcons';
import { createPublicClient, createWalletClient, http, custom, getAddress } from 'viem';
import { base, baseSepolia } from 'viem/chains';

import { useWallets } from '@privy-io/react-auth';

interface BridgePanelProps {
  isOpen: boolean;
  onClose: () => void;
  userWallet: MockWallet;
  logAction: (type: 'info' | 'success' | 'error' | 'web3', msg: string) => void;
  inline?: boolean;
  baseRpc: string;
  baseUsdtContract: string;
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
  baseUsdtContract
}) => {
  const { wallets } = useWallets();
  const [fromAmount, setFromAmount] = useState('');
  const [toAmount, setToAmount] = useState('');
  const [status, setStatus] = useState<BridgeStatus>('IDLE');
  const [quoteResponse, setQuoteResponse] = useState<any>(null);
  
  const [amountError, setAmountError] = useState('');
  const [quoteError, setQuoteError] = useState<string | null>(null);
  
  const [txHashResult, setTxHashResult] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [priceLoading, setPriceLoading] = useState(false);

  // Hover states for premium custom buttons
  const [isHoveredAction, setIsHoveredAction] = useState(false);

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
        const amountInDecimals = Math.round(amountVal * 1_000_000); // 6 decimals for Base USDT

        // Query official Li.Fi Quote API
        const url = `https://li.quest/v1/quote?fromChain=8453&toChain=1151111081099710&fromToken=${baseUsdtContract}&toToken=Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB&fromAddress=${userWallet.baseAddress}&toAddress=${userWallet.solAddress}&fromAmount=${amountInDecimals}&slippage=0.005`;
        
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
          transport: http(baseRpc),
        });
        const owner = getAddress(userWallet.baseAddress);
        const spender = getAddress(quote.transactionRequest.to);
        const usdtAddress = getAddress(baseUsdtContract);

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
  }, [fromAmount, isOpen, inline, baseRpc, baseUsdtContract, userWallet.baseAddress, userWallet.solAddress]);

  if (!isOpen && !inline) return null;

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setFromAmount(val);
    const num = parseFloat(val);
    const available = userWallet.usdtBaseBalance || 0;

    if (!val) {
      setAmountError('Quantia é obrigatória.');
    } else if (isNaN(num) || num <= 0) {
      setAmountError('Digite um valor maior do que zero.');
    } else if (num > available) {
      setAmountError(`Saldo insuficiente. Você tem ${available.toFixed(2)} USDT no Base.`);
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

      let chain = baseRpc.includes('sepolia') ? baseSepolia : base;
      const owner = getAddress(userWallet.baseAddress);
      const spender = getAddress(quoteResponse.transactionRequest.to);
      const usdtAddress = getAddress(baseUsdtContract);

      const walletClient = createWalletClient({
        account: owner,
        chain,
        transport: custom(provider),
      });

      const publicClient = createPublicClient({
        transport: http(baseRpc),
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

        logAction('info', `Transação de aprovação enviada. Aguardando confirmação no bloco L2...`);
        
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
        throw new Error('A transação da ponte falhou na L2.');
      }

      setTxHashResult(bridgeTx);
      setStatus('SUCCESS');
      logAction('success', `[Li.Fi] Ponte cross-chain processada com sucesso! Seus USDT Solana serão creditados em ~60 segundos. Hash: ${bridgeTx}`);
      
      confetti({
        particleCount: 120,
        spread: 80,
        origin: { y: 0.6 },
        colors: ['#ffffff', '#E6FF2D', '#00e5a3', '#0052FF']
      });
    } catch (err: any) {
      console.error(err);
      setErrorMessage(err.message || 'Erro inesperado na ponte.');
      setStatus('ERROR');
      logAction('error', `Falha na ponte Li.Fi: ${err.message || 'Assinatura rejeitada'}`);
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
          Mova seus dólares de forma segura entre a rede <strong>Base Sepolia L2</strong> e a <strong>Solana Devnet</strong> usando o roteamento otimizado inteligente do <strong>Li.Fi</strong>.
        </span>
      </div>

      <div className="kast-campaign-container">
        
        {/* ORIGIN BALANCE (USDT BASE L2) */}
        <div className="kast-form-group">
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <label className="kast-label" style={{ margin: 0 }}>De (Origem)</label>
            <span 
              style={{ fontSize: '11px', color: '#0052FF', cursor: 'pointer', fontWeight: 700 }}
              onClick={() => {
                setFromAmount((userWallet.usdtBaseBalance || 0).toString());
                setAmountError('');
              }}
            >
              Saldo Base: {(userWallet.usdtBaseBalance || 0).toFixed(2)} USDT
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
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'rgba(0, 82, 255, 0.08)', padding: '6px 12px', borderRadius: '14px', border: '1px solid rgba(0, 82, 255, 0.15)' }}>
                <BaseIcon size={14} />
                <span style={{ color: 'white', fontWeight: 700, fontSize: '11px' }}>USDT Base</span>
              </div>
            </div>
          </div>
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
          {amountError && (
            <span style={{ fontSize: '10px', color: 'var(--color-red)', marginTop: '8px', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 500 }}>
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
              fontSize: '11px', 
              color: '#ff8894', 
              lineHeight: '1.4'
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

        {/* QUOTE DETAILS */}
        {quoteResponse && !quoteError && (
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
              gap: '10px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Provedor de Liquidez:</span>
              <span style={{ fontFamily: 'var(--font-sans)', fontWeight: 700, color: 'white', textTransform: 'capitalize' }}>
                {quoteResponse.tool} via Li.Fi
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Taxa de Câmbio Bridge:</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'white' }}>
                1 USDT Base ≈ {(Number(quoteResponse.estimate.toAmount) / Number(quoteResponse.action.fromAmount)).toFixed(5)} USDT Solana
              </span>
            </div>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Taxa de Rede (Est. Gas):</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--color-mint)' }}>
                ${quoteResponse.estimate.gasCosts?.[0]?.amountUsd ? parseFloat(quoteResponse.estimate.gasCosts[0].amountUsd).toFixed(2) : '0.05'} L2 Gas
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Tempo de Liquidação:</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'white' }}>
                ~60 segundos (Fast-path 🚀)
              </span>
            </div>
          </div>
        )}

        {/* Action Trigger Button */}
        <button
          type="button"
          onClick={handleConfirmAction}
          onMouseEnter={() => setIsHoveredAction(true)}
          onMouseLeave={() => setIsHoveredAction(false)}
          className="kast-btn-primary"
          style={{ 
            width: '100%', 
            padding: '16px', 
            cursor: 'pointer',
            background: isHoveredAction 
              ? (status === 'NEEDS_APPROVAL' ? '#00e5a3' : 'var(--color-primary-hover)')
              : (status === 'NEEDS_APPROVAL' ? '#26A17B' : 'var(--color-primary)'),
            color: status === 'NEEDS_APPROVAL' ? 'white' : 'black',
            boxShadow: status === 'NEEDS_APPROVAL' ? 'none' : '0 8px 24px var(--color-mint-glow)'
          }}
          disabled={
            !!amountError || 
            !fromAmount || 
            parseFloat(fromAmount) <= 0 || 
            status === 'FETCHING_QUOTE' ||
            priceLoading
          }
        >
          {status === 'FETCHING_QUOTE' || priceLoading ? (
            <>
              <RefreshCw size={16} className="spin-animation" />
              <span>Cotando Melhor Rota Li.Fi...</span>
            </>
          ) : status === 'NEEDS_APPROVAL' ? (
            <>
              <ShieldCheck size={16} />
              <span>Aprovar USDT (Permissão)</span>
              <ChevronRight size={16} />
            </>
          ) : (
            <>
              <RefreshCw size={16} />
              <span>Iniciar Ponte Cross-Chain</span>
              <ChevronRight size={16} />
            </>
          )}
        </button>
      </div>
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
