// Built-in data for the in-browser demo on the marketing site (#165).
//
// The demo never calls the API: everything here is generated in the browser,
// relative to "now", so the charts always show the last six months. The
// customer is fictional (example.com address), the IBANs pass the mod-97
// check and the card numbers pass Luhn, so nothing in the demo looks broken
// to someone who checks. Spending and cash flow use the same rules as the
// app (lib/flow.ts, lib/categories.ts). Pure functions, tested in demoData.test.ts.

import type { AppData, Beneficiary, CardItem, Goal, SpendCat, Transaction, Wallet } from '../types';
import { categorize } from '../lib/categories';
import { monthKey, monthlyCashflow, txFlow } from '../lib/flow';
import type { PayeeCheck } from '../lib/payee';
import { perksFor } from '../lib/plans';

export const DEMO_USER = {
  firstName: 'Lena',
  lastName: 'Maes',
  email: 'lena.maes@example.com',
  plan: 'Standard',
  memberSince: '2025',
};

export const CHECKING_ID = 'demo-checking';
export const SAVINGS_ID = 'demo-savings';

/** Labels and hues match the category colours in components/UI.tsx. */
const CATEGORY_META: Record<string, { label: string; hue: number }> = {
  groceries: { label: 'Groceries', hue: 130 }, dining: { label: 'Dining', hue: 28 },
  transport: { label: 'Transport', hue: 230 }, shopping: { label: 'Shopping', hue: 320 },
  subs: { label: 'Subscriptions', hue: 300 }, bills: { label: 'Bills', hue: 200 },
  travel: { label: 'Travel', hue: 195 }, other: { label: 'Other', hue: 265 },
};

export interface DemoBudget { id: string; category: string; monthlyLimit: number; currentSpend: number }

