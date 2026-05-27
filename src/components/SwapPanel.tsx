import React, { useState, useEffect } from 'react';
import { X, RefreshCw, AlertTriangle, ShieldCheck, CheckCircle, ArrowDown, ChevronRight } from 'lucide-react';
import confetti from 'canvas-confetti';
import type { MockWallet } from '../utils/tronSim';
import { fetchJupiterQuote } from '../utils/solanaWeb3';
import { getSunswapAmountsOut } from '../utils/tronWeb3';
import { TronIcon, SolanaIcon, BaseIcon, UsdtIcon } from './NetworkIcons';

interface SwapPanelProps {
  isOpen: boolean;
  onClose: () => void;
  userWallet: MockWallet;
  onSwap: (
    chain: 'TRON' | 'SOLANA' | 'BASE',
    fromToken: 'USDT' | 'TRX' | 'SOL' | 'ETH',
    toToken: 'USDT' | 'TRX' | 'SOL' | 'ETH',
    fromAmount: number,
    toAmount: number,
    quoteResponse?: any
  ) => Promise<{ success: boolean; error?: string; txHash?: string }>;
  logAction: (type: 'info' | 'success' | 'error' | 'web3', msg: string) => void;
  inline?: boolean;
  rpcUrl: string;
  usdtContract: string;
}

type SwapStatus = 'IDLE' | 'FETCHING_QUOTE' | 'AWAITING_PRIVY_SIGNATURE' | 'BROADCASTING' | 'SUCCESS' | 'ERROR';

