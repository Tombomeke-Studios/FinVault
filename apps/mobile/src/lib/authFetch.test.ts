import { describe, expect, it, vi } from 'vitest';
import { createAuthFetch, withBearer } from './authFetch';

const res = (status: number) => ({ status, ok: status < 400 }) as Response;

function setup(refreshResult: string | null | undefined, statuses: number[]) {
  const calls: RequestInit[] = [];
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => { calls.push(init!); return res(statuses.shift() ?? 200); });
  const refresh = vi.fn(async () => refreshResult);
  const onToken = vi.fn();
  const onExpired = vi.fn();
  return { calls, fetch, refresh, onToken, onExpired, authFetch: createAuthFetch({ fetch, refresh, onToken, onExpired }) };
}

const signed = { headers: { Authorization: 'Bearer old', 'Content-Type': 'application/json' } };

describe('authFetch', () => {
  it('passes a good response straight through', async () => {
    const s = setup('new', [200]);
    expect((await s.authFetch('/x', signed)).status).toBe(200);
    expect(s.refresh).not.toHaveBeenCalled();
  });

  it('refreshes once on 401 and retries with the new token', async () => {
    const s = setup('new', [401, 200]);
    expect((await s.authFetch('/x', signed)).status).toBe(200);
    expect(s.onToken).toHaveBeenCalledWith('new');
    expect((s.calls[1].headers as Record<string, string>).Authorization).toBe('Bearer new');
    expect((s.calls[1].headers as Record<string, string>)['Content-Type']).toBe('application/json');
  });

  it('shares one refresh between requests that fail together', async () => {
    const s = setup('new', [401, 401, 200, 200]);
    await Promise.all([s.authFetch('/a', signed), s.authFetch('/b', signed)]);
    expect(s.refresh).toHaveBeenCalledTimes(1);
  });

  it('ends the session when the refresh is refused', async () => {
    const s = setup(null, [401]);
    expect((await s.authFetch('/x', signed)).status).toBe(401);
    expect(s.onExpired).toHaveBeenCalled();
  });

  it('keeps the session when offline, and leaves unsigned requests alone', async () => {
    const offline = setup(undefined, [401]);
    await offline.authFetch('/x', signed);
    expect(offline.onExpired).not.toHaveBeenCalled();

    const anon = setup('new', [401]);
    await anon.authFetch('/login', { method: 'POST' });
    expect(anon.refresh).not.toHaveBeenCalled();
  });
});

describe('withBearer', () => {
  it('replaces the authorization header whatever its case', () => {
    const init = withBearer({ method: 'PUT', headers: { authorization: 'Bearer x' } }, 'y');
    expect(init.headers).toEqual({ Authorization: 'Bearer y' });
    expect(init.method).toBe('PUT');
  });
});
