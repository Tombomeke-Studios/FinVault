import { describe, expect, it } from 'vitest';
import { buildSnapshot, linkRoute, parseSnapshot, signedOutSnapshot, widgetUrl } from './widget';
import { parseEpcQr } from './epc';

const colors = { bg: '#000000', surface: '#111111', text: '#ffffff', text2: '#cccccc', pos: '#00ff00', neg: '#ff0000', warn: '#ffff00', accent: '#00ff00', onAccent: '#000000' };
const wallets = [{ id: 'chk', currency: 'EUR', balance: 100.5, iban: 'BE68539007547034' }, { id: 'sav', currency: 'EUR', balance: 50 }, { id: 'usd', currency: 'USD', balance: 900 }];
const tx = (day: number, senderWalletId: string, receiverWalletId: string, description = 'Coffee') =>
  ({ amount: 5, currency: 'EUR', senderWalletId, receiverWalletId, description, createdAt: new Date(2026, 11, day) });
type Extra = Partial<Parameters<typeof buildSnapshot>[0]>;
const build = (transactions: ReturnType<typeof tx>[], extra: Extra = {}) => buildSnapshot({
  wallets, transactions, colors, now: new Date(2026, 11, 25, 9, 5),
  money: (v, c, signed) => `${signed && v > 0 ? '+' : ''}${v} ${c}`, title: d => d || 'Transaction', goalColor: h => `#${h}`,
  spendByCat: [], monthly: [], goals: [], budgets: [], scheduled: [], requests: [], holder: 'Ada Peeters', ...extra,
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
    expect(signedOutSnapshot(colors)).toEqual({
      signedIn: false, balance: '', payments: [], updated: '', colors,
      trend: { points: [], change: '', direction: 'flat' }, spending: { label: '', total: '', compare: '', months: [], top: [] },
      goals: [], budgets: [], upcoming: [], receive: { code: '', name: '', iban: '' },
    });
  });
  it('fills in what a snapshot from an older version lacks', () => {
    const { bg, text } = colors;
    const s = parseSnapshot(JSON.stringify({ signedIn: true, balance: '5', payments: [], updated: 'x', colors: { bg: '#123456', text } }), colors);
    expect(s).toMatchObject({ signedIn: true, balance: '5', goals: [], colors: { bg: '#123456', neg: '#ff0000' } });
    expect(parseSnapshot('{broken', colors)).toEqual(signedOutSnapshot({ ...colors, bg }));
  });
  it('draws 30 days of balance and the change over them', () => {
    const { trend } = build([tx(20, 'x', 'chk')]);
    expect(trend.points).toHaveLength(30);
    expect([trend.points[0], trend.points[29], trend.change, trend.direction]).toEqual([0, 1, '+5 EUR', 'up']);
    expect(build([]).trend).toMatchObject({ change: '0 EUR', direction: 'flat' });
    expect(build([]).trend.points[0]).toBe(0.5);
  });
  it('sets this month next to the earlier ones', () => {
    const { spending } = build([], { spendByCat: [{ label: 'Bills', amount: 10 }, { label: 'Travel', amount: 30 }, { label: 'Other', amount: 0 }], monthly: [{ m: 'Nov', out: 80 }, { m: 'Dec', out: 40 }] });
    expect(spending).toEqual({
      label: 'Spent in December', total: '40 EUR', compare: '80 EUR in all of last month',
      months: [{ m: 'Nov', share: 1 }, { m: 'Dec', share: 0.5 }], top: [{ label: 'Travel', amount: '30 EUR' }, { label: 'Bills', amount: '10 EUR' }],
    });
    expect(build([], { monthly: [{ m: 'Dec', out: 0 }] }).spending.months).toEqual([{ m: 'Dec', share: 0 }]);
  });
  it('puts the goal closest to done first and finished ones last', () => {
    const goal = (name: string, saved: number) => ({ name, saved, target: 100, hue: 12 });
    expect(build([], { goals: [goal('a', 10), goal('done', 100), goal('b', 90), goal('c', 5)] }).goals.map(g => [g.name, g.pct])).toEqual([['b', 90], ['a', 10], ['c', 5]]);
  });
  it('says what is left in a budget, or how far over it is', () => {
    const b = (category: string, currentSpend: number, monthlyLimit = 100) => ({ category, currentSpend, monthlyLimit });
    expect(build([], { budgets: [b('ok', 20), b('over', 130), b('near', 85), b('none', 5, 0)] }).budgets).toEqual([
      { name: 'over', pct: 100, left: '30 EUR over', state: 'over' },
      { name: 'near', pct: 85, left: '15 EUR left', state: 'near' },
      { name: 'ok', pct: 20, left: '80 EUR left', state: 'ok' },
    ]);
  });
  it('lists requests to pay, then the next month of payments by date, each once', () => {
    const plan = (targetName: string, nextRunAt: Date, amount = 700, status = 'active') => ({ targetName, nextRunAt: nextRunAt.toISOString(), amount, status });
    const rent = (month: number) => ({ ...tx(1, 'chk', 'x', 'Rent'), amount: 700, createdAt: new Date(2026, month, 1) });
    const { upcoming } = build([rent(10), rent(11), tx(20, 'chk', 'x', 'Netflix')], {
      scheduled: [plan('Landlord', new Date(2027, 0, 1)), plan('Later', new Date(2027, 2, 1)), plan('Paused', new Date(2026, 11, 28), 5, 'paused')],
      requests: [{ status: 'pending', direction: 'incoming', amount: 12, description: 'Pizza' }, { status: 'paid', direction: 'incoming', amount: 1 }, { status: 'pending', direction: 'outgoing', amount: 2 }],
    });
    expect(upcoming.map(u => [u.title, u.when, u.request])).toEqual([['Pizza', 'Requested', true], ['Landlord', '1 Jan', false], ['Netflix', 'Around 20 Jan', false]]);
  });
  it('makes a QR code for the first euro account, and none without a name or IBAN', () => {
    const { receive } = build([]);
    expect(parseEpcQr(receive.code)).toMatchObject({ name: 'Ada Peeters', iban: 'BE68539007547034' });
    expect(receive.iban).toBe('BE68 5390 0754 7034');
    expect(build([], { holder: ' ' }).receive.code).toBe('');
    expect(build([], { wallets: [{ id: 'usd', currency: 'USD', balance: 1, iban: 'BE1' }] }).receive.code).toBe('');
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
