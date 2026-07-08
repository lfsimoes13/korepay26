import fs from 'fs';
import path from 'path';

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

// ----------------------------------------------------
// Configuração do Supabase (REST API)
// ----------------------------------------------------
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://elibcknfuogqbiljpofx.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_KEY || 'sb_publishable_Snz7ri8M0h3VJIo-AeY3UA_xY9-Ragc';

// Determina se o Supabase está configurado
const isSupabaseConfigured = (): boolean => {
  // Se o URL e a chave estiverem definidos (ou se a chave não for a chave padrão mock do sandbox)
  return !!process.env.SUPABASE_URL || (!!SUPABASE_URL && SUPABASE_KEY !== 'sb_publishable_Snz7ri8M0h3VJIo-AeY3UA_xY9-Ragc');
};

function getSupabaseHeaders() {
  return {
    'Content-Type': 'application/json',
    'apikey': SUPABASE_KEY,
    'Authorization': `Bearer ${SUPABASE_KEY}`,
    'Prefer': 'return=representation'
  };
}

// ----------------------------------------------------
// Fallback do Banco JSON Local
// ----------------------------------------------------
const LOCAL_DB_PATH = path.join(process.cwd(), 'api', 'ledger-db.json');
const TMP_DB_PATH = '/tmp/ledger-db.json';

function getDBPath(): string {
  try {
    if (fs.existsSync(LOCAL_DB_PATH)) {
      fs.accessSync(LOCAL_DB_PATH, fs.constants.W_OK);
      return LOCAL_DB_PATH;
    }
  } catch (e) {
    // Ignore and fallback to /tmp
  }
  return TMP_DB_PATH;
}

function ensureDBExists(dbPath: string): void {
  if (!fs.existsSync(dbPath)) {
    try {
      const initialData = JSON.stringify({
        journalEntries: [],
        cardToUser: {},
        activeHolds: {}
      }, null, 2);
      fs.writeFileSync(dbPath, initialData, 'utf-8');
      console.log(`[Ledger DB] Banco local inicializado em: ${dbPath}`);
    } catch (err) {
      console.error(`[Ledger DB] Erro ao inicializar banco local em ${dbPath}:`, err);
    }
  }
}

export function readLedgerDB(): LedgerDatabase {
  const dbPath = getDBPath();
  ensureDBExists(dbPath);

  try {
    const rawData = fs.readFileSync(dbPath, 'utf-8');
    const parsed = JSON.parse(rawData);
    return {
      journalEntries: parsed.journalEntries || [],
      cardToUser: parsed.cardToUser || {},
      activeHolds: parsed.activeHolds || {}
    };
  } catch (err) {
    console.error(`[Ledger DB] Erro ao ler banco local:`, err);
    return { journalEntries: [], cardToUser: {}, activeHolds: {} };
  }
}

export function writeLedgerDB(db: LedgerDatabase): void {
  const dbPath = getDBPath();
  ensureDBExists(dbPath);

  try {
    const dataToWrite = JSON.stringify(db, null, 2);
    fs.writeFileSync(dbPath, dataToWrite, 'utf-8');
  } catch (err) {
    console.error(`[Ledger DB] Erro ao escrever no banco local:`, err);
  }
}

// ----------------------------------------------------
// API Core Contábil Assíncrona (Dual-Mode: Supabase / Local)
// ----------------------------------------------------

/**
 * Verifica se um ID de transação externo já foi processado (Idempotência)
 */
