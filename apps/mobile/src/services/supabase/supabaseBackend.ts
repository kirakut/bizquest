import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { dayKey, validateEmail, validatePassword, validatePhone, validateUsername, type RegionCode } from '@bizquest/game-engine';

import { computeStats } from '../stats';
import {
  BackendError,
  type Backend,
  type GameResult,
  type GameResultInput,
  type LeaderboardEntry,
  type LeaderboardScope,
  type PlayerStats,
  type SignUpInput,
  type UserProfile,
} from '../types';

/**
 * Cloud backend for phase 1 onwards. Matches supabase/migrations/0001_init.sql.
 * Point it at local Docker Supabase, or the test / UAT / prod projects, with
 * EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.
 */

interface ProfileRow {
  id: string;
  username: string;
  region: RegionCode;
  phone: string;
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

function fail(error: { message: string } | null): void {
  if (error) throw new BackendError(error.message);
}

export class SupabaseBackend implements Backend {
  readonly name = 'BizQuest cloud';
  private db: SupabaseClient;

  constructor(url: string, anonKey: string) {
    this.db = createClient(url, anonKey, {
      auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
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
    return { id: data!.id, email, username: data!.username, region: data!.region, phone: data!.phone };
  }

  async currentUser(): Promise<UserProfile | null> {
    const { data } = await this.db.auth.getSession();
    const user = data.session?.user;
    return user ? this.loadProfile(user.id, user.email ?? '') : null;
  }

  async signUp(input: SignUpInput): Promise<UserProfile> {
    const problem =
      validateEmail(input.email) ?? validatePassword(input.password) ?? validatePhone(input.phone) ?? validateUsername(input.username);
    if (problem) throw new BackendError(problem);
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
    if (error) throw new BackendError('Email or password is wrong');
    return this.loadProfile(data.user.id, data.user.email ?? '');
  }

  async signOut(): Promise<void> {
    await this.db.auth.signOut();
  }

  async updateProfile(patch: Partial<Pick<UserProfile, 'username' | 'region' | 'phone'>>): Promise<UserProfile> {
    const id = await this.userId();
    const { error } = await this.db.from('profiles').update(patch).eq('id', id);
    fail(error);
    const me = await this.currentUser();
    return me!;
  }

  async recordResult(input: GameResultInput): Promise<GameResult> {
    const user_id = await this.userId();
    const { data, error } = await this.db
      .from('game_results')
      .insert({
        user_id,
        game_type: input.gameType,
        puzzle_id: input.puzzleId,
        mode: input.mode,
        day_key: input.dayKey ?? null,
        won: input.won,
        guesses: input.guesses,
        hints_used: input.hintsUsed,
        points: input.points,
        duration_ms: input.durationMs,
      })
      .select()
      .single<ResultRow>();
    fail(error);
    return toResult(data!);
  }

  private async myResults(): Promise<GameResult[]> {
    const id = await this.userId();
    const { data, error } = await this.db.from('game_results').select('*').eq('user_id', id).returns<ResultRow[]>();
    fail(error);
    return (data ?? []).map(toResult);
  }

  async dailyResult(day: string, gameType: string): Promise<GameResult | null> {
    const id = await this.userId();
    const { data, error } = await this.db
      .from('game_results')
      .select('*')
      .eq('user_id', id)
      .eq('mode', 'daily')
      .eq('day_key', day)
      .eq('game_type', gameType)
      .maybeSingle<ResultRow>();
    fail(error);
    return data ? toResult(data) : null;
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
      p_region: scope.kind === 'region' ? scope.region : null,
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
}
