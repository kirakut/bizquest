/* Checks every puzzle in the bank. Run: npm run validate-content */
import { BIZWORD_PUZZLES, bizWord, REGIONS, puzzlesForRegion } from '../src/index';

const errors: string[] = [];
const ids = new Set<string>();
const answers = new Set<string>();
for (const p of BIZWORD_PUZZLES) {
  if (ids.has(p.id)) errors.push(`duplicate id ${p.id}`);
  if (answers.has(p.answer)) errors.push(`duplicate answer ${p.answer}`);
  ids.add(p.id);
  answers.add(p.answer);
  errors.push(...bizWord.validatePuzzle(p));
}
for (const r of REGIONS) {
  console.log(`${r.code}: ${puzzlesForRegion(BIZWORD_PUZZLES, r.code).length} puzzles`);
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`OK: ${BIZWORD_PUZZLES.length} BizWord puzzles valid`);
