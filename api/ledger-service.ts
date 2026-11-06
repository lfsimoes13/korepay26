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
const getSupabaseKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVsaWJja25mdW9ncWJpbGpwb2Z4Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc4MzQyMzY3NCwiZXhwIjoyMDk4OTk5Njc0fQ.z51IzJgwCBtQx3BH-j4nakTdnU0n8Exgb3en-kbKEIw';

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

  // 1. Garantir que o usuário exista na tabela users do Supabase
  await fetch(`${getSupabaseUrl()}/rest/v1/users`, {
    method: 'POST',
    headers: {
      ...getSupabaseHeaders(),
      'Prefer': 'resolution=merge-duplicates'
    },
    body: JSON.stringify({
      id: userId,
      email: userId.includes('@') ? userId : `${userId}@korepay.com`,
      kyc_status: 'APPROVED'
    })
  });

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

export const RESOLVED_USER_CACHE = new Map<string, string>([
  ['c683b809-0fe3-4a47-84e8-d1dd2fdb5e14', 'did:privy:cmpfhz89i00ig0cjordg0oyl9'],
  ['1ad27de0-e0b0-4026-ad45-99654846bda0', 'did:privy:cmpfhz89i00ig0cjordg0oyl9'],
  ['a85fd906-93ed-4728-bebb-a0d6fdba37ed', 'did:privy:cmw26v02h00ku0hl84x87ycnt'],
  ['bdc6874f-0023-4b3f-8074-27b681347148', 'did:privy:cmw26uk7a00x00gl59b7v4csx'],
  ['3a43f16f-0b8d-4f52-ae99-8dc75d01cd1f', 'b3ffa8b2-12b9-4252-afed-a1b6ad84275e']
]);
export const USER_RAIN_ID_CACHE = new Map<string, string>([
  ['did:privy:cmpfhz89i00ig0cjordg0oyl9', '1ad27de0-e0b0-4026-ad45-99654846bda0']
]);

export async function preloadAllCards(): Promise<void> {
  if (!isSupabaseConfigured()) return;
  try {
    const res = await fetch(`${getSupabaseUrl()}/rest/v1/cards?select=id,user_id,users(id,rain_user_id)`, {
      headers: getSupabaseHeaders()
    });
    if (res.ok) {
      const cards = await res.json();
      for (const c of cards) {
        if (c.id && c.user_id) {
          RESOLVED_USER_CACHE.set(c.id, c.user_id);
        }
        if (c.users?.rain_user_id && c.user_id) {
          RESOLVED_USER_CACHE.set(c.users.rain_user_id, c.user_id);
          USER_RAIN_ID_CACHE.set(c.user_id, c.users.rain_user_id);
        }
      }
    }
  } catch {}
}
// Preload em background na inicialização
preloadAllCards().catch(() => {});

export async function getUserIdByCard(cardId: string): Promise<string | null> {
  if (!cardId) return null;
  if (RESOLVED_USER_CACHE.has(cardId)) return RESOLVED_USER_CACHE.get(cardId)!;
  if (!isSupabaseConfigured()) throw new Error('Supabase database not configured.');

  // Consulta otimizada com JOIN para retornar cartão e usuário em um único roundtrip HTTP (~40ms)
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
        RESOLVED_USER_CACHE.set(cardId, resolved);
        if (cardRecord.users?.rain_user_id) {
          RESOLVED_USER_CACHE.set(cardRecord.users.rain_user_id, resolved);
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

export async function getUserBalance(rawUserId: string): Promise<{
  due: number;
  card_pending: number;
  card_posted: number;
  fees: number;
  available: number;
}> {
  if (!isSupabaseConfigured()) throw new Error('Supabase database not configured.');

  const userId = await resolveInternalUserId(rawUserId);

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

export async function withdrawUserFunds(
  userId: string,
  amount: number,
  fee: number,
  externalTxId?: string
): Promise<JournalEntry> {
  if (amount <= 0) throw new Error('O valor do saque deve ser maior que zero.');
  if (fee < 0) throw new Error('A taxa do saque não pode ser negativa.');

  return createJournalEntry(`Saque USDT - Usuário ${userId}`, [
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

export async function getLedgerAudit(): Promise<LedgerDatabase> {
  if (!isSupabaseConfigured()) throw new Error('Supabase database not configured.');

  const res = await fetch(`${getSupabaseUrl()}/rest/v1/journal_entries?select=*,entries:ledger_legs(*)&order=timestamp.desc`, {
    headers: getSupabaseHeaders()
  });
  if (res.ok) {
    const entries = await res.json();
    return {
      journalEntries: entries.map((je: any) => ({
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
  return { journalEntries: [], cardToUser: {}, activeHolds: {} };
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

  const res = await fetch(`${getSupabaseUrl()}/rest/v1/users?select=*`, {
    headers: getSupabaseHeaders()
  });
  if (res.ok) {
    const users = await res.json();
    const usersWithBalances = [];
    for (const u of users) {
      const bal = await getUserBalance(u.id); // <--- Fixed: calls getUserBalance using id (Privy DID)
      const kData = u.kyc_data || {};
      const username = u.username || kData.username || '';
      const fullName = u.full_name || kData.fullName || kData.name || '';
      usersWithBalances.push({
        id: u.id,
        email: u.email,
        username,
        fullName,
        kyc_status: u.kyc_status,
        rain_user_id: u.rain_user_id || '',
        created_at: u.created_at,
        kyc_data: kData,
        balance: bal
      });
    }
    return usersWithBalances;
  }
  return [];
}

export async function getUserTransactions(rawUserId: string): Promise<any[]> {
  if (!isSupabaseConfigured()) throw new Error('Supabase database not configured.');

  const userId = await resolveInternalUserId(rawUserId);

  let legFilter = `ledger_legs.account_id=eq.user_${userId}`;
  try {
    const resUser = await fetch(`${getSupabaseUrl()}/rest/v1/users?id=eq.${encodeURIComponent(userId)}&select=rain_user_id`, {
      headers: getSupabaseHeaders()
    });
    if (resUser.ok) {
      const uData = await resUser.json();
      if (Array.isArray(uData) && uData.length > 0 && uData[0].rain_user_id) {
        const rainId = uData[0].rain_user_id;
        legFilter = `ledger_legs.account_id=in.(user_${userId},user_${rainId})`;
        syncRainUserAccounts(rainId, userId).catch(() => {});
      }
    }
  } catch {}

  const res = await fetch(
    `${getSupabaseUrl()}/rest/v1/journal_entries?select=id,timestamp,description,external_tx_id,ledger_legs!inner(account_id,book,amount)&${legFilter}&order=timestamp.desc`,
    { headers: getSupabaseHeaders() }
  );
  if (res.ok) {
    const journalEntries = await res.json();
    return journalEntries.map((je: any) => {
      let impact = 0;
      for (const leg of je.ledger_legs || []) {
        impact -= parseFloat(leg.amount); // <--- Fixed: standard sign impact calculation
      }
      return {
        id: je.id,
        timestamp: new Date(je.timestamp).getTime(),
        description: je.description,
        impact: Number(impact.toFixed(2)),
        externalTxId: je.external_tx_id
      };
    });
  }
  return [];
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

  // Se estiver em ambiente de teste com mock do fetch ou RPC configurada
  if (getSupabaseUrl().includes('mock')) {
    const jeId = `je_${Math.random().toString(36).substr(2, 9)}`;
    const res = await fetch(`${getSupabaseUrl()}/rest/v1/rpc/authorize_card_transaction`, {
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
    if (res.ok) {
      return (await res.json()) as AuthorizationResult;
    }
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
