import { test, expect } from '@playwright/test';
import { answers, has, idbPut, idbPutAll, ids, is, laterAt, openAt, plan, question, SHOPS, shown, tab, today } from './helpers';

test.use({ viewport: { width: 360, height: 780 } });

const F = plan.foodStart;
const status = (page: import('@playwright/test').Page) => page.getByRole('status').filter({ hasText: 'Saved' });

// ---------- the questions ----------

test('the question stands alone on This week and on Shopping list until it is answered; Progress and Settings work without it', async ({ page }) => {
  await openAt(page, '2026-12-26T09:00:00+01:00', null);
  for (const name of ['This week', 'Shopping list']) {
    await tab(page, name).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    await expect(question(page).getByRole('heading', { level: 2 })).toHaveText(F.question);
    expect(await answers(page)).toEqual([F.choices.started, F.choices.notStarted]);
    await expect(page.getByTestId('day')).toHaveCount(0);
    await expect(page.locator(SHOPS)).toHaveCount(0);
    await expect(page.getByRole('group', { name: 'Week to show' })).toHaveCount(0);
  }
  await tab(page, 'Progress').click();
  await expect(page.getByLabel('Weight in kg')).toBeVisible();
  await expect(question(page)).toHaveCount(0);
  await tab(page, 'Settings').click();
  await expect(page.getByTestId('targets')).toBeVisible();
  await expect(question(page)).toHaveCount(0);
});

test('"Yes" until 27 December saves 21 December without a second question, and it is asked only once', async ({ page }) => {
  await openAt(page, '2026-12-26T09:00:00+01:00', null);
  await question(page).getByRole('button', { name: 'Yes' }).click();
  await expect(status(page)).toHaveText(is('Saved. Your food started on Monday 21 December.'));
  await expect(question(page)).toHaveCount(0);
  // Saturday 26 December with the plan's food: boxes, and nothing about the gym yet.
  await expect(today(page).getByTestId('meal-lunch').getByTestId('box-label')).toHaveText(is('Box 2 of 4, Wednesday pot 2'));
  await expect(page.getByText(/^Gym:|Rest day/)).toHaveCount(0);
  await expect(page.getByText('Earlier this week')).toHaveCount(0);
  await laterAt(page, '2026-12-27T09:00:00+01:00');
  await expect(question(page)).toHaveCount(0);
  // On Sunday, "Earlier this week" has only Saturday: the days before 26 December had an older plan.
  await expect(page.getByTestId('day')).toHaveCount(2);
  await tab(page, 'Shopping list').click();
  await expect(question(page)).toHaveCount(0);
});

test('"Yes" later on asks which Monday: newest first, at most 6, then "Before that"', async ({ page }) => {
  await openAt(page, '2027-01-06T09:00:00+01:00', null);
  await question(page).getByRole('button', { name: 'Yes' }).click();
  await expect(question(page).getByRole('heading', { level: 2 })).toHaveText('When did you start?');
  await expect(question(page).getByText("Pick your first Monday with the plan's food.")).toBeVisible();
  expect(await answers(page)).toEqual(['Monday 4 January', 'Monday 28 December', 'Monday 21 December', 'Go back']);
  // "Go back" goes to the first question, and nothing is saved.
  await question(page).getByRole('button', { name: 'Go back' }).click();
  await expect(question(page).getByRole('heading', { level: 2 })).toHaveText(F.question);
  await laterAt(page, '2027-02-03T09:00:00+01:00');
  await question(page).getByRole('button', { name: 'Yes' }).click();
  expect(await answers(page)).toEqual(['Monday 1 February', 'Monday 25 January', 'Monday 18 January', 'Monday 11 January', 'Monday 4 January', 'Monday 28 December', 'Before that', 'Go back']);
  await question(page).getByRole('button', { name: 'Before that' }).click();
  await expect(status(page)).toHaveText(is('Saved. Your food started on Monday 21 December.'));
  await expect(page.getByText(is('Week 7 of 26, food week A'))).toBeVisible();
});

