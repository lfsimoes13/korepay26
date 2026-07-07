import React from 'react';
import { SettingsPanel } from './SettingsPanel';
import { LogOut, LayoutDashboard, ExternalLink, ShieldCheck } from 'lucide-react';
import type { MockWallet } from '../utils/tronSim';

interface AdminDashboardProps {
  userWallet: MockWallet;
  onLogout: () => void;
  rpcUrl: string;
  setRpcUrl: (val: string) => void;
  privyAppId: string;
  setPrivyAppId: (val: string) => void;
  usdtContract: string;
  setUsdtContract: (val: string) => void;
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
  logAction: (type: 'info' | 'success' | 'error' | 'web3', message: string) => void;
  onTransfer: (recipient: string, amount: number, token: 'USDT' | 'TRX' | 'SOL' | 'ETH', chain: 'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM') => Promise<{ success: boolean; error?: string; txHash?: string }>;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  userWallet,
  onLogout,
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
  return (
    <div style={{
      minHeight: '100vh',
      background: '#040404',
      color: '#ffffff',
      fontFamily: 'var(--font-sans)',
      display: 'flex',
      flexDirection: 'column'
    }}>
      {/* Premium Backoffice Header */}
      <header style={{
        background: 'rgba(5, 5, 5, 0.8)',
        borderBottom: '1px solid rgba(255,255,255,0.03)',
        backdropFilter: 'blur(20px)',
        padding: '16px 32px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        position: 'sticky',
        top: 0,
        zIndex: 100
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{
            width: '40px',
            height: '40px',
            borderRadius: '12px',
            background: 'rgba(0, 229, 163, 0.08)',
            border: '1px solid rgba(0, 229, 163, 0.2)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--color-primary)'
          }}>
            <LayoutDashboard size={20} />
          </div>
          <div>
            <h1 style={{ fontSize: '16px', fontWeight: 800, margin: 0, letterSpacing: '-0.3px', fontFamily: 'var(--font-display)' }}>
              ShiftPay <span style={{ color: 'var(--color-primary)', fontWeight: 500 }}>Backoffice</span>
            </h1>
            <span style={{ fontSize: '10px', color: '#8c8e8d', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <ShieldCheck size={10} color="#00e5a3" /> Consola de Tesouraria e Sandbox (Visa Rain)
            </span>
          </div>
        </div>

        {/* User Context */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '12px', fontWeight: 700, color: '#fff' }}>{userWallet.email}</div>
            <div style={{ fontSize: '10px', color: '#ff6600', fontWeight: 700 }}>ADMINISTRADOR PRINCIPAL</div>
          </div>
          
          <div style={{ height: '24px', width: '1px', background: 'rgba(255,255,255,0.08)' }} />

          <a 
            href="/"
            style={{
              textDecoration: 'none',
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid rgba(255,255,255,0.05)',
              padding: '8px 16px',
              borderRadius: '10px',
              color: '#fff',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              transition: 'all 0.2s'
            }}
            onClick={(e) => {
              e.preventDefault();
              window.history.pushState({}, '', '/');
              window.dispatchEvent(new PopStateEvent('popstate'));
            }}
          >
            Dashboard Cliente <ExternalLink size={12} />
          </a>

          <button
            onClick={onLogout}
            style={{
              background: 'rgba(255, 51, 68, 0.08)',
              border: '1px solid rgba(255, 51, 68, 0.15)',
              padding: '8px 14px',
              borderRadius: '10px',
              color: '#ff3344',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              transition: 'all 0.2s'
            }}
          >
            Sair <LogOut size={12} />
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main style={{
        flex: 1,
        width: '100%',
        maxWidth: '1280px',
        margin: '0 auto',
        padding: '32px'
      }}>
        <div style={{
          background: 'rgba(255, 255, 255, 0.01)',
          border: '1px solid rgba(255, 255, 255, 0.03)',
          borderRadius: '24px',
          padding: '24px'
        }}>
          <SettingsPanel 
            isOpen={true}
            onClose={() => {}}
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
            inline={true}
            userWallet={userWallet}
            logAction={logAction}
            onTransfer={onTransfer}
          />
        </div>
      </main>
    </div>
  );
};
