/* Checks every puzzle in the bank. Run: npm run validate-content */
import { GAME_TYPES, PUZZLE_BANK, REGIONS, countryScope, getGame, isLocal, puzzlesForRegion, puzzleKey, type CountryCode } from '../src/index';

/** Every launch country needs a good number of its own logos, not only the world-famous ones. */
const MIN_LOCAL_LOGOS = 25;

const errors: string[] = [];
const ids = new Set<string>();
const keys = new Set<string>();
for (const p of PUZZLE_BANK) {
  const key = `${p.gameType}: ${puzzleKey(p)}`;
  if (ids.has(p.id)) errors.push(`duplicate id ${p.id}`);
  if (keys.has(key)) errors.push(`duplicate puzzle ${key}`);
  ids.add(p.id);
  keys.add(key);
  errors.push(...getGame(p.gameType).validatePuzzle(p));
}
for (const r of REGIONS) {
  const mine = puzzlesForRegion(PUZZLE_BANK, r.code);
  const local = mine.filter((p) => p.gameType === 'logos' && isLocal(p, countryScope(r.code as CountryCode))).length;
  if (local < MIN_LOCAL_LOGOS) errors.push(`${r.code}: only ${local} logos of its own, needs ${MIN_LOCAL_LOGOS}`);
  console.log(`${r.code} (${local} logos of its own): ${GAME_TYPES.map((g) => `${mine.filter((p) => p.gameType === g).length} ${g}`).join(', ')}`);
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`OK: ${PUZZLE_BANK.length} puzzles valid`);
