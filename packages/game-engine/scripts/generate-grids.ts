/*
 * Makes Grid Swap puzzles from business and everyday words and the BizWord bank,
 * and writes src/content/grid-puzzles.ts. Run: npm run generate-grids
 * Every grid contains at least one BizWord answer, whose fact is shown after
 * the round. The same input always gives the same grids.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BIZWORD_PUZZLES } from '../src/content/bizword-puzzles';
import { hashString } from '../src/content/selection';
import { HOLES, weave } from '../src/games/gridswap/gridswap';
import type { RegionCode } from '../src/types';

const WORDS = `AGENT ASSET AUDIT AWARD BASIS BENCH BOARD BONDS BONUS BOOST BRAND BRIEF BUILD BUYER CARGO CHAIN CHART CHECK CHIEF CLAIM CLASS
CLERK CLOUD CODES COSTS COVER CRAFT CRANE CYCLE DEALS DEBIT DEBTS DELAY DEPOT DRAFT DRIVE ENTRY EVENT EXTRA FIELD FINAL FIRMS FIXED FLEET FLOOR FOCUS FORMS FRAUD
FUNDS GAINS GOODS GRADE GRAIN GRANT GROSS GROUP GUIDE HIRED HOURS HOTEL HOUSE IDEAS INDEX INPUT ISSUE ITEMS JOINT LABEL LABOR LARGE LEASE LEGAL LEVEL
LIMIT LOANS LOCAL LOGOS LOWER MAKER MEDIA MERIT METAL MODEL MONEY MONTH MOTOR NOTES OFFER ORDER OTHER OUTER OWNER PANEL PAPER PARTS PHASE PHONE PILOT PITCH PLANT PLANS POINT
POWER PRESS PRICE PRIME PRINT PRIZE PROOF PROXY QUOTA QUOTE RADIO RAISE RALLY RANGE RATES RATIO REACH REPLY RIGHT RIVAL ROUTE ROYAL RULES SALES SCALE SCOPE SCORE SERVE SHARE
SHIFT SHIPS SHOPS SHORT SKILL SLUMP SMART SOLAR SPEND STAFF STAGE STAKE START STEEL STOCK STORE STYLE SUPER SURGE TAXES TEAMS TERMS THEME TIMES TITLE TOTAL TOKEN TOOLS TOPIC TOWER TRACK TRADE TRAIN
TREND TRUCK TRUST TUTOR UNION UNITS UPPER USAGE VALUE VIDEO VOTES WAGES WASTE WATER WHEAT WORTH YIELD
ABOVE ADAPT ADMIT ADOPT ADULT AGREE AHEAD ALERT ALIGN ALLOW ALTER AMONG APART APPLY ARENA ARISE ASIDE AVOID AWARE BASIC BEGIN BELOW BLOCK BOOKS BREAK BRING BROAD BULKY
CABLE CALLS CARRY CAUSE CLEAN CLEAR CLICK CLOSE COAST COMET COUNT COURT CREDO CROSS CROWD DAILY DATED DEPTH DIGIT DOUBT DOZEN DREAM EAGER EARLY EARTH EIGHT ELECT ELITE EMAIL EMPTY
ENACT ENJOY ENTER EQUAL ERROR ETHIC EXACT EXIST EXPERT FACTS FAIRS FAITH FIRST FLASH FOUND FRAME FRESH FRONT FRUIT GIANT GLOBE GOALS GREAT GREEN HEART HEAVY HUMAN
IDEAL IMAGE INNER INTRO JUDGE KNOWN LAYER LEADS LEARN LEAST LIGHT LINKS LOYAL LUNCH MAJOR MARCH MATCH MAYOR MINOR MIXED MOUNT NEEDS NERVE NIGHT NOISE NORTH NOVEL OCEAN OFTEN
OPENS PARTY PEACE PIECE PLACE PLAIN PLATE POUND PRIDE PRIOR PROUD QUICK QUIET RAPID READY REFER RENEW RESET RIDER RIVER ROBOT ROUGH ROUND SCENE SENSE SETUP SEVEN SHAPE SHARP
SHEET SHOWS SIGHT SINCE SIXTY SLIDE SMALL SOLID SOLVE SOUND SOUTH SPACE SPARE SPEAK SPEED SPLIT SPORT STAND STATE STEPS STILL STONE STORY STRIP STUDY SUITE SWIFT TABLE TASKS TASTE THANK
THIRD THREE TIGHT TODAY TOUCH TRACE TRIAL TRUTH TWICE UNDER UNTIL URBAN URGED USERS USUAL VALID VISIT VITAL VOICE WATCH WHEEL WHOLE WOMEN WORKS WORLD WRITE YEARS YOUNG ZONES
SPARK CREST SOLAR ADOBE ALPHA AUDIO CLIMB ORGAN OPERA IRONS ACTOR AROMA ARRAY EXCEL INTEL PAYEE ENVOY ORBIT EXAMS ACUTE ICONS UNITE UNITY NAVAL ALONE ELDER OASIS PIANO OLIVE`.split(/\s+/);
const facts = new Map(BIZWORD_PUZZLES.filter((p) => p.answer.length === 5).map((p) => [p.answer, p]));
const PLAIN = [...new Set(WORDS)].filter((w) => w.length === 5);

const PER_REGION: [RegionCode, number][] = [['GLOBAL', 24], ['IN', 5], ['AU', 5], ['US', 4], ['GB', 5]];
const out: string[] = [];
const seen = new Set<string>();
const uses = new Map<string, number>();
const order = (list: string[], seed: string) => [...list].sort((a, b) => hashString(a + seed) - hashString(b + seed));

/** Fills the six words around a fixed top word, or returns null. */
function build(star: string, slot: number, seed: string): string[] | null {
  const ok = (w: string) => (uses.get(w) ?? 0) < 3;
  const pool = order([...PLAIN, ...facts.keys()].filter((w) => facts.get(w)?.regions.includes('GLOBAL') ?? true), seed).filter((w) => w !== star && ok(w));
  const words: (string | undefined)[] = new Array(6).fill(undefined);
  words[slot] = star;
  // across a (0..2) crosses down d (3..5) at letter 2d of a and 2a of d
  const fits = (i: number, w: string) =>
    i < 3
      ? [0, 1, 2].every((d) => !words[3 + d] || words[3 + d]![2 * i] === w[2 * d])
      : [0, 1, 2].every((a) => !words[a] || words[a]![2 * (i - 3)] === w[2 * a]);
  const slots = [0, 3, 4, 5, 1, 2].filter((i) => i !== slot);
  const go = (n: number): boolean => {
    if (n === slots.length) return true;
    const i = slots[n]!;
    for (const w of pool) {
      if (words.includes(w) || !fits(i, w)) continue;
      words[i] = w;
      if (go(n + 1)) return true;
      words[i] = undefined;
    }
    return false;
  };
  return go(0) ? (words as string[]) : null;
}

