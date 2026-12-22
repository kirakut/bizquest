import { getGame, puzzleKey, type AnyPuzzle, type PuzzleBase, type RegionCode } from '@bizquest/game-engine';

import type { Draft } from './draft';

/** A row for the puzzle_candidates table. */
export interface Candidate {
  game_type: string;
  regions: RegionCode[];
  category: string;
  sector: string;
  difficulty: string;
  fact: string;
  payload: Record<string, unknown>;
  source_url: string | null;
  news_note: string | null;
}

export interface Checked {
  keep: Candidate[];
  dropped: { answer: string; why: string }[];
}

/** What has been used before (live, waiting or rejected), by puzzleKey. */
export interface Taken {
  words: string[];
  questions: string[];
}

function toPuzzle(d: Draft, region: RegionCode): AnyPuzzle {
  const base: Omit<PuzzleBase, 'gameType'> = {
    id: 'draft', regions: [region], category: d.category, sector: d.sector, difficulty: d.difficulty, fact: d.fact.trim(),
  };
  const answer = d.answer.trim();
  if ('question' in d) {
    return { ...base, gameType: 'quiz', question: d.question.trim(), options: [answer, ...d.wrong_options.map((o) => o.trim())], answer };
  }
  return { ...base, gameType: 'bizword', answer: answer.toUpperCase(), hints: d.hints.map((h) => h.trim()).filter(Boolean), maxGuesses: 6 };
}

/**
 * Throws out drafts a reviewer shouldn't have to look at: broken puzzles,
 * ones used before, and sources that weren't in the search results. `sources`
 * is null for hand-written files.
 */
export function checkDrafts(drafts: Draft[], region: RegionCode, taken: Taken, sources: ReadonlySet<string> | null): Checked {
  const used = { bizword: new Set(taken.words), quiz: new Set(taken.questions), logos: new Set<string>(), gridswap: new Set<string>() };
  const result: Checked = { keep: [], dropped: [] };
  for (const d of drafts) {
    const puzzle = toPuzzle(d, region);
    const key = puzzleKey(puzzle);
    const problem = used[puzzle.gameType].has(key)
      ? 'already used'
      : (getGame(puzzle.gameType).validatePuzzle(puzzle)[0]?.replace(/^draft: /, '') ??
        (sources && !sources.has(d.source_url) ? 'source was not in the search results' : null));
    if (problem) {
      result.dropped.push({ answer: 'question' in d ? d.question : d.answer, why: problem });
      continue;
    }
    used[puzzle.gameType].add(key);
    const { id: _id, gameType, regions, category, sector, difficulty, fact, ...payload } = puzzle;
    result.keep.push({
      game_type: gameType, regions, category, sector, difficulty, fact, payload,
      source_url: /^https?:\/\//.test(d.source_url) ? d.source_url : null,
      news_note: d.news_note?.trim() || null,
    });
  }
  return result;
}
