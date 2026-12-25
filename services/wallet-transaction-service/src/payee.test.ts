import { describe, expect, it } from 'vitest';
import { createWindowLimiter, matchPayeeName, normalizeName, payeeCheckResponse, savedPayeeName } from './payee.js';

describe('normalizeName', () => {
  it('drops accents, case and punctuation', () => {
    expect(normalizeName('  Zoë  Van-Damme ')).toBe('zoe van damme');
  });
});

describe('matchPayeeName', () => {
  it('matches the same words in any order', () => {
    expect(matchPayeeName('Jan Peeters', 'Jan Peeters')).toBe('match');
    expect(matchPayeeName('peeters, JAN', 'Jan Peeters')).toBe('match');
    expect(matchPayeeName('Zoe Lambert', 'Zoë Lambert')).toBe('match');
  });

  it('calls initials, typos and partial names close', () => {
    expect(matchPayeeName('J. Peeters', 'Jan Peeters')).toBe('close');
    expect(matchPayeeName('Jan Peters', 'Jan Peeters')).toBe('close');
    expect(matchPayeeName('Jan', 'Jan Peeters')).toBe('close');
  });

  it('rejects other names and empty input', () => {
    expect(matchPayeeName('Sarah Peeters', 'Jan Peeters')).toBe('none');
    expect(matchPayeeName('Jan Peeters Smith', 'Jan Peeters')).toBe('none');
    expect(matchPayeeName('Bo', 'Bob Smith')).toBe('none');
    expect(matchPayeeName('', 'Jan Peeters')).toBe('none');
  });
});

describe('payeeCheckResponse', () => {
  it('only reveals the holder name on a close match', () => {
    expect(payeeCheckResponse('Jan Peeters', 'Jan Peeters')).toEqual({ result: 'match' });
    expect(payeeCheckResponse('J Peeters', 'Jan Peeters')).toEqual({ result: 'close', name: 'Jan Peeters' });
    expect(payeeCheckResponse('Sarah', 'Jan Peeters')).toEqual({ result: 'none' });
    expect(payeeCheckResponse('Jan', null)).toEqual({ result: 'unavailable' });
  });
});

describe('createWindowLimiter', () => {
  it('allows max calls per window per key', () => {
    const hit = createWindowLimiter(2, 1000);
    expect(hit('a', 0)).toBe(true);
    expect(hit('a', 10)).toBe(true);
    expect(hit('a', 20)).toBe(false);
    expect(hit('b', 20)).toBe(true);
    expect(hit('a', 1001)).toBe(true);
  });
});

describe('savedPayeeName', () => {
  it('uses the typed name, then a "To …" description', () => {
    expect(savedPayeeName({ receiverName: ' Jan Peeters ', description: 'Rent', email: 'j@x.be' })).toBe('Jan Peeters');
    expect(savedPayeeName({ description: 'To Lena Mertens', email: 'l@x.be' })).toBe('Lena Mertens');
  });
  it('never uses the payment description', () => {
    expect(savedPayeeName({ description: 'Albert Heijn groceries', email: 'lena.mertens@x.be' })).toBe('Lena Mertens');
    expect(savedPayeeName({ description: 'Rent', iban: 'BE68539007547034' })).toBe('BE68539007547034');
  });
});
