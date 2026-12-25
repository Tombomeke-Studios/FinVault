import { describe, expect, it } from 'vitest';
import { cardExpiry, generateCardNumber, generateCvv, holderName, isLuhnValid, luhnCheckDigit, newCardDetails } from './cards.js';

describe('Luhn', () => {
  it('computes the check digit of a known test number', () => {
    expect(luhnCheckDigit('411111111111111')).toBe(1); // 4111 1111 1111 1111
    expect(isLuhnValid('4111 1111 1111 1111')).toBe(true);
    expect(isLuhnValid('4111 1111 1111 1112')).toBe(false);
    expect(isLuhnValid('abc')).toBe(false);
  });
});

describe('generateCardNumber', () => {
  it('makes 16 grouped, Luhn-valid digits with the network prefix', () => {
    for (let i = 0; i < 50; i++) {
      const visa = generateCardNumber('Visa');
      const mc = generateCardNumber('Mastercard');
      expect(visa).toMatch(/^4\d{3} \d{4} \d{4} \d{4}$/);
      expect(mc).toMatch(/^5[1-5]\d{2} \d{4} \d{4} \d{4}$/);
      expect(isLuhnValid(visa)).toBe(true);
      expect(isLuhnValid(mc)).toBe(true);
    }
  });

  it('gives different cards different numbers', () => {
    const numbers = new Set(Array.from({ length: 20 }, () => generateCardNumber('Visa')));
    expect(numbers.size).toBe(20);
  });
});

describe('card details', () => {
  it('pads the CVV and formats the expiry', () => {
    expect(generateCvv(() => 7)).toBe('007');
    expect(cardExpiry(new Date(2026, 11, 3))).toBe('12/30');
  });

  it('keeps last4 in step with the number', () => {
    const d = newCardDetails('Visa');
    expect(d.number.endsWith(d.last4)).toBe(true);
  });

  it('prints the profile name, or a neutral placeholder', () => {
    expect(holderName({ firstName: 'Ann', lastName: 'Peeters' })).toBe('Ann Peeters');
    expect(holderName({ firstName: ' Ann ', lastName: null })).toBe('Ann');
    expect(holderName(null)).toBe('FinVault Holder');
  });
});
