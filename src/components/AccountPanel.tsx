import React from 'react';
import {
  Settings,
  ShieldCheck,
  Percent,
  MessageCircle,
  LogOut,
  ChevronRight,
  CheckCircle2,
  Clock
} from 'lucide-react';
import { CardReferralSection } from './CardReferralSection';
import type { InviteSummary } from './ReferralBottomSheet';

interface AccountPanelProps {
  userId: string;
  fullName: string;
  username?: string;
  email: string;
  avatarUrl: string | null;
  kycStatus: string;
  referralSummary: InviteSummary | null;
  referralLoading: boolean;
  onStartKYC?: () => void;
  onOpenSettings: (view?: 'MENU' | 'PERSONAL' | 'SECURITY' | 'DEVICES' | 'NOTIFICATIONS' | 'LANGUAGE' | 'FEES' | 'PRIVACY') => void;
  onOpenReferralSheet: () => void;
  onLogout: () => void;
  logAction?: (type: 'info' | 'success' | 'error' | 'web3', msg: string) => void;
}

export const AccountPanel: React.FC<AccountPanelProps> = ({
  userId,
  fullName,
  username,
  email,
  avatarUrl,
  kycStatus,
  referralSummary,
  referralLoading,
  onStartKYC,
  onOpenSettings,
  onOpenReferralSheet,
  onLogout,
  logAction,
}) => {
  const isApproved = kycStatus === 'APPROVED';
  const cleanName = fullName?.trim() || (username ? `@${username}` : 'Conta KorePay');
  const cleanHandle = username ? `@${username.replace(/^@/, '')}` : '';
  const showEmail = email && !email.endsWith('@korepay.com') && !email.startsWith('didprivy') ? email : '';
  const initials = (cleanName || 'KP').slice(0, 2).toUpperCase();

  const openSupport = () => {
    const url = 'https://t.me/supp_korepaybot';
    const tg = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : null;
    if (tg?.openTelegramLink) {
      try {
        tg.openTelegramLink(url);
        return;
      } catch {}
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingBottom: 112 }}>
      {/* Profile Hero Card */}
      <div
        onClick={() => onOpenSettings('PERSONAL')}
        style={{
          background: '#141417',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: 20,
          padding: '16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          cursor: 'pointer',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: '50%',
              overflow: 'hidden',
              background: 'linear-gradient(135deg, #FF6B2B 0%, #FF914D 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 16,
              fontWeight: 700,
              color: '#FFFFFF',
              flexShrink: 0,
            }}
          >
            {avatarUrl ? (
              <img src={avatarUrl} alt={cleanName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              initials
            )}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#FAFAFA', letterSpacing: '-0.01em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {cleanName}
            </div>
            <div style={{ fontSize: 12.5, color: '#8C929C', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {[cleanHandle, showEmail].filter(Boolean).join(' · ') || 'Minha conta'}
            </div>
          </div>
        </div>
        <ChevronRight size={17} color="#52525B" style={{ flexShrink: 0 }} />
      </div>

      {/* KYC Status Card */}
      <div
        onClick={() => (!isApproved ? onStartKYC?.() : onOpenSettings('PERSONAL'))}
        style={{
          background: isApproved ? 'rgba(34, 197, 94, 0.07)' : 'rgba(255, 107, 43, 0.08)',
          border: isApproved ? '1px solid rgba(34, 197, 94, 0.22)' : '1px solid rgba(255, 107, 43, 0.25)',
          borderRadius: 16,
          padding: '13px 15px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          cursor: 'pointer',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {isApproved ? <CheckCircle2 size={18} color="#4ADE80" /> : <Clock size={18} color="#FF8E53" />}
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 600, color: '#FAFAFA' }}>
              {isApproved ? 'Identidade verificada' : 'Verificação de identidade pendente'}
            </div>
            <div style={{ fontSize: 11.5, color: '#9CA3AF', marginTop: 1 }}>
              {isApproved ? 'Cartão Visa liberado para uso internacional' : 'Conclua o KYC para liberar o Cartão Visa'}
            </div>
          </div>
        </div>
        {!isApproved && <ChevronRight size={16} color="#FF8E53" />}
      </div>

      {/* Card de Convite (movido da Home para a área da Conta) */}
      <div onClick={onOpenReferralSheet} style={{ cursor: 'pointer' }}>
        <CardReferralSection
          userId={userId}
          preloadedSummary={referralSummary}
          preloadedLoading={referralLoading}
          logAction={logAction}
        />
      </div>

      {/* Atalhos da Conta & Configurações */}
      <div
        style={{
          background: '#141417',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: 18,
          overflow: 'hidden',
        }}
      >
        {[
          {
            icon: <Settings size={18} color="#E4E4E7" />,
            title: 'Configurações',
            sub: 'Dados, idioma, moeda e notificações',
            onClick: () => onOpenSettings('MENU'),
          },
          {
            icon: <ShieldCheck size={18} color="#E4E4E7" />,
            title: 'Segurança e dispositivos',
            sub: 'Face ID, PIN, 2FA e sessões ativas',
            onClick: () => onOpenSettings('SECURITY'),
          },
          {
            icon: <Percent size={18} color="#FF6B2B" />,
            title: 'Taxas e limites',
            sub: 'Consulte tarifas de depósito, envio e cartão',
            onClick: () => onOpenSettings('FEES'),
          },
          {
            icon: <MessageCircle size={18} color="#E4E4E7" />,
            title: 'Central de ajuda',
            sub: 'Suporte oficial no Telegram',
            onClick: openSupport,
          },
        ].map((item, idx) => (
          <React.Fragment key={item.title}>
            {idx > 0 && <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '0 16px' }} />}
            <button
              type="button"
              onClick={item.onClick}
              style={{
                width: '100%',
                background: 'transparent',
                border: 'none',
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 11,
                    background: 'rgba(255, 255, 255, 0.05)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {item.icon}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 600, color: '#FAFAFA' }}>{item.title}</div>
                  <div style={{ fontSize: 12, color: '#8C929C', marginTop: 1 }}>{item.sub}</div>
                </div>
              </div>
              <ChevronRight size={16} color="#52525B" style={{ flexShrink: 0 }} />
            </button>
          </React.Fragment>
        ))}
      </div>

      {/* Sair da conta */}
      <button
        type="button"
        onClick={onLogout}
        style={{
          width: '100%',
          padding: '14px',
          borderRadius: 16,
          background: 'rgba(239, 68, 68, 0.08)',
          border: '1px solid rgba(239, 68, 68, 0.2)',
          color: '#F87171',
          fontSize: 14,
          fontWeight: 600,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          cursor: 'pointer',
        }}
      >
        <LogOut size={16} /> Sair da conta
      </button>
    </div>
  );
};
