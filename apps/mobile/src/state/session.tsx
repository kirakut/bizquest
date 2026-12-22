import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { backend, type SignUpInput, type UserProfile } from '../services';
import { moveGuestRounds } from '../services/guest';

interface SessionValue {
  user: UserProfile | null;
  loading: boolean;
  signIn(email: string, password: string): Promise<void>;
  signUp(input: SignUpInput): Promise<void>;
  /** Sets a new password from an emailed reset link, and signs in. */
  finishReset(code: string, newPassword: string): Promise<void>;
  signOut(): Promise<void>;
  updateProfile(patch: Partial<Pick<UserProfile, 'username' | 'region' | 'phone'>>): Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    backend
      .currentUser()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  /** Guest rounds are saved first, so the home screen already counts them. */
  const enter = useCallback(async (next: UserProfile) => {
    await moveGuestRounds(backend).catch(() => undefined);
    setUser(next);
  }, []);
  const signIn = useCallback(async (email: string, password: string) => enter(await backend.signIn(email, password)), [enter]);
  const signUp = useCallback(async (input: SignUpInput) => enter(await backend.signUp(input)), [enter]);
  const finishReset = useCallback(
    async (code: string, newPassword: string) => {
      if (backend.passwordReset) await enter(await backend.passwordReset.finish(code, newPassword));
    },
    [enter],
  );
  const signOut = useCallback(async () => {
    await backend.signOut();
    setUser(null);
  }, []);
  const updateProfile = useCallback(
    async (patch: Partial<Pick<UserProfile, 'username' | 'region' | 'phone'>>) => setUser(await backend.updateProfile(patch)),
    [],
  );

  const value = useMemo(
    () => ({ user, loading, signIn, signUp, finishReset, signOut, updateProfile }),
    [user, loading, signIn, signUp, finishReset, signOut, updateProfile],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}

/** For screens behind the sign-in guard, where a user always exists. */
export function useUser(): UserProfile {
  const { user } = useSession();
  if (!user) throw new Error('No signed-in user');
  return user;
}
