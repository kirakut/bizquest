import type { RegionCode } from '@bizquest/game-engine';

/**
 * The app talks to "a backend" only through this interface.
 * - DeviceBackend: everything stored on the phone (prototype, offline, no cost)
 * - SupabaseBackend: Postgres + Auth in the cloud (or local Docker)
 * Screens never import either one directly, so switching is a config change.
 */

export interface UserProfile {
  id: string;
  email: string;
  phone: string;
  username: string;
  region: RegionCode;
}

export interface SignUpInput {
  email: string;
  password: string;
  phone: string;
  username: string;
  region: RegionCode;
}

export interface GameResultInput {
  gameType: string;
  puzzleId: string;
  mode: 'daily' | 'practice' | 'duel';
  /** UTC day for daily puzzles, e.g. 2027-01-04. */
  dayKey?: string;
  won: boolean;
  guesses: number;
  hintsUsed: number;
  points: number;
  durationMs: number;
}

export interface GameResult extends GameResultInput {
  id: string;
  userId: string;
  region: RegionCode;
  createdAt: number;
}

export interface PlayerStats {
  totalPoints: number;
  played: number;
  won: number;
  currentStreak: number;
  bestStreak: number;
}

export interface LeaderboardEntry {
  userId: string;
  username: string;
  region: RegionCode;
  points: number;
  isSample?: boolean;
}

/** Which players to rank, by home country. A null list means everyone. */
export interface LeaderboardScope {
  countries: RegionCode[] | null;
}

export interface Backend {
  readonly name: string;
  currentUser(): Promise<UserProfile | null>;
  signUp(input: SignUpInput): Promise<UserProfile>;
  signIn(email: string, password: string): Promise<UserProfile>;
  signOut(): Promise<void>;
  updateProfile(patch: Partial<Pick<UserProfile, 'username' | 'region' | 'phone'>>): Promise<UserProfile>;
  recordResult(input: GameResultInput): Promise<GameResult>;
  /** The user's result for a daily puzzle, if already played. */
  dailyResult(dayKey: string, gameType: string): Promise<GameResult | null>;
  playedPuzzleIds(gameType: string): Promise<Set<string>>;
  stats(): Promise<PlayerStats>;
  leaderboard(scope: LeaderboardScope, limit?: number): Promise<LeaderboardEntry[]>;
}

export class BackendError extends Error {}
