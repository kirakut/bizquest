/**
 * Plays through the app's Supabase backend against a running Supabase:
 *   npm run db:start && npm run test:cloud
 * It creates players and content, so only point it at a local or CI database.
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  GAME_TYPES, LOGO_TRIES, MAX_SWAPS, PUZZLE_BANK, WORLD, allScopes, bizWord, countriesInScope, countryScope, dayKey, getGame, gridSwap,
  scopeKey, weave, type AnyPuzzle, type BizWordPuzzle, type GameStateBase, type GridPuzzle, type GridState,
} from '@bizquest/game-engine';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { SupabaseBackend } from '../src/services/supabase/supabaseBackend';

const URL_ = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY ?? '';
const SECRET = process.env.SUPABASE_SECRET_KEY ?? '';
/** The local Supabase's fake inbox (Mailpit). */
const MAIL = process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324';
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
let all: AnyPuzzle[];
const words = (puzzles: AnyPuzzle[]) => puzzles.filter((p): p is BizWordPuzzle => p.gameType === 'bizword');

beforeAll(async () => {
  await sql.connect();
  asha = await phone();
  ben = await phone();
  await asha.signUp(account('asha', 'IN'));
  await ben.signUp(account('ben'));
  all = await asha.puzzles();
  bank = words(all);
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
  it('accepts an account added in the Supabase dashboard', async () => {
    const admin = createClient(URL_, SECRET, { auth: { persistSession: false } });
    const email = `dash_${run}@example.com`;
    const { error } = await admin.auth.admin.createUser({ email, password: 'puzzles123', email_confirm: true });
    expect(error).toBeNull();
    const other = await phone();
    expect(await other.signIn(email, 'puzzles123')).toMatchObject({ username: expect.stringMatching(/^player_\d{8}$/), region: 'AU', phone: '' });
    expect((await other.updateProfile({ username: `dash_${run}` })).username).toBe(`dash_${run}`);
  });
  it('resets a forgotten password from the emailed link', async () => {
    const email = `fay_${run}@example.com`;
    const forgetful = await phone();
    await forgetful.signUp(account('fay'));
    await forgetful.signOut();
    await forgetful.passwordReset.request(email);
    const link = await vi.waitFor(async () => {
      const found = (await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json()) as { messages: { ID: string }[] };
      const mail = (await (await fetch(`${MAIL}/api/v1/message/${found.messages[0]!.ID}`)).json()) as { HTML: string };
      return mail.HTML.match(/href="([^"]+)"/)![1]!.replaceAll('&amp;', '&');
    }, { timeout: 10_000, interval: 300 });
    const target = new URL((await fetch(link, { redirect: 'manual' })).headers.get('location')!);
    expect(`${target.protocol}//${target.host}`).toBe('bizquest://reset-password'); // opens the app
    const code = target.searchParams.get('code')!;
    await expect(ben.passwordReset.finish('not-a-code', 'newpuzzle456')).rejects.toThrow('This link has expired');
    await expect(forgetful.passwordReset.finish(code, 'short')).rejects.toThrow('Use at least 8 characters');
    expect((await forgetful.passwordReset.finish(code, 'newpuzzle456')).username).toBe(`fay_${run}`);
    const other = await phone();
    await expect(other.signIn(email, 'puzzles123')).rejects.toThrow('Email or password is wrong');
    expect((await other.signIn(email, 'newpuzzle456')).username).toBe(`fay_${run}`);
  });
  it('lets an admin verify an email and set a password, and nobody else', async () => {
    const service = createClient(URL_, SECRET, { auth: { persistSession: false } });
    const email = `gus_${run}@example.com`;
    expect((await service.auth.admin.createUser({ email, password: 'forgotten1', email_confirm: false })).error).toBeNull();
    const gus = await phone();
    await expect(gus.signIn(email, 'forgotten1')).rejects.toThrow();

    const admin = createClient(URL_, KEY, { auth: { persistSession: false } });
    const { data } = await admin.auth.signInWithPassword({ email: `ben_${run}@example.com`, password: 'puzzles123' });
    expect((await admin.rpc('admin_set_password', { p_email: email, p_password: 'hacked1234' })).error?.message).toBe('Admins only');
    expect((await admin.rpc('admin_find_players', { p_search: '' })).error?.message).toBe('Admins only');
    await sql.query('insert into public.admins (user_id) values ($1)', [data.user!.id]);
    expect((await admin.rpc('admin_set_password', { p_email: email, p_password: 'temporary1' })).data).toMatch(/isn't verified/);
    expect((await admin.rpc('admin_confirm_email', { p_email: email })).error).toBeNull();
    expect((await admin.rpc('admin_find_players', { p_search: email })).data).toMatchObject([{ email, email_verified: true }]);
    await sql.query('delete from public.admins where user_id = $1', [data.user!.id]);

    await gus.signIn(email, 'temporary1');
    await expect(gus.passwordReset.change('short')).rejects.toThrow('Use at least 8 characters');
    await gus.passwordReset.change('myownpass1');
    const other = await phone();
    await expect(other.signIn(email, 'temporary1')).rejects.toThrow('Email or password is wrong');
    await other.signIn(email, 'myownpass1');

    // The same thing as a script in the SQL editor.
    await sql.query('select public.admin_set_password($1, $2)', [email, 'fromscript1']);
    await other.signIn(email, 'fromscript1');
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
    const puzzle = (await asha.dailyPuzzle('bizword', countryScope('IN'), day)) as BizWordPuzzle;
    expect((await asha.dailyPuzzle('bizword', countryScope('IN'), day)).id).toBe(puzzle.id);
    const played = { gameType: 'bizword', puzzleId: puzzle.id, mode: 'daily' as const, dayKey: day, won: true, moves: [puzzle.answer], hintsUsed: 1, points: 9999, durationMs: 70_000 };
    const saved = await asha.recordResult(played);
    expect(saved.points).toBeLessThan(200); // the server's number, not the 9999 we sent
    await expect(asha.recordResult(played)).rejects.toThrow('already played');
    expect((await asha.dailyResults(day)).map((r) => r.id)).toEqual([saved.id]);
    expect(await asha.stats()).toMatchObject({ totalPoints: saved.points, played: 1, won: 1, currentStreak: 1 });
    expect(await ben.dailyResults(dayKey(new Date(), 'AU'))).toEqual([]);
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
      const saved = await ben.recordResult({ gameType: 'bizword', puzzleId: puzzle.id, mode: 'practice', won: true, moves: words, hintsUsed: state.hintsUsed, points: 0, durationMs });
      expect([saved.won, saved.points, saved.guesses], `${puzzle.answer} round ${i}`).toEqual([state.status === 'won', bizWord.score(state, puzzle).total, words.length]);
    }
  });
});

