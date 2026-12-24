import type { GamePlugin, GameStateBase, PuzzleBase, ScoreBreakdown, Sector } from '../../types';

/**
 * BizWord: guess a 5 to 8 letter business word in a fixed number of tries.
 * Each guess marks every letter as correct (right spot), present (elsewhere
 * in the word) or absent.
 */

export type LetterMark = 'correct' | 'present' | 'absent';

export interface BizWordPuzzle extends PuzzleBase {
  gameType: 'bizword';
  /** Upper-case A-Z only, 5 to 8 letters. */
  answer: string;
  /** Written clues, vague first. Generated letter clues are added after these (see allHints). */
  hints: string[];
  maxGuesses?: number;
}

export interface EvaluatedGuess {
  word: string;
  marks: LetterMark[];
}

export interface BizWordState extends GameStateBase {
  gameType: 'bizword';
  guesses: EvaluatedGuess[];
  maxGuesses: number;
  wordLength: number;
}

export type BizWordMove = { type: 'guess'; word: string };

export const DEFAULT_MAX_GUESSES = 6;
export const MIN_LENGTH = 5;
export const MAX_LENGTH = 8;
/** Every puzzle offers at least this many hints. */
export const MIN_HINTS = 10;

const DIFFICULTY_MULTIPLIER = { easy: 1, medium: 1.5, hard: 2 } as const;
export const HINT_PENALTY = 3;

/**
 * Marks a guess against the answer. Handles repeated letters the standard way:
 * exact matches are claimed first, then "present" marks use up the remaining
 * copies of each letter left to right.
 */
export function evaluateGuess(guess: string, answer: string): LetterMark[] {
  if (guess.length !== answer.length) {
    throw new Error('Guess and answer must be the same length');
  }
  const marks: LetterMark[] = new Array(guess.length).fill('absent');
  const remaining = new Map<string, number>();

  for (let i = 0; i < answer.length; i++) {
    const a = answer[i]!;
    if (guess[i] === a) {
      marks[i] = 'correct';
    } else {
      remaining.set(a, (remaining.get(a) ?? 0) + 1);
    }
  }
  for (let i = 0; i < guess.length; i++) {
    if (marks[i] === 'correct') continue;
    const g = guess[i]!;
    const left = remaining.get(g) ?? 0;
    if (left > 0) {
      marks[i] = 'present';
      remaining.set(g, left - 1);
    }
  }
  return marks;
}

/** Best known mark per letter, for colouring the on-screen keyboard. */
export function keyboardMarks(guesses: EvaluatedGuess[]): Record<string, LetterMark> {
  const rank: Record<LetterMark, number> = { absent: 0, present: 1, correct: 2 };
  const result: Record<string, LetterMark> = {};
  for (const g of guesses) {
    g.marks.forEach((mark, i) => {
      const letter = g.word[i]!;
      const prev = result[letter];
      if (!prev || rank[mark] > rank[prev]) result[letter] = mark;
    });
  }
  return result;
}

/** A written hint shorter than this ("Marketing", "Stock exchange") names a topic but gives nothing to work with. */
export const MIN_HINT_WORDS = 5;

const REGION_NAMES: Record<string, string> = {
  IN: 'India',
  AU: 'Australia',
  US: 'the United States',
  GB: 'the United Kingdom',
};

const SECTOR_NAMES: Record<Exclude<Sector, 'General'>, string> = {
  Technology: 'technology',
  Finance: 'banking and finance',
  Retail: 'shops and online stores',
  Energy: 'energy, such as oil, gas and power',
  Automotive: 'cars and other vehicles',
  Telecom: 'phones and mobile networks',
  Consumer: 'goods and food that people buy every day',
  Media: 'media and entertainment',
  Industrials: 'factories, transport and trade',
  Healthcare: 'health and medicine',
};

/**
 * All hints for a puzzle, vague first: the written clues, then generated ones
 * (type, sector, where it's known, vowels, repeats, first and last letter, then
 * single letters). Generated letter hints never reveal the whole word: at
 * least one letter always stays hidden.
 */
