import { env } from 'cloudflare:workers';
import { handle } from '../src/index';
import type { PlayerName } from '../../src/lib/names';

export const ORIGIN = 'https://bunnyland.app';

type CallOptions = { body?: unknown; rawBody?: string; secret?: string; origin?: string; now?: number; headers?: Record<string, string> };

export async function call(method: string, path: string, opts: CallOptions = {}) {
  const headers: Record<string, string> = { ...opts.headers };
  if (opts.body !== undefined || opts.rawBody !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.secret) headers.Authorization = `Bearer ${opts.secret}`;
  if (opts.origin) headers.Origin = opts.origin;
  const body = opts.rawBody ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body));
  const res = await handle(new Request(`https://leaderboard.test${path}`, { method, headers, body }), env, { now: opts.now });
  const text = await res.text();
  return { status: res.status, headers: res.headers, json: text ? (JSON.parse(text) as any) : null };
}

export type Player = { id: string; secret: string; name: PlayerName; display: string };

export async function register(now?: number): Promise<Player> {
  const res = await call('POST', '/players', { body: {}, now });
  if (res.status !== 201) throw new Error(`register failed: ${res.status}`);
  return res.json;
}

let runCounter = 0;

/** How long before posting the helpers take a run's ticket: comfortably over any minimum run time. */
export const PLAY_MS = 10 * 60_000;

/** A ticket for the player's next run, handed out at `now`. Returns the run id to post it under. */
export async function startRun(p: Player, now?: number): Promise<string> {
  const res = await call('POST', '/runs/start', { secret: p.secret, body: { playerId: p.id }, now });
  if (res.status !== 201) throw new Error(`start failed: ${res.status}`);
  return res.json.runId;
}

/** Posts a run. Without `runId`, it first takes a ticket PLAY_MS before `now`, like a real run would. */
export async function postRun(
  p: Player,
  carrots: number,
  opts: { now?: number; runId?: string; level?: number; code?: string } = {},
) {
  runCounter++;
  const now = opts.now ?? Date.now();
  const runId = opts.runId ?? (await startRun(p, now - PLAY_MS));
  return call('POST', '/runs', {
    secret: p.secret,
    now,
    body: {
      runId,
      playerId: p.id,
      code: opts.code ?? `CODE${runCounter}`,
      level: opts.level ?? 1,
      carrots,
    },
  });
}

/** Renames a player through the API, failing the test if it doesn't work. */
export async function rename(p: Player, name: PlayerName) {
  const res = await call('PUT', `/players/${p.id}/name`, { secret: p.secret, body: name });
  if (res.status !== 200) throw new Error(`rename failed: ${res.status}`);
}

export async function resetDb() {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM runs'),
    env.DB.prepare('DELETE FROM run_tickets'),
    env.DB.prepare('DELETE FROM ip_counts'),
    env.DB.prepare('DELETE FROM usage_counts'),
    env.DB.prepare('DELETE FROM players'),
    env.DB.prepare('DELETE FROM rank_bands'),
  ]);
}
