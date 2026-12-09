export interface BiometricDeviceRecord {
  credentialId: string;
  deviceLabel: string;
  kind: 'telegram' | 'webauthn';
  addedAt: string;
}

export interface UserSecurityPrefs {
  biometricEnabled: boolean;
  biometricDevices: BiometricDeviceRecord[];
  pinHash?: string | null; // SHA-256(userId + ':' + pin6) para fallback em Telegram Desktop/Web iframe
  requireBioOnOpen: boolean;
  requireBioForWithdraw: boolean;
  requireBioForCard: boolean;
  quietHoursEnabled: boolean;
  quietStart: string; // "22:00"
  quietEnd: string;   // "07:00"
  autoHideBalance: boolean;
  maxPerTransferUsd: number | null; // null = sem teto próprio
  freezeWithdrawals: boolean;
  emailNotifTransfers?: boolean; // Notificações por e-mail SOMENTE para dinheiro recebido e enviado
  email2faEnabled?: boolean;     // Verificação em 2 etapas (OTP 6 dígitos por e-mail) para envios/saques
  email2faEmail?: string | null; // E-mail verificado para notificações e 2FA
}

export const DEFAULT_SECURITY_PREFS: UserSecurityPrefs = {
  biometricEnabled: false,
  biometricDevices: [],
  pinHash: null,
  requireBioOnOpen: false,
  requireBioForWithdraw: false,
  requireBioForCard: false,
  quietHoursEnabled: false,
  quietStart: '22:00',
  quietEnd: '07:00',
  autoHideBalance: false,
  maxPerTransferUsd: null,
  freezeWithdrawals: false,
  emailNotifTransfers: true,
  email2faEnabled: false,
  email2faEmail: null
};

const PREFS_KEY = (uid: string) => `korepay_sec_prefs_${uid || 'default'}`;
const CRED_KEY = (uid: string) => `korepay_bio_cred_${uid || 'default'}`;

function toBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function isRunningInIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Dispositivo';
  const ua = navigator.userAgent || '';
  const isTg = !!(window as any)?.Telegram?.WebApp?.initData;

  let os = 'Dispositivo';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Macintosh|Mac OS/i.test(ua)) os = 'Mac';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Linux/i.test(ua)) os = 'Linux';

  if (isTg) return `${os} (Telegram)`;
  if (/CriOS|Chrome/i.test(ua) && !/Edg/i.test(ua)) return `${os} (Chrome)`;
  if (/Edg/i.test(ua)) return `${os} (Edge)`;
  if (/Safari/i.test(ua)) return `${os} (Safari)`;
  if (/Firefox/i.test(ua)) return `${os} (Firefox)`;
  return os;
}

