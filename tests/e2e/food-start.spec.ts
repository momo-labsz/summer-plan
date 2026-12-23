import { test, expect, type Page } from '@playwright/test';
import { answers, has, idbPut, idbPutAll, ids, is, laterAt, openAt, plan, question, SHOPS, shown, tab, today } from './helpers';

test.use({ viewport: { width: 360, height: 780 } });

const F = plan.foodStart;
const status = (page: Page) => page.getByRole('status').filter({ hasText: 'Saved' });
/** What stands on the screen under the navigation, in order, one text per block. */
const blocks = (page: Page) => shown(page.locator('main > :not([role=status])'));
const things = (day: string) => F.getBefore.find((g) => g.day === day)!.things;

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

test('"Yes" asks which weekend, also when it can only be one of two; the answer is said back, and asked only once', async ({ page }) => {
  await openAt(page, '2026-12-26T09:00:00+01:00', null);
  await question(page).getByRole('button', { name: 'Yes' }).click();
  await expect(question(page).getByRole('heading', { level: 2 })).toHaveText('When did you start?');
  await expect(question(page).getByText('Pick the weekend you shopped and cooked for the first time.')).toBeVisible();
  expect(await answers(page)).toEqual(['This weekend, 26 and 27 December', '19 and 20 December', 'Go back']);
  await question(page).getByRole('button', { name: is('19 and 20 December') }).click();
  await expect(status(page)).toHaveText(is('Saved: 19 and 20 December. Your food started on Monday 21 December.'));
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

test('"Yes" in the middle of the start weekend: this weekend gives its two trips, not a week that is over', async ({ page }) => {
  await openAt(page, '2027-01-02T15:00:00+01:00', null);
  await question(page).getByRole('button', { name: 'Yes' }).click();
  await question(page).getByRole('button', { name: /^This weekend/ }).click();
  await expect(status(page)).toHaveText(is('Saved: 2 and 3 January. Your food starts on Monday 4 January.'));
  await expect(page.getByTestId('trip-1')).toBeVisible();
});

test('"Yes" later on: the weekends newest first, at most 6, then "Before that"', async ({ page }) => {
  await openAt(page, '2027-01-06T09:00:00+01:00', null);
  await question(page).getByRole('button', { name: 'Yes' }).click();
  expect(await answers(page)).toEqual(['2 and 3 January', '26 and 27 December', '19 and 20 December', 'Go back']);
  // "Go back" goes to the first question, and nothing is saved.
  await question(page).getByRole('button', { name: 'Go back' }).click();
  await expect(question(page).getByRole('heading', { level: 2 })).toHaveText(F.question);
  await laterAt(page, '2027-02-03T09:00:00+01:00');
  await question(page).getByRole('button', { name: 'Yes' }).click();
  expect(await answers(page)).toEqual(['30 and 31 January', '23 and 24 January', '16 and 17 January', '9 and 10 January', '2 and 3 January', '26 and 27 December', 'Before that', 'Go back']);
  await question(page).getByRole('button', { name: 'Before that' }).click();
  await expect(status(page)).toHaveText(is('Saved: before 26 and 27 December. The app counts from Monday 21 December.'));
  await expect(page.getByText(is('Week 7 of 26, food week A'))).toBeVisible();
});

test('"Not yet" asks which weekend: this weekend by name, 6 in all, and the plan\'s line about a good weekend', async ({ page }) => {
  await openAt(page, '2026-12-26T09:00:00+01:00', null);
  await question(page).getByRole('button', { name: 'Not yet' }).click();
  await expect(question(page).getByRole('heading', { level: 2 })).toHaveText(F.chooseWeekend);
  await expect(question(page).getByText(F.weekendHelp)).toBeVisible();
  expect(await answers(page)).toEqual(['This weekend, 26 and 27 December', '2 and 3 January', '9 and 10 January', '16 and 17 January', '23 and 24 January', '30 and 31 January', "I don't know yet", 'Go back']);
  await question(page).getByRole('button', { name: /^This weekend/ }).click();
  await expect(status(page)).toHaveText(is('Saved: 26 and 27 December. Your food starts on Monday 28 December.'));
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

test('"I don\'t know yet": This week says so and offers the choice; Shopping list asks for the weekend, and neither offers that answer again', async ({ page }) => {
  await openAt(page, '2026-12-30T09:00:00+01:00', null);
  await question(page).getByRole('button', { name: 'Not yet' }).click();
  await question(page).getByRole('button', { name: "I don't know yet" }).click();
  await expect(status(page)).toHaveText('Saved. Choose your weekend when you know it.');
  await expect(page.getByText('You have not chosen a start weekend yet. Until you start, eat normal meals.')).toBeVisible();
  const weekends = ['2 and 3 January', '9 and 10 January', '16 and 17 January', '23 and 24 January', '30 and 31 January', '6 and 7 February'];
  await tab(page, 'Shopping list').click();
  await expect(question(page).getByRole('heading', { level: 2 })).toHaveText(F.chooseWeekend);
  await expect(question(page).getByText('There is no list yet. It comes when you choose your start weekend.')).toBeVisible();
  expect(await answers(page)).toEqual(weekends);
  await expect(page.locator(SHOPS)).toHaveCount(0);
  await tab(page, 'This week').click();
  await page.getByRole('button', { name: 'Choose my start weekend' }).click();
  await expect(question(page).getByText(F.weekendHelp)).toBeVisible();
  expect(await answers(page)).toEqual([...weekends, 'Go back']);
  await question(page).getByRole('button', { name: '9 and 10 January' }).click();
  await expect(status(page)).toHaveText(is('Saved: 9 and 10 January. Your food starts on Monday 11 January.'));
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
  await question(page).getByRole('button', { name: is('2 and 3 January') }).click();
  await expect(status(page)).toHaveText(is('Saved: 2 and 3 January. Your food started on Monday 4 January.'));
});

test('without a weekend, the Shopping list takes the answer too and shows the trips at once', async ({ page }) => {
  await openAt(page, '2026-12-30T09:00:00+01:00', 'later');
  await tab(page, 'Shopping list').click();
  await question(page).getByRole('button', { name: is('2 and 3 January') }).click();
  await expect(status(page)).toHaveText(is('Saved: 2 and 3 January. Your food starts on Monday 4 January.'));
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

test('a weekend that is moved after shopping for it: the saved line says that the list is a new one', async ({ page }) => {
  const NEW = ' The shopping list is a new one. Use first what you already bought.';
  await openAt(page, '2027-01-04T09:00:00+01:00', '2027-01-04');
  const move = async (weekend: string) => {
    await page.getByRole('button', { name: /^(I did not start yet|Change my start weekend|Choose my start weekend)$/ }).click();
    await question(page).getByRole('button', { name: is(weekend) }).click();
  };
  // Nothing was ticked: nothing to say about it.
  await move('9 and 10 January');
  await expect(status(page)).toHaveText(is('Saved: 9 and 10 January. Your food starts on Monday 11 January.'));
  await idbPut(page, 'shopTicks', { key: '2027-01-04|first-2', grams: { agg: 600 } });
  await move('16 and 17 January');
  await expect(status(page)).toHaveText(is(`Saved: 16 and 17 January. Your food starts on Monday 18 January.${NEW}`));
  // Also with "I don't know yet" in between; and not for the list that was ticked itself.
  await move("I don't know yet");
  await expect(status(page)).toHaveText('Saved. Choose your weekend when you know it.');
  await move('9 and 10 January');
  await expect(status(page)).toHaveText(is(`Saved: 9 and 10 January. Your food starts on Monday 11 January.${NEW}`));
  await idbPutAll(page, 'shopTicks', [[{ key: '2027-01-04|first-2', grams: {} }], [{ key: '2027-01-11|first-1', grams: { lok: 450 } }]]);
  await page.getByRole('button', { name: 'Change my start weekend' }).click();
  await question(page).getByRole('button', { name: is('9 and 10 January') }).click();
  await expect(status(page)).toHaveText(is('Saved: 9 and 10 January. Your food starts on Monday 11 January.'));
});

// ---------- before the food ----------

test('before the start weekend: today first, then when it starts, how to change it and what to get, then the other days', async ({ page }) => {
  await openAt(page, '2026-12-30T09:00:00+01:00', '2027-01-11'); // Wednesday, the weekend after next
  expect(await blocks(page)).toEqual([
    'This week',
    'Today, Wednesday 30 DecemberRest day',
    'Your food starts on Monday 11 January. Eat normal meals until dinner on Sunday 10 January.',
    'You shop and cook on 9 and 10 January.',
    'Change my start weekend',
    `Before you startBefore Sunday 10 January, get ${things('sun')}.Before Monday 11 January, get ${things('mon')}.Before Wednesday 13 January, get ${things('wed')}.`,
    'Thursday 31 DecemberGym: Push',
    'Friday 1 JanuaryGym: Pull',
    'Saturday 2 JanuaryGym: Legs',
    'Sunday 3 JanuaryRest day',
  ]);
  for (const id of ['meal-breakfast', 'meal-lunch', 'box-label', 'thaw', 'day-total', 'trip-1']) await expect(page.getByTestId(id), id).toHaveCount(0);
  await expect(page.locator('[data-testid^="cook-"]')).toHaveCount(0);
  // Nothing to open: a day with only the gym is not a button.
  await expect(page.getByTestId('day').getByRole('button')).toHaveCount(0);
});

test('without a weekend: today, then the choice, and what to get before the first Sunday, Monday and Wednesday', async ({ page }) => {
  await openAt(page, '2027-01-07T09:00:00+01:00', 'later'); // a Thursday
  expect(await blocks(page)).toEqual([
    'This week',
    'Today, Thursday 7 JanuaryGym: Push',
    'You have not chosen a start weekend yet. Until you start, eat normal meals.',
    'Choose my start weekend',
    `Before you startBefore the first Sunday, get ${things('sun')}.Before the first Monday, get ${things('mon')}.Before the first Wednesday, get ${things('wed')}.`,
    'Friday 8 JanuaryGym: Pull',
    'Saturday 9 JanuaryGym: Legs',
    'Sunday 10 JanuaryRest day',
  ]);
});

test('the sentence about the start is the same on every day before it', async ({ page }) => {
  await openAt(page, '2026-12-26T09:00:00+01:00', '2027-01-11');
  for (const date of ['2026-12-26', '2026-12-28', '2027-01-01', '2027-01-07', '2027-01-09', '2027-01-10']) {
    await laterAt(page, `${date}T09:00:00+01:00`);
    await expect(page.getByTestId('food-lead'), date).toHaveText(is('Your food starts on Monday 11 January. Eat normal meals until dinner on Sunday 10 January.'));
  }
  await laterAt(page, '2027-01-11T09:00:00+01:00');
  await expect(today(page).getByTestId('meal-breakfast')).toBeVisible();
  await expect(page.getByTestId('food-lead')).toHaveCount(0);
});

test('the week of the start weekend: Saturday and Sunday can be opened, with their jobs in the row; the list opens only from the day itself', async ({ page }) => {
  await openAt(page, '2026-12-30T09:00:00+01:00', '2027-01-04');
  expect(await shown(page.getByTestId('day').locator('.day-toggle-sub'))).toEqual(['Shop: trip 1, Gym: Legs', 'Shop: trip 2, Cook evening']);
  await page.getByRole('button', { name: has('Saturday 2 January') }).click();
  await expect(page.getByTestId('trip-1')).toBeVisible();
  await page.getByRole('button', { name: has('Sunday 3 January') }).click();
  await expect(page.getByTestId('trip-2')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open the shopping list' })).toHaveCount(0);
  // A day that is not today never says "today", "tonight", "tomorrow" or "yesterday" about itself.
  const sunday = page.getByTestId('day').filter({ has: page.getByTestId('trip-2') });
  await expect(sunday.getByTestId('cook-A-sun1')).toContainText(/^Cook on Sunday evening: Sunday pot 1/);
  await expect(sunday.getByTestId('meal-dinner').getByTestId('box-label')).toHaveText(is('Cook it that evening. Box 1 of 3, Sunday pot 1'));
  await expect(sunday.getByText('Make on Sunday evening: breakfast for Monday')).toBeVisible();
  await expect(sunday.getByText(/\b(today|tonight|tomorrow|yesterday)\b/i)).toHaveCount(0);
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
  await expect(page.getByText("This is your first week with the plan's food.")).toBeVisible();
  await expect(page.getByRole('button', { name: 'I did not start yet' })).toHaveCount(0);
  await openAt(page, '2027-01-01T09:00:00+01:00', '2027-01-18');
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.getByTestId('food-lead')).toHaveText(is('Your food starts on Monday 18 January. Eat normal meals until dinner on Sunday 17 January.'));
  await expect(page.getByTestId('day')).toHaveCount(7);
  await expect(page.getByTestId('meal-breakfast')).toHaveCount(0);
});

// ---------- the start weekend ----------

test('start Saturday: trip 1 with the button to its list first, then its weight and what to do at home; the days come before "Before you start"', async ({ page }) => {
  await openAt(page, '2027-01-02T09:00:00+01:00', '2027-01-04'); // Week A
  const [trip1] = plan.shopping.firstShops.A.parts;
  const day = today(page);
  await expect(day.getByRole('heading', { level: 2 })).toHaveText(is('Today, Saturday 2 January'));
  // The shop comes first: it is what the day is about.
  expect(await shown(day.locator('.badge'))).toEqual(['Shop: trip 1', 'Gym: Legs']);
  expect(await shown(day.getByTestId('trip-1').locator('> *'))).toEqual(['First shop, trip 1', 'Open the shopping list', 'About 8,5 kg of food.', 'When you are home', trip1!.atHome]);
  // The trip, then what to eat until the first dinner.
  expect((await shown(day.locator('.day-body > *'))).at(-1)).toBe('Your food starts on Monday 4 January. Eat normal meals until dinner on Sunday 3 January.');
  await expect(page.getByText(/You shop and cook on/)).toHaveCount(0);
  expect((await blocks(page)).slice(2).map((t) => t.slice(0, 24))).toEqual(['Today, Saturday 2 Januar', 'Sunday 3 JanuaryShop: tr', 'Before you startBefore S', 'Change my start weekend']);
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
  const trip2 = plan.shopping.firstShops.B.parts[1]!;
  const day = today(page);
  expect(await shown(day.locator('.badge'))).toEqual(['Shop: trip 2', 'Cook evening']);
  expect(await shown(day.getByTestId('trip-2').locator('> *'))).toEqual([
    'First shop, trip 2',
    'Open the shopping list',
    `About ${String(trip2.kg.toFixed(1)).replace('.', ',')} kg of food.`,
    'No trip 1 yesterday? Do both today. The Shopping list has both.',
    trip2.note,
    'When you are home',
    trip2.atHome,
  ]);
  const order = await ids(day.locator(':is([data-testid=trip-2], [data-testid=food-lead], [data-testid^="cook-"], [data-testid^="meal-"]:not([data-testid=meal-name]))'));
  expect(order).toEqual(['trip-2', 'food-lead', 'cook-B-sun1', 'cook-B-sun2', 'meal-dinner', 'meal-evening', 'meal-breakfast']);
  await expect(day.getByTestId('cook-B-sun1')).toContainText(/^Cook tonight: Sunday pot 1/);
  await expect(day.getByTestId('meal-dinner').getByTestId('box-label')).toHaveText(is('Cook it tonight. Box 1 of 3, Sunday pot 1'));
  await expect(day.getByTestId('meal-breakfast')).toContainText(/^Make tonight: breakfast for Monday/);
  await day.getByTestId('meal-breakfast').getByRole('button', { name: /Show the steps/ }).click();
  expect(await shown(day.getByTestId('meal-breakfast').locator('ol.steps li'))).toEqual(plan.quickMeals.find((q) => q.recipeId === 'overnight-oats-banana')!.steps);
  await day.getByTestId('cook-B-sun1').getByRole('button', { name: /Show the cooking steps/ }).click();
  expect(await shown(day.getByTestId('cook-B-sun1').locator('ol.steps li'))).toEqual(plan.weeks.B.pots.find((p) => p.id === 'B-sun1')!.steps);
  // The things to get are still there: the evening needs them.
  expect((await shown(page.getByTestId('before-you-start').locator('li')))[0]).toBe(`Before Sunday 27 December, get ${things('sun')}.`);
});

// ---------- the first food week, and a start that did not happen ----------

test('the first food week: it says so, and the next thing to get stands in today until its day is over', async ({ page }) => {
  await openAt(page, '2027-01-04T07:00:00+01:00', '2027-01-04');
  await expect(page.getByText(is('Week 3 of 26, food week A'))).toBeVisible();
  await expect(page.getByText("This is your first week with the plan's food.")).toBeVisible();
  await expect(today(page).getByText('Gym: Upper')).toBeVisible();
  await expect(today(page).getByTestId('meal-lunch').getByTestId('box-label')).toHaveText(is('Box 2 of 3, Sunday pot 1'));
  await expect(page.getByTestId('before-you-start')).toHaveCount(0);
  const get = () => page.getByTestId('things-to-get').allTextContents().then((all) => all.map((t) => t.replace(/\u00A0/g, ' ')));
  const monday = `Before Monday 4 January, get ${things('mon')}.`;
  const wednesday = `Before Wednesday 6 January, get ${things('wed')}.`;
  // One at a time: the meals of the day must not wait two screens down.
  expect(await get()).toEqual([monday]);
  for (const [date, lines] of [['2027-01-05', [wednesday]], ['2027-01-06', [wednesday]], ['2027-01-07', []]] as const) {
    await laterAt(page, `${date}T07:00:00+01:00`);
    await expect(today(page).getByTestId('meal-breakfast')).toBeVisible();
    expect(await get(), date).toEqual(lines);
  }
  await laterAt(page, '2027-01-11T07:00:00+01:00');
  await expect(today(page).getByTestId('meal-breakfast')).toBeVisible();
  await expect(page.getByText("This is your first week with the plan's food.")).toHaveCount(0);
});

test('"I did not start yet" stands under the day\'s name; once a line of the two trips is ticked, it waits at the end of the week', async ({ page }) => {
  await openAt(page, '2026-12-30T09:00:00+01:00', '2026-12-28');
  const button = page.getByRole('button', { name: 'I did not start yet' });
  const first = () => button.evaluate((b) => b === document.querySelector('.day.is-today .day-body')!.firstElementChild);
  const last = () => button.evaluate((b) => b === document.querySelector('main')!.lastElementChild);
  await expect(button).toHaveCount(1);
  expect([await first(), await last()]).toEqual([true, false]);
  for (const [shop, grams, atTheEnd] of [
    ['B-2', { banan: 200 }, false], // shop 2 is this week's own shop: it says nothing about the start
    ['first-1', { lok: 450 }, true],
    ['first-1', {}, false],
    ['first-2', { agg: 600 }, true],
  ] as const) {
    await idbPut(page, 'shopTicks', { key: `2026-12-28|${shop}`, grams });
    await page.reload();
    await expect(button).toHaveCount(1);
    expect([await first(), await last()], `${shop} ${JSON.stringify(grams)}`).toEqual([!atTheEnd, atTheEnd]);
  }
});

test('a planned start that did not happen: another weekend, with the weights kept and the new first shop unticked', async ({ page }) => {
  await openAt(page, '2026-12-30T09:00:00+01:00', '2026-12-28');
  await idbPutAll(page, 'weights', [[{ date: '2026-12-29', kg: 80.1 }]]);
  await idbPut(page, 'shopTicks', { key: '2026-12-28|first-1', grams: { lok: 450 } });
  const button = page.getByRole('button', { name: 'I did not start yet' });
  await button.click();
  await expect(question(page).getByRole('heading', { level: 2 })).toHaveText(F.chooseWeekend);
  await question(page).getByRole('button', { name: 'Go back' }).click();
  await expect(today(page).getByTestId('meal-breakfast')).toBeVisible();
  await button.click();
  await question(page).getByRole('button', { name: '2 and 3 January' }).click();
  await expect(status(page)).toHaveText(has('Saved: 2 and 3 January. Your food starts on Monday 4 January.'));
  await expect(today(page).getByTestId('meal-breakfast')).toHaveCount(0);
  await expect(page.getByTestId('before-you-start')).toBeVisible();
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
  await question(page).getByRole('button', { name: is('19 and 20 December') }).click();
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
