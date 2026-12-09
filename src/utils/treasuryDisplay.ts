import { calculateLiquidity, type LiquidityPolicy, type LiquiditySnapshot } from './liquidityPolicy';

/** Read-only balances survive quote expiry. Never use this view to authorize a transfer. */
export function getTreasuryDisplay(snapshot: LiquiditySnapshot | null, policy: Partial<LiquidityPolicy>, fallback: {
  solanaUsdt: number | null; tronUsdt: number | null; baseCollateralUsd: number | null;
  solanaOperational: boolean; tronOperational: boolean;
}, now = Date.now()) {
  const amount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
  const snapshotUsable = snapshot && [snapshot.solanaUsdt, snapshot.tronUsdt, snapshot.baseCollateralUsd,
    snapshot.otherAssetsUsd, snapshot.withdrawalLiabilityUsd, snapshot.visaObligationsUsd,
    snapshot.pendingObligationsUsd, snapshot.timestamp].every(amount);
  if (snapshotUsable) {
    const analysis = calculateLiquidity(snapshot, policy, undefined, now);
    return { source: 'snapshot' as const, timestamp: snapshot.timestamp,
      cashUsd: analysis.immediateCashUsd, assetsUsd: analysis.assetsUsd,
      obligationsUsd: analysis.obligationsUsd, coveragePct: analysis.coverageCurrentPct,
      solvencyPct: analysis.solvencyCurrentPct,
      surplusUsd: analysis.effectiveCashUsd - snapshot.withdrawalLiabilityUsd,
      equityUsd: analysis.assetsUsd - analysis.obligationsUsd };
  }
  // A Rain/price/policy failure must not hide independently retrieved wallet balances.
  // Without a complete snapshot, do not claim full solvency or compute a transfer limit.
  const walletsKnown = amount(fallback.solanaUsdt) && amount(fallback.tronUsdt);
  const cashUsd = walletsKnown ? (fallback.solanaOperational ? fallback.solanaUsdt! : 0)
    + (fallback.tronOperational ? fallback.tronUsdt! : 0) : null;
  const assetsUsd = walletsKnown && amount(fallback.baseCollateralUsd)
    ? fallback.solanaUsdt! + fallback.tronUsdt! + fallback.baseCollateralUsd : null;
  return { source: 'wallets' as const, timestamp: null, cashUsd, assetsUsd,
    obligationsUsd: null, coveragePct: null, solvencyPct: null, surplusUsd: null, equityUsd: null };
}