export async function hasTransactionProcessed(txId: string): Promise<boolean> {
  if (!txId) return false;

  if (isSupabaseConfigured()) {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/journal_entries?external_tx_id=eq.${txId}&select=id`, {
        headers: getSupabaseHeaders()
      });
      if (res.ok) {
        const data = await res.json();
        return Array.isArray(data) && data.length > 0;
      }
    } catch (err) {
      console.error('[Supabase Ledger] Falha ao verificar idempotência, usando fallback local:', err);
    }
  }

  // Fallback Local
  const db = readLedgerDB();
  return db.journalEntries.some(je => je.externalTxId === txId);
}

/**
 * Mapeia um Card ID para um User ID na base contábil
 */
export async function mapCardToUser(cardId: string, userId: string): Promise<void> {
  if (isSupabaseConfigured()) {
    try {
      // 1. Garantir que o usuário exista na tabela users do Supabase
      await fetch(`${SUPABASE_URL}/rest/v1/users`, {
        method: 'POST',
        headers: {
          ...getSupabaseHeaders(),
          'Prefer': 'resolution=merge-duplicates'
        },
        body: JSON.stringify({
          id: userId,
          email: userId.includes('@') ? userId : `${userId}@shiftpay.com`,
          kyc_status: 'APPROVED'
        })
      });

      // 2. Mapear o cartão
      const cardRes = await fetch(`${SUPABASE_URL}/rest/v1/cards`, {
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
        return;
      }
    } catch (err) {
      console.error('[Supabase Ledger] Falha ao mapear cartão, usando fallback local:', err);
    }
  }

  // Fallback Local
  const db = readLedgerDB();
  db.cardToUser[cardId] = userId;
  writeLedgerDB(db);
  console.log(`[Ledger DB] Cartão ${cardId} associado ao usuário ${userId} no arquivo local`);
}

/**
 * Busca o User ID associado a um Card ID
 */
export async function getUserIdByCard(cardId: string): Promise<string | null> {
  if (isSupabaseConfigured()) {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/cards?id=eq.${cardId}&select=user_id`, {
        headers: getSupabaseHeaders()
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          return data[0].user_id;
        }
      }
    } catch (err) {
      console.error('[Supabase Ledger] Falha ao buscar cartão, usando fallback local:', err);
    }
  }

  // Fallback Local
  const db = readLedgerDB();
  return db.cardToUser[cardId] || null;
}

/**
 * Registra um hold ativo (bloqueio temporário) de transação
 */
export async function registerHold(txId: string, userId: string, amount: number, merchantName: string): Promise<void> {
  if (isSupabaseConfigured()) {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/active_holds`, {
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
        return;
      }
    } catch (err) {
      console.error('[Supabase Ledger] Falha ao registrar hold, usando fallback local:', err);
    }
  }

  // Fallback Local
  const db = readLedgerDB();
  db.activeHolds[txId] = { userId, amount, merchantName };
  writeLedgerDB(db);
}

/**
 * Remove e retorna os detalhes de um hold ativo pelo ID da transação
 */
export async function releaseHold(txId: string): Promise<{ userId: string; amount: number; merchantName: string } | null> {
  if (isSupabaseConfigured()) {
    try {
      // 1. Busca os detalhes do hold antes de deletar
      const getRes = await fetch(`${SUPABASE_URL}/rest/v1/active_holds?tx_id=eq.${txId}`, {
        headers: getSupabaseHeaders()
      });
      if (getRes.ok) {
        const data = await getRes.json();
        if (Array.isArray(data) && data.length > 0) {
          const hold = data[0];
          // 2. Deleta o hold
          await fetch(`${SUPABASE_URL}/rest/v1/active_holds?tx_id=eq.${txId}`, {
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
    } catch (err) {
      console.error('[Supabase Ledger] Falha ao liberar hold, usando fallback local:', err);
    }
  }

  // Fallback Local
  const db = readLedgerDB();
  const hold = db.activeHolds[txId];
  if (hold) {
    delete db.activeHolds[txId];
    writeLedgerDB(db);
    return hold;
  }
  return null;
}

/**
 * Retorna os saldos detalhados de um usuário
 */
export async function getUserBalance(userId: string): Promise<{
  due: number;
  card_pending: number;
  card_posted: number;
  fees: number;
  available: number;
}> {
  if (isSupabaseConfigured()) {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/ledger_legs?account_id=eq.user_${userId}&select=book,amount`, {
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

        const available = due - card_pending - card_posted - fees;
        return {
          due: Number(due.toFixed(2)),
          card_pending: Number(card_pending.toFixed(2)),
          card_posted: Number(card_posted.toFixed(2)),
          fees: Number(fees.toFixed(2)),
          available: Number(available.toFixed(2))
        };
      }
    } catch (err) {
      console.error('[Supabase Ledger] Falha ao ler saldo, usando fallback local:', err);
    }
  }

  // Fallback Local
  const db = readLedgerDB();
  let due = 0;
  let card_pending = 0;
  let card_posted = 0;
  let fees = 0;

  for (const je of db.journalEntries) {
    for (const leg of je.entries) {
      if (leg.accountId === `user_${userId}`) {
        if (leg.book === 'due') due += leg.amount;
        else if (leg.book === 'card_pending') card_pending += leg.amount;
        else if (leg.book === 'card_posted') card_posted += leg.amount;
        else if (leg.book === 'fees') fees += leg.amount;
      }
    }
  }

  const available = due - card_pending - card_posted - fees;

  return {
    due: Number(due.toFixed(2)),
    card_pending: Number(card_pending.toFixed(2)),
    card_posted: Number(card_posted.toFixed(2)),
    fees: Number(fees.toFixed(2)),
    available: Number(available.toFixed(2))
  };
}

