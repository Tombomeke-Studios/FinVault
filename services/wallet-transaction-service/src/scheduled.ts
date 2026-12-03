// When a scheduled payment runs next (#140, audit B11). Pure, so the hourly
// runner in index.ts stays a thin loop over the database.

export type Frequency = 'once' | 'daily' | 'weekly' | 'monthly';

/**
 * The run after `from`, or null for a one-time payment (it is done). Monthly
 * keeps the day of month where it can and clamps to the month's last day
 * (31 Jan → 28/29 Feb), measured from the original schedule so a payment set
 * for the 31st returns to the 31st in months that have one.
 */
export function nextRunAfter(from: Date, frequency: string, anchorDay = from.getUTCDate()): Date | null {
  const d = new Date(from);
  switch (frequency) {
    case 'daily': d.setUTCDate(d.getUTCDate() + 1); return d;
    case 'weekly': d.setUTCDate(d.getUTCDate() + 7); return d;
    case 'monthly': {
      const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
      const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      return new Date(Date.UTC(y, m, Math.min(anchorDay, last), d.getUTCHours(), d.getUTCMinutes()));
    }
    default: return null;
  }
}

/**
 * The next run that is still in the future, so a payment that was due while
 * the service was down runs once now rather than once per missed period.
 */
export function nextFutureRun(due: Date, frequency: string, now: Date, anchorDay = due.getUTCDate()): Date | null {
  let next = nextRunAfter(due, frequency, anchorDay);
  while (next && next <= now) next = nextRunAfter(next, frequency, anchorDay);
  return next;
}
