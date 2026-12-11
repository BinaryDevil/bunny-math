// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const OLD = { id: 'old-id', secret: 'old-secret', name: { emoji: '🐰', adj: 'Bouncy', noun: 'Otter' } };
const NEW = { id: 'new-id', secret: 'new-secret', name: { emoji: '🦊', adj: 'Zippy', noun: 'Pancake' } };

type Sent = { method: string; path: string; auth: string | null; body?: any };

/** A fake server that only knows NEW (the old database is gone). */
function fakeServer() {
  const sent: Sent[] = [];
  let tickets = 0;
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const path = new URL(url).pathname;
    const auth = (init.headers as Record<string, string>).Authorization ?? null;
    sent.push({ method: init.method ?? 'GET', path, auth, body: init.body ? JSON.parse(String(init.body)) : undefined });
    if (path === '/players') return reply(201, NEW);
    if (auth !== `Bearer ${NEW.secret}`) return reply(401, { error: 'unauthorized' });
    if (path === '/runs/start') return reply(201, { runId: `ticket-${++tickets}` });
    if (path === '/runs') return reply(200, { total: 12, rank: 3 });
    return reply(200, { name: NEW.name });
  });
  return sent;
}

async function load() {
  vi.resetModules();
  vi.stubEnv('VITE_LEADERBOARD_URL', 'https://lb.test');
  return import('./leaderboard');
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('bunny-math:player', JSON.stringify(OLD));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('a server that never answers', () => {
  it('gives up after the time limit and keeps the queued runs', async () => {
    vi.useFakeTimers();
    try {
      // Like a blocked network: the request hangs until it is cancelled.
      vi.stubGlobal('fetch', (_url: string, init: RequestInit = {}) => new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted')))));
      localStorage.setItem('bunny-math:runs', JSON.stringify([{ runId: 'r1', code: 'C', level: 1, carrots: 12 }]));
      const lb = await load();

      const board = lb.fetchBoard();
      const sent = lb.flush();
      await vi.advanceTimersByTimeAsync(lb.TIMEOUT_MS);
      expect(await board).toBeNull();
      expect(await sent).toBeNull();
      expect(JSON.parse(localStorage.getItem('bunny-math:runs')!)).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('a saved player the server no longer knows', () => {
  it('keeps the queued runs and sends them as a new player', async () => {
    const sent = fakeServer();
    localStorage.setItem('bunny-math:runs', JSON.stringify([{ runId: 'r1', code: 'C', level: 1, carrots: 12 }]));
    const lb = await load();

    expect(await lb.flush()).toEqual({ total: 12, rank: 3, was: undefined });
    expect(lb.savedPlayer()?.id).toBe(NEW.id);
    expect(JSON.parse(localStorage.getItem('bunny-math:runs')!)).toEqual([]);
    expect(sent.map((s) => s.path)).toEqual(['/runs', '/players', '/runs']);
  });

  it('renames the new player instead of reporting offline', async () => {
    fakeServer();
    const lb = await load();
    expect(await lb.rename(NEW.name)).toBe('ok');
    expect(lb.savedPlayer()?.id).toBe(NEW.id);
  });

  it('keeps the runs when even a new player is turned away', async () => {
    vi.stubGlobal('fetch', async (url: string) =>
      new Response(JSON.stringify(new URL(url).pathname === '/players' ? NEW : { error: 'unauthorized' }), {
        status: new URL(url).pathname === '/players' ? 201 : 401,
      }),
    );
    localStorage.setItem('bunny-math:runs', JSON.stringify([{ runId: 'r1', code: 'C', level: 1, carrots: 12 }]));
    const lb = await load();
    expect(await lb.flush()).toBeNull();
    expect(JSON.parse(localStorage.getItem('bunny-math:runs')!)).toHaveLength(1);
  });
});

describe('run tickets', () => {
  beforeEach(() => localStorage.setItem('bunny-math:player', JSON.stringify(NEW)));

  it('fetches a ticket when a run starts and posts the run under it', async () => {
    const sent = fakeServer();
    const lb = await load();
    await lb.prepareRun();
    expect(JSON.parse(localStorage.getItem('bunny-math:ticket')!)).toEqual({ playerId: NEW.id, runId: 'ticket-1' });
    // Starting another run (say, after quitting one) keeps the same ticket.
    await lb.prepareRun();

    expect(await lb.submitRun({ code: 'C', level: 1, carrots: 12 })).toEqual({ total: 12, rank: 3, was: undefined });
    const run = sent.find((s) => s.path === '/runs')!;
    expect(run.body).toMatchObject({ runId: 'ticket-1', playerId: NEW.id, carrots: 12 });
    // The next run's ticket is fetched straight away, ready for a run played offline.
    await vi.waitFor(() => expect(JSON.parse(localStorage.getItem('bunny-math:ticket')!).runId).toBe('ticket-2'));
    expect(sent.filter((s) => s.path === '/runs/start')).toHaveLength(2);
  });

  it("doesn't send a run that has no ticket", async () => {
    const sent = fakeServer();
    const lb = await load();
    expect(await lb.submitRun({ code: 'C', level: 1, carrots: 12 })).toBeNull();
    expect(sent.some((s) => s.path === '/runs')).toBe(false);
    expect(localStorage.getItem('bunny-math:runs')).toBeNull();
  });

  it("ignores a ticket saved for another player", async () => {
    localStorage.setItem('bunny-math:ticket', JSON.stringify({ playerId: OLD.id, runId: 'old-ticket' }));
    const sent = fakeServer();
    const lb = await load();
    await lb.prepareRun();
    expect(JSON.parse(localStorage.getItem('bunny-math:ticket')!)).toEqual({ playerId: NEW.id, runId: 'ticket-1' });
    expect(sent.map((s) => s.path)).toEqual(['/runs/start']);
  });

  it('makes its own run id with a server from before tickets', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ error: 'not_found' }), { status: 404 }));
    const lb = await load();
    await lb.prepareRun();
    expect(JSON.parse(localStorage.getItem('bunny-math:ticket')!).runId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('plays on when the server is out of reach', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('offline');
    });
    const lb = await load();
    await expect(lb.prepareRun()).resolves.toBeUndefined();
    expect(localStorage.getItem('bunny-math:ticket')).toBeNull();
  });
});
