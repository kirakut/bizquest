import type { GameResult, PlayerStats } from './types';

/** Stats from a user's results. Streak = consecutive days (in the player's region) with a daily win. */
export function computeStats(results: GameResult[], today: string): PlayerStats {
  const totalPoints = results.reduce((a, r) => a + r.points, 0);
  const won = results.filter((r) => r.won).length;
  const dailyWins = new Set(results.filter((r) => r.mode === 'daily' && r.won && r.dayKey).map((r) => r.dayKey!));

  const days = [...dailyWins].sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of days) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  let current = 0;
  let cursor = dailyWins.has(today) ? today : addDays(today, -1);
  while (dailyWins.has(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }
  return { totalPoints, played: results.length, won, currentStreak: current, bestStreak: best };
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
