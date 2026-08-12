import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';
import {
  getUserBalance,
  createJournalEntry,
  registerHold,
  releaseHold,
  getUserIdByCard,
  mapCardToUser,
  hasTransactionProcessed
} from './ledger-service.js';

/**
 * Rain API Real-Time Transaction Authorization Webhook Handler
 * Endpoint: /api/rain-webhook
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  // CORS Configuration
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, x-rain-signature, signature'
  );

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não suportado. Use POST.' });
  }

  const signatureKey = process.env.RAIN_WEBHOOK_SIGNATURE || '';
  const incomingSignature = 
    req.headers['x-rain-signature'] || 
    req.headers['x-signature'] || 
    req.headers['signature'];

  console.log('[Rain Webhook] Recebida nova chamada de webhook.');
  console.log('[Rain Webhook] Headers:', JSON.stringify(req.headers));
  console.log('[Rain Webhook] Payload:', JSON.stringify(req.body));

  // Verify Webhook Signature if key is set in .env
  if (signatureKey && incomingSignature) {
    try {
      const payloadString = JSON.stringify(req.body);
      const computedSignature = crypto
        .createHmac('sha256', signatureKey)
        .update(payloadString)
        .digest('hex');

      if (computedSignature !== incomingSignature) {
        console.warn('[Rain Webhook] Assinatura do webhook inválida. Rejeitando transação.');
        return res.status(401).json({
          approved: false,
          status: 'DECLINED',
          error: 'Assinatura do webhook inválida.'
        });
      }
      console.log('[Rain Webhook] Assinatura do webhook verificada com sucesso via HMAC-SHA256.');
    } catch (err: any) {
      console.error('[Rain Webhook] Falha ao validar assinatura:', err);
      console.warn('[Rain Webhook] Continuando em modo de tolerância sandbox...');
    }
  } else {
    console.log('[Rain Webhook] Assinatura ausente ou chave não configurada. Continuando processamento sandbox.');
  }

  const resource = req.body?.resource;
  const action = req.body?.action;

  let event = req.body?.event || req.body?.type;
  if (!event && resource && action) {
    event = `${resource}.${action}`;
  }

  const transactionData = req.body?.body || req.body?.data || req.body;

  if (!event) {
    console.warn('[Rain Webhook] Payload sem event/type/resource:', JSON.stringify(req.body));
    return res.status(400).json({ error: 'Parâmetro event/type/resource não identificado no payload.' });
  }

  console.log(`[Rain Webhook] Evento recebido: "${event}" (Resource: ${resource}, Action: ${action})`);

  // 1. EVENTO: SOLICITAÇÃO DE AUTORIZAÇÃO EM TEMPO REAL (REAL-TIME AUTH)
  if (event === 'transaction.authorization.request' || event === 'auth.request') {
    const amount = parseFloat(transactionData.amount || 0);
    const currency = transactionData.currency || 'USD';
    const cardId = transactionData.cardId;
    const merchantName = transactionData.merchant?.name || 'Estabelecimento Visa';
    const transactionId = transactionData.id || `tx_${crypto.randomBytes(8).toString('hex')}`;
    
    // Filtro de Idempotência: Se já processamos essa transação, retorna aprovado de imediato
    if (await hasTransactionProcessed(transactionId)) {
      console.log(`[Rain Webhook] Transação ${transactionId} já processada anteriormente. Retornando aprovação idempotente.`);
      return res.status(200).json({
        approved: true,
        status: 'APPROVED',
        transactionId,
        message: 'Transação já autorizada anteriormente (idempotente).'
      });
    }

    // Identifica o usuário da transação (Rain ID)
    let userId = transactionData.userId || 
                 transactionData.card?.userId || 
                 transactionData.accountId;

    if (!userId && cardId) {
      userId = await getUserIdByCard(cardId);
    }

    if (!userId) {
      userId = 'usr_sandbox_default';
      console.log(`[Rain Webhook] Usuário não mapeado para o cartão ${cardId}. Usando conta fallback: ${userId}`);
    }

    if (cardId && userId && userId !== 'usr_sandbox_default') {
      await mapCardToUser(cardId, userId);
    }

    console.log(`[Rain Webhook] Analisando autorização de ${amount} ${currency} no estabelecimento "${merchantName}" para o usuário "${userId}".`);

    try {
      const balances = await getUserBalance(userId);
      console.log(`[Rain Webhook] Balanço contábil do usuário ${userId}:`, JSON.stringify(balances));

      const feeAmount = amount * 0.01;
      const totalAmountWithFee = amount + feeAmount;

      if (balances.available < totalAmountWithFee) {
        console.warn(`[Rain Webhook] Autorização Recusada! Saldo disponível ($${balances.available}) menor que o solicitado + 1% de tarifa ($${totalAmountWithFee}).`);
        return res.status(200).json({
          approved: false,
          status: 'DECLINED',
          transactionId,
          message: `Saldo insuficiente para cobrir compra + 1% tarifa. Disponível: $${balances.available}, Necessário: $${totalAmountWithFee}`
        });
      }

      // Cria lançamento contábil gravando o externalTxId para futuras checagens de idempotência
      await createJournalEntry(
        `Bloqueio temporário (Auth Hold) - ${merchantName} (ID: ${transactionId})`,
        [
          { accountId: `user_${userId}`, book: 'card_pending', amount: totalAmountWithFee },
          { accountId: 'processor', book: 'processor_auth', amount: -amount },
          { accountId: 'treasury', book: 'fees', amount: -feeAmount }
        ],
        transactionId
      );

      // Registra o hold ativo na base contábil para o clearing posterior
      await registerHold(transactionId, userId, amount, merchantName);

      console.log(`[Rain Webhook] Autorização Aprovada! Bloqueio de $${amount} criado com sucesso no ledger.`);

      return res.status(200).json({
        approved: true,
        status: 'APPROVED',
        transactionId,
        message: 'Transação aprovada com sucesso e hold registrado no Ledger.'
      });
    } catch (err: any) {
      console.error('[Rain Webhook] Erro ao processar autorização contábil:', err);
      return res.status(500).json({ error: 'Erro contábil interno durante a autorização.', details: err.message });
    }
  }

  // 2. EVENTO: LIQUIDAÇÃO DE TRANSAÇÃO (SETTLEMENT / CLEARING)
  if (event === 'clearing.created' || event === 'transaction.completed') {
    const amount = parseFloat(transactionData.amount || 0);
    const cardId = transactionData.cardId;
    const merchantName = transactionData.merchant?.name || 'Estabelecimento Visa';
    const authId = transactionData.authorizationId || transactionData.id;
    const clearingId = `clear_${authId || crypto.randomBytes(8).toString('hex')}`;

    // Filtro de Idempotência: Se já processamos essa liquidação, ignora
    if (await hasTransactionProcessed(clearingId)) {
      console.log(`[Rain Webhook] Liquidação ${clearingId} já processada anteriormente. Ignorando.`);
      return res.status(200).json({
        received: true,
        message: 'Liquidação já processada anteriormente (idempotente).'
      });
    }

    const direction = transactionData.direction || transactionData.type;
    const isRefund = direction === 'credit' || direction === 'refund' || transactionData.type === 'refund';

    const hold = (!isRefund && authId) ? await releaseHold(authId) : null;

    try {
      if (isRefund) {
        let userId = transactionData.userId || (cardId ? await getUserIdByCard(cardId) : null) || 'usr_sandbox_default';
        console.log(`[Rain Webhook] Processando REEMBOLSO (Refund) contábil para o usuário ${userId}. Valor: $${amount}`);
        
        await createJournalEntry(
          `Reembolso consolidado - ${merchantName}`,
          [
            { accountId: `user_${userId}`, book: 'card_posted', amount: -amount }, // Reduz despesas, aumentando saldo disponível
            { accountId: 'processor', book: 'processor_cash', amount: amount }     // Debita processadora
          ],
          clearingId
        );
      } else if (hold) {
        console.log(`[Rain Webhook] Consolidando transação. Hold encontrado de $${hold.amount} do usuário ${hold.userId}.`);
        
        const holdFee = hold.amount * 0.01;
        const clearedFee = amount * 0.01;

        await createJournalEntry(
          `Compra consolidada - ${hold.merchantName}`,
          [
            // Reverte o hold contábil e a tarifa temporária
            { accountId: `user_${hold.userId}`, book: 'card_pending', amount: -(hold.amount + holdFee) }, 
            { accountId: 'processor', book: 'processor_auth', amount: hold.amount },       
            { accountId: 'treasury', book: 'fees', amount: holdFee },       

            // Consolida a compra final e a tarifa final
            { accountId: `user_${hold.userId}`, book: 'card_posted', amount: amount },       
            { accountId: 'processor', book: 'processor_cash', amount: -amount },
            { accountId: `user_${hold.userId}`, book: 'fees', amount: clearedFee },
            { accountId: 'treasury', book: 'fees', amount: -clearedFee }
          ],
          clearingId
        );
      } else {
        let userId = transactionData.userId || (cardId ? await getUserIdByCard(cardId) : null) || 'usr_sandbox_default';
        const clearedFee = amount * 0.01;
        
        console.log(`[Rain Webhook] Consolidando transação sem hold prévio para o usuário ${userId}. Valor: $${amount}`);
        
        await createJournalEntry(
          `Compra direta consolidada - ${merchantName}`,
          [
            { accountId: `user_${userId}`, book: 'card_posted', amount: amount },
            { accountId: 'processor', book: 'processor_cash', amount: -amount },
            { accountId: `user_${userId}`, book: 'fees', amount: clearedFee },
            { accountId: 'treasury', book: 'fees', amount: -clearedFee }
          ],
          clearingId
        );
      }

      return res.status(200).json({
        received: true,
        message: 'Liquidação processada e registrada com sucesso no Ledger.'
      });
    } catch (err: any) {
      console.error('[Rain Webhook] Erro ao liquidar transação no ledger:', err);
      return res.status(500).json({ error: 'Erro contábil interno durante a liquidação.', details: err.message });
    }
  }

  // 3. EVENTO: ATUALIZAÇÃO DE STATUS DE CARTÃO
  if (event === 'card.status.updated' || event === 'card.status' || event === 'card.updated') {
    const cardId = transactionData.cardId || transactionData.id;
    const status = transactionData.status;
    console.log(`[Rain Webhook] Status do cartão ${cardId} atualizado para: ${status}`);
    
    return res.status(200).json({
      received: true,
      message: `Status do cartão ${cardId} processado: ${status}`
    });
  }

  // 4. EVENTO: ATUALIZAÇÃO DE USUÁRIO
  if (event === 'user.updated' || event === 'user.created') {
    const userId = transactionData.id;
    const appStatus = transactionData.applicationStatus;
    console.log(`[Rain Webhook] Status do usuário ${userId} atualizado no Rain para: ${appStatus}`);

    return res.status(200).json({
      received: true,
      message: `Status do usuário ${userId} processado: ${appStatus}`
    });
  }

  // Eventos secundários padrão
  return res.status(200).json({
    received: true,
    message: `Evento de webhook "${event}" recebido e ignorado (não contábil).`
  });
}
