// Monthly savings interest at the plan's rate (#167). The maths is in
// shared/src/plans.ts (monthlyInterest, interestReference); this is the run,
// with its I/O injected so it is tested without a database.

import { interestReference, monthlyInterest, perksFor, previousMonth } from 'shared';

export interface InterestWallet { id: string; userId: string; balance: number; currency: string; createdAt: Date }

export interface InterestDeps {
  savingsWallets: () => Promise<InterestWallet[]>;
  /** The customer's plan, or null when the account service can't be asked. */
  planOf: (userId: string) => Promise<string | null>;
  alreadyPaid: (reference: string) => Promise<boolean>;
  pay: (wallet: InterestWallet, amount: number, reference: string, description: string) => Promise<void>;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * Pays last month's interest into every savings account that hasn't had it.
 * Safe to run every hour: the reference is unique per wallet and month. A
 * wallet whose plan can't be looked up is left for the next run.
 */
export async function runMonthlyInterest(deps: InterestDeps, now = new Date()): Promise<{ paid: number; skipped: number }> {
  const month = previousMonth(now);
  const label = `${MONTHS[month.start.getUTCMonth()]} ${month.start.getUTCFullYear()}`;
  let paid = 0, skipped = 0;
  for (const w of await deps.savingsWallets()) {
    const reference = interestReference(w.id, month.key);
    if (await deps.alreadyPaid(reference)) continue;
    const plan = await deps.planOf(w.userId);
    if (!plan) { skipped++; continue; }
    const rate = perksFor(plan).savingsRate;
    const amount = monthlyInterest({ balance: w.balance, rate, openedAt: w.createdAt, monthStart: month.start, monthEnd: month.end });
    if (amount <= 0) continue;
    const pct = `${(rate * 100).toFixed(1).replace(/\.0$/, '')}%`;
    await deps.pay(w, amount, reference, `Interest for ${label} (${pct} a year)`);
    paid++;
  }
  return { paid, skipped };
}