/**
 * Cria um lançamento no diário de partidas dobradas
 */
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

  if (isSupabaseConfigured()) {
    try {
      // Chama a função atômica (RPC) no PostgreSQL do Supabase
      const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/create_journal_entry`, {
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
    } catch (err: any) {
      console.error('[Supabase Ledger] Erro contábil RPC, tentando fallback local:', err.message);
      if (err.message.includes('Idempotency Block')) {
        throw err; // Repassa erro de idempotência se for do banco
      }
    }
  }

  // Fallback Local
  const db = readLedgerDB();
  
  if (externalTxId && db.journalEntries.some(je => je.externalTxId === externalTxId)) {
    throw new Error(`Idempotency Block: Transação ${externalTxId} já processada.`);
  }

  const newEntry: JournalEntry = {
    id: jeId,
    timestamp: new Date().toISOString(),
    description,
    externalTxId,
    entries
  };

  db.journalEntries.push(newEntry);
  writeLedgerDB(db);

  return newEntry;
}

/**
 * Simula a operação de depósito USDT de um usuário
 */
export async function depositUserFunds(userId: string, amount: number, externalTxId?: string): Promise<JournalEntry> {
  if (amount <= 0) throw new Error('O valor do depósito deve ser maior que zero.');

  return createJournalEntry(`Depósito USDT recebido - Usuário ${userId}`, [
    { accountId: `user_${userId}`, book: 'due', amount: amount },
    { accountId: 'treasury', book: 'treasury_cash', amount: -amount }
  ], externalTxId);
}

/**
 * Simula a cobrança de tarifas/fees da plataforma
 */
export async function chargeUserFee(userId: string, amount: number, feeName: string): Promise<JournalEntry> {
  if (amount <= 0) throw new Error('O valor da tarifa deve ser maior que zero.');

  return createJournalEntry(`Tarifa cobrada: ${feeName} - Usuário ${userId}`, [
    { accountId: `user_${userId}`, book: 'fees', amount: amount },
    { accountId: 'treasury', book: 'treasury_cash', amount: -amount }
  ]);
}

/**
 * Obtém todos os lançamentos do livro diário com pernas para fins de auditoria
 */
export async function getLedgerAudit(): Promise<LedgerDatabase> {
  if (isSupabaseConfigured()) {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/journal_entries?select=*,entries:ledger_legs(*)&order=timestamp.desc`, {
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
    } catch (err) {
      console.error('[Supabase Ledger] Falha ao ler auditoria:', err);
    }
  }
  
  // Fallback Local
  return readLedgerDB();
}

/**
 * Simula o depósito de colateral na processadora Rain (Garantia Visa)
 */
export async function depositCollateral(amount: number): Promise<JournalEntry> {
  if (amount <= 0) throw new Error('O valor do colateral deve ser maior que zero.');

  return createJournalEntry(`Depósito de Colateral - Garantia Visa Rain`, [
    { accountId: 'processor', book: 'processor_cash', amount: amount },
    { accountId: 'treasury', book: 'treasury_cash', amount: -amount }
  ]);
}

/**
 * Simula o resgate/saque de colateral da processadora Rain
 */
export async function withdrawCollateral(amount: number): Promise<JournalEntry> {
  if (amount <= 0) throw new Error('O valor do resgate deve ser maior que zero.');

  return createJournalEntry(`Resgate de Colateral - Visa Rain`, [
    { accountId: 'processor', book: 'processor_cash', amount: -amount },
    { accountId: 'treasury', book: 'treasury_cash', amount: amount }
  ]);
}

