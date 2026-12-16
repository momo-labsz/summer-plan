import fs from 'node:fs';
import { test, expect, type Page } from '@playwright/test';

test.use({ viewport: { width: 360, height: 780 } });

// A fixed "now": Monday 21 December 2026, 08:00 in Stockholm (the plan's first day).
const NOW = new Date('2026-12-21T08:00:00+01:00');

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1, name: 'This week' })).toBeVisible();
});

const tab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name });

test('the first visit shows this week with 7 days, today first', async ({ page }) => {
  const days = page.getByTestId('day');
  await expect(days).toHaveCount(7);
  await expect(days.first().getByRole('heading', { level: 2 })).toHaveText(/Today, Monday 21 December/);
  await expect(days.first().getByText('Cook today')).toBeVisible();
});

test('swapping a meal changes its name', async ({ page }) => {
  const card = page.getByTestId('day').first().getByTestId('meal-breakfast');
  const before = await card.getByTestId('meal-name').textContent();
  await card.getByRole('button', { name: 'Swap meal' }).click();
  await expect(card.getByTestId('meal-name')).not.toHaveText(before!);
});

test('leftovers and past days have no swap button; a cook day says which days its batch covers', async ({ page }) => {
  // Monday is a cook day: the lunch batch covers Monday and Tuesday.
  const monday = page.getByTestId('day').first();
  await expect(monday.getByTestId('meal-lunch')).toContainText('Cook 2 portions: for today and Tuesday.');
  // Tuesday's lunch is a leftover: no swap (it was cooked on Monday).
  await page.getByRole('button', { name: /Tuesday 22 December/ }).click();
  const tuesdayLunch = page.getByTestId('day').nth(1).getByTestId('meal-lunch');
  await expect(tuesdayLunch).toContainText('Leftovers from Monday');
  await expect(tuesdayLunch.getByRole('button', { name: 'Swap meal' })).toHaveCount(0);
  await expect(page.getByTestId('day').nth(1).getByTestId('meal-breakfast').getByRole('button', { name: 'Swap meal' })).toHaveCount(1);
  // On Wednesday, Monday and Tuesday are past: nothing there can be swapped.
  await page.clock.setFixedTime(new Date('2026-12-23T08:00:00+01:00'));
  await page.reload();
  await page.getByRole('button', { name: /Monday 21 December/ }).click();
  const pastMonday = page.getByTestId('day').filter({ has: page.getByRole('button', { name: /Monday 21 December/ }) });
  await expect(pastMonday.getByTestId('meal-breakfast')).toBeVisible();
  await expect(pastMonday.getByRole('button', { name: 'Swap meal' })).toHaveCount(0);
});

