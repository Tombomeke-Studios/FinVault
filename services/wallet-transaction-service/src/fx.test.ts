import { describe, expect, it } from 'vitest';
import { convert, exchangedEur, fxProblem, fxQuote, POCKET_CURRENCIES, rateFor, rateTable } from './fx.js';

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

describe('fxQuote (#168)', () => {
  it('is free inside the allowance', () => {
    const q = fxQuote({ plan: 'Standard', amount: 200, from: 'EUR', to: 'USD', usedEur: 0 })!;
    expect(q).toMatchObject({ fee: 0, netAmount: 200, toAmount: 216, freeLeftEur: 800 });
  });
  it('takes the fee on the part above the allowance out of the amount', () => {
    // 900 already used: 100 free, 400 pays 0.5 % = 2.00
    const q = fxQuote({ plan: 'Standard', amount: 500, from: 'EUR', to: 'USD', usedEur: 900 })!;
    expect(q).toMatchObject({ fee: 2, feeEur: 2, netAmount: 498, toAmount: convert(498, 'EUR', 'USD'), freeLeftEur: 0 });
  });
  it('works out the fee in the source currency', () => {
    const q = fxQuote({ plan: 'Standard', amount: 2160, from: 'USD', to: 'EUR', usedEur: 1000 })!; // 2160 USD = 2000 EUR
    expect(q.feeEur).toBe(10);
    expect(q.fee).toBe(convert(10, 'EUR', 'USD'));
    expect(q.netAmount).toBeCloseTo(2160 - q.fee, 2);
  });
  it('never charges Metal+', () => {
    expect(fxQuote({ plan: 'Metal+', amount: 9000, from: 'EUR', to: 'GBP', usedEur: 50000 })).toMatchObject({ fee: 0, freeLeftEur: null });
  });
  it('counts this month\'s exchanges in euro', () => {
    expect(exchangedEur([{ amount: 100, currency: 'EUR' }, { amount: 108, currency: 'USD' }])).toBeCloseTo(200, 2);
  });
});
