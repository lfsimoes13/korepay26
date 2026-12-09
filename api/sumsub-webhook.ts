import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';

// Supabase configuration
const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_KEY = process.env.SUPABASE_KEY || '';

// Rain configuration
const RAIN_API_URL = process.env.RAIN_API_URL || '';
const RAIN_API_KEY = process.env.RAIN_API_KEY || '';

function getSupabaseHeaders() {
  return {
    'Content-Type': 'application/json',
    'apikey': SUPABASE_KEY,
    'Authorization': `Bearer ${SUPABASE_KEY}`
  };
}

/**
 * Sumsub Webhook Endpoint
 * Path: /api/sumsub-webhook
 * Recebe atualizações de status de KYC (aprovado/rejeitado) do Sumsub
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  // CORS Configuration
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, x-payload-signature'
  );

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não suportado. Use POST.' });
  }

  const webhookSecret = process.env.SUMSUB_WEBHOOK_SECRET || process.env.SUMSUB_SECRET_KEY || '';
  const incomingSignature = req.headers['x-payload-signature'] as string;

  console.log('[Sumsub Webhook] Nova chamada recebida.');

  // 1. Verificar Assinatura HMAC-SHA256 do Sumsub (obrigatória quando secret está configurado)
  if (webhookSecret) {
    if (!incomingSignature) {
      return res.status(401).json({ error: 'Assinatura HMAC ausente.' });
    }
    try {
      const payloadString = JSON.stringify(req.body);
      const computedSignature = crypto
        .createHmac('sha256', webhookSecret)
        .update(payloadString)
        .digest('hex');

      const a = Buffer.from(computedSignature, 'utf8');
      const b = Buffer.from(String(incomingSignature), 'utf8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        console.warn('[Sumsub Webhook] Assinatura HMAC inválida.');
        return res.status(401).json({ error: 'Assinatura HMAC inválida.' });
      }
      console.log('[Sumsub Webhook] Assinatura validada com sucesso.');
    } catch (err) {
      console.error('[Sumsub Webhook] Erro ao validar assinatura:', err);
      return res.status(401).json({ error: 'Falha ao validar assinatura.' });
    }
  }

  const { type, applicantId, reviewResult, externalUserId } = req.body;

  if (!type) {
    return res.status(400).json({ error: 'Parâmetro type ausente.' });
  }

  console.log(`[Sumsub Webhook] Evento: ${type} | ApplicantId: ${applicantId} | ExternalId: ${externalUserId}`);

  // Trata o resultado de análise do usuário
  if (type === 'applicantReviewed') {
    const isApproved = reviewResult?.reviewAnswer === 'GREEN';
    const rejectReason = reviewResult?.moderationComment || 'Rejeitado na política de KYC.';

    console.log(`[Sumsub Webhook] Verificação concluída. Aprovado: ${isApproved}`);

    // externalUserId é o email do usuário na nossa base
    const userEmail = externalUserId;
    if (!userEmail) {
      return res.status(400).json({ error: 'externalUserId (email do usuário) é obrigatório.' });
    }

    try {
      // 2. Atualiza o status de KYC localmente no Supabase
      const newStatus = isApproved ? 'APPROVED' : 'REJECTED';
      
      const updateRes = await fetch(`${SUPABASE_URL}/rest/v1/users?email=eq.${userEmail}`, {
        method: 'PATCH',
        headers: getSupabaseHeaders(),
        body: JSON.stringify({ kyc_status: newStatus })
      });

      if (!updateRes.ok) {
        throw new Error('Falha ao atualizar status de KYC no banco de dados.');
      }

      console.log(`[Sumsub Webhook] Status de KYC do usuário ${userEmail} atualizado para ${newStatus} no Supabase.`);

      // 3. Se foi aprovado, inicia o Onboarding na Rain/Visa automaticamente!
      if (isApproved) {
        console.log(`[Sumsub Webhook] Iniciando registro automático de Authorized User na Rain para ${userEmail}...`);

        // Busca os dados cadastrais (kyc_data) salvos no Supabase
        const userRes = await fetch(`${SUPABASE_URL}/rest/v1/users?email=eq.${userEmail}&select=kyc_data`, {
          headers: getSupabaseHeaders()
        });
        
        if (userRes.ok) {
          const users = await userRes.json();
          if (users.length > 0 && users[0].kyc_data) {
            const kyc = users[0].kyc_data;

            // Formata o payload para a Rain API
            const userData = {
              firstName: kyc.firstName || 'Membro',
              lastName: kyc.lastName || 'Corporativo',
              email: userEmail,
              phone: kyc.phone || '+5511999999999',
              dateOfBirth: kyc.dateOfBirth || '1990-01-01',
              address: {
                street: kyc.address?.street || 'Avenida Paulista, 1000',
                city: kyc.address?.city || 'São Paulo',
                state: kyc.address?.state || 'SP',
                postalCode: kyc.address?.postalCode || '01310-100',
                country: 'BR'
              },
              document: {
                type: 'CPF',
                number: kyc.document?.number || '12345678909'
              }
            };

            // Cadastra o usuário na Rain
            const rainRes = await fetch(`${RAIN_API_URL}/issuing/applications/user/initiate`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Api-Key': RAIN_API_KEY.trim(),
                'Authorization': `Bearer ${RAIN_API_KEY.trim()}`
              },
              body: JSON.stringify(userData)
            });

            if (rainRes.ok) {
              const rainUser = await rainRes.json();
              if (rainUser.id) {
                // Vincula o rain_user_id no Supabase
                await fetch(`${SUPABASE_URL}/rest/v1/users?email=eq.${userEmail}`, {
                  method: 'PATCH',
                  headers: getSupabaseHeaders(),
                  body: JSON.stringify({ rain_user_id: rainUser.id })
                });
                console.log(`[Sumsub Webhook] Usuário cadastrado na Rain com sucesso! ID: ${rainUser.id}`);
              }
            } else {
              const errTxt = await rainRes.text();
              console.error('[Sumsub Webhook] Erro ao cadastrar na Rain:', errTxt);
            }
          }
        }
      }

      return res.status(200).json({ received: true });
    } catch (err: any) {
      console.error('[Sumsub Webhook] Falha ao processar evento de KYC:', err);
      return res.status(500).json({ error: err.message });
    }
  }

  // Retorna sucesso para outros tipos de evento
  return res.status(200).json({ received: true });
}
