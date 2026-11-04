/**
 * Telegram Beacon / Connect Hub Notifier
 * Gerencia o disparo de notificações transacionais via Telegram
 */

export interface EventPayload {
  userId?: string;
  email?: string;
  telegramId?: number;
  event:
    | "TRANSACTION_APPROVED"
    | "TRANSACTION_DECLINED"
    | "KYC_APPROVED"
    | "KYC_PENDING"
    | "DEPOSIT_RECEIVED"
    | "WITHDRAWAL_SENT";
  data: {
    fullName?: string;
    amount?: number | string;
    currency?: string;
    merchant?: string;
    reason?: string;
    txHash?: string;
    explorerUrl?: string;
    network?: string;
    date?: string;
  };
}

const BEACON_API_URL = process.env.TELEGRAM_BEACON_URL || 'https://telegram-delivery-beacon.lovable.app';
const BEACON_API_KEY = process.env.TELEGRAM_BEACON_API_KEY || process.env.DISPATCH_API_KEY || 'kp_83Kuj5bzS6tdgS6FYXoUPFlY1zAKG39P';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || 'https://elibcknfuogqbiljpofx.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVsaWJja25mdW9ncWJpbGpwb2Z4Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc4MzQyMzY3NCwiZXhwIjoyMDk4OTk5Njc0fQ.z51IzJgwCBtQx3BH-j4nakTdnU0n8Exgb3en-kbKEIw';

/**
 * Busca o telegram_id de um usuário cadastrado no Supabase
 */
export async function resolveUserTelegramId(userIdOrEmail: string): Promise<{ telegramId: number | null; fullName: string }> {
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
    if (!res.ok) return { telegramId: null, fullName: 'Titular' };
    const data = await res.json();
    if (data.length > 0 && data[0].kyc_data) {
      const k = data[0].kyc_data;
      const tid = Number(k.telegram_id);
      return {
        telegramId: !isNaN(tid) && tid > 0 ? tid : null,
        fullName: k.fullName || k.name || k.username || 'Titular'
      };
    }
  } catch (err: any) {
    console.warn('[Telegram Beacon] Erro ao resolver telegram_id:', err.message);
  }
  return { telegramId: null, fullName: 'Titular' };
}

/**
 * Renderiza o template HTML oficial correspondente ao evento
 */
export function renderTemplateHtml(payload: EventPayload): string {
  const { event, data } = payload;
  const fullName = data.fullName || 'Titular';
  const amount = data.amount || '0.00';
  const currency = data.currency || 'USDT';
  const merchant = data.merchant || 'Estabelecimento Visa';
  const date = data.date || new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });

  switch (event) {
    case 'TRANSACTION_APPROVED': {
      const shortHash = data.txHash ? `${data.txHash.slice(0, 10)}...${data.txHash.slice(-6)}` : '';
      return `💳 <b>Transação Aprovada</b>\n\nOlá, <b>${fullName}</b>! Sua transação foi processada com sucesso.\n\n<b>Valor:</b> <code>${amount} ${currency}</code>\n<b>Estabelecimento:</b> ${merchant}\n<b>Data:</b> ${date}${shortHash ? `\n<b>Hash:</b> <code>${shortHash}</code>` : ''}\n\n<i>Korepay • Pagamentos Inteligentes</i>`;
    }

    case 'TRANSACTION_DECLINED': {
      const reason = data.reason || 'Não autorizado pelo emissor';
      return `⚠️ <b>Transação Recusada</b>\n\nOlá, <b>${fullName}</b>. Uma tentativa de pagamento não foi concluída.\n\n<b>Valor:</b> <code>${amount} ${currency}</code>\n<b>Estabelecimento:</b> ${merchant}\n<b>Motivo:</b> ${reason}\n\n<i>Se não reconhece esta tentativa, bloqueie seu cartão imediatamente pelo app.</i>`;
    }

    case 'KYC_APPROVED': {
      return `✅ <b>Identidade Verificada!</b>\n\nParabéns, <b>${fullName}</b>! Seus documentos foram validados e sua conta Korepay está totalmente liberada.\n\n• Limites de transação ampliados\n• Depósitos e saques ativos\n• Cartão virtual liberado\n\nToque em <b>Open</b> para começar a transacionar.`;
    }

    case 'KYC_PENDING': {
      return `⏳ <b>Análise de Documentos em Andamento</b>\n\nOlá, <b>${fullName}</b>. Recebemos seus documentos e nossa equipe de conformidade já está analisando.\n\n<b>Status:</b> Em revisão\n<b>Prazo estimado:</b> Até 15 minutos\n\nAvisaremos você por aqui assim que a validação for concluída!`;
    }

    case 'DEPOSIT_RECEIVED': {
      const network = data.network || 'Solana (SPL)';
      const explorer = data.explorerUrl ? `\n<b>Comprovante:</b> <a href="${data.explorerUrl}">Ver na Blockchain</a>` : '';
      return `💰 <b>Depósito Confirmado!</b>\n\nUm novo depósito acabou de cair na sua carteira Korepay.\n\n<b>Valor Creditado:</b> <code>+${amount} ${currency}</code>\n<b>Rede/Origem:</b> ${network}${explorer}\n\nSeu saldo atual já foi atualizado no app.`;
    }

    case 'WITHDRAWAL_SENT': {
      const network = data.network || 'Solana (SPL)';
      const explorer = data.explorerUrl ? `\n<b>Comprovante:</b> <a href="${data.explorerUrl}">Ver na Blockchain</a>` : '';
      return `📤 <b>Transferência Realizada!</b>\n\nSua transferência de USDT foi enviada com sucesso.\n\n<b>Valor:</b> <code>-${amount} ${currency}</code>\n<b>Rede de Envio:</b> ${network}${explorer}\n\nSeu saldo foi atualizado no app.`;
    }

    default:
      return `📢 <b>Notificação Korepay</b>\n\n${JSON.stringify(data)}`;
  }
}