describe('the other games', () => {
  it('has the same puzzles in the database as in the app', () => {
    const byId = (a: AnyPuzzle, b: AnyPuzzle) => (a.id < b.id ? -1 : 1);
    const plain = (list: AnyPuzzle[]) => list.map((p) => (p.gameType === 'bizword' ? { ...p, maxGuesses: 6 } : p)).sort(byId);
    const shipped = new Set(PUZZLE_BANK.map((p) => p.id));
    expect(plain(all.filter((p) => shipped.has(p.id)))).toEqual(plain(PUZZLE_BANK));
  });

  /** Plays a round in the engine, then checks the server gives the same result. */
  async function same(p: AnyPuzzle, moves: unknown[], hints: number, durationMs: number) {
    const game = getGame(p.gameType);
    let state = game.start(p, 0) as GameStateBase;
    for (let h = 0; h < hints; h++) state = game.useHint(state, p).state;
    for (const move of moves) {
      const next = game.applyMove(state, p, move, durationMs);
      if (!next.ok) throw new Error(next.error);
      state = next.state;
    }
    const saved = await ben.recordResult({
      gameType: p.gameType, puzzleId: p.id, mode: 'practice', won: true, moves: game.log(state), hintsUsed: state.hintsUsed, points: 0, durationMs,
    });
    expect([saved.won, saved.points], `${p.id} ${JSON.stringify(moves)}`).toEqual([state.status === 'won', game.score(state, p).total]);
  }

  it('scores quiz and logo rounds like the game engine', async () => {
    const quizzes = all.filter((p) => p.gameType === 'quiz');
    for (const [i, p] of quizzes.slice(0, 24).entries()) {
      await same(p, [{ type: 'answer', option: i % 4 ? p.answer : p.options[1] }], i % 2, [9999, 10_000, 20_000][i % 3]!);
    }
    const logos = all.filter((p) => p.gameType === 'logos');
    for (const [i, p] of logos.slice(0, 24).entries()) {
      const wrong = i % (LOGO_TRIES + 1);
      const picks = p.options.slice(1, 1 + wrong);
      if (wrong < LOGO_TRIES) picks.push(p.answer);
      await same(p, picks.map((option) => ({ type: 'pick', option })), i % 3, [14_999, 15_000, 30_000][i % 3]!);
    }
  });

  /** Swaps that solve the grid, after `wasted` pointless ones. Null means keep wasting until the swaps run out. */
  function swaps(p: GridPuzzle, wasted: number | null) {
    const goal = weave(p.words)!;
    let s: GridState = gridSwap.start(p, 0);
    const out: { type: 'swap'; a: number; b: number }[] = [];
    while (s.status === 'playing') {
      const wrong = [...goal].map((_, i) => i).filter((i) => s.cells[i] !== goal[i]);
      const pairs = wrong.flatMap((a) => wrong.filter((b) => b !== a).map((b) => ({ a, b })));
      const useful = pairs.filter(({ a, b }) => s.cells[b] === goal[a]);
      const useless = pairs.find(({ a, b }) => s.cells[b] !== goal[a] && s.cells[a] !== goal[b]);
      const waste = (wasted === null || out.length < wasted) && useless;
      const pick = waste || (useful.find(({ a, b }) => s.cells[a] === goal[b]) ?? useful[0]!);
      const move = { type: 'swap' as const, ...pick };
      const r = gridSwap.applyMove(s, p, move, 0);
      if (!r.ok) throw new Error(r.error);
      s = r.state;
      out.push(move);
    }
    return out;
  }

  it('replays grid swaps like the game engine', async () => {
    const grids = all.filter((p) => p.gameType === 'gridswap');
    for (const [i, p] of grids.slice(0, 20).entries()) {
      await same(p, swaps(p, i % 5 === 4 ? null : i % 5), i % 4, [119_999, 120_000, 300_000][i % 3]!);
    }
    expect(swaps(grids[0]!, null)).toHaveLength(MAX_SWAPS);
  });

  it('has a daily for every game, each counted once', async () => {
    const day = dayKey(new Date(), 'AU');
    for (const game of GAME_TYPES) expect((await ben.dailyPuzzle(game, WORLD, day)).gameType).toBe(game);
    const p = await ben.dailyPuzzle('quiz', WORLD, day);
    if (p.gameType !== 'quiz') throw new Error('not a quiz');
    const round = { gameType: 'quiz', puzzleId: p.id, mode: 'daily' as const, dayKey: day, won: true, moves: [p.answer], hintsUsed: 0, points: 0, durationMs: 1 };
    await ben.recordResult(round);
    await expect(ben.recordResult(round)).rejects.toThrow('already played');
    expect((await ben.dailyResults(day)).map((r) => r.gameType)).toEqual(['quiz']);
  });

  it('duels in any game', async () => {
    const made = await asha.online.create('quiz', 'compete', WORLD, { length: 6 });
    await ben.online.join(made.code);
    const p = (await asha.online.start(made.id)).puzzle!;
    if (p.gameType !== 'quiz') throw new Error('not a quiz');
    await asha.online.submit(made.id, [p.answer], 0);
    expect(await ben.online.submit(made.id, [p.options.find((o) => o !== p.answer)!], 0)).toMatchObject({ status: 'finished', players: [{}, { points: 0 }] });
  });
});

