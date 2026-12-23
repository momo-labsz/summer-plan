import { render } from 'preact';
import '@fontsource/atkinson-hyperlegible-next/latin-400.css';
import '@fontsource/atkinson-hyperlegible-next/latin-700.css';
import './ui/theme.css';
import { App } from './ui/App';

render(<App />, document.getElementById('app')!);

// A new version opens the screen again (public/refresh-after-update.js), unless somebody is using it:
// a half typed weight, or the place in the shopping list, would be gone.
let inUse = false;
for (const touch of ['pointerdown', 'keydown']) addEventListener(touch, () => (inUse = true), { capture: true, passive: true });
navigator.serviceWorker?.addEventListener('message', (e) => {
  if (inUse) e.ports[0]?.postMessage('yes');
});
