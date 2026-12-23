import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ShopLineView } from '../domain/shopping';
import * as db from '../storage/db';

/** What is ticked in one shop: per line the grams it showed at that moment. */
export type Ticks = Record<string, number>;

export type ToggleLine = (shopKey: string, line: ShopLineView, on: boolean, row: Element) => Promise<void>;

const screen = () => document.querySelector('main');

/**
 * The ticks of the shops on the screen, null until they are read. A ticked line folds and the page
 * gets shorter, but the tapped row stays where it is: a second tap must hit the same line.
 */
export function useShopTicks(monday: string, shopKeys: string[]): [Record<string, Ticks> | null, ToggleLine] {
  const [ticks, setTicks] = useState<Record<string, Ticks> | null>(null);
  const tapped = useRef<{ row: Element; top: number } | null>(null);

  useEffect(() => {
    void Promise.all(shopKeys.map(async (key) => [key, await db.getShopTicks(monday, key)])).then((all) => setTicks(Object.fromEntries(all)));
  }, []);
  // The next tab has its own height, from its first moment on.
  useLayoutEffect(() => () => void screen()?.style.removeProperty('min-height'), []);

  useLayoutEffect(() => {
    if (!tapped.current) return;
    const { row, top } = tapped.current;
    tapped.current = null;
    window.scrollBy(0, row.getBoundingClientRect().top - top);
  }, [ticks]);

  const toggle: ToggleLine = async (shopKey, line, on, row) => {
    // The tick is saved first, then shown, so what the screen shows is what is stored.
    await db.setShopTick(monday, shopKey, line.ingredientId, on, line.nowGrams);
    if (!row.isConnected) return;
    tapped.current = { row, top: row.getBoundingClientRect().top };
    // The page may not end above what is on the screen now: it would slide down under the thumb.
    const main = screen()!;
    const height = Math.max(window.innerHeight, document.documentElement.clientHeight);
    main.style.minHeight = `max(100dvh, ${Math.ceil(height - main.getBoundingClientRect().top)}px)`;
    setTicks((all) => {
      const { [line.ingredientId]: _, ...others } = all?.[shopKey] ?? {};
      return { ...all, [shopKey]: on ? { ...others, [line.ingredientId]: line.nowGrams } : others };
    });
  };
  return [ticks, toggle];
}
