import { deriveTronDepositAddress } from './tron-service.js';

export interface LedgerLeg {
  accountId: string; // 'treasury', 'processor', or 'user_<id>'
  book: 'due' | 'card_pending' | 'card_posted' | 'fees' | 'treasury_cash' | 'processor_auth' | 'processor_cash';
  amount: number; // Decimal (ex: 15.50)
}

export interface JournalEntry {
  id: string;
  timestamp: string;
  description: string;
  externalTxId?: string; // Idempotency key for webhook transactions
  entries: LedgerLeg[];
}

export interface LedgerDatabase {
  journalEntries: JournalEntry[];
  cardToUser: { [cardId: string]: string }; // cardId -> userId
  activeHolds: {
    [txId: string]: {
      userId: string;
      amount: number;
      merchantName: string;
    };
  };
}

const getSupabaseUrl = () => process.env.SUPABASE_URL || 'https://elibcknfuogqbiljpofx.supabase.co';
const getSupabaseKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';

export const isSupabaseConfigured = (): boolean => {
  return !!getSupabaseUrl() && !!getSupabaseKey();
};

function getSupabaseHeaders() {
  const key = getSupabaseKey();
  return {
    'Content-Type': 'application/json',
    'apikey': key,
    'Authorization': `Bearer ${key}`,
    'Prefer': 'return=representation'
  };
}

export async function hasTransactionProcessed(txId: string): Promise<boolean> {
  if (!txId) return false;
  if (!isSupabaseConfigured()) throw new Error('Supabase database not configured.');

  const res = await fetch(`${getSupabaseUrl()}/rest/v1/journal_entries?external_tx_id=eq.${txId}&select=id`, {
    headers: getSupabaseHeaders()
  });
  if (res.ok) {
    const data = await res.json();
    return Array.isArray(data) && data.length > 0;
  }
  return false;
}

