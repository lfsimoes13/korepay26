import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getPlatformSettings } from './settings-service.js';
import crypto from 'crypto';
import {
  authorizeTransactionRpc,
  reconcileTransactionRpc,
  getUserIdByCard,
  mapCardToUser,
  logDeclinedTransaction,
  resolveInternalUserId,
  hasTransactionProcessed,
  RESOLVED_USER_CACHE
} from './ledger-service.js';
import {
  notifyPurchaseApproved,
  notifyPurchaseDeclined,
  notifyKycApproved,
  notifyAdminUrgentAlert,
  waitUntilVercel
} from './telegram-notifier.js';
import { runTreasuryAutopilot } from './treasury-autopilot.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

// Cache de idempotência em memória para evitar notificações duplicadas da mesma transação
const NOTIFIED_TX_CACHE = new Set<string>();

const FAILED_TX_STATUSES = new Set([
  'declined', 'reversed', 'canceled', 'cancelled', 'failed',
  'rejected', 'void', 'voided', 'expired', 'timeout', 'timed_out', 'error'
]);

function markTxNotified(key: string) {
  if (NOTIFIED_TX_CACHE.size >= 5000) {
    const oldest = NOTIFIED_TX_CACHE.keys().next().value;
    if (oldest) NOTIFIED_TX_CACHE.delete(oldest);
  }
  NOTIFIED_TX_CACHE.add(key);
}

function formatDeclineReasonPt(rawReason?: string): string {
  const r = String(rawReason || '').toLowerCase().trim();
  if (!r) return 'Não autorizada pelo emissor Visa';
  if (r.includes('blocked_mcc') || r.includes('mcc') || r.includes('prohibited_merchant') || r.includes('restricted_merchant')) {
    return 'Categoria do estabelecimento não suportada pela emissora Visa (MCC restrito)';
  }
  if (r.includes('blocked_country') || r.includes('restricted_country') || r.includes('sanction')) {
    return 'País ou região não suportada pela emissora Visa';
  }
  if (r.includes('blocked_merchant') || r.includes('merchant_blocked')) {
    return 'Estabelecimento não permitido pela emissora Visa';
  }
  if (r.includes('fraud') || r.includes('risk')) {
    return 'Recusada por proteção antifraude da emissora';
  }
  if (r.includes('spend_limit') || r.includes('spending_limit') || r.includes('limit_exceeded') || r.includes('velocity')) {
    return 'Limite de gastos do cartão excedido';
  }
  if (r.includes('expired')) {
    return 'Cartão vencido ou data de validade incorreta';
  }
  if (r.includes('timeout')) return 'Tempo limite excedido na maquininha (tente novamente)';
  if (r.includes('credit limit') || r.includes('collateral')) return 'Limite operacional temporariamente excedido';
  if (r.includes('insufficient')) return 'Saldo insuficiente';
  if (r.includes('frozen') || r.includes('card_locked') || /\blocked\b/.test(r) || r.includes('inactive') || r.includes('canceled') || r.includes('terminated')) {
    return 'Cartão bloqueado ou inativo';
  }
  if (r.includes('pin') || r.includes('cvv') || r.includes('cvc') || r.includes('security_code')) {
    return 'Dados de segurança (CVV/PIN) incorretos';
  }
  return String(rawReason).trim();
}

/**
 * Resolve userId, valor (USD), nome do estabelecimento e motivo da recusa para eventos
 * `transaction.created` e `transaction.updated`, buscando no Auth Hold do ledger caso o payload venha parcial.
 */
