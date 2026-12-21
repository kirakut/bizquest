import { bizWord, type BizWordPuzzle, type RegionCode } from '@bizquest/game-engine';

import type { Draft } from './draft';

/** A row for the puzzle_candidates table. */
export interface Candidate {
  regions: RegionCode[];
  category: string;
  sector: string;
  difficulty: string;
  fact: string;
  payload: { answer: string; hints: string[]; maxGuesses: number };
  source_url: string | null;
  news_note: string | null;
}

export interface Checked {
  keep: Candidate[];
  dropped: { answer: string; why: string }[];
}

/**
 * Throws out drafts a reviewer shouldn't have to look at: broken puzzles,
 * answers used before (live, waiting or rejected), and sources that weren't
 * in the search results. `sources` is null for hand-written files.
 */
export function checkDrafts(drafts: Draft[], region: RegionCode, taken: Iterable<string>, sources: ReadonlySet<string> | null): Checked {
  const used = new Set(taken);
  const result: Checked = { keep: [], dropped: [] };
  for (const d of drafts) {
    const answer = d.answer.trim().toUpperCase();
    const hints = d.hints.map((h) => h.trim()).filter(Boolean);
    const puzzle: BizWordPuzzle = {
      id: answer, gameType: 'bizword', regions: [region], category: d.category, sector: d.sector, difficulty: d.difficulty, fact: d.fact.trim(), answer, hints,
    };
    const problem = used.has(answer)
      ? 'already used'
      : (bizWord.validatePuzzle(puzzle)[0] ?? (sources && !sources.has(d.source_url) ? 'source was not in the search results' : null));
    if (problem) {
      result.dropped.push({ answer, why: problem });
      continue;
    }
    used.add(answer);
    result.keep.push({
      regions: [region],
      category: d.category,
      sector: d.sector,
      difficulty: d.difficulty,
      fact: puzzle.fact,
      payload: { answer, hints, maxGuesses: 6 },
      source_url: /^https?:\/\//.test(d.source_url) ? d.source_url : null,
      news_note: d.news_note?.trim() || null,
    });
  }
  return result;
}
