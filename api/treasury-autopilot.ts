import bs58 from 'bs58';
import { calculateLiquidity } from '../src/utils/liquidityPolicy.js';
import { readTreasurySnapshot, prepareTreasuryQuote, withTreasuryExecution, markTreasuryBroadcast, confirmTreasuryTron, recordTreasuryExecution, recordManualAdminExecution } from './_treasury-policy-service.js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Connection, PublicKey, Keypair, VersionedTransaction } from '@solana/web3.js';
import { getAssociatedTokenAddress, getAccount } from '@solana/spl-token';
import { applyCors, requireAdmin } from './auth-middleware.js';
import { createJournalEntry, getLedgerAudit, isSupabaseConfigured } from './ledger-service.js';
import { getAdminTronKey, getTronBalance, sendTronUsdt } from './tron-service.js';
import { notifyAdminUrgentAlert, notifyAdminLowGasAlert } from './telegram-notifier.js';
import { getPlatformSettings } from './settings-service.js';

const SOLANA_USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';
const SOL_NATIVE_MINT = 'So11111111111111111111111111111111111111112';
const BASE_USDC_ADDRESS = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const BASE_USDT_ADDRESS = '0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2';

function getAdminSolanaKeypair(): Keypair | null {
  const keyStr = process.env.ADMIN_PRIVATE_KEY_SOLANA;
  if (!keyStr) return null;
  try {
    if (keyStr.startsWith('[')) {
      return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(keyStr)));
    }
    return Keypair.fromSecretKey(bs58.decode(keyStr));
  } catch {
    return null;
  }
}

function getSolanaConnection(): Connection {
  const rpc = process.env.VITE_SOLANA_RPC || process.env.SOLANA_RPC || 'https://api.mainnet-beta.solana.com';
  return new Connection(rpc, 'confirmed');
}

async function readBaseCollateralUsd(collateralAddr: string): Promise<number> {
  const baseRpc = process.env.BASE_RPC_URL || 'https://mainnet.base.org';
  const readErc20 = async (tokenContract: string) => {
    const data = '0x70a08231' + collateralAddr.replace(/^0x/i, '').toLowerCase().padStart(64, '0');
    const r = await fetch(baseRpc, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: tokenContract, data }, 'latest'] }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error(`Base RPC HTTP ${r.status}`);
    const j = await r.json();
    if (j.error) throw new Error(j.error.message || 'Base RPC error');
    return Number(BigInt(j.result || '0x0')) / 1_000_000;
  };
  const [usdc, usdt] = await Promise.all([readErc20(BASE_USDC_ADDRESS), readErc20(BASE_USDT_ADDRESS)]);
  return usdc + usdt;
}

