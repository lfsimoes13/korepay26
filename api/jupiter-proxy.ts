import type { VercelRequest, VercelResponse } from '@vercel/node';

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

  const isGet = req.method === 'GET';
  const path = isGet ? req.query.path : req.body?.path;

  if (!path) {
    return res.status(400).json({ error: 'Path parameter is required (e.g., path=quote or path=swap)' });
  }

  try {
    if (path === 'quote') {
      // Proxy GET request to Jupiter Quote API
      const queryString = new URLSearchParams();
      for (const [key, val] of Object.entries(req.query)) {
        if (key !== 'path' && val !== undefined) {
          queryString.append(key, Array.isArray(val) ? val.join(',') : val);
        }
      }
      
      const jupiterUrl = `https://quote-api.jup.ag/v6/quote?${queryString.toString()}`;
      
      const response = await fetch(jupiterUrl);
      const text = await response.text();
      
      let data: any = {};
      try {
        data = JSON.parse(text);
      } catch (e) {
        return res.status(response.status).json({ error: `Resposta inválida da cotação do Jupiter: ${text}` });
      }

      if (response.ok) {
        return res.status(200).json(data);
      } else {
        return res.status(response.status).json({ error: data.message || `Erro da Jupiter Quote (${response.status})` });
      }
    }

    if (path === 'swap') {
      // Proxy POST request to Jupiter Swap API
      const body = req.body;
      // Remove proxy parameters from body
      if (body && body.path) {
        delete body.path;
      }

      const response = await fetch('https://quote-api.jup.ag/v6/swap', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
      });

      const text = await response.text();
      let data: any = {};
      try {
        data = JSON.parse(text);
      } catch (e) {
        return res.status(response.status).json({ error: `Resposta inválida do Swap do Jupiter: ${text}` });
      }

      if (response.ok) {
        return res.status(200).json(data);
      } else {
        return res.status(response.status).json({ error: data.message || `Erro do Jupiter Swap (${response.status})` });
      }
    }

    return res.status(400).json({ error: `Caminho de proxy não suportado: ${path}` });
  } catch (error: any) {
    console.error('Jupiter Proxy Error:', error);
    return res.status(500).json({ error: error.message || 'Internal Server Error' });
  }
}
