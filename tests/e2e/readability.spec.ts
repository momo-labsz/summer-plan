import { test, expect, type Page, type TestInfo } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * Readability gate (Review Focus 5). Every tab, at 360 and 412 px wide, at the normal font size and
 * at 2x (Android's largest font setting doubles the root font size): no sideways scrolling, no text
 * cut off, and no WCAG 2 A/AA/AAA failures. Screenshots go to test-results/screens/ for a human look.
 */

const NOW = new Date('2027-01-20T08:00:00+01:00'); // a Wednesday, three weeks in

const TABS = ['This week', 'Shopping list', 'Progress', 'Settings'] as const;
const WIDTHS = [320, 360, 412] as const; // 320: a small phone, or "display size: large"
const FONTS = [
  { name: 'normal', size: '' },
  { name: 'font150', size: '150%' },
  { name: 'font200', size: '200%' },
] as const;

async function seedWeights(page: Page) {
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((res, rej) => {
      const r = indexedDB.open('summer-plan', 2);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const tx = db.transaction('weights', 'readwrite');
    let kg = 80.4;
    for (let i = 0; i < 30; i++) {
      if (i % 7 === 3) continue; // a missed morning now and then
      kg -= 0.09 + (i % 3) * 0.02;
      tx.objectStore('weights').put({ date: new Date(Date.UTC(2026, 11, 21 + i)).toISOString().slice(0, 10), kg: Math.round(kg * 10) / 10 });
    }
    await new Promise((r) => (tx.oncomplete = r));
    db.close();
  });
}

/** Weigh-ins that make checks 2 and 3 low (0,1 kg a week), so check 3 offers "eat less" with Apply. */
async function seedLowChecks(page: Page) {
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((res, rej) => {
      const r = indexedDB.open('summer-plan', 2);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const tx = db.transaction('weights', 'readwrite');
    for (let d = 0; d < 42; d++) {
      const week = Math.floor(d / 7);
      tx.objectStore('weights').put({ date: new Date(Date.UTC(2026, 11, 21 + d)).toISOString().slice(0, 10), kg: Math.round((80 - week * 0.1) * 10) / 10 });
    }
    await new Promise((r) => (tx.oncomplete = r));
    db.close();
  });
}

/** Eat less, steps 1 and 2 in use (applied at checks 3 and 5), as a person may have them in June. */
async function seedTwoSteps(page: Page) {
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((res, rej) => {
      const r = indexedDB.open('summer-plan', 2);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const tx = db.transaction('settings', 'readwrite');
    tx.objectStore('settings').put(
      [
        { check: 3, checkDate: '2027-01-31', kind: 'add-less', from: '2027-02-01' },
        { check: 5, checkDate: '2027-02-28', kind: 'add-less', from: '2027-03-01' },
      ],
      'changes',
    );
    await new Promise((r) => (tx.oncomplete = r));
    db.close();
  });
}

/** Opens a tab and puts it in a busy state: an open recipe, an open day, a ticked line. */
async function openTab(page: Page, name: (typeof TABS)[number]) {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  if (name === 'This week') {
    // Wednesday 20 January is a cook evening: open the box, tonight's cooking steps and Friday.
    await page.getByTestId('meal-lunch').first().getByRole('button', { name: /Show what is in the box/ }).click();
    await page.getByRole('button', { name: /Show the cooking steps/ }).first().click();
    await page.getByRole('button', { name: /Friday 22 January/ }).click();
    // The same breakfast on two days, both open: every id on the page must still be its own.
    await page.getByTestId('meal-breakfast').first().getByRole('button', { name: /Show the steps/ }).click();
    await page.locator('[data-testid=day]').filter({ hasText: 'Friday 22 January' }).getByTestId('meal-breakfast').getByRole('button', { name: /Show the steps/ }).click();
  }
  if (name === 'Shopping list') {
    await page.getByRole('checkbox').first().check();
    await page.getByText('About this shop').first().click();
    // Shop 1 was before this week: it waits closed at the end. Open it so its lines are checked too.
    await page.getByText('Before this week. Show the list').click();
    await page.getByRole('button', { name: 'Show prices' }).click();
  }
  if (name === 'Progress') await expect(page.locator('svg.chart-svg')).toBeVisible();
}

/** All readability checks on the page as it is now, then a full-page screenshot. */
async function checkPage(page: Page, testInfo: TestInfo, file: string) {
  const scroll = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  expect(scroll.sw, 'page scrolls sideways').toBeLessThanOrEqual(scroll.iw);

  const cut = await page.evaluate(() => {
    const found: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
      if (!el.textContent?.trim() || (el.closest('[hidden]') || (el.closest('details:not([open])') && !el.closest('summary')))) continue;
      const s = getComputedStyle(el);
      const clips = [s.overflow, s.overflowX, s.overflowY].some((v) => v === 'hidden' || v === 'clip');
      if (clips && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) {
        // The visually-hidden helper is meant to be 1 px; skip it.
        if (el.clientWidth <= 1 && el.clientHeight <= 1) continue;
        found.push(`${el.tagName.toLowerCase()}.${el.className}: ${el.textContent.trim().slice(0, 40)}`);
      }
    }
    return found;
  });
  expect(cut, 'text cut off').toEqual([]);

  // Text that runs past the right edge of the screen, even without a scroll bar.
  const pastEdge = await page.evaluate(() => {
    const found: string[] = [];
    // Screen-reader-only text is clipped to 1 px on purpose; it is not on the screen.
    const srOnly = (el: Element | null): boolean => {
      for (let e = el; e; e = e.parentElement) if ((e as HTMLElement).clientWidth <= 1 && (e as HTMLElement).clientHeight <= 1 && getComputedStyle(e).position === 'absolute') return true;
      return false;
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim() || (n.parentElement?.closest('[hidden]') || (n.parentElement?.closest('details:not([open])') && !n.parentElement?.closest('summary'))) || srOnly(n.parentElement)) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of Array.from(range.getClientRects())) {
        if (r.width > 0 && (r.right > window.innerWidth + 0.5 || r.left < -0.5)) found.push(n.textContent.trim().slice(0, 40));
      }
    }
    return found;
  });
  expect(pastEdge, 'text past the screen edge').toEqual([]);

  // A word broken in the middle ("Shoppin-g list") is hard to read, even without overflow.
  // Breaking at a hyphen or a soft hyphen (a real compound join) is fine.
  const brokenWords = await page.evaluate(() => {
    const found: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.textContent ?? '';
      if (!text.trim() || (n.parentElement?.closest('[hidden]') || (n.parentElement?.closest('details:not([open])') && !n.parentElement?.closest('summary')))) continue;
      for (const m of text.matchAll(/[^\s\-­]+/g)) {
        // The middle of the first and of the last letter on different lines: the word is split.
        // (Letter by letter, so the hyphen Chrome draws at a soft-hyphen break does not count.)
        const middleOf = (i: number) => {
          const range = document.createRange();
          range.setStart(n, i);
          range.setEnd(n, i + 1);
          // After a soft-hyphen break Chrome also returns the drawn hyphen's box (on the line above)
          // for the next letter; the letter's own box is the last one.
          const rect = Array.from(range.getClientRects()).filter((x) => x.width > 0).pop();
          return rect ? Math.round(rect.top + rect.height / 2) : null;
        };
        const first = middleOf(m.index);
        const last = middleOf(m.index + m[0].length - 1);
        if (first !== null && last !== null && Math.abs(first - last) > 4) found.push(m[0]);
      }
    }
    return found;
  });
  expect(brokenWords, 'words broken across lines').toEqual([]);

  // Two pieces of text drawn on top of each other (chart labels, badges, rows). Glyph boxes of
  // neighbouring lines touch a little at line-height 1.2, so a real collision must cover at
  // least half a line in height and more than 4 px sideways.
  const overlaps = await page.evaluate(() => {
    const srOnly = (el: Element | null): boolean => {
      for (let e = el; e; e = e.parentElement) if ((e as HTMLElement).clientWidth <= 1 && (e as HTMLElement).clientHeight <= 1 && getComputedStyle(e).position === 'absolute') return true;
      return false;
    };
    const boxes: { text: string; r: DOMRect; owner: Node }[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim() || (n.parentElement?.closest('[hidden]') || (n.parentElement?.closest('details:not([open])') && !n.parentElement?.closest('summary'))) || srOnly(n.parentElement)) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of Array.from(range.getClientRects())) if (r.width > 1 && r.height > 1) boxes.push({ text: n.textContent.trim().slice(0, 30), r, owner: n });
    }
    const found: string[] = [];
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!;
        const b = boxes[j]!;
        if (a.owner === b.owner) continue;
        const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (w > 4 && h > 0.5 * Math.min(a.r.height, b.r.height)) found.push(`"${a.text}" over "${b.text}"`);
      }
    }
    return found;
  });
  expect(overlaps, 'text drawn over other text').toEqual([]);

  // Every tap target is at least 48 x 48 px (review 2, M10). Checkboxes count by their whole row.
  const small = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('button, a, summary, input:not([type=checkbox]):not([type=file]), label.tick-row'))
      .filter((el) => !(el.closest('[hidden]') || (el.closest('details:not([open])') && !el.closest('summary'))) && el.getClientRects().length > 0)
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width < 47.5 || r.height < 47.5)
      .map(({ el, r }) => `${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`),
  );
  expect(small, 'tap targets under 48 px').toEqual([]);

  // A decimal comma everywhere, the way the plan, the shelf labels and the prices write numbers. Every
  // text node counts (also inside a closed <details>; steps and box contents count once opened, which
  // the tests do) and every aria-label.
  // Exempt: web addresses and the licence's version ("CC BY 4.0").
  const points = await page.evaluate(() => {
    const out: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const texts: string[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) texts.push(n.textContent ?? '');
    document.querySelectorAll('[aria-label]').forEach((el) => texts.push(el.getAttribute('aria-label') ?? ''));
    for (const t of texts) {
      const clean = t.replace(/https?:\/\/\S+/g, '').replace(/CC BY \d+\.\d+/g, '');
      if (/\d\.\d/.test(clean)) out.push(t.trim().slice(0, 80));
    }
    return out;
  });
  expect(points, 'a number written with a decimal point').toEqual([]);

  // Every id is used once, so aria-controls and label links point at the right element.
  const dupIds = await page.evaluate(() => {
    const ids = Array.from(document.querySelectorAll('[id]')).map((e) => e.id);
    return ids.filter((id, i) => ids.indexOf(id) !== i);
  });
  expect(dupIds, 'ids used more than once').toEqual([]);

  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag2aaa']).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);

  await page.screenshot({ path: `test-results/screens/${file}`, fullPage: true });
  testInfo.annotations.push({ type: 'screenshot', description: file });
}

