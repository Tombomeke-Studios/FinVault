// Savings-goal money rules (#137). Goals are earmarks inside the savings
// wallet: funding a goal moves real money checking → savings, so the savings
// balance is the ledger's truth and is never recomputed from goal totals.

/**
 * What deleting a goal moves back to checking: the goal's saved amount, but
 * never more than the savings wallet actually holds. Anything else would
 * credit checking with money that was never debited anywhere.
 */
export function goalRefundAmount(saved: number, savingsBalance: number): number {
  const refund = Math.min(Math.max(saved, 0), Math.max(savingsBalance, 0));
  return Math.round(refund * 100) / 100;
}
