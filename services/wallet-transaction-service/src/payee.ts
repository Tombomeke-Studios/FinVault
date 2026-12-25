// Verification of Payee (#141, roadmap F1). Before money leaves, the customer
// sees whether the name they typed matches the account holder. Modelled on the
// EU VoP rule (Regulation 2024/886): a match says only "match", a close match
// shows the holder's real name so the customer can correct it, and no match
// shows nothing — the check never hands out a name the customer did not
// almost know already.

export type PayeeResult = 'match' | 'close' | 'none' | 'unavailable';

/** Lower-case, no accents, letters and digits only, single spaces. */
export function normalizeName(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const tokens = (s: string) => normalizeName(s).split(' ').filter(Boolean);

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

/** A typed token stands for a holder token: equal, an initial of it, or a small typo. */
function tokenFits(typed: string, actual: string): boolean {
  if (typed === actual) return true;
  if (typed.length === 1) return actual.startsWith(typed);
  return actual.length >= 4 && editDistance(typed, actual) <= (actual.length >= 8 ? 2 : 1);
}

/**
 * Compare the name the customer typed with the holder's name.
 * - match: the same words, in any order ("Peeters Jan" = "Jan Peeters").
 * - close: every typed word fits a holder word — an initial, a typo, or only
 *   part of the name ("J. Peeters", "Jan Peters", "Jan").
 * - none: anything else, or nothing typed.
 */
export function matchPayeeName(typed: string, actual: string): Exclude<PayeeResult, 'unavailable'> {
  const t = tokens(typed), a = tokens(actual);
  if (!t.length || !a.length) return 'none';
  if ([...t].sort().join(' ') === [...a].sort().join(' ')) return 'match';
  const left = [...a];
  for (const w of t) {
    const i = left.findIndex(x => tokenFits(w, x));
    if (i < 0) return 'none';
    left.splice(i, 1);
  }
  return 'close';
}

/** The response body: the holder's name only on a close match. */
export function payeeCheckResponse(typed: string, holder: string | null): { result: PayeeResult; name?: string } {
  if (!holder) return { result: 'unavailable' };
  const result = matchPayeeName(typed, holder);
  return result === 'close' ? { result, name: holder } : { result };
}

/**
 * Per-key sliding window: `hit(key, now)` is false once a key has made `max`
 * calls in the last `windowMs`. The name check says whether an account exists,
 * so it is limited per customer to keep it from becoming a lookup tool.
 */
export function createWindowLimiter(max: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (key: string, now = Date.now()): boolean => {
    const recent = (hits.get(key) || []).filter(t => now - t < windowMs);
    if (recent.length >= max) { hits.set(key, recent); return false; }
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 10_000) for (const [k, v] of hits) if (!v.some(t => now - t < windowMs)) hits.delete(k);
    return true;
  };
}

/**
 * The name a payee is saved under: what the customer typed as the holder's
 * name, else a "To <name>" description, else the email's local part or the
 * IBAN. Never the payment's own description ("Groceries" is not a person).
 */
export function savedPayeeName(input: { receiverName?: unknown; description?: unknown; email?: string | null; iban?: string | null }): string {
  const typed = typeof input.receiverName === 'string' ? input.receiverName.trim() : '';
  if (typed) return typed.slice(0, 80);
  const to = /^To (.+)$/.exec(typeof input.description === 'string' ? input.description.trim() : '');
  if (to) return to[1].trim().slice(0, 80);
  if (input.email) return input.email.split('@')[0].split(/[._-]+/).filter(Boolean).map(p => p[0].toUpperCase() + p.slice(1)).join(' ') || input.email;
  return input.iban || 'Payee';
}
