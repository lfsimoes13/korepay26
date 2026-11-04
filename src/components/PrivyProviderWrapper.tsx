import React from 'react';
import { PrivyProvider } from '@privy-io/react-auth';

interface PrivyWrapperProps {
  children: React.ReactNode;
  appId: string | null;
}

export const PrivyProviderWrapper: React.FC<PrivyWrapperProps> = ({ children, appId }) => {
  // If no App ID is provided, we just render the children directly.
  // In the App, we will mock the authentication state for the Simulation Mode.
  if (!appId || appId.trim() === '' || appId === 'simulation') {
    return <>{children}</>;
  }

  return (
    <PrivyProvider
      appId={appId}
      config={{
        loginMethods: ['email', 'google', 'wallet', 'telegram'],
        appearance: {
          theme: 'dark',
          accentColor: '#FF6600', // KorePay Orange
          logo: '/korepay-logo.png',
          showWalletLoginFirst: false,
        },
        // We configure the chains Privy supports. For TRON (Tier 2), Privy handles it via custom signing,
        // so we don't strictly need to configure an EVM chain, but EVM standard chain is kept as fallback.
      }}
    >
      {children}
    </PrivyProvider>
  );
};
