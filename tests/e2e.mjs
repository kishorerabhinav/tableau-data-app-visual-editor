// End-to-end check of the built editor in a headless browser. Run `npm run build` first.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer(async (req, res) => {
  const path = req.url === '/' ? '/index.html' : req.url.split('?')[0];
  try {
    const body = await readFile(`dist${path}`);
    res.writeHead(200, { 'content-type': types[path.slice(path.lastIndexOf('.'))] ?? 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(`http://127.0.0.1:${server.address().port}/`);

const app = page.frameLocator('iframe');
const selectedRow = page.locator('.row.selected');
const kpiOrder = () => app.locator('#kpis > article').evaluateAll((list) => list.map((e) => e.id));
const field = (name) => page.locator('.inspector .field', { has: page.locator(`span:first-child:text-is("${name}")`) });
await app.locator('#customer-rows tr').first().waitFor();

// Selection: canvas -> tree and inspector, across different element types.
for (const [target, expected] of [['#app-title', 'h1'], ['#kpi-revenue', 'article'], ['#customer-table th >> nth=1', 'th'], ['#trend-chart svg', 'svg']]) {
  await app.locator(target).click({ position: { x: 3, y: 3 } });
  await page.locator(`.inspector .heading code:text-is("<${expected}>")`).waitFor();
  assert.equal(await selectedRow.locator('.tag').textContent(), expected);
}
// Selection: tree -> canvas outline.
await page.locator('.row', { hasText: '#kpis' }).or(page.locator('.row[title="#kpis"]')).first().click();
await page.locator('.inspector .heading code:text-is("<section>")').waitFor();
const outline = await app.locator('[data-ve-overlay]').first().boundingBox();
const kpisBox = await app.locator('#kpis').boundingBox();
assert.ok(Math.abs(outline.width - kpisBox.width) < 2 && Math.abs(outline.y - kpisBox.y) < 2, 'outline matches selection');

// Text, style, undo, redo.
await app.locator('#app-title').click();
await field('Text').locator('input').fill('Renamed Pulse');
await field('Text').locator('input').press('Enter');
await app.locator('#app-title:text-is("Renamed Pulse")').waitFor();
await field('Text colour').locator('input').evaluate((el) => { el.value = '#ff0000'; el.dispatchEvent(new Event('change', { bubbles: true })); });
await app.locator('#app-title').evaluate((el) => new Promise((r) => setTimeout(r, 0)));
await page.waitForTimeout(400);
assert.equal(await app.locator('#app-title').evaluate((el) => getComputedStyle(el).color), 'rgb(255, 0, 0)');
// Regression: the first style edit adds a <link>; the selection must stay on the same element.
assert.equal(await selectedRow.locator('.tag').textContent(), 'h1');
assert.equal(await field('Text').locator('input').inputValue(), 'Renamed Pulse');
await page.click('button:text-is("Undo")');
await page.waitForTimeout(400);
assert.equal(await app.locator('#app-title').evaluate((el) => getComputedStyle(el).color), 'rgb(255, 255, 255)');
await page.click('button:text-is("Redo")');
await page.waitForTimeout(400);
assert.equal(await app.locator('#app-title').evaluate((el) => getComputedStyle(el).color), 'rgb(255, 0, 0)');

// Script-created element: style only, applied by selector.
await app.locator('#customer-rows td').first().click();
await page.locator('.badge.warn', { hasText: 'Created by script' }).waitFor();
assert.equal(await page.locator('.inspector h3:text-is("Content")').count(), 0);
await field('Weight').locator('select').selectOption('700');
await page.waitForTimeout(400);
assert.equal(await app.locator('#customer-rows tr:nth-child(2) td').first().evaluate((el) => getComputedStyle(el).fontWeight), '700');

// Drag to reorder on the canvas.
await page.waitForTimeout(300);
const from = await app.locator('#kpi-revenue').boundingBox();
const to = await app.locator('#kpi-retention').boundingBox();
await page.mouse.move(from.x + 8, from.y + 8);
await page.mouse.down();
await page.mouse.move(from.x + 40, from.y + 12, { steps: 4 });
await page.waitForTimeout(200);
await page.mouse.move(to.x + to.width - 4, to.y + to.height / 2, { steps: 8 });
const shot = async (name) => { if (process.env.SCREENSHOTS) await page.screenshot({ path: `docs/screenshots/${name}.png` }); };
if (process.env.SCREENSHOTS) await mkdir('docs/screenshots', { recursive: true });
await shot('drag');
await page.mouse.up();
await page.waitForTimeout(500);
assert.deepEqual(await kpiOrder(), ['kpi-customers', 'kpi-retention', 'kpi-revenue']);
await page.click('button:text-is("Undo")');
await page.waitForTimeout(400);
assert.deepEqual(await kpiOrder(), ['kpi-revenue', 'kpi-customers', 'kpi-retention']);
await page.click('button:text-is("Redo")');
await page.waitForTimeout(400);

await app.locator('#kpi-customers').click({ position: { x: 4, y: 4 } });
await page.locator('.inspector .heading b:text-is("KPI card")').waitFor();
await shot('editor');

// Preview mode lets the app behave normally.
await page.click('button:text-is("Preview")');
await app.locator('#region-filter').selectOption('West');
assert.equal(await app.locator('#customer-rows tr').count(), 2);
await page.click('button:text-is("Back to editing")');

// Review and export.
await page.click('button:text-is("Review & export")');
const dialog = page.getByRole('dialog');
assert.match(await dialog.textContent(), /visual-editor\.css/);
assert.match(await dialog.textContent(), /Renamed Pulse/);
const [download] = await Promise.all([page.waitForEvent('download'), dialog.locator('button:text-is("Download")').click()]);
const saved = await download.path();

// The exported file opens again with the edits in place.
page.on('dialog', (d) => d.accept());
await page.locator('input[type=file]').setInputFiles({ name: 'again.zip', mimeType: 'application/zip', buffer: await readFile(saved) });
await app.locator('#app-title:text-is("Renamed Pulse")').waitFor();
await page.waitForTimeout(400);
assert.deepEqual(await kpiOrder(), ['kpi-customers', 'kpi-retention', 'kpi-revenue']);

// Optional: open any other packaged app, e.g. Tableau's own starter.
if (process.env.EXTRA_TWBX) {
  await page.locator('input[type=file]').setInputFiles(process.env.EXTRA_TWBX);
  await app.locator('#app h1').waitFor();
  await app.locator('#app h1').click();
  await page.locator('.badge.warn', { hasText: 'Created by script' }).waitFor();
  await field('Text colour').locator('input').evaluate((el) => { el.value = '#0055aa'; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(500);
  assert.equal(await app.locator('#app h1').evaluate((el) => getComputedStyle(el).color), 'rgb(0, 85, 170)');
  await shot('tableau-starter');
}

assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('e2e passed');
