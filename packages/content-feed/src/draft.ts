import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { CATEGORIES, COUNTRIES, SECTORS, type Category, type RegionCode, type Sector } from '@bizquest/game-engine';
import { z } from 'zod';

/** One puzzle idea, before any checks. */
export const DraftSchema = z.object({
  answer: z.string(),
  hints: z.array(z.string()),
  fact: z.string(),
  category: z.enum(CATEGORIES.map((c) => c.code) as [Category, ...Category[]]),
  sector: z.enum(SECTORS as [Sector, ...Sector[]]),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  source_url: z.string(),
});
export type Draft = z.infer<typeof DraftSchema>;
const ReplySchema = z.object({ puzzles: z.array(DraftSchema) });

export interface DraftBatch {
  drafts: Draft[];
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

export function prompt(region: RegionCode, count: number, taken: string[]): string {
  const country = COUNTRIES.find((c) => c.code === region)?.name;
  const about = country
    ? `about business in ${country}: companies and brands people there know, its markets, regulators, and recent business news`
    : 'about business anywhere in the world: terms, ideas and companies that players in any country would recognise';
  return `Write ${count} puzzles for BizWord, a daily word game where players guess a business word and then read a short fact about it. Make them ${about}. Mix well-known names with a few harder ones, and spread them across sectors and categories. Use web search to find ideas that are current and to confirm every fact.

Each puzzle needs:
- answer: one word of 5 to 8 letters, A to Z only, in capitals. For a company, use the name people say (no spaces, digits or punctuation).
- hints: 3 short clues, from vague to specific. No clue may contain the answer.
- fact: one or two plain sentences that teach something surprising and will still be true next year. Prefer founding stories and how a business works over share prices, rankings or who the current boss is. Use your own words.
- category: ${CATEGORIES.map((c) => `${c.code} (${c.blurb})`).join('; ')}.
- sector: the closest match from the allowed list.
- difficulty: how hard the word is to guess for an ordinary adult in the target audience.
- source_url: the page from your search results that confirms the fact. Copy its address exactly.

Leave out anything you could not confirm, private individuals, active court cases, politics, and anything unsuitable for teenagers. Fewer good puzzles are better than ${count} doubtful ones.

These answers are already used, so choose others:
${taken.join(', ')}`;
}

export async function draftPuzzles(ask: Ask, args: { model: string; region: RegionCode; count: number; taken: string[] }): Promise<DraftBatch> {
  const params: Params = {
    model: args.model,
    max_tokens: 32000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: betaZodOutputFormat(ReplySchema) },
    // 'direct' returns search results in the reply itself, which the source check needs.
    tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 10, allowed_callers: ['direct'] }],
    messages: [{ role: 'user', content: prompt(args.region, args.count, args.taken) }],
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
    return { drafts: ReplySchema.parse(JSON.parse(text.text)).puzzles, sources };
  }
  throw new Error('No usable drafts: the search did not finish');
}
