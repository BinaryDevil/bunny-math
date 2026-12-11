import { isLang, type Lang } from '../i18n';
import { LEVELS, shownLevel } from './generator';
import type { LevelId, Mode } from './types';

/** How many questions a quiz can have. */
export const LENGTHS = [10, 15, 20];

/** How "Show me how" explains a sum: base-ten blocks, or the column method (竖式). */
export type ExplainStyle = 'blocks' | 'column';

/** Everything the app remembers on this device. No accounts, nothing leaves the browser. */
export type Saved = {
  /** Unset until the child picks a mode for the first time. */
  mode?: Mode;
  /** The level picked in each mode. */
  levelFor: Record<Mode, LevelId>;
  explain: ExplainStyle;
  /** The language the child picked. Unset means: follow the browser's language. */
  lang?: Lang;
  length: number;
  sound: boolean;
  stickers: string[];
  /** Best star count per level. */
  best: Partial<Record<LevelId, number>>;
  /** Adventure mode is switched on (the night look, Rascal, carrots). */
  adventure: boolean;
  adv: AdvStats;
};

/** What Adventure remembers. Carrots are only ever added: `jar` may be spendable one day, `totalEarned` never goes down. */
export type AdvStats = {
  runsPlayed: number;
  wins: number;
  /** The furthest meadow reached, 0–3 (3 means a run was won). */
  bestMeadow: number;
  jar: number;
  totalEarned: number;
  /** The most carrots earned on each share code, newest last. */
  bestByCode: Record<string, number>;
  /** Features the child has already met, so "New!" shows only once. */
  seen: string[];
};

export const MAX_CODES = 50;
const freshAdv = (): AdvStats => ({ runsPlayed: 0, wins: 0, bestMeadow: 0, jar: 0, totalEarned: 0, bestByCode: {}, seen: [] });
const count = (v: unknown, max = Number.MAX_SAFE_INTEGER) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(max, Math.floor(v)) : 0);

function cleanAdv(data: unknown): AdvStats {
  const out = freshAdv();
  if (!isObj(data)) return out;
  out.runsPlayed = count(data.runsPlayed);
  out.wins = Math.min(out.runsPlayed, count(data.wins));
  out.bestMeadow = count(data.bestMeadow, 3);
  out.totalEarned = count(data.totalEarned);
  out.jar = Math.min(out.totalEarned, count(data.jar));
  if (isObj(data.bestByCode)) {
    const entries = Object.entries(data.bestByCode).filter(([k, v]) => k.length <= 32 && typeof v === 'number' && v >= 0);
    out.bestByCode = Object.fromEntries(entries.slice(-MAX_CODES).map(([k, v]) => [k, Math.floor(v as number)]));
  }
  if (Array.isArray(data.seen)) out.seen = [...new Set(data.seen.filter((x): x is string => typeof x === 'string' && x.length <= 32))].slice(0, 32);
  return out;
}

/** Adds a finished run to the stats. */
export function recordRun(adv: AdvStats, run: { code: string; carrots: number; won: boolean; meadowsCleared: number }): AdvStats {
  const bestByCode = { ...adv.bestByCode };
  const best = Math.max(bestByCode[run.code] ?? 0, run.carrots);
  delete bestByCode[run.code];
  bestByCode[run.code] = best;
  const keys = Object.keys(bestByCode);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_CODES))) delete bestByCode[k];
  return {
    ...adv,
    runsPlayed: adv.runsPlayed + 1,
    wins: adv.wins + (run.won ? 1 : 0),
    bestMeadow: Math.max(adv.bestMeadow, run.won ? 3 : run.meadowsCleared),
    jar: adv.jar + run.carrots,
    totalEarned: adv.totalEarned + run.carrots,
    bestByCode,
  };
}

const KEY = 'bunny-math:v1';
const DEFAULTS: Saved = { levelFor: { plus: 31, all: 11 }, explain: 'blocks', length: 15, sound: true, stickers: [], best: {}, adventure: false, adv: freshAdv() };

export function load(): Saved {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh();
    return clean(JSON.parse(raw));
  } catch {
    return fresh();
  }
}

