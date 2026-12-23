import { test, expect, type Page, type TestInfo } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readable } from '../../src/ui/format';
import { ALL_TICKED, FROM_THE_START, idbPut, idbPutAll, laterAt, openAt, plan, question, tab } from './helpers';

/**
 * Readability gate. Every screen of the app, at 320, 360 and 412 px wide, at the normal font size, at
 * 1.5x and at 2x (Android's largest font setting doubles the root font size): no sideways scrolling, no
 * text cut off, no broken words, tap targets of 48 px, and no WCAG 2 A/AA/AAA failures. Each screen is
 * checked as it opens, and again with everything on it opened. Screenshots go to test-results/screens/.
 */

const WIDTHS = [320, 360, 412] as const; // 320: a small phone, or "display size: large"
const FONTS = [
  { name: 'normal', size: '' },
  { name: 'font150', size: '150%' },
  { name: 'font200', size: '200%' },
] as const;

/** Weigh-ins on the days of plan weeks 1 to 6 up to a day, losing about `perWeek` kg a week. */
const weights = (until: string, perWeek: number): [unknown][] =>
  Array.from({ length: 42 }, (_, i) => ({ date: new Date(Date.UTC(2026, 11, 21 + i)).toISOString().slice(0, 10), kg: Math.round((80.4 - (Math.floor(i / 7) * perWeek)) * 10) / 10 }))
    .filter((w, i) => w.date <= until && i % 7 !== 3) // a missed morning a week
    .map((w) => [w]);
const EAT_LESS = [
  { check: 3, checkDate: '2027-01-31', kind: 'add-less', from: '2027-02-01' },
  { check: 5, checkDate: '2027-02-28', kind: 'add-less', from: '2027-03-01' },
];

type Screen = {
  name: string;
  when: string;
  start: string | null;
  /** Goes from This week, as it opens, to this screen. */
  go?: (page: Page) => Promise<void>;
};
const shoppingTab = async (page: Page) => {
  await tab(page, 'Shopping list').click();
  await expect(page.getByRole('checkbox').first()).toBeVisible();
};

const SCREENS: Screen[] = [
  // When the food starts.
  { name: 'question', when: '2026-12-26T10:00:00+01:00', start: null },
  { name: 'question-started', when: '2027-02-03T10:00:00+01:00', start: null, go: (page) => question(page).getByRole('button', { name: 'Yes' }).click() },
  { name: 'question-weekend', when: '2026-12-26T10:00:00+01:00', start: null, go: (page) => question(page).getByRole('button', { name: 'Not yet' }).click() },
  {
    name: 'saved',
    when: '2027-01-02T09:00:00+01:00',
    start: null,
    go: async (page) => {
      await question(page).getByRole('button', { name: 'Not yet' }).click();
      await question(page).getByRole('button', { name: /^This weekend/ }).click();
      await expect(page.getByTestId('trip-1')).toBeVisible();
    },
  },
  { name: 'later', when: '2026-12-30T10:00:00+01:00', start: 'later' },
  { name: 'no-weekend-left', when: '2027-06-14T10:00:00+02:00', start: 'later' },
  { name: 'before-start', when: '2026-12-30T10:00:00+01:00', start: '2027-01-04' },
  { name: 'before-start-next-week', when: '2027-01-01T10:00:00+01:00', start: '2027-01-18', go: (page) => page.getByRole('button', { name: 'Next week' }).click() },
  { name: 'start-saturday', when: '2027-01-02T10:00:00+01:00', start: '2027-01-04' },
  { name: 'start-sunday', when: '2026-12-27T10:00:00+01:00', start: '2026-12-28' },
  { name: 'trip-1', when: '2027-01-02T10:00:00+01:00', start: '2027-01-04', go: shoppingTab },
  {
    name: 'trip-1-ticked',
    when: '2027-01-02T10:00:00+01:00',
    start: '2027-01-04',
    go: async (page) => {
      await idbPut(page, 'shopTicks', { key: '2027-01-04|first-1', grams: ALL_TICKED });
      await laterAt(page, '2027-01-02T10:05:00+01:00');
      await shoppingTab(page);
      await expect(page.getByTestId('shop-first-1').getByRole('checkbox', { checked: false })).toHaveCount(0);
    },
  },
  { name: 'trip-2-sunday', when: '2026-12-27T10:00:00+01:00', start: '2026-12-28', go: shoppingTab },
  { name: 'first-monday', when: '2026-12-28T07:00:00+01:00', start: '2026-12-28' },
  { name: 'first-wednesday-shopping', when: '2026-12-30T17:00:00+01:00', start: '2026-12-28', go: shoppingTab },
  {
    name: 'progress-start-11-january',
    when: '2027-01-12T10:00:00+01:00',
    start: '2027-01-11',
    go: async (page) => {
      await idbPutAll(page, 'weights', weights('2027-01-12', 0.6));
      await laterAt(page, '2027-01-12T10:05:00+01:00');
      await tab(page, 'Progress').click();
      await expect(page.getByTestId('first-counting')).toBeVisible();
    },
  },
  { name: 'settings', when: '2026-12-30T10:00:00+01:00', start: '2026-12-28', go: (page) => tab(page, 'Settings').click() },

  // A normal week.
  { name: 'this-week', when: '2027-01-20T08:00:00+01:00', start: FROM_THE_START },
  { name: 'shopping-saturday', when: '2027-01-23T10:00:00+01:00', start: '2026-12-28', go: shoppingTab },
  {
    name: 'progress-apply',
    when: '2027-01-31T10:00:00+01:00',
    start: FROM_THE_START,
    go: async (page) => {
      await idbPutAll(page, 'weights', weights('2027-01-31', 0.1));
      await laterAt(page, '2027-01-31T10:05:00+01:00');
      await tab(page, 'Progress').click();
      await expect(page.getByTestId('change-timing')).toBeVisible();
    },
  },
  {
    name: 'shopping-eat-less',
    when: '2027-03-13T10:00:00+01:00',
    start: FROM_THE_START,
    go: async (page) => {
      await idbPut(page, 'settings', EAT_LESS, 'changes');
      await laterAt(page, '2027-03-13T10:05:00+01:00');
      await shoppingTab(page);
    },
  },

  // The last days.
  { name: 'next-week-last-days', when: '2027-06-18T10:00:00+02:00', start: FROM_THE_START, go: (page) => page.getByRole('button', { name: 'Next week' }).click() },
  { name: 'last-days-monday', when: '2027-06-21T10:00:00+02:00', start: FROM_THE_START },
  { name: 'last-days-shopping', when: '2027-06-21T10:00:00+02:00', start: FROM_THE_START, go: shoppingTab },
  { name: 'last-days-friday', when: '2027-06-25T10:00:00+02:00', start: FROM_THE_START },
  { name: 'after', when: '2027-06-26T10:00:00+02:00', start: FROM_THE_START },
];

