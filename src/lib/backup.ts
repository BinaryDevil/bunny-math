/**
 * A backup link for a child's progress: stickers, best stars, carrots and settings, packed into a
 * link that a parent keeps and opens on another device, or on this one after the browser cleared it
 * (Safari can, after 7 days without a visit). Nothing goes to a server: the progress rides in the
 * part of the link after #, which browsers never send. Opening the link adds it to what the device
 * already has, so nothing is lost either way.
 *
 * The leaderboard name stays with its device: the link carries no leaderboard id or secret.
 *
 * Format, after "#restore=": dot-separated fields, numbers in base 36, then a check value, e.g.
 *   1.1.v.b.0.zh-TW.f.1.1.9zldr.i4.c.5.3.9g.dk.3.k7
 */
import { isLang } from '../i18n';
import { clean, STICKERS, type Saved } from './storage';
import type { LevelId } from './types';

const VERSION = '1';
/** The levels Home lists: the only ones with best stars of their own. Order never changes. */
const BEST_LEVELS: LevelId[] = [21, 31, 32, 33, 11, 12, 13, 14];
/** Adventure features the child has met. Order never changes; new ones go on the end. */
const SEEN = ['adventure', 'treats', 'paths', 'tough'];
const MODES = ['', 'plus', 'all'] as const;

const n36 = (n: number) => Math.max(0, Math.floor(n)).toString(36);
const from36 = (s: string) => (/^[0-9a-z]{1,11}$/.test(s) ? parseInt(s, 36) : NaN);

/** A small check, so a link cut short or mistyped is turned away instead of half-read. */
function check(s: string): string {
  let h = 7;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 1296;
  return h.toString(36).padStart(2, '0');
}

export function encodeBackup(s: Saved): string {
  const bits = (list: readonly string[], have: string[]) => list.reduce((n, x, i) => (have.includes(x) ? n + 2 ** i : n), 0);
  const best = BEST_LEVELS.reduce((n, l) => n * 4 + Math.min(3, s.best[l] ?? 0), 0);
  const fields = [
    VERSION,
    String(MODES.indexOf(s.mode ?? '')),
    n36(s.levelFor.plus),
    n36(s.levelFor.all),
    s.explain === 'column' ? '1' : '0',
    s.lang ?? '',
    n36(s.length),
    s.sound ? '1' : '0',
    s.adventure ? '1' : '0',
    n36(bits(STICKERS, s.stickers)),
    n36(best),
    n36(s.adv.runsPlayed),
    n36(s.adv.wins),
    n36(s.adv.bestMeadow),
    n36(s.adv.jar),
    n36(s.adv.totalEarned),
    n36(bits(SEEN, s.adv.seen)),
  ].join('.');
  return `${fields}.${check(fields)}`;
}

/** The progress in a backup, as a full save, or null if it isn't a whole, valid backup. */
export function decodeBackup(text: string): Saved | null {
  const parts = text.trim().split('.');
  const sum = parts.pop();
  if (parts.length !== 17 || parts[0] !== VERSION || sum !== check(parts.join('.'))) return null;
  const [, mode, plus, all, explain, lang, length, sound, adventure, stickers, best, runs, wins, meadow, jar, total, seen] = parts;
  const nums = [plus, all, length, stickers, best, runs, wins, meadow, jar, total, seen].map(from36);
  if (nums.some((n) => !Number.isSafeInteger(n))) return null;
  const [plusL, allL, len, stickerBits, bestN, runsN, winsN, meadowN, jarN, totalN, seenBits] = nums;
  const has = (bitsN: number, i: number) => Math.floor(bitsN / 2 ** i) % 2 === 1;
  const bestOut: Record<number, number> = {};
  let b = bestN;
  for (let i = BEST_LEVELS.length - 1; i >= 0; i--) {
    if (b % 4) bestOut[BEST_LEVELS[i]] = b % 4;
    b = Math.floor(b / 4);
  }
  // clean() checks every field again, just as it does for a save read from the device.
  return clean({
    mode: MODES[Number(mode)] || undefined,
    levelFor: { plus: plusL, all: allL },
    explain: explain === '1' ? 'column' : 'blocks',
    lang: isLang(lang) ? lang : undefined,
    length: len,
    sound: sound === '1',
    adventure: adventure === '1',
    stickers: STICKERS.filter((_, i) => has(stickerBits, i)),
    best: bestOut,
    adv: { runsPlayed: runsN, wins: winsN, bestMeadow: meadowN, jar: jarN, totalEarned: totalN, bestByCode: {}, seen: SEEN.filter((_, i) => has(seenBits, i)) },
  });
}

/**
 * The device's progress with a backup's added: every sticker from either, the best stars and the
 * most carrots of the two. A device that hasn't been set up yet takes the backup's settings too;
 * one that has keeps its own.
 */
export function mergeBackup(device: Saved, backup: Saved): Saved {
  const base = device.mode ? device : { ...backup, best: device.best, stickers: device.stickers, adv: device.adv };
  const best = { ...base.best };
  for (const [k, v] of Object.entries(backup.best)) {
    const l = Number(k) as LevelId;
    best[l] = Math.max(best[l] ?? 0, v ?? 0);
  }
  const a = device.adv;
  const z = backup.adv;
  return clean({
    ...base,
    stickers: [...device.stickers, ...backup.stickers.filter((s) => !device.stickers.includes(s))],
    best,
    adv: {
      ...a,
      runsPlayed: Math.max(a.runsPlayed, z.runsPlayed),
      wins: Math.max(a.wins, z.wins),
      bestMeadow: Math.max(a.bestMeadow, z.bestMeadow),
      jar: Math.max(a.jar, z.jar),
      totalEarned: Math.max(a.totalEarned, z.totalEarned),
      seen: [...new Set([...a.seen, ...z.seen])],
    },
  });
}

const PREFIX = '#restore=';

/** The link to keep: this app's address with the backup after #. */
export function backupLink(s: Saved, base = location.href): string {
  const url = new URL(base);
  url.search = '';
  url.hash = '';
  return `${url}${PREFIX}${encodeBackup(s)}`;
}

/** The backup in the page's address, if there is a valid one. */
export function backupFromUrl(hash = location.hash): Saved | null {
  return hash.startsWith(PREFIX) ? decodeBackup(decodeURIComponent(hash.slice(PREFIX.length))) : null;
}
