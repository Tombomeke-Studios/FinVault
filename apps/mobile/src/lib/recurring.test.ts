import { describe, expect, it } from 'vitest';
import { detectRecurring, monthlyCost, nextCharge } from './recurring';

const mine = new Set(['me']);
const now = new Date(2026, 11, 20);
const pay = (description: string, amount: number, y: number, m: number, d: number, over = {}) =>
  ({ description, amount, senderWalletId: 'me', receiverWalletId: 'x', createdAt: new Date(y, m, d).toISOString(), ...over });

describe('detectRecurring', () => {
  it('finds a steady monthly payment and predicts the next one', () => {
    const [r] = detectRecurring([pay('Gym', 29, 2026, 11, 3), pay('Gym', 29, 2026, 10, 3), pay('Gym', 27, 2026, 9, 3)], mine, now);
    expect(r).toMatchObject({ cadence: 'monthly', amount: 29, count: 3, likely: false });
    expect(new Date(r.nextAt)).toEqual(new Date(2027, 0, 3));
  });
  it('ignores irregular payments, very different amounts and money that is not spending', () => {
    expect(detectRecurring([pay('Bakery', 5, 2026, 11, 3), pay('Bakery', 5, 2026, 11, 6), pay('Bakery', 5, 2026, 10, 1)], mine, now)).toEqual([]);
    expect(detectRecurring([pay('Garage', 40, 2026, 11, 3), pay('Garage', 900, 2026, 10, 3)], mine, now)).toEqual([]);
    expect(detectRecurring([pay('Gym', 29, 2026, 11, 3, { receiverWalletId: 'me' }), pay('Gym', 29, 2026, 10, 3, { receiverWalletId: 'me' })], mine, now)).toEqual([]);
  });
  it('marks a known subscription seen once as likely, and drops one that stopped', () => {
    expect(detectRecurring([pay('Spotify Premium', 10.99, 2026, 11, 10)], mine, now)[0]).toMatchObject({ merchant: 'Spotify', likely: true });
    expect(detectRecurring([pay('Spotify', 10.99, 2026, 5, 1), pay('Spotify', 10.99, 2026, 6, 1)], mine, now)).toEqual([]);
  });
});

it('keeps month ends inside the month', () => {
  expect(new Date(nextCharge(new Date(2027, 0, 31).getTime(), 'monthly'))).toEqual(new Date(2027, 1, 28));
});

it('averages cadences into a monthly cost', () => {
  expect(monthlyCost([{ amount: 12, cadence: 'yearly', currency: 'EUR' }, { amount: 10, cadence: 'monthly', currency: 'EUR' }, { amount: 99, cadence: 'monthly', currency: 'USD' }])).toBe(11);
});
