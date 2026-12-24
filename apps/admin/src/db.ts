import { getGame, type GameType, type LogoArt, type PuzzleBase } from '@bizquest/game-engine';
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const configured = !!url && !!key;
export const appEnv = (import.meta.env.VITE_APP_ENV as string | undefined) ?? 'local';

/**
 * Talks to Supabase with the public key and the signed-in admin's session. The
 * database decides what an admin may do, so this page holds no secrets.
 */
export const db = createClient(url || 'http://localhost', key || 'missing');

export const GAMES: { id: GameType; name: string }[] = [
  { id: 'bizword', name: 'BizWord' },
  { id: 'quiz', name: 'Business Quiz' },
  { id: 'logos', name: 'Logo Guess' },
  { id: 'gridswap', name: 'Grid Swap' },
];
export const ID_PREFIX: Record<GameType, string> = { bizword: 'bw', quiz: 'qz', logos: 'lg', gridswap: 'gs' };

/** Each game's own fields. Which ones are used depends on game_type. */
export interface Payload {
  answer?: string;
  hints?: string[];
  maxGuesses?: number;
  question?: string;
  options?: string[];
  colors?: string[];
  clues?: string[];
  logo?: LogoArt;
  words?: string[];
  start?: string;
}

/** The fields shared by a live puzzle and a draft. */
export interface Content {
  game_type: GameType;
  regions: PuzzleBase['regions'];
  category: PuzzleBase['category'];
  sector: PuzzleBase['sector'];
  difficulty: PuzzleBase['difficulty'];
  fact: string;
  payload: Payload;
  source_url: string | null;
}

export interface Puzzle extends Content {
  id: string;
  active: boolean;
}

export interface Candidate extends Content {
  id: string;
  status: 'pending' | 'approved' | 'rejected';
  news_note: string | null;
  created_at: string;
}

export interface FeedRun {
  id: string;
  region: string;
  drafted: number;
  dropped: number;
  report: string | null;
  error: string | null;
  created_at: string;
}

const EMPTY_PAYLOAD: Record<GameType, Payload> = {
  bizword: { answer: '', hints: ['', '', ''], maxGuesses: 6 },
  quiz: { question: '', answer: '', options: ['', '', '', ''] },
  logos: { answer: '', options: ['', '', '', '', '', ''], colors: ['#000000', '#FFFFFF'], clues: ['', '', ''] },
  gridswap: {}, // made by packages/game-engine/scripts/generate-grids.ts
};

export const empty = (game_type: GameType): Content => ({
  game_type,
  regions: ['GLOBAL'],
  category: 'companies',
  sector: 'General',
  difficulty: 'easy',
  fact: '',
  payload: EMPTY_PAYLOAD[game_type],
  source_url: null,
});

/** The options apart from the right answer. */
export function wrongOptions(p: Payload): string[] {
  const options = [...(p.options ?? [])];
  const at = options.indexOf(p.answer ?? '');
  if (at >= 0) options.splice(at, 1);
  return options;
}

/** What to call a puzzle in lists and buttons. */
export const label = (c: Content) => c.payload.question ?? c.payload.answer ?? c.payload.words?.join(', ') ?? '';

function tidy({ game_type, payload: p }: Content): Payload {
  const lines = (list?: string[]) => (list ?? []).map((x) => x.trim()).filter(Boolean);
  const answer = p.answer?.trim() ?? '';
  switch (game_type) {
    case 'bizword':
      return { ...p, answer: answer.toUpperCase(), hints: lines(p.hints) };
    case 'quiz':
      return { ...p, question: p.question?.trim(), answer, options: [answer, ...lines(wrongOptions(p))] };
    case 'logos':
      return { ...p, answer, options: [answer, ...lines(wrongOptions(p))], clues: lines(p.clues) };
    case 'gridswap':
      return p;
  }
}

/** Only the editable fields, tidied for saving. A puzzle never changes game. */
export function toRow(c: Content): Omit<Content, 'game_type'> {
  return {
    regions: c.regions,
    category: c.category,
    sector: c.sector,
    difficulty: c.difficulty,
    fact: c.fact.trim(),
    payload: tidy(c),
    source_url: c.source_url?.trim() || null,
  };
}

/** What would stop this going live, from the same rules the game uses. */
export function problems(c: Content): string[] {
  const row = toRow(c);
  const found = getGame(c.game_type)
    .validatePuzzle({ id: 'x', gameType: c.game_type, ...row, ...row.payload })
    .map((p) => p.replace(/^x: /, ''));
  if (row.source_url && !/^https?:\/\//.test(row.source_url)) found.push('the source must start with http:// or https://');
  return found;
}

export function unwrap<T>(r: { data: T; error: { message: string; code?: string } | null }): T {
  if (r.error) throw new Error(r.error.code === '23505' ? 'That puzzle already exists' : r.error.message);
  return r.data;
}

/** Supabase returns at most 1000 rows per request. */
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const next = (unwrap(await page(rows.length, rows.length + 999)) ?? []) as T[];
    rows.push(...next);
    if (next.length < 1000) return rows;
  }
}

export const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
