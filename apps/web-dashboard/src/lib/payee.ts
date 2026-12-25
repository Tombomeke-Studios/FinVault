// What the review sheet says about the payee name check (#141). The server
// (wallet service, payee.ts) answers match / close / none / unavailable in the
// way the EU Verification of Payee rule does; this turns that into the line the
// customer reads before sending, and whether the send needs a second thought.

export type PayeeResult = 'match' | 'close' | 'none' | 'unavailable';
export interface PayeeCheck { result: PayeeResult; name?: string }

export interface PayeeVerdict {
  tone: 'ok' | 'warn' | 'bad' | 'muted';
  title: string;
  body: string;
  /** The holder's name to offer as a correction (close match only). */
  suggestion?: string;
}

/**
 * `check` is null while the check is running or when it could not be made
 * (offline, rate-limited); `typedName` is what the customer typed, if anything.
 */
export function payeeVerdict(check: PayeeCheck | null | undefined, typedName: string, pending = false): PayeeVerdict {
  const name = typedName.trim();
  if (!name) return { tone: 'muted', title: 'Name not checked', body: "Add the account holder's name to check it before you send." };
  if (pending) return { tone: 'muted', title: 'Checking name…', body: `Comparing "${name}" with the account holder.` };
  if (!check) return { tone: 'muted', title: 'Name not checked', body: 'The name check is not available right now. Make sure you trust this recipient.' };
  switch (check.result) {
    case 'match':
      return { tone: 'ok', title: 'Name matches', body: `The account is held by ${name}.` };
    case 'close':
      return {
        tone: 'warn',
        title: 'Close match',
        body: `The account holder is ${check.name}. Check this is who you mean to pay.`,
        suggestion: check.name,
      };
    case 'none':
      return { tone: 'bad', title: "Name doesn't match", body: `This account isn't held by ${name}. Money sent to the wrong person may not come back.` };
    default:
      return { tone: 'muted', title: 'Name not checked', body: "We couldn't check the holder's name for this account. Make sure you trust this recipient." };
  }
}
