// Built-in data for the in-browser demo on the marketing site (#165).
//
// The demo never calls the API: everything here is generated in the browser,
// relative to "now", so the charts always show the last six months. The
// customer is fictional (example.com address), the IBANs pass the mod-97
// check and the card numbers pass Luhn, so nothing in the demo looks broken
// to someone who checks. Pure functions, tested in demoData.test.ts.

import type { AppData, Beneficiary, CardItem, Goal, Merchant, MonthlyBar, SpendCat, Transaction, Wallet } from '../types';

export const DEMO_USER = {
  firstName: 'Lena',
  lastName: 'Maes',
  email: 'lena.maes@example.com',
  plan: 'Standard',
  memberSince: '2025',
};

export const CHECKING_ID = 'demo-checking';
export const SAVINGS_ID = 'demo-savings';

/** Labels and hues match CATS_META in components/UI.tsx. */
const CATEGORY_META: Record<string, { label: string; hue: number }> = {
  groceries: { label: 'Groceries', hue: 130 },
  dining:    { label: 'Dining & Cafés', hue: 28 },
  transport: { label: 'Transport', hue: 230 },
  shopping:  { label: 'Shopping', hue: 320 },
  bills:     { label: 'Bills & Utilities', hue: 200 },
  subs:      { label: 'Subscriptions', hue: 300 },
  health:    { label: 'Health', hue: 12 },
  travel:    { label: 'Travel', hue: 195 },
  other:     { label: 'Other', hue: 265 },
};

export interface DemoState {
  wallets: Wallet[];
  transactions: Transaction[];
  cards: CardItem[];
  goals: Goal[];
  beneficiaries: Beneficiary[];
}

/** YYYY-MM of a date, in local time (what the customer sees as "this month"). */
export function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// One month of everyday life: [day, description, merchant, category, amount, direction].
// 'in' = money arriving, 'out' = spending, 'save' = a move to the savings account.
type Line = [number, string, string, string, number, 'in' | 'out' | 'save'];
const MONTH_TEMPLATE: Line[] = [
  [1,  'Salary — Atelier Noord',    'Atelier Noord',  'income',    2850,  'in'],
  [2,  'To Savings',                'Savings',        'transfer',  300,   'save'],
  [1,  'Rent — Hof ter Linde',      'Hof ter Linde',  'bills',     950,   'out'],
  [3,  'Spotify Premium',           'Spotify',        'subs',      10.99, 'out'],
  [4,  'Delhaize Leuven',           'Delhaize',       'groceries', 64.30, 'out'],
  [6,  'NMBS train Leuven–Brussels','NMBS',           'transport', 18.40, 'out'],
  [8,  'Café Belge',                'Café Belge',     'dining',    23.50, 'out'],
  [9,  'Electricity — monthly',     'Luminus',        'bills',     78.00, 'out'],
  [11, 'Colruyt',                   'Colruyt',        'groceries', 52.15, 'out'],
  [12, 'Netflix',                   'Netflix',        'subs',      13.99, 'out'],
  [14, 'Bol.com order',             'Bol.com',        'shopping',  39.99, 'out'],
  [15, 'Uber trip',                 'Uber',           'transport', 14.20, 'out'],
  [18, 'Delhaize Leuven',           'Delhaize',       'groceries', 71.80, 'out'],
  [20, 'Pharmacy De Linde',         'Pharmacy',       'health',    16.45, 'out'],
  [21, 'Dinner with Noor',          'Le Petit Zinc',  'dining',    46.00, 'out'],
  [27, 'Colruyt',                   'Colruyt',        'groceries', 58.60, 'out'],
];

