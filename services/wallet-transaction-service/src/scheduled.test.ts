import { describe, expect, it } from 'vitest';
import { nextFutureRun, nextRunAfter } from './scheduled.js';

const d = (s: string) => new Date(s);

describe('nextRunAfter', () => {
  it('steps daily, weekly and monthly, and ends a one-time payment', () => {
    expect(nextRunAfter(d('2026-12-03T09:00:00Z'), 'daily')?.toISOString()).toBe('2026-12-04T09:00:00.000Z');
    expect(nextRunAfter(d('2026-12-03T09:00:00Z'), 'weekly')?.toISOString()).toBe('2026-12-10T09:00:00.000Z');
    expect(nextRunAfter(d('2026-12-03T09:00:00Z'), 'monthly')?.toISOString()).toBe('2027-01-03T09:00:00.000Z');
    expect(nextRunAfter(d('2026-12-03T09:00:00Z'), 'once')).toBeNull();
  });

  it('clamps to the end of a short month and returns to the anchor day', () => {
    const feb = nextRunAfter(d('2027-01-31T08:00:00Z'), 'monthly');
    expect(feb?.toISOString()).toBe('2027-02-28T08:00:00.000Z');
    expect(nextRunAfter(feb!, 'monthly', 31)?.toISOString()).toBe('2027-03-31T08:00:00.000Z');
  });
});

describe('nextFutureRun', () => {
  it('skips periods missed while the service was down', () => {
    const next = nextFutureRun(d('2026-12-01T09:00:00Z'), 'daily', d('2026-12-03T12:00:00Z'));
    expect(next?.toISOString()).toBe('2026-12-04T09:00:00.000Z');
  });
});
