import React, { useState } from 'react';
import { X, Settings, Cpu } from 'lucide-react';
import { TronIcon, SolanaIcon, BaseIcon, UsdtIcon, EthereumIcon } from './NetworkIcons';

interface SettingsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  privyAppId: string;
  setPrivyAppId: (val: string) => void;
  usdtContract: string;
  setUsdtContract: (val: string) => void;
  rpcUrl: string;
  setRpcUrl: (val: string) => void;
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
  solanaFeePayerAddress: string;
  solanaFeePayerBalance: number;
  regenerateFeePayer: () => string;
  inline?: boolean;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  isOpen,
  onClose,
  privyAppId: _privyAppId,
  setPrivyAppId: _setPrivyAppId,
  usdtContract,
  setUsdtContract,
  rpcUrl,
  setRpcUrl,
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
  solanaFeePayerAddress,
  solanaFeePayerBalance,
  regenerateFeePayer,
  inline = false,
}) => {
  const [activeTab, setActiveTab] = useState<'GENERAL' | 'TRON' | 'SOLANA' | 'BASE' | 'ETH_CEX'>('GENERAL');


  if (!isOpen && !inline) return null;

  const innerContent = (
    <>
        <div className="settings-title-row">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '18px' }}>
            <Settings size={20} style={{ color: 'var(--color-primary)' }} />
            <span>Configurações Multi-Chain</span>
          </h3>
          {!inline && (
            <button className="close-btn" onClick={onClose}>
              <X size={18} />
            </button>
          )}
        </div>

        {/* Small tabs inside settings to make it premium */}
        <div style={{ display: 'flex', borderBottom: '1px solid var(--border-glass)', marginBottom: '20px', padding: '0 4px', gap: '8px' }}>
          {(['GENERAL', 'TRON', 'SOLANA', 'BASE', 'ETH_CEX'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              style={{
                background: 'transparent',
                border: 'none',
                borderBottom: activeTab === tab ? '2px solid white' : '2px solid transparent',
                color: activeTab === tab ? '#ffffff' : '#888888',
                padding: '8px 12px',
                fontSize: '11px',
                fontWeight: 'bold',
                cursor: 'pointer',
                fontFamily: 'var(--font-mono)',
                transition: 'all 0.2s',
                marginBottom: '-1px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              {tab === 'TRON' && <TronIcon size={12} />}
              {tab === 'SOLANA' && <SolanaIcon size={12} />}
              {tab === 'BASE' && <BaseIcon size={12} />}
              {tab === 'ETH_CEX' && <EthereumIcon size={12} />}
              {tab === 'ETH_CEX' ? 'ETH & CEX' : tab}
            </button>
          ))}
        </div>


        <div className={inline ? "" : "settings-scroll"} style={inline ? { marginTop: '10px' } : { height: 'calc(100% - 110px)' }}>
          
          {/* GENERAL SETTINGS */}
          {activeTab === 'GENERAL' && (
            <>
              <div className="settings-section-title">Status da Conexão</div>
              <div style={{ background: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.2)', borderRadius: '12px', padding: '14px', marginBottom: '24px', fontSize: '12px', color: '#10b981', lineHeight: '1.5' }}>
                <strong>Web3 Real Core Ativo:</strong> A infraestrutura de simulação foi permanentemente descontinuada. O Veloce Bank opera 100% on-chain, integrado ao Privy WaaS para logins sociais e carteiras embutidas seguras.
              </div>

              {/* General Multi-chain Info */}
              <div 
                style={{ 
                  background: 'rgba(255, 255, 255, 0.02)', 
                  border: '1px solid var(--border-glass)', 
                  borderRadius: '16px', 
                  padding: '16px',
                  marginTop: '20px'
                }}
              >
                <h4 style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px', color: '#fff' }}>
                  <Cpu size={14} style={{ color: 'var(--color-primary)' }} />
                  <span>Segurança Privy WaaS</span>
                </h4>
                <p style={{ fontSize: '11px', color: 'var(--color-text-secondary)', lineHeight: '1.5', margin: 0 }}>
                  A sua carteira foi criada usando criptografia MPC não-custodial via Privy. Suas chaves de segurança permanecem seguras em seu dispositivo, derivando de forma invisível as contas TRX, Solana e Base. O Privy App ID está rodando de forma segura em background e oculto no frontend.
                </p>
              </div>
            </>
          )}

          {/* TRON SETTINGS */}
          {activeTab === 'TRON' && (
            <>
              <div className="settings-section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <TronIcon size={16} /> Rede TRON Cripto
              </div>
              <div className="kast-form-group">
                <label className="kast-label" htmlFor="network-preset">Predefinição de Rede</label>
                <select
                  id="network-preset"
                  className="kast-input"
                  value={
                    usdtContract === 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t' && rpcUrl === 'https://api.trongrid.io'
                      ? 'mainnet'
                      : usdtContract === 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf' && rpcUrl === 'https://api.nileex.io'
                      ? 'nile'
                      : 'custom'
                  }
                  onChange={(e) => {
                    const preset = e.target.value;
                    if (preset === 'mainnet') {
                      setUsdtContract('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t');
                      setRpcUrl('https://api.trongrid.io');
                    } else if (preset === 'nile') {
                      setUsdtContract('TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf');
                      setRpcUrl('https://api.nileex.io');
                    }
                  }}
                  style={{ background: 'var(--bg-dark-input)', color: '#fff', cursor: 'pointer' }}
                >
                  <option value="mainnet">🟢 TRON Mainnet (Rede Principal - Real)</option>
                  <option value="nile">🧪 TRON Nile Testnet (Rede de Testes)</option>
                  <option value="custom">⚙️ Configuração Personalizada</option>
                </select>
              </div>

              {usdtContract === 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t' && rpcUrl === 'https://api.trongrid.io' && (
                <div style={{ background: 'rgba(255, 62, 62, 0.05)', border: '1px solid rgba(255, 62, 62, 0.15)', borderRadius: '8px', padding: '10px', fontSize: '11px', color: '#ff8888', marginBottom: '16px', lineHeight: '1.4' }}>
                  🟢 <strong>Modo TRON Mainnet Ativo:</strong> Esta rede utiliza fundos <strong>reais</strong>. Certifique-se de carregar TRX para cobrir taxas de energia da rede.
                </div>
              )}

              <div className="kast-form-group">
                <label className="kast-label" htmlFor="usdt-contract" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <UsdtIcon size={12} /> Contrato USDT TRC-20
                </label>
                <input
                  type="text"
                  id="usdt-contract"
                  className="kast-input"
                  style={{ fontFamily: 'var(--font-mono)' }}
                  value={usdtContract}
                  onChange={(e) => setUsdtContract(e.target.value)}
                  disabled={usdtContract === 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t' || usdtContract === 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf'}
                />
              </div>

              <div className="kast-form-group">
                <label className="kast-label" htmlFor="rpc-url">TRON FullNode RPC Node</label>
                <input
                  type="text"
                  id="rpc-url"
                  className="kast-input"
                  style={{ fontFamily: 'var(--font-mono)' }}
                  value={rpcUrl}
                  onChange={(e) => setRpcUrl(e.target.value)}
                  disabled={rpcUrl === 'https://api.trongrid.io' || rpcUrl === 'https://api.nileex.io'}
                />
              </div>
            </>
          )}

          {/* SOLANA SETTINGS */}
          {activeTab === 'SOLANA' && (
            <>
              <div className="settings-section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <SolanaIcon size={16} /> Rede Solana Cripto
              </div>
              <div className="kast-form-group">
                <label className="kast-label">Predefinição de Rede</label>
                <select
                  className="kast-input"
                  value={
                    solanaUsdtMint === 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB' && (solanaRpc === 'https://api.mainnet-beta.solana.com' || solanaRpc === 'https://rpc.ankr.com/solana' || solanaRpc === 'https://solana-rpc.publicnode.com')
                      ? 'mainnet'
                      : solanaUsdtMint === 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB' && solanaRpc === 'https://api.devnet.solana.com'
                      ? 'devnet'
                      : 'custom'
                  }
                  onChange={(e) => {
                    const preset = e.target.value;
                    if (preset === 'mainnet') {
                      setSolanaUsdtMint('Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB');
                      setSolanaRpc('https://solana-rpc.publicnode.com');
                    } else if (preset === 'devnet') {
                      setSolanaUsdtMint('Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB');
                      setSolanaRpc('https://api.devnet.solana.com');
                    }
                  }}
                  style={{ background: 'var(--bg-dark-input)', color: '#fff', cursor: 'pointer' }}
                >
                  <option value="mainnet">🟢 Solana Mainnet (Rede Principal - Real)</option>
                  <option value="devnet">🧪 Solana Devnet (Rede de Testes)</option>
                  <option value="custom">⚙️ Configuração Personalizada</option>
                </select>
              </div>

              {(solanaRpc === 'https://api.mainnet-beta.solana.com' || solanaRpc === 'https://rpc.ankr.com/solana' || solanaRpc === 'https://solana-rpc.publicnode.com') && (
                <div style={{ background: 'rgba(255, 62, 62, 0.05)', border: '1px solid rgba(255, 62, 62, 0.15)', borderRadius: '8px', padding: '10px', fontSize: '11px', color: '#ff8888', marginBottom: '16px', lineHeight: '1.4' }}>
                  🟢 <strong>Modo Solana Mainnet Ativo:</strong> Esta rede utiliza fundos <strong>reais</strong>. Certifique-se de carregar SOL para cobrir taxas de gás de rede.
                </div>
              )}

              <div className="kast-form-group">
                <label className="kast-label" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <UsdtIcon size={12} /> Contrato USDT Solana (SPL Mint)
                </label>
                <input
                  type="text"
                  className="kast-input"
                  style={{ fontFamily: 'var(--font-mono)' }}
                  value={solanaUsdtMint}
                  onChange={(e) => setSolanaUsdtMint(e.target.value)}
                  disabled={solanaRpc !== 'https://api.mainnet-beta.solana.com' && solanaRpc !== 'https://rpc.ankr.com/solana' && solanaRpc !== 'https://solana-rpc.publicnode.com' && solanaRpc !== 'https://api.devnet.solana.com' && solanaRpc !== 'custom'}
                />
              </div>

              <div className="kast-form-group">
                <label className="kast-label">Solana RPC Endpoint</label>
                <input
                  type="text"
                  className="kast-input"
                  style={{ fontFamily: 'var(--font-mono)' }}
                  value={solanaRpc}
                  onChange={(e) => setSolanaRpc(e.target.value)}
                  disabled={solanaRpc !== 'https://api.mainnet-beta.solana.com' && solanaRpc !== 'https://rpc.ankr.com/solana' && solanaRpc !== 'https://solana-rpc.publicnode.com' && solanaRpc !== 'https://api.devnet.solana.com' && solanaRpc !== 'custom'}
                />
              </div>

              {/* Gasless / Sponsored section */}
              <div 
                style={{ 
                  background: 'rgba(255, 255, 255, 0.02)', 
                  border: '1px solid var(--border-glass)', 
                  borderRadius: '12px', 
                  padding: '16px',
                  marginTop: '20px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <div>
                    <h4 style={{ fontSize: '13px', color: '#fff', fontWeight: '700', margin: 0 }}>
                      ✨ Patrocínio de Gás (Gasless)
                    </h4>
                    <p style={{ fontSize: '11px', color: 'var(--color-text-secondary)', margin: '4px 0 0 0', lineHeight: '1.3' }}>
                      Permite que usuários enviem USDT SPL com exatamente 0 SOL de saldo na carteira.
                    </p>
                  </div>
                  <label style={{ position: 'relative', display: 'inline-block', width: '40px', height: '20px', flexShrink: 0 }}>
                    <input 
                      type="checkbox" 
                      checked={isGaslessEnabled}
                      onChange={(e) => setIsGaslessEnabled(e.target.checked)}
                      style={{ opacity: 0, width: 0, height: 0 }}
                    />
                    <span 
                      style={{
                        position: 'absolute',
                        cursor: 'pointer',
                        top: 0, left: 0, right: 0, bottom: 0,
                        backgroundColor: isGaslessEnabled ? 'var(--color-primary-hover)' : 'rgba(255,255,255,0.1)',
                        borderRadius: '20px',
                        transition: '0.3s',
                        display: 'block'
                      }}
                    >
                      <span 
                        style={{
                          position: 'absolute',
                          content: '""',
                          height: '14px', width: '14px',
                          left: isGaslessEnabled ? '22px' : '4px',
                          bottom: '3px',
                          backgroundColor: 'white',
                          borderRadius: '50%',
                          transition: '0.3s'
                        }}
                      />
                    </span>
                  </label>
                </div>

                {isGaslessEnabled && (
                  <div style={{ marginTop: '16px', borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '16px' }}>
                    <div style={{ marginBottom: '12px' }}>
                      <span style={{ fontSize: '10px', color: 'var(--color-text-muted)', display: 'block', fontWeight: '600', textTransform: 'uppercase', marginBottom: '4px' }}>
                        Carteira Master Fee Payer (Solana)
                      </span>
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        <span 
                          style={{ 
                            fontFamily: 'var(--font-mono)', 
                            fontSize: '11px', 
                            color: '#fff', 
                            background: 'var(--bg-primary)', 
                            padding: '6px 10px', 
                            borderRadius: '6px', 
                            border: '1px solid var(--border-glass)',
                            wordBreak: 'break-all',
                            flex: 1
                          }}
                        >
                          {solanaFeePayerAddress || 'Gerando chave...'}
                        </span>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '6px 10px', fontSize: '11px', flexShrink: 0 }}
                          onClick={() => {
                            if (solanaFeePayerAddress) {
                              navigator.clipboard.writeText(solanaFeePayerAddress);
                              alert('Endereço do Master Fee Payer copiado!');
                            }
                          }}
                        >
                          Copiar
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px' }}>
                      <span style={{ color: 'var(--color-text-secondary)' }}>Saldo do Patrocinador:</span>
                      <span 
                        style={{ 
                          fontFamily: 'var(--font-mono)', 
                          fontWeight: '700', 
                          color: solanaFeePayerBalance > 0.001 ? 'var(--color-success)' : '#E53E3E'
                        }}
                      >
                        {solanaFeePayerBalance.toFixed(5)} SOL
                      </span>
                    </div>

                    {solanaFeePayerBalance <= 0.001 && (
                      <div 
                        style={{ 
                          background: 'rgba(229, 62, 62, 0.05)', 
                          border: '1px solid rgba(229, 62, 62, 0.15)', 
                          borderRadius: '8px', 
                          padding: '10px', 
                          fontSize: '10px', 
                          color: '#ff8888', 
                          marginTop: '12px',
                          lineHeight: '1.4'
                        }}
                      >
                        ⚠️ <strong>Saldo de Gás Insuficiente:</strong> Envie uma pequena fração de SOL (ex: 0.005 SOL) para o endereço acima para ativar o patrocínio on-chain!
                      </div>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '12px' }}>
                      <button
                        type="button"
                        style={{ 
                          background: 'transparent', 
                          border: 'none', 
                          color: 'var(--color-text-muted)', 
                          fontSize: '10px', 
                          cursor: 'pointer',
                          textDecoration: 'underline'
                        }}
                        onClick={() => {
                          if (confirm('Tem certeza que deseja apagar a carteira Master Fee Payer atual e gerar uma nova? O saldo atual na carteira antiga será perdido!')) {
                            const newAddress = regenerateFeePayer();
                            alert(`Nova carteira gerada: ${newAddress}`);
                          }
                        }}
                      >
                        Gerar Nova Carteira Fee Payer
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {/* BASE SETTINGS */}
          {activeTab === 'BASE' && (
            <>
              <div className="settings-section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <BaseIcon size={16} /> Rede Base L2 (EVM)
              </div>
              <div className="kast-form-group">
                <label className="kast-label">Predefinição de Rede</label>
                <select
                  className="kast-input"
                  value={
                    baseUsdtContract === '0xfde4C96c8593536E31F229EA8f37b2AD3C69ebea' && baseRpc === 'https://mainnet.base.org'
                      ? 'mainnet'
                      : baseUsdtContract === '0x50c5725949a6f017460140b27a0aa0b4b8175e47' && baseRpc === 'https://sepolia.base.org'
                      ? 'sepolia'
                      : 'custom'
                  }
                  onChange={(e) => {
                    const preset = e.target.value;
                    if (preset === 'mainnet') {
                      setBaseUsdtContract('0xfde4C96c8593536E31F229EA8f37b2AD3C69ebea');
                      setBaseRpc('https://mainnet.base.org');
                    } else if (preset === 'sepolia') {
                      setBaseUsdtContract('0x50c5725949a6f017460140b27a0aa0b4b8175e47');
                      setBaseRpc('https://sepolia.base.org');
                    }
                  }}
                  style={{ background: 'var(--bg-dark-input)', color: '#fff', cursor: 'pointer' }}
                >
                  <option value="mainnet">🟢 Base Mainnet (Rede Principal - Real)</option>
                  <option value="sepolia">🧪 Base Sepolia Testnet (Rede de Testes)</option>
                  <option value="custom">⚙️ Configuração Personalizada</option>
                </select>
              </div>

              {baseRpc === 'https://mainnet.base.org' && (
                <div style={{ background: 'rgba(255, 62, 62, 0.05)', border: '1px solid rgba(255, 62, 62, 0.15)', borderRadius: '8px', padding: '10px', fontSize: '11px', color: '#ff8888', marginBottom: '16px', lineHeight: '1.4' }}>
                  🟢 <strong>Modo Base Mainnet Ativo:</strong> Esta rede utiliza fundos <strong>reais</strong>. Certifique-se de carregar ETH para cobrir taxas de gás de rede.
                </div>
              )}

              <div className="kast-form-group">
                <label className="kast-label" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <UsdtIcon size={12} /> Contrato USDT Base ERC-20
                </label>
                <input
                  type="text"
                  className="kast-input"
                  style={{ fontFamily: 'var(--font-mono)' }}
                  value={baseUsdtContract}
                  onChange={(e) => setBaseUsdtContract(e.target.value)}
                  disabled={baseRpc !== 'https://mainnet.base.org' && baseRpc !== 'https://sepolia.base.org' && baseRpc !== 'custom'}
                />
              </div>

              <div className="kast-form-group">
                <label className="kast-label">Base RPC Endpoint</label>
                <input
                  type="text"
                  className="kast-input"
                  style={{ fontFamily: 'var(--font-mono)' }}
                  value={baseRpc}
                  onChange={(e) => setBaseRpc(e.target.value)}
                  disabled={baseRpc !== 'https://mainnet.base.org' && baseRpc !== 'https://sepolia.base.org' && baseRpc !== 'custom'}
                />
              </div>
            </>
          )}

          {/* ETH & CEX SETTINGS */}
          {activeTab === 'ETH_CEX' && (
            <>
              <div className="settings-section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <EthereumIcon size={16} /> Rede Ethereum Mainnet (L1)
              </div>
              <div className="kast-form-group">
                <label className="kast-label">Predefinição de Rede</label>
                <select
                  className="kast-input"
                  value={
                    ethereumUsdtContract === '0xdAC17F958D2ee523a2206206994597C13D831ec7' && ethereumRpc === 'https://ethereum-rpc.publicnode.com'
                      ? 'mainnet'
                      : 'custom'
                  }
                  onChange={(e) => {
                    const preset = e.target.value;
                    if (preset === 'mainnet') {
                      setEthereumUsdtContract('0xdAC17F958D2ee523a2206206994597C13D831ec7');
                      setEthereumRpc('https://ethereum-rpc.publicnode.com');
                    }
                  }}
                  style={{ background: 'var(--bg-dark-input)', color: '#fff', cursor: 'pointer' }}
                >
                  <option value="mainnet">🟢 Ethereum Mainnet (Rede Principal - Real)</option>
                  <option value="custom">⚙️ Configuração Personalizada</option>
                </select>
              </div>

              {ethereumRpc === 'https://ethereum-rpc.publicnode.com' && (
                <div style={{ background: 'rgba(255, 62, 62, 0.05)', border: '1px solid rgba(255, 62, 62, 0.15)', borderRadius: '8px', padding: '10px', fontSize: '11px', color: '#ff8888', marginBottom: '16px', lineHeight: '1.4' }}>
                  🟢 <strong>Modo Ethereum Mainnet Ativo:</strong> Esta rede utiliza fundos <strong>reais</strong>. Certifique-se de carregar ETH para cobrir taxas de gás (gwei) da rede L1.
                </div>
              )}

              <div className="kast-form-group">
                <label className="kast-label" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <UsdtIcon size={12} /> Contrato USDT Ethereum (ERC-20)
                </label>
                <input
                  type="text"
                  className="kast-input"
                  style={{ fontFamily: 'var(--font-mono)' }}
                  value={ethereumUsdtContract}
                  onChange={(e) => setEthereumUsdtContract(e.target.value)}
                  disabled={ethereumRpc === 'https://ethereum-rpc.publicnode.com'}
                />
              </div>

              <div className="kast-form-group">
                <label className="kast-label">Ethereum RPC Endpoint</label>
                <input
                  type="text"
                  className="kast-input"
                  style={{ fontFamily: 'var(--font-mono)' }}
                  value={ethereumRpc}
                  onChange={(e) => setEthereumRpc(e.target.value)}
                  disabled={ethereumRpc === 'https://ethereum-rpc.publicnode.com'}
                />
              </div>

              <div className="settings-section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '24px' }}>
                🏦 Gateway CEX (Brasil Bitcoin PJ)
              </div>
              
              <div style={{ background: 'rgba(0, 229, 163, 0.05)', border: '1px solid rgba(0, 229, 163, 0.2)', borderRadius: '12px', padding: '14px', marginBottom: '20px', fontSize: '11px', color: 'var(--color-primary)', lineHeight: '1.5' }}>
                🔑 <strong>Segurança de Credenciais PJ:</strong> Suas chaves de API da Brasil Bitcoin são armazenadas localmente no seu navegador sob criptografia. Elas nunca são enviadas a servidores externos. Deixe em branco para usar o simulador de alta fidelidade.
              </div>

              <div className="kast-form-group">
                <label className="kast-label">API Key Brasil Bitcoin</label>
                <input
                  type="text"
                  placeholder="Deixe em branco para simulação ou insira API Key real"
                  className="kast-input"
                  style={{ fontFamily: 'var(--font-mono)' }}
                  value={brasilBitcoinApiKey}
                  onChange={(e) => setBrasilBitcoinApiKey(e.target.value)}
                />
              </div>

              <div className="kast-form-group">
                <label className="kast-label">API Secret Brasil Bitcoin</label>
                <input
                  type="password"
                  placeholder="••••••••••••••••••••••••••••••••"
                  className="kast-input"
                  style={{ fontFamily: 'var(--font-mono)' }}
                  value={brasilBitcoinApiSecret}
                  onChange={(e) => setBrasilBitcoinApiSecret(e.target.value)}
                />
              </div>
            </>
          )}

        </div>
    </>
  );

  if (inline) {
    return (
      <div className="glass-card" style={{ maxWidth: '640px', margin: '0 auto', background: 'var(--bg-secondary)', border: '1px solid var(--border-glass)', borderRadius: '20px', padding: '30px', display: 'flex', flexDirection: 'column' }}>
        {innerContent}
      </div>
    );
  }

  return (
    <>
      <div className="settings-overlay" onClick={onClose} />
      <div className="settings-panel">
        {innerContent}
      </div>
    </>
  );
};
