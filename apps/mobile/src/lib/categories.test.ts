import { describe, expect, it } from 'vitest';
import { categorize } from './categories';

describe('categorize', () => {
  it('recognises merchants and keywords as whole words', () => {
    expect(categorize('AH To Go Leuven')).toEqual({ cat: 'groceries', merchant: 'Albert Heijn' });
    expect(categorize('Uber *trip')).toEqual({ cat: 'transport', merchant: 'Uber' });
    expect(categorize('Brussels Airlines BRU-LIS')).toEqual({ cat: 'travel', merchant: 'Brussels Airlines' });
    expect(categorize('Monthly rent December').cat).toBe('bills');
    expect(categorize('Bol.com order 1234')).toEqual({ cat: 'shopping', merchant: 'Bol.com' });
  });

  it('does not match inside other words', () => {
    expect(categorize('Payment to Sarah').cat).toBe('other');
    expect(categorize('Noah birthday gift').cat).toBe('other');
    expect(categorize('Office chair').cat).toBe('other');
    expect(categorize('Symbol shop').cat).toBe('shopping'); // "shop", not "bol"
  });

  it('keeps an unknown description as its own merchant', () => {
    expect(categorize('Transfer to Jan Peeters')).toEqual({ cat: 'other', merchant: 'Transfer to Jan Peeters' });
    expect(categorize('')).toEqual({ cat: 'other', merchant: 'Other' });
  });
});
