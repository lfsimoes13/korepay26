export interface BePayEnv {
  apiUrl: string;
  xTenant: string;
  apiKey: string;
  serviceAccount: string;
  password: string;
  supabaseUrl: string;
  supabaseKey: string;
}

export interface StoredBePayOrder {
  orderId: string;
  externalId?: string;
  direction: 'BRL_TO_USDT' | 'USDT_TO_BRL';
  status: string;
  statusReason?: string | null;
  sourceAsset: string;
  targetAsset: string;
  sourceAmount: number;
  targetAmount?: number | null;
  rate?: number | null;
  spreadPercent?: number | null;
  networkFee?: number | null;
  depositInstructions?: any;
  destination?: any;
  deposit?: any;
  execution?: any;
  payout?: any;
  refund?: any;
  expiresAt?: string | null;
  history?: Array<{ status: string; at: string; detail?: string }>;
  createdAt?: string;
  updatedAt?: string;
  requestedPayerDocument?: string;
  requestedPayerName?: string;
}

const SANDBOX_FALLBACK_TRON_ADDRESS = 'TJRabPrwbZy45sbavfcjinPJC18kjpRTv8';
const TERMINAL_STATUSES = new Set(['completed', 'cancelled', 'expired', 'failed', 'refunded']);
const ORDER_ID_RE = /^[a-zA-Z0-9-]{8,80}$/;

let cachedToken = '';
let cachedTokenExpiresAt = 0;
let cachedCustomerId = '';

function isSandboxEnv(env: BePayEnv): boolean {
  return String(env.apiUrl || '').toLowerCase().includes('develop.bepaybr.com');
}

function isProdBlocked(env: BePayEnv): boolean {
  return !isSandboxEnv(env) && process.env.BEPAY_PROD_ENABLED !== 'true';
}

function getBaseUrl(env: BePayEnv): string {
  return String(env.apiUrl || '').replace(/\/+$/, '');
}

function ensureConfigured(env: BePayEnv): string | null {
  if (!env.apiUrl || !env.xTenant || !env.apiKey || !env.serviceAccount || !env.password) {
    return 'Serviço PIX temporariamente indisponível.';
  }
  return null;
}

async function getBearerToken(env: BePayEnv, forceRefresh = false): Promise<string> {
  const now = Date.now();
  if (!forceRefresh && cachedToken && cachedTokenExpiresAt - now > 60_000) {
    return cachedToken;
  }

  const base = getBaseUrl(env);
  const basic = Buffer.from(`${env.xTenant}:${env.password}`).toString('base64');
  const res = await fetch(`${base}/v1/authentication/Login`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'X-Tenant': env.xTenant,
    },
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.error(`[PIX] Auth failed (${res.status}): ${errText || res.statusText}`);
    throw new Error('Serviço PIX temporariamente indisponível.');
  }

  const token = (await res.text()).trim().replace(/^"|"$/g, '');
  if (!token) throw new Error('Serviço PIX temporariamente indisponível.');

  const expAtHeader = res.headers.get('x-token-expires-at');
  const expInHeader = Number(res.headers.get('x-token-expires-in') || '3600');
  const parsedExpAt = expAtHeader ? Date.parse(expAtHeader) : NaN;
  cachedToken = token;
  cachedTokenExpiresAt = Number.isFinite(parsedExpAt)
    ? parsedExpAt
    : now + Math.max(120, Number.isFinite(expInHeader) ? expInHeader : 3600) * 1000;

  return cachedToken;
}

async function bepayFetch(
  path: string,
  opts: RequestInit,
  env: BePayEnv,
  retried = false
): Promise<{ status: number; ok: boolean; data: any; rawText: string }> {
  const base = getBaseUrl(env);
  const token = await getBearerToken(env, retried);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    'X-Tenant': env.xTenant,
    APIKEY: env.apiKey,
    ServiceAccountName: env.serviceAccount,
    ...((opts.headers as Record<string, string>) || {}),
  };

  const res = await fetch(`${base}${path}`, {
    ...opts,
    headers,
    signal: AbortSignal.timeout(15_000),
  });

  if (res.status === 401 && !retried) {
    return bepayFetch(path, opts, env, true);
  }

  const rawText = await res.text();
  let data: any = {};
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    data = { message: rawText };
  }
  return { status: res.status, ok: res.ok, data, rawText };
}