test('"Not yet" asks which weekend: this weekend by name, 6 in all, and the plan\'s line for the middle of a week', async ({ page }) => {
  await openAt(page, '2026-12-26T09:00:00+01:00', null);
  await question(page).getByRole('button', { name: 'Not yet' }).click();
  await expect(question(page).getByRole('heading', { level: 2 })).toHaveText(F.chooseWeekend);
  await expect(question(page).getByText(F.midWeek)).toBeVisible();
  expect(await answers(page)).toEqual(['This weekend, 26 and 27 December', '2 and 3 January', '9 and 10 January', '16 and 17 January', '23 and 24 January', '30 and 31 January', "I don't know yet", 'Go back']);
  await question(page).getByRole('button', { name: /^This weekend/ }).click();
  await expect(status(page)).toHaveText(is('Saved. Your food starts on Monday 28 December.'));
  await expect(page.getByTestId('trip-1')).toBeVisible();
  // The answer is given on one tab and counts on the other.
  await tab(page, 'Shopping list').click();
  await expect(page.getByTestId('shop-first-1')).toBeVisible();
  await expect(status(page)).toHaveCount(0);
});

test('on a weekday the first weekend has only its dates', async ({ page }) => {
  await openAt(page, '2026-12-28T09:00:00+01:00', null);
  await question(page).getByRole('button', { name: 'Not yet' }).click();
  expect((await answers(page))[0]).toBe('2 and 3 January');
});

test('"I don\'t know yet": This week says so and offers the choice; Shopping list asks for the weekend', async ({ page }) => {
  await openAt(page, '2026-12-30T09:00:00+01:00', null);
  await question(page).getByRole('button', { name: 'Not yet' }).click();
  await question(page).getByRole('button', { name: "I don't know yet" }).click();
  await expect(status(page)).toHaveText('Saved. Choose your weekend when you know it.');
  await expect(page.getByText('You have not chosen a start weekend yet. Until you start, eat normal meals.')).toBeVisible();
  await tab(page, 'Shopping list').click();
  await expect(question(page).getByRole('heading', { level: 2 })).toHaveText(F.chooseWeekend);
  await expect(page.locator(SHOPS)).toHaveCount(0);
  await tab(page, 'This week').click();
  await page.getByRole('button', { name: 'Choose my start weekend' }).click();
  await question(page).getByRole('button', { name: '9 and 10 January' }).click();
  await expect(status(page)).toHaveText(is('Saved. Your food starts on Monday 11 January.'));
  await expect(page.getByRole('button', { name: 'Change my start weekend' })).toBeVisible();
});

test('a double tap answers one question, not two: the next answers wait a moment', async ({ page }) => {
  await openAt(page, '2027-01-06T09:00:00+01:00', null);
  // Both taps land on the first answer: "Yes", and then what stands there a moment later.
  await page.evaluate(async () => {
    const tap = () => document.querySelector<HTMLElement>('.question-answers button')!.click();
    tap();
    await new Promise((r) => setTimeout(r, 150));
    tap();
  });
  await expect(question(page).getByRole('heading', { level: 2 })).toHaveText('When did you start?');
  await expect(status(page)).toHaveCount(0);
  // After that moment they work.
  await question(page).getByRole('button', { name: is('Monday 4 January') }).click();
  await expect(status(page)).toHaveText(is('Saved. Your food started on Monday 4 January.'));
});

test('without a weekend, the Shopping list takes the answer too and shows the trips at once', async ({ page }) => {
  await openAt(page, '2026-12-30T09:00:00+01:00', 'later');
  await tab(page, 'Shopping list').click();
  await question(page).getByRole('button', { name: is('2 and 3 January') }).click();
  await expect(status(page)).toHaveText(is('Saved. Your food starts on Monday 4 January.'));
  expect(await ids(page.locator(SHOPS))).toEqual(['shop-first-1', 'shop-first-2']);
});

