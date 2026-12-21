/**
 * Matches: two or more players solving the same puzzle and comparing points.
 *
 * The prototype runs "pass and play" on one phone. The same state machine is
 * what the server will run for online matches (with Supabase Realtime pushing
 * updates), so the rules only live here.
 *
 *   waiting -> in_progress -> finished
 *        \          \
 *         -> cancelled  -> cancelled
 */

export type MatchStatus = 'waiting' | 'in_progress' | 'finished' | 'cancelled';
export type MatchMode = 'compete' | 'collaborate';

export interface MatchPlayer {
  id: string;
  name: string;
  /** null until this player has finished their turn. */
  points: number | null;
}

export interface Match {
  id: string;
  gameType: string;
  puzzleId: string;
  mode: MatchMode;
  status: MatchStatus;
  players: MatchPlayer[];
  /** Index into players of whose turn it is (pass and play). */
  turn: number;
  createdAt: number;
  cancelledBy?: string;
}

export interface MatchResult {
  winnerIds: string[];
  /** In collaborate mode, the team total. */
  teamPoints: number;
}

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;

export function createMatch(args: {
  id: string;
  gameType: string;
  puzzleId: string;
  mode: MatchMode;
  players: { id: string; name: string }[];
  now: number;
}): Match {
  if (args.players.length < MIN_PLAYERS || args.players.length > MAX_PLAYERS) {
    throw new Error(`A match needs ${MIN_PLAYERS} to ${MAX_PLAYERS} players`);
  }
  const ids = new Set(args.players.map((p) => p.id));
  if (ids.size !== args.players.length) throw new Error('Players must be different');
  return {
    id: args.id,
    gameType: args.gameType,
    puzzleId: args.puzzleId,
    mode: args.mode,
    status: 'waiting',
    players: args.players.map((p) => ({ ...p, points: null })),
    turn: 0,
    createdAt: args.now,
  };
}

export function startMatch(match: Match): Match {
  if (match.status !== 'waiting') throw new Error('Match has already started');
  return { ...match, status: 'in_progress' };
}

export function currentPlayer(match: Match): MatchPlayer | null {
  return match.status === 'in_progress' ? (match.players[match.turn] ?? null) : null;
}

/** Record the points of the player whose turn it is and move to the next one. */
export function submitTurn(match: Match, playerId: string, points: number): Match {
  if (match.status !== 'in_progress') throw new Error('Match is not in progress');
  const player = currentPlayer(match);
  if (!player || player.id !== playerId) throw new Error('Not this player\u2019s turn');
  const players = match.players.map((p, i) => (i === match.turn ? { ...p, points } : p));
  const done = players.every((p) => p.points !== null);
  return {
    ...match,
    players,
    turn: done ? match.turn : match.turn + 1,
    status: done ? 'finished' : 'in_progress',
  };
}

/** Any player can cancel before the match finishes. No points are awarded. */
export function cancelMatch(match: Match, playerId: string): Match {
  if (match.status === 'finished' || match.status === 'cancelled') {
    throw new Error('Match is already over');
  }
  if (!match.players.some((p) => p.id === playerId)) throw new Error('Not in this match');
  return { ...match, status: 'cancelled', cancelledBy: playerId };
}

export function matchResult(match: Match): MatchResult | null {
  if (match.status !== 'finished') return null;
  const pts = match.players.map((p) => p.points ?? 0);
  const teamPoints = pts.reduce((a, b) => a + b, 0);
  if (match.mode === 'collaborate') {
    return { winnerIds: match.players.map((p) => p.id), teamPoints };
  }
  const best = Math.max(...pts);
  // Nobody wins if nobody scored; ties share the win.
  const winnerIds = best > 0 ? match.players.filter((p) => (p.points ?? 0) === best).map((p) => p.id) : [];
  return { winnerIds, teamPoints };
}
