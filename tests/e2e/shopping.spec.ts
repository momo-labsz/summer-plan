import { test, expect, type Page } from '@playwright/test';
import { FROM_THE_START, idbPut, ids, laterAt, openAt, plan, SHOPS, shown, tab } from './helpers';

test.use({ viewport: { width: 360, height: 780 } });

const heading = (page: Page, shop: string) => page.getByTestId(`shop-${shop}`).getByRole('heading', { level: 2 });
const notes = (page: Page, shop: string) => page.getByTestId(`shop-${shop}`).getByTestId('shop-note');
const ingredients = (page: Page, shop: string) => page.getByTestId(`shop-${shop}`).locator('input[type=checkbox]').evaluateAll((els) => els.map((e) => e.getAttribute('data-ingredient')));
const OPEN = 'Before this week. Show the list';

async function shoppingAt(page: Page, when: string, foodStart: string | null = FROM_THE_START) {
  await openAt(page, when, foodStart);
  await tab(page, 'Shopping list').click();
  await expect(page.locator(SHOPS).first()).toBeVisible();
}

// ---------- the first shop ----------

test('before the start weekend: two trips, each with its day, its note, its spices and its product notes, and no week switch', async ({ page }) => {
  await shoppingAt(page, '2027-01-01T10:00:00+01:00', '2027-01-04'); // the Friday before, Week A
  const F = plan.shopping.firstShops.A;
  await expect(page.getByRole('group', { name: 'Week to show' })).toHaveCount(0);
  expect(await ids(page.locator(SHOPS))).toEqual(['shop-first-1', 'shop-first-2']);
  await expect(heading(page, 'first-1')).toHaveText(/^Trip 1, Sat 2\sJan: 0\sof 13\sin the basket$/);
  await expect(heading(page, 'first-2')).toHaveText(/^Trip 2, Sun 3\sJan: 0\sof \d+\sin the basket$/);
  for (const [i, shop] of ['first-1', 'first-2'].entries()) {
    const card = page.getByTestId(`shop-${shop}`);
    expect(await shown(notes(page, shop))).toEqual([F.parts[i]!.note]);
    expect(await ingredients(page, shop)).toEqual(F.parts[i]!.sections.flatMap((s) => s.lines.map((l) => l.ingredientId)));
    await expect(card.getByText(`Buy only what is missing: ${F.spices.join(', ')}.`)).toBeVisible();
    await expect(card.getByText(F.productNotes[0]!)).toBeVisible();
  }
  // About the first shop is closed, at the top.
  const about = page.getByTestId('about-first-shop');
  await expect(about.getByText(F.intro[0]!)).toBeHidden();
  expect((await about.boundingBox())!.y).toBeLessThan((await page.getByTestId('shop-first-1').boundingBox())!.y);
  await about.getByText('About the first shop').click();
  expect(await shown(about.locator('p'))).toEqual(F.intro);
});

test('on the start Sunday trip 2 comes first and trip 1 stays open, with the plan\'s line for a shop on Sunday only', async ({ page }) => {
  await shoppingAt(page, '2026-12-27T10:00:00+01:00', '2026-12-28'); // Week B
  expect(await ids(page.locator(SHOPS))).toEqual(['shop-first-2', 'shop-first-1']);
  for (const shop of ['first-1', 'first-2']) await expect(page.getByTestId(`shop-${shop}`).getByRole('checkbox').first()).toBeVisible();
  const line = plan.shopping.firstShops.B.intro.filter((t) => t.startsWith('Only Sunday free?'));
  expect(line).toHaveLength(1);
  expect(await shown(notes(page, 'first-1'))).toEqual(line);
  expect(await shown(notes(page, 'first-2'))).toEqual([plan.shopping.firstShops.B.parts[1]!.note]);
});

test('in the first food week shop 2 is the first list; the two trips wait closed at the end, with their ticks', async ({ page }) => {
  await shoppingAt(page, '2026-12-26T10:00:00+01:00', '2026-12-28');
  await page.getByTestId('shop-first-1').getByRole('checkbox').first().check();
  await expect(heading(page, 'first-1')).toHaveText(/: 1\sof \d+\sin the basket$/);
  await laterAt(page, '2026-12-30T17:00:00+01:00'); // the first Wednesday
  await tab(page, 'Shopping list').click();
  await expect(page.getByTestId('shop-B-2').getByRole('checkbox').first()).toBeVisible();
  expect(await ids(page.locator(SHOPS))).toEqual(['shop-B-2', 'shop-first-1', 'shop-first-2']);
  await expect(heading(page, 'B-2')).toHaveText(/^Shop 2, Wed 30\sDec: 0\sof \d+\sin the basket$/);
  await expect(heading(page, 'first-1')).toHaveText(/^Trip 1, Sat 26\sDec: 1\sof \d+\sin the basket$/);
  await expect(page.getByTestId('shop-first-1').getByRole('checkbox').first()).toBeHidden();
  await page.getByTestId('shop-first-1').getByText(OPEN).click();
  await expect(page.getByTestId('shop-first-1').getByRole('checkbox').first()).toBeChecked();
});

