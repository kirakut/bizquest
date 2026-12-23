import type { GamePlugin, GameStateBase, PuzzleBase } from '../../types';

/**
 * Logo Guess: name the company from its logo. The first clue says what it
 * does. Three tries; each wrong pick (or a hint) reveals the next clue.
 */
export interface LogoArt {
  /** The drawing is this many units wide and high. */
  size: number;
  /** SVG path data. */
  d: string;
  color: string;
  /** Drawn as an outline instead of a filled shape. */
  line?: boolean;
}

export interface LogoPuzzle extends PuzzleBase {
  gameType: 'logos';
  answer: string;
  /** Six different companies, including the answer. */
  options: string[];
  /** Two to four brand colours as #RRGGBB. */
  colors: string[];
  /** The logo. Without one the game falls back to showing the colours. */
  logo?: LogoArt;
  /** Exactly three, vague first. */
  clues: string[];
}

export interface LogoState extends GameStateBase {
  gameType: 'logos';
  picks: string[];
}
export type LogoMove = { type: 'pick'; option: string };

export const LOGO_TRIES = 3;
export const CLUE_PENALTY = 5;
const MULTIPLIER = { easy: 1, medium: 1.5, hard: 2 } as const;

export function cluesShown(state: LogoState): number {
  const wrong = state.picks.length - (state.status === 'won' ? 1 : 0);
  return Math.min(3, 1 + state.hintsUsed + wrong);
}

export const logoGuess: GamePlugin<LogoPuzzle, LogoState, LogoMove> = {
  id: 'logos',
  displayName: 'Logo Guess',
  description: 'Name the company from its logo.',
  start: (p, now) => ({ puzzleId: p.id, gameType: 'logos', status: 'playing', hintsUsed: 0, startedAt: now, picks: [] }),
  applyMove(state, p, move, now) {
    if (state.status !== 'playing') return { ok: false, error: 'This round is over' };
    if (!p.options.includes(move.option)) return { ok: false, error: 'Pick one of the companies' };
    if (state.picks.includes(move.option)) return { ok: false, error: 'You already tried that one' };
    const picks = [...state.picks, move.option];
    const won = move.option === p.answer;
    const over = won || picks.length >= LOGO_TRIES;
    return { ok: true, state: { ...state, picks, status: won ? 'won' : over ? 'lost' : 'playing', finishedAt: over ? now : undefined } };
  },
  useHint(state, p) {
    const shown = cluesShown(state);
    if (state.status !== 'playing' || shown >= 3) return { state, hint: null };
    return { state: { ...state, hintsUsed: state.hintsUsed + 1 }, hint: p.clues[shown] ?? null };
  },
  score(state, p) {
    if (state.status !== 'won') return { base: 0, speedBonus: 0, hintPenalty: 0, total: 0 };
    const base = 10 * (LOGO_TRIES - state.picks.length + 1) * MULTIPLIER[p.difficulty];
    const seconds = ((state.finishedAt ?? state.startedAt) - state.startedAt) / 1000;
    const speedBonus = seconds < 15 ? 10 : seconds < 30 ? 5 : 0;
    const hintPenalty = state.hintsUsed * CLUE_PENALTY;
    return { base, speedBonus, hintPenalty, total: Math.max(0, base + speedBonus - hintPenalty) };
  },
  log: (state) => state.picks,
  validatePuzzle(p) {
    const errors: string[] = [];
    if (p.options.length !== 6 || new Set(p.options.map((o) => o.trim().toLowerCase())).size !== 6 || p.options.some((o) => !o.trim())) {
      errors.push(`${p.id}: needs six different companies`);
    }
    if (!p.options.includes(p.answer)) errors.push(`${p.id}: the answer must be one of the companies`);
    if (p.colors.length < 2 || p.colors.length > 4 || p.colors.some((c) => !/^#[0-9A-Fa-f]{6}$/.test(c))) errors.push(`${p.id}: needs 2 to 4 colours like #1A2B3C`);
    if (p.clues.length !== 3 || p.clues.some((c) => !c.trim())) errors.push(`${p.id}: needs exactly three clues`);
    if (p.clues.some((c) => c.toLowerCase().includes(p.answer.toLowerCase()))) errors.push(`${p.id}: a clue gives away the answer`);
    if (p.logo && (!/^#[0-9A-Fa-f]{6}$/.test(p.logo.color) || !(p.logo.size > 0) || !/^[MmZzLlHhVvCcSsQqTtAaEe0-9\s,.+-]+$/.test(p.logo.d))) {
      errors.push(`${p.id}: the logo drawing isn’t valid`);
    }
    if (!p.fact.trim()) errors.push(`${p.id}: needs a fact`);
    if (p.regions.length === 0) errors.push(`${p.id}: needs at least one region`);
    return errors;
  },
};
