export type Op = '+' | '-' | '×' | '÷';

/** Which operations the child practices: adding and taking away, or all four. */
export type Mode = 'plus' | 'all';

/**
 * The levels Adventure (and so the leaderboard) knows. "Plus" shows 21 and 31–33 (up to 10, 20, 100 and 1000);
 * 1–6 are its older, narrower levels, kept for share codes and worksheet pages. "All four" is 11–14.
 */
export type AdventureLevelId = 1 | 2 | 3 | 4 | 5 | 6 | 11 | 12 | 13 | 14 | 21 | 31 | 32 | 33;

/** 21 is the youngest's level ("up to 10"), first in the "plus" mode. 22 is an older one, now part of 31, with no Adventure. */
export type LevelId = AdventureLevelId | 22;

/** What a question practices. Used for the "how you did" summary. */
export type Skill = 'add20' | 'sub20' | 'add' | 'sub' | 'carry' | 'borrow' | 'times' | 'divide';

/** The underlying sum, e.g. 38 + 7 = 45. */
export type Fact = { a: number; op: Op; b: number; c: number };

/** Which picture story a question tells. The words live in the translations: `story.<id>.text` and `story.<id>.ask`. */
export type StoryId =
  | 'fish' | 'flowers' | 'cookies' | 'stickers' | 'ladybugs'
  | 'strawberries' | 'balloons' | 'birds' | 'cupcakes' | 'butterflies'
  | 'plates' | 'pots' | 'bunnies' | 'bags'
  | 'share' | 'boxes' | 'tanks' | 'bunches';

export type Story = { emoji: string; id: StoryId };

export type Question = {
  id: string;
  fact: Fact;
  skill: Skill;
  /** How hard the sum is, 1–6. Adventure pays tier + 1 carrots for a right answer. */
  tier?: number;
  /** A Tricky-path "hard pick", worth half a tier more. */
  hard?: boolean;
} & (
  | { kind: 'type' }
  | { kind: 'story'; story: Story }
  | { kind: 'choice'; choices: number[] }
  /** One number in the sum is hidden. 'a' and 'b' are the two inputs, the answer is that number. */
  | { kind: 'missing'; hide: 'a' | 'b' }
  /** Compare the sum to `than`. */
  | { kind: 'compare'; than: number }
);

export type Kind = Question['kind'];
export type CompareSign = '<' | '=' | '>';

/** The answer the child gives: a number, or a sign for compare questions. */
export type Answer = number | CompareSign;
