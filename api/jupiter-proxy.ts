import type { VercelRequest, VercelResponse } from '@vercel/node';
import https from 'https';

interface HttpsResponse {
  statusCode: number;
  data: string;
}

const getRequest = (url: string): Promise<HttpsResponse> => {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        resolve({ statusCode: res.statusCode || 200, data });
      });
    }).on('error', (err) => {
      reject(err);
    });
  });
};

const postRequest = (url: string, body: any): Promise<HttpsResponse> => {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const postData = JSON.stringify(body);
    
    const options = {
      hostname: urlObj.hostname,
      port: 443,
      path: urlObj.pathname + urlObj.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData),
        'User-Agent': 'VeloceBankProxy/1.0'
      }
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        resolve({ statusCode: res.statusCode || 200, data });
      });
    });

    req.on('error', (err) => {
      reject(err);
    });

    req.write(postData);
    req.end();
  });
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
      
      const response = await getRequest(jupiterUrl);
      
      let data: any = {};
      try {
        data = JSON.parse(response.data);
      } catch (e) {
        return res.status(response.statusCode).json({ error: `Resposta inválida da cotação do Jupiter: ${response.data}` });
      }

      if (response.statusCode >= 200 && response.statusCode < 300) {
        return res.status(200).json(data);
      } else {
        return res.status(response.statusCode).json({ error: data.message || `Erro da Jupiter Quote (${response.statusCode})` });
      }
    }

    if (path === 'swap') {
      // Proxy POST request to Jupiter Swap API
      const body = req.body;
      // Remove proxy parameters from body
      if (body && body.path) {
        delete body.path;
      }

      const response = await postRequest('https://quote-api.jup.ag/v6/swap', body);

      let data: any = {};
      try {
        data = JSON.parse(response.data);
      } catch (e) {
        return res.status(response.statusCode).json({ error: `Resposta inválida do Swap do Jupiter: ${response.data}` });
      }

      if (response.statusCode >= 200 && response.statusCode < 300) {
        return res.status(200).json(data);
      } else {
        return res.status(response.statusCode).json({ error: data.message || `Erro do Jupiter Swap (${response.statusCode})` });
      }
    }

    return res.status(400).json({ error: `Caminho de proxy não suportado: ${path}` });
  } catch (error: any) {
    console.error('Jupiter Proxy Error:', error);
    return res.status(500).json({ error: error.message || 'Internal Server Error' });
  }
}
