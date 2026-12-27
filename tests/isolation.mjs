// Regression: nothing from one extension may show up while another is open. Run `npm run build` first.
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { openEditor } from './harness.mjs';

const trex = (page) => `<manifest><worksheet-extension id="x.${page}"><source-location><url>http://localhost:8765/${page}.html</url></source-location></worksheet-extension></manifest>`;
const doc = (body) => `<!doctype html><html><head></head><body>${body}</body></html>`;
const zip = new JSZip();
for (const name of ['a-throws', 'b-clean', 'c-late']) zip.file(`${name}.trex`, trex(name));
// Throws at once and keeps throwing, and leaves a global behind.
zip.file('a-throws.html', doc(`<h1>Throws</h1><script>window.leakedGlobal = 'from-a'; setInterval(() => { throw new Error('boom-repeating'); }, 50);</script>`));
// Reports what it can see, and reads a data file from the package.
zip.file('b-clean.html', doc(`<h1>Clean</h1><p id="seen"></p><p id="data"></p><script>document.getElementById('seen').textContent = String(window.leakedGlobal); fetch('rows.csv').then((r) => r.text()).then((t) => { document.getElementById('data').textContent = t; });</script>`));
zip.file('c-late.html', doc(`<h1>Late</h1><script>setTimeout(() => { throw new Error('boom-late'); }, 1500);</script>`));
zip.file('rows.csv', 'served-from-package');

const { page, frame, errors, close } = await openEditor();
await page.locator('input[type=file]').setInputFiles({ name: 'iso.zip', mimeType: 'application/zip', buffer: await zip.generateAsync({ type: 'nodebuffer' }) });
const picker = page.getByLabel('Data app');
await page.locator('.bottom button', { hasText: 'Diagnostics' }).click();
const diagnostics = async () => (await page.locator('.bottom li').allTextContents()).join('\n');

await frame.locator('h1:text-is("Throws")').waitFor();
await page.locator('.bottom li', { hasText: 'boom-repeating' }).waitFor();

const firstFrame = await page.$('iframe');
await picker.selectOption({ label: 'b-clean' });
await frame.locator('#data:text-is("served-from-package")').waitFor();
await page.waitForTimeout(600);
// A fresh frame per extension: a reused one could still deliver the old document's queued messages.
assert.equal(await firstFrame.evaluate((el) => el.isConnected), false, 'preview frame was reused');
assert.ok(!(await diagnostics()).includes('boom'), 'errors carried over from the previous extension');
assert.equal(await frame.locator('#seen').textContent(), 'undefined', 'globals carried over');

// Leave before the delayed error fires: it must never appear.
await picker.selectOption({ label: 'c-late' });
await frame.locator('h1:text-is("Late")').waitFor();
await picker.selectOption({ label: 'b-clean' });
await page.waitForTimeout(2200);
assert.ok(!(await diagnostics()).includes('boom'), 'delayed error leaked into another extension');

// The extension that does fail still reports its own error when reopened.
await picker.selectOption({ label: 'a-throws' });
await page.locator('.bottom li', { hasText: 'boom-repeating' }).waitFor();

assert.ok(errors.every((e) => e.includes('boom')), errors.join('\n'));
await close();
console.log('isolation passed');