test('eggs show the count first', async ({ page }) => {
  await tab(page, 'Shopping list').click();
  await expect(page.getByRole('checkbox', { name: /^Ägg, about \d+ \(/ })).toHaveCount(1);
});

test('a ticked shopping line survives a reload', async ({ page }) => {
  await tab(page, 'Shopping list').click();
  // Ticked lines move to "In the basket", so find the line by its name, not by its place.
  const name = await page.getByRole('checkbox').first().getAttribute('aria-label');
  await page.getByRole('checkbox', { name: name! }).check();
  await expect(page.getByRole('checkbox', { name: name! })).toBeChecked();
  // The count changes once the tick is saved.
  await expect(page.getByText(/^1 of \d+ in the basket$/)).toBeVisible();
  await page.reload();
  await tab(page, 'Shopping list').click();
  await expect(page.getByRole('checkbox', { name: name! })).toBeChecked();
});

test('typing "79,4" and saving shows 79,4 kg in the list (Review Focus 1)', async ({ page }) => {
  await tab(page, 'Progress').click();
  await page.getByLabel('Weight in kg').fill('79,4');
  await page.getByRole('button', { name: 'Save weight' }).click();
  await expect(page.getByTestId('weigh-ins')).toContainText('79,4 kg');
});

test('typing "abc" shows an error and saves nothing', async ({ page }) => {
  await tab(page, 'Progress').click();
  await page.getByLabel('Weight in kg').fill('abc');
  await page.getByRole('button', { name: 'Save weight' }).click();
  await expect(page.getByRole('alert')).toContainText('Type your weight as a number');
  await expect(page.getByTestId('weigh-ins')).toHaveCount(0);
  await page.reload();
  await tab(page, 'Progress').click();
  await expect(page.getByTestId('weigh-ins')).toHaveCount(0);
});

test('changing kcal to 2400 keeps the meals and compares the day total against 2400 (Review Focus 4)', async ({ page }) => {
  const names = async () => page.getByTestId('meal-name').allTextContents();
  const before = await names();
  await tab(page, 'Settings').click();
  await page.getByLabel('Calories, kcal a day').fill('2400');
  await page.getByRole('button', { name: 'Save targets' }).click();
  await expect(page.getByRole('status')).toContainText('Targets saved');
  await tab(page, 'This week').click();
  expect(await names()).toEqual(before);
  await expect(page.getByTestId('day').first().getByTestId('day-total')).toContainText('of 2400 kcal');
  await expect(page.getByRole('button', { name: 'Re-plan this week' }).first()).toBeVisible();
});

test('"Re-plan this week" builds a new plan', async ({ page }) => {
  const names = async () => (await page.getByTestId('meal-name').allTextContents()).join('|');
  const before = await names();
  await page.getByRole('button', { name: 'Re-plan this week' }).first().click();
  await page.getByRole('button', { name: 'Make a new plan' }).click();
  await expect.poll(names).not.toBe(before);
  await expect(page.getByTestId('day')).toHaveCount(7);
});

test('the app works offline after the first load', async ({ page, context }) => {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // Make sure the page is controlled by the service worker before going offline.
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'This week' })).toBeVisible();
  await expect(page.getByTestId('day')).toHaveCount(7);
  await context.setOffline(false);
});

test('the weight chart draws once two weeks have enough weigh-ins (bug: it measured before the data loaded)', async ({ page }) => {
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((res, rej) => {
      const r = indexedDB.open('summer-plan', 1);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const tx = db.transaction('weights', 'readwrite');
    // 14 mornings from Monday 21 December: two full weeks.
    for (let i = 0; i < 14; i++) tx.objectStore('weights').put({ date: new Date(Date.UTC(2026, 11, 21 + i)).toISOString().slice(0, 10), kg: 80 - i * 0.1 });
    await new Promise((r) => (tx.oncomplete = r));
    db.close();
  });
  await page.clock.setFixedTime(new Date('2027-01-06T08:00:00+01:00'));
  await page.reload();
  await tab(page, 'Progress').click();
  await expect(page.locator('svg.chart-svg')).toBeVisible();
  await expect(page.locator('svg.chart-svg path.chart-line')).toHaveCount(1);
});

