import { expect, it } from 'vitest';
import { attentionItems } from './attention';

const now = new Date(2026, 11, 20, 22);
const m = (v: number, c: string) => `${c}${v}`;

it('lists only requests I have to pay, budgets near the limit and payments this week', () => {
  const items = attentionItems({
    requests: [{ id: '1', direction: 'incoming', status: 'pending', amount: 5 }, { id: '2', direction: 'outgoing', status: 'pending', amount: 5 }, { id: '3', direction: 'incoming', status: 'paid', amount: 5 }],
    budgets: [{ id: 'a', category: 'Dining', monthlyLimit: 100, currentSpend: 79 }, { id: 'b', category: 'Bills', monthlyLimit: 100, currentSpend: 120 }, { id: 'c', category: 'Zero', monthlyLimit: 0, currentSpend: 9 }],
    scheduled: [
      { id: 'x', status: 'active', nextRunAt: new Date(2026, 11, 21, 1).toISOString(), amount: 9, targetName: 'Rent' },
      { id: 'y', status: 'active', nextRunAt: new Date(2027, 0, 20).toISOString(), amount: 9 },
      { id: 'z', status: 'cancelled', nextRunAt: new Date(2026, 11, 21).toISOString(), amount: 9 },
    ],
  }, now, m);
  expect(items.map(i => i.id)).toEqual(['req-1', 'bud-b', 'sch-x']);
  expect(items[1].title).toBe('Bills is over budget');
  expect(items[2].body).toBe('Goes out tomorrow');
});
it('is empty without data', () => { expect(attentionItems({}, now, m)).toEqual([]); });
