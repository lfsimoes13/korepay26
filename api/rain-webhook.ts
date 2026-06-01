import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';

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

  const signatureKey = process.env.RAIN_WEBHOOK_SIGNATURE || '94b69c070fae0d21510514458850837f98fc6034';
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
      // In sandbox mode, we can log and proceed or strictly reject
      console.warn('[Rain Webhook] Continuando em modo de tolerância sandbox...');
    }
  } else {
    console.log('[Rain Webhook] Assinatura ausente ou chave não configurada. Continuando processamento sandbox.');
  }

  // Handle Real-Time Transaction Authorization Request
  const event = req.body?.event || req.body?.type;
  const transactionData = req.body?.data || req.body;

  if (event === 'transaction.authorization.request' || req.body?.amount !== undefined) {
    const amount = parseFloat(transactionData.amount || 0);
    const currency = transactionData.currency || 'USD';
    const cardId = transactionData.cardId;
    const merchantName = transactionData.merchant?.name || 'Estabelecimento Visa';

    console.log(`[Rain Webhook] Solicitação de autorização em tempo real: ${amount} ${currency} no estabelecimento "${merchantName}" para o cartão ${cardId}.`);

    // In a production setup, we would query the user's on-chain Privy/ShiftPay wallet balance here
    // and execute a programmatic burn/transfer.
    // For sandbox testing, we authorize 100% of transactions to ensure perfect end-to-end flow!
    return res.status(200).json({
      approved: true,
      status: 'APPROVED',
      transactionId: `tx_${crypto.randomBytes(8).toString('hex')}`,
      message: 'Transação aprovada com sucesso pelo Ledger ShiftPay.'
    });
  }

  // Handle other webhook events (e.g. card.created, user.updated)
  return res.status(200).json({
    received: true,
    message: 'Evento de webhook processado e registrado com sucesso.'
  });
}
