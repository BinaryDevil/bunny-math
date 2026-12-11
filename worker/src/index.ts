/**
 * Bunny Math leaderboard server: a Cloudflare Worker over a D1 database.
 * This file is the HTTP side (routing, auth, validation, CORS); db.ts holds the SQL.
 */
import { isValidName, NAME_ADJECTIVES, NAME_NOUNS, nameText, randomName, type PlayerName } from '../../src/lib/names';
import { LEVEL_TIER, maxRunCarrots } from '../../src/lib/carrots';
import type { LevelId } from '../../src/lib/types';
import * as db from './db';

export interface Env {
  DB: D1Database;
  /** Sites allowed to call from a browser, comma-separated. Set in wrangler.toml; unset allows none. */
  ALLOWED_ORIGINS?: string;
  /** Cloudflare's rate limiter for bursts of writes from one address (see wrangler.toml). Optional: without it, only the daily counts apply. */
  WRITE_LIMIT?: RateLimit;
}

const NAME_TRIES = 10;
const MAX_CODE_LENGTH = 32;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LEVELS = new Set(Object.keys(LEVEL_TIER).map(Number));

/** New players one internet address can make in a day. A school or a big household shares one address, so this is generous. */
export const PLAYERS_PER_IP_PER_DAY = 50;
/** Runs one internet address can post in a day: 10 players' full daily allowance. */
export const RUNS_PER_IP_PER_DAY = 10 * db.RUNS_PER_DAY;

/** Rounds finished and sheets printed that one internet address can add to the usage counts in a day. Past it, the rest are dropped quietly. */
export const EVENTS_PER_IP_PER_DAY = 500;

/**
 * The kinds of use the app counts (POST /events). `quiz` and `adventure`: a round finished in the
 * game; `print`: the game's worksheet maker printed; `print-page`: a worksheet page on the site printed.
 */
export const USAGE_KINDS = new Set(['quiz', 'adventure', 'print', 'print-page']);

/**
 * The shortest time, from its ticket to posting it, that a run claiming the most carrots its
 * level allows must have taken. A top run needs at least 30 right answers (15 meadow questions
 * and up to 5 hits on Rascal in each of 3 showdowns), and 2 seconds an answer is faster than
 * any child plays. Runs with fewer carrots need proportionally less, so a short lost run still counts.
 */
export const FULL_RUN_MS = 60_000;

/** How long a run claiming `carrots` at `level` must have taken at least. */
export const minRunMs = (level: LevelId, carrots: number) => Math.ceil((FULL_RUN_MS * carrots) / maxRunCarrots(level));

type Options = { now?: number };

export default {
  fetch: (request: Request, env: Env) => handle(request, env),
} satisfies ExportedHandler<Env>;

/** Handles one request. `now` can be set by tests to control the clock. */
export async function handle(request: Request, env: Env, opts: Options = {}): Promise<Response> {
  const response = await route(request, env, opts.now ?? Date.now()).catch((err) => {
    console.error(err);
    return json(500, { error: 'server_error' });
  });
  return withCors(request, env, response);
}

// ---- Routing ----

async function route(request: Request, env: Env, now: number): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method;

  if (method === 'OPTIONS') return new Response(null, { status: 204 });
  if (method !== 'GET' && method !== 'HEAD' && !(await withinBurst(request, env))) {
    return json(429, { error: 'slow_down' }, { 'Retry-After': '60' });
  }

  if (path === '/health') return only(method, ['GET'], () => json(200, { ok: true }));
  if (path === '/players') return only(method, ['POST'], () => register(request, env, now));
  if (path === '/runs') return only(method, ['POST'], () => postRun(request, env, now));
  if (path === '/runs/start') return only(method, ['POST'], () => startRun(request, env, now));
  if (path === '/events') return only(method, ['POST'], () => countUse(request, env, now));
  if (path === '/leaderboard') return only(method, ['GET'], () => getLeaderboard(url, env));

  const rename = path.match(/^\/players\/([^/]+)\/name$/);
  if (rename) return only(method, ['PUT'], () => setName(request, env, decodeURIComponent(rename[1])));

  return json(404, { error: 'not_found' });
}

function only(method: string, allowed: string[], handler: () => Promise<Response> | Response) {
  if (allowed.includes(method) || (method === 'HEAD' && allowed.includes('GET'))) return handler();
  return json(405, { error: 'method_not_allowed' }, { Allow: [...allowed, 'OPTIONS'].join(', ') });
}

// ---- Handlers ----

