import { test, expect } from '@playwright/test';
import { has, ids, is, laterAt, openAt, plan, shown, tab, today } from './helpers';

test.use({ viewport: { width: 360, height: 780 } });

// ---------- the days ----------

test('a day shows exactly the plan: quick meals with grams, boxes, both pots of tonight and the day total', async ({ page }) => {
  await openAt(page, '2027-01-06T08:00:00+01:00'); // Wednesday, week 3 (A)
  const day = today(page);
  await expect(day.getByRole('heading', { level: 2 })).toHaveText(has('Today, Wednesday 6 January'));
  await expect(day.getByText('Cook evening')).toBeVisible();
  await expect(day.getByText('Rest day')).toHaveCount(0);
  await expect(day.getByTestId('meal-breakfast').getByTestId('meal-name')).toHaveText('Overnight oats with banana');
  await expect(day.getByTestId('meal-breakfast')).toContainText('70 g');
  await expect(day.getByTestId('meal-lunch').getByTestId('box-label')).toHaveText('Box 3 of 3, Sunday pot 2');
  await expect(day.getByTestId('meal-dinner').getByTestId('box-label')).toHaveText('Cooked tonight: Box 1 of 4, Wednesday pot 1');
  expect(await ids(day.locator('[data-testid^="cook-"]'))).toEqual(['cook-A-wed1', 'cook-A-wed2']);
  for (const id of ['A-wed1', 'A-wed2']) {
    const cook = day.getByTestId(`cook-${id}`);
    await cook.getByRole('button', { name: /Show the cooking steps/ }).click();
    expect(await shown(cook.locator('ol.steps li'))).toEqual(plan.weeks.A.pots.find((p) => p.id === id)!.steps);
  }
  await expect(day.getByTestId('day-total')).toContainText(`${plan.weeks.A.days[2]!.totals.kcal} of 2600 kcal`);
});

test('the gym routine of the day, today and in the folded rows', async ({ page }) => {
  await openAt(page, '2026-12-28T08:00:00+01:00');
  await expect(today(page).getByText('Gym: Upper')).toBeVisible();
  expect(await shown(page.locator('.day-toggle-sub'))).toEqual(['Gym: Lower', 'Cook evening', 'Gym: Push', 'Gym: Pull', 'Gym: Legs', 'Cook evening']);
});

test('thawing on Tuesday and Saturday, in a bowl on the lowest shelf; Sunday cooks for next week', async ({ page }) => {
  await openAt(page, '2026-12-29T08:00:00+01:00'); // Tuesday, week 2 (B)
  expect(await shown(today(page).getByTestId('thaw'))).toEqual([`Today, move to the fridge, in a bowl on the lowest shelf, to thaw for tomorrow's cooking: ${plan.weeks.B.days[1]!.thaw[0]}.`]);
  await laterAt(page, '2027-01-02T08:00:00+01:00'); // Saturday
  expect((await shown(today(page).getByTestId('thaw')))[0]).toContain(plan.weeks.B.days[5]!.thaw.join('; '));
  await laterAt(page, '2026-12-31T08:00:00+01:00'); // Thursday: nothing to thaw any more
  await expect(today(page).getByTestId('meal-breakfast')).toBeVisible();
  await expect(today(page).getByTestId('thaw')).toHaveCount(0);
  await laterAt(page, '2027-01-03T10:00:00+01:00'); // Sunday
  await expect(today(page).getByTestId('meal-dinner').getByTestId('box-label')).toHaveText("Cooked tonight: Box 1 of 3, next week's Sunday pot 1");
  await expect(today(page).getByTestId('cook-A-sun1')).toContainText("Cook tonight: next week's Sunday pot 1");
  await expect(today(page).getByTestId('cook-A-sun2')).toBeVisible();
});

test('quick-meal steps are the plan\'s words', async ({ page }) => {
  await openAt(page, '2026-12-28T08:00:00+01:00');
  const breakfast = today(page).getByTestId('meal-breakfast');
  await breakfast.getByRole('button', { name: /Show the steps/ }).click();
  expect(await shown(breakfast.locator('ol.steps li'))).toEqual(plan.quickMeals[0]!.steps);
});

