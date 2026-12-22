import { hashString } from '../../content/selection';
import type { GamePlugin, GameStateBase, PuzzleBase } from '../../types';

/** Business Quiz: one question, four options, one try. */
export interface QuizPuzzle extends PuzzleBase {
  gameType: 'quiz';
  question: string;
  /** Four different options, including the answer. Shown in shuffled order (see shuffled). */
  options: string[];
  answer: string;
}

export interface QuizState extends GameStateBase {
  gameType: 'quiz';
  chosen: string | null;
}
export type QuizMove = { type: 'answer'; option: string };

const MULTIPLIER = { easy: 1, medium: 1.5, hard: 2 } as const;
export const FIFTY_FIFTY_PENALTY = 10;

/** The same shuffled order on every phone, so the written order never gives the answer away. */
export function shuffled(p: { id: string; options: string[] }): string[] {
  return [...p.options].sort((a, b) => hashString(p.id + a) - hashString(p.id + b));
}

/** The two wrong options that 50:50 takes away. */
export function fiftyFifty(p: QuizPuzzle): string[] {
  return shuffled(p).filter((o) => o !== p.answer).slice(0, 2);
}

export const quiz: GamePlugin<QuizPuzzle, QuizState, QuizMove> = {
  id: 'quiz',
  displayName: 'Business Quiz',
  description: 'Quick-fire business questions. One try each.',
  start: (p, now) => ({ puzzleId: p.id, gameType: 'quiz', status: 'playing', hintsUsed: 0, startedAt: now, chosen: null }),
  applyMove(state, p, move, now) {
    if (state.status !== 'playing') return { ok: false, error: 'This round is over' };
    if (!p.options.includes(move.option)) return { ok: false, error: 'Pick one of the options' };
    return { ok: true, state: { ...state, chosen: move.option, status: move.option === p.answer ? 'won' : 'lost', finishedAt: now } };
  },
  useHint(state, p) {
    if (state.status !== 'playing' || state.hintsUsed > 0) return { state, hint: null };
    return { state: { ...state, hintsUsed: 1 }, hint: `Not ${fiftyFifty(p).join(' or ')}` };
  },
  score(state, p) {
    if (state.status !== 'won') return { base: 0, speedBonus: 0, hintPenalty: 0, total: 0 };
    const base = 20 * MULTIPLIER[p.difficulty];
    const seconds = ((state.finishedAt ?? state.startedAt) - state.startedAt) / 1000;
    const speedBonus = seconds < 10 ? 10 : seconds < 20 ? 5 : 0;
    const hintPenalty = state.hintsUsed * FIFTY_FIFTY_PENALTY;
    return { base, speedBonus, hintPenalty, total: Math.max(0, base + speedBonus - hintPenalty) };
  },
  log: (state) => (state.chosen === null ? [] : [state.chosen]),
  validatePuzzle(p) {
    const errors: string[] = [];
    if (!p.question.trim()) errors.push(`${p.id}: needs a question`);
    if (p.options.length !== 4 || new Set(p.options.map((o) => o.trim().toLowerCase())).size !== 4 || p.options.some((o) => !o.trim())) {
      errors.push(`${p.id}: needs four different options`);
    }
    if (!p.options.includes(p.answer)) errors.push(`${p.id}: the answer must be one of the options`);
    if (!p.fact.trim()) errors.push(`${p.id}: needs a fact`);
    if (p.regions.length === 0) errors.push(`${p.id}: needs at least one region`);
    return errors;
  },
};
