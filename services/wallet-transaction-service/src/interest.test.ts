import { describe, expect, it } from 'vitest';
import { runMonthlyInterest, type InterestWallet } from './interest.js';

const NOW = new Date(Date.UTC(2026, 11, 1, 2)); // 1 Dec 2026: November is paid
const OLD = new Date(Date.UTC(2025, 0, 1));

function harness(wallets: InterestWallet[], plans: Record<string, string | null>) {
  const ledger = new Set<string>();
  const payments: { walletId: string; amount: number; description: string }[] = [];
  const deps = {
    savingsWallets: async () => wallets,
    planOf: async (u: string) => plans[u] ?? null,
    alreadyPaid: async (r: string) => ledger.has(r),
    pay: async (w: InterestWallet, amount: number, reference: string, description: string) => { ledger.add(reference); payments.push({ walletId: w.id, amount, description }); },
  };
  return { deps, payments };
}

describe('runMonthlyInterest', () => {
  it('pays last month at each customer\'s plan rate', async () => {
    const { deps, payments } = harness([
      { id: 'w-std', userId: 'u1', balance: 1200, currency: 'EUR', createdAt: OLD },
      { id: 'w-plus', userId: 'u2', balance: 1200, currency: 'EUR', createdAt: OLD },
    ], { u1: 'Standard', u2: 'Metal+' });
    expect(await runMonthlyInterest(deps, NOW)).toEqual({ paid: 2, skipped: 0 });
    expect(payments).toEqual([
      { walletId: 'w-std', amount: 1.5, description: 'Interest for November 2026 (1.5% a year)' },
      { walletId: 'w-plus', amount: 3, description: 'Interest for November 2026 (3% a year)' },
    ]);
  });

  it('never pays the same month twice', async () => {
    const { deps, payments } = harness([{ id: 'w', userId: 'u', balance: 5000, currency: 'EUR', createdAt: OLD }], { u: 'Metal' });
    await runMonthlyInterest(deps, NOW);
    await runMonthlyInterest(deps, new Date(NOW.getTime() + 3600_000));
    expect(payments).toHaveLength(1);
  });

  it('leaves a wallet for the next run when the plan is unknown, and skips empty or new ones', async () => {
    const { deps, payments } = harness([
      { id: 'w-noplan', userId: 'gone', balance: 900, currency: 'EUR', createdAt: OLD },
      { id: 'w-empty', userId: 'u', balance: 0, currency: 'EUR', createdAt: OLD },
      { id: 'w-new', userId: 'u', balance: 900, currency: 'EUR', createdAt: new Date(Date.UTC(2026, 11, 1)) },
    ], { u: 'Metal' });
    expect(await runMonthlyInterest(deps, NOW)).toEqual({ paid: 0, skipped: 1 });
    expect(payments).toEqual([]);
  });
});
