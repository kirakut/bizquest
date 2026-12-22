import type { GameType } from '@bizquest/game-engine';

/**
 * Game types shown in the app. To add a game:
 *   1. write its plugin in packages/game-engine and register it
 *   2. add a board in src/components and list it in GameBoard.tsx
 *   3. add its scoring and checks to the database, and an entry here
 */
export interface CatalogEntry {
  id: GameType;
  name: string;
  blurb: string;
  emoji: string;
}

export const GAME_CATALOG: CatalogEntry[] = [
  { id: 'bizword', name: 'BizWord', blurb: 'Guess the business word in six tries', emoji: '\u{1F520}' },
  { id: 'gridswap', name: 'Grid Swap', blurb: 'Swap letters to fix a grid of business words', emoji: '\u{1F9E9}' },
  { id: 'logos', name: 'Logo Guess', blurb: 'Name the company from its colours and clues', emoji: '\u{1F3F7}\uFE0F' },
  { id: 'quiz', name: 'Business Quiz', blurb: 'Quick-fire questions with four answers', emoji: '\u{1F4C8}' },
];

export function catalogEntry(id: string | undefined): CatalogEntry {
  return GAME_CATALOG.find((g) => g.id === id) ?? GAME_CATALOG[0]!;
}
