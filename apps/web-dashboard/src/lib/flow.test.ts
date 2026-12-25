import { describe, expect, it } from 'vitest';
import { monthKey, monthlyCashflow, signedAmount, txFlow } from './flow';

const mine = new Set(['chk', 'sav']);
const tx = (from: string | null, to: string | null, amount = 100, createdAt = '2026-12-02T10:00:00') =>
  ({ senderWalletId: from, receiverWalletId: to, amount, createdAt });

describe('txFlow', () => {
  it('classifies money in, money out and moves between my own wallets', () => {
    expect(txFlow(tx('ext', 'chk'), mine)).toBe('in');
    expect(txFlow(tx('chk', 'ext'), mine)).toBe('out');
    expect(txFlow(tx(null, 'chk'), mine)).toBe('in'); // deposit
    expect(txFlow(tx('chk', 'sav'), mine)).toBe('internal');
  });

  it('takes the sign from the wallet being looked at', () => {
    expect(txFlow(tx('chk', 'sav'), mine, 'chk')).toBe('out');
    expect(txFlow(tx('chk', 'sav'), mine, 'sav')).toBe('in');
  });
});

describe('signedAmount', () => {
  it('is +, − or 0 for an internal move', () => {
    expect(signedAmount(tx('ext', 'chk', 25), mine)).toBe(25);
    expect(signedAmount(tx('chk', 'ext', 25), mine)).toBe(-25);
    expect(signedAmount(tx('chk', 'sav', 25), mine)).toBe(0);
    expect(signedAmount({ ...tx('ext', 'chk'), amount: '12.5' }, mine)).toBe(12.5);
  });
});

describe('monthlyCashflow', () => {
  const now = new Date(2026, 11, 15);

  it('keys by year and month, so last year\'s December stays out of this one', () => {
    expect(monthKey(new Date(2026, 0, 31))).toBe('2026-01');
    const flow = monthlyCashflow([tx('ext', 'chk', 50, '2025-12-10T12:00:00'), tx('ext', 'chk', 70)], mine, now);
    expect(flow).toHaveLength(6);
    expect(flow[5]).toMatchObject({ key: '2026-12', m: 'Dec', in: 70, out: 0 });
    expect(flow[0].key).toBe('2026-07');
  });

  it('leaves internal moves out of both in and out', () => {
    const flow = monthlyCashflow([tx('chk', 'sav', 500), tx('chk', 'ext', 30)], mine, now);
    expect(flow[5]).toMatchObject({ in: 0, out: 30 });
  });
});