test('the last weekend to start is 12 and 13 June; from 14 June "Not yet" asks no more and says why', async ({ page }) => {
  await openAt(page, '2027-06-07T09:00:00+02:00', null);
  await question(page).getByRole('button', { name: 'Not yet' }).click();
  expect(await answers(page)).toEqual(['12 and 13 June', "I don't know yet", 'Go back']);
  await laterAt(page, '2027-06-14T09:00:00+02:00');
  await question(page).getByRole('button', { name: 'Not yet' }).click();
  await expect(question(page)).toHaveCount(0);
  await expect(page.getByText(is('There is no start weekend left: the plan ends on Friday 25 June. Eat normal meals and follow the gym days.'))).toBeVisible();
  await expect(page.getByRole('button', { name: /start weekend/ })).toHaveCount(0);
  await expect(today(page).getByText('Gym: Upper')).toBeVisible();
  await tab(page, 'Shopping list').click();
  await expect(question(page)).toHaveCount(0);
  await expect(page.getByText('There is no shopping list: no start weekend is left.')).toBeVisible();
});

// ---------- before the food ----------

test('before the start weekend: normal meals, what to have at home first, then only the gym days', async ({ page }) => {
  await openAt(page, '2026-12-30T09:00:00+01:00', '2027-01-11'); // Wednesday, the weekend after next
  await expect(page.getByText(is('Your food starts on Monday 11 January. Until then, eat normal meals.'))).toBeVisible();
  expect(await shown(page.getByTestId('before-you-start').locator('li'))).toEqual(F.notStarted);
  expect(await shown(page.getByTestId('day'))).toEqual(['Today, Wednesday 30 DecemberRest day', 'Thursday 31 DecemberGym: Push', 'Friday 1 JanuaryGym: Pull', 'Saturday 2 JanuaryGym: Legs', 'Sunday 3 JanuaryRest day']);
  for (const id of ['meal-breakfast', 'meal-lunch', 'box-label', 'thaw', 'day-total', 'trip-1']) await expect(page.getByTestId(id), id).toHaveCount(0);
  await expect(page.locator('[data-testid^="cook-"]')).toHaveCount(0);
  // Nothing to open: a day with only the gym is not a button.
  await expect(page.getByTestId('day').getByRole('button')).toHaveCount(0);
  const order = await ids(page.locator(':is([data-testid=before-you-start], [data-testid=day])'));
  expect(order[0]).toBe('before-you-start');
});

test('the week of the start weekend: Saturday and Sunday can be opened, with their jobs in the folded row', async ({ page }) => {
  await openAt(page, '2026-12-30T09:00:00+01:00', '2027-01-04');
  const rows = await shown(page.getByTestId('day').locator('.day-toggle-sub'));
  expect(rows).toEqual(['Gym: Legs, Shop: trip 1', 'Shop: trip 2, Cook evening']);
  await page.getByRole('button', { name: has('Saturday 2 January') }).click();
  await expect(page.getByTestId('trip-1')).toBeVisible();
});

test('26 and 27 December without a weekend: no gym words yet, only when they start', async ({ page }) => {
  await openAt(page, '2026-12-26T09:00:00+01:00', 'later');
  await expect(page.getByTestId('day')).toHaveCount(0);
  await expect(page.getByText(is('The gym days start on Monday 28 December.'))).toBeVisible();
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.getByTestId('day')).toHaveCount(7);
  await expect(page.getByTestId('day').first()).toHaveText(has('Monday 28 DecemberGym: Upper'));
});

test('"Next week" is a normal week when the food has started by then, else only the gym days', async ({ page }) => {
  await openAt(page, '2027-01-01T09:00:00+01:00', '2027-01-04');
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Next week');
  await expect(page.getByText(is('Week 3 of 26, food week A'))).toBeVisible();
  await expect(page.getByRole('button', { name: 'I did not start yet' })).toHaveCount(0);
  await openAt(page, '2027-01-01T09:00:00+01:00', '2027-01-18');
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.getByText(is('Your food starts on Monday 18 January. Until then, eat normal meals.'))).toBeVisible();
  await expect(page.getByTestId('day')).toHaveCount(7);
  await expect(page.getByTestId('meal-breakfast')).toHaveCount(0);
});

