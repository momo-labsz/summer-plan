/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

const base = '/summer-plan/';
// Shown in Settings, so anyone can see which version a phone runs. APP_BUILD overrides it (tests).
const build = process.env.APP_BUILD ?? `${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`;

/** Where the built files are, set below. */
let outDir: string;
const integrity = (file: string) => `sha256-${createHash('sha256').update(readFileSync(resolve(outDir, file))).digest('base64')}`;

export default defineConfig({
  base,
  define: { __APP_BUILD__: JSON.stringify(build) },
  plugins: [
    preact(),
    { name: 'out-dir', configResolved: (c) => void (outDir = resolve(c.root, c.build.outDir)) },
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      manifest: {
        name: 'Summer plan',
        short_name: 'Summer plan',
        description: 'Weekly meal plan, shopping list and weight progress.',
        lang: 'en',
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#1d5c36',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
        globIgnores: ['refresh-after-update.js'],
        navigateFallback: `${base}index.html`,
        cleanupOutdatedCaches: true,
        // A new version takes over at once, not only after every window is closed, and then shows
        // itself (public/refresh-after-update.js). Safe here: the app is one JS bundle, so an old
        // screen that stays open needs no old file any more.
        skipWaiting: true,
        clientsClaim: true,
        importScripts: ['refresh-after-update.js'],
        // Otherwise sw.js loads its parts in a promise: when the connection drops there, a service worker
        // without any stored file takes over, and the app no longer opens without a connection.
        inlineWorkboxRuntime: true,
        // The phone takes only files of this very version. Right after a release GitHub can give the new
        // sw.js with an old copy of index.html: kept like that, the app would never open again. Now the
        // old version stays, and the next opening tries again.
        manifestTransforms: [(files) => ({ manifest: files.map((f) => ({ ...f, integrity: integrity(f.url) })) })],
      },
    }),
  ],
  build: { target: 'es2020' },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
