/**
 * Position-aware HTML parser. Every node keeps its source offsets so edits can
 * splice the original text. It never re-serializes a document, and anything it
 * cannot pair with certainty is flagged `unsafe` (read-only) instead of guessed.
 */
export interface Attr { name: string; value: string; start: number; end: number }
export interface Node {
  id: string;
  tag: string;
  attrs: Attr[];
  start: number;
  openEnd: number;
  closeStart: number;
  end: number;
  parent: Node | null;
  children: Node[];
  texts: { start: number; end: number }[];
  unsafe: boolean;
}
export interface Doc { source: string; root: Node; nodes: Node[]; warnings: string[] }

const VOID = new Set('area base br col embed hr img input link meta source track wbr'.split(' '));
const RAW = new Set(['script', 'style', 'textarea', 'title']);

export function parseHtml(source: string): Doc {
  const root: Node = { id: 'root', tag: '#root', attrs: [], start: 0, openEnd: 0, closeStart: source.length, end: source.length, parent: null, children: [], texts: [], unsafe: false };
  const nodes: Node[] = [];
  const warnings: string[] = [];
  const stack: Node[] = [root];
  const token = /<!--[\s\S]*?(?:-->|$)|<![^>]*>|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:\s+[^\s"'<>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?|\s|\/(?!>))*)(\/?)>/g;
  // Head and body are numbered separately, so adding a stylesheet link never renumbers body elements.
  let inBody = false;
  let headCount = 0;
  let bodyCount = 0;
  let last = 0;
  let m: RegExpExecArray | null;
  const text = (from: number, to: number) => {
    if (source.slice(from, to).trim()) stack[stack.length - 1].texts.push({ start: from, end: to });
  };
  while ((m = token.exec(source))) {
    text(last, m.index);
    last = token.lastIndex;
    const [whole, closeName, openName, attrText, selfClose] = m;
    if (openName) {
      const tag = openName.toLowerCase();
      const parent = stack[stack.length - 1];
      inBody ||= tag === 'body' || !['html', 'head', 'meta', 'link', 'title', 'base', 'style', 'script'].includes(tag);
      const node: Node = { id: inBody ? `s${bodyCount++}` : `h${headCount++}`, tag, attrs: [], start: m.index, openEnd: last, closeStart: last, end: last, parent, children: [], texts: [], unsafe: false };
      const attrBase = m.index + 1 + openName.length;
      const attr = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
      let a: RegExpExecArray | null;
      while ((a = attr.exec(attrText))) {
        node.attrs.push({ name: a[1].toLowerCase(), value: decodeEntities(a[2] ?? a[3] ?? a[4] ?? ''), start: attrBase + a.index, end: attrBase + a.index + a[0].length });
      }
      nodes.push(node);
      parent.children.push(node);
      if (VOID.has(tag) || (selfClose && isForeign(node))) continue;
      if (RAW.has(tag)) {
        const close = new RegExp(`</${tag}\\s*>`, 'ig');
        close.lastIndex = last;
        const c = close.exec(source);
        node.closeStart = c ? c.index : source.length;
        node.end = c ? close.lastIndex : source.length;
        if (node.closeStart > last) node.texts.push({ start: last, end: node.closeStart });
        last = token.lastIndex = node.end;
        continue;
      }
      stack.push(node);
    } else if (closeName) {
      const tag = closeName.toLowerCase();
      let i = stack.length - 1;
      while (i > 0 && stack[i].tag !== tag) i--;
      if (i === 0) {
        warnings.push(`Stray </${tag}> near offset ${m.index}; its container is read-only.`);
        stack[stack.length - 1].unsafe = true;
        continue;
      }
      while (stack.length - 1 > i) {
        const open = stack.pop()!;
        open.closeStart = open.end = m.index;
        open.unsafe = true;
        warnings.push(`<${open.tag}> is not explicitly closed; marked read-only.`);
      }
      const node = stack.pop()!;
      node.closeStart = m.index;
      node.end = m.index + whole.length;
    }
  }
  text(last, source.length);
  while (stack.length > 1) {
    const open = stack.pop()!;
    open.closeStart = open.end = source.length;
    open.unsafe = true;
    warnings.push(`<${open.tag}> is never closed; marked read-only.`);
  }
  return { source, root, nodes, warnings };
}

function isForeign(node: Node): boolean {
  for (let n: Node | null = node; n; n = n.parent) if (n.tag === 'svg' || n.tag === 'math') return true;
  return false;
}

export const getAttr = (node: Node, name: string): string | undefined => node.attrs.find((a) => a.name === name)?.value;

export function isUnsafe(node: Node): boolean {
  for (let n: Node | null = node; n; n = n.parent) if (n.unsafe) return true;
  return false;
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', middot: '·', mdash: '—', ndash: '–', hellip: '…', copy: '©', rarr: '→', larr: '←', uarr: '↑', darr: '↓', times: '×' };
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, e: string) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return code <= 0x10ffff ? String.fromCodePoint(code) : all;
    }
    return NAMED[e] ?? all;
  });
}
export const escapeText = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
