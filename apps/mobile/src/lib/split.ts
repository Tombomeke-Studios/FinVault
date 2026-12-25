// Splitting a payment (#155). Works in cents, so the shares always add up to
// the total; leftover cents go to the first shares.
export const MAX_SPLIT = 10;

export function evenSplit(total: number, people: number): number[] {
  const cents = Math.round(total * 100);
  if (!(people >= 1) || cents <= 0) return [];
  const base = Math.floor(cents / people);
  const extra = cents - base * people;
  return Array.from({ length: people }, (_, i) => (base + (i < extra ? 1 : 0)) / 100);
}

/** Shares when the customer pays a part too: theirs first, then one per person asked. */
export function splitShares(total: number, others: number, includeMe: boolean): { mine: number; theirs: number[] } {
  const shares = evenSplit(total, others + (includeMe ? 1 : 0));
  return includeMe ? { mine: shares[0] ?? 0, theirs: shares.slice(1) } : { mine: 0, theirs: shares };
}
