/** Component model: what an element is, and which controls the inspector offers for it. */
export type Kind = 'text' | 'container' | 'kpi' | 'chart' | 'table' | 'control' | 'image' | 'unknown';
export type Group = 'typography' | 'size' | 'box' | 'layout' | 'chart';

export const REGISTRY: Record<Kind, { label: string; groups: Group[] }> = {
  text: { label: 'Text', groups: ['typography', 'size', 'box'] },
  container: { label: 'Container', groups: ['layout', 'size', 'box', 'typography'] },
  kpi: { label: 'KPI card', groups: ['layout', 'typography', 'size', 'box'] },
  chart: { label: 'Chart', groups: ['chart', 'size', 'box'] },
  table: { label: 'Table', groups: ['typography', 'size', 'box'] },
  control: { label: 'Control', groups: ['typography', 'size', 'box'] },
  image: { label: 'Image', groups: ['size', 'box'] },
  unknown: { label: 'Unsupported element', groups: [] },
};

const TEXT = new Set('h1 h2 h3 h4 h5 h6 p span a label li small strong em b i th td caption dt dd figcaption blockquote'.split(' '));
const CONTAINER = new Set('body div section main header footer nav aside article ul ol dl form fieldset figure'.split(' '));
const CONTROL = new Set('button input select textarea option'.split(' '));
const TABLE = new Set('table thead tbody tfoot tr'.split(' '));

export function kindOf(tag: string, component?: string): Kind {
  if (component === 'kpi' || component === 'chart') return component;
  if (tag === 'svg' || tag === 'canvas') return 'chart';
  if (TEXT.has(tag)) return 'text';
  if (CONTROL.has(tag)) return 'control';
  if (TABLE.has(tag)) return 'table';
  if (tag === 'img') return 'image';
  if (CONTAINER.has(tag)) return 'container';
  return 'unknown';
}