test('food from 21 December: week 1 has only shop 2, and shop 1 of 26 and 27 December also asks for 3 apples', async ({ page }) => {
  await shoppingAt(page, '2026-12-26T10:00:00+01:00');
  const APPLES = 'Only this time, also buy 3 apples. The old list had them here, the new one has them in shop 2.';
  expect(await ids(page.locator(SHOPS))).toEqual(['shop-B-1', 'shop-B-2']);
  expect(await shown(notes(page, 'B-1'))).toEqual([plan.shopping.weeks.B.shops[0]!.note, APPLES]);
  await expect(notes(page, 'B-2')).toHaveCount(0);
  await page.getByRole('group', { name: 'Week to show' }).getByRole('button', { name: 'This week' }).click();
  expect(await ids(page.locator(SHOPS))).toEqual(['shop-A-2']);
  await shoppingAt(page, '2027-01-09T10:00:00+01:00'); // the next shop 1 of food week B
  expect(await shown(notes(page, 'B-1'))).toEqual([plan.shopping.weeks.B.shops[0]!.note]);
});

// ---------- the normal weeks ----------

test('in the store on Wednesday, shop 2 comes first; shop 1 (before the week) waits closed at the end', async ({ page }) => {
  await shoppingAt(page, '2027-01-20T17:00:00+01:00'); // Wednesday, week 5 (A)
  expect(await ids(page.locator(SHOPS))).toEqual(['shop-A-2', 'shop-A-1']);
  const shop1 = page.getByTestId('shop-A-1');
  await expect(page.getByTestId('shop-A-2').getByRole('checkbox').first()).toBeVisible();
  await expect(heading(page, 'A-1')).toHaveText(/^Shop 1, Sat 16\sor Sun 17\sJan: 0\sof \d+\sin the basket$/);
  await expect(shop1.getByRole('checkbox').first()).toBeHidden();
  await shop1.getByText(OPEN).click();
  await expect(shop1.getByRole('checkbox').first()).toBeVisible();
  await expect(shop1.getByText('Hide the list')).toBeVisible();
});

test('from Friday the list opens on next week: shop 1 with its two days and its note, both open; the rest is in "About this shop"', async ({ page }) => {
  await shoppingAt(page, '2027-01-22T10:00:00+01:00', '2026-12-28'); // Friday of week 5
  const J = plan.shopping.weeks.B.shops[0]!;
  await expect(page.getByRole('button', { name: 'Next week' })).toHaveAttribute('aria-pressed', 'true');
  expect(await ids(page.locator(SHOPS))).toEqual(['shop-B-1', 'shop-B-2']);
  await expect(heading(page, 'B-1')).toHaveText(/^Shop 1, Sat 23\sor Sun 24\sJan: 0\sof \d+\sin the basket$/);
  await expect(heading(page, 'B-2')).toHaveText(/^Shop 2, Wed 27\sJan: /);
  expect(await shown(notes(page, 'B-1'))).toEqual([J.note]);
  const shop1 = page.getByTestId('shop-B-1');
  expect(await shop1.getByTestId('shop-note').evaluate((n) => n.closest('details') === null)).toBe(true);
  const about = shop1.locator('details.shop-about');
  await expect(about.getByText(/^When: /)).toBeHidden();
  await about.getByText('About this shop').click();
  // The plan's own words, and for a start after 21 December the line about heavier lists.
  expect(await shown(about.locator('p'))).toEqual([`When: ${J.when}`, `For ${J.for}`, `Weight: ${J.weight}`, plan.foodStart.heavyShop]);
});

test('food from 21 December has no line about heavier lists', async ({ page }) => {
  await shoppingAt(page, '2027-01-22T10:00:00+01:00');
  await page.getByTestId('shop-B-1').getByText('About this shop').click();
  await expect(page.getByTestId('shop-B-1').getByText(/^Weight: usually about/)).toBeVisible();
  await expect(page.getByText(plan.foodStart.heavyShop)).toHaveCount(0);
});

