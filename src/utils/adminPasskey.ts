/**
 * Admin WebAuthn / Touch ID / Face ID (Passkey) Helper
 * Usa o autenticador nativo da plataforma (Secure Enclave do MacBook / iOS)
 * sem SDKs externos pagos.
 */

const STORAGE_PREFIX = 'korepay_admin_passkey_v1:';

function toBase64Url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str: string): Uint8Array {
  const base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function isPlatformPasskeySupported(): Promise<boolean> {
  try {
    if (typeof window === 'undefined' || !window.PublicKeyCredential) return false;
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function getStoredPasskeyId(adminEmail: string): string | null {
  try {
    return localStorage.getItem(`${STORAGE_PREFIX}${adminEmail.toLowerCase().trim()}`);
  } catch {
    return null;
  }
}

export async function registerAdminPasskey(adminEmail: string): Promise<string> {
  const email = adminEmail.toLowerCase().trim() || 'admin@korepay.io';
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const userId = new TextEncoder().encode(email);

  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: {
        name: 'KorePay Admin',
        id: window.location.hostname
      },
      user: {
        id: userId,
        name: email,
        displayName: `KorePay Admin (${email})`
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },   // ES256 (Apple Secure Enclave)
        { type: 'public-key', alg: -257 }  // RS256 fallback
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred'
      },
      timeout: 60000
    }
  })) as PublicKeyCredential | null;

  if (!cred) {
    throw new Error('Cadastro de Touch ID cancelado.');
  }

  const credId = toBase64Url(cred.rawId);
  localStorage.setItem(`${STORAGE_PREFIX}${email}`, credId);
  return credId;
}

export async function verifyAdminPasskey(adminEmail: string): Promise<boolean> {
  const email = adminEmail.toLowerCase().trim() || 'admin@korepay.io';
  const storedId = getStoredPasskeyId(email);
  if (!storedId) {
    await registerAdminPasskey(email);
    return true;
  }

  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      rpId: window.location.hostname,
      allowCredentials: [
        {
          type: 'public-key',
          id: fromBase64Url(storedId) as BufferSource,
          transports: ['internal']
        }
      ],
      userVerification: 'required',
      timeout: 60000
    }
  });

  if (!assertion) {
    throw new Error('Verificação Touch ID cancelada.');
  }
  return true;
}
