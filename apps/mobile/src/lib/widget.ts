// What the home-screen widgets show (#160, #161, #172, #173). The app writes this small
// snapshot whenever its figures change; the widgets only draw it. They hold no
// token and make no request, so a widget can never refresh or leak a session.
// Every amount arrives here already formatted by money(), privacy mode included.

import { dailyBalances } from './chart';
import { buildEpcQr } from './epc';
import { txFlow, type FlowTx } from './flow';
import { goalPct } from './goals';
import { detectRecurring } from './recurring';

export interface WidgetColors { bg: string; surface: string; text: string; text2: string; pos: string; neg: string; warn: string; accent: string; onAccent: string }
export interface WidgetPayment { title: string; amount: string; incoming: boolean }
export interface WidgetGoal { name: string; pct: number; saved: string; color: string }
export interface WidgetBudget { name: string; /** 0–100, for the bar. */ pct: number; left: string; state: 'ok' | 'near' | 'over' }
export interface WidgetUpcoming { title: string; amount: string; when: string; request: boolean }
export interface WidgetTrend { /** Heights 0–1, oldest first. */ points: number[]; change: string; direction: 'up' | 'down' | 'flat' }
export interface WidgetSpending {
  label: string; total: string; compare: string;
  months: { m: string; /** 0–1 of the highest month. */ share: number }[];
  top: { label: string; amount: string }[];
}
/** The customer's own SEPA QR. `code` is empty when they have no euro account. */
export interface WidgetReceive { code: string; name: string; iban: string }
export interface WidgetSnapshot {
  signedIn: boolean;
  balance: string;
  payments: WidgetPayment[];
  /** When the figures were true, e.g. "25 Dec, 09:12". */
  updated: string;
  colors: WidgetColors;
  trend: WidgetTrend;
  spending: WidgetSpending;
  goals: WidgetGoal[];
  budgets: WidgetBudget[];
  upcoming: WidgetUpcoming[];
  receive: WidgetReceive;
}

