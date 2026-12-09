/** Shared by dashboard, simulation and server execution. Monetary values are USD/USDT.
 * Never round amounts or coverage before validating. Provider fees included in output
 * are not subtracted a second time from cash; extra fees are separate debits.
 */
export const DEFAULT_LIQUIDITY_POLICY = {
  minWithdrawalReservePct: 30,
  authorizedWithdrawalReservePct: 100,
  idealWithdrawalReservePct: 110,
  baseRefillTriggerUsd: 500,
  baseRefillAmountUsd: 400,
  baseRefillDailyCapUsd: 2500,
  collateralTargetMultiple: 1.5,
  snapshotMaxAgeMs: 60_000,
};
export type LiquidityPolicy = typeof DEFAULT_LIQUIDITY_POLICY;
export function resolveLiquidityPolicy(input: Partial<LiquidityPolicy> = {}): LiquidityPolicy {
  const p = { ...DEFAULT_LIQUIDITY_POLICY, ...input };
  for (const key of Object.keys(DEFAULT_LIQUIDITY_POLICY) as (keyof LiquidityPolicy)[]) {
    if (!Number.isFinite(p[key]) || p[key] < 0) throw new Error(`Política inválida: ${key}`);
  }
  // The existing 100% backend safety floor cannot be weakened by a 30% UI setting.
  p.authorizedWithdrawalReservePct = Math.max(100, p.authorizedWithdrawalReservePct, p.minWithdrawalReservePct);
  p.idealWithdrawalReservePct = Math.max(110, p.idealWithdrawalReservePct, p.authorizedWithdrawalReservePct);
  p.collateralTargetMultiple = Math.max(1.5, p.collateralTargetMultiple);
  if (p.snapshotMaxAgeMs <= 0 || p.snapshotMaxAgeMs > 60_000) p.snapshotMaxAgeMs = 60_000;
  return p;
}
export interface LiquiditySnapshot {
  timestamp: number;
  complete: boolean;
  solanaUsdt: number;
  tronUsdt: number;
  solanaGasAvailableUsd?: number;
  tronGasAvailableUsd?: number;
  solanaOperational: boolean;
  tronOperational: boolean;
  withdrawalLiabilityUsd: number;
  pendingObligationsUsd: number; // additional cash obligations, not already in client liability
  baseCollateralUsd: number; // on-chain assets, never immediately withdrawable cash
  visaObligationsUsd: number;
  otherAssetsUsd: number;
  rainSpendingPowerUsd: number | null;
  rainPendingChargesUsd: number | null;
  redemption: { verified: boolean; availableUsd: number; settledUsd: number };
}
export interface TreasuryOperation {
  solanaDebitUsd: number;
  tronDebitUsd: number;
  extraFeesUsd: number; // extra cash expenses, excluding fees already embedded in source amounts
  solanaGasCostUsd?: number;
  tronGasCostUsd?: number;
  nativeFeesUsd: number; // bounded network cost in USD, affects solvency (not USDT cash)
  expectedCreditUsd: number; // net provider output, not liquidity until settled
  quotedAt: number;
  feesVerified: boolean;
}
export const NO_TREASURY_OPERATION: TreasuryOperation = {
  solanaDebitUsd: 0, tronDebitUsd: 0, extraFeesUsd: 0, nativeFeesUsd: 0,
  expectedCreditUsd: 0, quotedAt: 0, feesVerified: true,
};
export function calculateLiquidity(s: LiquiditySnapshot, policyInput: Partial<LiquidityPolicy>, operation = NO_TREASURY_OPERATION, now = Date.now()) {
  const policy = resolveLiquidityPolicy(policyInput);
  const numeric = [s.solanaUsdt, s.tronUsdt, s.withdrawalLiabilityUsd, s.pendingObligationsUsd,
    s.baseCollateralUsd, s.visaObligationsUsd, s.otherAssetsUsd, operation.solanaDebitUsd,
    operation.tronDebitUsd, operation.extraFeesUsd, operation.nativeFeesUsd, operation.expectedCreditUsd,
    operation.solanaGasCostUsd ?? 0, operation.tronGasCostUsd ?? 0, s.solanaGasAvailableUsd ?? 0, s.tronGasAvailableUsd ?? 0];
  const valid = s.complete && numeric.every(v => Number.isFinite(v) && v >= 0)
    && Number.isFinite(s.timestamp) && now >= s.timestamp && now - s.timestamp <= policy.snapshotMaxAgeMs;
  const debit = operation.solanaDebitUsd + operation.tronDebitUsd + operation.extraFeesUsd;
  const moving = debit > 0;
  const immediateCashUsd = (s.solanaOperational ? s.solanaUsdt : 0) + (s.tronOperational ? s.tronUsdt : 0);
  const effectiveCashUsd = immediateCashUsd - s.pendingObligationsUsd;
  const cashAfterUsd = effectiveCashUsd - debit;
  const liability = s.withdrawalLiabilityUsd;
  const minimumReserveUsd = liability * policy.minWithdrawalReservePct / 100;
  const authorizationReserveUsd = liability * policy.authorizedWithdrawalReservePct / 100;
  const idealReserveUsd = liability * policy.idealWithdrawalReservePct / 100;
  const coverage = (cash: number) => liability > 0 ? cash * 100 / liability : null;
  const assetsUsd = s.solanaUsdt + s.tronUsdt + s.baseCollateralUsd + s.otherAssetsUsd;
  const obligationsUsd = liability + s.visaObligationsUsd + s.pendingObligationsUsd;
  const projectedAssetsUsd = assetsUsd - debit - operation.nativeFeesUsd + operation.expectedCreditUsd;
  // Do not count a bridge/gas output as realized assets while it is in transit.
  const settledAssetsAfterUsd = assetsUsd - debit - operation.nativeFeesUsd;
  const errors: string[] = [];
  if (!valid) errors.push('Dados de tesouraria incompletos, inválidos ou vencidos. Atualize.');
  if (moving && (!operation.feesVerified || now - operation.quotedAt > policy.snapshotMaxAgeMs || operation.quotedAt > now)) errors.push('Simule novamente: cotação de taxas ausente ou vencida.');
  if (operation.solanaDebitUsd > s.solanaUsdt || operation.tronDebitUsd > s.tronUsdt) errors.push('Saldo insuficiente na rede de origem.');
  if ((operation.solanaDebitUsd > 0 && !s.solanaOperational) || (operation.tronDebitUsd > 0 && !s.tronOperational)) errors.push('Rede de origem sem gás operacional.');
  if ((operation.solanaGasCostUsd ?? 0) > (s.solanaGasAvailableUsd ?? Infinity) || (operation.tronGasCostUsd ?? 0) > (s.tronGasAvailableUsd ?? Infinity)) errors.push('Gás insuficiente para o custo total do lote e reserva operacional.');
  if (moving && cashAfterUsd * 100 < liability * policy.authorizedWithdrawalReservePct) errors.push(`Cobertura de saques abaixo do piso autorizado de ${policy.authorizedWithdrawalReservePct}%.`);
  if (moving && settledAssetsAfterUsd < obligationsUsd) errors.push('Solvência insuficiente durante a liquidação. Crédito da ponte ainda não está disponível.');
  const solvencyHeadroom = Math.max(0, assetsUsd - obligationsUsd - operation.nativeFeesUsd);
  const maxAuthorizedTransferUsd = valid ? Math.max(0, Math.min(effectiveCashUsd - authorizationReserveUsd - operation.extraFeesUsd, solvencyHeadroom)) : 0;
  const maxIdealTransferUsd = valid ? Math.max(0, Math.min(effectiveCashUsd - idealReserveUsd - operation.extraFeesUsd, solvencyHeadroom)) : 0;
  const hasRain = typeof s.rainSpendingPowerUsd === 'number' && Number.isFinite(s.rainSpendingPowerUsd)
    && typeof s.rainPendingChargesUsd === 'number' && Number.isFinite(s.rainPendingChargesUsd) && s.rainPendingChargesUsd >= 0;
  const targetSpendingPowerUsd = hasRain ? Math.max(policy.baseRefillTriggerUsd, s.rainPendingChargesUsd! * (policy.collateralTargetMultiple - 1)) : null;
  const collateralShortfallUsd = targetSpendingPowerUsd === null ? null : Math.max(0, targetSpendingPowerUsd - s.rainSpendingPowerUsd!);
  const recommendedRefillUsd = valid && collateralShortfallUsd !== null && collateralShortfallUsd > 0
    ? Math.min(collateralShortfallUsd, maxIdealTransferUsd, policy.baseRefillAmountUsd) : 0;
  const redemptionVerified = s.redemption.verified && Number.isFinite(s.redemption.availableUsd) && s.redemption.availableUsd >= 0;
  return { policy, valid, errors, authorized: valid && errors.length === 0, immediateCashUsd, effectiveCashUsd, cashAfterUsd,
    minimumReserveUsd, authorizationReserveUsd, idealReserveUsd,
    coverageCurrentPct: coverage(effectiveCashUsd), coverageAfterPct: coverage(cashAfterUsd),
    belowIdeal: cashAfterUsd * 100 < liability * policy.idealWithdrawalReservePct,
    maxAuthorizedTransferUsd, maxIdealTransferUsd, assetsUsd, obligationsUsd, projectedAssetsUsd, settledAssetsAfterUsd,
    solvencyCurrentPct: obligationsUsd > 0 ? assetsUsd / obligationsUsd * 100 : null,
    solvencyAfterPct: obligationsUsd > 0 ? settledAssetsAfterUsd / obligationsUsd * 100 : null,
    estimatedRouteCostUsd: Math.max(0, operation.solanaDebitUsd + operation.tronDebitUsd - operation.expectedCreditUsd),
    targetSpendingPowerUsd, collateralShortfallUsd, recommendedRefillUsd,
    redeemableCollateralUsd: redemptionVerified ? Math.min(s.baseCollateralUsd, s.redemption.availableUsd) : null,
    // Even verified redeemability is not counted as USDT cash before settlement.
  };
}
