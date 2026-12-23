import { test, expect, type Page } from '@playwright/test';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

/**
 * A real release: the phone has version A, version B is published, and the app is opened. The phone
 * shows what it has and fetches the new version behind it. The new version then opens the screen
 * again by itself (public/refresh-after-update.js), so nobody shops from an old list until the
 * second opening.
 */
test.use({ viewport: { width: 360, height: 780 } });
test.describe.configure({ mode: 'serial' });
test.setTimeout(120_000);

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

const versions = { A: '', B: '' };
/** What the server has online; with `flapping` it is the other version at each question for a new one. */
let online: keyof typeof versions;
let flapping: boolean;
let server: http.Server;
let base: string;

test.beforeAll(async ({}, testInfo) => {
  for (const label of ['A', 'B'] as const) {
    versions[label] = path.join(testInfo.project.outputDir, `sw-update-${testInfo.workerIndex}-${label}`);
    execSync(`npx vite build --outDir "${versions[label]}" --emptyOutDir`, { env: { ...process.env, APP_BUILD: `update-test-${label}` }, stdio: 'ignore' });
  }
  // A tiny static server under /summer-plan/, whose files can be switched from A to B.
  server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    let rel = decodeURIComponent(url.pathname).replace(/^\/summer-plan\//, '');
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    if (rel === 'sw.js' && flapping) online = online === 'A' ? 'B' : 'A';
    const root = versions[online];
    const file = path.join(root, rel);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/summer-plan/`;
});
test.afterAll(() => {
  server.close();
  for (const dir of Object.values(versions)) fs.rmSync(dir, { recursive: true, force: true });
});

/** A phone with version A on it, opened from its own store. Returns the list of page loads from then on. */
async function phoneWithA(page: Page): Promise<string[]> {
  online = 'A';
  flapping = false;
  const loads: string[] = [];
  page.on('load', () => loads.push(page.url()));
  await page.goto(base);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  // The very first opening has nothing to open again.
  await page.waitForTimeout(1000);
  expect(loads).toHaveLength(1);
  await page.goto(base);
  expect(await buildShown(page)).toBe('App build update-test-A');
  expect(loads).toHaveLength(2);
  loads.length = 0;
  return loads;
}

async function buildShown(page: Page) {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings' }).click();
  return page.getByText(/^App build /).textContent();
}

test('the first opening after a release shows the new version by itself, and opens again only once', async ({ page }) => {
  const loads = await phoneWithA(page);
  online = 'B';
  await page.goto(base);
  await expect.poll(() => loads.length).toBe(2);
  expect(await buildShown(page)).toBe('App build update-test-B');
  await page.waitForTimeout(1500);
  expect(loads).toHaveLength(2);
  // From now on it is an ordinary opening.
  loads.length = 0;
  await page.goto(base);
  expect(await buildShown(page)).toBe('App build update-test-B');
  await page.waitForTimeout(1500);
  expect(loads).toHaveLength(1);
});

test('while the server gives now the old and now the new version, the app does not keep opening again', async ({ page }) => {
  const loads = await phoneWithA(page);
  flapping = true;
  await page.goto(base);
  await expect.poll(() => loads.length).toBe(2);
  await page.waitForTimeout(3000);
  expect(loads).toHaveLength(2);
  expect(await buildShown(page)).toMatch(/^App build update-test-[AB]$/);
});

test('without a connection the app opens from the phone, before and after a release', async ({ page, context }) => {
  const loads = await phoneWithA(page);
  await context.setOffline(true);
  await page.goto(base);
  expect(await buildShown(page)).toBe('App build update-test-A');
  await context.setOffline(false);
  online = 'B';
  loads.length = 0;
  await page.goto(base);
  await expect.poll(() => loads.length).toBe(2);
  await context.setOffline(true);
  await page.goto(base);
  expect(await buildShown(page)).toBe('App build update-test-B');
});