export const SwapPanel: React.FC<SwapPanelProps> = ({
  isOpen,
  onClose,
  userWallet,
  onSwap,
  logAction,
  inline = false,
  rpcUrl,
  usdtContract,
}) => {
  const [chain, setChain] = useState<'TRON' | 'SOLANA' | 'BASE'>('SOLANA');
  const [fromToken, setFromToken] = useState<'USDT' | 'TRX' | 'SOL' | 'ETH'>('USDT');
  const [toToken, setToToken] = useState<'USDT' | 'TRX' | 'SOL' | 'ETH'>('SOL');
  
  const [fromAmount, setFromAmount] = useState('');
  const [toAmount, setToAmount] = useState('');
  const [rate, setRate] = useState<number>(0);
  
  const [slippage, setSlippage] = useState<number>(50); // 50 bps = 0.5%
  const [quoteResponse, setQuoteResponse] = useState<any>(null);
  
  const [status, setStatus] = useState<SwapStatus>('IDLE');
  const [txHashResult, setTxHashResult] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  
  const [priceLoading, setPriceLoading] = useState(false);
  const [amountError, setAmountError] = useState('');
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [step, setStep] = useState(1);

  const getFiatEquivalent = (amtVal: string, tokSymbol: string) => {
    const num = parseFloat(amtVal || '0');
    if (isNaN(num)) return '0.00';
    const price = 
      tokSymbol === 'USDT' ? 1.0 :
      tokSymbol === 'SOL' ? 152.4 :
      tokSymbol === 'TRX' ? 0.124 :
      3120.5; // ETH
    return (num * price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  // Fallback constant rates (1 unit of Asset to USDT)
  const FALLBACK_PRICES = {
    SOL: 152.4,
    TRX: 0.124,
    ETH: 3120.5,
    USDT: 1.0
  };

  // Sync token options when chain changes
  useEffect(() => {
    if (chain === 'TRON') {
      setFromToken('USDT');
      setToToken('TRX');
    } else if (chain === 'SOLANA') {
      setFromToken('USDT');
      setToToken('SOL');
    } else {
      setFromToken('USDT');
      setToToken('ETH');
    }
    setFromAmount('');
    setToAmount('');
    setAmountError('');
    setQuoteError(null);
  }, [chain]);

  // Fetch exchange rate
  useEffect(() => {
    if (!isOpen && !inline) return;
    
    let active = true;
    
    // Debounce the rate fetch to prevent rate limiting (429) from public APIs (Jupiter / Binance)
    const timer = setTimeout(() => {
      const updateRate = async () => {
        setPriceLoading(true);
        
        // If Solana and not simulated, fetch from Jupiter if fromAmount is provided
        if (chain === 'SOLANA' && parseFloat(fromAmount) > 0) {
          try {
            const inputMint = fromToken === 'USDT' 
              ? 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB' // Devnet USDT standard
              : 'So11111111111111111111111111111111111111112'; // Native SOL
            
            const outputMint = toToken === 'USDT'
              ? 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'
              : 'So11111111111111111111111111111111111111112';
            
            const decimals = fromToken === 'USDT' ? 6 : 9;
            const rawAmount = Math.round(parseFloat(fromAmount) * Math.pow(10, decimals));
            
            setStatus('FETCHING_QUOTE');
            const quote = await fetchJupiterQuote(inputMint, outputMint, rawAmount, slippage);
            if (active) {
              setQuoteResponse(quote);
              const outDecimals = toToken === 'USDT' ? 6 : 9;
              const computedToAmount = Number(quote.outAmount) / Math.pow(10, outDecimals);
              setToAmount(computedToAmount.toFixed(5));
              setRate(computedToAmount / parseFloat(fromAmount));
              setQuoteError(null);
              setStatus('IDLE');
            }
            return;
          } catch (e: any) {
            console.warn("Real Jupiter quote fetch failed, falling back to mock rate", e);
            if (active) {
              const errMsg = e.message || String(e);
              setQuoteError(`Erro ao buscar cotação Jupiter: ${errMsg}`);
              logAction('error', `Falha ao buscar cotação Jupiter real: ${errMsg}. Utilizando taxa estimada local.`);
            }
          }
        }

        // If TRON, fetch real quote from SunSwap V2 Router
        if (chain === 'TRON' && parseFloat(fromAmount) > 0) {
          try {
            const isNile = rpcUrl.includes('nile');
            setStatus('FETCHING_QUOTE');
            
            const computedToAmount = await getSunswapAmountsOut(
              rpcUrl,
              isNile,
              parseFloat(fromAmount),
              fromToken as 'USDT' | 'TRX',
              toToken as 'USDT' | 'TRX',
              usdtContract
            );
            
            if (active) {
              setToAmount(computedToAmount.toFixed(6));
              setRate(computedToAmount / parseFloat(fromAmount));
              setQuoteResponse({ amountIn: fromAmount, amountOut: computedToAmount });
              setQuoteError(null);
              setStatus('IDLE');
            }
            return;
          } catch (e: any) {
            console.warn("Real SunSwap V2 quote fetch failed, falling back to mock rate", e);
            if (active) {
              const errMsg = e.message || String(e);
              setQuoteError(`Erro ao buscar cotação SunSwap: ${errMsg}`);
              logAction('error', `Falha ao buscar cotação SunSwap real: ${errMsg}. Utilizando taxa estimada local.`);
            }
          }
        }

        // Ultra-robust CORS-free Price Oracle (Binance API + Coinbase API + hardcoded fallbacks)
        try {
          const asset = fromToken === 'USDT' ? toToken : fromToken;
          let price = FALLBACK_PRICES[asset as keyof typeof FALLBACK_PRICES];
          
          try {
            const symbolMap: Record<string, string> = { SOL: 'SOLUSDT', TRX: 'TRXUSDT', ETH: 'ETHUSDT' };
            const symbol = symbolMap[asset];
            if (symbol) {
              const res = await fetch(`https://api.binance.com/api/v3/ticker/price?symbol=${symbol}`);
              if (res.ok) {
                const data = await res.json();
                if (data.price) {
                  price = parseFloat(data.price);
                }
              } else {
                throw new Error(`Binance returned status ${res.status}`);
              }
            }
          } catch (binanceErr) {
            console.warn("Binance API fetch failed, trying Coinbase", binanceErr);
            try {
              const res = await fetch(`https://api.coinbase.com/v2/prices/${asset}-USD/spot`);
              if (res.ok) {
                const data = await res.json();
                if (data.data?.amount) {
                  price = parseFloat(data.data.amount);
                }
              }
            } catch (coinbaseErr) {
              console.warn("Coinbase API price fetch failed", coinbaseErr);
            }
          }

          if (!active) return;

          let finalRate = 1.0;
          if (fromToken === 'USDT') {
            finalRate = 1 / price;
          } else {
            finalRate = price;
          }

          setRate(finalRate);
          
          if (parseFloat(fromAmount) > 0) {
            const calculated = parseFloat(fromAmount) * finalRate;
            setToAmount(calculated.toFixed(chain === 'BASE' && toToken === 'ETH' ? 6 : 4));
          } else {
            setToAmount('');
          }
        } catch (err) {
          console.error("Rate calculation failed:", err);
        } finally {
          if (active) {
            setPriceLoading(false);
            setStatus(current => current === 'FETCHING_QUOTE' ? 'IDLE' : current);
          }
        }
      };
      updateRate();
    }, 400);
    
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [fromToken, toToken, fromAmount, chain, slippage, isOpen, inline]);

  if (!isOpen && !inline) return null;

  // Balance derivation
  const getActiveFromBalance = () => {
    if (chain === 'TRON') {
      return fromToken === 'USDT' ? userWallet.usdtBalance : userWallet.trxBalance;
    } else if (chain === 'SOLANA') {
      return fromToken === 'USDT' ? (userWallet.usdtSolBalance || 0) : userWallet.solBalance;
    } else {
      return fromToken === 'USDT' ? (userWallet.usdtBaseBalance || 0) : userWallet.ethBalance;
    }
  };

  const currentBalance = getActiveFromBalance();

  const handleFromAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setFromAmount(val);
    setQuoteError(null);
    const num = parseFloat(val);

    if (!val) {
      setAmountError('Quantia é obrigatória.');
      setToAmount('');
    } else if (isNaN(num) || num <= 0) {
      setAmountError('Digite um valor maior do que zero.');
      setToAmount('');
    } else if (num > currentBalance) {
      setAmountError(`Saldo insuficiente. Você tem ${currentBalance.toFixed(4)} ${fromToken}.`);
    } else {
      setAmountError('');
    }
  };

  const handleSwitchTokens = () => {
    const temp = fromToken;
    setFromToken(toToken);
    setToToken(temp);
    setFromAmount('');
    setToAmount('');
    setAmountError('');
    setQuoteError(null);
  };

  const handleSubmitSwap = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!fromAmount || parseFloat(fromAmount) <= 0) {
      setAmountError('Quantia inválida.');
      return;
    }

    if (parseFloat(fromAmount) > currentBalance) {
      setAmountError('Saldo insuficiente.');
      return;
    }

    if (chain === 'BASE') {
      alert(`Swaps on-chain para a rede ${chain} estão em desenvolvimento estratégico para a próxima versão da API de liquidez do Veloce Bank.`);
      return;
    }

    if (chain === 'TRON' && userWallet.trxBalance < 10) {
      setAmountError('Saldo de TRX insuficiente para pagar taxas de gas no TRON (mínimo sugerido: 10 TRX).');
      return;
    }
    
    if (chain === 'SOLANA' && userWallet.solBalance < 0.001) {
      setAmountError('Saldo de SOL insuficiente para pagar taxas de gas na Solana.');
      return;
    }

    // Set step to 2 for preview receipt
    setStep(2);
  };

  const handleExecuteSwapFinal = () => {
    setStatus('AWAITING_PRIVY_SIGNATURE');
    logAction('info', `[SWAP] Iniciando swap de ${fromAmount} ${fromToken} para ${toAmount} ${toToken} no ${chain}...`);
  };

  const handleConfirmSignature = async () => {
    setStatus('BROADCASTING');
    logAction('info', `Assinatura de Swap concedida pelo Privy. Transmitindo transações de roteamento de liquidez...`);

    try {
      const numFrom = parseFloat(fromAmount);
      const numTo = parseFloat(toAmount);
      
      const result = await onSwap(chain, fromToken, toToken, numFrom, numTo, quoteResponse);
      
      if (result.success && result.txHash) {
        setTxHashResult(result.txHash);
        setStatus('SUCCESS');
        logAction('success', `[SWAP] Liquidez liquidada com sucesso! Hash: ${result.txHash}`);
        
        confetti({
          particleCount: 100,
          spread: 70,
          origin: { y: 0.6 },
          colors: ['#ffffff', '#E6FF2D', '#d7fa07', '#f0b83f']
        });
      } else {
        throw new Error(result.error || 'Falha desconhecida no roteamento do swap.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Erro inesperado na transação.');
      setStatus('ERROR');
      logAction('error', `Falha ao processar Swap: ${err.message || 'Erro de rede'}`);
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
    if (status === 'AWAITING_PRIVY_SIGNATURE' || status === 'BROADCASTING') return;
    handleReset();
    onClose();
  };

  const formContent = (
    <>
      {/* PRIVY WAAS INTERACTIVE SIGNATURE OVERLAY */}
      {status === 'AWAITING_PRIVY_SIGNATURE' && (
        <div className="sig-overlay">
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
              Autorize de forma segura a transação de roteamento de Swap criptográfico no agregador de liquidez.
            </p>
          </div>

          <div style={{ width: '100%', background: 'var(--bg-dark-card)', borderRadius: '24px', padding: '16px', textAlign: 'left', marginBottom: '24px', border: '1px solid var(--border-fine)' }}>
            <div style={{ marginBottom: '10px', fontSize: '12px' }}>
              <span style={{ color: 'var(--color-text-muted)', display: 'block', fontWeight: 700, fontSize: '9px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Rede</span>
              <span style={{ fontFamily: 'var(--font-mono)', color: 'white', fontWeight: 600 }}>{chain} Network</span>
            </div>
            <div style={{ marginBottom: '10px', fontSize: '12px' }}>
              <span style={{ color: 'var(--color-text-muted)', display: 'block', fontWeight: 700, fontSize: '9px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Roteador DEX</span>
              <span style={{ fontFamily: 'var(--font-mono)', color: 'white', fontWeight: 600 }}>
                {chain === 'SOLANA' ? 'Jupiter Aggregator v6' : chain === 'TRON' ? 'SunSwap Router API' : 'Uniswap Engine'}
              </span>
            </div>
            <div style={{ marginBottom: '10px', fontSize: '12px' }}>
              <span style={{ color: 'var(--color-text-muted)', display: 'block', fontWeight: 700, fontSize: '9px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Vender (De)</span>
              <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--color-red)', fontWeight: 700 }}>-{fromAmount} {fromToken}</span>
            </div>
            <div style={{ fontSize: '12px' }}>
              <span style={{ color: 'var(--color-text-muted)', display: 'block', fontWeight: 700, fontSize: '9px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Comprar (Para)</span>
              <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--color-mint)', fontWeight: 700 }}>+{toAmount} {toToken}</span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '12px', width: '100%' }}>
            <button className="kast-btn-secondary" style={{ flex: 1 }} onClick={handleReset}>Rejeitar</button>
            <button className="kast-btn-primary" style={{ flex: 1 }} onClick={handleConfirmSignature}>Confirmar & Trocar</button>
          </div>
        </div>
      )}

      {/* BROADCASTING / ROUTING OVERLAY */}
      {status === 'BROADCASTING' && (
        <div className="sig-overlay">
          <div className="sig-spin" />
          <h4 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '8px', fontFamily: 'var(--font-display)' }}>Roteando Liquidez</h4>
          <p style={{ fontSize: '11px', color: 'var(--color-text-gray)', maxWidth: '240px', lineHeight: '1.4' }}>
            Interagindo com os pools da blockchain para liquidar a troca de moedas...
          </p>
        </div>
      )}

      {/* SWAP SUCCESS OVERLAY */}
      {status === 'SUCCESS' && (
        <div className="sig-overlay">
          <div className="sig-success-icon">
            <CheckCircle size={32} />
          </div>
          <h4 style={{ fontSize: '20px', fontWeight: 800, marginBottom: '8px', color: '#ffffff', fontFamily: 'var(--font-display)' }}>Swap Concluído!</h4>
          <p style={{ fontSize: '11px', color: 'var(--color-text-gray)', marginBottom: '20px', maxWidth: '280px', lineHeight: '1.4' }}>
            Troca de **{fromAmount} {fromToken}** por **{toAmount} {toToken}** liquidada on-chain com sucesso!
          </p>
          
          <div style={{ width: '100%', background: 'var(--bg-dark-card)', borderRadius: '24px', padding: '16px', textAlign: 'left', marginBottom: '24px', border: '1px solid var(--border-fine)', fontSize: '12px' }}>
            <span style={{ color: 'var(--color-text-muted)', display: 'block', fontWeight: 700, fontSize: '9px', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>Assinatura (TxHash)</span>
            <span style={{ fontFamily: 'var(--font-mono)', color: 'white', wordBreak: 'break-all', display: 'block', fontSize: '10px' }}>{txHashResult}</span>
          </div>

          <div style={{ display: 'flex', gap: '12px', width: '100%' }}>
            <button className="kast-btn-primary" style={{ width: '100%' }} onClick={handleModalClose}>Concluir</button>
          </div>
        </div>
      )}

      {/* SWAP ERROR OVERLAY */}
      {status === 'ERROR' && (
        <div className="sig-overlay">
          <div className="sig-success-icon" style={{ background: 'rgba(255, 51, 68, 0.08)', color: 'var(--color-red)', borderColor: 'var(--color-red)', boxShadow: 'none' }}>
            <AlertTriangle size={32} />
          </div>
          <h4 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '8px', color: 'var(--color-red)', fontFamily: 'var(--font-display)' }}>Erro de Swap</h4>
          <p style={{ fontSize: '11px', color: 'var(--color-text-gray)', marginBottom: '20px', maxWidth: '280px', lineHeight: '1.4' }}>{errorMessage}</p>
          <button className="kast-btn-primary" style={{ width: '100%' }} onClick={handleReset}>Tentar Novamente</button>
        </div>
      )}

      {step === 1 && (
        <form onSubmit={handleSubmitSwap} className="kast-campaign-container fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Chain Selector Tab Controls */}
          <div className="kast-pill-container" style={{ marginBottom: '10px' }}>
            {(['TRON', 'SOLANA', 'BASE'] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                className={`kast-pill-btn ${chain === ch ? 'active' : ''}`}
                onClick={() => {
                  if (status === 'FETCHING_QUOTE') return;
                  setChain(ch);
                }}
                style={{ textTransform: 'none', display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center' }}
              >
                {ch === 'TRON' && <TronIcon size={12} />}
                {ch === 'SOLANA' && <SolanaIcon size={12} />}
                {ch === 'BASE' && <BaseIcon size={12} />}
                <span>{ch === 'BASE' ? 'BASE (EVM)' : ch}</span>
              </button>
            ))}
          </div>

          {chain === 'BASE' && (
            <div style={{ display: 'flex', gap: '10px', background: 'rgba(240, 184, 63, 0.05)', border: '1px solid rgba(240, 184, 63, 0.15)', borderRadius: '24px', padding: '16px', fontSize: '11px', color: 'var(--color-gold)', lineHeight: '1.4' }}>
              <AlertTriangle size={24} style={{ flexShrink: 0, color: 'var(--color-gold)' }} />
              <span>
                <strong>Em Desenvolvimento:</strong> Swaps na rede BASE (EVM) estão em fase de homologação de liquidez e serão ativados em breve nesta interface.
              </span>
            </div>
          )}

          {/* FROM TOKEN (VENDER DE) */}
          <div className="kast-form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
              <label className="kast-label" style={{ margin: 0 }}>Vender (De)</label>
              <span 
                style={{ fontSize: '11px', color: 'var(--color-mint)', cursor: 'pointer', fontWeight: 700 }}
                onClick={() => {
                  setFromAmount(currentBalance.toString());
                  setAmountError('');
                }}
              >
                Disponível: {currentBalance.toFixed(chain === 'BASE' && fromToken === 'ETH' ? 5 : 2)} {fromToken}
              </span>
            </div>

            <div className="kast-huge-input-box" style={{ borderColor: amountError ? 'var(--color-red)' : '' }}>
              <div className="kast-huge-input-row" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input
                  type="number"
                  step="any"
                  placeholder="0.00"
                  className="kast-huge-input"
                  value={fromAmount}
                  onChange={handleFromAmountChange}
                  disabled={status === 'FETCHING_QUOTE'}
                  style={{ flex: 1 }}
                />
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'rgba(255,255,255,0.02)', padding: '6px 12px', borderRadius: '14px', border: '1px solid var(--border-fine)' }}>
                  {fromToken === 'USDT' && <UsdtIcon size={14} />}
                  {fromToken === 'TRX' && <TronIcon size={14} />}
                  {fromToken === 'SOL' && <SolanaIcon size={14} />}
                  {fromToken === 'ETH' && <BaseIcon size={14} />}
                  <select
                    style={{ background: 'transparent', border: 'none', color: '#fff', fontWeight: 700, fontSize: '11px', cursor: 'pointer', outline: 'none', padding: 0 }}
                    value={fromToken}
                    onChange={(e) => {
                      const val = e.target.value as any;
                      setFromToken(val);
                      setToToken(val === 'USDT' ? (chain === 'TRON' ? 'TRX' : chain === 'SOLANA' ? 'SOL' : 'ETH') : 'USDT');
                      setFromAmount('');
                      setToAmount('');
                      setAmountError('');
                    }}
                    disabled={status === 'FETCHING_QUOTE'}
                  >
                    <option value={fromToken} style={{ background: '#050605' }}>{fromToken}</option>
                  </select>
                </div>
              </div>
              <div style={{ fontSize: '11px', color: 'var(--color-text-gray)', marginTop: '4px', textAlign: 'left', fontWeight: 600 }}>
                ≈ $ {getFiatEquivalent(fromAmount, fromToken)} USD
              </div>
            </div>
          </div>

          {/* INTERCHANGE SWITCH COIN BUTTON */}
          <div style={{ margin: '-14px 0 -14px 0', zIndex: 10, position: 'relative', alignSelf: 'center' }}>
            <button
              type="button"
              className="kast-switch-btn"
              onClick={handleSwitchTokens}
              title="Inverter Moedas"
            >
              <ArrowDown size={16} />
            </button>
          </div>

          {/* TO TOKEN (COMPRAR PARA) */}
          <div className="kast-form-group" style={{ marginTop: '4px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
              <label className="kast-label" style={{ margin: 0 }}>Comprar (Para)</label>
            </div>

            <div className="kast-huge-input-box">
              <div className="kast-huge-input-row" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input
                  type="text"
                  placeholder="0.00"
                  className="kast-huge-input"
                  style={{ flex: 1, color: priceLoading || status === 'FETCHING_QUOTE' ? 'var(--color-text-muted)' : 'var(--color-mint)' }}
                  value={status === 'FETCHING_QUOTE' ? 'Buscando...' : toAmount}
                  readOnly
                />
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'rgba(255,255,255,0.02)', padding: '6px 12px', borderRadius: '14px', border: '1px solid var(--border-fine)' }}>
                  {toToken === 'USDT' && <UsdtIcon size={14} />}
                  {toToken === 'TRX' && <TronIcon size={14} />}
                  {toToken === 'SOL' && <SolanaIcon size={14} />}
                  {toToken === 'ETH' && <BaseIcon size={14} />}
                  <select
                    style={{ background: 'transparent', border: 'none', color: '#fff', fontWeight: 700, fontSize: '11px', cursor: 'pointer', outline: 'none', padding: 0 }}
                    value={toToken}
                    onChange={(e) => {
                      const val = e.target.value as any;
                      setToToken(val);
                      setFromToken(val === 'USDT' ? (chain === 'TRON' ? 'TRX' : chain === 'SOLANA' ? 'SOL' : 'ETH') : 'USDT');
                      setFromAmount('');
                      setToAmount('');
                      setAmountError('');
                    }}
                    disabled={status === 'FETCHING_QUOTE'}
                  >
                    <option value={toToken} style={{ background: '#050605' }}>{toToken}</option>
                  </select>
                </div>
              </div>
              <div style={{ fontSize: '11px', color: 'var(--color-text-gray)', marginTop: '4px', textAlign: 'left', fontWeight: 600 }}>
                ≈ $ {getFiatEquivalent(toAmount, toToken)} USD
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
                fontSize: '11px', 
                color: '#ff8894', 
                lineHeight: '1.4'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 'bold', marginBottom: '4px', color: '#ff4d5a' }}>
                <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                <span>Falha na API de Liquidez On-chain</span>
              </div>
              <div>{quoteError}</div>
              {quoteError.toLowerCase().includes('failed to fetch') && (
                <div style={{ marginTop: '8px', borderTop: '1px solid rgba(255, 51, 68, 0.1)', paddingTop: '6px', fontSize: '10px', color: 'var(--color-text-gray)' }}>
                  💡 <strong>Dica de Conectividade:</strong> RPCs públicas limitadas. Cotação offline estimada ativada.
                </div>
              )}
            </div>
          )}

          {/* EXCHANGE RATE & SLIPPAGE TOLERANCE */}
          <div 
            style={{ 
              background: 'var(--bg-dark-card)', 
              borderRadius: '24px', 
              padding: '16px', 
              fontSize: '11px', 
              color: 'var(--color-text-gray)', 
              border: '1px solid var(--border-fine)',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Taxa de Câmbio:</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'white' }}>
                {priceLoading ? 'Cotando...' : `1 ${fromToken} ≈ ${rate.toFixed(5)} ${toToken}`}
              </span>
            </div>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Slippage Admissível:</span>
              <div style={{ display: 'flex', gap: '4px' }}>
                {([10, 50, 100] as const).map((slip) => (
                  <button
                    key={slip}
                    type="button"
                    onClick={() => setSlippage(slip)}
                    style={{
                      border: 'none',
                      background: slippage === slip ? 'rgba(255,255,255,0.06)' : 'transparent',
                      color: slippage === slip ? 'var(--color-mint)' : 'var(--color-text-muted)',
                      padding: '4px 8px',
                      borderRadius: '8px',
                      fontSize: '10px',
                      cursor: 'pointer',
                      fontWeight: slippage === slip ? 700 : 500,
                      borderWidth: '1px',
                      borderStyle: 'solid',
                      borderColor: slippage === slip ? 'rgba(255,255,255,0.1)' : 'transparent'
                    }}
                  >
                    {slip === 10 ? '0.1%' : slip === 50 ? '0.5%' : '1.0%'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Swap Trigger Button */}
          <button
            type="submit"
            className="kast-btn-primary"
            style={{ width: '100%', padding: '16px', cursor: 'pointer' }}
            disabled={
              !!amountError || 
              !fromAmount || 
              parseFloat(fromAmount) <= 0 || 
              status === 'FETCHING_QUOTE'
            }
          >
            {status === 'FETCHING_QUOTE' ? (
              <>
                <RefreshCw size={16} className="spin-animation" />
                <span>Cotando Rota Jupiter...</span>
              </>
            ) : (
              <>
                <RefreshCw size={16} />
                <span>Revisar Troca</span>
                <ChevronRight size={16} />
              </>
            )}
          </button>
        </form>
      )}

      {step === 2 && (
        <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px', animationDuration: '0.3s' }}>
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
              boxShadow: '0 0 20px var(--color-mint-glow)'
            }}>
              <ShieldCheck size={28} />
            </div>
          </div>

          <h3 style={{ fontSize: '18px', fontWeight: 900, color: 'white', fontFamily: 'var(--font-display)', margin: 0, textAlign: 'center' }}>Revisar Operação de Swap</h3>

          {/* GORGEOUS IMMUTABLE RECEIPT */}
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
                <span style={{ fontSize: '9px', color: 'var(--color-text-muted)', display: 'block', fontWeight: 800 }}>VOCÊ VENDE</span>
                <span style={{ fontSize: '18px', fontWeight: 800, color: 'white', fontFamily: 'var(--font-mono)' }}>
                  {parseFloat(fromAmount).toFixed(2)} <span style={{ color: 'var(--color-red)', fontSize: '14px' }}>{fromToken}</span>
                </span>
                <span style={{ fontSize: '11px', color: 'var(--color-text-gray)', display: 'block', marginTop: '2px' }}>
                  ≈ $ {getFiatEquivalent(fromAmount, fromToken)} USD
                </span>
              </div>
              <ArrowDown size={18} style={{ color: 'var(--color-text-muted)', transform: 'rotate(-90deg)' }} />
              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '9px', color: 'var(--color-text-muted)', display: 'block', fontWeight: 800 }}>VOCÊ RECEBE (EST.)</span>
                <span style={{ fontSize: '18px', fontWeight: 800, color: 'white', fontFamily: 'var(--font-mono)' }}>
                  {parseFloat(toAmount).toFixed(4)} <span style={{ color: 'var(--color-mint)', fontSize: '14px' }}>{toToken}</span>
                </span>
                <span style={{ fontSize: '11px', color: 'var(--color-text-gray)', display: 'block', marginTop: '2px' }}>
                  ≈ $ {getFiatEquivalent(toAmount, toToken)} USD
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12.5px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--color-text-muted)' }}>Rede Blockchain:</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'rgba(255,255,255,0.03)', padding: '2px 8px', borderRadius: '8px' }}>
                  {chain === 'SOLANA' ? <SolanaIcon size={12} /> : chain === 'TRON' ? <TronIcon size={12} /> : <BaseIcon size={12} />}
                  <span style={{ color: 'white', fontWeight: 800, fontSize: '10px' }}>{chain} Network</span>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--color-text-muted)' }}>Roteador DEX:</span>
                <span style={{ color: 'white', fontWeight: 700 }}>
                  {chain === 'SOLANA' ? 'Jupiter Aggregator v6' : chain === 'TRON' ? 'SunSwap V2 API' : 'Uniswap Engine'}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--color-text-muted)' }}>Slippage Admissível:</span>
                <span style={{ color: 'white', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                  {slippage === 10 ? '0.1%' : slippage === 50 ? '0.5%' : '1.0%'}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--color-text-muted)' }}>Taxa de Câmbio:</span>
                <span style={{ color: 'white', fontFamily: 'var(--font-mono)' }}>
                  1 {fromToken} ≈ {rate.toFixed(5)} {toToken}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--color-text-muted)' }}>Taxa de Gás Blockchain:</span>
                <span style={{ color: 'var(--color-mint)', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                  {chain === 'TRON' ? '10.0 TRX (~$1.20)' : chain === 'SOLANA' ? '0.00005 SOL (<$0.01)' : '0.00015 ETH (~$0.50)'}
                </span>
              </div>
            </div>

            {/* CAUTION REDUNDANCY */}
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
              <span style={{ fontSize: '11px', color: 'rgba(255, 255, 255, 0.8)', fontWeight: 600 }}>
                A cotação de câmbio varia dinamicamente on-chain. Operações de swap são irreversíveis após assinar.
              </span>
            </div>
          </div>

          {/* CTAs */}
          <button
            type="button"
            className="kast-btn-primary"
            onClick={handleExecuteSwapFinal}
            style={{ width: '100%', padding: '18px', fontWeight: 'bold', fontSize: '15px', boxShadow: '0 8px 25px var(--color-mint-glow)' }}
          >
            <span>Assinar e Trocar</span>
            <ChevronRight size={18} />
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
            <RefreshCw size={18} style={{ color: 'var(--color-mint)' }} />
            <span>Realizar Swap</span>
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
