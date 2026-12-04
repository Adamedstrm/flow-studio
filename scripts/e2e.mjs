/**
 * Browser end-to-end check. Builds the app for the GitHub Pages sub-path,
 * serves it with `vite preview`, and drives it with Playwright.
 *
 *   npm run test:e2e
 *
 * Requires Playwright with Chromium (`npx playwright install chromium` if missing).
 */
import { spawn, execSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = '/flow-studio/';
const PORT = 4321;
const URL = `http://localhost:${PORT}${BASE}`;
const shotsDir = process.env.E2E_SHOTS ?? mkdtempSync(join(tmpdir(), 'flow-e2e-'));

let failures = 0;
async function step(name, fn) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failures += 1;
    console.log(`  ✗ ${name}\n    ${String(err?.message ?? err).split('\n').slice(0, 6).join('\n    ')}`);
  }
}
function assert(cond, message) {
  if (!cond) throw new Error(message);
}

console.log('Building for', BASE);
execSync('npx vite build', { stdio: 'inherit', env: { ...process.env, BASE_PATH: BASE } });

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { env: { ...process.env, BASE_PATH: BASE }, stdio: 'pipe', detached: true });
const stopServer = () => {
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch {
    /* already gone */
  }
};
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('preview server did not start')), 20000);
  server.stdout.on('data', (d) => {
    if (String(d).includes(String(PORT))) {
      clearTimeout(t);
      resolve();
    }
  });
});

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1480, height: 920 }, acceptDownloads: true });
const page = await context.newPage();
const consoleErrors = [];
page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
page.on('pageerror', (e) => consoleErrors.push(String(e)));
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

const nodeStatus = (key) => page.locator(`[data-testid=node-${key}]`).getAttribute('data-status');
const waitStatus = (key, status, timeout = 15000) =>
  page.waitForFunction(([k, s]) => document.querySelector(`[data-testid=node-${k}]`)?.getAttribute('data-status') === s, [key, status], { timeout });

async function dragHandle(fromKey, fromHandle, toKey) {
  const from = page.locator(`[data-testid=node-${fromKey}] .react-flow__handle[data-handleid="${fromHandle}"]`);
  const to = page.locator(`[data-testid=node-${toKey}] .react-flow__handle[data-handleid="in"]`);
  const a = await from.boundingBox();
  const b = await to.boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 8 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
}

