import type { RegionCode } from '../types';

/**
 * "Region of interest": which part of the world a player wants puzzles from.
 * Puzzles are tagged with country codes (or GLOBAL); every wider scope is just
 * a set of countries, so adding a country later means one entry in COUNTRIES.
 *
 *   country  ->  continent  ->  business region  ->  world
 *   India        Asia            Asia-Pacific (APAC)
 *   Australia    Oceania         Asia-Pacific (APAC)
 *   US           North America   Americas
 *   UK           Europe          Europe, Middle East and Africa (EMEA)
 */

export type CountryCode = Exclude<RegionCode, 'GLOBAL'>;
export type ContinentCode = 'ASIA' | 'OCEANIA' | 'NORTH_AMERICA' | 'EUROPE';
export type BizRegionCode = 'APAC' | 'AMERICAS' | 'EMEA';

export interface Country {
  code: CountryCode;
  name: string;
  flag: string;
  continent: ContinentCode;
  bizRegion: BizRegionCode;
}

export const COUNTRIES: Country[] = [
  { code: 'IN', name: 'India', flag: '\u{1F1EE}\u{1F1F3}', continent: 'ASIA', bizRegion: 'APAC' },
  { code: 'AU', name: 'Australia', flag: '\u{1F1E6}\u{1F1FA}', continent: 'OCEANIA', bizRegion: 'APAC' },
  { code: 'US', name: 'United States', flag: '\u{1F1FA}\u{1F1F8}', continent: 'NORTH_AMERICA', bizRegion: 'AMERICAS' },
  { code: 'GB', name: 'United Kingdom', flag: '\u{1F1EC}\u{1F1E7}', continent: 'EUROPE', bizRegion: 'EMEA' },
];

export const CONTINENTS: { code: ContinentCode; name: string; emoji: string }[] = [
  { code: 'ASIA', name: 'Asia', emoji: '\u{1F30F}' },
  { code: 'OCEANIA', name: 'Oceania', emoji: '\u{1F30F}' },
  { code: 'NORTH_AMERICA', name: 'North America', emoji: '\u{1F30E}' },
  { code: 'EUROPE', name: 'Europe', emoji: '\u{1F30D}' },
];

export const BIZ_REGIONS: { code: BizRegionCode; name: string; emoji: string }[] = [
  { code: 'APAC', name: 'Asia-Pacific', emoji: '\u{1F30F}' },
  { code: 'AMERICAS', name: 'Americas', emoji: '\u{1F30E}' },
  { code: 'EMEA', name: 'Europe, Middle East & Africa', emoji: '\u{1F30D}' },
];

export type Scope =
  | { kind: 'country'; code: CountryCode }
  | { kind: 'continent'; code: ContinentCode }
  | { kind: 'bizregion'; code: BizRegionCode }
  | { kind: 'world' };

export const WORLD: Scope = { kind: 'world' };

export function countryScope(code: CountryCode): Scope {
  return { kind: 'country', code };
}

export function countriesInScope(scope: Scope): CountryCode[] {
  switch (scope.kind) {
    case 'country':
      return [scope.code];
    case 'continent':
      return COUNTRIES.filter((c) => c.continent === scope.code).map((c) => c.code);
    case 'bizregion':
      return COUNTRIES.filter((c) => c.bizRegion === scope.code).map((c) => c.code);
    case 'world':
      return COUNTRIES.map((c) => c.code);
  }
}

/** Whole continents in a scope. A single country is only part of one, so it has none. */
export function continentsInScope(scope: Scope): ContinentCode[] {
  if (scope.kind === 'country') return [];
  const countries = countriesInScope(scope);
  return CONTINENTS.map((c) => c.code).filter((code) => COUNTRIES.some((c) => c.continent === code && countries.includes(c.code)));
}

export function scopeLabel(scope: Scope): string {
  switch (scope.kind) {
    case 'country': {
      const c = COUNTRIES.find((x) => x.code === scope.code);
      return c ? `${c.flag} ${c.name}` : scope.code;
    }
    case 'continent': {
      const c = CONTINENTS.find((x) => x.code === scope.code);
      return c ? `${c.emoji} ${c.name}` : scope.code;
    }
    case 'bizregion': {
      const r = BIZ_REGIONS.find((x) => x.code === scope.code);
      return r ? `${r.emoji} ${r.name}` : scope.code;
    }
    case 'world':
      return '\u{1F310} Whole world';
  }
}

/** Stable string form, e.g. "country:AU", "continent:ASIA", "world". Used for storage and daily seeds. */
export function scopeKey(scope: Scope): string {
  return scope.kind === 'world' ? 'world' : `${scope.kind}:${scope.code}`;
}

export function parseScopeKey(key: string | null | undefined): Scope | null {
  if (!key) return null;
  if (key === 'world') return WORLD;
  const [kind, code] = key.split(':');
  if (kind === 'country' && COUNTRIES.some((c) => c.code === code)) return { kind, code: code as CountryCode };
  if (kind === 'continent' && CONTINENTS.some((c) => c.code === code)) return { kind, code: code as ContinentCode };
  if (kind === 'bizregion' && BIZ_REGIONS.some((c) => c.code === code)) return { kind, code: code as BizRegionCode };
  return null;
}

/** The wider scopes that contain a home country, narrowest first, for pickers and leaderboards. */
export function scopesForCountry(code: CountryCode): Scope[] {
  const c = COUNTRIES.find((x) => x.code === code)!;
  return [countryScope(code), { kind: 'continent', code: c.continent }, { kind: 'bizregion', code: c.bizRegion }, WORLD];
}

/** Every scope a player can pick, grouped for the picker. */
export function allScopes(): { title: string; scopes: Scope[] }[] {
  return [
    { title: 'Country', scopes: COUNTRIES.map((c) => countryScope(c.code)) },
    { title: 'Continent', scopes: CONTINENTS.map((c) => ({ kind: 'continent', code: c.code }) as Scope) },
    { title: 'Business region', scopes: BIZ_REGIONS.map((r) => ({ kind: 'bizregion', code: r.code }) as Scope) },
    { title: 'World', scopes: [WORLD] },
  ];
}

export function sameScope(a: Scope, b: Scope): boolean {
  return scopeKey(a) === scopeKey(b);
}
