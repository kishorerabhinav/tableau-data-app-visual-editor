/** Loads a data app package (.twbx / .zip / files) and writes it back with only edited files changed. */
import JSZip from 'jszip';
import type { Files, Target } from './edit.ts';
import { parseHtml } from './html.ts';

export interface App extends Target { name: string; trexPath: string; /** Set when the manifest points at a web address and a local copy is edited. */ hostedUrl?: string }
export interface Project {
  name: string;
  fileName: string;
  /** Text files the editor can read or change. */
  files: Files;
  /** Images and other assets, as data URIs, for the preview only. */
  assets: Record<string, string>;
  apps: App[];
  archive: Uint8Array | null;
  diagnostics: string[];
}

const TEXT = /\.(html?|css|js|mjs|json|csv|trex|twb|md|txt|svg)$/i;
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', woff: 'font/woff', woff2: 'font/woff2', ico: 'image/x-icon' };
const MAX_BYTES = 50 * 1024 * 1024;

export function resolvePath(base: string, ref: string): string | null {
  if (/^([a-z][\w+.-]*:|\/\/|#)/i.test(ref)) return null;
  const clean = ref.split(/[?#]/)[0];
  if (!clean) return null;
  const parts = clean.startsWith('/') ? [] : base.split('/').slice(0, -1);
  for (const p of clean.split('/')) {
    if (p === '..') { if (!parts.pop()) return null; }
    else if (p && p !== '.') parts.push(p);
  }
  return parts.join('/');
}

/** The package file that a hosted URL most likely serves: longest matching path, nearest to the manifest. */
function localCopy(files: Files, trexPath: string, url: string): string | undefined {
  let path = new URL(url).pathname.slice(1);
  if (!path || path.endsWith('/')) path += 'index.html';
  const segments = path.split('/');
  const dirs = trexPath.split('/').slice(0, -1);
  for (let skip = 0; skip < segments.length; skip++) {
    for (let depth = dirs.length; depth >= 0; depth--) {
      const candidate = [...dirs.slice(0, depth), ...segments.slice(skip)].join('/');
      if (candidate in files) return candidate;
    }
  }
  return undefined;
}

/** Finds every extension manifest and the HTML page it points to. */
export function findApps(files: Files): { apps: App[]; diagnostics: string[] } {
  const apps: App[] = [];
  const diagnostics: string[] = [];
  for (const trexPath of Object.keys(files).filter((p) => p.endsWith('.trex')).sort()) {
    const url = /<source-location>[\s\S]*?<url>\s*([^<\s]+)\s*<\/url>/.exec(files[trexPath].replace(/<!--[\s\S]*?-->/g, ''))?.[1];
    if (!url) { diagnostics.push(`${trexPath}: no source-location URL.`); continue; }
    const local = url.replace(/^tableaulocalext:\/\/\/[^/]+\//, '');
    if (/^https?:/i.test(local)) {
      let htmlPath: string | undefined;
      try { htmlPath = localCopy(files, trexPath, local); } catch { /* malformed URL */ }
      if (!htmlPath) { diagnostics.push(`${trexPath}: hosted at ${url}, and no local copy of that page is in the file.`); continue; }
      if (apps.some((a) => a.htmlPath === htmlPath)) continue;
      const name = trexPath.split('/').pop()!.replace(/\.trex$/, '');
      apps.push({ name, trexPath, htmlPath, cssPath: '', hostedUrl: url });
      diagnostics.push(`${name}: hosted at ${url}. Editing the copy at ${htmlPath}; changes show in Tableau only after you redeploy it.`);
      continue;
    }
    if (/^[a-z]+:/i.test(local)) { diagnostics.push(`${trexPath}: unsupported address ${url}.`); continue; }
    const parts = trexPath.split('/');
    const pkg = parts.slice(0, parts.lastIndexOf('extensions') >= 0 ? parts.lastIndexOf('extensions') : -1).join('/');
    const prefix = pkg ? `${pkg}/` : '';
    const htmlPath = [`${prefix}content/${local}`, `${prefix}${local}`, resolvePath(trexPath, local) ?? ''].find((p) => p in files);
    if (!htmlPath) { diagnostics.push(`${trexPath}: cannot find ${local}.`); continue; }
    apps.push({ name: pkg.split('/').pop() || trexPath, trexPath, htmlPath, cssPath: '' });
  }
  // Pages that share a folder get their own stylesheet, so one app's rules cannot leak into another.
  const dirOf = (p: string) => p.slice(0, p.lastIndexOf('/') + 1);
  for (const app of apps) {
    const shared = apps.filter((a) => dirOf(a.htmlPath) === dirOf(app.htmlPath)).length > 1;
    app.cssPath = shared ? app.htmlPath.replace(/\.html?$/i, '.visual-editor.css') : `${dirOf(app.htmlPath)}visual-editor.css`;
  }
  return { apps, diagnostics };
}

export function projectFromFiles(fileName: string, files: Files, assets: Record<string, string> = {}, archive: Uint8Array | null = null): Project {
  const { apps, diagnostics } = findApps(files);
  if (!apps.length) throw new Error(diagnostics[0] ?? 'No data app found. Expected a .trex manifest and its packaged HTML page.');
  for (const app of apps) diagnostics.push(...parseHtml(files[app.htmlPath]).warnings.map((w) => `${app.htmlPath}: ${w}`));
  return { name: fileName.replace(/\.(twbx|zip)$/i, ''), fileName, files, assets, apps, archive, diagnostics };
}

export async function loadArchive(fileName: string, data: Uint8Array): Promise<Project> {
  if (data.byteLength > MAX_BYTES) throw new Error('File is larger than 50 MB.');
  const zip = await JSZip.loadAsync(data);
  const files: Files = {};
  const assets: Record<string, string> = {};
  const skipped: string[] = [];
  let total = 0;
  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;
    const ext = entry.name.split('.').pop()!.toLowerCase();
    if (!TEXT.test(entry.name) && !MIME[ext]) continue;
    const bytes = await entry.async('uint8array');
    if ((total += bytes.byteLength) > MAX_BYTES * 2) throw new Error('Archive expands to too much data.');
    if (MIME[ext]) {
      let bin = '';
      for (const b of bytes) bin += String.fromCharCode(b);
      assets[entry.name] = `data:${MIME[ext]};base64,${btoa(bin)}`;
      continue;
    }
    try {
      // ignoreBOM keeps a byte-order mark in the text, so saving does not drop it.
      files[entry.name] = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    } catch {
      skipped.push(`${entry.name}: not valid UTF-8, kept unchanged and not editable.`);
    }
  }
  const project = projectFromFiles(fileName, files, assets, data);
  project.diagnostics.push(...skipped);
  return project;
}

export function changedPaths(original: Files, current: Files): string[] {
  return Object.keys(current).filter((p) => current[p] !== original[p]).sort();
}

export async function exportArchive(project: Project, current: Files): Promise<Uint8Array> {
  const zip = project.archive ? await JSZip.loadAsync(project.archive) : new JSZip();
  const paths = project.archive ? changedPaths(project.files, current) : Object.keys(current);
  for (const p of paths) zip.file(p, current[p], { createFolders: false });
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
