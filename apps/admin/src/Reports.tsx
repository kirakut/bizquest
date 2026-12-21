import { REGION_OPTIONS } from './ContentForm';
import type { FeedRun } from './db';

/** What the AI editor did last time, one entry per region. */
export function Reports({ runs }: { runs: FeedRun[] }) {
  // Newest first, so the first entry seen for a region is its latest.
  const latest = REGION_OPTIONS.map((o) => ({ name: o.name, run: runs.find((r) => r.region === o.code) })).filter((x) => x.run && (x.run.report || x.run.error));
  if (latest.length === 0) return null;
  return (
    <details className="card reports" open>
      <summary>Editor&apos;s report</summary>
      {latest.map(({ name, run }) => (
        <section key={run!.id}>
          <h2>{name}</h2>
          {run!.error ? (
            <p className="error">This run failed: {run!.error}</p>
          ) : (
            <p>
              {run!.drafted} to review, {run!.dropped} dropped. {run!.report}
            </p>
          )}
        </section>
      ))}
    </details>
  );
}