async function resolveApprovedCustomerId(env: BePayEnv): Promise<string> {
  if (cachedCustomerId) return cachedCustomerId;
  const r = await bepayFetch('/v7/cripto/customers?status=approved&page=1&pageSize=10', { method: 'GET' }, env);
  if (!r.ok) {
    console.error('[PIX] Customer lookup failed:', r.status, r.data);
    throw new Error('Não foi possível inicializar o serviço PIX no momento.');
  }
  const items = Array.isArray(r.data?.items) ? r.data.items : Array.isArray(r.data) ? r.data : [];
  const approved = items.find((c: any) => String(c?.status || '').toLowerCase() === 'approved') || items[0];
  if (!approved?.customerId) {
    throw new Error('Serviço PIX indisponível no momento.');
  }
  cachedCustomerId = String(approved.customerId);
  return cachedCustomerId;
}

async function fetchUserRow(userId: string, env: BePayEnv) {
  const res = await fetch(
    `${env.supabaseUrl}/rest/v1/users?id=eq.${encodeURIComponent(userId)}&select=id,email,kyc_data&limit=1`,
    {
      headers: {
        apikey: env.supabaseKey,
        Authorization: `Bearer ${env.supabaseKey}`,
      },
    }
  );
  if (!res.ok) return null;
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function patchUserKycData(userId: string, kycData: Record<string, any>, env: BePayEnv) {
  await fetch(`${env.supabaseUrl}/rest/v1/users?id=eq.${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      apikey: env.supabaseKey,
      Authorization: `Bearer ${env.supabaseKey}`,
    },
    body: JSON.stringify({ kyc_data: kycData }),
  });
}

function normalizeOrder(raw: any, prev?: Partial<StoredBePayOrder>): StoredBePayOrder {
  return {
    orderId: String(raw?.orderId || prev?.orderId || ''),
    externalId: raw?.externalId || prev?.externalId,
    direction: raw?.direction === 'USDT_TO_BRL' ? 'USDT_TO_BRL' : prev?.direction === 'USDT_TO_BRL' ? 'USDT_TO_BRL' : 'BRL_TO_USDT',
    status: String(raw?.status || prev?.status || 'awaiting_deposit').toLowerCase(),
    statusReason: raw?.statusReason ?? prev?.statusReason ?? null,
    sourceAsset: String(raw?.sourceAsset || prev?.sourceAsset || (raw?.direction === 'USDT_TO_BRL' ? 'USDT' : 'BRL')),
    targetAsset: String(raw?.targetAsset || prev?.targetAsset || (raw?.direction === 'USDT_TO_BRL' ? 'BRL' : 'USDT')),
    sourceAmount: Number(raw?.sourceAmount ?? prev?.sourceAmount ?? 0),
    targetAmount: raw?.execution?.targetAmount ?? raw?.payout?.amount ?? raw?.estimate?.targetAmount ?? prev?.targetAmount ?? null,
    rate: raw?.execution?.rate ?? raw?.estimate?.rate ?? prev?.rate ?? null,
    spreadPercent: raw?.estimate?.spreadPercent ?? prev?.spreadPercent ?? null,
    networkFee: raw?.execution?.networkFee ?? raw?.estimate?.networkFee ?? prev?.networkFee ?? null,
    depositInstructions: raw?.depositInstructions ?? prev?.depositInstructions ?? null,
    destination: raw?.destination ?? prev?.destination ?? null,
    deposit: raw?.deposit ?? prev?.deposit ?? null,
    execution: raw?.execution ?? prev?.execution ?? null,
    payout: raw?.payout ?? prev?.payout ?? null,
    refund: raw?.refund ?? prev?.refund ?? null,
    expiresAt: raw?.expiresAt ?? raw?.depositInstructions?.expiresAt ?? prev?.expiresAt ?? null,
    history: Array.isArray(raw?.history) ? raw.history : prev?.history || [],
    createdAt: raw?.createdAt || prev?.createdAt || new Date().toISOString(),
    updatedAt: raw?.updatedAt || new Date().toISOString(),
    ...(prev?.requestedPayerDocument ? { requestedPayerDocument: prev.requestedPayerDocument } : {}),
    ...(prev?.requestedPayerName ? { requestedPayerName: prev.requestedPayerName } : {}),
  };
}

async function saveOrderToKycData(
  userId: string,
  order: StoredBePayOrder,
  env: BePayEnv,
  existingRow?: any
): Promise<StoredBePayOrder[]> {
  const row = existingRow || (await fetchUserRow(userId, env));
  if (!row) return [order];
  const kycData = row.kyc_data || {};
  const existingOrders: StoredBePayOrder[] = Array.isArray(kycData.bepay_pix_orders)
    ? kycData.bepay_pix_orders
    : [];
  const prev = existingOrders.find((o) => o?.orderId === order.orderId);
  const merged = normalizeOrder(order, prev);
  const nextOrders = [
    merged,
    ...existingOrders.filter((o) => o?.orderId && o.orderId !== merged.orderId),
  ].slice(0, 30);

  await patchUserKycData(userId, { ...kycData, bepay_pix_orders: nextOrders }, env);
  return nextOrders;
}

export async function handleBePayQuote(
  params: { direction?: string; amount?: any; network?: string },
  env: BePayEnv
) {
  const cfgErr = ensureConfigured(env);
  if (cfgErr) return { status: 500, body: { error: cfgErr } };

  const direction = String(params.direction || 'BRL_TO_USDT').toUpperCase();
  if (direction !== 'BRL_TO_USDT' && direction !== 'USDT_TO_BRL') {
    return { status: 400, body: { error: 'Direção inválida. Use BRL_TO_USDT ou USDT_TO_BRL.' } };
  }
  const amount = Number(params.amount);
  const network = String(params.network || 'TRON').toUpperCase();

  if (!Number.isFinite(amount) || amount <= 0) {
    return { status: 400, body: { error: 'Informe um valor válido.' } };
  }
  if (direction === 'BRL_TO_USDT' && (amount < 50 || amount > 500_000)) {
    return { status: 400, body: { error: 'Valor para depósito PIX deve ser entre R$ 50,00 e R$ 500.000,00.' } };
  }
  if (direction === 'USDT_TO_BRL' && (amount < 10 || amount > 100_000)) {
    return { status: 400, body: { error: 'Valor para saque PIX deve ser entre 10 e 100.000 USDT.' } };
  }

  try {
    const r = await bepayFetch(
      `/v7/cripto/swap/quote?direction=${encodeURIComponent(direction)}&amount=${amount.toFixed(2)}&network=${encodeURIComponent(network)}`,
      { method: 'GET' },
      env
    );
    if (!r.ok) {
      return {
        status: r.status,
        body: { error: r.data?.error || r.data?.message || 'Erro ao consultar cotação PIX.', details: r.data },
      };
    }
    return { status: 200, body: { quote: r.data, isSandbox: isSandboxEnv(env) } };
  } catch (err: any) {
    console.error('[PIX] quote error:', err?.message);
    return { status: 502, body: { error: 'Falha ao consultar cotação PIX.' } };
  }
}

export async function handleBePayCreateDeposit(
  userId: string,
  body: any,
  env: BePayEnv
) {
  const cfgErr = ensureConfigured(env);
  if (cfgErr) return { status: 500, body: { error: cfgErr } };
  if (isProdBlocked(env)) {
    return { status: 403, body: { error: 'PIX em produção ainda não está habilitado.' } };
  }

  const amountBrl = Number(body?.amountBrl ?? body?.amount);
  if (!Number.isFinite(amountBrl) || amountBrl < 50 || amountBrl > 500_000) {
    return { status: 400, body: { error: 'Valor para depósito PIX deve ser entre R$ 50,00 e R$ 500.000,00.' } };
  }

  try {
    const userRow = await fetchUserRow(userId, env);
    if (!userRow) return { status: 404, body: { error: 'Usuário não encontrado.' } };

    const kycData = userRow.kyc_data || {};
    const serverTron = String(kycData.tron_deposit_address || '').trim();
    const isValidTron = /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(serverTron);
    const tronAddress = isValidTron
      ? serverTron
      : isSandboxEnv(env)
        ? SANDBOX_FALLBACK_TRON_ADDRESS
        : '';
    if (!tronAddress) {
      return { status: 400, body: { error: 'Carteira TRON de depósito não configurada.' } };
    }

    const payerDocument = String(body?.payerDocument || '').replace(/\D/g, '');
    if (payerDocument && payerDocument.length !== 11 && payerDocument.length !== 14) {
      return { status: 400, body: { error: 'CPF/CNPJ do pagador inválido (informe 11 ou 14 dígitos).' } };
    }
    const payerName = String(body?.payerName || '').trim().slice(0, 100);

    const customerId = await resolveApprovedCustomerId(env);
    const payload: Record<string, any> = {
      direction: 'BRL_TO_USDT',
      amount: Number(amountBrl.toFixed(2)),
      externalId: `kp-pix-in-${Date.now()}`,
      customerId,
      ...(payerDocument ? { payerDocument } : {}),
      ...(payerName ? { payerName } : {}),
      destination: {
        crypto: {
          network: 'TRON',
          address: tronAddress,
        },
      },
    };

    const r = await bepayFetch(
      '/v7/cripto/swap/orders',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      env
    );

    if (!r.ok) {
      return {
        status: r.status,
        body: { error: r.data?.error || r.data?.message || 'Erro ao gerar ordem PIX.', details: r.data },
      };
    }

    const order = normalizeOrder(r.data, {
      ...(payerDocument ? { requestedPayerDocument: payerDocument } : {}),
      ...(payerName ? { requestedPayerName: payerName } : {}),
    });
    await saveOrderToKycData(userId, order, env, userRow);
    return { status: 200, body: { order, isSandbox: isSandboxEnv(env) } };
  } catch (err: any) {
    console.error('[PIX] deposit error:', err?.message);
    return { status: 502, body: { error: 'Falha ao criar depósito PIX.' } };
  }
}

export async function handleBePayCreateWithdraw(
  userId: string,
  body: any,
  env: BePayEnv
) {
  const cfgErr = ensureConfigured(env);
  if (cfgErr) return { status: 500, body: { error: cfgErr } };
  if (isProdBlocked(env)) {
    return { status: 403, body: { error: 'PIX em produção ainda não está habilitado.' } };
  }

  const amountUsdt = Number(body?.amountUsdt ?? body?.amount);
  if (!Number.isFinite(amountUsdt) || amountUsdt < 10 || amountUsdt > 100_000) {
    return { status: 400, body: { error: 'Valor para saque PIX deve ser entre 10 e 100.000 USDT.' } };
  }

  const keyType = String(body?.keyType || '').toUpperCase();
  if (!['CPF', 'CNPJ', 'EMAIL', 'PHONE', 'EVP'].includes(keyType)) {
    return { status: 400, body: { error: 'Tipo de chave PIX inválido.' } };
  }

  let pixKey = String(body?.key || '').trim().slice(0, 140);
  if (keyType === 'CPF' || keyType === 'CNPJ') {
    pixKey = pixKey.replace(/\D/g, '');
  }
  if (!pixKey) {
    return { status: 400, body: { error: 'Informe a chave PIX de destino.' } };
  }

  const beneficiaryName = String(body?.beneficiaryName || '').trim().slice(0, 100);
  if (!beneficiaryName) {
    return { status: 400, body: { error: 'Informe o nome do beneficiário.' } };
  }

  const beneficiaryDocument = String(body?.beneficiaryDocument || '').replace(/\D/g, '');
  if (beneficiaryDocument.length !== 11 && beneficiaryDocument.length !== 14) {
    return { status: 400, body: { error: 'CPF/CNPJ do beneficiário deve ter 11 ou 14 dígitos.' } };
  }

  try {
    const userRow = await fetchUserRow(userId, env);
    if (!userRow) return { status: 404, body: { error: 'Usuário não encontrado.' } };

    const customerId = await resolveApprovedCustomerId(env);
    const payload = {
      direction: 'USDT_TO_BRL',
      amount: Number(amountUsdt.toFixed(2)),
      externalId: `kp-pix-out-${Date.now()}`,
      customerId,
      depositNetwork: 'TRON',
      destination: {
        pix: {
          keyType,
          key: pixKey,
          beneficiaryName,
          beneficiaryDocument,
        },
      },
    };

    const r = await bepayFetch(
      '/v7/cripto/swap/orders',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      env
    );

    if (!r.ok) {
      return {
        status: r.status,
        body: { error: r.data?.error || r.data?.message || 'Erro ao criar saque PIX.', details: r.data },
      };
    }

    const order = normalizeOrder(r.data);
    await saveOrderToKycData(userId, order, env, userRow);
    return { status: 200, body: { order, isSandbox: isSandboxEnv(env) } };
  } catch (err: any) {
    console.error('[PIX] withdraw error:', err?.message);
    return { status: 502, body: { error: 'Falha ao criar saque PIX.' } };
  }
}

export async function handleBePaySimulateDeposit(
  userId: string,
  body: any,
  env: BePayEnv
) {
  const cfgErr = ensureConfigured(env);
  if (cfgErr) return { status: 500, body: { error: cfgErr } };
  if (!isSandboxEnv(env)) {
    return { status: 403, body: { error: 'Simulação disponível apenas no ambiente sandbox.' } };
  }

  const orderId = String(body?.orderId || '').trim();
  if (!orderId || !ORDER_ID_RE.test(orderId)) {
    return { status: 400, body: { error: 'orderId inválido.' } };
  }

  try {
    const userRow = await fetchUserRow(userId, env);
    if (!userRow) return { status: 404, body: { error: 'Usuário não encontrado.' } };
    const storedOrders: StoredBePayOrder[] = Array.isArray(userRow?.kyc_data?.bepay_pix_orders)
      ? userRow.kyc_data.bepay_pix_orders
      : [];
    const stored = storedOrders.find((o) => o?.orderId === orderId);
    if (!stored) {
      return { status: 404, body: { error: 'Ordem não encontrada para esta conta.' } };
    }

    const liveRes = await bepayFetch(`/v7/cripto/swap/orders/${encodeURIComponent(orderId)}`, { method: 'GET' }, env);
    if (!liveRes.ok) {
      return { status: liveRes.status, body: { error: liveRes.data?.error || 'Ordem PIX não encontrada.' } };
    }
    const liveOrder = normalizeOrder(liveRes.data, stored);
    const isBuy = liveOrder.direction === 'BRL_TO_USDT';

    const cleanDoc = String(body?.payerDocument || '').replace(/\D/g, '');
    const simBody = isBuy
      ? {
          payerName: String(body?.payerName || stored?.requestedPayerName || 'LUCAS SIMOES SANDBOX').trim(),
          payerDocument: cleanDoc || stored?.requestedPayerDocument || '52998224725',
        }
      : {
          amount: Number(body?.amount || liveOrder.sourceAmount),
        };

    const simRes = await bepayFetch(
      `/v7/cripto/sandbox/swap/orders/${encodeURIComponent(orderId)}/deposit`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(simBody),
      },
      env
    );

    if (!simRes.ok) {
      return {
        status: simRes.status,
        body: { error: simRes.data?.error || simRes.data?.message || 'Erro ao simular pagamento PIX.', details: simRes.data },
      };
    }

    const updatedRes = await bepayFetch(`/v7/cripto/swap/orders/${encodeURIComponent(orderId)}`, { method: 'GET' }, env);
    const updatedOrder = normalizeOrder(updatedRes.ok ? updatedRes.data : liveOrder, stored);
    if (userRow) {
      await saveOrderToKycData(userId, updatedOrder, env, userRow);
    }

    return { status: 200, body: { simulated: true, order: updatedOrder, isSandbox: true } };
  } catch (err: any) {
    console.error('[PIX] simulate error:', err?.message);
    return { status: 502, body: { error: 'Falha ao simular liquidação PIX.' } };
  }
}

export async function handleBePayGetStatus(
  userId: string,
  orderId: string | undefined,
  env: BePayEnv
) {
  const cfgErr = ensureConfigured(env);
  if (cfgErr) return { status: 500, body: { error: cfgErr } };

  try {
    const userRow = await fetchUserRow(userId, env);
    if (!userRow) return { status: 404, body: { error: 'Usuário não encontrado.' } };

    const kycData = userRow.kyc_data || {};
    const storedOrders: StoredBePayOrder[] = Array.isArray(kycData.bepay_pix_orders)
      ? kycData.bepay_pix_orders
      : [];

    if (orderId) {
      if (!ORDER_ID_RE.test(orderId)) {
        return { status: 400, body: { error: 'orderId inválido.' } };
      }
      const prev = storedOrders.find((o) => o?.orderId === orderId);
      if (!prev) {
        return { status: 404, body: { error: 'Ordem não encontrada para esta conta.' } };
      }
      const r = await bepayFetch(`/v7/cripto/swap/orders/${encodeURIComponent(orderId)}`, { method: 'GET' }, env);
      if (!r.ok) {
        return { status: r.status, body: { error: r.data?.error || r.data?.message || 'Ordem não encontrada.' } };
      }
      const order = normalizeOrder(r.data, prev);
      await saveOrderToKycData(userId, order, env, userRow);
      return { status: 200, body: { order, isSandbox: isSandboxEnv(env) } };
    }

    // Refresh up to 5 non-terminal orders in parallel
    const toRefresh = storedOrders
      .filter((o) => o?.orderId && !TERMINAL_STATUSES.has(String(o.status || '').toLowerCase()))
      .slice(0, 5);

    if (toRefresh.length === 0) {
      return { status: 200, body: { orders: storedOrders, isSandbox: isSandboxEnv(env) } };
    }

    const refreshed = await Promise.all(
      toRefresh.map(async (prev) => {
        try {
          const r = await bepayFetch(`/v7/cripto/swap/orders/${encodeURIComponent(prev.orderId)}`, { method: 'GET' }, env);
          return r.ok ? normalizeOrder(r.data, prev) : prev;
        } catch {
          return prev;
        }
      })
    );

    const refreshedMap = new Map(refreshed.map((o) => [o.orderId, o]));
    const mergedOrders = storedOrders.map((o) => refreshedMap.get(o.orderId) || o);
    await patchUserKycData(userId, { ...kycData, bepay_pix_orders: mergedOrders }, env);

    return { status: 200, body: { orders: mergedOrders, isSandbox: isSandboxEnv(env) } };
  } catch (err: any) {
    console.error('[PIX] status error:', err?.message);
    return { status: 502, body: { error: 'Falha ao consultar ordens PIX.' } };
  }
}

export async function handleBePayCancelOrder(
  userId: string,
  orderId: string,
  env: BePayEnv
) {
  const cfgErr = ensureConfigured(env);
  if (cfgErr) return { status: 500, body: { error: cfgErr } };
  if (!orderId || !ORDER_ID_RE.test(orderId)) {
    return { status: 400, body: { error: 'orderId inválido.' } };
  }

  try {
    const userRow = await fetchUserRow(userId, env);
    if (!userRow) return { status: 404, body: { error: 'Usuário não encontrado.' } };
    const storedOrders: StoredBePayOrder[] = Array.isArray(userRow?.kyc_data?.bepay_pix_orders)
      ? userRow.kyc_data.bepay_pix_orders
      : [];
    const prev = storedOrders.find((o) => o?.orderId === orderId);
    if (!prev) {
      return { status: 404, body: { error: 'Ordem não encontrada para esta conta.' } };
    }

    const r = await bepayFetch(
      `/v7/cripto/swap/orders/${encodeURIComponent(orderId)}/cancel`,
      { method: 'POST' },
      env
    );

    if (!r.ok) {
      return {
        status: r.status,
        body: { error: r.data?.error || r.data?.message || 'Não foi possível cancelar a ordem.', details: r.data },
      };
    }

    const refreshed = await bepayFetch(`/v7/cripto/swap/orders/${encodeURIComponent(orderId)}`, { method: 'GET' }, env);
    const order = normalizeOrder(refreshed.ok ? refreshed.data : r.data, prev);
    if (userRow) {
      await saveOrderToKycData(userId, order, env, userRow);
    }
    return { status: 200, body: { order, isSandbox: isSandboxEnv(env) } };
  } catch (err: any) {
    return { status: 502, body: { error: err?.message || 'Falha ao cancelar ordem PIX.' } };
  }
}
