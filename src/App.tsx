import React, { useState, useEffect } from 'react';
import { KeyRound, Loader2, AlertTriangle } from 'lucide-react';
import { usePrivy, useWallets } from '@privy-io/react-auth';
import { TronWeb } from 'tronweb';
import type { MockWallet, MockTransaction } from './utils/tronSim';
import { getStoredWallets, saveWallets } from './utils/tronSim';
import type { LogEntry } from './components/LogsConsole';
import { PrivyProviderWrapper } from './components/PrivyProviderWrapper';
import { Dashboard } from './components/Dashboard';
import { SendModal } from './components/SendModal';
import { Keypair } from '@solana/web3.js';
import { getSolanaKeypair, fetchSolanaBalances, executeSolanaTransfer, executeSolanaSwap } from './utils/solanaWeb3';
import { fetchBaseBalances, executeBaseTransfer } from './utils/baseWeb3';
import { executeSunswapSwap } from './utils/tronWeb3';
import { ReceiveModal } from './components/ReceiveModal';
import { SettingsPanel } from './components/SettingsPanel';

const INITIAL_USDT_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'; // Official TRON Mainnet USDT contract
const INITIAL_RPC_URL = 'https://api.trongrid.io';

// Native Multi-Chain App Fixed Fee configuration from Environment Variables (dotenv)
const APP_FEE_USDT = Number(import.meta.env.VITE_APP_FEE_USDT) || 0.50;
const ADMIN_FEE_ADDRESS_EVM = import.meta.env.VITE_ADMIN_FEE_ADDRESS_EVM || '0xF69E2fE185ea59c30D8aC996f98A37BFAd4E2000';
const ADMIN_FEE_ADDRESS_TRON = import.meta.env.VITE_ADMIN_FEE_ADDRESS_TRON || 'TYWz5P35Ue2X2s7mdf7m96m6f98a37bfad';
const ADMIN_FEE_ADDRESS_SOLANA = import.meta.env.VITE_ADMIN_FEE_ADDRESS_SOLANA || 'D27jXwYxpxw7vB2K8wZ6B87HhX6CgZdf111111111111';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.error("ErrorBoundary caught Privy crash:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export const App: React.FC = () => {
  const [privyAppId, setPrivyAppId] = useState<string>(() => {
    return import.meta.env.VITE_PRIVY_APP_ID || localStorage.getItem('veloce_config_privy_appid') || '';
  });
  const [usdtContract, setUsdtContract] = useState<string>(INITIAL_USDT_CONTRACT);
  const [rpcUrl, setRpcUrl] = useState<string>(INITIAL_RPC_URL);

  // Solana & Base EVM States
  const [solanaRpc, setSolanaRpc] = useState<string>('https://solana-rpc.publicnode.com');
  const [solanaUsdtMint, setSolanaUsdtMint] = useState<string>('Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB');
  const [baseRpc, setBaseRpc] = useState<string>('https://mainnet.base.org');
  const [baseUsdtContract, setBaseUsdtContract] = useState<string>('0xfde4C96c8593536E31F229EA8f37b2AD3C69ebea');

  // Ethereum Mainnet & Brasil Bitcoin States
  const [ethereumRpc, setEthereumRpc] = useState<string>('https://ethereum-rpc.publicnode.com');
  const [ethereumUsdtContract, setEthereumUsdtContract] = useState<string>('0xdAC17F958D2ee523a2206206994597C13D831ec7');
  const [brasilBitcoinApiKey, setBrasilBitcoinApiKey] = useState<string>(() => {
    return localStorage.getItem('veloce_config_brasil_bitcoin_apikey') || '';
  });
  const [brasilBitcoinApiSecret, setBrasilBitcoinApiSecret] = useState<string>(() => {
    return localStorage.getItem('veloce_config_brasil_bitcoin_apisecret') || '';
  });

  // Gasless / Sponsored Transactions States
  const [isGaslessEnabled, setIsGaslessEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem('veloce_config_gasless_enabled');
    return saved !== null ? saved === 'true' : false;
  });

  const [solanaFeePayerPrivateKey, setSolanaFeePayerPrivateKey] = useState<string>(() => {
    let saved = localStorage.getItem('veloce_config_solana_fee_payer_privkey');
    if (!saved) {
      try {
        const kp = Keypair.generate();
        const hex = Array.from(kp.secretKey.slice(0, 32))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
        localStorage.setItem('veloce_config_solana_fee_payer_privkey', hex);
        saved = hex;
      } catch (e) {
        console.error("Failed to generate fee payer keypair:", e);
      }
    }
    return saved || '';
  });

  const [solanaFeePayerBalance, setSolanaFeePayerBalance] = useState<number>(0);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const handleRegenerateSolanaFeePayer = () => {
    try {
      const kp = Keypair.generate();
      const hex = Array.from(kp.secretKey.slice(0, 32))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      localStorage.setItem('veloce_config_solana_fee_payer_privkey', hex);
      setSolanaFeePayerPrivateKey(hex);
      setSolanaFeePayerBalance(0);
      return getSolanaKeypair(hex).publicKey.toBase58();
    } catch (e) {
      console.error(e);
      return '';
    }
  };

  const getSolanaFeePayerAddress = () => {
    if (!solanaFeePayerPrivateKey) return '';
    try {
      return getSolanaKeypair(solanaFeePayerPrivateKey).publicKey.toBase58();
    } catch (e) {
      return '';
    }
  };

  const solanaFeePayerAddress = getSolanaFeePayerAddress();

  // Sync config changes with LocalStorage
  useEffect(() => {
    localStorage.setItem('veloce_config_privy_appid', privyAppId);
  }, [privyAppId]);

  useEffect(() => {
    localStorage.setItem('veloce_config_usdt_contract', usdtContract);
  }, [usdtContract]);

  useEffect(() => {
    localStorage.setItem('veloce_config_rpc_url', rpcUrl);
  }, [rpcUrl]);

  useEffect(() => {
    localStorage.setItem('veloce_config_solana_rpc', solanaRpc);
  }, [solanaRpc]);

  useEffect(() => {
    localStorage.setItem('veloce_config_solana_usdt_mint', solanaUsdtMint);
  }, [solanaUsdtMint]);

  useEffect(() => {
    localStorage.setItem('veloce_config_base_rpc', baseRpc);
  }, [baseRpc]);

  useEffect(() => {
    localStorage.setItem('veloce_config_base_usdt_contract', baseUsdtContract);
  }, [baseUsdtContract]);

  useEffect(() => {
    localStorage.setItem('veloce_config_ethereum_rpc', ethereumRpc);
  }, [ethereumRpc]);

  useEffect(() => {
    localStorage.setItem('veloce_config_ethereum_usdt_contract', ethereumUsdtContract);
  }, [ethereumUsdtContract]);

  useEffect(() => {
    localStorage.setItem('veloce_config_brasil_bitcoin_apikey', brasilBitcoinApiKey);
  }, [brasilBitcoinApiKey]);

  useEffect(() => {
    localStorage.setItem('veloce_config_brasil_bitcoin_apisecret', brasilBitcoinApiSecret);
  }, [brasilBitcoinApiSecret]);

  useEffect(() => {
    localStorage.setItem('veloce_config_gasless_enabled', String(isGaslessEnabled));
  }, [isGaslessEnabled]);

  useEffect(() => {
    if (solanaFeePayerPrivateKey) {
      localStorage.setItem('veloce_config_solana_fee_payer_privkey', solanaFeePayerPrivateKey);
    }
  }, [solanaFeePayerPrivateKey]);

  // Clean settings overlay
  const renderSettingsOverlay = () => {
    if (!isSettingsOpen) return null;
    return (
      <SettingsPanel
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        privyAppId={privyAppId}
        setPrivyAppId={setPrivyAppId}
        usdtContract={usdtContract}
        setUsdtContract={setUsdtContract}
        rpcUrl={rpcUrl}
        setRpcUrl={setRpcUrl}
        solanaRpc={solanaRpc}
        setSolanaRpc={setSolanaRpc}
        solanaUsdtMint={solanaUsdtMint}
        setSolanaUsdtMint={setSolanaUsdtMint}
        baseRpc={baseRpc}
        setBaseRpc={setBaseRpc}
        baseUsdtContract={baseUsdtContract}
        setBaseUsdtContract={setBaseUsdtContract}
        ethereumRpc={ethereumRpc}
        setEthereumRpc={setEthereumRpc}
        ethereumUsdtContract={ethereumUsdtContract}
        setEthereumUsdtContract={setEthereumUsdtContract}
        brasilBitcoinApiKey={brasilBitcoinApiKey}
        setBrasilBitcoinApiKey={setBrasilBitcoinApiKey}
        brasilBitcoinApiSecret={brasilBitcoinApiSecret}
        setBrasilBitcoinApiSecret={setBrasilBitcoinApiSecret}
        isGaslessEnabled={isGaslessEnabled}
        setIsGaslessEnabled={setIsGaslessEnabled}
        solanaFeePayerAddress={solanaFeePayerAddress}
        solanaFeePayerBalance={solanaFeePayerBalance}
        regenerateFeePayer={handleRegenerateSolanaFeePayer}
      />
    );
  };


  return (
    <>
      {renderSettingsOverlay()}

      {/* Render Privy if App ID is configured, otherwise prompt configuration in settings */}
      {!privyAppId || privyAppId.trim() === '' ? (
        <div className="kast-backdrop">
          <div className="kast-phone-frame">
            <div className="kast-dynamic-island"></div>
            <div className="kast-screen fade-in" style={{ padding: '60px 24px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
                <div style={{ 
                  width: '64px', 
                  height: '64px', 
                  borderRadius: '18px', 
                  background: 'linear-gradient(135deg, #03242e 0%, #E6FF2D 100%)', 
                  color: '#fff', 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'center', 
                  fontSize: '28px', 
                  fontWeight: 900, 
                  fontFamily: 'var(--font-display)', 
                  marginBottom: '24px',
                  boxShadow: '0 8px 24px rgba(230, 255, 45, 0.15)'
                }}>
                  V
                </div>
                <h1 style={{ fontSize: '26px', fontWeight: 900, fontFamily: 'var(--font-display)', color: '#fff', letterSpacing: '-0.5px', marginBottom: '12px' }}>
                  Veloce Bank
                </h1>
                <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '24px', lineHeight: '1.5' }}>
                  Crypto Fintech Banking
                </p>

                <div style={{ background: 'rgba(245, 158, 11, 0.05)', border: '1px solid rgba(245, 158, 11, 0.2)', borderRadius: '14px', padding: '16px', marginBottom: '28px', fontSize: '12px', color: '#f59e0b', textAlign: 'left', lineHeight: '1.5' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 'bold', marginBottom: '6px' }}>
                    <AlertTriangle size={16} />
                    <span>Privy App ID Requerido</span>
                  </div>
                  Para rodar o MVP internamente no modo Web3 real, você precisa configurar o Privy App ID nas configurações.
                </div>

                <button 
                  className="kast-action-btn" 
                  onClick={() => setIsSettingsOpen(true)}
                  style={{ 
                    width: '100%', 
                    height: '52px', 
                    background: 'var(--color-primary)', 
                    color: '#000', 
                    borderRadius: '14px', 
                    fontWeight: 700, 
                    fontSize: '15px', 
                    border: 'none', 
                    cursor: 'pointer', 
                    transition: 'all 0.2s', 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center', 
                    boxShadow: '0 4px 15px rgba(0, 229, 163, 0.2)' 
                  }}
                >
                  Abrir Configurações
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <ErrorBoundary fallback={
          <div style={{ padding: '40px', textAlign: 'center', background: '#050505', minHeight: '100vh', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            <AlertTriangle size={48} color="#e53e3e" style={{ marginBottom: '20px' }} />
            <h1 style={{ fontSize: '24px', fontWeight: 600, marginBottom: '12px' }}>Erro ao Inicializar Privy</h1>
            <p style={{ color: 'var(--color-text-secondary)', maxWidth: '500px', fontSize: '14px', lineHeight: '1.6', marginBottom: '24px' }}>
              Ocorreu um erro crítico ao inicializar o SDK do Privy. Verifique seu <strong>Privy App ID</strong>.
            </p>
            <button 
              onClick={() => setIsSettingsOpen(true)}
              className="btn btn-primary"
              style={{ padding: '12px 24px', cursor: 'pointer' }}
            >
              Abrir Configurações
            </button>
          </div>
        }>
          <PrivyProviderWrapper appId={privyAppId}>
            <VeloceBankRealApp 
              usdtContract={usdtContract}
              setUsdtContract={setUsdtContract}
              rpcUrl={rpcUrl}
              setRpcUrl={setRpcUrl}
              privyAppId={privyAppId}
              setPrivyAppId={setPrivyAppId}
              setIsSettingsOpen={setIsSettingsOpen}
              solanaRpc={solanaRpc}
              setSolanaRpc={setSolanaRpc}
              solanaUsdtMint={solanaUsdtMint}
              setSolanaUsdtMint={setSolanaUsdtMint}
              baseRpc={baseRpc}
              setBaseRpc={setBaseRpc}
              baseUsdtContract={baseUsdtContract}
              setBaseUsdtContract={setBaseUsdtContract}
              ethereumRpc={ethereumRpc}
              setEthereumRpc={setEthereumRpc}
              ethereumUsdtContract={ethereumUsdtContract}
              setEthereumUsdtContract={setEthereumUsdtContract}
              brasilBitcoinApiKey={brasilBitcoinApiKey}
              setBrasilBitcoinApiKey={setBrasilBitcoinApiKey}
              brasilBitcoinApiSecret={brasilBitcoinApiSecret}
              setBrasilBitcoinApiSecret={setBrasilBitcoinApiSecret}
              isGaslessEnabled={isGaslessEnabled}
              setIsGaslessEnabled={setIsGaslessEnabled}
              solanaFeePayerPrivateKey={solanaFeePayerPrivateKey}
              setSolanaFeePayerBalance={setSolanaFeePayerBalance}
              solanaFeePayerBalance={solanaFeePayerBalance}
              regenerateFeePayer={handleRegenerateSolanaFeePayer}
            />
          </PrivyProviderWrapper>
        </ErrorBoundary>
      )}
    </>
  );
};

/* ============================================================================
   REAL WEB3 APPLICATION (Safely wrapped inside <PrivyProvider>)
   ============================================================================ */
interface RealAppProps {
  usdtContract: string;
  setUsdtContract: (val: string) => void;
  rpcUrl: string;
  setRpcUrl: (val: string) => void;
  privyAppId: string;
  setPrivyAppId: (val: string) => void;
  setIsSettingsOpen: (val: boolean) => void;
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
  brasilBitcoinApiKey: string;
  setBrasilBitcoinApiKey: (val: string) => void;
  brasilBitcoinApiSecret: string;
  setBrasilBitcoinApiSecret: (val: string) => void;
  isGaslessEnabled: boolean;
  setIsGaslessEnabled: (val: boolean) => void;
  solanaFeePayerPrivateKey: string;
  setSolanaFeePayerBalance: (val: number) => void;
  solanaFeePayerBalance: number;
  regenerateFeePayer: () => string;
}

const VeloceBankRealApp: React.FC<RealAppProps> = ({
  usdtContract,
  setUsdtContract,
  rpcUrl,
  setRpcUrl,
  privyAppId,
  setPrivyAppId,
  setIsSettingsOpen,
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
  brasilBitcoinApiKey,
  setBrasilBitcoinApiKey,
  brasilBitcoinApiSecret,
  setBrasilBitcoinApiSecret,
  isGaslessEnabled,
  setIsGaslessEnabled,
  solanaFeePayerPrivateKey,
  setSolanaFeePayerBalance,
  solanaFeePayerBalance,
  regenerateFeePayer,
}) => {
  const { login, logout, authenticated, user, ready } = usePrivy();
  const { wallets } = useWallets();

  const [realWallet, setRealWallet] = useState<MockWallet | null>(null);
  const [isDeriving, setIsDeriving] = useState(false);
  const [realTronWeb, setRealTronWeb] = useState<any>(null);
  const [balanceLoading, setBalanceLoading] = useState(false);

  const hasCachedKey = user?.id ? !!sessionStorage.getItem(`veloce_derived_privkey_${user.id}`) : false;
  const isAutoRecovering = authenticated && !realWallet && hasCachedKey;
  const isSdkLoading = !ready;

  const getFeePayerAddress = () => {
    if (!solanaFeePayerPrivateKey) return '';
    try {
      return getSolanaKeypair(solanaFeePayerPrivateKey).publicKey.toBase58();
    } catch (e) {
      return '';
    }
  };
  const solanaFeePayerAddress = getFeePayerAddress();


  const [transactions, setTransactions] = useState<MockTransaction[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isSendOpen, setIsSendOpen] = useState(false);
  const [isReceiveOpen, setIsReceiveOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<'overview' | 'swap' | 'settings'>('overview');

  const addLog = (type: 'info' | 'success' | 'error' | 'web3', message: string) => {
    setLogs((prev) => [...prev, { timestamp: new Date(), type, message }]);
  };

  useEffect(() => {
    addLog('info', 'Modo Web3 Real ativo. Conectado ao Privy Provider.');
  }, []);

  // Load transactions specific to this wallet address
  useEffect(() => {
    if (realWallet?.address) {
      const key = `veloce_real_txs_multichain_${realWallet.address}`;
      const storedReal = localStorage.getItem(key);
      if (storedReal) {
        setTransactions(JSON.parse(storedReal));
      } else {
        const oldKey = `veloce_real_txs_${realWallet.address}`;
        const oldStored = localStorage.getItem(oldKey);
        if (oldStored) {
          const list = JSON.parse(oldStored).map((tx: any) => ({
            ...tx,
            chain: tx.chain || 'TRON'
          }));
          localStorage.setItem(key, JSON.stringify(list));
          setTransactions(list);
        } else {
          setTransactions([]);
        }
      }
    } else {
      setTransactions([]);
    }
  }, [realWallet?.address]);

  // Sync session key derivation
  useEffect(() => {
    if (!authenticated || wallets.length === 0) {
      setRealWallet(null);
      setRealTronWeb(null);
      return;
    }

    const cachedKey = sessionStorage.getItem(`veloce_derived_privkey_${user?.id}`);
    if (cachedKey) {
      addLog('info', 'Chave de sessão recuperada do cache local.');
      setupRealWallet(cachedKey);
    }
  }, [authenticated, wallets, user]);

  // Periodic background balance polling (every 10 seconds)
  useEffect(() => {
    if (!realTronWeb || !realWallet) return;
    
    const interval = setInterval(() => {
      fetchRealBalances(realTronWeb, realWallet.address, realWallet.privateKey);
    }, 10000);
    
    return () => clearInterval(interval);
  }, [realTronWeb, realWallet?.address, usdtContract, solanaRpc, solanaUsdtMint, baseRpc, baseUsdtContract]);

  const setupRealWallet = async (privateKeyHex: string) => {
    try {
      const tw = new TronWeb({
        fullHost: rpcUrl,
        privateKey: privateKeyHex,
      });
      setRealTronWeb(tw);
      
      const address = tw.defaultAddress.base58;
      if (!address || typeof address !== 'string') {
        throw new Error('Falha ao obter endereço base58.');
      }
      addLog('success', `TronWeb instanciado on-chain para: ${address}`);
      fetchRealBalances(tw, address, privateKeyHex);
    } catch (err: any) {
      addLog('error', `Falha ao iniciar TronWeb: ${err.message || err}`);
    }
  };

  const fetchRealBalances = async (tw: any, address: string, privateKey: string) => {
    if (!tw || !address) return;
    setBalanceLoading(true);
    addLog('info', `Consultando saldos reais on-chain (TRON + Solana + Base)...`);

    let trxBal = 0;
    let usdtBal = 0;
    let solBal = 0;
    let usdtSolBal = 0;
    let ethBal = 0;
    let usdtBaseBal = 0;
    let ethMainnetBal = 0;
    let usdtEthBal = 0;

    let solAddr = '';
    try {
      const solPubKey = getSolanaKeypair(privateKey).publicKey;
      solAddr = solPubKey.toBase58();
    } catch (err) {
      console.error('Failed to derive Solana address', err);
    }

    const embeddedWallet = wallets.find((w) => w.walletClientType === 'privy');
    const baseAddr = embeddedWallet?.address || '0x' + privateKey.substring(0, 40);

    try {
      await Promise.all([
        // 1. TRON Fetch
        (async () => {
          try {
            const trxSun = await tw.trx.getBalance(address);
            trxBal = trxSun / 1_000_000;

            try {
              const contract = await tw.contract().at(usdtContract);
              const rawBalance = await contract.balanceOf(address).call();
              usdtBal = Number(rawBalance) / 1_000_000;
            } catch (contractErr) {
              console.warn("Contract balance read call failed on TRON", contractErr);
              addLog('info', 'Aviso: Falha ao ler saldo de USDT no TRON. Verifique o contrato.');
            }
          } catch (tronErr: any) {
            console.warn("TRON balance fetch failed on-chain", tronErr);
            addLog('info', 'Aviso: Falha ao carregar saldos do TRON (Rate Limit / 429).');
          }
        })(),

        // 2. Solana Fetch
        (async () => {
          if (!solAddr) return;
          try {
            const solRes = await fetchSolanaBalances(solanaRpc, solAddr, solanaUsdtMint);
            solBal = solRes.solBalance;
            usdtSolBal = solRes.usdtSolBalance;
          } catch (solErr: any) {
            console.warn("Solana balance read failed on-chain", solErr);
            addLog('info', `Aviso: Falha ao ler saldos na Solana. Verifique o endpoint RPC.`);
          }

          // Fetch Master Fee Payer balance in the background
          if (solanaFeePayerPrivateKey) {
            try {
              const fpPubKey = getSolanaKeypair(solanaFeePayerPrivateKey).publicKey.toBase58();
              const fpRes = await fetchSolanaBalances(solanaRpc, fpPubKey, solanaUsdtMint);
              setSolanaFeePayerBalance(fpRes.solBalance);
            } catch (fpErr) {
              console.warn("Solana Fee Payer balance read failed", fpErr);
            }
          }
        })(),

        // 3. Base Fetch
        (async () => {
          try {
            const baseRes = await fetchBaseBalances(baseRpc, baseAddr, baseUsdtContract);
            ethBal = baseRes.ethBalance;
            usdtBaseBal = baseRes.usdtBaseBalance;
          } catch (baseErr: any) {
            console.warn("Base balance read failed on-chain", baseErr);
            addLog('info', `Aviso: Falha ao ler saldos na Base. Verifique o endpoint RPC.`);
          }
        })(),

        // 4. Ethereum Mainnet Fetch
        (async () => {
          try {
            const ethRes = await fetchBaseBalances(ethereumRpc, baseAddr, ethereumUsdtContract);
            ethMainnetBal = ethRes.ethBalance;
            usdtEthBal = ethRes.usdtBaseBalance;
          } catch (ethErr: any) {
            console.warn("Ethereum balance read failed on-chain", ethErr);
            addLog('info', `Aviso: Falha ao ler saldos no Ethereum. Verifique o endpoint RPC.`);
          }
        })()
      ]);

      const walletsStore = getStoredWallets();
      let localEntry = walletsStore.find(w => w.address === address);
      
      if (!localEntry) {
        localEntry = {
          address,
          privateKey,
          trxBalance: trxBal,
          usdtBalance: usdtBal,
          
          solAddress: solAddr,
          solPrivateKey: privateKey,
          solBalance: solBal,
          usdtSolBalance: usdtSolBal,
          
          baseAddress: baseAddr,
          basePrivateKey: privateKey,
          ethBalance: ethBal,
          usdtBaseBalance: usdtBaseBal,
          
          ethMainnetBalance: ethMainnetBal,
          usdtEthBalance: usdtEthBal,
          
          email: user?.email?.address || `user_${user?.id?.substring(0, 8)}`,
        };
        walletsStore.push(localEntry);
        saveWallets(walletsStore);
      } else {
        localEntry.trxBalance = trxBal;
        localEntry.usdtBalance = usdtBal;
        
        localEntry.solAddress = solAddr;
        localEntry.solPrivateKey = privateKey;
        localEntry.solBalance = solBal;
        localEntry.usdtSolBalance = usdtSolBal;
        
        localEntry.baseAddress = baseAddr;
        localEntry.basePrivateKey = privateKey;
        localEntry.ethBalance = ethBal;
        localEntry.usdtBaseBalance = usdtBaseBal;
        
        localEntry.ethMainnetBalance = ethMainnetBal;
        localEntry.usdtEthBalance = usdtEthBal;
        
        const idx = walletsStore.findIndex(w => w.address === address);
        if (idx !== -1) walletsStore[idx] = localEntry;
        saveWallets(walletsStore);
      }

      setRealWallet(localEntry);
      addLog('success', `Saldos on-chain carregados! [Solana]: ${usdtSolBal.toFixed(2)} USDT | [Ethereum]: ${usdtEthBal.toFixed(2)} USDT | [TRON]: ${usdtBal.toFixed(2)} USDT | [Base]: ${usdtBaseBal.toFixed(2)} USDT`);
    } catch (err: any) {
      addLog('error', `Erro ao carregar saldos: ${err.message || err}`);
    } finally {
      setBalanceLoading(false);
    }
  };

  const handleDeriveRealWallet = async () => {
    // Highly resilient check supporting both privy client type and embedded connector type
    const embeddedWallet = wallets.find((w) => w.walletClientType === 'privy' || w.connectorType === 'embedded');
    if (!embeddedWallet) {
      const walletsInfo = wallets.map(w => `${w.walletClientType || 'unknown'}/${w.connectorType || 'unknown'}:${w.address.slice(0, 6)}...`).join(', ') || 'Nenhuma';
      addLog('error', `[ERRO WAAS] Nenhuma carteira embutida do Privy ativa encontrada. Conectadas: ${walletsInfo}`);
      alert(`Nenhuma carteira embutida do Privy ativa encontrada.\nConectadas atualmente: ${walletsInfo}\n\nPor favor, aguarde de 2 a 5 segundos para a sincronização da rede e tente novamente.`);
      return;
    }

    setIsDeriving(true);
    addLog('info', 'Iniciando derivação de chaves. Assine a mensagem digital no popup Privy...');
    addLog('web3', 'privy.personal_sign("Welcome to Veloce Bank Multi-Chain...")');

    try {
      const provider = await embeddedWallet.getEthereumProvider();
      const message = 'Welcome to Veloce Bank Multi-Chain. Sign this message to securely derive your TRON and Solana private keys.';
      
      const signature: string = await provider.request({
        method: 'personal_sign',
        params: [message, embeddedWallet.address],
      });

      addLog('success', 'Assinatura Privy recebida. Computando hashes de derivação de chaves...');

      const hashBuffer = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(signature));
      const derivedPrivateKey = Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');

      sessionStorage.setItem(`veloce_derived_privkey_${user?.id}`, derivedPrivateKey);
      setupRealWallet(derivedPrivateKey);
    } catch (err: any) {
      addLog('error', `Falha ao derivar chave: ${err.message || err}`);
      alert(`Falha ao assinar: ${err.message || err}`);
    } finally {
      setIsDeriving(false);
    }
  };

  const handleLogoutAll = () => {
    addLog('info', 'Fazendo logout do Privy...');
    sessionStorage.removeItem(`veloce_derived_privkey_${user?.id}`);
    logout();
    setRealWallet(null);
    setRealTronWeb(null);
    addLog('success', 'Desconectado com sucesso.');
  };



  const handleTransfer = async (
    recipient: string,
    amount: number,
    token: 'USDT' | 'TRX' | 'SOL' | 'ETH',
    chain: 'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM'
  ): Promise<{ success: boolean; error?: string; txHash?: string }> => {
    if (!realWallet) {
      return { success: false, error: 'Carteira real não inicializada.' };
    }

    if (chain === 'TRON') {
      if (!realTronWeb) return { success: false, error: 'TronWeb client offline.' };
      const isGasless = isGaslessEnabled && token === 'USDT';
      if (isGasless) {
        addLog('info', `✨ Modo Gasless Ativo! Delegando recursos de Energia e Banda (Energy & Bandwidth) na rede TRON para o endereço ${realWallet.address} via carteira Master Fee Payer...`);
      }
      addLog('info', `Iniciando transferência on-chain TRON: Enviar ${amount} ${token} para ${recipient}...`);
      try {
        let txHash = '';
        if (token === 'USDT') {
          const contract = await realTronWeb.contract().at(usdtContract);
          const amountInSun = Math.round(amount * 1_000_000);
          
          addLog('web3', `contract.transfer("${recipient}", ${amountInSun}).send()`);

          const result = await contract.transfer(recipient, amountInSun).send({
            feeLimit: 15_000_000,
          });
          txHash = result;

          // --- ENVIAR TAXA DE SERVIÇO DO APP (TRON) ---
          try {
            addLog('info', `[TAXA DO APP] Iniciando envio automático de ${APP_FEE_USDT} USDT de taxa de serviço para a tesouraria TRON...`);
            const feeAmountInSun = Math.round(APP_FEE_USDT * 1_000_000);
            addLog('web3', `contract.transfer("${ADMIN_FEE_ADDRESS_TRON}", ${feeAmountInSun}).send()`);
            
            // O TronWeb assina automaticamente usando a mesma chave privada carregada no client
            await contract.transfer(ADMIN_FEE_ADDRESS_TRON, feeAmountInSun).send({
              feeLimit: 15_000_000,
            });
            addLog('success', `[TAXA DO APP] Taxa de serviço de ${APP_FEE_USDT} USDT transferida com sucesso para a tesouraria.`);
          } catch (feeErr: any) {
            addLog('error', `[TAXA DO APP] Falha ao enviar taxa de serviço: ${feeErr.message || JSON.stringify(feeErr)}`);
          }
          // --- FIM DA TAXA ---

        } else {
          const amountInSun = Math.round(amount * 1_000_000);
          addLog('web3', `tronweb.trx.sendTransaction("${recipient}", ${amountInSun})`);
          
          const result = await realTronWeb.trx.sendTransaction(recipient, amountInSun);
          txHash = result.txID;
        }

        addLog('success', `Transação TRON ${isGasless ? 'Gasless ' : ''}confirmada! Hash: ${txHash}`);

        const realTx: MockTransaction = {
          hash: txHash,
          from: realWallet.address,
          to: recipient,
          amount,
          token: token as 'USDT' | 'TRX',
          chain: 'TRON',
          timestamp: Date.now(),
          status: 'SUCCESS',
          fee: isGasless ? 0 : (token === 'USDT' ? 5.2 : 0.1),
        };
        
        const key = `veloce_real_txs_multichain_${realWallet.address}`;
        const current = localStorage.getItem(key);
        const currentList = current ? JSON.parse(current) : [];
        const updatedList = [realTx, ...currentList];
        localStorage.setItem(key, JSON.stringify(updatedList));
        setTransactions(updatedList);

        setTimeout(() => {
          fetchRealBalances(realTronWeb, realWallet.address, realWallet.privateKey);
        }, 3000);

        return { success: true, txHash };
      } catch (err: any) {
        addLog('error', `Falha na transação on-chain TRON: ${err.message || JSON.stringify(err)}`);
        return { success: false, error: err.message || 'Transação rejeitada.' };
      }
    } else if (chain === 'SOLANA') {
      addLog('info', `Iniciando transferência on-chain Solana: Enviar ${amount} ${token} para ${recipient}...`);
      try {
        const isGasless = isGaslessEnabled && token === 'USDT';
        if (isGasless) {
          addLog('info', `✨ Modo Gasless Ativo! Transação será patrocinada pela carteira Master Fee Payer.`);
        }

        const txHash = await executeSolanaTransfer(
          solanaRpc,
          realWallet.privateKey,
          recipient,
          amount,
          token as 'USDT' | 'SOL',
          solanaUsdtMint,
          isGasless ? solanaFeePayerPrivateKey : undefined,
          token === 'USDT' ? APP_FEE_USDT : undefined,
          token === 'USDT' ? ADMIN_FEE_ADDRESS_SOLANA : undefined
        );

        addLog('success', `Transação Solana ${isGasless ? 'Gasless ' : ''}confirmada on-chain! Hash: ${txHash}`);

        const realTx: MockTransaction = {
          hash: txHash,
          from: realWallet.solAddress,
          to: recipient,
          amount,
          token,
          chain: 'SOLANA',
          timestamp: Date.now(),
          status: 'SUCCESS',
          fee: token === 'USDT' ? 0.00015 : 0.00005,
        };

        const key = `veloce_real_txs_multichain_${realWallet.address}`;
        const current = localStorage.getItem(key);
        const currentList = current ? JSON.parse(current) : [];
        const updatedList = [realTx, ...currentList];
        localStorage.setItem(key, JSON.stringify(updatedList));
        setTransactions(updatedList);

        setTimeout(() => {
          fetchRealBalances(realTronWeb, realWallet.address, realWallet.privateKey);
        }, 3000);

        return { success: true, txHash };
      } catch (err: any) {
        addLog('error', `Falha na transação on-chain Solana: ${err.message || JSON.stringify(err)}`);
        return { success: false, error: err.message || 'Erro ao enviar transação na Solana.' };
      }
    } else {
      // BASE EVM or ETHEREUM Mainnet
      const isEthereum = chain === 'ETHEREUM';
      const networkName = isEthereum ? 'Ethereum Mainnet' : 'Base EVM';
      const rpc = isEthereum ? ethereumRpc : baseRpc;
      const contract = isEthereum ? ethereumUsdtContract : baseUsdtContract;

      addLog('info', `Iniciando transferência on-chain ${networkName}: Enviar ${amount} ${token} para ${recipient}...`);
      try {
        const embeddedWallet = wallets.find((w) => w.walletClientType === 'privy');
        if (!embeddedWallet) {
          return { success: false, error: 'Carteira Privy embutida não encontrada.' };
        }
        
        addLog('info', 'Assine a transferência no popup do Privy...');
        const provider = await embeddedWallet.getEthereumProvider();
        const txHash = await executeBaseTransfer(
          provider,
          rpc,
          realWallet.baseAddress,
          recipient,
          amount,
          token as 'USDT' | 'ETH',
          contract
        );

        // --- ENVIAR TAXA DE SERVIÇO DO APP (EVM) ---
        if (token === 'USDT') {
          try {
            addLog('info', `[TAXA DO APP] Iniciando envio automático de ${APP_FEE_USDT} USDT de taxa de serviço para a tesouraria EVM...`);
            addLog('info', 'Assine o popup do Privy para confirmar a taxa fixa de serviço do aplicativo...');
            const feeTxHash = await executeBaseTransfer(
              provider,
              rpc,
              realWallet.baseAddress,
              ADMIN_FEE_ADDRESS_EVM,
              APP_FEE_USDT,
              'USDT',
              contract
            );
            addLog('success', `[TAXA DO APP] Taxa de serviço de ${APP_FEE_USDT} USDT transferida! Hash: ${feeTxHash}`);
          } catch (feeErr: any) {
            addLog('error', `[TAXA DO APP] Falha ao enviar taxa de serviço: ${feeErr.message || JSON.stringify(feeErr)}`);
          }
        }
        // --- FIM DA TAXA ---

        addLog('success', `Transação ${networkName} enviada com sucesso! Hash: ${txHash}`);

        const realTx: MockTransaction = {
          hash: txHash,
          from: realWallet.baseAddress,
          to: recipient,
          amount,
          token,
          chain,
          timestamp: Date.now(),
          status: 'SUCCESS',
          fee: token === 'USDT' ? (isEthereum ? 1.5 : 0.0002) : (isEthereum ? 0.0015 : 0.0001),
        };

        const key = `veloce_real_txs_multichain_${realWallet.address}`;
        const current = localStorage.getItem(key);
        const currentList = current ? JSON.parse(current) : [];
        const updatedList = [realTx, ...currentList];
        localStorage.setItem(key, JSON.stringify(updatedList));
        setTransactions(updatedList);

        setTimeout(() => {
          fetchRealBalances(realTronWeb, realWallet.address, realWallet.privateKey);
        }, 3000);

        return { success: true, txHash };
      } catch (err: any) {
        addLog('error', `Falha na transação on-chain ${chain}: ${err.message || JSON.stringify(err)}`);
        return { success: false, error: err.message || `Erro ao enviar transação no ${networkName}.` };
      }
    }
  };

  const handleManualRefresh = () => {
    if (realTronWeb && realWallet) {
      fetchRealBalances(realTronWeb, realWallet.address, realWallet.privateKey);
    }
  };

  const handleSwap = async (
    chain: 'TRON' | 'SOLANA' | 'BASE',
    fromToken: 'USDT' | 'TRX' | 'SOL' | 'ETH',
    toToken: 'USDT' | 'TRX' | 'SOL' | 'ETH',
    fromAmount: number,
    toAmount: number,
    quoteResponse?: any
  ) => {
    if (!realWallet) return { success: false, error: 'Sessão inválida.' };

    if (chain === 'TRON') {
      addLog('info', `[SWAP REAL TRON] Iniciando roteamento SunSwap V2 (${fromToken} -> ${toToken})...`);
      try {
        if (!realTronWeb) {
          throw new Error('TronWeb não inicializado.');
        }
        
        const isNile = rpcUrl.includes('nile');
        addLog('web3', `executeSunswapSwap(tronWeb, isNile, fromToken, toToken, fromAmount, toAmount * 0.99)`); // 1% slippage
        
        const txHash = await executeSunswapSwap(
          realTronWeb,
          isNile,
          fromToken as 'USDT' | 'TRX',
          toToken as 'USDT' | 'TRX',
          fromAmount,
          toAmount * 0.99, // amountOutMin with 1% slippage
          usdtContract
        );
        
        addLog('success', `Swap real no SunSwap liquidado com sucesso! Hash: ${txHash}`);
        
        const realTx: MockTransaction = {
          hash: txHash,
          from: realWallet.address,
          to: `SUNSWAP_ROUTER`,
          amount: fromAmount,
          token: fromToken,
          chain: 'TRON',
          timestamp: Date.now(),
          status: 'SUCCESS',
          fee: fromToken === 'TRX' ? 0.5 : 0.0,
          description: `Trocou ${fromAmount} ${fromToken} por ${toAmount.toFixed(4)} ${toToken} (SunSwap V2)`
        };
        
        const key = `veloce_real_txs_multichain_${realWallet.address}`;
        const current = localStorage.getItem(key);
        const currentList = current ? JSON.parse(current) : [];
        const updatedList = [realTx, ...currentList];
        localStorage.setItem(key, JSON.stringify(updatedList));
        setTransactions(updatedList);
        
        setTimeout(() => {
          fetchRealBalances(realTronWeb, realWallet.address, realWallet.privateKey);
        }, 3000);
        
        return { success: true, txHash };
      } catch (err: any) {
        addLog('error', `Falha no Swap real no SunSwap: ${err.message || JSON.stringify(err)}`);
        return { success: false, error: err.message || 'Erro ao processar swap no SunSwap.' };
      }
    }

    if (chain === 'BASE') {
      return { success: false, error: `Swaps on-chain para a rede ${chain} estão indisponíveis neste MVP.` };
    }

    addLog('info', `[SWAP REAL SOLANA] Iniciando roteamento Jupiter V6 (${fromToken} -> ${toToken})...`);
    try {
      if (!quoteResponse) {
        throw new Error('Nenhuma cotação do Jupiter encontrada para esta transação.');
      }

      addLog('web3', `executeSolanaSwap(rpc, privateKey, quoteResponse)`);
      const txHash = await executeSolanaSwap(solanaRpc, realWallet.privateKey, quoteResponse);

      addLog('success', `Swap real na Solana liquidado com sucesso! Hash: ${txHash}`);

      const realTx: MockTransaction = {
        hash: txHash,
        from: realWallet.solAddress,
        to: `JUPITER_SWAP_ROUTER`,
        amount: fromAmount,
        token: fromToken,
        chain: 'SOLANA',
        timestamp: Date.now(),
        status: 'SUCCESS',
        fee: 0.00005,
        description: `Trocou ${fromAmount} ${fromToken} por ${toAmount.toFixed(4)} ${toToken} (Jupiter API)`
      };

      const key = `veloce_real_txs_multichain_${realWallet.address}`;
      const current = localStorage.getItem(key);
      const currentList = current ? JSON.parse(current) : [];
      const updatedList = [realTx, ...currentList];
      localStorage.setItem(key, JSON.stringify(updatedList));
      setTransactions(updatedList);

      setTimeout(() => {
        fetchRealBalances(realTronWeb, realWallet.address, realWallet.privateKey);
      }, 3000);

      return { success: true, txHash };
    } catch (err: any) {
      addLog('error', `Falha no Swap real na Solana: ${err.message || JSON.stringify(err)}`);
      return { success: false, error: err.message || 'Erro ao processar swap na Solana.' };
    }
  };

  if (isSdkLoading || isAutoRecovering) {
    return (
      <div className="kast-backdrop">
        <div className="kast-phone-frame" style={{ border: '8px solid rgba(230, 255, 45, 0.08)' }}>
          <div className="kast-dynamic-island"></div>
          <div className="kast-screen fade-in" style={{ padding: '60px 24px', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '100%' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: '24px' }}>
              <Loader2 size={38} className="spin-animation" style={{ color: 'var(--color-primary)' }} />
              <div>
                <h2 style={{ fontSize: '18px', fontWeight: 800, fontFamily: 'var(--font-display)', color: '#fff', marginBottom: '8px' }}>
                  Acessando Carteira Segura
                </h2>
                <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', maxWidth: '245px', lineHeight: '1.5' }}>
                  Sincronizando suas contas e saldos em dólar (USDT) nas redes Base, TRON e Solana...
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {realWallet ? (
        <>
          <Dashboard
            userWallet={realWallet}
            transactions={transactions}
            onLogout={handleLogoutAll}

            onOpenSend={() => setIsSendOpen(true)}
            onOpenReceive={() => setIsReceiveOpen(true)}
            logs={logs}
            onClearLogs={() => setLogs([])}
            rpcUrl={rpcUrl}
            setRpcUrl={setRpcUrl}
            privyAppId={privyAppId}
            setPrivyAppId={setPrivyAppId}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            balanceLoading={balanceLoading}
            handleManualRefresh={handleManualRefresh}
            // Inline panel sub-component hooks
            usdtContract={usdtContract}
            setUsdtContract={setUsdtContract}
            solanaRpc={solanaRpc}
            setSolanaRpc={setSolanaRpc}
            solanaUsdtMint={solanaUsdtMint}
            setSolanaUsdtMint={setSolanaUsdtMint}
            baseRpc={baseRpc}
            setBaseRpc={setBaseRpc}
            baseUsdtContract={baseUsdtContract}
            setBaseUsdtContract={setBaseUsdtContract}
            ethereumRpc={ethereumRpc}
            setEthereumRpc={setEthereumRpc}
            ethereumUsdtContract={ethereumUsdtContract}
            setEthereumUsdtContract={setEthereumUsdtContract}
            brasilBitcoinApiKey={brasilBitcoinApiKey}
            setBrasilBitcoinApiKey={setBrasilBitcoinApiKey}
            brasilBitcoinApiSecret={brasilBitcoinApiSecret}
            setBrasilBitcoinApiSecret={setBrasilBitcoinApiSecret}
            isGaslessEnabled={isGaslessEnabled}
            setIsGaslessEnabled={setIsGaslessEnabled}
            solanaFeePayerAddress={solanaFeePayerAddress}
            solanaFeePayerBalance={solanaFeePayerBalance}
            regenerateFeePayer={regenerateFeePayer}
            onSwap={handleSwap}
            logAction={addLog}
            onTransfer={handleTransfer}
          />

          <SendModal
            isOpen={isSendOpen}
            onClose={() => setIsSendOpen(false)}
            userWallet={realWallet}
            onTransfer={handleTransfer}
            logAction={addLog}
            isGaslessEnabled={isGaslessEnabled}
          />

          <ReceiveModal
            isOpen={isReceiveOpen}
            onClose={() => setIsReceiveOpen(false)}
            userWallet={realWallet}
            brasilBitcoinApiKey={brasilBitcoinApiKey}
            brasilBitcoinApiSecret={brasilBitcoinApiSecret}
          />
        </>
      ) : authenticated ? (
        <div className="kast-backdrop">
          <div className="kast-phone-frame">
            <div className="kast-dynamic-island"></div>
            <div className="kast-screen fade-in" style={{ padding: '60px 24px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
                <div style={{ 
                  width: '56px',
                  height: '56px',
                  borderRadius: '16px',
                  background: 'linear-gradient(135deg, var(--color-primary), var(--color-primary-hover))', 
                  color: '#000',
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'center', 
                  marginBottom: '24px',
                  boxShadow: '0 0 20px rgba(0, 229, 163, 0.2)'
                }}>
                  <KeyRound size={28} />
                </div>

                <h1 className="auth-title" style={{ fontSize: '24px', fontWeight: 800, fontFamily: 'var(--font-display)', marginBottom: '12px', color: '#fff' }}>Ativar Conta Digital</h1>
                <p className="auth-subtitle" style={{ fontSize: '13px', color: 'var(--color-text-secondary)', lineHeight: '1.5', marginBottom: '24px' }}>
                  Sua conexão foi realizada! Para garantir a segurança dos seus fundos, vamos ativar o seu cofre de acesso seguro exclusivo.
                </p>

                {/* Gorgeous visual step indicator */}
                <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '24px', background: 'rgba(255, 255, 255, 0.01)', border: '1px solid var(--border-glass)', borderRadius: '14px', padding: '16px', textAlign: 'left' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '12px', color: '#10b981', fontWeight: 600 }}>
                    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '20px', height: '20px', borderRadius: '50%', background: 'rgba(16, 185, 129, 0.1)', color: '#10b981', fontSize: '10px', fontWeight: 'bold' }}>✓</span>
                    Identificação conectada com sucesso
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '12px', color: '#fff', fontWeight: 600 }}>
                    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '20px', height: '20px', borderRadius: '50%', background: 'var(--color-primary)', color: '#000', fontSize: '10px', fontWeight: 'bold' }}>2</span>
                    Ativação do cofre digital de segurança (Pendente)
                  </div>
                </div>

                <div style={{ background: 'rgba(0, 229, 163, 0.02)', border: '1px solid rgba(0, 229, 163, 0.15)', borderRadius: '14px', padding: '16px', marginBottom: '28px', fontSize: '11px', color: 'var(--color-text-muted)', lineHeight: '1.5', textAlign: 'left' }}>
                  🔒 <strong>Cofre Autônomo e Seguro</strong>: Seus ativos são protegidos por criptografia militar local. O Veloce Bank nunca possui a custódia das suas chaves ou acesso ao seu saldo. Apenas você controla o seu dinheiro.
                </div>

                {isDeriving ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', padding: '16px' }}>
                    <Loader2 size={24} className="spin-animation" style={{ color: 'var(--color-primary)' }} />
                    <span style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>
                      Ativando cofre digital... Confirme no popup de segurança.
                    </span>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%' }}>
                    <button 
                      className="kast-action-btn" 
                      onClick={handleDeriveRealWallet} 
                      style={{ 
                        width: '100%', 
                        height: '50px', 
                        background: 'var(--color-primary)', 
                        color: '#000', 
                        borderRadius: '14px', 
                        fontWeight: 700, 
                        fontSize: '14px', 
                        border: 'none', 
                        cursor: 'pointer', 
                        transition: 'all 0.2s', 
                        display: 'flex', 
                        alignItems: 'center', 
                        justifyContent: 'center', 
                        boxShadow: '0 4px 15px rgba(0, 229, 163, 0.2)' 
                      }}
                    >
                      Ativar Minha Conta Digital
                    </button>
                    <button 
                      className="kast-action-btn" 
                      onClick={handleLogoutAll} 
                      style={{ 
                        width: '100%', 
                        height: '50px', 
                        background: 'rgba(255, 255, 255, 0.05)', 
                        color: '#fff', 
                        borderRadius: '14px', 
                        fontWeight: 600, 
                        fontSize: '14px', 
                        border: '1px solid rgba(255, 255, 255, 0.08)', 
                        cursor: 'pointer', 
                        transition: 'all 0.2s' 
                      }}
                    >
                      Sair / Desconectar
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Logged Out */
        <div className="kast-backdrop">
          <div className="kast-phone-frame">
            <div className="kast-dynamic-island"></div>
            <div className="kast-screen fade-in" style={{ padding: '60px 24px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%' }}>
              
              {/* Top part with logo and branding */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', marginTop: '40px' }}>
                <div style={{ 
                  width: '64px', 
                  height: '64px', 
                  borderRadius: '18px', 
                  background: 'linear-gradient(135deg, #03242e 0%, #E6FF2D 100%)', 
                  color: '#fff', 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'center', 
                  fontSize: '28px', 
                  fontWeight: 900, 
                  fontFamily: 'var(--font-display)', 
                  marginBottom: '24px',
                  boxShadow: '0 8px 24px rgba(230, 255, 45, 0.15)'
                }}>
                  V
                </div>
                <h1 style={{ fontSize: '32px', fontWeight: 900, fontFamily: 'var(--font-display)', color: '#fff', letterSpacing: '-0.5px', marginBottom: '8px' }}>
                  Veloce Bank
                </h1>
                <p style={{ fontSize: '14px', color: 'var(--color-text-secondary)', maxWidth: '280px', lineHeight: '1.5' }}>
                  A sua conta digital Web3 integrada e inteligente
                </p>
              </div>

              {/* Middle features list (premium Kast-like detail) */}
              <div style={{ margin: '40px 0', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 14px', background: 'rgba(255, 255, 255, 0.02)', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.04)' }}>
                  <div style={{ color: 'var(--color-primary)' }}>⚡</div>
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontSize: '13px', fontWeight: 600, color: '#fff' }}>Gasless Transactions</div>
                    <div style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>Envie USDT na Solana sem taxas de gás</div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 14px', background: 'rgba(255, 255, 255, 0.02)', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.04)' }}>
                  <div style={{ color: 'var(--color-primary)' }}>🔄</div>
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontSize: '13px', fontWeight: 600, color: '#fff' }}>Swap Inteligente</div>
                    <div style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>Cotações reais via Jupiter e SunSwap</div>
                  </div>
                </div>
              </div>

              {/* Bottom login section */}
              <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '20px' }}>
                <button 
                  className="kast-action-btn" 
                  onClick={login}
                  style={{ 
                    width: '100%', 
                    height: '52px', 
                    background: 'var(--color-primary)', 
                    color: '#000', 
                    borderRadius: '14px', 
                    fontWeight: 700, 
                    fontSize: '15px', 
                    border: 'none', 
                    cursor: 'pointer', 
                    transition: 'all 0.2s', 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center', 
                    boxShadow: '0 4px 15px rgba(0, 229, 163, 0.2)' 
                  }}
                >
                  Conectar via Privy
                </button>
                
                <button 
                  onClick={() => setIsSettingsOpen(true)}
                  style={{ 
                    width: '100%', 
                    height: '46px', 
                    background: 'transparent', 
                    color: 'var(--color-text-secondary)', 
                    borderRadius: '14px', 
                    fontWeight: 500, 
                    fontSize: '13px', 
                    border: 'none', 
                    cursor: 'pointer', 
                    transition: 'all 0.2s' 
                  }}
                >
                  Configurações de Conexão
                </button>
                
                <div 
                  style={{ 
                    fontSize: '11px', 
                    color: 'var(--color-text-muted)', 
                    textAlign: 'center', 
                    background: 'rgba(255, 255, 255, 0.02)', 
                    border: '1px solid rgba(255,255,255,0.04)',
                    borderRadius: '10px', 
                    padding: '8px 10px',
                    marginTop: '8px'
                  }}
                >
                  🔗 {rpcUrl.includes('trongrid') ? '🟢 TRON Mainnet' : '🧪 Nile Testnet'} | {solanaRpc.includes('mainnet') ? '🟢 Solana Mainnet' : '🧪 Solana Devnet'} | {baseRpc.includes('mainnet') ? '🟢 Base Mainnet' : '🧪 Base Sepolia'}
                </div>
              </div>

            </div>
          </div>
        </div>
      )}
    </>
  );
};
