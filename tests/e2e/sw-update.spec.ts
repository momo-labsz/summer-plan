import { test, expect } from '@playwright/test';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

/**
 * A real update (review 2, test gap): the phone has version A open; version B is published; after
 * a reload or two the app shows B, without closing every window first. This needs the service worker
 * to take over at once (skipWaiting + clientsClaim in vite.config.ts).
 */
test.use({ viewport: { width: 360, height: 780 } });
test.setTimeout(240_000);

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

function build(outDir: string, label: string) {
  execSync(`npx vite build --outDir "${outDir}" --emptyOutDir`, { env: { ...process.env, APP_BUILD: label }, stdio: 'ignore' });
}

test('an open app moves to a new version after reloading, without closing every window', async ({ page }, testInfo) => {
  const dirA = testInfo.outputPath('version-a');
  const dirB = testInfo.outputPath('version-b');
  build(dirA, 'update-test-A');
  build(dirB, 'update-test-B');

  // A tiny static server under /summer-plan/, whose files can be switched from A to B.
  let root = dirA;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    let rel = decodeURIComponent(url.pathname).replace(/^\/summer-plan\//, '');
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    const file = path.join(root, rel);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/summer-plan/`;

  const buildShown = async () => {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings' }).click();
    return page.getByText(/^App build /).textContent();
  };

  try {
    await page.goto(base);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    expect(await buildShown()).toBe('App build update-test-A');

    // Version B is published. The open app checks for it when it loads.
    root = dirB;
    await expect
      .poll(
        async () => {
          await page.reload();
          return buildShown();
        },
        { timeout: 30_000, intervals: [500, 1000, 2000] },
      )
      .toBe('App build update-test-B');
  } finally {
    server.close();
  }
});
