import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLedgerSummary,
  computeTreasuryReconciliation,
  GAS_THRESHOLDS
} from '../src/utils/treasuryReconciliation.ts';

test('1. Saldo zero: handles empty ledger and zero vaults without NaN or division by zero', () => {
  const recon = computeTreasuryReconciliation({
    journalEntries: [],
    usersAvailableSum: 0,
    tron: { usdt: 0, trx: 0, loaded: true },
    solana: { usdt: 0, sol: 0, loaded: true },
    baseCollateral: { usdc: 0, usdt: 0, totalUsd: 0, loaded: true },
    solQuote: { price: 80, source: 'binance', timestamp: Date.now(), isFresh: true }
  });

  assert.equal(recon.ledger.netClientLiability, 0);
  assert.equal(recon.ledger.totalClientCommitment, 0);
  assert.equal(recon.totalOnChainUsdt, 0);
  assert.equal(recon.withdrawalCoveragePct, 100);
  assert.equal(recon.globalCoveragePct, 100);
  assert.equal(recon.collateralMultiple, null);
  assert.equal(recon.collateralCoveragePct, 100);
  assert.equal(recon.safeTransferableUsdt, 0);
  assert.equal(recon.rules.gasStatus, 'CRITICO');
  assert.equal(recon.rules.collateralStatus, 'SEM_HOLDS');
});

test('2. Passivos superiores aos ativos: detects insolvency and deficit accurately', () => {
  const entries = [
    {
      id: 'je_1',
      timestamp: '2026-11-10T10:00:00Z',
      description: 'Depósito',
      entries: [
        { accountId: 'user_u1', book: 'due', amount: -1000 },
        { accountId: 'treasury', book: 'treasury_cash', amount: 1000 }
      ]
    }
  ];

  const recon = computeTreasuryReconciliation({
    journalEntries: entries,
    usersAvailableSum: 1000,
    tron: { usdt: 500, trx: 80, loaded: true },
    solana: { usdt: 300, sol: 0.5, loaded: true },
    baseCollateral: { usdc: 100, usdt: 0, totalUsd: 100, loaded: true },
    solQuote: { price: 100, source: 'binance', timestamp: Date.now(), isFresh: true }
  });

  // Withdrawal liquidity: 800 / 1000 = 80%, surplus = -200, transferable = 0
  assert.equal(recon.totalOnChainUsdt, 800);
  assert.equal(recon.withdrawalCoveragePct, 80);
  assert.equal(recon.withdrawalSurplus, -200);
  assert.equal(recon.safeTransferableUsdt, 0);
  assert.equal(recon.rules.withdrawalLiquidityStatus, 'BAIXO');

  // Global solvency: 800 + 50 (SOL) + 100 (Base) = 950 vs 1000 -> 95%, diff = -50
  assert.equal(recon.globalTreasuryEquity, 950);
  assert.equal(recon.globalCoveragePct, 95);
  assert.equal(recon.globalDiff, -50);
  assert.equal(recon.rules.solvencyStatus, 'ATENCAO');
});

test('3 & 4. Colateral insuficiente e holds superiores ao colateral', () => {
  const entries = [
    {
      id: 'je_dep',
      timestamp: '2026-11-10T10:00:00Z',
      description: 'Depósito',
      entries: [
        { accountId: 'user_u1', book: 'due', amount: -500 },
        { accountId: 'treasury', book: 'treasury_cash', amount: 500 }
      ]
    },
    {
      id: 'je_hold',
      timestamp: '2026-11-10T11:00:00Z',
      description: 'Auth Hold',
      entries: [
        { accountId: 'user_u1', book: 'card_pending', amount: 101 },
        { accountId: 'processor', book: 'processor_auth', amount: -100 },
        { accountId: 'treasury', book: 'fees', amount: -1 }
      ]
    }
  ];

  const recon = computeTreasuryReconciliation({
    journalEntries: entries,
    tron: { usdt: 400, trx: 70, loaded: true },
    solana: { usdt: 50, sol: 0.1, loaded: true },
    baseCollateral: { usdc: 80, usdt: 0, totalUsd: 80, loaded: true },
    solQuote: { price: 100, source: 'binance', timestamp: Date.now(), isFresh: true }
  });

  assert.equal(recon.coveredHolds, 101);
  assert.equal(recon.activeMerchantHolds, 100);
  assert.equal(recon.collateralCushion, -21);
  assert.ok(recon.collateralMultiple !== null && recon.collateralMultiple < 1);
  assert.equal(recon.rules.collateralStatus, 'REFORCAR');
  // Target 1.5x = 151.5 -> shortfall = 151.5 - 80 = 71.5
  assert.ok(Math.abs((recon.collateralShortfallToTarget ?? 0) - 71.5) < 1e-9);
});

