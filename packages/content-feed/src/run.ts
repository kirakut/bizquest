/*
 * The AI editor, run weekly. For each region: scan recent business news, draft
 * puzzles, check them, put the good ones in the review queue and file a report. Then schedule daily puzzles four weeks
 * ahead from what is already live. Nothing here publishes a puzzle: an admin
 * approves each draft in the admin page.
 *
 *   npm run feed                                  all regions
 *   npm run feed -- --region AU --count 3         one region
 *   npm run feed -- --file samples/starter.json   load hand-written drafts, no AI
 *   npm run feed -- --schedule-only               just fill the calendar
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { COUNTRIES, type RegionCode } from '@bizquest/game-engine';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

import { checkDrafts, type Checked } from './check';
import { DraftSchema, claude, draftPuzzles } from './draft';

const REGIONS: RegionCode[] = [...COUNTRIES.map((c) => c.code), 'GLOBAL'];
const DAYS_AHEAD = 28;

const { values: opts } = parseArgs({
  options: {
    region: { type: 'string' },
    count: { type: 'string', default: '6' },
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
  const count = Number(opts.count);
  if (!Number.isInteger(count) || count < 1 || count > 20) throw new Error('--count must be 1 to 20');
  const regions = opts.region ? REGIONS.filter((r) => r === opts.region) : REGIONS;
  if (regions.length === 0) throw new Error(`--region must be one of ${REGIONS.join(', ')}`);

  const db = createClient(need('SUPABASE_URL'), need('SUPABASE_SECRET_KEY'), { auth: { persistSession: false } });
  const must = <T>(r: { data: T; error: { message: string } | null }): T => {
    if (r.error) throw new Error(r.error.message);
    return r.data;
  };

  /** Every answer ever used or proposed, so rejected ideas don't come back. */
  const taken = new Set<string>();
  for (const table of ['puzzles', 'puzzle_candidates']) {
    for (let from = 0; ; from += 1000) {
      const rows = must(await db.from(table).select('id, payload').order('id').range(from, from + 999)) as { payload: { answer: string } }[];
      rows.forEach((r) => taken.add(r.payload.answer));
      if (rows.length < 1000) break;
    }
  }

  async function queue(region: RegionCode, source: string, make: () => Promise<Checked & { report?: string }>): Promise<boolean> {
    const run = must(await db.from('feed_runs').insert({ region, source }).select('id').single()) as { id: string };
    try {
      const { keep, dropped, report: written } = await make();
      if (keep.length) must(await db.from('puzzle_candidates').insert(keep.map((c) => ({ ...c, feed_run_id: run.id }))));
      keep.forEach((c) => taken.add(c.payload.answer));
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
            const batch = await draftPuzzles(ask, { model, region, count, taken: [...taken], today });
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
