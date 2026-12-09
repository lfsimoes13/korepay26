import React, { useEffect, useState } from 'react';
import { Gift, Copy, Check, Share2 } from 'lucide-react';
import type { InviteSummary } from './ReferralBottomSheet';

interface CardReferralSectionProps {
  userId: string;
  preloadedSummary?: InviteSummary | null;
  preloadedLoading?: boolean;
  logAction?: (type: 'info' | 'success' | 'error' | 'web3', msg: string) => void;
}

export const CardReferralSection: React.FC<CardReferralSectionProps> = ({
  userId,
  preloadedSummary,
  preloadedLoading,
  logAction
}) => {
  const [loading, setLoading] = useState(preloadedSummary === undefined);
  const [summary, setSummary] = useState<InviteSummary | null>(preloadedSummary ?? null);
  const [copied, setCopied] = useState<'code' | 'invite' | null>(null);

  useEffect(() => {
    if (preloadedSummary !== undefined) {
      setSummary(preloadedSummary);
      setLoading(Boolean(preloadedLoading));
      return;
    }
    let active = true;
    setLoading(true);
    fetch('/api/rain-gateway?action=get-my-invite-summary')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.success) return;
        setSummary({
          code: String(data.code || ''),
          active: data.active !== false,
          referralsCount: Math.max(0, Number(data.referralsCount) || 0),
          goal: Math.max(1, Number(data.goal) || 10)
        });
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userId, preloadedSummary, preloadedLoading]);

  const goal = summary?.goal || 10;
  const count = summary?.referralsCount || 0;
  const pct = Math.min(100, Math.round((count / goal) * 100));
  const goalReached = count >= goal;
  const code = summary?.code || '';

  const copyText = async (value: string, kind: 'code' | 'invite') => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      logAction?.('success', kind === 'code' ? `Código ${code} copiado!` : 'Convite copiado!');
      setTimeout(() => setCopied((prev) => (prev === kind ? null : prev)), 2000);
    } catch {}
  };

  const handleShare = async () => {
    if (!code) return;
    const shareText = `Entre na KorePay usando meu código de convite: ${code}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Convite KorePay', text: shareText });
        return;
      } catch {}
    }
    await copyText(shareText, 'invite');
  };

  return (
    <div
      style={{
        marginTop: 14,
        maxWidth: 375,
        marginLeft: 'auto',
        marginRight: 'auto',
        padding: '16px',
        background: '#141417',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: 20,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        boxSizing: 'border-box'
      }}
    >
      {/* Header + Contagem */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 11,
              background: 'rgba(255, 107, 43, 0.14)',
              border: '1px solid rgba(255, 107, 43, 0.28)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FF6B2B',
              flexShrink: 0
            }}
          >
            <Gift size={18} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14.5, fontWeight: 700, color: '#FAFAFA', letterSpacing: '-0.01em' }}>
              Convidar pessoas
            </div>
            <div style={{ fontSize: 12, color: '#8C929C', marginTop: 1 }}>
              Compartilhe seu código de convite exclusivo
            </div>
          </div>
        </div>

        <div
          style={{
            padding: '4px 10px',
            borderRadius: 999,
            background: goalReached ? 'rgba(34, 197, 94, 0.14)' : 'rgba(255, 107, 43, 0.14)',
            border: goalReached ? '1px solid rgba(34, 197, 94, 0.3)' : '1px solid rgba(255, 107, 43, 0.28)',
            color: goalReached ? '#4ADE80' : '#FF8E53',
            fontSize: 12,
            fontWeight: 700,
            fontVariantNumeric: 'tabular-nums',
            flexShrink: 0
          }}
        >
          {Math.min(count, goal)}/{goal}
        </div>
      </div>

      {/* Box do código de convite */}
      <div
        style={{
          background: '#0d0d10',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: 14,
          padding: '11px 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 10.5, fontWeight: 600, color: '#71717A', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Seu código de convite
          </div>
          <div
            style={{
              marginTop: 2,
              fontSize: 16,
              fontWeight: 800,
              fontFamily: 'var(--font-mono)',
              color: code ? '#FAFAFA' : '#71717A',
              letterSpacing: '0.04em',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
          >
            {loading ? 'Carregando...' : code || 'Indisponível'}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <button
            type="button"
            disabled={!code}
            onClick={() => copyText(code, 'code')}
            style={{
              height: 34,
              padding: '0 11px',
              borderRadius: 10,
              border: '1px solid rgba(255, 255, 255, 0.1)',
              background: copied === 'code' ? 'rgba(34, 197, 94, 0.16)' : 'rgba(255, 255, 255, 0.06)',
              color: copied === 'code' ? '#4ADE80' : '#FAFAFA',
              fontSize: 12,
              fontWeight: 600,
              cursor: code ? 'pointer' : 'not-allowed',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5
            }}
          >
            {copied === 'code' ? <Check size={13} /> : <Copy size={13} />}
            {copied === 'code' ? 'Copiado' : 'Copiar'}
          </button>

          <button
            type="button"
            disabled={!code}
            onClick={handleShare}
            title="Compartilhar convite"
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              border: 'none',
              background: 'linear-gradient(135deg, #FF6B2B 0%, #FF8E53 100%)',
              color: '#FFFFFF',
              cursor: code ? 'pointer' : 'not-allowed',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            {copied === 'invite' ? <Check size={14} /> : <Share2 size={14} />}
          </button>
        </div>
      </div>

      {/* Barra de progresso até 10 indicados */}
      <div>
        <div
          style={{
            width: '100%',
            height: 8,
            borderRadius: 999,
            background: 'rgba(255, 255, 255, 0.08)',
            overflow: 'hidden'
          }}
        >
          <div
            style={{
              width: `${pct}%`,
              height: '100%',
              borderRadius: 999,
              background: goalReached
                ? 'linear-gradient(90deg, #22C55E 0%, #4ADE80 100%)'
                : 'linear-gradient(90deg, #FF6B2B 0%, #FF914D 100%)',
              transition: 'width 0.4s ease'
            }}
          />
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: 7,
            fontSize: 11.5,
            color: '#8C929C'
          }}
        >
          <span style={{ color: goalReached ? '#4ADE80' : '#D4D4D8', fontWeight: 600 }}>
            {goalReached
              ? `Meta de ${goal} indicados atingida! (${count} no total)`
              : `${count} ${count === 1 ? 'indicado' : 'indicados'}`}
          </span>
          <span>Meta: {goal} indicados</span>
        </div>
      </div>
    </div>
  );
};
