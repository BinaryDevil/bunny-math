// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { backupFromUrl, backupLink, decodeBackup, encodeBackup, mergeBackup } from './backup';
import { clean, STICKERS } from './storage';

const full = clean({
  mode: 'all', levelFor: { plus: 21, all: 13 }, explain: 'column', lang: 'zh-TW', length: 20, sound: false, adventure: true,
  stickers: ['🦄', '🍓', '🍩'], best: { 21: 3, 32: 2, 14: 1 },
  adv: { runsPlayed: 41, wins: 12, bestMeadow: 3, jar: 3100, totalEarned: 4200, bestByCode: { '🍓🦄🌙🐱🌸': 60 }, seen: ['adventure', 'treats', 'tough'] },
});

describe('backup link', () => {
  it('brings back everything but the per-code bests (stickers in the book\'s order)', () => {
    const stickers = STICKERS.filter((s) => full.stickers.includes(s));
    expect(decodeBackup(encodeBackup(full))).toEqual({ ...full, stickers, adv: { ...full.adv, bestByCode: {} } });
    const fresh = clean({});
    expect(decodeBackup(encodeBackup(fresh))).toEqual(fresh);
  });

  it('stays short, even with every sticker', () => {
    const all = clean({ ...full, stickers: [...STICKERS] });
    expect(backupLink(all, 'https://bunnyland.app/').length).toBeLessThan(110);
    expect(decodeBackup(encodeBackup(all))!.stickers).toEqual([...STICKERS]);
  });

  it('keeps the progress after #, which browsers never send to a server', () => {
    const link = backupLink(full, 'https://bunnyland.app/?code=x#y');
    expect(link.startsWith('https://bunnyland.app/#restore=')).toBe(true);
    expect(backupFromUrl(new URL(link).hash)).toEqual(decodeBackup(encodeBackup(full)));
    expect(backupFromUrl('#other')).toBeNull();
  });

  it('turns away a link cut short, changed or from elsewhere', () => {
    const text = encodeBackup(full);
    expect(decodeBackup(text.slice(0, -4))).toBeNull();
    expect(decodeBackup(text.replace('.3.', '.4.'))).toBeNull();
    expect(decodeBackup('')).toBeNull();
    expect(decodeBackup('hello')).toBeNull();
  });

  it('adds to what the device has: nothing is lost', () => {
    const device = clean({ mode: 'plus', lang: 'fr', stickers: ['🐱', '🦄'], best: { 21: 1, 33: 2 }, adv: { runsPlayed: 50, wins: 3, bestMeadow: 1, jar: 10, totalEarned: 500, seen: ['paths'] } });
    const backup = decodeBackup(encodeBackup(full))!;
    const m = mergeBackup(device, backup);
    // The device was set up already: its own settings stay.
    expect(m.mode).toBe('plus');
    expect(m.lang).toBe('fr');
    expect(m.stickers).toEqual(['🐱', '🦄', '🍓', '🍩']);
    expect(m.best).toEqual({ 21: 3, 32: 2, 33: 2, 14: 1 });
    expect(m.adv).toMatchObject({ runsPlayed: 50, wins: 12, bestMeadow: 3, jar: 3100, totalEarned: 4200 });
    expect(new Set(m.adv.seen)).toEqual(new Set(['paths', 'adventure', 'treats', 'tough']));
  });

  it('a device not set up yet takes the backup\'s settings too', () => {
    const m = mergeBackup(clean({}), decodeBackup(encodeBackup(full))!);
    expect(m).toMatchObject({ mode: 'all', levelFor: { plus: 21, all: 13 }, lang: 'zh-TW', length: 20, sound: false, adventure: true, explain: 'column' });
  });
});
