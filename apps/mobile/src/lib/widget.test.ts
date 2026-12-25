import { describe, expect, it } from 'vitest';
import { buildSnapshot, linkRoute, signedOutSnapshot, widgetUrl } from './widget';

const colors = { bg: '#000000', surface: '#111111', text: '#ffffff', text2: '#cccccc', pos: '#00ff00', accent: '#00ff00', onAccent: '#000000' };
const wallets = [{ id: 'chk', currency: 'EUR', balance: 100.5 }, { id: 'sav', currency: 'EUR', balance: 50 }, { id: 'usd', currency: 'USD', balance: 900 }];
const tx = (day: number, senderWalletId: string, receiverWalletId: string, description = 'Coffee') =>
  ({ amount: 5, currency: 'EUR', senderWalletId, receiverWalletId, description, createdAt: new Date(2026, 11, day) });
const build = (transactions: ReturnType<typeof tx>[]) => buildSnapshot({
  wallets, transactions, colors, now: new Date(2026, 11, 25, 9, 5),
  money: (v, c, signed) => `${signed && v > 0 ? '+' : ''}${v} ${c}`, title: d => d || 'Transaction',
});

describe('widget snapshot', () => {
  it('totals the euro accounts like Home and says when', () => {
    expect(build([])).toMatchObject({ signedIn: true, balance: '150.5 EUR', updated: '25 Dec, 09:05', payments: [] });
  });
  it('shows the four newest payments, with own moves unsigned', () => {
    const s = build([tx(1, 'chk', 'x'), tx(5, 'x', 'chk'), tx(4, 'chk', 'sav'), tx(3, 'chk', 'x'), tx(2, 'chk', 'x')]);
    expect(s.payments.map(p => p.amount)).toEqual(['+5 EUR', '5 EUR', '-5 EUR', '-5 EUR']);
    expect(s.payments.map(p => p.incoming)).toEqual([true, false, false, false]);
  });
  it('keeps nothing about the customer after signing out', () => {
    expect(signedOutSnapshot(colors)).toEqual({ signedIn: false, balance: '', payments: [], updated: '', colors });
  });
});

describe('widget links', () => {
  it('opens its own links', () => {
    expect(linkRoute(widgetUrl('scan'))).toBe('transfer:scan');
    expect(linkRoute(widgetUrl('topup'))).toBe('topup');
  });
  it('ignores everything else', () => {
    for (const url of [null, '', 'finvault://open/transfer:to=1', 'finvault://open/send?amount=9', 'finvault://open/constructor', 'https://open/send', 'finvault://open/']) {
      expect(linkRoute(url)).toBeNull();
    }
  });
});