export interface DemoState {
  wallets: Wallet[];
  transactions: Transaction[];
  cards: CardItem[];
  goals: Goal[];
  beneficiaries: Beneficiary[];
  /** Monthly limits per category; spend is worked out from the transactions. */
  budgetLimits: Record<string, number>;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// One month of everyday life: [day, description, amount, direction].
// 'in' = money arriving, 'out' = spending, 'save' = a move to the savings account.
// Descriptions are what lib/categories.ts sorts into categories.
type Line = [number, string, number, 'in' | 'out' | 'save'];
const MONTH_TEMPLATE: Line[] = [
  [1,  'Salary — Atelier Noord',     2850,  'in'],
  [1,  'Rent — Hof ter Linde',       950,   'out'],
  [2,  'To Savings',                 300,   'save'],
  [3,  'Spotify Premium',            10.99, 'out'],
  [4,  'Delhaize Leuven',            64.30, 'out'],
  [6,  'NMBS train Leuven–Brussels', 18.40, 'out'],
  [8,  'Café Belge',                 23.50, 'out'],
  [9,  'Electricity — Luminus',      78.00, 'out'],
  [11, 'Colruyt',                    52.15, 'out'],
  [12, 'Netflix',                    13.99, 'out'],
  [14, 'Bol.com order',              39.99, 'out'],
  [15, 'Uber',                       14.20, 'out'],
  [18, 'Delhaize Leuven',            71.80, 'out'],
  [21, 'Dinner with Noor',           46.00, 'out'],
  [24, 'Colruyt',                    58.60, 'out'],
  [27, 'Pharmacy De Linde',          16.45, 'out'],
];

// Small month-to-month differences so the charts don't look copy-pasted.
const VARIATION = [1, 0.92, 1.08, 0.97, 1.12, 0.88];

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Six months of transactions up to `now`, newest first. */
export function demoTransactions(now: Date): Transaction[] {
  const out: Transaction[] = [];
  for (let back = 5; back >= 0; back--) {
    const factor = VARIATION[back];
    for (const [i, [day, description, amount, dir]] of MONTH_TEMPLATE.entries()) {
      const when = new Date(now.getFullYear(), now.getMonth() - back, day, 7 + (i % 9), (i * 7) % 60);
      if (when > now) continue;
      const { cat } = categorize(description);
      const fixed = dir !== 'out' || cat === 'bills' || cat === 'subs';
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
  const exp = (years: number) => `${String(now.getMonth() + 1).padStart(2, '0')}/${String((now.getFullYear() + years) % 100).padStart(2, '0')}`;
  return {
    wallets: [
      { id: CHECKING_ID, iban: 'BE36 0637 4201 5881', currency: 'EUR', type: 'checking', balance: 2486.2, interestRate: 0, name: 'Everyday' },
      { id: SAVINGS_ID,  iban: 'BE76 0637 4202 6995', currency: 'EUR', type: 'savings',  balance: 6850,   interestRate: 0.02, name: 'Savings' },
    ],
    transactions: demoTransactions(now),
    cards: [
      { id: 'demo-card-1', name: 'Everyday card', kind: 'physical', network: 'Visa', last4: '9272', number: '4518 7300 6214 9272', cvv: '317', holder, exp: exp(4), frozen: false, scheme: 'violet', walletId: CHECKING_ID, monthSpend: 0, limit: 2000 },
      { id: 'demo-card-2', name: 'Online shopping', kind: 'virtual', network: 'Mastercard', last4: '7602', number: '5355 2240 1183 7602', cvv: '584', holder, exp: exp(3), frozen: false, scheme: 'cyan', walletId: CHECKING_ID, monthSpend: 0, limit: 500 },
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
    budgetLimits: { groceries: 300, dining: 120 },
  };
}

/** This month's outgoing payments (own-account moves excluded). */
function spentThisMonth(state: DemoState, now: Date): Transaction[] {
  const mine = new Set(state.wallets.map(w => w.id));
  return state.transactions.filter(t => monthKey(new Date(t.createdAt)) === monthKey(now) && txFlow(t, mine) === 'out');
}

/** Budgets with this month's spend per category, for Insights. */
export function demoBudgets(state: DemoState, now = new Date()): DemoBudget[] {
  const spent = spentThisMonth(state, now);
  return Object.entries(state.budgetLimits).map(([category, monthlyLimit]) => ({
    id: `demo-budget-${category}`,
    category,
    monthlyLimit,
    currentSpend: round2(spent.filter(t => categorize(t.description).cat === category).reduce((s, t) => s + t.amount, 0)),
  }));
}

/** Everything the screens render, derived from the current demo state. */
export function buildDemoData(state: DemoState, now = new Date(), plan = DEMO_USER.plan): AppData {
  const { transactions, goals } = state;
  // Savings pay the plan's rate, as in the app (#167).
  const wallets = state.wallets.map(w => (w.type === 'savings' ? { ...w, interestRate: perksFor(plan).savingsRate } : w));
  const mine = new Set(wallets.map(w => w.id));
  const spent = spentThisMonth(state, now);

  const byCat = new Map<string, number>();
  for (const t of spent) {
    const { cat } = categorize(t.description);
    byCat.set(cat, round2((byCat.get(cat) ?? 0) + t.amount));
  }
  const spendByCat: SpendCat[] = [...byCat.entries()].map(([cat, amount]) => ({ cat, amount, ...CATEGORY_META[cat] }));

  const monthly = monthlyCashflow(transactions, mine, now).map(({ m, in: i, out }) => ({ m, in: i, out }));

  const total = wallets.filter(w => w.currency === 'EUR').reduce((s, w) => s + w.balance, 0);
  const balanceTrend = [Math.round(total)];
  let running = total;
  for (let i = monthly.length - 1; i > 0; i--) {
    running -= monthly[i].in - monthly[i].out;
    balanceTrend.unshift(Math.max(0, Math.round(running)));
  }

  // A card's spend is computed from the account's payments, like the app (#140):
  // the virtual card takes online shopping and subscriptions, the physical one the rest.
  const online = (t: Transaction) => ['subs', 'shopping'].includes(categorize(t.description).cat);
  const onlineSpend = round2(spent.filter(online).reduce((s, t) => s + t.amount, 0));
  const cardSpend = round2(spent.filter(t => !online(t)).reduce((s, t) => s + t.amount, 0));
  const cards = state.cards.map(c => ({ ...c, monthSpend: c.kind === 'virtual' ? onlineSpend : cardSpend }));

  return {
    user: {
      ...DEMO_USER,
      initials: `${DEMO_USER.firstName[0]}${DEMO_USER.lastName[0]}`,
      plan: `FinVault ${plan}`,
    },
    wallets, transactions, cards, goals,
    spendByCat, monthly, balanceTrend,
  };
}

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * The demo's stand-in for the server's Verification of Payee check (#141): it
 * knows the holders of the demo payees only. Same name → match; same surname
 * or first name → close (and tells the holder's name, like the real check);
 * anything else → none. An unknown account can't be checked.
 */
export function demoPayeeCheck(state: DemoState, target: { email?: string; iban?: string }, typedName: string): PayeeCheck {
  const iban = target.iban?.replace(/\s+/g, '').toUpperCase();
  const holder = state.beneficiaries.find(b =>
    (target.email && b.email?.toLowerCase() === target.email.toLowerCase()) ||
    (iban && b.iban?.replace(/\s+/g, '').toUpperCase() === iban));
  if (!holder) return { result: 'unavailable' };
  const typed = norm(typedName);
  const real = norm(holder.name);
  if (typed === real) return { result: 'match' };
  const t = typed.split(' '), r = real.split(' ');
  if (t.some(w => w.length > 1 && r.includes(w))) return { result: 'close', name: holder.name };
  return { result: 'none' };
}

/** A random 16-digit card number that passes the Luhn check, grouped in fours. */
export function demoCardNumber(prefix = '4', random: () => number = Math.random): string {
  const digits = prefix.split('').map(Number);
  while (digits.length < 15) digits.push(Math.floor(random() * 10));
  const sum = [...digits].reverse().reduce((s, d, i) => s + (i % 2 === 0 ? (d * 2 > 9 ? d * 2 - 9 : d * 2) : d), 0);
  digits.push((10 - (sum % 10)) % 10);
  return digits.join('').replace(/(\d{4})(?=\d)/g, '$1 ');
}
