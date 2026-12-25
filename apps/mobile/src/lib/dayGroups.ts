// Group activity by calendar day (#129): "Today", "Yesterday", "Mon 30 Nov",
// with the year added once it is not the current one. Uses the phone's local
// day boundaries, and fixed English labels (no Intl dependency) so headers look
// the same on every device.

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface DayGroup<T> {
  /** YYYY-MM-DD in local time; stable section key. */
  key: string;
  title: string;
  /** Sum of `amountOf` over the day's items (signed). */
  total: number;
  data: T[];
}

const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function dayTitle(d: Date, now: Date): string {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const that = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round((today.getTime() - that.getTime()) / 86400000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  const base = `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

/**
 * Newest day first; inside a day the original order is kept (callers pass
 * items newest-first). Items with an unparseable date go to an "Earlier" group.
 */
export function groupByDay<T>(
  items: T[],
  dateOf: (item: T) => string | number | Date,
  amountOf: (item: T) => number,
  now = new Date(),
): DayGroup<T>[] {
  const groups = new Map<string, DayGroup<T>>();
  for (const item of items) {
    const d = new Date(dateOf(item));
    const valid = !Number.isNaN(d.getTime());
    const key = valid ? dayKey(d) : 'earlier';
    let g = groups.get(key);
    if (!g) {
      g = { key, title: valid ? dayTitle(d, now) : 'Earlier', total: 0, data: [] };
      groups.set(key, g);
    }
    g.data.push(item);
    g.total = Math.round((g.total + amountOf(item)) * 100) / 100;
  }
  return [...groups.values()].sort((a, b) =>
    a.key === 'earlier' ? 1 : b.key === 'earlier' ? -1 : b.key.localeCompare(a.key));
}
