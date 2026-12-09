import test from 'node:test';
import assert from 'node:assert/strict';
import { getTreasuryDisplay } from '../src/utils/treasuryDisplay.ts';
import { calculateLiquidity } from '../src/utils/liquidityPolicy.ts';
const now = 1796310000000;
const snapshot = { timestamp: now, complete: true, solanaUsdt: 1200, tronUsdt: 300,
  solanaOperational: true, tronOperational: true, withdrawalLiabilityUsd: 1000, pendingObligationsUsd: 50,
  baseCollateralUsd: 2000, visaObligationsUsd: 500, otherAssetsUsd: 100,
  rainSpendingPowerUsd: 150, rainPendingChargesUsd: 500,
  redemption: { verified: false, availableUsd: 0, settledUsd: 0 } };
const fallback = { solanaUsdt: 900, tronUsdt: 400, baseCollateralUsd: 2000,
  solanaOperational: true, tronOperational: true };
test('balances remain visible after 60 seconds while transfer authorization expires', () => {
  const fresh = getTreasuryDisplay(snapshot, {}, fallback, now);
  const expired = getTreasuryDisplay(snapshot, {}, fallback, now + 61_000);
  assert.deepEqual(expired, fresh);
  assert.equal(expired.cashUsd, 1500);
  assert.equal(expired.assetsUsd, 3600);
  assert.equal(expired.coveragePct, 145);
  const validation = calculateLiquidity(snapshot, {}, undefined, now + 61_000);
  assert.equal(validation.authorized, false);
  assert.equal(validation.maxAuthorizedTransferUsd, 0);
});
test('refresh failure can invalidate execution without clearing last balances', () => {
  const invalidated = { ...snapshot, complete: false };
  assert.equal(getTreasuryDisplay(invalidated, {}, fallback, now).cashUsd, 1500);
  assert.equal(calculateLiquidity(invalidated, {}, undefined, now).authorized, false);
});
test('initial policy/Rain failure still shows independently loaded wallet balances', () => {
  const view = getTreasuryDisplay(null, {}, fallback, now);
  assert.equal(view.source, 'wallets');
  assert.equal(view.cashUsd, 1300);
  assert.equal(view.assetsUsd, 3300);
  assert.equal(view.solvencyPct, null);
  assert.equal(view.coveragePct, null);
  assert.equal(view.equityUsd, null);
});
test('partial wallet failure is not represented as a zero balance', () => {
  const view = getTreasuryDisplay(null, {}, { ...fallback, tronUsdt: null }, now);
  assert.equal(view.cashUsd, null);
  assert.equal(view.assetsUsd, null);
});
test('non-operational wallet remains an asset but does not count as immediate liquidity', () => {
  const view = getTreasuryDisplay(null, {}, { ...fallback, tronOperational: false }, now);
  assert.equal(view.cashUsd, 900);
  assert.equal(view.assetsUsd, 3300);
});
test('invalid snapshot values never hide valid independent balances behind NaN', () => {
  const view = getTreasuryDisplay({ ...snapshot, otherAssetsUsd: NaN }, {}, fallback, now);
  assert.equal(view.source, 'wallets');
  assert.equal(view.assetsUsd, 3300);
});
