export * from './types';
export * from './registry';
export * from './games/bizword/bizword';
export * from './content/selection';
export * from './geography/scope';
export * from './content/bizword-puzzles';
export * from './match/match';
export * from './profile/profile';

import { registerGame, listGames } from './registry';
import { bizWord } from './games/bizword/bizword';

// Built-in games. Future games (grid swap, logos, quizzes) register here.
if (!listGames().some((g) => g.id === bizWord.id)) registerGame(bizWord);
