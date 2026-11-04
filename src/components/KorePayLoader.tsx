import React from 'react';

interface KorePayLoaderProps {
  text?: string;
}

export const KorePayLoader: React.FC<KorePayLoaderProps> = ({ text }) => {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100dvh',
        background: '#000000',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 999999,
        overflow: 'hidden',
      }}
    >
      {/* 9:16 Full Screen KorePay Logo Animated GIF */}
      <img
        src="/korepay-loader.gif"
        alt="KorePay"
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          objectPosition: 'center',
          maxWidth: '520px',
        }}
      />

      {/* Subtle modern status indicator at the bottom */}
      {text && (
        <div
          style={{
            position: 'absolute',
            bottom: '48px',
            left: 0,
            right: 0,
            textAlign: 'center',
            zIndex: 10,
            padding: '0 20px',
            pointerEvents: 'none',
          }}
        >
          <span
            style={{
              display: 'inline-block',
              fontSize: '11px',
              fontWeight: 800,
              letterSpacing: '0.12em',
              color: 'rgba(255, 255, 255, 0.75)',
              textTransform: 'uppercase',
              fontFamily: 'var(--font-sans)',
              background: 'rgba(10, 10, 15, 0.75)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              padding: '8px 20px',
              borderRadius: '100px',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              boxShadow: '0 8px 30px rgba(0, 0, 0, 0.7)',
            }}
          >
            {text}
          </span>
        </div>
      )}
    </div>
  );
};

export default KorePayLoader;