export async function hashPin6(userId: string, pin: string): Promise<string> {
  const data = new TextEncoder().encode(`kp_pin_v1:${userId}:${pin.trim()}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyPin6(userId: string, pin: string, expectedHash?: string | null): Promise<boolean> {
  if (!expectedHash || !/^\d{6}$/.test(pin.trim())) return false;
  const h = await hashPin6(userId, pin.trim());
  return h === expectedHash;
}

/** Inicializa e retorna o Telegram BiometricManager caso disponível no Mini App (iOS/Android) */
async function getTelegramBiometricManager(): Promise<any | null> {
  try {
    const bm = (window as any)?.Telegram?.WebApp?.BiometricManager;
    if (!bm) return null;
    if (!bm.isInited) {
      await new Promise<void>((resolve) => {
        try {
          bm.init(() => resolve());
        } catch {
          resolve();
        }
        setTimeout(resolve, 1200);
      });
    }
    return bm.isBiometricAvailable ? bm : null;
  } catch {
    return null;
  }
}

export type BiometricEnv = 'telegram_native' | 'webauthn' | 'iframe_blocked' | 'unsupported';

export async function detectBiometricEnvironment(): Promise<BiometricEnv> {
  const tgBm = await getTelegramBiometricManager();
  if (tgBm) return 'telegram_native';
  if (isRunningInIframe()) return 'iframe_blocked';
  try {
    if (
      typeof window !== 'undefined' &&
      window.PublicKeyCredential &&
      typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
    ) {
      const ok = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      if (ok) return 'webauthn';
    }
  } catch {}
  return 'unsupported';
}

export function loadLocalSecurityPrefs(userId: string): UserSecurityPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY(userId));
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_SECURITY_PREFS,
        ...parsed,
        biometricDevices: Array.isArray(parsed?.biometricDevices) ? parsed.biometricDevices : []
      };
    }
  } catch {}
  return { ...DEFAULT_SECURITY_PREFS };
}

export function saveLocalSecurityPrefs(userId: string, prefs: UserSecurityPrefs) {
  try {
    localStorage.setItem(PREFS_KEY(userId), JSON.stringify(prefs));
  } catch {}
  fetch('/api/rain-gateway?action=save-user-prefs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ securityPrefs: prefs })
  }).catch(() => {});
}

export async function isBiometricAvailable(): Promise<boolean> {
  const env = await detectBiometricEnvironment();
  return env === 'telegram_native' || env === 'webauthn';
}

export function hasLocalBiometricCredential(userId: string): boolean {
  try {
    const prefs = loadLocalSecurityPrefs(userId);
    if (prefs.biometricDevices && prefs.biometricDevices.length > 0) return true;
    return !!localStorage.getItem(CRED_KEY(userId));
  } catch {
    return false;
  }
}

export async function registerUserBiometric(
  userId: string,
  displayName: string
): Promise<{ ok: boolean; device?: BiometricDeviceRecord; error?: string }> {
  const env = await detectBiometricEnvironment();

  // 1) Telegram Mini App nativo (iPhone Face ID / Touch ID e Android Digital)
  if (env === 'telegram_native') {
    const bm = await getTelegramBiometricManager();
    if (!bm) return { ok: false, error: 'Biometria do Telegram indisponível.' };

    if (!bm.isAccessGranted) {
      // Se o Telegram já pediu permissão antes e foi negada (ou está desativada nos Ajustes do iOS/Android),
      // requestAccess() não abre popup novamente — precisa chamar openSettings() para o usuário habilitar.
      if (bm.isAccessRequested) {
        try {
          bm.openSettings?.();
        } catch {}
        return {
          ok: false,
          error: 'O Face ID / Touch ID está desativado para o Telegram. Ative a permissão na tela de configurações que abrimos (ou em Ajustes → Telegram → Face ID) e tente novamente.'
        };
      }

      const granted = await new Promise<boolean>((resolve) => {
        try {
          bm.requestAccess({ reason: 'Ativar Face ID / Touch ID para proteger sua conta KorePay.' }, (ok: boolean) => resolve(!!ok));
        } catch {
          resolve(false);
        }
      });
      if (!granted) {
        try {
          bm.openSettings?.();
        } catch {}
        return {
          ok: false,
          error: 'Ative a permissão de Face ID / Touch ID para o Telegram nas configurações do aparelho e tente novamente.'
        };
      }
    }

    const authed = await new Promise<boolean>((resolve) => {
      try {
        bm.authenticate({ reason: 'Confirme sua biometria para vincular este dispositivo à KorePay.' }, (ok: boolean) => resolve(!!ok));
      } catch {
        resolve(false);
      }
    });
    if (!authed) return { ok: false, error: 'Biometria cancelada ou não reconhecida.' };

    const device: BiometricDeviceRecord = {
      credentialId: `tg_${bm.deviceId || Date.now()}`,
      deviceLabel: detectDeviceLabel(),
      kind: 'telegram',
      addedAt: new Date().toISOString()
    };
    try { localStorage.setItem(CRED_KEY(userId), device.credentialId); } catch {}
    return { ok: true, device };
  }

  // 2) Telegram Desktop / Web
  if (env === 'iframe_blocked') {
    return {
      ok: false,
      error: 'A biometria está disponível pelo aplicativo no celular ou direto no navegador. No computador, você pode configurar o PIN de 6 dígitos abaixo.'
    };
  }

  // 3) WebAuthn Passkey (Safari, Chrome, Edge, PWA fora de iframe)
  if (env === 'webauthn') {
    try {
      const challenge = new Uint8Array(32);
      crypto.getRandomValues(challenge);
      const uidBytes = new TextEncoder().encode((userId || 'korepay-user').slice(0, 48));
      const cred = (await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: 'KorePay' },
          user: {
            id: uidBytes,
            name: displayName || userId,
            displayName: displayName || 'Titular KorePay'
          },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 }
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
            residentKey: 'preferred'
          },
          timeout: 60000
        }
      })) as PublicKeyCredential | null;

      if (!cred) return { ok: false, error: 'Cadastro biométrico cancelado.' };
      const credId = toBase64Url(cred.rawId);
      try { localStorage.setItem(CRED_KEY(userId), credId); } catch {}
      const device: BiometricDeviceRecord = {
        credentialId: credId,
        deviceLabel: detectDeviceLabel(),
        kind: 'webauthn',
        addedAt: new Date().toISOString()
      };
      return { ok: true, device };
    } catch (err: any) {
      return {
        ok: false,
        error: err?.name === 'NotAllowedError' ? 'Biometria cancelada ou não autorizada.' : err?.message || 'Erro ao ativar biometria.'
      };
    }
  }

  return { ok: false, error: 'Este dispositivo não possui Touch ID / Face ID / Windows Hello disponível. Use o PIN de 6 dígitos.' };
}

export async function verifyUserBiometric(userId: string, prefsOverride?: UserSecurityPrefs): Promise<{ ok: boolean; error?: string }> {
  const prefs = prefsOverride || loadLocalSecurityPrefs(userId);
  const env = await detectBiometricEnvironment();

  // 1) Telegram Mini App nativo (iOS / Android) — só tenta biometria se estiver ativada e autorizada
  if (env === 'telegram_native' && prefs.biometricEnabled) {
    const bm = await getTelegramBiometricManager();
    if (bm && bm.isAccessGranted) {
      const authed = await new Promise<boolean>((resolve) => {
        try {
          bm.authenticate({ reason: 'Confirme sua identidade na KorePay.' }, (ok: boolean) => resolve(!!ok));
        } catch {
          resolve(false);
        }
      });
      if (authed) return { ok: true };
      if (!prefs.pinHash) {
        return { ok: false, error: 'Verificação biométrica cancelada no Telegram.' };
      }
      // Se o usuário também tiver PIN, cai no fallback de PIN abaixo
    }
  }

  // 2) WebAuthn Passkey (tenta todas as credenciais WebAuthn da conta — suporta iCloud/Google Passkeys sincronizadas!)
  if (env === 'webauthn') {
    try {
      const webauthnCreds = (prefs.biometricDevices || [])
        .filter((d) => d.kind === 'webauthn' && d.credentialId)
        .map((d) => d.credentialId);
      const localCred = localStorage.getItem(CRED_KEY(userId));
      if (localCred && !localCred.startsWith('tg_') && !webauthnCreds.includes(localCred)) {
        webauthnCreds.push(localCred);
      }

      if (webauthnCreds.length > 0) {
        const challenge = new Uint8Array(32);
        crypto.getRandomValues(challenge);
        const assertion = await navigator.credentials.get({
          publicKey: {
            challenge,
            allowCredentials: webauthnCreds.map((id) => ({
              type: 'public-key' as const,
              id: fromBase64Url(id) as BufferSource
            })),
            userVerification: 'required',
            timeout: 60000
          }
        });
        if (assertion) return { ok: true };
        return { ok: false, error: 'Verificação biométrica cancelada.' };
      }
    } catch (err: any) {
      // Se falhou WebAuthn mas usuário tem PIN configurado, cai no fallback de PIN abaixo
      if (!prefs.pinHash) {
        return {
          ok: false,
          error: err?.name === 'NotAllowedError'
            ? 'Verificação biométrica cancelada ou dispositivo ainda não cadastrado.'
            : err?.message || 'Falha na biometria.'
        };
      }
    }
  }

  // 3) Fallback PIN de 6 dígitos (Telegram Desktop/Web iframe ou aparelho secundário sem biometria)
  if (prefs.pinHash) {
    const entered = window.prompt('Digite seu PIN de segurança KorePay (6 dígitos):');
    if (entered === null) return { ok: false, error: 'Confirmação cancelada.' };
    const valid = await verifyPin6(userId, entered, prefs.pinHash);
    if (valid) return { ok: true };
    return { ok: false, error: 'PIN de segurança incorreto.' };
  }

  if (env === 'iframe_blocked') {
    return {
      ok: false,
      error: 'Confirme pelo celular ou cadastre um PIN de 6 dígitos em Perfil → Biometria e Segurança.'
    };
  }

  return { ok: false, error: 'Biometria não cadastrada neste dispositivo. Adicione-o em Perfil → Biometria e Segurança.' };
}

/** Verifica se o horário atual está dentro do período de bloqueio (quietHours) */
export function isWithinQuietHours(prefs: UserSecurityPrefs, now = new Date()): boolean {
  if (!prefs.quietHoursEnabled) return false;
  const parseMin = (hhmm: string) => {
    const [h, m] = String(hhmm || '00:00').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const start = parseMin(prefs.quietStart);
  const end = parseMin(prefs.quietEnd);
  const cur = now.getHours() * 60 + now.getMinutes();
  if (start === end) return false;
  if (start > end) return cur >= start || cur < end;
  return cur >= start && cur < end;
}
