import type { VercelRequest, VercelResponse } from '@vercel/node';

const RAIN_API_URL = process.env.RAIN_API_URL || 'https://api-dev.raincards.xyz/v1';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Enable CORS
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Content-Type'
  );

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  const apiKey = process.env.RAIN_API_KEY || '6ea673fb5761b8a9a761367c72324809e01eee29';
  const isGet = req.method === 'GET';
  const action = isGet ? req.query.action : req.body?.action;

  if (!action) {
    return res.status(400).json({ error: 'Parâmetro action é obrigatório.' });
  }

  if (!apiKey) {
    return res.status(401).json({
      error: 'Licença empresarial pendente.',
      message: 'A chave de API da Rain (RAIN_API_KEY) ainda não foi inserida nas variáveis de ambiente (.env) do servidor. A verificação PJ está em processamento na Visa.'
    });
  }

  try {
    let targetPath = '';
    let method = 'POST';
    let payload: any = null;

    if (action === 'onboard-user') {
      targetPath = '/issuing/applications/user/initiate';
      method = 'POST';
      payload = req.body?.userData;
    } else if (action === 'check-application') {
      const userId = req.query.userId;
      if (!userId) return res.status(400).json({ error: 'userId é obrigatório para verificar aplicação.' });
      targetPath = `/issuing/applications/user/${userId}`;
      method = 'GET';
    } else if (action === 'get-user-by-email') {
      const email = req.query.email;
      if (!email) return res.status(400).json({ error: 'email é obrigatório para buscar usuário.' });
      targetPath = `/issuing/users?email=${encodeURIComponent(email as string)}`;
      method = 'GET';
    } else if (action === 'create-card') {
      const userId = req.body?.userId;
      if (!userId) return res.status(400).json({ error: 'userId é obrigatório para criar cartão.' });
      targetPath = `/issuing/users/${userId}/cards`;
      method = 'POST';
      payload = req.body?.cardData;
    } else if (action === 'toggle-status') {
      const cardId = req.body?.cardId;
      const status = req.body?.status; // e.g. "active" or "locked"
      if (!cardId || !status) return res.status(400).json({ error: 'cardId e status são obrigatórios.' });
      targetPath = `/issuing/cards/${cardId}`;
      method = 'PATCH';
      payload = { status };
    } else if (action === 'get-cards') {
      const userId = req.query.userId;
      if (!userId) return res.status(400).json({ error: 'userId é obrigatório para buscar cartões.' });
      targetPath = `/issuing/cards?userId=${userId}`;
      method = 'GET';
    } else if (action === 'get-transactions') {
      const cardId = req.query.cardId;
      if (!cardId) return res.status(400).json({ error: 'cardId é obrigatório para buscar transações.' });
      targetPath = `/issuing/transactions?cardId=${cardId}`;
      method = 'GET';
    } else {
      return res.status(400).json({ error: `Ação não suportada: ${action}` });
    }

    const targetUrl = `${RAIN_API_URL}${targetPath}`;
    
    console.log('[Rain Gateway Proxy Info]:', {
      action,
      targetUrl,
      method,
      apiKeyLength: apiKey.length,
      apiKeyPrefix: apiKey ? apiKey.slice(0, 4) : 'none',
      apiKeySuffix: apiKey ? apiKey.slice(-4) : 'none'
    });

    // Executa a chamada real para a infraestrutura da Rain
    const response = await fetch(targetUrl, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'Api-Key': apiKey.trim(),
        'X-API-KEY': apiKey.trim(),
        'Authorization': `Bearer ${apiKey.trim()}`
      },
      body: method !== 'GET' && payload ? JSON.stringify(payload) : undefined
    });

    const responseText = await response.text();
    
    if (!response.ok) {
      console.warn('[Rain API Error Response]:', response.status, responseText);
      return res.status(response.status).json({
        error: `Erro da Rain API (${response.status})`,
        message: responseText,
        debug: {
          url: targetUrl,
          method,
          apiKeyLength: apiKey.length,
          apiKeyPrefix: apiKey ? apiKey.slice(0, 4) : 'none',
          apiKeySuffix: apiKey ? apiKey.slice(-4) : 'none'
        }
      });
    }

    let responseData: any = {};
    try {
      responseData = JSON.parse(responseText);
    } catch (e) {
      // Caso a resposta não seja JSON válido
      return res.status(response.status).json({ 
        error: `Resposta inválida da Rain: ${responseText}`,
        statusCode: response.status 
      });
    }

    return res.status(response.status).json(responseData);

  } catch (error: any) {
    console.error('[Rain Gateway Proxy Error]:', error);
    return res.status(500).json({ 
      error: 'Erro interno de rede na comunicação com a API Rain.',
      details: error.message 
    });
  }
}