export async function mapCardToUser(cardId: string, userId: string): Promise<void> {
  if (!isSupabaseConfigured()) throw new Error('Supabase database not configured.');

  // 1. Garantir que o usuário exista na tabela users do Supabase SEM sobrescrever o e-mail real por @korepay.com
  const existingRes = await fetch(
    `${getSupabaseUrl()}/rest/v1/users?id=eq.${encodeURIComponent(userId)}&select=id,email,kyc_data`,
    { headers: getSupabaseHeaders() }
  );
  const existingRows = existingRes.ok ? await existingRes.json() : [];

  if (Array.isArray(existingRows) && existingRows.length > 0) {
    const row = existingRows[0];
    const realEmail = row.kyc_data?.real_email || row.kyc_data?.email;
    const patchPayload: Record<string, any> = { kyc_status: 'APPROVED' };
    if (
      realEmail &&
      typeof realEmail === 'string' &&
      realEmail.includes('@') &&
      !realEmail.endsWith('@korepay.com') &&
      (!row.email || row.email.endsWith('@korepay.com') || row.email.startsWith('didprivy') || row.email.startsWith('did:privy:'))
    ) {
      patchPayload.email = realEmail.trim().toLowerCase();
    }
    await fetch(`${getSupabaseUrl()}/rest/v1/users?id=eq.${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      headers: getSupabaseHeaders(),
      body: JSON.stringify(patchPayload)
    });
  } else {
    await fetch(`${getSupabaseUrl()}/rest/v1/users`, {
      method: 'POST',
      headers: {
        ...getSupabaseHeaders(),
        'Prefer': 'resolution=ignore-duplicates'
      },
      body: JSON.stringify({
        id: userId,
        email: userId.includes('@') ? userId : `${userId}@korepay.com`,
        kyc_status: 'APPROVED'
      })
    });
  }

  // 2. Mapear o cartão
  const cardRes = await fetch(`${getSupabaseUrl()}/rest/v1/cards`, {
    method: 'POST',
    headers: {
      ...getSupabaseHeaders(),
      'Prefer': 'resolution=merge-duplicates'
    },
    body: JSON.stringify({
      id: cardId,
      user_id: userId,
      status: 'ACTIVE'
    })
  });

  if (cardRes.ok) {
    console.log(`[Supabase Ledger] Cartão ${cardId} associado ao usuário ${userId}`);
  } else {
    throw new Error(`Failed to map card to user: ${await cardRes.text()}`);
  }
}

// Cache dinâmico em memória com limite máximo (LRU) para escalabilidade com milhões de usuários (Zero hardcoding)
const MAX_CACHE_ENTRIES = 10000;
export const RESOLVED_USER_CACHE = new Map<string, string>();
export const USER_RAIN_ID_CACHE = new Map<string, string>();

export function setCachedUser(key: string, userId: string) {
  if (RESOLVED_USER_CACHE.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = RESOLVED_USER_CACHE.keys().next().value;
    if (oldestKey) RESOLVED_USER_CACHE.delete(oldestKey);
  }
  RESOLVED_USER_CACHE.set(key, userId);
}

export async function getUserIdByCard(cardId: string): Promise<string | null> {
  if (!cardId) return null;
  if (RESOLVED_USER_CACHE.has(cardId)) return RESOLVED_USER_CACHE.get(cardId)!;
  if (!isSupabaseConfigured()) throw new Error('Supabase database not configured.');

  // Consulta direta via Chave Primária no Postgres (B-Tree Index: < 1ms mesmo com milhões de linhas)
  const res = await fetch(`${getSupabaseUrl()}/rest/v1/cards?id=eq.${encodeURIComponent(cardId)}&select=user_id,status,users(id,rain_user_id)`, {
    headers: getSupabaseHeaders()
  });
  if (res.ok) {
    const data = await res.json();
    if (Array.isArray(data) && data.length > 0) {
      const cardRecord = data[0];
      const directUserId = cardRecord.user_id;
      const resolved = cardRecord.users?.id || directUserId;
      if (resolved) {
        setCachedUser(cardId, resolved);
        if (cardRecord.users?.rain_user_id) {
          setCachedUser(cardRecord.users.rain_user_id, resolved);
          USER_RAIN_ID_CACHE.set(resolved, cardRecord.users.rain_user_id);
        }
      }
      return resolved || directUserId;
    }
  }
  return null;
}

export async function syncRainUserAccounts(rainUserId: string, internalUserId: string): Promise<void> {
  if (!isSupabaseConfigured() || !rainUserId || !internalUserId || rainUserId === internalUserId) return;
  try {
    await fetch(`${getSupabaseUrl()}/rest/v1/ledger_legs?account_id=eq.user_${encodeURIComponent(rainUserId)}`, {
      method: 'PATCH',
      headers: getSupabaseHeaders(),
      body: JSON.stringify({ account_id: `user_${internalUserId}` })
    });
    await fetch(`${getSupabaseUrl()}/rest/v1/cards?user_id=eq.${encodeURIComponent(rainUserId)}`, {
      method: 'PATCH',
      headers: getSupabaseHeaders(),
      body: JSON.stringify({ user_id: internalUserId })
    });
    console.log(`[syncRainUserAccounts] Sincronizado user_${rainUserId} -> user_${internalUserId}`);
  } catch (e: any) {
    console.warn('[syncRainUserAccounts] Erro na sincronização:', e.message);
  }
}

export async function resolveInternalUserId(rawId: string, cardId?: string): Promise<string> {
  if (!rawId && !cardId) return rawId;

  // 0. Cache em memória ultra-rápido (0ms) para autorizações de cartão em tempo real
  if (rawId && RESOLVED_USER_CACHE.has(rawId)) return RESOLVED_USER_CACHE.get(rawId)!;

  const isUuid = !!(rawId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawId));
  const shouldCheckCard = !rawId || rawId === 'usr_sandbox_default' || isUuid;

  if (cardId && shouldCheckCard && RESOLVED_USER_CACHE.has(cardId)) {
    return RESOLVED_USER_CACHE.get(cardId)!;
  }

  if (!isSupabaseConfigured()) return rawId;

  // 1. Já é um Privy DID
  if (rawId && rawId.startsWith('did:privy:')) {
    RESOLVED_USER_CACHE.set(rawId, rawId);
    return rawId;
  }

  // 2. Busca pelo rain_user_id cadastrado na tabela users
  if (rawId) {
    try {
      const res = await fetch(`${getSupabaseUrl()}/rest/v1/users?rain_user_id=eq.${encodeURIComponent(rawId)}&select=id`, {
        headers: getSupabaseHeaders()
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0 && data[0].id) {
          const internalId = data[0].id;
          RESOLVED_USER_CACHE.set(rawId, internalId);
          USER_RAIN_ID_CACHE.set(internalId, rawId);
          console.log(`[resolveInternalUserId] Mapeado rain_user_id ${rawId} -> ${internalId}`);
          return internalId;
        }
      }
    } catch (e: any) {
      console.warn('[resolveInternalUserId] Erro buscando por rain_user_id:', e.message);
    }
  }

  // 3. Se tiver cardId, busca o dono do cartão (apenas se rawId não foi informado, for sandbox ou for UUID Rain não mapeado)
  if (cardId && shouldCheckCard) {
    try {
      const res = await fetch(`${getSupabaseUrl()}/rest/v1/cards?id=eq.${encodeURIComponent(cardId)}&select=user_id`, {
        headers: getSupabaseHeaders()
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0 && data[0].user_id) {
          const cardUserId = data[0].user_id;
          if (cardUserId.startsWith('did:privy:')) {
            RESOLVED_USER_CACHE.set(cardId, cardUserId);
            if (rawId) RESOLVED_USER_CACHE.set(rawId, cardUserId);
            return cardUserId;
          }
          const userRes = await fetch(`${getSupabaseUrl()}/rest/v1/users?rain_user_id=eq.${encodeURIComponent(cardUserId)}&select=id`, {
            headers: getSupabaseHeaders()
          });
          if (userRes.ok) {
            const uData = await userRes.json();
            if (Array.isArray(uData) && uData.length > 0 && uData[0].id) {
              const internalId = uData[0].id;
              RESOLVED_USER_CACHE.set(cardId, internalId);
              if (rawId) RESOLVED_USER_CACHE.set(rawId, internalId);
              return internalId;
            }
          }
          RESOLVED_USER_CACHE.set(cardId, cardUserId);
          if (rawId) RESOLVED_USER_CACHE.set(rawId, cardUserId);
          return cardUserId;
        }
      }
    } catch (e: any) {
      console.warn('[resolveInternalUserId] Erro buscando por cardId:', e.message);
    }
  }

  // 4. Busca por e-mail real
  if (rawId && rawId.includes('@') && !rawId.endsWith('@korepay.com') && !rawId.endsWith('@shiftpay.com')) {
    try {
      const res = await fetch(`${getSupabaseUrl()}/rest/v1/users?email=eq.${encodeURIComponent(rawId)}&select=id,rain_user_id`, {
        headers: getSupabaseHeaders()
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0 && data[0].id) {
          const internalId = data[0].id;
          if (data[0].rain_user_id) {
            syncRainUserAccounts(data[0].rain_user_id, internalId).catch(() => {});
          }
          return internalId;
        }
      }
    } catch (e: any) {
      console.warn('[resolveInternalUserId] Erro buscando por email:', e.message);
    }
  }

  return rawId;
}

export async function registerHold(txId: string, userId: string, amount: number, merchantName: string): Promise<void> {
  if (!isSupabaseConfigured()) throw new Error('Supabase database not configured.');

  const res = await fetch(`${getSupabaseUrl()}/rest/v1/active_holds`, {
    method: 'POST',
    headers: {
      ...getSupabaseHeaders(),
      'Prefer': 'resolution=merge-duplicates'
    },
    body: JSON.stringify({
      tx_id: txId,
      user_id: userId,
      amount,
      merchant_name: merchantName
    })
  });
  if (res.ok) {
    console.log(`[Supabase Ledger] Hold de ${amount} registrado para ${userId}`);
  } else {
    throw new Error(`Failed to register hold: ${await res.text()}`);
  }
}

export async function releaseHold(txId: string): Promise<{ userId: string; amount: number; merchantName: string } | null> {
  if (!isSupabaseConfigured()) throw new Error('Supabase database not configured.');

  // 1. Busca os detalhes do hold antes de deletar
  const getRes = await fetch(`${getSupabaseUrl()}/rest/v1/active_holds?tx_id=eq.${txId}`, {
    headers: getSupabaseHeaders()
  });
  if (getRes.ok) {
    const data = await getRes.json();
    if (Array.isArray(data) && data.length > 0) {
      const hold = data[0];
      // 2. Deleta o hold
      await fetch(`${getSupabaseUrl()}/rest/v1/active_holds?tx_id=eq.${txId}`, {
        method: 'DELETE',
        headers: getSupabaseHeaders()
      });
      return {
        userId: hold.user_id,
        amount: parseFloat(hold.amount),
        merchantName: hold.merchant_name
      };
    }
  }
  return null;
}

export async function getUserBalance(rawUserId: string, skipResolve = false): Promise<{
  due: number;
  card_pending: number;
  card_posted: number;
  fees: number;
  available: number;
}> {
  if (!isSupabaseConfigured()) throw new Error('Supabase database not configured.');

  const userId = skipResolve ? rawUserId : await resolveInternalUserId(rawUserId);

  const rainId = USER_RAIN_ID_CACHE.get(userId);
  const filter = rainId 
    ? `account_id=in.(user_${userId},user_${rainId})`
    : `account_id=eq.user_${userId}`;

  const res = await fetch(`${getSupabaseUrl()}/rest/v1/ledger_legs?${filter}&select=book,amount`, {
    headers: getSupabaseHeaders()
  });
  if (res.ok) {
    const legs = await res.json();
    let due = 0;
    let card_pending = 0;
    let card_posted = 0;
    let fees = 0;

    for (const leg of legs) {
      const amount = parseFloat(leg.amount);
      if (leg.book === 'due') due += amount;
      else if (leg.book === 'card_pending') card_pending += amount;
      else if (leg.book === 'card_posted') card_posted += amount;
      else if (leg.book === 'fees') fees += amount;
    }

    const available = -(due + card_pending + card_posted + fees);
    return {
      due: Number(Math.abs(due).toFixed(2)),
      card_pending: Number(Math.abs(card_pending).toFixed(2)),
      card_posted: Number(Math.abs(card_posted).toFixed(2)),
      fees: Number(Math.abs(fees).toFixed(2)),
      available: Number(available.toFixed(2))
    };
  }
  return { due: 0, card_pending: 0, card_posted: 0, fees: 0, available: 0 };
}

export async function createJournalEntry(
  description: string,
  entries: LedgerLeg[],
  externalTxId?: string
): Promise<JournalEntry> {
  const sum = entries.reduce((acc, leg) => acc + leg.amount, 0);
  if (Math.abs(sum) > 0.0001) {
    throw new Error(`Erro Contábil: Os lançamentos devem somar zero. Soma atual: ${sum}`);
  }

  const jeId = `je_${Math.random().toString(36).substr(2, 9)}`;

  if (!isSupabaseConfigured()) throw new Error('Supabase database not configured.');

  const res = await fetch(`${getSupabaseUrl()}/rest/v1/rpc/create_journal_entry`, {
    method: 'POST',
    headers: getSupabaseHeaders(),
    body: JSON.stringify({
      p_id: jeId,
      p_description: description,
      p_external_tx_id: externalTxId || null,
      p_legs: entries.map(leg => ({
        account_id: leg.accountId,
        book: leg.book,
        amount: leg.amount
      }))
    })
  });

  if (res.ok) {
    console.log(`[Supabase Ledger] Lançamento ${jeId} gravado com sucesso no Supabase.`);
    return {
      id: jeId,
      timestamp: new Date().toISOString(),
      description,
      externalTxId,
      entries
    };
  } else {
    const errorData = await res.json();
    throw new Error(errorData.message || errorData.details || 'Falha ao executar transação contábil RPC no Supabase.');
  }
}

export async function depositUserFunds(userId: string, amount: number, externalTxId?: string): Promise<JournalEntry> {
  if (amount <= 0) throw new Error('O valor do depósito deve ser maior que zero.');

  return createJournalEntry(`Depósito USDT recebido - Usuário ${userId}`, [
    { accountId: `user_${userId}`, book: 'due', amount: -amount },
    { accountId: 'treasury', book: 'treasury_cash', amount: amount }
  ], externalTxId);
}

export async function transferInternalP2P(
  fromUserId: string,
  toUserId: string,
  amount: number,
  fee: number,
  description: string,
  externalTxId: string
): Promise<JournalEntry> {
  const legs: LedgerLeg[] = [
    { accountId: `user_${fromUserId}`, book: 'due', amount: Number((amount + fee).toFixed(2)) },
    { accountId: `user_${toUserId}`, book: 'due', amount: Number((-amount).toFixed(2)) }
  ];
  if (fee > 0) {
    legs.push({ accountId: 'platform', book: 'fees', amount: Number((-fee).toFixed(2)) });
  }
  return createJournalEntry(description, legs, externalTxId);
}

export async function withdrawUserFunds(
  userId: string,
  amount: number,
  fee: number,
  externalTxId?: string,
  recipientAddress?: string,
  network?: 'solana' | 'tron'
): Promise<JournalEntry> {
  if (amount <= 0) throw new Error('O valor do saque deve ser maior que zero.');
  if (fee < 0) throw new Error('A taxa do saque não pode ser negativa.');

  const netLabel = network ? (network === 'tron' ? 'TRON' : 'Solana') : '';
  const destPart = recipientAddress
    ? ` · Destino: ${recipientAddress}${netLabel ? ` (${netLabel})` : ''}`
    : '';

  return createJournalEntry(`Saque USDT - Usuário ${userId}${destPart}`, [
    { accountId: `user_${userId}`, book: 'due', amount: amount },
    { accountId: `user_${userId}`, book: 'fees', amount: fee },
    { accountId: 'treasury', book: 'treasury_cash', amount: -amount },
    { accountId: 'treasury', book: 'fees', amount: -fee }
  ], externalTxId);
}

export async function chargeUserFee(userId: string, amount: number, feeName: string): Promise<JournalEntry> {
  if (amount <= 0) throw new Error('O valor da tarifa deve ser maior que zero.');

  return createJournalEntry(`Tarifa cobrada: ${feeName} - Usuário ${userId}`, [
    { accountId: `user_${userId}`, book: 'fees', amount: amount },
    { accountId: 'treasury', book: 'fees', amount: -amount }
  ]);
}

export async function getLedgerAudit(strict = false): Promise<LedgerDatabase> {
  if (!isSupabaseConfigured()) throw new Error('Supabase database not configured.');

  const allEntries: any[] = [];
  const pageSize = 1000;
  for (let page = 0; page < 25; page++) {
    const offset = page * pageSize;
    const res = await fetch(
      `${getSupabaseUrl()}/rest/v1/journal_entries?select=*,entries:ledger_legs(*)&order=timestamp.desc&limit=${pageSize}&offset=${offset}`,
      { headers: getSupabaseHeaders() }
    );
    if (!res.ok) { if (strict) throw new Error("Livro-razão indisponível; operação bloqueada."); break; }
    const batch: any[] = await res.json();
    if (!Array.isArray(batch)) { if (strict) throw new Error("Livro-razão inválido."); break; }
    if (batch.length === 0) break;
    allEntries.push(...batch);
    if (strict && page === 24 && batch.length === pageSize) throw new Error("Livro-razão excede paginação; operação bloqueada.");
    if (batch.length < pageSize) break;
  }

  return {
    journalEntries: allEntries.map((je: any) => ({
      id: je.id,
      timestamp: je.timestamp,
      description: je.description,
      externalTxId: je.external_tx_id,
      entries: (je.entries || []).map((leg: any) => ({
        accountId: leg.account_id,
        book: leg.book,
        amount: parseFloat(leg.amount)
      }))
    })),
    cardToUser: {},
    activeHolds: {}
  };
}

export async function upsertUser(userId: string, email: string, kycStatus: string = 'PENDING', solanaAddress?: string): Promise<void> {
  if (!isSupabaseConfigured()) throw new Error('Supabase database not configured.');

  // First check if user already exists to avoid overwriting APPROVED status
  const checkRes = await fetch(
    `${getSupabaseUrl()}/rest/v1/users?email=eq.${encodeURIComponent(email)}&select=id,kyc_status,kyc_data`,
    { headers: getSupabaseHeaders() }
  );
  if (checkRes.ok) {
    const existing = await checkRes.json();
    if (existing.length > 0) {
      const user = existing[0];
      if (user.id !== userId) {
        console.log(`[Supabase] Deletando perfil antigo baseado em email (${user.id}) para reinserir com Privy DID (${userId})`);
        await fetch(`${getSupabaseUrl()}/rest/v1/users?id=eq.${encodeURIComponent(user.id)}`, {
          method: 'DELETE',
          headers: getSupabaseHeaders()
        });
      } else {
        const currentKycData = user.kyc_data || {};
        if (solanaAddress && currentKycData.solana_deposit_address !== solanaAddress) {
          currentKycData.solana_deposit_address = solanaAddress;
          await fetch(`${getSupabaseUrl()}/rest/v1/users?email=eq.${encodeURIComponent(email)}`, {
            method: 'PATCH',
            headers: getSupabaseHeaders(),
            body: JSON.stringify({ kyc_data: currentKycData })
          });
        }
        return;
      }
    }
  }

  // Insert new user
  const kycData = solanaAddress ? { solana_deposit_address: solanaAddress } : {};
  await fetch(`${getSupabaseUrl()}/rest/v1/users`, {
    method: 'POST',
    headers: {
      ...getSupabaseHeaders(),
      'Prefer': 'resolution=merge-duplicates',
    },
    body: JSON.stringify({
      id: userId,
      email,
      kyc_status: kycStatus,
      kyc_data: kycData
    }),
  });
}

export async function updateUserKycStatus(identifier: string, kycStatus: string): Promise<void> {
  if (!isSupabaseConfigured()) throw new Error('Supabase database not configured.');

  await fetch(
    `${getSupabaseUrl()}/rest/v1/users?or=(id.eq.${encodeURIComponent(identifier)},email.eq.${encodeURIComponent(identifier)})`,
    {
      method: 'PATCH',
      headers: getSupabaseHeaders(),
      body: JSON.stringify({ kyc_status: kycStatus }),
    }
  );
}

export async function getUserKycStatus(email: string): Promise<string> {
  if (!isSupabaseConfigured()) throw new Error('Supabase database not configured.');

  const res = await fetch(
    `${getSupabaseUrl()}/rest/v1/users?email=eq.${encodeURIComponent(email)}&select=kyc_status`,
    { headers: getSupabaseHeaders() }
  );
  if (res.ok) {
    const data = await res.json();
    if (data.length > 0) return data[0].kyc_status || 'PENDING';
  }
  return 'PENDING';
}

export async function getAllUsers(): Promise<any[]> {
  if (!isSupabaseConfigured()) throw new Error('Supabase database not configured.');

  const pageSize = 1000;
  const users: any[] = [];
  for (let page = 0; page < 20; page++) {
    const res = await fetch(`${getSupabaseUrl()}/rest/v1/users?select=*&limit=${pageSize}&offset=${page * pageSize}`, {
      headers: getSupabaseHeaders()
    });
    if (!res.ok) break;
    const batch: any[] = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    users.push(...batch);
    if (batch.length < pageSize) break;
  }

  // Bulk-load ledger_legs in paginated pages instead of N+1 getUserBalance() calls
  const accTotals = new Map<string, { due: number; card_pending: number; card_posted: number; fees: number }>();
  for (let page = 0; page < 40; page++) {
    const legRes = await fetch(
      `${getSupabaseUrl()}/rest/v1/ledger_legs?select=account_id,book,amount&account_id=like.user_*&limit=${pageSize}&offset=${page * pageSize}`,
      { headers: getSupabaseHeaders() }
    );
    if (!legRes.ok) break;
    const legs: any[] = await legRes.json();
    if (!Array.isArray(legs) || legs.length === 0) break;
    for (const leg of legs) {
      const acc = String(leg.account_id || '');
      const amt = parseFloat(leg.amount) || 0;
      const cur = accTotals.get(acc) || { due: 0, card_pending: 0, card_posted: 0, fees: 0 };
      if (leg.book === 'due') cur.due += amt;
      else if (leg.book === 'card_pending') cur.card_pending += amt;
      else if (leg.book === 'card_posted') cur.card_posted += amt;
      else if (leg.book === 'fees') cur.fees += amt;
      accTotals.set(acc, cur);
    }
    if (legs.length < pageSize) break;
  }

  return users.map((u: any) => {
    if (u.id && u.rain_user_id) {
      USER_RAIN_ID_CACHE.set(u.id, u.rain_user_id);
    }
    const primary = accTotals.get(`user_${u.id}`) || { due: 0, card_pending: 0, card_posted: 0, fees: 0 };
    const rainAcc = (u.rain_user_id && u.rain_user_id !== u.id)
      ? (accTotals.get(`user_${u.rain_user_id}`) || { due: 0, card_pending: 0, card_posted: 0, fees: 0 })
      : { due: 0, card_pending: 0, card_posted: 0, fees: 0 };

    const due = primary.due + rainAcc.due;
    const card_pending = primary.card_pending + rainAcc.card_pending;
    const card_posted = primary.card_posted + rainAcc.card_posted;
    const fees = primary.fees + rainAcc.fees;
    const available = -(due + card_pending + card_posted + fees);

    const kData = u.kyc_data || {};
    const username = u.username || kData.username || '';
    const fullName = u.full_name || kData.fullName || kData.name || '';
    let tronAddress = kData.tron_deposit_address || '';
    if (!tronAddress && u.id) {
      try {
        tronAddress = deriveTronDepositAddress(u.id).address;
      } catch {
        tronAddress = '';
      }
    }
    return {
      id: u.id,
      email: u.email,
      username,
      fullName,
      kyc_status: u.kyc_status,
      rain_user_id: u.rain_user_id || '',
      tron_address: tronAddress,
      created_at: u.created_at,
      kyc_data: kData,
      balance: {
        due: Number(Math.abs(due).toFixed(2)),
        card_pending: Number(Math.abs(card_pending).toFixed(2)),
        card_posted: Number(Math.abs(card_posted).toFixed(2)),
        fees: Number(Math.abs(fees).toFixed(2)),
        available: Number(available.toFixed(2))
      }
    };
  });
}

function cleanMerchantLabel(raw: string): string {
  return (raw || '')
    .replace(/^❌\s*Recusada:\s*/i, '')
    .replace(/^Auth Hold:\s*/i, '')
    .replace(/^Revers[aã]o\s*(de\s*)?Auth Hold\s*[-:]\s*/i, '')
    .replace(/^Compra\s*(direta\s*)?consolidada\s*[-:]\s*/i, '')
    .replace(/^Reembolso\s*[-:]\s*/i, '')
    .replace(/\(\$[0-9.]+\)\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim() || 'Estabelecimento Visa';
}

function formatMerchantCategoryPt(rawCategory?: string): string | undefined {
  if (!rawCategory) return undefined;
  const c = String(rawCategory).trim();
  const map: Record<string, string> = {
    'Taxicabs and Limousines': 'Transporte & Mobilidade (Uber/Táxi)',
    'Eating Places and Restaurants': 'Restaurantes & Alimentação',
    'Fast Food Restaurants': 'Restaurantes & Fast Food',
    'Quick Payment Service-Fast Food Restaurants': 'Restaurantes & Fast Food',
    'Grocery Stores and Supermarkets': 'Supermercados & Mercearia',
    'Miscellaneous Food Stores-Convenience Stores and Specialty Markets': 'Conveniência & Mercados',
    'Service Stations': 'Posto de Combustível & Conveniência',
    'Automobile Parking Lots and Garages': 'Estacionamento & Pedágio',
    'Parking Lots and Garages': 'Estacionamento & Pedágio',
    'Drug Stores and Pharmacies': 'Farmácia & Saúde',
    'Package Stores--Beer, Wine, and Liquor': 'Bebidas & Adega',
    'Cleaning, Maintenance & Janitorial Services': 'Serviços & Condomínio',
    'Digital Goods Media Books Movies Music': 'Assinaturas & Serviços Digitais',
    'Computer Software Stores': 'Software & Tecnologia',
    'Department Stores': 'Loja de Departamentos & Compras'
  };
  return map[c] || c;
}

function formatAuthMethodPt(rawMethod?: string): string | undefined {
  if (!rawMethod) return undefined;
  const m = String(rawMethod).toLowerCase();
  if (m.includes('e-commerce') || m.includes('public network') || m.includes('online')) {
    return 'Compra Online / App (Cartão Virtual)';
  }
  if (m.includes('normal presentment') || m.includes('contactless') || m.includes('tap') || m.includes('wallet')) {
    return 'Presencial / Aproximação (Apple Pay / Contactless)';
  }
  if (m.includes('chip')) {
    return 'Presencial (Chip)';
  }
  return rawMethod;
}

export async function getUserTransactions(rawUserId: string): Promise<any[]> {
  if (!isSupabaseConfigured()) throw new Error('Supabase database not configured.');

  const userId = await resolveInternalUserId(rawUserId);

  let legFilter = `ledger_legs.account_id=eq.user_${userId}`;
  let rainId = '';
  try {
    const resUser = await fetch(`${getSupabaseUrl()}/rest/v1/users?id=eq.${encodeURIComponent(userId)}&select=rain_user_id`, {
      headers: getSupabaseHeaders()
    });
    if (resUser.ok) {
      const uData = await resUser.json();
      if (Array.isArray(uData) && uData.length > 0 && uData[0].rain_user_id) {
        rainId = String(uData[0].rain_user_id).trim();
        legFilter = `ledger_legs.account_id=in.(user_${userId},user_${rainId})`;
        syncRainUserAccounts(rainId, userId).catch(() => {});
      }
    }
  } catch {}

  const rainApiKey = (process.env.RAIN_API_KEY || '').trim();
  const rainBaseUrl = (process.env.RAIN_API_URL || 'https://api.raincards.xyz/v1').replace(/\/+$/, '');
  const isValidRainUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rainId);

  const rainHeaders = {
    'Api-Key': rainApiKey,
    'X-API-KEY': rainApiKey,
    'Authorization': `Bearer ${rainApiKey}`,
    'Accept': 'application/json'
  };

  const [res, rainTxs, rainCards] = await Promise.all([
    fetch(
      `${getSupabaseUrl()}/rest/v1/journal_entries?select=id,timestamp,description,external_tx_id,ledger_legs!inner(account_id,book,amount)&${legFilter}&order=timestamp.desc`,
      { headers: getSupabaseHeaders() }
    ),
    (isValidRainUuid && rainApiKey)
      ? fetch(`${rainBaseUrl}/issuing/transactions?userId=${encodeURIComponent(rainId)}&limit=60`, {
          headers: rainHeaders,
          signal: AbortSignal.timeout(2200)
        })
          .then(r => (r.ok ? r.json() : []))
          .then(d => (Array.isArray(d) ? d : (d?.rows || d?.data || d?.transactions || [])))
          .catch(() => [])
      : Promise.resolve([]),
    (isValidRainUuid && rainApiKey)
      ? fetch(`${rainBaseUrl}/issuing/cards?userId=${encodeURIComponent(rainId)}`, {
          headers: rainHeaders,
          signal: AbortSignal.timeout(2200)
        })
          .then(r => (r.ok ? r.json() : []))
          .then(d => (Array.isArray(d) ? d : (d?.rows || d?.data || d?.cards || [])))
          .catch(() => [])
      : Promise.resolve([])
  ]);

  // Indexa cartões da Rain por ID para exibir o final do cartão (ex: •••• 2837)
  const rainCardMap = new Map<string, { id: string; last4: string }>();
  let defaultCardLast4: string | undefined;
  let defaultCardId: string | undefined;
  for (const c of rainCards || []) {
    const cid = c?.id ? String(c.id) : '';
    const last4 = c?.last4 ? String(c.last4) : '';
    if (cid && last4) {
      rainCardMap.set(cid, { id: cid, last4 });
      if (!defaultCardLast4 || c?.status === 'active') {
        defaultCardLast4 = last4;
        defaultCardId = cid;
      }
    }
  }

  // Indexa transações da Rain por ID para enriquecer valor na moeda local (ex: BRL), cartão e estabelecimento
  const rainTxMap = new Map<string, any>();
  for (const rtx of rainTxs || []) {
    const spend = rtx?.spend || rtx;
    const id = rtx?.id || spend?.id;
    if (id) rainTxMap.set(String(id), { ...rtx, spend });
  }

  if (!res.ok) return [];
  const journalEntries: any[] = await res.json();

  // 1. Mapeia Reversões (rev_<authId>) e Liquidações (clear_<authId>) para conciliar com os Auth Holds originais
  const reversalsByAuthId = new Set<string>();
  const clearingsByAuthId = new Map<string, { je: any; settledCharge: number; baseUsd: number; feeUsd: number }>();

  for (const je of journalEntries) {
    const ext = String(je.external_tx_id || '').trim();
    const desc = String(je.description || '').trim();
    const legs: any[] = je.ledger_legs || [];

    if (ext.startsWith('rev_') || /^revers[aã]o/i.test(desc)) {
      const authId = ext.replace(/^rev_/, '');
      if (authId) reversalsByAuthId.add(authId);
    } else if (ext.startsWith('clear_') || /^compra\s+consolidada/i.test(desc)) {
      const authId = ext.replace(/^clear_/, '');
      let settledCharge = 0;
      let baseUsd = 0;
      let feeUsd = 0;
      for (const leg of legs) {
        const amt = parseFloat(leg.amount);
        if (leg.book === 'card_posted' && amt > 0) {
          settledCharge += amt;
          baseUsd += amt;
        } else if (leg.book === 'fees' && amt > 0) {
          settledCharge += amt;
          feeUsd += amt;
        }
      }
      if (authId) {
        clearingsByAuthId.set(authId, {
          je,
          settledCharge: Number(settledCharge.toFixed(2)),
          baseUsd: Number(baseUsd.toFixed(2)),
          feeUsd: Number(feeUsd.toFixed(2))
        });
      }
    }
  }

  const buildCardMeta = (authId: string, finalCharge: number, fallbackFee?: number) => {
    const rainInfo = authId ? rainTxMap.get(authId) : null;
    const spend = rainInfo?.spend || rainInfo;
    const localAmount = typeof spend?.localAmount === 'number' ? Number((spend.localAmount / 100).toFixed(2)) : undefined;
    const localCurrency = spend?.localCurrency ? String(spend.localCurrency).toUpperCase() : undefined;
    const rainUsdCents = typeof spend?.amount === 'number'
      ? Math.abs(spend.amount)
      : typeof spend?.authorizedAmount === 'number'
        ? Math.abs(spend.authorizedAmount)
        : undefined;
    const baseFromRain = typeof rainUsdCents === 'number' && rainUsdCents > 0
      ? Number((rainUsdCents / 100).toFixed(2))
      : undefined;

    const feeUsd = typeof fallbackFee === 'number' && fallbackFee > 0
      ? Number(fallbackFee.toFixed(2))
      : baseFromRain && finalCharge >= baseFromRain
        ? Number((finalCharge - baseFromRain).toFixed(2))
        : Number((finalCharge - finalCharge / 1.01).toFixed(2));
    const baseAmountUsd = baseFromRain || Number((finalCharge - feeUsd).toFixed(2));
    const exchangeRate = (localCurrency === 'BRL' && typeof localAmount === 'number' && localAmount > 0 && baseAmountUsd > 0)
      ? Number((localAmount / baseAmountUsd).toFixed(4))
      : undefined;

    const cardId = spend?.cardId || rainInfo?.cardId || defaultCardId;
    const cardLast4 = (cardId && rainCardMap.get(String(cardId))?.last4) || spend?.cardLast4 || defaultCardLast4;

    return {
      localAmount,
      localCurrency,
      baseAmountUsd,
      feeUsd,
      exchangeRate,
      merchantCity: spend?.merchantCity ? String(spend.merchantCity).trim() : undefined,
      merchantCountry: spend?.merchantCountry ? String(spend.merchantCountry).trim() : undefined,
      merchantCategory: formatMerchantCategoryPt(spend?.merchantCategory),
      authorizationMethod: formatAuthMethodPt(spend?.authorizationMethod),
      cardLast4,
      cardId: cardId ? String(cardId) : undefined,
      authorizedAt: spend?.authorizedAt || undefined,
      settledAt: spend?.postedAt || undefined
    };
  };

  const consumedIds = new Set<string>();
  const formattedTxs: any[] = [];

  for (const je of journalEntries) {
    if (consumedIds.has(je.id)) continue;

    const ext = String(je.external_tx_id || '').trim();
    const desc = String(je.description || '').trim();
    const legs: any[] = je.ledger_legs || [];
    const ts = new Date(je.timestamp).getTime();

    // Ignora lançamentos internos de reversão, tentativas recusadas ($0) e probes de diagnóstico
    // (No painel Admin continuam 100% visíveis no Livro-Razão; para o usuário final mostramos apenas Entrada, Saída e Hold/Despesa)
    if (
      ext.startsWith('rev_') ||
      ext.startsWith('declined_') ||
      /^revers[aã]o/i.test(desc) ||
      /recusad|declin/i.test(desc) ||
      /^(fast test|probe|auth hold:\s*speed test)$/i.test(desc)
    ) {
      consumedIds.add(je.id);
      continue;
    }

    // Soma padrão de impacto no saldo disponível do usuário
    let rawImpact = 0;
    let holdAmount = 0;
    let settledAmount = 0;
    let legFeeUsd = 0;
    let legDueUsd = 0;
    for (const leg of legs) {
      const amt = parseFloat(leg.amount);
      rawImpact -= amt;
      if (leg.book === 'card_pending' && amt > 0) holdAmount += amt;
      if (leg.book === 'card_posted' || leg.book === 'fees') settledAmount += amt;
      if (leg.book === 'fees' && amt > 0) legFeeUsd += amt;
      if (leg.book === 'due' && amt > 0) legDueUsd += amt;
    }
    rawImpact = Number(rawImpact.toFixed(2));
    holdAmount = Number(holdAmount.toFixed(2));
    settledAmount = Number(settledAmount.toFixed(2));
    legFeeUsd = Number(legFeeUsd.toFixed(2));
    legDueUsd = Number(legDueUsd.toFixed(2));

    // A) Se este lançamento for um `clear_<authId>` que já tem o Auth Hold original na lista,
    // pulamos a linha avulsa para não duplicar nem mostrar "-$0.00 USD"
    if (ext.startsWith('clear_')) {
      const authId = ext.replace(/^clear_/, '');
      const hasOriginalHold = journalEntries.some(other => String(other.external_tx_id || '').trim() === authId);
      if (hasOriginalHold) {
        consumedIds.add(je.id);
        continue;
      }
    }

    // B) Lançamento de Compra no Cartão (`Auth Hold: ...`)
    if (/^auth hold:/i.test(desc)) {
      const authId = ext;

      // Se este Auth Hold foi revertido (`rev_<authId>`), o efeito líquido foi $0.00 (ex: pre-auth ou retry da maquininha).
      // Omitimos do extrato do usuário final para manter a leitura limpa apenas com a compra que de fato passou.
      if (authId && reversalsByAuthId.has(authId)) {
        consumedIds.add(je.id);
        continue;
      }

      const merchant = cleanMerchantLabel(desc);

      // Caso B1: Compra já liquidada (`clear_<authId>`) -> Despesa consolidada
      if (authId && clearingsByAuthId.has(authId)) {
        const clearInfo = clearingsByAuthId.get(authId)!;
        consumedIds.add(clearInfo.je.id);
        const finalCharge = clearInfo.settledCharge > 0 ? clearInfo.settledCharge : holdAmount;
        const cardMeta = buildCardMeta(authId, finalCharge, clearInfo.feeUsd);
        formattedTxs.push({
          id: je.id,
          timestamp: ts,
          description: merchant,
          impact: -finalCharge,
          displayAmount: finalCharge,
          kind: 'card_expense',
          status: 'APPROVED',
          subtitle: 'Cartão Visa',
          externalTxId: authId,
          rawDescription: desc,
          ...cardMeta,
          authorizedAt: cardMeta.authorizedAt || je.timestamp,
          settledAt: cardMeta.settledAt || clearInfo.je.timestamp
        });
        continue;
      }

      // Caso B2: Compra aprovada em Hold (aguardando liquidação final da bandeira)
      const chargeAmt = holdAmount > 0 ? holdAmount : Math.abs(rawImpact);
      const cardMeta = buildCardMeta(authId, chargeAmt);
      formattedTxs.push({
        id: je.id,
        timestamp: ts,
        description: merchant,
        impact: -chargeAmt,
        displayAmount: chargeAmt,
        kind: 'card_expense',
        status: 'HOLD',
        badge: 'Hold',
        subtitle: 'Cartão Visa · Hold',
        externalTxId: authId,
        rawDescription: desc,
        ...cardMeta,
        authorizedAt: cardMeta.authorizedAt || je.timestamp
      });
      continue;
    }

    // C) Compra consolidada avulsa (sem Auth Hold anterior na lista)
    if (ext.startsWith('clear_') || /^compra\s+(direta\s+)?consolidada/i.test(desc)) {
      const authId = ext.replace(/^clear_/, '');
      const merchant = cleanMerchantLabel(desc);
      const chargeAmt = settledAmount > 0 ? settledAmount : Math.abs(rawImpact);
      if (chargeAmt === 0) continue;
      const cardMeta = buildCardMeta(authId, chargeAmt, legFeeUsd);

      formattedTxs.push({
        id: je.id,
        timestamp: ts,
        description: merchant,
        impact: -chargeAmt,
        displayAmount: chargeAmt,
        kind: 'card_expense',
        status: 'APPROVED',
        subtitle: 'Cartão Visa',
        externalTxId: authId || ext,
        rawDescription: desc,
        ...cardMeta,
        authorizedAt: cardMeta.authorizedAt || je.timestamp,
        settledAt: cardMeta.settledAt || je.timestamp
      });
      continue;
    }

    // D) Saque USDT (Saída)
    if (/^saque/i.test(desc)) {
      const isTron = /tron/i.test(desc) || (/^[0-9a-f]{64}$/i.test(ext));
      const netName = isTron ? 'TRON (TRC-20)' : 'Solana (SPL)';
      const amt = Math.abs(rawImpact);
      const destMatch = desc.match(/Destino:\s*([A-Za-z0-9]+)/i);
      const recipientAddress = destMatch ? destMatch[1] : undefined;
      const hasRealHash = ext && !ext.startsWith('withdraw_') && ext.length >= 32;
      const explorerUrl = hasRealHash
        ? (isTron ? `https://tronscan.org/#/transaction/${ext}` : `https://solscan.io/tx/${ext}`)
        : undefined;

      formattedTxs.push({
        id: je.id,
        timestamp: ts,
        description: 'Saque USDT',
        impact: -amt,
        displayAmount: amt,
        kind: 'withdraw',
        status: 'COMPLETED',
        subtitle: `Saída · ${netName}`,
        externalTxId: ext,
        network: netName,
        recipientAddress,
        baseAmountUsd: legDueUsd > 0 ? legDueUsd : amt,
        feeUsd: legFeeUsd > 0 ? legFeeUsd : 0,
        explorerUrl,
        rawDescription: desc
      });
      continue;
    }

    // E) Depósito USDT / SOL ou Estorno (Entrada)
    if (/dep[oó]sito/i.test(desc) || rawImpact > 0) {
      const isSolConv = /convertido|sol/i.test(ext) || /convertido|\bsol\b/i.test(desc);
      const isTron = /tron/i.test(desc) || (/^[0-9a-f]{64}$/i.test(ext));
      const isRefund = /reembolso|estorno|cashback/i.test(desc);
      const amt = Math.abs(rawImpact);

      if (isRefund) {
        formattedTxs.push({
          id: je.id,
          timestamp: ts,
          description: cleanMerchantLabel(desc),
          impact: amt,
          displayAmount: amt,
          kind: 'card_refund',
          status: 'REFUNDED',
          subtitle: 'Estorno · Cartão Visa',
          externalTxId: ext,
          cardLast4: defaultCardLast4,
          rawDescription: desc
        });
      } else {
        const netLabel = isSolConv
          ? 'Solana (SOL convertido)'
          : isTron
            ? 'TRON (TRC-20)'
            : 'Solana (SPL)';
        const cleanHash = ext.replace(/^sol_conv_/, '');
        const hasRealHash = cleanHash && cleanHash.length >= 32 && !cleanHash.startsWith('dep_');
        const explorerUrl = hasRealHash
          ? (isTron ? `https://tronscan.org/#/transaction/${cleanHash}` : `https://solscan.io/tx/${cleanHash}`)
          : undefined;

        formattedTxs.push({
          id: je.id,
          timestamp: ts,
          description: 'Depósito USDT',
          impact: amt,
          displayAmount: amt,
          kind: 'deposit',
          status: 'COMPLETED',
          subtitle: `Entrada · ${netLabel}`,
          externalTxId: cleanHash || ext,
          network: netLabel,
          baseAmountUsd: amt,
          feeUsd: 0,
          explorerUrl,
          rawDescription: desc
        });
      }
      continue;
    }

    // F) Outros lançamentos com impacto real no saldo
    if (Math.abs(rawImpact) > 0) {
      formattedTxs.push({
        id: je.id,
        timestamp: ts,
        description: cleanMerchantLabel(desc),
        impact: rawImpact,
        displayAmount: Math.abs(rawImpact),
        kind: rawImpact > 0 ? 'deposit' : 'card_expense',
        status: 'COMPLETED',
        subtitle: rawImpact > 0 ? 'Entrada' : 'Saída',
        externalTxId: ext,
        rawDescription: desc
      });
    }
  }

  formattedTxs.sort((a, b) => b.timestamp - a.timestamp);
  return formattedTxs;
}

