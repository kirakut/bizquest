import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Backend, GameResultInput } from './types';

/**
 * Playing without an account. Rounds stay on this phone, use the puzzles that
 * ship with the app, and move to the player's account when they sign up.
 */
export const GUEST_GAMES = 5;
/** A quiz question is quick, so five of them count as one game. */
export const QUIZ_QUESTIONS_PER_GAME = 5;

const KEY = 'bq.v1.guest';

interface GuestRecord {
  /** Fifths of a game used so far. Never reset, so the free games are once per install. */
  used: number;
  /** Finished rounds waiting for an account. */
  rounds: GameResultInput[];
}

export interface GuestStatus {
  gamesLeft: number;
  points: number;
  playedIds: Set<string>;
}

const cost = (gameType: string) => (gameType === 'quiz' ? 1 : QUIZ_QUESTIONS_PER_GAME);

async function read(): Promise<GuestRecord> {
  const raw = await AsyncStorage.getItem(KEY);
  return raw ? (JSON.parse(raw) as GuestRecord) : { used: 0, rounds: [] };
}

function toStatus({ used, rounds }: GuestRecord): GuestStatus {
  return {
    gamesLeft: Math.max(0, Math.ceil((GUEST_GAMES * QUIZ_QUESTIONS_PER_GAME - used) / QUIZ_QUESTIONS_PER_GAME)),
    points: rounds.reduce((sum, r) => sum + r.points, 0),
    playedIds: new Set(rounds.map((r) => r.puzzleId)),
  };
}

export async function guestStatus(): Promise<GuestStatus> {
  return toStatus(await read());
}

export async function recordGuestRound(round: GameResultInput): Promise<GuestStatus> {
  const old = await read();
  const next = { used: old.used + cost(round.gameType), rounds: [...old.rounds, round] };
  await AsyncStorage.setItem(KEY, JSON.stringify(next));
  return toStatus(next);
}

/** Gives the free games back. For test builds. */
export async function resetGuest(): Promise<void> {
  await AsyncStorage.removeItem(KEY);
}

/** Saves guest rounds to the account that was just opened. A round the server refuses is skipped. */
export async function moveGuestRounds(backend: Backend): Promise<void> {
  const { used, rounds } = await read();
  if (rounds.length === 0) return;
  await AsyncStorage.setItem(KEY, JSON.stringify({ used, rounds: [] }));
  for (const round of rounds) await backend.recordResult(round).catch(() => undefined);
}
