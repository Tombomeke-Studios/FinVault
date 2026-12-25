import { describe, expect, it } from 'vitest';
import { search } from './search';

const data = {
  payees: [{ id: 'b1', name: 'Zoë Peeters', email: 'zoe@example.com' }],
  wallets: [{ id: 'w1', type: 'pocket', currency: 'USD', iban: 'BE95377480802058', balance: 108 }],
  transactions: [{ id: 't1', description: 'Pizza restaurant', amount: 12.5, reference: 'TX-AB12', createdAt: '2026-12-01' }],
};
const routes = (q: string) => search(q, data).map(h => h.route);

describe('search', () => {
  it('finds screens by name or keyword', () => {
    expect(routes('disp')[0]).toBe('disputes');
    expect(routes('password')).toContain('security');
  });
  it('finds people without accents, accounts by IBAN, payments by amount or reference', () => {
    expect(routes('zoe')).toEqual(['transfer?to=b1']);
    expect(routes('BE95 3774')).toEqual(['account:w1']);
    expect(routes('12,50')).toEqual(['transactions?tx=t1']);
    expect(routes('tx-ab12')).toEqual(['transactions?tx=t1']);
  });
  it('matches word starts only, and suggests screens when empty', () => {
    expect(routes('izza')).toEqual([]);
    expect(search('', data).every(h => h.group === 'Screens')).toBe(true);
  });
});
