import { describe, expect, it } from 'vitest';
import { dayTitle, groupByDay } from './dayGroups';

// Local-time dates, so the tests hold in any timezone.
const NOW = new Date(2026, 11, 2, 15, 0); // Wed 2 Dec 2026, 15:00

describe('dayTitle', () => {
  it('names today and yesterday', () => {
    expect(dayTitle(new Date(2026, 11, 2, 0, 5), NOW)).toBe('Today');
    expect(dayTitle(new Date(2026, 11, 1, 23, 59), NOW)).toBe('Yesterday');
  });

  it('uses weekday, day and month for older days, and the year when it differs', () => {
    expect(dayTitle(new Date(2026, 10, 30, 12), NOW)).toBe('Mon 30 Nov');
    expect(dayTitle(new Date(2025, 11, 31, 12), NOW)).toBe('Wed 31 Dec 2025');
  });
});

describe('groupByDay', () => {
  const tx = (id: string, d: Date, amount: number) => ({ id, at: d.toISOString(), amount });

  it('groups newest day first, keeps item order and sums each day', () => {
    const items = [
      tx('a', new Date(2026, 11, 2, 14), -12.5),
      tx('b', new Date(2026, 11, 2, 9), 100),
      tx('c', new Date(2026, 11, 1, 20), -3.1),
      tx('d', new Date(2026, 10, 30, 8), -0.2),
    ];
    const groups = groupByDay(items, t => t.at, t => t.amount, NOW);
    expect(groups.map(g => g.title)).toEqual(['Today', 'Yesterday', 'Mon 30 Nov']);
    expect(groups[0].data.map(t => t.id)).toEqual(['a', 'b']);
    expect(groups[0].total).toBe(87.5);
    expect(groups[2].total).toBe(-0.2);
  });

  it('puts undated items last under "Earlier"', () => {
    const groups = groupByDay([{ at: 'nope', amount: 1 }, { at: new Date(2026, 11, 2).toISOString(), amount: 2 }], t => t.at, t => t.amount, NOW);
    expect(groups.map(g => g.title)).toEqual(['Today', 'Earlier']);
  });
});