test('with eat less, steps 1 and 2, what is no longer needed is gone from the lists, and gurka has its own aisle', async ({ page }) => {
  await openAt(page, '2027-03-05T10:00:00+01:00');
  await idbPut(
    page,
    'settings',
    [
      { check: 3, checkDate: '2027-01-31', kind: 'add-less', from: '2027-02-01' },
      { check: 5, checkDate: '2027-02-28', kind: 'add-less', from: '2027-03-01' },
    ],
    'changes',
  );
  await laterAt(page, '2027-03-13T10:00:00+01:00'); // the Saturday before week 13 (A)
  await tab(page, 'Shopping list').click();
  await expect(page.getByTestId('shop-A-1').getByRole('checkbox').first()).toBeVisible();
  const shop1 = await ingredients(page, 'A-1');
  for (const gone of ['banan', 'valnotter', 'fullkornsbrod', 'knackebrod']) expect(shop1, gone).not.toContain(gone);
  expect(shop1.at(-1)).toBe('gurka');
  await expect(page.getByTestId('shop-A-1').getByRole('heading', { level: 3, name: 'Bread' })).toHaveCount(0);
  await expect(page.getByTestId('shop-A-1').getByText('For your change: buy 750')).toBeVisible();
  await expect(page.getByTestId('shop-A-2').getByText(/^Your change: 125\sg less\. Need now: 350\sg\.$/)).toBeVisible();
  await expect(page.getByText(/^0\sg$/)).toHaveCount(0);
});

test('a line says what to buy, minus what you have at home, and prices only with their dates', async ({ page }) => {
  await shoppingAt(page, '2027-01-04T08:00:00+01:00');
  await expect(page.getByTestId('shop-A-2').getByText(/minus what you have at home/).first()).toBeVisible();
  // With prices hidden, no price is anywhere on the tab.
  await expect(page.getByText(/\d+,\d{2}\skr/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Show prices' }).click();
  await expect(page.getByText('Prices from Willys online shop (willys.se), Thursday 17 December 2026. Small packs: Wednesday 23 December 2026. Prices change every week.')).toBeVisible();
  await expect(page.getByText(/^Price: .*\skr/).first()).toBeVisible();
});

test('ticks are per shop, survive a reload, and a line ticked for less opens again for the extra', async ({ page }) => {
  await shoppingAt(page, '2027-01-04T08:00:00+01:00');
  const line = () => page.getByTestId('shop-A-2').getByRole('checkbox').first();
  const id = await line().getAttribute('data-ingredient');
  await line().check();
  await expect(heading(page, 'A-2')).toHaveText(/: 1\sof \d+\sin the basket$/);
  await expect(heading(page, 'A-1')).toHaveText(/: 0\sof \d+\sin the basket$/);
  await page.reload();
  await tab(page, 'Shopping list').click();
  await expect(line()).toBeChecked();
  await idbPut(page, 'shopTicks', { key: '2027-01-04|A-2', grams: { [id!]: 1 } });
  await page.reload();
  await tab(page, 'Shopping list').click();
  await expect(line()).not.toBeChecked();
  await expect(line()).toHaveAttribute('aria-label', / more$/);
});

// ---------- the last days ----------

test('the last days\' shops: from Friday 18 June as next week, and on Monday the last shop 2 first; nothing is for after Friday', async ({ page }) => {
  const L = plan.lastDays;
  await shoppingAt(page, '2027-06-19T10:00:00+02:00');
  expect(await ids(page.locator(SHOPS))).toEqual(['shop-last-1', 'shop-last-2']);
  await expect(heading(page, 'last-1')).toHaveText(/^The last shop 1, Sat 19\sor Sun 20\sJun: 0\sof \d+\sin the basket$/);
  expect(await shown(notes(page, 'last-1'))).toEqual([L.shops[0]!.note]);
  await laterAt(page, '2027-06-21T08:00:00+02:00');
  await tab(page, 'Shopping list').click();
  await expect(page.getByText('The last days (A)', { exact: true })).toBeVisible();
  await expect(page.getByTestId('shop-last-2').getByRole('checkbox').first()).toBeVisible();
  expect(await ids(page.locator(SHOPS))).toEqual(['shop-last-2', 'shop-last-1']);
  await expect(heading(page, 'last-2')).toHaveText(/^The last shop 2, Wed 23\sJun: /);
  expect(await ingredients(page, 'last-2')).toEqual(L.shops[1]!.sections.flatMap((s) => s.lines.map((l) => l.ingredientId)));
  await page.getByTestId('shop-last-2').getByText('About this shop').click();
  await expect(page.getByTestId('shop-last-2')).toContainText(L.shops[1]!.for);
});
