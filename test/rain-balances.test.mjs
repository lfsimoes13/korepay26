import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRainBalances } from '../src/utils/rainBalances.ts';
const fixture = { creditLimit: 720213, balanceDue: 0, postedCharges: 177746, pendingCharges: 358693, spendingPower: 183774 };
test('Rain screenshot: cents become dollars without substituting local holds', () => {
  const b = parseRainBalances(fixture);
  assert.equal(b.spendingPower, 1837.74);
  assert.equal(b.pendingCharges, 3586.93);
  assert.equal(b.postedCharges, 1777.46);
  assert.equal(Math.round((b.creditLimit-b.postedCharges-b.pendingCharges)*100), 183774);
});
test('Preserves official spending power, even if it differs from a derived formula', () => {
  assert.equal(parseRainBalances({...fixture, spendingPower: 10000}).spendingPower, 100);
  assert.equal(parseRainBalances({...fixture, spendingPower: 0}).spendingPower, 0);
  assert.equal(parseRainBalances({...fixture, spendingPower: -150}).spendingPower, -1.5);
});
test('Rejects missing and invalid balances instead of displaying a fabricated zero', () => {
  for(const spendingPower of [undefined, null, '183774', NaN, Infinity, 1.25]) {
    assert.throws(() => parseRainBalances({...fixture, spendingPower}));
  }
  assert.throws(() => parseRainBalances(null));
});
