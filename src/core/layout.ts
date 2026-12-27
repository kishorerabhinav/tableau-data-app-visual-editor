/** Parent/child rules for drag-and-drop. Returns a reason when a move is not allowed. */
import { getAttr, isUnsafe, type Doc, type Node } from './html.ts';

const GENERIC = new Set('body div section main header footer nav aside article form fieldset'.split(' '));
const FIXED = new Set('html head body script style link meta title table thead tbody tfoot tr td th option svg'.split(' '));

export function whyNotMove(doc: Doc, sourceId: string, parentId: string, beforeId: string | null): string | null {
  const byId = (id: string) => doc.nodes.find((n) => n.id === id);
  const src = byId(sourceId);
  const parent = byId(parentId);
  const before = beforeId ? byId(beforeId) : null;
  if (!src || !parent) return 'Only elements written in the HTML source can be moved.';
  if (beforeId && before?.parent !== parent) return 'Drop position is not inside the target.';
  if (before === src) return 'Already there.';
  if (FIXED.has(src.tag)) return `<${src.tag}> has a fixed position in its structure.`;
  for (let n: Node | null = parent; n; n = n.parent) {
    if (n === src) return 'An element cannot be moved inside itself.';
    if (n.tag === 'svg') return 'SVG contents are not rearrangeable.';
  }
  if (isUnsafe(src) || isUnsafe(parent)) return 'The source markup here is ambiguous, so it is read-only.';
  if (src.parent === parent) return null;
  if (src.tag === 'li') return ['ul', 'ol'].includes(parent.tag) ? null : 'List items can only live in lists.';
  const kind = getAttr(src, 'data-component') ?? src.tag;
  const accepts = getAttr(parent, 'data-accepts')?.split(/\s+/);
  if (accepts) return accepts.includes(kind) ? null : `This container only accepts: ${accepts.join(', ')}.`;
  if (getAttr(src, 'data-component') === 'kpi') return 'KPI cards can only move into a KPI container.';
  return GENERIC.has(parent.tag) ? null : `<${parent.tag}> cannot receive this element.`;
}
