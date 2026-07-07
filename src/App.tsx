import React, { useState, useEffect } from 'react';
import { KeyRound, Loader2, AlertTriangle, Wallet, Fingerprint, User, Bell } from 'lucide-react';
import { usePrivy, useWallets } from '@privy-io/react-auth';
import { TronWeb } from 'tronweb';
import type { MockWallet, MockTransaction } from './utils/tronSim';
import { getStoredWallets, saveWallets } from './utils/tronSim';
import type { LogEntry } from './components/LogsConsole';
import { PrivyProviderWrapper } from './components/PrivyProviderWrapper';
import { Dashboard } from './components/Dashboard';
import { getSolanaKeypair, fetchSolanaBalances, executeSolanaTransfer, executeSolanaSwap } from './utils/solanaWeb3';
import { fetchBaseBalances, executeBaseTransfer } from './utils/baseWeb3';
import { executeSunswapSwap } from './utils/tronWeb3';
import { SettingsPanel } from './components/SettingsPanel';
import { AdminDashboard } from './components/AdminDashboard';
import { KYCScreen } from './components/KYCScreen';

const INITIAL_USDT_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'; // Official TRON Mainnet USDT contract
const INITIAL_RPC_URL = 'https://api.trongrid.io';

// Native Multi-Chain App Fixed Fee configuration from Environment Variables (dotenv)
// const APP_FEE_USDT = Number(import.meta.env.VITE_APP_FEE_USDT) || 0.50; (Replaced by dynamic 1% Cash Out fee)
const ADMIN_FEE_ADDRESS_EVM = import.meta.env.VITE_ADMIN_FEE_ADDRESS_EVM || '';
const ADMIN_FEE_ADDRESS_TRON = import.meta.env.VITE_ADMIN_FEE_ADDRESS_TRON || '';
const ADMIN_FEE_ADDRESS_SOLANA = import.meta.env.VITE_ADMIN_FEE_ADDRESS_SOLANA || '';