/** Mixes the grid with 10 swaps that each put two letters out of place, so 10 swaps always solve it. */
function scramble(solution: string, seed: string): string {
  const cells = solution.split('');
  const free = order([...Array(25).keys()].filter((i) => !HOLES.includes(i)).map(String), seed).map(Number);
  // Cycles of three: each takes two swaps to make and two to undo. 5 cycles, 15 letters moved.
  for (let c = 0; c + 2 < 15; c += 3) {
    const [a, b, d] = [free[c]!, free[c + 1]!, free[c + 2]!];
    [cells[a], cells[b], cells[d]] = [cells[b]!, cells[d]!, cells[a]!];
  }
  return cells.join('');
}

for (const [region, count] of PER_REGION) {
  const stars = [...facts.values()].filter((p) => p.regions.includes(region)).map((p) => p.answer);
  for (let n = 0, tries = 0; n < count && tries < 300; tries++) {
    const star = stars[tries % stars.length]!;
    const seed = `${region}${tries}`;
    const words = build(star, hashString(seed) % 6, seed);
    if (!words) continue;
    const solution = weave(words)!;
    const key = [...words].sort().join();
    if (seen.has(key)) continue;
    seen.add(key);
    words.forEach((w) => uses.set(w, (uses.get(w) ?? 0) + 1));
    n++;
    const p = facts.get(star)!;
    const id = `gs-${region === 'GLOBAL' ? 'g' : region.toLowerCase()}-${String(n).padStart(3, '0')}`;
    out.push(
      `  { id: '${id}', gameType: 'gridswap', category: '${p.category}', regions: ['${region}'], sector: '${p.sector}', difficulty: '${(['easy', 'medium', 'hard'] as const)[n % 3]}',\n` +
        `    words: [${words.map((w) => `'${w}'`).join(', ')}], start: '${scramble(solution, seed)}',\n    fact: ${JSON.stringify(`${star}: ${p.fact}`)} },`,
    );
  }
}
writeFileSync(
  resolve(__dirname, '../src/content/grid-puzzles.ts'),
  `// Generated by scripts/generate-grids.ts. Do not edit by hand.\nimport type { GridPuzzle } from '../games/gridswap/gridswap';\n\nexport const GRID_PUZZLES: GridPuzzle[] = [\n${out.join('\n')}\n];\n`,
);
console.log(`Wrote ${out.length} grids`);
