import type { AnyPuzzle } from '@bizquest/game-engine';

import { BizWordBoard } from './BizWordBoard';
import type { BoardProps } from './boardKit';
import { GridSwapBoard } from './GridSwapBoard';
import { LogoBoard } from './LogoBoard';
import { QuizBoard } from './QuizBoard';

/** The right board for a puzzle. Add new games here. */
export function GameBoard({ puzzle, ...rest }: BoardProps<AnyPuzzle>) {
  switch (puzzle.gameType) {
    case 'bizword':
      return <BizWordBoard puzzle={puzzle} {...rest} />;
    case 'quiz':
      return <QuizBoard puzzle={puzzle} {...rest} />;
    case 'logos':
      return <LogoBoard puzzle={puzzle} {...rest} />;
    case 'gridswap':
      return <GridSwapBoard puzzle={puzzle} {...rest} />;
  }
}