/** POST /players: a new player with a random free name. */
async function register(request: Request, env: Env, now: number): Promise<Response> {
  const body = await readJson(request);
  if (body === BAD_JSON) return json(400, { error: 'bad_json' });
  const day = dayOf(now);
  if (!(await withinDaily(request, env, 'players', day, PLAYERS_PER_IP_PER_DAY))) return json(429, { error: 'too_many_players' });
  await db.tidy(env.DB, now, day);

  const id = crypto.randomUUID();
  const secret = randomSecret();
  const secretHash = await sha256(secret);
  const made = (name: PlayerName) => json(201, { id, secret, name, display: nameText(name) });
  // Random names first: cheap, and almost always free while the board has room.
  for (let i = 0; i < NAME_TRIES; i++) {
    const name = randomName(randomFraction);
    if (await db.insertPlayer(env.DB, { id, secretHash, name, now })) return made(name);
  }
  // A crowded board: go through the adjectives (from a random one) for a noun nobody has with it,
  // so a new player gets a name as long as any pair is still free.
  const start = Math.floor(randomFraction() * NAME_ADJECTIVES.length);
  const emoji = randomName(randomFraction).emoji;
  for (let i = 0; i < NAME_ADJECTIVES.length; i++) {
    const adj = NAME_ADJECTIVES[(start + i) % NAME_ADJECTIVES.length];
    const taken = await db.takenNouns(env.DB, adj);
    const free = NAME_NOUNS.filter((n) => !taken.has(n));
    // Another player may grab the same pair at the same moment: then try this adjective's next free noun.
    const from = Math.floor(randomFraction() * free.length);
    for (let j = 0; j < Math.min(free.length, 3); j++) {
      const noun = free[(from + j) % free.length];
      const name = { emoji, adj, noun };
      if (await db.insertPlayer(env.DB, { id, secretHash, name, now })) return made(name);
    }
  }
  return json(503, { error: 'no_free_name' });
}

/** PUT /players/:id/name: pick a different name. */
async function setName(request: Request, env: Env, id: string): Promise<Response> {
  const body = await readJson(request);
  if (body === BAD_JSON) return json(400, { error: 'bad_json' });
  if (!(await authorized(request, env, id))) return json(401, { error: 'unauthorized' });

  const name = pickName(body);
  if (!name) return json(400, { error: 'invalid_name' });
  if (!(await db.renamePlayer(env.DB, id, name))) return json(409, { error: 'name_taken' });
  return json(200, { name, display: nameText(name) });
}

/** POST /runs/start: a ticket (the run id to post it under) for the player's next run. */
async function startRun(request: Request, env: Env, now: number): Promise<Response> {
  const body = await readJson(request);
  if (body === BAD_JSON) return json(400, { error: 'bad_json' });
  const playerId = isObject(body) ? body.playerId : undefined;
  if (typeof playerId !== 'string' || playerId.length === 0 || playerId.length > 64) return json(400, { error: 'bad_player' });
  if (!(await authorized(request, env, playerId))) return json(401, { error: 'unauthorized' });
  const runId = crypto.randomUUID();
  await db.insertTicket(env.DB, { runId, playerId, now });
  return json(201, { runId });
}

/** POST /runs: add a finished run's carrots to the player's total. */
async function postRun(request: Request, env: Env, now: number): Promise<Response> {
  const body = await readJson(request);
  if (body === BAD_JSON) return json(400, { error: 'bad_json' });
  const run = parseRun(body);
  if (!run) return json(400, { error: 'bad_run' });
  if (!(await authorized(request, env, run.playerId))) return json(401, { error: 'unauthorized' });

  // A repeat of a run we already have: count it once, answer as before.
  const owner = await db.runOwner(env.DB, run.runId);
  if (owner !== null && owner !== run.playerId) return json(409, { error: 'run_id_taken' });
  if (owner === null) {
    // A new run needs this player's ticket, old enough for the carrots it claims.
    const t = await db.ticket(env.DB, run.runId);
    if (!t || t.playerId !== run.playerId || now - t.createdAt > db.TICKET_MAX_AGE_MS) return json(400, { error: 'no_ticket' });
    if (now - t.createdAt < minRunMs(run.level, run.carrots)) return json(400, { error: 'too_fast' });
    if (!(await withinDaily(request, env, 'runs', dayOf(now), RUNS_PER_IP_PER_DAY))) return json(429, { error: 'too_many_runs' });
  }
  if (owner === null && !(await db.insertRun(env.DB, { ...run, now }))) {
    // Not stored: either the same run just arrived twice at once, or the player is over the limit.
    const raced = await db.runOwner(env.DB, run.runId);
    if (raced === null) return json(429, { error: 'too_many_runs' });
    if (raced !== run.playerId) return json(409, { error: 'run_id_taken' });
  }

  const mine = await db.standing(env.DB, run.playerId);
  if (!mine) return json(401, { error: 'unauthorized' });
  return json(200, { total: mine.total, rank: mine.rank });
}

/**
 * POST /events: one more round finished or sheet printed, for the daily usage counts. The body
 * names only the kind, the language and the level or page: nothing about the player or device.
 * Browsers send it with sendBeacon as text/plain, so it needs no CORS preflight and reads no answer.
 */
