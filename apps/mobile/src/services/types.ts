import type { BizWordPuzzle, MatchMode, MatchStatus, PuzzleFilter, RegionCode, Scope } from '@bizquest/game-engine';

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
  /** The words guessed, in order. The cloud works out the points from these. */
  words: string[];
  hintsUsed: number;
  points: number;
  durationMs: number;
}

export interface GameResult extends Omit<GameResultInput, 'words' | 'mode'> {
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
  puzzle: BizWordPuzzle | null;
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
  create(mode: MatchMode, scope: Scope, filter: PuzzleFilter): Promise<OnlineMatch>;
  join(code: string): Promise<OnlineMatch>;
  start(matchId: string): Promise<OnlineMatch>;
  get(matchId: string): Promise<OnlineMatch>;
  submit(matchId: string, words: string[], hintsUsed: number): Promise<OnlineMatch>;
  /** Closes the lobby (host), drops out of it (guest), or forfeits once started. */
  leave(matchId: string): Promise<void>;
}

export interface Backend {
  readonly name: string;
  currentUser(): Promise<UserProfile | null>;
  signUp(input: SignUpInput): Promise<UserProfile>;
  signIn(email: string, password: string): Promise<UserProfile>;
  signOut(): Promise<void>;
  updateProfile(patch: Partial<Pick<UserProfile, 'username' | 'region' | 'phone'>>): Promise<UserProfile>;
  /** Every puzzle that is live right now. */
  puzzles(): Promise<BizWordPuzzle[]>;
  /** The daily puzzle for a region of interest on the player's own day. */
  dailyPuzzle(scope: Scope, dayKey: string): Promise<BizWordPuzzle>;
  recordResult(input: GameResultInput): Promise<GameResult>;
  /** The user's result for a daily puzzle, if already played. */
  dailyResult(dayKey: string, gameType: string): Promise<GameResult | null>;
  playedPuzzleIds(gameType: string): Promise<Set<string>>;
  stats(): Promise<PlayerStats>;
  leaderboard(scope: LeaderboardScope, limit?: number): Promise<LeaderboardEntry[]>;
  /** Null when this backend can't connect players on different phones. */
  readonly online: OnlineDuels | null;
}

export class BackendError extends Error {}
