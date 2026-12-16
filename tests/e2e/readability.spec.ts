import { test, expect, type Page } from '@playwright/test';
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
      const r = indexedDB.open('summer-plan', 1);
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

/** Opens a tab and puts it in a busy state: an open recipe, an open day, a ticked line. */
async function openTab(page: Page, name: (typeof TABS)[number]) {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  if (name === 'This week') {
    await page.getByTestId('meal-lunch').first().getByRole('button', { name: 'Show recipe' }).click();
    await page.getByRole('button', { name: /Friday 22 January/ }).click();
  }
  if (name === 'Shopping list') {
    const label = await page.getByRole('checkbox').first().getAttribute('aria-label');
    await page.getByRole('checkbox', { name: label! }).check();
  }
  if (name === 'Progress') await expect(page.locator('svg.chart-svg')).toBeVisible();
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

      for (const name of TABS) {
        test(`${name}: no sideways scroll, nothing cut off, no axe failures`, async ({ page }, testInfo) => {
          await openTab(page, name);

          const scroll = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
          expect(scroll.sw, 'page scrolls sideways').toBeLessThanOrEqual(scroll.iw);

          const cut = await page.evaluate(() => {
            const found: string[] = [];
            for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
              if (!el.textContent?.trim() || el.closest('[hidden]')) continue;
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
              if (!n.textContent?.trim() || n.parentElement?.closest('[hidden]') || srOnly(n.parentElement)) continue;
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
              if (!text.trim() || n.parentElement?.closest('[hidden]')) continue;
              for (const m of text.matchAll(/[^\s\-­]+/g)) {
                const range = document.createRange();
                range.setStart(n, m.index);
                range.setEnd(n, m.index + m[0].length);
                const tops = new Set(Array.from(range.getClientRects()).filter((r) => r.width > 0).map((r) => Math.round(r.top)));
                if (tops.size > 1) found.push(m[0]);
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
              if (!n.textContent?.trim() || n.parentElement?.closest('[hidden]') || srOnly(n.parentElement)) continue;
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
            Array.from(document.querySelectorAll<HTMLElement>('button, a, input:not([type=checkbox]):not([type=file]), label.tick-row'))
              .filter((el) => !el.closest('[hidden]') && el.getClientRects().length > 0)
              .map((el) => ({ el, r: el.getBoundingClientRect() }))
              .filter(({ r }) => r.width < 47.5 || r.height < 47.5)
              .map(({ el, r }) => `${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`),
          );
          expect(small, 'tap targets under 48 px').toEqual([]);

          const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag2aaa']).analyze();
          expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);

          const file = `${name.toLowerCase().replace(/ /g, '-')}-${width}-${font.name}.png`;
          await page.screenshot({ path: `test-results/screens/${file}`, fullPage: true });
          testInfo.annotations.push({ type: 'screenshot', description: file });
        });
      }
    });
  }
}