test('5 & 6. Reservas de gás insuficientes (8.6 TRX) e bloqueio operacional de TRON', () => {
  const recon = computeTreasuryReconciliation({
    journalEntries: [],
    tron: { usdt: 1461.94, trx: 8.6, loaded: true },
    solana: { usdt: 445.41, sol: 0.2487, loaded: true },
    baseCollateral: { usdc: 85.86, usdt: 0, totalUsd: 85.86, loaded: true },
    solQuote: { price: 80.06, source: 'binance', timestamp: Date.now(), isFresh: true }
  });

  assert.equal(recon.tronTrx, 8.6);
  assert.equal(recon.tronOperationalForWithdrawals, false); // < 15 TRX
  assert.equal(recon.rules.gasStatus, 'CRITICO');

  // At 20 TRX (>= 15 operational min, < 60 target), status must be REPOR_GAS (not OK)
  const reconWarn = computeTreasuryReconciliation({
    journalEntries: [],
    tron: { usdt: 1461.94, trx: 20, loaded: true },
    solana: { usdt: 445.41, sol: 0.2487, loaded: true },
    baseCollateral: { usdc: 85.86, usdt: 0, totalUsd: 85.86, loaded: true },
    solQuote: { price: 80.06, source: 'binance', timestamp: Date.now(), isFresh: true }
  });
  assert.equal(reconWarn.tronOperationalForWithdrawals, true);
  assert.equal(reconWarn.rules.gasStatus, 'REPOR_GAS');
});

test('7 & 11. Cotação SOL desatualizada / falha de API não substitui valores reais por zero', () => {
  const now = 1_700_000_000_000;
  // Stale quote (> 2 min old)
  const reconStale = computeTreasuryReconciliation({
    journalEntries: [],
    tron: { usdt: 100, trx: 80, loaded: true },
    solana: { usdt: 100, sol: 0.5, loaded: true },
    baseCollateral: { usdc: 50, usdt: 0, totalUsd: 50, loaded: true },
    solQuote: { price: 150, source: 'binance', timestamp: now - 180_000, isFresh: false },
    nowMs: now
  });
  assert.equal(reconStale.hasValidQuote, true);
  assert.equal(reconStale.isQuoteStale, true);

  // Failed Base Collateral API (loaded: false) must return null for global solvency, NEVER silent 0
  const reconPartial = computeTreasuryReconciliation({
    journalEntries: [
      {
        id: 'je_1',
        timestamp: '2026-11-10T10:00:00Z',
        description: 'Depósito',
        entries: [
          { accountId: 'user_u1', book: 'due', amount: -100 },
          { accountId: 'treasury', book: 'treasury_cash', amount: 100 }
        ]
      }
    ],
    tron: { usdt: 100, trx: 80, loaded: true },
    solana: { usdt: 50, sol: 0.5, loaded: true },
    baseCollateral: { usdc: 0, usdt: 0, totalUsd: 0, loaded: false, error: 'RPC timeout' },
    solQuote: { price: 100, source: 'binance', timestamp: now, isFresh: true },
    nowMs: now
  });
  assert.equal(reconPartial.hasSolvencyData, false);
  assert.equal(reconPartial.globalTreasuryEquity, null);
  assert.equal(reconPartial.globalCoveragePct, null);
  assert.equal(reconPartial.collateralCushion, null);
  assert.equal(reconPartial.rules.solvencyStatus, 'PENDENTE');
  assert.equal(reconPartial.rules.collateralStatus, 'PENDENTE');
});

