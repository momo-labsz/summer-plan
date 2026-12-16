import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.use({ viewport: { width: 360, height: 780 } });

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test('page title is "Summer plan"', async ({ page }) => {
  await expect(page).toHaveTitle('Summer plan');
});

test('body text is at least 20 px', async ({ page }) => {
  const size = await page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize));
  expect(size).toBeGreaterThanOrEqual(20);
});

test('viewport meta never blocks zoom', async ({ page }) => {
  const content = await page.locator('meta[name="viewport"]').getAttribute('content');
  expect(content).not.toBeNull();
  expect(content!.replace(/\s/g, '')).not.toContain('user-scalable=no');
  expect(content).not.toContain('maximum-scale');
});

test('four tab buttons, each at least 48 x 48 px', async ({ page }) => {
  const nav = page.getByRole('navigation', { name: 'Main' });
  for (const name of ['This week', 'Shopping list', 'Progress', 'Settings']) {
    const tab = nav.getByRole('button', { name });
    await expect(tab).toBeVisible();
    const box = await tab.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(48);
    expect(box!.height).toBeGreaterThanOrEqual(48);
  }
});

test('axe finds no WCAG 2 A, AA or AAA violations', async ({ page }) => {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag2aaa']).analyze();
  expect(results.violations).toEqual([]);
});
