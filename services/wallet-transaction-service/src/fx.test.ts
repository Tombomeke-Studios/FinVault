import { describe, expect, it } from 'vitest';
import { convert, fxProblem, POCKET_CURRENCIES, rateFor, rateTable } from './fx.js';

const w = (over: object = {}) => ({ id: 'a', userId: 'u', currency: 'EUR', balance: 100, ...over });
const ok = { userId: 'u', from: w(), to: w({ id: 'b', currency: 'USD', balance: 0 }), amount: 10 };

describe('fx rates', () => {
  it('never lets a round trip gain, whatever the currency or amount', () => {
    for (const c of POCKET_CURRENCIES) for (const c2 of [...POCKET_CURRENCIES, 'EUR']) {
      if (c === c2) continue;
      for (const amount of [0.01, 0.37, 1, 19.99, 100, 1234.56]) {
        expect(convert(convert(convert(amount, 'EUR', c), c, c2), c2, 'EUR')).toBeLessThanOrEqual(amount);
      }
    }
  });
  it('quotes both directions for every currency', () => {
    expect(rateFor('EUR', 'USD')).toBe(1.08);
    expect(rateFor('SEK', 'EUR')).toBeGreaterThan(0);
    expect(rateTable().JPY.EUR).toBeGreaterThan(0);
    expect(rateFor('EUR', 'EUR')).toBeNull();
    expect(rateFor('EUR', 'XXX')).toBeNull();
  });
  it('keeps exact amounts exact', () => { expect(convert(100, 'EUR', 'USD')).toBe(108); });
});

describe('fxProblem', () => {
  it('allows an exchange between two of my wallets', () => { expect(fxProblem(ok)).toBeNull(); });
  it('refuses currencies that are not the wallets\' own (the money-creation bug)', () => {
    const eur = w({ id: 'b' });
    expect(fxProblem({ ...ok, to: eur, fromCurrency: 'EUR', toCurrency: 'USD' })?.status).toBe(400);
    expect(fxProblem({ ...ok, toCurrency: 'JPY' })?.status).toBe(400);
  });
  it('refuses someone else\'s wallet, too much money and bad amounts', () => {
    expect(fxProblem({ ...ok, to: w({ userId: 'x', currency: 'USD' }) })?.status).toBe(404);
    expect(fxProblem({ ...ok, amount: 100.01 })?.error).toBe('Insufficient balance');
    for (const amount of [0, -5, NaN, '10', 1.005]) expect(fxProblem({ ...ok, amount })?.status).toBe(400);
    expect(fxProblem({ ...ok, from: w({ status: 'frozen' }) })?.status).toBe(403);
  });
});
