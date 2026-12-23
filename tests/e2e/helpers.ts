import fs from 'node:fs';
import { expect, type Locator, type Page } from '@playwright/test';
import type planType from '../../src/data/rotation-weeks.json';

/** The plan's data, read as a file (Playwright's loader does not import JSON without an attribute). */
export const plan: typeof planType = JSON.parse(fs.readFileSync(new URL('../../src/data/rotation-weeks.json', import.meta.url), 'utf8'));

export const tab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name });

/** Puts one value in the app's database (the app must have opened it once); null takes it out. */
export async function idbPut(page: Page, store: string, value: unknown, key?: string) {
  await idbPutAll(page, store, [[value, key]]);
}

export async function idbPutAll(page: Page, store: string, rows: [value: unknown, key?: string][]) {
  await page.evaluate(
    async ({ store, rows }) => {
      const db: IDBDatabase = await new Promise((res, rej) => {
        const r = indexedDB.open('summer-plan', 2);
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
      const tx = db.transaction(store, 'readwrite');
      for (const [value, key] of rows) {
        if (value === null) tx.objectStore(store).delete(key!);
        else if (key === undefined) tx.objectStore(store).put(value);
        else tx.objectStore(store).put(value, key);
      }
      await new Promise((r) => (tx.oncomplete = r));
      db.close();
    },
    { store, rows },
  );
}

/** Food from the first day of the plan: every week is a normal week. */
export const FROM_THE_START = '2026-12-21';
/** Every food of the plan's lists, with more grams than any line needs: a list whose lines are all ticked. */
export const ALL_TICKED = Object.fromEntries([...JSON.stringify(plan.shopping).matchAll(/"ingredientId":"([^"]+)"/g)].map((m) => [m[1]!, 100_000]));

/**
 * Opens the app on a fixed Stockholm time, for food from a Monday, for 'later', or for a phone that
 * never answered (null).
 */
export async function openAt(page: Page, when: string, foodStart: string | null = FROM_THE_START) {
  await page.clock.setFixedTime(new Date(when));
  await page.goto('./');
  await expect(page.locator('main[data-today]')).toBeVisible();
  await idbPut(page, 'settings', foodStart, 'foodStart');
  await page.reload();
  await expect(page.locator('main[data-today]')).toBeVisible();
}

/** The same phone, later: the clock moves and the app is opened again. */
export async function laterAt(page: Page, when: string) {
  await page.clock.setFixedTime(new Date(when));
  await page.reload();
  await expect(page.locator('main[data-today]')).toBeVisible();
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/**
 * A pattern for a text as a person reads it: any space may be a no-break space, and # stands for any
 * number. `is` is the whole text, `has` a part of it.
 */
const pattern = (text: string) => escape(text).replace(/#/g, '\\d+').replace(/ /g, '\\s');
export const is = (text: string) => new RegExp(`^${pattern(text)}$`);
export const has = (text: string) => new RegExp(pattern(text));

const clean = (t: string) => t.replace(/\u00AD/g, '').replace(/\u00A0/g, ' ').trim();
/** Texts as shown, without the soft hyphens and no-break spaces the app adds for a big font. */
export async function shown(l: Locator) {
  await expect(l.first()).toBeAttached();
  return (await l.allTextContents()).map(clean);
}
/** The data-testids of the matching elements, in the order they stand on the page. */
export const ids = (l: Locator) => l.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));

export const today = (page: Page) => page.getByTestId('day').first();
export const question = (page: Page) => page.getByTestId('food-question');
export const answers = (page: Page) => shown(question(page).getByRole('button'));
export const SHOPS = ':is([data-testid^="shop-first-"], [data-testid^="shop-A-"], [data-testid^="shop-B-"], [data-testid^="shop-last-"])';