async function resolveWebhookTransactionDetails(txId: string, spend: any, body: any): Promise<{
  userId: string | null;
  cardId?: string;
  amount: number;
  merchantName: string;
  reasonPt: string;
}> {
  const cardId = spend?.cardId || body?.cardId;
  const rawUserId = spend?.userId || body?.userId || spend?.accountId;
  let merchantName = String(spend?.merchantName || spend?.merchant?.name || body?.merchantName || 'Estabelecimento Visa').trim() || 'Estabelecimento Visa';

  const amountCents = typeof spend?.authorizedAmount === 'number'
    ? spend.authorizedAmount
    : (typeof spend?.amount === 'number'
        ? spend.amount
        : (typeof body?.amount === 'number' ? body.amount : 0));
  let amount = Number((amountCents / 100).toFixed(2));

  const rawReason = spend?.declinedReason || body?.declinedReason || spend?.reason || body?.reason || '';
  const reasonPt = formatDeclineReasonPt(rawReason);

  let userId: string | null = null;
  if (rawUserId && (rawUserId.startsWith('did:privy:') || rawUserId.startsWith('user_') || RESOLVED_USER_CACHE.has(rawUserId))) {
    userId = RESOLVED_USER_CACHE.get(rawUserId) || rawUserId;
  } else if (cardId && RESOLVED_USER_CACHE.has(cardId)) {
    userId = RESOLVED_USER_CACHE.get(cardId)!;
  } else if (cardId) {
    userId = await getUserIdByCard(cardId);
  }
  if (!userId && rawUserId) {
    userId = await resolveInternalUserId(rawUserId, cardId);
  }

  // Fallback para o registro do Auth Hold no Supabase se userId ou amount não vieram no webhook
  if (txId && (!userId || userId === 'usr_sandbox_default' || amount <= 0)) {
    try {
      const sbUrl = process.env.SUPABASE_URL || 'https://elibcknfuogqbiljpofx.supabase.co';
      const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
      if (sbUrl && sbKey) {
        const jeRes = await fetch(
          `${sbUrl}/rest/v1/journal_entries?external_tx_id=eq.${encodeURIComponent(txId)}&select=description,ledger_legs(account_id,book,amount)`,
          { headers: { 'apikey': sbKey, 'Authorization': `Bearer ${sbKey}` } }
        );
        if (jeRes.ok) {
          const jeRows = await jeRes.json();
          if (Array.isArray(jeRows) && jeRows.length > 0) {
            const je = jeRows[0];
            if (je.description && merchantName === 'Estabelecimento Visa') {
              merchantName = String(je.description).replace(/^Auth Hold:\s*/i, '').trim() || merchantName;
            }
            const legs: any[] = je.ledger_legs || [];
            for (const leg of legs) {
              if ((!userId || userId === 'usr_sandbox_default') && typeof leg.account_id === 'string' && leg.account_id.startsWith('user_')) {
                userId = leg.account_id.replace(/^user_/, '');
              }
              if (amount <= 0 && leg.book === 'processor_auth') {
                amount = Math.abs(parseFloat(leg.amount) || 0);
              }
            }
          }
        }
      }
    } catch {}
  }

  if (userId) {
    userId = await resolveInternalUserId(userId.replace(/^user_/, ''), cardId);
  }

  return { userId, cardId, amount, merchantName, reasonPt };
}

/**
 * Lê o corpo bruto da requisição exatamente como recebido pela rede
 */