for (const width of WIDTHS) {
  for (const font of FONTS) {
    test.describe(`${width} px, ${font.name}`, () => {
      test.use({ viewport: { width, height: 800 } });

      test.beforeEach(async ({ page }) => {
        await page.clock.setFixedTime(NOW);
        await page.goto('./');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await seedWeights(page);
        if (font.size) await page.addInitScript((size) => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = size)), font.size);
        await page.reload();
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        if (font.size) expect(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))).toBe(font.size === '200%' ? 32 : 24);
      });

      test('Before the start: no sideways scroll, nothing cut off, no axe failures', async ({ page }, testInfo) => {
        await page.clock.setFixedTime(new Date('2026-12-17T10:00:00+01:00'));
        await page.reload();
        await expect(page.getByRole('heading', { level: 1, name: 'Starts Monday 21 December' })).toBeVisible();
        await page.getByRole('button', { name: /Show the cooking steps/ }).first().click();
        await checkPage(page, testInfo, `before-start-${width}-${font.name}.png`);
      });

      test('The last days, Friday 25 June (midsommarafton): no sideways scroll, nothing cut off, no axe failures', async ({ page }, testInfo) => {
        await page.clock.setFixedTime(new Date('2027-06-25T10:00:00+02:00'));
        await page.reload();
        await expect(page.getByTestId('celebration')).toBeVisible();
        await page.getByText('About the last days').click();
        await page.getByTestId('meal-lunch').first().getByRole('button', { name: /Show what is in the box/ }).click();
        await checkPage(page, testInfo, `last-days-${width}-${font.name}.png`);
      });

      test("The last days' shopping, Monday 21 June: no sideways scroll, nothing cut off, no axe failures", async ({ page }, testInfo) => {
        await page.clock.setFixedTime(new Date('2027-06-21T10:00:00+02:00'));
        await page.reload();
        await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Shopping list' }).click();
        await page.getByTestId('shop-last-2').getByRole('checkbox').first().check();
        await page.getByText('About this shop').first().click();
        await page.getByText('Before this week. Show the list').click();
        await page.getByRole('button', { name: 'Show prices' }).click();
        await checkPage(page, testInfo, `last-days-shopping-${width}-${font.name}.png`);
      });

      test('Progress with a change to apply (check 3, eat less): no sideways scroll, nothing cut off, no axe failures', async ({ page }, testInfo) => {
        await page.clock.setFixedTime(new Date('2027-01-31T10:00:00+01:00'));
        await page.reload();
        await seedLowChecks(page);
        await page.reload();
        await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Progress' }).click();
        await expect(page.getByTestId('change-timing')).toBeVisible();
        await checkPage(page, testInfo, `progress-apply-${width}-${font.name}.png`);
      });

      test('The last days from Monday 21 June, eat less steps 1 and 2 in use, Friday folded: no sideways scroll, nothing cut off, no axe failures', async ({ page }, testInfo) => {
        await page.clock.setFixedTime(new Date('2027-06-21T10:00:00+02:00'));
        await page.reload();
        await seedTwoSteps(page);
        await page.reload();
        await expect(page.getByTestId('meal-breakfast').first()).toContainText('Eat less, step 1');
        await page.getByTestId('meal-breakfast').first().getByRole('button', { name: /Show the steps/ }).click();
        await checkPage(page, testInfo, `last-days-monday-${width}-${font.name}.png`);
      });

      test('Next week from Friday 18 June (the last days ahead): no sideways scroll, nothing cut off, no axe failures', async ({ page }, testInfo) => {
        await page.clock.setFixedTime(new Date('2027-06-18T10:00:00+02:00'));
        await page.reload();
        await page.getByRole('group', { name: 'Week to show' }).getByRole('button', { name: 'Next week' }).click();
        await expect(page.getByRole('heading', { level: 1, name: 'Next week' })).toBeVisible();
        await checkPage(page, testInfo, `next-week-last-days-${width}-${font.name}.png`);
      });

      test('After midsommar: no sideways scroll, nothing cut off, no axe failures', async ({ page }, testInfo) => {
        await page.clock.setFixedTime(new Date('2027-06-26T10:00:00+02:00'));
        await page.reload();
        await expect(page.getByRole('heading', { level: 1, name: 'After midsommar' })).toBeVisible();
        await checkPage(page, testInfo, `after-${width}-${font.name}.png`);
      });

      for (const name of TABS) {
        test(`${name}: no sideways scroll, nothing cut off, no axe failures`, async ({ page }, testInfo) => {
          await openTab(page, name);
          await checkPage(page, testInfo, `${name.toLowerCase().replace(/ /g, '-')}-${width}-${font.name}.png`);
        });
      }
    });
  }
}
