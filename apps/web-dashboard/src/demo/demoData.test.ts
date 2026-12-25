import { describe, expect, it } from 'vitest';
import { buildDemoData, CHECKING_ID, createDemoState, demoBudgets, demoCardNumber, demoPayeeCheck, demoTransactions, SAVINGS_ID } from './demoData';
import { categorize } from '../lib/categories';
import { monthKey } from '../lib/flow';

const NOW = new Date(2026, 11, 20, 12, 0); // 20 Dec 2026, local time

function ibanValid(iban: string): boolean {
  const s = iban.replace(/\s+/g, '');
  const moved = s.slice(4) + s.slice(0, 4);
  const digits = moved.replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55));
  return BigInt(digits) % 97n === 1n;
}

function luhnValid(number: string): boolean {
  const d = number.replace(/\s+/g, '').split('').reverse().map(Number);
  const sum = d.reduce((s, x, i) => s + (i % 2 ? (x * 2 > 9 ? x * 2 - 9 : x * 2) : x), 0);
  return sum % 10 === 0;
}

describe('demo data', () => {
  it('never dates a transaction in the future', () => {
    const txs = demoTransactions(NOW);
    expect(txs.length).toBeGreaterThan(50);
    expect(txs.every(t => new Date(t.createdAt) <= NOW)).toBe(true);
  });

  it('lists transactions newest first', () => {
    const txs = demoTransactions(NOW);
    const sorted = [...txs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    expect(txs.map(t => t.id)).toEqual(sorted.map(t => t.id));
  });

  it('uses account numbers and card numbers that pass their checks', () => {
    const state = createDemoState(NOW);
    for (const w of state.wallets) expect(ibanValid(w.iban)).toBe(true);
    for (const b of state.beneficiaries) if (b.iban) expect(ibanValid(b.iban)).toBe(true);
    for (const c of state.cards) {
      expect(luhnValid(c.number)).toBe(true);
      expect(c.number.endsWith(c.last4)).toBe(true);
    }
  });

  it('keeps goals inside the savings balance (goals are earmarks, #137)', () => {
    const state = createDemoState(NOW);
    const savings = state.wallets.find(w => w.id === SAVINGS_ID)!;
    expect(state.goals.reduce((s, g) => s + g.saved, 0)).toBeLessThanOrEqual(savings.balance);
  });

  it('uses a fictional customer', () => {
    const data = buildDemoData(createDemoState(NOW), NOW);
    expect(data.user.email.endsWith('@example.com')).toBe(true);
    expect(data.user.initials).toBe('LM');
  });
});

describe('buildDemoData', () => {
  const state = createDemoState(NOW);
  const data = buildDemoData(state, NOW);

  it('charts the last six months, oldest first, ending this month', () => {
    expect(data.monthly.map(m => m.m)).toEqual(['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
    expect(data.balanceTrend).toHaveLength(6);
  });

  it('leaves moves to savings out of income and spending', () => {
    const dec = data.monthly[5];
    const thisMonth = state.transactions.filter(t => monthKey(new Date(t.createdAt)) === monthKey(NOW));
    const spent = thisMonth.filter(t => t.receiverWalletId === null).reduce((s, t) => s + t.amount, 0);
    expect(dec.out).toBeCloseTo(spent, 2);
    // Salary lands on the 1st; the move to savings on the 2nd is not income.
    expect(dec.in).toBe(2850);
  });

  it('adds up spending categories to this month\'s spending', () => {
    const total = data.spendByCat.reduce((s, c) => s + c.amount, 0);
    expect(total).toBeCloseTo(data.monthly[5].out, 2);
    expect(data.spendByCat.every(c => c.label && c.amount > 0)).toBe(true);
  });

  it('files every demo payment under a real category, not Other', () => {
    const out = state.transactions.filter(t => t.receiverWalletId === null);
    const other = out.filter(t => categorize(t.description).cat === 'other').map(t => t.description);
    expect([...new Set(other)]).toEqual(['Pharmacy De Linde']);
  });

  it('shows the savings rate of the plan', () => {
    const rate = (p: string) => buildDemoData(state, NOW, p).wallets.find(w => w.type === 'savings')!.interestRate;
    expect(rate('Standard')).toBe(0.015);
    expect(rate('Metal+')).toBe(0.03);
  });

  it('derives card spend from the ledger instead of storing it', () => {
    const physical = data.cards.find(c => c.kind === 'physical')!;
    const virtual = data.cards.find(c => c.kind === 'virtual')!;
    expect(physical.monthSpend + virtual.monthSpend).toBeCloseTo(data.monthly[5].out, 2);
  });

  it('follows changes the visitor makes', () => {
    const paid = { ...state, transactions: [{ id: 'new', senderWalletId: CHECKING_ID, receiverWalletId: null, amount: 100, currency: 'EUR', status: 'confirmed', type: 'transfer', description: 'Gift', createdAt: NOW.toISOString(), }, ...state.transactions] };
    expect(buildDemoData(paid, NOW).monthly[5].out).toBeCloseTo(data.monthly[5].out + 100, 2);
  });
});

describe('demoCardNumber', () => {
  it('makes Luhn-valid numbers with the requested prefix', () => {
    for (let i = 0; i < 50; i++) {
      const n = demoCardNumber(i % 2 ? '4' : '5');
      expect(n).toMatch(/^[45]\d{3} \d{4} \d{4} \d{4}$/);
      expect(luhnValid(n)).toBe(true);
    }
  });
});

describe('demoBudgets', () => {
  it('counts this month\'s spend per budgeted category', () => {
    const state = createDemoState(NOW);
    const groceries = demoBudgets(state, NOW).find(b => b.category === 'groceries')!;
    const expected = state.transactions
      .filter(t => monthKey(new Date(t.createdAt)) === monthKey(NOW) && t.receiverWalletId === null && categorize(t.description).cat === 'groceries')
      .reduce((s, t) => s + t.amount, 0);
    expect(groceries.monthlyLimit).toBe(300);
    expect(groceries.currentSpend).toBeCloseTo(expected, 2);
  });
});

describe('demoPayeeCheck', () => {
  const state = createDemoState(NOW);
  it('matches the holder of a demo payee, by email or IBAN', () => {
    expect(demoPayeeCheck(state, { email: 'NOOR@example.com' }, 'noor janssens').result).toBe('match');
    expect(demoPayeeCheck(state, { iban: 'BE32063742037002' }, 'Pieter Claes').result).toBe('match');
  });
  it('names the holder only on a close match, like the real check', () => {
    expect(demoPayeeCheck(state, { email: 'noor@example.com' }, 'N. Janssens')).toEqual({ result: 'close', name: 'Noor Janssens' });
    expect(demoPayeeCheck(state, { email: 'noor@example.com' }, 'Someone Else')).toEqual({ result: 'none' });
  });
  it('cannot check an account it does not know', () => {
    expect(demoPayeeCheck(state, { email: 'stranger@example.com' }, 'Anyone').result).toBe('unavailable');
  });
});