export interface AuthorizationResult {
  status: 'APPROVED' | 'DECLINED' | 'ALREADY_APPROVED';
  approved: boolean;
  rejectionCode?: 'INSUFFICIENT_FUNDS' | 'NOT_PERMITTED' | 'SUSPICIOUS_TRANSACTION' | 'UNKNOWN';
  reason?: string;
  available?: number;
  required?: number;
  holdAmount?: number;
  totalReserved?: number;
}

export async function authorizeTransactionRpc(params: {
  txId: string;
  userId: string;
  cardId?: string;
  amount: number;
  fee: number;
  merchantName: string;
}): Promise<AuthorizationResult> {
  if (!isSupabaseConfigured()) throw new Error('Supabase database not configured.');

  // Aproveita cache se já for Privy DID ou já estiver resolvido
  const resolvedUserId = (params.userId && (params.userId.startsWith('did:privy:') || RESOLVED_USER_CACHE.has(params.userId)))
    ? params.userId
    : await resolveInternalUserId(params.userId, params.cardId);

  // 1. Tenta autorizar diretamente via Stored Procedure SQL atômica no PostgreSQL (execução em ~5ms no banco)
  try {
    const jeId = `je_${Math.random().toString(36).substr(2, 9)}`;
    const rpcRes = await fetch(`${getSupabaseUrl()}/rest/v1/rpc/authorize_card_transaction`, {
      method: 'POST',
      headers: getSupabaseHeaders(),
      body: JSON.stringify({
        p_tx_id: params.txId,
        p_user_id: resolvedUserId,
        p_card_id: params.cardId || null,
        p_amount: params.amount,
        p_fee: params.fee,
        p_merchant_name: params.merchantName,
        p_je_id: jeId
      })
    });
    if (rpcRes.ok) {
      const rpcResult = await rpcRes.json();
      console.log(`[Supabase RPC] authorize_card_transaction executado com sucesso:`, rpcResult.status);
      return rpcResult as AuthorizationResult;
    }
  } catch (rpcErr: any) {
    console.warn('[Supabase RPC] authorize_card_transaction não disponível, usando fallback HTTP:', rpcErr.message);
  }

  // 1. Checagem direta de saldo via cache contábil
  const balances = await getUserBalance(resolvedUserId);
  const totalRequired = params.amount + params.fee;
  if (balances.available < totalRequired) {
    return {
      status: 'DECLINED',
      approved: false,
      rejectionCode: 'INSUFFICIENT_FUNDS',
      available: balances.available,
      required: totalRequired
    };
  }

  // 2. Gravação do lançamento no Ledger (idempotência atômica pelo external_tx_id UNIQUE no Postgres)
  try {
    await createJournalEntry(
      `Auth Hold: ${params.merchantName}`,
      [
        { accountId: `user_${resolvedUserId}`, book: 'card_pending', amount: totalRequired },
        { accountId: 'processor', book: 'processor_auth', amount: -params.amount },
        { accountId: 'treasury', book: 'fees', amount: -params.fee }
      ],
      params.txId
    );
  } catch (err: any) {
    if (err.message?.includes('Idempotency') || err.message?.includes('já processada')) {
      return { status: 'ALREADY_APPROVED', approved: true };
    }
    throw err;
  }

  // 3. Gravação em active_holds executada em background para não reter a maquininha
  registerHold(params.txId, resolvedUserId, params.amount, params.merchantName).catch(e => {
    console.error('[registerHold background error]:', e.message);
  });

  return {
    status: 'APPROVED',
    approved: true,
    holdAmount: params.amount,
    totalReserved: totalRequired
  };
}

