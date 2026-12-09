import { calculateLiquidity, resolveLiquidityPolicy, DEFAULT_LIQUIDITY_POLICY, type LiquidityPolicy } from './liquidityPolicy.js';
/**
 * Single Source of Truth for Multichain Treasury, Ledger & Collateral Reconciliation.
 *
 * Accounting conventions in the double-entry ledger:
 * - `user_*` `due`: negative when owed to clients (deposits < 0, withdrawals > 0)
 * - `user_*` `card_pending`: positive when holds are active (includes merchant hold + 1% hold fee)
 * - `user_*` `card_posted`: positive for settled card purchases (net of refunds)
 * - `user_*` `fees`: positive for realized fees (withdrawal fees + settled card fees + direct fee charges)
 * - `processor` `processor_auth`: negative for active merchant hold obligations (excludes 1% platform fee)
 * - `processor` `processor_cash`: negative for settled merchant payouts (net of refunds)
 * - `treasury` `treasury_cash`: positive for net deposits minus withdrawals
 * - `treasury` `fees`: negative for total earned + pending-hold fees
 */

export const GAS_THRESHOLDS = {
  TRX_MIN_OPERATIONAL: 15, // Hard minimum required by sendTronUsdt in api/tron-service.ts
  TRX_TARGET_RESERVE: 60,  // Recommended operational reserve for sweeps & withdrawals
  SOL_GAS_RESERVE: 0.02,   // Technical SOL reserve excluded from free SOL liquidity
  SOL_MIN_CRITICAL: 0.015, // Critical alert threshold in Treasury panel
  SOL_TARGET_RESERVE: 0.05 // Recommended operational reserve for checklist
} as const;

export const COLLATERAL_TARGET_MULTIPLE = DEFAULT_LIQUIDITY_POLICY.collateralTargetMultiple;
export const WITHDRAWAL_BUFFER_RATIO = DEFAULT_LIQUIDITY_POLICY.idealWithdrawalReservePct / 100 - 1; // 10% operational buffer (110% total coverage target)
export const QUOTE_STALE_MS = 120_000;       // 2 minutes

export interface LedgerLegInput {
  accountId: string;
  book: string;
  amount: number;
}

export interface JournalEntryInput {
  id: string;
  timestamp: string;
  description: string;
  externalTxId?: string;
  entries?: LedgerLegInput[];
}

export interface VaultTronInput {
  usdt: number;
  trx: number;
  loaded: boolean;
  error?: string | null;
}

export interface VaultSolanaInput {
  usdt: number;
  sol: number;
  loaded: boolean;
  error?: string | null;
}

export interface VaultBaseCollateralInput {
  address?: string;
  usdc: number;
  usdt: number;
  totalUsd: number;
  loaded: boolean;
  error?: string | null;
}

export interface SolQuoteInput {
  price: number | null;
  source?: string;
  timestamp?: number;
  isFresh?: boolean;
  error?: string | null;
}

export interface LedgerSummary {
  treasuryCash: number;
  processorCash: number;
  processorAuth: number;
  realizedFees: number;
  pendingHoldFees: number;
  due: number;
  cardPending: number;
  cardPosted: number;
  netClientLiabilityRaw: number;
  netClientLiability: number;
  totalClientCommitment: number;
  /** Legacy compatibility alias for realizedFees */
  fees: number;
}

export type GasStatus = 'OK' | 'REPOR_GAS' | 'CRITICO' | 'PENDENTE';
export type RuleStatus = 'APROVADO' | 'ACEITAVEL' | 'ATENCAO' | 'REFORCAR' | 'BAIXO' | 'REPOR_GAS' | 'CRITICO' | 'SEM_HOLDS' | 'PENDENTE';

export interface TreasuryReconciliation {
  ledger: LedgerSummary;
  usersAvailableSum: number | null;
  ledgerUsersDiscrepancy: number | null;
  hasLedgerUsersMismatch: boolean;

  // Data completeness & quote validity
  hasValidQuote: boolean;
  isQuoteStale: boolean;
  hasWithdrawalLiquidityData: boolean;
  hasCollateralData: boolean;
  hasSolvencyData: boolean;

