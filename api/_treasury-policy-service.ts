import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import { Connection, PublicKey } from '@solana/web3.js';
import { getAccount, getAssociatedTokenAddress, TokenAccountNotFoundError } from '@solana/spl-token';
import { getPlatformSettings } from './settings-service.js';
import { getLedgerAudit } from './ledger-service.js';
import { getAdminTronKey, getTronBalance } from './tron-service.js';
import { getSolPrice } from './price-service.js';
import { computeLedgerSummary } from '../src/utils/treasuryReconciliation.js';
import { parseRainBalances } from '../src/utils/rainBalances.js';
import { calculateLiquidity, resolveLiquidityPolicy, type LiquiditySnapshot, type TreasuryOperation } from '../src/utils/liquidityPolicy.js';

const LOCK = 'treasury_execution_lock_v1';
const context = new AsyncLocalStorage<{ id: string; broadcast: boolean }>();
function db() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;
  if (!url || !key) throw new Error('Banco de tesouraria indisponível.');
  return { url, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' } };
}
/** Persistent exclusive lock: ambiguous broadcasts stay locked for manual reconciliation. */
export async function withTreasuryExecution<T>(work: () => Promise<T>, succeeded: (result: T) => boolean): Promise<T> {
  const { url, headers } = db();
  const id = `treasury_lock_${crypto.randomUUID()}`;
  const r = await fetch(`${url}/rest/v1/journal_entries`, { method: 'POST', headers,
    body: JSON.stringify({ id, external_tx_id: LOCK, description: '[TREASURY_LOCK] Validação em andamento' }), signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(r.status === 409 ? 'Operação de tesouraria em andamento ou pendente de conciliação.' : 'Não foi possível reservar a execução de tesouraria.');
  const state = { id, broadcast: false };
  return context.run(state, async () => {
    let completed = false;
    try { const result = await work(); completed = succeeded(result); return result; }
    finally {
      if (!state.broadcast || completed) {
        const released = await fetch(`${url}/rest/v1/journal_entries?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers });
        if (!released.ok) console.error('[Treasury] Execution lock requires reconciliation');
      }
    }
  });
}
export async function markTreasuryBroadcast(amountUsd: number) {
  const state = context.getStore();
  if (!state) throw new Error('Execução sem reserva exclusiva bloqueada.');
  state.broadcast = true;
  const { url, headers } = db();
  const r = await fetch(`${url}/rest/v1/journal_entries?id=eq.${encodeURIComponent(state.id)}`, {
    method: 'PATCH', headers, body: JSON.stringify({ description: `[TREASURY_PENDING] ${JSON.stringify({ amountUsd })}` }) });
  if (!r.ok) throw new Error('Falha ao registrar obrigação pendente; envio bloqueado.');
}
async function readBaseUsd() {
  const address = process.env.RAIN_COLLATERAL_ADDRESS_BASE || '0xCa820854233E7afb001F7e7aFE5145a3104C7dae';
  const balances = await Promise.all(['0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', '0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2'].map(async token => {
    const r = await fetch(process.env.BASE_RPC_URL || 'https://mainnet.base.org', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: token, data: '0x70a08231' + address.slice(2).toLowerCase().padStart(64, '0') }, 'latest'] }), signal: AbortSignal.timeout(8000) });
    const j = await r.json();
    if (!r.ok || j.error || !/^0x[0-9a-f]+$/i.test(j.result)) throw new Error('Saldo Base indisponível.');
    return Number(BigInt(j.result)) / 1e6;
  }));
  return balances[0] + balances[1];
}
async function readTrxPrice() {
  for (const source of ['binance', 'coingecko']) {
    try {
      const r = await fetch(source === 'binance' ? 'https://api.binance.com/api/v3/ticker/price?symbol=TRXUSDT' : 'https://api.coingecko.com/api/v3/simple/price?ids=tron&vs_currencies=usd', { signal: AbortSignal.timeout(5000) });
      if (!r.ok) continue;
      const data = await r.json();
      const price = Number(source === 'binance' ? data.price : data.tron?.usd);
      if (Number.isFinite(price) && price > 0) return price;
    } catch { /* next independent price source */ }
  }
  throw new Error('Cotação TRX indisponível; não é possível validar custos.');
}
export async function readTreasurySnapshot(solanaAddress: string) {
  const started = Date.now();
  const connection = new Connection(process.env.VITE_SOLANA_RPC || process.env.SOLANA_RPC || 'https://api.mainnet-beta.solana.com', 'confirmed');
  const pubkey = new PublicKey(solanaAddress);
  const solTokens = async () => {
    try { return Number((await getAccount(connection, await getAssociatedTokenAddress(new PublicKey('Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'), pubkey))).amount) / 1e6; }
    catch (e) { if (e instanceof TokenAccountNotFoundError) return 0; throw e; }
  };
  const rainRequest = async () => {
    const base = (process.env.RAIN_API_URL || '').replace(/\/+$/, '');
    if (!base || !process.env.RAIN_API_KEY) throw new Error('Rain não configurada.');
    const r = await fetch(`${base}/issuing/balances`, { headers: { 'Api-Key': process.env.RAIN_API_KEY }, signal: AbortSignal.timeout(8000), cache: 'no-store' });
    if (!r.ok) throw new Error('Obrigações Rain indisponíveis.');
    return parseRainBalances(await r.json());
  };
  const [settings, ledger, tron, solanaUsdt, lamports, baseUsd, rain, solPrice, trxPrice] = await Promise.all([
    getPlatformSettings(true, true), getLedgerAudit(true), getTronBalance(getAdminTronKey().address), solTokens(),
    connection.getBalance(pubkey), readBaseUsd(), rainRequest(), getSolPrice(), readTrxPrice()
  ]);
  if (!solPrice?.isFresh || !solPrice.price || Date.now() - solPrice.timestamp > 120000) throw new Error('Cotação SOL indisponível ou vencida.');
  const summary = computeLedgerSummary(ledger.journalEntries);
  let pendingObligationsUsd = 0;
  let pendingExecution = false;
  for (const je of ledger.journalEntries) {
    for (const leg of je.entries || []) {
      if (leg.accountId === 'treasury' && ['treasury_reserved', 'treasury_pending', 'withdrawal_payable'].includes(leg.book)) pendingObligationsUsd += leg.amount;
      if (!Number.isFinite(leg.amount)) throw new Error('Livro-razão contém valores inválidos.');
    }
    if (je.externalTxId === LOCK && je.id !== context.getStore()?.id) {
      pendingExecution = true;
      if (je.description.startsWith('[TREASURY_PENDING] ')) {
        const amount = JSON.parse(je.description.slice('[TREASURY_PENDING] '.length)).amountUsd;
        if (!Number.isFinite(amount) || amount < 0) throw new Error('Obrigação pendente inválida.');
        pendingObligationsUsd += amount;
      }
    }
  }
  const snapshot: LiquiditySnapshot = {
    timestamp: started, complete: !pendingExecution, solanaUsdt, tronUsdt: tron.usdt,
    solanaGasAvailableUsd: Math.max(0, lamports / 1e9 - 0.003) * solPrice.price,
    tronGasAvailableUsd: Math.max(0, tron.trx - 15) * trxPrice,
    solanaOperational: lamports / 1e9 >= 0.003, tronOperational: tron.trx >= 15,
    withdrawalLiabilityUsd: summary.netClientLiability, pendingObligationsUsd: Math.max(0, pendingObligationsUsd),
    baseCollateralUsd: baseUsd, visaObligationsUsd: Math.max(summary.cardPending, rain.pendingCharges + Math.max(rain.postedCharges, rain.balanceDue)),
    otherAssetsUsd: lamports / 1e9 * solPrice.price + tron.trx * trxPrice,
    rainSpendingPowerUsd: rain.spendingPower, rainPendingChargesUsd: rain.pendingCharges,
    // Rain balances do not certify withdrawable collateral or redemption settlement.
    redemption: { verified: false, availableUsd: 0, settledUsd: 0 }
  };
  const policy = resolveLiquidityPolicy(settings.treasury);
  return { snapshot, policy, analysis: calculateLiquidity(snapshot, policy), solPriceUsd: solPrice.price, trxPriceUsd: trxPrice,
    solBalance: lamports / 1e9, trxBalance: tron.trx, pendingExecution, policySource: settings.updatedAt ? 'persisted' : 'defaults', policyUpdatedAt: settings.updatedAt || null };
}
export async function validateTreasuryOperation(solanaAddress: string, operation: TreasuryOperation, readSnapshot = readTreasurySnapshot) {
  const state = await readSnapshot(solanaAddress);
  const analysis = calculateLiquidity(state.snapshot, state.policy, operation);
  if (!analysis.authorized) throw new Error(analysis.errors.join(' '));
  return { ...state, analysis };
}
export async function prepareTreasuryQuote(solanaAddress: string, source: 'solana' | 'tron', amount: number,
  output: number, outputCurrency: 'usdc' | 'sol' | 'trx', fixedSolFee = 0) {
  const state = await readTreasurySnapshot(solanaAddress);
  const nativeUnits = source === 'solana' ? fixedSolFee + 0.01 : 25; // realistic TRON energy/bandwidth budget + reserve
  const nativeFeesUsd = nativeUnits * (source === 'solana' ? state.solPriceUsd : state.trxPriceUsd);
  if (!Number.isFinite(output) || output <= 0 || !Number.isFinite(nativeUnits) || nativeUnits <= 0) throw new Error('Cotação inválida.');
  const operation: TreasuryOperation = {
    solanaDebitUsd: source === 'solana' ? amount : 0, tronDebitUsd: source === 'tron' ? amount : 0,
    extraFeesUsd: 0, nativeFeesUsd, solanaGasCostUsd: source === 'solana' ? nativeFeesUsd : 0, tronGasCostUsd: source === 'tron' ? nativeFeesUsd : 0,
    expectedCreditUsd: output * (outputCurrency === 'sol' ? state.solPriceUsd : outputCurrency === 'trx' ? state.trxPriceUsd : 1),
    quotedAt: Date.now(), feesVerified: true,
  };
  const analysis = calculateLiquidity(state.snapshot, state.policy, operation);
  const nativeGasSufficient = source === 'solana' ? state.solBalance >= nativeUnits + 0.003 : state.trxBalance >= nativeUnits + 15;
  if (!nativeGasSufficient) { analysis.authorized = false; analysis.errors.push(`Gás insuficiente para o teto de custo e reserva operacional na rede ${source}.`); }
  return { ...state, operation, analysis, nativeGasSufficient, quotedAt: operation.quotedAt,
    costExplanation: 'Taxas de swap/bridge embutidas na saída líquida; gás reservado pelo teto, sem contagem dupla.' };
}
/** Broadcast is not settlement: check TRON receipt without permanently bricking the lock on slow solidity indexing. */
export async function confirmTreasuryTron(txHash: string): Promise<{ confirmed: boolean; pending?: boolean }> {
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      const r = await fetch('https://api.trongrid.io/walletsolidity/gettransactioninfobyid', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(process.env.TRONGRID_API_KEY ? { 'TRON-PRO-API-KEY': process.env.TRONGRID_API_KEY } : {}) },
        body: JSON.stringify({ value: txHash }), signal: AbortSignal.timeout(5000)
      });
      if (r.ok) {
        const receipt = await r.json();
        if (receipt.id) {
          if (receipt.receipt?.result && receipt.receipt.result !== 'SUCCESS') {
            throw new Error(`Transação TRON falhou (${receipt.receipt.result}); concilie antes de repetir.`);
          }
          return { confirmed: true };
        }
      }
    } catch (e: any) {
      if (String(e?.message || '').includes('Transação TRON falhou')) throw e;
    }
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  console.warn(`[Treasury] TronGrid solidity confirmation still pending after 16s for ${txHash}; continuing.`);
  return { confirmed: false, pending: true };
}
export async function clearTreasuryLocks(): Promise<number> {
  const { url, headers } = db();
  const res = await fetch(`${url}/rest/v1/journal_entries?external_tx_id=eq.${encodeURIComponent(LOCK)}&select=id`, { headers });
  const rows = res.ok ? await res.json() : [];
  const delRes = await fetch(`${url}/rest/v1/journal_entries?external_tx_id=eq.${encodeURIComponent(LOCK)}`, {
    method: 'DELETE',
    headers
  });
  if (!delRes.ok) throw new Error('Falha ao limpar lock de tesouraria no Supabase.');
  return Array.isArray(rows) ? rows.length : 0;
}
export async function recordManualAdminExecution(reference: string, detail: Record<string, any>) {
  const { url, headers } = db();
  await fetch(`${url}/rest/v1/journal_entries`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      id: `treasury_audit_${crypto.randomUUID()}`,
      external_tx_id: `treasury_manual_${reference}`,
      description: '[TREASURY_EXECUTION_JSON]' + JSON.stringify({
        reference,
        status: 'source_confirmed',
        manualAdminOverride: true,
        ...detail
      })
    }),
    signal: AbortSignal.timeout(8000)
  }).catch(() => {});
}
export async function recordTreasuryExecution(reference: string, quote: Awaited<ReturnType<typeof prepareTreasuryQuote>>) {
  const { url, headers } = db();
  const r = await fetch(`${url}/rest/v1/journal_entries`, { method: 'POST', headers,
    body: JSON.stringify({ id: `treasury_audit_${crypto.randomUUID()}`, external_tx_id: `treasury_policy_${reference}`,
      description: '[TREASURY_EXECUTION_JSON]' + JSON.stringify({ reference, status: 'source_confirmed',
        destinationCredit: 'not_counted_until_received', policy: quote.policy, operation: quote.operation,
        embeddedRouteCostEstimateUsd: quote.analysis.estimatedRouteCostUsd, nativeFeeBudgetUsd: quote.operation.nativeFeesUsd,
        coverageBeforePct: quote.analysis.coverageCurrentPct, coverageAfterPct: quote.analysis.coverageAfterPct,
        pendingObligationsUsd: quote.snapshot.pendingObligationsUsd,
        note: 'Custos de rota são estimativas da cotação. Orçamento de gás não é despesa realizada; conciliar com recibos e crédito final.' }) }), signal: AbortSignal.timeout(8000) });
  if (!r.ok && r.status !== 409) throw new Error('Envio confirmado, mas auditoria pendente. Não repita sem conciliar.');
}
