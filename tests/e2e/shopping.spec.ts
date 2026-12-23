import { test, expect, type Page } from '@playwright/test';
import { FROM_THE_START, has, idbPut, ids, is, laterAt, openAt, plan, SHOPS, shown, tab } from './helpers';

test.use({ viewport: { width: 360, height: 780 } });

const heading = (page: Page, shop: string) => page.getByTestId(`shop-${shop}`).getByRole('heading', { level: 2 });
const notes = (page: Page, shop: string) => page.getByTestId(`shop-${shop}`).getByTestId('shop-note');
const ingredients = (page: Page, shop: string) => page.getByTestId(`shop-${shop}`).locator('input[type=checkbox]').evaluateAll((els) => els.map((e) => e.getAttribute('data-ingredient')));
const OPEN = 'Before this week. Show the list';
type PlanLine = { ingredientId: string; name: string; needGrams: number; hint?: string };
const planLines = (trip: unknown) => (trip as { sections: { lines: PlanLine[] }[] }).sections.flatMap((s) => s.lines);
const G = plan.foodStart.getBefore;
const things = (day: string) => G.find((g) => g.day === day)!.things;
const line = (page: Page, shop: string, id: string) => page.getByTestId(`shop-${shop}`).locator('li.shop-line').filter({ has: page.locator(`input[data-ingredient="${id}"]`) });
/** A line as a person reads it: its name, what is bold, and what stands small under it. */
const lineTexts = async (page: Page, shop: string, id: string) => shown(line(page, shop, id).locator(':is(.tick-name, .tick-amount, .line-details p)'));
/** The headings and texts of a list after its last product, in order. */
const afterTheProducts = (page: Page, shop: string) => shown(page.getByTestId(`shop-${shop}`).locator('ul.tick-list').last().locator('xpath=following::*[self::h3 or self::p or self::summary]').locator('visible=true'));

async function shoppingAt(page: Page, when: string, foodStart: string | null = FROM_THE_START) {
  await openAt(page, when, foodStart);
  await tab(page, 'Shopping list').click();
  await expect(page.locator('.shop-line').first()).toBeAttached();
}

// ---------- the first shop ----------

