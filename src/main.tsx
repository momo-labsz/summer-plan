import { render } from 'preact';
import '@fontsource/atkinson-hyperlegible-next/latin-400.css';
import '@fontsource/atkinson-hyperlegible-next/latin-700.css';
import './ui/theme.css';
import { App } from './ui/App';

render(<App />, document.getElementById('app')!);

// A new version opens the screen again (public/refresh-after-update.js), unless somebody is using it:
// a half typed weight, or the place in the shopping list, would be gone. It asks, and waits a moment for
// a "yes", so the first tap counts also when it comes in that moment.
let inUse = false;
let asked: MessagePort | undefined;
const answer = () => {
  if (inUse) asked?.postMessage('yes');
};
// A screen reader sends only the click.
for (const use of ['pointerdown', 'keydown', 'click']) {
  addEventListener(use, () => { inUse = true; answer(); }, { capture: true, passive: true });
}
navigator.serviceWorker?.addEventListener('message', (e) => {
  asked = e.ports[0];
  answer();
});
