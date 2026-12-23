import { test, expect, type Page } from '@playwright/test';
import { idbPut, idbPutAll, is, laterAt, openAt, plan, question, shown, tab, today } from './helpers';

test.use({ viewport: { width: 360, height: 780 } });

const F = plan.foodStart;
/** One weigh-in every day of plan week w (1 = Mon 21 Dec 2026). */
const week = (w: number, kg: number): [unknown][] =>
  Array.from({ length: 7 }, (_, i) => [{ date: new Date(Date.UTC(2026, 11, 21 + (w - 1) * 7 + i)).toISOString().slice(0, 10), kg }]);
const latest = (page: Page) => page.getByTestId('check-latest');
const counting = (page: Page) => page.getByTestId('first-counting');
/** The right-hand side of the list of all checks. */
const allChecks = async (page: Page) => {
  await page.getByText('All 13 checks').click();
  return shown(page.getByTestId('all-checks').locator('.amount'));
};

// ---------- weigh-ins ----------

test('typing "79,4" and saving shows 79,4 kg; "abc" shows an error and saves nothing', async ({ page }) => {
  await openAt(page, '2026-12-28T08:00:00+01:00', null); // Progress works without an answer
  await tab(page, 'Progress').click();
  await page.getByLabel('Weight in kg').fill('abc');
  await page.getByRole('button', { name: 'Save weight' }).click();
  await expect(page.getByRole('alert')).toContainText('Type your weight as a number');
  await expect(page.getByTestId('weigh-ins')).toHaveCount(0);
  await page.getByLabel('Weight in kg').fill('79,4');
  await page.getByRole('button', { name: 'Save weight' }).click();
  await expect(page.getByTestId('weigh-ins')).toContainText('79,4 kg');
});

