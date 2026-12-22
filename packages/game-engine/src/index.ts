export * from './types';
export * from './registry';
export * from './games/bizword/bizword';
export * from './games/quiz/quiz';
export * from './games/logos/logos';
export * from './games/gridswap/gridswap';
export * from './games/any';
export * from './content/selection';
export * from './geography/scope';
export * from './content/bizword-puzzles';
export * from './content/quiz-questions';
export * from './content/logo-puzzles';
export * from './content/grid-puzzles';
export * from './content/bank';
export * from './match/match';
export * from './profile/profile';

import { registerGame, listGames } from './registry';
import { bizWord } from './games/bizword/bizword';
import { gridSwap } from './games/gridswap/gridswap';
import { logoGuess } from './games/logos/logos';
import { quiz } from './games/quiz/quiz';

// Built-in games. A new game registers here.
for (const game of [bizWord, quiz, logoGuess, gridSwap]) {
  if (!listGames().some((g) => g.id === game.id)) registerGame(game);
}