/**
 * Retorna todos os usuários cadastrados e seus saldos calculados
 */
// -------------------------------------------------------
// Sumsub / KYC User Registration Helpers
// -------------------------------------------------------

/**
 * Creates the user record in Supabase if it doesn't exist yet.
 * If the user already exists, the existing kyc_status is preserved.
 */
export async function upsertUser(email: string, kycStatus: string = 'PENDING'): Promise<void> {
  if (isSupabaseConfigured()) {
    try {
      // First check if user already exists to avoid overwriting APPROVED status
      const checkRes = await fetch(
        `${SUPABASE_URL}/rest/v1/users?email=eq.${encodeURIComponent(email)}&select=id,kyc_status`,
        { headers: getSupabaseHeaders() }
      );
      if (checkRes.ok) {
        const existing = await checkRes.json();
        if (existing.length > 0) {
          // User exists — do NOT downgrade a previously APPROVED status
          return;
        }
      }

      // Insert new user
      await fetch(`${SUPABASE_URL}/rest/v1/users`, {
        method: 'POST',
        headers: {
          ...getSupabaseHeaders(),
          'Prefer': 'resolution=merge-duplicates',
        },
        body: JSON.stringify({ email, kyc_status: kycStatus }),
      });
    } catch (err) {
      console.error('[Supabase] upsertUser error:', err);
    }
  } else {
    console.log(`[Local] upsertUser: ${email} → ${kycStatus}`);
  }
}

/**
 * Updates the KYC status for an existing user (called by Sumsub webhook).
 */
export async function updateUserKycStatus(email: string, kycStatus: string): Promise<void> {
  if (isSupabaseConfigured()) {
    try {
      await fetch(
        `${SUPABASE_URL}/rest/v1/users?email=eq.${encodeURIComponent(email)}`,
        {
          method: 'PATCH',
          headers: getSupabaseHeaders(),
          body: JSON.stringify({ kyc_status: kycStatus }),
        }
      );
    } catch (err) {
      console.error('[Supabase] updateUserKycStatus error:', err);
    }
  } else {
    console.log(`[Local] updateUserKycStatus: ${email} → ${kycStatus}`);
  }
}

/**
 * Fetches the KYC status for a given user email from Supabase.
 * Returns 'PENDING' if user not found.
 */
export async function getUserKycStatus(email: string): Promise<string> {
  if (isSupabaseConfigured()) {
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/users?email=eq.${encodeURIComponent(email)}&select=kyc_status`,
        { headers: getSupabaseHeaders() }
      );
      if (res.ok) {
        const data = await res.json();
        if (data.length > 0) return data[0].kyc_status || 'PENDING';
      }
    } catch (err) {
      console.error('[Supabase] getUserKycStatus error:', err);
    }
  }
  return 'PENDING';
}

export async function getAllUsers(): Promise<any[]> {
  if (isSupabaseConfigured()) {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/users?select=*`, {
        headers: getSupabaseHeaders()
      });
      if (res.ok) {
        const users = await res.json();
        const usersWithBalances = [];
        for (const u of users) {
          const bal = await getUserBalance(u.email);
          usersWithBalances.push({
            id: u.id,
            email: u.email,
            kyc_status: u.kyc_status,
            rain_user_id: u.rain_user_id || '',
            created_at: u.created_at,
            kyc_data: u.kyc_data || {},
            balance: bal
          });
        }
        return usersWithBalances;
      }
    } catch (err) {
      console.error('[Supabase Ledger] Falha ao obter usuários:', err);
    }
  }

  // Fallback Local
  const db = readLedgerDB();
  const uniqueUserIds = new Set<string>();
  for (const je of db.journalEntries) {
    for (const leg of je.entries) {
      if (leg.accountId.startsWith('user_')) {
        uniqueUserIds.add(leg.accountId.substring(5));
      }
    }
  }

  const localUsers = [];
  for (const uid of uniqueUserIds) {
    const bal = await getUserBalance(uid);
    localUsers.push({
      id: uid,
      email: uid,
      kyc_status: 'APPROVED',
      rain_user_id: db.cardToUser ? (Object.keys(db.cardToUser).find(k => db.cardToUser[k] === uid) || '') : '',
      balance: bal
    });
  }
  return localUsers;
}
