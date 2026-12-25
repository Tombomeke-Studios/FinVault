import { fxFee } from 'shared';

// Currency exchange rules (pure, so they are unit-tested).
//
// Rates derive from one EUR base table. The old hand-written table was
// inconsistent (EUR → USD → EUR came back with 0.4 % more), which is free money
// for anyone who repeats it.

/** Units of each currency per 1 EUR (demo rates). */
const PER_EUR: Record<string, number> = {
  EUR: 1, USD: 1.08, GBP: 0.86, CHF: 0.97, JPY: 162.5, SEK: 11.42, NOK: 11.65, DKK: 7.46, PLN: 4.33, CZK: 25.2, TRY: 34.8,
};

export const POCKET_CURRENCIES = Object.keys(PER_EUR).filter(c => c !== 'EUR');

export function rateFor(from: string, to: string): number | null {
  const a = PER_EUR[from], b = PER_EUR[to];
  if (!a || !b || from === to) return null;
  return Number((b / a).toFixed(6));
}

/** Every rate, `{ EUR: { USD: 1.08, … }, … }`, as GET /fx/rates returns it. */
export function rateTable(): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const from of Object.keys(PER_EUR)) {
    out[from] = {};
    for (const to of Object.keys(PER_EUR)) {
      const r = rateFor(from, to);
      if (r) out[from][to] = r;
    }
  }
  return out;
}

/** What `amount` buys. Rounded down to the cent, so no round trip ever gains. */
export function convert(amount: number, from: string, to: string): number {
  const a = PER_EUR[from], b = PER_EUR[to];
  if (!a || !b) return 0;
  return Math.floor((amount * b) / a * 100 + 1e-6) / 100;
}

interface FxWallet { id: string; userId: string; currency: string; balance: number; status?: string | null }

/** Why this exchange may not happen, or null when it may. The wallets decide the
 *  currencies; what the request claims must agree with them. */
export function fxProblem(input: {
  userId: string; from: FxWallet | null; to: FxWallet | null; amount: unknown; fromCurrency?: string; toCurrency?: string;
}): { status: number; error: string } | null {
  const { userId, from, to, amount, fromCurrency, toCurrency } = input;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return { status: 400, error: 'Enter an amount greater than zero' };
  if (Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) return { status: 400, error: 'Use at most two decimals' };
  if (!from || from.userId !== userId) return { status: 404, error: 'Source wallet not found' };
  if (!to || to.userId !== userId) return { status: 404, error: 'Destination wallet not found' };
  if (from.status === 'frozen' || to.status === 'frozen') return { status: 403, error: 'This account is frozen' };
  if (from.currency === to.currency) return { status: 400, error: `Both accounts are in ${from.currency}. Move money between them with a transfer` };
  if ((fromCurrency && fromCurrency !== from.currency) || (toCurrency && toCurrency !== to.currency)) {
    return { status: 400, error: 'The currencies do not match the selected accounts' };
  }
  if (!rateFor(from.currency, to.currency)) return { status: 400, error: `Exchange rate not available for ${from.currency} → ${to.currency}` };
  if (from.balance < amount) return { status: 400, error: 'Insufficient balance' };
  if (convert(amount, from.currency, to.currency) <= 0) return { status: 400, error: 'This amount is too small to exchange' };
  return null;
}

export interface FxQuote {
  rate: number;
  /** The fee, in the source currency: taken from `amount`, booked as its own payment. */
  fee: number;
  feeEur: number;
  /** What is exchanged after the fee, in the source currency. */
  netAmount: number;
  toAmount: number;
  /** Fee-free volume left this month after this exchange, in EUR; null = no limit. */
  freeLeftEur: number | null;
}

/**
 * What exchanging `amount` costs and buys on this plan (#168), when `usedEur`
 * was already exchanged this calendar month. The free allowance and the fee
 * rate are the plan's (shared/src/plans.ts); the fee is rounded down to the
 * cent in the source currency, so the customer never pays more than shown.
 */
export function fxQuote(input: { plan: string; amount: number; from: string; to: string; usedEur: number }): FxQuote | null {
  const rate = rateFor(input.from, input.to);
  if (!rate) return null;
  const amountEur = input.from === 'EUR' ? input.amount : convert(input.amount, input.from, 'EUR');
  const { feeEur, freeLeftEur } = fxFee(input.plan, amountEur, input.usedEur);
  const fee = input.from === 'EUR' ? feeEur : convert(feeEur, 'EUR', input.from);
  const netAmount = Math.round((input.amount - fee) * 100) / 100;
  return { rate, fee, feeEur, netAmount, toAmount: convert(netAmount, input.from, input.to), freeLeftEur };
}

/** EUR value of what was already exchanged this month, from the ledger (`FX-…` and `FXFEE-…` payments). */
export function exchangedEur(payments: { amount: number; currency: string }[]): number {
  return payments.reduce((s, p) => s + (p.currency === 'EUR' ? p.amount : convert(p.amount, p.currency, 'EUR')), 0);
}