/** The app comes back from the background on a new day (it was left open overnight). */
async function resumeOn(page: Page, when: string) {
  await page.clock.setFixedTime(new Date(when));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

test("after resuming on a new day, today's meals are shown (review: they were hidden)", async ({ page }) => {
  await resumeOn(page, '2026-12-22T07:00:00+01:00');
  const today = page.getByTestId('day').first();
  await expect(today.getByRole('heading', { level: 2 })).toHaveText(/Today, Tuesday 22 December/);
  await expect(today.getByTestId('meal-breakfast')).toBeVisible();
});

test('a weigh-in after resuming on a new day is saved on the new day (review: it overwrote yesterday)', async ({ page }) => {
  await tab(page, 'Progress').click();
  await page.getByLabel('Weight in kg').fill('79,4');
  await page.getByRole('button', { name: 'Save weight' }).click();
  await expect(page.getByTestId('weigh-ins')).toContainText('79,4 kg');
  await resumeOn(page, '2026-12-22T07:00:00+01:00');
  await page.getByLabel('Weight in kg').fill('79,2');
  await page.getByRole('button', { name: 'Save weight' }).click();
  await expect(page.getByTestId('weigh-ins')).toContainText('Tue 22 Dec');
  await expect(page.getByTestId('weigh-ins')).toContainText('79,2 kg');
  await expect(page.getByTestId('weigh-ins')).toContainText('Mon 21 Dec');
  await expect(page.getByTestId('weigh-ins')).toContainText('79,4 kg');
});

test('a stored plan with an unknown recipe is replaced, and every tab still works (review: all tabs went blank)', async ({ page }) => {
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((res, rej) => {
      const r = indexedDB.open('summer-plan', 1);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const tx = db.transaction('plans', 'readwrite');
    const store = tx.objectStore('plans');
    const plan = await new Promise<{ days: { meals: { recipeId: string }[] }[] }>((res) => {
      const g = store.get('2026-12-21');
      g.onsuccess = () => res(g.result);
    });
    plan.days[0]!.meals[0]!.recipeId = 'a-recipe-that-was-removed';
    store.put(plan);
    await new Promise((r) => (tx.oncomplete = r));
    db.close();
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.reload();
  await expect(page.getByTestId('day')).toHaveCount(7);
  for (const name of ['Shopping list', 'Progress', 'Settings']) {
    await tab(page, name).click();
    await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('Settings shows the targets from an opened backup (review: it kept the old ones)', async ({ page }, testInfo) => {
  const backup = {
    version: 1,
    app: 'summer-plan',
    settings: { kcal: 2425, protein: 165, startDate: '2026-12-21' },
    weights: [{ date: '2026-12-21', kg: 80 }],
    plans: [],
    ticks: [],
  };
  const file = testInfo.outputPath('backup.json');
  fs.writeFileSync(file, JSON.stringify(backup));
  await tab(page, 'Settings').click();
  await expect(page.getByLabel('Calories, kcal a day')).toHaveValue('2600');
  await page.locator('input[type=file]').setInputFiles(file);
  await page.getByRole('button', { name: 'Replace my data' }).click();
  await expect(page.getByRole('status')).toContainText('Backup opened');
  await expect(page.getByLabel('Calories, kcal a day')).toHaveValue('2425');
  await expect(page.getByLabel('Protein, g a day')).toHaveValue('165');
});

test('the built service worker takes over at once, so updates reach the phone (review: they waited for every window to close)', async ({ page }) => {
  const sw = await (await page.request.get('sw.js')).text();
  expect(sw).toContain('clientsClaim()');
  expect(sw).not.toContain('SKIP_WAITING');
});

test('the manifest does not lock the screen orientation (WCAG 1.3.4)', async ({ page }) => {
  const manifest = await (await page.request.get('manifest.webmanifest')).json();
  expect(['any', undefined]).toContain(manifest.orientation);
});

// ---------- review 2 ----------

const dayOf = (page: Page, date: string) => page.getByTestId('day').filter({ has: page.locator(`[id="day-${date}"]`) });
const namesOn = (page: Page, date: string) => dayOf(page, date).getByTestId('meal-name').allTextContents();
const mealOn = (page: Page, date: string, slot: string) => dayOf(page, date).getByTestId(`meal-${slot}`).getByTestId('meal-name').textContent();

async function idbPut(page: Page, store: string, value: unknown, key?: string) {
  await page.evaluate(
    async ({ store, value, key }) => {
      const db: IDBDatabase = await new Promise((res, rej) => {
        const r = indexedDB.open('summer-plan', 1);
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
      const tx = db.transaction(store, 'readwrite');
      if (key === undefined) tx.objectStore(store).put(value);
      else tx.objectStore(store).put(value, key);
      await new Promise((r) => (tx.oncomplete = r));
      db.close();
    },
    { store, value, key },
  );
}

test('a re-plan on Wednesday keeps Monday, Tuesday and the batch cooked today (review 2, I2)', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-23T08:00:00+01:00'));
  await page.reload();
  await expect(page.getByTestId('day')).toHaveCount(7);
  const mon = await namesOn(page, '2026-12-21');
  const tue = await namesOn(page, '2026-12-22');
  const kept = [await mealOn(page, '2026-12-23', 'lunch'), await mealOn(page, '2026-12-23', 'dinner'), await mealOn(page, '2026-12-24', 'lunch'), await mealOn(page, '2026-12-24', 'dinner')];
  await page.getByRole('button', { name: 'Re-plan this week' }).click();
  await expect(page.getByText('Meals already cooked stay as they are')).toBeVisible();
  await page.getByRole('button', { name: 'Make a new plan' }).click();
  await expect(page.getByRole('button', { name: 'Re-plan this week' })).toBeVisible();
  expect(await namesOn(page, '2026-12-21')).toEqual(mon);
  expect(await namesOn(page, '2026-12-22')).toEqual(tue);
  expect([await mealOn(page, '2026-12-23', 'lunch'), await mealOn(page, '2026-12-23', 'dinner'), await mealOn(page, '2026-12-24', 'lunch'), await mealOn(page, '2026-12-24', 'dinner')]).toEqual(kept);
});

test('"Fit this week to the new target" keeps every batch and the past days (review 2, I2)', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-23T08:00:00+01:00'));
  await page.reload();
  await expect(page.getByTestId('day')).toHaveCount(7);
  const dates = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'];
  const batches = async () => Promise.all(dates.flatMap((d) => [mealOn(page, d, 'lunch'), mealOn(page, d, 'dinner')]));
  const before = await batches();
  const mon = await namesOn(page, '2026-12-21');
  await tab(page, 'Settings').click();
  await page.getByLabel('Calories, kcal a day').fill('2400');
  await page.getByRole('button', { name: 'Save targets' }).click();
  await tab(page, 'This week').click();
  await expect(page.getByText('Some days from today on do not match your targets.')).toBeVisible();
  await page.getByRole('button', { name: 'Fit this week to the new target' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'now fit' })).toContainText('Today and the rest of the week now fit 2400 kcal');
  await expect(page.getByText('Some days from today on do not match your targets.')).toHaveCount(0);
  expect(await batches()).toEqual(before);
  expect(await namesOn(page, '2026-12-21')).toEqual(mon);
  await expect(dayOf(page, '2026-12-23').getByTestId('day-total')).toContainText('On target');
});

test('when the recipes cannot reach the target, the app says so plainly (review 2, M6)', async ({ page }) => {
  await idbPut(page, 'settings', { kcal: 1500, protein: 170, startDate: '2026-12-21' }, 'settings');
  await page.reload();
  await page.getByRole('button', { name: 'Fit this week to the new target' }).click();
  await expect(page.getByRole('status').filter({ hasText: "can't" })).toContainText("The recipes can't reach 1500 kcal with 170 g protein on");
});

test('Settings refuses targets the recipes cannot reach, in plain words (review 2, M6)', async ({ page }) => {
  await tab(page, 'Settings').click();
  await page.getByLabel('Calories, kcal a day').fill('1800');
  await page.getByRole('button', { name: 'Save targets' }).click();
  await expect(page.getByRole('alert')).toContainText("The recipes can't reach 1800 kcal with 170 g protein");
  await page.reload();
  await tab(page, 'Settings').click();
  await expect(page.getByLabel('Calories, kcal a day')).toHaveValue('2600');
});

test('a line ticked for less than the week now needs opens again for the extra (review 2, I3)', async ({ page }) => {
  await tab(page, 'Shopping list').click();
  const first = page.getByRole('checkbox').first();
  const id = await first.getAttribute('data-ingredient');
  await idbPut(page, 'ticks', { weekStart: '2026-12-21', ids: [id], grams: { [id!]: 1 } });
  await page.reload();
  await tab(page, 'Shopping list').click();
  const row = page.locator(`input[data-ingredient="${id}"]`);
  await expect(row).not.toBeChecked();
  await expect(row).toHaveAttribute('aria-label', / more/);
  await row.check();
  await expect(page.getByText(/^1 of \d+ in the basket$/)).toBeVisible();
  await page.reload();
  await tab(page, 'Shopping list').click();
  await expect(page.locator(`input[data-ingredient="${id}"]`)).toBeChecked();
});

test('a ticked line stays in its place, struck through, and the count goes up (review 2, M12)', async ({ page }) => {
  await tab(page, 'Shopping list').click();
  await expect(page.getByRole('checkbox').first()).toBeVisible();
  const total = await page.getByRole('checkbox').count();
  const label = await page.getByRole('checkbox').first().getAttribute('aria-label');
  await page.getByRole('checkbox', { name: label! }).check();
  await expect(page.getByRole('checkbox').first()).toHaveAttribute('aria-label', label!);
  await expect(page.getByRole('checkbox').first()).toBeChecked();
  await expect(page.getByText(`1 of ${total} in the basket`)).toBeVisible();
});

test('from Friday, next week can be opened on This week and Shopping list (review 2, I4)', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'Next week' })).toHaveCount(0);
  await page.clock.setFixedTime(new Date('2026-12-24T10:00:00+01:00')); // Thursday
  await page.reload();
  await expect(page.getByRole('button', { name: 'Next week' })).toHaveCount(0);
  await page.clock.setFixedTime(new Date('2026-12-25T10:00:00+01:00')); // Friday
  await page.reload();
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.getByText('28 December to 3 January')).toBeVisible();
  await expect(page.getByTestId('day')).toHaveCount(7);
  await expect(page.getByTestId('day').first()).toContainText('Monday 28 December');
  await tab(page, 'Shopping list').click();
  await expect(page.getByText('For 28 December to 3 January')).toBeVisible();
  await page.getByRole('button', { name: 'This week' }).last().click();
  await expect(page.getByText('For 21 to 27 December')).toBeVisible();
});

