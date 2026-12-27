/** Turns a packaged app into one self-contained, network-blocked document for the sandboxed frame. */
import { STYLE_PROPS } from '../core/css.ts';
import type { Files } from '../core/edit.ts';
import { getAttr, parseHtml, type Node } from '../core/html.ts';
import { resolvePath, type App, type Project } from '../core/project.ts';
import { installBridge } from './bridge.ts';
import { installLocalFiles, installMockTableau } from './mock.ts';

const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:";
const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
const inlineScript = (code: string) => `<script>${code.replace(/<\/script/gi, '<\\/script')}</script>`;

export function buildPreview(project: Project, files: Files, app: App, scrollY = 0): { html: string; diagnostics: string[] } {
  const source = files[app.htmlPath];
  const doc = parseHtml(source);
  const diagnostics: string[] = [];
  const edits: { start: number; end: number; text: string }[] = [];
  const deferred: string[] = [];

  const css = (path: string) =>
    files[path].replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (all, _q, ref: string) => {
      const asset = project.assets[resolvePath(path, ref) ?? ''];
      return asset ? `url("${asset}")` : all;
    }).replace(/<\/style/gi, '<\\/style');
  const local = (ref: string) => {
    const path = resolvePath(app.htmlPath, ref);
    if (!path || !(path in files || path in project.assets)) {
      diagnostics.push(`Preview cannot load "${ref}" (${path ? 'not in the package' : 'external, blocked'}).`);
      return null;
    }
    return path;
  };
  const replace = (n: Node, text: string) => edits.push({ start: n.start, end: n.end, text });

  const inBody = (n: Node) => { for (let p: Node | null = n; p; p = p.parent) if (p.tag === 'body') return true; return false; };
  for (const n of doc.nodes) {
    const src = getAttr(n, 'src');
    if (n.tag === 'script' && src) {
      if (/(^|\/)tableau\.extensions\.[^/]*\.js$/i.test(src)) { replace(n, ''); continue; }
      const path = local(src);
      if (!path) { replace(n, ''); continue; }
      if (getAttr(n, 'type') === 'module') diagnostics.push(`${src}: ES module scripts run only if they have no imports.`);
      const code = inlineScript(files[path]).replace('<script>', getAttr(n, 'type') === 'module' ? '<script type="module">' : '<script>');
      if (getAttr(n, 'defer') !== undefined) { deferred.push(code); replace(n, ''); }
      else replace(n, code);
    } else if (n.tag === 'link' && getAttr(n, 'rel') === 'stylesheet') {
      const path = local(getAttr(n, 'href') ?? '');
      replace(n, path ? `<style>${css(path)}</style>` : '');
    } else if (n.tag === 'meta' && getAttr(n, 'http-equiv')) {
      replace(n, '');
    } else if (inBody(n) && n.tag !== 'script' && n.tag !== 'style') {
      const at = n.start + 1 + n.tag.length;
      edits.push({ start: at, end: at, text: ` data-ve-src="${n.id}"` });
      const img = n.tag === 'img' && src ? local(src) : null;
      const attr = n.attrs.find((a) => a.name === 'src');
      if (img && attr && project.assets[img]) edits.push({ start: attr.start, end: attr.end, text: `src="${project.assets[img]}"` });
    }
  }

  let html = source;
  for (const e of edits.sort((a, b) => b.start - a.start || b.end - a.end)) html = html.slice(0, e.start) + e.text + html.slice(e.end);

  let rows: Array<Record<string, unknown>> | null = null;
  try { rows = files['preview-data.json'] ? (JSON.parse(files['preview-data.json']).rows ?? null) : null; }
  catch { diagnostics.push('preview-data.json is not valid JSON; using generated sample data.'); }

  const dir = app.htmlPath.slice(0, app.htmlPath.lastIndexOf('/') + 1);
  const data = Object.fromEntries(Object.keys(files).filter((p) => p.startsWith(dir) && /\.(csv|json)$/i.test(p)).map((p) => [p.slice(dir.length), files[p]]));
  const runtime = app.hostedUrl ? `(${installLocalFiles.toString()})(${json(data)});` : `(${installMockTableau.toString()})(${json(rows)});`;

  const head = `<meta http-equiv="Content-Security-Policy" content="${CSP}">` +
    inlineScript(runtime +
      `addEventListener('error',e=>parent.postMessage({type:'error',message:String(e.message)},'*'));` +
      `addEventListener('unhandledrejection',e=>parent.postMessage({type:'error',message:String(e.reason)},'*'));`);
  const tail = deferred.join('') + inlineScript(`(${installBridge.toString()})(${json(STYLE_PROPS)},${Math.round(scrollY)});`);
  const open = /<head[^>]*>/i.exec(html) ?? /<html[^>]*>/i.exec(html) ?? /<!doctype[^>]*>/i.exec(html);
  const at = open ? open.index + open[0].length : 0;
  html = html.slice(0, at) + head + html.slice(at);
  const close = html.toLowerCase().lastIndexOf('</body>');
  html = close >= 0 ? html.slice(0, close) + tail + html.slice(close) : html + tail;
  return { html, diagnostics };
}
