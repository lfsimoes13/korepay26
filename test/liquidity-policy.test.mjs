import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateLiquidity, resolveLiquidityPolicy, NO_TREASURY_OPERATION } from '../src/utils/liquidityPolicy.ts';
const now = 1796310000000;
const snapshot = (cash = 1200) => ({ timestamp: now, complete: true, solanaUsdt: cash, tronUsdt: 0,
  solanaOperational: true, tronOperational: true, withdrawalLiabilityUsd: 1000, pendingObligationsUsd: 0,
  baseCollateralUsd: 2000, visaObligationsUsd: 500, otherAssetsUsd: 100,
  rainSpendingPowerUsd: 150, rainPendingChargesUsd: 500,
  redemption: { verified: false, availableUsd: 0, settledUsd: 0 } });
const op = (amount, overrides = {}) => ({...NO_TREASURY_OPERATION, solanaDebitUsd: amount, expectedCreditUsd: amount - 1, quotedAt: now, ...overrides});
const calc = (s, o=NO_TREASURY_OPERATION, p={}) => calculateLiquidity(s,p,o,now);

test('30% minimum is informational; never authorizes the 70% transfer', () => {
  const r=calc(snapshot(),op(900));
  assert.equal(r.minimumReserveUsd,300); assert.equal(r.coverageAfterPct,30);
  assert.equal(r.authorized,false); assert.equal(r.authorizationReserveUsd,1000);
  assert.equal(r.maxAuthorizedTransferUsd,200); assert.equal(r.maxIdealTransferUsd,100);
});
test('100% exact authorizes; one micro-dollar below blocks before rounding', () => {
  assert.equal(calc(snapshot(),op(200)).authorized,true);
  const r=calc(snapshot(),op(200.000001));
  assert.equal(r.coverageAfterPct.toFixed(2),'100.00'); assert.equal(r.authorized,false);
});
test('110% exact is ideal; below ideal but >=100% remains acceptable', () => {
  const exact=calc(snapshot(),op(100));
  assert.equal(exact.coverageAfterPct,110); assert.equal(exact.belowIdeal,false); assert.equal(exact.authorized,true);
  const below=calc(snapshot(),op(100.000001)); assert.equal(below.belowIdeal,true); assert.equal(below.authorized,true);
});
test('configuration cannot relax the established 100% and 110% floors', () => {
  const p=resolveLiquidityPolicy({minWithdrawalReservePct:30,authorizedWithdrawalReservePct:30,idealWithdrawalReservePct:30});
  assert.equal(p.authorizedWithdrawalReservePct,100); assert.equal(p.idealWithdrawalReservePct,110);
  const strict=calc(snapshot(),op(1),{authorizedWithdrawalReservePct:120,idealWithdrawalReservePct:130}); assert.equal(strict.authorized,false);
  assert.throws(()=>resolveLiquidityPolicy({minWithdrawalReservePct:NaN}));
});
test('cash obligations and extra costs reduce the authorized maximum exactly once', () => {
  const r=calc({...snapshot(),pendingObligationsUsd:50},op(100,{extraFeesUsd:5,expectedCreditUsd:98,nativeFeesUsd:2}));
  assert.equal(r.maxAuthorizedTransferUsd,145); assert.equal(r.cashAfterUsd,1045);
  assert.equal(r.estimatedRouteCostUsd,2); assert.equal(r.projectedAssetsUsd,r.assetsUsd-100-5-2+98);
  assert.equal(calc({...snapshot(),pendingObligationsUsd:50},op(150,{extraFeesUsd:0.000001})).authorized,false);
});
test('bundle validates the sum of debits, not each leg independently', () => {
  const s={...snapshot(600),tronUsdt:600};
  assert.equal(calc(s,op(150)).authorized,true);
  assert.equal(calc(s,op(150,{tronDebitUsd:100})).authorized,false);
  assert.equal(calc({...s,solanaGasAvailableUsd:2},op(20,{solanaGasCostUsd:3,nativeFeesUsd:3})).authorized,false);
});
test('Base collateral and unconfirmed redemption never become immediate cash', () => {
  const s={...snapshot(300),baseCollateralUsd:50000,redemption:{verified:true,availableUsd:20000,settledUsd:0}};
  const r=calc(s,op(1)); assert.equal(r.immediateCashUsd,300); assert.equal(r.authorized,false); assert.equal(r.redeemableCollateralUsd,20000);
  assert.equal(calc({...s,redemption:{verified:false,availableUsd:20000,settledUsd:0}}).redeemableCollateralUsd,null);
});
test('expected bridge output cannot fix insolvency while funds are in transit', () => {
  const s={...snapshot(1200),baseCollateralUsd:0,otherAssetsUsd:0,visaObligationsUsd:150};
  const r=calc(s,op(100,{expectedCreditUsd:100})); assert.equal(r.projectedAssetsUsd,1200);
  assert.equal(r.settledAssetsAfterUsd,1100); assert.equal(r.authorized,false);
});
test('refill recommended only below official spending-power target and with ideal liquidity', () => {
  assert.equal(calc({...snapshot(),rainSpendingPowerUsd:500}).recommendedRefillUsd,0);
  assert.equal(calc({...snapshot(),rainSpendingPowerUsd:501}).recommendedRefillUsd,0);
  assert.equal(calc(snapshot()).recommendedRefillUsd,100);
  assert.equal(calc({...snapshot(1000),rainSpendingPowerUsd:0}).recommendedRefillUsd,0);
  assert.equal(calc({...snapshot(),rainSpendingPowerUsd:null}).recommendedRefillUsd,0);
});
test('incomplete, stale or invalid input never authorizes a transfer', () => {
  for(const s of [{...snapshot(),complete:false},{...snapshot(),timestamp:now-60001},{...snapshot(),solanaUsdt:NaN}]) assert.equal(calc(s,op(1)).authorized,false);
  assert.equal(calc(snapshot(),op(1,{quotedAt:now-60001})).authorized,false);
  assert.equal(calc(snapshot(),op(1,{feesVerified:false})).authorized,false);
});
test('non-operational networks are excluded from immediate liquidity', () => {
  const r=calc({...snapshot(600),tronUsdt:600,tronOperational:false},op(1));
  assert.equal(r.immediateCashUsd,600); assert.equal(r.authorized,false);
});
test('no client liability is shown as not applicable, not a fabricated coverage', () => {
  const r=calc({...snapshot(),withdrawalLiabilityUsd:0});
  assert.equal(r.coverageCurrentPct,null); assert.equal(r.coverageAfterPct,null);
});
