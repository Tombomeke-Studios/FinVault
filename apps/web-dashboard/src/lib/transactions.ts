// How a transaction is named and shown, in every list (mirrors mobile TxRow.tsx, #157).
import { categorize } from './categories';
import { signedAmount, txFlow, type FlowTx } from './flow';

export type RowTx = FlowTx & { currency?: string; description?: string };

/** What a wallet of `currency` received: an exchange is booked in the currency
 *  sold, so the amount bought comes from its description. */
export function receivedAmount(t: RowTx, currency: string): number {
  if ((t.currency || currency) === currency) return Number(t.amount) || 0;
  const m = /→ ([\d.]+) ([A-Z]{3})/.exec(t.description || '');
  return m && m[2] === currency ? parseFloat(m[1]) || 0 : 0;
}

export function txCategory(t: RowTx, mine: ReadonlySet<string>): string {
  if (/^FX exchange/.test(t.description || '')) return 'exchange';
  const flow = txFlow(t, mine);
  if (flow === 'internal') return 'internal';
  if (flow === 'in') return 'deposit';
  const { cat } = categorize(t.description);
  return cat === 'other' ? 'transfer' : cat;
}

export function txTitle(description: string | null | undefined): string {
  const fx = /^FX exchange: [\d.]+ ([A-Z]{3}) → [\d.]+ ([A-Z]{3})/.exec(description || '');
  return fx ? `${fx[1]} to ${fx[2]}` : description || 'Transaction';
}

/** Signed amount and its currency, from the customer or from one wallet. An own-account
 *  move changes no total, so it is `internal` and shown without a sign. */
export function txAmount(t: RowTx, mine: ReadonlySet<string>, wallet?: { id: string; currency: string } | null) {
  const flow = txFlow(t, mine, wallet?.id);
  const currency = t.currency || 'EUR';
  if (flow === 'internal') return { flow, value: Number(t.amount) || 0, currency };
  const value = signedAmount(t, mine, wallet?.id);
  if (wallet && value > 0 && currency !== wallet.currency) return { flow, value: receivedAmount(t, wallet.currency), currency: wallet.currency };
  return { flow, value, currency };
}
