// Which way money moved, seen from the customer (#142). A transfer between two
// of the customer's own wallets is `internal`: it changes no total, so it never
// counts as money in, money out or spending. Seen from one wallet (the account
// page, or Activity filtered to a wallet) the sign comes from that wallet.

export type Flow = 'in' | 'out' | 'internal';

export interface FlowTx {
  amount: number | string;
  senderWalletId?: string | null;
  receiverWalletId?: string | null;
  createdAt: string | number | Date;
}

const amountOf = (t: FlowTx) => (typeof t.amount === 'number' ? t.amount : parseFloat(String(t.amount)) || 0);

export function txFlow(t: FlowTx, mine: ReadonlySet<string>, wallet?: string | null): Flow {
  if (wallet) {
    if (t.receiverWalletId === wallet) return 'in';
    if (t.senderWalletId === wallet) return 'out';
  }
  const fromMine = !!t.senderWalletId && mine.has(t.senderWalletId);
  const toMine = !!t.receiverWalletId && mine.has(t.receiverWalletId);
  if (fromMine && toMine) return 'internal';
  return toMine ? 'in' : 'out';
}

/** The amount with its sign: + in, − out, and 0 for an internal move (it changes no total). */
export function signedAmount(t: FlowTx, mine: ReadonlySet<string>, wallet?: string | null): number {
  const flow = txFlow(t, mine, wallet);
  const amt = amountOf(t);
  return flow === 'in' ? amt : flow === 'out' ? -amt : 0;
}

/** Calendar-month key, `YYYY-MM`, in local time. Month names alone repeat every year (#142). */
export function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface MonthFlow { key: string; m: string; in: number; out: number }

/** In/out per month for the last `months` months (oldest first), internal moves left out. */
export function monthlyCashflow(txs: FlowTx[], mine: ReadonlySet<string>, now: Date, months = 6): MonthFlow[] {
  const buckets = new Map<string, MonthFlow>();
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = monthKey(d);
    buckets.set(key, { key, m: MONTH_NAMES[d.getMonth()], in: 0, out: 0 });
  }
  for (const t of txs) {
    const bucket = buckets.get(monthKey(new Date(t.createdAt)));
    if (!bucket) continue;
    const flow = txFlow(t, mine);
    if (flow === 'in') bucket.in += amountOf(t);
    else if (flow === 'out') bucket.out += amountOf(t);
  }
  return [...buckets.values()].map(b => ({ ...b, in: Math.round(b.in * 100) / 100, out: Math.round(b.out * 100) / 100 }));
}
