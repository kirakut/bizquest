import type { BizWordPuzzle } from './bizword/bizword';
import type { GridPuzzle } from './gridswap/gridswap';
import type { LogoPuzzle } from './logos/logos';
import type { QuizPuzzle } from './quiz/quiz';

/** A puzzle of any built-in game. Tell them apart by gameType. */
export type AnyPuzzle = BizWordPuzzle | QuizPuzzle | LogoPuzzle | GridPuzzle;
export type GameType = AnyPuzzle['gameType'];
export const GAME_TYPES: GameType[] = ['bizword', 'quiz', 'logos', 'gridswap'];

/** The solution in words, for "The answer was ..." lines. */
export function solutionText(p: AnyPuzzle): string {
  return p.gameType === 'gridswap' ? p.words.join(', ') : p.answer;
}

/** What makes two puzzles of one game the same puzzle. Same rule as puzzle_key in the database. */
export function puzzleKey(p: AnyPuzzle): string {
  if (p.gameType === 'quiz') return p.question.trim().toLowerCase();
  if (p.gameType === 'gridswap') return p.words.join();
  return p.answer.toLowerCase();
}
