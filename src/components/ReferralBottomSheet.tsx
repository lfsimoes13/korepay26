import React, { useState } from 'react';
import { Copy, Check, X, Share2, Send } from 'lucide-react';

export interface InviteSummary {
  code: string;
  active: boolean;
  referralsCount: number;
  goal: number;
}

interface ReferralBottomSheetProps {
  open: boolean;
  onClose: () => void;
  summary: InviteSummary | null;
  loading: boolean;
  logAction?: (type: 'info' | 'success' | 'error' | 'web3', msg: string) => void;
}

const WhatsAppSvg: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.77 14.07c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.91-1.26-4.81-4.19-4.96-4.38-.14-.19-1.18-1.57-1.18-2.99 0-1.42.75-2.12 1.01-2.41.27-.29.58-.36.77-.36.19 0 .39 0 .56.01.18.01.42-.07.66.5.24.58.82 2 .89 2.15.07.14.12.31.02.5-.09.19-.14.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.12.59.17.29.75 1.24 1.61 2.01 1.11.99 2.05 1.3 2.34 1.44.29.14.46.12.63-.07.17-.19.72-.84.91-1.13.19-.29.38-.24.64-.14.27.1 1.69.8 1.98.94.29.14.48.22.55.34.07.12.07.7-.17 1.38z" />
  </svg>
);

const XLogoSvg: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);

