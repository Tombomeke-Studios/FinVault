import { describe, expect, it } from 'vitest';
import { matchScore, searchAll } from './search';
import { DESTINATIONS } from './destinations';

const data = {
  transactions: [
    { id: '1', description: 'Uber ride', amount: 12.5, createdAt: '' },
    { id: '2', description: 'Café Zoë', amount: 40, reference: 'TX-ABC', createdAt: '' },
  ],
  payees: [{ id: 'p', name: 'Jan Peeters', iban: 'BE68539007547034' }],
  wallets: [{ id: 'w', label: 'Savings Vault', iban: 'BE1', currency: 'EUR' }],
};

describe('searchAll', () => {
  it('finds screens by name and by what they are for', () => {
    expect(searchAll('budg', data).places[0].route).toBe('budgets');
    expect(searchAll('2fa', data).places[0].route).toBe('security');
    expect(searchAll('dark', data).places[0].route).toBe('settings');
  });
  it('finds payments by text without accents, reference and either amount notation', () => {
    expect(searchAll('zoe', data).payments[0].id).toBe('2');
    expect(searchAll('tx-abc', data).payments[0].id).toBe('2');
    expect(searchAll('12,50', data).payments[0].id).toBe('1');
    expect(searchAll('€12', data).payments[0].id).toBe('1');
  });
  it('finds payees by part of an IBAN, and accounts', () => {
    expect(searchAll('5390 0754', data).payees).toHaveLength(1);
    expect(searchAll('sav', data).accounts).toHaveLength(1);
  });
  it('returns nothing for an empty query and survives regex characters', () => {
    expect(searchAll('  ', data)).toEqual({ places: [], payments: [], payees: [], accounts: [] });
    expect(() => searchAll('((', data)).not.toThrow();
  });
});

it('matches word starts, not fragments', () => {
  expect(matchScore('ber', 'Uber')).toBe(0);
  expect(matchScore('ube', 'Uber')).toBe(3);
});

it('lists each destination once', () => {
  const routes = DESTINATIONS.flatMap(g => g.items.map(i => i.route));
  expect(new Set(routes).size).toBe(routes.length);
});
