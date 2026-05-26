import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';

const BASE_URL = 'https://brasilbitcoin.com.br/api';

const generateSignature = (secret: string, message: string): string => {
  return crypto.createHmac('sha256', secret).update(message).digest('hex');
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Enable CORS
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  const apiKey = process.env.VITE_BRASIL_BITCOIN_API_KEY || '';
  const apiSecret = process.env.VITE_BRASIL_BITCOIN_API_SECRET || '';

  const isGet = req.method === 'GET';
  const action = isGet ? req.query.action : req.body?.action;

  if (!action) {
    return res.status(400).json({ error: 'Action parameter is required' });
  }

  if (!apiKey || !apiSecret) {
    return res.status(500).json({ error: 'Chaves de API da Brasil Bitcoin PJ ausentes ou não configuradas no ambiente da Vercel.' });
  }

  try {
    if (action === 'ticker') {
      try {
        const response = await fetch(`${BASE_URL}/v1/ticker24h`);
        if (response.ok) {
          const data = await response.json();
          if (data && data.USDT && data.USDT.last) {
            return res.status(200).json({ last: parseFloat(data.USDT.last) });
          }
        }
      } catch (err) {
        console.error('Direct ticker24h failed, trying AwesomeAPI fallback:', err);
      }

      // AwesomeAPI fallback
      try {
        const altRes = await fetch('https://economia.awesomeapi.com.br/json/last/USD-BRL');
        if (altRes.ok) {
          const altData = await altRes.json();
          if (altData && altData.USDBRL && altData.USDBRL.bid) {
            return res.status(200).json({ last: parseFloat(altData.USDBRL.bid) });
          }
        }
      } catch (err) {
        console.error('AwesomeAPI ticker failed:', err);
      }

      return res.status(200).json({ last: 5.24 });
    }

    if (action === 'create-pix') {
      const amount = req.body?.amount;
      if (!amount) {
        return res.status(400).json({ error: 'Amount is required' });
      }
      
      const nonce = Date.now().toString();
      const path = '/v1/pix/receive';
      const body = { amount, description: 'Veloce Bank PIX-in' };
      const message = nonce + 'POST' + path + JSON.stringify(body);
      const signature = generateSignature(apiSecret, message);

      const response = await fetch(`${BASE_URL}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': apiKey,
          'X-Nonce': nonce,
          'X-Signature': signature
        },
        body: JSON.stringify(body)
      });

      const text = await response.text();
      let data: any = {};
      try {
        data = JSON.parse(text);
      } catch (e) {
        return res.status(response.status).json({ error: `Resposta inválida da CEX: ${text}` });
      }

      if (response.ok) {
        return res.status(200).json(data);
      } else {
        return res.status(response.status).json({ error: data.message || `CEX Error (${response.status})` });
      }
    }

    if (action === 'check-pix') {
      const txId = req.query.txId;
      if (!txId) {
        return res.status(400).json({ error: 'txId parameter is required' });
      }

      const nonce = Date.now().toString();
      const path = `/v1/pix/status/${txId}`;
      const message = nonce + 'GET' + path;
      const signature = generateSignature(apiSecret, message);

      const response = await fetch(`${BASE_URL}${path}`, {
        headers: {
          'X-Api-Key': apiKey,
          'X-Nonce': nonce,
          'X-Signature': signature
        }
      });

      const text = await response.text();
      let data: any = {};
      try {
        data = JSON.parse(text);
      } catch (e) {
        return res.status(response.status).json({ error: `Resposta inválida de status: ${text}` });
      }

      if (response.ok) {
        return res.status(200).json(data);
      } else {
        return res.status(response.status).json({ error: data.message || `CEX Status Error (${response.status})` });
      }
    }

    if (action === 'withdraw') {
      const amount = req.body?.amount;
      const address = req.body?.address;
      const network = req.body?.network;

      if (!amount || !address || !network) {
        return res.status(400).json({ error: 'amount, address and network are required' });
      }

      const nonce = Date.now().toString();
      const path = '/v1/withdraw';
      const body = {
        coin: 'usdt',
        amount,
        address,
        network
      };
      
      const message = nonce + 'POST' + path + JSON.stringify(body);
      const signature = generateSignature(apiSecret, message);

      const response = await fetch(`${BASE_URL}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': apiKey,
          'X-Nonce': nonce,
          'X-Signature': signature
        },
        body: JSON.stringify(body)
      });

      const text = await response.text();
      let data: any = {};
      try {
        data = JSON.parse(text);
      } catch (e) {
        return res.status(response.status).json({ error: `Resposta inválida de saque: ${text}` });
      }

      if (response.ok) {
        return res.status(200).json(data);
      } else {
        return res.status(response.status).json({ error: data.message || `CEX Withdraw Error (${response.status})` });
      }
    }

    return res.status(400).json({ error: `Unknown action: ${action}` });
  } catch (error: any) {
    console.error('API Proxy Error:', error);
    return res.status(500).json({ error: error.message || 'Internal Server Error' });
  }
}