describe('guest play', () => {
  it('counts free games and moves the rounds to a new account', async () => {
    const cara = await phone();
    const { GUEST_GAMES, guestStatus, moveGuestRounds, recordGuestRound } = await import('../src/services/guest');
    const play = (p: AnyPuzzle, moves: string[], points: number) =>
      recordGuestRound({ gameType: p.gameType, puzzleId: p.id, mode: 'practice', won: true, moves, hintsUsed: 0, points, durationMs: 200_000 });
    expect((await guestStatus()).gamesLeft).toBe(GUEST_GAMES);
    const questions = all.filter((p) => p.gameType === 'quiz').slice(0, 5);
    for (const q of questions) await play(q, [q.answer], 20);
    expect((await guestStatus()).gamesLeft).toBe(GUEST_GAMES - 1);
    for (const w of bank.slice(0, GUEST_GAMES - 1)) await play(w, [w.answer], 60);
    expect((await guestStatus()).gamesLeft).toBe(0);

    await cara.signUp(account('cara'));
    await moveGuestRounds(cara);
    const stats = await cara.stats();
    expect(stats).toMatchObject({ played: GUEST_GAMES + 4, won: GUEST_GAMES + 4 });
    expect(await guestStatus()).toMatchObject({ gamesLeft: 0, points: 0 }); // the free games don't come back
    await moveGuestRounds(cara);
    expect((await cara.stats()).played).toBe(stats.played);
  });
});

