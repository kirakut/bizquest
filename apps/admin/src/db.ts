import { bizWord, type BizWordPuzzle } from '@bizquest/game-engine';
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

/** The fields shared by a live puzzle and a draft. */
export interface Content {
  regions: BizWordPuzzle['regions'];
  category: BizWordPuzzle['category'];
  sector: BizWordPuzzle['sector'];
  difficulty: BizWordPuzzle['difficulty'];
  fact: string;
  payload: { answer: string; hints: string[]; maxGuesses?: number };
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

export const EMPTY: Content = {
  regions: ['GLOBAL'],
  category: 'companies',
  sector: 'General',
  difficulty: 'easy',
  fact: '',
  payload: { answer: '', hints: ['', '', ''], maxGuesses: 6 },
  source_url: null,
};

/** Only the editable fields, tidied for saving. */
export function toRow(c: Content): Content {
  return {
    regions: c.regions,
    category: c.category,
    sector: c.sector,
    difficulty: c.difficulty,
    fact: c.fact.trim(),
    payload: { ...c.payload, answer: c.payload.answer.trim().toUpperCase(), hints: c.payload.hints.map((h) => h.trim()).filter(Boolean) },
    source_url: c.source_url?.trim() || null,
  };
}

/** What would stop this going live, from the same rules the game uses. */
export function problems(c: Content): string[] {
  const row = toRow(c);
  const found = bizWord
    .validatePuzzle({ id: 'x', gameType: 'bizword', ...row, answer: row.payload.answer, hints: row.payload.hints })
    .map((p) => p.replace(/^x: /, ''));
  if (row.source_url && !/^https?:\/\//.test(row.source_url)) found.push('the source must start with http:// or https://');
  return found;
}

export function unwrap<T>(r: { data: T; error: { message: string; code?: string } | null }): T {
  if (r.error) throw new Error(r.error.code === '23505' ? 'That answer is already used' : r.error.message);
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
