import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { DAY_MS } from '../src/db';
import { dayOf, EVENTS_PER_IP_PER_DAY, ipKey } from '../src/index';
import { call, ORIGIN, resetDb } from './helpers';

beforeEach(resetDb);

const T0 = 1_800_000_000_000;
const counts = async () =>
  (await env.DB.prepare('SELECT day, kind, lang, detail, n FROM usage_counts ORDER BY kind, lang, detail').all()).results;

describe('POST /events', () => {
  it('counts each kind per day, language and detail', async () => {
    const send = (body: unknown, now = T0) => call('POST', '/events', { body, now });
    expect((await send({ kind: 'quiz', lang: 'en', detail: '3' })).status).toBe(204);
    await send({ kind: 'quiz', lang: 'en', detail: '3' });
    await send({ kind: 'print-page', lang: 'zh-TW', detail: '7-times-table' });
    await send({ kind: 'quiz', lang: 'en', detail: '3' }, T0 + DAY_MS);
    expect(await counts()).toEqual([
      { day: dayOf(T0) + 1, kind: 'quiz', lang: 'en', detail: '3', n: 1 },
      { day: dayOf(T0), kind: 'print-page', lang: 'zh-TW', detail: '7-times-table', n: 1 },
      { day: dayOf(T0), kind: 'quiz', lang: 'en', detail: '3', n: 2 },
    ].sort((a, b) => a.kind.localeCompare(b.kind) || a.day - b.day));
  });

  it('takes the text/plain body that sendBeacon sends', async () => {
    const res = await call('POST', '/events', {
      rawBody: JSON.stringify({ kind: 'adventure', lang: 'ko', detail: '2' }),
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      origin: ORIGIN,
    });
    expect(res.status).toBe(204);
    expect(await counts()).toHaveLength(1);
  });

  it('turns away anything else, and stores nothing about the sender', async () => {
    for (const body of [
      {},
      { kind: 'visit', lang: 'en', detail: '3' },
      { kind: 'quiz', lang: 'english', detail: '3' },
      { kind: 'quiz', lang: 'en', detail: '<b>' },
      { kind: 'quiz', lang: 'en', detail: 'x'.repeat(41) },
      { kind: 'quiz', lang: 'en' },
    ]) {
      expect((await call('POST', '/events', { body })).json).toEqual({ error: 'bad_event' });
    }
    expect((await call('POST', '/events', { rawBody: '{' })).status).toBe(400);
    expect((await call('GET', '/events')).status).toBe(405);
    expect(await counts()).toEqual([]);
  });

  it(`drops one address's events past ${EVENTS_PER_IP_PER_DAY} a day, quietly`, async () => {
    const ip = '203.0.113.9';
    const day = dayOf(T0);
    const send = (now: number) =>
      call('POST', '/events', { body: { kind: 'print', lang: 'en', detail: '1' }, now, headers: { 'CF-Connecting-IP': ip } });
    // As if this address had already sent all but one of its day's events.
    await env.DB.prepare('INSERT INTO ip_counts (key, day, n) VALUES (?1, ?2, ?3)')
      .bind(await ipKey('events', day, ip), day, EVENTS_PER_IP_PER_DAY - 1)
      .run();
    expect((await send(T0)).status).toBe(204);
    expect((await send(T0)).status).toBe(204);
    expect(await counts()).toEqual([{ day, kind: 'print', lang: 'en', detail: '1', n: 1 }]);
    // The next day starts again.
    await send(T0 + DAY_MS);
    expect(await counts()).toHaveLength(2);
  });
});
