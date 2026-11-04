import { getUserIdByCard } from './ledger-service.js';

const TELEGRAM_BEACON_URL = process.env.TELEGRAM_BEACON_URL || 'https://telegram-delivery-beacon.lovable.app/api/public/send';
const DISPATCH_API_KEY = process.env.DISPATCH_API_KEY || 'kp_83Kuj5bzS6tdgS6FYXoUPFlY1zAKG39P';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || 'https://hsnknhikmwnowdhlpsvb.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhzbmtuaGlrbXdub3dkaGxwc3ZiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDYwNTM4NDAsImV4cCI6MjA2MTYyOTg0MH0.s6S6eO1GvC6mZ71m8pU_S85qPqV5_c7nJ6X8y1N_a_k';

/**
 * Dispara uma mensagem formatada via Telegram Delivery Beacon
 */
export async function sendTelegramNotification(target: number | number[] | 'all', textHtml: string): Promise<boolean> {
  try {
    const formattedTarget = Array.isArray(target) ? target : (typeof target === 'number' ? [target] : target);
    const res = await fetch(TELEGRAM_BEACON_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${DISPATCH_API_KEY}`,
        'x-api-key': DISPATCH_API_KEY
      },
      body: JSON.stringify({
        target: formattedTarget,
        kind: 'text',
        text: textHtml,
        parse_mode: 'HTML'
      })
    });

    if (!res.ok) {
      console.warn('[Telegram Beacon] Falha no disparo:', res.status, await res.text());
      return false;
    }
    console.log('[Telegram Beacon] Mensagem transacional enviada com sucesso para:', formattedTarget);
    return true;
  } catch (err: any) {
    console.error('[Telegram Beacon] Erro ao disparar mensagem:', err.message);
    return false;
  }
}

/**
 * Busca o telegram_id de um usuário cadastrado no Supabase
 */
export async function resolveUserTelegramId(userIdOrEmail: string): Promise<number | null> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/users?or=(id.eq.${encodeURIComponent(userIdOrEmail)},email.eq.${encodeURIComponent(userIdOrEmail)})&select=kyc_data`,
      {
        headers: {
          'apikey': SUPABASE_KEY,
          'Authorization': `Bearer ${SUPABASE_KEY}`
        }
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (data.length > 0 && data[0].kyc_data?.telegram_id) {
      const tid = Number(data[0].kyc_data.telegram_id);
      return !isNaN(tid) ? tid : null;
    }
  } catch (err: any) {
    console.warn('[Telegram Beacon] Erro ao resolver telegram_id:', err.message);
  }
  return null;
}

/**
 * Notifica compra aprovada no cartão Visa
 */
export async function notifyPurchaseApproved(userIdOrEmail: string, amount: number, merchant: string, last4 = '4829') {
  const telegramId = await resolveUserTelegramId(userIdOrEmail);
  if (!telegramId) return;

  const text = `✅ <b>Compra Aprovada no seu Cartão Visa!</b>\n\n💳 <b>Cartão:</b> KorePay Visa (•••• ${last4})\n🏪 <b>Estabelecimento:</b> ${merchant}\n💵 <b>Valor:</b> $${amount.toFixed(2)} USDT\n\n<i>Débito processado instantaneamente com seu saldo USDT.</i>`;
  await sendTelegramNotification(telegramId, text);
}

/**
 * Notifica compra recusada / saldo insuficiente
 */
export async function notifyPurchaseDeclined(userIdOrEmail: string, amount: number, merchant: string, reason = 'Saldo insuficiente') {
  const telegramId = await resolveUserTelegramId(userIdOrEmail);
  if (!telegramId) return;

  const text = `⚠️ <b>Tentativa de Compra Não Autorizada</b>\n\n🏪 <b>Local:</b> ${merchant}\n💵 <b>Valor:</b> $${amount.toFixed(2)} USDT\n❗ <b>Motivo:</b> ${reason}\n\n<i>Acesse seu app KorePay para recarregar com USDT e tentar novamente.</i>`;
  await sendTelegramNotification(telegramId, text);
}

/**
 * Notifica aprovação de KYC
 */
export async function notifyKycApproved(userIdOrEmail: string) {
  const telegramId = await resolveUserTelegramId(userIdOrEmail);
  if (!telegramId) return;

  const text = `🎉 <b>Identidade Validada com Sucesso!</b>\n\nSua conta KorePay foi verificada e seu <b>Cartão Visa Virtual</b> está liberado para compras mundiais e Apple Wallet.\n\n👉 Abra o app para visualizar seus dados!`;
  await sendTelegramNotification(telegramId, text);
}

/**
 * Notifica depósito USDT recebido
 */
export async function notifyDepositReceived(userIdOrEmail: string, amount: number, txHash?: string) {
  const telegramId = await resolveUserTelegramId(userIdOrEmail);
  if (!telegramId) return;

  const text = `📥 <b>Depósito USDT Recebido!</b>\n\n💵 <b>Valor:</b> +$${amount.toFixed(2)} USDT\n⛓️ <b>Rede:</b> Solana (SPL)\n${txHash ? `🔗 <b>Tx:</b> <code>${txHash.slice(0, 10)}...${txHash.slice(-6)}</code>\n` : ''}\n<i>Saldo disponível e pronto para uso no Cartão Visa!</i>`;
  await sendTelegramNotification(telegramId, text);
}
