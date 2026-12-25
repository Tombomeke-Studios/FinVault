import { describe, expect, it } from 'vitest';
import { cardLimitProblem, fxFee, interestReference, monthlyInterest, newCardProblem, perkLines, perksFor, planKey, previousMonth, PLAN_ORDER, PLAN_PERKS } from './plans';

describe('planKey', () => {
  it('reads "FinVault Metal+" and "Metal+" alike, and falls back to Standard', () => {
    expect(planKey('FinVault Metal+')).toBe('Metal+');
    expect(planKey('Metal')).toBe('Metal');
    expect(planKey('Gold')).toBe('Standard');
    expect(planKey(undefined)).toBe('Standard');
  });
});

describe('plans only get better as they cost more', () => {
  it('never takes a perk away on a higher plan', () => {
    for (let i = 1; i < PLAN_ORDER.length; i++) {
      const lo = PLAN_PERKS[PLAN_ORDER[i - 1]], hi = PLAN_PERKS[PLAN_ORDER[i]];
      expect(hi.maxCards).toBeGreaterThan(lo.maxCards);
      expect(hi.maxCardLimit).toBeGreaterThan(lo.maxCardLimit);
      expect(hi.savingsRate).toBeGreaterThan(lo.savingsRate);
      for (const d of lo.cardDesigns) expect(hi.cardDesigns).toContain(d);
      expect(hi.fxFreeMonthlyEur === null || (lo.fxFreeMonthlyEur !== null && hi.fxFreeMonthlyEur > lo.fxFreeMonthlyEur)).toBe(true);
    }
  });
});

describe('newCardProblem', () => {
  it('allows cards up to the plan\'s allowance and names the plan that allows more', () => {
    expect(newCardProblem({ plan: 'Standard', cardCount: 2, design: 'violet' })).toBeNull();
    expect(newCardProblem({ plan: 'Standard', cardCount: 3 })).toEqual({ status: 403, error: 'Your Standard plan includes 3 cards. Metal includes 6.' });
    expect(newCardProblem({ plan: 'Metal+', cardCount: 12 })?.error).toBe('Your Metal+ plan includes 12 cards.');
  });
  it('keeps the metal and gold designs for the plans that include them', () => {
    expect(newCardProblem({ plan: 'Standard', cardCount: 0, design: 'metal' })?.error).toBe('The metal design comes with Metal.');
    expect(newCardProblem({ plan: 'Metal', cardCount: 0, design: 'gold' })?.error).toBe('The gold design comes with Metal+.');
    expect(newCardProblem({ plan: 'Metal+', cardCount: 0, design: 'gold' })).toBeNull();
    expect(newCardProblem({ plan: 'Metal+', cardCount: 0, design: 'rainbow' })?.error).toBe('This card design is not available.');
  });
  it('checks the starting limit too', () => {
    expect(newCardProblem({ plan: 'Standard', cardCount: 0, limit: 2500 })?.status).toBe(403);
  });
});

describe('cardLimitProblem', () => {
  it('caps the monthly limit per plan', () => {
    expect(cardLimitProblem('Standard', 2000)).toBeNull();
    expect(cardLimitProblem('Standard', 2000.01)?.error).toBe('Your Standard plan allows a card limit up to €2,000 a month. Metal allows €5,000.');
    expect(cardLimitProblem('Metal', 7500)?.error).toContain('Metal+ allows €10,000');
    expect(cardLimitProblem('Metal+', 10001)?.error).toBe('Your Metal+ plan allows a card limit up to €10,000 a month.');
  });
  it('refuses a limit that is not a positive number', () => {
    for (const bad of [0, -5, NaN, '500', undefined]) expect(cardLimitProblem('Metal+', bad)?.status).toBe(400);
  });
});

describe('fxFee', () => {
  it('charges nothing inside the allowance', () => {
    expect(fxFee('Standard', 400, 500)).toEqual({ feeEur: 0, freeLeftEur: 100 });
  });
  it('charges only the part above the allowance', () => {
    // 300 free left, 500 exchanged: 200 pays 0.5 % = 1.00
    expect(fxFee('Standard', 500, 700)).toEqual({ feeEur: 1, freeLeftEur: 0 });
    expect(fxFee('Standard', 1000, 1000)).toEqual({ feeEur: 5, freeLeftEur: 0 });
    expect(fxFee('Metal', 6000, 0)).toEqual({ feeEur: 5, freeLeftEur: 0 });
  });
  it('rounds the fee to the cent and never charges Metal+', () => {
    expect(fxFee('Standard', 1001.5, 1000).feeEur).toBe(5.01);
    expect(fxFee('Metal+', 50000, 90000)).toEqual({ feeEur: 0, freeLeftEur: null });
  });
});

describe('monthlyInterest', () => {
  const { start, end } = previousMonth(new Date(Date.UTC(2026, 11, 1, 3))); // November 2026
  it('pays a twelfth of the yearly rate for a full month, rounded down', () => {
    expect(monthlyInterest({ balance: 6850, rate: 0.03, openedAt: new Date(Date.UTC(2025, 0, 1)), monthStart: start, monthEnd: end })).toBe(17.12);
  });
  it('pays pro rata for an account opened during the month, nothing for one opened after it', () => {
    const mid = new Date(Date.UTC(2026, 10, 16)); // held 15 of 30 days
    expect(monthlyInterest({ balance: 1200, rate: 0.025, openedAt: mid, monthStart: start, monthEnd: end })).toBe(1.25);
    expect(monthlyInterest({ balance: 1200, rate: 0.025, openedAt: end, monthStart: start, monthEnd: end })).toBe(0);
  });
  it('pays nothing on an empty or negative balance', () => {
    expect(monthlyInterest({ balance: 0, rate: 0.03, openedAt: start, monthStart: start, monthEnd: end })).toBe(0);
    expect(monthlyInterest({ balance: -40, rate: 0.03, openedAt: start, monthStart: start, monthEnd: end })).toBe(0);
  });
});

describe('previousMonth and interestReference', () => {
  it('names last month, also across a new year', () => {
    expect(previousMonth(new Date(Date.UTC(2027, 0, 1))).key).toBe('2026-12');
    expect(previousMonth(new Date(Date.UTC(2026, 6, 31))).key).toBe('2026-06');
  });
  it('gives one reference per wallet and month', () => {
    expect(interestReference('ab12-cd34', '2026-11')).toBe('INT-202611-AB12CD34');
    expect(interestReference('ab12-cd34', '2026-11')).not.toBe(interestReference('ab12-cd34', '2026-12'));
  });
});

describe('perkLines', () => {
  it('describes exactly the enforced numbers', () => {
    expect(perkLines('Standard')).toEqual([
      'Up to 3 cards', 'Three card designs', 'Card limits up to €2,000 a month',
      '1.5% interest on savings', 'Fee-free exchange up to €1,000 a month, then 0.5%',
    ]);
    expect(perkLines('FinVault Metal+')).toContain('Fee-free currency exchange');
    expect(perkLines('Metal+')).toContain('3% interest on savings');
    expect(perksFor('Metal').cardDesigns).toContain('metal');
  });
});
