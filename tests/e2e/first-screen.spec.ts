import { test, expect, type Page } from '@playwright/test';
import { FROM_THE_START, idbPut, openAt, plan, question, tab } from './helpers';

/**
 * With a big font, the main content must not be pushed off the first screen: after switching to a tab,
 * its first item is on screen without scrolling. This week: today's first item, a note about the shop or
 * about thawing when there is one (the first thing to do that day), else the first meal; before the food,
 * what comes first then. Shopping list: the note of the first shop when it has one (the first thing to
 * know), else its first product. Checked on the days that add the most above it.
 */
const WEEK = '[data-testid=day] >> nth=0 >> :is([data-testid=shop-day], [data-testid=thaw], [data-testid=meal-breakfast]) >> nth=0';
const LIST = ':is([data-testid=shop-note], label.tick-row) >> visible=true';
const FIRST: Record<string, string> = { 'This week': WEEK, 'Shopping list': LIST, Progress: '#kg', Settings: '[data-testid=targets]' };

type Day = { name: string; when: string; start?: string; /** a shop whose lines are all ticked */ ticked?: string; tabs: Record<string, string> | string[]; h1?: string };
const DAYS: readonly Day[] = [
  { name: 'Wed 30 Dec, cook day', when: '2026-12-30T08:00:00+01:00', tabs: ['This week', 'Shopping list', 'Progress', 'Settings'] },
  { name: 'Tue 29 Dec, gym and thaw', when: '2026-12-29T08:00:00+01:00', tabs: ['This week'] },
  { name: 'Sat 2 Jan, week switch and two thaw items', when: '2027-01-02T08:00:00+01:00', tabs: ['This week', 'Shopping list'] },
  { name: 'Sun 3 Jan, check 1', when: '2027-01-03T08:00:00+01:00', tabs: ['This week', 'Shopping list', 'Progress'] },
  { name: 'first food Monday', when: '2026-12-28T07:00:00+01:00', start: '2026-12-28', tabs: { 'This week': '.day.is-today .day-body .btn' } },
  { name: 'first food Wednesday', when: '2026-12-30T17:00:00+01:00', start: '2026-12-28', tabs: { 'Shopping list': '[data-testid=shop-B-2] label.tick-row' } },
  { name: 'last Wednesday', when: '2027-06-23T17:00:00+02:00', tabs: { 'Shopping list': '[data-testid=shop-last-2] label.tick-row' } },
  { name: 'before the start weekend', when: '2026-12-30T08:00:00+01:00', start: '2027-01-04', tabs: { 'This week': '[data-testid=food-lead]', 'Shopping list': '[data-testid=shop-first-1] h2' } },
  { name: 'no weekend chosen', when: '2026-12-30T08:00:00+01:00', start: 'later', tabs: { 'This week': 'main .btn-primary', 'Shopping list': '.question .btn' } },
  { name: 'start Saturday', when: '2027-01-02T08:00:00+01:00', start: '2027-01-04', tabs: { 'This week': '[data-testid=trip-1] .btn', 'Shopping list': '[data-testid=shop-first-1] label.tick-row' } },
  { name: 'start Sunday', when: '2026-12-27T08:00:00+01:00', start: '2026-12-28', tabs: { 'This week': '[data-testid=trip-2] .btn', 'Shopping list': '[data-testid=trip-1-open] .btn' } },
  { name: 'start Sunday, trip 1 done', when: '2026-12-27T08:00:00+01:00', start: '2026-12-28', ticked: 'first-1', tabs: { 'Shopping list': '[data-testid=shop-first-2] [data-testid=shop-note]' } },
  { name: 'Sat 19 Jun, the last shop 1 (next week)', when: '2027-06-19T08:00:00+02:00', tabs: ['Shopping list'] },
  { name: 'Fri 25 Jun, midsommarafton', when: '2027-06-25T08:00:00+02:00', tabs: ['This week', 'Shopping list'] },
  { name: 'Sat 26 Jun, after midsommar', when: '2027-06-26T08:00:00+02:00', tabs: { 'This week': '[data-testid=after] p' }, h1: 'After midsommar' },
];

