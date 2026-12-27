import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import fixtureFiles from 'virtual:fixture';
import { htmlDataApp as adapter } from '../adapters/htmlDataApp.ts';
import type { Files, Result } from '../core/edit.ts';
import { createHistory, push, redo, undo } from '../core/history.ts';
import { changedPaths, exportArchive, loadArchive, projectFromFiles, type Project } from '../core/project.ts';
import { buildPreview } from '../preview/build.ts';
import type { FromFrame, Slot, ToFrame, TreeNode } from '../preview/protocol.ts';
import { Inspector } from './Inspector.tsx';
import { Changes, ExportDialog } from './Changes.tsx';
import { Tree } from './Tree.tsx';

const sample = () => projectFromFiles('Lumen Customer Pulse', fixtureFiles);

function findNode(tree: TreeNode | null, key: string | null): TreeNode | null {
  if (!tree || !key) return null;
  if (tree.key === key) return tree;
  for (const c of tree.children) {
    const hit = findNode(c, key);
    if (hit) return hit;
  }
  return null;
}

export function App() {
  const [project, setProject] = useState<Project>(sample);
  const [history, setHistory] = useState(() => createHistory<Files>(project.files));
  const [appIndex, setAppIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [tree, setTree] = useState<TreeNode | null>(null);
  const [styles, setStyles] = useState<{ key: string; values: Record<string, string> } | null>(null);
  const [editMode, setEditMode] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runtimeErrors, setRuntimeErrors] = useState<{ generation: number; message: string }[]>([]);
  const frame = useRef<HTMLIFrameElement>(null);
  const scroll = useRef(0);

  const files = history.present;
  const app = project.apps[appIndex] ?? project.apps[0];
  const doc = useMemo(() => adapter.parse(files, app), [files, app]);
  // Every build gets its own iframe (see `key` below), so no document, global, timer or
  // queued message from an earlier preview can reach the current one.
  const generations = useRef(0);
  const preview = useMemo(() => ({ ...buildPreview(project, files, app, scroll.current), generation: ++generations.current }), [project, files, app]);
  const changed = changedPaths(project.files, files);
  const send = (m: ToFrame) => frame.current?.contentWindow?.postMessage(m, '*');

  /** Single entry point for edits, so every change is undoable. */
  const apply = useCallback((edit: (current: Files) => Result) => {
    try {
      const result = edit(history.present);
      setError(null);
      setHistory((h) => push(h, result.files));
      if (result.selectId) setSelected(result.selectId);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [history.present]);

  const moveNode = useCallback((srcId: string, slot: Slot) => apply((f) => adapter.move(f, app, srcId, slot.parentId, slot.beforeId)), [apply, app]);

  const slotsFor = useCallback((srcId: string): Slot[] => {
    const slots: Slot[] = [];
    for (const parent of doc.nodes) {
      for (const beforeId of [...parent.children.filter((c) => !['script', 'style'].includes(c.tag)).map((c) => c.id), null]) {
        if (beforeId !== srcId && !adapter.whyNotMove(doc, srcId, parent.id, beforeId)) slots.push({ parentId: parent.id, beforeId });
      }
    }
    return slots;
  }, [doc]);

  const timeTravel = useCallback((dir: 'undo' | 'redo') => {
    setHistory((h) => (dir === 'undo' ? undo(h) : redo(h)));
    // Source ids are positional; keeping a selection across a structural change could point elsewhere.
    setSelected(null);
    setError(null);
  }, []);

  useEffect(() => {
    const onMessage = (ev: MessageEvent<FromFrame>) => {
      if (ev.source !== frame.current?.contentWindow || !ev.data) return;
      const m = ev.data;
      if (m.type === 'tree') { setTree(m.tree); send({ type: 'mode', edit: editMode }); send({ type: 'select', key: selected }); }
      else if (m.type === 'select') setSelected(m.key);
      else if (m.type === 'selected') setStyles({ key: m.key, values: m.styles });
      else if (m.type === 'dragstart') send({ type: 'slots', srcId: m.srcId, slots: slotsFor(m.srcId) });
      else if (m.type === 'drop') moveNode(m.srcId, m.slot);
      else if (m.type === 'scroll') scroll.current = Number(m.y) || 0;
      else if (m.type === 'key') timeTravel(m.key === 'y' || m.shift ? 'redo' : 'undo');
      else if (m.type === 'error') {
        const { generation } = preview;
        const message = String(m.message);
        setRuntimeErrors((list) => {
          const current = list.filter((e) => e.generation === generation);
          return current.some((e) => e.message === message) ? list : [...current, { generation, message }].slice(-20);
        });
      }
    };
    addEventListener('message', onMessage);
    return () => removeEventListener('message', onMessage);
  }, [editMode, selected, slotsFor, moveNode, timeTravel, preview]);

  useEffect(() => send({ type: 'select', key: selected }), [selected]);
  useEffect(() => send({ type: 'mode', edit: editMode }), [editMode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (!(e.ctrlKey || e.metaKey) || !['z', 'y'].includes(k) || (e.target as HTMLElement).matches('input, textarea')) return;
      e.preventDefault();
      timeTravel(k === 'y' || e.shiftKey ? 'redo' : 'undo');
    };
    const onLeave = (e: BeforeUnloadEvent) => { if (changed.length) e.preventDefault(); };
    addEventListener('keydown', onKey);
    addEventListener('beforeunload', onLeave);
    return () => { removeEventListener('keydown', onKey); removeEventListener('beforeunload', onLeave); };
  }, [changed.length, timeTravel]);

  const open = (next: Project) => {
    setProject(next);
    setHistory(createHistory(next.files));
    setAppIndex(0);
    setSelected(null);
    setTree(null);
    setError(null);
    scroll.current = 0;
  };
  const discardOk = () => !changed.length || confirm('Discard unexported changes?');

  const openFile = async (file: File | undefined) => {
    if (!file || !discardOk()) return;
    try {
      open(await loadArchive(file.name, new Uint8Array(await file.arrayBuffer())));
    } catch (e) {
      setError(`Could not open ${file.name}: ${(e as Error).message}`);
    }
  };

  const download = async () => {
    const data = await exportArchive(project, files);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data as BlobPart], { type: 'application/zip' }));
    a.download = project.archive ? project.fileName : `${project.name}.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    setExporting(false);
  };

  const node = findNode(tree, selected);

  return (
    <div className="shell">
      <header className="toolbar">
        <strong>{project.name}</strong>
        <span className="muted">{changed.length ? `${changed.length} file(s) changed` : 'No changes'}</span>
        {project.apps.length > 1 && (
          <select aria-label="Data app" value={appIndex} onChange={(e) => { setAppIndex(Number(e.target.value)); setSelected(null); setTree(null); scroll.current = 0; }}>
            {project.apps.map((a, i) => <option key={a.trexPath} value={i}>{a.name}</option>)}
          </select>
        )}
        <span className="spacer" />
        <label className="button">
          Open .twbx / .zip
          <input type="file" accept=".twbx,.zip" hidden onChange={(e) => { void openFile(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        <button onClick={() => discardOk() && open(sample())}>Sample</button>
        <button onClick={() => timeTravel('undo')} disabled={!history.past.length}>Undo</button>
        <button onClick={() => timeTravel('redo')} disabled={!history.future.length}>Redo</button>
        <button aria-pressed={!editMode} onClick={() => setEditMode(!editMode)}>{editMode ? 'Preview' : 'Back to editing'}</button>
        <button className="primary" onClick={() => setExporting(true)}>Review &amp; export</button>
      </header>
      {error && <div className="toast" role="alert">{error}<button onClick={() => setError(null)}>Dismiss</button></div>}
      <aside className="left">
        <h2>Layers</h2>
        {tree ? <Tree tree={tree} selected={selected} onSelect={setSelected} canDrop={(s, slot) => !adapter.whyNotMove(doc, s, slot.parentId, slot.beforeId)} onMove={moveNode} /> : <p className="empty">Rendering…</p>}
      </aside>
      <main className="canvas">
        <iframe key={preview.generation} ref={frame} title="Data app preview" sandbox="allow-scripts" srcDoc={preview.html} />
        <p className="note">{app.hostedUrl ? 'Running outside Tableau on the extension\'s own fallback data. Check in Tableau after redeploying.' : 'Simulated Tableau runtime and data. Check the exported file in Tableau before relying on it.'}</p>
      </main>
      <aside className="right">
        <h2>Inspector</h2>
        <Inspector key={`${app.htmlPath}:${selected}`} node={node} tree={tree} doc={doc} files={files} app={app} computed={styles?.key === selected ? styles.values : {}} apply={apply} onSelect={setSelected} slotsFor={slotsFor} onMove={moveNode} />
      </aside>
      <Changes original={project.files} current={files} diagnostics={[...project.diagnostics, ...preview.diagnostics, ...runtimeErrors.filter((e) => e.generation === preview.generation).map((e) => `Preview script error: ${e.message}`)]} />
      {exporting && <ExportDialog original={project.files} current={files} onCancel={() => setExporting(false)} onDownload={() => void download().catch((e) => setError((e as Error).message))} />}
    </div>
  );
}