/**
 * Dispara notificação transacional pelo Telegram Beacon Hub.
 * Suporta tanto o endpoint de eventos quanto fallback para /api/public/send
 */
export async function sendTransactionalNotification(payload: EventPayload): Promise<boolean> {
  // 1. Resolve telegramId e fullName caso não estejam presentes
  if (!payload.telegramId && (payload.userId || payload.email)) {
    const { telegramId, fullName } = await resolveUserTelegramId((payload.userId || payload.email)!);
    if (telegramId) payload.telegramId = telegramId;
    if (!payload.data.fullName) payload.data.fullName = fullName;
  }

  // Se não temos o ID numérico do Telegram do usuário, não há como enviar via direct message
  if (!payload.telegramId) {
    console.warn(`[Telegram Beacon] Usuário ${payload.userId || payload.email} não possui telegram_id sincronizado.`);
    return false;
  }

  const htmlText = renderTemplateHtml(payload);

  // Tentativa 1: Endpoint de Eventos (/api/public/events)
  try {
    const res = await fetch(`${BEACON_API_URL}/api/public/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${BEACON_API_KEY}`,
      },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      console.log(`[Telegram Beacon] Evento ${payload.event} entregue com sucesso via /events!`);
      return true;
    }
  } catch (_) {}

  // Tentativa 2: Endpoint de Mensagem Direta (/api/public/send)
  try {
    const sendRes = await fetch(`${BEACON_API_URL}/api/public/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${BEACON_API_KEY}`,
      },
      body: JSON.stringify({
        target: [payload.telegramId],
        kind: 'text',
        text: htmlText,
        parse_mode: 'HTML',
      }),
    });

    if (sendRes.ok) {
      console.log(`[Telegram Beacon] Notificação ${payload.event} enviada com sucesso via /send!`);
      return true;
    } else {
      console.warn('[Telegram Beacon] Erro na resposta /send:', sendRes.status, await sendRes.text());
    }
  } catch (err: any) {
    console.error('[Telegram Beacon] Falha de conexão com beacon:', err.message);
  }

  return false;
}

// -----------------------------------------------------------------------------
// Helpers de Conveniência para o Backend
// -----------------------------------------------------------------------------

export async function notifyPurchaseApproved(userIdOrEmail: string, amount: number, merchant: string, txHash?: string) {
  return sendTransactionalNotification({
    userId: userIdOrEmail,
    event: 'TRANSACTION_APPROVED',
    data: {
      amount: amount.toFixed(2),
      currency: 'USDT',
      merchant,
      txHash
    }
  });
}

export async function notifyPurchaseDeclined(userIdOrEmail: string, amount: number, merchant: string, reason?: string) {
  return sendTransactionalNotification({
    userId: userIdOrEmail,
    event: 'TRANSACTION_DECLINED',
    data: {
      amount: amount.toFixed(2),
      currency: 'USDT',
      merchant,
      reason
    }
  });
}

export async function notifyKycApproved(userIdOrEmail: string) {
  return sendTransactionalNotification({
    userId: userIdOrEmail,
    event: 'KYC_APPROVED',
    data: {}
  });
}

export async function notifyKycPending(userIdOrEmail: string) {
  return sendTransactionalNotification({
    userId: userIdOrEmail,
    event: 'KYC_PENDING',
    data: {}
  });
}

export async function notifyDepositReceived(userIdOrEmail: string, amount: number, txHash?: string, network = 'Solana (SPL)') {
  const explorerUrl = txHash 
    ? (network.toUpperCase().includes('TRON') || network.toUpperCase().includes('TRC')
        ? `https://tronscan.org/#/transaction/${txHash}`
        : `https://solscan.io/tx/${txHash}`)
    : undefined;

  return sendTransactionalNotification({
    userId: userIdOrEmail,
    event: 'DEPOSIT_RECEIVED',
    data: {
      amount: amount.toFixed(2),
      currency: 'USDT',
      network,
      txHash,
      explorerUrl
    }
  });
}

export async function notifyWithdrawal(userIdOrEmail: string, amount: number, txHash?: string, network = 'Solana (SPL)') {
  const explorerUrl = txHash 
    ? (network.toUpperCase().includes('TRON') || network.toUpperCase().includes('TRC')
        ? `https://tronscan.org/#/transaction/${txHash}`
        : `https://solscan.io/tx/${txHash}`)
    : undefined;

  return sendTransactionalNotification({
    userId: userIdOrEmail,
    event: 'WITHDRAWAL_SENT',
    data: {
      amount: amount.toFixed(2),
      currency: 'USDT',
      network,
      txHash,
      explorerUrl
    }
  });
}
