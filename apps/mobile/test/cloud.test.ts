/**
 * Plays through the app's Supabase backend against a running Supabase:
 *   npm run db:start && npm run test:cloud
 * It creates players and content, so only point it at a local or CI database.
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WORLD, allScopes, bizWord, countriesInScope, countryScope, dayKey, scopeKey, type BizWordPuzzle } from '@bizquest/game-engine';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { SupabaseBackend } from '../src/services/supabase/supabaseBackend';

const URL_ = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY ?? '';
const SECRET = process.env.SUPABASE_SECRET_KEY ?? '';
const DB = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
if (!KEY || !SECRET) throw new Error('Set SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY (printed by: npx supabase status)');
if (!/127\.0\.0\.1|localhost/.test(URL_)) throw new Error('These tests write data. Use a local Supabase only.');

const run = Date.now().toString(36).slice(-6);
const sql = new pg.Client({ connectionString: DB });

/** A separate phone: its own storage and its own signed-in session. */
async function phone(): Promise<SupabaseBackend> {
  vi.resetModules();
  const { SupabaseBackend } = await import('../src/services/supabase/supabaseBackend');
  return new SupabaseBackend(URL_, KEY);
}
const account = (name: string, region: 'IN' | 'AU' = 'AU') => ({
  email: `${name}_${run}@example.com`, password: 'puzzles123', phone: '+61 412 345 678', username: `${name}_${run}`, region,
});

let asha: SupabaseBackend;
let ben: SupabaseBackend;
let bank: BizWordPuzzle[];

beforeAll(async () => {
  await sql.connect();
  asha = await phone();
  ben = await phone();
  await asha.signUp(account('asha', 'IN'));
  await ben.signUp(account('ben'));
  bank = await asha.puzzles();
});
afterAll(() => sql.end());

describe('accounts', () => {
  it('keeps the profile and signs back in', async () => {
    expect(await asha.currentUser()).toMatchObject({ username: `asha_${run}`, region: 'IN', phone: '+61412345678' });
    const other = await phone();
    expect((await other.signIn(`ASHA_${run}@example.com`, 'puzzles123')).username).toBe(`asha_${run}`);
    await other.signOut();
    expect(await other.currentUser()).toBeNull();
    expect(await asha.currentUser()).not.toBeNull();
  });
  it('explains what went wrong', async () => {
    const other = await phone();
    await expect(other.signIn(`asha_${run}@example.com`, 'wrong1234')).rejects.toThrow('Email or password is wrong');
    await expect(other.signUp({ ...account('new'), username: `ASHA_${run}` })).rejects.toThrow('That username is taken');
    await expect(ben.updateProfile({ username: `asha_${run}` })).rejects.toThrow('That username is taken');
  });
});

describe('puzzles and scores', () => {
  it('knows the same regions as the game engine', async () => {
    const { rows } = await sql.query('select key, countries from public.scopes order by key');
    const engine = allScopes().flatMap((g) => g.scopes).map((s) => ({ key: scopeKey(s), countries: countriesInScope(s) }));
    expect(rows.map((r) => ({ key: r.key, countries: [...r.countries].sort() }))).toEqual(
      engine.map((s) => ({ ...s, countries: [...s.countries].sort() })).sort((a, b) => (a.key < b.key ? -1 : 1)),
    );
  });

  it('gives everyone in a region the same daily, once', async () => {
    const day = dayKey(new Date(), 'IN');
    const puzzle = await asha.dailyPuzzle(countryScope('IN'), day);
    expect((await asha.dailyPuzzle(countryScope('IN'), day)).id).toBe(puzzle.id);
    const played = { gameType: 'bizword', puzzleId: puzzle.id, mode: 'daily' as const, dayKey: day, won: true, words: [puzzle.answer], hintsUsed: 1, points: 9999, durationMs: 70_000 };
    const saved = await asha.recordResult(played);
    expect(saved.points).toBeLessThan(200); // the server's number, not the 9999 we sent
    await expect(asha.recordResult(played)).rejects.toThrow('already played');
    expect((await asha.dailyResult(day, 'bizword'))?.id).toBe(saved.id);
    expect(await asha.stats()).toMatchObject({ totalPoints: saved.points, played: 1, won: 1, currentStreak: 1 });
    expect(await ben.dailyResult(dayKey(new Date(), 'AU'), 'bizword')).toBeNull();
    const board = await ben.leaderboard({ countries: ['IN'] }, 200);
    expect(board.find((r) => r.username === `asha_${run}`)?.points).toBe(saved.points);
  });

  it('scores exactly like the game engine', async () => {
    for (let i = 0; i < 40; i++) {
      const puzzle = bank[(i * 7) % bank.length]!;
      const wrong = i % 7; // 0 to 5 wrong guesses then a win, or 6 wrong
      const words = Array.from({ length: wrong }, (_, n) => String.fromCharCode(65 + n).repeat(puzzle.answer.length));
      if (wrong < 6) words.push(puzzle.answer);
      const durationMs = [1000, 59_999, 60_000, 179_999, 180_000][i % 5]!;
      let state = bizWord.start(puzzle, 0);
      for (let h = 0; h < i % 4; h++) state = bizWord.useHint(state, puzzle).state;
      for (const word of words) {
        const move = bizWord.applyMove(state, puzzle, { type: 'guess', word }, durationMs);
        if (!move.ok) throw new Error(move.error);
        state = move.state;
      }
      const saved = await ben.recordResult({ gameType: 'bizword', puzzleId: puzzle.id, mode: 'practice', won: true, words, hintsUsed: state.hintsUsed, points: 0, durationMs });
      expect([saved.won, saved.points, saved.guesses], `${puzzle.answer} round ${i}`).toEqual([state.status === 'won', bizWord.score(state, puzzle).total, words.length]);
    }
  });
});

