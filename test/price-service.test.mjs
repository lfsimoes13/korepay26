import { test } from 'node:test';
import assert from 'node:assert';
import { getSolPrice } from '../api/price-service.ts';

test('PriceService — Fetches valid real-time SOL/USDT quote', async () => {
  const quote = await getSolPrice();
  assert.ok(quote !== null, 'Quote should not be null');
  assert.strictEqual(quote.symbol, 'SOL/USDT');
  assert.ok(typeof quote.price === 'number' && quote.price > 10, `Price should be a realistic positive number: ${quote.price}`);
  assert.ok(quote.source === 'binance' || quote.source === 'coinbase', `Source should be binance or coinbase, got: ${quote.source}`);
  assert.ok(quote.timestamp > 0, 'Timestamp should be valid');
  assert.strictEqual(quote.isFresh, true, 'First fetch should be fresh');
});

test('PriceService — Multi-currency Treasury Math calculations', async () => {
  const mockQuote = { price: 100.0 }; // $100 / SOL
  const treasurySol = 1.1367;
  const treasuryUsdt = 372.28;
  const clientLiabilities = 483.98;

  // 1. Patrimônio total (USDT) = Saldo USDT + (Saldo SOL * Cotação)
  const solUsdtEquiv = treasurySol * mockQuote.price;
  const totalAssets = treasuryUsdt + solUsdtEquiv;
  assert.strictEqual(Number(totalAssets.toFixed(2)), 485.95);

  // 2. Cobertura patrimonial = (Patrimônio total / Saldo devido aos clientes) * 100
  const coverageRatio = (totalAssets / clientLiabilities) * 100;
  assert.ok(coverageRatio > 100, `Coverage ratio should be > 100%, got: ${coverageRatio.toFixed(2)}%`);

  // 3. Diferença patrimonial = Patrimônio total - Saldo devido aos clientes
  const equityDiff = totalAssets - clientLiabilities;
  assert.ok(equityDiff > 0, `Equity diff should be positive, got: ${equityDiff.toFixed(2)}`);

  // 4. Cobertura líquida em USDT = (USDT disponível / Saldo devido aos clientes) * 100
  const liquidCoverage = (treasuryUsdt / clientLiabilities) * 100;
  assert.strictEqual(Number(liquidCoverage.toFixed(2)), 76.92);

  // 5. Exposição ao SOL = (Valor em SOL / Patrimônio total) * 100
  const solExposure = (solUsdtEquiv / totalAssets) * 100;
  assert.strictEqual(Number(solExposure.toFixed(2)), 23.39);
});