export function allHints(p: BizWordPuzzle): string[] {
  const a = p.answer;
  const n = a.length;
  const vowels = a.split('').filter((c) => 'AEIOU'.includes(c)).length;
  const repeats = new Set(a).size < n;
  const places = p.regions.filter((r) => r !== 'GLOBAL').map((r) => REGION_NAMES[r] ?? r);
  const hints = [
    ...p.hints,
    p.category === 'companies' ? 'It is the name of a company or brand' : 'It is a business word, not the name of a company',
    p.sector === 'General' ? 'You could hear it in any kind of business' : `${p.category === 'companies' ? 'It does business in' : 'You hear it most in'} ${SECTOR_NAMES[p.sector]}`,
    places.length ? `Best known in ${places.join(' and ')}` : 'Used by businesses worldwide',
    `It has ${vowels} vowel${vowels === 1 ? '' : 's'} (A, E, I, O, U)`,
    repeats ? 'At least one letter appears more than once' : 'No letter appears twice',
    `It starts with ${a[0]}`,
    `It ends with ${a[n - 1]}`,
  ];
  // Reveal middle letters left to right, keeping the second-to-last hidden.
  for (let i = 1; i <= n - 3; i++) hints.push(`Letter ${i + 1} is ${a[i]}`);
  return [...new Set(hints)];
}

export function normaliseGuess(word: string): string {
  return word.trim().toUpperCase();
}

export const bizWord: GamePlugin<BizWordPuzzle, BizWordState, BizWordMove> = {
  id: 'bizword',
  displayName: 'BizWord',
  description: 'Guess the business word in six tries. Learn a fact every round.',

  start(puzzle, now) {
    return {
      puzzleId: puzzle.id,
      gameType: 'bizword',
      status: 'playing',
      hintsUsed: 0,
      startedAt: now,
      guesses: [],
      maxGuesses: puzzle.maxGuesses ?? DEFAULT_MAX_GUESSES,
      wordLength: puzzle.answer.length,
    };
  },

  applyMove(state, puzzle, move, now) {
    if (state.status !== 'playing') return { ok: false, error: 'This round is over' };
    const word = normaliseGuess(move.word);
    if (word.length !== state.wordLength) {
      return { ok: false, error: `Enter ${state.wordLength} letters` };
    }
    if (!/^[A-Z]+$/.test(word)) return { ok: false, error: 'Letters A to Z only' };
    if (state.guesses.some((g) => g.word === word)) {
      return { ok: false, error: 'You already tried that word' };
    }

    const marks = evaluateGuess(word, puzzle.answer);
    const guesses = [...state.guesses, { word, marks }];
    const won = word === puzzle.answer;
    const lost = !won && guesses.length >= state.maxGuesses;
    return {
      ok: true,
      state: {
        ...state,
        guesses,
        status: won ? 'won' : lost ? 'lost' : 'playing',
        finishedAt: won || lost ? now : undefined,
      },
    };
  },

  useHint(state, puzzle) {
    const hints = allHints(puzzle);
    if (state.status !== 'playing' || state.hintsUsed >= hints.length) {
      return { state, hint: null };
    }
    const hint = hints[state.hintsUsed] ?? null;
    return { state: { ...state, hintsUsed: state.hintsUsed + 1 }, hint };
  },

  score(state, puzzle): ScoreBreakdown {
    if (state.status !== 'won') return { base: 0, speedBonus: 0, hintPenalty: 0, total: 0 };
    const triesLeft = state.maxGuesses - state.guesses.length + 1;
    const base = Math.round(10 * triesLeft * DIFFICULTY_MULTIPLIER[puzzle.difficulty]);
    const seconds = ((state.finishedAt ?? state.startedAt) - state.startedAt) / 1000;
    const speedBonus = seconds < 60 ? 10 : seconds < 180 ? 5 : 0;
    const hintPenalty = state.hintsUsed * HINT_PENALTY;
    const total = Math.max(0, base + speedBonus - hintPenalty);
    return { base, speedBonus, hintPenalty, total };
  },

  log: (state) => state.guesses.map((g) => g.word),

  validatePuzzle(p) {
    const errors: string[] = [];
    if (!/^[A-Z]+$/.test(p.answer)) errors.push(`${p.id}: answer must be A-Z upper case`);
    if (p.answer.length < MIN_LENGTH || p.answer.length > MAX_LENGTH) {
      errors.push(`${p.id}: answer must be ${MIN_LENGTH}-${MAX_LENGTH} letters`);
    }
    if (p.hints.length < 1) errors.push(`${p.id}: needs at least one hint`);
    if (p.hints.some((h) => h.toUpperCase().includes(p.answer))) {
      errors.push(`${p.id}: a hint gives away the answer`);
    }
    for (const h of p.hints) {
      if (h.trim().split(/\s+/).length < MIN_HINT_WORDS) errors.push(`${p.id}: the hint “${h}” is too short to help. Write at least ${MIN_HINT_WORDS} words`);
    }
    if (allHints(p).length < MIN_HINTS) errors.push(`${p.id}: fewer than ${MIN_HINTS} hints`);
    if (!p.fact.trim()) errors.push(`${p.id}: needs a fact`);
    if (p.regions.length === 0) errors.push(`${p.id}: needs at least one region`);
    return errors;
  },
};
