/**
 * Game types shown in the app. "available: false" entries are on the roadmap
 * and appear as "Coming soon". To add a game:
 *   1. write its plugin in packages/game-engine and register it
 *   2. add a board component in src/components
 *   3. flip available to true here and add a route under src/app/play
 */
export interface CatalogEntry {
  id: string;
  name: string;
  blurb: string;
  emoji: string;
  available: boolean;
}

export const GAME_CATALOG: CatalogEntry[] = [
  { id: 'bizword', name: 'BizWord', blurb: 'Guess the business word in six tries', emoji: '\u{1F520}', available: true },
  { id: 'gridswap', name: 'Grid Swap', blurb: 'Swap letters to fix a grid of business words', emoji: '\u{1F9E9}', available: false },
  { id: 'logos', name: 'Logo Guess', blurb: 'Name the company from part of its logo', emoji: '\u{1F3F7}\uFE0F', available: false },
  { id: 'quiz', name: 'Business Quiz', blurb: 'Quick-fire questions by sector', emoji: '\u{1F4C8}', available: false },
];
