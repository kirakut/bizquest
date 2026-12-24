import type { Session } from '@supabase/supabase-js';
import { StrictMode, useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';

import { Players } from './Players';
import { Puzzles } from './Puzzles';
import { Review } from './Review';
import { Schedule } from './Schedule';
import { appEnv, configured, db, message, unwrap } from './db';
import './style.css';

type Tab = 'review' | 'puzzles' | 'schedule' | 'players';

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [admin, setAdmin] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('review');
  const [pending, setPending] = useState<number | null>(null);
  const userId = session?.user.id;

  useEffect(() => {
    const { data } = db.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    setAdmin(null);
    setError(null);
    if (!userId) return;
    db.rpc('is_admin').then((r) => {
      try {
        setAdmin(unwrap(r) as boolean);
      } catch (e) {
        setError(message(e));
      }
    });
  }, [userId]);

  if (!configured) return <main className="narrow"><h1>BizQuest admin</h1><p>Copy apps/admin/.env.example to apps/admin/.env, fill in the two Supabase values, and restart.</p></main>;
  if (!session) return <SignIn />;
  if (!admin) {
    return (
      <main className="narrow">
        <h1>BizQuest admin</h1>
        {error ? <p className="error" role="alert">{error}</p> : null}
        {admin === false ? <p>{session.user.email} isn&apos;t an admin. docs/BACKEND.md shows how to add one.</p> : null}
        <button className="ghost" onClick={() => db.auth.signOut({ scope: 'local' })}>Sign out</button>
      </main>
    );
  }

  const tabs: [Tab, string][] = [
    ['review', `Review${pending ? ` (${pending})` : ''}`],
    ['puzzles', 'Puzzles'],
    ['schedule', 'Daily puzzles'],
    ['players', 'Players'],
  ];
  return (
    <>
      <nav>
        <strong>BizQuest admin</strong>
        <span className="env">{appEnv}</span>
        {tabs.map(([id, label]) => (
          <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>{label}</button>
        ))}
        <button className="out" onClick={() => db.auth.signOut({ scope: 'local' })}>Sign out</button>
      </nav>
      <main>
        {tab === 'review' ? <Review onCount={setPending} /> : tab === 'puzzles' ? <Puzzles /> : tab === 'schedule' ? <Schedule /> : <Players />}
      </main>
    </>
  );
}

function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const { error: failed } = await db.auth.signInWithPassword({ email, password });
    setError(failed?.message ?? null);
  }
  return (
    <main className="narrow">
      <h1>BizQuest admin</h1>
      <form className="card form" onSubmit={submit}>
        <label>Email<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error ? <p className="error" role="alert">{error}</p> : null}
        <button>Sign in</button>
      </form>
      <p className="muted">Use the same account as the app.</p>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
