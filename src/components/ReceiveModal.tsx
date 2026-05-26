import React, { useState } from 'react';
import { X, Copy, Check, QrCode } from 'lucide-react';
import type { MockWallet } from '../utils/tronSim';
import { TronIcon, SolanaIcon, BaseIcon, EthereumIcon } from './NetworkIcons';

interface ReceiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  userWallet: MockWallet;
  inline?: boolean;
}

export const ReceiveModal: React.FC<ReceiveModalProps> = ({ 
  isOpen, 
  onClose, 
  userWallet, 
  inline = false
}) => {
  // Crypto standard tab states
  const [activeChain, setActiveChain] = useState<'SOLANA' | 'TRON' | 'BASE' | 'ETHEREUM'>('SOLANA');
  const [copied, setCopied] = useState(false);

  if (!isOpen && !inline) return null;

  // Helper address mapper
  const getAddressForChain = (chainName: 'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM') => {
    switch (chainName) {
      case 'TRON': return userWallet.address;
      case 'SOLANA': return userWallet.solAddress || '';
      case 'BASE': return userWallet.baseAddress || '';
      case 'ETHEREUM': return userWallet.baseAddress || ''; // EVMs share address
    }
  };

  const address = getAddressForChain(activeChain);

  const handleCopy = () => {
    if (!address) return;
    navigator.clipboard.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const getSafetyWarning = () => {
    if (activeChain === 'TRON') {
      return (
        <p style={{ fontSize: '11px', color: 'var(--color-text-muted)', lineHeight: '1.4', margin: 0 }}>
          <strong>Atenção TRON:</strong> Envie apenas <strong>TRX</strong> ou <strong>USDT (TRC-20)</strong> para este endereço. 
          O envio de tokens de outras redes (como ERC-20 ou BEP-20) resultará em perda permanente.
        </p>
      );
    } else if (activeChain === 'SOLANA') {
      return (
        <p style={{ fontSize: '11px', color: 'var(--color-text-muted)', lineHeight: '1.4', margin: 0 }}>
          <strong>Atenção Solana:</strong> Envie apenas <strong>SOL</strong> ou <strong>USDT (SPL Solana)</strong> para este endereço. 
          O envio de fundos de outras redes para este endereço poderá resultar em perda irreversível.
        </p>
      );
    } else if (activeChain === 'BASE') {
      return (
        <p style={{ fontSize: '11px', color: 'var(--color-text-muted)', lineHeight: '1.4', margin: 0 }}>
          <strong>Atenção Base EVM:</strong> Envie apenas <strong>ETH</strong> ou <strong>USDT (Base L2 ERC-20)</strong> para este endereço. 
          Certifique-se de selecionar a rede <strong>Base</strong> ao transferir de sua exchange.
        </p>
      );
    } else {
      return (
        <p style={{ fontSize: '11px', color: 'var(--color-text-muted)', lineHeight: '1.4', margin: 0 }}>
          <strong>Atenção Ethereum Mainnet:</strong> Envie apenas <strong>ETH</strong> ou <strong>USDT (ERC-20)</strong> para este endereço. 
          As transferências na L1 Ethereum possuem taxas de gás mais elevadas (gwei).
        </p>
      );
    }
  };

  const mainContent = (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: '400px' }}>
      
      <div className="fade-in">
        {/* Chain selector inside modal */}
        <div className="kast-pill-container" style={{ marginBottom: '20px', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px', padding: '2px' }}>
          {(['SOLANA', 'TRON', 'BASE', 'ETHEREUM'] as const).map((ch) => (
            <button
              key={ch}
              type="button"
              className={`kast-pill-btn ${activeChain === ch ? 'active' : ''}`}
              onClick={() => {
                setActiveChain(ch);
                setCopied(false);
              }}
              style={{ textTransform: 'none', display: 'flex', alignItems: 'center', gap: '4px', justifyContent: 'center', fontSize: '10px', padding: '8px 2px' }}
            >
              {ch === 'TRON' && <TronIcon size={12} />}
              {ch === 'SOLANA' && <SolanaIcon size={12} />}
              {ch === 'BASE' && <BaseIcon size={12} />}
              {ch === 'ETHEREUM' && <EthereumIcon size={12} />}
              <span>{ch === 'BASE' ? 'Base' : ch === 'ETHEREUM' ? 'Ethereum' : ch}</span>
            </button>
          ))}
        </div>

        <div style={{ textAlign: 'center' }}>
          <p className="kast-label" style={{ marginBottom: '16px', textAlign: 'center', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            QR Code da Rede {activeChain === 'BASE' ? 'Base L2' : activeChain === 'ETHEREUM' ? 'Ethereum Mainnet' : activeChain}
          </p>

          <div className="qr-container" style={{ width: '180px', height: '180px', margin: '0 auto', background: '#fff', padding: '12px', borderRadius: '24px', border: '1px solid var(--border-glass)', boxShadow: '0 8px 32px rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {address ? (
              <img 
                src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&color=0-0-0&bgcolor=255-255-255&data=${encodeURIComponent(
                  activeChain === 'TRON' ? `tron:${address}` : activeChain === 'SOLANA' ? `solana:${address}` : `ethereum:${address}`
                )}`} 
                alt={`QR Code ${activeChain}`} 
                style={{ width: '100%', height: '100%', borderRadius: '12px' }}
              />
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#000', fontSize: '12px', fontWeight: 'bold' }}>
                Endereço não disponível
              </div>
            )}
          </div>

          <div className="kast-form-group" style={{ textAlign: 'left', marginTop: '24px' }}>
            <label className="kast-label">Seu Endereço de Recebimento ({activeChain})</label>
            <div style={{ marginBottom: '12px', padding: '14px 16px', background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-glass)', borderRadius: '18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10.5px', color: '#fff', wordBreak: 'break-all', lineHeight: 1.4, userSelect: 'all' }}>
                {address || 'Carregando endereço...'}
              </span>
              <button 
                type="button"
                onClick={handleCopy} 
                title="Copiar Endereço"
                style={{ flexShrink: 0, width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '12px', border: '1px solid var(--border-glass)', background: 'rgba(255,255,255,0.02)', color: '#fff', cursor: 'pointer', transition: 'all 0.2s' }}
              >
                {copied ? <Check size={14} style={{ color: 'var(--color-primary)' }} /> : <Copy size={14} />}
              </button>
            </div>
            {copied && (
              <span style={{ fontSize: '11px', color: 'var(--color-primary)', display: 'block', textAlign: 'center', fontWeight: 600, marginTop: '-4px', marginBottom: '8px' }}>
                Endereço copiado para área de transferência!
              </span>
            )}
          </div>

          <div 
            style={{
              marginTop: '16px',
              padding: '16px',
              background: 'rgba(255,255,255,0.01)',
              border: '1px solid var(--border-glass)',
              borderRadius: '20px',
              textAlign: 'left'
            }}
          >
            {getSafetyWarning()}
          </div>
        </div>
      </div>

    </div>
  );

  if (inline) {
    return mainContent;
  }

  return (
    <div className="kast-drawer-overlay" onClick={onClose}>
      <div className="kast-drawer" onClick={(e) => e.stopPropagation()} style={{ background: 'var(--bg-dark-app)', maxWidth: '440px' }}>
        <div className="kast-drawer-header">
          <h3 className="kast-drawer-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <QrCode size={18} style={{ color: 'var(--color-mint)' }} />
            <span>Receber Recurso</span>
          </h3>
          <button className="kast-drawer-close" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        {mainContent}
      </div>
    </div>
  );
};