// Small month-to-month differences so the charts don't look copy-pasted.
const VARIATION = [1, 0.92, 1.08, 0.97, 1.12, 0.88];

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Six months of transactions up to `now`, newest first. */
export function demoTransactions(now: Date): Transaction[] {
  const out: Transaction[] = [];
  for (let back = 5; back >= 0; back--) {
    const factor = VARIATION[back];
    for (const [i, [day, description, merchant, category, amount, dir]] of MONTH_TEMPLATE.entries()) {
      const when = new Date(now.getFullYear(), now.getMonth() - back, day, 7 + (i % 9), (i * 7) % 60);
      if (when > now) continue;
      const fixed = dir !== 'out' || category === 'bills' || category === 'subs';
      out.push({
        id: `demo-tx-${monthKey(when)}-${i}`,
        reference: `TX-${monthKey(when).replace('-', '')}${String(i).padStart(2, '0')}`,
        senderWalletId: dir === 'in' ? null : CHECKING_ID,
        receiverWalletId: dir === 'in' ? CHECKING_ID : dir === 'save' ? SAVINGS_ID : null,
        amount: fixed ? amount : round2(amount * factor),
        currency: 'EUR',
        status: 'confirmed',
        type: dir === 'in' ? 'deposit' : 'transfer',
        description,
        createdAt: when.toISOString(),
        category,
        merchant,
      });
    }
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** A fresh demo account. Everything the visitor changes lives in memory only. */
export function createDemoState(now = new Date()): DemoState {
  const holder = `${DEMO_USER.firstName} ${DEMO_USER.lastName}`;
  const dueIn = (months: number) => {
    const d = new Date(now.getFullYear(), now.getMonth() + months, 1);
    return `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
  };
  return {
    wallets: [
      { id: CHECKING_ID, iban: 'BE36 0637 4201 5881', currency: 'EUR', type: 'checking', balance: 2486.2, interestRate: 0, name: 'Everyday' },
      { id: SAVINGS_ID,  iban: 'BE76 0637 4202 6995', currency: 'EUR', type: 'savings',  balance: 6850,   interestRate: 0.02, name: 'Savings' },
    ],
    transactions: demoTransactions(now),
    cards: [
      {
        id: 'demo-card-1', name: 'Everyday card', kind: 'physical', network: 'Visa',
        last4: '9272', number: '4518 7300 6214 9272', cvv: '317', holder,
        exp: `${String(now.getMonth() + 1).padStart(2, '0')}/${String((now.getFullYear() + 4) % 100).padStart(2, '0')}`,
        frozen: false, scheme: 'metal', walletId: CHECKING_ID, monthSpend: 0, limit: 2000,
      },
      {
        id: 'demo-card-2', name: 'Online shopping', kind: 'virtual', network: 'Mastercard',
        last4: '7602', number: '5355 2240 1183 7602', cvv: '584', holder,
        exp: `${String(now.getMonth() + 1).padStart(2, '0')}/${String((now.getFullYear() + 3) % 100).padStart(2, '0')}`,
        frozen: false, scheme: 'cyan', walletId: CHECKING_ID, monthSpend: 0, limit: 500,
      },
    ],
    // Goals are earmarks inside the savings account (#137): they add up to less than its balance.
    goals: [
      { id: 'demo-goal-lisbon', name: 'Lisbon trip',    target: 1800, saved: 1150, hue: 12,  icon: 'plane',  due: dueIn(5) },
      { id: 'demo-goal-buffer', name: 'Emergency fund', target: 6000, saved: 4200, hue: 158, icon: 'shield', due: 'No date' },
      { id: 'demo-goal-bike',   name: 'New bike',       target: 1500, saved: 650,  hue: 230, icon: 'car',    due: dueIn(9) },
    ],
    beneficiaries: [
      { id: 'demo-ben-1', name: 'Noor Janssens', email: 'noor@example.com' },
      { id: 'demo-ben-2', name: 'Pieter Claes',  iban: 'BE32 0637 4203 7002' },
      { id: 'demo-ben-3', name: 'Sofie Peeters', email: 'sofie@example.com' },
    ],
  };
}

type Flow = 'in' | 'out' | 'internal' | 'none';

/** Money in, money out, or a move between the customer's own accounts. */
export function txFlow(t: Transaction, mine: ReadonlySet<string>): Flow {
  const fromMine = !!t.senderWalletId && mine.has(t.senderWalletId);
  const toMine = !!t.receiverWalletId && mine.has(t.receiverWalletId);
  if (fromMine && toMine) return 'internal';
  if (toMine) return 'in';
  if (fromMine) return 'out';
  return 'none';
}

/** Everything the screens render, derived from the current demo state. */
export function buildDemoData(state: DemoState, now = new Date()): AppData {
  const { wallets, transactions, goals } = state;
  const mine = new Set(wallets.map(w => w.id));
  const thisMonth = monthKey(now);
  const spentThisMonth = transactions.filter(t => monthKey(new Date(t.createdAt)) === thisMonth && txFlow(t, mine) === 'out');

  const byCat = new Map<string, number>();
  const byMerchant = new Map<string, Merchant>();
  for (const t of spentThisMonth) {
    const cat = t.category && CATEGORY_META[t.category] ? t.category : 'other';
    byCat.set(cat, round2((byCat.get(cat) ?? 0) + t.amount));
    const name = t.merchant || t.description || 'Other';
    const m = byMerchant.get(name) ?? { name, cat, amount: 0 };
    m.amount = round2(m.amount + t.amount);
    byMerchant.set(name, m);
  }
  const spendByCat: SpendCat[] = [...byCat.entries()].map(([cat, amount]) => ({ cat, amount, ...CATEGORY_META[cat] }));
  const topMerchants = [...byMerchant.values()].sort((a, b) => b.amount - a.amount).slice(0, 3);

  const months: { key: string; bar: MonthlyBar }[] = [];
  for (let back = 5; back >= 0; back--) {
    const d = new Date(now.getFullYear(), now.getMonth() - back, 1);
    months.push({ key: monthKey(d), bar: { m: MONTH_NAMES[d.getMonth()], in: 0, out: 0 } });
  }
  for (const t of transactions) {
    const slot = months.find(x => x.key === monthKey(new Date(t.createdAt)));
    const flow = txFlow(t, mine);
    if (!slot || (flow !== 'in' && flow !== 'out')) continue;
    slot.bar[flow] += t.amount;
  }
  const monthly = months.map(({ bar }) => ({ m: bar.m, in: Math.round(bar.in), out: Math.round(bar.out) }));

  const total = wallets.reduce((s, w) => s + w.balance, 0);
  const balanceTrend = [Math.round(total)];
  let running = total;
  for (let i = monthly.length - 1; i > 0; i--) {
    running -= monthly[i].in - monthly[i].out;
    balanceTrend.unshift(Math.max(0, Math.round(running)));
  }

  // A card's spend is its account's spending this month, split by what it's for.
  const onlineSpend = round2(spentThisMonth.filter(t => t.category === 'subs' || t.category === 'shopping').reduce((s, t) => s + t.amount, 0));
  const cardSpend = round2(spentThisMonth.reduce((s, t) => s + t.amount, 0) - onlineSpend);
  const cards = state.cards.map(c => ({ ...c, monthSpend: c.kind === 'virtual' ? onlineSpend : cardSpend }));

  return {
    user: {
      ...DEMO_USER,
      initials: `${DEMO_USER.firstName[0]}${DEMO_USER.lastName[0]}`,
      plan: `FinVault ${DEMO_USER.plan}`,
    },
    wallets, transactions, cards, goals,
    spendByCat, monthly, balanceTrend, topMerchants,
  };
}

/** A random 16-digit card number that passes the Luhn check, grouped in fours. */
export function demoCardNumber(prefix = '4', random: () => number = Math.random): string {
  const digits = prefix.split('').map(Number);
  while (digits.length < 15) digits.push(Math.floor(random() * 10));
  const sum = digits.reverse().reduce((s, d, i) => s + (i % 2 === 0 ? (d * 2 > 9 ? d * 2 - 9 : d * 2) : d), 0);
  digits.reverse().push((10 - (sum % 10)) % 10);
  return digits.join('').replace(/(\d{4})(?=\d)/g, '$1 ');
}
