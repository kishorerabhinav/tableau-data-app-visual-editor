# Tableau Data App Visual Editor

Click an element in a Tableau data app, change it in an inspector, review the source diff, and export the package. No code editing, no backend, no AI.

![Editor with the sample app](docs/screenshots/editor.png)

## Run it

Needs Node 22 or later.

```sh
npm install
npm run dev        # http://127.0.0.1:5173
```

```sh
npm run typecheck
npm test                                   # core unit tests
npm run build && npm run test:e2e          # headless browser test
npx playwright install chromium            # once, before the first e2e run
```

## What it does

- Opens the bundled sample, or a `.twbx` / `.zip` that contains a data app.
- Selection synced between canvas and layer tree.
- Inspector for text, typography, size, box, layout and series colour.
- Drag to reorder or move elements on the canvas or in the tree, within parent/child rules. "Move earlier / later" buttons do the same from the keyboard.
- Undo, redo, preview mode, source diff, diagnostics, export.

## What is and is not supported

A Tableau data app is HTML, CSS and JavaScript plus a `.trex` manifest, packaged inside a workbook (see [Tableau's overview](https://tableau.github.io/extensions-api/docs/dataapps/trex_dataapp_overview/)). There is no component format to parse, so the editor treats the two kinds of element differently:

| | Written in the HTML | Created by JavaScript |
|---|---|---|
| Select and inspect | Yes | Yes |
| Restyle | Yes, one element | Yes, **every element matching its selector** (the count is shown) |
| Edit text | Yes, if it has a single text run and no script changes it | No |
| Move | Yes, within layout rules | No |

This matters because many apps, including Tableau's starter, build nearly all of their UI in JavaScript.

![Tableau's starter app: script-created elements are style only](docs/screenshots/tableau-starter.png)

**Tested against:** the bundled sample, and the starter template in [tableau/tableau-mcp](https://github.com/tableau/tableau-mcp) packaged with Tableau's `package_twbx.py` (manual run: `EXTRA_TWBX=path/to/Starter.twbx npm run test:e2e`). Nothing else. It is **not verified that an exported package publishes and renders on Tableau Cloud**.

Other limits:

- The preview uses a mock Extensions API with sample or generated data. Apps that need other API calls, filters or real query semantics may render differently or show errors under Diagnostics.
- ES module imports and external resources (CDNs, web fonts) do not load in the preview.
- Framework apps (React, Vue and so on) shipped as bundles can only be restyled. There is no mapping back to component source.
- A selector for a script-created element breaks if the script later changes its structure or class names.
- Ambiguous markup (unclosed tags) is read-only.
- Tableau may cache an app by version. Bump the version in `manifest.json`, the `.trex` and the `.twb` before republishing; the editor does not do this.
- The sample is a package workspace without a `.twb`, data source or Tableau's library, so its export is not publishable as is.

## Hosted extensions

Zip a repository (GitHub: **Code → Download ZIP**) and open it. When a `.trex` points at a web address, the editor edits the matching local page. These previews have no `tableau` object, so only extensions with their own fallback data show content. Relative `.csv` and `.json` requests are answered from the zip. Changes reach Tableau only after you redeploy the edited files.

In a manual check of the author's own repositories, 10 of 12 hosted extensions rendered. The other two load D3 from a CDN, which the preview blocks, so their charts do not draw. Details and test results are in the [validation report](docs/validation-report.md).

Read these as three separate claims:

- **Rendering** in this editor's preview: checked for the extensions above.
- **Visual editing**: automated for the sample app. Elements created by JavaScript support **styling only**, not reliable text or structural editing.
- **Tableau runtime compatibility**: **not tested**. No extension or edit has been validated inside Tableau.

## How changes are written

- Text and moves splice the original `index.html`. Untouched bytes stay as they were.
- Styles go to `visual-editor.css` beside the page (`<page>.visual-editor.css` when several apps share a folder), with `!important` so they win over app styles. Your stylesheets are not rewritten.
- Elements without a unique id get a `data-ve="ve-N"` attribute when first styled.
- Your original file is never modified; export downloads a new one.

The preview is a sandboxed frame with network access blocked by CSP. An app's scripts still run there, so review the diff before exporting a package you did not write.

See [docs/architecture.md](docs/architecture.md). MIT licence.
