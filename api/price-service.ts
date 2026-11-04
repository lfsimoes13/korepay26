export interface PriceQuote {
  symbol: string;
  price: number;
  source: 'binance' | 'coinbase';
  timestamp: number;
  updatedAt: string;
  isFresh: boolean;
}

let cachedQuote: PriceQuote | null = null;
const CACHE_TTL_MS = 15_000; // 15 segundos de cache

/**
 * Consulta a cotação oficial e atualizada de SOL/USDT.
 * Tenta primeiramente a Binance e possui fallback automático para a Coinbase.
 */
export async function getSolPrice(): Promise<PriceQuote | null> {
  const now = Date.now();

  // Retorna cache recente se ainda for válido
  if (cachedQuote && now - cachedQuote.timestamp < CACHE_TTL_MS) {
    return { ...cachedQuote, isFresh: true };
  }

  // Tentativa 1: Binance Spot
  try {
    const res = await fetch('https://api.binance.com/api/v3/ticker/price?symbol=SOLUSDT', {
      headers: { 'Accept': 'application/json' },
      signal: AbortSignal.timeout(4000)
    });

    if (res.ok) {
      const data = await res.json();
      const price = parseFloat(data.price);
      if (!isNaN(price) && price > 0) {
        cachedQuote = {
          symbol: 'SOL/USDT',
          price: Number(price.toFixed(4)),
          source: 'binance',
          timestamp: now,
          updatedAt: new Date(now).toISOString(),
          isFresh: true
        };
        return cachedQuote;
      }
    }
  } catch (err: any) {
    console.warn('[PriceService] Binance indisponível, tentando Coinbase:', err.message);
  }

  // Tentativa 2: Coinbase Spot (Fallback)
  try {
    const res = await fetch('https://api.coinbase.com/v2/prices/SOL-USD/spot', {
      headers: { 'Accept': 'application/json' },
      signal: AbortSignal.timeout(4000)
    });

    if (res.ok) {
      const data = await res.json();
      const price = parseFloat(data?.data?.amount);
      if (!isNaN(price) && price > 0) {
        cachedQuote = {
          symbol: 'SOL/USDT',
          price: Number(price.toFixed(4)),
          source: 'coinbase',
          timestamp: now,
          updatedAt: new Date(now).toISOString(),
          isFresh: true
        };
        return cachedQuote;
      }
    }
  } catch (err: any) {
    console.warn('[PriceService] Coinbase indisponível:', err.message);
  }

  // Se ambos falharem, mas houver um cache anterior de até 5 minutos, retorna com aviso de não-fresco
  if (cachedQuote && now - cachedQuote.timestamp < 300_000) {
    return { ...cachedQuote, isFresh: false };
  }

  return null;
}
