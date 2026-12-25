// The only way to name a wallet: the API has no name column, so the name follows its type.
export function walletLabel(w: { name?: string; type?: string; currency?: string } | null | undefined): string {
  if (w?.name) return w.name;
  if (w?.type === 'pocket') return `${w.currency} Pocket`;
  if (w?.type === 'savings') return 'Savings Vault';
  if (w?.type === 'travel') return 'Travel Multi-Currency';
  return 'Everyday Checking';
}

export function walletIcon(type: string): string {
  return type === 'savings' ? 'targetRing' : type === 'travel' ? 'plane' : type === 'pocket' ? 'globe' : 'wallet';
}
