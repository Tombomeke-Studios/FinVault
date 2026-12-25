import { describe, expect, it } from 'vitest';
import { txAmount, txCategory, txTitle } from './transactions';

const mine = new Set(['eur', 'chf']);
const fx = { amount: 12.5, currency: 'EUR', senderWalletId: 'eur', receiverWalletId: 'chf', description: 'FX exchange: 12.5 EUR → 12.12 CHF', createdAt: 0 };

describe('transactions', () => {
  it('shows an exchange in what each wallet saw', () => {
    expect(txAmount(fx, mine)).toEqual({ flow: 'internal', value: 12.5, currency: 'EUR' });
    expect(txAmount(fx, mine, { id: 'chf', currency: 'CHF' })).toEqual({ flow: 'in', value: 12.12, currency: 'CHF' });
    expect(txAmount(fx, mine, { id: 'eur', currency: 'EUR' })).toEqual({ flow: 'out', value: -12.5, currency: 'EUR' });
    expect(txTitle(fx.description)).toBe('EUR to CHF');
    expect(txCategory(fx, mine)).toBe('exchange');
  });
  it('gives money in and own moves their own icon, spending its category', () => {
    expect(txCategory({ ...fx, description: 'Salary', senderWalletId: null }, mine)).toBe('deposit');
    expect(txCategory({ ...fx, description: 'To savings' }, mine)).toBe('internal');
    expect(txCategory({ ...fx, description: 'Pizza restaurant', receiverWalletId: 'x' }, mine)).toBe('dining');
    expect(txCategory({ ...fx, description: 'Sarah', receiverWalletId: 'x' }, mine)).toBe('transfer');
  });
});
