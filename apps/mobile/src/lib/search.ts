// Search across the whole app (#153).
import { allDestinations, type Destination } from './destinations';

export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Every word of the query must start a word of the text. 0 = no match; higher is better. */
export function matchScore(query: string, label: string, extra = ''): number {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return 0;
  const l = fold(label), all = `${l} ${fold(extra)}`;
  const starts = (text: string, w: string) => text.startsWith(w) || new RegExp(`[^\\p{L}\\p{N}]${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(text);
  if (!words.every(w => starts(all, w))) return 0;
  return l.startsWith(fold(query)) ? 3 : words.every(w => starts(l, w)) ? 2 : 1;
}

export interface SearchTx { id: string; description: string; amount: number; currency?: string; reference?: string; createdAt: string }
export interface SearchPayee { id: string; name: string; email?: string | null; iban?: string | null }
export interface SearchWallet { id: string; label: string; iban: string; currency: string }

export interface SearchResults<T extends SearchTx, P extends SearchPayee, W extends SearchWallet> { places: Destination[]; payments: T[]; payees: P[]; accounts: W[] }

export function searchAll<T extends SearchTx, P extends SearchPayee, W extends SearchWallet>(
  query: string, data: { transactions: T[]; payees: P[]; wallets: W[] }, limit = 6,
): SearchResults<T, P, W> {
  const rank = <X,>(items: X[], score: (x: X) => number) =>
    items.map((x, i) => ({ x, i, s: score(x) })).filter(r => r.s > 0).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, limit).map(r => r.x);
  // "12,50" and "12.5" both find a €12.50 payment.
  const n = /^[€\s]*\d+([.,]\d{1,2})?$/.test(query.trim()) ? parseFloat(query.replace(/[€\s]/g, '').replace(',', '.')) : NaN;
  const amountHit = (a: number) => !Number.isNaN(n) && (Math.abs(a - n) < 0.005 || (Number.isInteger(n) && Math.floor(a) === n));
  const iban = query.replace(/\s/g, '').toUpperCase();
  const ibanHit = (v?: string | null) => iban.length >= 4 && !!v && v.toUpperCase().includes(iban);
  return {
    places: rank(allDestinations(), d => matchScore(query, d.label, `${d.keywords} ${d.hint}`)),
    payments: rank(data.transactions, t => matchScore(query, t.description, t.reference) || (amountHit(Number(t.amount)) ? 1 : 0)),
    payees: rank(data.payees, p => matchScore(query, p.name, p.email ?? '') || (ibanHit(p.iban) ? 1 : 0)),
    accounts: rank(data.wallets, w => matchScore(query, w.label, `${w.currency} account balance iban`) || (ibanHit(w.iban) ? 1 : 0)),
  };
}
