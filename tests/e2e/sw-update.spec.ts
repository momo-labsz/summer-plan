import { test, expect, type BrowserContext, type Locator, type Page } from '@playwright/test';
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
test.describe.configure({ mode: 'default' });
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
/** This file is not given the next time it is asked for: a gap in the connection. */
let gapAt: string | null;
/** The server says only then whether there is a new version. */
let slow: Promise<void>;
/** This file is still given as version A had it, as a copy on the way that is some minutes old. */
let oldCopyOf: string | null;
let oldCopiesGiven: number;
let server: http.Server;
let base: string;

test.beforeAll(async ({}, testInfo) => {
  for (const label of ['A', 'B'] as const) {
    versions[label] = path.join(testInfo.project.outputDir, `sw-update-${testInfo.workerIndex}-${label}`);
    // Two builds of one project at a time are refused. These have their own folders, so they may.
    execSync(`npx vite build --bypass-lock --outDir "${versions[label]}" --emptyOutDir`, { env: { ...process.env, APP_BUILD: `update-test-${label}` }, stdio: 'ignore' });
  }
  // A tiny static server under /summer-plan/, whose files can be switched from A to B.
  server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    let rel = decodeURIComponent(url.pathname).replace(/^\/summer-plan\//, '');
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    if (rel === 'sw.js') await slow;
    if (rel === 'sw.js' && flapping) online = online === 'A' ? 'B' : 'A';
    if (rel === gapAt) {
      gapAt = null;
      res.writeHead(503).end();
      return;
    }
    if (rel === oldCopyOf) oldCopiesGiven++;
    const root = versions[rel === oldCopyOf ? 'A' : online];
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
  gapAt = null;
  slow = Promise.resolve();
  oldCopyOf = null;
  oldCopiesGiven = 0;
  const loads: string[] = [];
  page.on('load', () => loads.push(page.url()));
  await page.goto(base);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), { timeout: 20_000 }).toBe(true);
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

/** The new version is there about three seconds after an opening, later on a busy machine. */
const expectLoads = (count: () => number, n: number) => expect.poll(count, { timeout: 20_000 }).toBe(n);

/** The app is closed and opened again. Returns the version it shows after that many page loads. */
async function nextOpening(context: BrowserContext, loads: number) {
  for (const p of context.pages()) await p.close();
  const page = await context.newPage();
  let seen = 0;
  page.on('load', () => seen++);
  await page.goto(base).catch(() => undefined);
  await expectLoads(() => seen, loads);
  await expect(page.getByRole('navigation', { name: 'Main' }), 'the app opens').toBeVisible();
  return buildShown(page);
}

test('the first opening after a release shows the new version by itself, and opens again only once', async ({ page }) => {
  const loads = await phoneWithA(page);
  online = 'B';
  await page.goto(base);
  await expectLoads(() => loads.length, 2);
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
  await expectLoads(() => loads.length, 2);
  await page.waitForTimeout(3000);
  expect(loads).toHaveLength(2);
  expect(await buildShown(page)).toMatch(/^App build update-test-[AB]$/);
});

const PRESS = {
  'a tap': (button: Locator) => button.click(),
  'a click without a touch, as from a screen reader': (button: Locator) => button.evaluate((e) => (e as HTMLElement).click()),
};
for (const [how, press] of Object.entries(PRESS)) test(`a screen in use is not opened again (${how}): what is typed stays, and the next opening is the new version`, async ({ page, context }) => {
  const loads = await phoneWithA(page);
  let answer = () => {};
  slow = new Promise((r) => (answer = r));
  online = 'B';
  await page.goto(base);
  await press(page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Progress' }));
  await page.getByLabel('Weight in kg').fill('79,4');
  const newWorker = page.evaluate(async () => {
    const old = navigator.serviceWorker.controller;
    while (navigator.serviceWorker.controller === old || navigator.serviceWorker.controller?.state !== 'activated') await new Promise((r) => setTimeout(r, 50));
  });
  answer();
  await newWorker;
  await page.waitForTimeout(1000);
  await expect(page.getByLabel('Weight in kg')).toHaveValue('79,4');
  expect(loads).toHaveLength(1);
  await page.close();
  const next = await context.newPage();
  await next.goto(base);
  expect(await buildShown(next)).toBe('App build update-test-B');
});

test('the first tap comes while the new version waits for the answer: the screen is in use all the same', async ({ page }) => {
  const loads = await phoneWithA(page);
  let answer = () => {};
  slow = new Promise((r) => (answer = r));
  online = 'B';
  await page.goto(base);
  const tapped = page.evaluate(
    () =>
      new Promise<void>((done) => {
        const tap = () => {
          [...document.querySelectorAll<HTMLElement>('nav button')].find((b) => b.textContent === 'Shopping list')!.click();
          done();
        };
        navigator.serviceWorker.addEventListener('message', () => setTimeout(tap, 50));
      }),
  );
  answer();
  await tapped;
  await page.waitForTimeout(1500);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Shopping list');
  expect(loads).toHaveLength(1);
});

/** The app was left open; the phone comes back to it at that time. */
async function comeBack(page: Page, when: string) {
  await page.clock.setFixedTime(new Date(when));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

test('an app that was left open: on the same day nothing moves, and another day is like a new opening', async ({ page, context }) => {
  await page.clock.setFixedTime(new Date('2027-01-16T18:00:00+01:00'));
  const loads = await phoneWithA(page); // on Settings
  await comeBack(page, '2027-01-16T21:00:00+01:00');
  await page.waitForTimeout(1500);
  expect(loads).toHaveLength(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');
  // A new version comes in the night. The next morning shows this day, and then the new version by itself.
  online = 'B';
  await comeBack(page, '2027-01-17T08:00:00+01:00');
  await expectLoads(() => loads.length, 2);
  await expect(page.locator('main')).toHaveAttribute('data-today', '2027-01-17');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This week');
  expect(await buildShown(page)).toBe('App build update-test-B');
  // And without a connection it comes from the phone.
  await context.setOffline(true);
  await comeBack(page, '2027-01-18T08:00:00+01:00');
  await expect(page.locator('main')).toHaveAttribute('data-today', '2027-01-18');
  expect(await buildShown(page)).toBe('App build update-test-B');
});

// Each file of the new version that the phone fetches is needed: a version with one missing must not be used.
for (const file of ['refresh-after-update.js', 'index.html']) {
  test(`a gap in the connection at ${file}: the version on the phone stays whole, and the next opening brings the new one`, async ({ page, context }) => {
    await phoneWithA(page);
    online = 'B';
    gapAt = file;
    await page.goto(base);
    await expect.poll(() => gapAt, { timeout: 20_000 }).toBeNull();
    await page.waitForTimeout(1500);
    await context.setOffline(true);
    expect(await nextOpening(context, 1)).toBe('App build update-test-A');
    await context.setOffline(false);
    expect(await nextOpening(context, 2)).toBe('App build update-test-B');
    await context.setOffline(true);
    expect(await nextOpening(context, 1)).toBe('App build update-test-B');
  });
}

// GitHub lets copies of its files stand for ten minutes, so right after a release a phone can get the new
// sw.js with the old index.html. That page asks for a bundle that is gone: kept, it would be white for good.
test('the new sw.js comes with an old copy of index.html: the version on the phone stays whole until all of the new one is there', async ({ page, context }) => {
  await phoneWithA(page);
  online = 'B';
  oldCopyOf = 'index.html';
  await page.goto(base);
  await expect.poll(() => oldCopiesGiven, { timeout: 20_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1500);
  expect(await nextOpening(context, 1)).toBe('App build update-test-A');
  await context.setOffline(true);
  expect(await nextOpening(context, 1)).toBe('App build update-test-A');
  await context.setOffline(false);
  oldCopyOf = null;
  expect(await nextOpening(context, 2)).toBe('App build update-test-B');
  await context.setOffline(true);
  expect(await nextOpening(context, 1)).toBe('App build update-test-B');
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
  await expectLoads(() => loads.length, 2);
  await context.setOffline(true);
  await page.goto(base);
  expect(await buildShown(page)).toBe('App build update-test-B');
});