const fresh = (): Saved => ({ ...DEFAULTS, levelFor: { ...DEFAULTS.levelFor }, stickers: [], best: {}, adv: freshAdv() });
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** The level Home lists for a saved one in this mode: an older level moves to the one it is now part of. */
const shownIn = (mode: Mode, v: unknown): LevelId | undefined => {
  const l = LEVELS.find((x) => x.mode === mode && x.id === v);
  return l && shownLevel(l.id);
};

/**
 * Turns whatever was in storage into a valid save. Anything missing, from an older version, or
 * damaged falls back to the default for that field, so a bad save can never stop the app opening.
 */
export function clean(data: unknown): Saved {
  const out = fresh();
  if (!isObj(data)) return out;
  if (data.mode === 'plus' || data.mode === 'all') out.mode = data.mode;
  const levelFor = isObj(data.levelFor) ? data.levelFor : {};
  // Saves from before modes existed kept a single add/take-away level.
  const plus = data.levelFor === undefined ? data.level : levelFor.plus;
  out.levelFor.plus = shownIn('plus', plus) ?? out.levelFor.plus;
  out.levelFor.all = shownIn('all', levelFor.all) ?? out.levelFor.all;
  if (data.explain === 'blocks' || data.explain === 'column') out.explain = data.explain;
  // A language that is no longer offered falls back to the browser's language.
  if (isLang(data.lang)) out.lang = data.lang;
  if (typeof data.length === 'number' && LENGTHS.includes(data.length)) out.length = data.length;
  if (typeof data.sound === 'boolean') out.sound = data.sound;
  // Known stickers only, each once, in the order they were collected.
  if (Array.isArray(data.stickers)) out.stickers = [...new Set(data.stickers)].filter((x): x is string => (STICKERS as readonly unknown[]).includes(x));
  if (isObj(data.best)) {
    for (const l of LEVELS) {
      const n = data.best[l.id];
      if (typeof n === 'number' && n >= 0 && n <= 3) out.best[l.id] = Math.floor(n);
    }
    // An older level's best stars move to the level it is now part of (the most of them).
    for (const l of LEVELS) {
      const n = out.best[l.id];
      if (l.partOf === undefined || n === undefined) continue;
      out.best[l.partOf] = Math.max(out.best[l.partOf] ?? 0, n);
      delete out.best[l.id];
    }
  }
  if (typeof data.adventure === 'boolean') out.adventure = data.adventure;
  out.adv = cleanAdv(data.adv);
  return out;
}

export function save(s: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Private mode or storage blocked: the app still works, it just forgets.
  }
}

let askedToKeep = false;

/**
 * Asks the browser to keep the app's storage, once there is progress worth keeping. Browsers may
 * otherwise clear it to free space, and Safari clears a site's storage after 7 days of use
 * without a visit (unless the app is on the Home Screen). The browser decides, and says nothing:
 * Chrome and Safari grant it quietly or not at all. Firefox would ask with a pop-up, and only
 * clears storage when the disk is nearly full, so it isn't asked.
 */
export function keepSaved(s: Saved, nav: Navigator | undefined = typeof navigator === 'undefined' ? undefined : navigator) {
  if (askedToKeep || !nav?.storage?.persist) return;
  if (!(s.stickers.length || s.adv.runsPlayed || Object.keys(s.best).length)) return;
  if (/Firefox\//.test(nav.userAgent) && !/FxiOS/.test(nav.userAgent)) return;
  askedToKeep = true;
  void (async () => {
    try {
      if (!(await nav.storage.persisted())) await nav.storage.persist();
    } catch {
      // Not allowed here (say, in a private window): progress is still saved, just not kept for sure.
    }
  })();
}

/** For tests: forget that the browser was already asked. */
export const resetKeepSaved = () => {
  askedToKeep = false;
};

export const STICKERS = [
  '🍓', '🦄', '🌈', '🐱', '🌸', '🧁', '🎀', '🐰', '🍉', '🦋', '🐢', '🌙',
  '🍭', '🐼', '🍒', '🌻', '🐬', '🦊', '🍪', '🎈', '🐧', '🌷', '🐝', '🍩',
] as const;