test('before the start weekend: trip 1 is open, trip 2 waits closed for Sunday; no week switch', async ({ page }) => {
  await shoppingAt(page, '2027-01-01T10:00:00+01:00', '2027-01-04'); // the Friday before, Week A
  const F = plan.shopping.firstShops.A;
  await expect(page.getByRole('group', { name: 'Week to show' })).toHaveCount(0);
  expect(await ids(page.locator(SHOPS))).toEqual(['shop-first-1', 'shop-first-2']);
  await expect(heading(page, 'first-1')).toHaveText(is('Trip 1, Sat 2 Jan: 0 of 13 in the basket'));
  await expect(heading(page, 'first-2')).toHaveText(is('Trip 2, Sun 3 Jan: 0 of # in the basket'));
  await expect(page.getByTestId('shop-first-1').getByRole('checkbox').first()).toBeVisible();
  await expect(page.getByTestId('shop-first-2').getByRole('checkbox').first()).toBeHidden();
  await page.getByTestId('shop-first-2').getByText('For Sunday. Show the list').click();
  for (const [i, shop] of ['first-1', 'first-2'].entries()) {
    const card = page.getByTestId(`shop-${shop}`);
    const trip = F.parts[i]! as { note?: string; atHome: string };
    // Before the products: what to know first. After them: what else to buy, then what to do at home.
    expect(await notes(page, shop).count(), shop).toBe(trip.note ? 1 : 0);
    if (trip.note) expect(await shown(notes(page, shop))).toEqual([trip.note]);
    expect(await ingredients(page, shop)).toEqual(planLines(trip).map((l) => l.ingredientId));
    await expect(card.getByText('Minus what you have at home.', { exact: true })).toHaveCount(1);
    expect((await afterTheProducts(page, shop)).slice(0, 8), shop).toEqual([
      'Spices',
      `Buy only what is missing: ${F.spices.join(', ')}.`,
      F.productNotes[0]!,
      'Things to get',
      `Before Sunday 3 January, get ${things('sun')}.`,
      `Before Monday 4 January, get ${things('mon')}.`,
      `Before Wednesday 6 January, get ${things('wed')}.`,
      'When you are home',
    ]);
    expect((await afterTheProducts(page, shop))[8], shop).toBe(trip.atHome);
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
  const onlySunday = plan.shopping.firstShops.B.intro.filter((t) => t.startsWith('Only Sunday free?'));
  expect(onlySunday).toHaveLength(1);
  expect(await shown(notes(page, 'first-1'))).toEqual(onlySunday);
  expect(await shown(notes(page, 'first-2'))).toEqual([plan.shopping.firstShops.B.parts[1]!.note]);
  // Frozen chicken bought today is not thawed this evening: the line itself says fresh, and trip 1's
  // text about a day in the fridge is not there. Bought yesterday (ticked), it says where it belongs.
  const chicken = planLines(plan.shopping.firstShops.B.parts[0]).find((l) => l.ingredientId === 'kycklinglar')!;
  const FRESH = 'Buying it today? Take it fresh, not frozen.';
  expect(await lineTexts(page, 'first-1', 'kycklinglar')).toContain(FRESH);
  expect(await lineTexts(page, 'first-1', 'kycklinglar')).not.toContain(chicken.hint);
  await expect(page.getByText(plan.shopping.firstShops.B.parts[0]!.atHome)).toHaveCount(0);
  await expect(page.getByText(plan.shopping.firstShops.B.parts[1]!.atHome)).toBeVisible();
  await line(page, 'first-1', 'kycklinglar').getByRole('checkbox').check();
  await expect(line(page, 'first-1', 'kycklinglar').locator('.line-details p')).toHaveCount(1);
  expect(await lineTexts(page, 'first-1', 'kycklinglar')).toEqual(['Kycklinglårfilé', 'up to 1 bag (700 g)', chicken.hint!]);
});

test('on the start Sunday a trip 1 that is not done says so at the top, with a way down to it', async ({ page }) => {
  await shoppingAt(page, '2027-01-03T10:00:00+01:00', '2027-01-04'); // Week A
  const pointer = page.getByTestId('trip-1-open');
  await expect(pointer.getByText('Trip 1 not done? Do it today too.')).toBeVisible();
  expect((await pointer.boundingBox())!.y).toBeLessThan((await page.getByTestId('shop-first-2').boundingBox())!.y);
  await pointer.getByRole('button', { name: 'Go to trip 1' }).click();
  await expect(heading(page, 'first-1')).toBeFocused();
  expect(Math.abs((await heading(page, 'first-1').boundingBox())!.y)).toBeLessThan(12);
  // One line of trip 1 is still open: it stays. All of them ticked: it is gone.
  const lines = planLines(plan.shopping.firstShops.A.parts[0]);
  for (const [bought, times] of [
    [lines.slice(1), 1],
    [lines, 0],
  ] as const) {
    await idbPut(page, 'shopTicks', { key: '2027-01-04|first-1', grams: Object.fromEntries(bought.map((l) => [l.ingredientId, l.needGrams])) });
    await page.reload();
    await tab(page, 'Shopping list').click();
    await expect(page.getByTestId('shop-first-1').getByRole('checkbox').first()).toBeVisible();
    await expect(pointer, `${bought.length} ticked`).toHaveCount(times);
  }
});

test('on the start Saturday the list comes first; trip 1 has no line about Sunday, and says where the chicken goes', async ({ page }) => {
  await shoppingAt(page, '2027-01-02T10:00:00+01:00', '2027-01-04');
  // In the store the list is what counts: the plan's text about the first shop waits under both trips.
  expect((await page.getByTestId('about-first-shop').boundingBox())!.y).toBeGreaterThan((await page.getByTestId('shop-first-2').boundingBox())!.y);
  await expect(page.getByTestId('trip-1-open')).toHaveCount(0);
  await expect(page.getByText('Buying it today? Take it fresh, not frozen.')).toHaveCount(0);
  await expect(page.getByTestId('shop-first-1').getByText(plan.shopping.firstShops.A.parts[0]!.atHome)).toBeVisible();
  await expect(page.getByTestId('shop-first-2').getByRole('checkbox').first()).toBeHidden();
});

test('in the first food week shop 2 is the first list; the two trips wait closed at the end, with their ticks', async ({ page }) => {
  await shoppingAt(page, '2026-12-26T10:00:00+01:00', '2026-12-28');
  await page.getByTestId('shop-first-1').getByRole('checkbox').first().check();
  await expect(heading(page, 'first-1')).toHaveText(has(': 1 of # in the basket'));
  await laterAt(page, '2026-12-30T17:00:00+01:00'); // the first Wednesday
  await tab(page, 'Shopping list').click();
  await expect(page.getByTestId('shop-B-2').getByRole('checkbox').first()).toBeVisible();
  expect(await ids(page.locator(SHOPS))).toEqual(['shop-B-2', 'shop-first-1', 'shop-first-2']);
  await expect(heading(page, 'B-2')).toHaveText(is('Shop 2, Wed 30 Dec: 0 of # in the basket'));
  await expect(heading(page, 'first-1')).toHaveText(is('Trip 1, Sat 26 Dec: 1 of # in the basket'));
  await expect(page.getByTestId('shop-first-1').getByRole('checkbox').first()).toBeHidden();
  await page.getByTestId('shop-first-1').getByText(OPEN).click();
  await expect(page.getByTestId('shop-first-1').getByRole('checkbox').first()).toBeChecked();
});

test('shop 2 of the first food week also has the spices the first shop did not have, and what this Wednesday needs', async ({ page }) => {
  await shoppingAt(page, '2026-12-30T17:00:00+01:00', '2026-12-28'); // Week B
  expect((await afterTheProducts(page, 'B-2')).slice(0, 5)).toEqual([
    'Spices',
    'Buy only what is missing: currypulver, oregano.',
    plan.shopping.weeks.B.productNotes[0]!,
    'Things to get',
    `Before Wednesday 30 December, get ${things('wed')}.`,
  ]);
  // The next week's shop 2 is a normal one again.
  await laterAt(page, '2027-01-06T17:00:00+01:00');
  await tab(page, 'Shopping list').click();
  await expect(page.getByTestId('shop-A-2').getByRole('checkbox').first()).toBeVisible();
  expect((await afterTheProducts(page, 'A-2'))[0]).toBe('About this shop');
  await expect(page.getByText(/^Before .*, get /)).toHaveCount(0);
});

test('food from 21 December: week 1 has only shop 2, and shop 1 of 26 and 27 December also asks for 3 apples', async ({ page }) => {
  await shoppingAt(page, '2026-12-26T10:00:00+01:00');
  const APPLES = 'Did you use the old list on 23 December? Then also buy 3 apples here. The new list has them in shop 2.';
  expect(await ids(page.locator(SHOPS))).toEqual(['shop-B-1', 'shop-B-2']);
  expect(await shown(notes(page, 'B-1'))).toEqual([plan.shopping.weeks.B.shops[0]!.note, APPLES]);
  await expect(notes(page, 'B-2')).toHaveCount(0);
  await page.getByRole('group', { name: 'Week to show' }).getByRole('button', { name: 'This week' }).click();
  expect(await ids(page.locator(SHOPS))).toEqual(['shop-A-2']);
  await shoppingAt(page, '2027-01-09T10:00:00+01:00'); // the next shop 1 of food week B
  expect(await shown(notes(page, 'B-1'))).toEqual([plan.shopping.weeks.B.shops[0]!.note]);
  await shoppingAt(page, '2027-01-02T10:00:00+01:00', '2026-12-28'); // a later start never had the old list
  await expect(page.getByText(/3.apples/)).toHaveCount(0);
});

// ---------- the normal weeks ----------

test('in the store on Wednesday, shop 2 comes first; shop 1 (before the week) waits closed at the end', async ({ page }) => {
  await shoppingAt(page, '2027-01-20T17:00:00+01:00'); // Wednesday, week 5 (A)
  expect(await ids(page.locator(SHOPS))).toEqual(['shop-A-2', 'shop-A-1']);
  const shop1 = page.getByTestId('shop-A-1');
  await expect(page.getByTestId('shop-A-2').getByRole('checkbox').first()).toBeVisible();
  await expect(heading(page, 'A-1')).toHaveText(is('Shop 1, Sat 16 or Sun 17 Jan: 0 of # in the basket'));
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
  await expect(heading(page, 'B-1')).toHaveText(is('Shop 1, Sat 23 or Sun 24 Jan: 0 of # in the basket'));
  await expect(heading(page, 'B-2')).toHaveText(has('Shop 2, Wed 27 Jan: '));
  expect(await shown(notes(page, 'B-1'))).toEqual([J.note]);
  const shop1 = page.getByTestId('shop-B-1');
  expect(await shop1.getByTestId('shop-note').evaluate((n) => n.closest('details') === null)).toBe(true);
  const about = shop1.locator('details.shop-about');
  await expect(about.getByText(/^When: /)).toBeHidden();
  await about.getByText('About this shop').click();
  // The week, the plan's own words, and for a start after 21 December the line about heavier lists.
  expect(await shown(about.locator('p'))).toEqual(['Week 6 of 26, food week B.', `When: ${J.when}`, `For ${J.for}`, `Weight: ${J.weight}`, plan.foodStart.heavyShop]);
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
  expect(await lineTexts(page, 'A-1', 'gurka')).toEqual(['Gurka', '750 g', 'Need with your change.']);
  expect(await lineTexts(page, 'A-2', 'havregryn')).toEqual(['Havregryn', '350 g', 'Need with your change. 1 bag is 1,5 kg.', 'Havregryn, Garant.']);
  await expect(page.getByText(is('0 g'))).toHaveCount(0);
});

test('a step in use and a food start after it: both trips, the start Sunday and the first food week have the step\'s food', async ({ page }) => {
  const changes = (kind: string) => [
    { check: 3, checkDate: '2027-01-31', kind, from: '2027-02-01' },
    { check: 5, checkDate: '2027-02-28', kind, from: '2027-03-01' },
  ];
  await openAt(page, '2027-03-07T10:00:00+01:00', '2027-03-08'); // the start Sunday, before a Week B
  await idbPut(page, 'settings', changes('add-less'), 'changes');
  await page.reload();
  const day = page.getByTestId('day').first();
  await expect(day.getByTestId('meal-evening')).toContainText('Eat less, step 2');
  await expect(day.getByTestId('meal-breakfast')).toContainText('Eat less, step 1');
  await tab(page, 'Shopping list').click();
  await expect(page.locator('.shop-line').first()).toBeAttached();
  const trip2 = await ingredients(page, 'first-2');
  for (const gone of ['banan', 'apple', 'valnotter', 'fullkornsbrod', 'knackebrod']) expect(trip2, gone).not.toContain(gone);
  expect(trip2.at(-1)).toBe('gurka');
  expect(await lineTexts(page, 'first-2', 'gurka')).toEqual(['Gurka', '450 g', 'Need with your change.']);
  expect(await lineTexts(page, 'first-1', 'havregryn')).toEqual(['Havregryn', '150 g', 'Need with your change. 1 bag is 750 g.', 'Havregryn, Axa.']);
  // The first food week: the same trips, and shop 2 with the plan's step numbers.
  await laterAt(page, '2027-03-08T10:00:00+01:00');
  await tab(page, 'Shopping list').click();
  await expect(page.locator('.shop-line').first()).toBeAttached();
  expect(await ingredients(page, 'first-2')).toEqual(trip2);
  expect(await lineTexts(page, 'B-2', 'gurka')).toEqual(['Gurka', '600 g', 'Need with your change.']);
  // Eat more: the walnuts of the whole week, two small bags.
  await idbPut(page, 'settings', changes('add-more'), 'changes');
  await laterAt(page, '2027-03-07T12:00:00+01:00');
  await tab(page, 'Shopping list').click();
  await expect(page.locator('.shop-line').first()).toBeAttached();
  expect((await lineTexts(page, 'first-2', 'valnotter')).slice(0, 3)).toEqual(['Valnötter', '213 g', 'Need with your change. 1 bag is 110 g.']);
});

test('with eat more, step 2, a line that needs more says only the new need and the size of one pack; a tick for less opens again', async ({ page }) => {
  await openAt(page, '2027-03-05T10:00:00+01:00');
  await idbPut(
    page,
    'settings',
    [
      { check: 3, checkDate: '2027-01-31', kind: 'add-more', from: '2027-02-01' },
      { check: 5, checkDate: '2027-02-28', kind: 'add-more', from: '2027-03-01' },
    ],
    'changes',
  );
  await laterAt(page, '2027-03-13T10:00:00+01:00'); // the Saturday before week 13 (A)
  await tab(page, 'Shopping list').click();
  expect(await lineTexts(page, 'A-1', 'mellanmjolk')).toEqual(['Mellanmjölk 1,5 %', '1,6 kg', 'Need with your change. 1 carton is 1 litre.', 'Mellanmjölk 1,5%, Garant.']);
  // A line without a change keeps the plan's words.
  expect((await lineTexts(page, 'A-1', 'kycklingfile')).slice(0, 3)).toEqual(['Kycklingfilé', 'up to 1 bag (1 kg)', 'Need 600 g, for Wednesday pot 2.']);
  // Ticked for the plan's own 450 g, before the change: it is open, and asks for the rest.
  await idbPut(page, 'shopTicks', { key: '2027-03-15|A-1', grams: { mellanmjolk: 450, kycklingfile: 600 } });
  await page.reload();
  await tab(page, 'Shopping list').click();
  await expect(line(page, 'A-1', 'kycklingfile').getByRole('checkbox')).toBeChecked();
  await expect(line(page, 'A-1', 'mellanmjolk').getByRole('checkbox')).not.toBeChecked();
  expect(await lineTexts(page, 'A-1', 'mellanmjolk')).toEqual(['Mellanmjölk 1,5 %', '1,2 kg more', 'Need with your change. 1 carton is 1 litre.', 'Mellanmjölk 1,5%, Garant.']);
});

test('what to buy is bold, the need stands under it, and "minus what you have at home" once at the top; prices only with their dates', async ({ page }) => {
  await shoppingAt(page, '2027-01-04T08:00:00+01:00');
  const shop2 = page.getByTestId('shop-A-2');
  await expect(shop2.getByText(/minus what you have at home/i)).toHaveCount(1);
  expect((await shop2.getByText('Minus what you have at home.').boundingBox())!.y).toBeLessThan((await shop2.getByRole('checkbox').first().boundingBox())!.y);
  expect(await lineTexts(page, 'A-2', 'banan')).toEqual(['Banan', '2, one for each oats breakfast', 'Need 200 g peeled.', 'Loose: Banan Klass 1.', 'About 180 g each with the peel. Weigh 100 g peeled for each breakfast.']);
  const weights = await line(page, 'A-2', 'banan').locator(':is(.tick-name, .tick-amount, .line-details p)').evaluateAll((els) => els.map((e) => Number(getComputedStyle(e).fontWeight)));
  expect(weights).toEqual([400, 700, 400, 400, 400]);
  // With prices hidden, no price is anywhere on the tab.
  await expect(page.getByText(/\d+,\d{2}\skr/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Show prices' }).click();
  await expect(page.getByText('Prices from Willys online shop (willys.se), Thursday 17 December 2026. Small packs: Wednesday 23 December 2026. Prices change every week.')).toBeVisible();
  await expect(page.getByText(/^Price: .*\skr/).first()).toBeVisible();
});

for (const { shop, when, start, stays } of [
  { shop: 'A-1', when: '2027-01-15T10:00:00+01:00', start: FROM_THE_START, stays: {} },
  {
    shop: 'first-1',
    when: '2027-01-02T10:00:00+01:00',
    start: '2027-01-04',
    stays: { kycklingfile: '600 g straight into the fridge, in a bowl, for Sunday. The rest goes into the freezer.', kycklinglar: 'Straight into the fridge, in a bowl, for Sunday.' },
  },
] as { shop: string; when: string; start: string; stays: Record<string, string> }[]) {
  for (const font of ['100%', '200%']) {
    test(`a ticked line folds to its struck-through line and does not move, so a second tap hits it again: ${shop}, font ${font}`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.addInitScript((s) => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = s)), font);
      await shoppingAt(page, when, start);
      // These are bare mouse clicks, and the screen takes none in the first moment after another tab.
      await expect(page.locator('main')).toHaveCSS('pointer-events', 'auto');
      // The next food week's shop 2 is long too; only this one is ticked, from the top to the last line.
      const list = await ingredients(page, shop);
      for (const [i, id] of list.entries()) {
        const row = line(page, shop, id!).locator('label');
        await row.scrollIntoViewIfNeeded();
        const before = (await row.boundingBox())!;
        await page.mouse.click(before.x + before.width / 2, before.y + 20);
        await expect(line(page, shop, id!).getByRole('checkbox'), id!).toBeChecked();
        await expect(heading(page, shop)).toHaveText(has(`: ${i + 1} of ${list.length} in the basket`));
        const after = (await row.boundingBox())!;
        expect(Math.abs(after.y - before.y), `${id} moved`).toBeLessThanOrEqual(1);
        expect(Math.abs(after.height - before.height), `${id} changed its height`).toBeLessThanOrEqual(1);
        // Folded: only what is needed at home still stands under it.
        expect(await shown(line(page, shop, id!)).then((t) => t[0]!.endsWith(stays[id!] ?? '')), id!).toBe(true);
        await expect(line(page, shop, id!).locator('.line-details p'), id!).toHaveCount(stays[id!] ? 1 : 0);
        await expect(line(page, shop, id!).locator('.tick-amount')).toHaveCSS('text-decoration-line', 'line-through');
      }
      // The very last line, with the end of the page in view: a second tap in the same place opens it again.
      const last = line(page, shop, list.at(-1)!).locator('label');
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await last.scrollIntoViewIfNeeded();
      const box = (await last.boundingBox())!;
      for (const ticked of [false, true, false]) {
        await page.mouse.click(box.x + box.width / 2, box.y + 20);
        await expect(line(page, shop, list.at(-1)!).getByRole('checkbox')).toBeChecked({ checked: ticked });
        // The box follows the thumb at once, the heading follows the saved tick. The next tap waits for
        // that: no thumb taps three times while one tick is saved.
        await expect(heading(page, shop)).toHaveText(has(`: ${list.length - (ticked ? 0 : 1)} of ${list.length} in the basket`));
        expect(Math.abs((await last.boundingBox())!.y - box.y)).toBeLessThanOrEqual(1);
      }
    });
  }
}

