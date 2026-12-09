import { trackEvent } from './analytics';

/**
 * Client-side anti-inspection & Self-XSS deterrent for end-user routes.
 * Automatically bypassed on /admin routes and localhost development.
 */
export function initClientShield() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  const isAdminRoute = window.location.pathname.toLowerCase().startsWith('/admin');
  if (isLocal || isAdminRoute) return;

  let lastLoggedAt = 0;
  const logAttempt = (trigger: string) => {
    const now = Date.now();
    if (now - lastLoggedAt < 5000) return;
    lastLoggedAt = now;
    trackEvent('security_inspect_attempt', { trigger, path: window.location.pathname });
  };

  // 1. Bloqueia clique direito (menu de contexto) fora de inputs editáveis
  document.addEventListener('contextmenu', (e) => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
      return;
    }
    e.preventDefault();
    logAttempt('contextmenu');
  });

  // 2. Bloqueia atalhos de DevTools / View Source / Save Page
  document.addEventListener('keydown', (e) => {
    const key = e.key?.toUpperCase();
    const ctrlOrMeta = e.ctrlKey || e.metaKey;

    if (
      key === 'F12' ||
      (ctrlOrMeta && e.shiftKey && ['I', 'J', 'C', 'K'].includes(key)) ||
      (ctrlOrMeta && ['U', 'S'].includes(key))
    ) {
      e.preventDefault();
      e.stopPropagation();
      logAttempt(key === 'F12' ? 'F12' : `shortcut_${key}`);
    }
  });

  // 3. Aviso anti Self-XSS no console (padrão Binance / Discord)
  try {
    console.log(
      '%cPARE!',
      'color: #FF6B2B; font-size: 42px; font-weight: 800; text-shadow: 0 2px 10px rgba(255,107,43,0.4);'
    );
    console.log(
      '%cEsta área é restrita. Nunca cole códigos aqui — isso pode dar acesso à sua conta KorePay.',
      'color: #FAFAFA; font-size: 14px; font-weight: 600;'
    );
  } catch {}
}
