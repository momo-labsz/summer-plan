import { test, expect, type Page } from '@playwright/test';

/**
 * With a big font, the main content must not be pushed off the first screen (review 2, I1): after
 * switching to a tab, its first meal card, list line or field is on screen without scrolling.
 */
const NOW = new Date('2026-12-23T08:00:00+01:00'); // a Wednesday, a cook day

const FIRST: Record<string, string> = {
  'This week': '[data-testid=day] [data-testid=meal-breakfast]',
  // The first list line the person can see (a shop bought before the week waits closed at the end).
  'Shopping list': 'label.tick-row >> visible=true',
  Progress: '#kg',
  Settings: '[data-testid=targets]',
};

async function switchTo(page: Page, name: string) {
  // Come from another tab, the way a person switches.
  const other = name === 'Progress' ? 'Settings' : 'Progress';
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: other }).click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  // What the person sees once the app has brought the title to the top.
  await expect.poll(async () => Math.round((await page.getByRole('heading', { level: 1 }).boundingBox())!.y)).toBeLessThanOrEqual(1);
}

for (const width of [360, 412]) {
  for (const size of ['150%', '200%']) {
    test.describe(`${width} px, font ${size}`, () => {
      test.use({ viewport: { width, height: 780 } });

      test.beforeEach(async ({ page }) => {
        await page.clock.setFixedTime(NOW);
        await page.addInitScript((s) => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = s)), size);
        await page.goto('./');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      });

      for (const name of Object.keys(FIRST)) {
        test(`${name}: the first item is on the first screen after a tab switch`, async ({ page }) => {
          await switchTo(page, name);
          const box = await page.locator(FIRST[name]!).first().boundingBox();
          expect(box, 'first item not found').not.toBeNull();
          const vh = page.viewportSize()!.height;
          // Its whole first line must be on screen: top inside, and at least 48 px of it visible.
          expect(box!.y, 'first item starts below the screen').toBeLessThan(vh - 48);
          expect(box!.y, 'first item is above the screen').toBeGreaterThanOrEqual(0);
        });
      }

      test('the nav keeps two columns while the longest word fits', async ({ page }) => {
        const cols = await page.evaluate(() => getComputedStyle(document.querySelector('.tabs')!).gridTemplateColumns.split(' ').length);
        expect(cols).toBe(size === '150%' ? 2 : 1);
      });
    });
  }
}
