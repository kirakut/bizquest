import type Anthropic from '@anthropic-ai/sdk';
import { readFileSync } from 'node:fs';
import { BIZWORD_PUZZLES, puzzleKey, type RegionCode } from '@bizquest/game-engine';
import { describe, expect, it } from 'vitest';

import { checkDrafts } from '../src/check';
import { draftPuzzles, prompt, type Ask, type Draft, type QuizDraft, type WordDraft } from '../src/draft';

const URL_OK = 'https://example.com/a';
const NONE = { words: [], questions: [] };
const draft = (over: Partial<WordDraft> = {}): WordDraft => ({
  answer: 'ZEBRA', hints: ['It has stripes, and so do its best customers', 'We print our barcodes on a ____', 'An American maker of label printers'], fact: 'A fact.', category: 'companies', sector: 'Technology',
  difficulty: 'medium', source_url: URL_OK, news_note: null, ...over,
});
const question = (over: Partial<QuizDraft> = {}): QuizDraft => ({
  question: 'Who makes label printers?', answer: 'Zebra', wrong_options: ['Lion', 'Puma', 'Jaguar'], fact: 'A fact.', category: 'companies',
  sector: 'Technology', difficulty: 'medium', source_url: URL_OK, news_note: null, ...over,
});
const why = (d: Draft, words: string[] = []) => checkDrafts([d], 'US', { words, questions: ['who is taken?'] }, new Set([URL_OK])).dropped[0]?.why;

describe('checkDrafts', () => {
  it('keeps a good draft, tagged with the region it was made for', () => {
    const { keep } = checkDrafts([draft({ answer: ' zebra ' })], 'US', NONE, new Set([URL_OK]));
    expect(keep).toMatchObject([{ regions: ['US'], payload: { answer: 'ZEBRA' }, source_url: URL_OK }]);
  });
  it('drops drafts a reviewer should not see', () => {
    expect(why(draft({ answer: 'JP MORGAN' }))).toMatch(/A-Z/);
    expect(why(draft({ hints: ['You can meet a zebra crossing here'] }))).toMatch(/gives away/);
    expect(why(draft({ hints: ['Marketing'] }))).toMatch(/too short to help/);
    expect(why(draft({ fact: ' ' }))).toMatch(/fact/);
    expect(why(draft(), ['zebra'])).toBe('already used');
    expect(why(draft({ source_url: 'https://made-up.example' }))).toMatch(/source/);
  });
  it('checks quiz questions too', () => {
    const { keep } = checkDrafts([question()], 'US', { words: ['zebra'], questions: [] }, null);
    expect(keep).toMatchObject([{ game_type: 'quiz', payload: { question: 'Who makes label printers?', options: ['Zebra', 'Lion', 'Puma', 'Jaguar'], answer: 'Zebra' } }]);
    expect(why(question({ wrong_options: ['Lion', 'zebra', 'Puma'] }))).toMatch(/four different/);
    expect(why(question({ wrong_options: ['Lion'] }))).toMatch(/four different/);
    expect(why(question({ question: 'Who is taken? ' }))).toBe('already used');
  });
  it('drops the second of two drafts with the same answer', () => {
    expect(checkDrafts([draft(), draft()], 'US', NONE, null)).toMatchObject({ keep: [{}], dropped: [{ why: 'already used' }] });
  });
});

describe('draftPuzzles', () => {
  const reply = (stop_reason: string, content: unknown[]) => ({ stop_reason, content }) as Anthropic.Beta.Messages.BetaMessage;
  const search = { type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: URL_OK }] };
  const args = { model: 'm', region: 'US' as const, count: { words: 2, questions: 1 }, taken: NONE, today: '2027-01-04' };

  it('resumes a paused search and collects sources from every turn', async () => {
    const replies = [reply('pause_turn', [search]), reply('end_turn', [{ type: 'text', text: 'x' }, { type: 'text', text: JSON.stringify({ report: 'Looked at two stories.', puzzles: [draft()], questions: [question()] }) }])];
    const seen: number[] = [];
    const ask: Ask = async (p) => (seen.push(p.messages.length), replies.shift()!);
    const batch = await draftPuzzles(ask, args);
    expect(seen).toEqual([1, 2]);
    expect(batch.drafts).toHaveLength(2);
    expect(batch.report).toBe('Looked at two stories.');
    expect(batch.sources.has(URL_OK)).toBe(true);
  });
  it('refuses to use a reply that was cut short', async () => {
    for (const stop of ['refusal', 'max_tokens', 'schema_enforcement_failed']) {
      await expect(draftPuzzles(async () => reply(stop, []), args)).rejects.toThrow(stop);
    }
  });
  it('names the country and the used answers in the prompt', () => {
    expect(prompt('IN', { words: 5, questions: 3 }, { words: ['apple'], questions: ['who is taken?'] }, '2027-01-04')).toMatch(/2027-01-04[\s\S]*5 words and 3 quiz[\s\S]*India[\s\S]*apple[\s\S]*who is taken/);
  });
});

it('the starter file passes every check', () => {
  const file = JSON.parse(readFileSync(new URL('../samples/starter.json', import.meta.url), 'utf8')) as Record<RegionCode, Draft[]>;
  const taken = { words: BIZWORD_PUZZLES.map(puzzleKey), questions: [] };
  for (const [region, drafts] of Object.entries(file)) {
    expect(checkDrafts(drafts, region as RegionCode, taken, null).dropped, region).toEqual([]);
  }
});
