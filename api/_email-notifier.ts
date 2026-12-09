import crypto from 'crypto';
import { getUserPrefs, saveUserPrefs, SupportedLang } from './_user-prefs-service.js';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://elibcknfuogqbiljpofx.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
const RESEND_API_KEY = process.env.RESEND_API_KEY || '';
const RESEND_FROM = process.env.RESEND_FROM_EMAIL || 'KorePay <notificacoes@korepay.us.com>';

export type EmailOtpPurpose = 'enable_2fa' | 'disable_2fa' | 'withdraw' | 'test_notif';

function isRealEmail(e?: string | null): boolean {
  if (!e || typeof e !== 'string') return false;
  const clean = e.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return false;
  if (clean.endsWith('@korepay.com') || clean.endsWith('@shiftpay.com') || clean.startsWith('didprivy')) {
    return false;
  }
  return true;
}

export function maskEmailAddress(e: string): string {
  const clean = String(e || '').trim();
  const idx = clean.indexOf('@');
  if (idx <= 1) return clean;
  const local = clean.slice(0, idx);
  const domain = clean.slice(idx + 1);
  return `${local.slice(0, 2)}***@${domain}`;
}

async function fetchUserRecord(userIdOrEmail: string): Promise<{ id: string; email: string; kyc_data: Record<string, any> } | null> {
  if (!SUPABASE_URL || !SUPABASE_KEY || !userIdOrEmail) return null;
  const clean = userIdOrEmail.trim();
  const query = clean.includes('@')
    ? `email=eq.${encodeURIComponent(clean.toLowerCase())}`
    : `id=eq.${encodeURIComponent(clean)}`;
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/users?${query}&select=id,email,kyc_data&limit=1`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
      signal: AbortSignal.timeout(4000)
    });
    if (!r.ok) return null;
    const rows = await r.json();
    if (Array.isArray(rows) && rows.length > 0) {
      return {
        id: String(rows[0].id),
        email: String(rows[0].email || ''),
        kyc_data: (rows[0].kyc_data && typeof rows[0].kyc_data === 'object') ? rows[0].kyc_data : {}
      };
    }
  } catch {}
  return null;
}

async function patchUserKycData(userId: string, patch: Record<string, any>): Promise<boolean> {
  if (!SUPABASE_URL || !SUPABASE_KEY || !userId) return false;
  try {
    const cur = await fetchUserRecord(userId);
    const nextKyc = { ...(cur?.kyc_data || {}), ...patch };
    const r = await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`
      },
      body: JSON.stringify({ kyc_data: nextKyc }),
      signal: AbortSignal.timeout(4000)
    });
    return r.ok;
  } catch {
    return false;
  }
}

