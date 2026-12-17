import fs from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import type planType from '../../src/data/rotation-weeks.json';

// The plan's data, read as a file (Playwright's loader does not import JSON without an attribute).
const plan: typeof planType = JSON.parse(fs.readFileSync(new URL('../../src/data/rotation-weeks.json', import.meta.url), 'utf8'));

test.use({ viewport: { width: 360, height: 780 } });

const tab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name });

/** Opens the app on a fixed Stockholm time. */
async function openAt(page: Page, when: string) {
  await page.clock.setFixedTime(new Date(when));
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

async function idbPut(page: Page, store: string, value: unknown, key?: string) {
  await page.evaluate(
    async ({ store, value, key }) => {
      const db: IDBDatabase = await new Promise((res, rej) => {
        const r = indexedDB.open('summer-plan', 2);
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

/** One weigh-in every day of plan week w (1 = Mon 21 Dec 2026). */
async function weighWeek(page: Page, w: number, kg: number) {
  for (let i = 0; i < 7; i++) {
    const date = new Date(Date.UTC(2026, 11, 21 + (w - 1) * 7 + i)).toISOString().slice(0, 10);
    await idbPut(page, 'weights', { date, kg });
  }
}

const today = (page: Page) => page.getByTestId('day').first();
/** Texts as shown, without the soft hyphens the app adds at long compounds. */
const shown = async (l: ReturnType<Page['locator']>) => (await l.allTextContents()).map((t) => t.replace(/\u00AD/g, '').replace(/\u00A0/g, ' '));

// ---------- before the start ----------

test('before the start: the first shop and Sunday 20 December\'s cooking', async ({ page }) => {
  await openAt(page, '2026-12-17T10:00:00+01:00');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Starts Monday 21 December');
  await expect(page.getByRole('heading', { level: 2, name: /Saturday 19 December: shop, part 1/ })).toBeVisible();
  await expect(page.getByTestId('start-dinner')).toContainText('Box 1 of 3, Sunday pot 1');
  await expect(page.getByTestId('cook-A-sun1')).toBeVisible();
  await expect(page.getByTestId('cook-A-sun2')).toBeVisible();
  await page.getByTestId('cook-A-sun1').getByRole('button', { name: /Show the cooking steps/ }).click();
  const steps = page.getByTestId('cook-A-sun1').locator('ol.steps li');
  await expect(steps.first()).toBeVisible();
  expect(await shown(steps)).toEqual(plan.weeks.A.pots[0]!.steps);
  await page.getByRole('button', { name: 'Open the shopping list' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Shopping list');
  await expect(page.getByTestId('shop-first-1')).toContainText('Food, part 1: Saturday 19 Dec 2026.');
  await expect(page.getByTestId('shop-first-2')).toBeVisible();
  await expect(page.getByTestId('shop-A-2')).toBeVisible();
});

test('before the start: the advice for both trips comes first, and Sunday ends with Monday\'s breakfast, which starts that evening', async ({ page }) => {
  await openAt(page, '2026-12-17T10:00:00+01:00');
  const intro = page.getByText(plan.shopping.firstShop.intro[1]!);
  const saturday = page.getByRole('heading', { level: 2, name: /Saturday 19 December: shop, part 1/ });
  expect((await intro.boundingBox())!.y).toBeLessThan((await saturday.boundingBox())!.y);
  const monday = plan.weeks.A.days[0]!.meals.find((m) => m.slot === 'breakfast')!;
  const meal = plan.quickMeals.find((q) => q.recipeId === monday.recipeId)!;
  const card = page.getByTestId('start-breakfast');
  await expect(card).toContainText(meal.name);
  await expect(page.getByText("Tomorrow's breakfast starts this evening.")).toBeVisible();
  await card.getByRole('button', { name: /Show the steps/ }).click();
  expect(await shown(card.locator('ol.steps li'))).toEqual(meal.steps);
});

test('on Sunday 20 December, part 1 (bought yesterday) waits closed at the end', async ({ page }) => {
  await openAt(page, '2026-12-20T10:00:00+01:00');
  await tab(page, 'Shopping list').click();
  // Whole shops only (each line inside has data-testid "shop-line").
  await expect(page.getByTestId('shop-first-2').getByRole('checkbox').first()).toBeVisible();
  const order = await page.locator(':is([data-testid^="shop-first-"], [data-testid^="shop-A-"], [data-testid^="shop-B-"])').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
  expect(order).toEqual(['shop-first-2', 'shop-A-2', 'shop-first-1']);
  await expect(page.getByTestId('shop-first-1').getByRole('checkbox').first()).toBeHidden();
  await expect(page.getByTestId('shop-first-2').getByRole('checkbox').first()).toBeVisible();
});

test('from Friday, the Shopping list opens on next week\'s shops (the weekend shop); This week stays on this week', async ({ page }) => {
  await openAt(page, '2027-01-22T10:00:00+01:00'); // Friday of week 5
  await expect(page.getByText(/Week 5\sof 26/)).toBeVisible();
  await tab(page, 'Shopping list').click();
  await expect(page.getByRole('button', { name: 'Next week' })).toHaveAttribute('aria-pressed', 'true');
  // Next week (6, B) starts with its shop 1; the switch says the week, so no week line above the lists.
  await expect(page.getByTestId('shop-B-1').getByRole('checkbox').first()).toBeVisible();
  await expect(page.getByText('Week 6 (B)', { exact: true })).toHaveCount(0);
  await page.getByRole('group', { name: 'Week to show' }).getByRole('button', { name: 'This week' }).click();
  await expect(page.getByTestId('shop-A-2')).toBeVisible();
  await tab(page, 'This week').click();
  await expect(page.getByText(/Week 5\sof 26/)).toBeVisible();
});

test('the last days: Friday 25 June, midsommarafton, exactly as the plan says', async ({ page }) => {
  const L = plan.lastDays;
  const friday = L.days[4]! as (typeof L.days)[number] & { dinner: { text: string } };
  await openAt(page, '2027-06-25T08:00:00+02:00');
  await expect(page.getByText(/^The last days, food week A: 21\sto 25\sJune\.$/)).toBeVisible();
  await expect(page.getByText(/Week 2\d\sof 26/)).toHaveCount(0);
  const day = today(page);
  await expect(day.getByRole('heading', { level: 2 })).toHaveText(/Today, Friday 25\sJune/);
  await expect(day.getByText('Midsommarafton', { exact: true })).toBeVisible();
  await expect(day.getByTestId('meal-lunch')).toContainText('Box 4 of 4, Wednesday pot');
  await expect(day.getByTestId('celebration')).toContainText(friday.dinner.text);
  await expect(day.getByTestId('celebration')).toContainText('Check that no dish has fish or shellfish.');
  await expect(day.getByTestId('meal-evening')).toContainText('Evening meal, optional');
  await expect(day.getByTestId('day-total')).toHaveText(/^Planned meals without the dinner: 1980\skcal and 139\sg protein \(1513\skcal without the evening meal\)\.$/);
  await expect(day.locator('[data-testid^="cook-"]')).toHaveCount(0); // no Friday pot
  // Order through the day: the celebration dinner comes before the optional evening meal.
  const order = await day.locator('article:is([data-testid^="meal-"], [data-testid=celebration])').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
  expect(order).toEqual(['meal-breakfast', 'meal-lunch', 'meal-snack', 'celebration', 'meal-evening']);
  // The plan's own lines about the last days.
  await page.getByText('About the last days').click();
  expect(await shown(page.getByTestId('last-days-about').locator('p'))).toEqual([...L.text, 'The two last lists are on the Shopping list tab.']);
});

test('the last days: no thawing on Thursday 24 June (there is no Friday pot)', async ({ page }) => {
  await openAt(page, '2027-06-24T08:00:00+02:00');
  await expect(today(page).getByTestId('thaw')).toHaveCount(0);
  await expect(today(page).getByTestId('meal-breakfast')).toBeVisible();
});

test('the last days\' shops: on Monday 21 June the last shop 2 comes first, the last shop 1 waits closed; nothing is for after Friday', async ({ page }) => {
  const L = plan.lastDays;
  await openAt(page, '2027-06-21T08:00:00+02:00');
  await tab(page, 'Shopping list').click();
  await expect(page.getByText('The last days (A)', { exact: true })).toBeVisible();
  await expect(page.getByTestId('last-week-note')).toHaveCount(0);
  await expect(page.getByTestId('shop-last-2').getByRole('checkbox').first()).toBeVisible();
  const order = await page.locator(':is([data-testid^="shop-last-"], [data-testid^="shop-A-"])').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
  expect(order).toEqual(['shop-last-2', 'shop-last-1']);
  const shop2 = page.getByTestId('shop-last-2');
  await expect(shop2.getByRole('heading', { level: 2 })).toHaveText(/^The last shop 2: 0\sof \d+\sin the basket$/);
  const ids = await shop2.locator('input[type=checkbox]').evaluateAll((els) => els.map((e) => e.getAttribute('data-ingredient')));
  expect(ids).toEqual(L.shops[1]!.sections.flatMap((s) => s.lines.map((l) => l.ingredientId)));
  await shop2.getByText('About this shop').click();
  await expect(shop2).toContainText(L.shops[1]!.title);
  await expect(shop2).toContainText(L.shops[1]!.for);
});

test('from Friday 18 June, next week\'s shops are the last days\' own lists', async ({ page }) => {
  await openAt(page, '2027-06-18T10:00:00+02:00');
  await tab(page, 'Shopping list').click();
  await expect(page.getByTestId('shop-last-1').getByRole('checkbox').first()).toBeVisible();
  await expect(page.locator('[data-testid^="shop-A-"]')).toHaveCount(0);
});

test('after midsommar: the plan\'s own words, and no shopping list', async ({ page }) => {
  await openAt(page, '2027-06-26T08:00:00+02:00');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('After midsommar');
  expect(await shown(page.getByTestId('after').locator('p'))).toEqual([...plan.lastDays.after, 'Your weigh-ins go on the Progress tab, as before.']);
  await tab(page, 'Shopping list').click();
  await expect(page.getByText('There is no shopping list after midsommar.')).toBeVisible();
});

test('a check without enough weigh-ins: nothing changes; only a counting check starts its count again', async ({ page }) => {
  await openAt(page, '2027-01-03T10:00:00+01:00'); // check 1, information only, no weigh-ins
  await tab(page, 'Progress').click();
  await expect(page.getByTestId('check-latest')).toContainText('Not enough weigh-ins: each of the two weeks needs at least 4. Nothing changes.');
  await page.clock.setFixedTime(new Date('2027-01-17T10:00:00+01:00')); // check 2
  await page.reload();
  await tab(page, 'Progress').click();
  await expect(page.getByTestId('check-latest')).toContainText('Not enough weigh-ins: each of the two weeks needs at least 4. Nothing changes, and the count of low checks starts again.');
});

// ---------- this week ----------

test('a day shows exactly the plan: quick meals with grams, boxes, cooking tonight and the day total', async ({ page }) => {
  await openAt(page, '2026-12-23T08:00:00+01:00'); // Wednesday, week 1 (A)
  const day = today(page);
  await expect(day.getByRole('heading', { level: 2 })).toHaveText(/Today, Wednesday 23\sDecember/);
  await expect(day.getByText('Cook evening')).toBeVisible();
  await expect(day.getByTestId('meal-breakfast').getByTestId('meal-name')).toHaveText('Overnight oats with banana');
  await expect(day.getByTestId('meal-breakfast')).toContainText('70 g');
  await expect(day.getByTestId('meal-lunch').getByTestId('box-label')).toHaveText('Box 3 of 3, Sunday pot 2');
  await expect(day.getByTestId('meal-dinner').getByTestId('box-label')).toHaveText('Cooked tonight: Box 1 of 4, Wednesday pot');
  const cook = day.getByTestId('cook-A-wed');
  await cook.getByRole('button', { name: /Show the cooking steps/ }).click();
  await expect(cook.locator('ol.steps li').first()).toBeVisible();
  expect(await shown(cook.locator('ol.steps li'))).toEqual(plan.weeks.A.pots.find((p) => p.id === 'A-wed')!.steps);
  await expect(day.getByTestId('day-total')).toContainText(`${plan.weeks.A.days[2]!.totals.kcal} of 2600 kcal`);
});

test('gym days, the thaw line, and Sunday cooking for next week', async ({ page }) => {
  await openAt(page, '2026-12-24T08:00:00+01:00'); // Thursday
  await expect(today(page).getByText('Gym day')).toBeVisible();
  await expect(today(page).getByTestId('thaw')).toBeVisible();
  expect((await shown(today(page).getByTestId('thaw')))[0]).toContain(plan.weeks.A.days[3]!.thaw[0]!);
  await page.clock.setFixedTime(new Date('2026-12-27T10:00:00+01:00')); // Sunday
  await page.reload();
  await expect(today(page).getByTestId('meal-dinner').getByTestId('box-label')).toHaveText("Cooked tonight: Box 1 of 3, next week's Sunday pot 1");
  await expect(today(page).getByTestId('cook-B-sun1')).toContainText("Cook tonight: next week's Sunday pot 1");
  await expect(today(page).getByTestId('cook-B-sun2')).toBeVisible();
});

test('quick-meal steps are the plan\'s words', async ({ page }) => {
  await openAt(page, '2026-12-21T08:00:00+01:00');
  const breakfast = today(page).getByTestId('meal-breakfast');
  await breakfast.getByRole('button', { name: /Show the steps/ }).click();
  await expect(breakfast.locator('ol.steps li').first()).toBeVisible();
  expect(await shown(breakfast.locator('ol.steps li'))).toEqual(plan.quickMeals[0]!.steps);
});

test('from Friday, next week can be opened on This week and Shopping list', async ({ page }) => {
  await openAt(page, '2026-12-24T10:00:00+01:00'); // Thursday
  await expect(page.getByRole('button', { name: 'Next week' })).toHaveCount(0);
  await page.clock.setFixedTime(new Date('2026-12-25T10:00:00+01:00')); // Friday
  await page.reload();
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Next week');
  await expect(page.getByText(/^Week 2\sof 26, food week B$/)).toBeVisible();
  await tab(page, 'Shopping list').click();
  await expect(page.getByRole('button', { name: 'Next week' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('shop-B-1')).toBeVisible();
});

// ---------- shopping ----------

test('in the store on Wednesday, shop 2 comes first; shop 1 (before the week) waits closed at the end', async ({ page }) => {
  await openAt(page, '2027-01-20T17:00:00+01:00'); // Wednesday, week 5 (A)
  await tab(page, 'Shopping list').click();
  const shops = page.locator('[data-testid^="shop-A-"]');
  await expect(shops).toHaveCount(2);
  expect(await shops.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).toEqual(['shop-A-2', 'shop-A-1']);
  const shop1 = page.getByTestId('shop-A-1');
  await expect(page.getByTestId('shop-A-2').getByRole('checkbox').first()).toBeVisible();
  await expect(shop1.getByRole('heading', { level: 2 })).toHaveText(/^Shop 1: 0\sof \d+\sin the basket$/);
  await expect(shop1.getByText('Before this week. Show the list')).toBeVisible();
  await expect(shop1.getByRole('checkbox').first()).toBeHidden();
  await shop1.getByText('Before this week. Show the list').click();
  await expect(shop1.getByRole('checkbox').first()).toBeVisible();
  await expect(shop1.getByText('Hide the list')).toBeVisible();
  // From Friday, next week's shop 1 is ahead: next week shows its shops in order, all open.
  await page.clock.setFixedTime(new Date('2027-01-22T10:00:00+01:00'));
  await page.reload();
  await tab(page, 'Shopping list').click();
  await page.getByRole('button', { name: 'Next week' }).click();
  const next = page.locator('[data-testid^="shop-B-"]');
  expect(await next.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).toEqual(['shop-B-1', 'shop-B-2']);
  await expect(page.getByTestId('shop-B-1').getByRole('checkbox').first()).toBeVisible();
});

test('a shop line says what to buy, minus what you have at home, and prices only with their date', async ({ page }) => {
  await openAt(page, '2026-12-28T08:00:00+01:00'); // week 2 (B)
  await tab(page, 'Shopping list').click();
  const shop1 = page.getByTestId('shop-B-1');
  await shop1.getByText('Before this week. Show the list').click();
  await shop1.getByText('About this shop').click();
  await expect(shop1).toContainText(plan.shopping.weeks.B.shops[0]!.for);
  await expect(shop1).toContainText('Weight: usually about');
  await expect(shop1.getByText(/minus what you have at home/).first()).toBeVisible();
  // With prices hidden, no price is anywhere on the tab (also not the ham's two-pack price).
  await expect(page.getByText(/\d+,\d{2}\skr/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Show prices' }).click();
  await expect(page.getByText('Prices from Willys online shop (willys.se), Thursday 17 December 2026. Prices change every week.')).toBeVisible();
  await expect(page.getByText(/^Price: .*\skr/).first()).toBeVisible();
});

test('ticks are per shop, survive a reload, and a line ticked for less opens again for the extra', async ({ page }) => {
  await openAt(page, '2026-12-28T08:00:00+01:00');
  await tab(page, 'Shopping list').click();
  const shop1 = page.getByTestId('shop-B-1');
  const open1 = () => page.getByTestId('shop-B-1').getByText('Before this week. Show the list').click();
  await open1();
  const first = shop1.getByRole('checkbox').first();
  await expect(first).toBeVisible();
  const id = await first.getAttribute('data-ingredient');
  await first.check();
  await expect(shop1.getByRole('heading', { level: 2 })).toHaveText(/^Shop 1: 1\sof \d+\sin the basket$/);
  await expect(page.getByTestId('shop-B-2').getByRole('heading', { level: 2 })).toHaveText(/^Shop 2: 0\sof \d+\sin the basket$/);
  await page.reload();
  await tab(page, 'Shopping list').click();
  await open1();
  await expect(page.getByTestId('shop-B-1').locator(`input[data-ingredient="${id}"]`)).toBeChecked();
  await idbPut(page, 'shopTicks', { key: '2026-12-28|B-1', grams: { [id!]: 1 } });
  await page.reload();
  await tab(page, 'Shopping list').click();
  await open1();
  const line = page.getByTestId('shop-B-1').locator(`input[data-ingredient="${id}"]`);
  await expect(line).not.toBeChecked();
  await expect(line).toHaveAttribute('aria-label', / more$/);
});

// ---------- progress ----------

test('typing "79,4" and saving shows 79,4 kg; "abc" shows an error and saves nothing', async ({ page }) => {
  await openAt(page, '2026-12-21T08:00:00+01:00');
  await tab(page, 'Progress').click();
  await page.getByLabel('Weight in kg').fill('abc');
  await page.getByRole('button', { name: 'Save weight' }).click();
  await expect(page.getByRole('alert')).toContainText('Type your weight as a number');
  await expect(page.getByTestId('weigh-ins')).toHaveCount(0);
  await page.getByLabel('Weight in kg').fill('79,4');
  await page.getByRole('button', { name: 'Save weight' }).click();
  await expect(page.getByTestId('weigh-ins')).toContainText('79,4 kg');
});

test('a weigh-in after resuming on a new day is saved on the new day', async ({ page }) => {
  await openAt(page, '2026-12-21T07:00:00+01:00');
  await tab(page, 'Progress').click();
  await page.getByLabel('Weight in kg').fill('79,4');
  await page.getByRole('button', { name: 'Save weight' }).click();
  await expect(page.getByTestId('weigh-ins')).toContainText('79,4 kg');
  await page.clock.setFixedTime(new Date('2026-12-22T07:00:00+01:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.getByLabel('Weight in kg').fill('79,2');
  await page.getByRole('button', { name: 'Save weight' }).click();
  await expect(page.getByTestId('weigh-ins')).toContainText('Tue 22 Dec');
  await expect(page.getByTestId('weigh-ins')).toContainText('Mon 21 Dec');
});

test('check 1 is information only', async ({ page }) => {
  await openAt(page, '2027-01-03T09:00:00+01:00');
  await weighWeek(page, 1, 80);
  await weighWeek(page, 2, 79.5);
  await page.reload();
  await tab(page, 'Progress').click();
  await expect(page.getByTestId('check-latest')).toContainText('Check 1, Sunday 3 January');
  await expect(page.getByTestId('check-latest')).toContainText('You lost 0,50 kg a week. Information only: nothing changes.');
  await expect(page.getByRole('button', { name: /^Apply/ })).toHaveCount(0);
});

test('two low checks: Apply eat less step 1, the meals and targets change from Monday, and Undo takes it away', async ({ page }) => {
  await openAt(page, '2027-01-31T09:00:00+01:00'); // check 3
  for (const [w, kg] of [[1, 80], [2, 79.5], [3, 79.4], [4, 79.3], [5, 79.25], [6, 79.15]] as const) await weighWeek(page, w, kg);
  await page.reload();
  await tab(page, 'Progress').click();
  await expect(page.getByTestId('check-latest')).toContainText('Two low checks in a row: eat less, step 1, from Monday 1 February.');
  // Next to Apply: when the change starts, and what to do if shop 1 is already done (the plan's words).
  expect(await shown(page.getByTestId('change-timing').locator('p'))).toEqual(plan.checks.text.filter((t) => /^A change starts|^If shop 1/.test(t)));
  await page.getByRole('button', { name: 'Apply: eat less, step 1' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Applied' })).toContainText('Applied: eat less, step 1, from Monday 1 February.');
  // The timing lines stay after Apply: "if shop 1 is already done" matters most right then.
  await expect(page.getByTestId('change-timing')).toContainText('A change starts on the Monday after the check.');
  await expect(page.getByTestId('steps-in-use')).toContainText('Monday to Friday: the overnight oats without the banana');
  await tab(page, 'Settings').click();
  await expect(page.getByTestId('targets')).toHaveText('2425 kcal and 170 g protein a day');
  await expect(page.getByTestId('targets-why')).toHaveText("Your plan's 2600 kcal a day, minus about 175 kcal for eat less, step 1. Protein stays the same.");
  // Monday: the breakfast has no banana, and the day compares with 2425 kcal.
  await page.clock.setFixedTime(new Date('2027-02-01T08:00:00+01:00'));
  await page.reload();
  const breakfast = today(page).getByTestId('meal-breakfast');
  await expect(breakfast).toContainText('Eat less, step 1');
  await expect(breakfast).not.toContainText('Banan');
  await expect(today(page).getByTestId('day-total')).toContainText('of 2425 kcal');
  await tab(page, 'Progress').click();
  // Taking it back asks first; nothing changes until the person says yes.
  await page.getByRole('button', { name: 'Undo: eat less, step 1' }).click();
  await expect(page.getByText('Take back "eat less, step 1"? The meals and the shopping list go back to how they were.')).toBeVisible();
  await page.getByRole('button', { name: 'No, keep it' }).click();
  await tab(page, 'This week').click();
  await expect(today(page).getByTestId('meal-breakfast')).not.toContainText('Banan');
  await tab(page, 'Progress').click();
  await page.getByRole('button', { name: 'Undo: eat less, step 1' }).click();
  await page.getByRole('button', { name: 'Yes, take it back' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Taken back' })).toContainText('Taken back: eat less, step 1.');
  // The check's own Apply button is back, so the change can be applied again.
  await expect(page.getByRole('button', { name: 'Apply: eat less, step 1' })).toBeVisible();
  await tab(page, 'This week').click();
  await expect(today(page).getByTestId('meal-breakfast')).toContainText('Banan');
});

test('undo: a double tap takes back only the latest check\'s change, and an older change has no undo', async ({ page }) => {
  const step1 = { check: 3, checkDate: '2027-01-31', kind: 'add-less', from: '2027-02-01' };
  const step2 = { check: 5, checkDate: '2027-02-28', kind: 'add-less', from: '2027-03-01' };
  await openAt(page, '2027-02-28T10:00:00+01:00'); // check 5
  await idbPut(page, 'settings', [step1, step2], 'changes');
  await page.reload();
  await tab(page, 'Progress').click();
  await page.getByRole('button', { name: 'Undo: eat less, step 2' }).click();
  await page.getByRole('button', { name: 'Yes, take it back' }).dblclick();
  await expect(page.getByRole('status').filter({ hasText: 'Taken back' })).toBeVisible();
  await tab(page, 'Settings').click();
  await expect(page.getByTestId('targets')).toHaveText('2425 kcal and 170 g protein a day');
  // Two weeks later, check 6 is the latest: the change of check 3 is history and has no undo.
  await page.clock.setFixedTime(new Date('2027-03-14T10:00:00+01:00'));
  await page.reload();
  await tab(page, 'Progress').click();
  await expect(page.getByTestId('check-latest')).toContainText('Check 6');
  await expect(page.getByRole('button', { name: /^Undo/ })).toHaveCount(0);
});

// ---------- settings ----------

test('targets are read-only, from the plan', async ({ page }) => {
  await openAt(page, '2026-12-21T08:00:00+01:00');
  await tab(page, 'Settings').click();
  await expect(page.getByTestId('targets')).toHaveText('2600 kcal and 170 g protein a day');
  // The numbers are said once; the line under them says where they come from.
  await expect(page.getByTestId('targets-why')).toHaveText("These are your plan's targets.");
  await expect(page.getByRole('textbox')).toHaveCount(0);
});

test('the backup file has the local date, and Settings shows the last backup', async ({ page }) => {
  await openAt(page, '2026-12-22T00:30:00+01:00'); // still the 21st in UTC
  await tab(page, 'Settings').click();
  await expect(page.getByText('No backup saved on this phone yet.')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save backup file' }).click();
  expect((await download).suggestedFilename()).toBe('summer-plan-backup-2026-12-22.json');
  await expect(page.getByText('Last backup: Tuesday 22 December')).toBeVisible();
});

test('an old version 1 backup opens: its weights are kept', async ({ page }, testInfo) => {
  await openAt(page, '2026-12-21T08:00:00+01:00');
  const file = testInfo.outputPath('v1-backup.json');
  fs.writeFileSync(
    file,
    JSON.stringify({ version: 1, app: 'summer-plan', settings: { kcal: 2600, protein: 170, startDate: '2026-12-21' }, weights: [{ date: '2026-12-20', kg: 80.6 }], plans: [], ticks: [] }),
  );
  await tab(page, 'Settings').click();
  await page.locator('input[type=file]').setInputFiles(file);
  await page.getByRole('button', { name: 'Replace my data' }).click();
  await expect(page.getByRole('status')).toContainText('Backup opened');
  await tab(page, 'Progress').click();
  await expect(page.getByTestId('weigh-ins')).toContainText('80,6 kg');
});

// ---------- the app itself ----------

test('the app works offline after the first load', async ({ page, context }) => {
  await openAt(page, '2026-12-21T08:00:00+01:00');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'This week' })).toBeVisible();
  await expect(page.getByTestId('day')).toHaveCount(7);
  await context.setOffline(false);
});

test('the manifest does not lock the screen orientation (WCAG 1.3.4)', async ({ page }) => {
  await openAt(page, '2026-12-21T08:00:00+01:00');
  const manifest = await (await page.request.get('manifest.webmanifest')).json();
  expect(['any', undefined]).toContain(manifest.orientation);
});

test.describe('without the service worker', () => {
  test.use({ serviceWorkers: 'block' });

  test('an offline reload fails (proves the offline test above is real)', async ({ page, context }) => {
    await openAt(page, '2026-12-21T08:00:00+01:00');
    await context.setOffline(true);
    await expect(page.reload()).rejects.toThrow();
    await context.setOffline(false);
  });
});
