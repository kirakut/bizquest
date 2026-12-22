import type { AnyPuzzle } from '../games/any';
import { BIZWORD_PUZZLES } from './bizword-puzzles';
import { GRID_PUZZLES } from './grid-puzzles';
import { LOGO_PUZZLES } from './logo-puzzles';
import { QUIZ_QUESTIONS } from './quiz-questions';

/** Every puzzle that ships inside the app: for guests, and for the on-device version. */
export const PUZZLE_BANK: AnyPuzzle[] = [...BIZWORD_PUZZLES, ...QUIZ_QUESTIONS, ...LOGO_PUZZLES, ...GRID_PUZZLES];