type Tx = FlowTx & { description?: string; currency?: string };
interface Input {
  wallets: { id: string; currency: string; balance: number; iban?: string }[];
  transactions: Tx[];
  /** This month per category, and the last months' totals (oldest first), as Insights shows them. */
  spendByCat: { label: string; amount: number }[];
  monthly: { m: string; out: number }[];
  goals: { name: string; saved: number; target: number; hue: number }[];
  budgets: { category: string; monthlyLimit: number; currentSpend: number; alertThreshold?: number }[];
  scheduled: { status: string; nextRunAt: string; amount: number; currency?: string; targetName?: string; targetEmail?: string | null; targetIban?: string | null }[];
  requests: { status: string; direction?: string; amount: number; currency?: string; description?: string; creatorEmail?: string }[];
  holder: string;
  colors: WidgetColors;
  now: Date;
  money: (value: number, currency: string, signed: boolean, whole?: boolean) => string;
  title: (description?: string) => string;
  goalColor: (hue: number) => string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY = 86400000;
const two = (n: number) => String(n).padStart(2, '0');
const short = (s: string) => s.slice(0, 40);
// A widget can stay on screen for days, so dates are written out: never "tomorrow".
const dayMonth = (at: number) => { const d = new Date(at); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };

function trendOf({ wallets, transactions, now, money }: Input, total: number): WidgetTrend {
  const ids = new Set(wallets.filter(w => w.currency === 'EUR').map(w => w.id));
  const values = dailyBalances(total, transactions, ids, now, 30).map(p => p.value);
  const min = Math.min(...values), max = Math.max(...values);
  const change = Math.round((values[values.length - 1] - values[0]) * 100) / 100;
  return {
    points: values.map(v => (max === min ? 0.5 : Math.round(((v - min) / (max - min)) * 1000) / 1000)),
    change: money(change, 'EUR', true),
    direction: change > 0 ? 'up' : change < 0 ? 'down' : 'flat',
  };
}

function spendingOf({ spendByCat, monthly, now, money }: Input): WidgetSpending {
  const cats = spendByCat.filter(c => c.amount > 0).sort((a, b) => b.amount - a.amount);
  const highest = Math.max(0, ...monthly.map(m => m.out));
  const last = monthly[monthly.length - 2]?.out ?? 0;
  return {
    label: `Spent in ${LONG_MONTHS[now.getMonth()]}`,
    total: money(cats.reduce((s, c) => s + c.amount, 0), 'EUR', false),
    compare: last > 0 ? `${money(last, 'EUR', false)} in all of last month` : '',
    months: monthly.slice(-6).map(m => ({ m: m.m, share: highest > 0 ? Math.round((m.out / highest) * 1000) / 1000 : 0 })),
    top: cats.slice(0, 3).map(c => ({ label: c.label, amount: money(c.amount, 'EUR', false) })),
  };
}

/** Unfinished goals first, the closest to done on top. */
function goalsOf({ goals, money, goalColor }: Input): WidgetGoal[] {
  return goals
    .map(g => ({ g, pct: goalPct(g.saved, g.target) }))
    .sort((a, b) => Number(a.pct >= 100) - Number(b.pct >= 100) || b.pct - a.pct)
    .slice(0, 3)
    .map(({ g, pct }) => ({ name: short(g.name), pct, saved: `${money(g.saved, 'EUR', false, true)} of ${money(g.target, 'EUR', false, true)}`, color: goalColor(g.hue) }));
}

/** The tightest budgets first. */
function budgetsOf({ budgets, money }: Input): WidgetBudget[] {
  return budgets
    .filter(b => b.monthlyLimit > 0)
    .map(b => ({ b, used: b.currentSpend / b.monthlyLimit }))
    .sort((a, b) => b.used - a.used)
    .slice(0, 4)
    .map(({ b, used }) => ({
      name: short(b.category),
      pct: Math.min(100, Math.max(0, Math.floor(used * 100))),
      left: used > 1 ? `${money(b.currentSpend - b.monthlyLimit, 'EUR', false)} over` : `${money(b.monthlyLimit - b.currentSpend, 'EUR', false)} left`,
      state: used > 1 ? 'over' : used >= (b.alertThreshold ?? 0.8) ? 'near' : 'ok',
    }));
}

/** Requests waiting for me, then what goes out in the next 31 days: planned payments and recurring ones seen in the history. */
function upcomingOf({ requests, scheduled, transactions, now, money }: Input, mine: ReadonlySet<string>): WidgetUpcoming[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const soon = (at: number) => at >= today && at < today + 32 * DAY;
  const asked = requests
    .filter(r => r.status === 'pending' && r.direction === 'incoming')
    .map(r => ({ title: short(r.description || r.creatorEmail || 'Payment request'), amount: money(r.amount, r.currency || 'EUR', false), when: 'Requested', request: true }));
  const planned = scheduled
    .filter(s => s.status === 'active')
    .map(s => ({ at: new Date(s.nextRunAt).getTime(), amount: Number(s.amount) || 0, currency: s.currency || 'EUR', name: s.targetName || s.targetEmail || s.targetIban || 'Payee', expected: false }));
  // A standing order also shows up as a recurring payment: list it once.
  const seen = detectRecurring(transactions, mine, now)
    .filter(r => !planned.some(p => p.amount === r.amount && p.currency === r.currency && Math.abs(p.at - r.nextAt) <= 3 * DAY))
    .map(r => ({ at: r.nextAt, amount: r.amount, currency: r.currency, name: r.merchant, expected: true }));
  const dated = [...planned, ...seen]
    .filter(p => soon(p.at))
    .sort((a, b) => a.at - b.at)
    .map(p => ({ title: short(p.name), amount: money(p.amount, p.currency, false), when: p.expected ? `Around ${dayMonth(p.at)}` : dayMonth(p.at), request: false }));
  return [...asked, ...dated].slice(0, 4);
}

function receiveOf({ wallets, holder }: Input): WidgetReceive {
  // The same account Request puts in its QR: the first euro one.
  const iban = wallets.find(w => w.currency === 'EUR')?.iban ?? '';
  if (!iban || !holder.trim()) return NO_RECEIVE;
  return { code: buildEpcQr({ name: holder, iban }), name: short(holder.trim()), iban: iban.replace(/\s+/g, '').replace(/(.{4})(?=.)/g, '$1 ') };
}

const NO_RECEIVE: WidgetReceive = { code: '', name: '', iban: '' };

export function buildSnapshot(input: Input): WidgetSnapshot {
  const { wallets, transactions, colors, now, money, title } = input;
  const mine = new Set(wallets.map(w => w.id));
  // The same total as Home: euro accounts only, pockets are not converted.
  const total = wallets.filter(w => w.currency === 'EUR').reduce((s, w) => s + w.balance, 0);
  const payments = [...transactions]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 4)
    .map(t => {
      const flow = txFlow(t, mine);
      const amount = Number(t.amount) || 0;
      return {
        title: short(title(t.description)),
        amount: money(flow === 'out' ? -amount : amount, t.currency || 'EUR', flow !== 'internal'),
        incoming: flow === 'in',
      };
    });
  return {
    signedIn: true, balance: money(total, 'EUR', false), payments, colors,
    updated: `${now.getDate()} ${MONTHS[now.getMonth()]}, ${two(now.getHours())}:${two(now.getMinutes())}`,
    trend: trendOf(input, total), spending: spendingOf(input), goals: goalsOf(input), budgets: budgetsOf(input),
    upcoming: upcomingOf(input, mine), receive: receiveOf(input),
  };
}

/** Nothing about the customer: shown before the first sign-in and after signing out. */
export const signedOutSnapshot = (colors: WidgetColors): WidgetSnapshot => ({
  signedIn: false, balance: '', payments: [], updated: '', colors,
  trend: { points: [], change: '', direction: 'flat' },
  spending: { label: '', total: '', compare: '', months: [], top: [] },
  goals: [], budgets: [], upcoming: [], receive: NO_RECEIVE,
});

/** A saved snapshot may come from an older version of the app: fill in what it did not have. */
export function parseSnapshot(json: string, colors: WidgetColors): WidgetSnapshot {
  const empty = signedOutSnapshot(colors);
  try {
    const saved = JSON.parse(json);
    return { ...empty, ...saved, colors: { ...colors, ...saved?.colors } };
  } catch { return empty; }
}

// ── Links ───────────────────────────────────────────────────────────────────
// Any app can open a finvault:// link, so only these fixed names do anything
// and a link never carries an amount or a recipient.
const LINKS = {
  home: 'overview', send: 'transfer', request: 'transfer:request', scan: 'transfer:scan', activity: 'transactions', topup: 'topup',
  insights: 'analytics', goals: 'savings', budgets: 'budgets', scheduled: 'scheduled-payments', requests: 'invoices:requests',
} as const;
export type WidgetLink = keyof typeof LINKS;

export const widgetUrl = (name: WidgetLink) => `finvault://open/${name}`;

/** The route a link opens (`topup` is the top-up sheet), or null when it is not ours. */
export function linkRoute(url: string | null | undefined): string | null {
  const name = /^finvault:\/\/open\/([a-z]+)$/.exec(url ?? '')?.[1];
  return name && Object.prototype.hasOwnProperty.call(LINKS, name) ? LINKS[name as WidgetLink] : null;
}
