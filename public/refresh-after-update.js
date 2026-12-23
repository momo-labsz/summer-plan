/*
 * A part of the service worker (workbox.importScripts in vite.config.ts); it runs on the phone as it
 * stands here.
 *
 * The phone opens the version it has and fetches a new one behind it. Without this, a new version
 * would only be seen at the second opening, and the first list after a release would be the old one.
 * So when a new version has taken over, it opens the screen again, once.
 */
let isUpdate = false;

self.addEventListener('install', () => {
  isUpdate = self.registration.active !== null; // The first version on a phone has nothing to replace.
});

self.addEventListener('activate', (event) => {
  if (!isUpdate) return;
  event.waitUntil(openAgain());
});

async function openAgain() {
  await self.clients.claim();
  for (const page of await self.clients.matchAll({ type: 'window' })) {
    const url = new URL(page.url);
    if (url.searchParams.has('new')) continue; // Once for each opening, so it can never go round and round.
    if (await inUse(page)) continue; // Nothing moves under somebody's hands: the next opening shows it.
    url.searchParams.set('new', '');
    // Not waited for: the page can only load when this worker is done here. A browser that cannot do it
    // shows the new version at the next opening.
    page.navigate(url.href).catch(() => {});
  }
}

/** Asks the page (src/main.tsx). Version 1.2 has no answer yet, so it is always opened again. */
function inUse(page) {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => resolve(true);
    setTimeout(() => resolve(false), 500);
    page.postMessage('in use?', [port2]);
  });
}
