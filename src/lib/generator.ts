import { tierOfLevel, type Tier } from './carrots';
import { makeRng, type Rng } from './rng';
import type { Answer, CompareSign, Fact, Kind, LevelId, Mode, Op, Question, Skill, Story } from './types';

/**
 * Level names and blurbs are translated: `level.<id>.name` and `level.<id>.blurb`.
 * - `kinds`: the only question formats the level asks (unset: all of them).
 * - `adventure: false`: the level has no Adventure (so no carrots and no leaderboard).
 * - `topics`: the level mixes these older levels' sums, easiest first, and a quiz goes from one to the next.
 * - `partOf`: an older level, now part of this one. Home doesn't list it, but share codes, worksheet
 *   pages and Adventure still use it, so it must keep making exactly the same sums.
 */
export type Level = {
  id: LevelId;
  mode: Mode;
  example: string;
  kinds?: readonly Kind[];
  adventure?: false;
  topics?: readonly LevelId[];
  partOf?: LevelId;
};

/** Mode names and blurbs are translated: `mode.<mode>.name` and `mode.<mode>.blurb`. */
export const MODES: Record<Mode, { signs: string }> = {
  plus: { signs: '+ −' },
  all: { signs: '+ − × ÷' },
};

/**
 * Each mode's levels, easiest first. "Plus" shows four, one per number range: up to 10, 20, 100
 * and 1000. The older, narrower levels it had before (22 and 1–6) come after, kept for share codes,
 * worksheet pages and Adventure, in their old order.
 */
export const LEVELS: readonly Level[] = [
  // For the youngest: plain "3 + 4 = ?" and "7 − 2 = ?" with one-digit numbers. No missing numbers,
  // compare or stories. Its Adventure stays up to 10 too (see stepUp).
  { id: 21, mode: 'plus', example: '3 + 4', kinds: ['type'] },
  { id: 31, mode: 'plus', example: '8 + 5', topics: [22, 1] },
  { id: 32, mode: 'plus', example: '46 + 37', topics: [2, 3, 4] },
  { id: 33, mode: 'plus', example: '503 − 167', topics: [5, 6] },
  { id: 22, mode: 'plus', example: '8 + 5', kinds: ['type'], adventure: false, partOf: 31 },
  { id: 1, mode: 'plus', example: '7 + 8', partOf: 31 },
  { id: 2, mode: 'plus', example: '34 + 5', partOf: 32 },
  { id: 3, mode: 'plus', example: '38 + 7', partOf: 32 },
  { id: 4, mode: 'plus', example: '46 + 37', partOf: 32 },
  { id: 5, mode: 'plus', example: '325 + 148', partOf: 33 },
  { id: 6, mode: 'plus', example: '503 − 167', partOf: 33 },
  { id: 11, mode: 'all', example: '5 × 3' },
  { id: 12, mode: 'all', example: '4 × 6' },
  { id: 13, mode: 'all', example: '7 × 8' },
  { id: 14, mode: 'all', example: '23 × 4' },
];

export const levelOf = (id: LevelId) => LEVELS.find((l) => l.id === id) ?? LEVELS.find((l) => l.id === 1)!;
/** Whether a level can be played as an Adventure. */
export const hasAdventure = (id: LevelId) => levelOf(id).adventure !== false;
/** The levels Home lists for a mode, easiest first. */
export const levelsFor = (mode: Mode) => LEVELS.filter((l) => l.mode === mode && l.partOf === undefined);
/** The level Home lists that this one is part of (itself, for a level Home lists). */
export const shownLevel = (id: LevelId): LevelId => levelOf(id).partOf ?? levelOf(id).id;

/** The level after this one on Home ("Next level"). An older level leads to the one it is part of, unless it was that one's hardest. */
export function nextLevel(id: LevelId): LevelId | null {
  const shown = shownLevel(id);
  const topics = levelOf(shown).topics;
  if (shown !== id && topics && topics[topics.length - 1] !== id) return shown;
  const list = levelsFor(levelOf(id).mode);
  const i = list.findIndex((l) => l.id === shown);
  return list[i + 1]?.id ?? null;
}

