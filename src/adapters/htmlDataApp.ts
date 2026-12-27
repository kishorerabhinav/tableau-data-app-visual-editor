/** Data apps whose entry page is plain HTML, as Tableau's scaffold produces. */
import { move, setStyle, setText } from '../core/edit.ts';
import { parseHtml } from '../core/html.ts';
import { whyNotMove } from '../core/layout.ts';
import { findApps } from '../core/project.ts';
import type { SourceAdapter } from './types.ts';

export const htmlDataApp: SourceAdapter = {
  id: 'html-data-app',
  detect: findApps,
  parse: (files, app) => parseHtml(files[app.htmlPath]),
  setText,
  setStyle,
  move,
  whyNotMove,
};