/** Every food of the plan's lists, with more grams than any line needs. */
const ALL_TICKED = Object.fromEntries([...JSON.stringify(plan.shopping).matchAll(/"ingredientId":"([^"]+)"/g)].map((m) => [m[1]!, 100_000]));

const bigFont = (page: Page, size: string) => page.addInitScript((s) => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = s)), size);

async function switchTo(page: Page, name: string, h1 = name) {
  // Come from another tab, the way a person switches.
  await tab(page, name === 'Progress' ? 'Settings' : 'Progress').click();
  await tab(page, name).click();
  await expect(page.getByRole('heading', { level: 1, name: h1 })).toBeVisible();
  // What the person sees once the app has brought the title to the top (or as high as a short page
  // can scroll it).
  await expect
    .poll(() =>
      page.evaluate(() => {
        const top = document.querySelector('h1')!.getBoundingClientRect().top;
        const atEnd = Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight;
        return top <= 1 || atEnd;
      }),
    )
    .toBe(true);
}

for (const width of [320, 360, 412]) {
  for (const size of ['150%', '200%']) {
    test.describe(`${width} px, font ${size}`, () => {
      test.use({ viewport: { width, height: 780 } });

      for (const day of DAYS) {
        const tabs = Array.isArray(day.tabs) ? day.tabs.map((t) => [t, FIRST[t]!] as const) : Object.entries(day.tabs);
        for (const [name, selector] of tabs) {
          test(`${day.name}, ${name}: the first item is on the first screen after a tab switch`, async ({ page }) => {
            await bigFont(page, size);
            await openAt(page, day.when, day.start ?? FROM_THE_START);
            if (day.ticked) await idbPut(page, 'shopTicks', { key: `${day.start}|${day.ticked}`, grams: ALL_TICKED });
            await switchTo(page, name, day.h1);
            const first = page.locator(selector).first();
            await expect(first).toBeVisible();
            const box = await first.boundingBox();
            const vh = page.viewportSize()!.height;
            // Its whole first line must be on screen: top inside, and at least 48 px of it visible.
            expect(box!.y, 'first item starts below the screen').toBeLessThan(vh - 48);
            expect(box!.y, 'first item is above the screen').toBeGreaterThanOrEqual(0);
          });
        }
      }

      test('the nav keeps two columns while the longest word fits', async ({ page }) => {
        await bigFont(page, size);
        await openAt(page, DAYS[0]!.when);
        const cols = await page.evaluate(() => getComputedStyle(document.querySelector('.tabs')!).gridTemplateColumns.split(' ').length);
        expect(cols).toBe(size === '150%' && width >= 360 ? 2 : 1);
      });
    });
  }
}

// The question is what the app opens with, so nothing has scrolled yet: a small phone, 640 px high.
for (const { width, size, answers } of [
  { width: 360, size: '100%', answers: 2 },
  { width: 360, size: '150%', answers: 1 },
  { width: 360, size: '200%', answers: 1 },
  { width: 412, size: '200%', answers: 1 },
]) {
  test.describe(`the question at ${width} px, font ${size}`, () => {
    test.use({ viewport: { width, height: 640 } });
    test(`opens with the question and ${answers === 2 ? 'both answers' : 'the first answer'} on the first screen`, async ({ page }) => {
      await bigFont(page, size);
      await openAt(page, '2026-12-26T09:00:00+01:00', null);
      for (const l of [question(page).getByRole('heading', { level: 2 }), ...Array.from({ length: answers }, (_, i) => question(page).getByRole('button').nth(i))]) {
        const box = (await l.boundingBox())!;
        expect(box.y, 'starts above the screen').toBeGreaterThanOrEqual(0);
        expect(box.y + box.height, 'ends below the screen').toBeLessThanOrEqual(640);
      }
    });
  });
}