try {
  console.log('\nRunning browser checks against', URL);

  await step('serves assets under the repository sub-path', async () => {
    const res = await page.goto(URL);
    assert(res.ok(), `status ${res.status()}`);
    const html = readFileSync('dist/index.html', 'utf8');
    assert(html.includes(`${BASE}assets/`), 'built index.html does not reference the sub-path');
    await page.waitForSelector('[data-testid=overview]');
  });

  await step('overview lists the seeded example workflows and templates', async () => {
    const rows = await page.locator('[data-testid=open-workflow]').count();
    assert(rows >= 2, `expected seeded workflows, got ${rows}`);
    assert((await page.locator('[data-testid^=template-]').count()) >= 5, 'fewer than five templates');
    await page.screenshot({ path: join(shotsDir, 'overview.png') });
  });

  await step('creates a workflow, drags a step from the library and connects it', async () => {
    await page.click('[data-testid=new-workflow]');
    await page.waitForSelector('[data-testid=node-start]');
    const canvas = page.locator('[data-testid=canvas]');
    const box = await canvas.boundingBox();
    await page.locator('[data-testid=library-textFormatter]').dragTo(canvas, { targetPosition: { x: box.width * 0.88, y: box.height * 0.3 } });
    await page.waitForSelector('[data-testid=node-text_formatter]');
    await page.click('[data-testid=node-text_formatter]');
    await page.getByLabel('Template', { exact: true }).fill('Hello {{trigger.message | upper}}');
    await dragHandle('start', 'out', 'text_formatter');
    await page.waitForSelector('.react-flow__edge');
    assert((await page.locator('.react-flow__edge').count()) === 1, 'edge not created');
  });

  await step('runs the workflow and shows node output in the run log', async () => {
    await page.getByRole('combobox', { name: 'Run speed' }).selectOption('fast');
    await page.click('[data-testid=run-workflow]');
    await waitStatus('text_formatter', 'success');
    assert((await nodeStatus('start')) === 'success', 'trigger not successful');
    await page.locator('[data-testid=step-list] button', { hasText: 'Text Formatter' }).click();
    const detail = await page.locator('[data-testid=step-detail]').innerText();
    assert(detail.includes('Hello HELLO FROM FLOW STUDIO'), `output missing in detail: ${detail.slice(0, 300)}`);
  });

  await step('undo and redo a connection', async () => {
    await page.locator('.react-flow__pane').click({ position: { x: 20, y: 20 } });
    await page.keyboard.press(`${mod}+z`);
    // The last undoable change before the run was the connection.
    await page.waitForFunction(() => document.querySelectorAll('.react-flow__edge').length === 0);
    await page.keyboard.press(`${mod}+Shift+z`);
    await page.waitForFunction(() => document.querySelectorAll('.react-flow__edge').length === 1);
  });

  await step('selects and deletes a connection with the keyboard', async () => {
    await page.locator('.react-flow__edge').first().click({ force: true });
    await page.keyboard.press('Delete');
    await page.waitForFunction(() => document.querySelectorAll('.react-flow__edge').length === 0);
    await page.keyboard.press(`${mod}+z`);
    await page.waitForFunction(() => document.querySelectorAll('.react-flow__edge').length === 1);
  });

  await step('duplicates a step with Ctrl/Cmd+D', async () => {
    await page.click('[data-testid=node-text_formatter]');
    await page.keyboard.press(`${mod}+d`);
    await page.waitForSelector('[data-testid=node-text_formatter_2]');
  });

  await step('blocks a run with problems and lists them', async () => {
    await page.click('[data-testid=node-text_formatter_2]');
    // Unconnected step with an empty required field.
    await page.getByLabel('Template', { exact: true }).fill('');
    await page.click('[data-testid=run-workflow]');
    await page.waitForSelector('[data-testid=problems-list]');
    const text = await page.locator('[data-testid=problems-list]').innerText();
    assert(text.includes('Template is required'), `problems: ${text}`);
    await page.keyboard.press('Delete');
  });

  await step('autosaves and persists across reloads (deep link)', async () => {
    await page.waitForFunction(() => document.querySelector('[data-testid=save-status]')?.textContent?.startsWith('Saved'));
    await page.reload();
    await page.waitForSelector('[data-testid=node-text_formatter]');
    assert((await page.locator('[data-testid=node-text_formatter_2]').count()) === 0, 'deleted node came back');
    await page.getByRole('button', { name: /History/ }).click();
    assert((await page.locator('[data-testid=history-table] tbody tr').count()) >= 1, 'run history not persisted');
  });

  await step('customer service routing template follows the Delivery branch', async () => {
    await page.goto(`${URL}#/`);
    await page.click('[data-testid=template-customer-service-routing]');
    await page.waitForSelector('[data-testid=node-route_by_intent]');
    await page.getByRole('combobox', { name: 'Run speed' }).selectOption('fast');
    await page.click('[data-testid=run-workflow]');
    await waitStatus('ticket_delivery', 'success');
    for (const k of ['ticket_economy', 'ticket_returns', 'ticket_general']) assert((await nodeStatus(k)) === 'skipped', `${k} should be skipped`);
    await page.screenshot({ path: join(shotsDir, 'routing.png') });
  });

  await step('order approval: approve via the run panel', async () => {
    await page.goto(`${URL}#/`);
    await page.click('[data-testid=template-order-approval]');
    await page.waitForSelector('[data-testid=node-finance_approval]');
    await page.getByRole('combobox', { name: 'Run speed' }).selectOption('fast');
    await page.click('[data-testid=run-workflow]');
    await waitStatus('finance_approval', 'awaitingApproval');
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await waitStatus('confirm_customer', 'success');
    assert((await nodeStatus('notify_rejected')) === 'skipped', 'rejected branch ran');
  });

  await step('pause, resume and stop a run', async () => {
    await page.getByRole('combobox', { name: 'Run speed' }).selectOption('slow');
    await page.click('[data-testid=run-workflow]');
    await page.click('[data-testid=pause-run]');
    await page.waitForSelector('[data-testid=resume-run]');
    await page.waitForTimeout(400);
    await page.click('[data-testid=resume-run]');
    await page.click('[data-testid=stop-run]');
    await page.waitForSelector('[data-testid=run-workflow]');
    const status = await page.locator('[data-testid=log-panel]').innerText();
    assert(status.includes('Stopped'), 'run did not stop');
  });

  await step('exports JSON and imports it back as a new workflow', async () => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export' }).click()]);
    const file = join(shotsDir, download.suggestedFilename());
    await download.saveAs(file);
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    assert(parsed.format === 'flow-studio.workflow' && parsed.workflow.nodes.length === 6, 'unexpected export');
    await page.goto(`${URL}#/`);
    const before = await page.locator('[data-testid=open-workflow]').count();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Import' }).click()]);
    await chooser.setFiles(file);
    await page.waitForFunction((n) => document.querySelectorAll('[data-testid=open-workflow]').length === n + 1, before);
  });

  await step('rejects an invalid import file with an explanation', async () => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Import' }).click()]);
    await chooser.setFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{"name":"x","nodes":[{"id":"a","type":"nope"}],"edges":[]}') });
    await page.getByText('Couldn’t import broken.json').waitFor();
  });

  await step('no console errors', async () => {
    assert(consoleErrors.length === 0, consoleErrors.join('\n'));
  });
} finally {
  await browser.close();
  stopServer();
}

console.log(`\nScreenshots: ${shotsDir}`);
if (failures) {
  console.log(`${failures} browser check(s) failed`);
  process.exit(1);
}
console.log('All browser checks passed');
