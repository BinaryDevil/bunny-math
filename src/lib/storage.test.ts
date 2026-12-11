// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { clean, load, MAX_CODES, recordRun } from './storage';

const KEY = 'bunny-math:v1';
const DEFAULT_LEVELS = { plus: 31, all: 11 };

beforeEach(() => localStorage.clear());

describe('loading a save', () => {
  it('starts fresh with nothing saved, or with something that is not JSON', () => {
    expect(load().levelFor).toEqual(DEFAULT_LEVELS);
    localStorage.setItem(KEY, '{oops');
    expect(load().levelFor).toEqual(DEFAULT_LEVELS);
  });

  it('keeps a good save as it is', () => {
    const good = { mode: 'all', levelFor: { plus: 32, all: 13 }, explain: 'column', lang: 'fr', length: 20, sound: false, stickers: ['🦄', '🍓'], best: { 32: 3, 13: 1 }, adventure: true,
      adv: { runsPlayed: 4, wins: 2, bestMeadow: 3, jar: 90, totalEarned: 120, bestByCode: { '🍓🦄🌙🐱🌸': 60 }, seen: ['treats'] } };
    localStorage.setItem(KEY, JSON.stringify(good));
    expect(load()).toEqual(good);
  });

  it('keeps the youngest level (21) in "+ −", with its stars, and only there', () => {
    expect(clean({ mode: 'plus', levelFor: { plus: 21, all: 12 }, best: { 21: 3 } })).toMatchObject({ mode: 'plus', levelFor: { plus: 21, all: 12 }, best: { 21: 3 } });
    expect(clean({ levelFor: { plus: 21, all: 21 } }).levelFor).toEqual({ plus: 21, all: 11 });
    // Still only two modes.
    expect(clean({ mode: 'easy' }).mode).toBeUndefined();
  });

  it('moves the single level from saves made before modes existed', () => {
    expect(clean({ level: 3 }).levelFor).toEqual({ plus: 32, all: 11 });
  });

  it('moves an older "+ −" level, and its best stars, to the level it is now part of', () => {
    const moved = (plus: number) => clean({ levelFor: { plus, all: 13 } }).levelFor.plus;
    expect([22, 1, 2, 3, 4, 5, 6].map(moved)).toEqual([31, 31, 32, 32, 32, 33, 33]);
    expect(clean({ best: { 22: 1, 1: 3, 2: 3, 3: 1, 4: 2, 6: 1, 21: 2, 13: 3 } }).best).toEqual({ 21: 2, 31: 3, 32: 3, 33: 1, 13: 3 });
    // Loading twice changes nothing more.
    const once = clean({ mode: 'plus', levelFor: { plus: 4, all: 11 }, best: { 3: 2, 32: 1 } });
    expect(clean(JSON.parse(JSON.stringify(once)))).toEqual(once);
    expect(once.best).toEqual({ 32: 2 });
  });

  it.each([
    ['levels that do not exist', { levelFor: { plus: 7, all: 2 } }],
    ['a level from the other mode', { levelFor: { plus: 12, all: 5 } }],
    ['levelFor set to null', { levelFor: null }],
    ['an old level that is not a level', { level: 'three' }],
  ])('falls back to the first levels for %s', (_, data) => {
    expect(clean(data).levelFor).toEqual(DEFAULT_LEVELS);
  });

  it('never crashes or keeps junk from a damaged save', () => {
    for (const data of [null, 42, 'hi', [], { stickers: 'abc', best: [3], length: '15', sound: 'yes', mode: 'times', explain: 1, lang: 'xx' }]) {
      const s = clean(data);
      expect(s).toMatchObject({ levelFor: DEFAULT_LEVELS, explain: 'blocks', length: 15, sound: true, stickers: [], best: {} });
      expect(s.mode).toBeUndefined();
      expect(s.lang).toBeUndefined();
    }
  });

  it('keeps only real stickers, each once, and only sensible star counts', () => {
    const s = clean({ stickers: ['🦄', 'nope', '🦄', 5, '🍓'], best: { 31: 2, 32: 9, 33: -1, 21: 'x', 99: 3 } });
    expect(s.stickers).toEqual(['🦄', '🍓']);
    expect(s.best).toEqual({ 31: 2 });
  });

  it('does not share default objects between fresh saves', () => {
    const a = load();
    a.stickers.push('🦄');
    a.levelFor.plus = 5;
    expect(load().stickers).toEqual([]);
    expect(load().levelFor.plus).toBe(31);
  });
});

describe('adventure stats', () => {
  it('start at zero, and old saves get them too', () => {
    const s = clean({ mode: 'plus' });
    expect(s.adventure).toBe(false);
    expect(s.adv).toEqual({ runsPlayed: 0, wins: 0, bestMeadow: 0, jar: 0, totalEarned: 0, bestByCode: {}, seen: [] });
  });

  it('drop junk and impossible numbers', () => {
    const s = clean({ adventure: 'yes', adv: { runsPlayed: -2, wins: 9, bestMeadow: 7, jar: 500, totalEarned: 100, bestByCode: { a: 'x', b: 3 }, seen: [1, 'paths', 'paths'] } });
    expect(s.adventure).toBe(false);
    expect(s.adv).toEqual({ runsPlayed: 0, wins: 0, bestMeadow: 3, jar: 100, totalEarned: 100, bestByCode: { b: 3 }, seen: ['paths'] });
  });

  it('adds up runs, keeps the best per code, and remembers only the latest codes', () => {
    let adv = clean({}).adv;
    adv = recordRun(adv, { code: 'A', carrots: 40, won: false, meadowsCleared: 1 });
    adv = recordRun(adv, { code: 'A', carrots: 30, won: true, meadowsCleared: 3 });
    expect(adv).toMatchObject({ runsPlayed: 2, wins: 1, bestMeadow: 3, jar: 70, totalEarned: 70, bestByCode: { A: 40 } });
    for (let i = 0; i < MAX_CODES + 5; i++) adv = recordRun(adv, { code: `c${i}`, carrots: 1, won: false, meadowsCleared: 0 });
    expect(Object.keys(adv.bestByCode)).toHaveLength(MAX_CODES);
    expect(adv.bestByCode.A).toBeUndefined();
  });
});