async function getRawBody(req: VercelRequest): Promise<Buffer> {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body, 'utf-8');
  if (req.body && typeof req.body === 'object') {
    return Buffer.from(JSON.stringify(req.body), 'utf-8');
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * Validação de Assinatura HMAC-SHA256 resistente a Timing Attacks (conforme docs da Rain)
 */
function verifySignature(rawBody: Buffer, headerSignature: string, secret: string): boolean {
  if (!headerSignature || !secret) return false;
  try {
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const a = Buffer.from(expected, 'hex');
    const b = Buffer.from(headerSignature.trim(), 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/**
 * Rain API Real-Time Transaction Authorization Webhook Handler
 * Endpoint: /api/rain-webhook
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Configuração CORS
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, signature, secondary-signature, x-rain-signature'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // Health-check / Keep-Warm rápido para manter a função da Vercel sempre quente
  if (req.method === 'GET' || req.query?.ping === 'true' || req.query?.ping === '1') {
    return res.status(200).json({ status: 'warm', timestamp: Date.now() });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não suportado. Use POST.' });
  }

  const signingKey = (
    process.env.RAIN_WEBHOOK_SIGNING_KEY ||
    process.env.RAIN_WEBHOOK_SIGNATURE ||
    process.env.RAIN_WEBHOOK_SECRET ||
    ''
  ).trim();

  const signatureHeader = (
    req.headers['signature'] ||
    req.headers['x-rain-signature'] ||
    req.headers['x-signature']
  ) as string | undefined;

  const secondarySignatureHeader = (
    req.headers['secondary-signature'] ||
    req.headers['x-secondary-signature']
  ) as string | undefined;

  const rawBody = await getRawBody(req);

  // 1. Verificação Criptográfica de Assinatura (Fail-Close)
  if (signingKey) {
    const isPrimaryValid = signatureHeader ? verifySignature(rawBody, signatureHeader, signingKey) : false;
    const isSecondaryValid = secondarySignatureHeader ? verifySignature(rawBody, secondarySignatureHeader, signingKey) : false;

    if (!isPrimaryValid && !isSecondaryValid) {
      console.warn('[Rain Webhook] Assinatura HMAC inválida ou ausente. Rejeitando requisição (401).');
      return res.status(401).json({
        success: false,
        error: 'Assinatura do webhook inválida.'
      });
    }
  } else {
    const isProduction = process.env.NODE_ENV === 'production' && !process.env.RAIN_API_URL?.includes('-dev');
    if (isProduction) {
      console.error('[Rain Webhook] CRÍTICO: Chave de webhook não configurada em produção. Rejeitando requisição (401).');
      return res.status(401).json({
        success: false,
        error: 'Chave de assinatura de webhook não configurada.'
      });
    }
    console.warn('[Rain Webhook] AVISO: Chave de assinatura não configurada. Prosseguindo em modo sandbox dev.');
  }

  // 2. Parser do Payload
  let payload: any = {};
  try {
    payload = JSON.parse(rawBody.toString('utf-8'));
  } catch (err: any) {
    console.error('[Rain Webhook] Erro ao decodificar JSON do body:', err.message);
    return res.status(400).json({ error: 'Payload JSON inválido.' });
  }

  const resource = payload.resource;
  const action = payload.action;
  const version = payload.version;
  const body = payload.body || {};

  let event = payload.event || payload.type;
  if (!event && resource && action) {
    event = `${resource}.${action}`;
  }

  console.log(`[Rain Webhook] Evento recebido: "${event}" (Resource: ${resource}, Action: ${action}, Version: ${version})`);

  // =========================================================================
  // 0. VIRTUAL ACCOUNTS: paymentRoute.*, microDeposit.received, transactionTransfer.*
  // =========================================================================
  if (
    event === 'paymentRoute.created' ||
    event === 'paymentRoute.updated' ||
    event === 'microDeposit.received' ||
    event === 'transactionTransfer.created' ||
    event === 'transactionTransfer.updated' ||
    event === 'transactionTransfer.completed'
  ) {
    console.log(`[Rain VA Webhook] ${event}:`, JSON.stringify(body).slice(0, 500));
    try {
      const sbUrl = process.env.SUPABASE_URL || 'https://elibcknfuogqbiljpofx.supabase.co';
      const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
      const transferObj = body?.transfer || body;
      const rainUserId = String(transferObj?.userId || body?.userId || '').trim();
      if (sbUrl && sbKey && rainUserId) {
        const lookupUrl = `${sbUrl}/rest/v1/users?or=(rain_user_id.eq.${encodeURIComponent(rainUserId)},kyc_data->>va_sandbox_user_id.eq.${encodeURIComponent(rainUserId)})&select=id,kyc_data&limit=1`;
        const uRes = await fetch(lookupUrl, {
          headers: { apikey: sbKey, Authorization: `Bearer ${sbKey}` },
          signal: AbortSignal.timeout(3500),
        });
        if (uRes.ok) {
          const rows = await uRes.json().catch(() => []);
          const targetRow = Array.isArray(rows) ? rows[0] : null;
          if (targetRow?.id) {
            const curKyc = targetRow.kyc_data && typeof targetRow.kyc_data === 'object' ? targetRow.kyc_data : {};
            const prevTransfers: any[] = Array.isArray(curKyc.va_transfers) ? curKyc.va_transfers : [];
            const src = transferObj?.source || {};
            const dst = transferObj?.destination || {};
            const isMicro = event === 'microDeposit.received';
            const rawStatus = isMicro
              ? 'micro_deposit'
              : String(transferObj?.status || (event === 'transactionTransfer.completed' ? 'settled' : event === 'paymentRoute.updated' ? body?.status || 'active' : 'processing')).toLowerCase();
            const entryId = String(body?.id || transferObj?.id || `${event}_${Date.now()}`);
            const isOfframp = String(src?.currency || '').toLowerCase() === 'usdc' || String(dst?.currency || '').toLowerCase() === 'usd';
            const updatedEntry = {
              id: entryId,
              event,
              status: rawStatus,
              refundReason: transferObj?.refundReason || body?.refundReason || null,
              amount: Number(src?.amount ?? dst?.amount ?? body?.amount ?? 0),
              currency: String(src?.currency || dst?.currency || body?.currency || 'usd').toUpperCase(),
              rail: String(src?.rail || dst?.rail || body?.rail || 'ach').toLowerCase(),
              direction: isOfframp ? 'offramp' : 'onramp',
              memo: src?.memo || body?.memo || null,
              updatedAt: new Date().toISOString(),
            };
            if (!event.startsWith('paymentRoute.')) {
              const nextTransfers = [
                updatedEntry,
                ...prevTransfers.filter((item: any) => String(item?.id || '') !== entryId),
              ].slice(0, 50);
              await fetch(`${sbUrl}/rest/v1/users?id=eq.${encodeURIComponent(targetRow.id)}`, {
                method: 'PATCH',
                headers: {
                  'Content-Type': 'application/json',
                  apikey: sbKey,
                  Authorization: `Bearer ${sbKey}`,
                },
                body: JSON.stringify({
                  kyc_data: { ...curKyc, va_transfers: nextTransfers },
                }),
                signal: AbortSignal.timeout(3500),
              }).catch(() => {});
            }
          }
        }
      }
    } catch (vaErr: any) {
      console.warn('[Rain VA Webhook] Persist warning:', vaErr?.message);
    }
    // Always acknowledge 2xx per Rain Virtual Accounts spec
    return res.status(200).json({ received: true, event, id: body?.id || null, status: body?.status || null });
  }

  // =========================================================================
  // 1. SOLICITAÇÃO DE AUTORIZAÇÃO EM TEMPO REAL: transaction.requested
  // =========================================================================
  if (
    (resource === 'transaction' && action === 'requested') ||
    event === 'transaction.requested' ||
    event === 'transaction.authorization.request' ||
    event === 'auth.request'
  ) {
    const authStartMs = Date.now();
    // Valida se o tipo da transação é spend (compra)
    if (body.type && body.type !== 'spend') {
      console.log(`[Rain Webhook] Evento de tipo "${body.type}" recebido em requested. Aprovado automaticamente (não spend).`);
      return res.status(200).json({ success: true, message: `Tipo ${body.type} aprovado.` });
    }

    const spend = body.spend || body;
    const txId = body.id || spend.id || `tx_${crypto.randomBytes(8).toString('hex')}`;
    const cardId = spend.cardId || body.cardId;
    const merchantName = spend.merchantName || spend.merchant?.name || 'Estabelecimento Visa';

    // Conversão de Centavos de Dólar para USD Decimal
    // Em autorizações incrementais, authorizedAmount traz o incremento solicitado.
    const amountCents = typeof spend.authorizedAmount === 'number'
      ? spend.authorizedAmount
      : (typeof spend.amount === 'number' ? spend.amount : 0);

    const amount = Number((amountCents / 100).toFixed(2));

    // Identificação ultra-rápida do Usuário (prioriza cache em memória: 0ms)
    let userId: string | null = null;
    const rawUserId = spend.userId || body.userId || spend.accountId;

    // 1. Se rawUserId for um ID direto (DID, sandbox user_*) ou já estiver no cache (Rain UUID)
    if (rawUserId && (rawUserId.startsWith('did:privy:') || rawUserId.startsWith('user_') || RESOLVED_USER_CACHE.has(rawUserId))) {
      userId = RESOLVED_USER_CACHE.get(rawUserId) || rawUserId;
    }
    // 2. Se não resolvido, busca pelo cardId no cache
    else if (cardId && RESOLVED_USER_CACHE.has(cardId)) {
      userId = RESOLVED_USER_CACHE.get(cardId)!;
    }
    // 3. Fallback para banco se for cartão inédito
    else if (cardId) {
      userId = await getUserIdByCard(cardId);
    }
    if (!userId) {
      userId = await resolveInternalUserId(rawUserId || 'usr_sandbox_default', cardId);
    }

    if (cardId && userId && userId !== 'usr_sandbox_default' && !RESOLVED_USER_CACHE.has(cardId)) {
      // Mapeamento não-bloqueante apenas se o cartão for novo
      mapCardToUser(cardId, userId).catch(e => console.error('[Rain Webhook] mapCardToUser background error:', e.message));
    }

    const platformSettings = await getPlatformSettings().catch(() => null);
    const cardFeeRule = platformSettings?.fees?.cardPurchase;
    const rawOverride =
      (userId && platformSettings?.clientFeeOverrides?.[userId]) ||
      (rawUserId && platformSettings?.clientFeeOverrides?.[rawUserId]) ||
      null;
    const hasCustomCardFee = rawOverride && rawOverride.cardFeePct !== null && rawOverride.cardFeePct !== undefined && Number.isFinite(Number(rawOverride.cardFeePct));
    const feeRate = hasCustomCardFee
      ? Math.max(0, Number(rawOverride.cardFeePct)) / 100
      : (cardFeeRule ? (cardFeeRule.enabled ? (Number(cardFeeRule.value) || 0) / 100 : 0) : 0.03);
    const fee = Number((amount * feeRate).toFixed(2));

    console.log(`[Rain Webhook] Analisando autorização de $${amount} (cents: ${amountCents}) no estabelecimento "${merchantName}" para o usuário "${userId}".`);

    try {
      // Autorização Atômica via RPC Supabase
      const authResult = await authorizeTransactionRpc({
        txId,
        userId,
        cardId,
        amount,
        fee,
        merchantName
      });

      if (authResult.approved) {
        const elapsedMs = Date.now() - authStartMs;
        const posDeadlineMs = Number(process.env.POS_DEADLINE_MS || 1350);
        const connectionClosed = Boolean(req.socket?.destroyed || res.writableEnded);

        // Guard contra Hold órfão: se a autorização ultrapassou a janela segura do POS (~1.35s)
        // ou o gateway já desconectou, revertimos o hold imediatamente para não prender saldo.
        if (elapsedMs > posDeadlineMs || connectionClosed) {
          console.warn(`[Rain Webhook] Autorização excedeu deadline do POS (${elapsedMs}ms > ${posDeadlineMs}ms, closed=${connectionClosed}). Revertendo hold preventivo ${txId}.`);
          markTxNotified(`declined:${txId}`);
          await reconcileTransactionRpc({
            action: 'REVERSAL',
            authId: txId,
            clearingId: `rev_timeout_${txId}`,
            finalAmount: 0,
            merchantName
          }).catch((revErr: any) => console.error(`[Rain Webhook] Falha ao reverter hold por timeout ${txId}:`, revErr.message));

          if (!res.writableEnded) {
            return res.status(400).json({
              success: false,
              rejectionCode: 'TIMEOUT',
              status: 'DECLINED',
              transactionId: txId,
              reason: 'Tempo limite de autorização excedido'
            });
          }
          return;
        }

        console.log(`[Rain Webhook] Autorização APROVADA (${elapsedMs}ms)! Hold registrado no ledger para a transação ${txId}.`);

        // Responde 200 imediatamente para não exceder o timeout de POS da Rain (~1.5s).
        // Usa waitUntilVercel para manter a instância viva em background e disparar a notificação
        // caso o evento `transaction.created` não a tenha disparado ou revertido em até 1.5s.
        const targetUser = userId;
        waitUntilVercel((async () => {
          await new Promise(r => setTimeout(r, 1500));
          if (NOTIFIED_TX_CACHE.has(`approved:${txId}`) || NOTIFIED_TX_CACHE.has(`declined:${txId}`)) {
            return;
          }
          const wasReversed = await hasTransactionProcessed(`rev_${txId}`).catch(() => false);
          const wasDeclined = await hasTransactionProcessed(`declined_${txId}`).catch(() => false);
          if (wasReversed || wasDeclined) {
            return;
          }
          markTxNotified(`approved:${txId}`);
          await notifyPurchaseApproved(targetUser, amount, merchantName, txId);
          await runTreasuryAutopilot('rain_webhook_auth').catch(() => {});
        })());

        return res.status(200).json({
          success: true,
          status: 'APPROVED',
          transactionId: txId
        });
      } else {
        // Recusa na Rain exige status HTTP NÃO-2xx (400 ou 401) com rejectionCode oficial
        const rejectionCode = authResult.rejectionCode || 'INSUFFICIENT_FUNDS';
        const declineReason = authResult.reason || 'Saldo insuficiente';
        console.warn(`[Rain Webhook] Autorização RECUSADA (${rejectionCode}) para a transação ${txId}. Motivo: ${declineReason}`);

        markTxNotified(`declined:${txId}`);

        // Como já estamos recusando (HTTP 400), aguardamos a gravação no ledger e o envio ao Telegram
        // antes de encerrar a resposta para que a Vercel não congele a função antes do disparo!
        await Promise.allSettled([
          logDeclinedTransaction({
            txId,
            userId,
            cardId,
            amount,
            merchantName,
            rejectionCode
          }),
          notifyPurchaseDeclined(userId, amount, merchantName, declineReason, txId, authResult.available)
        ]);

        return res.status(400).json({
          success: false,
          rejectionCode,
          status: 'DECLINED',
          transactionId: txId,
          reason: authResult.reason || 'Saldo insuficiente para autorização'
        });
      }
    } catch (err: any) {
      console.error('[Rain Webhook] Erro crítico ao autorizar transação:', err);
      return res.status(500).json({
        success: false,
        rejectionCode: 'UNKNOWN',
        error: 'Erro contábil interno durante a autorização'
      });
    }
  }

  // =========================================================================
  // 2. CRIAÇÃO DE TRANSAÇÃO: transaction.created
  // =========================================================================
  if (
    (resource === 'transaction' && action === 'created') ||
    event === 'transaction.created'
  ) {
    const spend = body.spend || body;
    const txId = body.id || spend.id;
    const status = String(spend.status || body.status || '').toLowerCase();
    const merchantName = spend.merchantName || spend.merchant?.name || 'Estabelecimento Visa';
    console.log(`[Rain Webhook] transaction.created recebido para ${txId}. Status: "${status}"`);

    // A) Transação criada já como recusada/revertida na Rain (ex.: timeout na maquininha ou regra do cartão)
    if (txId && FAILED_TX_STATUSES.has(status)) {
      markTxNotified(`declined:${txId}`);
      const alreadyDeclinedByAuth = await hasTransactionProcessed(`declined_${txId}`).catch(() => false);

      let holdReleased = false;
      for (let attempt = 1; attempt <= 6; attempt++) {
        try {
          const rev = await reconcileTransactionRpc({
            action: 'REVERSAL',
            authId: txId,
            clearingId: `rev_${txId}`,
            finalAmount: 0,
            merchantName
          });
          if (rev?.status === 'REVERSED' || rev?.status === 'ALREADY_PROCESSED') {
            console.log(`[Rain Webhook] Hold órfão liberado para ${txId} (tentativa ${attempt}).`);
            holdReleased = true;
            break;
          }
        } catch (err: any) {
          if (err.message?.includes('Idempotency') || err.message?.includes('já processada')) {
            holdReleased = true;
            break;
          }
          console.error(`[Rain Webhook] Erro ao liberar hold órfão ${txId}:`, err.message);
        }
        await new Promise(r => setTimeout(r, 800));
      }

      // Se não foi recusada antes pelo nosso `transaction.requested`, dispara a notificação de recusa no Telegram!
      if (!alreadyDeclinedByAuth) {
        const details = await resolveWebhookTransactionDetails(txId, spend, body);
        if (details.userId && details.userId !== 'usr_sandbox_default') {
          if (!holdReleased) {
            await logDeclinedTransaction({
              txId,
              userId: details.userId,
              cardId: details.cardId,
              amount: details.amount,
              merchantName: details.merchantName,
              rejectionCode: 'NOT_PERMITTED'
            }).catch(() => {});
          }
          await notifyPurchaseDeclined(
            details.userId,
            details.amount,
            details.merchantName,
            details.reasonPt,
            txId
          );
          if (/collateral|credit limit/i.test(details.rawReason) || details.reasonPt === 'Limite operacional temporariamente excedido') {
            const baseAddr = process.env.RAIN_COLLATERAL_ADDRESS_BASE || '0xCa820854233E7afb001F7e7aFE5145a3104C7dae';
            await notifyAdminUrgentAlert(
              'URGENTE: Compra recusada por Colateral Base insuficiente',
              `Uma compra de <b>$${details.amount.toFixed(2)} USDT</b> em <b>${details.merchantName}</b> (usuário <code>${details.userId}</code>) foi recusada pela Rain.\n\n• <b>Motivo Rain:</b> ${details.rawReason || 'collateral / credit limit'}\n• <b>Ação imediata:</b> Envie USDC (rede Base) para o Colateral:\n<code>${baseAddr}</code>`
            ).catch(() => {});
            waitUntilVercel(runTreasuryAutopilot('rain_webhook_collateral_decline').catch(() => {}));
          }
        }
      }
    }
    // B) Transação criada e confirmada como aprovada/pendente na Rain: dispara notificação de compra aprovada com await!
    else if (txId && ['pending', 'approved', 'authorized', 'completed'].includes(status)) {
      const direction = String(spend.direction || body.direction || body.type || '').toLowerCase();
      const isSpend = direction !== 'credit' && direction !== 'refund' && body.type !== 'fee';
      if (isSpend && !NOTIFIED_TX_CACHE.has(`approved:${txId}`) && !NOTIFIED_TX_CACHE.has(`declined:${txId}`)) {
        markTxNotified(`approved:${txId}`);
        const details = await resolveWebhookTransactionDetails(txId, spend, body);
        if (details.userId && details.userId !== 'usr_sandbox_default' && details.amount > 0) {
          await notifyPurchaseApproved(details.userId, details.amount, details.merchantName, txId);
          waitUntilVercel(runTreasuryAutopilot('rain_webhook_purchase').catch(() => {}));
        }
      }
    }

    return res.status(200).json({
      success: true,
      received: true,
      status: 'CONFIRMED'
    });
  }

  // =========================================================================
  // 3. ATUALIZAÇÃO / REVERSÃO: transaction.updated
  // =========================================================================
  if (
    (resource === 'transaction' && action === 'updated') ||
    event === 'transaction.updated'
  ) {
    const spend = body.spend || body;
    const txId = body.id || spend.id;
    const merchantName = spend.merchantName || spend.merchant?.name || 'Estabelecimento Visa';
    const status = String(spend.status || body.status || '').toLowerCase();

    console.log(`[Rain Webhook] transaction.updated recebido para ${txId}. Status atual: ${status}`);

    // Reversão / Cancelamento / Recusa de autorização
    if (FAILED_TX_STATUSES.has(status)) {
      const alreadyNotifiedDecline =
        NOTIFIED_TX_CACHE.has(`declined:${txId}`) ||
        (txId ? await hasTransactionProcessed(`rev_${txId}`).catch(() => false) : false) ||
        (txId ? await hasTransactionProcessed(`declined_${txId}`).catch(() => false) : false);

      if (txId) markTxNotified(`declined:${txId}`);

      try {
        const revResult = await reconcileTransactionRpc({
          action: 'REVERSAL',
          authId: txId,
          clearingId: `rev_${txId}`,
          finalAmount: 0,
          merchantName
        });
        console.log(`[Rain Webhook] Reversão de hold processada para ${txId}:`, revResult);
      } catch (err: any) {
        console.error('[Rain Webhook] Erro ao processar reversão:', err.message);
      }

      if (txId && !alreadyNotifiedDecline) {
        const details = await resolveWebhookTransactionDetails(txId, spend, body);
        if (details.userId && details.userId !== 'usr_sandbox_default') {
          await notifyPurchaseDeclined(
            details.userId,
            details.amount,
            details.merchantName,
            details.reasonPt,
            txId
          );
          if (/collateral|credit limit/i.test(details.rawReason) || details.reasonPt === 'Limite operacional temporariamente excedido') {
            const baseAddr = process.env.RAIN_COLLATERAL_ADDRESS_BASE || '0xCa820854233E7afb001F7e7aFE5145a3104C7dae';
            await notifyAdminUrgentAlert(
              'URGENTE: Compra recusada por Colateral Base insuficiente',
              `Uma compra de <b>$${details.amount.toFixed(2)} USDT</b> em <b>${details.merchantName}</b> (usuário <code>${details.userId}</code>) foi recusada pela Rain.\n\n• <b>Motivo Rain:</b> ${details.rawReason || 'collateral / credit limit'}\n• <b>Ação imediata:</b> Envie USDC (rede Base) para o Colateral:\n<code>${baseAddr}</code>`
            ).catch(() => {});
            waitUntilVercel(runTreasuryAutopilot('rain_webhook_collateral_decline').catch(() => {}));
          }
        }
      }
    }

    return res.status(200).json({
      success: true,
      received: true
    });
  }

  // =========================================================================
  // 4. LIQUIDAÇÃO / SETTLEMENT: transaction.completed ou clearing.created
  // =========================================================================
  if (
    (resource === 'transaction' && action === 'completed') ||
    event === 'transaction.completed' ||
    event === 'clearing.created'
  ) {
    const spend = body.spend || body;
    const authId = spend.authorizationId || body.authorizationId || body.id;
    const clearingId = `clear_${authId || crypto.randomBytes(8).toString('hex')}`;
    const merchantName = spend.merchantName || spend.merchant?.name || 'Estabelecimento Visa';

    const amountCents = typeof spend.amount === 'number'
      ? spend.amount
      : (typeof body.amount === 'number' ? body.amount : 0);
    const finalAmount = Number((amountCents / 100).toFixed(2));

    const direction = spend.direction || body.direction || body.type;
    const isRefund = direction === 'credit' || direction === 'refund' || body.type === 'refund';
    const fallbackUserId = spend.userId || body.userId || 'usr_sandbox_default';

    try {
      const settleResult = await reconcileTransactionRpc({
        action: isRefund ? 'REFUND' : 'SETTLEMENT',
        authId,
        clearingId,
        finalAmount,
        merchantName,
        fallbackUserId
      });
      console.log(`[Rain Webhook] Liquidação concluída para ${clearingId}:`, settleResult);
      return res.status(200).json({
        success: true,
        received: true,
        message: 'Liquidação processada no Ledger.'
      });
    } catch (err: any) {
      console.error('[Rain Webhook] Erro ao liquidar transação:', err.message);
      return res.status(500).json({ error: 'Erro contábil na liquidação' });
    }
  }

  // =========================================================================
  // 5. ATUALIZAÇÃO DE STATUS DE CARTÃO / USUÁRIO
  // =========================================================================
  if (
    (resource === 'card' && (action === 'updated' || action === 'status')) ||
    event === 'card.status.updated' ||
    event === 'card.updated'
  ) {
    const cardId = body.cardId || body.id;
    const status = body.status;
    console.log(`[Rain Webhook] Status do cartão ${cardId} atualizado para: ${status}`);
    return res.status(200).json({ success: true, message: `Status do cartão atualizado: ${status}` });
  }

  if (
    resource === 'user' ||
    resource === 'application' ||
    event?.startsWith('application.') ||
    event?.startsWith('user.')
  ) {
    const rainUserId = body.userId || body.id || payload.id;
    const rawStatus = (body.applicationStatus || body.status || payload.status || '').toLowerCase();
    const isApproved = rawStatus === 'approved' || event === 'application.approved';
    const isRejected = rawStatus === 'rejected' || event === 'application.rejected';

    console.log(`[Rain Webhook] Evento de aplicação recebido para ${rainUserId}: status="${rawStatus}", event="${event}"`);

    if (rainUserId && (isApproved || isRejected)) {
      const kycStatus = isApproved ? 'APPROVED' : 'REJECTED';
      console.log(`[Rain Webhook] Atualizando Supabase kyc_status para "${kycStatus}" (rain_user_id: ${rainUserId})`);
      try {
        const sbUrl = process.env.SUPABASE_URL || 'https://elibcknfuogqbiljpofx.supabase.co';
        const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
        const checkRes = await fetch(
          `${sbUrl}/rest/v1/users?or=(rain_user_id.eq.${encodeURIComponent(rainUserId)},id.eq.${encodeURIComponent(rainUserId)})&select=id,kyc_status`,
          { headers: { 'apikey': sbKey, 'Authorization': `Bearer ${sbKey}` } }
        );
        if (checkRes.ok) {
          const foundUsers = await checkRes.json();
          const targetUser = foundUsers[0];
          if (targetUser && targetUser.kyc_status !== kycStatus) {
            const patchRes = await fetch(
              `${sbUrl}/rest/v1/users?id=eq.${encodeURIComponent(targetUser.id)}`,
              {
                method: 'PATCH',
                headers: {
                  'Content-Type': 'application/json',
                  'apikey': sbKey,
                  'Authorization': `Bearer ${sbKey}`,
                  'Prefer': 'return=representation'
                },
                body: JSON.stringify({ kyc_status: kycStatus })
              }
            );
            // Nota: Não notificamos aprovação automaticamente no Telegram aqui —
            // a notificação de aprovação/emissão de cartão agora só é disparada quando o admin KorePay aprova na aba KYC.
          }
        }
      } catch (err: any) {
        console.error('[Rain Webhook] Erro ao sincronizar status KYC no Supabase:', err.message);
      }
    }
    return res.status(200).json({ success: true, message: `Evento de usuário processado.` });
  }

  // Eventos padrão informativos
  return res.status(200).json({
    success: true,
    message: `Evento "${event}" recebido e registrado.`
  });
}