test('ticking the last lines with the end of the page in view does not pull the page down under the thumb', async ({ page }) => {
  // On a Saturday next week's shop 2 is the last list, and less than one screen stands under it.
  await shoppingAt(page, '2027-01-09T10:00:00+01:00');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const rows = page.getByTestId('shop-B-2').locator('label');
  await expect(rows.last()).toBeInViewport();
  for (let i = (await rows.count()) - 1; i >= 0; i--) {
    const row = rows.nth(i);
    await row.scrollIntoViewIfNeeded();
    const before = (await row.boundingBox())!.y;
    await row.locator('input').evaluate((e) => (e as HTMLInputElement).click());
    await expect(row).toHaveClass(/is-ticked/); // Folded, so the page is shorter now.
    expect(Math.abs((await row.boundingBox())!.y - before), `row ${i} moved`).toBeLessThanOrEqual(1);
  }
  // Another tab starts at its own height again.
  await tab(page, 'Settings').click();
  expect(await page.evaluate(() => document.querySelector('main')!.style.minHeight)).toBe('');
});

test('the last tick of trip 1 takes the line at the top away, and the tapped row stays where it is', async ({ page }) => {
  await shoppingAt(page, '2027-01-03T10:00:00+01:00', '2027-01-04'); // the start Sunday
  // As in a browser that does not hold the place by itself when something above gets shorter.
  await page.addStyleTag({ content: '* { overflow-anchor: none !important; }' });
  const rows = page.getByTestId('shop-first-1').locator('label');
  const count = await rows.count();
  await expect(page.getByTestId('trip-1-open')).toBeVisible();
  for (let i = 0; i < count; i++) {
    const row = rows.nth(i);
    await row.scrollIntoViewIfNeeded();
    const before = (await row.boundingBox())!.y;
    await row.locator('input').evaluate((e) => (e as HTMLInputElement).click());
    await expect(row).toHaveClass(/is-ticked/);
    expect(Math.abs((await row.boundingBox())!.y - before), `row ${i} moved`).toBeLessThanOrEqual(1);
  }
  await expect(page.getByTestId('trip-1-open')).toHaveCount(0);
});

