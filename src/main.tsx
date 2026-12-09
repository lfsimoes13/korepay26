import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { App } from './App.tsx'
import { initAnalytics } from './utils/analytics'
import { initClientShield } from './utils/clientShield'

initAnalytics()
initClientShield()

// Global polyfills fallback for Web3 libraries in the browser
if (typeof window !== 'undefined') {
  (window as any).global = window;

  // Telegram WebApp setup
  try {
    const tg = (window as any).Telegram?.WebApp;
    if (tg) {
      tg.ready?.();
      tg.expand?.();
      tg.enableClosingConfirmation?.();
      document.documentElement.classList.add('in-telegram');
      document.body.classList.add('in-telegram');
      try {
        tg.setHeaderColor?.('#06070a');
        tg.setBackgroundColor?.('#06070a');
      } catch {}
    }
    if (window.self !== window.top) {
      document.documentElement.classList.add('in-iframe');
      document.body.classList.add('in-iframe');
    }
  } catch (err) {
    console.warn('[Telegram WebApp init]', err);
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