async function countUse(request: Request, env: Env, now: number): Promise<Response> {
  const body = await readJson(request);
  if (body === BAD_JSON) return json(400, { error: 'bad_json' });
  const use = parseUse(body);
  if (!use) return json(400, { error: 'bad_event' });
  const day = dayOf(now);
  if (await withinDaily(request, env, 'events', day, EVENTS_PER_IP_PER_DAY)) await db.bumpUsage(env.DB, { day, ...use });
  return new Response(null, { status: 204 });
}

/** GET /leaderboard?player=<id>: the top 10, plus where this player stands. */
async function getLeaderboard(url: URL, env: Env): Promise<Response> {
  const player = url.searchParams.get('player');
  const board = await db.leaderboard(env.DB, player && UUID.test(player) ? player.toLowerCase() : null);
  return json(200, board);
}

// ---- Validation ----

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function pickName(body: unknown): PlayerName | null {
  if (!isObject(body)) return null;
  const name = { emoji: body.emoji, adj: body.adj, noun: body.noun };
  // isValidName checks each word is exactly one from the lists (so also that each is a string).
  return isValidName(name as Partial<PlayerName>) ? (name as PlayerName) : null;
}

type Run = { runId: string; playerId: string; code: string; level: LevelId; carrots: number };

function parseRun(body: unknown): Run | null {
  if (!isObject(body)) return null;
  const { runId, playerId, code, level, carrots } = body;
  if (typeof runId !== 'string' || !UUID.test(runId)) return null;
  if (typeof playerId !== 'string' || playerId.length === 0 || playerId.length > 64) return null;
  if (typeof code !== 'string' || code.length === 0 || code.length > MAX_CODE_LENGTH) return null;
  if (typeof level !== 'number' || !LEVELS.has(level)) return null;
  if (!Number.isInteger(carrots) || (carrots as number) < 0 || (carrots as number) > maxRunCarrots(level as LevelId)) return null;
  return { runId: runId.toLowerCase(), playerId, code, level: level as LevelId, carrots: carrots as number };
}

const LANG = /^[a-z]{2}(-[A-Z]{2})?$/;
const DETAIL = /^[a-z0-9-]{1,40}$/;

function parseUse(body: unknown): { kind: string; lang: string; detail: string } | null {
  if (!isObject(body)) return null;
  const { kind, lang, detail } = body;
  if (typeof kind !== 'string' || !USAGE_KINDS.has(kind)) return null;
  if (typeof lang !== 'string' || !LANG.test(lang)) return null;
  if (typeof detail !== 'string' || !DETAIL.test(detail)) return null;
  return { kind, lang, detail };
}

// ---- Limits per internet address ----

export const dayOf = (now: number) => Math.floor(now / db.DAY_MS);

/**
 * The caller's address, as Cloudflare saw it. Cloudflare always sets this header on real
 * requests and a caller can't change it; it is only missing in tests and local runs, which skip the limits.
 */
const ipOf = (request: Request) => request.headers.get('CF-Connecting-IP');

/** False if this address has sent too many writes in the last minute (Cloudflare's rate limiter). */
async function withinBurst(request: Request, env: Env): Promise<boolean> {
  const ip = ipOf(request);
  if (!ip || !env.WRITE_LIMIT) return true;
  return (await env.WRITE_LIMIT.limit({ key: ip })).success;
}

/** Counts one more of `kind` today for this address, and says whether that is still within `limit`. */
async function withinDaily(request: Request, env: Env, kind: string, day: number, limit: number): Promise<boolean> {
  const ip = ipOf(request);
  if (!ip) return true;
  return db.bumpCount(env.DB, await ipKey(kind, day, ip), day, limit);
}

/** The ip_counts key for one kind of count, one day and one address. Exported for tests. */
export const ipKey = (kind: string, day: number, ip: string) => sha256(`${kind}|${day}|${ip}`);

// ---- Auth ----

/** True if the request's `Authorization: Bearer <secret>` belongs to player `id`. */
async function authorized(request: Request, env: Env, id: string): Promise<boolean> {
  const match = (request.headers.get('Authorization') ?? '').match(/^Bearer\s+(\S+)$/i);
  if (!match) return false;
  return db.checkSecret(env.DB, id, await sha256(match[1]));
}

function randomSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Like Math.random, but from the crypto source. */
function randomFraction(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
}

// ---- HTTP helpers ----

const BAD_JSON = Symbol('bad_json');

/** The request body as JSON. An empty body reads as `{}`. */
async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.trim() === '') return {};
  try {
    return JSON.parse(text);
  } catch {
    return BAD_JSON;
  }
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });
}

function withCors(request: Request, env: Env, response: Response): Response {
  const headers = new Headers(response.headers);
  headers.append('Vary', 'Origin');
  const origin = request.headers.get('Origin');
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);
  if (origin && allowed.includes(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    if (request.method === 'OPTIONS') {
      headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
      headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      headers.set('Access-Control-Max-Age', '86400');
    }
  }
  return new Response(response.body, { status: response.status, headers });
}
