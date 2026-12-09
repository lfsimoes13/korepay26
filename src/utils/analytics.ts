import posthog from 'posthog-js';

let initialized = false;

export function initAnalytics() {
  if (initialized || typeof window === 'undefined') return;
  const key = import.meta.env.VITE_POSTHOG_KEY;
  const host = import.meta.env.VITE_POSTHOG_HOST || 'https://us.i.posthog.com';
  if (!key) return;

  posthog.init(key, {
    api_host: host,
    person_profiles: 'identified_only',
    autocapture: true,
    capture_pageview: true,
    capture_pageleave: true,
    session_recording: {
      maskAllInputs: true,
      maskTextSelector: '.ph-no-capture, [data-sensitive="true"]',
    },
  });
  initialized = true;
}

export function identifyAnalyticsUser(user: {
  userId: string;
  email?: string;
  username?: string;
  fullName?: string;
  kycStatus?: string | null;
}) {
  if (!initialized || !user?.userId) return;
  posthog.identify(user.userId, {
    email: user.email || undefined,
    username: user.username || undefined,
    name: user.fullName || user.username || user.email || undefined,
    kyc_status: user.kycStatus || undefined,
  });
}

export function trackEvent(event: string, properties?: Record<string, any>) {
  if (!initialized) return;
  posthog.capture(event, properties);
}

export function resetAnalytics() {
  if (!initialized) return;
  posthog.reset();
}
