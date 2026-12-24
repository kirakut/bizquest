import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { GAME_TYPES, dayKey, scopeKey, validateEmail, validatePassword, validatePhone, validateUsername, type AnyPuzzle, type GameType, type MatchMode, type RegionCode, type Scope } from '@bizquest/game-engine';

import { computeStats } from '../stats';
import {
  BackendError,
  type Backend,
  type GameResult,
  type GameResultInput,
  type LeaderboardEntry,
  type LeaderboardScope,
  type OnlineDuels,
  type OnlineMatch,
  type PasswordReset,
  type PlayerStats,
  type SignUpInput,
  type UserProfile,
} from '../types';

/**
 * Cloud backend: accounts, puzzles, scores and online duels in Supabase.
 * The database does the refereeing (see supabase/migrations): the app sends
 * guesses and the server works out points, so a modified app can't invent them.
 *
 * Point it at local Docker Supabase, or the test / UAT / prod projects, with
 * EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.
 */

interface ProfileRow {
  id: string;
  username: string;
  region: RegionCode;
  /** Missing for accounts added in the Supabase dashboard. */
  phone: string | null;
}

interface ResultRow {
  id: string;
  user_id: string;
  game_type: string;
  puzzle_id: string;
  mode: GameResult['mode'];
  day_key: string | null;
  region: RegionCode;
  won: boolean;
  guesses: number;
  hints_used: number;
  points: number;
  duration_ms: number;
  created_at: string;
}

function toResult(r: ResultRow): GameResult {
  return {
    id: r.id,
    userId: r.user_id,
    gameType: r.game_type,
    puzzleId: r.puzzle_id,
    mode: r.mode,
    dayKey: r.day_key ?? undefined,
    region: r.region,
    won: r.won,
    guesses: r.guesses,
    hintsUsed: r.hints_used,
    points: r.points,
    durationMs: r.duration_ms,
    createdAt: Date.parse(r.created_at),
  };
}

interface PuzzleRow {
  id: string;
  game_type: AnyPuzzle['gameType'];
  regions: RegionCode[];
  category: AnyPuzzle['category'];
  sector: AnyPuzzle['sector'];
  difficulty: AnyPuzzle['difficulty'];
  fact: string;
  /** The game's own fields, checked by the database (puzzle_problem). */
  payload: Record<string, unknown>;
}

function toPuzzle(r: PuzzleRow): AnyPuzzle {
  return {
    id: r.id,
    regions: r.regions,
    category: r.category,
    sector: r.sector,
    difficulty: r.difficulty,
    fact: r.fact,
    ...r.payload,
    gameType: r.game_type,
  } as AnyPuzzle;
}

interface MatchRow {
  id: string;
  code: string;
  mode: MatchMode;
  status: OnlineMatch['status'];
  host_id: string;
  puzzle: PuzzleRow | null;
  players: OnlineMatch['players'];
}

function toMatch(r: MatchRow): OnlineMatch {
  return { id: r.id, code: r.code, mode: r.mode, status: r.status, hostId: r.host_id, puzzle: r.puzzle && toPuzzle(r.puzzle), players: r.players };
}

const OFFLINE = 'Can\u2019t reach BizQuest. Check your internet connection and try again.';
/** Must be in the Supabase project's list of redirect URLs, or the emailed link won't open the app. */
const RESET_LINK = 'bizquest://reset-password';
const PROFILE_CACHE = 'bq.v1.cloud.profile';
const PUZZLE_CACHE = 'bq.v2.cloud.puzzles';
/** Supabase returns at most 1000 rows per request. */
const PAGE = 1000;

type DbError = { message: string; code?: string } | null;

/** supabase-js reports a lost connection as an error message, worded differently per platform. */
function isOffline(error: NonNullable<DbError>): boolean {
  return /network request failed|failed to fetch|fetch failed|load failed/i.test(error.message);
}

function fail(error: DbError): void {
  if (!error) return;
  throw new BackendError(isOffline(error) ? OFFLINE : error.message);
}

/** The username rules live in the database too, so a rejected name can surface from any profile write. */
function failProfile(error: DbError): void {
  if (error?.code === '23505') throw new BackendError('That username is taken');
  if (error?.code === '23514') throw new BackendError('Please choose a different name');
  fail(error);
}

export class SupabaseBackend implements Backend {
  readonly name = 'BizQuest cloud';
  private db: SupabaseClient;

