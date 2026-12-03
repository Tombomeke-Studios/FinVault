// One fetch for every signed-in request (#138). The access token lives an hour;
// before this, only the launch-time profile fetch refreshed it, so after an hour
// every request quietly returned 401 and the app froze. Now a 401 on a request
// that carried a bearer token triggers one refresh (shared by every request
// that hits it at the same time) and one retry with the new token. A refresh
// the server refuses ends the session.

export interface AuthFetchDeps {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  /** A new access token, `null` when the server refused (session over), or `undefined` when offline. */
  refresh: () => Promise<string | null | undefined>;
  onToken: (token: string) => void;
  onExpired: () => void;
}

const BEARER = /^Bearer\s+/i;

function bearerOf(init?: RequestInit): string | null {
  const h = init?.headers;
  if (!h) return null;
  const value = h instanceof Headers ? h.get('Authorization')
    : Array.isArray(h) ? (h.find(([k]) => k.toLowerCase() === 'authorization')?.[1] ?? null)
    : (Object.entries(h).find(([k]) => k.toLowerCase() === 'authorization')?.[1] ?? null);
  return value && BEARER.test(value) ? value : null;
}

export function withBearer(init: RequestInit | undefined, token: string): RequestInit {
  const h = init?.headers;
  const headers: Record<string, string> = {};
  if (h instanceof Headers) h.forEach((v, k) => { headers[k] = v; });
  else if (Array.isArray(h)) h.forEach(([k, v]) => { headers[k] = v; });
  else if (h) Object.assign(headers, h);
  for (const k of Object.keys(headers)) if (k.toLowerCase() === 'authorization') delete headers[k];
  headers.Authorization = `Bearer ${token}`;
  return { ...init, headers };
}

export function createAuthFetch(deps: AuthFetchDeps) {
  let inFlight: Promise<string | null | undefined> | null = null;

  const refreshOnce = () => {
    if (!inFlight) {
      inFlight = deps.refresh().finally(() => { inFlight = null; });
    }
    return inFlight;
  };

  return async function authFetch(url: string, init?: RequestInit): Promise<Response> {
    const res = await deps.fetch(url, init);
    if (res.status !== 401 || !bearerOf(init)) return res;

    const token = await refreshOnce();
    if (token === null) { deps.onExpired(); return res; }
    if (!token) return res; // offline: keep the session, report the 401
    deps.onToken(token);
    return deps.fetch(url, withBearer(init, token));
  };
}