let lastFetchTime = 0;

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
  const [usdtContract, setUsdtContract] = useState<string>(() => localStorage.getItem('veloce_config_usdt_contract') || INITIAL_USDT_CONTRACT);
  const [rpcUrl, setRpcUrl] = useState<string>(() => localStorage.getItem('veloce_config_rpc_url') || INITIAL_RPC_URL);

  // Solana & Base EVM States
  const [solanaRpc, setSolanaRpc] = useState<string>(() => localStorage.getItem('veloce_config_solana_rpc') || 'https://solana-rpc.publicnode.com');
  const [solanaUsdtMint, setSolanaUsdtMint] = useState<string>(() => localStorage.getItem('veloce_config_solana_usdt_mint') || 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB');
  const [baseRpc, setBaseRpc] = useState<string>(() => localStorage.getItem('veloce_config_base_rpc') || 'https://mainnet.base.org');
  const [baseUsdtContract, setBaseUsdtContract] = useState<string>(() => localStorage.getItem('veloce_config_base_usdt_contract') || '0xfde4C96c8593536E31F229EA8f37b2AD3C69ebea');

  // Ethereum Mainnet & Brasil Bitcoin States
  const [ethereumRpc, setEthereumRpc] = useState<string>(() => localStorage.getItem('veloce_config_ethereum_rpc') || 'https://ethereum-rpc.publicnode.com');
  const [ethereumUsdtContract, setEthereumUsdtContract] = useState<string>(() => localStorage.getItem('veloce_config_ethereum_usdt_contract') || '0xdAC17F958D2ee523a2206206994597C13D831ec7');

  // Gasless / Sponsored Transactions States
  const [isGaslessEnabled, setIsGaslessEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem('veloce_config_gasless_enabled');
    return saved !== null ? saved === 'true' : true;
  });

  const [solanaFeePayerPrivateKey] = useState<string>(() => {
    // Read from environment variable (for central global treasury Paymaster)
    const envKey = import.meta.env.VITE_SOLANA_FEE_PAYER_PRIVKEY;
    return (envKey || '').trim();
  });

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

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
    localStorage.setItem('veloce_config_gasless_enabled', String(isGaslessEnabled));
  }, [isGaslessEnabled]);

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
        isGaslessEnabled={isGaslessEnabled}
        setIsGaslessEnabled={setIsGaslessEnabled}
        userWallet={{ address: '', privateKey: '', usdtBalance: 0, trxBalance: 0 } as any}
        logAction={(type, msg) => console.log(`[Unauth Settings] ${type}: ${msg}`)}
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
                  background: 'transparent', 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'center', 
                  marginBottom: '24px',
                  boxShadow: '0 8px 24px rgba(255, 255, 255, 0.05)'
                }}>
                  <img src="/icon.png" alt="ShiftPay Icon" style={{ width: '64px', height: '64px', borderRadius: '18px', objectFit: 'contain' }} />
                </div>
                <h1 style={{ fontSize: '26px', fontWeight: 900, fontFamily: 'var(--font-display)', color: '#fff', letterSpacing: '-0.5px', marginBottom: '12px' }}>
                  ShiftPay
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
              isGaslessEnabled={isGaslessEnabled}
              setIsGaslessEnabled={setIsGaslessEnabled}
              solanaFeePayerPrivateKey={solanaFeePayerPrivateKey}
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
  isGaslessEnabled: boolean;
  setIsGaslessEnabled: (val: boolean) => void;
  solanaFeePayerPrivateKey: string;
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
  isGaslessEnabled,
  setIsGaslessEnabled,
  solanaFeePayerPrivateKey,
}) => {
  const { login, logout, authenticated, user, ready } = usePrivy();
  const { wallets } = useWallets();

  const [realWallet, setRealWallet] = useState<MockWallet | null>(null);
  const [isDeriving, setIsDeriving] = useState(false);
  const [realTronWeb, setRealTronWeb] = useState<any>(null);
  const [balanceLoading, setBalanceLoading] = useState(false);

  // KYC gate — only 'APPROVED' users see the dashboard
  const [kycStatus, setKycStatus] = useState<string | null>(null); // null = not checked yet

  const hasCachedKey = user?.id ? !!sessionStorage.getItem(`veloce_derived_privkey_${user.id}`) : false;
  const isAutoRecovering = authenticated && !realWallet && hasCachedKey;
  const isSdkLoading = !ready;




  const [transactions, setTransactions] = useState<MockTransaction[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);

  const [activeTab, setActiveTab] = useState<'overview' | 'swap' | 'settings'>('overview');
  const [currentPath, setCurrentPath] = useState(window.location.pathname);

  useEffect(() => {
    const handleLocationChange = () => {
      setCurrentPath(window.location.pathname);
    };
    window.addEventListener('popstate', handleLocationChange);
    return () => window.removeEventListener('popstate', handleLocationChange);
  }, []);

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

  // Sync session and mock wallet setup for Option A (Treasury Model)
  useEffect(() => {
    if (!authenticated || !ready || !user) {
      setRealWallet(null);
      setRealTronWeb(null);
      setKycStatus(null);
      return;
    }

    const email = user.email?.address || user.id || '';
    // Use Privy EVM address or fallback
    const walletAddr = user.wallet?.address || (wallets[0]?.address) || '0x0000000000000000000000000000000000000000';
    
    const mockUserWallet = {
      address: walletAddr,
      privateKey: 'treasury-mode',
      trxBalance: 0,
      usdtBalance: 0,
      solAddress: 'treasury-mode',
      solPrivateKey: 'treasury-mode',
      solBalance: 0,
      usdtSolBalance: 0,
      baseAddress: walletAddr,
      basePrivateKey: 'treasury-mode',
      ethBalance: 0,
      usdtBaseBalance: 0,
      ethMainnetBalance: 0,
      usdtEthBalance: 0,
      email: email
    };

    setRealWallet(mockUserWallet as any);

    // Instantiate a default TronWeb for administrative read actions if needed
    try {
      const tw = new TronWeb({ fullHost: rpcUrl });
      setRealTronWeb(tw);
    } catch (e) {
      console.warn("Could not instantiate read-only TronWeb:", e);
    }

    // Check KYC status and rainUserId
    (async () => {
      try {
        const kycRes = await fetch('/api/sumsub-gateway', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'get-kyc-token', userId: user.id, email }),
        });
        const kycData = await kycRes.json();
        const localSkip = localStorage.getItem(`veloce_kyc_skipped_${user.id}`);
        if (localSkip === 'true') {
          setKycStatus('SKIPPED');
        } else {
          setKycStatus(kycData.kycStatus || 'PENDING');
        }
        if (kycData.rainUserId) {
          localStorage.setItem(`rain_user_id_${email}`, kycData.rainUserId);
          addLog('info', `Usuário Rain sincronizado: ${kycData.rainUserId}`);
        }
        addLog('info', `Status KYC: ${kycData.kycStatus || 'PENDING'}`);
      } catch (err: any) {
        addLog('error', `Falha ao sincronizar perfil do usuário: ${err.message}`);
        setKycStatus('PENDING');
      }
    })();
  }, [authenticated, ready, user, wallets]);

  // Periodic background balance polling (every 30 seconds)
  useEffect(() => {
    if (!realWallet || realWallet.privateKey === 'treasury-mode') return;
    
    const interval = setInterval(() => {
      if (realTronWeb) {
        fetchRealBalances(realTronWeb, realWallet.address, realWallet.privateKey, false);
      }
    }, 30000);
    
    return () => clearInterval(interval);
  }, [realTronWeb, realWallet?.address, usdtContract, solanaRpc, solanaUsdtMint, baseRpc, baseUsdtContract]);

  const setupRealWallet = async (_privateKeyHex: string) => {
    // Deprecated in Option A, but keep placeholder to avoid compilation issues
  };

  const fetchRealBalances = async (tw: any, address: string, privateKey: string, force = false) => {
    if (!tw || !address) return;
    
    const now = Date.now();
    const timeSinceLastFetch = now - lastFetchTime;
    if (!force && timeSinceLastFetch < 15000) {
      console.log(`[App] Throttling balance fetch: using cached balances (last checked ${Math.round(timeSinceLastFetch / 1000)}s ago)`);
      return;
    }

    lastFetchTime = now;
    setBalanceLoading(true);
    addLog('info', `Consultando saldos reais on-chain (TRON + Solana + Base)...`);

    const walletsStore = getStoredWallets();
    const localEntryExist = walletsStore.find(w => w.address === address);

    let trxBal = localEntryExist?.trxBalance || 0;
    let usdtBal = localEntryExist?.usdtBalance || 0;
    let solBal = localEntryExist?.solBalance || 0;
    let usdtSolBal = localEntryExist?.usdtSolBalance || 0;
    let ethBal = localEntryExist?.ethBalance || 0;
    let usdtBaseBal = localEntryExist?.usdtBaseBalance || 0;
    let ethMainnetBal = localEntryExist?.ethMainnetBalance || 0;
    let usdtEthBal = localEntryExist?.usdtEthBalance || 0;

    let solAddr = localEntryExist?.solAddress || '';
    if (!solAddr) {
      try {
        const solPubKey = getSolanaKeypair(privateKey).publicKey;
        solAddr = solPubKey.toBase58();
      } catch (err) {
        console.error('Failed to derive Solana address', err);
      }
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
            addLog('info', 'Aviso: Falha ao carregar saldos do TRON (Rate Limit / 429). Mantendo saldos locais.');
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
            addLog('info', `Aviso: Falha ao ler saldos na Solana. Usando cache.`);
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
            addLog('info', `Aviso: Falha ao ler saldos na Base. Usando cache.`);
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
            addLog('info', `Aviso: Falha ao ler saldos no Ethereum. Usando cache.`);
          }
        })()
      ]);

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
            if (ADMIN_FEE_ADDRESS_TRON) {
              const dynamicFee = amount * 0.01;
              addLog('info', `[TAXA DO APP] Iniciando envio automático de 1% (${dynamicFee.toFixed(4)} USDT) de taxa de serviço para a tesouraria TRON...`);
              const feeAmountInSun = Math.round(dynamicFee * 1_000_000);
              addLog('web3', `contract.transfer("${ADMIN_FEE_ADDRESS_TRON}", ${feeAmountInSun}).send()`);
              
              // O TronWeb assina automaticamente usando a mesma chave privada carregada no client
              await contract.transfer(ADMIN_FEE_ADDRESS_TRON, feeAmountInSun).send({
                feeLimit: 15_000_000,
              });
              addLog('success', `[TAXA DO APP] Taxa de serviço de 1% (${dynamicFee.toFixed(4)} USDT) transferida com sucesso para a tesouraria.`);
            } else {
              addLog('info', `[TAXA DO APP] Nenhuma taxa de serviço cobrada (Tesouraria TRON não configurada).`);
            }
          } catch (feeErr: any) {
            addLog('error', `[TAXA DO APP] Falha ao enviar taxa de serviço: ${feeErr.message || JSON.stringify(feeErr)}`);
          }
          // --- FIM DA TAXA ---

        } else {
          const amountInSun = Math.round(amount * 1_000_000);
          addLog('web3', `tronweb.trx.sendTransaction("${recipient}", ${amountInSun})`);
          
          const result = await realTronWeb.trx.sendTransaction(recipient, amountInSun);
          console.log('[TRON Native Transfer Result]:', result);
          if (result && typeof result === 'object') {
            if (result.result === false) {
              throw new Error(result.message || 'Falha ao transmitir a transação TRON.');
            }
            txHash = result.transaction?.txID || result.txID || result.txid || '';
          } else if (typeof result === 'string') {
            txHash = result;
          }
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
          fetchRealBalances(realTronWeb, realWallet.address, realWallet.privateKey, true);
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

        const dynamicFee = amount * 0.01;
        const txHash = await executeSolanaTransfer(
          solanaRpc,
          realWallet.solPrivateKey,
          recipient,
          amount,
          token as 'USDT' | 'SOL',
          solanaUsdtMint,
          isGasless ? solanaFeePayerPrivateKey : undefined,
          token === 'USDT' ? dynamicFee : undefined,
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
          fetchRealBalances(realTronWeb, realWallet.address, realWallet.privateKey, true);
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
            if (ADMIN_FEE_ADDRESS_EVM) {
              const dynamicFee = amount * 0.01;
              addLog('info', `[TAXA DO APP] Iniciando envio automático de 1% (${dynamicFee.toFixed(4)} USDT) de taxa de serviço para a tesouraria EVM...`);
              addLog('info', 'Assine o popup do Privy para confirmar a taxa de serviço de 1% do aplicativo...');
              const feeTxHash = await executeBaseTransfer(
                provider,
                rpc,
                realWallet.baseAddress,
                ADMIN_FEE_ADDRESS_EVM,
                dynamicFee,
                'USDT',
                contract
              );
              addLog('success', `[TAXA DO APP] Taxa de serviço de 1% (${dynamicFee.toFixed(4)} USDT) transferida! Hash: ${feeTxHash}`);
            } else {
              addLog('info', `[TAXA DO APP] Nenhuma taxa de serviço cobrada (Tesouraria EVM não configurada).`);
            }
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
          fetchRealBalances(realTronWeb, realWallet.address, realWallet.privateKey, true);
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
      fetchRealBalances(realTronWeb, realWallet.address, realWallet.privateKey, true);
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
          fetchRealBalances(realTronWeb, realWallet.address, realWallet.privateKey, true);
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
      const txHash = await executeSolanaSwap(solanaRpc, realWallet.solPrivateKey, quoteResponse);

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
        fetchRealBalances(realTronWeb, realWallet.address, realWallet.privateKey, true);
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

  // --- DEDICATED ADMIN BACKOFFICE ROUTE ---
  if (currentPath === '/admin') {
    if (!authenticated) {
      return (
        <div className="kast-backdrop" style={{ background: '#040404' }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100vh', padding: '24px' }}>
            <div style={{ width: '400px', padding: '40px', background: 'rgba(255,255,255,0.015)', border: '1px solid rgba(255,255,255,0.04)', borderRadius: '24px', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
              <div style={{ width: '64px', height: '64px', borderRadius: '18px', background: 'rgba(0,229,163,0.08)', border: '1px solid rgba(0,229,163,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-primary)', marginBottom: '24px' }}>
                <KeyRound size={32} />
              </div>
              <h1 style={{ fontSize: '22px', fontWeight: 900, color: '#fff', marginBottom: '8px', fontFamily: 'var(--font-display)' }}>ShiftPay Backoffice</h1>
              <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '32px', lineHeight: '1.5' }}>Área administrativa de tesouraria, conformidade e liquidação. Autentique-se para continuar.</p>
              <button 
                onClick={login}
                className="kast-action-btn"
                style={{ width: '100%', height: '52px', background: 'var(--color-primary)', color: '#000', borderRadius: '14px', fontWeight: 700, fontSize: '15px', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
              >
                <span>Entrar como Administrador</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (user?.email?.address !== 'lucas@simoes.tec.br') {
      return (
        <div className="kast-backdrop" style={{ background: '#040404' }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100vh', padding: '24px' }}>
            <div style={{ width: '400px', padding: '40px', background: 'rgba(255, 51, 68, 0.03)', border: '1px solid rgba(255, 51, 68, 0.15)', borderRadius: '24px', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
              <div style={{ width: '64px', height: '64px', borderRadius: '18px', background: 'rgba(255, 51, 68, 0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ff3344', marginBottom: '24px' }}>
                <AlertTriangle size={32} />
              </div>
              <h1 style={{ fontSize: '20px', fontWeight: 900, color: '#fff', marginBottom: '8px', fontFamily: 'var(--font-display)' }}>Acesso Negado (403)</h1>
              <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '32px', lineHeight: '1.5' }}>Seu e-mail <strong>{user?.email?.address || 'não identificado'}</strong> não possui privilégios de administrador.</p>
              
              <div style={{ width: '100%', display: 'flex', gap: '12px' }}>
                <a 
                  href="/"
                  style={{ textDecoration: 'none', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)', padding: '12px', borderRadius: '12px', color: '#fff', fontSize: '13px', fontWeight: 600, flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  onClick={(e) => {
                    e.preventDefault();
                    window.history.pushState({}, '', '/');
                    window.dispatchEvent(new PopStateEvent('popstate'));
                  }}
                >
                  Voltar ao App
                </a>
                <button 
                  onClick={handleLogoutAll}
                  style={{ background: 'rgba(255, 51, 68, 0.08)', border: '1px solid rgba(255, 51, 68, 0.15)', padding: '12px', borderRadius: '12px', color: '#ff3344', fontSize: '13px', fontWeight: 600, flex: 1, cursor: 'pointer' }}
                >
                  Desconectar
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (!realWallet) {
      return (
        <div className="kast-backdrop" style={{ background: '#040404' }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100vh', padding: '24px' }}>
            <div style={{ width: '400px', padding: '40px', background: 'rgba(255,255,255,0.015)', border: '1px solid rgba(255,255,255,0.04)', borderRadius: '24px', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
              <div style={{ width: '56px', height: '56px', borderRadius: '16px', background: 'linear-gradient(135deg, var(--color-primary), var(--color-primary-hover))', color: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '24px', boxShadow: '0 0 20px rgba(0, 229, 163, 0.2)' }}>
                <KeyRound size={28} />
              </div>
              <h1 style={{ fontSize: '20px', fontWeight: 800, fontFamily: 'var(--font-display)', marginBottom: '12px', color: '#fff' }}>Desbloquear Backoffice</h1>
              <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', lineHeight: '1.5', marginBottom: '32px' }}>
                Para assinar transações administrativas on-chain, derive sua chave de tesouraria assinando a mensagem.
              </p>
              <button 
                onClick={handleDeriveRealWallet}
                disabled={isDeriving}
                className="kast-action-btn"
                style={{ width: '100%', height: '52px', background: 'var(--color-primary)', color: '#000', borderRadius: '14px', fontWeight: 700, fontSize: '15px', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
              >
                {isDeriving ? <Loader2 className="spin-animation" size={18} /> : <span>Derivar Chaves do Cofre</span>}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <AdminDashboard 
        userWallet={realWallet}
        onLogout={handleLogoutAll}
        rpcUrl={rpcUrl}
        setRpcUrl={setRpcUrl}
        privyAppId={privyAppId}
        setPrivyAppId={setPrivyAppId}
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
        isGaslessEnabled={isGaslessEnabled}
        setIsGaslessEnabled={setIsGaslessEnabled}
        logAction={addLog}
        onTransfer={handleTransfer}
      />
    );
  }


  // --- KYC GATE — show Sumsub verification screen before dashboard ---
  if (realWallet && kycStatus !== null && kycStatus !== 'APPROVED' && kycStatus !== 'SKIPPED') {
    return (
      <KYCScreen
        userId={user?.id || user?.email?.address || ''}
        userEmail={user?.email?.address || user?.id || ''}
        onApproved={() => setKycStatus('APPROVED')}
        onLogout={handleLogoutAll}
        onSkip={() => {
          setKycStatus('SKIPPED');
          localStorage.setItem(`veloce_kyc_skipped_${user?.id}`, 'true');
        }}
      />
    );
  }

  // --- REGULAR CLIENT INTERFACE ---

  return (
    <>
      {realWallet ? (
        <>
          <Dashboard
            userWallet={realWallet}
            transactions={transactions}
            onLogout={handleLogoutAll}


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
            solanaFeePayerPrivateKey={solanaFeePayerPrivateKey}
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
            isGaslessEnabled={isGaslessEnabled}
            setIsGaslessEnabled={setIsGaslessEnabled}
            onSwap={handleSwap}
            logAction={addLog}
            onTransfer={handleTransfer}
            kycStatus={kycStatus || 'PENDING'}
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

                <h1 className="auth-title" style={{ fontSize: '24px', fontWeight: 800, fontFamily: 'var(--font-display)', marginBottom: '12px', color: '#fff' }}>Desbloquear Acesso</h1>
                <p className="auth-subtitle" style={{ fontSize: '13px', color: 'var(--color-text-secondary)', lineHeight: '1.5', marginBottom: '24px' }}>
                  Sua conta está segura! Para continuar operando e validando suas transações, precisamos apenas que você abra o seu cofre de segurança.
                </p>

                {/* Gorgeous visual step indicator */}
                <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '24px', background: 'rgba(255, 255, 255, 0.01)', border: '1px solid var(--border-glass)', borderRadius: '14px', padding: '16px', textAlign: 'left' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '12px', color: '#10b981', fontWeight: 600 }}>
                    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '20px', height: '20px', borderRadius: '50%', background: 'rgba(16, 185, 129, 0.1)', color: '#10b981', fontSize: '10px', fontWeight: 'bold' }}>✓</span>
                    Identificação conectada com sucesso
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '12px', color: '#fff', fontWeight: 600 }}>
                    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '20px', height: '20px', borderRadius: '50%', background: 'var(--color-primary)', color: '#000', fontSize: '10px', fontWeight: 'bold' }}>2</span>
                    Liberação do cofre digital (Pendente)
                  </div>
                </div>

                <div style={{ background: 'rgba(230, 255, 45, 0.03)', border: '1px solid rgba(230, 255, 45, 0.2)', borderRadius: '14px', padding: '16px', marginBottom: '28px', fontSize: '12px', color: '#E6FF2D', lineHeight: '1.5', textAlign: 'left' }}>
                  🔒 <strong>Por que isso aparece?</strong> Como sua carteira é auto-custodial (só você tem a chave), nós não podemos assinar transações por você. Esse passo garante que é você quem está no comando.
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
                        boxShadow: '0 4px 15px rgba(230, 255, 45, 0.2)' 
                      }}
                    >
                      Desbloquear com 1 Clique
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
            <div className="kast-screen fade-in" style={{ position: 'relative', overflow: 'hidden', height: '100%' }}>
              
              {/* Mockup Background (Emerging Wallet Interface) */}
              <div 
                className="login-mock-wallet-bg" 
                style={{ 
                  position: 'absolute', 
                  top: 0, 
                  left: 0, 
                  right: 0, 
                  bottom: 0, 
                  opacity: 0.16, 
                  filter: 'blur(3.5px) grayscale(50%)', 
                  pointerEvents: 'none', 
                  padding: '30px 20px', 
                  display: 'flex', 
                  flexDirection: 'column', 
                  gap: '24px' 
                }}
              >
                <header className="karta-header" style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <div className="karta-avatar-btn" style={{ background: '#f4b251' }}><User size={20} style={{ color: '#000' }} /></div>
                  <div className="karta-header-title">SALDO VELOCE (USDT)</div>
                  <div className="karta-chat-btn"><Bell size={18} /></div>
                </header>
                <div className="karta-balance-container" style={{ margin: '10px 0' }}>
                  <div className="karta-balance-row" style={{ display: 'flex', justifyContent: 'center', alignItems: 'baseline' }}>
                    <span className="karta-balance-symbol" style={{ fontSize: '24px', color: 'rgba(255,255,255,0.4)', marginRight: '4px' }}>$</span>
                    <span className="karta-balance-integer" style={{ fontSize: '48px', color: 'rgba(255,255,255,0.5)', fontWeight: 800 }}>12,480</span>
                    <span className="karta-balance-decimals" style={{ fontSize: '22px', color: 'rgba(255,255,255,0.4)' }}>.50</span>
                  </div>
                </div>
                <div className="karta-action-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginTop: '-10px' }}>
                  <div className="karta-action-btn-capsule" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '42px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '20px', color: 'rgba(255,255,255,0.4)', fontSize: '12px' }}>+ Adicionar</div>
                  <div className="karta-action-btn-capsule" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '42px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '20px', color: 'rgba(255,255,255,0.4)', fontSize: '12px' }}>↑ Enviar</div>
                </div>
                
                {/* Veloce Card Glassmorphism Mockup */}
                <div 
                  style={{ 
                    height: '140px', 
                    borderRadius: '24px', 
                    background: 'linear-gradient(135deg, rgba(255,255,255,0.03) 0%, rgba(255,255,255,0.01) 100%)', 
                    border: '1px solid rgba(255,255,255,0.06)', 
                    padding: '20px', 
                    display: 'flex', 
                    flexDirection: 'column', 
                    justifyContent: 'space-between',
                    boxShadow: '0 8px 32px rgba(0,0,0,0.2)'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ width: '36px', height: '26px', borderRadius: '6px', background: 'rgba(240, 184, 63, 0.15)', border: '1px solid rgba(240, 184, 63, 0.2)' }} />
                    <span style={{ fontSize: '10px', color: 'rgba(255,255,255,0.3)', fontWeight: 'bold', letterSpacing: '1.5px' }}>USDT SPL</span>
                  </div>
                  <div style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'rgba(255,255,255,0.3)', letterSpacing: '2px' }}>8SolanaRecipientAddressXyz...</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                    <div>
                      <div style={{ fontSize: '8px', color: 'rgba(255,255,255,0.2)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Saldo Solana</div>
                      <div style={{ fontSize: '16px', fontWeight: 800, color: 'rgba(255,255,255,0.5)', fontFamily: 'var(--font-display)' }}>$ 8,245.00</div>
                    </div>
                  </div>
                </div>

                <div className="karta-transactions-box" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '10px', minHeight: '120px' }}>
                  <div style={{ height: '10px', width: '70px', borderRadius: '3px', background: 'rgba(255,255,255,0.06)' }} />
                  <div style={{ height: '40px', borderRadius: '12px', background: 'rgba(255,255,255,0.015)' }} />
                  <div style={{ height: '40px', borderRadius: '12px', background: 'rgba(255,255,255,0.015)' }} />
                </div>
              </div>

              {/* Glass Gradient Overlay & Action Panel */}
              <div 
                style={{ 
                  position: 'absolute', 
                  top: 0, 
                  left: 0, 
                  right: 0, 
                  bottom: 0, 
                  background: 'linear-gradient(to top, rgba(3,4,3,1) 0%, rgba(3,4,3,0.96) 30%, rgba(3,4,3,0.85) 65%, rgba(3,4,3,0.6) 100%)', 
                  display: 'flex', 
                  flexDirection: 'column', 
                  justifyContent: 'center', 
                  alignItems: 'center',
                  padding: '24px', 
                  zIndex: 10 
                }}
              >
                {/* Unified Centered Card Wrapper */}
                <div 
                  style={{ 
                    width: '100%', 
                    display: 'flex', 
                    flexDirection: 'column', 
                    alignItems: 'center', 
                    gap: '24px',
                    maxWidth: '320px'
                  }}
                >
                  {/* Brand logo image */}
                  <img src="/logo.png" alt="ShiftPay Logo" style={{ height: '36px', objectFit: 'contain', marginBottom: '8px' }} />

                  {/* Animated Wallet container */}
                  <div 
                    style={{ 
                      width: '80px', 
                      height: '80px', 
                      borderRadius: '50%', 
                      background: 'rgba(0, 229, 163, 0.04)', 
                      border: '1.5px solid rgba(0, 229, 163, 0.2)', 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center', 
                      color: 'var(--color-primary)',
                      boxShadow: '0 0 35px rgba(0, 229, 163, 0.1)',
                      animation: 'float-wallet 3.5s infinite ease-in-out',
                      marginBottom: '10px'
                    }}
                  >
                    <Wallet size={34} strokeWidth={1.8} />
                  </div>

                  {/* Interactive Button */}
                  <button 
                    className="kast-action-btn pulse-login-btn" 
                    onClick={login}
                    style={{ 
                      width: '100%', 
                      height: '56px', 
                      background: 'linear-gradient(135deg, var(--color-primary) 0%, var(--color-primary-hover) 100%)', 
                      color: '#000', 
                      borderRadius: '16px', 
                      fontWeight: 800, 
                      fontSize: '15px', 
                      border: 'none', 
                      cursor: 'pointer', 
                      transition: 'all 0.3s', 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center', 
                      gap: '12px',
                      boxShadow: '0 8px 30px rgba(0, 229, 163, 0.35)',
                      fontFamily: 'var(--font-display)',
                      letterSpacing: '0.2px'
                    }}
                  >
                    <Fingerprint size={22} className="fingerprint-pulse" />
                    <span>Login Seguro com Privy</span>
                  </button>

                  {/* Settings and Info Links */}
                  <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'center' }}>
                    <button 
                      onClick={() => setIsSettingsOpen(true)}
                      style={{ 
                        background: 'transparent', 
                        color: 'rgba(255,255,255,0.45)', 
                        borderRadius: '14px', 
                        fontWeight: 600, 
                        fontSize: '12px', 
                        border: 'none', 
                        cursor: 'pointer', 
                        transition: 'all 0.2s',
                        fontFamily: 'var(--font-mono)',
                        letterSpacing: '0.5px'
                      }}
                    >
                      Configurações de Conexão
                    </button>

                    <div 
                      style={{ 
                        fontSize: '10px', 
                        color: 'rgba(255,255,255,0.3)', 
                        textAlign: 'center', 
                        background: 'rgba(255, 255, 255, 0.01)', 
                        border: '1px solid rgba(255,255,255,0.03)',
                        borderRadius: '10px', 
                        padding: '8px 12px',
                        width: '100%',
                        boxSizing: 'border-box',
                        fontFamily: 'var(--font-mono)'
                      }}
                    >
                      🔗 {rpcUrl.includes('trongrid') ? '🟢 TRON' : '🧪 Nile'} | {solanaRpc.includes('mainnet') ? '🟢 SOL' : '🧪 SOL dev'} | {baseRpc.includes('mainnet') ? '🟢 BASE' : '🧪 BASE sep'}
                    </div>
                  </div>
                </div>
              </div>

            </div>
          </div>
        </div>
      )}
    </>
  );
};
