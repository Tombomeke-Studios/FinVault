// Month-to-date spending, computed on read from the ledger (#140, audit B10).
// Card.monthSpend and Budget.currentSpend were written once (0) and never
// again, so every card said "€0 spent" and no budget ever moved. Counters
// drift; the ledger doesn't, so the API now derives both from transactions.

export const BUDGET_CATEGORIES = ['Groceries', 'Dining', 'Transport', 'Shopping', 'Entertainment', 'Bills', 'Health', 'Other'] as const;
export type BudgetCategory = typeof BUDGET_CATEGORIES[number];

// Whole words only, so "Sarah" is not Albert Heijn and "chair" is not travel.
const RULES: [BudgetCategory, string[]][] = [
  ['Groceries', ['albert heijn', 'ah', 'delhaize', 'colruyt', 'aldi', 'lidl', 'carrefour', 'groceries', 'grocery', 'supermarket']],
  ['Dining', ['restaurant', 'coffee', 'cafe', 'café', 'starbucks', 'dining', 'lunch', 'dinner', 'pizza', 'deliveroo', 'takeaway']],
  ['Transport', ['uber', 'taxi', 'train', 'nmbs', 'sncb', 'bus', 'metro', 'transport', 'parking', 'fuel', 'airline', 'airlines', 'flight']],
  ['Entertainment', ['spotify', 'netflix', 'youtube', 'cinema', 'concert', 'tickets', 'games', 'disney']],
  ['Bills', ['bill', 'bills', 'rent', 'utilities', 'invoice', 'tax', 'electricity', 'water', 'internet', 'insurance', 'subscription']],
  ['Health', ['pharmacy', 'apotheek', 'doctor', 'dentist', 'hospital', 'health', 'gym']],
  ['Shopping', ['amazon', 'bol.com', 'bol', 'zalando', 'shopping', 'clothes', 'store', 'shop']],
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const COMPILED = RULES.map(([cat, words]) => ({
  cat,
  re: new RegExp(`(^|[^\\p{L}\\p{N}])(${words.map(escape).join('|')})(?=$|[^\\p{L}\\p{N}])`, 'iu'),
}));

export function budgetCategoryOf(description: string | null | undefined): BudgetCategory {
  const desc = description || '';
  return COMPILED.find(r => r.re.test(desc))?.cat ?? 'Other';
}

/** [start, end) of a `YYYY-MM` month in UTC — budgets are keyed by `toISOString().slice(0, 7)`. */
export function monthRange(month: string): { start: Date; end: Date } {
  const [y, m] = month.split('-').map(Number);
  return { start: new Date(Date.UTC(y, m - 1, 1)), end: new Date(Date.UTC(y, m, 1)) };
}

export interface SpendTx {
  senderWalletId: string | null;
  receiverWalletId: string | null;
  amount: number;
  status: string;
  description: string;
}

const COUNTS = new Set(['pending', 'processing', 'confirmed']);

/**
 * Money that left the customer: sent from one of `mine` to a wallet that is
 * not theirs. Moves between their own wallets and failed or refunded
 * payments are not spending.
 */
export function isSpending(t: SpendTx, mine: ReadonlySet<string>): boolean {
  return !!t.senderWalletId && mine.has(t.senderWalletId)
    && !(t.receiverWalletId && mine.has(t.receiverWalletId))
    && COUNTS.has(t.status);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Spending per sending wallet (a card's spend is its wallet's). */
export function spendByWallet(txs: SpendTx[], mine: ReadonlySet<string>): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of txs) {
    if (!isSpending(t, mine)) continue;
    out.set(t.senderWalletId!, round2((out.get(t.senderWalletId!) ?? 0) + t.amount));
  }
  return out;
}

/** Spending per budget category. */
export function spendByCategory(txs: SpendTx[], mine: ReadonlySet<string>): Map<BudgetCategory, number> {
  const out = new Map<BudgetCategory, number>();
  for (const t of txs) {
    if (!isSpending(t, mine)) continue;
    const cat = budgetCategoryOf(t.description);
    out.set(cat, round2((out.get(cat) ?? 0) + t.amount));
  }
  return out;
}
