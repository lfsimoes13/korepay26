import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifySpendCategory,
  computeHomeFinancialOverview,
  computePeriodInsights,
  normalizeMerchantGroup,
} from '../src/utils/financialInsights.ts';

const DAY_MS = 86_400_000;

test('classifySpendCategory classifies US merchants and generic expenses cleanly', () => {
  assert.equal(
    classifySpendCategory({ id: '1', timestamp: 1, description: 'BEST BUY 0001530', impact: -60.58, kind: 'card_expense' }),
    'Compras'
  );
  assert.equal(
    classifySpendCategory({ id: '2', timestamp: 1, description: 'IHOP 360093', impact: -25, kind: 'card_expense' }),
    'Alimentação'
  );
  assert.equal(
    classifySpendCategory({ id: '3', timestamp: 1, description: 'UBER TRIP HELP.UBER.COM', impact: -18.4, kind: 'card_expense' }),
    'Transporte'
  );
  assert.equal(
    classifySpendCategory({ id: '4', timestamp: 1, description: 'NETFLIX.COM', impact: -15.99, kind: 'card_expense' }),
    'Outros'
  );
});

test('computeHomeFinancialOverview sums current vs previous month and excludes declined txs', () => {
  const now = new Date(2026, 11, 20, 12, 0, 0).getTime(); // Dec 20, 2026
  const txs = [
    { id: 'c1', timestamp: new Date(2026, 11, 5).getTime(), description: 'BEST BUY', impact: -100, kind: 'card_expense', status: 'COMPLETED' },
    { id: 'c2', timestamp: new Date(2026, 11, 15).getTime(), description: 'IHOP', impact: -50, kind: 'card_settled', status: 'COMPLETED' },
    { id: 'dec', timestamp: new Date(2026, 11, 16).getTime(), description: 'ROSS', impact: -999, kind: 'card_declined', status: 'DECLINED' },
    { id: 'in', timestamp: new Date(2026, 11, 10).getTime(), description: 'Depósito USDT', impact: 300, kind: 'deposit', status: 'COMPLETED' },
    { id: 'p1', timestamp: new Date(2026, 10, 10).getTime(), description: 'WAL-MART', impact: -200, kind: 'card_expense', status: 'COMPLETED' },
  ];

  const overview = computeHomeFinancialOverview(txs, now);
  assert.equal(overview.totalSpentUsd, 150);
  assert.equal(overview.prevSpentUsd, 200);
  assert.equal(overview.deltaPct, -25);
  assert.equal(overview.bars.length, 10);
});

test('computePeriodInsights supports 7, 30, 90, 365 days and builds KPIs, series, and category shares', () => {
  const now = new Date(2026, 11, 20, 12, 0, 0).getTime();
  const txs = [
    { id: 'd1', timestamp: now - 2 * DAY_MS, description: 'Depósito USDT', impact: 500, kind: 'deposit' },
    { id: 's1', timestamp: now - 3 * DAY_MS, description: 'BEST BUY 0001530', impact: -120, kind: 'card_expense' },
    { id: 's2', timestamp: now - 10 * DAY_MS, description: 'IHOP 360093', impact: -40, kind: 'card_expense' },
    { id: 's3', timestamp: now - 45 * DAY_MS, description: 'UBER TRIP', impact: -60, kind: 'card_expense' },
    { id: 's4', timestamp: now - 180 * DAY_MS, description: 'NETFLIX', impact: -20, kind: 'card_expense' },
    { id: 'decl', timestamp: now - 1 * DAY_MS, description: 'ROSS DECLINED', impact: -400, kind: 'card_declined', status: 'DECLINED' },
  ];

  const p7 = computePeriodInsights(txs, 7, now);
  assert.equal(p7.totalInUsd, 500);
  assert.equal(p7.totalSpentUsd, 120);
  assert.equal(p7.txCount, 2);
  assert.equal(p7.series.length, 12);
  assert.equal(p7.series[11], 120);

  const p30 = computePeriodInsights(txs, 30, now);
  assert.equal(p30.totalSpentUsd, 160);
  assert.equal(p30.txCount, 3);

  const p90 = computePeriodInsights(txs, 90, now);
  assert.equal(p90.totalSpentUsd, 220);
  assert.equal(p90.txCount, 4);

  const p365 = computePeriodInsights(txs, 365, now);
  assert.equal(p365.totalSpentUsd, 240);
  assert.equal(p365.txCount, 5);
  assert.equal(p365.xLabels.length, 4);

  const totalPct = p365.categories.reduce((acc, c) => acc + c.pct, 0);
  assert.ok(totalPct >= 98 && totalPct <= 102, `Unexpected category percentage sum: ${totalPct}`);
});

test('computePeriodInsights and computeHomeFinancialOverview handle empty transactions safely', () => {
  const now = Date.now();
  const home = computeHomeFinancialOverview([], now);
  assert.equal(home.totalSpentUsd, 0);
  assert.equal(home.prevSpentUsd, 0);
  assert.equal(home.deltaPct, null);
  assert.equal(home.bars.length, 10);

  const emptyInsights = computePeriodInsights([], 30, now);
  assert.equal(emptyInsights.totalSpentUsd, 0);
  assert.equal(emptyInsights.totalInUsd, 0);
  assert.equal(emptyInsights.dailyAvgUsd, 0);
  assert.equal(emptyInsights.txCount, 0);
  assert.equal(emptyInsights.series.length, 12);
  assert.ok(emptyInsights.series.every((v) => v === 0));
  assert.equal(emptyInsights.merchants.length, 0);
  assert.equal(emptyInsights.seriesBuckets.length, 12);
});

test('computePeriodInsights groups merchant chains and populates scrubber buckets', () => {
  const now = new Date(2026, 11, 20, 12, 0, 0).getTime();
  assert.equal(normalizeMerchantGroup('BEST BUY 0001530').key, 'bestbuy');
  assert.equal(normalizeMerchantGroup('WAL-MART #0908').key, normalizeMerchantGroup('WALMART SUPERCENTER #123').key);

  const txs = [
    { id: '1', timestamp: now - 2 * DAY_MS, description: 'BEST BUY 0001530', impact: -100, kind: 'card_expense', cardLast4: '2837' },
    { id: '2', timestamp: now - 2 * DAY_MS + 3600_000, description: 'BEST BUY 0004821', impact: -150, kind: 'card_expense', cardLast4: '2837' },
    { id: '3', timestamp: now - 4 * DAY_MS, description: 'EL CORTE INGLES MADRID', impact: -80, kind: 'card_expense', cardLast4: '2837' },
  ];

  const insights = computePeriodInsights(txs, 30, now);
  assert.equal(insights.merchants.length, 2);
  assert.equal(insights.merchants[0].displayName, 'Best Buy');
  assert.equal(insights.merchants[0].count, 2);
  assert.equal(insights.merchants[0].totalUsd, 250);
  assert.equal(insights.merchants[0].transactions.length, 2);
  assert.equal(insights.merchants[1].displayName, 'El Corte Inglés');

  const populatedBuckets = insights.seriesBuckets.filter((b) => b.bucketSpendUsd > 0);
  assert.ok(populatedBuckets.length >= 1);
  assert.ok(populatedBuckets.some((b) => b.topMerchants.some((m) => m.displayName === 'Best Buy')));
});