async function sendViaResend(params: { to: string; subject: string; html: string; text?: string }): Promise<{ ok: boolean; id?: string; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY || RESEND_API_KEY;
  if (!apiKey) {
    return { ok: false, error: 'RESEND_API_KEY não configurada no servidor.' };
  }
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || RESEND_FROM,
        to: [params.to],
        subject: params.subject,
        html: params.html,
        ...(params.text ? { text: params.text } : {})
      }),
      signal: AbortSignal.timeout(8000)
    });
    const data: any = await r.json().catch(() => ({}));
    if (!r.ok) {
      return { ok: false, error: data?.message || data?.error || `HTTP ${r.status}` };
    }
    return { ok: true, id: data?.id };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Erro de conexão com Resend.' };
  }
}

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildEmailLayout(title: string, subtitle: string, bodyHtml: string, footerNote: string): string {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:0;background:#09090B;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#FAFAFA;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#09090B;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background:#121216;border:1px solid #24242A;border-radius:18px;overflow:hidden;">
          <tr>
            <td style="padding:24px 28px 16px;border-bottom:1px solid #1E1E24;">
              <div style="font-size:18px;font-weight:800;letter-spacing:-0.02em;color:#FFFFFF;">
                <span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:#FF6600;margin-right:8px;vertical-align:middle;"></span>KorePay
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 28px;">
              <h1 style="margin:0 0 8px;font-size:20px;font-weight:700;color:#FFFFFF;letter-spacing:-0.02em;">${escapeHtml(title)}</h1>
              <p style="margin:0 0 22px;font-size:13.5px;line-height:1.5;color:#A1A1AA;">${escapeHtml(subtitle)}</p>
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background:#0D0D10;border-top:1px solid #1E1E24;font-size:11.5px;line-height:1.5;color:#71717A;">
              ${escapeHtml(footerNote)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Envia notificação por e-mail SOMENTE para dinheiro recebido ou enviado,
 * respeitando a preferência securityPrefs.emailNotifTransfers do usuário.
 */
export async function sendTransferEmailNotification(
  userIdOrEmail: string,
  params: {
    kind: 'received' | 'sent';
    amount: number;
    network?: string;
    txHash?: string;
    balanceAfter?: number;
  }
): Promise<boolean> {
  try {
    const userRec = await fetchUserRecord(userIdOrEmail);
    if (!userRec) return false;

    const prefs = await getUserPrefs(userRec.id);
    const sec = prefs.securityPrefs || {};
    // Ativo por padrão para todos; só não envia se o usuário tiver desativado explicitamente
    if (sec.emailNotifTransfers === false) return false;

    const targetEmail =
      (isRealEmail(sec.email2faEmail) ? sec.email2faEmail : '') ||
      (isRealEmail(userRec.kyc_data?.real_email) ? userRec.kyc_data.real_email : '') ||
      (isRealEmail(userRec.email) ? userRec.email : '');

    if (!targetEmail) return false;

    const lang: SupportedLang = prefs.lang || 'pt-BR';
    const isEn = lang !== 'pt-BR' && lang !== 'es';
    const isEs = lang === 'es';

    const amountFmt = Number(params.amount || 0).toFixed(2);
    const networkLabel = params.network || 'USDT';
    const dateStr = new Date().toLocaleString(lang === 'pt-BR' ? 'pt-BR' : 'en-US', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    const isReceived = params.kind === 'received';
    const accent = isReceived ? '#22C55E' : '#FF6600';
    const sign = isReceived ? '+' : '-';

    const subject = isReceived
      ? (isEn ? `KorePay: You received $${amountFmt} USDT` : isEs ? `KorePay: Recibiste $${amountFmt} USDT` : `KorePay: Você recebeu $${amountFmt} USDT`)
      : (isEn ? `KorePay: You sent $${amountFmt} USDT` : isEs ? `KorePay: Enviaste $${amountFmt} USDT` : `KorePay: Você enviou $${amountFmt} USDT`);

    const title = isReceived
      ? (isEn ? 'Money received' : isEs ? 'Dinero recibido' : 'Dinheiro recebido')
      : (isEn ? 'Money sent' : isEs ? 'Dinero enviado' : 'Dinheiro enviado');

    const subtitle = isReceived
      ? (isEn ? 'A new USDT credit has arrived in your KorePay account.' : isEs ? 'Un nuevo crédito en USDT llegó a tu cuenta KorePay.' : 'Um novo valor em USDT foi creditado na sua conta KorePay.')
      : (isEn ? 'Your USDT transfer has been processed.' : isEs ? 'Tu transferencia en USDT fue procesada.' : 'Sua transferência em USDT foi processada.');

    const balRow = typeof params.balanceAfter === 'number'
      ? `<tr>
          <td style="padding:10px 0;color:#A1A1AA;font-size:13px;border-top:1px solid #222229;">${isEn ? 'Current balance' : isEs ? 'Saldo actual' : 'Saldo atual'}</td>
          <td align="right" style="padding:10px 0;color:#FAFAFA;font-size:13px;font-weight:700;border-top:1px solid #222229;">$${params.balanceAfter.toFixed(2)} USDT</td>
        </tr>`
      : '';

    const hashRow = params.txHash
      ? `<tr>
          <td style="padding:10px 0;color:#A1A1AA;font-size:13px;border-top:1px solid #222229;">Hash</td>
          <td align="right" style="padding:10px 0;color:#A1A1AA;font-size:12px;font-family:monospace;border-top:1px solid #222229;">${escapeHtml(params.txHash.slice(0, 10))}...${escapeHtml(params.txHash.slice(-6))}</td>
        </tr>`
      : '';

    const bodyHtml = `
      <div style="background:#18181D;border:1px solid #27272F;border-radius:14px;padding:18px 20px;margin-bottom:18px;text-align:center;">
        <div style="font-size:12px;text-transform:uppercase;letter-spacing:0.08em;color:#A1A1AA;margin-bottom:6px;">${isReceived ? (isEn ? 'Received' : isEs ? 'Recibido' : 'Recebido') : (isEn ? 'Sent' : isEs ? 'Enviado' : 'Enviado')}</div>
        <div style="font-size:30px;font-weight:800;color:${accent};letter-spacing:-0.03em;">${sign}$${amountFmt} <span style="font-size:15px;font-weight:600;color:#A1A1AA;">USDT</span></div>
      </div>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
        <tr>
          <td style="padding:10px 0;color:#A1A1AA;font-size:13px;">${isEn ? 'Channel / Network' : isEs ? 'Canal / Red' : 'Canal / Rede'}</td>
          <td align="right" style="padding:10px 0;color:#FAFAFA;font-size:13px;font-weight:600;">${escapeHtml(networkLabel)}</td>
        </tr>
        <tr>
          <td style="padding:10px 0;color:#A1A1AA;font-size:13px;border-top:1px solid #222229;">${isEn ? 'Date' : isEs ? 'Fecha' : 'Data'}</td>
          <td align="right" style="padding:10px 0;color:#FAFAFA;font-size:13px;border-top:1px solid #222229;">${escapeHtml(dateStr)}</td>
        </tr>
        ${balRow}
        ${hashRow}
      </table>
    `;

    const footerNote = isEn
      ? 'You received this email because transfer notifications are enabled in your KorePay security settings.'
      : isEs
        ? 'Recibiste este correo porque las notificaciones de transferencias están activas en tu cuenta KorePay.'
        : 'Você recebeu este e-mail porque ativou as notificações de dinheiro recebido e enviado nas configurações da KorePay.';

    const html = buildEmailLayout(title, subtitle, bodyHtml, footerNote);
    const res = await sendViaResend({ to: targetEmail, subject, html });
    if (!res.ok) {
      console.warn('[EmailNotifier] Falha ao enviar e-mail de transferência:', res.error);
    }
    return res.ok;
  } catch (e) {
    console.warn('[EmailNotifier] Erro inesperado:', e);
    return false;
  }
}

// ─── 2FA por E-mail (OTP de 6 dígitos) ────────────────────────────────────────

function getOtpSigningSecret(): string {
  return process.env.RESEND_API_KEY || process.env.SUPABASE_KEY || 'korepay_otp_fallback_secret';
}

function hashOtpCode(salt: string, code: string): string {
  return crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

export function createWithdrawOtpToken(userId: string): string {
  const exp = Date.now() + 5 * 60 * 1000; // válido por 5 minutos
  const payload = `${userId}|withdraw|${exp}`;
  const sig = crypto.createHmac('sha256', getOtpSigningSecret()).update(payload).digest('hex');
  return Buffer.from(`${payload}|${sig}`).toString('base64url');
}

export function verifyWithdrawOtpToken(userId: string, token?: string | null): boolean {
  if (!token || typeof token !== 'string') return false;
  try {
    const decoded = Buffer.from(token, 'base64url').toString('utf8');
    const parts = decoded.split('|');
    if (parts.length !== 4) return false;
    const [tokUid, purpose, expStr, sig] = parts;
    if (tokUid !== userId || purpose !== 'withdraw') return false;
    const exp = Number(expStr);
    if (!Number.isFinite(exp) || Date.now() > exp) return false;
    const expected = crypto.createHmac('sha256', getOtpSigningSecret()).update(`${tokUid}|${purpose}|${expStr}`).digest('hex');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export async function sendEmailOtp(
  userId: string,
  purpose: EmailOtpPurpose,
  overrideEmail?: string
): Promise<{ ok: boolean; maskedEmail?: string; expiresInSeconds?: number; error?: string; cooldownSeconds?: number }> {
  const userRec = await fetchUserRecord(userId);
  if (!userRec) {
    return { ok: false, error: 'Usuário não encontrado.' };
  }

  const prefs = await getUserPrefs(userId);
  const sec = prefs.securityPrefs || {};

  const targetEmail =
    (overrideEmail && isRealEmail(overrideEmail) ? overrideEmail.trim().toLowerCase() : '') ||
    (isRealEmail(sec.email2faEmail) ? String(sec.email2faEmail).trim().toLowerCase() : '') ||
    (isRealEmail(userRec.kyc_data?.real_email) ? String(userRec.kyc_data.real_email).trim().toLowerCase() : '') ||
    (isRealEmail(userRec.email) ? userRec.email.trim().toLowerCase() : '');

  if (!targetEmail) {
    return { ok: false, error: 'Nenhum e-mail válido cadastrado nesta conta. Informe um e-mail para continuar.' };
  }

  // Cooldown de 30s entre envios para evitar spam
  const existingOtp = userRec.kyc_data?.email_otp;
  if (existingOtp?.sentAt) {
    const elapsed = Date.now() - Number(existingOtp.sentAt);
    if (elapsed < 30_000) {
      const waitSec = Math.ceil((30_000 - elapsed) / 1000);
      return { ok: false, error: `Aguarde ${waitSec}s para solicitar um novo código.`, cooldownSeconds: waitSec };
    }
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const salt = crypto.randomBytes(8).toString('hex');
  const codeHash = hashOtpCode(salt, code);
  const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutos

  const saved = await patchUserKycData(userId, {
    email_otp: {
      salt,
      codeHash,
      purpose,
      targetEmail,
      expiresAt,
      attempts: 0,
      sentAt: Date.now()
    }
  });
  if (!saved) {
    return { ok: false, error: 'Não foi possível gerar o código agora. Tente novamente.' };
  }

  const purposeText: Record<EmailOtpPurpose, { subject: string; title: string; subtitle: string }> = {
    enable_2fa: {
      subject: `KorePay: ${code} é seu código para ativar o 2FA`,
      title: 'Ativar verificação em 2 etapas',
      subtitle: 'Use o código abaixo na KorePay para confirmar seu e-mail e ativar a proteção em 2 etapas.'
    },
    disable_2fa: {
      subject: `KorePay: ${code} é seu código de confirmação`,
      title: 'Desativar verificação em 2 etapas',
      subtitle: 'Digite o código abaixo para confirmar a desativação da verificação em 2 etapas por e-mail.'
    },
    withdraw: {
      subject: `KorePay: ${code} — Confirme sua transferência`,
      title: 'Confirmar envio de USDT',
      subtitle: 'Digite o código de 6 dígitos abaixo para autorizar sua transferência na KorePay.'
    },
    test_notif: {
      subject: `KorePay: ${code} — Teste de e-mail`,
      title: 'Verificação de e-mail',
      subtitle: 'Seu e-mail está configurado corretamente para receber alertas da KorePay.'
    }
  };

  const copy = purposeText[purpose] || purposeText.withdraw;
  const bodyHtml = `
    <div style="background:#18181D;border:1px solid #FF6600;border-radius:14px;padding:22px 20px;margin-bottom:18px;text-align:center;">
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.12em;color:#A1A1AA;margin-bottom:8px;">Código de verificação</div>
      <div style="font-size:34px;font-weight:800;letter-spacing:0.22em;color:#FFFFFF;font-family:'SF Mono',Menlo,Consolas,monospace;">${code}</div>
      <div style="font-size:12px;color:#A1A1AA;margin-top:10px;">Válido por 10 minutos</div>
    </div>
    <p style="margin:0;font-size:12.5px;line-height:1.5;color:#A1A1AA;">
      Se você não solicitou este código, ignore este e-mail e nunca compartilhe este número com ninguém.
    </p>
  `;

  const html = buildEmailLayout(
    copy.title,
    copy.subtitle,
    bodyHtml,
    'KorePay Segurança · Nunca enviamos links pedindo sua senha ou chave privada.'
  );

  const sendRes = await sendViaResend({
    to: targetEmail,
    subject: copy.subject,
    html,
    text: `Seu código de verificação KorePay é: ${code}. Válido por 10 minutos. Nunca compartilhe este código.`
  });

  if (!sendRes.ok) {
    return { ok: false, error: `Falha ao enviar e-mail: ${sendRes.error || 'erro desconhecido'}` };
  }

  return {
    ok: true,
    maskedEmail: maskEmailAddress(targetEmail),
    expiresInSeconds: 600
  };
}

export async function verifyEmailOtp(
  userId: string,
  rawCode: string,
  expectedPurpose: EmailOtpPurpose
): Promise<{ ok: boolean; email?: string; otpToken?: string; error?: string }> {
  const code = String(rawCode || '').replace(/\D/g, '').trim();
  if (!/^\d{6}$/.test(code)) {
    return { ok: false, error: 'Digite o código de 6 dígitos.' };
  }

  const userRec = await fetchUserRecord(userId);
  const otp = userRec?.kyc_data?.email_otp;
  if (!userRec || !otp || !otp.codeHash || !otp.salt) {
    return { ok: false, error: 'Nenhum código pendente. Solicite um novo código.' };
  }

  if (otp.purpose !== expectedPurpose) {
    return { ok: false, error: 'Código inválido para esta ação. Solicite um novo código.' };
  }

  if (Date.now() > Number(otp.expiresAt || 0)) {
    await patchUserKycData(userId, { email_otp: null });
    return { ok: false, error: 'Código expirado. Solicite um novo código.' };
  }

  const attempts = Number(otp.attempts || 0);
  if (attempts >= 5) {
    await patchUserKycData(userId, { email_otp: null });
    return { ok: false, error: 'Muitas tentativas incorretas. Solicite um novo código.' };
  }

  const candidate = hashOtpCode(String(otp.salt), code);
  const a = Buffer.from(candidate);
  const b = Buffer.from(String(otp.codeHash));
  const matches = a.length === b.length && crypto.timingSafeEqual(a, b);

  if (!matches) {
    await patchUserKycData(userId, {
      email_otp: { ...otp, attempts: attempts + 1 }
    });
    const remaining = Math.max(0, 4 - attempts);
    return { ok: false, error: `Código incorreto.${remaining > 0 ? ` (${remaining} tentativas restantes)` : ''}` };
  }

  // Sucesso: limpa o OTP (uso único)
  await patchUserKycData(userId, { email_otp: null });

  const verifiedEmail = String(otp.targetEmail || '');

  // Se for ativação/desativação de 2FA, persiste diretamente no backend!
  if (expectedPurpose === 'enable_2fa' || expectedPurpose === 'disable_2fa') {
    const prefs = await getUserPrefs(userId, true);
    const sec = { ...(prefs.securityPrefs || {}) };
    sec.email2faEnabled = expectedPurpose === 'enable_2fa';
    if (verifiedEmail) {
      sec.email2faEmail = verifiedEmail;
    }
    await saveUserPrefs(userId, { securityPrefs: sec });
  }

  const otpToken = expectedPurpose === 'withdraw' ? createWithdrawOtpToken(userId) : undefined;
  return { ok: true, email: verifiedEmail, otpToken };
}

/**
 * E-mail de Boas-Vindas — disparado UMA única vez quando o usuário vincula/insere
 * um e-mail real pela primeira vez (idempotente via kyc_data.welcome_email_sent_at).
 */
export async function sendWelcomeEmail(
  userIdOrEmail: string,
  overrideEmail?: string,
  displayName?: string
): Promise<boolean> {
  try {
    const userRec = await fetchUserRecord(userIdOrEmail);
    if (!userRec) return false;
    if (userRec.kyc_data?.welcome_email_sent_at) return false;

    const targetEmail =
      (overrideEmail && isRealEmail(overrideEmail) ? overrideEmail.trim().toLowerCase() : '') ||
      (isRealEmail(userRec.kyc_data?.real_email) ? String(userRec.kyc_data.real_email).trim().toLowerCase() : '') ||
      (isRealEmail(userRec.email) ? userRec.email.trim().toLowerCase() : '');

    if (!targetEmail) return false;

    // Marca antes de enviar para evitar envio duplo em chamadas concorrentes
    await patchUserKycData(userRec.id, { welcome_email_sent_at: new Date().toISOString() });

    const firstName = String(displayName || userRec.kyc_data?.full_name || userRec.kyc_data?.fullName || '')
      .trim()
      .split(/\s+/)[0];
    const greeting = firstName ? `Bem-vindo à KorePay, ${firstName}!` : 'Bem-vindo à KorePay!';

    const bodyHtml = `
      <div style="background:#18181D;border:1px solid #27272F;border-radius:14px;padding:18px 20px;margin-bottom:18px;">
        <div style="font-size:13px;font-weight:700;color:#FF6600;margin-bottom:10px;text-transform:uppercase;letter-spacing:0.06em;">O que você já pode fazer</div>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
          <tr><td style="padding:7px 0;color:#FAFAFA;font-size:13.5px;">✓ Receber e enviar <strong>USDT</strong> via Solana, TRON ou @tag KorePay</td></tr>
          <tr><td style="padding:7px 0;color:#FAFAFA;font-size:13.5px;border-top:1px solid #222229;">✓ Solicitar seu <strong>Cartão Visa Internacional</strong> com Apple Pay e Google Pay</td></tr>
          <tr><td style="padding:7px 0;color:#FAFAFA;font-size:13.5px;border-top:1px solid #222229;">✓ Ativar <strong>2FA por e-mail</strong> e alertas de transferências em Perfil → Segurança</td></tr>
        </table>
      </div>
      <p style="margin:0;font-size:12.5px;line-height:1.5;color:#A1A1AA;">
        Para acessar sua conta, abra o aplicativo oficial da KorePay diretamente no Telegram.
      </p>
    `;

    const html = buildEmailLayout(
      greeting,
      'Sua conta global em dólar digital está pronta. Este e-mail agora está vinculado ao seu acesso na KorePay.',
      bodyHtml,
      'KorePay · Este é apenas um e-mail informativo. Nunca enviamos links em nossos e-mails.'
    );

    const res = await sendViaResend({
      to: targetEmail,
      subject: 'Bem-vindo à KorePay — Sua conta global em dólar digital',
      html
    });
    return res.ok;
  } catch (e) {
    console.warn('[EmailNotifier] Erro no e-mail de boas-vindas:', e);
    return false;
  }
}

/**
 * E-mail de Cartão Visa Ativo / Aprovado na KorePay (idempotente via kyc_data.card_active_email_sent_at).
 */
export async function sendCardActiveEmail(
  userIdOrEmail: string,
  params?: { last4?: string; displayName?: string; mode?: 'approved' | 'issued' }
): Promise<boolean> {
  try {
    const userRec = await fetchUserRecord(userIdOrEmail);
    if (!userRec) return false;
    if (userRec.kyc_data?.card_active_email_sent_at) return false;

    const prefs = await getUserPrefs(userRec.id).catch(() => null);
    const sec = prefs?.securityPrefs || {};
    const targetEmail =
      (isRealEmail(sec.email2faEmail) ? String(sec.email2faEmail).trim().toLowerCase() : '') ||
      (isRealEmail(userRec.kyc_data?.real_email) ? String(userRec.kyc_data.real_email).trim().toLowerCase() : '') ||
      (isRealEmail(userRec.email) ? userRec.email.trim().toLowerCase() : '');

    if (!targetEmail) return false;

    await patchUserKycData(userRec.id, { card_active_email_sent_at: new Date().toISOString() });

    const firstName = String(params?.displayName || userRec.kyc_data?.full_name || userRec.kyc_data?.fullName || '')
      .trim()
      .split(/\s+/)[0];
    const last4Text = params?.last4 ? `•••• ${params.last4}` : 'Visa Virtual';
    const isIssued = params?.mode === 'issued' || Boolean(params?.last4);

    const title = isIssued
      ? (firstName ? `Seu Cartão Visa está ativo, ${firstName}!` : 'Seu Cartão Visa está ativo!')
      : (firstName ? `Cadastro aprovado, ${firstName}!` : 'Cadastro aprovado na KorePay!');

    const subtitle = isIssued
      ? 'Seu Cartão Visa Internacional KorePay já foi emitido e está pronto para uso imediato no mundo todo.'
      : 'Sua conta foi aprovada pela equipe KorePay e seu Cartão Visa Internacional já está liberado para emissão.';

    const bodyHtml = `
      <div style="background:linear-gradient(135deg,#FF6600 0%,#C83E00 100%);border-radius:16px;padding:20px 22px;margin-bottom:18px;color:#FFFFFF;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.12em;opacity:0.85;margin-bottom:18px;">KorePay · Visa Internacional</div>
        <div style="font-size:20px;font-weight:700;letter-spacing:0.16em;font-family:'SF Mono',Menlo,Consolas,monospace;margin-bottom:14px;">•••• •••• •••• ${escapeHtml(params?.last4 || 'VISA')}</div>
        <div style="font-size:12px;opacity:0.9;">Status: <strong>ATIVO</strong> · USD · Apple Pay &amp; Google Pay</div>
      </div>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:14px;">
        <tr><td style="padding:8px 0;color:#E4E4E7;font-size:13px;">1. Deposite <strong>USDT</strong> na sua carteira KorePay</td></tr>
        <tr><td style="padding:8px 0;color:#E4E4E7;font-size:13px;border-top:1px solid #222229;">2. Adicione o cartão <strong>${escapeHtml(last4Text)}</strong> no Apple Pay ou Google Pay</td></tr>
        <tr><td style="padding:8px 0;color:#E4E4E7;font-size:13px;border-top:1px solid #222229;">3. Pague em qualquer loja física ou online no mundo todo</td></tr>
      </table>
      <p style="margin:0;font-size:12.5px;line-height:1.5;color:#A1A1AA;">
        Abra o aplicativo oficial da KorePay no Telegram para visualizar seu cartão.
      </p>
    `;

    const html = buildEmailLayout(
      title,
      subtitle,
      bodyHtml,
      'KorePay · Este é apenas um e-mail informativo. Nunca enviamos links em nossos e-mails.'
    );

    const res = await sendViaResend({
      to: targetEmail,
      subject: isIssued
        ? `KorePay: Seu Cartão Visa (${last4Text}) está ativo!`
        : 'KorePay: Seu Cartão Visa foi aprovado!',
      html
    });
    return res.ok;
  } catch (e) {
    console.warn('[EmailNotifier] Erro no e-mail de cartão ativo:', e);
    return false;
  }
}