  // Vault 1: TRON
  tronUsdt: number;
  tronTrx: number;
  tronOperationalForWithdrawals: boolean;
  tronSharePct: number;

  // Vault 2: Solana
  solanaUsdt: number;
  solHoldings: number;
  solGasReserve: number;
  solNetAvailable: number;
  solValueUsdt: number | null;
  solNetValueUsdt: number | null;
  solGasReserveUsd: number | null;
  solExposurePct: number;
  solanaSharePct: number;

  // Vault 3: Base Collateral (Rain/Visa)
  baseCollateralUsd: number;
  coveredHolds: number;
  activeMerchantHolds: number;
  collateralCushion: number | null;
  collateralCoveragePct: number | null;
  collateralMultiple: number | null;
  collateralShortfallToTarget: number | null;

  // Withdrawal Liquidity (Vaults 1 + 2 USDT ONLY — never includes Base Collateral or SOL)
  totalOnChainUsdt: number | null;
  withdrawalCoveragePct: number | null;
  withdrawalSurplus: number | null;
  operationalSafetyBuffer: number;
  requiredUsdtWithBuffer: number;
  safeTransferableUsdt: number | null;
  strongerNetwork: 'TRON' | 'Solana';
  strongerNetworkFull: 'TRON (TRC-20)' | 'Solana (SPL)';
  strongerBalance: number;
  strongerPct: number;

  // Global Solvency (All 3 Vaults)
  totalTreasuryEquity: number | null;
  patrimonialCoveragePct: number | null;
  globalTreasuryEquity: number | null;
  globalTreasuryEquityNetOfGas: number | null;
  globalCoveragePct: number | null;
  globalDiff: number | null;
  /** Exact reconciliation check: globalDiff - (withdrawalSurplus + collateralCushion + solValueUsdt) */
  reconciliationResidual: number | null;

  // Card TPV
  cardTpV: number;

  // Checklist statuses (single source of truth for UI + PDF)
  rules: {
    solvencyStatus: RuleStatus;
    collateralStatus: RuleStatus;
    withdrawalLiquidityStatus: RuleStatus;
    gasStatus: GasStatus;
  };
}

function safeFinite(n: number | null | undefined): number {
  return typeof n === 'number' && Number.isFinite(n) ? n : 0;
}

/**
 * Aggregates all double-entry journal legs without premature rounding or sign-masking Math.abs.
 */
export function computeLedgerSummary(journalEntries: JournalEntryInput[]): LedgerSummary {
  let treasuryCash = 0;
  let processorCash = 0;
  let processorAuth = 0;
  let treasuryFees = 0;
  let userDueRaw = 0;
  let userCardPendingRaw = 0;
  let userCardPostedRaw = 0;
  let userFeesRaw = 0;

  for (const je of journalEntries || []) {
    for (const leg of je.entries || []) {
      const amount = Number(leg.amount);
      if (!Number.isFinite(amount)) continue;

      if (leg.accountId === 'treasury' || leg.accountId === 'platform') {
        if (leg.book === 'treasury_cash') treasuryCash += amount;
        else if (leg.book === 'fees') treasuryFees += amount;
      } else if (leg.accountId === 'processor') {
        if (leg.book === 'processor_cash') processorCash += amount;
        else if (leg.book === 'processor_auth') processorAuth += amount;
      } else if (leg.accountId?.startsWith('user_')) {
        if (leg.book === 'due') userDueRaw += amount;
        else if (leg.book === 'card_pending') userCardPendingRaw += amount;
        else if (leg.book === 'card_posted') userCardPostedRaw += amount;
        else if (leg.book === 'fees') userFeesRaw += amount;
      }
    }
  }

  // User liability balances in natural positive magnitude (preserving sign correctness)
  const due = -userDueRaw;
  const cardPending = Math.max(0, userCardPendingRaw);
  const cardPosted = Math.max(0, userCardPostedRaw);
  const realizedFees = Math.max(0, userFeesRaw);

  // Active merchant holds from processor_auth (if present), plus any pending 1% hold fees
  const activeMerchantHolds = Math.max(0, -processorAuth);
  const totalTreasuryFees = Math.max(0, -treasuryFees);
  const pendingHoldFees = Math.max(0, totalTreasuryFees - realizedFees);

  // Exact aggregate available balance across all user_* accounts:
  // available = -(due_raw + card_pending_raw + card_posted_raw + fees_raw)
  const netClientLiabilityRaw = -(userDueRaw + userCardPendingRaw + userCardPostedRaw + userFeesRaw);
  const netClientLiability = Math.max(0, netClientLiabilityRaw);
  const totalClientCommitment = netClientLiability + cardPending;

  return {
    treasuryCash,
    processorCash: -processorCash,
    processorAuth: activeMerchantHolds,
    realizedFees,
    pendingHoldFees,
    due,
    cardPending,
    cardPosted,
    netClientLiabilityRaw,
    netClientLiability,
    totalClientCommitment,
    fees: totalTreasuryFees
  };
}