test('from Friday, next week can be opened on This week; it stays on this week until then', async ({ page }) => {
  await openAt(page, '2027-01-21T10:00:00+01:00'); // Thursday, week 5
  await expect(page.getByRole('button', { name: 'Next week' })).toHaveCount(0);
  await laterAt(page, '2027-01-22T10:00:00+01:00'); // Friday
  await expect(page.getByText(is('Week 5 of 26, food week A'))).toBeVisible();
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Next week');
  await expect(page.getByText(is('Week 6 of 26, food week B'))).toBeVisible();
  // The Shopping list opens on next week by itself; This week keeps its own choice.
  await tab(page, 'Shopping list').click();
  await expect(page.getByRole('button', { name: 'Next week' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('group', { name: 'Week to show' }).getByRole('button', { name: 'This week' }).click();
  await expect(page.getByTestId('shop-A-2')).toBeVisible();
});

// ---------- the last days ----------

test('the last days: Friday 25 June, midsommarafton, exactly as the plan says', async ({ page }) => {
  const L = plan.lastDays;
  await openAt(page, '2027-06-25T08:00:00+02:00');
  await expect(page.getByText(is('The last days, food week A: 21 to 25 June.'))).toBeVisible();
  await expect(page.getByText(/Week 2\d\sof 26/)).toHaveCount(0);
  const day = today(page);
  await expect(day.getByRole('heading', { level: 2 })).toHaveText(has('Today, Friday 25 June'));
  await expect(day.getByText('Midsommarafton', { exact: true })).toBeVisible();
  await expect(day.getByText(/^Gym:|Rest day/)).toHaveCount(0);
  await expect(day.getByTestId('meal-lunch')).toContainText('Box 4 of 4, Wednesday pot 1');
  // The dinner in the plan's own words, with its reminder about fish and shellfish said once.
  const dinner = day.getByTestId('celebration');
  expect(await shown(dinner.locator('h3, .note'))).toEqual(['The midsommar celebration: not planned and not counted.', 'Midsommar tables often have fish and shellfish, so check every dish first.']);
  expect(((await shown(dinner))[0]!.match(/shellfish/g) ?? []).length).toBe(1);
  await expect(day.getByTestId('meal-evening')).toContainText('Evening meal, optional');
  await expect(day.getByTestId('day-total')).toHaveText(is('Planned meals without the dinner: 1980 kcal and 139 g protein (1513 kcal without the evening meal).'));
  await expect(day.locator('[data-testid^="cook-"]')).toHaveCount(0);
  // Order through the day: the celebration dinner comes before the optional evening meal.
  expect(await ids(day.locator('article:is([data-testid^="meal-"], [data-testid=celebration])'))).toEqual(['meal-breakfast', 'meal-lunch', 'meal-snack', 'celebration', 'meal-evening']);
  // The plan's own lines about the last days.
  await page.getByText('About the last days').click();
  expect(await shown(page.getByTestId('last-days-about').locator('p'))).toEqual(L.text);
});

test('the last days: no thawing on Tuesday 22 June, and only Wednesday pot 1 on the 23rd', async ({ page }) => {
  await openAt(page, '2027-06-22T08:00:00+02:00');
  await expect(today(page).getByTestId('meal-breakfast')).toBeVisible();
  await expect(today(page).getByTestId('thaw')).toHaveCount(0);
  await laterAt(page, '2027-06-23T08:00:00+02:00');
  expect(await ids(today(page).locator('[data-testid^="cook-"]'))).toEqual(['cook-A-wed1']);
});

test('after midsommar: the plan\'s own words, no question, and no shopping list', async ({ page }) => {
  for (const start of ['2026-12-28', 'later', null]) {
    await openAt(page, '2027-06-26T08:00:00+02:00', start);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('After midsommar');
    expect(await shown(page.getByTestId('after').locator('p'))).toEqual([...plan.lastDays.after, 'Your weigh-ins go on the Progress tab, as before.']);
    await tab(page, 'Shopping list').click();
    await expect(page.getByText('There is no shopping list after midsommar.')).toBeVisible();
    await tab(page, 'This week').click();
  }
});

// ---------- the app itself ----------

test('the app works offline after the first load', async ({ page, context }) => {
  await openAt(page, '2026-12-28T08:00:00+01:00');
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
  await openAt(page, '2026-12-28T08:00:00+01:00');
  const manifest = await (await page.request.get('manifest.webmanifest')).json();
  expect(['any', undefined]).toContain(manifest.orientation);
});

test.describe('without the service worker', () => {
  test.use({ serviceWorkers: 'block' });

  test('an offline reload fails (proves the offline test above is real)', async ({ page, context }) => {
    await openAt(page, '2026-12-28T08:00:00+01:00');
    await context.setOffline(true);
    await expect(page.reload()).rejects.toThrow();
    await context.setOffline(false);
  });
});