describe('online duels', () => {
  const play = (b: SupabaseBackend, id: string, p: BizWordPuzzle, wrong = 0) =>
    b.online.submit(id, [...Array.from({ length: wrong }, (_, n) => String.fromCharCode(65 + n).repeat(p.answer.length)), p.answer], 0);

  it('plays a duel between two phones', async () => {
    const made = await asha.online.create('bizword', 'compete', WORLD, { length: 6 });
    expect(made).toMatchObject({ status: 'waiting', puzzle: null });
    await expect(asha.online.start(made.id)).rejects.toThrow('Wait for a friend');
    await expect(ben.online.get(made.id)).rejects.toThrow('not in this match');
    await expect(ben.online.join('ZZZZZZ')).rejects.toThrow('No open duel');
    await ben.online.join(made.code.toLowerCase());
    await expect(ben.online.start(made.id)).rejects.toThrow('Only the host');
    const puzzle = (await asha.online.start(made.id)).puzzle as BizWordPuzzle;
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
    const made = await ben.online.create('bizword', 'compete', WORLD, {});
    await asha.online.join(made.code);
    const puzzle = (await ben.online.start(made.id)).puzzle as BizWordPuzzle;
    await asha.online.leave(made.id);
    expect(await play(ben, made.id, puzzle)).toMatchObject({ status: 'finished', players: [{ forfeited: false }, { forfeited: true, points: 0 }] });
  });

  it('closes the lobby when the host leaves, and counts out players who vanish', async () => {
    const lobby = await asha.online.create('bizword', 'collaborate', WORLD, {});
    await ben.online.join(lobby.code);
    await asha.online.leave(lobby.id);
    expect((await ben.online.get(lobby.id)).status).toBe('cancelled');

    const made = await asha.online.create('bizword', 'compete', WORLD, {});
    await ben.online.join(made.code);
    await play(asha, made.id, (await asha.online.start(made.id)).puzzle as BizWordPuzzle);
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
    expect(words(await asha.puzzles()).some((p) => p.answer === answer)).toBe(false);
    const edited = await admin.from('puzzle_candidates').update({ fact: 'Edited by a person.' }).eq('id', draft.id);
    expect(edited.error).toBeNull();
    expect((await admin.rpc('review_candidate', { p_id: draft.id, p_approve: true })).error).toBeNull();
    expect(words(await asha.puzzles()).find((p) => p.answer === answer)?.fact).toBe('Edited by a person.');

    // The admin page can also swap a scheduled day.
    const day = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const swap = await admin.from('daily_puzzles').upsert({ day, scope: 'world', game_type: 'bizword', puzzle_id: bank[0]!.id });
    expect(swap.error).toBeNull();
    await sql.query('delete from public.admins where user_id = $1', [data.user!.id]);
  });
});
