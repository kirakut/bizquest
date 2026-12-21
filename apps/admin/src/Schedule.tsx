import { allScopes, parseScopeKey, puzzlesForScope, scopeKey, scopeLabel } from '@bizquest/game-engine';
import { useCallback, useEffect, useState } from 'react';

import { allRows, db, message, unwrap, type Puzzle } from './db';

const DAYS = 28;

/** The next four weeks of daily puzzles for each region of interest. */
export function Schedule() {
  const [scope, setScope] = useState('country:IN');
  const [puzzles, setPuzzles] = useState<Puzzle[]>([]);
  const [days, setDays] = useState<Map<string, string>>(new Map());
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const today = new Date().toISOString().slice(0, 10);
  const calendar = Array.from({ length: DAYS }, (_, i) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  });

  const load = useCallback(async () => {
    const [bank, rows] = await Promise.all([
      allRows<Puzzle>((from, to) => db.from('puzzles').select('*').eq('game_type', 'bizword').order('id').range(from, to)),
      db.from('daily_puzzles').select('day, puzzle_id').eq('scope', scope).eq('game_type', 'bizword').gte('day', today).then(unwrap),
    ]);
    setPuzzles(bank);
    setDays(new Map(((rows ?? []) as { day: string; puzzle_id: string }[]).map((r) => [r.day, r.puzzle_id])));
  }, [scope, today]);

  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      setBusy(true);
      setError(null);
      try {
        await action();
        await load();
      } catch (e) {
        setError(message(e));
      } finally {
        setBusy(false);
      }
    },
    [load],
  );
  useEffect(() => void run(async () => undefined), [run]);

  const fill = () =>
    run(async () => {
      const n = unwrap(await db.rpc('schedule_dailies', { p_days: DAYS })) as number;
      setNote(n ? `Filled ${n} empty days across all regions.` : 'Every region is already full for four weeks.');
    });
  const swap = (day: string, puzzle_id: string) =>
    run(async () => unwrap(await db.from('daily_puzzles').upsert({ day, scope, game_type: 'bizword', puzzle_id })));

  const pool = puzzlesForScope(
    puzzles.map((p) => ({ ...p, gameType: 'bizword' })),
    parseScopeKey(scope)!,
  ).sort((a, b) => a.payload.answer.localeCompare(b.payload.answer));

  return (
    <>
      <header className="bar">
        <h1>Daily puzzles</h1>
        <select aria-label="Region of interest" value={scope} onChange={(e) => setScope(e.target.value)}>
          {allScopes().map((g) => (
            <optgroup key={g.title} label={g.title}>
              {g.scopes.map((s) => (
                <option key={scopeKey(s)} value={scopeKey(s)}>{scopeLabel(s)}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <button disabled={busy} onClick={fill}>Fill the next four weeks</button>
      </header>
      <p className="muted">The weekly job fills empty days. You can swap any day from the day after tomorrow, once nobody can have started it.</p>
      {note ? <p role="status">{note}</p> : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
      <div className="scroll">
        <table>
          <thead>
            <tr><th>Day</th><th>Puzzle</th><th>Fact</th></tr>
          </thead>
          <tbody>
            {calendar.map((day, i) => {
              const id = days.get(day);
              const p = puzzles.find((x) => x.id === id);
              return (
                <tr key={day}>
                  <td className="nowrap">{new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })}</td>
                  <td>
                    {i < 2 ? (
                      <strong>{p?.payload.answer ?? 'Chosen when first played'}</strong>
                    ) : (
                      <select aria-label={`Puzzle for ${day}`} value={id ?? ''} disabled={busy} onChange={(e) => swap(day, e.target.value)}>
                        {id ? null : <option value="">Empty</option>}
                        {pool.filter((x) => x.active || x.id === id).map((x) => (
                          <option key={x.id} value={x.id}>{x.payload.answer}</option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td>{p?.fact}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
