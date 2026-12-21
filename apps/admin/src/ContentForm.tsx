import { CATEGORIES, REGIONS, SECTORS, allHints, type RegionCode } from '@bizquest/game-engine';

import { problems, toRow, type Content } from './db';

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
  const setPayload = (patch: Partial<Content['payload']>) => set({ payload: { ...value.payload, ...patch } });
  const { answer, hints } = value.payload;
  const issues = answer ? problems(value) : [];
  const row = toRow(value);
  const total = row.payload.hints.length;
  const automatic = answer
    ? allHints({ id: 'x', gameType: 'bizword', ...row, answer: row.payload.answer, hints: row.payload.hints }).slice(total)
    : [];

  function toggleRegion(code: RegionCode) {
    // "Everywhere" already includes every country, so it stands alone.
    if (code === 'GLOBAL') return set({ regions: ['GLOBAL'] });
    const countries = value.regions.filter((r) => r !== 'GLOBAL');
    set({ regions: countries.includes(code) ? countries.filter((r) => r !== code) : [...countries, code] });
  }

  return (
    <div className="form">
      <div className="grid">
        <label>
          Answer
          <input className="answer" value={answer} maxLength={8} onChange={(e) => setPayload({ answer: e.target.value.toUpperCase() })} />
        </label>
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
        Hints, one per line, vague first
        <textarea rows={Math.max(3, hints.length)} value={hints.join('\n')} onChange={(e) => setPayload({ hints: e.target.value.split('\n') })} />
      </label>
      {automatic.length ? (
        <details>
          <summary>{automatic.length} more hints are added automatically</summary>
          <ol start={total + 1}>{automatic.map((h) => <li key={h}>{h}</li>)}</ol>
        </details>
      ) : null}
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
