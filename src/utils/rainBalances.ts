export interface RainBalances {
  creditLimit: number;
  balanceDue: number;
  postedCharges: number;
  pendingCharges: number;
  spendingPower: number;
}

/** Rain issuing/balances returns integer cents, including zero and negative balances. */
export function parseRainBalances(data: unknown): RainBalances {
  if (!data || typeof data !== 'object') throw new Error('Invalid Rain balances');
  const raw = data as Record<string, unknown>;
  const result = {} as RainBalances;
  for (const field of ['creditLimit', 'balanceDue', 'postedCharges', 'pendingCharges', 'spendingPower'] as const) {
    const value = raw[field];
    if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new Error('Invalid Rain balance: ' + field);
    result[field] = value / 100;
  }
  return result;
}
