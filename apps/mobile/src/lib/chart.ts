// Geometry and data behind the balance chart (#154).
import type { FlowTx } from './flow';

export interface BalancePoint { at: number; value: number }
type Tx = FlowTx & { currency?: string; description?: string };

/** What a wallet of `currency` received: an exchange is booked in the currency
 *  sold, so the amount bought comes from its description. */
export function receivedAmount(t: Tx, currency: string): number {
  if ((t.currency || currency) === currency) return Number(t.amount) || 0;
  const m = /→ ([\d.]+) ([A-Z]{3})/.exec(t.description || '');
  return m && m[2] === currency ? parseFloat(m[1]) || 0 : 0;
}

/** End-of-day balances for the last `days` days, oldest first, worked back from
 *  today's balance through the transactions. The last point is today. */
export function dailyBalances(balance: number, txs: Tx[], wallets: ReadonlySet<string>, now: Date, days: number, currency = 'EUR'): BalancePoint[] {
  const start = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset).getTime();
  const change = new Array(days).fill(0);
  const bounds = Array.from({ length: days }, (_, i) => start(i)); // start of day i days ago
  for (const t of txs) {
    const at = new Date(t.createdAt).getTime();
    const i = bounds.findIndex(b => at >= b);
    if (i < 0) continue;
    if (t.senderWalletId && wallets.has(t.senderWalletId)) change[i] -= Number(t.amount) || 0;
    if (t.receiverWalletId && wallets.has(t.receiverWalletId)) change[i] += receivedAmount(t, currency);
  }
  const out: BalancePoint[] = [];
  let value = balance;
  for (let i = 0; i < days; i++) {
    out.unshift({ at: bounds[i], value: Math.round(value * 100) / 100 });
    value -= change[i];
  }
  return out;
}

export interface XY { x: number; y: number }

export function plot(values: number[], width: number, height: number, pad = 6): XY[] {
  if (values.length === 0) return [];
  const min = Math.min(...values), max = Math.max(...values);
  const dx = values.length > 1 ? width / (values.length - 1) : 0;
  return values.map((v, i) => ({
    x: i * dx,
    // A flat line sits in the middle instead of on the floor.
    y: max === min ? height / 2 : pad + (1 - (v - min) / (max - min)) * (height - pad * 2),
  }));
}

/** Monotone cubic path: smooth, and never overshoots a value that isn't there. */
export function smoothPath(p: XY[]): string {
  if (p.length === 0) return '';
  const f = (n: number) => Number(n.toFixed(2));
  let d = `M ${f(p[0].x)} ${f(p[0].y)}`;
  if (p.length === 1) return d;
  const s = p.slice(1).map((q, i) => (q.y - p[i].y) / (q.x - p[i].x || 1));
  const m = p.map((_, i) => {
    if (i === 0) return s[0];
    if (i === p.length - 1) return s[s.length - 1];
    return s[i - 1] * s[i] <= 0 ? 0 : (2 * s[i - 1] * s[i]) / (s[i - 1] + s[i]);
  });
  for (let i = 0; i < p.length - 1; i++) {
    const h = (p[i + 1].x - p[i].x) / 3;
    d += ` C ${f(p[i].x + h)} ${f(p[i].y + m[i] * h)} ${f(p[i + 1].x - h)} ${f(p[i + 1].y - m[i + 1] * h)} ${f(p[i + 1].x)} ${f(p[i + 1].y)}`;
  }
  return d;
}

/** Upper bound for the path's length, for the draw-on dash. */
export function pathLength(p: XY[]): number {
  let l = 0;
  for (let i = 1; i < p.length; i++) l += Math.abs(p[i].x - p[i - 1].x) + Math.abs(p[i].y - p[i - 1].y);
  return Math.ceil(l) + 1;
}

export function indexAt(x: number, width: number, count: number): number {
  if (width <= 0 || count < 2) return 0;
  return Math.min(count - 1, Math.max(0, Math.round((x / width) * (count - 1))));
}