  constructor(url: string, anonKey: string) {
    this.db = createClient(url, anonKey, {
      auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false, flowType: 'pkce' },
    });
  }

  private async userId(): Promise<string> {
    const { data } = await this.db.auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw new BackendError('Please sign in');
    return id;
  }

  private async loadProfile(id: string, email: string): Promise<UserProfile> {
    const { data, error } = await this.db.from('profiles').select('id, username, region, phone').eq('id', id).single<ProfileRow>();
    fail(error);
    const profile: UserProfile = { id: data!.id, email, username: data!.username, region: data!.region, phone: data!.phone ?? '' };
    await AsyncStorage.setItem(PROFILE_CACHE, JSON.stringify(profile));
    return profile;
  }

  async currentUser(): Promise<UserProfile | null> {
    const { data } = await this.db.auth.getSession();
    const user = data.session?.user;
    if (!user) return null;
    try {
      return await this.loadProfile(user.id, user.email ?? '');
    } catch (e) {
      // Opening the app without a connection shouldn't look like being signed out.
      const cached = JSON.parse((await AsyncStorage.getItem(PROFILE_CACHE)) ?? 'null') as UserProfile | null;
      if (cached?.id === user.id) return cached;
      throw e;
    }
  }

  async signUp(input: SignUpInput): Promise<UserProfile> {
    const problem =
      validateEmail(input.email) ?? validatePassword(input.password) ?? validatePhone(input.phone) ?? validateUsername(input.username);
    if (problem) throw new BackendError(problem);
    const free = await this.db.rpc('username_available', { p_name: input.username });
    fail(free.error);
    if (!free.data) throw new BackendError('That username is taken');
    // The handle_new_user trigger creates the profile row from this metadata.
    const { data, error } = await this.db.auth.signUp({
      email: input.email.trim().toLowerCase(),
      password: input.password,
      options: { data: { username: input.username.trim(), region: input.region, phone: input.phone.replace(/[\s()-]/g, '') } },
    });
    fail(error);
    if (!data.session || !data.user) throw new BackendError('Check your email to confirm your account, then sign in');
    return this.loadProfile(data.user.id, data.user.email ?? '');
  }

  async signIn(email: string, password: string): Promise<UserProfile> {
    const { data, error } = await this.db.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (error) throw new BackendError(error.code === 'invalid_credentials' ? 'Email or password is wrong' : isOffline(error) ? OFFLINE : error.message);
    return this.loadProfile(data.user.id, data.user.email ?? '');
  }

  /** The link's code works once, so a retry with a different password must not send it again. */
  private usedResetCode: string | null = null;

  private async setPassword(newPassword: string) {
    const result = await this.db.auth.updateUser({ password: newPassword });
    // Choosing the password they already had is fine: it works either way.
    if (result.error && result.error.code !== 'same_password') fail(result.error);
    return result;
  }

  readonly passwordReset: PasswordReset = {
    change: async (newPassword) => {
      const problem = validatePassword(newPassword);
      if (problem) throw new BackendError(problem);
      await this.setPassword(newPassword);
    },
    request: async (email) => {
      const problem = validateEmail(email);
      if (problem) throw new BackendError(problem);
      const { error } = await this.db.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: RESET_LINK });
      if (error?.code === 'over_email_send_rate_limit') throw new BackendError('Too many emails were sent. Wait an hour and try again.');
      if (error?.code === 'email_address_not_authorized') throw new BackendError('This server can\u2019t send email to that address yet.');
      fail(error);
    },
    finish: async (code, newPassword) => {
      const problem = validatePassword(newPassword);
      if (problem) throw new BackendError(problem);
      if (this.usedResetCode !== code) {
        const { error } = await this.db.auth.exchangeCodeForSession(code);
        if (error) throw new BackendError(isOffline(error) ? OFFLINE : 'This link has expired or was opened on another phone. Ask for a new one.');
        this.usedResetCode = code;
      }
      const { data } = await this.setPassword(newPassword);
      const user = data.user ?? (await this.db.auth.getSession()).data.session?.user;
      if (!user) throw new BackendError('Please sign in');
      return this.loadProfile(user.id, user.email ?? '');
    },
  };

  async signOut(): Promise<void> {
    // 'local' signs out this phone only, and works without a connection.
    await this.db.auth.signOut({ scope: 'local' });
    await AsyncStorage.removeItem(PROFILE_CACHE);
  }

  async updateProfile(patch: Partial<Pick<UserProfile, 'username' | 'region' | 'phone'>>): Promise<UserProfile> {
    const id = await this.userId();
    const clean = { ...patch };
    if (clean.username !== undefined) clean.username = clean.username.trim();
    if (clean.phone !== undefined) clean.phone = clean.phone.replace(/[\s()-]/g, '');
    const problem =
      (clean.username !== undefined ? validateUsername(clean.username) : null) ?? (clean.phone !== undefined ? validatePhone(clean.phone) : null);
    if (problem) throw new BackendError(problem);
    const { error } = await this.db.from('profiles').update(clean).eq('id', id);
    failProfile(error);
    const me = await this.currentUser();
    return me!;
  }

  async puzzles(): Promise<AnyPuzzle[]> {
    try {
      const rows = await this.fetchAll<PuzzleRow>((from, to) =>
        this.db
          .from('puzzles')
          .select('id, game_type, regions, category, sector, difficulty, fact, payload')
          .in('game_type', GAME_TYPES)
          .eq('active', true)
          .order('id')
          .range(from, to),
      );
      const puzzles = rows.map(toPuzzle);
      await AsyncStorage.setItem(PUZZLE_CACHE, JSON.stringify(puzzles));
      return puzzles;
    } catch (e) {
      const cached = await AsyncStorage.getItem(PUZZLE_CACHE);
      if (cached) return JSON.parse(cached) as AnyPuzzle[];
      throw e;
    }
  }

  async dailyPuzzle(gameType: GameType, scope: Scope, day: string): Promise<AnyPuzzle> {
    const { data, error } = await this.db.rpc('get_daily', { p_scope: scopeKey(scope), p_day: day, p_game: gameType });
    fail(error);
    return toPuzzle(data as PuzzleRow);
  }

  async recordResult(input: GameResultInput): Promise<GameResult> {
    const { data, error } = await this.db.rpc('submit_result', {
      p_puzzle_id: input.puzzleId,
      p_mode: input.mode,
      p_guesses: input.moves,
      p_hints_used: input.hintsUsed,
      p_duration_ms: Math.max(0, Math.round(input.durationMs)),
      p_day: input.dayKey ?? null,
    });
    fail(error);
    return toResult(data as ResultRow);
  }

  private async fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: DbError }>): Promise<T[]> {
    const all: T[] = [];
    for (;;) {
      const { data, error } = await page(all.length, all.length + PAGE - 1);
      fail(error);
      const rows = (data ?? []) as T[];
      all.push(...rows);
      if (rows.length < PAGE) return all;
    }
  }

  private async myResults(): Promise<GameResult[]> {
    const id = await this.userId();
    const rows = await this.fetchAll<ResultRow>((from, to) =>
      this.db.from('game_results').select('*').eq('user_id', id).order('created_at').order('id').range(from, to),
    );
    return rows.map(toResult);
  }

  async dailyResults(day: string): Promise<GameResult[]> {
    const id = await this.userId();
    const { data, error } = await this.db
      .from('game_results')
      .select('*')
      .eq('user_id', id)
      .eq('mode', 'daily')
      .eq('day_key', day);
    fail(error);
    return ((data ?? []) as ResultRow[]).map(toResult);
  }

  async playedPuzzleIds(gameType: string): Promise<Set<string>> {
    return new Set((await this.myResults()).filter((r) => r.gameType === gameType).map((r) => r.puzzleId));
  }

  async stats(): Promise<PlayerStats> {
    const me = await this.currentUser();
    return computeStats(await this.myResults(), dayKey(new Date(), me?.region));
  }

  async leaderboard(scope: LeaderboardScope, limit = 50): Promise<LeaderboardEntry[]> {
    const { data, error } = await this.db.rpc('get_leaderboard', {
      p_regions: scope.countries,
      p_limit: limit,
    });
    fail(error);
    return ((data ?? []) as { user_id: string; username: string; region: RegionCode; points: number }[]).map((r) => ({
      userId: r.user_id,
      username: r.username,
      region: r.region,
      points: Number(r.points),
    }));
  }

  private async match(fn: string, args: Record<string, unknown>): Promise<OnlineMatch> {
    const { data, error } = await this.db.rpc(fn, args);
    fail(error);
    return toMatch(data as MatchRow);
  }

  readonly online: OnlineDuels = {
    create: (gameType, mode, scope, filter) =>
      this.match('create_match', {
        p_game: gameType,
        p_mode: mode,
        p_scope: scopeKey(scope),
        p_length: filter.length ?? null,
        p_difficulty: filter.difficulty ?? null,
        p_category: filter.category ?? null,
        p_sector: filter.sector ?? null,
      }),
    join: (code) => this.match('join_match', { p_code: code }),
    start: (id) => this.match('start_match', { p_match: id }),
    get: (id) => this.match('get_match', { p_match: id }),
    submit: (id, moves, hintsUsed) => this.match('submit_match_result', { p_match: id, p_guesses: moves, p_hints_used: hintsUsed }),
    leave: async (id) => {
      const { error } = await this.db.rpc('leave_match', { p_match: id });
      fail(error);
    },
  };
}
