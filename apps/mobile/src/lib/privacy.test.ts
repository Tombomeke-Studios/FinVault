import { describe, expect, it } from 'vitest';
import { maskAmount } from './privacy';

describe('maskAmount', () => {
  it('hides the digits and keeps the currency and sign', () => {
    expect(maskAmount('€ 1.234,56')).toBe('€ ••••');
    expect(maskAmount('+€ 12,50')).toBe('+€ ••••');
    expect(maskAmount('-$ 3.00')).toBe('-$ ••••');
  });

  it('gives the same length for small and large amounts', () => {
    expect(maskAmount('€ 0,99')).toBe(maskAmount('€ 1.000.000,00'));
  });

  it('handles non-breaking spaces from Intl and text without digits', () => {
    expect(maskAmount('€ 1.234,56')).toBe('€ ••••');
    expect(maskAmount('Free')).toBe('Free');
  });
});