async function getRecentAutopilotRuns(): Promise<Array<{ externalTxId: string; timestamp: string; description: string }>> {
  if (!isSupabaseConfigured()) return [];
  const url = process.env.SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
  if (!url || !key) return [];
  try {
    const res = await fetch(
      `${url}/rest/v1/journal_entries?external_tx_id=like.autopilot_%25&select=external_tx_id,timestamp,description&order=timestamp.desc&limit=30`,
      {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    return Array.isArray(rows)
      ? rows.map((r: any) => ({
          externalTxId: String(r.external_tx_id || ''),
          timestamp: String(r.timestamp || ''),
          description: String(r.description || ''),
        }))
      : [];
  } catch {
    return [];
  }
}

export async function runTreasuryAutopilot(triggerReason = 'cron') {
  return withTreasuryExecution(() => runTreasuryAutopilotLocked(triggerReason), result => !result.actions.some(a => a.status === 'error'));
}
async function runTreasuryAutopilotLocked(triggerReason: string) {
  const actions: Array<{ type: string; status: string; detail: string; link?: string }> = [];
  const platformSettings = await getPlatformSettings(true, true);
  if (platformSettings && platformSettings.treasury.autopilotEnabled === false) {
    return {
      ok: true,
      triggerReason,
      skipped: true,
      reason: 'Piloto Automático desativado em Configurações.',
      actions
    };
  }
  const baseRecipient = (
    process.env.RAIN_COLLATERAL_ADDRESS_BASE ||
    '0xCa820854233E7afb001F7e7aFE5145a3104C7dae'
  ).trim();

  const BASE_MIN_CUSHION_USD = platformSettings.treasury.baseRefillTriggerUsd;
  const BASE_REFILL_USD = platformSettings.treasury.baseRefillAmountUsd;
  const BASE_DAILY_CAP_USD = Number(process.env.AUTOPILOT_DAILY_CAP_USD || platformSettings.treasury.baseRefillDailyCapUsd || 2500);
  const BASE_COOLDOWN_MS = 15 * 60 * 1000;
  const GAS_COOLDOWN_MS = 30 * 60 * 1000;

  const [baseTotalUsd, ledgerDb, recentRuns] = await Promise.all([
    readBaseCollateralUsd(baseRecipient),
    getLedgerAudit(true),
    getRecentAutopilotRuns(),
  ]);

  let userDueRaw = 0;
  let userCardPendingRaw = 0;
  let userCardPostedRaw = 0;
  let userFeesRaw = 0;
  for (const je of ledgerDb.journalEntries || []) {
    for (const leg of je.entries || []) {
      if (!leg.accountId?.startsWith('user_')) continue;
      const amt = Number(leg.amount || 0);
      if (leg.book === 'due') userDueRaw += amt;
      else if (leg.book === 'card_pending') userCardPendingRaw += amt;
      else if (leg.book === 'card_posted') userCardPostedRaw += amt;
      else if (leg.book === 'fees') userFeesRaw += amt;
    }
  }
  const pendingHolds = Math.max(0, userCardPendingRaw);
  const netClientLiability = Math.max(0, -(userDueRaw + userCardPendingRaw + userCardPostedRaw + userFeesRaw));
  const solanaAddress = getAdminSolanaKeypair()?.publicKey.toBase58();
  if (!solanaAddress) throw new Error('Tesouraria Solana não configurada.');
  const initialPolicyState = await readTreasurySnapshot(solanaAddress);
  const baseFreeCushion = initialPolicyState.snapshot.rainSpendingPowerUsd!;

  const tronKey = getAdminTronKey();
  const tronBal = await getTronBalance(tronKey.address);

  const solKeypair = getAdminSolanaKeypair();
  const solConnection = getSolanaConnection();
  let solBalance = 0;
  let solUsdt = 0;
  if (solKeypair) {
    solBalance = (await solConnection.getBalance(solKeypair.publicKey)) / 1e9;
    try {
      const ata = await getAssociatedTokenAddress(new PublicKey(SOLANA_USDT_MINT), solKeypair.publicKey);
      const acc = await getAccount(solConnection, ata);
      solUsdt = Number(acc.amount) / 1_000_000;
    } catch {
      solUsdt = 0;
    }
  }

  const now = Date.now();

  // 1. Auto-abastecimento de Gás Solana (SOL < 0.05)
  const lastSolGas = recentRuns.find(r => r.externalTxId.startsWith('autopilot_sol_'));
  const solGasCooldownOk = !lastSolGas || now - new Date(lastSolGas.timestamp).getTime() >= GAS_COOLDOWN_MS;
  if (solKeypair && solBalance < platformSettings.treasury.solGasTrigger && solBalance >= 0.003 && solUsdt >= 12 && solGasCooldownOk) {
    try {
      const swapUsdt = 10;
      const quoteUrl = `https://lite-api.jup.ag/swap/v1/quote?inputMint=${SOLANA_USDT_MINT}&outputMint=${SOL_NATIVE_MINT}&amount=${swapUsdt * 1_000_000}&slippageBps=100`;
      const qRes = await fetch(quoteUrl, { signal: AbortSignal.timeout(10000) });
      const qData = await qRes.json();
      if (qRes.ok && qData.outAmount) {
        const sRes = await fetch('https://lite-api.jup.ag/swap/v1/swap', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            quoteResponse: qData,
            userPublicKey: solKeypair.publicKey.toBase58(),
            wrapAndUnwrapSol: true,
            dynamicComputeUnitLimit: true,
            prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 1_000_000, priorityLevel: 'high' } },
          }),
          signal: AbortSignal.timeout(12000),
        });
        const sData = await sRes.json();
        if (sRes.ok && sData.swapTransaction) {
          let liquidity: any = null;
          try { liquidity = await prepareTreasuryQuote(solanaAddress, 'solana', swapUsdt, Number(qData.outAmount) / 1e9, 'sol'); } catch {}
          const vtx = VersionedTransaction.deserialize(Buffer.from(sData.swapTransaction, 'base64'));
          const bh = await solConnection.getLatestBlockhash('confirmed');
          vtx.message.recentBlockhash = bh.blockhash;
          vtx.sign([solKeypair]);
          await markTreasuryBroadcast(swapUsdt);
          const sig = await solConnection.sendRawTransaction(vtx.serialize(), { skipPreflight: false, maxRetries: 3 });
          const confirmed = await solConnection.confirmTransaction({ signature: sig, blockhash: bh.blockhash, lastValidBlockHeight: bh.lastValidBlockHeight }, 'confirmed');
          if (confirmed.value.err) throw new Error('Transação Solana não confirmada com sucesso.');
          if (liquidity) await recordTreasuryExecution(sig, liquidity);
          else await recordManualAdminExecution(sig, { autopilot: true, type: 'sol_gas', swapUsdt });
          const estSol = Number(qData.outAmount) / 1e9;
          await createJournalEntry(
            `[AUTOPILOT] Compra automática de gás SOL ($${swapUsdt} USDT → +${estSol.toFixed(4)} SOL)`,
            [{ accountId: 'treasury', book: 'treasury_cash', amount: 0 }],
            `autopilot_sol_${now}`
          ).catch(() => {});
          solUsdt -= swapUsdt;
          solBalance += estSol;
          const link = `https://solscan.io/tx/${sig}`;
          actions.push({ type: 'sol_gas', status: 'executed', detail: `$${swapUsdt} USDT → +${estSol.toFixed(4)} SOL`, link });
          await notifyAdminUrgentAlert(
            'Piloto Automático: Gás SOL reabastecido',
            `Trigger: ${triggerReason}\nSwap: <b>$${swapUsdt} USDT → +${estSol.toFixed(4)} SOL</b>\n<a href="${link}">Ver no Solscan</a>`
          );
        }
      }
    } catch (err: any) {
      actions.push({ type: 'sol_gas', status: 'error', detail: err?.message || 'Erro no swap SOL' });
    }
  }

  if (actions.some(a => a.status === 'error')) return { ok: false, triggerReason, actions };

  // 2. Auto-abastecimento de Gás TRON (TRX < 60 e >= 25)
  const simpleSwapKey = (process.env.SIMPLESWAP_API_KEY || '').trim();
  const lastTrxGas = recentRuns.find(r => r.externalTxId.startsWith('autopilot_trx_'));
  const trxGasCooldownOk = !lastTrxGas || now - new Date(lastTrxGas.timestamp).getTime() >= GAS_COOLDOWN_MS;
  if (tronBal.trx < 15) {
    await notifyAdminLowGasAlert('TRON', tronBal.trx, 'TRX', tronKey.address, true, 'Piloto automático não consegue enviar USDT sem TRX >= 15').catch(() => {});
  } else if (simpleSwapKey && tronBal.trx < platformSettings.treasury.trxGasTrigger && tronBal.trx >= 25 && tronBal.usdt >= 25 && trxGasCooldownOk) {
    try {
      const swapUsdt = 20;
      const createRes = await fetch(`https://api.simpleswap.io/create_exchange?api_key=${encodeURIComponent(simpleSwapKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fixed: false,
          currency_from: 'usdttrc20',
          currency_to: 'trx',
          amount: String(swapUsdt),
          address_to: tronKey.address,
          user_refund_address: tronKey.address,
        }),
        signal: AbortSignal.timeout(20000),
      });
      const exchange = await createRes.json();
      if (createRes.ok && exchange?.address_from && exchange?.id) {
        let liquidity: any = null;
        try { liquidity = await prepareTreasuryQuote(solanaAddress, 'tron', swapUsdt, Number(exchange.amount_to), 'trx'); } catch {}
        await markTreasuryBroadcast(swapUsdt);
        const sendRes = await sendTronUsdt({
          toAddress: exchange.address_from,
          amount: swapUsdt,
          privateKeyHex: tronKey.privateKeyHex,
          minTrxRequired: 15,
          sourceLabel: 'Piloto Automático (Gás TRX)',
        });
        if (!sendRes.success || !sendRes.txHash) throw new Error(sendRes.error || 'Envio TRON não confirmado.');
        if (sendRes.success && sendRes.txHash) {
          await confirmTreasuryTron(sendRes.txHash);
          if (liquidity) await recordTreasuryExecution(sendRes.txHash, liquidity);
          else await recordManualAdminExecution(sendRes.txHash, { autopilot: true, type: 'tron_gas', swapUsdt, orderId: exchange.id });
          await createJournalEntry(
            `[AUTOPILOT] Compra automática de gás TRX ($${swapUsdt} USDT → ~${exchange.amount_to || '?'} TRX)`,
            [{ accountId: 'treasury', book: 'treasury_cash', amount: 0 }],
            `autopilot_trx_${now}`
          ).catch(() => {});
          tronBal.usdt -= swapUsdt;
          const link = `https://simpleswap.io/exchange?id=${exchange.id}`;
          actions.push({ type: 'tron_gas', status: 'executed', detail: `$${swapUsdt} USDT → ~${exchange.amount_to || '?'} TRX`, link });
          await notifyAdminUrgentAlert(
            'Piloto Automático: Gás TRX reabastecido',
            `Trigger: ${triggerReason}\nSwap: <b>$${swapUsdt} USDT → ~${exchange.amount_to || '?'} TRX</b>\n<a href="${link}">Acompanhar SimpleSwap</a>`
          );
        }
      }
    } catch (err: any) {
      actions.push({ type: 'tron_gas', status: 'error', detail: err?.message || 'Erro no swap TRX' });
    }
  }

  if (actions.some(a => a.status === 'error')) return { ok: false, triggerReason, actions };

  // 3. Auto-abastecimento de Colateral Base (Rain) quando folga livre < gatilho configurado ($500)
  const refillState = await readTreasurySnapshot(solanaAddress);
  const refillAnalysis = calculateLiquidity(refillState.snapshot, refillState.policy);
  const liveSpendingPower = refillState.snapshot.rainSpendingPowerUsd ?? baseFreeCushion;
  const baseTriggerDeficit = Math.max(0, BASE_MIN_CUSHION_USD - liveSpendingPower);
  if (baseTriggerDeficit > 0 || (refillAnalysis.collateralShortfallUsd !== null && refillAnalysis.collateralShortfallUsd > 0)) {
    const lastBaseRun = recentRuns.find(r => r.externalTxId.startsWith('autopilot_base_'));
    const baseCooldownOk = !lastBaseRun || now - new Date(lastBaseRun.timestamp).getTime() >= BASE_COOLDOWN_MS;
    const runs24h = recentRuns.filter(
      r => r.externalTxId.startsWith('autopilot_base_') && now - new Date(r.timestamp).getTime() < 24 * 60 * 60 * 1000
    );
    const spent24h = runs24h.reduce((acc, r) => {
      const m = r.description.match(/AUTOPILOT_USD:(\d+(?:\.\d+)?)/);
      return acc + (m ? Number(m[1]) : BASE_REFILL_USD);
    }, 0);

    // Respeita a reserva mínima de saques configurada pelo Admin (padrão 30%) em vez de travar em 110%
    const minCashReserveUsd = refillState.snapshot.withdrawalLiabilityUsd * (platformSettings.treasury.minWithdrawalReservePct / 100);
    const availableVaultsUsdt = refillState.snapshot.solanaUsdt + refillState.snapshot.tronUsdt;
    const headroomAboveMinReserve = Math.max(0, availableVaultsUsdt - minCashReserveUsd - refillState.snapshot.pendingObligationsUsd);
    const desiredRefillUsd = Math.max(BASE_REFILL_USD, Math.ceil(refillAnalysis.collateralShortfallUsd || baseTriggerDeficit));
    const remainingDailyCap = Math.max(0, BASE_DAILY_CAP_USD - spent24h);
    const refillUsd = Math.floor(Math.min(desiredRefillUsd, headroomAboveMinReserve, remainingDailyCap) * 100) / 100;

    const lastAlertRun = recentRuns.find(r => r.externalTxId.startsWith('autopilot_alert_'));
    const canSendAlert = !lastAlertRun || now - new Date(lastAlertRun.timestamp).getTime() >= GAS_COOLDOWN_MS;
    const alertAndLogSkip = async (status: string, reasonText: string) => {
      actions.push({ type: 'base_collateral', status, detail: reasonText });
      await createJournalEntry(
        `[AUTOPILOT] Colateral Base em $${liveSpendingPower.toFixed(2)} (< $${BASE_MIN_CUSHION_USD}) — ${reasonText}`,
        [{ accountId: 'treasury', book: 'treasury_cash', amount: 0 }],
        `autopilot_skip_${Math.floor(now / 60000)}`
      ).catch(() => {});
      if (canSendAlert) {
        await createJournalEntry(
          `[AUTOPILOT] Alerta enviado: ${reasonText}`,
          [{ accountId: 'treasury', book: 'treasury_cash', amount: 0 }],
          `autopilot_alert_${now}`
        ).catch(() => {});
        await notifyAdminUrgentAlert(
          'Piloto Automático: Colateral Base baixo sem reposição',
          `Trigger: ${triggerReason}\nSpending Power Rain: <b>$${liveSpendingPower.toFixed(2)}</b> (gatilho $${BASE_MIN_CUSHION_USD})\nMotivo: ${reasonText}\nTRON: $${tronBal.usdt.toFixed(2)} USDT · ${tronBal.trx.toFixed(1)} TRX\nSolana: $${solUsdt.toFixed(2)} USDT · ${solBalance.toFixed(4)} SOL`
        ).catch(() => {});
      }
    };

    if (!baseCooldownOk) {
      actions.push({ type: 'base_collateral', status: 'skipped_cooldown', detail: 'Aguardando confirmação da última ponte (cooldown 15 min).' });
    } else if (remainingDailyCap < 12) {
      await alertAndLogSkip('skipped_daily_cap', `Teto diário de $${BASE_DAILY_CAP_USD} atingido ($${spent24h.toFixed(2)} usados hoje).`);
    } else if (refillUsd < 12) {
      await alertAndLogSkip('skipped_liquidity', `Caixa livre acima da reserva mínima (${platformSettings.treasury.minWithdrawalReservePct}% = $${minCashReserveUsd.toFixed(2)}) é de $${headroomAboveMinReserve.toFixed(2)} (< $12).`);
    } else if (solKeypair && solUsdt >= refillUsd + 1 && solBalance >= 0.025) {
      try {
        const dlnParams = new URLSearchParams({
          srcChainId: '7565164',
          srcChainTokenIn: SOLANA_USDT_MINT,
          srcChainTokenInAmount: String(Math.round(refillUsd * 1_000_000)),
          dstChainId: '8453',
          dstChainTokenOut: BASE_USDC_ADDRESS,
          dstChainTokenOutAmount: 'auto',
          dstChainTokenOutRecipient: baseRecipient,
          senderAddress: solKeypair.publicKey.toBase58(),
          srcChainOrderAuthorityAddress: solKeypair.publicKey.toBase58(),
          dstChainOrderAuthorityAddress: baseRecipient,
          prependOperatingExpenses: 'true',
        });
        const dlnRes = await fetch(`https://dln.debridge.finance/v1.0/dln/order/create-tx?${dlnParams.toString()}`, {
          signal: AbortSignal.timeout(12000),
        });
        const dlnData = await dlnRes.json();
        if (!dlnRes.ok || !dlnData.tx?.data) throw new Error(dlnData?.errorMessage || 'Falha ao cotar deBridge DLN.');
        let liquidity: any = null;
        try { liquidity = await prepareTreasuryQuote(solanaAddress, 'solana', refillUsd, Number(dlnData.estimation?.dstChainTokenOut?.amount) / 1e6, 'usdc', Number(dlnData.fixFee || 0) / 1e9); } catch {}
        const cleanHex = String(dlnData.tx.data).replace(/^0x/i, '');
        const vtx = VersionedTransaction.deserialize(Buffer.from(cleanHex, 'hex'));
        const bh = await solConnection.getLatestBlockhash('confirmed');
        vtx.message.recentBlockhash = bh.blockhash;
        vtx.sign([solKeypair]);
        await markTreasuryBroadcast(refillUsd);
        const sig = await solConnection.sendRawTransaction(vtx.serialize(), { skipPreflight: false, maxRetries: 3 });
        const confirmed = await solConnection.confirmTransaction({ signature: sig, blockhash: bh.blockhash, lastValidBlockHeight: bh.lastValidBlockHeight }, 'confirmed');
        if (confirmed.value.err) throw new Error('Transação Solana não confirmada com sucesso.');
        if (liquidity) await recordTreasuryExecution(sig, liquidity);
        else await recordManualAdminExecution(sig, { autopilot: true, type: 'base_collateral_solana', refillUsd });
        const estUsdc = Number(dlnData.estimation?.dstChainTokenOut?.amount || 0) / 1_000_000;
        await createJournalEntry(
          `[AUTOPILOT_USD:${refillUsd}] Reforço automático Colateral Base via Solana ($${refillUsd} USDT → ~${estUsdc.toFixed(2)} USDC)`,
          [{ accountId: 'treasury', book: 'treasury_cash', amount: 0 }],
          `autopilot_base_${now}`
        ).catch(() => {});
        const link = dlnData.orderId ? `https://app.debridge.finance/order?orderId=${dlnData.orderId}` : `https://solscan.io/tx/${sig}`;
        actions.push({ type: 'base_collateral', status: 'executed', detail: `Solana → Base: $${refillUsd} USDT → ~${estUsdc.toFixed(2)} USDC`, link });
        await notifyAdminUrgentAlert(
          'Piloto Automático: Colateral Base reforçado (Solana)',
          `Trigger: ${triggerReason}\nFolga anterior: <b>$${liveSpendingPower.toFixed(2)}</b>\nEnviado: <b>$${refillUsd} USDT → ~${estUsdc.toFixed(2)} USDC</b>\n<a href="${link}">Acompanhar na deBridge</a>`
        );
      } catch (err: any) {
        await alertAndLogSkip('error', `Erro Solana → Base: ${err?.message || 'Erro deBridge'}`);
      }
    } else if (simpleSwapKey && tronBal.usdt >= refillUsd + 1 && tronBal.trx >= 15) {
      try {
        const createRes = await fetch(`https://api.simpleswap.io/create_exchange?api_key=${encodeURIComponent(simpleSwapKey)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fixed: false,
            currency_from: 'usdttrc20',
            currency_to: 'usdcbase',
            amount: String(refillUsd),
            address_to: baseRecipient,
            user_refund_address: tronKey.address,
          }),
          signal: AbortSignal.timeout(20000),
        });
        const exchange = await createRes.json();
        if (!createRes.ok || !exchange?.address_from || !exchange?.id) throw new Error(exchange?.description || exchange?.message || 'Falha ao criar ordem SimpleSwap.');
        let liquidity: any = null;
        try { liquidity = await prepareTreasuryQuote(solanaAddress, 'tron', refillUsd, Number(exchange.amount_to), 'usdc'); } catch {}
        await markTreasuryBroadcast(refillUsd);
        const sendRes = await sendTronUsdt({
          toAddress: exchange.address_from,
          amount: refillUsd,
          privateKeyHex: tronKey.privateKeyHex,
          minTrxRequired: 15,
          sourceLabel: 'Piloto Automático (Colateral Base)',
        });
        if (!sendRes.success || !sendRes.txHash) throw new Error(sendRes.error || 'Envio TRON não confirmado.');
        await confirmTreasuryTron(sendRes.txHash);
        if (liquidity) await recordTreasuryExecution(sendRes.txHash, liquidity);
        else await recordManualAdminExecution(sendRes.txHash, { autopilot: true, type: 'base_collateral_tron', refillUsd, orderId: exchange.id });
        await createJournalEntry(
          `[AUTOPILOT_USD:${refillUsd}] Reforço automático Colateral Base via TRON ($${refillUsd} USDT → ~${exchange.amount_to || '?'} USDC)`,
          [{ accountId: 'treasury', book: 'treasury_cash', amount: 0 }],
          `autopilot_base_${now}`
        ).catch(() => {});
        const link = `https://simpleswap.io/exchange?id=${exchange.id}`;
        actions.push({ type: 'base_collateral', status: 'executed', detail: `TRON → Base: $${refillUsd} USDT → ~${exchange.amount_to || '?'} USDC`, link });
        await notifyAdminUrgentAlert(
          'Piloto Automático: Colateral Base reforçado (TRON)',
          `Trigger: ${triggerReason}\nFolga anterior: <b>$${liveSpendingPower.toFixed(2)}</b>\nEnviado: <b>$${refillUsd} USDT → ~${exchange.amount_to || '?'} USDC</b>\n<a href="${link}">Acompanhar SimpleSwap</a>`
        );
      } catch (err: any) {
        await alertAndLogSkip('error', `Erro TRON → Base: ${err?.message || 'Erro SimpleSwap Base'}`);
      }
    } else {
      await alertAndLogSkip(
        'skipped_no_source',
        `Precisa de $${refillUsd.toFixed(2)} + gás (Solana: $${solUsdt.toFixed(2)} / ${solBalance.toFixed(4)} SOL · TRON: $${tronBal.usdt.toFixed(2)} / ${tronBal.trx.toFixed(1)} TRX).`
      );
    }
  }

  return {
    ok: true,
    triggerReason,
    snapshot: {
      baseTotalUsd: Number(baseTotalUsd.toFixed(2)),
      pendingHolds: Number(pendingHolds.toFixed(2)),
      baseFreeCushion: Number(baseFreeCushion.toFixed(2)),
      solBalance: Number(solBalance.toFixed(4)),
      solUsdt: Number(solUsdt.toFixed(2)),
      tronTrx: Number(tronBal.trx.toFixed(2)),
      tronUsdt: Number(tronBal.usdt.toFixed(2)),
    },
    actions,
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (applyCors(req, res)) return;

  const cronSecret = process.env.CRON_SECRET || '';
  const authHeader = String(req.headers.authorization || '').trim();
  const querySecret = String(req.query.secret || '').trim();
  const isCronAuthorized = !!cronSecret && (authHeader === `Bearer ${cronSecret}` || querySecret === cronSecret);

  if (!isCronAuthorized) {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
  }

  try {
    const result = await runTreasuryAutopilot(isCronAuthorized ? 'cron' : 'admin_manual');
    return res.status(200).json(result);
  } catch (err: any) {
    console.error('[Treasury Autopilot] Erro:', err);
    return res.status(500).json({ error: err?.message || 'Falha no piloto automático da tesouraria.' });
  }
}