export const ReferralBottomSheet: React.FC<ReferralBottomSheetProps> = ({
  open,
  onClose,
  summary,
  loading,
  logAction
}) => {
  const [copied, setCopied] = useState<'code' | 'invite' | null>(null);

  if (!open) return null;

  const code = summary?.code || '';
  const goal = summary?.goal || 10;
  const count = summary?.referralsCount || 0;
  const pct = Math.min(100, Math.round((count / goal) * 100));
  const goalReached = count >= goal;
  const shareMessage = code
    ? `Entre na KorePay usando meu código de indicação: ${code}`
    : 'Entre na KorePay!';

  const copyText = async (value: string, kind: 'code' | 'invite') => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      logAction?.('success', kind === 'code' ? `Código ${code} copiado!` : 'Convite copiado!');
      setTimeout(() => setCopied((prev) => (prev === kind ? null : prev)), 2000);
    } catch {}
  };

  const openExternal = (url: string, isTelegram = false) => {
    const tg = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : null;
    if (isTelegram && tg?.openTelegramLink) {
      try {
        tg.openTelegramLink(url);
        return;
      } catch {}
    }
    if (tg?.openLink) {
      try {
        tg.openLink(url);
        return;
      } catch {}
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleMoreShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Convite KorePay', text: shareMessage });
        return;
      } catch {}
    }
    await copyText(shareMessage, 'invite');
  };

  const shareButtons = [
    {
      id: 'whatsapp',
      label: 'WhatsApp',
      icon: <WhatsAppSvg size={20} />,
      onClick: () => openExternal(`https://wa.me/?text=${encodeURIComponent(shareMessage)}`),
    },
    {
      id: 'telegram',
      label: 'Telegram',
      icon: <Send size={18} />,
      onClick: () =>
        openExternal(
          `https://t.me/share/url?url=${encodeURIComponent('https://t.me/KorePayAppBot')}&text=${encodeURIComponent(shareMessage)}`,
          true
        ),
    },
    {
      id: 'x',
      label: 'X',
      icon: <XLogoSvg size={17} />,
      onClick: () => openExternal(`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareMessage)}`),
    },
    {
      id: 'more',
      label: copied === 'invite' ? 'Copiado!' : 'Mais',
      icon: copied === 'invite' ? <Check size={18} color="#4ADE80" /> : <Share2 size={18} />,
      onClick: handleMoreShare,
    },
  ];

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100000,
        background: 'rgba(0, 0, 0, 0.72)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        padding: '0 8px'
      }}
    >
      <style>{`
        @keyframes kpSheetUp {
          from { transform: translateY(100%); opacity: 0.6; }
          to { transform: translateY(0); opacity: 1; }
        }
      `}</style>
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 420,
          background: '#141518',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderBottom: 'none',
          borderTopLeftRadius: 26,
          borderTopRightRadius: 26,
          padding: '10px 20px 28px',
          boxSizing: 'border-box',
          color: '#FAFAFA',
          boxShadow: '0 -18px 48px rgba(0, 0, 0, 0.65)',
          animation: 'kpSheetUp 0.24s cubic-bezier(0.22, 1, 0.36, 1) both'
        }}
      >
        {/* Drag Handle */}
        <div
          style={{
            width: 38,
            height: 4,
            borderRadius: 999,
            background: 'rgba(255, 255, 255, 0.2)',
            margin: '0 auto 16px'
          }}
        />

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <h3 style={{ margin: 0, fontSize: 19, fontWeight: 700, color: '#FAFAFA', letterSpacing: '-0.02em' }}>
            Convidar pessoas
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            style={{
              width: 32,
              height: 32,
              borderRadius: '50%',
              background: 'rgba(255, 255, 255, 0.07)',
              border: 'none',
              color: '#A1A1AA',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer'
            }}
          >
            <X size={16} />
          </button>
        </div>

        <p style={{ margin: '0 0 16px', fontSize: 13.5, color: '#9CA3AF', lineHeight: 1.45 }}>
          Compartilhe seu código de indicação abaixo para convidar amigos e novos membros para a KorePay.
        </p>

        {/* Progress Bar up to 10 referrals */}
        <div
          style={{
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            borderRadius: 14,
            padding: '12px 14px',
            marginBottom: 12
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, fontSize: 12 }}>
            <span style={{ color: goalReached ? '#4ADE80' : '#E4E4E7', fontWeight: 600 }}>
              {goalReached
                ? `Meta de ${goal} indicados atingida! (${count} no total)`
                : `${count} de ${goal} indicados`}
            </span>
            <span style={{ color: goalReached ? '#4ADE80' : '#FF8E53', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
              {Math.min(count, goal)}/{goal}
            </span>
          </div>
          <div style={{ width: '100%', height: 7, borderRadius: 999, background: 'rgba(255, 255, 255, 0.08)', overflow: 'hidden' }}>
            <div
              style={{
                width: `${pct}%`,
                height: '100%',
                borderRadius: 999,
                background: goalReached
                  ? 'linear-gradient(90deg, #22C55E 0%, #4ADE80 100%)'
                  : 'linear-gradient(90deg, #FF6B2B 0%, #FF914D 100%)',
                transition: 'width 0.35s ease'
              }}
            />
          </div>
        </div>

        {/* Code Row */}
        <div
          onClick={() => copyText(code, 'code')}
          style={{
            background: 'rgba(255, 255, 255, 0.05)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 14,
            padding: '14px 15px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            cursor: code ? 'pointer' : 'default',
            marginBottom: 20
          }}
        >
          <span style={{ fontSize: 13.5, color: '#9CA3AF', fontWeight: 500 }}>
            Código de indicação
          </span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 15.5,
                fontWeight: 700,
                letterSpacing: '0.06em',
                color: code ? '#FF8E53' : '#71717A'
              }}
            >
              {loading ? '••••••••' : code || 'INDISPONÍVEL'}
            </span>
            {copied === 'code' ? (
              <Check size={16} color="#4ADE80" />
            ) : (
              <Copy size={16} color="#D4D4D8" />
            )}
          </div>
        </div>

        {/* Share Quick Actions Row */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
          {shareButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              disabled={!code}
              onClick={btn.onClick}
              style={{
                background: 'transparent',
                border: 'none',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 7,
                cursor: code ? 'pointer' : 'not-allowed',
                opacity: code ? 1 : 0.45,
                padding: 0,
                color: '#FAFAFA'
              }}
            >
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: '50%',
                  background: '#22242A',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FAFAFA'
                }}
              >
                {btn.icon}
              </div>
              <span style={{ fontSize: 11.5, color: '#A1A1AA', fontWeight: 500 }}>{btn.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
