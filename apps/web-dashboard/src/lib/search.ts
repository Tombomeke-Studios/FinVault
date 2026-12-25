// What the command palette finds (#157): screens, people, accounts and payments.
import { walletLabel } from './wallets';
import { txTitle } from './transactions';

export interface Destination { route: string; label: string; icon: string; hint: string; keywords: string }

/** Every screen. A new screen gets an entry here, so it can be found by name. */
export const DESTINATIONS: Destination[] = [
  { route: 'transfer', label: 'Send money', icon: 'send', hint: 'To an email or IBAN', keywords: 'pay transfer payment' },
  { route: 'transfer?request=1', label: 'Request money', icon: 'qr', hint: 'Ask with an email or QR', keywords: 'receive ask' },
  { route: 'overview', label: 'Overview', icon: 'grid', hint: 'Balance and accounts', keywords: 'home dashboard' },
  { route: 'transactions', label: 'Activity', icon: 'list', hint: 'Every payment', keywords: 'transactions history export csv' },
  { route: 'cards', label: 'Cards', icon: 'card', hint: 'Freeze, limits, details', keywords: 'freeze pin limit visa mastercard' },
  { route: 'analytics', label: 'Insights', icon: 'chart', hint: 'Where your money goes', keywords: 'analytics spending statistics' },
  { route: 'savings', label: 'Goals', icon: 'targetRing', hint: 'Save for something', keywords: 'savings vault' },
  { route: 'budgets', label: 'Budgets', icon: 'target', hint: 'Limits per category', keywords: 'limit spending' },
  { route: 'scheduled-payments', label: 'Scheduled payments', icon: 'calendar', hint: 'Rent, standing orders', keywords: 'recurring standing order rent' },
  { route: 'fx-exchange', label: 'Exchange', icon: 'globe', hint: 'Other currencies', keywords: 'fx currency dollar pound franc pocket' },
  { route: 'invoices', label: 'Invoices', icon: 'file-text', hint: 'Receipts and requests', keywords: 'receipts payment requests pdf' },
  { route: 'mandates', label: 'Direct debits', icon: 'repeat', hint: 'Who may collect', keywords: 'mandates sepa' },
  { route: 'disputes', label: 'Disputes', icon: 'alert-triangle', hint: 'Report a payment', keywords: 'report fraud problem help' },
  { route: 'security', label: 'Security', icon: 'shield', hint: 'Password, 2FA, sessions', keywords: 'password two-factor sessions devices' },
  { route: 'notifications', label: 'Notifications', icon: 'bell', hint: 'Alerts', keywords: 'messages inbox' },
  { route: 'settings', label: 'Settings', icon: 'settings', hint: 'Theme, plan, profile', keywords: 'theme dark light plan profile appearance' },
];

export interface Hit { key: string; group: 'Screens' | 'People' | 'Accounts' | 'Payments'; label: string; hint: string; icon: string; route: string; amount?: { value: number; currency: string } }

export interface Searchable {
  payees: { id: string; name: string; email?: string | null; iban?: string | null }[];
  wallets: { id: string; name?: string; type: string; currency: string; iban: string; balance: number }[];
  transactions: { id: string; description: string; amount: number; currency?: string; reference?: string; createdAt: string }[];
}

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Every word of the query must start a word of the text. 0 = no match; higher is better. */
export function matchScore(query: string, label: string, extra = ''): number {
  const words = fold(query).split(/[^\p{L}\p{N}@.]+/u).filter(Boolean);
  if (!words.length) return 0;
  const l = fold(label), all = `${l} ${fold(extra)}`;
  const starts = (text: string, w: string) => text.split(/[^\p{L}\p{N}@.]+/u).some(t => t.startsWith(w));
  if (!words.every(w => starts(all, w))) return 0;
  return l.startsWith(fold(query)) ? 3 : words.every(w => starts(l, w)) ? 2 : 1;
}

export function search(query: string, data: Searchable, limit = 5): Hit[] {
  if (!query.trim()) return DESTINATIONS.slice(0, 8).map(d => screenHit(d));
  const rank = <X,>(items: X[], score: (x: X) => number) =>
    items.map((x, i) => ({ x, i, s: score(x) })).filter(r => r.s > 0).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, limit).map(r => r.x);
  // "12,50" and "12.5" both find a €12.50 payment; "12" finds any €12-something.
  const n = /^[€\s]*\d+([.,]\d{1,2})?$/.test(query.trim()) ? parseFloat(query.replace(/[€\s]/g, '').replace(',', '.')) : NaN;
  const amountHit = (a: number) => !Number.isNaN(n) && (Math.abs(a - n) < 0.005 || (Number.isInteger(n) && Math.floor(a) === n));
  const iban = query.replace(/\s/g, '').toUpperCase();
  const ibanHit = (v?: string | null) => iban.length >= 4 && !!v && v.replace(/\s/g, '').toUpperCase().includes(iban);
  return [
    ...rank(DESTINATIONS, d => matchScore(query, d.label, `${d.keywords} ${d.hint}`)).map(screenHit),
    ...rank(data.payees, p => matchScore(query, p.name, p.email ?? '') || (ibanHit(p.iban) ? 1 : 0))
      .map((p): Hit => ({ key: `p-${p.id}`, group: 'People', label: p.name, hint: p.email || p.iban || '', icon: 'user', route: `transfer?to=${p.id}` })),
    ...rank(data.wallets, w => matchScore(query, walletLabel(w), `${w.currency} account balance iban`) || (ibanHit(w.iban) ? 1 : 0))
      .map((w): Hit => ({ key: `w-${w.id}`, group: 'Accounts', label: walletLabel(w), hint: w.iban, icon: 'wallet', route: `account:${w.id}`, amount: { value: w.balance, currency: w.currency } })),
    ...rank(data.transactions, t => matchScore(query, t.description || '', t.reference) || (amountHit(Number(t.amount)) ? 1 : 0))
      .map((t): Hit => ({ key: `t-${t.id}`, group: 'Payments', label: txTitle(t.description), hint: new Date(t.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), icon: 'list', route: `transactions?tx=${t.id}`, amount: { value: Number(t.amount), currency: t.currency || 'EUR' } })),
  ];
}

function screenHit(d: Destination): Hit {
  return { key: `s-${d.route}`, group: 'Screens', label: d.label, hint: d.hint, icon: d.icon, route: d.route };
}
