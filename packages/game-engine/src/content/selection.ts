import type { PuzzleBase, RegionCode } from '../types';

/** Puzzles for a region: that region's own puzzles plus the global ones. */
export function puzzlesForRegion<T extends PuzzleBase>(all: T[], region: RegionCode): T[] {
  return all.filter((p) => p.regions.includes(region) || p.regions.includes('GLOBAL'));
}

/** Small, stable string hash (FNV-1a). Same input gives the same output on every device. */
export function hashString(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Each region's daily puzzle changes at local midnight in this time zone. */
export const REGION_TIME_ZONES: Record<RegionCode, string> = {
  IN: 'Asia/Kolkata',
  AU: 'Australia/Sydney',
  US: 'America/New_York',
  GB: 'Europe/London',
  GLOBAL: 'UTC',
};

/**
 * YYYY-MM-DD for the region's own calendar day, so every player in a region
 * gets the same daily puzzle and it changes at their midnight.
 */
export function dayKey(date: Date, region: RegionCode = 'GLOBAL'): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: REGION_TIME_ZONES[region],
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return `${get('year')}-${get('month')}-${get('day')}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/**
 * The daily puzzle: everyone in the same region on the same local day gets the same one.
 * The server will own this in the cloud phases; the rule stays the same.
 */
export function dailyPuzzle<T extends PuzzleBase>(all: T[], region: RegionCode, date: Date): T {
  const pool = puzzlesForRegion(all, region);
  if (pool.length === 0) throw new Error(`No puzzles for region ${region}`);
  return pool[hashString(`${dayKey(date, region)}:${region}`) % pool.length]!;
}

/** A random practice puzzle, avoiding ones already played when possible. */
export function practicePuzzle<T extends PuzzleBase>(
  all: T[],
  region: RegionCode,
  playedIds: ReadonlySet<string>,
  random: () => number = Math.random,
): T {
  const pool = puzzlesForRegion(all, region);
  const fresh = pool.filter((p) => !playedIds.has(p.id));
  const from = fresh.length > 0 ? fresh : pool;
  return from[Math.floor(random() * from.length)]!;
}
