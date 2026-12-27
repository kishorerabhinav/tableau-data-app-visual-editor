import { useState } from 'react';
import { diffLines } from '../core/diff.ts';
import type { Files } from '../core/edit.ts';
import { changedPaths } from '../core/project.ts';

function Diffs({ original, current }: { original: Files; current: Files }) {
  const paths = changedPaths(original, current);
  if (!paths.length) return <p className="empty">No source changes yet.</p>;
  return <>{paths.map((p) => (
    <div key={p}>
      <h4>{p}{p in original ? '' : ' (new file)'}</h4>
      <pre>{diffLines(original[p] ?? '', current[p]).map((l, i) => <div key={i} className={l.type === '+' ? 'add' : l.type === '-' ? 'del' : ''}>{l.type === '@' ? l.text : `${l.type} ${l.text}`}</div>)}</pre>
    </div>
  ))}</>;
}

export function Changes({ original, current, diagnostics }: { original: Files; current: Files; diagnostics: string[] }) {
  const [tab, setTab] = useState<'diff' | 'diagnostics' | null>('diff');
  const toggle = (t: 'diff' | 'diagnostics') => setTab(tab === t ? null : t);
  return (
    <section className={`bottom${tab ? ' open' : ''}`}>
      <nav>
        <button aria-pressed={tab === 'diff'} onClick={() => toggle('diff')}>Source changes</button>
        <button aria-pressed={tab === 'diagnostics'} onClick={() => toggle('diagnostics')}>Diagnostics ({diagnostics.length})</button>
      </nav>
      {tab === 'diff' && <div className="scroll"><Diffs original={original} current={current} /></div>}
      {tab === 'diagnostics' && <ul className="scroll">{diagnostics.length ? diagnostics.map((d, i) => <li key={i}>{d}</li>) : <li>No problems found.</li>}</ul>}
    </section>
  );
}

export function ExportDialog({ original, current, onCancel, onDownload }: { original: Files; current: Files; onCancel(): void; onDownload(): void }) {
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Review changes">
      <div>
        <h2>Review changes before export</h2>
        <div className="scroll"><Diffs original={original} current={current} /></div>
        <p className="hint">Your original file is not modified. Tableau may cache an app by version, so bump the version before republishing.</p>
        <div className="pair end"><button onClick={onCancel}>Cancel</button><button className="primary" onClick={onDownload}>Download</button></div>
      </div>
    </div>
  );
}
