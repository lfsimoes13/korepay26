import React, { useState } from 'react';
import { Lock } from 'lucide-react';

interface InviteGateScreenProps {
  getAccessToken: () => Promise<string | null>;
  onUnlocked: () => void;
  onLogout: () => void;
}

export function InviteGateScreen({ getAccessToken, onUnlocked, onLogout }: InviteGateScreenProps) {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase();
    if (!cleaned) {
      setError('Digite seu código de convite.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const token = await getAccessToken();
      const r = await fetch('/api/rain-gateway?action=redeem-app-invite', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ code: cleaned })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Código de convite inválido.');
      onUnlocked();
    } catch (err: any) {
      setError(err?.message || 'Não foi possível validar o código.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        position: 'relative',
        color: '#fff',
        backgroundColor: '#09090b',
        backgroundImage: `linear-gradient(95deg, rgba(9,9,11,0.92) 0%, rgba(9,9,11,0.68) 46%, rgba(9,9,11,0.14) 100%), url('/partner-bg.jpg')`,
        backgroundSize: 'cover',
        backgroundPosition: '76% center',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: 'clamp(28px, 5vw, 56px)'
      }}
    >
      {/* Top Official Logo */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <img src="/korepay-logo.png" alt="KorePay" style={{ height: 34, width: 'auto', objectFit: 'contain' }} />
      </div>

      {/* Editorial Left Block */}
      <div style={{ maxWidth: 520, margin: 'auto 0', padding: '40px 0' }}>
        <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: '0.14em', color: '#FF6B2B', textTransform: 'uppercase', marginBottom: 14 }}>
          Acesso Exclusivo por Convite
        </div>
        <h1 style={{ fontSize: 'clamp(36px, 5vw, 54px)', fontWeight: 700, lineHeight: 1.06, letterSpacing: '-0.03em', margin: '0 0 16px', color: '#fff' }}>
          Bem-vindo à<br />KorePay.
        </h1>
        <p style={{ fontSize: 17, color: 'rgba(255,255,255,0.76)', lineHeight: 1.55, margin: '0 0 28px', maxWidth: 440 }}>
          Para concluir sua entrada, insira o código de convite enviado por um membro ou representante KorePay.
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 400 }}>
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
            placeholder="EX.: KORE-VIP"
            autoFocus
            style={{
              height: 54,
              padding: '0 20px',
              borderRadius: 14,
              border: '1px solid rgba(255,255,255,0.22)',
              background: 'rgba(9,9,11,0.68)',
              backdropFilter: 'blur(10px)',
              color: '#fff',
              fontFamily: 'monospace',
              fontSize: 18,
              fontWeight: 700,
              letterSpacing: '0.08em',
              outline: 'none'
            }}
          />

          {error && (
            <div style={{ fontSize: 13.5, color: '#fca5a5', fontWeight: 500 }}>
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              height: 54,
              padding: '0 28px',
              borderRadius: 999,
              border: 'none',
              background: '#ffffff',
              color: '#09090b',
              fontWeight: 700,
              fontSize: 16,
              cursor: loading ? 'wait' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              boxShadow: '0 12px 32px rgba(0,0,0,0.38)'
            }}
          >
            {loading ? 'Validando código...' : 'Liberar Acesso →'}
          </button>
        </form>

        <div style={{ marginTop: 20 }}>
          <button
            type="button"
            onClick={onLogout}
            style={{ background: 'none', border: 'none', padding: 0, color: 'rgba(255,255,255,0.6)', fontSize: 13.5, cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 3 }}
          >
            Sair / Trocar de conta
          </button>
        </div>
      </div>

      {/* Footer */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'rgba(255,255,255,0.52)' }}>
        <Lock size={13} /> Comunidade privada KorePay
      </div>
    </div>
  );
}
