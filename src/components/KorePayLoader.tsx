import React, { useEffect, useState } from 'react';

interface KorePayLoaderProps {
  text?: string;
  onLogout?: () => void;
}

export const KorePayLoader: React.FC<KorePayLoaderProps> = ({ text, onLogout }) => {
  const [showEscape, setShowEscape] = useState(false);

  useEffect(() => {
    if (!onLogout) return;
    const t = window.setTimeout(() => setShowEscape(true), 8000);
    return () => window.clearTimeout(t);
  }, [onLogout]);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100dvh',
        background: '#050507',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '14px',
        zIndex: 999999,
      }}
    >
      <style>{`@keyframes kpMinimalSpin { to { transform: rotate(360deg); } }`}</style>
      <div
        style={{
          width: '28px',
          height: '28px',
          borderRadius: '50%',
          border: '2.5px solid rgba(255, 255, 255, 0.08)',
          borderTopColor: '#ff5e00',
          animation: 'kpMinimalSpin 0.55s linear infinite',
        }}
      />
      {text && (
        <span
          style={{
            fontSize: '11px',
            fontWeight: 600,
            letterSpacing: '0.06em',
            color: 'rgba(255, 255, 255, 0.5)',
            fontFamily: 'var(--font-sans)',
          }}
        >
          {text}
        </span>
      )}
      {onLogout && showEscape && (
        <button
          type="button"
          onClick={onLogout}
          style={{
            marginTop: '10px',
            background: 'rgba(255,255,255,0.06)',
            border: '1px solid rgba(255,255,255,0.14)',
            borderRadius: '999px',
            padding: '7px 14px',
            color: 'rgba(255,255,255,0.72)',
            fontSize: '12px',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Demorando? Sair / Trocar de conta
        </button>
      )}
    </div>
  );
};

export default KorePayLoader;
