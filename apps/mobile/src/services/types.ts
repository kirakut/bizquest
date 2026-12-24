import type { AnyPuzzle, GameType, MatchMode, MatchStatus, PuzzleFilter, RegionCode, Scope } from '@bizquest/game-engine';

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
  /** The player's own calendar day for daily puzzles, e.g. 2027-01-04. */
  dayKey?: string;
  won: boolean;
  /** The moves made, in order (see GamePlugin.log). The cloud works out the points from these. */
  moves: string[];
  hintsUsed: number;
  points: number;
  durationMs: number;
}

export interface GameResult extends Omit<GameResultInput, 'moves' | 'mode'> {
  /** 'online' results are written by the server when a duel ends. */
  mode: GameResultInput['mode'] | 'online';
  guesses: number;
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

/** One player's view of an online duel. */
export interface OnlineMatch {
  id: string;
  /** Six characters a friend types to join. */
  code: string;
  mode: MatchMode;
  status: MatchStatus;
  hostId: string;
  /** Hidden until the host starts. */
  puzzle: AnyPuzzle | null;
  players: {
    id: string;
    name: string;
    done: boolean;
    forfeited: boolean;
    /** Hidden until you have finished your own turn. */
    points: number | null;
  }[];
}

/** Duels between players on different phones. Needs the cloud backend. */
export interface OnlineDuels {
  create(gameType: GameType, mode: MatchMode, scope: Scope, filter: PuzzleFilter): Promise<OnlineMatch>;
  join(code: string): Promise<OnlineMatch>;
  start(matchId: string): Promise<OnlineMatch>;
  get(matchId: string): Promise<OnlineMatch>;
  submit(matchId: string, moves: string[], hintsUsed: number): Promise<OnlineMatch>;
  /** Closes the lobby (host), drops out of it (guest), or forfeits once started. */
  leave(matchId: string): Promise<void>;
}

/** Forgotten passwords: an emailed link opens the app on the phone that asked for it. */
export interface PasswordReset {
  request(email: string): Promise<void>;
  /** `code` comes from the link. Signs the player in. */
  finish(code: string, newPassword: string): Promise<UserProfile>;
  /** For a player who is signed in. */
  change(newPassword: string): Promise<void>;
}

export interface Backend {
  readonly name: string;
  currentUser(): Promise<UserProfile | null>;
  signUp(input: SignUpInput): Promise<UserProfile>;
  signIn(email: string, password: string): Promise<UserProfile>;
  signOut(): Promise<void>;
  updateProfile(patch: Partial<Pick<UserProfile, 'username' | 'region' | 'phone'>>): Promise<UserProfile>;
  /** Every puzzle that is live right now, for all games. */
  puzzles(): Promise<AnyPuzzle[]>;
  /** The daily puzzle for a region of interest on the player's own day. */
  dailyPuzzle(gameType: GameType, scope: Scope, dayKey: string): Promise<AnyPuzzle>;
  recordResult(input: GameResultInput): Promise<GameResult>;
  /** The user's daily puzzles already played that day, at most one per game. */
  dailyResults(dayKey: string): Promise<GameResult[]>;
  playedPuzzleIds(gameType: string): Promise<Set<string>>;
  stats(): Promise<PlayerStats>;
  leaderboard(scope: LeaderboardScope, limit?: number): Promise<LeaderboardEntry[]>;
  /** Null when this backend can't connect players on different phones. */
  readonly online: OnlineDuels | null;
  /** Null when this backend can't send email. */
  readonly passwordReset: PasswordReset | null;
}

export class BackendError extends Error {}
