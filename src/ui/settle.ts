/** Longer than the pause between the two taps of a double tap. */
const SETTLE_MS = 400;

let timer: ReturnType<typeof setTimeout> | undefined;

/**
 * Call it when a tap has brought something new to the screen. For a moment the screen takes no taps, so
 * the second half of a double tap does not also press what has come to the same place.
 */
export function settle(): void {
  const main = document.querySelector('main')!;
  main.style.pointerEvents = 'none';
  clearTimeout(timer);
  timer = setTimeout(() => main.style.removeProperty('pointer-events'), SETTLE_MS);
}