/** Opens everything that can be opened on the screen: folded days, steps, boxes, details and prices. */
async function openEverything(page: Page): Promise<boolean> {
  const before = await page.evaluate(() => document.body.innerText.length);
  await page.evaluate(async () => {
    for (let round = 0; round < 3; round++) {
      for (const d of document.querySelectorAll('main details')) d.setAttribute('open', '');
      for (const b of document.querySelectorAll<HTMLElement>('main button[aria-expanded=false]')) b.click();
      await new Promise((r) => setTimeout(r, 50));
    }
    [...document.querySelectorAll<HTMLElement>('main button')].find((b) => b.textContent === 'Show prices')?.click();
    await new Promise((r) => setTimeout(r, 50));
  });
  const first = page.getByRole('checkbox').first();
  if (await first.count()) await first.check();
  return (await page.evaluate(() => document.body.innerText.length)) !== before;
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

/**
 * The screens above show some days and lists. This looks at every text of the plan: no piece that
 * cannot break (a long word, or a number with the word after it) is wider than the narrowest card, on
 * a 320 px phone at 200 %. A new plan file brings new product names; this names the ones to split.
 */
test('every text of the plan fits the narrowest card at 200 %', async ({ page }) => {
  const NOT_SHOWN = new Set(['changesInThisVersion', 'generatedBy', 'source', 'validFromNote', 'weekOfDate', 'daysAreFor', 'recipeId', 'ingredientId', 'id', 'pot', 'kind', 'meal']);
  const texts: string[] = [];
  const walk = (v: unknown): void => {
    if (typeof v === 'string') texts.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => NOT_SHOWN.has(k) || walk(x));
  };
  walk(plan);
  const pieces = [...new Set(texts.flatMap((t) => readable(t).split(/[ \u00AD\-/]+/)))];
  expect(pieces.length).toBeGreaterThan(500);
  await openAt(page, '2026-12-28T10:00:00+01:00');
  const tooWide = await page.evaluate(async (pieces) => {
    await document.fonts.ready;
    const span = document.createElement('span');
    span.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap;font:700 40px 'Atkinson Hyperlegible Next'";
    document.body.append(span);
    const widths = pieces.map((p) => ((span.textContent = p), [p, Math.round(span.getBoundingClientRect().width)] as const));
    // 320 px, less the screen's side padding, the card's own, and its 3 px edges.
    return widths.filter(([, w]) => w > 320 - 4 * 12.8 - 6);
  }, pieces);
  expect(tooWide).toEqual([]);
});

for (const width of WIDTHS) {
  for (const font of FONTS) {
    test.describe(`${width} px, ${font.name}`, () => {
      test.use({ viewport: { width, height: 800 } });
      for (const s of SCREENS) {
        test(`${s.name}: no sideways scroll, nothing cut off, no axe failures`, async ({ page }, testInfo) => {
          if (font.size) await page.addInitScript((size) => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = size)), font.size);
          await openAt(page, s.when, s.start);
          if (font.size) expect(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))).toBe(font.size === '200%' ? 32 : 24);
          await s.go?.(page);
          await checkPage(page, testInfo, `${s.name}-${width}-${font.name}.png`);
          if (await openEverything(page)) await checkPage(page, testInfo, `${s.name}-open-${width}-${font.name}.png`);
        });
      }
    });
  }
}