export async function reconcileTransactionRpc(params: {
  action: 'REVERSAL' | 'SETTLEMENT' | 'REFUND';
  authId?: string;
  clearingId: string;
  finalAmount: number;
  merchantName: string;
  fallbackUserId?: string;
}): Promise<any> {
  if (!isSupabaseConfigured()) throw new Error('Supabase database not configured.');

  const res = await fetch(`${getSupabaseUrl()}/rest/v1/rpc/reconcile_card_transaction`, {
    method: 'POST',
    headers: getSupabaseHeaders(),
    body: JSON.stringify({
      p_action: params.action,
      p_auth_id: params.authId || null,
      p_clearing_id: params.clearingId,
      p_final_amount: params.finalAmount,
      p_merchant_name: params.merchantName,
      p_fallback_user_id: params.fallbackUserId || 'usr_sandbox_default'
    })
  });

  if (res.ok) {
    return await res.json();
  }

  // Fallback se a RPC ainda não tiver sido criada no Supabase
  const errorText = await res.text();
  console.warn('[Ledger Service] RPC reconcile_card_transaction falhou, executando fallback local:', errorText);

  if (params.action === 'REVERSAL' && params.authId) {
    const hold = await releaseHold(params.authId);
    if (hold) {
      const holdFee = hold.amount * 0.01;
      await createJournalEntry(
        `Reversão Auth Hold - ${hold.merchantName}`,
        [
          { accountId: `user_${hold.userId}`, book: 'card_pending', amount: -(hold.amount + holdFee) },
          { accountId: 'processor', book: 'processor_auth', amount: hold.amount },
          { accountId: 'treasury', book: 'fees', amount: holdFee }
        ],
        params.clearingId
      );
      return { status: 'REVERSED', releasedAmount: hold.amount };
    }
  } else if (params.action === 'SETTLEMENT') {
    const hold = params.authId ? await releaseHold(params.authId) : null;
    const rawUserId = hold ? hold.userId : (params.fallbackUserId || 'usr_sandbox_default');
    const userId = await resolveInternalUserId(rawUserId);
    const finalFee = params.finalAmount * 0.01;

    if (hold) {
      const holdFee = hold.amount * 0.01;
      await createJournalEntry(
        `Compra consolidada - ${hold.merchantName}`,
        [
          { accountId: `user_${userId}`, book: 'card_pending', amount: -(hold.amount + holdFee) },
          { accountId: 'processor', book: 'processor_auth', amount: hold.amount },
          { accountId: 'treasury', book: 'fees', amount: holdFee },
          { accountId: `user_${userId}`, book: 'card_posted', amount: params.finalAmount },
          { accountId: 'processor', book: 'processor_cash', amount: -params.finalAmount },
          { accountId: `user_${userId}`, book: 'fees', amount: finalFee },
          { accountId: 'treasury', book: 'fees', amount: -finalFee }
        ],
        params.clearingId
      );
    } else {
      await createJournalEntry(
        `Compra direta consolidada - ${params.merchantName}`,
        [
          { accountId: `user_${userId}`, book: 'card_posted', amount: params.finalAmount },
          { accountId: 'processor', book: 'processor_cash', amount: -params.finalAmount },
          { accountId: `user_${userId}`, book: 'fees', amount: finalFee },
          { accountId: 'treasury', book: 'fees', amount: -finalFee }
        ],
        params.clearingId
      );
    }
    return { status: 'SETTLED', amount: params.finalAmount };
  } else if (params.action === 'REFUND') {
    const rawUserId = params.fallbackUserId || 'usr_sandbox_default';
    const userId = await resolveInternalUserId(rawUserId);
    await createJournalEntry(
      `Reembolso - ${params.merchantName}`,
      [
        { accountId: `user_${userId}`, book: 'card_posted', amount: -params.finalAmount },
        { accountId: 'processor', book: 'processor_cash', amount: params.finalAmount }
      ],
      params.clearingId
    );
    return { status: 'REFUNDED', amount: params.finalAmount };
  }

  return { status: 'COMPLETED' };
}

