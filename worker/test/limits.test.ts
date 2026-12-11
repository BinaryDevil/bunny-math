import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { maxRunCarrots } from '../../src/lib/carrots';
import { DAY_MS, LIVE_TICKETS, TICKET_MAX_AGE_MS } from '../src/db';
import { dayOf, FULL_RUN_MS, ipKey, minRunMs, PLAYERS_PER_IP_PER_DAY, RUNS_PER_IP_PER_DAY } from '../src/index';
import { call, PLAY_MS, postRun, register, resetDb, startRun, type Player } from './helpers';

beforeEach(resetDb);

const T0 = 1_800_000_000_000;
const runBody = (p: Player, runId: string, carrots: number, level = 3) => ({ runId, playerId: p.id, code: 'ABC', level, carrots });
const post = (p: Player, runId: string, carrots: number, now: number, opts: { level?: number; ip?: string } = {}) =>
  call('POST', '/runs', {
    secret: p.secret,
    now,
    body: runBody(p, runId, carrots, opts.level),
    headers: opts.ip ? { 'CF-Connecting-IP': opts.ip } : {},
  });
const total = async (p: Player) => (await call('GET', `/leaderboard?player=${p.id}`)).json.me.total as number;

describe('POST /runs/start', () => {
  it('hands out a ticket only to the player themself', async () => {
    const p = await register();
    const other = await register();
    const ok = await call('POST', '/runs/start', { secret: p.secret, body: { playerId: p.id } });
    expect(ok.status).toBe(201);
    expect(ok.json.runId).toMatch(/^[0-9a-f-]{36}$/);
    expect((await call('POST', '/runs/start', { secret: other.secret, body: { playerId: p.id } })).status).toBe(401);
    expect((await call('POST', '/runs/start', { body: { playerId: p.id } })).status).toBe(401);
    expect((await call('POST', '/runs/start', { secret: p.secret, body: {} })).json).toEqual({ error: 'bad_player' });
  });

  it(`keeps only a player's newest ${LIVE_TICKETS} tickets`, async () => {
    const p = await register();
    const ids: string[] = [];
    for (let i = 0; i < LIVE_TICKETS + 2; i++) ids.push(await startRun(p, T0 + i));
    const { results } = await env.DB.prepare('SELECT run_id FROM run_tickets WHERE player_id = ?1').bind(p.id).all<{ run_id: string }>();
    expect(new Set(results.map((r) => r.run_id))).toEqual(new Set(ids.slice(-LIVE_TICKETS)));
    // The dropped ones no longer count.
    expect((await post(p, ids[0], 5, T0 + PLAY_MS)).json).toEqual({ error: 'no_ticket' });
  });
});

describe('POST /runs needs a ticket', () => {
  let p: Player;
  beforeEach(async () => {
    p = await register();
  });

  it('turns away a run with no ticket, or with someone else’s', async () => {
    expect((await post(p, crypto.randomUUID(), 5, T0)).json).toEqual({ error: 'no_ticket' });
    const other = await register();
    const theirs = await startRun(other, T0 - PLAY_MS);
    expect((await post(p, theirs, 5, T0)).json).toEqual({ error: 'no_ticket' });
    // Their ticket is still theirs to use.
    expect((await post(other, theirs, 5, T0)).status).toBe(200);
    expect(await total(p)).toBe(0);
  });

  it('uses a ticket up: a second run under it is the same run, counted once', async () => {
    const runId = await startRun(p, T0 - PLAY_MS);
    expect((await post(p, runId, 5, T0)).json).toEqual({ total: 5, rank: 1 });
    expect((await post(p, runId, 50, T0 + 1)).json).toEqual({ total: 5, rank: 1 });
    expect(await env.DB.prepare('SELECT 1 FROM run_tickets WHERE run_id = ?1').bind(runId).first()).toBeNull();
  });

  it('turns away a ticket older than its time limit', async () => {
    const runId = await startRun(p, T0);
    expect((await post(p, runId, 5, T0 + TICKET_MAX_AGE_MS + 1)).json).toEqual({ error: 'no_ticket' });
  });

  it(`wants ${FULL_RUN_MS / 1000} seconds for a top run, and less for smaller ones`, async () => {
    const level = 33;
    const top = maxRunCarrots(level);
    expect(minRunMs(level, top)).toBe(FULL_RUN_MS);
    expect(minRunMs(level, 0)).toBe(0);
    expect(minRunMs(level, Math.round(top / 2))).toBeCloseTo(FULL_RUN_MS / 2, -3);

    const fast = await startRun(p, T0);
    expect((await post(p, fast, top, T0 + FULL_RUN_MS - 1, { level })).json).toEqual({ error: 'too_fast' });
    // Turned away for being too fast, the ticket is still good once enough time has passed.
    expect((await post(p, fast, top, T0 + FULL_RUN_MS, { level })).json).toEqual({ total: top, rank: 1 });

    // A short lost run with a few carrots fits in a few seconds.
    const short = await startRun(p, T0);
    const few = 12;
    expect((await post(p, short, few, T0 + minRunMs(level, few), { level })).status).toBe(200);
    // A run with no carrots needs no time at all.
    const none = await startRun(p, T0);
    expect((await post(p, none, 0, T0, { level })).status).toBe(200);
  });
});

