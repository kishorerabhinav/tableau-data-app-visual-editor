export interface TreeNode {
  key: string;
  srcId: string | null;
  tag: string;
  domId: string;
  component?: string;
  label: string;
  text: string;
  selector: string;
  matches: number;
  children: TreeNode[];
}
export interface Slot { parentId: string; beforeId: string | null }
export type FromFrame =
  | { type: 'tree'; tree: TreeNode }
  | { type: 'select'; key: string }
  | { type: 'selected'; key: string; styles: Record<string, string> }
  | { type: 'dragstart'; srcId: string }
  | { type: 'drop'; srcId: string; slot: Slot }
  | { type: 'scroll'; y: number }
  | { type: 'key'; key: string; shift: boolean }
  | { type: 'error'; message: string };
export type ToFrame =
  | { type: 'select'; key: string | null }
  | { type: 'mode'; edit: boolean }
  | { type: 'slots'; srcId: string; slots: Slot[] };
