import { useState, type FormEvent } from 'react';

import { db, message, unwrap } from './db';

interface Player {
  email: string;
  username: string | null;
  email_verified: boolean;
  joined: string;
  last_sign_in: string | null;
  last_reset_email: string | null;
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Never');

/** Easy to read out over the phone: no 0/O or 1/l. */
function temporaryPassword(): string {
  const pick = (set: string, n: number) => [...crypto.getRandomValues(new Uint32Array(n))].map((x) => set[x % set.length]).join('');
  return `${pick('abcdefghjkmnpqrstuvwxyz', 6)}-${pick('23456789', 4)}`;
}

/** Help players who can't sign in: verify their email, or give them a new password. */
export function Players() {
  const [search, setSearch] = useState('');
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [changing, setChanging] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action?: () => PromiseLike<{ data: unknown; error: { message: string } | null }>) {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      if (action) {
        setNote(unwrap(await action()) as string);
        setChanging(null);
      }
      setPlayers(unwrap(await db.rpc('admin_find_players', { p_search: search })) as Player[]);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  function find(e: FormEvent) {
    e.preventDefault();
    void run();
  }
  function save(e: FormEvent, email: string) {
    e.preventDefault();
    void run(() => db.rpc('admin_set_password', { p_email: email, p_password: password }));
  }

  return (
    <>
      <form className="bar" onSubmit={find}>
        <h1>Players</h1>
        <input type="search" aria-label="Email or username" placeholder="Email or username" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button disabled={busy}>Find</button>
      </form>
      <p className="muted">Leave the box empty to see the 50 newest players. A new password works at once and signs the player out on every phone. They can change it under Profile.</p>
      {note ? <p role="status">{note}</p> : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
      {players?.length === 0 ? <p className="card empty">No player matches.</p> : null}
      {players?.length ? (
        <div className="scroll">
          <table>
            <thead>
              <tr><th>Player</th><th>Email verified</th><th>Last sign-in</th><th>Last reset email</th><th>Password</th></tr>
            </thead>
            <tbody>
              {players.map((p) => (
                <tr key={p.email}>
                  <td><strong>{p.username}</strong><br />{p.email}</td>
                  <td>
                    {p.email_verified ? 'Yes' : (
                      <button className="small" disabled={busy} onClick={() => run(() => db.rpc('admin_confirm_email', { p_email: p.email }))}>Verify now</button>
                    )}
                  </td>
                  <td>{when(p.last_sign_in)}</td>
                  <td>{when(p.last_reset_email)}</td>
                  <td>
                    {changing === p.email ? (
                      <form className="form password" onSubmit={(e) => save(e, p.email)}>
                        <input aria-label={`New password for ${p.email}`} autoComplete="off" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
                        <span>
                          <button className="small" disabled={busy}>Save</button>{' '}
                          <button type="button" className="ghost small" onClick={() => setChanging(null)}>Cancel</button>
                        </span>
                        <span className="muted">Copy it before you save. It isn&apos;t shown again.</span>
                      </form>
                    ) : (
                      <button className="ghost small" onClick={() => { setPassword(temporaryPassword()); setChanging(p.email); }}>Set a new one</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}
