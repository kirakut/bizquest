import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { countryScope, parseScopeKey, scopeKey, type CountryCode, type PuzzleFilter, type Scope } from '@bizquest/game-engine';

import { useSession } from './session';

/**
 * Per-player choices that only shape what they play: region of interest,
 * word length and difficulty. Kept on the phone (they are not personal data).
 */
interface Prefs {
  scope: Scope;
  filter: PuzzleFilter;
}

interface PrefsValue extends Prefs {
  setScope(scope: Scope): void;
  setFilter(filter: PuzzleFilter): void;
}

interface StoredPrefs {
  scope?: string;
  length?: number;
  difficulty?: PuzzleFilter['difficulty'];
  category?: PuzzleFilter['category'];
  sector?: PuzzleFilter['sector'];
}

const PrefsContext = createContext<PrefsValue | null>(null);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const home = user && user.region !== 'GLOBAL' ? countryScope(user.region as CountryCode) : { kind: 'world' as const };
  const [prefs, setPrefs] = useState<Prefs>({ scope: home, filter: {} });
  const key = user ? `bq.v1.prefs.${user.id}` : null;

  useEffect(() => {
    if (!key) return;
    AsyncStorage.getItem(key)
      .then((raw) => {
        const stored: StoredPrefs = raw ? JSON.parse(raw) : {};
        setPrefs({
          scope: parseScopeKey(stored.scope) ?? home,
          filter: { length: stored.length, difficulty: stored.difficulty, category: stored.category, sector: stored.sector },
        });
      })
      .catch(() => undefined);
    // Reload only when the signed-in user changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const save = useCallback(
    (next: Prefs) => {
      setPrefs(next);
      if (key) {
        const stored: StoredPrefs = { scope: scopeKey(next.scope), ...next.filter };
        AsyncStorage.setItem(key, JSON.stringify(stored)).catch(() => undefined);
      }
    },
    [key],
  );

  const value = useMemo<PrefsValue>(
    () => ({
      ...prefs,
      setScope: (scope) => save({ ...prefs, scope }),
      setFilter: (filter) => save({ ...prefs, filter }),
    }),
    [prefs, save],
  );
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

export function usePrefs(): PrefsValue {
  const ctx = useContext(PrefsContext);
  if (!ctx) throw new Error('usePrefs must be used inside PrefsProvider');
  return ctx;
}
