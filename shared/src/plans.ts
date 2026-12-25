// What each plan gives (#166–#169). The one source of truth: the wallet
// service enforces these rules, and the mobile app and the website import
// this file directly (by relative path) to show them. Prices live in
// services/account-service/src/billing.ts. No imports, so any bundler can
// take this file as it is.

export type PlanKey = 'Standard' | 'Metal' | 'Metal+';

export interface PlanPerks {
  /** Cards a customer may hold (physical and virtual together). */
  maxCards: number;
  /** Card designs (BankCard schemes) this plan may pick for a new card. */
  cardDesigns: readonly string[];
  /** The highest monthly spending limit a card may be set to, in EUR. */
  maxCardLimit: number;
  /** Savings interest a year, paid monthly (0.015 = 1.5 %). */
  savingsRate: number;
  /** Exchange volume a month without a fee, in EUR; null = no fee ever. */
  fxFreeMonthlyEur: number | null;
  /** Fee on exchange volume above the free allowance (0.005 = 0.5 %). */
  fxFeeRate: number;
}

const BASE_DESIGNS = ['violet', 'cyan', 'accent'] as const;

export const PLAN_PERKS: Record<PlanKey, PlanPerks> = {
  Standard: { maxCards: 3, cardDesigns: BASE_DESIGNS, maxCardLimit: 2000, savingsRate: 0.015, fxFreeMonthlyEur: 1000, fxFeeRate: 0.005 },
  Metal: { maxCards: 6, cardDesigns: [...BASE_DESIGNS, 'metal'], maxCardLimit: 5000, savingsRate: 0.025, fxFreeMonthlyEur: 5000, fxFeeRate: 0.005 },
  'Metal+': { maxCards: 12, cardDesigns: [...BASE_DESIGNS, 'metal', 'gold'], maxCardLimit: 10000, savingsRate: 0.03, fxFreeMonthlyEur: null, fxFeeRate: 0 },
};

export const PLAN_ORDER: readonly PlanKey[] = ['Standard', 'Metal', 'Metal+'];

/** "FinVault Metal" and "Metal" both name Metal; anything unknown is Standard. */
export function planKey(plan: string | null | undefined): PlanKey {
  const name = (plan ?? '').replace(/^FinVault\s+/i, '').trim();
  return (PLAN_ORDER as readonly string[]).includes(name) ? (name as PlanKey) : 'Standard';
}

export function perksFor(plan: string | null | undefined): PlanPerks {
  return PLAN_PERKS[planKey(plan)];
}

/** The cheapest plan that allows `ok`, for "upgrade to …" messages; null if none does. */
function cheapestPlanWhere(ok: (p: PlanPerks) => boolean): PlanKey | null {
  return PLAN_ORDER.find(k => ok(PLAN_PERKS[k])) ?? null;
}

const euro = (n: number) => `€${n.toLocaleString('en-US')}`;

export interface PlanProblem { status: number; error: string }

/** Why this new card may not be made on this plan, or null when it may. */
export function newCardProblem(input: { plan: string; cardCount: number; design?: string; limit?: number }): PlanProblem | null {
  const key = planKey(input.plan);
  const perks = PLAN_PERKS[key];
  if (input.cardCount >= perks.maxCards) {
    const next = cheapestPlanWhere(p => p.maxCards > input.cardCount);
    return { status: 403, error: `Your ${key} plan includes ${perks.maxCards} cards.${next ? ` ${next} includes ${PLAN_PERKS[next].maxCards}.` : ''}` };
  }
  if (input.design && !perks.cardDesigns.includes(input.design)) {
    const next = cheapestPlanWhere(p => p.cardDesigns.includes(input.design!));
    return { status: 403, error: next ? `The ${input.design} design comes with ${next}.` : 'This card design is not available.' };
  }
  if (input.limit !== undefined) return cardLimitProblem(key, input.limit);
  return null;
}

/** Why a card may not get this monthly limit on this plan, or null when it may. */
export function cardLimitProblem(plan: string, limit: unknown): PlanProblem | null {
  if (typeof limit !== 'number' || !Number.isFinite(limit) || limit <= 0) return { status: 400, error: 'Enter a limit greater than zero' };
  const key = planKey(plan);
  const max = PLAN_PERKS[key].maxCardLimit;
  if (limit <= max) return null;
  const next = cheapestPlanWhere(p => p.maxCardLimit >= limit);
  return { status: 403, error: `Your ${key} plan allows a card limit up to ${euro(max)} a month.${next ? ` ${next} allows ${euro(PLAN_PERKS[next].maxCardLimit)}.` : ''}` };
}

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * The fee on an exchange worth `amountEur`, when `usedEur` was already
 * exchanged this calendar month. Only the part above the allowance pays.
 */
export function fxFee(plan: string, amountEur: number, usedEur: number): { feeEur: number; freeLeftEur: number | null } {
  const perks = perksFor(plan);
  if (perks.fxFreeMonthlyEur === null || perks.fxFeeRate === 0) return { feeEur: 0, freeLeftEur: null };
  const freeLeft = Math.max(0, perks.fxFreeMonthlyEur - Math.max(0, usedEur));
  const charged = Math.max(0, amountEur - freeLeft);
  return { feeEur: cents(charged * perks.fxFeeRate), freeLeftEur: cents(Math.max(0, freeLeft - amountEur)) };
}

/** "2026-11" for the month before `now` (UTC), and that month's bounds. */
export function previousMonth(now: Date): { key: string; start: Date; end: Date } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return { key: `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, '0')}`, start, end };
}

/**
 * Interest for one month on `balance` at a yearly `rate`, pro rata when the
 * account was opened during that month; 0 when opened after it. Rounded down
 * to the cent, so the bank never pays a fraction of a cent too much.
 */
export function monthlyInterest(input: { balance: number; rate: number; openedAt: Date; monthStart: Date; monthEnd: Date }): number {
  const { balance, rate, openedAt, monthStart, monthEnd } = input;
  if (balance <= 0 || rate <= 0 || openedAt >= monthEnd) return 0;
  const full = monthEnd.getTime() - monthStart.getTime();
  const held = monthEnd.getTime() - Math.max(openedAt.getTime(), monthStart.getTime());
  return Math.floor((balance * rate / 12) * (held / full) * 100 + 1e-6) / 100;
}

/** Ledger reference for one month's interest: unique, so it is never paid twice. */
export function interestReference(walletId: string, monthKey: string): string {
  return `INT-${monthKey.replace('-', '')}-${walletId.replace(/-/g, '').slice(0, 16).toUpperCase()}`;
}

/** The plan sheet's lines: generated here, so the sheets can only say what is enforced. */
export function perkLines(plan: string): string[] {
  const p = perksFor(plan);
  const pct = (r: number) => `${(r * 100).toFixed(1).replace(/\.0$/, '')}%`;
  const designs = p.cardDesigns.includes('gold') ? 'Metal and gold card designs' : p.cardDesigns.includes('metal') ? 'Metal card design' : 'Three card designs';
  return [
    `Up to ${p.maxCards} cards`,
    designs,
    `Card limits up to ${euro(p.maxCardLimit)} a month`,
    `${pct(p.savingsRate)} interest on savings`,
    p.fxFreeMonthlyEur === null ? 'Fee-free currency exchange' : `Fee-free exchange up to ${euro(p.fxFreeMonthlyEur)} a month, then ${pct(p.fxFeeRate)}`,
  ];
}
