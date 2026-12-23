import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { CATEGORIES, COUNTRIES, SECTORS, type Category, type RegionCode, type Sector } from '@bizquest/game-engine';
import { z } from 'zod';

import type { Taken } from './check';

const shared = {
  fact: z.string(),
  category: z.enum(CATEGORIES.map((c) => c.code) as [Category, ...Category[]]),
  sector: z.enum(SECTORS as [Sector, ...Sector[]]),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  source_url: z.string(),
  news_note: z.string().nullable(),
};
const WordSchema = z.object({ answer: z.string(), hints: z.array(z.string()), ...shared });
const QuizSchema = z.object({ question: z.string(), answer: z.string(), wrong_options: z.array(z.string()), ...shared });

/** One puzzle idea, before any checks: a BizWord word or a quiz question. */
export const DraftSchema = z.union([QuizSchema, WordSchema]);
export type WordDraft = z.infer<typeof WordSchema>;
export type QuizDraft = z.infer<typeof QuizSchema>;
export type Draft = z.infer<typeof DraftSchema>;
const ReplySchema = z.object({ report: z.string(), puzzles: z.array(WordSchema), questions: z.array(QuizSchema) });

export interface DraftBatch {
  drafts: Draft[];
  /** The editor's own account of the run, for admins. */
  report: string;
  /** Every page the web search really returned, so made-up sources can be dropped. */
  sources: Set<string>;
}

type Params = Parameters<Anthropic['beta']['messages']['stream']>[0];

/** The one Anthropic call the feed makes. Tests pass a stand-in. */
export type Ask = (params: Params) => Promise<Anthropic.Beta.Messages.BetaMessage>;

export function claude(): Ask {
  const client = new Anthropic(); // reads ANTHROPIC_API_KEY
  return (params) => client.beta.messages.stream(params).finalMessage();
}

const MAX_RESUMES = 5;

export interface Wanted {
  words: number;
  questions: number;
}

export function prompt(region: RegionCode, count: Wanted, taken: Taken, today: string): string {
  const country = COUNTRIES.find((c) => c.code === region)?.name;
  const about = country
    ? `about business in ${country}: companies and brands people there know, its markets, regulators, and recent business news`
    : 'about business anywhere in the world: terms, ideas and companies that players in any country would recognise';
  return `You are the content editor of BizQuest, an app with daily business games. In BizWord, players guess a business word. In Business Quiz, they answer a question with four options. After each round they read a short fact. Today is ${today}. Prepare ${count.words} words and ${count.questions} quiz questions ${about}.

Start by searching for the main business news of the past two weeks${country ? ` in ${country}` : ' around the world'}. Base about half of your ideas on it: a company, product, idea or term that people are hearing about right now. Choose the rest for variety. Mix well-known names with a few harder ones, spread them across sectors and categories, and confirm every fact with a search.

Each word needs:
- answer: one word of 5 to 8 letters, A to Z only, in capitals. For a company, use the name people say (no spaces, digits or punctuation).
- hints: exactly 3 clues, each a full sentence that gives a player something to work with. No clue may contain the answer. A bare topic such as "Marketing" or "Stock exchange" is useless, because nobody can tell what to do with it.
  1. Where people meet it or why it matters, told in a playful or surprising way. Tricky, but fair: it should make sense once you know the answer. A second everyday meaning of the word is a good trick.
  2. A natural sentence somebody might say, in quotation marks, with ____ where the answer goes.
  3. A plain description that a player who knows the word will recognise.
  For example, for MARGIN: "Supermarkets live with a thin one, while luxury handbags enjoy a fat one." / "“We sell a lot, but our ____ is only 3%.”" / "The share of the selling price that a business keeps after costs."

Each quiz question needs:
- question: one clear sentence of at most 120 characters, with exactly one right answer that will still be right next year.
- answer: the right option, at most 40 characters.
- wrong_options: exactly 3 wrong options of the same kind and about the same length. Each must be believable and clearly wrong.

Every word and question also needs:
- fact: one or two plain sentences that teach something surprising and will still be true next year. For a quiz question, add something new and don't just repeat the answer. News decides what you pick, but the fact itself must not be the news. Prefer founding stories and how a business works over share prices, rankings or who the current boss is. Use your own words.
- category: ${CATEGORIES.map((c) => `${c.code} (${c.blurb})`).join('; ')}.
- sector: the closest match from the allowed list.
- difficulty: how hard it is for an ordinary adult in the target audience.
- source_url: the page from your search results that confirms the fact. Copy its address exactly.
- news_note: for an idea that came from the news, one sentence for the reviewer on what happened and when. Otherwise null. Players never see this.

Leave out anything you could not confirm, private individuals, active court cases, politics, and anything unsuitable for teenagers. A few good ones are better than the full number with doubtful ones.

Also write a report for the person who reviews your drafts, in 3 to 5 plain sentences: which stories you looked at, which ones you used, what you left out and why, and anything they should double-check.

These words are already used, so choose others:
${taken.words.join(', ')}

These questions are already used, so ask about something else:
${taken.questions.join('\n')}`;
}

export async function draftPuzzles(ask: Ask, args: { model: string; region: RegionCode; count: Wanted; taken: Taken; today: string }): Promise<DraftBatch> {
  const params: Params = {
    model: args.model,
    max_tokens: 32000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: betaZodOutputFormat(ReplySchema) },
    // 'direct' returns search results in the reply itself, which the source check needs.
    tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 15, allowed_callers: ['direct'] }],
    messages: [{ role: 'user', content: prompt(args.region, args.count, args.taken, args.today) }],
  };

  const sources = new Set<string>();
  const messages = [...params.messages];
  for (let turn = 0; turn <= MAX_RESUMES; turn++) {
    const reply = await ask({ ...params, messages });
    for (const block of reply.content) {
      // On a search error, content is an object instead of a list.
      if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
        for (const r of block.content) sources.add(r.url);
      }
    }
    if (reply.stop_reason === 'pause_turn') {
      messages.push({ role: 'assistant', content: reply.content });
      continue;
    }
    if (reply.stop_reason !== 'end_turn') throw new Error(`No usable drafts: the model stopped with "${reply.stop_reason}"`);
    const text = reply.content.filter((b) => b.type === 'text').at(-1);
    if (!text) throw new Error('No usable drafts: empty reply');
    const { puzzles, questions, report } = ReplySchema.parse(JSON.parse(text.text));
    return { drafts: [...puzzles, ...questions], report, sources };
  }
  throw new Error('No usable drafts: the search did not finish');
}
