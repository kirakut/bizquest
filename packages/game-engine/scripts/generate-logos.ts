/*
 * Writes src/content/logo-art.ts: the drawings used by logo-puzzles.ts.
 * The two icon collections are large and only needed here, so install them just for the run:
 *   npm install --no-save simple-icons@16 @iconify-json/arcticons@1
 *   npm run generate-logos
 * "a:name" rows come from Arcticons (line drawings, CC BY-SA 4.0), the rest from Simple Icons (CC0).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const load = createRequire(resolve(process.env.ICONS_FROM ?? __dirname, 'x.js'));
const simple = Object.values(load('simple-icons') as Record<string, { title: string; hex: string; path: string }>);
const lines = (load('@iconify-json/arcticons/icons.json') as { icons: Record<string, { body: string }> }).icons;

const round = (n: number) => String(Math.round(n * 1000) / 1000);
/** Circles, ellipses and rounded boxes as path data, so the app only has to draw paths. */
function shapeToPath(tag: string, attrs: string): string {
  const get = (name: string) => Number(attrs.match(new RegExp(`\\b${name}="([^"]+)"`))?.[1] ?? 0);
  const turn = attrs.match(/transform="rotate\((-?[\d.]+) ([\d.]+) ([\d.]+)\)"/);
  // Only an ellipse turned around its own centre is needed so far.
  if (/transform=/.test(attrs) && !(tag === 'ellipse' && turn && Number(turn[2]) === get('cx') && Number(turn[3]) === get('cy'))) {
    throw new Error(`This transform on <${tag}> isn't supported`);
  }
  // Paths are joined into one, so one that starts with a relative move has to start from 0,0 again.
  if (tag === 'path') return attrs.match(/\bd="([^"]+)"/)![1]!.replace(/^m/, 'M0 0m');
  if (tag === 'circle' || tag === 'ellipse') {
    const [x, y] = [get('cx'), get('cy')];
    const [rx, ry] = tag === 'circle' ? [get('r'), get('r')] : [get('rx'), get('ry')];
    const angle = Number(turn?.[1] ?? 0);
    const [dx, dy] = [rx * Math.cos((angle * Math.PI) / 180), rx * Math.sin((angle * Math.PI) / 180)];
    const half = (sign: number) => `a${rx} ${ry} ${angle} 1 0 ${round(2 * dx * sign)} ${round(2 * dy * sign)}`;
    return `M${round(x - dx)} ${round(y - dy)}${half(1)}${half(-1)}z`;
  }
  if (tag === 'rect') {
    const [x, y, w, h] = [get('x'), get('y'), get('width'), get('height')];
    const r = get('rx') || get('ry');
    const a = (dx: number, dy: number) => (r ? `a${r} ${r} 0 0 1 ${dx} ${dy}` : '');
    return `M${round(x + r)} ${y}h${round(w - 2 * r)}${a(r, r)}v${round(h - 2 * r)}${a(-r, r)}h${round(2 * r - w)}${a(-r, -r)}v${round(2 * r - h)}${a(r, -r)}z`;
  }
  throw new Error(`<${tag}> isn't supported`);
}

const source = readFileSync(resolve(__dirname, '../src/content/logo-puzzles.ts'), 'utf8');
// The art column sits between the answer and the first clue of each row.
const rows = [...source.matchAll(/^ {2}\['lg-[^']+', (?:'[A-Z]+'|WORLD_US), '[A-Z_]+', '\w+', '\w+', '\w+', '(?:\\'|[^'])+', '((?:\\'|[^'])+)'/gm)];
if (rows.length !== [...source.matchAll(/^ {2}\['lg-/gm)].length) throw new Error('Some rows could not be read');

const out = rows.map(([, raw]) => {
  const name = raw!.split('#')[0]!.replace(/\\u([0-9a-f]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))).replace(/\\'/g, "'");
  if (name.startsWith('a:')) {
    const icon = lines[name.slice(2)];
    if (!icon) throw new Error(`Arcticons has no "${name}"`);
    if (/<(defs|clipPath|mask|use)\b|<g[^>]*transform/.test(icon.body)) throw new Error(`${name} is too complex`);
    const d = [...icon.body.matchAll(/<(?!g\b)(\w+)\s([^>]*?)\/?>/g)].map((m) => shapeToPath(m[1]!, m[2]!)).join('');
    return [name, { size: 48, line: true, color: '#111111', d }];
  }
  const icon = simple.find((i) => i?.title === name || i?.title?.replace(/\u2019/g, "'") === name.replace(/\u2019/g, "'"));
  if (!icon) throw new Error(`Simple Icons has no "${name}"`);
  return [name, { size: 24, color: `#${icon.hex}`, d: icon.path }];
});
const file = `// Made by scripts/generate-logos.ts. Do not edit by hand. Sources and rights: docs/LOGOS.md
import type { LogoArt } from '../games/logos/logos';

export const LOGO_ART: Record<string, LogoArt> = {
${out.map(([name, art]) => `  ${JSON.stringify(name)}: ${JSON.stringify(art)},`).join('\n')}
};
`;
writeFileSync(resolve(__dirname, '../src/content/logo-art.ts'), file);
console.log(`Wrote ${out.length} logos, ${Math.round(file.length / 1024)} KB`);
