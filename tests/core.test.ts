import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import test from 'node:test';
import JSZip from 'jszip';
import { readRule, setDeclaration } from '../src/core/css.ts';
import { diffLines } from '../src/core/diff.ts';
import { move, setStyle, setText, textRun, type Files } from '../src/core/edit.ts';
import { createHistory, push, redo, undo } from '../src/core/history.ts';
import { getAttr, isUnsafe, parseHtml } from '../src/core/html.ts';
import { whyNotMove } from '../src/core/layout.ts';
import { changedPaths, exportArchive, loadArchive, projectFromFiles } from '../src/core/project.ts';

const root = 'fixtures/customer-analytics';
function read(dir: string, out: Files = {}): Files {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) read(p, out);
    else out[relative(root, p)] = readFileSync(p, 'utf8');
  }
  return out;
}
const fixture = read(root);
const project = projectFromFiles('sample', fixture);
const app = project.apps[0];
const byDomId = (files: Files, id: string) => parseHtml(files[app.htmlPath]).nodes.find((n) => getAttr(n, 'id') === id)!;
const kpiIds = (files: Files) => byDomId(files, 'kpis').children.map((c) => getAttr(c, 'id'));

test('finds the app and parses the fixture without warnings', () => {
  assert.equal(project.apps.length, 1);
  assert.ok(app.htmlPath.endsWith('content/index.html'));
  assert.deepEqual(project.diagnostics, []);
});

test('text edit changes only that text and escapes markup', () => {
  const next = setText(fixture, app, byDomId(fixture, 'app-title').id, 'A <b> & B').files;
  assert.equal(next[app.htmlPath], fixture[app.htmlPath].replace('>Lumen Customer Pulse</h1>', '>A &lt;b&gt; &amp; B</h1>'));
  const doc = parseHtml(next[app.htmlPath]);
  assert.equal(textRun(doc, byDomId(next, 'app-title'))!.value, 'A <b> & B');
  assert.deepEqual(changedPaths(fixture, next), [app.htmlPath]);
});

test('style edit goes to the managed stylesheet and links it once', () => {
  const id = byDomId(fixture, 'kpi-revenue').id;
  let files = setStyle(fixture, app, { id }, 'padding', '24px').files;
  files = setStyle(files, app, { id }, 'background-color', '#ffeeaa').files;
  assert.deepEqual(readRule(files[app.cssPath], '#kpi-revenue'), { padding: '24px', 'background-color': '#ffeeaa' });
  assert.equal(files[app.htmlPath].split('visual-editor.css').length, 2);
  assert.equal(files['Packages/com.example.customer-analytics/content/src/styles.css'], fixture['Packages/com.example.customer-analytics/content/src/styles.css']);
});