/**
 * A step harder, for Adventure's later meadows and showdowns, in a run at `runLevel`.
 * A level that mixes older ones stays in its own number range: one step up is its hardest part
 * (Up to 100 → its two-digit sums), and there it stops (null: hard picks stand in).
 * Up to 10 has no step up at all, so a six-year-old's Adventure never adds past 10.
 * Every other level keeps the order it always had, so a share code plays the same run as before.
 */
export function stepUp(runLevel: LevelId, from: LevelId): LevelId | null {
  if (runLevel === 21) return null;
  const topics = levelOf(runLevel).topics;
  if (topics) return from === runLevel ? topics[topics.length - 1] : null;
  const list = LEVELS.filter((l) => l.mode === levelOf(from).mode && !l.topics);
  const i = list.findIndex((l) => l.id === from);
  return list[i + 1]?.id ?? null;
}

/** In "all four", two thirds of the questions are times or divide. */
const OPS: Record<Mode, Op[]> = { plus: ['+', '-'], all: ['×', '÷', '+', '×', '÷', '-'] };
export const opsFor = (level: LevelId) => OPS[levelOf(level).mode];

/** Skill names are translated: `skill.<skill>`. */
export const SKILL_ICONS: Record<Skill, string> = {
  add20: '➕',
  sub20: '➖',
  add: '➕',
  sub: '➖',
  carry: '🧱',
  borrow: '🔨',
  times: '✖️',
  divide: '➗',
};

/** The digit in a place: 0 = ones, 1 = tens, 2 = hundreds. */
export const digit = (n: number, place: number) => Math.floor(n / 10 ** place) % 10;
const ones = (n: number) => n % 10;
const add = (a: number, b: number): Fact => ({ a, op: '+', b, c: a + b });
const sub = (a: number, b: number): Fact => ({ a, op: '-', b, c: a - b });
const mul = (a: number, b: number): Fact => ({ a, op: '×', b, c: a * b });
const div = (a: number, b: number): Fact => ({ a, op: '÷', b, c: a / b });

/** How many columns need carrying (adding) or borrowing (taking away). */
export function regroupCount({ a, op, b }: Fact): number {
  let n = 0;
  let extra = 0;
  for (let p = 0; p < 3; p++) {
    if (op === '+') extra = digit(a, p) + digit(b, p) + extra >= 10 ? 1 : 0;
    else if (op === '-') extra = digit(a, p) - extra < digit(b, p) ? 1 : 0;
    else return 0;
    n += extra;
  }
  return n;
}

export const regroups = (f: Fact) => regroupCount(f) > 0;

export function skillOf(f: Fact, level: LevelId): Skill {
  if (f.op === '×') return 'times';
  if (f.op === '÷') return 'divide';
  if (level === 1 || level === 11 || level === 21 || level === 22 || level === 31) return f.op === '+' ? 'add20' : 'sub20';
  if (regroups(f)) return f.op === '+' ? 'carry' : 'borrow';
  return f.op === '+' ? 'add' : 'sub';
}

/* ---------- One sum per level ---------- */

type PM = '+' | '-';

/**
 * One-digit sums for the youngest: a and b from 1 to 9, and taking away never goes below zero.
 * Level 21 answers up to 10 (3 + 4, 9 + 1, 7 − 2); level 22 adds past 10 (8 + 5) and takes away
 * from the bigger one-digit numbers (9 − 3). Picked evenly from every sum in the range.
 */
const pairs = (keep: (a: number, b: number) => boolean) =>
  Array.from({ length: 81 }, (_, i) => [1 + Math.floor(i / 9), 1 + (i % 9)]).filter(([a, b]) => keep(a, b));
const ADD_TO_10 = pairs((a, b) => a + b <= 10);
const ADD_PAST_10 = pairs((a, b) => a + b > 10);
const TAKE_ALL = pairs((a, b) => b <= a);
const TAKE_BIG = pairs((a, b) => a >= 6 && b >= 2 && b <= a);

