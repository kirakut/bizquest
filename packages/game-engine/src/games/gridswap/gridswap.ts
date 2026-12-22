import type { GamePlugin, GameStateBase, PuzzleBase } from '../../types';
import { evaluateGuess, type LetterMark } from '../bizword/bizword';

/**
 * Grid Swap: six five-letter words woven into a 5x5 grid with four holes.
 * Swap letters until every word is right. Cells are numbered 0 to 24 by row:
 *
 *    0  1  2  3  4
 *    5  .  7  .  9
 *   10 11 12 13 14
 *   15  . 17  . 19
 *   20 21 22 23 24
 */
export interface GridPuzzle extends PuzzleBase {
  gameType: 'gridswap';
  /** Three across (top to bottom), then three down (left to right). */
  words: string[];
  /** The mixed-up grid: 25 characters, with '.' for holes. */
  start: string;
}

export interface GridState extends GameStateBase {
  gameType: 'gridswap';
  cells: string;
  swaps: string[];
}
export type GridMove = { type: 'swap'; a: number; b: number };

export const HOLES = [6, 8, 16, 18];
export const MAX_SWAPS = 15;
export const LETTER_PENALTY = 5;
export const MAX_LETTER_HINTS = 3;
const MULTIPLIER = { easy: 1, medium: 1.5, hard: 2 } as const;

/** Cell numbers of each word, in the order of GridPuzzle.words. */
export const LINES: number[][] = [
  [0, 1, 2, 3, 4], [10, 11, 12, 13, 14], [20, 21, 22, 23, 24],
  [0, 5, 10, 15, 20], [2, 7, 12, 17, 22], [4, 9, 14, 19, 24],
];

/** The finished grid, or null if the words don't fit together. */
export function weave(words: string[]): string | null {
  const cells: string[] = new Array(25).fill('.');
  for (const [w, line] of LINES.entries()) {
    for (const [i, cell] of line.entries()) {
      const letter = words[w]?.[i];
      if (!letter || (cells[cell] !== '.' && cells[cell] !== letter)) return null;
      cells[cell] = letter;
    }
  }
  return cells.join('');
}

function swapCells(cells: string, a: number, b: number): string {
  const next = cells.split('');
  [next[a], next[b]] = [next[b]!, next[a]!];
  return next.join('');
}

/** Green for the right place, yellow for "in this word, elsewhere". A cell in two words takes the better mark. */
export function gridMarks(cells: string, p: GridPuzzle): (LetterMark | null)[] {
  const marks: (LetterMark | null)[] = new Array(25).fill(null);
  const rank = { absent: 0, present: 1, correct: 2 };
  LINES.forEach((line, w) => {
    evaluateGuess(line.map((c) => cells[c]).join(''), p.words[w]!).forEach((mark, i) => {
      const cell = line[i]!;
      const old = marks[cell];
      if (!old || rank[mark] > rank[old]) marks[cell] = mark;
    });
  });
  return marks;
}

export const gridSwap: GamePlugin<GridPuzzle, GridState, GridMove> = {
  id: 'gridswap',
  displayName: 'Grid Swap',
  description: 'Swap letters to fix a grid of six words.',
  start: (p, now) => ({ puzzleId: p.id, gameType: 'gridswap', status: 'playing', hintsUsed: 0, startedAt: now, cells: p.start, swaps: [] }),
  applyMove(state, p, { a, b }, now) {
    if (state.status !== 'playing') return { ok: false, error: 'This round is over' };
    const solution = weave(p.words)!;
    const usable = (c: number) => Number.isInteger(c) && c >= 0 && c < 25 && !HOLES.includes(c) && state.cells[c] !== solution[c];
    if (a === b || !usable(a) || !usable(b)) return { ok: false, error: 'Pick two letters that aren\u2019t green yet' };
    const cells = swapCells(state.cells, a, b);
    const swaps = [...state.swaps, `${a}-${b}`];
    const won = cells === solution;
    const over = won || swaps.length >= MAX_SWAPS;
    return { ok: true, state: { ...state, cells, swaps, status: won ? 'won' : over ? 'lost' : 'playing', finishedAt: over ? now : undefined } };
  },
  useHint(state, p) {
    if (state.status !== 'playing' || state.hintsUsed >= MAX_LETTER_HINTS) return { state, hint: null };
    const solution = weave(p.words)!;
    const wrong = [...solution].map((_, i) => i).filter((i) => state.cells[i] !== solution[i]);
    const cell = wrong[Math.min(state.hintsUsed, wrong.length - 1)]!;
    return {
      state: { ...state, hintsUsed: state.hintsUsed + 1 },
      hint: `Row ${Math.floor(cell / 5) + 1}, column ${(cell % 5) + 1} should be ${solution[cell]}`,
    };
  },
  score(state, p) {
    if (state.status !== 'won') return { base: 0, speedBonus: 0, hintPenalty: 0, total: 0 };
    // Every grid can be solved in 10 swaps, so 5 left over is a perfect round.
    const base = 10 * (1 + Math.min(5, MAX_SWAPS - state.swaps.length)) * MULTIPLIER[p.difficulty];
    const seconds = ((state.finishedAt ?? state.startedAt) - state.startedAt) / 1000;
    const speedBonus = seconds < 120 ? 10 : seconds < 300 ? 5 : 0;
    const hintPenalty = state.hintsUsed * LETTER_PENALTY;
    return { base, speedBonus, hintPenalty, total: Math.max(0, base + speedBonus - hintPenalty) };
  },
  log: (state) => state.swaps,
  validatePuzzle(p) {
    const errors: string[] = [];
    const solution = p.words.length === 6 && p.words.every((w) => /^[A-Z]{5}$/.test(w)) ? weave(p.words) : null;
    if (!solution) errors.push(`${p.id}: the six words must be five letters each and cross correctly`);
    else {
      if ([...p.start].sort().join('') !== [...solution].sort().join('') || HOLES.some((h) => p.start[h] !== '.')) errors.push(`${p.id}: the mixed-up grid must use the same letters`);
      if (p.start === solution) errors.push(`${p.id}: the grid is already solved`);
    }
    if (new Set(p.words).size !== p.words.length) errors.push(`${p.id}: words must be different`);
    if (!p.fact.trim()) errors.push(`${p.id}: needs a fact`);
    if (p.regions.length === 0) errors.push(`${p.id}: needs at least one region`);
    return errors;
  },
};
