import { CATEGORIES, REGIONS, SECTORS, allHints, type RegionCode } from '@bizquest/game-engine';

import { problems, toRow, wrongOptions, type Content, type Payload } from './db';

export const DIFFICULTIES = [
  { code: 'easy', name: 'Simple' },
  { code: 'medium', name: 'Medium' },
  { code: 'hard', name: 'Hard' },
] as const;

export const REGION_OPTIONS: { code: RegionCode; name: string }[] = [
  { code: 'GLOBAL', name: '🌐 Everywhere' },
  ...REGIONS.map((r) => ({ code: r.code, name: `${r.flag} ${r.name}` })),
];

/** Edits a puzzle or a draft. Problems show as you type. */
export function ContentForm({ value, onChange }: { value: Content; onChange: (c: Content) => void }) {
  const set = (patch: Partial<Content>) => onChange({ ...value, ...patch });
  const started = !!(value.payload.answer || value.payload.question || value.payload.words);
  const issues = started ? problems(value) : [];

  function toggleRegion(code: RegionCode) {
    // "Everywhere" already includes every country, so it stands alone.
    if (code === 'GLOBAL') return set({ regions: ['GLOBAL'] });
    const countries = value.regions.filter((r) => r !== 'GLOBAL');
    set({ regions: countries.includes(code) ? countries.filter((r) => r !== code) : [...countries, code] });
  }

  return (
    <div className="form">
      <GameFields value={value} onChange={(patch) => set({ payload: { ...value.payload, ...patch } })} />
      <div className="grid">
        <label>
          Category
          <select value={value.category} onChange={(e) => set({ category: e.target.value as Content['category'] })}>
            {CATEGORIES.map((c) => (
              <option key={c.code} value={c.code}>{c.name}</option>
            ))}
          </select>
        </label>
        <label>
          Sector
          <select value={value.sector} onChange={(e) => set({ sector: e.target.value as Content['sector'] })}>
            {SECTORS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Difficulty
          <select value={value.difficulty} onChange={(e) => set({ difficulty: e.target.value as Content['difficulty'] })}>
            {DIFFICULTIES.map((d) => (
              <option key={d.code} value={d.code}>{d.name}</option>
            ))}
          </select>
        </label>
      </div>
      <fieldset>
        <legend>Regions</legend>
        {REGION_OPTIONS.map((r) => (
          <label key={r.code} className="check">
            <input type="checkbox" checked={value.regions.includes(r.code)} onChange={() => toggleRegion(r.code)} />
            {r.name}
          </label>
        ))}
      </fieldset>
      <label>
        Fact shown after the round
        <textarea rows={3} value={value.fact} onChange={(e) => set({ fact: e.target.value })} />
      </label>
      <label>
        Source link
        <input type="url" value={value.source_url ?? ''} onChange={(e) => set({ source_url: e.target.value })} placeholder="https://" />
      </label>
      {issues.length ? (
        <ul className="issues">{issues.map((p) => <li key={p}>{p}</li>)}</ul>
      ) : null}
    </div>
  );
}

function Lines({ title, value, rows, onChange }: { title: string; value: string[]; rows: number; onChange: (lines: string[]) => void }) {
  return (
    <label>
      {title}
      <textarea rows={Math.max(rows, value.length)} value={value.join('\n')} onChange={(e) => onChange(e.target.value.split('\n'))} />
    </label>
  );
}

/** The fields that only one game has. */
function GameFields({ value, onChange }: { value: Content; onChange: (patch: Partial<Payload>) => void }) {
  const p = value.payload;
  const answer = p.answer ?? '';
  const wrong = wrongOptions(p);
  const setAnswer = (next: string) => onChange({ answer: next, options: [next, ...wrong] });
  const setWrong = (lines: string[]) => onChange({ options: [answer, ...lines] });

  switch (value.game_type) {
    case 'bizword': {
      const row = toRow(value);
      const hints = row.payload.hints!;
      const automatic = answer
        ? allHints({ id: 'x', gameType: 'bizword', ...row, answer: row.payload.answer!, hints }).slice(hints.length)
        : [];
      return (
        <>
          <label>
            Answer
            <input className="answer" value={answer} maxLength={8} onChange={(e) => onChange({ answer: e.target.value.toUpperCase() })} />
          </label>
          <Lines title="Hints, one per line, vague first. Write full sentences that point somewhere" value={p.hints ?? []} rows={3} onChange={(hints) => onChange({ hints })} />
          {automatic.length ? (
            <details>
              <summary>{automatic.length} more hints are added automatically</summary>
              <ol start={hints.length + 1}>{automatic.map((h) => <li key={h}>{h}</li>)}</ol>
            </details>
          ) : null}
        </>
      );
    }
    case 'quiz':
      return (
        <>
          <label>
            Question
            <textarea rows={2} value={p.question ?? ''} onChange={(e) => onChange({ question: e.target.value })} />
          </label>
          <label>
            Right answer
            <input value={answer} onChange={(e) => setAnswer(e.target.value)} />
          </label>
          <Lines title="Three wrong answers, one per line" value={wrong} rows={3} onChange={setWrong} />
        </>
      );
    case 'logos':
      return (
        <>
          {p.logo ? (
            <svg className="logo" role="img" aria-label="Logo" viewBox={`0 0 ${p.logo.size} ${p.logo.size}`}>
              <path
                d={p.logo.d}
                fill={p.logo.line ? 'none' : p.logo.color}
                stroke={p.logo.line ? p.logo.color : 'none'}
                strokeWidth={p.logo.size / 30}
                strokeLinecap="round"
              />
            </svg>
          ) : (
            <p className="muted">No picture for this one, so players see the brand colours. docs/LOGOS.md shows how to add a picture.</p>
          )}
          <label>
            Company
            <input value={answer} onChange={(e) => setAnswer(e.target.value)} />
          </label>
          <Lines title="Five other companies, one per line" value={wrong} rows={5} onChange={setWrong} />
          <Lines title="Three clues about the company, one per line, vague first" value={p.clues ?? []} rows={3} onChange={(clues) => onChange({ clues })} />
          <fieldset>
            <legend>Brand colours, 2 to 4</legend>
            {(p.colors ?? []).map((c, i) => (
              <input
                key={i}
                type="color"
                aria-label={`Colour ${i + 1}`}
                value={c}
                onChange={(e) => onChange({ colors: p.colors!.map((x, j) => (j === i ? e.target.value.toUpperCase() : x)) })}
              />
            ))}
            {(p.colors ?? []).length < 4 ? (
              <button type="button" className="ghost small" onClick={() => onChange({ colors: [...(p.colors ?? []), '#888888'] })}>Add</button>
            ) : null}
            {(p.colors ?? []).length > 2 ? (
              <button type="button" className="ghost small" onClick={() => onChange({ colors: p.colors!.slice(0, -1) })}>Remove last</button>
            ) : null}
          </fieldset>
        </>
      );
    case 'gridswap':
      return <p className="muted">Words: {p.words?.join(', ')}. Grids are made by a script so the words cross. You can edit the fact and the labels here.</p>;
  }
}
