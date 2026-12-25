import { describe, expect, it } from 'vitest';
import { errorText } from './apiError';

const res = (status: number, body: unknown) => ({ status, json: async () => { if (body instanceof Error) throw body; return body; } });

describe('errorText', () => {
  it('uses the server\'s error, then message', async () => {
    expect(await errorText(res(400, { error: 'Insufficient funds' }), 'x')).toBe('Insufficient funds');
    expect(await errorText(res(404, { message: 'Card not found' }), 'x')).toBe('Card not found');
  });

  it('falls back on server errors, empty or unreadable bodies and very long text', async () => {
    expect(await errorText(res(500, { error: 'TypeError at line 3' }), 'Try again.')).toBe('Try again.');
    expect(await errorText(res(400, {}), 'Try again.')).toBe('Try again.');
    expect(await errorText(res(400, new Error('not json')), 'Try again.')).toBe('Try again.');
    expect(await errorText(res(400, { error: 'x'.repeat(300) }), 'Try again.')).toBe('Try again.');
  });
});
