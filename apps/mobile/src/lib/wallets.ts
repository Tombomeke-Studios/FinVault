// A wallet's display name (#139). The API has no `name` column, so screens
// that read `w.name` showed a blank source-wallet picker on Send and
// "Account" three times on Home. Mirrors walletLabel() in the wallet service.

export function walletLabel(w: { name?: string | null; type?: string | null; currency?: string | null } | null | undefined): string {
  const name = w?.name?.trim();
  if (name) return name;
  if (w?.type === 'savings') return 'Savings Vault';
  if (w?.type === 'travel') return 'Travel Multi-Currency';
  if (w?.type === 'pocket') return `${w.currency || 'Currency'} Pocket`;
  return 'Everyday Checking';
}