test('a weigh-in in an app that stayed open overnight is saved on the new day', async ({ page }) => {
  await openAt(page, '2026-12-28T07:00:00+01:00');
  await tab(page, 'Progress').click();
  await page.getByLabel('Weight in kg').fill('79,4');
  await page.getByRole('button', { name: 'Save weight' }).click();
  await expect(page.getByTestId('weigh-ins')).toContainText('79,4 kg');
  await page.clock.setFixedTime(new Date('2026-12-29T07:00:00+01:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('main[data-today="2026-12-29"]')).toBeVisible();
  await tab(page, 'Progress').click();
  await page.getByLabel('Weight in kg').fill('79,2');
  await page.getByRole('button', { name: 'Save weight' }).click();
  await expect(page.getByTestId('weigh-ins')).toContainText('Tue 29 Dec');
  await expect(page.getByTestId('weigh-ins')).toContainText('Mon 28 Dec');
});

// ---------- which check counts ----------

test('food from 21 or 28 December: check 2 is the first that counts, without a reason', async ({ page }) => {
  for (const start of ['2026-12-21', '2026-12-28']) {
    await openAt(page, '2026-12-30T09:00:00+01:00', start);
    await tab(page, 'Progress').click();
    expect(await shown(counting(page).locator('p'))).toEqual(['The first check that counts is check 2, Sunday 17 January.']);
    expect(await allChecks(page)).toEqual(['information only', ...Array(12).fill('coming')]);
  }
});

test('food from 11 January: check 3 is the first that counts, with the plan\'s reason; the list and the next check say it too', async ({ page }) => {
  await openAt(page, '2027-01-12T09:00:00+01:00', '2027-01-11');
  await tab(page, 'Progress').click();
  expect(await shown(counting(page).locator('p'))).toEqual(['The first check that counts is check 3, Sunday 31 January.', F.checks]);
  await expect(page.getByText(is('Next check: Sunday 17 January, after the weigh-in, with photos and waist. Information only.'))).toBeVisible();
  expect((await allChecks(page)).slice(1)).toEqual(['information only', ...Array(11).fill('coming')]);
});

test('once the first check that counts is behind, the line about it is gone', async ({ page }) => {
  await openAt(page, '2027-02-01T09:00:00+01:00', '2027-01-11');
  await tab(page, 'Progress').click();
  await expect(latest(page)).toBeVisible();
  await expect(counting(page)).toHaveCount(0);
});

test('without a start no check counts, and Progress says what is missing', async ({ page }) => {
  await openAt(page, '2026-12-30T09:00:00+01:00', null);
  await tab(page, 'Progress').click();
  expect(await shown(counting(page).locator('p'))).toEqual(["No check counts yet. First say on This week if you cook the plan's food.", F.checks]);
  expect(await allChecks(page)).toEqual(Array(13).fill('information only'));
  await openAt(page, '2026-12-30T09:00:00+01:00', 'later');
  await tab(page, 'Progress').click();
  expect(await shown(counting(page).locator('p'))).toEqual(['No check counts yet: your food has not started.', F.checks]);
  // With no start weekend left nothing is still to come, so no "yet".
  await openAt(page, '2027-06-14T09:00:00+02:00', 'later');
  await tab(page, 'Progress').click();
  expect(await shown(counting(page).locator('p'))).toEqual(['No check counts: your food has not started.', F.checks]);
});

test('food from 7 or 14 June: no check is left that counts', async ({ page }) => {
  for (const start of ['2027-06-07', '2027-06-14']) {
    await openAt(page, '2027-06-15T09:00:00+02:00', start);
    await tab(page, 'Progress').click();
    expect(await shown(counting(page).locator('p'))).toEqual(['No check counts any more. The last one, Sunday 20 June, still has your first week of plan food in it.', F.checks]);
  }
});

test('a big loss in the first food week is information only: no "eat more"; the next check can say it', async ({ page }) => {
  await openAt(page, '2027-01-17T10:00:00+01:00', '2027-01-11');
  await idbPutAll(page, 'weights', [...week(3, 82), ...week(4, 80)]);
  await laterAt(page, '2027-01-17T10:30:00+01:00');
  await tab(page, 'Progress').click();
  await expect(latest(page)).toContainText('You lost 2,00 kg a week. Information only: nothing changes.');
  await expect(page.getByRole('button', { name: /^Apply/ })).toHaveCount(0);
  await idbPutAll(page, 'weights', [...week(5, 79.5), ...week(6, 78)]);
  await laterAt(page, '2027-01-31T10:30:00+01:00');
  await tab(page, 'Progress').click();
  await expect(latest(page)).toContainText('You lost 1,50 kg a week. Over 1,2 kg a week, so one check is enough: eat more, step 1, from Monday 1 February.');
});

test('a check without enough weigh-ins: nothing changes; only a counting check starts its count again', async ({ page }) => {
  const INFORMATION_ONLY = 'No result: too few weigh-ins. It was information only, so nothing changes.';
  await openAt(page, '2027-01-03T10:00:00+01:00'); // check 1, information only
  await tab(page, 'Progress').click();
  await expect(latest(page)).toContainText(INFORMATION_ONLY);
  await laterAt(page, '2027-01-17T10:00:00+01:00'); // check 2 counts for food from 21 December
  await tab(page, 'Progress').click();
  await expect(latest(page)).toContainText('Not enough weigh-ins: each of the two weeks needs at least 4. Nothing changes, and the count of low checks starts again.');
  await openAt(page, '2027-01-17T10:00:00+01:00', '2027-01-11'); // but not for food from 11 January
  await tab(page, 'Progress').click();
  await expect(latest(page)).toContainText(INFORMATION_ONLY);
});

test('a change that is already applied stays when the food start moves later, and the check says so', async ({ page }) => {
  await openAt(page, '2027-01-17T10:00:00+01:00');
  await idbPutAll(page, 'weights', [...week(3, 81.5), ...week(4, 80)]);
  await laterAt(page, '2027-01-17T10:30:00+01:00');
  await tab(page, 'Progress').click();
  await page.getByRole('button', { name: 'Apply: eat more, step 1' }).click();
  await expect(page.getByTestId('steps-in-use')).toBeVisible();
  await tab(page, 'Settings').click();
  await page.getByRole('button', { name: 'Change my food start' }).click();
  await question(page).getByRole('button', { name: 'Yes' }).click();
  await question(page).getByRole('button', { name: is('9 and 10 January') }).click();
  await tab(page, 'Progress').click();
  await expect(latest(page)).toContainText('You lost 1,50 kg a week. Information only: nothing changes.');
  await expect(latest(page)).toContainText('The change you applied at this check stays: eat more, step 1.');
  await expect(page.getByTestId('steps-in-use')).toContainText('Eat more, step 1');
});

test('a change in use is never called "nothing changes yet" alone, also when its check still counts', async ({ page }) => {
  await openAt(page, '2027-01-31T09:00:00+01:00'); // check 3: the second low one, for food from 21 December
  await idbPutAll(page, 'weights', ([[1, 80], [2, 79.5], [3, 79.4], [4, 79.3], [5, 79.25], [6, 79.15]] as const).flatMap(([w, kg]) => week(w, kg)));
  await laterAt(page, '2027-01-31T09:30:00+01:00');
  await tab(page, 'Progress').click();
  await page.getByRole('button', { name: 'Apply: eat less, step 1' }).click();
  await expect(page.getByTestId('steps-in-use')).toBeVisible();
  // As the rule asked for it: no more to say.
  await tab(page, 'Settings').click();
  await tab(page, 'Progress').click();
  await expect(latest(page)).toContainText('You applied this change.');
  // The start is put right to a week later: check 2 is information only now, so check 3 is the first low one.
  await tab(page, 'Settings').click();
  await page.getByRole('button', { name: 'Change my food start' }).click();
  await question(page).getByRole('button', { name: 'Yes' }).click();
  await question(page).getByRole('button', { name: is('2 and 3 January') }).click();
  await tab(page, 'Progress').click();
  await expect(latest(page)).toContainText('The first low check: nothing changes yet.');
  await expect(latest(page)).toContainText('The change you applied at this check stays: eat less, step 1.');
  await expect(latest(page)).not.toContainText('You applied this change.');
  await expect(page.getByRole('button', { name: 'Undo: eat less, step 1' })).toBeVisible();
});

// ---------- apply and undo ----------

test('check 1 is information only', async ({ page }) => {
  await openAt(page, '2027-01-03T09:00:00+01:00');
  await idbPutAll(page, 'weights', [...week(1, 80), ...week(2, 79.5)]);
  await laterAt(page, '2027-01-03T09:30:00+01:00');
  await tab(page, 'Progress').click();
  await expect(latest(page)).toContainText('Check 1, Sunday 3 January');
  await expect(latest(page)).toContainText('You lost 0,50 kg a week. Information only: nothing changes.');
  await expect(page.getByRole('button', { name: /^Apply/ })).toHaveCount(0);
});

test('two low checks: Apply eat less step 1, the meals and targets change from Monday, and Undo takes it away', async ({ page }) => {
  await openAt(page, '2027-01-31T09:00:00+01:00'); // check 3
  await idbPutAll(page, 'weights', ([[1, 80], [2, 79.5], [3, 79.4], [4, 79.3], [5, 79.25], [6, 79.15]] as const).flatMap(([w, kg]) => week(w, kg)));
  await laterAt(page, '2027-01-31T09:30:00+01:00');
  await tab(page, 'Progress').click();
  await expect(latest(page)).toContainText('Two low checks in a row: eat less, step 1, from Monday 1 February.');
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
  await laterAt(page, '2027-02-01T08:00:00+01:00');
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
  await laterAt(page, '2027-02-28T10:30:00+01:00');
  await tab(page, 'Progress').click();
  await page.getByRole('button', { name: 'Undo: eat less, step 2' }).click();
  await page.getByRole('button', { name: 'Yes, take it back' }).dblclick();
  await expect(page.getByRole('status').filter({ hasText: 'Taken back' })).toBeVisible();
  await tab(page, 'Settings').click();
  await expect(page.getByTestId('targets')).toHaveText('2425 kcal and 170 g protein a day');
  // Two weeks later, check 6 is the latest: the change of check 3 is history and has no undo.
  await laterAt(page, '2027-03-14T10:00:00+01:00');
  await tab(page, 'Progress').click();
  await expect(latest(page)).toContainText('Check 6');
  await expect(page.getByRole('button', { name: /^Undo/ })).toHaveCount(0);
});
