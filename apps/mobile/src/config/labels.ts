import type { Difficulty } from '@bizquest/game-engine';

export const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: 'Simple', medium: 'Medium', hard: 'Hard' };
export const WORD_LENGTHS = [5, 6, 7, 8] as const;
