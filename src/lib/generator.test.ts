import { describe, expect, it } from 'vitest';
import { correctAnswer, generateQuiz, hasAdventure, levelOf, LEVELS, levelsFor, makeChoices, makeFact, MODES, nextLevel, regroupCount, regroups, shownLevel, stepUp, toughness } from './generator';
import { makeSheets } from './worksheet';
import { makeRng } from './rng';
import type { LevelId, Op } from './types';

const SEEDS = Array.from({ length: 300 }, (_, i) => i * 7919 + 1);

const ALL_LEVELS = LEVELS.map((l) => l.id);

function facts(level: LevelId, ops: Op[] = ['+', '-']) {
  return SEEDS.flatMap((seed) => {
    const r = makeRng(seed);
    return ops.map((op) => makeFact(r, level, op));
  });
}

describe('sums stay at the right difficulty', () => {
  it('level 6 answers are always three-digit numbers, even when borrowing across a zero', () => {
    for (const f of facts(6)) {
      expect(f.c).toBeGreaterThanOrEqual(100);
      expect(f.c).toBeLessThanOrEqual(999);
    }
  });

  it('all levels: no negatives, no +0/−0, no answers over 99, sums add up', () => {
    for (const level of [1, 2, 3, 4] as const) {
      for (const f of facts(level)) {
        expect(f.c).toBe(f.op === '+' ? f.a + f.b : f.a - f.b);
        expect(f.c).toBeGreaterThanOrEqual(1);
        expect(f.c).toBeLessThanOrEqual(99);
        expect(f.b).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('level 1 stays within 20', () => {
    for (const f of facts(1)) {
      expect(Math.max(f.a, f.b, f.c)).toBeLessThanOrEqual(20);
    }
  });

  it('level 2 never needs carrying or borrowing', () => {
    for (const f of facts(2)) {
      expect(regroups(f)).toBe(false);
      expect(f.a).toBeGreaterThanOrEqual(10);
    }
  });

  it('level 3 is 2-digit ± 1-digit and always needs carrying or borrowing', () => {
    for (const f of facts(3)) {
      expect(regroups(f)).toBe(true);
      expect(f.a).toBeGreaterThanOrEqual(10);
      expect(f.b).toBeLessThan(10);
    }
  });

  it('level 4 is 2-digit ± 2-digit with a mix of carrying and not', () => {
    const all = facts(4);
    for (const f of all) {
      expect(f.a).toBeGreaterThanOrEqual(10);
      expect(f.b).toBeGreaterThanOrEqual(11);
    }
    const share = all.filter(regroups).length / all.length;
    expect(share).toBeGreaterThan(0.4);
    expect(share).toBeLessThan(0.8);
  });
});

describe('bigger numbers, times and divide', () => {
  it('every level: whole, positive answers below 1000 that add up', () => {
    for (const level of ALL_LEVELS) {
      for (const f of facts(level, ['+', '-', '×', '÷'])) {
        const want = { '+': f.a + f.b, '-': f.a - f.b, '×': f.a * f.b, '÷': f.a / f.b }[f.op];
        expect(f.c).toBe(want);
        expect(Number.isInteger(f.c)).toBe(true);
        // The youngest's levels (21–22, and 31, which has 22 in it) may take away 1 and make 0 (5 − 5); the others never do.
        const young = level === 21 || level === 22 || level === 31;
        expect(f.c).toBeGreaterThanOrEqual(young ? 0 : 1);
        expect(f.c).toBeLessThanOrEqual(999);
        expect(f.b).toBeGreaterThanOrEqual(young ? 1 : 2);
      }
    }
  });

  it('add & take-away levels never times or divide', () => {
    for (const level of [21, 22, 1, 2, 3, 4, 5, 6] as const) {
      for (const f of facts(level, ['×', '÷'])) expect(['+', '-']).toContain(f.op);
    }
  });

  it('level 5 is 3-digit with at most one carry or borrow', () => {
    for (const f of facts(5)) {
      expect(f.a).toBeGreaterThanOrEqual(100);
      expect(regroupCount(f)).toBeLessThanOrEqual(1);
    }
  });

  it('level 6 is 3-digit with two or more carries or borrows, sometimes across a zero', () => {
    const all = facts(6);
    for (const f of all) {
      expect(f.a).toBeGreaterThanOrEqual(100);
      expect(regroupCount(f)).toBeGreaterThanOrEqual(2);
    }
    expect(all.some((f) => f.op === '-' && Math.floor(f.a / 10) % 10 === 0)).toBe(true);
  });

  it('first tables use 2, 5 and 10; all tables stay within 10 × 10', () => {
    for (const f of facts(11, ['×', '÷'])) {
      if (f.op === '×') expect([f.a, f.b].some((n) => [2, 5, 10].includes(n))).toBe(true);
      else expect([2, 5, 10]).toContain(f.b);
    }
    for (const f of facts(13, ['×', '÷'])) {
      const [x, y] = f.op === '×' ? [f.a, f.b] : [f.b, f.c];
      expect(Math.max(x, y)).toBeLessThanOrEqual(10);
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(2);
    }
  });

  it('big times is two-digit by one-digit', () => {
    for (const f of facts(14, ['×', '÷'])) {
      if (f.op === '×') expect([Math.max(f.a, f.b) >= 10, Math.min(f.a, f.b) < 10]).toEqual([true, true]);
      else {
        expect(f.a).toBeLessThan(100);
        expect(f.b).toBeLessThan(10);
        expect(f.c).toBeGreaterThanOrEqual(11);
      }
    }
  });

  it('"all four" quizzes are two thirds times and divide', () => {
    const quiz = generateQuiz({ level: 12, count: 18, seed: 4 });
    expect(quiz.filter((q) => q.fact.op === '×' || q.fact.op === '÷')).toHaveLength(12);
    expect(new Set(quiz.map((q) => q.fact.op)).size).toBe(4);
  });

  it('the next level stays in the same mode', () => {
    expect([nextLevel(21), nextLevel(31), nextLevel(32), nextLevel(33)]).toEqual([31, 32, 33, null]);
    expect(nextLevel(13)).toBe(14);
    expect(nextLevel(14)).toBe(null);
  });

  it('an older level (from a share code) leads to the level it is part of, or the one after if it was the hardest part', () => {
    expect([nextLevel(22), nextLevel(1), nextLevel(2), nextLevel(3), nextLevel(4), nextLevel(5), nextLevel(6)]).toEqual([31, 32, 32, 32, 33, 33, null]);
  });
});

describe('levels 21–22: one-digit sums for the youngest, first in "+ −"', () => {
  const YOUNG = [21, 22] as const;
  const ALL_KINDS = ['type', 'choice', 'missing', 'story', 'compare'] as const;
  const quizzes = (level: (typeof YOUNG)[number]) =>
    SEEDS.slice(0, 60).flatMap((seed) => [
      ...generateQuiz({ level, count: 20, seed }),
      ...generateQuiz({ level, count: 10, seed, skills: ['add20'] }),
      ...generateQuiz({ level, count: 10, seed, skills: ['sub20'] }),
      // Asking for other formats (as Warmup and the printed sheets do) still gets plain sums.
      ...ALL_KINDS.flatMap((k) => generateQuiz({ level, count: 3, seed, kinds: [k], easeIn: false })),
      ...makeSheets(level, 20, 3, seed).flat(),
    ]);

  it('21 is the first level of "+ −", 22 is part of 31, they are in no other mode, and only 22 has no Adventure', () => {
    expect(Object.keys(MODES)).toEqual(['plus', 'all']);
    expect(levelsFor('plus').map((l) => l.id)).toEqual([21, 31, 32, 33]);
    expect(levelsFor('all').map((l) => l.id)).toEqual([11, 12, 13, 14]);
    expect(YOUNG.map(hasAdventure)).toEqual([true, false]);
    expect(LEVELS.filter((l) => l.id !== 22).every((l) => hasAdventure(l.id))).toBe(true);
    expect([nextLevel(21), nextLevel(22), shownLevel(22)]).toEqual([31, 31, 31]);
    // An unknown level still falls back to level 1, as before.
    expect(levelOf(99 as 1).id).toBe(1);
  });

  it.each(YOUNG)('level %i only asks plain "a + b = ?" and "a − b = ?" with a and b from 1 to 9, never below zero, never missing numbers, stories, choices or compare', (level) => {
    for (const q of quizzes(level)) {
      expect(q.kind).toBe('type');
      expect(['+', '-']).toContain(q.fact.op);
      for (const n of [q.fact.a, q.fact.b]) expect(Number.isInteger(n) && n >= 1 && n <= 9).toBe(true);
      expect(q.fact.c).toBe(q.fact.op === '+' ? q.fact.a + q.fact.b : q.fact.a - q.fact.b);
      expect(q.fact.c).toBeGreaterThanOrEqual(0);
      expect(correctAnswer(q)).toBe(q.fact.c);
      expect(q.skill).toBe(q.fact.op === '+' ? 'add20' : 'sub20');
    }
  });

  it('half adding, half taking away', () => {
    for (const level of YOUNG) expect(generateQuiz({ level, count: 16, seed: 8 }).filter((q) => q.fact.op === '+')).toHaveLength(8);
  });

  it('level 21 answers up to 10; level 22 adds past 10 and takes away from 6 to 9', () => {
    for (const q of quizzes(21)) expect(q.fact.c).toBeLessThanOrEqual(10);
    for (const q of quizzes(22)) {
      if (q.fact.op === '+') expect(q.fact.c).toBeGreaterThanOrEqual(11);
      else expect(q.fact.a).toBeGreaterThanOrEqual(6);
      expect(q.fact.c).toBeLessThanOrEqual(18);
    }
  });

  it('ask every sum in their range, never the same one twice in a quiz', () => {
    const sums = (level: 21 | 22, op: string) =>
      new Set(SEEDS.flatMap((seed) => generateQuiz({ level, count: 20, seed }).filter((q) => q.fact.op === op).map((q) => `${q.fact.a}${op}${q.fact.b}`)));
    expect(sums(21, '+').size).toBe(45); // 1 + 1 … 9 + 1
    expect(sums(21, '-').size).toBe(45); // 1 − 1 … 9 − 9
    expect(sums(22, '+').size).toBe(36); // 2 + 9 … 9 + 9
    expect(sums(22, '-').size).toBe(26); // 6 − 2 … 9 − 9
    for (const seed of SEEDS.slice(0, 50)) {
      for (const level of YOUNG) {
        const quiz = generateQuiz({ level, count: 20, seed });
        expect(new Set(quiz.map((q) => `${q.fact.a}${q.fact.op}${q.fact.b}`)).size).toBe(20);
      }
    }
  });
});

describe('quizzes', () => {
  it('have the asked length, no repeated sums, and start with plain sums', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      for (const level of [1, 2, 3, 4] as const) {
        const quiz = generateQuiz({ level, count: 20, seed });
        expect(quiz).toHaveLength(20);
        const keys = quiz.map((q) => `${q.fact.a}${q.fact.op}${q.fact.b}`);
        expect(new Set(keys).size).toBe(20);
        expect(quiz[0].kind).toBe('type');
        expect(quiz[1].kind).toBe('type');
      }
    }
  });

  it('mix adding and taking away about evenly', () => {
    const quiz = generateQuiz({ level: 3, count: 16, seed: 42 });
    expect(quiz.filter((q) => q.fact.op === '+')).toHaveLength(8);
  });

  it('are the same for the same seed', () => {
    expect(generateQuiz({ level: 4, count: 15, seed: 5 })).toEqual(generateQuiz({ level: 4, count: 15, seed: 5 }));
  });

  it('can focus on chosen skills', () => {
    const quiz = generateQuiz({ level: 4, count: 10, seed: 9, skills: ['borrow'] });
    expect(quiz.every((q) => q.skill === 'borrow')).toBe(true);
  });

  it('use every question format', () => {
    const kinds = new Set(SEEDS.slice(0, 20).flatMap((seed) => generateQuiz({ level: 2, count: 15, seed }).map((q) => q.kind)));
    expect([...kinds].sort()).toEqual(['choice', 'compare', 'missing', 'story', 'type']);
  });

  it('can be limited to some formats', () => {
    const quiz = generateQuiz({ level: 2, count: 20, seed: 3, kinds: ['type', 'missing'] });
    expect(quiz.every((q) => q.kind === 'type' || q.kind === 'missing')).toBe(true);
  });
});

describe('answers', () => {
  it('multiple choice has 4 different positive options including the answer', () => {
    for (const level of ALL_LEVELS) {
      SEEDS.forEach((seed, i) => {
        const r = makeRng(seed);
        const f = makeFact(r, level, (['+', '-', '×', '÷'] as const)[i % 4]);
        const choices = makeChoices(r, f);
        expect(choices).toHaveLength(4);
        expect(new Set(choices).size).toBe(4);
        expect(choices).toContain(f.c);
        // Wrong options are positive (the answer itself is 0 for 5 − 5, at levels 21–22).
        expect(choices.every((n) => n > 0 || n === f.c)).toBe(true);
      });
    }
  });

  it('missing-number and compare questions have the right answer', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      for (const q of generateQuiz({ level: 3, count: 20, seed })) {
        const ans = correctAnswer(q);
        if (q.kind === 'missing') expect(ans).toBe(q.hide === 'a' ? q.fact.a : q.fact.b);
        else if (q.kind === 'compare') {
          expect(q.than).toBeGreaterThan(0);
          expect(ans).toBe(q.fact.c < q.than ? '<' : q.fact.c > q.than ? '>' : '=');
        } else expect(ans).toBe(q.fact.c);
      }
    }
  });
});

