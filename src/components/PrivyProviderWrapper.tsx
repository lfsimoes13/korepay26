import React, { useEffect, useMemo, useState } from 'react';
import { PrivyProvider } from '@privy-io/react-auth';

interface PrivyWrapperProps {
  children: React.ReactNode;
  appId: string | null;
}

export const PrivyProviderWrapper: React.FC<PrivyWrapperProps> = ({ children, appId }) => {
  const [googleEnabled, setGoogleEnabled] = useState(false);

  // Descobre em tempo real se Google OAuth está ativo no Privy Dashboard para evitar botão quebrado (403)
  useEffect(() => {
    if (!appId || appId.trim() === '' || appId === 'simulation') return;
    let cancelled = false;
    fetch(`https://auth.privy.io/api/v1/apps/${encodeURIComponent(appId)}`, {
      headers: { 'privy-app-id': appId }
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d && typeof d.google_oauth === 'boolean') {
          setGoogleEnabled(d.google_oauth);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [appId]);

  const allowTelegramLogin = useMemo(() => {
    try {
      const hasExplicitTgTrigger = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('_tg');
      if (hasExplicitTgTrigger) return true;
      if (localStorage.getItem('korepay_disable_tg_autologin') === '1') return false;
      const raw = localStorage.getItem('korepay_login_pref');
      if (!raw) return false;
      if (raw === 'telegram') return true;
      const parsed = JSON.parse(raw);
      return parsed?.method === 'telegram';
    } catch {
      return false;
    }
  }, []);

  const config = useMemo(() => {
    const methods: Array<'email' | 'google' | 'wallet' | 'telegram'> = ['email', 'wallet'];
    if (googleEnabled) methods.splice(1, 0, 'google');
    if (allowTelegramLogin) methods.push('telegram');
    return {
      loginMethods: methods,
      appearance: {
        theme: 'dark' as const,
        accentColor: '#FF6600' as `#${string}`,
        logo: '/korepay-logo.png',
        showWalletLoginFirst: false,
      },
    };
  }, [allowTelegramLogin, googleEnabled]);

  // If no App ID is provided, we just render the children directly.
  if (!appId || appId.trim() === '' || appId === 'simulation') {
    return <>{children}</>;
  }

  return (
    <PrivyProvider appId={appId} config={config}>
      {children}
    </PrivyProvider>
  );
};