test('the backup file has the local date, and Settings shows the last backup (review 2, M7)', async ({ page }) => {
  // 00:30 in Stockholm is still the day before in UTC.
  await page.clock.setFixedTime(new Date('2026-12-22T00:30:00+01:00'));
  await page.reload();
  await tab(page, 'Settings').click();
  await expect(page.getByText('No backup saved on this phone yet.')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save backup file' }).click();
  expect((await download).suggestedFilename()).toBe('summer-plan-backup-2026-12-22.json');
  await expect(page.getByRole('status')).toContainText('summer-plan-backup-2026-12-22.json');
  await expect(page.getByText('Last backup: Tuesday 22 December')).toBeVisible();
});

test('swap and recipe buttons name their meal for screen readers (review 2, M13)', async ({ page }) => {
  const card = page.getByTestId('day').first().getByTestId('meal-breakfast');
  const name = (await card.getByTestId('meal-name').textContent())!;
  await expect(card.getByRole('button', { name: `Swap meal: ${name}` })).toHaveCount(1);
  await expect(card.getByRole('button', { name: `Show recipe: ${name}` })).toHaveCount(1);
});

test('Apply sets the new target once and points to "Fit this week" (review 2, I2)', async ({ page }) => {
  // Two weeks with a fast drop (1,5 kg a week) before the first check on Monday 4 January.
  for (let i = 0; i < 14; i++) {
    const date = new Date(Date.UTC(2026, 11, 21 + i)).toISOString().slice(0, 10);
    await idbPut(page, 'weights', { date, kg: i < 7 ? 80 : 78.5 });
  }
  await page.clock.setFixedTime(new Date('2027-01-04T08:00:00+01:00'));
  await page.reload();
  await tab(page, 'Progress').click();
  await expect(page.getByText('That is faster than planned')).toBeVisible();
  await page.getByRole('button', { name: 'Apply: 2775 kcal a day' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'New target saved' })).toContainText('Fit this week to the new target');
  await expect(page.getByRole('button', { name: /^Apply/ })).toHaveCount(0);
  await tab(page, 'This week').click();
  await expect(page.getByRole('button', { name: 'Fit this week to the new target' })).toBeVisible();
});

test.describe('without the service worker', () => {
  test.use({ serviceWorkers: 'block' });

  test('an offline reload fails (proves the offline test above is real)', async ({ page, context }) => {
    await context.setOffline(true);
    await expect(page.reload()).rejects.toThrow();
    await context.setOffline(false);
  });
});
