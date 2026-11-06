import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';
import {
  authorizeTransactionRpc,
  reconcileTransactionRpc,
  getUserIdByCard,
  mapCardToUser,
  logDeclinedTransaction,
  resolveInternalUserId,
  RESOLVED_USER_CACHE
} from './ledger-service.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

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
  // 1. SOLICITAÇÃO DE AUTORIZAÇÃO EM TEMPO REAL: transaction.requested
  // =========================================================================
  if (
    (resource === 'transaction' && action === 'requested') ||
    event === 'transaction.requested' ||
    event === 'transaction.authorization.request' ||
    event === 'auth.request'
  ) {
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
    const fee = Number((amount * 0.01).toFixed(2));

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
        console.log(`[Rain Webhook] Autorização APROVADA! Hold registrado no ledger para a transação ${txId}.`);
        // Disparo assíncrono para Telegram Delivery Beacon
        import('./telegram-notifier.js').then(m => m.notifyPurchaseApproved(userId, amount, merchantName)).catch(() => {});
        return res.status(200).json({
          success: true,
          status: 'APPROVED',
          transactionId: txId
        });
      } else {
        // Recusa na Rain exige status HTTP NÃO-2xx (400 ou 401) com rejectionCode oficial
        const rejectionCode = authResult.rejectionCode || 'INSUFFICIENT_FUNDS';
        console.warn(`[Rain Webhook] Autorização RECUSADA (${rejectionCode}) para a transação ${txId}. Motivo: ${authResult.reason || 'Saldo insuficiente'}`);

        // Disparo assíncrono para Telegram Delivery Beacon
        import('./telegram-notifier.js').then(m => m.notifyPurchaseDeclined(userId, amount, merchantName, authResult.reason || 'Saldo insuficiente')).catch(() => {});

        // Grava no log de transações do usuário para aparecer no extrato do app!
        try {
          await logDeclinedTransaction({
            txId,
            userId,
            cardId,
            amount,
            merchantName,
            rejectionCode
          });
        } catch (logErr: any) {
          console.error('[Rain Webhook] Erro ao registrar transação recusada:', logErr.message);
        }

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
    const merchantName = spend.merchantName || 'Estabelecimento Visa';
    console.log(`[Rain Webhook] transaction.created recebido para ${txId}. Status: "${status}"`);

    // Se a Rain criou a transação já recusada (ex.: nossa aprovação chegou depois do timeout da maquininha),
    // o hold gravado por nós ficaria órfão. Libera o hold, com novas tentativas porque o created pode
    // chegar antes de a autorização terminar de gravar o hold.
    if (txId && ['declined', 'reversed', 'canceled', 'cancelled', 'failed'].includes(status)) {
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
            break;
          }
        } catch (err: any) {
          if (err.message?.includes('Idempotency') || err.message?.includes('já processada')) break;
          console.error(`[Rain Webhook] Erro ao liberar hold órfão ${txId}:`, err.message);
        }
        await new Promise(r => setTimeout(r, 800));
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
    const merchantName = spend.merchantName || 'Estabelecimento Visa';
    const status = spend.status || body.status;

    console.log(`[Rain Webhook] transaction.updated recebido para ${txId}. Status atual: ${status}`);

    // Reversão / Cancelamento de autorização
    if (status === 'reversed' || status === 'canceled' || status === 'declined') {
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
            if (patchRes.ok && isApproved) {
              import('./telegram-notifier.js')
                .then(m => m.notifyKycApproved(targetUser.id))
                .catch(() => {});
            }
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
