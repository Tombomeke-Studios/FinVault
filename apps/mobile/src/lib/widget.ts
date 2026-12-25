// What the home-screen widgets show (#160, #161). The app writes this small
// snapshot whenever its figures change; the widgets only draw it. They hold no
// token and make no request, so a widget can never refresh or leak a session.
// Every amount arrives here already formatted by money(), privacy mode included.

import { txFlow, type FlowTx } from './flow';

export interface WidgetColors { bg: string; surface: string; text: string; text2: string; pos: string; accent: string; onAccent: string }
export interface WidgetPayment { title: string; amount: string; incoming: boolean }
export interface WidgetSnapshot {
  signedIn: boolean;
  balance: string;
  payments: WidgetPayment[];
  /** When the figures were true, e.g. "25 Dec, 09:12". */
  updated: string;
  colors: WidgetColors;
}

type Tx = FlowTx & { description?: string; currency?: string };
interface Input {
  wallets: { id: string; currency: string; balance: number }[];
  transactions: Tx[];
  colors: WidgetColors;
  now: Date;
  money: (value: number, currency: string, signed: boolean) => string;
  title: (description?: string) => string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n: number) => String(n).padStart(2, '0');

export function buildSnapshot({ wallets, transactions, colors, now, money, title }: Input): WidgetSnapshot {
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
        title: title(t.description).slice(0, 40),
        amount: money(flow === 'out' ? -amount : amount, t.currency || 'EUR', flow !== 'internal'),
        incoming: flow === 'in',
      };
    });
  return {
    signedIn: true, balance: money(total, 'EUR', false), payments, colors,
    updated: `${now.getDate()} ${MONTHS[now.getMonth()]}, ${two(now.getHours())}:${two(now.getMinutes())}`,
  };
}

/** Nothing about the customer: shown before the first sign-in and after signing out. */
export const signedOutSnapshot = (colors: WidgetColors): WidgetSnapshot => ({ signedIn: false, balance: '', payments: [], updated: '', colors });

// ── Links ───────────────────────────────────────────────────────────────────
// Any app can open a finvault:// link, so only these fixed names do anything
// and a link never carries an amount or a recipient.
const LINKS = {
  home: 'overview', send: 'transfer', request: 'transfer:request', scan: 'transfer:scan', activity: 'transactions', topup: 'topup',
} as const;
export type WidgetLink = keyof typeof LINKS;

export const widgetUrl = (name: WidgetLink) => `finvault://open/${name}`;

/** The route a link opens (`topup` is the top-up sheet), or null when it is not ours. */
export function linkRoute(url: string | null | undefined): string | null {
  const name = /^finvault:\/\/open\/([a-z]+)$/.exec(url ?? '')?.[1];
  return name && Object.prototype.hasOwnProperty.call(LINKS, name) ? LINKS[name as WidgetLink] : null;
}
