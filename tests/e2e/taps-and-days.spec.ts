import { test, expect, type Page } from '@playwright/test';
import { answers, has, is, openAt, plan, question, tab, today } from './helpers';

/** What a shaky thumb, a phone that stays on for days, and a full phone do to the screen. */
test.use({ viewport: { width: 360, height: 780 } });

const F = plan.foodStart;
const h1 = (page: Page) => page.getByRole('heading', { level: 1 });
const saved = (page: Page) => page.getByRole('status').filter({ hasText: 'Saved' });

// ---------- double taps ----------

/**
 * Taps a button of the screen, and counts the controls a second tap could hit: right after the first
 * tap, and a moment later. The whole screen counts, not only the place under the thumb, so the test
 * does not depend on what the layout brings there.
 */
function hitsAfterTap(page: Page, selector: string, text: string): Promise<[soon: number, later: number]> {
  return page.evaluate(
    async ([selector, text]) => {
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      const clean = (e: Element) => e.textContent!.replace(/\u00AD/g, '').replace(/\u00A0/g, ' ').trim();
      const hits = () =>
        [...document.querySelectorAll('main :is(button, label, summary, input)')].filter((control) => {
          const r = control.getBoundingClientRect();
          const under = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return under !== null && control.contains(under);
        }).length;
      const screen = () => `${scrollY} ${document.querySelector('main')!.innerHTML}`;
      const before = screen();
      [...document.querySelectorAll<HTMLElement>(selector)].find((b) => clean(b) === text)!.click();
      for (let i = 0; i < 100 && screen() === before; i++) await wait(5);
      await wait(50);
      const soon = hits();
      await wait(600);
      return [soon, hits()] as [number, number];
    },
    [selector, text] as const,
  );
}

test('the second half of a double tap presses nothing on the screen the first half opened', async ({ page }) => {
  const expectNothingAtOnce = async (text: string, selector = 'main button') => {
    await expect(page.locator(selector, { hasText: is(text) })).toBeVisible();
    await expect(page.locator('main'), `the pause before "${text}" is over`).toHaveCSS('pointer-events', 'auto');
    const [soon, later] = await hitsAfterTap(page, selector, text);
    expect(soon, `right after "${text}"`).toBe(0);
    expect(later, `a moment after "${text}"`).toBeGreaterThan(0);
  };
  // Every way into the question, from one question to the next, and out of it.
  await openAt(page, '2026-12-30T09:00:00+01:00', '2027-01-04');
  await expectNothingAtOnce('Change my start weekend');
  await expectNothingAtOnce('Go back');
  await tab(page, 'Settings').click();
  await expectNothingAtOnce('Change my food start');
  await expectNothingAtOnce('Yes');
  await expectNothingAtOnce('19 and 20 December');
  await openAt(page, '2026-12-30T09:00:00+01:00', '2026-12-28');
  await expectNothingAtOnce('I did not start yet');
  await openAt(page, '2026-12-30T09:00:00+01:00', 'later');
  await expectNothingAtOnce('Choose my start weekend');
  // Onto a list, where a tap would tick a food.
  await expectNothingAtOnce('Shopping list', 'nav button');
  await expectNothingAtOnce('2 and 3 January');
  await openAt(page, '2027-01-02T09:00:00+01:00', '2027-01-04');
  await expectNothingAtOnce('Open the shopping list');
  await openAt(page, '2027-01-03T09:00:00+01:00', '2027-01-04');
  await tab(page, 'Shopping list').click();
  await expectNothingAtOnce('Go to trip 1');
});

test('a real double tap on "Yes" opens the next question and answers nothing', async ({ page }) => {
  await openAt(page, '2027-01-06T09:00:00+01:00', null);
  await question(page).getByRole('button', { name: 'Yes' }).dblclick();
  await expect(question(page).getByRole('heading', { level: 2 })).toHaveText('When did you start?');
  // After that moment the answers work.
  await question(page).getByRole('button', { name: is('2 and 3 January') }).click();
  await expect(saved(page)).toHaveText(is('Saved: 2 and 3 January. Your food started on Monday 4 January.'));
});

// ---------- the app stays open, and another day comes ----------

/** The phone comes back to the front at that time; the app was never closed. */
async function comeBack(page: Page, when: string) {
  await page.clock.setFixedTime(new Date(when));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator(`main[data-today="${when.slice(0, 10)}"]`)).toBeVisible();
}

test('the "Saved" line stays for the day of the answer, and is gone on the next one', async ({ page }) => {
  await openAt(page, '2026-12-30T09:00:00+01:00', '2027-01-04');
  await page.getByRole('button', { name: 'Change my start weekend' }).click();
  await question(page).getByRole('button', { name: is('9 and 10 January') }).click();
  await expect(saved(page)).toBeVisible();
  await comeBack(page, '2026-12-30T21:00:00+01:00');
  await expect(saved(page)).toBeVisible();
  await comeBack(page, '2026-12-31T07:00:00+01:00');
  await expect(saved(page)).toHaveCount(0);
  await expect(today(page)).toHaveText(has('Today, Thursday 31 December'));
});

