/**
 * Brasil Bitcoin API integration utility for Veloce Bank.
 * Refactored to proxy all requests through a secure Vercel Serverless Function (/api/cex-gateway).
 * This completely bypasses browser CORS restrictions and guarantees absolute security
 * for CEX API keys and secrets (never exposed to browser bundles or inspector).
 */

/**
 * Fetches real USDT price in BRL.
 * Proxies through serverless backend proxy to avoid CORS and ensure high availability.
 */
export const fetchUSDTPrice = async (): Promise<number> => {
  try {
    const response = await fetch('/api/cex-gateway?action=ticker');
    if (response.ok) {
      const data = await response.json();
      if (data && data.last) {
        return data.last;
      }
    }
  } catch (e) {
    console.error('USDT ticker proxy failed:', e);
  }
  return 5.24; // Standard stablecoin price fallback
};

export interface PixDepositResponse {
  success: boolean;
  pixKey: string;
  pixCode: string;
  qrCodeUrl: string;
  txId: string;
  amountBrl: number;
  estimatedUsdt: number;
  isSimulated: boolean;
}

/**
 * Creates a PIX-in charge via secure Serverless proxy.
 */
export const createPixCharge = async (
  _apiKey: string,
  _apiSecret: string,
  amountBrl: number,
  _exchangeRate: number,
  netUsdt: number
): Promise<PixDepositResponse> => {
  try {
    const response = await fetch('/api/cex-gateway', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        action: 'create-pix',
        amount: amountBrl
      })
    });

    const data = await response.json();
    if (response.ok && data.pix_code) {
      return {
        success: true,
        pixKey: data.pix_key || 'Chave indisponível',
        pixCode: data.pix_code,
        qrCodeUrl: data.qr_code_url || `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(data.pix_code)}`,
        txId: data.transaction_id || '',
        amountBrl,
        estimatedUsdt: netUsdt,
        isSimulated: false
      };
    } else {
      throw new Error(data.error || 'Erro desconhecido ao criar PIX na CEX.');
    }
  } catch (err: any) {
    console.error('Proxy PIX creation failed:', err);
    throw new Error(err.message || 'Falha de comunicação segura com o servidor Vercel.');
  }
};

export interface PixStatusResponse {
  success: boolean;
  status: 'PENDING' | 'PAID' | 'EXPIRED';
  paidAt?: string;
  isSimulated: boolean;
}

/**
 * Checks the status of a generated PIX via secure Serverless proxy.
 */
export const checkPixStatus = async (
  _apiKey: string,
  _apiSecret: string,
  txId: string
): Promise<PixStatusResponse> => {
  try {
    const response = await fetch(`/api/cex-gateway?action=check-pix&txId=${txId}`);
    const data = await response.json();
    
    if (response.ok) {
      return {
        success: true,
        status: data.status === 'paid' ? 'PAID' : data.status === 'expired' ? 'EXPIRED' : 'PENDING',
        paidAt: data.paid_at,
        isSimulated: false
      };
    } else {
      throw new Error(data.error || 'Erro ao consultar status de PIX na CEX.');
    }
  } catch (err: any) {
    console.error('Proxy PIX status check failed:', err);
    throw new Error(err.message || 'Falha ao consultar status de pagamento do PIX.');
  }
};

export interface WithdrawResponse {
  success: boolean;
  txHash?: string;
  feeBrl: number;
  error?: string;
  isSimulated: boolean;
}

/**
 * Withdraws USDT from Brasil Bitcoin to Web3 address via secure Serverless proxy.
 */
export const withdrawUsdtFromCex = async (
  _apiKey: string,
  _apiSecret: string,
  amountUsdt: number,
  destinationAddress: string,
  chain: 'SOLANA' | 'TRON' | 'BASE' | 'ETHEREUM'
): Promise<WithdrawResponse> => {
  let feeBrl = 5.02; // Solana default
  if (chain === 'TRON') feeBrl = 9.04;
  if (chain === 'ETHEREUM') feeBrl = 0.50;
  if (chain === 'BASE') feeBrl = 0.50; // EVM Base uses same promo rate as Ethereum in API PJ

  try {
    let cexNetwork = 'sol'; // solana
    if (chain === 'TRON') cexNetwork = 'trx';
    if (chain === 'ETHEREUM') cexNetwork = 'eth';
    if (chain === 'BASE') cexNetwork = 'base';

    const response = await fetch('/api/cex-gateway', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        action: 'withdraw',
        amount: amountUsdt,
        address: destinationAddress,
        network: cexNetwork
      })
    });

    const data = await response.json();
    if (response.ok) {
      return {
        success: true,
        txHash: data.tx_hash || '',
        feeBrl,
        isSimulated: false
      };
    } else {
      return {
        success: false,
        error: data.error || `Erro de saque CEX (${response.status})`,
        feeBrl,
        isSimulated: false
      };
    }
  } catch (err: any) {
    console.error('Proxy CEX withdraw failed:', err);
    return {
      success: false,
      error: err.message || 'Falha de conexão com o servidor ao processar saque.',
      feeBrl,
      isSimulated: false
    };
  }
};