test('ticks are per shop, survive a reload, and a line ticked for less opens again for the extra', async ({ page }) => {
  await shoppingAt(page, '2027-01-04T08:00:00+01:00');
  const line = () => page.getByTestId('shop-A-2').getByRole('checkbox').first();
  const id = await line().getAttribute('data-ingredient');
  await line().check();
  await expect(heading(page, 'A-2')).toHaveText(has(': 1 of # in the basket'));
  await expect(heading(page, 'A-1')).toHaveText(has(': 0 of # in the basket'));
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
  await expect(heading(page, 'last-1')).toHaveText(is('Last shop 1, Sat 19 or Sun 20 Jun: 0 of # in the basket'));
  expect(await shown(notes(page, 'last-1'))).toEqual([L.shops[0]!.note]);
  await laterAt(page, '2027-06-21T08:00:00+02:00');
  await tab(page, 'Shopping list').click();
  await expect(page.getByTestId('shop-last-2').getByRole('checkbox').first()).toBeVisible();
  expect(await ids(page.locator(SHOPS))).toEqual(['shop-last-2', 'shop-last-1']);
  await expect(heading(page, 'last-2')).toHaveText(has('Last shop 2, Wed 23 Jun: '));
  expect(await ingredients(page, 'last-2')).toEqual(L.shops[1]!.sections.flatMap((s) => s.lines.map((l) => l.ingredientId)));
  await page.getByTestId('shop-last-2').getByText('About this shop').click();
  await expect(page.getByTestId('shop-last-2')).toContainText(L.shops[1]!.for);
});
