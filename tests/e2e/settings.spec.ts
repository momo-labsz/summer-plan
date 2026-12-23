import fs from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { answers, is, laterAt, openAt, plan, question, tab, today } from './helpers';

test.use({ viewport: { width: 360, height: 780 } });

const answer = (page: Page) => page.getByTestId('food-start-answer');
const CHANGE = { name: 'Change my food start' };

test('targets are read-only, from the plan', async ({ page }) => {
  await openAt(page, '2026-12-28T08:00:00+01:00');
  await tab(page, 'Settings').click();
  await expect(page.getByTestId('targets')).toHaveText('2600 kcal and 170 g protein a day');
  // The numbers are said once; the line under them says where they come from.
  await expect(page.getByTestId('targets-why')).toHaveText("These are your plan's targets.");
  await expect(page.getByRole('textbox')).toHaveCount(0);
});

// ---------- food start ----------

test('Food start says the current answer, for every answer', async ({ page }) => {
  for (const [start, text] of [
    [null, "The app does not know yet if you cook the plan's food."],
    ['later', 'You have not chosen a start weekend yet.'],
    ['2027-01-04', 'Your food starts on Monday 4 January.'],
    ['2026-12-28', 'Your food started on Monday 28 December.'],
  ] as const) {
    await openAt(page, '2026-12-30T08:00:00+01:00', start);
    if (start === null) {
      await tab(page, 'Settings').click();
      await expect(page.getByRole('button', { name: 'Answer now' })).toBeVisible();
    } else {
      await tab(page, 'Settings').click();
      await expect(page.getByRole('button', CHANGE)).toBeVisible();
    }
    await expect(answer(page)).toHaveText(text);
  }
});

test('changing it asks the first question again, alone; "Go back" changes nothing, an answer is shown at once', async ({ page }) => {
  await openAt(page, '2026-12-30T08:00:00+01:00', '2026-12-28');
  await tab(page, 'Settings').click();
  await page.getByRole('button', CHANGE).click();
  await expect(question(page).getByRole('heading', { level: 2 })).toHaveText(plan.foodStart.question);
  expect(await answers(page)).toEqual(['Yes', 'Not yet', 'Go back']);
  await expect(page.getByTestId('targets')).toHaveCount(0);
  await question(page).getByRole('button', { name: 'Go back' }).click();
  await expect(answer(page)).toHaveText('Your food started on Monday 28 December.');
  await page.getByRole('button', CHANGE).click();
  await question(page).getByRole('button', { name: 'Not yet' }).click();
  await question(page).getByRole('button', { name: is('9 and 10 January') }).click();
  await expect(page.getByRole('status')).toHaveText('Saved: 9 and 10 January. Your food starts on Monday 11 January.');
  await expect(answer(page)).toHaveText('Your food starts on Monday 11 January.');
  await tab(page, 'This week').click();
  await expect(page.getByTestId('before-you-start')).toBeVisible();
});

test('another tab closes an open question without a change', async ({ page }) => {
  await openAt(page, '2026-12-30T08:00:00+01:00', '2026-12-28');
  await tab(page, 'Settings').click();
  await page.getByRole('button', CHANGE).click();
  await tab(page, 'This week').click();
  await expect(question(page)).toHaveCount(0);
  await expect(today(page).getByTestId('meal-breakfast')).toBeVisible();
});

// ---------- backup ----------

async function openBackup(page: Page, file: string) {
  await tab(page, 'Settings').click();
  await page.locator('input[type=file]').setInputFiles(file);
  await page.getByRole('button', { name: 'Replace my data' }).click();
}

test('the backup file has the local date, and Settings shows the last backup', async ({ page }) => {
  await openAt(page, '2026-12-29T00:30:00+01:00'); // still the 28th in UTC
  await tab(page, 'Settings').click();
  await expect(page.getByText('No backup saved on this phone yet.')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save backup file' }).click();
  expect((await download).suggestedFilename()).toBe('summer-plan-backup-2026-12-29.json');
  await expect(page.getByText('Last backup: Tuesday 29 December')).toBeVisible();
});

test('a backup brings the food start back on another phone, and the question does not come', async ({ page, browser }, testInfo) => {
  await openAt(page, '2027-01-12T08:00:00+01:00', '2027-01-11');
  await tab(page, 'Settings').click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save backup file' }).click();
  const file = testInfo.outputPath('backup.json');
  await (await download).saveAs(file);
  const other = await (await browser.newContext({ baseURL: testInfo.project.use.baseURL, viewport: { width: 360, height: 780 } })).newPage();
  await openAt(other, '2027-01-12T08:00:00+01:00', null);
  await expect(question(other)).toBeVisible();
  await openBackup(other, file);
  await expect(other.getByRole('status')).toContainText('Backup opened');
  await expect(answer(other)).toHaveText('Your food started on Monday 11 January.');
  await tab(other, 'This week').click();
  await expect(today(other).getByTestId('meal-breakfast')).toBeVisible();
  await other.context().close();
});

test('an old version 1 backup opens: its weights are kept, and so is the phone\'s own food start', async ({ page }, testInfo) => {
  await openAt(page, '2027-01-05T08:00:00+01:00', '2027-01-04');
  const file = testInfo.outputPath('v1-backup.json');
  fs.writeFileSync(file, JSON.stringify({ version: 1, app: 'summer-plan', settings: { kcal: 2600, protein: 170, startDate: '2026-12-21' }, weights: [{ date: '2026-12-20', kg: 80.6 }], plans: [], ticks: [] }));
  await openBackup(page, file);
  await expect(page.getByRole('status')).toContainText('Backup opened');
  await expect(answer(page)).toHaveText('Your food started on Monday 4 January.');
  await tab(page, 'Progress').click();
  await expect(page.getByTestId('weigh-ins')).toContainText('80,6 kg');
});

test('a file with a food start that is no Monday is refused, and nothing changes', async ({ page }, testInfo) => {
  await openAt(page, '2027-01-05T08:00:00+01:00', '2027-01-04');
  const file = testInfo.outputPath('bad.json');
  fs.writeFileSync(file, JSON.stringify({ version: 2, app: 'summer-plan', weights: [], shopTicks: [], changes: [], foodStart: '2027-01-05' }));
  await openBackup(page, file);
  await expect(page.getByRole('status')).toHaveText('This file is not a Summer plan backup. Nothing was changed.');
  await expect(answer(page)).toHaveText('Your food started on Monday 4 January.');
  await laterAt(page, '2027-01-05T09:00:00+01:00');
  await expect(today(page).getByTestId('meal-breakfast')).toBeVisible();
});