const oneDigit =
  (adds: number[][], takes: number[][]): Gen =>
  (r, op) => {
    if (op === '-' || op === '÷') {
      const [a, b] = r.pick(takes);
      return sub(a, b);
    }
    const [a, b] = r.pick(adds);
    return add(a, b);
  };

function level1(r: Rng, op: PM): Fact {
  const style = r.pick(['cross', 'cross', 'small', 'teen'] as const);
  if (op === '+') {
    if (style === 'cross') {
      const a = r.int(3, 9);
      return add(a, r.int(11 - a, 9));
    }
    if (style === 'small') {
      const a = r.int(2, 7);
      return add(a, r.int(2, 10 - a));
    }
    const a = r.int(11, 16);
    return add(a, r.int(2, 9 - ones(a)));
  }
  if (style === 'cross') {
    const a = r.int(11, 17);
    return sub(a, r.int(ones(a) + 1, 9));
  }
  if (style === 'small') {
    const a = r.int(5, 10);
    return sub(a, r.int(2, a - 1));
  }
  const a = r.int(13, 19);
  return sub(a, r.int(2, ones(a)));
}

function level2(r: Rng, op: PM): Fact {
  const tens = r.chance(0.25);
  if (op === '+') {
    if (tens) {
      const a = r.int(12, 68);
      return add(a, 10 * r.int(1, Math.floor((99 - a) / 10)));
    }
    let a = r.int(11, 87);
    if (ones(a) > 7) a -= 3;
    return add(a, r.int(2, Math.max(2, 9 - ones(a))));
  }
  if (tens) {
    const a = r.int(31, 99);
    return sub(a, 10 * r.int(1, Math.floor(a / 10) - 1));
  }
  let a = r.int(22, 99);
  if (ones(a) < 2) a += 3;
  return sub(a, r.int(2, ones(a)));
}

function level3(r: Rng, op: PM): Fact {
  if (op === '+') {
    const a = 10 * r.int(1, 8) + r.int(2, 9);
    return add(a, r.int(Math.max(2, 10 - ones(a)), Math.min(9, 99 - a)));
  }
  const a = 10 * r.int(2, 9) + r.int(0, 7);
  return sub(a, r.int(Math.max(2, ones(a) + 1), 9));
}

function level4(r: Rng, op: PM): Fact {
  const wantRegroup = r.chance(0.6);
  for (let i = 0; i < 100; i++) {
    let f: Fact;
    if (op === '+') {
      const a = r.int(12, 78);
      const b = r.int(11, 99 - a);
      f = add(a, b);
    } else {
      const a = r.int(31, 99);
      const b = r.int(11, a - 10);
      f = sub(a, b);
    }
    if (f.b >= 11 && regroups(f) === wantRegroup && ones(f.a) !== 0 && ones(f.b) !== 0) return f;
  }
  return op === '+' ? add(46, 37) : sub(81, 29);
}

/** 3-digit numbers with at most one carry or borrow. */
function level5(r: Rng, op: PM): Fact {
  const want = r.chance(0.65) ? 1 : 0;
  for (let i = 0; i < 200; i++) {
    let f: Fact;
    if (op === '+') {
      const a = r.int(101, 799);
      f = add(a, r.chance(0.3) ? r.int(11, 99) : r.int(101, 999 - a));
    } else {
      const a = r.int(201, 999);
      f = sub(a, r.chance(0.3) ? r.int(11, 99) : r.int(101, a - 100));
    }
    if (regroupCount(f) === want) return f;
  }
  return op === '+' ? add(325, 148) : sub(462, 135);
}

