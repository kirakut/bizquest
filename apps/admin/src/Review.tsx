import { useCallback, useEffect, useState } from 'react';

import { Reports } from './Reports';
import { ContentForm, REGION_OPTIONS } from './ContentForm';
import { GAMES, allRows, db, message, problems, toRow, unwrap, type Candidate, type Content, type FeedRun } from './db';

/** Drafts from the weekly feed, waiting for a yes or no. */
export function Review({ onCount }: { onCount: (n: number) => void }) {
  const [rows, setRows] = useState<Candidate[] | null>(null);
  const [runs, setRuns] = useState<FeedRun[]>([]);
  const [region, setRegion] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [pending, recent] = await Promise.all([
        allRows<Candidate>((from, to) => db.from('puzzle_candidates').select('*').eq('status', 'pending').order('created_at').order('id').range(from, to)),
        db.from('feed_runs').select('*').order('created_at', { ascending: false }).limit(10).then(unwrap),
      ]);
      setRows(pending);
      setRuns((recent ?? []) as FeedRun[]);
    } catch (e) {
      setError(message(e));
    }
  }, []);
  useEffect(() => void load(), [load]);
  useEffect(() => {
    if (rows) onCount(rows.length);
  }, [rows, onCount]);

  const shown = (rows ?? []).filter((r) => !region || r.regions.includes(region as Candidate['regions'][number]));

  return (
    <>
      <header className="bar">
        <h1>Drafts to review</h1>
        <select aria-label="Region" value={region} onChange={(e) => setRegion(e.target.value)}>
          <option value="">All regions</option>
          {REGION_OPTIONS.map((r) => (
            <option key={r.code} value={r.code}>{r.name}</option>
          ))}
        </select>
      </header>
      <p className="muted">
        {runs[0]
          ? `Last feed run: ${new Date(runs[0].created_at).toLocaleString()}.`
          : 'The weekly feed hasn’t run yet.'}{' '}
        Check the fact against its source before you approve. Approved puzzles go live straight away.
      </p>
      <Reports runs={runs} />
      {error ? <p className="error" role="alert">{error}</p> : null}
      {rows && shown.length === 0 ? <p className="empty">Nothing waiting{region ? ' for this region' : ''}.</p> : null}
      {shown.map((r) => (
        <DraftCard key={r.id} draft={r} onDone={() => setRows((all) => (all ?? []).filter((x) => x.id !== r.id))} />
      ))}
    </>
  );
}

function DraftCard({ draft, onDone }: { draft: Candidate; onDone: () => void }) {
  const [value, setValue] = useState<Content>(draft);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const blocked = problems(value).length > 0;
  const source = draft.source_url;

  async function review(approve: boolean) {
    setBusy(true);
    setError(null);
    try {
      if (approve) unwrap(await db.from('puzzle_candidates').update(toRow(value)).eq('id', draft.id));
      unwrap(await db.rpc('review_candidate', { p_id: draft.id, p_approve: approve }));
      onDone();
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  }

  return (
    <article className="card">
      <h2>{GAMES.find((g) => g.id === draft.game_type)?.name}</h2>
      {draft.news_note ? <p className="news"><strong>In the news:</strong> {draft.news_note}</p> : null}
      <ContentForm value={value} onChange={setValue} />
      {error ? <p className="error" role="alert">{error}</p> : null}
      <div className="actions">
        <button disabled={busy || blocked} onClick={() => review(true)}>Approve {value.game_type === 'quiz' ? 'question' : value.payload.answer}</button>
        <button className="ghost" disabled={busy} onClick={() => review(false)}>Reject</button>
        {source ? <a href={source} target="_blank" rel="noreferrer noopener">Open source ({new URL(source).hostname})</a> : <span className="muted">No source given</span>}
      </div>
    </article>
  );
}