test('elements without an id get a stable data-ve marker', () => {
  const panel = byDomId(fixture, 'summary-panel');
  const h2 = panel.children[0];
  const files = setStyle(fixture, app, { id: h2.id }, 'color', '#ff0000').files;
  assert.match(files[app.htmlPath], /<h2 data-ve="ve-1">Summary<\/h2>/);
  assert.match(files[app.cssPath], /\[data-ve="ve-1"\] \{/);
});

test('rejects values that could escape the declaration', () => {
  for (const bad of ['red; } body { display:none', 'url(https://x)', 'red !important']) assert.throws(() => setDeclaration('', '#a', 'color', bad));
});

test('hand-written CSS in the managed file survives edits', () => {
  const css = '/* mine */\n.x { color: blue }\n';
  const out = setDeclaration(setDeclaration(css, '#a', 'color', 'red'), '#a', 'color', '');
  assert.ok(out.startsWith(css));
  assert.ok(!out.includes('#a'));
});

test('reorders siblings both ways and keeps every byte of the moved block', () => {
  const k = (id: string) => byDomId(fixture, id).id;
  const kpis = k('kpis');
  const later = move(fixture, app, k('kpi-revenue'), kpis, null);
  assert.deepEqual(kpiIds(later.files), ['kpi-customers', 'kpi-retention', 'kpi-revenue']);
  assert.equal(parseHtml(later.files[app.htmlPath]).nodes.find((n) => n.id === later.selectId)!.attrs[0].value, 'kpi-revenue');
  const earlier = move(fixture, app, k('kpi-retention'), kpis, k('kpi-revenue'));
  assert.deepEqual(kpiIds(earlier.files), ['kpi-retention', 'kpi-revenue', 'kpi-customers']);
  assert.equal(earlier.files[app.htmlPath].length, fixture[app.htmlPath].length);
  const back = move(later.files, app, byDomId(later.files, 'kpi-revenue').id, byDomId(later.files, 'kpis').id, byDomId(later.files, 'kpi-customers').id);
  assert.equal(back.files[app.htmlPath], fixture[app.htmlPath]);
});

test('moves between compatible containers only', () => {
  const doc = parseHtml(fixture[app.htmlPath]);
  const k = (id: string) => byDomId(fixture, id).id;
  assert.equal(whyNotMove(doc, k('summary-panel'), k('main'), null), null);
  assert.match(whyNotMove(doc, k('kpi-revenue'), k('main'), null)!, /KPI/);
  assert.match(whyNotMove(doc, k('summary-panel'), k('kpis'), null)!, /accepts/);
  assert.ok(whyNotMove(doc, k('main'), k('kpis'), null));
  const moved = move(fixture, app, k('summary-panel'), k('main'), k('kpis'));
  assert.deepEqual(byDomId(moved.files, 'main').children.map((c) => getAttr(c, 'id')), ['filters', 'summary-panel', 'kpis', 'panels', 'table-panel']);
});

test('ambiguous markup is read-only, never rewritten', () => {
  const doc = parseHtml('<div><ul><li>one<li>two</ul></div>');
  const li = doc.nodes.filter((n) => n.tag === 'li');
  assert.ok(li.every(isUnsafe));
  assert.equal(textRun(doc, li[0]), null);
  assert.ok(whyNotMove(doc, li[0].id, li[0].parent!.id, null));
});

test('comments, scripts and unknown elements are preserved', () => {
  const html = '<body>\n  <!-- <p>no</p> -->\n  <x-widget data-a="1>2"></x-widget>\n  <script>let a = "</p>";</script>\n  <p>hi</p>\n</body>';
  const doc = parseHtml(html);
  assert.deepEqual(doc.nodes.map((n) => n.tag), ['body', 'x-widget', 'script', 'p']);
  assert.equal(doc.warnings.length, 0);
});

test('history undoes and redoes', () => {
  let h = push(push(createHistory(1), 2), 3);
  h = undo(undo(h));
  assert.equal(h.present, 1);
  assert.equal(redo(h).present, 2);
  assert.deepEqual(push(h, 9).future, []);
});

test('diff reports changed lines', () => {
  assert.deepEqual(diffLines('a\nb\nc', 'a\nx\nc').map((l) => l.type + l.text), [' a', '-b', '+x', ' c']);
  assert.deepEqual(diffLines('a', 'a'), []);
});

test('a .twbx round trip changes only the edited files', async () => {
  const zip = new JSZip();
  zip.file('Sample.twb', '<workbook/>');
  for (const [p, t] of Object.entries(fixture)) if (p.startsWith('Packages/')) zip.file(p, t);
  zip.file('Data/extract.hyper', new Uint8Array([0, 255, 1, 254]));
  const opened = await loadArchive('s.twbx', await zip.generateAsync({ type: 'uint8array' }));
  const next = setText(opened.files, opened.apps[0], byDomId(opened.files, 'app-title').id, 'Renamed').files;
  const out = await JSZip.loadAsync(await exportArchive(opened, next));
  assert.deepEqual(await out.file('Data/extract.hyper')!.async('uint8array'), new Uint8Array([0, 255, 1, 254]));
  assert.equal(await out.file('Sample.twb')!.async('string'), '<workbook/>');
  assert.match(await out.file(app.htmlPath)!.async('string'), />Renamed</);
  assert.deepEqual(Object.keys(out.files).sort(), Object.keys((await JSZip.loadAsync(opened.archive!)).files).sort());
});

test('refuses a package with no data app', () => {
  assert.throws(() => projectFromFiles('x', { 'index.html': '<p/>' }), /No data app/);
});

test('hosted extensions map to the local page, with separate stylesheets when they share a folder', () => {
  const trex = (url: string) => `<manifest><source-location><url>${url}</url></source-location></manifest>`;
  const { apps } = projectFromFiles('repo', {
    'viz/manifests/kpi.trex': trex('http://localhost:8765/kpi.html'),
    'viz/manifests/line.trex': trex('http://localhost:8765/line.html'),
    'story.trex': trex('https://someone.github.io/repo/story/index.html'),
    'viz/kpi.html': '<body></body>', 'viz/line.html': '<body></body>', 'index.html': '<body></body>', 'story/index.html': '<body></body>',
  });
  assert.deepEqual(apps.map((a) => [a.htmlPath, a.cssPath]), [
    ['story/index.html', 'story/visual-editor.css'],
    ['viz/kpi.html', 'viz/kpi.visual-editor.css'],
    ['viz/line.html', 'viz/line.visual-editor.css'],
  ]);
});
