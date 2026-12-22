import { CATEGORIES, type GameType } from '@bizquest/game-engine';
import { useCallback, useEffect, useState } from 'react';

import { ContentForm, DIFFICULTIES, REGION_OPTIONS } from './ContentForm';
import { GAMES, ID_PREFIX, allRows, db, empty, label, message, problems, toRow, unwrap, type Content, type Puzzle } from './db';

/** Every live and retired puzzle, with how much content each region has. */
export function Puzzles() {
  const [rows, setRows] = useState<Puzzle[]>([]);
  const [game, setGame] = useState<GameType>('bizword');
  const [search, setSearch] = useState('');
  const [region, setRegion] = useState('');
  const [editing, setEditing] = useState<{ id: string | null; value: Content } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setRows(await allRows<Puzzle>((from, to) => db.from('puzzles').select('*').eq('game_type', game).order('id').range(from, to)));
    } catch (e) {
      setError(message(e));
    }
  }, [game]);
  useEffect(() => void load(), [load]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await load();
      setEditing(null);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const save = () =>
    run(async () => {
      const row = toRow(editing!.value);
      if (editing!.id) return unwrap(await db.from('puzzles').update(row).eq('id', editing!.id));
      const id = `${ID_PREFIX[game]}-${row.regions[0]!.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}`;
      return unwrap(await db.from('puzzles').insert({ id, game_type: game, ...row }));
    });

  const term = search.trim().toUpperCase();
  const shown = rows.filter(
    (p) =>
      (!region || p.regions.includes(region as Puzzle['regions'][number])) &&
      (!term || label(p).toUpperCase().includes(term) || p.fact.toUpperCase().includes(term)),
  );
  const live = rows.filter((p) => p.active);

  if (editing) {
    return (
      <>
        <header className="bar">
          <h1>{editing.id ? `Edit ${label(editing.value)}` : `New ${GAMES.find((g) => g.id === game)!.name} puzzle`}</h1>
        </header>
        <article className="card">
          <ContentForm value={editing.value} onChange={(value) => setEditing({ ...editing, value })} />
          {error ? <p className="error" role="alert">{error}</p> : null}
          <div className="actions">
            <button disabled={busy || problems(editing.value).length > 0} onClick={save}>{editing.id ? 'Save' : 'Publish'}</button>
            <button className="ghost" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </article>
      </>
    );
  }

  return (
    <>
      <header className="bar">
        <h1>Puzzles and facts</h1>
        <select aria-label="Game" value={game} onChange={(e) => setGame(e.target.value as GameType)}>
          {GAMES.map((g) => (
            <option key={g.id} value={g.id}>{g.name}</option>
          ))}
        </select>
        <input type="search" aria-label="Search" placeholder="Search puzzles and facts" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Region" value={region} onChange={(e) => setRegion(e.target.value)}>
          <option value="">All regions</option>
          {REGION_OPTIONS.map((r) => (
            <option key={r.code} value={r.code}>{r.name}</option>
          ))}
        </select>
        {game === 'gridswap' ? null : <button onClick={() => setEditing({ id: null, value: empty(game) })}>New puzzle</button>}
      </header>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <div className="scroll">
        <table>
          <caption>Live {GAMES.find((g) => g.id === game)!.name} puzzles by region</caption>
          <thead>
            <tr>
              <th>Region</th>
              {CATEGORIES.map((c) => <th key={c.code} className="num">{c.name}</th>)}
              {DIFFICULTIES.map((d) => <th key={d.code} className="num">{d.name}</th>)}
              <th className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {REGION_OPTIONS.map((r) => {
              const mine = live.filter((p) => p.regions.includes(r.code));
              return (
                <tr key={r.code}>
                  <td>{r.name}</td>
                  {CATEGORIES.map((c) => <td key={c.code} className="num">{mine.filter((p) => p.category === c.code).length}</td>)}
                  {DIFFICULTIES.map((d) => <td key={d.code} className="num">{mine.filter((p) => p.difficulty === d.code).length}</td>)}
                  <td className="num"><strong>{mine.length}</strong></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="scroll">
        <table>
          <caption>{shown.length} puzzles</caption>
          <thead>
            <tr><th>Puzzle</th><th>Regions</th><th>Fact</th><th><span className="sr">Actions</span></th></tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id} className={p.active ? '' : 'retired'}>
                <td><strong>{label(p)}</strong>{p.active ? null : <div className="muted">Retired</div>}</td>
                <td>{p.regions.join(', ')}</td>
                <td>{p.fact}</td>
                <td className="nowrap">
                  <button className="ghost small" onClick={() => setEditing({ id: p.id, value: p })}>Edit</button>{' '}
                  <button className="ghost small" disabled={busy} onClick={() => run(async () => unwrap(await db.from('puzzles').update({ active: !p.active }).eq('id', p.id)))}>
                    {p.active ? 'Retire' : 'Restore'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
