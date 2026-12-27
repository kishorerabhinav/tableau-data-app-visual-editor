import { useState, type DragEvent } from 'react';
import { kindOf } from '../core/registry.ts';
import type { Slot, TreeNode } from '../preview/protocol.ts';

interface Props {
  tree: TreeNode;
  selected: string | null;
  onSelect(key: string): void;
  canDrop(srcId: string, slot: Slot): boolean;
  onMove(srcId: string, slot: Slot): void;
}

const MARK = { text: 'T', container: '▢', kpi: '◆', chart: '▮', table: '▦', control: '◉', image: '▣', unknown: '?' };

export function Tree(props: Props) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<{ key: string; where: 'before' | 'inside' } | null>(null);

  const row = (node: TreeNode, parent: TreeNode | null, depth: number) => {
    const slotAt = (e: DragEvent): { slot: Slot; where: 'before' | 'inside' } | null => {
      if (!dragging || !node.srcId) return null;
      const r = e.currentTarget.getBoundingClientRect();
      const upper = e.clientY < r.top + r.height / 2;
      const before = parent?.srcId ? { slot: { parentId: parent.srcId, beforeId: node.srcId }, where: 'before' as const } : null;
      const inside = { slot: { parentId: node.srcId, beforeId: null }, where: 'inside' as const };
      return (upper ? [before, inside] : [inside, before]).find((c) => c && props.canDrop(dragging, c.slot)) ?? null;
    };
    const kind = kindOf(node.tag, node.component);
    const mark = over?.key === node.key ? ` drop-${over.where}` : '';
    return (
      <li key={node.key}>
        <button
          className={`row${props.selected === node.key ? ' selected' : ''}${node.srcId ? '' : ' runtime'}${mark}`}
          style={{ paddingLeft: depth * 12 + 6 }}
          title={node.srcId ? node.selector : `Created by script: style only (${node.selector})`}
          aria-current={props.selected === node.key}
          ref={(el) => { if (el && props.selected === node.key) el.scrollIntoView({ block: 'nearest' }); }}
          draggable={!!node.srcId && node.tag !== 'body'}
          onDragStart={(e) => { e.dataTransfer.setData('text/plain', node.srcId!); setDragging(node.srcId); }}
          onDragEnd={() => { setDragging(null); setOver(null); }}
          onDragOver={(e) => { const s = slotAt(e); setOver(s ? { key: node.key, where: s.where } : null); if (s) e.preventDefault(); }}
          onDrop={(e) => { const s = slotAt(e); e.preventDefault(); setOver(null); if (s && dragging) props.onMove(dragging, s.slot); }}
          onClick={() => props.onSelect(node.key)}
        >
          <span className="mark">{MARK[kind]}</span>
          <span className="tag">{node.tag}</span> {node.label}
        </button>
        {node.children.length > 0 && <ul>{node.children.map((c) => row(c, node, depth + 1))}</ul>}
      </li>
    );
  };
  return <ul className="tree">{row(props.tree, null, 0)}</ul>;
}
