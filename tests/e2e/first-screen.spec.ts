import { test, expect, type Page } from '@playwright/test';

/**
 * With a big font, the main content must not be pushed off the first screen (review 2, I1): after
 * switching to a tab, its first item is on screen without scrolling. This week: today's first item,
 * the thaw note when there is one (the first thing to do that day), else the first meal. Shopping
 * list: the first list line the person can see. Checked on the days that add the most above it:
 * a thaw day, a weekend with the week switch, a check Sunday, and the two days before the start.
 */
type Day = { name: string; when: string; tabs: readonly string[]; h1?: string; first?: string };
const DAYS: readonly Day[] = [
  { name: 'Wed 23 Dec, cook day', when: '2026-12-23T08:00:00+01:00', tabs: ['This week', 'Shopping list', 'Progress', 'Settings'] },
  { name: 'Thu 24 Dec, gym and thaw', when: '2026-12-24T08:00:00+01:00', tabs: ['This week', 'Shopping list'] },
  { name: 'Sat 2 Jan, week switch and two thaw items', when: '2027-01-02T08:00:00+01:00', tabs: ['This week', 'Shopping list'] },
  { name: 'Sun 3 Jan, check 1', when: '2027-01-03T08:00:00+01:00', tabs: ['This week', 'Shopping list', 'Progress'] },
  { name: 'Sat 19 Dec, first shop part 1', when: '2026-12-19T08:00:00+01:00', tabs: ['Shopping list'] },
  { name: 'Sun 20 Dec, first shop part 2', when: '2026-12-20T08:00:00+01:00', tabs: ['Shopping list'] },
  { name: 'Sat 19 Jun, the last shop 1 (next week)', when: '2027-06-19T08:00:00+02:00', tabs: ['Shopping list'] },
  { name: 'Fri 25 Jun, midsommarafton', when: '2027-06-25T08:00:00+02:00', tabs: ['This week', 'Shopping list'] },
  { name: 'Sat 26 Jun, after midsommar', when: '2027-06-26T08:00:00+02:00', tabs: ['This week'], h1: 'After midsommar', first: '[data-testid=after] p' },
];

const FIRST: Record<string, string> = {
  'This week': '[data-testid=day] >> nth=0 >> :is([data-testid=thaw], [data-testid=meal-breakfast]) >> nth=0',
  // The first list line the person can see (a shop that is behind waits closed at the end).
  'Shopping list': 'label.tick-row >> visible=true',
  Progress: '#kg',
  Settings: '[data-testid=targets]',
};

async function switchTo(page: Page, name: string, h1 = name) {
  // Come from another tab, the way a person switches.
  const other = name === 'Progress' ? 'Settings' : 'Progress';
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: other }).click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name }).click();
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
        for (const name of day.tabs) {
          test(`${day.name}, ${name}: the first item is on the first screen after a tab switch`, async ({ page }) => {
            await page.clock.setFixedTime(new Date(day.when));
            await page.addInitScript((s) => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = s)), size);
            await page.goto('./');
            await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
            await switchTo(page, name, day.h1);
            const first = page.locator(day.first ?? FIRST[name]!).first();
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
        await page.clock.setFixedTime(new Date(DAYS[0]!.when));
        await page.addInitScript((s) => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = s)), size);
        await page.goto('./');
        const cols = await page.evaluate(() => getComputedStyle(document.querySelector('.tabs')!).gridTemplateColumns.split(' ').length);
        expect(cols).toBe(size === '150%' && width >= 360 ? 2 : 1);
      });
    });
  }
}
