import { describe, expect, it } from 'vitest';
import { payeeVerdict } from './payee';

describe('payeeVerdict', () => {
  it('asks for a name when none was typed', () => {
    expect(payeeVerdict({ result: 'match' }, '  ').title).toBe('Name not checked');
  });

  it('shows the check while it runs and when it failed', () => {
    expect(payeeVerdict(null, 'Jan', true).title).toBe('Checking name…');
    expect(payeeVerdict(null, 'Jan').tone).toBe('muted');
  });

  it('maps each server result to a tone', () => {
    expect(payeeVerdict({ result: 'match' }, 'Jan Peeters')).toMatchObject({ tone: 'ok', title: 'Name matches' });
    const close = payeeVerdict({ result: 'close', name: 'Jan Peeters' }, 'J Peeters');
    expect(close).toMatchObject({ tone: 'warn', suggestion: 'Jan Peeters' });
    expect(close.body).toContain('Jan Peeters');
    expect(payeeVerdict({ result: 'none' }, 'Sarah').tone).toBe('bad');
    expect(payeeVerdict({ result: 'unavailable' }, 'Sarah').tone).toBe('muted');
  });
});
