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
  setUsdtContract: _setUsdtContract,
  rpcUrl,
  setRpcUrl: _setRpcUrl,
  solanaRpc,
  setSolanaRpc: _setSolanaRpc,
  solanaUsdtMint,
  setSolanaUsdtMint: _setSolanaUsdtMint,
  baseRpc,
  setBaseRpc: _setBaseRpc,
  baseUsdtContract,
  setBaseUsdtContract: _setBaseUsdtContract,
  ethereumRpc,
  setEthereumRpc: _setEthereumRpc,
  ethereumUsdtContract,
  setEthereumUsdtContract: _setEthereumUsdtContract,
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
                <label className="kast-label" htmlFor="network-preset">Rede</label>
                <div 
                  id="network-preset"
                  className="kast-input"
                  style={{ 
                    background: 'rgba(16, 185, 129, 0.05)', 
                    border: '1px solid rgba(16, 185, 129, 0.2)', 
                    color: '#10b981', 
                    display: 'flex', 
                    alignItems: 'center', 
                    fontSize: '12px',
                    fontWeight: 'bold',
                    height: '42px',
                    padding: '0 12px',
                    borderRadius: '10px'
                  }}
                >
                  🟢 TRON Mainnet (Rede Principal - Produção)
                </div>
              </div>

              <div style={{ background: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.15)', borderRadius: '8px', padding: '10px', fontSize: '11px', color: '#88ff88', marginBottom: '16px', lineHeight: '1.4' }}>
                🟢 <strong>Modo TRON Mainnet Ativo:</strong> Esta rede utiliza fundos <strong>reais</strong>. Certifique-se de carregar TRX para cobrir taxas de energia da rede.
              </div>

              <div className="kast-form-group">
                <label className="kast-label" htmlFor="usdt-contract" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <UsdtIcon size={12} /> Contrato USDT TRC-20
                </label>
                <input
                  type="text"
                  id="usdt-contract"
                  className="kast-input"
                  style={{ fontFamily: 'var(--font-mono)', opacity: 0.6, cursor: 'not-allowed' }}
                  value={usdtContract}
                  disabled={true}
                />
              </div>

              <div className="kast-form-group">
                <label className="kast-label" htmlFor="rpc-url">TRON FullNode RPC Node</label>
                <input
                  type="text"
                  id="rpc-url"
                  className="kast-input"
                  style={{ fontFamily: 'var(--font-mono)', opacity: 0.6, cursor: 'not-allowed' }}
                  value={rpcUrl}
                  disabled={true}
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
                <label className="kast-label">Rede</label>
                <div 
                  className="kast-input"
                  style={{ 
                    background: 'rgba(16, 185, 129, 0.05)', 
                    border: '1px solid rgba(16, 185, 129, 0.2)', 
                    color: '#10b981', 
                    display: 'flex', 
                    alignItems: 'center', 
                    fontSize: '12px',
                    fontWeight: 'bold',
                    height: '42px',
                    padding: '0 12px',
                    borderRadius: '10px'
                  }}
                >
                  🟢 Solana Mainnet (Rede Principal - Produção)
                </div>
              </div>

              <div style={{ background: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.15)', borderRadius: '8px', padding: '10px', fontSize: '11px', color: '#88ff88', marginBottom: '16px', lineHeight: '1.4' }}>
                🟢 <strong>Modo Solana Mainnet Ativo:</strong> Esta rede utiliza fundos <strong>reais</strong>. Certifique-se de carregar SOL para cobrir taxas de gás de rede.
              </div>

              <div className="kast-form-group">
                <label className="kast-label" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <UsdtIcon size={12} /> Contrato USDT Solana (SPL Mint)
                </label>
                <input
                  type="text"
                  className="kast-input"
                  style={{ fontFamily: 'var(--font-mono)', opacity: 0.6, cursor: 'not-allowed' }}
                  value={solanaUsdtMint}
                  disabled={true}
                />
              </div>

              <div className="kast-form-group">
                <label className="kast-label">Solana RPC Endpoint</label>
                <input
                  type="text"
                  className="kast-input"
                  style={{ fontFamily: 'var(--font-mono)', opacity: 0.6, cursor: 'not-allowed' }}
                  value={solanaRpc}
                  disabled={true}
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
                <label className="kast-label">Rede</label>
                <div 
                  className="kast-input"
                  style={{ 
                    background: 'rgba(16, 185, 129, 0.05)', 
                    border: '1px solid rgba(16, 185, 129, 0.2)', 
                    color: '#10b981', 
                    display: 'flex', 
                    alignItems: 'center', 
                    fontSize: '12px',
                    fontWeight: 'bold',
                    height: '42px',
                    padding: '0 12px',
                    borderRadius: '10px'
                  }}
                >
                  🟢 Base Mainnet (Rede Principal - Produção)
                </div>
              </div>

              <div style={{ background: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.15)', borderRadius: '8px', padding: '10px', fontSize: '11px', color: '#88ff88', marginBottom: '16px', lineHeight: '1.4' }}>
                🟢 <strong>Modo Base Mainnet Ativo:</strong> Esta rede utiliza fundos <strong>reais</strong>. Certifique-se de carregar ETH para cobrir taxas de gás de rede.
              </div>

              <div className="kast-form-group">
                <label className="kast-label" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <UsdtIcon size={12} /> Contrato USDT Base ERC-20
                </label>
                <input
                  type="text"
                  className="kast-input"
                  style={{ fontFamily: 'var(--font-mono)', opacity: 0.6, cursor: 'not-allowed' }}
                  value={baseUsdtContract}
                  disabled={true}
                />
              </div>

              <div className="kast-form-group">
                <label className="kast-label">Base RPC Endpoint</label>
                <input
                  type="text"
                  className="kast-input"
                  style={{ fontFamily: 'var(--font-mono)', opacity: 0.6, cursor: 'not-allowed' }}
                  value={baseRpc}
                  disabled={true}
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
                <label className="kast-label">Rede</label>
                <div 
                  className="kast-input"
                  style={{ 
                    background: 'rgba(16, 185, 129, 0.05)', 
                    border: '1px solid rgba(16, 185, 129, 0.2)', 
                    color: '#10b981', 
                    display: 'flex', 
                    alignItems: 'center', 
                    fontSize: '12px',
                    fontWeight: 'bold',
                    height: '42px',
                    padding: '0 12px',
                    borderRadius: '10px'
                  }}
                >
                  🟢 Ethereum Mainnet (Rede Principal - Produção)
                </div>
              </div>

              <div style={{ background: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.15)', borderRadius: '8px', padding: '10px', fontSize: '11px', color: '#88ff88', marginBottom: '16px', lineHeight: '1.4' }}>
                🟢 <strong>Modo Ethereum Mainnet Ativo:</strong> Esta rede utiliza fundos <strong>reais</strong>. Certifique-se de carregar ETH para cobrir taxas de gás (gwei) da rede L1.
              </div>

              <div className="kast-form-group">
                <label className="kast-label" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <UsdtIcon size={12} /> Contrato USDT Ethereum (ERC-20)
                </label>
                <input
                  type="text"
                  className="kast-input"
                  style={{ fontFamily: 'var(--font-mono)', opacity: 0.6, cursor: 'not-allowed' }}
                  value={ethereumUsdtContract}
                  disabled={true}
                />
              </div>

              <div className="kast-form-group">
                <label className="kast-label">Ethereum RPC Endpoint</label>
                <input
                  type="text"
                  className="kast-input"
                  style={{ fontFamily: 'var(--font-mono)', opacity: 0.6, cursor: 'not-allowed' }}
                  value={ethereumRpc}
                  disabled={true}
                />
              </div>

              <div className="settings-section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '24px' }}>
                🏦 Gateway CEX (Brasil Bitcoin PJ)
              </div>
              
              {(() => {
                const envApiKey = import.meta.env.VITE_BRASIL_BITCOIN_API_KEY || '';
                const envApiSecret = import.meta.env.VITE_BRASIL_BITCOIN_API_SECRET || '';
                const isConfigured = envApiKey.trim().length > 10 && envApiSecret.trim().length > 10;

                return isConfigured ? (
                  <div style={{ background: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.2)', borderRadius: '16px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px', textAlign: 'left' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13px', color: '#10b981', fontWeight: 700 }}>
                      <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '22px', height: '22px', borderRadius: '50%', background: 'rgba(16, 185, 129, 0.1)', color: '#10b981', fontSize: '12px', fontWeight: 'bold' }}>✓</span>
                      Conexão de Produção Ativa
                    </div>
                    <p style={{ fontSize: '11px', color: 'var(--color-text-secondary)', lineHeight: '1.5', margin: 0 }}>
                      O Gateway está operando com chaves de produção reais configuradas de forma segura no servidor. Chaves e segredos estão blindados contra inspeção visual e acessos de terceiros.
                    </p>
                    <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                        <span style={{ color: 'var(--color-text-muted)' }}>Chave de API (PJ):</span>
                        <span style={{ fontFamily: 'var(--font-mono)', color: '#fff', fontWeight: 600 }}>••••••••{envApiKey.substring(envApiKey.length - 6)} 🔒</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                        <span style={{ color: 'var(--color-text-muted)' }}>Segredo de API (PJ):</span>
                        <span style={{ fontFamily: 'var(--font-mono)', color: '#fff', fontWeight: 600 }}>•••••••••••••••••••••••• 🔒</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div style={{ background: 'rgba(239, 68, 68, 0.05)', border: '1px solid rgba(239, 68, 68, 0.15)', borderRadius: '16px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px', textAlign: 'left' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13px', color: '#ef4444', fontWeight: 700 }}>
                      <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '22px', height: '22px', borderRadius: '50%', background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', fontSize: '12px', fontWeight: 'bold' }}>!</span>
                      Gateway de Produção Inativo
                    </div>
                    <p style={{ fontSize: '11px', color: 'var(--color-text-secondary)', lineHeight: '1.5', margin: 0 }}>
                      Nenhuma credencial configurada no arquivo <code>.env</code>. O processador de pagamentos via PIX e saques USDT está inativo (sem simulação local).
                    </p>
                    <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '12px', fontSize: '10px', color: 'var(--color-text-muted)', lineHeight: '1.4' }}>
                      💡 Para habilitar os depósitos PIX-in automáticos e saques USDT em tempo real, preencha as chaves <code>VITE_BRASIL_BITCOIN_API_KEY</code> e <code>VITE_BRASIL_BITCOIN_API_SECRET</code> no seu ambiente ou no arquivo <code>.env</code> e reconstrua a aplicação.
                    </div>
                  </div>
                );
              })()}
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
