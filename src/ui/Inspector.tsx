import { readRule, type StyleProp } from '../core/css.ts';
import { htmlDataApp as adapter } from '../adapters/htmlDataApp.ts';
import { selectorFor, textRun, type Files, type Result } from '../core/edit.ts';
import { getAttr, type Doc, type Node } from '../core/html.ts';
import type { App } from '../core/project.ts';
import { kindOf, REGISTRY, type Group } from '../core/registry.ts';
import type { Slot, TreeNode } from '../preview/protocol.ts';
import { ColorField, SelectField, SliderField, TextField } from './fields.tsx';

interface Props {
  node: TreeNode | null;
  tree: TreeNode | null;
  doc: Doc;
  files: Files;
  app: App;
  computed: Record<string, string>;
  apply(edit: (f: Files) => Result): void;
  onSelect(key: string): void;
  slotsFor(srcId: string): Slot[];
  onMove(srcId: string, slot: Slot): void;
}

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

function flatten(n: TreeNode | null, out = new Map<string, TreeNode>()): Map<string, TreeNode> {
  if (n) { out.set(n.key, n); n.children.forEach((c) => flatten(c, out)); }
  return out;
}

export function Inspector({ node, tree, doc, files, app, computed, apply, onSelect, slotsFor, onMove }: Props) {
  if (!node) return <p className="empty">Click an element on the canvas or in Layers.</p>;
  const rendered = flatten(tree);
  const source = node.srcId ? doc.nodes.find((n) => n.id === node.srcId) : undefined;
  const kind = kindOf(node.tag, node.component);
  const { groups, label } = REGISTRY[kind];

  const selector = source ? selectorFor(files, app, source.id).selector : node.selector;
  const own = readRule(files[app.cssPath] ?? '', selector);
  const set = (prop: StyleProp) => (value: string) => apply((f) => adapter.setStyle(f, app, source ? { id: source.id } : { selector }, prop, value));
  const props = (prop: StyleProp, name: string) => ({ label: name, value: own[prop] ?? '', placeholder: computed[prop], onCommit: set(prop) });

  // Text written in the HTML source, on this element or inside it.
  const texts: { n: Node; value: string; live: boolean }[] = [];
  const walk = (n: Node) => {
    const run = textRun(doc, n);
    if (run && !['script', 'style', 'option'].includes(n.tag)) texts.push({ n, value: run.value, live: norm(rendered.get(n.id)?.text ?? '') === norm(run.value) });
    n.children.forEach(walk);
  };
  if (source) walk(source);

  const parentKey = node.key.includes('/') ? node.key.slice(0, node.key.lastIndexOf('/')) : source?.parent?.id;
  const siblingMoves = () => {
    if (!source?.parent) return null;
    const siblings = source.parent.children.filter((c) => !['script', 'style'].includes(c.tag));
    const i = siblings.indexOf(source);
    const slots = slotsFor(source.id).filter((s) => s.parentId === source.parent!.id);
    const up = i > 0 ? slots.find((s) => s.beforeId === siblings[i - 1].id) : undefined;
    const down = i < siblings.length - 1 ? slots.find((s) => s.beforeId === (siblings[i + 2]?.id ?? null)) : undefined;
    return (
      <div className="pair">
        <button disabled={!up} onClick={() => up && onMove(source.id, up)}>Move earlier</button>
        <button disabled={!down} onClick={() => down && onMove(source.id, down)}>Move later</button>
      </div>
    );
  };
  const has = (g: Group) => groups.includes(g);

  return (
    <div className="inspector">
      <div className="heading">
        <b>{label}</b> <code>&lt;{node.tag}&gt;</code>
        {parentKey && rendered.has(parentKey) && <button onClick={() => onSelect(parentKey)}>Select parent</button>}
      </div>
      {!source && <p className="badge warn">Created by script. Text and position are read-only. Styles apply to {node.matches} element(s) matching <code>{selector}</code>.</p>}
      {kind === 'unknown' && <p className="badge warn">Unsupported element: preserved as is, read-only.</p>}

      {texts.length > 0 && <section><h3>Content</h3>
        {texts.slice(0, 12).map(({ n, value, live }) => (
          <div key={n.id}>
            <TextField multiline={value.length > 40} label={getAttr(n, 'data-role') ?? (n === source ? 'Text' : n.tag)} value={value} disabled={!live} onCommit={(v) => apply((f) => ({ ...adapter.setText(f, app, n.id, v), selectId: node.key }))} />
            {!live && <p className="hint">A script changes this text at runtime, so editing the source would have no visible effect.</p>}
          </div>
        ))}
      </section>}

      {groups.length > 0 && <>
        {has('chart') && <section><h3>Chart</h3>
          <ColorField {...props('--chart-color', 'Series colour')} />
          <p className="hint">Series colour applies only to charts that read the <code>--chart-color</code> CSS variable.</p>
        </section>}
        {has('typography') && <section><h3>Typography</h3>
          <SliderField {...props('font-size', 'Font size')} max={72} />
          <SelectField {...props('font-weight', 'Weight')} options={['300', '400', '500', '600', '700', '800']} />
          <SelectField {...props('text-align', 'Align')} options={['left', 'center', 'right']} />
          <ColorField {...props('color', 'Text colour')} />
        </section>}
        {has('layout') && <section><h3>Layout</h3>
          <SliderField {...props('gap', 'Gap')} max={64} />
          <SelectField {...props('flex-direction', 'Direction')} options={['row', 'column']} />
          <SelectField {...props('align-items', 'Align items')} options={['stretch', 'flex-start', 'center', 'flex-end']} />
          <SelectField {...props('justify-content', 'Distribute')} options={['flex-start', 'center', 'flex-end', 'space-between']} />
          <SelectField {...props('grid-template-columns', 'Grid columns')} options={['1fr', '1fr 1fr', '2fr 1fr', '1fr 2fr', 'repeat(3, 1fr)', 'repeat(4, 1fr)']} />
        </section>}
        {has('size') && <section><h3>Size</h3>
          <TextField {...props('width', 'Width')} placeholder={computed.width} />
          <TextField {...props('height', 'Height')} placeholder={computed.height} />
        </section>}
        {has('box') && <section><h3>Box</h3>
          <SliderField {...props('padding', 'Padding')} max={64} />
          <SliderField {...props('margin', 'Margin')} max={64} />
          <ColorField {...props('background-color', 'Background')} />
          <SliderField {...props('border-width', 'Border width')} max={12} />
          <SelectField {...props('border-style', 'Border style')} options={['none', 'solid', 'dashed', 'dotted']} />
          <ColorField {...props('border-color', 'Border colour')} />
          <SliderField {...props('border-radius', 'Radius')} max={40} />
        </section>}
      </>}
      {source && <section><h3>Position</h3>{siblingMoves()}</section>}
    </div>
  );
}
