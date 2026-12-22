import type Anthropic from '@anthropic-ai/sdk';
import { readFileSync } from 'node:fs';
import { BIZWORD_PUZZLES, type RegionCode } from '@bizquest/game-engine';
import { describe, expect, it } from 'vitest';

import { checkDrafts } from '../src/check';
import { draftPuzzles, prompt, type Ask, type Draft } from '../src/draft';

const URL_OK = 'https://example.com/a';
const draft = (over: Partial<Draft> = {}): Draft => ({
  answer: 'ZEBRA', hints: ['Stripes', 'Barcodes', 'A label printer brand'], fact: 'A fact.', category: 'companies', sector: 'Technology',
  difficulty: 'medium', source_url: URL_OK, news_note: null, ...over,
});
const why = (d: Draft, taken: string[] = []) => checkDrafts([d], 'US', taken, new Set([URL_OK])).dropped[0]?.why;

describe('checkDrafts', () => {
  it('keeps a good draft, tagged with the region it was made for', () => {
    const { keep } = checkDrafts([draft({ answer: ' zebra ' })], 'US', [], new Set([URL_OK]));
    expect(keep).toMatchObject([{ regions: ['US'], payload: { answer: 'ZEBRA' }, source_url: URL_OK }]);
  });
  it('drops drafts a reviewer should not see', () => {
    expect(why(draft({ answer: 'JP MORGAN' }))).toMatch(/A-Z/);
    expect(why(draft({ hints: ['A zebra crossing'] }))).toMatch(/gives away/);
    expect(why(draft({ fact: ' ' }))).toMatch(/fact/);
    expect(why(draft(), ['ZEBRA'])).toBe('already used');
    expect(why(draft({ source_url: 'https://made-up.example' }))).toMatch(/source/);
  });
  it('drops the second of two drafts with the same answer', () => {
    expect(checkDrafts([draft(), draft()], 'US', [], null)).toMatchObject({ keep: [{}], dropped: [{ why: 'already used' }] });
  });
});

describe('draftPuzzles', () => {
  const reply = (stop_reason: string, content: unknown[]) => ({ stop_reason, content }) as Anthropic.Beta.Messages.BetaMessage;
  const search = { type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: URL_OK }] };
  const args = { model: 'm', region: 'US' as const, count: 2, taken: ['APPLE'], today: '2027-01-04' };

  it('resumes a paused search and collects sources from every turn', async () => {
    const replies = [reply('pause_turn', [search]), reply('end_turn', [{ type: 'text', text: 'x' }, { type: 'text', text: JSON.stringify({ report: 'Looked at two stories.', puzzles: [draft()] }) }])];
    const seen: number[] = [];
    const ask: Ask = async (p) => (seen.push(p.messages.length), replies.shift()!);
    const batch = await draftPuzzles(ask, args);
    expect(seen).toEqual([1, 2]);
    expect(batch.drafts).toHaveLength(1);
    expect(batch.report).toBe('Looked at two stories.');
    expect(batch.sources.has(URL_OK)).toBe(true);
  });
  it('refuses to use a reply that was cut short', async () => {
    for (const stop of ['refusal', 'max_tokens', 'schema_enforcement_failed']) {
      await expect(draftPuzzles(async () => reply(stop, []), args)).rejects.toThrow(stop);
    }
  });
  it('names the country and the used answers in the prompt', () => {
    expect(prompt('IN', 5, ['APPLE'], '2027-01-04')).toMatch(/2027-01-04[\s\S]*India[\s\S]*APPLE/);
  });
});

it('the starter file passes every check', () => {
  const file = JSON.parse(readFileSync(new URL('../samples/starter.json', import.meta.url), 'utf8')) as Record<RegionCode, Draft[]>;
  const taken = BIZWORD_PUZZLES.map((p) => p.answer);
  for (const [region, drafts] of Object.entries(file)) {
    expect(checkDrafts(drafts, region as RegionCode, taken, null).dropped, region).toEqual([]);
  }
});