/** 3-digit numbers that carry or borrow twice, including borrowing across a zero (503 − 167). */
function level6(r: Rng, op: PM): Fact {
  for (let i = 0; i < 200; i++) {
    if (op === '-' && r.chance(0.35)) {
      const o = r.int(0, 7);
      // b's hundreds stay at least 2 below a's, so the answer is still a three-digit number.
      const a = 100 * r.int(3, 9) + o;
      const b = 100 * r.int(1, Math.floor(a / 100) - 2) + 10 * r.int(1, 9) + r.int(o + 1, 9);
      return sub(a, b);
    }
    const a = r.int(op === '+' ? 101 : 301, op === '+' ? 799 : 999);
    const f = op === '+' ? add(a, r.int(101, 999 - a)) : sub(a, r.int(101, a - 100));
    if (regroupCount(f) >= 2) return f;
  }
  return op === '+' ? add(368, 275) : sub(503, 167);
}

/** A times-table fact, or the divide fact that goes with it (12 ÷ 3 = 4). */
function tableFact(r: Rng, op: '×' | '÷', tables: number[]): Fact {
  let t = r.pick(tables);
  let n = r.int(2, 10);
  if (t === 10 && n === 10) n = r.int(2, 9);
  if (op === '÷') return div(t * n, t);
  if (r.chance(0.5)) [t, n] = [n, t];
  return mul(t, n);
}

/** Two-digit times one-digit (23 × 4), and two-digit divided by one-digit (72 ÷ 4). */
function bigTimes(r: Rng, op: '×' | '÷'): Fact {
  if (op === '×') {
    const f = mul(r.int(12, 49), r.int(2, 6));
    return r.chance(0.2) ? mul(f.b, f.a) : f;
  }
  const d = r.int(2, 6);
  return div(d * r.int(11, Math.floor(99 / d)), d);
}

type Gen = (r: Rng, op: Op) => Fact;
const mixed =
  (pm: (r: Rng, op: PM) => Fact, md: (r: Rng, op: '×' | '÷') => Fact): Gen =>
  (r, op) =>
    op === '+' || op === '-' ? pm(r, op) : md(r, op);
const plusOnly =
  (pm: (r: Rng, op: PM) => Fact): Gen =>
  (r, op) =>
    pm(r, op === '-' || op === '÷' ? '-' : '+');

/** A level that mixes older ones, asked for a single sum: one of its parts, picked at random. */
const anyOf =
  (...ids: LevelId[]): Gen =>
  (r, op) =>
    BY_LEVEL[r.pick(ids)](r, op);

const BY_LEVEL: Record<LevelId, Gen> = {
  21: oneDigit(ADD_TO_10, TAKE_ALL),
  31: anyOf(22, 1),
  32: anyOf(2, 3, 4),
  33: anyOf(5, 6),
  22: oneDigit(ADD_PAST_10, TAKE_BIG),
  1: plusOnly(level1),
  2: plusOnly(level2),
  3: plusOnly(level3),
  4: plusOnly(level4),
  5: plusOnly(level5),
  6: plusOnly(level6),
  11: mixed(level1, (r, op) => tableFact(r, op, [2, 5, 10])),
  12: mixed(level3, (r, op) => tableFact(r, op, [2, 3, 4, 5, 10])),
  13: mixed(level4, (r, op) => tableFact(r, op, [2, 3, 4, 5, 6, 7, 8, 9, 10])),
  14: mixed(level5, bigTimes),
};

export function makeFact(r: Rng, level: LevelId, op: Op = r.pick(opsFor(level)), hard = false): Fact {
  if (!hard) return BY_LEVEL[level](r, op);
  // A "hard pick": make a few and keep the toughest, so the numbers stay in the level's range.
  let best = BY_LEVEL[level](r, op);
  for (let i = 0; i < 5; i++) {
    const f = BY_LEVEL[level](r, op);
    if (toughness(f) > toughness(best)) best = f;
  }
  return best;
}

/** Roughly how hard a sum is: carries and borrows first, then the size of the numbers. */
export function toughness(f: Fact): number {
  return regroupCount(f) * 1000 + Math.max(f.a, f.b, f.c);
}

/**
 * The difficulty tier (1–6) of a question at this level with this sign. In "All four", the adding
 * and taking-away questions come from an add & take away level, and are as hard as that level.
 */
