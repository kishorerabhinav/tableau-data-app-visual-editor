# Validation report

Run on 2026-12-28 (IST), headless Google Chrome on Linux.

## Three separate claims

| Level | Meaning | Status |
|---|---|---|
| Rendering | The page draws in the editor's sandboxed preview, on its own fallback or sample data | Checked: 10 of 12 hosted extensions |
| Visual editing | A change made in the editor shows in the preview and is written to source files | Automated for the sample app; 2 manual style edits on hosted extensions |
| Tableau runtime compatibility | The original or edited extension or Data App loads and works inside Tableau | **Not tested** |

Nothing here shows that any extension or Data App is compatible with the Tableau runtime, or that an edit has been validated inside Tableau.

## Automated results

| Check | Command | Result |
|---|---|---|
| Unit tests | `npm test` | 15 passed, 0 failed |
| Production build | `npm run build` | Succeeded (`dist/app.js` 340.0 kb) |
| Browser test, sample app plus Tableau's starter template | `EXTRA_TWBX=<starter.twbx> node tests/e2e.mjs` | Passed |
| Browser test, preview isolation | `node tests/isolation.mjs` | Passed |

These ran locally with libraries from a preinstalled toolchain. The type check used stand-in React types because `@types/react` was not installed. CI installs the real dependencies, so check the CI run for the commit.

## Preview isolation

Every preview build now gets a new sandboxed iframe with an opaque origin, and runtime errors are tagged with the build that produced them.

`tests/isolation.mjs` loads three extensions and checks that:

- repeating errors from one do not appear after switching to another;
- a delayed error from an extension left before it fired never appears;
- a global set by one is undefined in the next;
- the next extension still runs and reads its packaged data file;
- the faulty extension reports its own error again when reopened;
- the previous iframe is removed.

Against the first release (`8d0d52c`) the test fails because errors carry over. Against `54c4114`, which cleared the error list on each switch, the error and global checks pass and only the frame-reuse assertion fails.

Limit: this is separation of documents, not of processes. An extension stuck in an endless loop could still freeze the editor. This was not tested.

## Hosted extension rendering

Twelve distinct extensions from the author's own repositories, listed by number. The third repository repeats Dashboards 1 to 3.

| Extension | Type | Rendered | Elements | Blocked or failed |
|---|---|---|---|---|
| Dashboard 1 | dashboard | Yes | 692 | Google Fonts |
| Dashboard 2 | dashboard | Yes | 331 | none reported |
| Dashboard 3 | dashboard | **No** (controls only, no chart) | 19 | D3, topojson-client, Google Fonts |
| Dashboard 4 | dashboard | **No** (controls only, no chart) | 9 | D3, topojson-client, Google Fonts |
| Viz 1 to 8 | viz | Yes | 553, 57, 71, 64, 99, 77, 109, 108 | none reported |

### The two D3 CDN failures

Dashboards 3 and 4 load D3 7.9.0 from `cdnjs.cloudflare.com`. The preview blocks network requests, so the script never loads and the page throws `ReferenceError: d3 is not defined`. `topojson-client` from `cdn.jsdelivr.net` is blocked too. This is a preview restriction. It says nothing about whether these pages work in Tableau or a normal browser. Packaging the libraries with the extension might let them render; that was not tried.

"Rendered" means the page produced its content without a script error. It was not compared pixel by pixel with the page running in Tableau.

## Editing script-created elements

For elements that JavaScript creates, the editor supports **styling only**. Reliable text editing, moving and other structural editing are **not supported**.

- Styles are written as CSS selector rules. A positional selector can match other elements, including ones in views that were not open.
- A page that sets inline styles from script, or rebuilds its DOM, can override or shift the result.

Two edits were tried: a text colour on a script-created element in Viz 3 and on a heading in Dashboard 1. Both changed in the preview and each selector matched one element at that moment.

## Not tested

- Any behaviour inside Tableau Desktop, Server or Cloud, including the Extensions API, live data and redeployment.
- A Data App authored by Tableau's agent from real workbook data.
- Browsers other than Chrome.
