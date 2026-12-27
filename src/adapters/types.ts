/** A source adapter turns one kind of project source into safe, declared edit operations. */
import type { StyleProp } from '../core/css.ts';
import type { Files, Result } from '../core/edit.ts';
import type { Doc } from '../core/html.ts';
import type { App } from '../core/project.ts';

export type StyleRef = { id: string } | { selector: string };

export interface SourceAdapter {
  readonly id: string;
  /** Apps in the package that this adapter can edit. */
  detect(files: Files): { apps: App[]; diagnostics: string[] };
  parse(files: Files, app: App): Doc;
  setText(files: Files, app: App, id: string, value: string): Result;
  setStyle(files: Files, app: App, ref: StyleRef, prop: StyleProp, value: string): Result;
  move(files: Files, app: App, id: string, parentId: string, beforeId: string | null): Result;
  /** Why a move is refused, or null if it is allowed. */
  whyNotMove(doc: Doc, id: string, parentId: string, beforeId: string | null): string | null;
}
