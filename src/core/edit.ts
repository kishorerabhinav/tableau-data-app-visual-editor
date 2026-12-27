/** Deterministic source edits. Each one is a pure function: files in, new files out. */
import { setDeclaration, type StyleProp } from './css.ts';
import { decodeEntities, escapeText, getAttr, isUnsafe, parseHtml, type Doc, type Node } from './html.ts';
import { whyNotMove } from './layout.ts';

export type Files = Record<string, string>;
export interface Target { htmlPath: string; cssPath: string }
export interface Result { files: Files; selectId?: string }

const splice = (s: string, start: number, end: number, insert: string) => s.slice(0, start) + insert + s.slice(end);

function find(doc: Doc, id: string): Node {
  const node = doc.nodes.find((n) => n.id === id);
  if (!node) throw new Error('Element no longer exists in the source.');
  return node;
}

/** The single text run of an element, if it has exactly one. */
export function textRun(doc: Doc, node: Node): { start: number; end: number; value: string } | null {
  if (isUnsafe(node) || node.texts.length !== 1 || node.tag === 'script' || node.tag === 'style') return null;
  const { start, end } = node.texts[0];
  const raw = doc.source.slice(start, end);
  const lead = raw.length - raw.trimStart().length;
  const trail = raw.length - raw.trimEnd().length;
  return { start: start + lead, end: end - trail, value: decodeEntities(raw.trim()) };
}

export function setText(files: Files, t: Target, id: string, value: string): Result {
  const doc = parseHtml(files[t.htmlPath]);
  const run = textRun(doc, find(doc, id));
  if (!run) throw new Error('This text cannot be edited safely.');
  if (value === run.value) return { files, selectId: id };
  return { files: { ...files, [t.htmlPath]: splice(doc.source, run.start, run.end, escapeText(value)) }, selectId: id };
}

function relativeHref(from: string, to: string): string {
  const dir = from.split('/').slice(0, -1);
  return to.split('/').slice(dir.length).join('/');
}

function ensureLink(html: string, t: Target): string {
  const href = relativeHref(t.htmlPath, t.cssPath);
  const doc = parseHtml(html);
  if (doc.nodes.some((n) => n.tag === 'link' && getAttr(n, 'href') === href)) return html;
  const tag = `<link rel="stylesheet" href="${href}" />`;
  const head = doc.nodes.find((n) => n.tag === 'head' && !n.unsafe);
  if (!head) return `${html}${html.endsWith('\n') ? '' : '\n'}${tag}\n`;
  const lineStart = html.lastIndexOf('\n', head.closeStart) + 1;
  const indent = html.slice(lineStart, head.closeStart);
  return /^\s*$/.test(indent) ? splice(html, lineStart, lineStart, `${indent}  ${tag}\n`) : splice(html, head.closeStart, head.closeStart, tag);
}

/** A stable selector for a source element: its unique id, else a `data-ve` marker added to the tag. */
export function selectorFor(files: Files, t: Target, id: string): { files: Files; selector: string } {
  const doc = parseHtml(files[t.htmlPath]);
  const node = find(doc, id);
  const domId = getAttr(node, 'id');
  if (domId && /^[A-Za-z][\w-]*$/.test(domId) && doc.nodes.filter((n) => getAttr(n, 'id') === domId).length === 1) return { files, selector: `#${domId}` };
  const existing = getAttr(node, 'data-ve');
  if (existing && /^[\w-]+$/.test(existing)) return { files, selector: `[data-ve="${existing}"]` };
  const used = new Set(doc.nodes.map((n) => getAttr(n, 'data-ve')));
  let i = 1;
  while (used.has(`ve-${i}`)) i++;
  const at = node.start + 1 + node.tag.length;
  return { files: { ...files, [t.htmlPath]: splice(doc.source, at, at, ` data-ve="ve-${i}"`) }, selector: `[data-ve="ve-${i}"]` };
}

/** `ref` is a source node, or a ready-made selector for an element that only exists at runtime. */
export function setStyle(files: Files, t: Target, ref: { id: string } | { selector: string }, prop: StyleProp, value: string): Result {
  let next = files;
  let selector: string;
  if ('id' in ref) ({ files: next, selector } = selectorFor(files, t, ref.id));
  else selector = ref.selector;
  const before = next[t.cssPath] ?? '';
  const css = setDeclaration(before, selector, prop, value);
  if (css === before) return { files, selectId: 'id' in ref ? ref.id : undefined };
  return { files: { ...next, [t.cssPath]: css, [t.htmlPath]: ensureLink(next[t.htmlPath], t) }, selectId: 'id' in ref ? ref.id : undefined };
}

export function move(files: Files, t: Target, sourceId: string, parentId: string, beforeId: string | null): Result {
  const doc = parseHtml(files[t.htmlPath]);
  const reason = whyNotMove(doc, sourceId, parentId, beforeId);
  if (reason) throw new Error(reason);
  const src = find(doc, sourceId);
  const parent = find(doc, parentId);
  const html = doc.source;
  const block = html.slice(src.start, src.end);
  const indentAt = (pos: number) => {
    const line = html.slice(html.lastIndexOf('\n', pos - 1) + 1, pos);
    return /^[ \t]*$/.test(line) ? line : null;
  };
  // Cut the element together with its own line when it has one.
  const ownIndent = indentAt(src.start);
  let cutStart = src.start;
  let cutEnd = src.end;
  if (ownIndent !== null && html[src.end] === '\n') {
    cutStart -= ownIndent.length;
    cutEnd += 1;
  }
  let at: number;
  let insert: string;
  let offset: number;
  if (beforeId) {
    at = find(doc, beforeId).start;
    const indent = indentAt(at);
    insert = indent === null ? block : `${block}\n${indent}`;
    offset = 0;
  } else {
    const indent = indentAt(parent.closeStart);
    if (indent === null) {
      at = parent.closeStart;
      insert = block;
      offset = 0;
    } else {
      at = parent.closeStart - indent.length;
      const childIndent = parent.children.map((c) => indentAt(c.start)).find((v) => v !== null) ?? `${indent}  `;
      insert = `${childIndent}${block}\n`;
      offset = childIndent.length;
    }
  }
  let out: string;
  let newStart: number;
  if (at >= cutEnd) {
    out = html.slice(0, cutStart) + html.slice(cutEnd, at) + insert + html.slice(at);
    newStart = at - (cutEnd - cutStart) + offset;
  } else {
    out = html.slice(0, at) + insert + html.slice(at, cutStart) + html.slice(cutEnd);
    newStart = at + offset;
  }
  const selectId = parseHtml(out).nodes.find((n) => n.start === newStart)?.id;
  return { files: { ...files, [t.htmlPath]: out }, selectId };
}
