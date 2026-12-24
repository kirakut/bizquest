import type { Category, Difficulty, PuzzleBase, RegionCode, Sector } from '../types';
import { continentsInScope, countriesInScope, countryScope, scopeKey, type Scope } from '../geography/scope';

/** Puzzles for a region of interest: puzzles tagged with any country in it, plus the global ones. */
export function puzzlesForScope<T extends PuzzleBase>(all: T[], scope: Scope): T[] {
  const countries = new Set<RegionCode>(countriesInScope(scope));
  return all.filter((p) => p.regions.includes('GLOBAL') || p.regions.some((r) => countries.has(r)));
}

/** Puzzles for one country plus the global ones. */
export function puzzlesForRegion<T extends PuzzleBase>(all: T[], region: RegionCode): T[] {
  return region === 'GLOBAL' ? all.filter((p) => p.regions.includes('GLOBAL')) : puzzlesForScope(all, countryScope(region));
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
 * The daily puzzle: everyone with the same region of interest on the same day
 * gets the same one. `day` is the player's local day (see dayKey).
 * The server will own this in the cloud phases; the rule stays the same.
 */
export function dailyPuzzle<T extends PuzzleBase>(all: T[], scope: Scope, day: string): T {
  const pool = puzzlesForScope(all, scope);
  if (pool.length === 0) throw new Error(`No puzzles for ${scopeKey(scope)}`);
  return pool[hashString(`${day}:${scopeKey(scope)}`) % pool.length]!;
}

export interface PuzzleFilter {
  /** Word length, or undefined for any. */
  length?: number;
  difficulty?: Difficulty;
  category?: Category;
  sector?: Sector;
  /** Leave out world-famous brands and terms, and play only what comes from the region of interest. */
  localOnly?: boolean;
}

/** From the region itself: tagged with one of its countries, or a brand whose home continent is in it. */
export function isLocal(p: PuzzleBase, scope: Scope): boolean {
  if (scope.kind === 'world') return true;
  const countries = new Set<RegionCode>(countriesInScope(scope));
  return p.regions.some((r) => countries.has(r)) || (p.home !== undefined && continentsInScope(scope).includes(p.home));
}

/** Word length only means something in BizWord; other games ignore that choice. */
function lengthMatches(p: PuzzleBase, length: number | undefined): boolean {
  return length === undefined || p.gameType !== 'bizword' || (p as PuzzleBase & { answer: string }).answer.length === length;
}

export function matchesFilter(p: PuzzleBase, f: PuzzleFilter, scope: Scope): boolean {
  return (
    lengthMatches(p, f.length) &&
    (f.difficulty === undefined || p.difficulty === f.difficulty) &&
    (f.category === undefined || p.category === f.category) &&
    (f.sector === undefined || p.sector === f.sector) &&
    (!f.localOnly || isLocal(p, scope))
  );
}

export interface PracticePick<T> {
  puzzle: T;
  /** False when nothing matched the filter exactly and a near match was used. */
  exact: boolean;
}

/**
 * A practice puzzle in the region of interest that matches the chosen length
 * difficulty, category and sector, preferring ones not played yet.
 * If none match, drops choices one at a time (difficulty, sector, length,
 * category, local only) until something matches, and says so.
 */
export function practicePuzzle<T extends PuzzleBase>(
  all: T[],
  scope: Scope,
  filter: PuzzleFilter,
  playedIds: ReadonlySet<string>,
  random: () => number = Math.random,
): PracticePick<T> {
  const pool = puzzlesForScope(all, scope);
  const attempts: PuzzleFilter[] = [filter];
  let relaxed: PuzzleFilter = { ...filter };
  for (const key of ['difficulty', 'sector', 'length', 'category', 'localOnly'] as const) {
    relaxed = { ...relaxed, [key]: undefined };
    attempts.push(relaxed);
  }
  for (let i = 0; i < attempts.length; i++) {
    const matching = pool.filter((p) => matchesFilter(p, attempts[i]!, scope));
    if (matching.length === 0) continue;
    const fresh = matching.filter((p) => !playedIds.has(p.id));
    const from = fresh.length > 0 ? fresh : matching;
    return { puzzle: from[Math.floor(random() * from.length)]!, exact: i === 0 };
  }
  throw new Error(`No puzzles for ${scopeKey(scope)}`);
}

/** How many puzzles match, for showing "12 puzzles" next to the choices. */
export function countMatching<T extends PuzzleBase>(all: T[], scope: Scope, filter: PuzzleFilter): number {
  return puzzlesForScope(all, scope).filter((p) => matchesFilter(p, filter, scope)).length;
}
