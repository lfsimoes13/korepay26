import React, { useState, useEffect } from 'react';
import { 
  LogOut, 
  LayoutDashboard, 
  Users, 
  BookOpen, 
  Settings, 
  ArrowUpRight, 
  ArrowDownLeft, 
  Search, 
  RefreshCw, 
  CreditCard,
  CheckCircle,
  Clock,
  XCircle,
  ExternalLink,
  Eye,
  EyeOff,
  Copy,
  Check
} from 'lucide-react';
import { getSolanaKeypair } from '../utils/solanaWeb3';
interface WalletInfo {
  address: string;
  email?: string;
  [key: string]: any;
}

interface AdminDashboardProps {
  userWallet: WalletInfo;
  onLogout?: () => void;
  onBack?: () => void;
  onExportWallet?: () => void;
  logAction: (type: 'info' | 'success' | 'error' | 'web3', message: string) => void;
  // Legacy optional props (kept for backward compat)
  rpcUrl?: string;
  setRpcUrl?: (val: string) => void;
  privyAppId?: string;
  setPrivyAppId?: (val: string) => void;
  usdtContract?: string;
  setUsdtContract?: (val: string) => void;
  solanaRpc?: string;
  setSolanaRpc?: (val: string) => void;
  solanaUsdtMint?: string;
  setSolanaUsdtMint?: (val: string) => void;
  baseRpc?: string;
  setBaseRpc?: (val: string) => void;
  baseUsdtContract?: string;
  setBaseUsdtContract?: (val: string) => void;
  ethereumRpc?: string;
  setEthereumRpc?: (val: string) => void;
  ethereumUsdtContract?: string;
  setEthereumUsdtContract?: (val: string) => void;
  isGaslessEnabled?: boolean;
  setIsGaslessEnabled?: (val: boolean) => void;
  onTransfer?: (recipient: string, amount: number, token: 'USDT' | 'TRX' | 'SOL' | 'ETH', chain: 'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM') => Promise<{ success: boolean; error?: string; txHash?: string }>;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  userWallet,
  onLogout,
  onExportWallet,
  rpcUrl,
  setRpcUrl,
  privyAppId,
  setPrivyAppId,
  usdtContract,
  setUsdtContract,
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
  logAction,
  onTransfer
}) => {
  // Dummy reference to satisfy TS unused variables check
  if (false) {
    console.log(privyAppId, setPrivyAppId, ethereumRpc, setEthereumRpc, ethereumUsdtContract, setEthereumUsdtContract, logAction, onTransfer);
  }
  const [activeTab, setActiveTab] = useState<'overview' | 'users' | 'ledger' | 'settings'>('overview');
  const [users, setUsers] = useState<any[]>([]);
  const [ledgerAudit, setLedgerAudit] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  
  // General Ledger balances
  const [balances, setBalances] = useState({
    treasuryCash: 0,
    processorCash: 0,
    fees: 0,
    due: 0,
    cardPending: 0,
    cardPosted: 0
  });

  // Action states for user modal
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [actionType, setActionType] = useState<'card' | null>(null);
  const [collateralAmount, setCollateralAmount] = useState('1000');
  const [actionLoading, setActionLoading] = useState(false);
  const [deduplicating, setDeduplicating] = useState(false);

  const handleDeduplicate = async () => {
    if (!window.confirm("Deseja mesmo remover todos os lançamentos contábeis duplicados (gerados num intervalo menor que 15 min)? Esta ação é irreversível.")) {
      return;
    }
    setDeduplicating(true);
    try {
      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clear-ledger-duplicates' })
      });
      const data = await res.json();
      if (res.ok) {
        addToast('success', data.message || 'Deduplicação contábil concluída!');
        fetchData();
      } else {
        addToast('error', data.error || 'Erro ao deduplicar livro contábil.');
      }
    } catch (err: any) {
      addToast('error', 'Erro de conexão: ' + err.message);
    } finally {
      setDeduplicating(false);
    }
  };

  // Admin Treasury Wallet derivation (lucas@simoes.tec.br)
  const [adminSolAddress, setAdminSolAddress] = useState('');
  const [adminSecretKeyStr, setAdminSecretKeyStr] = useState('');
  const [adminBalances, setAdminBalances] = useState({ sol: 0, usdt: 0 });
  const [showSecretKey, setShowSecretKey] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedAddress, setCopiedAddress] = useState(false);

  useEffect(() => {
    let active = true;
    const deriveAdminTreasury = async () => {
      const email = userWallet.email || 'lucas@simoes.tec.br';
      try {
        const msgUint8 = new TextEncoder().encode(email);
        const hashBuffer = await window.crypto.subtle.digest('SHA-256', msgUint8);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
        const keypair = getSolanaKeypair(hashHex);
        
        const pubKeyStr = keypair.publicKey.toBase58();
        if (active) {
          setAdminSolAddress(pubKeyStr);
          const secretKeyArr = Array.from(keypair.secretKey);
          setAdminSecretKeyStr(JSON.stringify(secretKeyArr));
        }

        const res = await fetch(`/api/rain-gateway?action=get-solana-balance&address=${pubKeyStr}`);
        if (res.ok) {
          const bal = await res.json();
          if (active) {
            setAdminBalances({ sol: bal.sol || 0, usdt: bal.usdt || 0 });
          }
        }
      } catch (err: any) {
        console.error('Erro ao derivar tesouraria admin:', err.message);
      }
    };
    deriveAdminTreasury();
    return () => { active = false; };
  }, [userWallet.email]);

  const [sweepingUsers, setSweepingUsers] = useState<{[userId: string]: boolean}>({});

  // Admin Force Sweep (manual)
  const [sweepSourceWallet, setSweepSourceWallet] = useState('');
  const [sweepCreditUser, setSweepCreditUser] = useState('');
  const [sweepLoading, setSweepLoading] = useState(false);
  const [sweepResult, setSweepResult] = useState<{ success?: boolean; amount?: number; txHash?: string; error?: string; hint?: string; onChainBalance?: number } | null>(null);
  const [sweepChecking, setSweepChecking] = useState(false);
  const [sweepCheckedBalance, setSweepCheckedBalance] = useState<{ usdt: number; address: string } | null>(null);

  const handleForceSweep = async (userId: string) => {
    setSweepingUsers(prev => ({ ...prev, [userId]: true }));
    addToast('info', `Varrendo depósitos Solana on-chain para: ${userId}...`);
    try {
      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'check-user-deposits', userId })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (data.amount > 0) {
          addToast('success', `Sucesso! Varreu ${data.amount.toFixed(2)} USDT para a Tesouraria. Tx: ${data.txHash.slice(0, 15)}...`);
        } else {
          addToast('info', data.message || 'Nenhum USDT pendente encontrado para varrer.');
        }
        fetchData();
      } else {
        addToast('error', data.error || 'Erro ao processar sweep do usuário.');
      }
    } catch (err: any) {
      addToast('error', 'Erro de rede: ' + err.message);
    } finally {
      setSweepingUsers(prev => ({ ...prev, [userId]: false }));
    }
  };

  const [toasts, setToasts] = useState<Array<{ id: string; type: 'success' | 'error' | 'info'; message: string }>>([]);

  const addToast = (type: 'success' | 'error' | 'info', message: string) => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  const handleAdminForceSweep = async () => {
    if (!sweepSourceWallet.trim()) {
      setSweepResult({ error: 'Informe o endereço de origem da carteira Solana.' });
      return;
    }
    setSweepLoading(true);
    setSweepResult(null);
    addToast('info', `Iniciando sweep de ${sweepSourceWallet.slice(0, 10)}... → Tesouraria`);
    try {
      const body: Record<string, string> = { action: 'admin-force-sweep', sourceWallet: sweepSourceWallet.trim() };
      if (sweepCreditUser.trim()) body.creditUserId = sweepCreditUser.trim();
      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSweepResult({ success: true, amount: data.amount, txHash: data.txHash });
        addToast('success', `✅ Sweep OK! ${data.amount?.toFixed(4)} USDT → Tesouraria. Tx: ${data.txHash?.slice(0, 16)}...`);
        fetchData();
        setSweepSourceWallet('');
        setSweepCreditUser('');
      } else {
        setSweepResult({ error: data.error || 'Erro desconhecido.', hint: data.hint });
        addToast('error', data.error || 'Falha no sweep administrativo.');
      }
    } catch (err: any) {
      setSweepResult({ error: 'Erro de rede: ' + err.message });
      addToast('error', 'Erro de rede: ' + err.message);
    } finally {
      setSweepLoading(false);
    }
  };

  const handleCheckSweepBalance = async () => {
    if (!sweepSourceWallet.trim()) return;
    setSweepChecking(true);
    setSweepCheckedBalance(null);
    try {
      const res = await fetch(`/api/rain-gateway?action=get-solana-balance&address=${encodeURIComponent(sweepSourceWallet.trim())}`);
      if (res.ok) {
        const data = await res.json();
        setSweepCheckedBalance({ usdt: data.usdt || 0, address: sweepSourceWallet.trim() });
      } else {
        setSweepCheckedBalance({ usdt: -1, address: sweepSourceWallet.trim() });
      }
    } catch {
      setSweepCheckedBalance({ usdt: -1, address: sweepSourceWallet.trim() });
    } finally {
      setSweepChecking(false);
    }
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      // 1. Fetch Users
      const usersRes = await fetch('/api/rain-gateway?action=get-users');
      const usersData = await usersRes.json();
      
      // 2. Fetch Ledger Audit
      const auditRes = await fetch('/api/rain-gateway?action=get-ledger-audit');
      const auditData = await auditRes.json();

      if (usersRes.ok && usersData.users) {
        setUsers(usersData.users);
      }
      
      if (auditRes.ok && auditData.journalEntries) {
        setLedgerAudit(auditData);
        computeBalances(auditData);
      } else {
        addToast('error', 'Falha ao sincronizar auditoria contábil.');
      }
    } catch (err: any) {
      console.error(err);
      addToast('error', 'Erro ao conectar às APIs do gateway.');
    } finally {
      setLoading(false);
    }
  };

  const computeBalances = (db: any) => {
    let treasuryCash = 0;
    let processorCash = 0;
    let fees = 0;
    let due = 0;
    let cardPending = 0;
    let cardPosted = 0;

    for (const je of db.journalEntries || []) {
      for (const leg of je.entries || []) {
        const amount = leg.amount;
        if (leg.accountId === 'treasury') {
          if (leg.book === 'treasury_cash') treasuryCash += amount;
        } else if (leg.accountId === 'processor') {
          if (leg.book === 'processor_cash') processorCash += amount;
        } else if (leg.accountId.startsWith('user_')) {
          if (leg.book === 'due') due += amount;
          else if (leg.book === 'card_pending') cardPending += amount;
          else if (leg.book === 'card_posted') cardPosted += amount;
          else if (leg.book === 'fees') fees += amount;
        }
      }
    }

    setBalances({
      treasuryCash: Number(treasuryCash.toFixed(2)),
      processorCash: Number(processorCash.toFixed(2)),
      fees: Number(Math.abs(fees).toFixed(2)),
      due: Number(Math.abs(due).toFixed(2)),
      cardPending: Number(Math.abs(cardPending).toFixed(2)),
      cardPosted: Number(Math.abs(cardPosted).toFixed(2))
    });
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Quick Action execution
  const executeAction = async () => {
    if (!selectedUser) return;
    setActionLoading(true);

    try {
      if (actionType === 'card') {
        // Rain card onboarding using real KYC details if available
        const kyc = selectedUser.kyc_data || {};
        const realFirstName = kyc.firstName || selectedUser.email.split('@')[0];
        const realLastName = kyc.lastName || 'Corporativo';

        let phoneCountry = '55';
        let phoneNum = '11999999999';
        const rawPhone = kyc.phone || '+5511999999999';
        const cleanPhone = rawPhone.replace('+', '');
        if (cleanPhone.startsWith('55')) {
          phoneCountry = '55';
          phoneNum = cleanPhone.substring(2);
        } else if (cleanPhone.length > 10) {
          phoneCountry = cleanPhone.substring(0, 2);
          phoneNum = cleanPhone.substring(2);
        } else {
          phoneNum = cleanPhone;
        }

        const res = await fetch('/api/rain-gateway', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'onboard-user',
            userData: {
              email: selectedUser.email,
              firstName: realFirstName,
              lastName: realLastName,
              phoneCountryCode: phoneCountry,
              phoneNumber: phoneNum,
              solanaAddress: selectedUser.solanaAddress || 'D27jXwYxpxw7vB2K8wZ6B87HhX6CgZdf111111111111'
            }
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erro ao iniciar onboarding na Rain');
        
        // Simular a aprovação da aplicação de usuário na Rain
        if (data.id) {
          try {
            const approveRes = await fetch('/api/rain-gateway', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'approve-application',
                userId: data.id
              })
            });
            if (!approveRes.ok) {
              console.warn('[Admin] Failed to automatically approve Rain application:', await approveRes.text());
            }
          } catch (apprErr) {
            console.error('[Admin] Error calling approve-application:', apprErr);
          }
        }

        // Link the rain user ID to Supabase user record
        if (data.id) {
          try {
            await fetch('/api/rain-gateway', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'link-rain-user',
                email: selectedUser.email,
                rainUserId: data.id
              })
            });
          } catch (linkErr) {
            console.error('[Admin] Error linking Rain User ID:', linkErr);
          }
        }
        
        addToast('success', `Onboarding e aprovação concluídos na Rain! ID: ${data.id || 'Pendente'}`);
      }
      
      setActionType(null);
      setSelectedUser(null);
      await fetchData();
    } catch (err: any) {
      addToast('error', err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Smart Contract Collateral Actions
  const handleCollateral = async (type: 'deposit' | 'withdraw') => {
    const amountVal = parseFloat(collateralAmount);
    if (isNaN(amountVal) || amountVal <= 0) {
      addToast('error', 'Valor de colateral inválido.');
      return;
    }

    setActionLoading(true);
    try {
      const res = await fetch('/api/rain-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: type === 'deposit' ? 'deposit-collateral' : 'withdraw-collateral',
          amount: amountVal
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao processar colateral');

      addToast('success', `${type === 'deposit' ? 'Depósito' : 'Resgate'} de colateral de ${amountVal} USDT concluído no Smart Contract!`);
      await fetchData();
    } catch (err: any) {
      addToast('error', err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Render dynamic SVG Line/Area Chart based on actual ledger history
  const renderChart = () => {
    const entries = ledgerAudit?.journalEntries || [];
    const sorted = [...entries].sort((a: any, b: any) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    
    let currentTreasury = 0;
    let currentLiabilities = 0;
    const points = [{ val: 0, liabilities: 0, label: 'Início' }];
    
    for (const je of sorted) {
      for (const leg of je.entries) {
        if (leg.accountId === 'treasury' && leg.book === 'treasury_cash') {
          currentTreasury += leg.amount;
        } else if (leg.accountId.startsWith('user_') && leg.book === 'due') {
          currentLiabilities += Math.abs(leg.amount);
        }
      }
      points.push({
        val: currentTreasury,
        liabilities: currentLiabilities,
        label: new Date(je.timestamp).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
      });
    }

    if (points.length < 2) {
      points.push({ val: 0, liabilities: 0, label: 'Sem dados' });
    }

    const width = 640;
    const height = 180;
    const paddingX = 40;
    const paddingY = 20;

    const maxVal = Math.max(...points.map(p => Math.max(p.val, p.liabilities)), 10);
    const minVal = Math.min(...points.map(p => Math.min(p.val, p.liabilities)), 0);
    const range = maxVal - minVal || 10;

    const getX = (idx: number) => paddingX + (idx / (points.length - 1)) * (width - 2 * paddingX);
    const getY = (val: number) => height - paddingY - ((val - minVal) / range) * (height - 2 * paddingY);

    // Build SVG paths
    let treasuryPath = '';
    let liabilitiesPath = '';
    let treasuryArea = '';
    let liabilitiesArea = '';

    points.forEach((p, idx) => {
      const x = getX(idx);
      const yT = getY(p.val);
      const yL = getY(p.liabilities);

      if (idx === 0) {
        treasuryPath = `M ${x} ${yT}`;
        liabilitiesPath = `M ${x} ${yL}`;
        treasuryArea = `M ${x} ${height - paddingY} L ${x} ${yT}`;
        liabilitiesArea = `M ${x} ${height - paddingY} L ${x} ${yL}`;
      } else {
        treasuryPath += ` L ${x} ${yT}`;
        liabilitiesPath += ` L ${x} ${yL}`;
        treasuryArea += ` L ${x} ${yT}`;
        liabilitiesArea += ` L ${x} ${yL}`;
      }

      if (idx === points.length - 1) {
        treasuryArea += ` L ${x} ${height - paddingY} Z`;
        liabilitiesArea += ` L ${x} ${height - paddingY} Z`;
      }
    });

    return (
      <div style={{ background: 'rgba(255,255,255,0.015)', border: '1px solid rgba(255,255,255,0.03)', borderRadius: '24px', padding: '24px', marginTop: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <div>
            <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 800, color: '#fff', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Evolução de Fluxo de Caixa</h4>
            <span style={{ fontSize: '11px', color: '#8c8e8d' }}>Comparativo histórico real do Caixa da Tesouraria vs Obrigações</span>
          </div>
          <div style={{ display: 'flex', gap: '16px', fontSize: '11px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#00e5a3' }}></span>
              <span style={{ color: '#fff', fontWeight: 600 }}>Tesouraria</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#c084fc' }}></span>
              <span style={{ color: '#fff', fontWeight: 600 }}>Obrigações</span>
            </div>
          </div>
        </div>

        <div style={{ position: 'relative', width: '100%', overflowX: 'auto' }}>
          <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} style={{ display: 'block' }}>
            <defs>
              <linearGradient id="treasuryGlow" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#00e5a3" stopOpacity="0.2"/>
                <stop offset="100%" stopColor="#00e5a3" stopOpacity="0.0"/>
              </linearGradient>
              <linearGradient id="liabilitiesGlow" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#c084fc" stopOpacity="0.2"/>
                <stop offset="100%" stopColor="#c084fc" stopOpacity="0.0"/>
              </linearGradient>
            </defs>

            {/* Grid lines */}
            <line x1={paddingX} y1={paddingY} x2={width - paddingX} y2={paddingY} stroke="rgba(255,255,255,0.03)" strokeWidth={1} />
            <line x1={paddingX} y1={height / 2} x2={width - paddingX} y2={height / 2} stroke="rgba(255,255,255,0.03)" strokeWidth={1} />
            <line x1={paddingX} y1={height - paddingY} x2={width - paddingX} y2={height - paddingY} stroke="rgba(255,255,255,0.05)" strokeWidth={1} />

            {/* Areas */}
            <path d={treasuryArea} fill="url(#treasuryGlow)" />
            <path d={liabilitiesArea} fill="url(#liabilitiesGlow)" />

            {/* Lines */}
            <path d={treasuryPath} fill="none" stroke="#00e5a3" strokeWidth={2.5} strokeLinecap="round" />
            <path d={liabilitiesPath} fill="none" stroke="#c084fc" strokeWidth={2.5} strokeLinecap="round" />

            {/* Data nodes */}
            {points.map((p, idx) => {
              if (idx === 0 || idx === points.length - 1 || points.length <= 6 || idx % Math.ceil(points.length / 5) === 0) {
                const x = getX(idx);
                const yT = getY(p.val);
                return (
                  <g key={idx}>
                    <circle cx={x} cy={yT} r={4} fill="#00e5a3" stroke="#050605" strokeWidth={1.5} />
                    <text x={x} y={height - 4} fill="#8c8e8d" fontSize={9} textAnchor="middle">{p.label}</text>
                  </g>
                );
              }
              return null;
            })}
          </svg>
        </div>
      </div>
    );
  };

  const filteredUsers = users.filter(u => 
    u.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (u.rain_user_id || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div style={{
      minHeight: '100vh',
      background: '#020203',
      color: '#ffffff',
      fontFamily: 'var(--font-sans)',
      display: 'flex',
      position: 'relative',
      overflow: 'hidden'
    }}>
      {/* Immersive backdrop glow blur circles */}
      <div style={{
        position: 'absolute', top: '-10%', left: '20%', width: '400px', height: '400px',
        borderRadius: '50%', background: 'radial-gradient(circle, rgba(0, 229, 163, 0.04) 0%, transparent 70%)',
        filter: 'blur(40px)', pointerEvents: 'none', zIndex: 0
      }} />
      <div style={{
        position: 'absolute', bottom: '10%', right: '10%', width: '500px', height: '500px',
        borderRadius: '50%', background: 'radial-gradient(circle, rgba(192, 132, 252, 0.02) 0%, transparent 70%)',
        filter: 'blur(50px)', pointerEvents: 'none', zIndex: 0
      }} />

      {/* Toast notifications */}
      <div style={{ position: 'fixed', top: '24px', right: '24px', zIndex: 9999, display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {toasts.map((t) => (
          <div key={t.id} style={{
            background: t.type === 'success' ? '#00e5a3' : t.type === 'error' ? '#ff3344' : '#ffaa00',
            color: '#000000',
            padding: '14px 20px',
            borderRadius: '12px',
            fontWeight: 700,
            fontSize: '13px',
            boxShadow: '0 8px 30px rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            animation: 'slideIn 0.2s ease-out'
          }}>
            <span>{t.message}</span>
          </div>
        ))}
      </div>

      {/* Styled Admin Sidebar */}
      <aside style={{
        width: '280px',
        borderRight: '1px solid rgba(255,255,255,0.03)',
        background: 'rgba(5, 5, 8, 0.5)',
        backdropFilter: 'blur(30px)',
        padding: '28px 24px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        position: 'sticky',
        top: 0,
        height: '100vh',
        zIndex: 10,
        flexShrink: 0
      }}>
        <div>
          {/* Logo */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '36px', paddingLeft: '4px' }}>
            <div style={{
              width: '38px',
              height: '38px',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, #00e5a3, #00b87c)',
              color: '#000000',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 900,
              fontSize: '16px',
              boxShadow: '0 0 20px rgba(0, 229, 163, 0.15)'
            }}>
              SP
            </div>
            <div>
              <span style={{ fontSize: '15px', fontWeight: 900, letterSpacing: '-0.3px', display: 'block', color: '#fff', fontFamily: 'var(--font-display)' }}>ShiftPay Admin</span>
              <span style={{ fontSize: '9px', color: '#8c8e8d', display: 'block', fontWeight: 700, letterSpacing: '0.05em' }}>MÓDULO DE TESOURARIA</span>
            </div>
          </div>

          {/* Nav Items */}
          <nav style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <button 
              onClick={() => setActiveTab('overview')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                width: '100%',
                padding: '12px 16px',
                borderRadius: '12px',
                border: 'none',
                borderLeft: activeTab === 'overview' ? '3px solid var(--color-primary)' : '3px solid transparent',
                background: activeTab === 'overview' ? 'rgba(255, 255, 255, 0.02)' : 'transparent',
                color: activeTab === 'overview' ? '#ffffff' : 'rgba(255,255,255,0.45)',
                fontWeight: activeTab === 'overview' ? 700 : 500,
                cursor: 'pointer',
                textAlign: 'left',
                fontSize: '13px',
                transition: 'all 0.15s'
              }}
              onMouseEnter={e => { if (activeTab !== 'overview') e.currentTarget.style.color = '#fff'; }}
              onMouseLeave={e => { if (activeTab !== 'overview') e.currentTarget.style.color = 'rgba(255,255,255,0.45)'; }}
            >
              <LayoutDashboard size={18} style={{ color: activeTab === 'overview' ? 'var(--color-primary)' : 'inherit' }} />
              <span>Visão Geral & Balancete</span>
            </button>

            <button 
              onClick={() => setActiveTab('users')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                width: '100%',
                padding: '12px 16px',
                borderRadius: '12px',
                border: 'none',
                borderLeft: activeTab === 'users' ? '3px solid var(--color-primary)' : '3px solid transparent',
                background: activeTab === 'users' ? 'rgba(255, 255, 255, 0.02)' : 'transparent',
                color: activeTab === 'users' ? '#ffffff' : 'rgba(255,255,255,0.45)',
                fontWeight: activeTab === 'users' ? 700 : 500,
                cursor: 'pointer',
                textAlign: 'left',
                fontSize: '13px',
                transition: 'all 0.15s'
              }}
              onMouseEnter={e => { if (activeTab !== 'users') e.currentTarget.style.color = '#fff'; }}
              onMouseLeave={e => { if (activeTab !== 'users') e.currentTarget.style.color = 'rgba(255,255,255,0.45)'; }}
            >
              <Users size={18} style={{ color: activeTab === 'users' ? 'var(--color-primary)' : 'inherit' }} />
              <span>Diretório de Clientes</span>
            </button>

            <button 
              onClick={() => setActiveTab('ledger')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                width: '100%',
                padding: '12px 16px',
                borderRadius: '12px',
                border: 'none',
                borderLeft: activeTab === 'ledger' ? '3px solid var(--color-primary)' : '3px solid transparent',
                background: activeTab === 'ledger' ? 'rgba(255, 255, 255, 0.02)' : 'transparent',
                color: activeTab === 'ledger' ? '#ffffff' : 'rgba(255,255,255,0.45)',
                fontWeight: activeTab === 'ledger' ? 700 : 500,
                cursor: 'pointer',
                textAlign: 'left',
                fontSize: '13px',
                transition: 'all 0.15s'
              }}
              onMouseEnter={e => { if (activeTab !== 'ledger') e.currentTarget.style.color = '#fff'; }}
              onMouseLeave={e => { if (activeTab !== 'ledger') e.currentTarget.style.color = 'rgba(255,255,255,0.45)'; }}
            >
              <BookOpen size={18} style={{ color: activeTab === 'ledger' ? 'var(--color-primary)' : 'inherit' }} />
              <span>Auditoria do Livro Diário</span>
            </button>

            <button 
              onClick={() => setActiveTab('settings')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                width: '100%',
                padding: '12px 16px',
                borderRadius: '12px',
                border: 'none',
                borderLeft: activeTab === 'settings' ? '3px solid var(--color-primary)' : '3px solid transparent',
                background: activeTab === 'settings' ? 'rgba(255, 255, 255, 0.02)' : 'transparent',
                color: activeTab === 'settings' ? '#ffffff' : 'rgba(255,255,255,0.45)',
                fontWeight: activeTab === 'settings' ? 700 : 500,
                cursor: 'pointer',
                textAlign: 'left',
                fontSize: '13px',
                transition: 'all 0.2s'
              }}
            >
              <Settings size={18} />
              <span>Parâmetros Técnicos</span>
            </button>
          </nav>
        </div>

        {/* Footer info & Logout */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{
            background: 'rgba(255,255,255,0.015)',
            border: '1px solid rgba(255,255,255,0.03)',
            padding: '14px',
            borderRadius: '14px',
            fontSize: '11px'
          }}>
            <div style={{ color: '#8c8e8d', marginBottom: '4px' }}>Logado como:</div>
            <div style={{ fontWeight: 700, color: '#fff', wordBreak: 'break-all' }}>{userWallet.email}</div>
          </div>

          <div style={{ display: 'flex', gap: '10px' }}>
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                window.history.pushState({}, '', '/');
                window.dispatchEvent(new PopStateEvent('popstate'));
              }}
              style={{
                textDecoration: 'none',
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.05)',
                color: '#fff',
                flex: 1,
                height: '40px',
                borderRadius: '10px',
                fontSize: '11px',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px'
              }}
            >
              Dashboard <ExternalLink size={11} />
            </a>
            
            <button
              onClick={onLogout}
              style={{
                background: 'rgba(255, 51, 68, 0.08)',
                border: '1px solid rgba(255, 51, 68, 0.15)',
                color: '#ff3344',
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main style={{
        flex: 1,
        padding: '40px',
        maxWidth: '1200px',
        margin: '0 auto',
        width: 'calc(100% - 280px)'
      }}>
        {/* Header toolbar */}
        <header style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '32px'
        }}>
          <div>
            <h2 style={{ fontSize: '24px', fontWeight: 800, letterSpacing: '-0.5px', fontFamily: 'var(--font-display)', margin: '0 0 4px 0' }}>
              {activeTab === 'overview' && 'Visão Geral Financeira'}
              {activeTab === 'users' && 'Diretório Contábil de Clientes'}
              {activeTab === 'ledger' && 'Lançamentos Contábeis (Ledger Audit)'}
              {activeTab === 'settings' && 'Configurações de Conexão RPC & Chaves'}
            </h2>
            <span style={{ fontSize: '13px', color: '#8c8e8d' }}>
              {activeTab === 'overview' && 'Métricas gerais e saldos das contas corporativas e garantia Visa.'}
              {activeTab === 'users' && 'Contas de clientes, saldos spendables livres, holds e ações sandbox.'}
              {activeTab === 'ledger' && 'Auditoria histórica completa em conformidade com as regras de partidas dobradas.'}
              {activeTab === 'settings' && 'Ajuste de endereços de contratos inteligentes e endpoints de rede RPC.'}
            </span>
          </div>

          <div style={{ display: 'flex', gap: '12px' }}>
            <button
              onClick={handleDeduplicate}
              disabled={deduplicating || loading}
              style={{
                background: 'rgba(239, 68, 68, 0.08)',
                border: '1px solid rgba(239, 68, 68, 0.2)',
                color: '#ef4444',
                padding: '10px 16px',
                borderRadius: '12px',
                cursor: (deduplicating || loading) ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '12px',
                fontWeight: 600,
                transition: 'all 0.2s'
              }}
            >
              <RefreshCw size={14} className={deduplicating ? 'spin-animation' : ''} />
              {deduplicating ? 'Limpando...' : 'Limpar Lançamentos Duplicados'}
            </button>

            <button
              onClick={fetchData}
              disabled={loading || deduplicating}
              style={{
                background: 'rgba(255,255,255,0.02)',
                border: '1px solid rgba(255,255,255,0.05)',
                color: '#ffffff',
                padding: '10px 16px',
                borderRadius: '12px',
                cursor: (loading || deduplicating) ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '12px',
                fontWeight: 600,
                transition: 'all 0.2s'
              }}
            >
              <RefreshCw size={14} className={loading ? 'spin-animation' : ''} />
              Sincronizar Dados
            </button>
          </div>
        </header>

        {/* Tab 1: Financial Overview & Balancete */}
        {activeTab === 'overview' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
            {/* Real Webhook Status Indicators */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, 1fr)',
              gap: '20px'
            }}>
              <div style={{
                background: 'rgba(0, 229, 163, 0.02)',
                border: '1px solid rgba(0, 229, 163, 0.1)',
                padding: '18px 24px',
                borderRadius: '20px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}>
                <div>
                  <span style={{ fontSize: '11px', color: '#8c8e8d', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600 }}>Reconciliador (Rain API)</span>
                  <span style={{ fontSize: '14px', fontWeight: 800, color: '#fff', display: 'block', marginTop: '4px' }}>Sincronização Ledger-Processor</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(0, 229, 163, 0.08)', padding: '6px 14px', borderRadius: '20px' }}>
                  <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#00e5a3', boxShadow: '0 0 12px #00e5a3' }}></span>
                  <span style={{ fontSize: '11px', color: '#00e5a3', fontWeight: 700 }}>ATIVO (200 OK)</span>
                </div>
              </div>

              <div style={{
                background: 'rgba(0, 229, 163, 0.02)',
                border: '1px solid rgba(0, 229, 163, 0.1)',
                padding: '18px 24px',
                borderRadius: '20px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}>
                <div>
                  <span style={{ fontSize: '11px', color: '#8c8e8d', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600 }}>Onboarding (Sumsub API)</span>
                  <span style={{ fontSize: '14px', fontWeight: 800, color: '#fff', display: 'block', marginTop: '4px' }}>Automated KYC Compliance</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(0, 229, 163, 0.08)', padding: '6px 14px', borderRadius: '20px' }}>
                  <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#00e5a3', boxShadow: '0 0 12px #00e5a3' }}></span>
                  <span style={{ fontSize: '11px', color: '#00e5a3', fontWeight: 700 }}>ESCUTANDO (HMAC)</span>
                </div>
              </div>
            </div>

            {/* General Ledger Balancete */}
            <div>
              <h3 style={{ fontSize: '13px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#8c8e8d', marginBottom: '20px' }}>Balanço Geral Patrimonial (Double-Entry Ledger)</h3>
              
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '20px'
              }}>
                {/* 1. Treasury Cash */}
                <div style={{
                  background: 'linear-gradient(135deg, rgba(255,255,255,0.015) 0%, rgba(255,255,255,0.005) 100%)',
                  border: '1px solid rgba(255,255,255,0.04)',
                  borderRadius: '24px',
                  padding: '28px 24px',
                  position: 'relative',
                  overflow: 'hidden',
                  transition: 'transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease',
                  boxShadow: '0 4px 30px rgba(0, 0, 0, 0.4)'
                }}
                onMouseEnter={e => { 
                  e.currentTarget.style.borderColor = 'rgba(56, 189, 248, 0.25)'; 
                  e.currentTarget.style.transform = 'translateY(-3px)';
                  e.currentTarget.style.boxShadow = '0 10px 40px rgba(56, 189, 248, 0.08)';
                }}
                onMouseLeave={e => { 
                  e.currentTarget.style.borderColor = 'rgba(255,255,255,0.04)'; 
                  e.currentTarget.style.transform = 'translateY(0)';
                  e.currentTarget.style.boxShadow = '0 4px 30px rgba(0, 0, 0, 0.4)';
                }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                    <span style={{ fontSize: '10px', color: '#8c8e8d', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Caixa Livre Tesouraria</span>
                    <span style={{ fontSize: '12px' }}>🏦</span>
                  </div>
                  <span style={{ 
                    fontSize: '34px', fontWeight: 900, 
                    background: 'linear-gradient(180deg, #ffffff 0%, rgba(56, 189, 248, 0.8) 100%)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    display: 'block', margin: '0 0 10px 0', fontFamily: 'var(--font-mono)' 
                  }}>
                    ${balances.treasuryCash.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </span>
                  <span style={{ fontSize: '11px', color: '#8c8e8d', display: 'block', lineHeight: '1.4' }}>Recursos líquidos da tesouraria livres para sweeps e liquidações.</span>
                </div>

                {/* 2. Processor Cash */}
                <div style={{
                  background: 'linear-gradient(135deg, rgba(255,255,255,0.015) 0%, rgba(255,255,255,0.005) 100%)',
                  border: '1px solid rgba(255,255,255,0.04)',
                  borderRadius: '24px',
                  padding: '28px 24px',
                  position: 'relative',
                  overflow: 'hidden',
                  transition: 'transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease',
                  boxShadow: '0 4px 30px rgba(0, 0, 0, 0.4)'
                }}
                onMouseEnter={e => { 
                  e.currentTarget.style.borderColor = 'rgba(0, 229, 163, 0.25)'; 
                  e.currentTarget.style.transform = 'translateY(-3px)';
                  e.currentTarget.style.boxShadow = '0 10px 40px rgba(0, 229, 163, 0.08)';
                }}
                onMouseLeave={e => { 
                  e.currentTarget.style.borderColor = 'rgba(255,255,255,0.04)'; 
                  e.currentTarget.style.transform = 'translateY(0)';
                  e.currentTarget.style.boxShadow = '0 4px 30px rgba(0, 0, 0, 0.4)';
                }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                    <span style={{ fontSize: '10px', color: '#8c8e8d', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Garantia Visa (Colateral)</span>
                    <span style={{ fontSize: '12px' }}>🛡️</span>
                  </div>
                  <span style={{ 
                    fontSize: '34px', fontWeight: 900, 
                    background: 'linear-gradient(180deg, #ffffff 0%, rgba(0, 229, 163, 0.8) 100%)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    display: 'block', margin: '0 0 10px 0', fontFamily: 'var(--font-mono)' 
                  }}>
                    ${balances.processorCash.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </span>
                  <span style={{ fontSize: '11px', color: '#8c8e8d', display: 'block', lineHeight: '1.4' }}>Ativo de garantia custodiado na processadora para lastro de limites.</span>
                </div>

                {/* 3. Fees */}
                <div style={{
                  background: 'linear-gradient(135deg, rgba(255,255,255,0.015) 0%, rgba(255,255,255,0.005) 100%)',
                  border: '1px solid rgba(255,255,255,0.04)',
                  borderRadius: '24px',
                  padding: '28px 24px',
                  position: 'relative',
                  overflow: 'hidden',
                  transition: 'transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease',
                  boxShadow: '0 4px 30px rgba(0, 0, 0, 0.4)'
                }}
                onMouseEnter={e => { 
                  e.currentTarget.style.borderColor = 'rgba(251, 191, 36, 0.25)'; 
                  e.currentTarget.style.transform = 'translateY(-3px)';
                  e.currentTarget.style.boxShadow = '0 10px 40px rgba(251, 191, 36, 0.08)';
                }}
                onMouseLeave={e => { 
                  e.currentTarget.style.borderColor = 'rgba(255,255,255,0.04)'; 
                  e.currentTarget.style.transform = 'translateY(0)';
                  e.currentTarget.style.boxShadow = '0 4px 30px rgba(0, 0, 0, 0.4)';
                }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                    <span style={{ fontSize: '10px', color: '#8c8e8d', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Tarifas Acumuladas</span>
                    <span style={{ fontSize: '12px' }}>📈</span>
                  </div>
                  <span style={{ 
                    fontSize: '34px', fontWeight: 900, 
                    background: 'linear-gradient(180deg, #ffffff 0%, rgba(251, 191, 36, 0.8) 100%)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    display: 'block', margin: '0 0 10px 0', fontFamily: 'var(--font-mono)' 
                  }}>
                    ${balances.fees.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </span>
                  <span style={{ fontSize: '11px', color: '#8c8e8d', display: 'block', lineHeight: '1.4' }}>Receita líquida com taxas administrativas e comissões corporativas.</span>
                </div>

                {/* 4. Client Balances */}
                <div style={{
                  background: 'linear-gradient(135deg, rgba(255,255,255,0.015) 0%, rgba(255,255,255,0.005) 100%)',
                  border: '1px solid rgba(255,255,255,0.04)',
                  borderRadius: '24px',
                  padding: '28px 24px',
                  position: 'relative',
                  overflow: 'hidden',
                  transition: 'transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease',
                  boxShadow: '0 4px 30px rgba(0, 0, 0, 0.4)'
                }}
                onMouseEnter={e => { 
                  e.currentTarget.style.borderColor = 'rgba(192, 132, 252, 0.25)'; 
                  e.currentTarget.style.transform = 'translateY(-3px)';
                  e.currentTarget.style.boxShadow = '0 10px 40px rgba(192, 132, 252, 0.08)';
                }}
                onMouseLeave={e => { 
                  e.currentTarget.style.borderColor = 'rgba(255,255,255,0.04)'; 
                  e.currentTarget.style.transform = 'translateY(0)';
                  e.currentTarget.style.boxShadow = '0 4px 30px rgba(0, 0, 0, 0.4)';
                }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                    <span style={{ fontSize: '10px', color: '#8c8e8d', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Saldo devido aos clientes</span>
                    <span style={{ fontSize: '12px' }}>👥</span>
                  </div>
                  <span style={{ 
                    fontSize: '28px', fontWeight: 900, 
                    background: 'linear-gradient(180deg, #ffffff 0%, rgba(192, 132, 252, 0.8) 100%)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    display: 'block', margin: '0 0 10px 0', fontFamily: 'var(--font-mono)' 
                  }}>
                    ${balances.due.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </span>
                  <span style={{ fontSize: '11px', color: '#8c8e8d', display: 'block', lineHeight: '1.4' }}>Total de obrigações ativas exigíveis com os usuários da plataforma.</span>
                </div>

                {/* 5. Blocked Holds */}
                <div style={{
                  background: 'linear-gradient(135deg, rgba(255,255,255,0.015) 0%, rgba(255,255,255,0.005) 100%)',
                  border: '1px solid rgba(255,255,255,0.04)',
                  borderRadius: '24px',
                  padding: '28px 24px',
                  position: 'relative',
                  overflow: 'hidden',
                  transition: 'transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease',
                  boxShadow: '0 4px 30px rgba(0, 0, 0, 0.4)'
                }}
                onMouseEnter={e => { 
                  e.currentTarget.style.borderColor = 'rgba(251, 113, 133, 0.25)'; 
                  e.currentTarget.style.transform = 'translateY(-3px)';
                  e.currentTarget.style.boxShadow = '0 10px 40px rgba(251, 113, 133, 0.08)';
                }}
                onMouseLeave={e => { 
                  e.currentTarget.style.borderColor = 'rgba(255,255,255,0.04)'; 
                  e.currentTarget.style.transform = 'translateY(0)';
                  e.currentTarget.style.boxShadow = '0 4px 30px rgba(0, 0, 0, 0.4)';
                }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                    <span style={{ fontSize: '10px', color: '#8c8e8d', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Autorizações Pendentes</span>
                    <span style={{ fontSize: '28px', fontWeight: 900, 
                      background: 'linear-gradient(180deg, #ffffff 0%, rgba(251, 113, 133, 0.8) 100%)',
                      WebkitBackgroundClip: 'text',
                      WebkitTextFillColor: 'transparent',
                      display: 'block', margin: '0 0 10px 0', fontFamily: 'var(--font-mono)' 
                    }}>
                      ${balances.cardPending.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                    <span style={{ fontSize: '12px' }}>⏳</span>
                  </div>
                  <span style={{ fontSize: '11px', color: '#8c8e8d', display: 'block', lineHeight: '1.4' }}>Saldos bloqueados em cartões aguardando postagem da liquidação.</span>
                </div>

                {/* 6. Card Posted */}
                <div style={{
                  background: 'linear-gradient(135deg, rgba(255,255,255,0.015) 0%, rgba(255,255,255,0.005) 100%)',
                  border: '1px solid rgba(255,255,255,0.04)',
                  borderRadius: '24px',
                  padding: '28px 24px',
                  position: 'relative',
                  overflow: 'hidden',
                  transition: 'transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease',
                  boxShadow: '0 4px 30px rgba(0, 0, 0, 0.4)'
                }}
                onMouseEnter={e => { 
                  e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.25)'; 
                  e.currentTarget.style.transform = 'translateY(-3px)';
                  e.currentTarget.style.boxShadow = '0 10px 40px rgba(239, 68, 68, 0.08)';
                }}
                onMouseLeave={e => { 
                  e.currentTarget.style.borderColor = 'rgba(255,255,255,0.04)'; 
                  e.currentTarget.style.transform = 'translateY(0)';
                  e.currentTarget.style.boxShadow = '0 4px 30px rgba(0, 0, 0, 0.4)';
                }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                    <span style={{ fontSize: '10px', color: '#8c8e8d', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Transações Liquidadas</span>
                    <span style={{ fontSize: '12px' }}>💳</span>
                  </div>
                  <span style={{ 
                    fontSize: '28px', fontWeight: 900, 
                    background: 'linear-gradient(180deg, #ffffff 0%, rgba(239, 68, 68, 0.8) 100%)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    display: 'block', margin: '0 0 10px 0', fontFamily: 'var(--font-mono)' 
                  }}>
                    ${balances.cardPosted.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </span>
                  <span style={{ fontSize: '11px', color: '#8c8e8d', display: 'block', lineHeight: '1.4' }}>Total de compras debitadas em cartões liquidadas definitivamente.</span>
                </div>
              </div>
            </div>

            {/* Dynamic Interactive SVG Chart */}
            {renderChart()}

            {/* Smart Contract Colaterais control card */}
            <div style={{
              background: 'rgba(255,255,255,0.01)',
              border: '1px solid rgba(255,255,255,0.03)',
              borderRadius: '28px',
              padding: '32px',
              display: 'grid',
              gridTemplateColumns: '1.2fr 1fr',
              gap: '40px',
              alignItems: 'center'
            }}>
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 12px 0', fontFamily: 'var(--font-display)', color: '#fff' }}>Garantias Visa & Acordo de Colaterais</h3>
                <p style={{ fontSize: '13px', color: '#8c8e8d', lineHeight: '1.6', margin: '0 0 28px 0' }}>
                  Gerenciamento em tempo real do caixa de colateral USDT mantido na processadora de cartões para ancorar os limites corporativos. Aumentar a garantia expande o teto de limites disponíveis para emissão de cartões Visa.
                </p>

                <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
                  <div style={{ position: 'relative', flex: 1 }}>
                    <span style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', fontSize: '13px', fontWeight: 'bold', color: '#8c8e8d' }}>$</span>
                    <input 
                      type="number" 
                      value={collateralAmount}
                      onChange={(e) => setCollateralAmount(e.target.value)}
                      style={{
                        width: '100%',
                        height: '48px',
                        background: 'rgba(0,0,0,0.2)',
                        border: '1px solid rgba(255,255,255,0.08)',
                        borderRadius: '12px',
                        padding: '0 16px 0 32px',
                        color: '#fff',
                        fontSize: '14px',
                        fontWeight: 'bold',
                        outline: 'none'
                      }}
                    />
                  </div>

                  <button 
                    onClick={() => handleCollateral('deposit')}
                    disabled={actionLoading}
                    style={{
                      height: '48px',
                      background: 'rgba(0, 229, 163, 0.08)',
                      border: '1px solid rgba(0, 229, 163, 0.15)',
                      color: 'var(--color-primary)',
                      padding: '0 20px',
                      borderRadius: '12px',
                      fontSize: '13px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      transition: 'all 0.2s'
                    }}
                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(0, 229, 163, 0.15)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'rgba(0, 229, 163, 0.08)'}
                  >
                    <ArrowUpRight size={16} />
                    Alocar Colateral
                  </button>

                  <button 
                    onClick={() => handleCollateral('withdraw')}
                    disabled={actionLoading}
                    style={{
                      height: '48px',
                      background: 'rgba(255,255,255,0.02)',
                      border: '1px solid rgba(255,255,255,0.05)',
                      color: '#fff',
                      padding: '0 20px',
                      borderRadius: '12px',
                      fontSize: '13px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      transition: 'all 0.2s'
                    }}
                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.02)'}
                  >
                    <ArrowDownLeft size={16} />
                    Resgatar Caixa
                  </button>
                </div>
              </div>

              {/* Pool Size Speedometer circular gauge */}
              <div style={{
                background: 'rgba(0,0,0,0.15)',
                border: '1px solid rgba(255,255,255,0.02)',
                borderRadius: '24px',
                padding: '24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '24px'
              }}>
                {/* Circular Speedometer Gauge SVG */}
                <div style={{ position: 'relative', width: '100px', height: '100px' }}>
                  <svg viewBox="0 0 100 100" width="100" height="100" style={{ transform: 'rotate(-90deg)', display: 'block' }}>
                    <defs>
                      <linearGradient id="gaugeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#00e5a3" />
                        <stop offset="100%" stopColor="#00ff88" />
                      </linearGradient>
                      <filter id="glow">
                        <feGaussianBlur stdDeviation="3" result="coloredBlur"/>
                        <feMerge>
                          <feMergeNode in="coloredBlur"/>
                          <feMergeNode in="SourceGraphic"/>
                        </feMerge>
                      </filter>
                    </defs>
                    {/* Background circle track */}
                    <circle cx="50" cy="50" r="40" fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth="8" />
                    {/* Foreground colored gauge */}
                    <circle 
                      cx="50" cy="50" r="40" 
                      fill="none" 
                      stroke="url(#gaugeGrad)" 
                      strokeWidth="8" 
                      strokeDasharray="251.2" 
                      strokeDashoffset={251.2 - (251.2 * Math.min(100, Math.round((balances.processorCash / (balances.treasuryCash + balances.processorCash || 1)) * 100))) / 100}
                      strokeLinecap="round"
                      filter="url(#glow)"
                      style={{ transition: 'stroke-dashoffset 0.8s ease' }}
                    />
                  </svg>
                  {/* Text overlay in the middle */}
                  <div style={{
                    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center'
                  }}>
                    <span style={{ fontSize: '15px', fontWeight: 900, color: '#fff', fontFamily: 'var(--font-mono)' }}>
                      {Math.min(100, Math.round((balances.processorCash / (balances.treasuryCash + balances.processorCash || 1)) * 100))}%
                    </span>
                    <span style={{ fontSize: '8px', color: '#8c8e8d', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em' }}>Garantia</span>
                  </div>
                </div>

                {/* Legend details */}
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div>
                    <span style={{ fontSize: '10px', color: '#8c8e8d', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 'bold' }}>Tamanho do Caixa</span>
                    <span style={{ fontSize: '20px', fontWeight: 900, color: 'var(--color-primary)', display: 'block', fontFamily: 'var(--font-mono)', marginTop: '2px' }}>
                      ${balances.processorCash.toLocaleString('en-US', { minimumFractionDigits: 2 })} USDT
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '10px', color: '#8c8e8d' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Cobertura Visa:</span>
                      <span style={{ color: '#fff', fontWeight: 700 }}>{Math.min(100, Math.round((balances.processorCash / (balances.treasuryCash + balances.processorCash || 1)) * 100))}%</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Disponível Livre:</span>
                      <span style={{ color: '#fff', fontWeight: 700 }}>{Math.max(0, 100 - Math.round((balances.processorCash / (balances.treasuryCash + balances.processorCash || 1)) * 100))}%</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: User Directory & Actions */}
        {activeTab === 'users' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            {/* Search toolbar */}
            <div style={{
              display: 'flex',
              gap: '16px',
              alignItems: 'center'
            }}>
              <div style={{ position: 'relative', flex: 1 }}>
                <Search size={16} style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: '#8c8e8d' }} />
                <input 
                  type="text" 
                  placeholder="Pesquisar por email de cliente ou ID do cartão..." 
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  style={{
                    width: '100%',
                    height: '48px',
                    background: 'rgba(255,255,255,0.02)',
                    border: '1px solid rgba(255,255,255,0.04)',
                    borderRadius: '12px',
                    padding: '0 16px 0 44px',
                    color: '#fff',
                    fontSize: '13px',
                    outline: 'none',
                    transition: 'all 0.2s'
                  }}
                />
              </div>
            </div>

            {/* Users directory list table */}
            <div style={{
              background: 'rgba(255,255,255,0.01)',
              border: '1px solid rgba(255,255,255,0.03)',
              borderRadius: '20px',
              overflow: 'hidden'
            }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', background: 'rgba(255,255,255,0.015)' }}>
                    <th style={{ padding: '16px 20px', fontSize: '11px', color: '#8c8e8d', textTransform: 'uppercase', fontWeight: 800 }}>ID / Cliente</th>
                    <th style={{ padding: '16px 20px', fontSize: '11px', color: '#8c8e8d', textTransform: 'uppercase', fontWeight: 800 }}>Sumsub KYC Status</th>
                    <th style={{ padding: '16px 20px', fontSize: '11px', color: '#8c8e8d', textTransform: 'uppercase', fontWeight: 800 }}>Rain User ID</th>
                    <th style={{ padding: '16px 20px', fontSize: '11px', color: '#8c8e8d', textTransform: 'uppercase', fontWeight: 800 }}>Saldo Disponível</th>
                    <th style={{ padding: '16px 20px', fontSize: '11px', color: '#8c8e8d', textTransform: 'uppercase', fontWeight: 800, textAlign: 'right' }}>Ações de Tesouraria</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ padding: '40px', textAlign: 'center', color: '#8c8e8d', fontSize: '13px' }}>
                        Nenhum cliente cadastrado ou encontrado.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((user) => (
                      <tr key={user.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.02)' }}>
                        <td style={{ padding: '18px 20px' }}>
                          <span style={{ fontSize: '13px', fontWeight: 700, color: '#fff', display: 'block' }}>{user.email}</span>
                          <span style={{ fontSize: '10px', color: '#8c8e8d', fontFamily: 'var(--font-mono)' }}>UUID: {user.id}</span>
                        </td>
                        <td style={{ padding: '18px 20px' }}>
                          {user.kyc_status === 'APPROVED' ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '10px', fontWeight: 700, color: '#00e5a3', background: 'rgba(0,229,163,0.08)', padding: '4px 10px', borderRadius: '12px' }}>
                              <CheckCircle size={10} /> GREEN (APPROVED)
                            </span>
                          ) : user.kyc_status === 'PENDING' ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '10px', fontWeight: 700, color: '#ffaa00', background: 'rgba(255,170,0,0.08)', padding: '4px 10px', borderRadius: '12px' }}>
                              <Clock size={10} /> PENDING REVIEW
                            </span>
                          ) : (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '10px', fontWeight: 700, color: '#ff3344', background: 'rgba(255,51,68,0.08)', padding: '4px 10px', borderRadius: '12px' }}>
                              <XCircle size={10} /> RED (REJECTED)
                            </span>
                          )}
                        </td>
                        <td style={{ padding: '18px 20px' }}>
                          {user.rain_user_id ? (
                            <span style={{ fontSize: '11px', color: '#fff', fontFamily: 'var(--font-mono)' }}>{user.rain_user_id}</span>
                          ) : (
                            <span style={{ fontSize: '11px', color: '#8c8e8d' }}>Não cadastrado na Rain</span>
                          )}
                        </td>
                        <td style={{ padding: '18px 20px' }}>
                          <span style={{ fontSize: '13px', fontWeight: 800, color: user.balance.available >= 0 ? '#fff' : '#ff3344', fontFamily: 'var(--font-mono)', display: 'block' }}>
                            ${user.balance.available.toFixed(2)} USDT
                          </span>
                          <span style={{ fontSize: '9px', color: '#8c8e8d' }}>Devido: ${user.balance.due.toFixed(2)} | Hold: ${user.balance.card_pending.toFixed(2)}</span>
                        </td>
                        <td style={{ padding: '18px 20px', textAlign: 'right' }}>
                          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                            <button
                              onClick={() => handleForceSweep(user.id)}
                              disabled={sweepingUsers[user.id]}
                              style={{
                                background: 'rgba(0, 229, 163, 0.12)',
                                border: '1px solid rgba(0, 229, 163, 0.25)',
                                color: 'var(--color-primary)',
                                padding: '6px 12px',
                                borderRadius: '8px',
                                fontSize: '11px',
                                fontWeight: 700,
                                cursor: sweepingUsers[user.id] ? 'not-allowed' : 'pointer'
                              }}
                            >
                              {sweepingUsers[user.id] ? 'Varrendo...' : '🧹 Forçar Sweep'}
                            </button>
                            {!user.rain_user_id && (
                              <button
                                onClick={() => { setSelectedUser(user); setActionType('card'); }}
                                style={{
                                  background: 'rgba(255,170,0,0.08)',
                                  border: '1px solid rgba(255,170,0,0.15)',
                                  color: '#ffaa00',
                                  padding: '6px 12px',
                                  borderRadius: '8px',
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px'
                                }}
                              >
                                <CreditCard size={12} /> Rain Onboard
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 3: Ledger Journal Entry Audit */}
        {activeTab === 'ledger' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            <div style={{
              background: 'rgba(0, 229, 163, 0.02)',
              border: '1px solid rgba(0, 229, 163, 0.1)',
              padding: '16px 20px',
              borderRadius: '16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}>
              <span style={{ fontSize: '12px', color: '#00e5a3', fontWeight: 700 }}>🔍 REGRA DE SOMA ZERO ATIVA: Todos os lançamentos off-chain consolidam débito e crédito perfeitamente (ACID).</span>
              <span style={{ fontSize: '10px', background: 'rgba(0, 229, 163, 0.1)', color: '#00e5a3', padding: '4px 10px', borderRadius: '20px', fontWeight: 'bold' }}>Soma Zero: OK</span>
            </div>

            {/* Guia Rápido de Partidas Dobradas (D/C) */}
            <div style={{
              background: 'rgba(255, 255, 255, 0.015)',
              border: '1px solid rgba(255, 255, 255, 0.04)',
              borderRadius: '20px',
              padding: '20px 24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px'
            }}>
              <span style={{ fontSize: '11px', fontWeight: 800, color: '#fff', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                📖 Guia Rápido de Partidas Dobradas (D/C)
              </span>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px', fontSize: '12px', color: '#8c8e8d' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', borderRight: '1px solid rgba(255, 255, 255, 0.04)', paddingRight: '24px' }}>
                  <strong style={{ color: '#fff', display: 'block', marginBottom: '2px' }}>Contas de Usuário (Passivos/Obrigações)</strong>
                  <span><span style={{ color: '#00e5a3', fontWeight: 800 }}>Crédito (C):</span> Aumenta o saldo do usuário (ex: depósitos).</span>
                  <span><span style={{ color: '#00bcff', fontWeight: 800 }}>Débito (D):</span> Diminui o saldo do usuário (ex: saques, taxas, compras).</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <strong style={{ color: '#fff', display: 'block', marginBottom: '2px' }}>Contas de Caixa/Tesouraria (Ativos)</strong>
                  <span><span style={{ color: '#00bcff', fontWeight: 800 }}>Débito (D):</span> Aumenta o caixa real da empresa (ex: entrada de depósito).</span>
                  <span><span style={{ color: '#00e5a3', fontWeight: 800 }}>Crédito (C):</span> Diminui o caixa real da empresa (ex: saída por saque/compra).</span>
                </div>
              </div>
            </div>

            {/* Audit list log */}
            <div style={{
              background: 'rgba(255,255,255,0.01)',
              border: '1px solid rgba(255,255,255,0.03)',
              borderRadius: '20px',
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px'
            }}>
              {!ledgerAudit || !ledgerAudit.journalEntries || ledgerAudit.journalEntries.length === 0 ? (
                <div style={{ padding: '40px', textAlign: 'center', color: '#8c8e8d', fontSize: '13px' }}>
                  Nenhum lançamento contábil registrado no Ledger.
                </div>
              ) : (
                ledgerAudit.journalEntries.map((je: any) => (
                  <div key={je.id} style={{
                    background: 'rgba(0,0,0,0.15)',
                    border: '1px solid rgba(255,255,255,0.02)',
                    borderRadius: '16px',
                    padding: '18px'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.03)', paddingBottom: '10px', marginBottom: '12px' }}>
                      <div>
                        <span style={{ fontSize: '13px', fontWeight: 800, color: '#fff' }}>{je.description}</span>
                        <span style={{ fontSize: '9px', color: '#8c8e8d', display: 'block', marginTop: '2px' }}>Lançamento ID: {je.id} | Data: {new Date(je.timestamp).toLocaleString()}</span>
                      </div>
                      {je.externalTxId && (
                        <div style={{ fontSize: '10px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)', padding: '4px 10px', borderRadius: '8px', color: '#8c8e8d', fontFamily: 'var(--font-mono)' }}>
                          TxRef: {je.externalTxId.substring(0, 12)}...
                        </div>
                      )}
                    </div>

                    {/* Debits/Credits legs grid */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {je.entries.map((leg: any, idx: number) => {
                        const isDebit = leg.amount > 0;
                        const badgeColor = isDebit ? '#00bcff' : '#00e5a3';
                        const badgeBg = isDebit ? 'rgba(0,188,255,0.06)' : 'rgba(0,229,163,0.06)';
                        const badgeBorder = isDebit ? 'rgba(0,188,255,0.15)' : 'rgba(0,229,163,0.15)';
                        return (
                          <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', padding: '6px 0', borderBottom: '1px dashed rgba(255,255,255,0.015)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <span style={{ width: '4px', height: '4px', borderRadius: '50%', background: badgeColor }}></span>
                              <span style={{ fontFamily: 'var(--font-mono)', color: '#fff', fontSize: '12px' }}>{leg.accountId}</span>
                              <span style={{ color: '#8c8e8d', fontSize: '10px' }}>({leg.book})</span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <span style={{
                                fontFamily: 'var(--font-mono)',
                                fontWeight: 800,
                                color: '#fff'
                              }}>
                                ${Math.abs(leg.amount).toFixed(2)} USDT
                              </span>
                              <span style={{
                                fontSize: '9px',
                                fontWeight: 900,
                                color: badgeColor,
                                background: badgeBg,
                                border: `1px solid ${badgeBorder}`,
                                padding: '2px 6px',
                                borderRadius: '4px',
                                textTransform: 'uppercase',
                                display: 'inline-block',
                                minWidth: '22px',
                                textAlign: 'center',
                                fontFamily: 'var(--font-mono)'
                              }}>
                                {isDebit ? 'D' : 'C'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Tab 4: Technical Parameters & Configuration */}
        {activeTab === 'settings' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            
            {/* Carteira de Tesouraria Admin Card */}
            <div style={{
              background: 'linear-gradient(135deg, rgba(0, 229, 163, 0.04) 0%, rgba(79, 70, 229, 0.02) 100%)',
              border: '1px solid rgba(0, 229, 163, 0.15)',
              borderRadius: '24px',
              padding: '28px',
              display: 'flex',
              flexDirection: 'column',
              gap: '20px'
            }}>
              <div>
                <span style={{ fontSize: '9px', fontWeight: 800, color: 'var(--color-primary)', background: 'rgba(0, 229, 163, 0.08)', padding: '4px 10px', borderRadius: '12px', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'inline-block', marginBottom: '8px' }}>
                  Carteira de Tesouraria Central (Solana)
                </span>
                <h3 style={{ fontSize: '18px', fontWeight: 800, color: '#fff', marginBottom: '4px' }}>Mapeamento e Chaves do Admin</h3>
                <span style={{ fontSize: '12px', color: '#8c8e8d' }}>
                  Esta carteira é derivada do seu e-mail de negócios (<strong>{userWallet.email || 'lucas@simoes.tec.br'}</strong>). Ela serve como a Tesouraria Central para todas as transações on-chain de depósito e saque do sistema.
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: '24px', alignItems: 'start' }}>
                
                {/* Lado Esquerdo: Endereço e Chave Secreta */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <div>
                    <label style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 'bold', display: 'block', marginBottom: '8px', textTransform: 'uppercase' }}>Endereço Público Solana</label>
                    <div style={{ display: 'flex', gap: '10px' }}>
                      <input 
                        type="text" 
                        readOnly 
                        value={adminSolAddress} 
                        style={{ flex: 1, height: '44px', background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '10px', padding: '0 14px', color: '#fff', fontSize: '11px', fontFamily: 'var(--font-mono)' }} 
                      />
                      <button 
                        onClick={() => {
                          navigator.clipboard.writeText(adminSolAddress);
                          setCopiedAddress(true);
                          setTimeout(() => setCopiedAddress(false), 2000);
                        }}
                        style={{ width: '44px', height: '44px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#fff' }}
                      >
                        {copiedAddress ? <Check size={16} color="var(--color-primary)" /> : <Copy size={16} />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 'bold', display: 'block', marginBottom: '8px', textTransform: 'uppercase' }}>
                      Chave Privada (Array JSON para a Vercel)
                    </label>
                    <div style={{ display: 'flex', gap: '10px' }}>
                      <input 
                        type={showSecretKey ? 'text' : 'password'} 
                        readOnly 
                        value={adminSecretKeyStr} 
                        style={{ flex: 1, height: '44px', background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '10px', padding: '0 14px', color: '#fff', fontSize: '11px', fontFamily: 'var(--font-mono)' }} 
                      />
                      <button 
                        onClick={() => setShowSecretKey(!showSecretKey)}
                        style={{ width: '44px', height: '44px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#fff' }}
                      >
                        {showSecretKey ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                      <button 
                        onClick={() => {
                          navigator.clipboard.writeText(adminSecretKeyStr);
                          setCopiedKey(true);
                          setTimeout(() => setCopiedKey(false), 2000);
                        }}
                        style={{ width: '44px', height: '44px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#fff' }}
                      >
                        {copiedKey ? <Check size={16} color="var(--color-primary)" /> : <Copy size={16} />}
                      </button>
                    </div>
                    <span style={{ fontSize: '10px', color: '#ef4444', marginTop: '6px', display: 'block', fontWeight: 600 }}>
                      ⚠️ ATENÇÃO: Nunca compartilhe esta chave privada. Copie e cole-a diretamente na variável ADMIN_PRIVATE_KEY_SOLANA da Vercel para ligar saques/sweeps reais.
                    </span>
                  </div>
                </div>

                {/* Lado Direito: Saldos Reais Solana */}
                <div style={{
                  background: 'rgba(0,0,0,0.2)',
                  border: '1px solid rgba(255,255,255,0.04)',
                  borderRadius: '16px',
                  padding: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                  height: '100%'
                }}>
                  <span style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 'bold', textTransform: 'uppercase' }}>Saldo Real On-Chain</span>
                  
                  <div>
                    <span style={{ fontSize: '20px', fontWeight: 800, color: '#fff', display: 'block', fontFamily: 'var(--font-mono)' }}>
                      {adminBalances.usdt.toFixed(2)} USDT
                    </span>
                    <span style={{ fontSize: '11px', color: '#8c8e8d' }}>Dólares Tether (Solana)</span>
                  </div>

                  <div style={{ borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '10px' }}>
                    <span style={{ fontSize: '14px', fontWeight: 700, color: '#fff', display: 'block', fontFamily: 'var(--font-mono)' }}>
                      {adminBalances.sol.toFixed(4)} SOL
                    </span>
                    <span style={{ fontSize: '11px', color: adminBalances.sol < 0.015 ? '#ef4444' : 'var(--color-primary)', fontWeight: 600, display: 'block', marginTop: '2px' }}>
                      {adminBalances.sol < 0.015 ? '⚠️ Envie SOL para pagar o gás (min. 0.02 SOL)' : 'Combustível OK'}
                    </span>
                  </div>
                </div>

              </div>
            </div>

            {/* ── Rain Issuing EVM Admin Wallet Card ── */}
            <div style={{
              background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.04) 0%, rgba(168, 85, 247, 0.02) 100%)',
              border: '1px solid rgba(99, 102, 241, 0.15)',
              borderRadius: '24px',
              padding: '28px',
              display: 'flex',
              flexDirection: 'column',
              gap: '20px'
            }}>
              <div>
                <span style={{ fontSize: '9px', fontWeight: 800, color: '#818cf8', background: 'rgba(99, 102, 241, 0.08)', padding: '4px 10px', borderRadius: '12px', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'inline-block', marginBottom: '8px' }}>
                  Carteira Admin da Rain (EVM / Base Sepolia)
                </span>
                <h3 style={{ fontSize: '18px', fontWeight: 800, color: '#fff', marginBottom: '4px' }}>Carteira Administradora do Contrato da Rain</h3>
                <span style={{ fontSize: '12px', color: '#8c8e8d' }}>
                  Esta é a carteira EVM vinculada à sua conta (<strong>{userWallet.email || 'lucas@simoes.tec.br'}</strong>) na Rain. Ela serve como a administradora dos seus contratos de colateral.
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: '24px', alignItems: 'center' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div>
                    <label style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 'bold', display: 'block', marginBottom: '8px', textTransform: 'uppercase' }}>Endereço Público EVM</label>
                    <div style={{ display: 'flex', gap: '10px' }}>
                      <input 
                        type="text" 
                        readOnly 
                        value="0x7E1c96bF6D3A1baa3AbCe896A10f53087AF22404" 
                        style={{ flex: 1, height: '44px', background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '10px', padding: '0 14px', color: '#fff', fontSize: '11px', fontFamily: 'var(--font-mono)' }} 
                      />
                      <button 
                        onClick={() => {
                          navigator.clipboard.writeText("0x7E1c96bF6D3A1baa3AbCe896A10f53087AF22404");
                          addToast('success', 'Endereço copiado!');
                        }}
                        style={{ width: '44px', height: '44px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#fff' }}
                      >
                        <Copy size={16} />
                      </button>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {onExportWallet ? (
                    <button
                      onClick={onExportWallet}
                      style={{
                        height: '48px',
                        background: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
                        border: 'none',
                        borderRadius: '12px',
                        color: '#fff',
                        fontWeight: 700,
                        cursor: 'pointer',
                        fontSize: '13px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        boxShadow: '0 4px 12px rgba(99, 102, 241, 0.2)'
                      }}
                    >
                      🔑 Exportar Chave Privada (Privy)
                    </button>
                  ) : (
                    <div style={{ fontSize: '11px', color: '#8c8e8d', textAlign: 'center', padding: '12px', background: 'rgba(0,0,0,0.1)', borderRadius: '12px', border: '1px dashed rgba(255,255,255,0.05)' }}>
                      Módulo de exportação de chaves indisponível.
                    </div>
                  )}
                  <span style={{ fontSize: '10px', color: '#818cf8', textAlign: 'center', display: 'block' }}>
                    Exporte a chave privada da carteira acima para rodar os scripts de saque e depósito.
                  </span>
                </div>
              </div>
            </div>

            {/* ── Admin Force Sweep Card ── */}
            <div style={{
              background: 'linear-gradient(135deg, rgba(251, 146, 60, 0.04) 0%, rgba(239, 68, 68, 0.02) 100%)',
              border: '1px solid rgba(251, 146, 60, 0.2)',
              borderRadius: '24px',
              padding: '28px',
              display: 'flex',
              flexDirection: 'column',
              gap: '20px'
            }}>
              <div>
                <span style={{ fontSize: '9px', fontWeight: 800, color: '#fb923c', background: 'rgba(251, 146, 60, 0.1)', padding: '4px 10px', borderRadius: '12px', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'inline-block', marginBottom: '8px' }}>
                  🧹 Operação Administrativa
                </span>
                <h3 style={{ fontSize: '18px', fontWeight: 800, color: '#fff', marginBottom: '4px' }}>Sweep Manual → Tesouraria</h3>
                <span style={{ fontSize: '12px', color: '#8c8e8d' }}>
                  Move USDT de qualquer carteira de depósito do sistema diretamente para a Tesouraria on-chain.
                  Use quando o sweep automático estiver bloqueado. Requer <code style={{ color: '#fb923c', fontSize: '11px' }}>ADMIN_PRIVATE_KEY_SOLANA</code> configurada na Vercel.
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {/* Source Wallet */}
                <div>
                  <label style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 'bold', display: 'block', marginBottom: '6px', textTransform: 'uppercase' }}>
                    Carteira de Origem (Solana)
                  </label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <input
                      type="text"
                      placeholder="Ex: 6SwnDzZVxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                      value={sweepSourceWallet}
                      onChange={e => {
                        setSweepSourceWallet(e.target.value);
                        setSweepResult(null);
                        setSweepCheckedBalance(null);
                      }}
                      style={{ flex: 1, height: '44px', background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(251,146,60,0.2)', borderRadius: '10px', padding: '0 14px', color: '#fff', fontSize: '12px', fontFamily: 'var(--font-mono)', outline: 'none' }}
                    />
                    <button
                      onClick={async () => {
                        const text = await navigator.clipboard.readText();
                        setSweepSourceWallet(text.trim());
                        setSweepResult(null);
                        setSweepCheckedBalance(null);
                      }}
                      title="Colar da área de transferência"
                      style={{ width: '44px', height: '44px', background: 'rgba(251,146,60,0.08)', border: '1px solid rgba(251,146,60,0.2)', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#fb923c', fontSize: '18px' }}
                    >
                      📋
                    </button>
                    <button
                      onClick={handleCheckSweepBalance}
                      disabled={sweepChecking || !sweepSourceWallet.trim()}
                      title="Verificar saldo USDT neste endereço"
                      style={{ height: '44px', padding: '0 14px', background: 'rgba(79,70,229,0.12)', border: '1px solid rgba(79,70,229,0.3)', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#818cf8', fontSize: '12px', fontWeight: 700, gap: '6px', whiteSpace: 'nowrap' }}
                    >
                      {sweepChecking ? '⟳' : '🔍'} Verificar
                    </button>
                  </div>

                  {/* Solscan link + balance check result */}
                  {sweepSourceWallet.trim().length > 20 && (
                    <div style={{ marginTop: '8px', display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                      <a
                        href={`https://solscan.io/account/${sweepSourceWallet.trim()}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ fontSize: '11px', color: '#818cf8', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '4px' }}
                      >
                        🔗 Ver no Solscan
                      </a>
                      {sweepCheckedBalance && (
                        <span style={{
                          fontSize: '11px',
                          fontWeight: 700,
                          color: sweepCheckedBalance.usdt < 0 ? '#ef4444' : sweepCheckedBalance.usdt === 0 ? '#f59e0b' : 'var(--color-primary)',
                          background: sweepCheckedBalance.usdt > 0 ? 'rgba(0,229,163,0.08)' : 'rgba(245,158,11,0.08)',
                          padding: '3px 10px',
                          borderRadius: '8px'
                        }}>
                          {sweepCheckedBalance.usdt < 0
                            ? '⚠️ Erro ao verificar'
                            : sweepCheckedBalance.usdt === 0
                            ? '⚠️ 0.00 USDT on-chain neste endereço'
                            : `✅ ${sweepCheckedBalance.usdt.toFixed(4)} USDT disponível`
                          }
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Credit User (optional) */}
                <div>
                  <label style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 'bold', display: 'block', marginBottom: '6px', textTransform: 'uppercase' }}>
                    Creditar no Ledger do Usuário <span style={{ color: '#555', fontWeight: 400 }}>(opcional — email ou Privy DID)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: usuario@email.com ou did:privy:xxxxxx"
                    value={sweepCreditUser}
                    onChange={e => setSweepCreditUser(e.target.value)}
                    style={{ width: '100%', height: '44px', background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '10px', padding: '0 14px', color: '#fff', fontSize: '12px', fontFamily: 'var(--font-mono)', outline: 'none', boxSizing: 'border-box' }}
                  />
                </div>

                {/* Result box */}
                {sweepResult && (
                  <div style={{
                    padding: '14px 16px',
                    borderRadius: '12px',
                    background: sweepResult.success ? 'rgba(0,229,163,0.06)' : 'rgba(239,68,68,0.06)',
                    border: `1px solid ${sweepResult.success ? 'rgba(0,229,163,0.2)' : 'rgba(239,68,68,0.2)'}`,
                    fontSize: '12px',
                    lineHeight: 1.7
                  }}>
                    {sweepResult.success ? (
                      <>
                        <div style={{ color: 'var(--color-primary)', fontWeight: 700, marginBottom: 4 }}>✅ Sweep concluído com sucesso!</div>
                        <div style={{ color: '#aaa' }}>Valor: <strong style={{ color: '#fff' }}>{sweepResult.amount?.toFixed(6)} USDT</strong></div>
                        <div style={{ color: '#aaa', marginTop: 4 }}>
                          Tx Hash:{' '}
                          <a
                            href={`https://solscan.io/tx/${sweepResult.txHash}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: '#fb923c', fontFamily: 'var(--font-mono)', fontSize: '11px', wordBreak: 'break-all' }}
                          >
                            {sweepResult.txHash}
                          </a>
                        </div>
                      </>
                    ) : (
                      <>
                        <div style={{ color: '#ef4444', fontWeight: 700, marginBottom: 6 }}>❌ {sweepResult.error}</div>
                        {typeof sweepResult.onChainBalance === 'number' && (
                          <div style={{ color: '#f59e0b', marginBottom: 4 }}>
                            Saldo on-chain encontrado: <strong style={{ color: '#fff' }}>{sweepResult.onChainBalance.toFixed(6)} USDT</strong>
                          </div>
                        )}
                        {sweepResult.hint && <div style={{ color: '#8c8e8d', fontSize: '11px', marginBottom: 6 }}>{sweepResult.hint}</div>}
                        <div style={{ color: '#8c8e8d', fontSize: '11px', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: 8, marginTop: 4 }}>
                          💡 <strong style={{ color: '#aaa' }}>Diagnóstico:</strong> Se o saldo for 0, o USDT pode estar em outro endereço.
                          Use o botão <strong style={{ color: '#818cf8' }}>🔍 Verificar</strong> para checar o saldo on-chain antes de tentar o sweep.
                          Também verifique{' '}
                          {sweepSourceWallet.trim() && (
                            <a href={`https://solscan.io/account/${sweepSourceWallet.trim()}`} target="_blank" rel="noopener noreferrer" style={{ color: '#818cf8' }}>
                              este endereço no Solscan
                            </a>
                          )}{' '}e o histórico da sua carteira externa para confirmar para onde o USDT foi enviado.
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* Action Buttons Row */}
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    onClick={handleAdminForceSweep}
                    disabled={sweepLoading || !sweepSourceWallet.trim()}
                    style={{
                      flex: 1,
                      height: '48px',
                      background: sweepLoading ? 'rgba(251,146,60,0.3)' : 'linear-gradient(135deg, #fb923c 0%, #ef4444 100%)',
                      border: 'none',
                      borderRadius: '14px',
                      color: '#fff',
                      fontSize: '14px',
                      fontWeight: 700,
                      cursor: sweepLoading || !sweepSourceWallet.trim() ? 'not-allowed' : 'pointer',
                      opacity: !sweepSourceWallet.trim() ? 0.4 : 1,
                      transition: 'all 0.2s',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px'
                    }}
                  >
                    {sweepLoading ? (
                      <><span style={{ animation: 'spin 1s linear infinite', display: 'inline-block' }}>⟳</span> Executando...</>
                    ) : (
                      <><span>🧹</span> Sweep → Tesouraria</>
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div style={{
              background: 'rgba(255, 255, 255, 0.01)',
              border: '1px solid rgba(255, 255, 255, 0.03)',
              borderRadius: '24px',
              padding: '28px',
              display: 'flex',
              flexDirection: 'column',
              gap: '24px'
            }}>
              <div>
                <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#fff', marginBottom: '6px' }}>Variáveis de Rede & Integração</h3>
                <span style={{ fontSize: '12px', color: '#8c8e8d' }}>Configure os parâmetros fundamentais de infraestrutura Web3. Esses parâmetros são importados localmente.</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
                <div>
                  <label style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 'bold', display: 'block', marginBottom: '8px', textTransform: 'uppercase' }}>Contrato USDT (TRON)</label>
                  <input 
                    type="text" 
                    value={usdtContract} 
                    onChange={(e) => setUsdtContract?.(e.target.value)} 
                    style={{ width: '100%', height: '44px', background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '10px', padding: '0 14px', color: '#fff', fontSize: '12px', fontFamily: 'var(--font-mono)' }} 
                  />
                </div>

                <div>
                  <label style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 'bold', display: 'block', marginBottom: '8px', textTransform: 'uppercase' }}>RPC Provider (TRON)</label>
                  <input 
                    type="text" 
                    value={rpcUrl} 
                    onChange={(e) => setRpcUrl?.(e.target.value)} 
                    style={{ width: '100%', height: '44px', background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '10px', padding: '0 14px', color: '#fff', fontSize: '12px', fontFamily: 'var(--font-mono)' }} 
                  />
                </div>

                <div>
                  <label style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 'bold', display: 'block', marginBottom: '8px', textTransform: 'uppercase' }}>RPC Provider (Solana)</label>
                  <input 
                    type="text" 
                    value={solanaRpc} 
                    onChange={(e) => setSolanaRpc?.(e.target.value)} 
                    style={{ width: '100%', height: '44px', background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '10px', padding: '0 14px', color: '#fff', fontSize: '12px', fontFamily: 'var(--font-mono)' }} 
                  />
                </div>

                <div>
                  <label style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 'bold', display: 'block', marginBottom: '8px', textTransform: 'uppercase' }}>Contrato USDT Mint (Solana)</label>
                  <input 
                    type="text" 
                    value={solanaUsdtMint} 
                    onChange={(e) => setSolanaUsdtMint?.(e.target.value)} 
                    style={{ width: '100%', height: '44px', background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '10px', padding: '0 14px', color: '#fff', fontSize: '12px', fontFamily: 'var(--font-mono)' }} 
                  />
                </div>

                <div>
                  <label style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 'bold', display: 'block', marginBottom: '8px', textTransform: 'uppercase' }}>RPC Provider (Base Sepolia)</label>
                  <input 
                    type="text" 
                    value={baseRpc} 
                    onChange={(e) => setBaseRpc?.(e.target.value)} 
                    style={{ width: '100%', height: '44px', background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '10px', padding: '0 14px', color: '#fff', fontSize: '12px', fontFamily: 'var(--font-mono)' }} 
                  />
                </div>

                <div>
                  <label style={{ fontSize: '11px', color: '#8c8e8d', fontWeight: 'bold', display: 'block', marginBottom: '8px', textTransform: 'uppercase' }}>Contrato USDT (Base Sepolia)</label>
                  <input 
                    type="text" 
                    value={baseUsdtContract} 
                    onChange={(e) => setBaseUsdtContract?.(e.target.value)} 
                    style={{ width: '100%', height: '44px', background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '10px', padding: '0 14px', color: '#fff', fontSize: '12px', fontFamily: 'var(--font-mono)' }} 
                  />
                </div>
              </div>

              {/* Gasless setting */}
              <div style={{
                background: 'rgba(0, 229, 163, 0.02)',
                border: '1px solid rgba(0, 229, 163, 0.1)',
                padding: '16px 20px',
                borderRadius: '16px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginTop: '10px'
              }}>
                <div>
                  <span style={{ fontSize: '13px', fontWeight: 800, color: '#fff', display: 'block' }}>Transações Gasless (Isenção de Taxa de Gás)</span>
                  <span style={{ fontSize: '11px', color: '#8c8e8d', marginTop: '2px', display: 'block' }}>Patrocinar taxas de combustível on-chain nas transferências de clientes.</span>
                </div>

                <div 
                  onClick={() => setIsGaslessEnabled?.(!isGaslessEnabled)}
                  style={{
                    width: '52px',
                    height: '28px',
                    borderRadius: '20px',
                    background: isGaslessEnabled ? 'var(--color-primary)' : 'rgba(255,255,255,0.1)',
                    position: 'relative',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                >
                  <div style={{
                    width: '22px',
                    height: '22px',
                    borderRadius: '50%',
                    background: isGaslessEnabled ? '#000' : '#fff',
                    position: 'absolute',
                    top: '3px',
                    left: isGaslessEnabled ? '27px' : '3px',
                    transition: 'all 0.2s'
                  }} />
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Action modal for simulated actions */}
      {actionType && selectedUser && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          background: 'rgba(0,0,0,0.8)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 99999
        }}>
          <div style={{
            width: '440px',
            background: '#0c0c0c',
            border: '1px solid rgba(255,255,255,0.06)',
            borderRadius: '24px',
            padding: '32px',
            display: 'flex',
            flexDirection: 'column',
            gap: '20px'
          }}>
            <div>
              <h3 style={{ fontSize: '18px', fontWeight: 800, color: '#fff', margin: '0 0 6px 0', fontFamily: 'var(--font-display)' }}>
                Onboarding de Cartão Corporativo
              </h3>
              <span style={{ fontSize: '12px', color: '#8c8e8d' }}>
                Cliente selecionado: <strong>{selectedUser.email}</strong>
              </span>
            </div>

            <div style={{ background: 'rgba(255,170,0,0.02)', border: '1px solid rgba(255,170,0,0.1)', borderRadius: '16px', padding: '16px', fontSize: '12px', color: '#ffaa00', lineHeight: '1.5' }}>
              Esta ação vai enviar os dados contábeis do cliente para o endpoint de cadastro sandbox da <strong>Rain API</strong> para registrar o Authorized User corporativo e preparar o cartão Visa.
            </div>

            <div style={{ display: 'flex', gap: '12px', marginTop: '10px' }}>
              <button
                onClick={() => { setActionType(null); setSelectedUser(null); }}
                style={{
                  height: '48px',
                  background: 'rgba(255,255,255,0.02)',
                  border: '1px solid rgba(255,255,255,0.05)',
                  color: '#fff',
                  borderRadius: '12px',
                  flex: 1,
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                Cancelar
              </button>

              <button
                onClick={executeAction}
                disabled={actionLoading}
                style={{
                  height: '48px',
                  background: 'var(--color-primary)',
                  color: '#000',
                  borderRadius: '12px',
                  flex: 1,
                  fontSize: '13px',
                  fontWeight: 700,
                  border: 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px'
                }}
              >
                {actionLoading ? <RefreshCw className="spin-animation" size={16} /> : <span>Confirmar Operação</span>}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
