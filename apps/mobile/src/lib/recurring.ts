// Recurring payments found in the customer's own history (#156): the same
// payee, a steady gap and a similar amount. Nothing is stored or guessed on
// the server; delete the transactions and the subscription is gone.
import { categorize, type SpendCategory } from './categories';
import { txFlow, type FlowTx } from './flow';

export type Cadence = 'weekly' | 'monthly' | 'yearly';

export interface Recurring {
  key: string;
  merchant: string;
  cat: SpendCategory;
  cadence: Cadence;
  /** The latest amount: a price rise shows at once. */
  amount: number;
  currency: string;
  lastAt: number;
  nextAt: number;
  count: number;
  /** Only one payment seen so far, to a known subscription (Spotify, Netflix…). */
  likely: boolean;
}

const DAY = 86400000;
const CADENCES: { cadence: Cadence; min: number; max: number }[] = [
  { cadence: 'weekly', min: 6, max: 8 },
  { cadence: 'monthly', min: 26, max: 35 },
  { cadence: 'yearly', min: 350, max: 380 },
];

/** Moves a date one period on, keeping month ends sane (31 Jan → 28 Feb). */
export function nextCharge(last: number, cadence: Cadence): number {
  const d = new Date(last);
  if (cadence === 'weekly') { d.setDate(d.getDate() + 7); return d.getTime(); }
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + (cadence === 'monthly' ? 1 : 12));
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d.getTime();
}

const keyOf = (merchant: string) => merchant.toLowerCase().replace(/[\d/#.-]+/g, ' ').replace(/\s+/g, ' ').trim();

export function detectRecurring(
  txs: (FlowTx & { description?: string; currency?: string })[],
  mine: ReadonlySet<string>,
  now: Date,
): Recurring[] {
  const groups = new Map<string, { merchant: string; cat: SpendCategory; items: { at: number; amount: number; currency: string }[] }>();
  for (const t of txs) {
    if (txFlow(t, mine) !== 'out') continue;
    const at = new Date(t.createdAt).getTime();
    const amount = Number(t.amount) || 0;
    if (!Number.isFinite(at) || at > now.getTime() || amount <= 0) continue;
    const { merchant, cat } = categorize(t.description);
    const key = keyOf(merchant);
    if (!key) continue;
    const g = groups.get(key) ?? { merchant, cat, items: [] };
    g.items.push({ at, amount, currency: t.currency || 'EUR' });
    groups.set(key, g);
  }

  const out: Recurring[] = [];
  for (const [key, g] of groups) {
    const items = g.items.sort((a, b) => a.at - b.at);
    const last = items[items.length - 1];
    let cadence: Cadence | null = null;
    let likely = false;
    if (items.length >= 2) {
      const gaps = items.slice(1).map((x, i) => (x.at - items[i].at) / DAY);
      const found = CADENCES.find(c => gaps.every(x => x >= c.min && x <= c.max));
      const amounts = items.map(x => x.amount);
      const steady = Math.max(...amounts) <= Math.min(...amounts) * 1.3;
      if (found && steady) cadence = found.cadence;
    } else if (g.cat === 'subs') {
      cadence = 'monthly';
      likely = true;
    }
    if (!cadence) continue;
    const nextAt = nextCharge(last.at, cadence);
    // More than a week overdue: it stopped, so don't predict it.
    if (nextAt < now.getTime() - 7 * DAY) continue;
    out.push({ key, merchant: g.merchant, cat: g.cat, cadence, amount: last.amount, currency: last.currency, lastAt: last.at, nextAt, count: items.length, likely });
  }
  return out.sort((a, b) => a.nextAt - b.nextAt);
}

/** What the EUR items cost per month on average. */
export function monthlyCost(items: Pick<Recurring, 'amount' | 'cadence' | 'currency'>[]): number {
  const sum = items.filter(i => i.currency === 'EUR').reduce((s, i) =>
    s + (i.cadence === 'weekly' ? (i.amount * 52) / 12 : i.cadence === 'yearly' ? i.amount / 12 : i.amount), 0);
  return Math.round(sum * 100) / 100;
}