describe('online duels', () => {
  const play = (b: SupabaseBackend, id: string, p: BizWordPuzzle, wrong = 0) =>
    b.online.submit(id, [...Array.from({ length: wrong }, (_, n) => String.fromCharCode(65 + n).repeat(p.answer.length)), p.answer], 0);

  it('plays a duel between two phones', async () => {
    const made = await asha.online.create('compete', WORLD, { length: 6 });
    expect(made).toMatchObject({ status: 'waiting', puzzle: null });
    await expect(asha.online.start(made.id)).rejects.toThrow('Wait for a friend');
    await expect(ben.online.get(made.id)).rejects.toThrow('not in this match');
    await expect(ben.online.join('ZZZZZZ')).rejects.toThrow('No open duel');
    await ben.online.join(made.code.toLowerCase());
    await expect(ben.online.start(made.id)).rejects.toThrow('Only the host');
    const puzzle = (await asha.online.start(made.id)).puzzle!;
    expect(puzzle.answer).toHaveLength(6);

    await play(asha, made.id, puzzle);
    const bens = await ben.online.get(made.id);
    expect(bens.players.map((p) => [p.done, p.points])).toEqual([[true, null], [false, null]]); // no peeking
    await expect(play(asha, made.id, puzzle)).rejects.toThrow('already played');
    const before = (await asha.stats()).played;
    const end = await play(ben, made.id, puzzle, 2);
    expect(end.status).toBe('finished');
    expect(end.players[0]!.points).toBeGreaterThan(end.players[1]!.points!);
    expect((await asha.stats()).played).toBe(before + 1);
  });

  it('lets a player leave without spoiling it for the other', async () => {
    const made = await ben.online.create('compete', WORLD, {});
    await asha.online.join(made.code);
    const puzzle = (await ben.online.start(made.id)).puzzle!;
    await asha.online.leave(made.id);
    expect(await play(ben, made.id, puzzle)).toMatchObject({ status: 'finished', players: [{ forfeited: false }, { forfeited: true, points: 0 }] });
  });

  it('closes the lobby when the host leaves, and counts out players who vanish', async () => {
    const lobby = await asha.online.create('collaborate', WORLD, {});
    await ben.online.join(lobby.code);
    await asha.online.leave(lobby.id);
    expect((await ben.online.get(lobby.id)).status).toBe('cancelled');

    const made = await asha.online.create('compete', WORLD, {});
    await ben.online.join(made.code);
    await play(asha, made.id, (await asha.online.start(made.id)).puzzle!);
    await sql.query(`update public.matches set started_at = now() - interval '31 minutes' where id = $1`, [made.id]);
    expect(await asha.online.get(made.id)).toMatchObject({ status: 'finished', players: [{ forfeited: false }, { forfeited: true }] });
  });
});

describe('content feed', () => {
  it('queues drafts, and only an approved one reaches players', async () => {
    const feed = fileURLToPath(new URL('../../../packages/content-feed', import.meta.url));
    const { ANTHROPIC_API_KEY: _unused, ...env } = process.env;
    const out = execFileSync('npx', ['tsx', 'src/run.ts', '--file', 'samples/starter.json'], {
      cwd: feed, encoding: 'utf8', env: { ...env, SUPABASE_URL: URL_, SUPABASE_SECRET_KEY: SECRET },
    });
    expect(out).toMatch(/AU.*drafts to review/);
    expect(out).toMatch(/scheduled for the next 28 days/);

    const admin = createClient(URL_, KEY, { auth: { persistSession: false } });
    const { data } = await admin.auth.signInWithPassword({ email: `ben_${run}@example.com`, password: 'puzzles123' });
    expect((await admin.from('puzzle_candidates').select('id')).data).toEqual([]); // players see no drafts
    await sql.query('insert into public.admins (user_id) values ($1)', [data.user!.id]);

    const queue = (await admin.from('puzzle_candidates').select('*').eq('status', 'pending')).data!;
    const draft = queue[0]!;
    const answer = draft.payload.answer as string;
    expect((await asha.puzzles()).some((p) => p.answer === answer)).toBe(false);
    const edited = await admin.from('puzzle_candidates').update({ fact: 'Edited by a person.' }).eq('id', draft.id);
    expect(edited.error).toBeNull();
    expect((await admin.rpc('review_candidate', { p_id: draft.id, p_approve: true })).error).toBeNull();
    expect((await asha.puzzles()).find((p) => p.answer === answer)?.fact).toBe('Edited by a person.');

    // The admin page can also swap a scheduled day.
    const day = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const swap = await admin.from('daily_puzzles').upsert({ day, scope: 'world', game_type: 'bizword', puzzle_id: bank[0]!.id });
    expect(swap.error).toBeNull();
    await sql.query('delete from public.admins where user_id = $1', [data.user!.id]);
  });
});
