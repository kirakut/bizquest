import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { PUZZLE_BANK, dailyPuzzle, dayKey, validateEmail, validatePassword, validatePhone, validateUsername, type AnyPuzzle, type GameType, type RegionCode, type Scope } from '@bizquest/game-engine';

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
 * Prototype backend: accounts and scores live on this phone only.
 * Passwords are salted and hashed, never stored as typed. This is for
 * trying the game; real accounts use SupabaseBackend.
 */

const KEYS = {
  users: 'bq.v1.users',
  session: 'bq.v1.session',
  results: 'bq.v1.results',
};

interface StoredUser {
  profile: UserProfile;
  salt: string;
  hash: string;
}

/** Made-up players so the leaderboard isn't empty on a fresh install. Marked as samples in the UI. */
const SAMPLE_PLAYERS: LeaderboardEntry[] = [
  { userId: 's1', username: 'MumbaiMaven', region: 'IN', points: 420, isSample: true },
  { userId: 's2', username: 'DalalStreet_D', region: 'IN', points: 365, isSample: true },
  { userId: 's3', username: 'BondiBroker', region: 'AU', points: 390, isSample: true },
  { userId: 's4', username: 'PerthPitch', region: 'AU', points: 240, isSample: true },
  { userId: 's5', username: 'WallStWiz', region: 'US', points: 455, isSample: true },
  { userId: 's6', username: 'SiliconSam', region: 'US', points: 310, isSample: true },
  { userId: 's7', username: 'CityTrader', region: 'GB', points: 400, isSample: true },
  { userId: 's8', username: 'FTSE_Fan', region: 'GB', points: 220, isSample: true },
];

async function readJson<T>(key: string, fallback: T): Promise<T> {
  const raw = await AsyncStorage.getItem(key);
  return raw ? (JSON.parse(raw) as T) : fallback;
}

async function writeJson(key: string, value: unknown): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

async function hashPassword(password: string, salt: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${password}`);
}

export class DeviceBackend implements Backend {
  readonly name = 'On this phone';
  readonly online = null;
  readonly passwordReset = null;

  async puzzles(): Promise<AnyPuzzle[]> {
    return PUZZLE_BANK;
  }

  async dailyPuzzle(gameType: GameType, scope: Scope, day: string): Promise<AnyPuzzle> {
    return dailyPuzzle(PUZZLE_BANK.filter((p) => p.gameType === gameType), scope, day);
  }

  private async users(): Promise<StoredUser[]> {
    return readJson<StoredUser[]>(KEYS.users, []);
  }

  private async requireUser(): Promise<UserProfile> {
    const user = await this.currentUser();
    if (!user) throw new BackendError('Please sign in');
    return user;
  }

  async currentUser(): Promise<UserProfile | null> {
    const id = await AsyncStorage.getItem(KEYS.session);
    if (!id) return null;
    return (await this.users()).find((u) => u.profile.id === id)?.profile ?? null;
  }

  async signUp(input: SignUpInput): Promise<UserProfile> {
    const problem =
      validateEmail(input.email) ?? validatePassword(input.password) ?? validatePhone(input.phone) ?? validateUsername(input.username);
    if (problem) throw new BackendError(problem);

    const users = await this.users();
    const email = input.email.trim().toLowerCase();
    if (users.some((u) => u.profile.email === email)) throw new BackendError('That email already has an account');
    if (users.some((u) => u.profile.username.toLowerCase() === input.username.trim().toLowerCase())) {
      throw new BackendError('That username is taken');
    }

    const salt = Crypto.randomUUID();
    const profile: UserProfile = {
      id: Crypto.randomUUID(),
      email,
      phone: input.phone.replace(/[\s()-]/g, ''),
      username: input.username.trim(),
      region: input.region,
    };
    users.push({ profile, salt, hash: await hashPassword(input.password, salt) });
    await writeJson(KEYS.users, users);
    await AsyncStorage.setItem(KEYS.session, profile.id);
    return profile;
  }

  async signIn(email: string, password: string): Promise<UserProfile> {
    const user = (await this.users()).find((u) => u.profile.email === email.trim().toLowerCase());
    if (!user || (await hashPassword(password, user.salt)) !== user.hash) {
      throw new BackendError('Email or password is wrong');
    }
    await AsyncStorage.setItem(KEYS.session, user.profile.id);
    return user.profile;
  }

  async signOut(): Promise<void> {
    await AsyncStorage.removeItem(KEYS.session);
  }

  async updateProfile(patch: Partial<Pick<UserProfile, 'username' | 'region' | 'phone'>>): Promise<UserProfile> {
    const me = await this.requireUser();
    if (patch.username !== undefined) {
      const problem = validateUsername(patch.username);
      if (problem) throw new BackendError(problem);
    }
    if (patch.phone !== undefined) {
      const problem = validatePhone(patch.phone);
      if (problem) throw new BackendError(problem);
    }
    const users = await this.users();
    const idx = users.findIndex((u) => u.profile.id === me.id);
    const updated = { ...users[idx]!.profile, ...patch };
    users[idx] = { ...users[idx]!, profile: updated };
    await writeJson(KEYS.users, users);
    return updated;
  }

  private async allResults(): Promise<GameResult[]> {
    return readJson<GameResult[]>(KEYS.results, []);
  }

  private async myResults(): Promise<GameResult[]> {
    const me = await this.requireUser();
    return (await this.allResults()).filter((r) => r.userId === me.id);
  }

  async recordResult({ moves, ...input }: GameResultInput): Promise<GameResult> {
    const me = await this.requireUser();
    const all = await this.allResults();
    if (input.mode === 'daily' && all.some((r) => r.userId === me.id && r.mode === 'daily' && r.dayKey === input.dayKey && r.gameType === input.gameType)) {
      throw new BackendError('Today\u2019s puzzle is already played');
    }
    const result: GameResult = { ...input, guesses: moves.length, id: Crypto.randomUUID(), userId: me.id, region: me.region, createdAt: Date.now() };
    all.push(result);
    await writeJson(KEYS.results, all);
    return result;
  }

  async dailyResults(day: string): Promise<GameResult[]> {
    return (await this.myResults()).filter((r) => r.mode === 'daily' && r.dayKey === day);
  }

  async playedPuzzleIds(gameType: string): Promise<Set<string>> {
    return new Set((await this.myResults()).filter((r) => r.gameType === gameType).map((r) => r.puzzleId));
  }

  async stats(): Promise<PlayerStats> {
    const me = await this.requireUser();
    return computeStats(await this.myResults(), dayKey(new Date(), me.region));
  }

  async leaderboard(scope: LeaderboardScope, limit = 50): Promise<LeaderboardEntry[]> {
    const users = await this.users();
    const totals = new Map<string, number>();
    for (const r of await this.allResults()) totals.set(r.userId, (totals.get(r.userId) ?? 0) + r.points);
    const real: LeaderboardEntry[] = users.map((u) => ({
      userId: u.profile.id,
      username: u.profile.username,
      region: u.profile.region,
      points: totals.get(u.profile.id) ?? 0,
    }));
    const inScope = (region: RegionCode) => scope.countries === null || scope.countries.includes(region);
    return [...real, ...SAMPLE_PLAYERS]
      .filter((e) => inScope(e.region))
      .sort((a, b) => b.points - a.points)
      .slice(0, limit);
  }
}
