/**
 * Core contracts shared by every BizQuest game.
 *
 * A "game type" (BizWord today; Waffle-style grids, logo quizzes and
 * multiple-choice quizzes later) is a plugin that implements GamePlugin.
 * Everything above the plugin (scoring, matches, leaderboards, the server)
 * only talks to this interface, so adding a game never touches the rest.
 */

import type { ContinentCode } from './geography/scope';

/** ISO 3166-1 alpha-2 codes for the launch markets, plus GLOBAL content. */
export type RegionCode = 'IN' | 'AU' | 'US' | 'GB' | 'GLOBAL';

export type Sector =
  | 'Technology'
  | 'Finance'
  | 'Retail'
  | 'Energy'
  | 'Automotive'
  | 'Telecom'
  | 'Consumer'
  | 'Industrials'
  | 'Healthcare'
  | 'Media'
  | 'General';

export type Difficulty = 'easy' | 'medium' | 'hard';

/** What a puzzle is about. Shared by every game type so players can pick a topic. */
export type Category = 'companies' | 'markets' | 'ideas' | 'basics';

export const CATEGORIES: { code: Category; name: string; blurb: string }[] = [
  { code: 'companies', name: 'Companies', blurb: 'Famous companies and brands' },
  { code: 'markets', name: 'Markets & money', blurb: 'Stocks, banking, currencies and investing' },
  { code: 'ideas', name: 'Business ideas', blurb: 'Strategy, start-ups and how markets work' },
  { code: 'basics', name: 'Business basics', blurb: 'Accounting, finance and running a business' },
];

export const SECTORS: Sector[] = [
  'Technology', 'Finance', 'Retail', 'Energy', 'Automotive', 'Telecom', 'Consumer', 'Industrials', 'Healthcare', 'Media', 'General',
];

/** Fields every puzzle has, whatever the game type. */
export interface PuzzleBase {
  id: string;
  gameType: string;
  regions: RegionCode[];
  category: Category;
  sector: Sector;
  difficulty: Difficulty;
  /** Shown after the round: the "learn something" fact card. */
  fact: string;
  /** Where a brand comes from, for the “only from here” choice. Country tags are enough for the rest. */
  home?: ContinentCode;
}

export type GameStatus = 'playing' | 'won' | 'lost' | 'abandoned';

/** Fields every in-progress game state has. */
export interface GameStateBase {
  puzzleId: string;
  gameType: string;
  status: GameStatus;
  hintsUsed: number;
  startedAt: number;
  finishedAt?: number;
}

export interface ScoreBreakdown {
  base: number;
  speedBonus: number;
  hintPenalty: number;
  total: number;
}

export type MoveResult<TState> =
  | { ok: true; state: TState }
  | { ok: false; error: string };

export interface GamePlugin<TPuzzle extends PuzzleBase, TState extends GameStateBase, TMove> {
  /** Stable id stored in the database, e.g. "bizword". Never rename. */
  id: string;
  displayName: string;
  description: string;
  /** Create a fresh state for a puzzle. */
  start(puzzle: TPuzzle, now: number): TState;
  /** Pure reducer: returns a new state or a validation error. */
  applyMove(state: TState, puzzle: TPuzzle, move: TMove, now: number): MoveResult<TState>;
  /** Reveal the next hint, if any. */
  useHint(state: TState, puzzle: TPuzzle): { state: TState; hint: string | null };
  /** Points for a finished game. Must be deterministic so the server can re-check it. */
  score(state: TState, puzzle: TPuzzle): ScoreBreakdown;
  /** The moves made, as text, in order. The server replays these to work out the points. */
  log(state: TState): string[];
  /** Basic shape checks used by the content validator and the admin tool. */
  validatePuzzle(puzzle: TPuzzle): string[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyGamePlugin = GamePlugin<any, any, any>;