describe('"+ −" has four levels, one per number range, each mixing older levels from easiest to hardest', () => {
  const PARTS = { 31: [22, 1], 32: [2, 3, 4], 33: [5, 6] } as const;
  type Merged = keyof typeof PARTS;
  const MERGED = [31, 32, 33] as const;
  /** Which older level could have made this sum. */
  const fits: Record<number, (f: { a: number; op: Op; b: number; c: number }) => boolean> = {
    22: (f) => f.a <= 9 && f.b <= 9,
    1: (f) => Math.max(f.a, f.b, f.c) <= 20,
    2: (f) => f.a >= 10 && f.c <= 99 && !regroups(f) && (f.b < 10 || f.b % 10 === 0),
    3: (f) => f.a >= 10 && f.b <= 9 && f.c <= 99 && regroupCount(f) === 1,
    4: (f) => f.b >= 11 && f.c <= 99 && f.a <= 99,
    5: (f) => Math.max(f.a, f.c) >= 100 && regroupCount(f) <= 1,
    6: (f) => Math.max(f.a, f.c) >= 100 && regroupCount(f) >= 2,
  };

  it('Home lists each older level under the level it is now part of', () => {
    for (const id of MERGED) {
      expect(levelOf(id).topics).toEqual(PARTS[id]);
      for (const part of PARTS[id]) expect(shownLevel(part)).toBe(id);
      expect(hasAdventure(id)).toBe(true);
    }
    expect(shownLevel(21)).toBe(21);
    expect(shownLevel(13)).toBe(13);
  });

  it.each(MERGED)('level %i asks its parts in turn, easiest first, every question type, with the part\'s tier', (level) => {
    const parts = PARTS[level as Merged];
    const kinds = new Set<string>();
    for (const seed of SEEDS.slice(0, 60)) {
      const quiz = generateQuiz({ level, count: 15, seed });
      quiz.forEach((q, i) => {
        const part = parts[Math.floor((i * parts.length) / 15)];
        expect(fits[part](q.fact), `${level} q${i + 1} ${q.fact.a}${q.fact.op}${q.fact.b} as part ${part}`).toBe(true);
        expect(['+', '-']).toContain(q.fact.op);
        expect(q.tier).toBe(part === 22 ? 1 : Math.max(1, part));
        kinds.add(q.kind);
      });
      expect(new Set(quiz.map((q) => `${q.fact.a}${q.fact.op}${q.fact.b}`)).size).toBe(15);
    }
    expect(kinds.size).toBe(5);
  });

  it('a printed sheet starts easy and ends hard on every page', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      for (const page of makeSheets(32, 20, 3, seed)) {
        expect(fits[2](page[0].fact)).toBe(true);
        expect(fits[4](page[19].fact)).toBe(true);
      }
    }
  });

  it('practice after a quiz finds the missed skill in whichever part has it', () => {
    for (const seed of SEEDS.slice(0, 30)) {
      for (const q of generateQuiz({ level: 32, count: 10, seed, skills: ['carry'] })) expect(q.skill).toBe('carry');
      for (const q of generateQuiz({ level: 33, count: 10, seed, skills: ['add'] })) expect(q.skill).toBe('add');
      for (const q of generateQuiz({ level: 31, count: 10, seed, skills: ['sub20'] })) expect(q.skill).toBe('sub20');
    }
  });

  it('Adventure steps up within the level\'s own range, and older levels keep their old steps', () => {
    expect([stepUp(21, 21), stepUp(21, 22)]).toEqual([null, null]);
    expect([stepUp(31, 31), stepUp(31, 1)]).toEqual([1, null]);
    expect([stepUp(32, 32), stepUp(32, 4)]).toEqual([4, null]);
    expect([stepUp(33, 33), stepUp(33, 6)]).toEqual([6, null]);
    expect([stepUp(1, 1), stepUp(1, 2), stepUp(4, 5), stepUp(6, 6), stepUp(13, 13), stepUp(14, 14)]).toEqual([2, 3, 6, null, 14, null]);
  });

  it('hard picks stay in the part they were asked from', () => {
    for (const seed of SEEDS.slice(0, 30)) {
      const quiz = generateQuiz({ level: 32, count: 15, seed, hard: true });
      expect(fits[2](quiz[0].fact)).toBe(true);
      expect(quiz.every((q) => q.hard && toughness(q.fact) >= 0)).toBe(true);
    }
  });
});
