import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  getUserBalance,
  depositUserFunds,
  chargeUserFee,
  getLedgerAudit,
  mapCardToUser,
  depositCollateral,
  withdrawCollateral,
  getAllUsers
} from './ledger-service.js';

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

  // --- AÇÕES DO LEDGER OFF-CHAIN CENTRALIZADO (LOCAIS) ---
  
  if (action === 'get-ledger-balance') {
    const userId = req.query.userId as string;
    if (!userId) return res.status(400).json({ error: 'userId é obrigatório para consultar o ledger.' });

    try {
      const balance = await getUserBalance(userId);
      const db = await getLedgerAudit();
      
      // Filtra transações do histórico contábil contendo pernas desta conta de usuário
      const userPattern = `user_${userId}`;
      const transactions = db.journalEntries
        .filter(je => je.entries.some(leg => leg.accountId === userPattern))
        .map(je => {
          const userLegs = je.entries.filter(leg => leg.accountId === userPattern);
          // Calcula o impacto total dessa transação no saldo spendável do usuário
          // Soma devida (due) diminui se for débito (ex: despesa card_posted ou card_pending)
          // Mas na nossa fórmula: available = due - card_pending - card_posted - fees
          // Então:
          // - Um depósito (+due) tem impacto positivo
          // - Um hold (+card_pending) tem impacto negativo
          // - Um posted (+card_posted) tem impacto negativo se for despesa nova sem hold anterior,
          //   ou se for transição (hold -100 e posted +100, impacto líquido no saldo spendável é 0)
          let spendableImpact = 0;
          for (const leg of userLegs) {
            if (leg.book === 'due') spendableImpact += leg.amount;
            else if (leg.book === 'card_pending') spendableImpact -= leg.amount;
            else if (leg.book === 'card_posted') {
              // Se há hold correspondente sendo reduzido na mesma transação,
              // o posted apenas consolida o hold, não reduz duas vezes.
              // Para simplificar a exibição:
              const hasHoldReversal = je.entries.some(l => l.accountId === userPattern && l.book === 'card_pending' && l.amount < 0);
              if (!hasHoldReversal) {
                spendableImpact -= leg.amount;
              }
            } else if (leg.book === 'fees') spendableImpact -= leg.amount;
          }

          return {
            id: je.id,
            timestamp: je.timestamp,
            description: je.description,
            impact: Number(spendableImpact.toFixed(2)),
            details: userLegs
          };
        })
        .reverse(); // Ordena da mais recente para a mais antiga

      return res.status(200).json({ balance, transactions });
    } catch (err: any) {
      return res.status(500).json({ error: 'Erro ao ler dados contábeis.', message: err.message });
    }
  }

  if (action === 'simulate-deposit') {
    const userId = req.body?.userId;
    const amount = parseFloat(req.body?.amount || 0);
    const externalTxId = req.body?.externalTxId;

    if (!userId || amount <= 0) {
      return res.status(400).json({ error: 'userId e amount (maior que 0) são obrigatórios para depósito.' });
    }

    try {
      const je = await depositUserFunds(userId, amount, externalTxId);
      const balance = await getUserBalance(userId);
      return res.status(200).json({ success: true, balance, journalEntry: je });
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao registrar depósito no ledger.', message: err.message });
    }
  }

  if (action === 'simulate-fee') {
    const userId = req.body?.userId;
    const amount = parseFloat(req.body?.amount || 0);
    const feeName = req.body?.feeName || 'Tarifa Administrativa';

    if (!userId || amount <= 0) {
      return res.status(400).json({ error: 'userId e amount (maior que 0) são obrigatórios para tarifa.' });
    }

    try {
      const je = await chargeUserFee(userId, amount, feeName);
      const balance = await getUserBalance(userId);
      return res.status(200).json({ success: true, balance, journalEntry: je });
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao registrar tarifa no ledger.', message: err.message });
    }
  }

  if (action === 'get-users') {
    try {
      const users = await getAllUsers();
      return res.status(200).json({ users });
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao buscar usuários do sistema.', message: err.message });
    }
  }

  if (action === 'get-ledger-audit') {
    try {
      const db = await getLedgerAudit();
      return res.status(200).json(db);
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao ler dados de auditoria.', message: err.message });
    }
  }

  if (action === 'get-collateral') {
    try {
      const db = await getLedgerAudit();
      let collateralBalance = 0;
      for (const je of db.journalEntries) {
        for (const leg of je.entries) {
          if (leg.accountId === 'processor' && leg.book === 'processor_cash') {
            collateralBalance += leg.amount;
          }
        }
      }
      return res.status(200).json({ balance: Number(collateralBalance.toFixed(2)), currency: 'USD', status: 'ACTIVE' });
    } catch (err: any) {
      return res.status(500).json({ error: 'Erro ao calcular colateral.', message: err.message });
    }
  }

  if (action === 'deposit-collateral') {
    const amount = parseFloat(req.body?.amount || 0);
    if (amount <= 0) return res.status(400).json({ error: 'amount deve ser maior que zero.' });

    try {
      const je = await depositCollateral(amount);
      return res.status(200).json({ success: true, journalEntry: je });
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao depositar colateral.', message: err.message });
    }
  }

  if (action === 'withdraw-collateral') {
    const amount = parseFloat(req.body?.amount || 0);
    if (amount <= 0) return res.status(400).json({ error: 'amount deve ser maior que zero.' });

    try {
      const je = await withdrawCollateral(amount);
      return res.status(200).json({ success: true, journalEntry: je });
    } catch (err: any) {
      return res.status(500).json({ error: 'Falha ao resgatar colateral.', message: err.message });
    }
  }

  // --- AÇÕES RELACIONADAS À API DA RAIN ---

  if (!apiKey) {
    return res.status(401).json({
      error: 'Licença empresarial pendente.',
      message: 'A chave de API da Rain (RAIN_API_KEY) ainda não foi inserida nas variáveis de ambiente (.env) do servidor.'
    });
  }

  try {
    let targetPath = '';
    let method = 'POST';
    let payload: any = null;
    let cardUserId = '';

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
      cardUserId = userId;
      if (!userId) return res.status(400).json({ error: 'userId é obrigatório para criar cartão.' });
      targetPath = `/issuing/users/${userId}/cards`;
      method = 'POST';
      payload = req.body?.cardData;
    } else if (action === 'toggle-status') {
      const cardId = req.body?.cardId;
      const status = req.body?.status;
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
    } 
    // --- NOVAS AÇÕES SANDBOX DO ROCKETLANE ---
    else if (action === 'create-corporate-application') {
      targetPath = '/issuing/applications/corporate/initiate';
      method = 'POST';
      payload = req.body?.corporateData;
    } else if (action === 'create-authorized-user') {
      targetPath = '/issuing/users';
      method = 'POST';
      payload = req.body?.userData;
    } else if (action === 'get-collateral-balance') {
      targetPath = '/issuing/collateral-balance';
      method = 'GET';
    } else {
      return res.status(400).json({ error: `Ação não suportada: ${action}` });
    }

    const targetUrl = `${RAIN_API_URL}${targetPath}`;
    
    console.log('[Rain Gateway Proxy Info]:', {
      action,
      targetUrl,
      method,
      apiKeyLength: apiKey.length
    });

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
        message: responseText
      });
    }

    let responseData: any = {};
    try {
      responseData = JSON.parse(responseText);
    } catch (e) {
      return res.status(response.status).json({ 
        error: `Resposta inválida da Rain: ${responseText}`,
        statusCode: response.status 
      });
    }

    // Se a ação for criar cartão com sucesso, mapeamos o cardId para o userId localmente no ledger
    if (action === 'create-card' && responseData.id && cardUserId) {
      await mapCardToUser(responseData.id, cardUserId);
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
