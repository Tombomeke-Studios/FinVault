import { describe, it, expect } from 'vitest';
import { classifyRecipient, isValidIbanFormat, sanitizeAmountInput } from './validate';

describe('classifyRecipient (mobile mirror)', () => {
  it('classifies email, iban, and invalid input', () => {
    expect(classifyRecipient('maya@finvault.com')).toBe('email');
    expect(classifyRecipient('be89 3770 0771 9941')).toBe('iban');
    expect(classifyRecipient('Maya')).toBe('invalid');
  });
});

describe('isValidIbanFormat (mobile mirror)', () => {
  it('enforces known country lengths', () => {
    expect(isValidIbanFormat('BE89377007719941')).toBe(true);
    expect(isValidIbanFormat('BE8937700771994')).toBe(false);
  });
});


describe('sanitizeAmountInput', () => {
  it('treats a comma as the decimal point (nl/be keyboards)', () => {
    expect(sanitizeAmountInput('12,50')).toBe('12.50');
    expect(parseFloat(sanitizeAmountInput('12,50'))).toBe(12.5);
  });

  it('keeps only the first separator and two decimals', () => {
    expect(sanitizeAmountInput('1.2.3')).toBe('1.23');
    expect(sanitizeAmountInput('9,999')).toBe('9.99');
  });

  it('drops letters and leading zeros, and lets a lone separator start a value', () => {
    expect(sanitizeAmountInput('€ 00042')).toBe('42');
    expect(sanitizeAmountInput(',5')).toBe('0.5');
    expect(sanitizeAmountInput('')).toBe('');
  });
});