// ---------- the start weekend ----------

test('start Saturday: trip 1 with its weight and note, a button to its list; the days come before "Before you start"', async ({ page }) => {
  await openAt(page, '2027-01-02T09:00:00+01:00', '2027-01-04'); // Week A
  const [trip1] = plan.shopping.firstShops.A.parts;
  const day = today(page);
  await expect(day.getByRole('heading', { level: 2 })).toHaveText(is('Today, Saturday 2 January'));
  await expect(day.getByText('Gym: Legs')).toBeVisible();
  await expect(day.getByTestId('trip-1').getByRole('heading', { level: 3 })).toHaveText('First shop, trip 1');
  await expect(day.getByTestId('trip-1')).toContainText(has('About 8,5 kg of food.'));
  expect((await shown(day.getByTestId('trip-1').locator('.note')))[0]).toBe(trip1!.note);
  // The trip comes first, then what to eat until the first dinner.
  expect((await shown(day.locator('.day-body > *'))).at(-1)).toBe("Eat normal meals until Sunday's dinner.");
  // The start day stands with the button that changes it, after everything there is to do.
  expect(await ids(page.locator(':is([data-testid=before-you-start], [data-testid=day], [data-testid=food-lead])'))).toEqual(['day', 'day', 'before-you-start', 'food-lead']);
  await expect(page.getByTestId('food-lead')).toHaveText(is('Your food starts on Monday 4 January.'));
  await expect(page.getByRole('button', { name: 'Change my start weekend' })).toBeVisible();
  // Sunday, looked at from Saturday, does not talk about "yesterday".
  await page.getByRole('button', { name: has('Sunday 3 January') }).click();
  await expect(page.getByTestId('trip-2')).toBeVisible();
  await expect(page.getByText(/No trip 1 yesterday/)).toHaveCount(0);
  await day.getByRole('button', { name: 'Open the shopping list' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Shopping list');
  expect(await ids(page.locator(SHOPS))).toEqual(['shop-first-1', 'shop-first-2']);
});

test('start Sunday: trip 2, the two pots, dinner from the first one, that evening\'s meal, and Monday\'s oats, in that order', async ({ page }) => {
  await openAt(page, '2026-12-27T09:00:00+01:00', '2026-12-28'); // Week B
  const day = today(page);
  await expect(day.getByText('Eat normal meals until dinner tonight.')).toBeVisible();
  await expect(day.getByText('Cook evening')).toBeVisible();
  expect((await shown(day.getByTestId('trip-2').locator('.note')))[0]).toBe(plan.shopping.firstShops.B.parts[1]!.note);
  await expect(day.getByText('No trip 1 yesterday? Do both today. The Shopping list has both.')).toBeVisible();
  const blocks = await ids(day.locator(':is([data-testid=trip-2], [data-testid^="cook-"], [data-testid^="meal-"]:not([data-testid=meal-name]))'));
  expect(blocks).toEqual(['trip-2', 'cook-B-sun1', 'cook-B-sun2', 'meal-dinner', 'meal-evening', 'meal-breakfast']);
  await expect(day.getByTestId('cook-B-sun1')).toContainText(/^Cook tonight: Sunday pot 1/);
  await expect(day.getByTestId('meal-dinner').getByTestId('box-label')).toHaveText(is('Cooked tonight: Box 1 of 3, Sunday pot 1'));
  await expect(day.getByText("Tomorrow's breakfast starts this evening.")).toBeVisible();
  await day.getByTestId('meal-breakfast').getByRole('button', { name: /Show the steps/ }).click();
  expect(await shown(day.getByTestId('meal-breakfast').locator('ol.steps li'))).toEqual(plan.quickMeals.find((q) => q.recipeId === 'overnight-oats-banana')!.steps);
  await day.getByTestId('cook-B-sun1').getByRole('button', { name: /Show the cooking steps/ }).click();
  expect(await shown(day.getByTestId('cook-B-sun1').locator('ol.steps li'))).toEqual(plan.weeks.B.pots.find((p) => p.id === 'B-sun1')!.steps);
});

// ---------- the first food week, and a start that did not happen ----------

test('the first food Monday is a normal day of the plan', async ({ page }) => {
  await openAt(page, '2027-01-04T07:00:00+01:00', '2027-01-04');
  await expect(page.getByText(is('Week 3 of 26, food week A'))).toBeVisible();
  await expect(today(page).getByText('Gym: Upper')).toBeVisible();
  await expect(today(page).getByTestId('meal-lunch').getByTestId('box-label')).toHaveText(is('Box 2 of 3, Sunday pot 1'));
  await expect(page.getByTestId('before-you-start')).toHaveCount(0);
});

test('a planned start that did not happen: "I did not start yet" at the end of the first food week, then another weekend', async ({ page }) => {
  await openAt(page, '2026-12-30T09:00:00+01:00', '2026-12-28');
  await idbPutAll(page, 'weights', [[{ date: '2026-12-29', kg: 80.1 }]]);
  await idbPut(page, 'shopTicks', { key: '2026-12-28|first-1', grams: { lok: 450 } });
  const button = page.getByRole('button', { name: 'I did not start yet' });
  await expect(button).toBeVisible();
  // It is the last thing on the page.
  expect(await button.evaluate((b) => b === document.querySelector('main')!.lastElementChild)).toBe(true);
  await button.click();
  await expect(question(page).getByRole('heading', { level: 2 })).toHaveText(F.chooseWeekend);
  await question(page).getByRole('button', { name: 'Go back' }).click();
  await expect(today(page).getByTestId('meal-breakfast')).toBeVisible();
  await button.click();
  await question(page).getByRole('button', { name: '2 and 3 January' }).click();
  await expect(status(page)).toHaveText(is('Saved. Your food starts on Monday 4 January.'));
  await expect(today(page).getByTestId('meal-breakfast')).toHaveCount(0);
  await expect(page.getByTestId('before-you-start')).toBeVisible();
  // Weights stay, and the new first shop starts unticked.
  await tab(page, 'Shopping list').click();
  await expect(page.getByTestId('shop-first-1').getByRole('heading', { level: 2 })).toHaveText(has(': 0 of # in the basket'));
  await tab(page, 'Progress').click();
  await expect(page.getByTestId('weigh-ins')).toContainText(has('80,1 kg'));
});

test('after the first food week the button is gone from This week', async ({ page }) => {
  await openAt(page, '2027-01-05T09:00:00+01:00', '2026-12-28');
  await expect(today(page).getByTestId('meal-breakfast')).toBeVisible();
  await expect(page.getByRole('button', { name: 'I did not start yet' })).toHaveCount(0);
});

test('an update from app 1.2: weights, ticks and the last backup date are still there, and the question comes once', async ({ page }) => {
  await openAt(page, '2026-12-26T09:00:00+01:00', null);
  // What app 1.2 left on the phone: the same database, without a food start.
  await idbPut(page, 'weights', { date: '2026-12-24', kg: 80.3 });
  await idbPut(page, 'shopTicks', { key: '2026-12-21|A-2', grams: { ris: 280 } });
  await idbPut(page, 'settings', '2026-12-23', 'lastBackup');
  await laterAt(page, '2026-12-26T10:00:00+01:00');
  await question(page).getByRole('button', { name: 'Yes' }).click();
  await expect(question(page)).toHaveCount(0);
  await laterAt(page, '2026-12-26T11:00:00+01:00');
  await expect(question(page)).toHaveCount(0);
  await tab(page, 'Progress').click();
  await expect(page.getByTestId('weigh-ins')).toContainText(has('80,3 kg'));
  await tab(page, 'Settings').click();
  await expect(page.getByText(is('Last backup: Wednesday 23 December'))).toBeVisible();
  await tab(page, 'Shopping list').click();
  await page.getByRole('group', { name: 'Week to show' }).getByRole('button', { name: 'This week' }).click();
  await expect(page.getByTestId('shop-A-2').locator('input[data-ingredient=ris]')).toBeChecked();
});