test('8, 9 & 10. Separação estrita do colateral, precisão decimal e sem dupla contagem de receita', () => {
  // Real-world scenario matching user prompt figures:
  // TRON = 1461.94 USDT + 8.6 TRX
  // Solana = 445.41 USDT + 0.2487 SOL (@ $80.05629 / SOL => $19.91)
  // Base Collateral = $85.86 USDC
  // Client net withdrawable = $1419.16, active holds = $84.78, realized fees = $20.89
  const entries = [
    {
      id: 'je_dep',
      timestamp: '2026-11-10T10:00:00Z',
      description: 'Depósitos brutos',
      entries: [
        { accountId: 'user_u1', book: 'due', amount: -1524.83 },
        { accountId: 'treasury', book: 'treasury_cash', amount: 1524.83 }
      ]
    },
    {
      id: 'je_fees',
      timestamp: '2026-11-10T10:05:00Z',
      description: 'Tarifas realizadas',
      entries: [
        { accountId: 'user_u1', book: 'fees', amount: 20.89 },
        { accountId: 'treasury', book: 'fees', amount: -20.89 }
      ]
    },
    {
      id: 'je_hold',
      timestamp: '2026-11-10T10:10:00Z',
      description: 'Holds ativos',
      entries: [
        { accountId: 'user_u1', book: 'card_pending', amount: 84.78 },
        { accountId: 'processor', book: 'processor_auth', amount: -83.94 },
        { accountId: 'treasury', book: 'fees', amount: -0.84 }
      ]
    }
  ];

  const recon = computeTreasuryReconciliation({
    journalEntries: entries,
    usersAvailableSum: 1419.16,
    tron: { usdt: 1461.94, trx: 8.6, loaded: true },
    solana: { usdt: 445.41, sol: 0.2487, loaded: true },
    baseCollateral: { usdc: 85.86, usdt: 0, totalUsd: 85.86, loaded: true },
    solQuote: { price: 80.0563, source: 'binance', timestamp: Date.now(), isFresh: true }
  });

  // Withdrawal liquidity MUST NOT include Base Collateral ($85.86) or SOL ($19.91)
  assert.ok(Math.abs((recon.totalOnChainUsdt ?? 0) - 1907.35) < 1e-6);
  assert.ok(Math.abs(recon.ledger.netClientLiability - 1419.16) < 1e-6);
  assert.ok(Math.abs((recon.withdrawalSurplus ?? 0) - 488.19) < 1e-6);
  assert.ok(Math.abs((recon.withdrawalCoveragePct ?? 0) - 134.4) < 0.05);

  // Operational buffer (10% of 1419.16 = 141.916) & transferable (488.19 - 141.916 = 346.274)
  assert.ok(Math.abs((recon.safeTransferableUsdt ?? 0) - 346.274) < 0.01);

  // Collateral: 85.86 / 84.78 = 1.0127x < 1.5x -> REFORCAR
  assert.ok(Math.abs((recon.collateralMultiple ?? 0) - 1.0127) < 0.01);
  assert.equal(recon.rules.collateralStatus, 'REFORCAR');

  // Global solvency: (1907.35 + 19.91 + 85.86) / (1419.16 + 84.78) = 2013.12 / 1503.94 = 133.86% (~133.9%)
  assert.ok(Math.abs((recon.globalCoveragePct ?? 0) - 133.86) < 0.1);
  assert.ok(Math.abs((recon.globalDiff ?? 0) - 509.18) < 0.02);

  // Exact algebraic reconciliation without intermediate rounding drift:
  assert.ok(Math.abs(recon.reconciliationResidual ?? 1) < 1e-9);

  // Realized fees ($20.89) not double-counted
  assert.ok(Math.abs(recon.ledger.realizedFees - 20.89) < 1e-9);
  assert.equal(recon.hasLedgerUsersMismatch, false);
});

test('12. Divergência entre APIs e banco de dados (ledger vs users table) é detectada', () => {
  const entries = [
    {
      id: 'je_1',
      timestamp: '2026-11-10T10:00:00Z',
      description: 'Depósito',
      entries: [
        { accountId: 'user_u1', book: 'due', amount: -200 },
        { accountId: 'treasury', book: 'treasury_cash', amount: 200 }
      ]
    }
  ];

  const recon = computeTreasuryReconciliation({
    journalEntries: entries,
    usersAvailableSum: 150, // mismatch of $50
    tron: { usdt: 200, trx: GAS_THRESHOLDS.TRX_TARGET_RESERVE, loaded: true },
    solana: { usdt: 0, sol: GAS_THRESHOLDS.SOL_TARGET_RESERVE, loaded: true },
    baseCollateral: { usdc: 0, usdt: 0, totalUsd: 0, loaded: true },
    solQuote: { price: 100, source: 'binance', timestamp: Date.now(), isFresh: true }
  });

  assert.equal(recon.hasLedgerUsersMismatch, true);
  assert.equal(recon.ledgerUsersDiscrepancy, 50);
  assert.equal(recon.rules.gasStatus, 'OK');
});

test('13. Sinais invertidos ou negativos no ledger não são mascarados por Math.abs', () => {
  const summary = computeLedgerSummary([
    {
      id: 'je_overdrawn',
      timestamp: '2026-11-10T10:00:00Z',
      description: 'Ajuste',
      entries: [
        { accountId: 'user_u1', book: 'due', amount: 50 }, // user owes platform (positive due)
        { accountId: 'treasury', book: 'treasury_cash', amount: -50 }
      ]
    }
  ]);

  assert.equal(summary.due, -50);
  assert.equal(summary.netClientLiabilityRaw, -50);
  assert.equal(summary.netClientLiability, 0);
});
