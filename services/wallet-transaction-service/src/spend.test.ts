import { describe, expect, it } from 'vitest';
import { budgetCategoryOf, isSpending, monthRange, spendByCategory, spendByWallet } from './spend.js';

const mine = new Set(['chk', 'trv', 'sav']);
const tx = (from: string | null, to: string | null, amount: number, description = 'x', status = 'confirmed') =>
  ({ senderWalletId: from, receiverWalletId: to, amount, description, status });

describe('budgetCategoryOf', () => {
  it('matches whole words to the Budgets screen categories', () => {
    expect(budgetCategoryOf('AH Leuven')).toBe('Groceries');
    expect(budgetCategoryOf('Uber trip')).toBe('Transport');
    expect(budgetCategoryOf('Spotify Premium')).toBe('Entertainment');
    expect(budgetCategoryOf('Rent December')).toBe('Bills');
    expect(budgetCategoryOf('Payment to Sarah')).toBe('Other');
    expect(budgetCategoryOf(null)).toBe('Other');
  });
});

describe('isSpending', () => {
  it('counts money that leaves me, not moves between my wallets or failed payments', () => {
    expect(isSpending(tx('chk', 'ext', 10), mine)).toBe(true);
    expect(isSpending(tx('chk', null, 10), mine)).toBe(true);
    expect(isSpending(tx('chk', 'sav', 10), mine)).toBe(false);
    expect(isSpending(tx('ext', 'chk', 10), mine)).toBe(false);
    expect(isSpending(tx('chk', 'ext', 10, 'x', 'failed'), mine)).toBe(false);
    expect(isSpending(tx('chk', 'ext', 10, 'x', 'refunded'), mine)).toBe(false);
  });
});

describe('spend totals', () => {
  const txs = [
    tx('chk', 'ext', 12.5, 'AH To Go'),
    tx('chk', 'ext', 30, 'Delhaize'),
    tx('trv', 'ext', 99.99, 'Brussels Airlines flight'),
    tx('chk', 'sav', 500, 'To savings'),
  ];

  it('sums per wallet', () => {
    const w = spendByWallet(txs, mine);
    expect(w.get('chk')).toBe(42.5);
    expect(w.get('trv')).toBe(99.99);
    expect(w.has('sav')).toBe(false);
  });

  it('sums per category', () => {
    const c = spendByCategory(txs, mine);
    expect(c.get('Groceries')).toBe(42.5);
    expect(c.get('Transport')).toBe(99.99);
  });
});

describe('monthRange', () => {
  it('covers one UTC calendar month, December included', () => {
    const { start, end } = monthRange('2026-12');
    expect(start.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(end.toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });
});
