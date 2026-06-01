import React, { useState } from 'react';
import { X, Copy, Check, ChevronRight, MessageSquare, Share2, ArrowLeft, QrCode } from 'lucide-react';
import type { MockWallet } from '../utils/tronSim';
import { TronIcon, SolanaIcon, BaseIcon, EthereumIcon, UsdtIcon } from './NetworkIcons';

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
  const [activeChain, setActiveChain] = useState<'SOLANA' | 'TRON' | 'BASE' | 'ETHEREUM'>('SOLANA');
  const [copied, setCopied] = useState(false);
  const [shared, setShared] = useState(false);
  const [showNetworkMenu, setShowNetworkMenu] = useState(false);

  // Hover states for premium custom buttons
  const [isHoveredNetwork, setIsHoveredNetwork] = useState(false);
  const [isHoveredCopy, setIsHoveredCopy] = useState(false);
  const [isHoveredShare, setIsHoveredShare] = useState(false);
  const [isHoveredQr, setIsHoveredQr] = useState(false);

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

  const handleShare = async () => {
    if (!address) return;
    const shareText = `Meu endereço de recebimento USDT (${activeChain}): ${address}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Compartilhar Endereço USDT',
          text: shareText,
        });
        setShared(true);
        setTimeout(() => setShared(false), 2000);
      } catch (err) {
        console.warn('Share API failed:', err);
        // Fallback to copy and show shared state
        navigator.clipboard.writeText(address);
        setShared(true);
        setTimeout(() => setShared(false), 2000);
      }
    } else {
      navigator.clipboard.writeText(address);
      setShared(true);
      setTimeout(() => setShared(false), 2000);
    }
  };

  const truncateAddress = (addr: string) => {
    if (!addr) return '';
    if (addr.length <= 16) return addr;
    return `${addr.substring(0, 8)}...${addr.substring(addr.length - 8)}`;
  };

  const qrCodeUrl = address 
    ? `https://api.qrserver.com/v1/create-qr-code/?size=250x250&color=0-0-0&bgcolor=255-255-255&data=${encodeURIComponent(
        activeChain === 'TRON' ? `tron:${address}` : activeChain === 'SOLANA' ? `solana:${address}` : `ethereum:${address}`
      )}`
    : '';

  // Network Selection Sub-screen
  if (showNetworkMenu) {
    return (
      <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        {/* Back navigation header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
          <button 
            onClick={() => setShowNetworkMenu(false)}
            style={{
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid var(--border-glass)',
              color: 'white',
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              outline: 'none',
              transition: 'all 0.15s ease'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(255,255,255,0.08)';
              e.currentTarget.style.borderColor = 'rgba(255,255,255,0.15)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'rgba(255,255,255,0.03)';
              e.currentTarget.style.borderColor = 'var(--border-glass)';
            }}
          >
            <ArrowLeft size={16} />
          </button>
          <div>
            <h4 style={{ fontSize: '15px', fontWeight: 700, fontFamily: 'var(--font-display)', color: 'white', margin: 0 }}>Selecionar Rede</h4>
            <p style={{ fontSize: '11px', color: 'var(--color-text-gray)', margin: 0, marginTop: '2px' }}>Escolha a rede para o depósito de USDT</p>
          </div>
        </div>

        {/* Networks list */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {(['SOLANA', 'TRON', 'BASE', 'ETHEREUM'] as const).map((ch) => {
            const getChainDetails = (c: 'SOLANA' | 'TRON' | 'BASE' | 'ETHEREUM') => {
              switch (c) {
                case 'SOLANA': return { name: 'Solana (SPL)', desc: 'Instantâneo, estável e livre de taxas adicionais', icon: <SolanaIcon size={18} />, badge: 'Mais Rápida' };
                case 'TRON': return { name: 'TRON (TRC-20)', desc: 'Rede global líder para liquidez e saques de USDT', icon: <TronIcon size={18} />, badge: 'Popular' };
                case 'BASE': return { name: 'Base L2 (EVM)', desc: 'Solução EVM L2 segura e de custo insignificante', icon: <BaseIcon size={18} />, badge: 'Baixo Gás' };
                case 'ETHEREUM': return { name: 'Ethereum (ERC-20)', desc: 'Rede L1 com máxima segurança descentralizada', icon: <EthereumIcon size={18} />, badge: 'Camada 1' };
              }
            };
            const details = getChainDetails(ch);
            const isSelected = activeChain === ch;

            return (
              <button
                key={ch}
                onClick={() => {
                  setActiveChain(ch);
                  setShowNetworkMenu(false);
                  setCopied(false);
                }}
                style={{
                  background: isSelected ? 'rgba(255, 102, 0, 0.04)' : 'rgba(255, 255, 255, 0.01)',
                  border: isSelected ? '1px solid var(--color-primary)' : '1px solid var(--border-glass)',
                  borderRadius: '20px',
                  padding: '16px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  textAlign: 'left',
                  cursor: 'pointer',
                  width: '100%',
                  color: 'white',
                  transition: 'all 0.2s ease',
                  outline: 'none'
                }}
                onMouseEnter={(e) => {
                  if (!isSelected) {
                    e.currentTarget.style.background = 'rgba(255,255,255,0.03)';
                    e.currentTarget.style.borderColor = 'rgba(255,255,255,0.12)';
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isSelected) {
                    e.currentTarget.style.background = 'rgba(255,255,255,0.01)';
                    e.currentTarget.style.borderColor = 'var(--border-glass)';
                  }
                }}
              >
                <div style={{
                  background: isSelected ? 'rgba(230, 255, 45, 0.06)' : 'rgba(255,255,255,0.02)',
                  width: '38px',
                  height: '38px',
                  borderRadius: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  border: isSelected ? '1px solid rgba(230, 255, 45, 0.2)' : '1px solid var(--border-glass)',
                  flexShrink: 0
                }}>
                  {details.icon}
                </div>

                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '13px', fontWeight: 700, color: 'white' }}>{details.name}</span>
                    <span style={{
                      fontSize: '9px',
                      background: isSelected ? 'var(--color-mint)' : 'rgba(255,255,255,0.05)',
                      color: isSelected ? 'black' : 'var(--color-text-gray)',
                      padding: '2px 6px',
                      borderRadius: '6px',
                      fontWeight: 700
                    }}>
                      {details.badge}
                    </span>
                  </div>
                  <p style={{ fontSize: '11px', color: 'var(--color-text-gray)', marginTop: '4px', lineHeight: '1.3', margin: 0 }}>{details.desc}</p>
                </div>

                <ChevronRight size={16} style={{ color: 'var(--color-text-muted)', opacity: 0.6 }} />
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Main UI Content
  const mainContent = (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      
      {/* 1. Large Rounded White QR Code Card */}
      <div 
        onClick={handleCopy}
        onMouseEnter={() => setIsHoveredQr(true)}
        onMouseLeave={() => setIsHoveredQr(false)}
        style={{
          background: '#ffffff',
          padding: '14px 14px 10px 14px',
          borderRadius: '24px',
          width: '190px',
          margin: '0 auto 16px auto',
          boxShadow: copied 
            ? '0 0 25px rgba(38, 161, 123, 0.6), 0 8px 30px rgba(0, 0, 0, 0.5)' 
            : isHoveredQr 
              ? '0 0 20px rgba(255, 102, 0, 0.45), 0 8px 30px rgba(0, 0, 0, 0.4)' 
              : '0 8px 30px rgba(0, 0, 0, 0.3), 0 0 15px rgba(230, 255, 45, 0.04)',
          border: copied 
            ? '2px solid var(--color-mint)' 
            : isHoveredQr 
              ? '2px solid var(--color-primary)' 
              : '2px solid rgba(255, 255, 255, 0.95)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '10px',
          cursor: 'pointer',
          transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
          position: 'relative',
          overflow: 'hidden'
        }}
      >
        {/* Floating tooltip/badge that slides in on hover or copy */}
        <div style={{
          position: 'absolute',
          top: '6px',
          left: '50%',
          transform: 'translateX(-50%)',
          background: copied ? '#26A17B' : 'rgba(0, 0, 0, 0.85)',
          color: 'white',
          fontSize: '9px',
          padding: '3px 10px',
          borderRadius: '20px',
          fontWeight: 700,
          opacity: (isHoveredQr || copied) ? 1 : 0,
          transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
          pointerEvents: 'none',
          whiteSpace: 'nowrap',
          boxShadow: '0 2px 8px rgba(0,0,0,0.25)'
        }}>
          {copied ? '✓ Copiado!' : 'Clique para copiar'}
        </div>

        {address ? (
          <img 
            src={qrCodeUrl}
            alt={`QR Code ${activeChain}`} 
            style={{ width: '100%', height: 'auto', borderRadius: '14px', display: 'block' }}
          />
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '154px', color: '#000', fontSize: '12px', fontWeight: 'bold' }}>
            Endereço não disponível
          </div>
        )}
        <div style={{
          fontFamily: 'var(--font-mono)',
          fontSize: '12px',
          color: copied ? '#26A17B' : '#121412',
          fontWeight: 700,
          letterSpacing: '0.02em',
          background: copied ? 'rgba(38, 161, 123, 0.1)' : 'rgba(0,0,0,0.04)',
          padding: '4px 10px',
          borderRadius: '8px',
          wordBreak: 'break-all',
          textAlign: 'center',
          userSelect: 'all',
          transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)'
        }}>
          {copied ? '✓ Endereço Copiado!' : truncateAddress(address)}
        </div>
      </div>

      {/* 2. Form info rows */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        
        {/* Row 1: Receive Token (Fixed to USDT) */}
        <div style={{
          background: 'rgba(255, 255, 255, 0.02)',
          border: '1px solid var(--border-glass)',
          borderRadius: '18px',
          padding: '14px 18px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          <span style={{ fontSize: '13px', color: 'var(--color-text-gray)', fontWeight: 500 }}>Moeda de Recebimento</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'rgba(38, 161, 123, 0.1)', border: '1px solid rgba(38, 161, 123, 0.2)', padding: '4px 10px', borderRadius: '10px' }}>
            <UsdtIcon size={14} />
            <span style={{ fontSize: '13px', color: 'white', fontWeight: 700 }}>USDT</span>
          </div>
        </div>

        {/* Row 2: Network Selector (Clickable Row) */}
        <div 
          onClick={() => setShowNetworkMenu(true)}
          onMouseEnter={() => setIsHoveredNetwork(true)}
          onMouseLeave={() => setIsHoveredNetwork(false)}
          style={{
            background: isHoveredNetwork ? 'rgba(255, 255, 255, 0.04)' : 'rgba(255, 255, 255, 0.02)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: '18px',
            padding: '14px 18px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            cursor: 'pointer',
            transition: 'all 0.15s ease'
          }}
        >
          <span style={{ fontSize: '13px', color: 'var(--color-text-gray)', fontWeight: 500 }}>Rede de Depósito</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {activeChain === 'SOLANA' && <SolanaIcon size={14} />}
            {activeChain === 'TRON' && <TronIcon size={14} />}
            {activeChain === 'BASE' && <BaseIcon size={14} />}
            {activeChain === 'ETHEREUM' && <EthereumIcon size={14} />}
            <span style={{ fontSize: '13px', color: 'white', fontWeight: 600 }}>
              {activeChain === 'SOLANA' ? 'Solana (SPL)' : activeChain === 'TRON' ? 'TRON (TRC-20)' : activeChain === 'BASE' ? 'Base L2' : 'Ethereum L1'}
            </span>
            <ChevronRight size={14} style={{ color: 'var(--color-text-muted)', marginLeft: '2px' }} />
          </div>
        </div>

        {/* Row 3: Top Up Fee (FREE) */}
        <div style={{
          background: 'rgba(255, 255, 255, 0.02)',
          border: '1px solid var(--border-glass)',
          borderRadius: '18px',
          padding: '14px 18px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          <span style={{ fontSize: '13px', color: 'var(--color-text-gray)', fontWeight: 500 }}>Taxa de Depósito</span>
          <span style={{ fontSize: '13px', color: 'var(--color-mint)', fontWeight: 700 }}>Grátis (Free)</span>
        </div>

        {/* Row 4: Minimum Amount (1.00 USDT) */}
        <div style={{
          background: 'rgba(255, 255, 255, 0.02)',
          border: '1px solid var(--border-glass)',
          borderRadius: '18px',
          padding: '14px 18px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          <span style={{ fontSize: '13px', color: 'var(--color-text-gray)', fontWeight: 500 }}>Depósito Mínimo</span>
          <span style={{ fontSize: '13px', color: 'white', fontWeight: 700 }}>1.00 USDT</span>
        </div>

      </div>

      {/* 3. Safety Advice Card */}
      <div style={{
        background: 'rgba(255, 255, 255, 0.01)',
        border: '1px solid rgba(255, 255, 255, 0.03)',
        borderRadius: '20px',
        padding: '14px 16px',
        display: 'flex',
        gap: '12px',
        alignItems: 'flex-start',
        marginTop: '12px',
        marginBottom: '20px'
      }}>
        <MessageSquare size={16} style={{ color: 'var(--color-text-gray)', flexShrink: 0, marginTop: '2px' }} />
        <p style={{ fontSize: '11px', color: 'var(--color-text-gray)', lineHeight: '1.4', margin: 0, textAlign: 'left' }}>
          Use este endereço apenas para depósitos de USDT via rede{' '}
          <strong>
            {activeChain === 'SOLANA' ? 'Solana (SPL)' : activeChain === 'TRON' ? 'TRON (TRC-20)' : activeChain === 'BASE' ? 'Base L2' : 'Ethereum L1'}
          </strong>{' '}
          acima do valor mínimo para evitar a perda definitiva de fundos.
        </p>
      </div>

      {/* 4. Action Buttons */}
      <div style={{ display: 'flex', gap: '10px', marginTop: 'auto', paddingTop: '10px' }}>
        <button
          onClick={handleCopy}
          onMouseEnter={() => setIsHoveredCopy(true)}
          onMouseLeave={() => setIsHoveredCopy(false)}
          style={{
            flex: 1,
            background: copied ? 'rgba(230, 255, 45, 0.08)' : isHoveredCopy ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.01)',
            border: copied ? '1px solid rgba(230, 255, 45, 0.3)' : '1px solid var(--border-glass)',
            color: copied ? 'var(--color-mint)' : 'white',
            borderRadius: '14px',
            padding: '14px',
            fontWeight: 700,
            fontSize: '13px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            transition: 'all 0.2s ease',
            fontFamily: 'var(--font-display)',
            outline: 'none'
          }}
        >
          {copied ? <Check size={16} /> : <Copy size={16} />}
          <span>{copied ? 'Copiado!' : 'Copiar'}</span>
        </button>

        <button
          onClick={handleShare}
          onMouseEnter={() => setIsHoveredShare(true)}
          onMouseLeave={() => setIsHoveredShare(false)}
          style={{
            flex: 1,
            background: isHoveredShare ? 'var(--color-primary-hover)' : 'var(--color-primary)',
            border: 'none',
            color: 'black',
            borderRadius: '14px',
            padding: '14px',
            fontWeight: 700,
            fontSize: '13px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            transition: 'all 0.2s ease',
            boxShadow: '0 8px 24px var(--color-mint-glow)',
            fontFamily: 'var(--font-display)',
            outline: 'none'
          }}
        >
          <Share2 size={16} />
          <span>{shared ? 'Copiado!' : 'Compartilhar'}</span>
        </button>
      </div>

    </div>
  );

  if (inline) {
    return mainContent;
  }

  return (
    <div className="kast-drawer-overlay" onClick={onClose}>
      <div className="kast-drawer" onClick={(e) => e.stopPropagation()} style={{ background: 'var(--bg-dark-app)', maxWidth: '440px', maxHeight: '92%' }}>
        <div className="kast-drawer-handle" />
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
