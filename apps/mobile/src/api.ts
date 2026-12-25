// The app's one fetch for signed-in requests (#138): see lib/authFetch.ts.
// App.tsx registers what happens when the token changes or the session ends.
import { createAuthFetch } from './lib/authFetch';
import { tryRefreshSession } from './session';
import { API_URL } from './config';

let handlers: { onToken: (token: string) => void; onExpired: () => void } = {
  onToken: () => {},
  onExpired: () => {},
};

export function setAuthHandlers(h: typeof handlers): void {
  handlers = h;
}

export const authFetch = createAuthFetch({
  fetch: (url, init) => fetch(url, init),
  refresh: () => tryRefreshSession(API_URL),
  onToken: token => handlers.onToken(token),
  onExpired: () => handlers.onExpired(),
});