export async function logDeclinedTransaction(params: {
  txId: string;
  userId: string;
  cardId?: string;
  amount: number;
  merchantName: string;
  rejectionCode: string;
}): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const resolvedUserId = await resolveInternalUserId(params.userId, params.cardId);
  const jeId = `je_dec_${Math.random().toString(36).substr(2, 9)}`;
  const description = `❌ Recusada: ${params.merchantName || 'Estabelecimento'} ($${params.amount.toFixed(2)})`;

  try {
    const res = await fetch(`${getSupabaseUrl()}/rest/v1/journal_entries`, {
      method: 'POST',
      headers: getSupabaseHeaders(),
      body: JSON.stringify({
        id: jeId,
        description,
        external_tx_id: `declined_${params.txId}`
      })
    });

    if (res.ok) {
      await fetch(`${getSupabaseUrl()}/rest/v1/ledger_legs`, {
        method: 'POST',
        headers: getSupabaseHeaders(),
        body: JSON.stringify({
          journal_entry_id: jeId,
          account_id: `user_${resolvedUserId}`,
          book: 'card_pending',
          amount: 0
        })
      });
      console.log(`[Supabase Ledger] Transação recusada ${params.txId} registrada com sucesso para user_${resolvedUserId}.`);
    }
  } catch (err: any) {
    console.error('[Supabase Ledger] Erro ao registrar recusa:', err.message);
  }
}
