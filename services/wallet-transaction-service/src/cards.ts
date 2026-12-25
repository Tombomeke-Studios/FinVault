// Card numbers and details (#143). Every card gets its own Luhn-valid number
// and CVV; the old seed gave every customer the same number, CVV and holder.
import { randomInt } from 'node:crypto';

type Rand = (min: number, max: number) => number; // [min, max)

/** The Luhn check digit for a string of digits that lacks one. */
export function luhnCheckDigit(partial: string): number {
  let sum = 0;
  for (let i = 0; i < partial.length; i++) {
    let d = Number(partial[partial.length - 1 - i]);
    if (i % 2 === 0) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return (10 - (sum % 10)) % 10;
}

export function isLuhnValid(number: string): boolean {
  const digits = number.replace(/\s/g, '');
  if (!/^\d{12,19}$/.test(digits)) return false;
  return luhnCheckDigit(digits.slice(0, -1)) === Number(digits[digits.length - 1]);
}

/** A 16-digit, Luhn-valid number grouped in fours: Visa starts with 4, Mastercard with 51–55. */
export function generateCardNumber(network: string, rand: Rand = randomInt): string {
  let digits = network.toLowerCase() === 'mastercard' ? `5${rand(1, 6)}` : '4';
  while (digits.length < 15) digits += String(rand(0, 10));
  digits += String(luhnCheckDigit(digits));
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function generateCvv(rand: Rand = randomInt): string {
  return String(rand(0, 1000)).padStart(3, '0');
}

/** Expiry `MM/YY`, `years` after `now`. */
export function cardExpiry(now: Date, years = 4): string {
  return `${String(now.getMonth() + 1).padStart(2, '0')}/${String((now.getFullYear() + years) % 100).padStart(2, '0')}`;
}

/** Everything that differs per card, for prisma.card.create. */
export function newCardDetails(network: string, now = new Date(), rand: Rand = randomInt) {
  const number = generateCardNumber(network, rand);
  return { number, last4: number.slice(-4), cvv: generateCvv(rand), exp: cardExpiry(now) };
}

/** The name printed on the card: the profile's name, else a neutral placeholder. */
export function holderName(profile?: { firstName?: string | null; lastName?: string | null } | null): string {
  const name = [profile?.firstName, profile?.lastName].map(s => (s || '').trim()).filter(Boolean).join(' ');
  return name || 'FinVault Holder';
}
