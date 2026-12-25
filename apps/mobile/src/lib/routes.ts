// Where screens live and which way they move (#125, #153). Tabs glide in from
// the side you are heading to, like a horizontal pager: Home → Hub from the
// right, Hub → Home from the left. Every other page (settings, one account,
// notifications…) slides over the page it was opened from.

export const TAB_ORDER = ['overview', 'cards', 'transfer', 'transactions', 'hub'] as const;

/** Whether the route is a tab itself, not a page opened on top of one. */
export const isTab = (route: string) => (TAB_ORDER as readonly string[]).includes(route);

/** The bottom tab a route belongs to, or null for pages outside the tabs. */
export function tabOf(route: string): string | null {
  if (route.startsWith('account:')) return 'overview';
  return (TAB_ORDER as readonly string[]).includes(route) ? route : null;
}

/** 1 = enter from the right, -1 = enter from the left, 0 = no slide. */
export function routeDirection(prev: string, next: string): 1 | -1 | 0 {
  if (prev === next) return 0;
  const a = tabOf(prev), b = tabOf(next);
  if (a && b && a !== b) return TAB_ORDER.indexOf(b as any) > TAB_ORDER.indexOf(a as any) ? 1 : -1;
  if (a && b) return 1;           // inside one tab (Home → account page) goes deeper
  if (!b) return 1;               // into a page outside the tabs
  return -1;                      // back from such a page to a tab
}

// ── Route history (#144) ───────────────────────────────────────────────────
// Back follows where you came from. Opening a bottom tab starts a fresh
// history at that tab; any other page is pushed on top. Opening a page that is
// already in the history goes back to it rather than stacking a loop.

/** The route's base, without its `:argument` (`disputes:tx1` → `disputes`). */
export const routeBase = (route: string) => route.split(':')[0];

export function pushRoute(stack: readonly string[], next: string): string[] {
  if ((TAB_ORDER as readonly string[]).includes(next)) return [next];
  if (stack[stack.length - 1] === next) return [...stack];
  const at = stack.indexOf(next);
  if (at >= 0) return stack.slice(0, at + 1);
  return [...stack, next];
}

/** The history after going back, or null when there is nowhere left to go (leave the app). */
export function popRoute(stack: readonly string[]): string[] | null {
  if (stack.length > 1) return stack.slice(0, -1);
  return stack[0] === 'overview' ? null : ['overview'];
}

// ── Screen stack (#153) ─────────────────────────────────────────────────────
/** How the stack gets from one history to the next: a page slides over the one
 *  before it (`push`), slides away again (`pop`), or the root changes (`switch`). */
export function planTransition(prev: readonly string[], next: readonly string[]): 'push' | 'pop' | 'switch' | 'none' {
  const prefix = (a: readonly string[], b: readonly string[]) => a.every((r, i) => b[i] === r);
  if (prev.length === next.length && prefix(prev, next)) return 'none';
  if (next.length > prev.length && prefix(prev, next)) return 'push';
  if (next.length < prev.length && prefix(next, prev)) return 'pop';
  return 'switch';
}

// ── Send arguments (#153, #155) ─────────────────────────────────────────────
export interface SendArg { mode: 'send' | 'request'; scan: boolean; from?: string; to?: string; again?: string }

/** `request`, `scan`, `from=<walletId>`, `to=<payeeId>` or `again=<txId>=<payeeId>`. */
export function parseSendArg(arg: string | undefined): SendArg {
  const [key, a, b] = (arg ?? '').split('=');
  return {
    mode: key === 'request' ? 'request' : 'send',
    scan: key === 'scan',
    ...(key === 'from' && a ? { from: a } : {}),
    ...(key === 'to' && a ? { to: a } : {}),
    ...(key === 'again' && a && b ? { again: a, to: b } : {}),
  };
}
