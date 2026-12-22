import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { PUZZLE_BANK, type AnyPuzzle, type GameType } from '@bizquest/game-engine';

import { Button, Card, ErrorText, Loading, Screen } from '../components/ui';
import { backend } from '../services';
import { useSession } from './session';

/**
 * The live puzzle bank. Loaded after sign-in and refreshed when the app comes
 * back to the front, so newly approved puzzles show up without an update.
 * Guests play from the puzzles that ship with the app.
 */
const PuzzlesContext = createContext<AnyPuzzle[] | null>(null);

const REFRESH_AFTER_MS = 60 * 60 * 1000;

export function ContentProvider({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const userId = user?.id;
  const [puzzles, setPuzzles] = useState<AnyPuzzle[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setPuzzles(await backend.puzzles());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load puzzles');
    }
  }, []);

  useEffect(() => {
    if (!userId) return;
    let loadedAt = Date.now();
    load();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && Date.now() - loadedAt > REFRESH_AFTER_MS) {
        loadedAt = Date.now();
        load();
      }
    });
    return () => sub.remove();
  }, [userId, load]);

  if (user && !puzzles) {
    if (!error) return <Loading />;
    return (
      <Screen>
        <Card>
          <ErrorText>{error}</ErrorText>
          <Button label="Try again" onPress={load} />
        </Card>
      </Screen>
    );
  }
  return <PuzzlesContext.Provider value={user ? puzzles : PUZZLE_BANK}>{children}</PuzzlesContext.Provider>;
}

/** The live puzzles, for one game or for all of them. */
export function usePuzzles(gameType?: GameType): AnyPuzzle[] {
  const puzzles = useContext(PuzzlesContext);
  if (!puzzles) throw new Error('usePuzzles must be used inside ContentProvider');
  return useMemo(() => (gameType ? puzzles.filter((p) => p.gameType === gameType) : puzzles), [puzzles, gameType]);
}