test('an open question about a change closes when another day has come; the first question starts again', async ({ page }) => {
  await openAt(page, '2026-12-30T09:00:00+01:00', '2026-12-28');
  await page.getByRole('button', { name: 'I did not start yet' }).click();
  await comeBack(page, '2026-12-30T21:00:00+01:00');
  await expect(question(page)).toBeVisible();
  await comeBack(page, '2026-12-31T07:00:00+01:00');
  await expect(question(page)).toHaveCount(0);
  await expect(today(page).getByTestId('meal-breakfast')).toBeVisible();
  // Never answered: the question stays, from its beginning.
  await openAt(page, '2026-12-30T09:00:00+01:00', null);
  await question(page).getByRole('button', { name: 'Not yet' }).click();
  await expect(question(page).getByRole('heading', { level: 2 })).toHaveText(F.chooseWeekend);
  await comeBack(page, '2026-12-31T07:00:00+01:00');
  await expect(question(page).getByRole('heading', { level: 2 })).toHaveText(F.question);
  expect(await answers(page)).toEqual([F.choices.started, F.choices.notStarted]);
});

test('an answer after midnight, with the app still open: the screen after it is the new day', async ({ page }) => {
  await openAt(page, '2027-01-03T23:58:00+01:00', null);
  await question(page).getByRole('button', { name: 'Not yet' }).click();
  await page.clock.setFixedTime(new Date('2027-01-04T00:02:00+01:00'));
  await question(page).getByRole('button', { name: is('This weekend, 2 and 3 January') }).click();
  await expect(saved(page)).toHaveText(is('Saved: 2 and 3 January. Your food started on Monday 4 January.'));
  await expect(today(page)).toHaveText(has('Today, Monday 4 January'));
  await expect(today(page).getByTestId('meal-breakfast')).toBeVisible();
});

test('another day starts at the top with today, wherever the app was left', async ({ page }) => {
  // The end of trip 1 on Saturday; on Sunday trip 2 is next.
  await openAt(page, '2026-12-26T16:00:00+01:00', '2026-12-28');
  await tab(page, 'Shopping list').click();
  await expect(page.getByTestId('shop-line').first()).toBeVisible();
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const place = await page.evaluate(() => scrollY);
  expect(place).toBeGreaterThan(1000);
  await comeBack(page, '2026-12-26T19:00:00+01:00'); // the same day: the place stays
  expect(await page.evaluate(() => scrollY)).toBe(place);
  await comeBack(page, '2026-12-27T09:00:00+01:00');
  await expect(h1(page)).toHaveText('This week');
  await expect(today(page)).toHaveText(has('Today, Sunday 27 December'));
  expect(await page.evaluate(() => scrollY)).toBe(0);
  // "Next week" on Sunday evening is this week on Monday: its button for a start that did not happen comes first.
  await page.getByRole('button', { name: 'Next week' }).click();
  await comeBack(page, '2026-12-28T07:00:00+01:00');
  await expect(today(page)).toHaveText(has('Today, Monday 28 December'));
  await expect(today(page).locator('.day-body > *').first()).toHaveText('I did not start yet');
});

test.describe('a phone that holds no files of the app (a private window)', () => {
  test.use({ serviceWorkers: 'block' });
  test('another day without internet: the app stays, and shows that day', async ({ page, context }) => {
    await openAt(page, '2027-01-15T20:00:00+01:00', '2026-12-28');
    await context.setOffline(true);
    await comeBack(page, '2027-01-16T08:00:00+01:00');
    await expect(today(page)).toHaveText(has('Today, Saturday 16 January'));
  });
});

test('"Next week" is a look ahead: another day and a new answer show this week again', async ({ page }) => {
  await openAt(page, '2027-01-08T09:00:00+01:00', '2026-12-28'); // Friday
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(h1(page)).toHaveText('Next week');
  await comeBack(page, '2027-01-08T21:00:00+01:00');
  await expect(h1(page)).toHaveText('Next week');
  await comeBack(page, '2027-01-09T09:00:00+01:00');
  await expect(h1(page)).toHaveText('This week');
  await expect(page.getByText(is('Week 3 of 26, food week A'))).toBeVisible();
  await page.getByRole('button', { name: 'Next week' }).click();
  await tab(page, 'Settings').click();
  await page.getByRole('button', { name: 'Change my food start' }).click();
  await question(page).getByRole('button', { name: 'Yes' }).click();
  await question(page).getByRole('button', { name: is('26 and 27 December') }).click();
  await expect(saved(page)).toBeVisible();
  await tab(page, 'This week').click();
  await expect(h1(page)).toHaveText('This week');
});

// ---------- a phone that cannot save ----------

test('an answer that cannot be saved says so, and the question stays', async ({ page }) => {
  await openAt(page, '2026-12-30T09:00:00+01:00', null);
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await question(page).getByRole('button', { name: 'Yes' }).click();
  await question(page).getByRole('button', { name: is('19 and 20 December') }).click();
  await expect(page.getByRole('alert')).toHaveText('The app could not open its storage on this phone. Close the app and open it again.');
  await expect(question(page)).toBeVisible();
  await expect(saved(page)).toHaveCount(0);
});