export function tierOf(level: LevelId, op: Op): Tier {
  if (op === '+' || op === '-') {
    const pm: Partial<Record<LevelId, Tier>> = { 11: 1, 12: 3, 13: 4, 14: 5 };
    return pm[level] ?? tierOfLevel(level);
  }
  return tierOfLevel(level);
}

/* ---------- Question formats ---------- */

/** Stories for each sign. The text is looked up when shown, so it follows the chosen language. */
const STORIES: Record<Op, Story[]> = {
  '+': [
    { emoji: '🐠', id: 'fish' },
    { emoji: '🌸', id: 'flowers' },
    { emoji: '🍪', id: 'cookies' },
    { emoji: '⭐', id: 'stickers' },
    { emoji: '🐞', id: 'ladybugs' },
  ],
  '-': [
    { emoji: '🍓', id: 'strawberries' },
    { emoji: '🎈', id: 'balloons' },
    { emoji: '🐦', id: 'birds' },
    { emoji: '🧁', id: 'cupcakes' },
    { emoji: '🦋', id: 'butterflies' },
  ],
  '×': [
    { emoji: '🍪', id: 'plates' },
    { emoji: '🌷', id: 'pots' },
    { emoji: '🐰', id: 'bunnies' },
    { emoji: '🎁', id: 'bags' },
  ],
  '÷': [
    { emoji: '🍓', id: 'share' },
    { emoji: '🧁', id: 'boxes' },
    { emoji: '🐟', id: 'tanks' },
    { emoji: '🌸', id: 'bunches' },
  ],
};

function makeStory(r: Rng, f: Fact): Story {
  return r.pick(STORIES[f.op]);
}

/** Taking the smaller digit from the bigger one in every column, a very common slip. */
function smallerFromBigger(a: number, b: number) {
  let n = 0;
  for (let p = 0; p < 3; p++) n += Math.abs(digit(a, p) - digit(b, p)) * 10 ** p;
  return n;
}

/** Wrong options built from common slips, so a guess is not obvious. */
export function makeChoices(r: Rng, f: Fact): number[] {
  const { a, b, c, op } = f;
  const slips: number[] = [];
  if (op === '+') {
    if (regroups(f)) slips.push(c - 10); // forgot to carry
    if (b < 10 && a >= 10) slips.push(a + 10 * b); // added to the tens instead of the ones
    slips.push(c + 10);
    if (c >= 100) slips.push(c - 100);
  } else if (op === '-') {
    if (regroups(f)) slips.push(smallerFromBigger(a, b));
    slips.push(c + 10, c - 10, a + b);
  } else if (op === '×') {
    slips.push(c + b, c - b, c + a, a + b); // one group too many or too few, or added
  } else {
    slips.push(c + 1, c - 1, b, c + 2);
  }
  slips.push(c + 1, c - 1, c + 2, c - 2);
  const out = new Set<number>([c]);
  for (const n of slips) {
    if (out.size >= 4) break;
    if (n > 0 && n <= 999 && n !== c) out.add(n);
  }
  while (out.size < 4) {
    const n = c + r.int(3, 9) * (r.chance(0.5) ? 1 : -1);
    if (n > 0) out.add(n);
  }
  return r.shuffle([...out]);
}

function makeCompareTarget(r: Rng, c: number): number {
  const deltas = c >= 100 ? [-100, -10, -1, 0, 0, 1, 10, 100] : c >= 20 ? [-10, -2, -1, 0, 0, 1, 2, 10] : [-3, -2, -1, 0, 0, 1, 2, 3];
  const than = c + r.pick(deltas);
  return than > 0 && than <= 999 ? than : c + 1;
}

const KIND_WEIGHTS: [Kind, number][] = [
  ['type', 40],
  ['choice', 20],
  ['missing', 15],
  ['story', 15],
  ['compare', 10],
];

function pickKind(r: Rng): Kind {
  let roll = r.next() * 100;
  for (const [k, w] of KIND_WEIGHTS) {
    if ((roll -= w) < 0) return k;
  }
  return 'type';
}

