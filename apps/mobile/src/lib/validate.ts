// Recipient validation for the transfer flow (#9) — mirrors
// apps/web-dashboard/src/lib/validate.ts and the server-side rules in
// services/wallet-transaction-service/src/iban.ts (format only: seeded demo
// IBANs are structurally valid but not mod-97 checksummed).

const IBAN_LENGTHS: Record<string, number> = {
  BE: 16, NL: 18, DE: 22, FR: 27, LU: 20, ES: 24, IT: 27, PT: 25, AT: 20, IE: 22,
};

export function isEmail(input: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(input.trim());
}

export function normalizeIban(input: string): string {
  return (input || '').replace(/\s+/g, '').toUpperCase();
}

export function isValidIbanFormat(input: string): boolean {
  const iban = normalizeIban(input);
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const expected = IBAN_LENGTHS[iban.slice(0, 2)];
  return expected === undefined || iban.length === expected;
}

export type RecipientKind = 'email' | 'iban' | 'invalid';

export function classifyRecipient(input: string): RecipientKind {
  const v = input.trim();
  if (isEmail(v)) return 'email';
  if (isValidIbanFormat(v)) return 'iban';
  return 'invalid';
}

/**
 * Cleans what the user types into an amount field (#129). Belgian and Dutch
 * keyboards type a comma as the decimal separator: the old filter dropped it,
 * so "12,50" became 1250. Both "," and "." now mean the decimal point (a
 * thousands separator is not accepted while typing), only the first one
 * counts, and at most two decimals are kept. The result parses with parseFloat.
 */
export function sanitizeAmountInput(raw: string): string {
  const s = raw.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  const dot = s.indexOf('.');
  if (dot === -1) return s.replace(/^0+(?=\d)/, '');
  const whole = s.slice(0, dot).replace(/^0+(?=\d)/, '') || '0';
  const frac = s.slice(dot + 1).replace(/\./g, '').slice(0, 2);
  return `${whole}.${frac}`;
}