/**
 * Computes all treasury, liquidity, solvency, collateral, and checklist metrics
 * from a single normalized state without silent fallbacks or premature rounding.
 */
export function computeTreasuryReconciliation(params: {
  journalEntries: JournalEntryInput[];
  usersAvailableSum?: number | null;
  tron: VaultTronInput;
  solana: VaultSolanaInput;
  baseCollateral: VaultBaseCollateralInput;
  solQuote: SolQuoteInput | null;
  nowMs?: number;
  liquidityPolicy?: Partial<LiquidityPolicy>;
}): TreasuryReconciliation {
  const { journalEntries, usersAvailableSum = null, tron, solana, baseCollateral, solQuote } = params;
  const nowMs = params.nowMs ?? Date.now();

  const policy = resolveLiquidityPolicy(params.liquidityPolicy);
  const ledger = computeLedgerSummary(journalEntries);

  const ledgerUsersDiscrepancy =
    usersAvailableSum !== null && Number.isFinite(usersAvailableSum)
      ? ledger.netClientLiabilityRaw - usersAvailableSum
      : null;
  const hasLedgerUsersMismatch =
    ledgerUsersDiscrepancy !== null && Math.abs(ledgerUsersDiscrepancy) > 0.02;

  // Quote validation
  const quotePrice = solQuote?.price ?? null;
  const hasValidQuote =
    quotePrice !== null && typeof quotePrice === 'number' && Number.isFinite(quotePrice) && quotePrice > 0;
  const quoteAgeMs = solQuote?.timestamp ? nowMs - solQuote.timestamp : 0;
  const isQuoteStale =
    hasValidQuote && (solQuote?.isFresh === false || (!!solQuote?.timestamp && quoteAgeMs > QUOTE_STALE_MS));

  const hasWithdrawalLiquidityData = tron.loaded && solana.loaded;
  const hasCollateralData = baseCollateral.loaded;
  const hasSolvencyData = tron.loaded && solana.loaded && baseCollateral.loaded && hasValidQuote;

  // Vault 1: TRON
  const tronUsdt = tron.loaded ? Math.max(0, safeFinite(tron.usdt)) : 0;
  const tronTrx = tron.loaded ? Math.max(0, safeFinite(tron.trx)) : 0;
  const tronOperationalForWithdrawals = tron.loaded && tronTrx >= GAS_THRESHOLDS.TRX_MIN_OPERATIONAL;

  // Vault 2: Solana
  const solanaUsdt = solana.loaded ? Math.max(0, safeFinite(solana.usdt)) : 0;
  const solHoldings = solana.loaded ? Math.max(0, safeFinite(solana.sol)) : 0;
  const solGasReserve = GAS_THRESHOLDS.SOL_GAS_RESERVE;
  const solNetAvailable = Math.max(0, solHoldings - solGasReserve);

  const solValueUsdt = hasValidQuote && solana.loaded ? solHoldings * quotePrice! : null;
  const solNetValueUsdt = hasValidQuote && solana.loaded ? solNetAvailable * quotePrice! : null;
  const solGasReserveUsd = hasValidQuote ? solGasReserve * quotePrice! : null;

  // Withdrawal Liquidity (STRICTLY Vault 1 + Vault 2 USDT)
  const totalOnChainUsdt = hasWithdrawalLiquidityData ? tronUsdt + solanaUsdt : null;
  const tronSharePct = totalOnChainUsdt && totalOnChainUsdt > 0 ? (tronUsdt / totalOnChainUsdt) * 100 : 0;
  const solanaSharePct = totalOnChainUsdt && totalOnChainUsdt > 0 ? (solanaUsdt / totalOnChainUsdt) * 100 : 0;

  const strongerNetwork: 'TRON' | 'Solana' = tronUsdt >= solanaUsdt ? 'TRON' : 'Solana';
  const strongerNetworkFull = strongerNetwork === 'TRON' ? 'TRON (TRC-20)' : 'Solana (SPL)';
  const strongerBalance = Math.max(tronUsdt, solanaUsdt);
  const strongerPct = totalOnChainUsdt && totalOnChainUsdt > 0 ? (strongerBalance / totalOnChainUsdt) * 100 : 0;

  const withdrawalCoveragePct =
    totalOnChainUsdt === null
      ? null
      : ledger.netClientLiability > 0
        ? (totalOnChainUsdt / ledger.netClientLiability) * 100
        : 100;

  const withdrawalSurplus =
    totalOnChainUsdt !== null ? totalOnChainUsdt - ledger.netClientLiability : null;

  const sharedLiquidity = calculateLiquidity({
    timestamp: nowMs, complete: hasWithdrawalLiquidityData && hasCollateralData && hasValidQuote,
    solanaUsdt, tronUsdt, solanaOperational: true, tronOperational: true,
    withdrawalLiabilityUsd: ledger.netClientLiability, pendingObligationsUsd: 0,
    baseCollateralUsd: baseCollateral.totalUsd, visaObligationsUsd: ledger.cardPending,
    otherAssetsUsd: solValueUsdt ?? 0, rainSpendingPowerUsd: null, rainPendingChargesUsd: null,
    redemption: { verified: false, availableUsd: 0, settledUsd: 0 },
  }, policy, undefined, nowMs);
  const requiredUsdtWithBuffer = sharedLiquidity.idealReserveUsd;
  const operationalSafetyBuffer = requiredUsdtWithBuffer - ledger.netClientLiability;
  const safeTransferableUsdt = sharedLiquidity.valid ? sharedLiquidity.maxIdealTransferUsd : null;

  // Vault 3: Base Collateral (Rain / Visa)
  const baseCollateralUsd = hasCollateralData ? Math.max(0, safeFinite(baseCollateral.totalUsd)) : 0;
  const coveredHolds = ledger.cardPending;
  const activeMerchantHolds = ledger.processorAuth > 0 ? ledger.processorAuth : ledger.cardPending;

  const collateralCushion = hasCollateralData ? baseCollateralUsd - coveredHolds : null;
  const collateralCoveragePct = !hasCollateralData
    ? null
    : coveredHolds > 0
      ? (baseCollateralUsd / coveredHolds) * 100
      : 100;
  const collateralMultiple = !hasCollateralData
    ? null
    : coveredHolds > 0
      ? baseCollateralUsd / coveredHolds
      : null;
  const collateralShortfallToTarget = hasCollateralData
    ? Math.max(0, coveredHolds * COLLATERAL_TARGET_MULTIPLE - baseCollateralUsd)
    : null;

  // Global Solvency (All 3 Vaults)
  const totalTreasuryEquity =
    hasWithdrawalLiquidityData && solValueUsdt !== null ? totalOnChainUsdt! + solValueUsdt : null;

  const patrimonialCoveragePct =
    totalTreasuryEquity === null
      ? null
      : ledger.due > 0
        ? (totalTreasuryEquity / ledger.due) * 100
        : 100;

  const solExposurePct =
    totalTreasuryEquity && totalTreasuryEquity > 0 && solValueUsdt !== null
      ? (solValueUsdt / totalTreasuryEquity) * 100
      : 0;

  const globalTreasuryEquity = hasSolvencyData ? totalTreasuryEquity! + baseCollateralUsd : null;
  const globalTreasuryEquityNetOfGas =
    hasSolvencyData && solNetValueUsdt !== null ? totalOnChainUsdt! + solNetValueUsdt + baseCollateralUsd : null;

  const globalCoveragePct =
    globalTreasuryEquity === null
      ? null
      : ledger.totalClientCommitment > 0
        ? (globalTreasuryEquity / ledger.totalClientCommitment) * 100
        : 100;

  const globalDiff =
    globalTreasuryEquity !== null ? globalTreasuryEquity - ledger.totalClientCommitment : null;

  const reconciliationResidual =
    globalDiff !== null && withdrawalSurplus !== null && collateralCushion !== null && solValueUsdt !== null
      ? globalDiff - (withdrawalSurplus + collateralCushion + solValueUsdt)
      : null;

  const cardTpV = ledger.cardPosted + ledger.cardPending;

  // Checklist Rules (Single Source of Truth)
  const solvencyStatus: RuleStatus =
    globalCoveragePct === null ? 'PENDENTE' : globalCoveragePct >= 100 ? 'APROVADO' : 'ATENCAO';

  let collateralStatus: RuleStatus = 'PENDENTE';
  if (hasCollateralData) {
    if (coveredHolds === 0) collateralStatus = 'SEM_HOLDS';
    else if (collateralMultiple !== null && collateralMultiple >= COLLATERAL_TARGET_MULTIPLE) collateralStatus = 'APROVADO';
    else collateralStatus = 'REFORCAR';
  }

  let withdrawalLiquidityStatus: RuleStatus = 'PENDENTE';
  if (withdrawalCoveragePct !== null) {
    if (withdrawalCoveragePct >= policy.idealWithdrawalReservePct) withdrawalLiquidityStatus = 'APROVADO';
    else if (withdrawalCoveragePct >= policy.authorizedWithdrawalReservePct) withdrawalLiquidityStatus = 'ACEITAVEL';
    else withdrawalLiquidityStatus = 'BAIXO';
  }

  let gasStatus: GasStatus = 'PENDENTE';
  if (tron.loaded && solana.loaded) {
    if (tronTrx < GAS_THRESHOLDS.TRX_MIN_OPERATIONAL || solHoldings < GAS_THRESHOLDS.SOL_MIN_CRITICAL) {
      gasStatus = 'CRITICO';
    } else if (tronTrx < GAS_THRESHOLDS.TRX_TARGET_RESERVE || solHoldings < GAS_THRESHOLDS.SOL_TARGET_RESERVE) {
      gasStatus = 'REPOR_GAS';
    } else {
      gasStatus = 'OK';
    }
  }

  return {
    ledger,
    usersAvailableSum,
    ledgerUsersDiscrepancy,
    hasLedgerUsersMismatch,
    hasValidQuote,
    isQuoteStale,
    hasWithdrawalLiquidityData,
    hasCollateralData,
    hasSolvencyData,
    tronUsdt,
    tronTrx,
    tronOperationalForWithdrawals,
    tronSharePct,
    solanaUsdt,
    solHoldings,
    solGasReserve,
    solNetAvailable,
    solValueUsdt,
    solNetValueUsdt,
    solGasReserveUsd,
    solExposurePct,
    solanaSharePct,
    baseCollateralUsd,
    coveredHolds,
    activeMerchantHolds,
    collateralCushion,
    collateralCoveragePct,
    collateralMultiple,
    collateralShortfallToTarget,
    totalOnChainUsdt,
    withdrawalCoveragePct,
    withdrawalSurplus,
    operationalSafetyBuffer,
    requiredUsdtWithBuffer,
    safeTransferableUsdt,
    strongerNetwork,
    strongerNetworkFull,
    strongerBalance,
    strongerPct,
    totalTreasuryEquity,
    patrimonialCoveragePct,
    globalTreasuryEquity,
    globalTreasuryEquityNetOfGas,
    globalCoveragePct,
    globalDiff,
    reconciliationResidual,
    cardTpV,
    rules: {
      solvencyStatus,
      collateralStatus,
      withdrawalLiquidityStatus,
      gasStatus
    }
  };
}
