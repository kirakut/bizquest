/*
 * The AI editor, run weekly. For each region: scan recent business news, draft
 * words and quiz questions, check them, put the good ones in the review queue and
 * file a report. Then schedule daily puzzles four weeks ahead from what is live. Nothing here publishes a puzzle: an admin
 * approves each draft in the admin page.
 *
 *   npm run feed                                  all regions
 *   npm run feed -- --region AU --count 3 --questions 2         one region
 *   npm run feed -- --file samples/starter.json   load hand-written drafts, no AI
 *   npm run feed -- --schedule-only               just fill the calendar
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { COUNTRIES, puzzleKey, type AnyPuzzle, type RegionCode } from '@bizquest/game-engine';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

import { checkDrafts, type Checked, type Taken } from './check';
import { DraftSchema, claude, draftPuzzles } from './draft';

const REGIONS: RegionCode[] = [...COUNTRIES.map((c) => c.code), 'GLOBAL'];
const DAYS_AHEAD = 28;

const { values: opts } = parseArgs({
  options: {
    region: { type: 'string' },
    count: { type: 'string', default: '6' },
    questions: { type: 'string', default: '4' },
    file: { type: 'string' },
    'schedule-only': { type: 'boolean', default: false },
  },
});

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Set ${name} first (see docs/BACKEND.md)`);
  return v;
}

/** Printed, and shown on the run's GitHub page. That page can be public, so never include answers. */
function report(line: string): void {
  console.log(line);
  for (const file of [process.env.GITHUB_STEP_SUMMARY, process.env.REPORT_FILE]) if (file) appendFileSync(file, `${line}\n\n`);
}

async function main(): Promise<boolean> {
  const count = { words: Number(opts.count), questions: Number(opts.questions) };
  for (const n of Object.values(count)) {
    if (!Number.isInteger(n) || n < 0 || n > 20) throw new Error('--count and --questions must be 0 to 20');
  }
  const regions = opts.region ? REGIONS.filter((r) => r === opts.region) : REGIONS;
  if (regions.length === 0) throw new Error(`--region must be one of ${REGIONS.join(', ')}`);

  const db = createClient(need('SUPABASE_URL'), need('SUPABASE_SECRET_KEY'), { auth: { persistSession: false } });
  const must = <T>(r: { data: T; error: { message: string } | null }): T => {
    if (r.error) throw new Error(r.error.message);
    return r.data;
  };

  /** Everything ever used or proposed, so rejected ideas don't come back. */
  const taken: Taken = { words: [], questions: [] };
  const take = (gameType: string, payload: Record<string, unknown>) => {
    const key = puzzleKey({ gameType, ...payload } as AnyPuzzle);
    if (gameType === 'bizword') taken.words.push(key);
    if (gameType === 'quiz') taken.questions.push(key);
  };
  for (const table of ['puzzles', 'puzzle_candidates']) {
    for (let from = 0; ; from += 1000) {
      const rows = must(await db.from(table).select('id, game_type, payload').order('id').range(from, from + 999)) as { game_type: string; payload: Record<string, unknown> }[];
      rows.forEach((r) => take(r.game_type, r.payload));
      if (rows.length < 1000) break;
    }
  }

  async function queue(region: RegionCode, source: string, make: () => Promise<Checked & { report?: string }>): Promise<boolean> {
    const run = must(await db.from('feed_runs').insert({ region, source }).select('id').single()) as { id: string };
    try {
      const { keep, dropped, report: written } = await make();
      if (keep.length) must(await db.from('puzzle_candidates').insert(keep.map((c) => ({ ...c, feed_run_id: run.id }))));
      keep.forEach((c) => take(c.game_type, c.payload));
      must(await db.from('feed_runs').update({ drafted: keep.length, dropped: dropped.length, report: written }).eq('id', run.id));
      const news = keep.filter((c) => c.news_note).length;
      report(`**${region}**: ${keep.length} drafts to review${news ? `, ${news} from recent news` : ''}${dropped.length ? `. ${dropped.length} dropped by the automatic checks` : ''}`);
      return true;
    } catch (e) {
      // One region failing shouldn't stop the others or the calendar.
      const error = e instanceof Error ? e.message : String(e);
      must(await db.from('feed_runs').update({ error }).eq('id', run.id));
      report(`**${region}**: failed. ${error}`);
      return false;
    }
  }

  let ok = true;
  if (opts.file) {
    const file = opts.file;
    const byRegion = z.partialRecord(z.enum(REGIONS), z.array(DraftSchema)).parse(JSON.parse(readFileSync(file, 'utf8')));
    for (const region of regions) {
      const drafts = byRegion[region];
      if (drafts) ok = (await queue(region, basename(file), async () => checkDrafts(drafts, region, taken, null))) && ok;
    }
  } else if (!opts['schedule-only']) {
    if (process.env.ANTHROPIC_API_KEY) {
      const model = process.env.FEED_MODEL || 'claude-opus-5-6';
      const ask = claude();
      for (const region of regions) {
        ok =
          (await queue(region, model, async () => {
            const today = new Date().toISOString().slice(0, 10);
            const batch = await draftPuzzles(ask, { model, region, count, taken, today });
            const checked = checkDrafts(batch.drafts, region, taken, batch.sources);
            const dropped = checked.dropped.map((d) => `${d.answer} (${d.why})`).join(', ');
            return { ...checked, report: batch.report + (dropped ? `\n\nDropped by the automatic checks: ${dropped}.` : '') };
          })) && ok;
      }
    } else {
      report('No ANTHROPIC_API_KEY, so no new drafts this time. Scheduling only.');
    }
  }

  const filled = must(await db.rpc('schedule_dailies', { p_days: DAYS_AHEAD }));
  report(`Daily puzzles are scheduled for the next ${DAYS_AHEAD} days (${filled} new).`);
  return ok;
}

main().then(
  (ok) => process.exit(ok ? 0 : 1),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