describe('limits per internet address', () => {
  const day = dayOf(T0);
  const withIp = (ip: string) => ({ headers: { 'CF-Connecting-IP': ip }, body: {}, now: T0 });

  it(`lets one address make ${PLAYERS_PER_IP_PER_DAY} players a day`, async () => {
    for (let i = 0; i < PLAYERS_PER_IP_PER_DAY; i++) expect((await call('POST', '/players', withIp('203.0.113.7'))).status).toBe(201);
    const over = await call('POST', '/players', withIp('203.0.113.7'));
    expect(over.status).toBe(429);
    expect(over.json).toEqual({ error: 'too_many_players' });
    // Another address, or the next day, is fine.
    expect((await call('POST', '/players', withIp('198.51.100.1'))).status).toBe(201);
    expect((await call('POST', '/players', { ...withIp('203.0.113.7'), now: T0 + DAY_MS })).status).toBe(201);
  });

  it(`lets one address post ${RUNS_PER_IP_PER_DAY} runs a day, across all its players`, async () => {
    const p = await register(T0);
    // As if this address had already posted its day's runs.
    await env.DB.prepare('INSERT INTO ip_counts (key, day, n) VALUES (?1, ?2, ?3)')
      .bind(await ipKey('runs', day, '203.0.113.7'), day, RUNS_PER_IP_PER_DAY - 1)
      .run();
    expect((await post(p, await startRun(p, T0 - PLAY_MS), 5, T0, { ip: '203.0.113.7' })).status).toBe(200);
    const over = await post(p, await startRun(p, T0 - PLAY_MS), 5, T0, { ip: '203.0.113.7' });
    expect(over.status).toBe(429);
    expect(over.json).toEqual({ error: 'too_many_runs' });
    expect((await post(p, await startRun(p, T0 - PLAY_MS), 5, T0, { ip: '198.51.100.1' })).status).toBe(200);
  });

  it('never stores the address itself', async () => {
    await call('POST', '/players', withIp('203.0.113.7'));
    const { results } = await env.DB.prepare('SELECT key FROM ip_counts').all<{ key: string }>();
    expect(results.length).toBe(1);
    expect(results[0].key).toMatch(/^[0-9a-f]{64}$/);
  });

  it('drops past days’ counts and unused old tickets when a player registers', async () => {
    const p = await register(T0);
    await startRun(p, T0);
    await call('POST', '/players', withIp('203.0.113.7'));
    await call('POST', '/players', { ...withIp('203.0.113.8'), now: T0 + TICKET_MAX_AGE_MS + DAY_MS });
    const counts = await env.DB.prepare('SELECT day FROM ip_counts').all<{ day: number }>();
    expect(counts.results.map((r) => r.day)).toEqual([dayOf(T0 + TICKET_MAX_AGE_MS + DAY_MS)]);
    expect(await env.DB.prepare('SELECT 1 FROM run_tickets').first()).toBeNull();
  });

  it('turns away a burst of writes from one address', async () => {
    let status = 0;
    for (let i = 0; i < 200 && status !== 429; i++) status = (await call('POST', '/nowhere', withIp('203.0.113.9'))).status;
    expect(status).toBe(429);
    // Reads still work, and so do other addresses.
    expect((await call('GET', '/health', { headers: { 'CF-Connecting-IP': '203.0.113.9' } })).status).toBe(200);
    expect((await call('POST', '/nowhere', withIp('198.51.100.2'))).status).toBe(404);
  });
});

describe('removing a player', () => {
  it('takes their carrots out of everyone else’s rank', async () => {
    const a = await register();
    const b = await register();
    await postRun(a, 30);
    await postRun(b, 20);
    expect((await call('GET', `/leaderboard?player=${b.id}`)).json.me.rank).toBe(2);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM runs WHERE player_id = ?1').bind(a.id),
      env.DB.prepare('DELETE FROM run_tickets WHERE player_id = ?1').bind(a.id),
      env.DB.prepare('DELETE FROM players WHERE id = ?1').bind(a.id),
    ]);
    expect((await call('GET', `/leaderboard?player=${b.id}`)).json.me.rank).toBe(1);
  });
});