export function makeQuestion(r: Rng, id: string, fact: Fact, skill: Skill, kind: Kind): Question {
  const base = { id, fact, skill };
  switch (kind) {
    case 'type':
      return { ...base, kind };
    case 'story':
      return { ...base, kind, story: makeStory(r, fact) };
    case 'choice':
      return { ...base, kind, choices: makeChoices(r, fact) };
    case 'missing':
      return { ...base, kind, hide: r.chance(0.7) ? 'b' : 'a' };
    case 'compare':
      return { ...base, kind, than: makeCompareTarget(r, fact.c) };
  }
}

export type QuizOptions = {
  level: LevelId;
  count: number;
  seed: number;
  /** Only make questions that practice these skills (for "Practice my mistakes"). */
  skills?: Skill[];
  /** Only these formats, e.g. for a printed worksheet. */
  kinds?: Kind[];
  /** Adventure's Tricky path: the toughest sums the level makes. */
  hard?: boolean;
  /** The first two questions are plain sums, to ease in. Off for Adventure's later meadows. */
  easeIn?: boolean;
  /** In a level that mixes older ones, go from easiest to hardest again every this many questions (a printed page). Unset: once. */
  rampEvery?: number;
};

export function generateQuiz({ level, count, seed, skills, kinds, hard = false, easeIn = true, rampEvery }: QuizOptions): Question[] {
  const r = makeRng(seed);
  const seen = new Set<string>();
  const out: Question[] = [];
  // Spread the operations evenly, in a shuffled order.
  const pattern = opsFor(level);
  // Some levels only ask some formats (21–22: plain sums only), whatever was asked for.
  const only = levelOf(level).kinds;
  const ops = r.shuffle(Array.from({ length: count }, (_, i) => pattern[i % pattern.length]));
  // A level that mixes older ones asks each part's sums in turn, easiest first: Up to 100 starts
  // at 34 + 5 and ends at 46 + 37. Every other level makes its own sums, exactly as it always has.
  const topics = levelOf(level).topics;
  const every = Math.max(1, Math.min(count, rampEvery ?? count));
  const partAt = (i: number) => (topics ? topics[Math.floor(((i % every) * topics.length) / every)] : level);

  for (let i = 0; i < count; i++) {
    let from = partAt(i);
    let fact = makeFact(r, from, ops[i], hard);
    for (let tries = 0; tries < 200; tries++) {
      const key = `${fact.a}${fact.op}${fact.b}`;
      const skillOk = !skills?.length || skills.includes(skillOf(fact, from));
      if (!seen.has(key) && skillOk) break;
      // Practising a skill: any part of the level may have it ("carrying" never comes up in 34 + 5).
      if (topics && skills?.length) from = r.pick(topics);
      fact = makeFact(r, from, skills?.length ? undefined : ops[i], hard);
    }
    seen.add(`${fact.a}${fact.op}${fact.b}`);
    // Ease in: the first two questions are always plain sums.
    let kind = i < 2 && easeIn ? 'type' : pickKind(r);
    if (kinds && !kinds.includes(kind)) kind = r.pick(kinds);
    if (only && !only.includes(kind)) kind = only[0];
    const q = makeQuestion(r, `q${i + 1}`, fact, skillOf(fact, from), kind);
    q.tier = tierOf(from, fact.op);
    if (hard) q.hard = true;
    out.push(q);
  }
  return out;
}

/* ---------- Answers ---------- */

export function compareSign(x: number, y: number): CompareSign {
  return x < y ? '<' : x > y ? '>' : '=';
}

export function correctAnswer(q: Question): Answer {
  switch (q.kind) {
    case 'missing':
      return q.hide === 'a' ? q.fact.a : q.fact.b;
    case 'compare':
      return compareSign(q.fact.c, q.than);
    default:
      return q.fact.c;
  }
}

/** How a sign is printed: a proper minus sign instead of a hyphen. */
export const opSymbol = (op: Op) => (op === '-' ? '−' : op);
