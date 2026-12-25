import { describe, expect, it } from 'vitest';
import { dailyBalances, indexAt, plot, receivedAmount, smoothPath } from './chart';

const now = new Date(2026, 11, 20, 15);
const at = (d: number, h = 12) => new Date(2026, 11, d, h).toISOString();
const W = new Set(['a', 'b']);

describe('dailyBalances', () => {
  it('works back from today through money in and out', () => {
    const pts = dailyBalances(100, [
      { amount: 30, senderWalletId: 'a', receiverWalletId: 'x', createdAt: at(20) },
      { amount: 50, senderWalletId: null, receiverWalletId: 'a', createdAt: at(19) },
    ], W, now, 4);
    expect(pts.map(p => p.value)).toEqual([80, 80, 130, 100]);
  });
  it('is not moved by a transfer between the same wallets', () => {
    expect(dailyBalances(100, [{ amount: 40, senderWalletId: 'a', receiverWalletId: 'b', createdAt: at(20) }], W, now, 2).map(p => p.value)).toEqual([100, 100]);
  });
  it('reads the amount bought from an exchange', () => {
    const fx = { amount: 108, currency: 'USD', description: 'FX exchange: 108 USD → 100 EUR @ 0.925926', createdAt: at(20) };
    expect(receivedAmount(fx, 'EUR')).toBe(100);
    expect(receivedAmount({ amount: 5, currency: 'EUR', createdAt: at(20) }, 'EUR')).toBe(5);
  });
});

describe('geometry', () => {
  it('plots high values at the top and a flat line in the middle', () => {
    expect(plot([0, 10], 100, 50, 5)).toEqual([{ x: 0, y: 45 }, { x: 100, y: 5 }]);
    expect(plot([7, 7], 100, 50)[0].y).toBe(25);
    expect(smoothPath(plot([1, 5, 2], 100, 50))).toMatch(/^M 0 .* C /);
    expect(smoothPath([])).toBe('');
  });
  it('maps a touch to the nearest point and clamps', () => {
    expect(indexAt(51, 100, 11)).toBe(5);
    expect(indexAt(-20, 100, 11)).toBe(0);
    expect(indexAt(400, 100, 11)).toBe(10);
  });
});
