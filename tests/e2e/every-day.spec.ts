import { test, expect } from '@playwright/test';
import { openAt, plan } from './helpers';

/**
 * Every day of the plan, for every kind of start: all four tabs open without an error, and each says
 * what is right for that day. What is right is worked out here a second time, from the calendar and the
 * plan's file, not with the app's own code.
 */
test.use({ viewport: { width: 360, height: 780 } });

const FIRST_DAY = '2026-12-26';
const LAST_DAY = '2027-06-25';
const DAY = 86_400_000;
const plus = (date: string, days: number) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
const weekday = (date: string) => (new Date(date).getUTCDay() + 6) % 7; // 0 = Monday
const KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const ROUTINES = ['Upper', 'Lower', null, 'Push', 'Pull', 'Legs', null];

const mondayOf = (date: string) => plus(date, -weekday(date));
const weekNumber = (date: string) => Math.round((Date.parse(mondayOf(date)) - Date.parse('2026-12-21')) / DAY / 7) + 1;
const letter = (n: number) => (n % 2 === 1 ? 'A' : 'B');

/** The shops the Shopping list must show for food from `start`, in order. */
function shopsOn(date: string, start: string): string[] {
  if (date < start) return date === plus(start, -1) ? ['first-2', 'first-1'] : ['first-1', 'first-2'];
  const n = weekNumber(date);
  const next = weekday(date) >= 4 && n < 27; // from Friday the list opens on next week, all open
  const shown = next ? n + 1 : n;
  const name = shown === 27 ? 'last' : letter(shown);
  if (next) return [`${name}-1`, `${name}-2`];
  if (plus('2026-12-21', (shown - 1) * 7) === start) return shown === 1 ? ['A-2'] : [`${name}-2`, 'first-1', 'first-2'];
  return [`${name}-2`, `${name}-1`];
}

/** The gym routine of a day: nothing before 28 December, no routine on midsommarafton. */
function gymOn(date: string): string[] {
  const routine = date < '2026-12-28' || date === LAST_DAY ? null : ROUTINES[weekday(date)]!;
  return routine ? [`Gym: ${routine}`] : [];
}

const REST = (date: string) => (date < '2026-12-28' ? [] : ['Rest day']);

/** "Sunday 3 January" */
function long(date: string): string {
  const [, month, day] = date.split('-').map(Number);
  const months = ['', 'January', 'February', 'March', 'April', 'May', 'June', '', '', '', '', '', 'December'];
  return `${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][weekday(date)]} ${day} ${months[month!]}`;
}

/** What to have ready before the next of the first days with the plan's food, while that day is not over. */
function getOn(date: string, monday: string): string[] {
  const days = { sun: plus(monday, -1), mon: monday, wed: plus(monday, 2) } as const;
  return plan.foodStart.getBefore.filter((g) => days[g.day as keyof typeof days] >= date).map((g) => `Before ${long(days[g.day as keyof typeof days])}, get ${g.things}.`).slice(0, 1);
}

/** The pots of an evening with the plan's food: Wednesday cooks for its own week, Sunday for the next one. */
function potsOn(date: string): string[] {
  const n = weekNumber(date);
  if (weekday(date) === 2) return n === 27 ? ['cook-A-wed1'] : [`cook-${letter(n)}-wed1`, `cook-${letter(n)}-wed2`];
  return weekday(date) === 6 ? [`cook-${letter(n + 1)}-sun1`, `cook-${letter(n + 1)}-sun2`] : [];
}

/** "Box 2 of 3, Sunday pot 1" for a meal out of a box; Sunday's dinner is already next week's. */
function boxOf(m: { pot?: string; box?: number; isLeftover: boolean }, date: string): string | null {
  if (!m.pot) return null;
  const [l, id] = m.pot.split('-') as ['A' | 'B', string];
  const boxes = plan.weeks[l].pots.find((p) => p.id === m.pot)!.boxes;
  const day = id.startsWith('sun') ? (l === letter(weekNumber(date)) ? 'Sunday' : "next week's Sunday") : 'Wednesday';
  return `${m.isLeftover ? '' : 'Cook it tonight. '}Box ${m.box} of ${boxes}, ${day} pot ${id.slice(-1)}`;
}

/** What today's own block must hold on This week, and the sentence about the start next to it. */
function dayOn(date: string, start: string | null) {
  if (start === null) return { question: plan.foodStart.question };
  const gym = gymOn(date);
  const monday = start === 'later' ? '9999-12-31' : start;
  if (date >= monday) {
    const n = weekNumber(date);
    const json = date >= '2027-06-21' ? plan.lastDays.days[weekday(date)]! : plan.weeks[letter(n)].days[weekday(date)]!;
    const pots = potsOn(date);
    // Shop 2 on Wednesday, shop 1 on Saturday, and on Sunday for who did not go; the last days have their own.
    const shop2 = n === 27 ? 'Last shop 2' : 'Shop 2';
    const shop1 = n === 26 ? 'Last shop 1' : 'Shop 1';
    const labels = [
      ...(weekday(date) === 2 ? [shop2] : weekday(date) === 5 ? [shop1] : []),
      ...gym,
      ...(pots.length > 0 ? ['Cook evening'] : []),
      ...(date === LAST_DAY ? ['Midsommarafton'] : []),
    ];
    return {
      lead: null,
      labels: labels.length > 0 ? labels : REST(date),
      shopDay:
        weekday(date) === 2
          ? 'Before work, take a photo of your fridge and cupboard: in the store you see what is missing.'
          : weekday(date) === 6
            ? `${shop1}, if you did not go yesterday. Shop before you cook.`
            : null,
      get: mondayOf(date) === start && start > '2026-12-21' ? getOn(date, start) : [],
      firstWeek: mondayOf(date) === start,
      // First, until a line of its trips is ticked (nothing is, here); for 21 December the shop is long done.
      notStarted: mondayOf(date) !== start ? null : start > '2026-12-21' ? 'first' : 'last',
      meals: json.meals.map((m) => `meal-${m.slot}`),
      boxes: json.meals.map((m) => boxOf(m, date)).filter((b) => b !== null),
      pots,
      thaw: json.thaw.length > 0 ? `Today, move to the fridge: ${json.thaw.join('; ')}. In a bowl on the lowest shelf, to thaw for tomorrow's cooking.` : '',
      trip: null,
    };
  }
  const lead =
    start !== 'later'
      ? `Your food starts on ${long(monday)}. Eat normal meals until dinner on ${long(plus(monday, -1))}.`
      : date < '2027-06-14'
        ? 'You have not chosen a start weekend yet. Until you start, eat normal meals.'
        : 'There is no start weekend left: the plan ends on Friday 25 June. Eat normal meals and follow the gym days.';
  const nothing = { lead, shopDay: null, get: [], firstWeek: false, notStarted: null, meals: [], boxes: [], pots: [], thaw: '', trip: null };
  if (date === plus(monday, -2)) return { ...nothing, labels: ['Shop: trip 1', ...gym], trip: 'trip-1' };
  if (date === plus(monday, -1)) {
    const boxes = plan.weeks[letter(weekNumber(monday))].pots[0]!.boxes;
    return {
      ...nothing,
      labels: ['Shop: trip 2', 'Cook evening'],
      meals: ['meal-dinner', 'meal-evening', 'meal-breakfast'],
      boxes: [`Cook it tonight. Box 1 of ${boxes}, Sunday pot 1`],
      pots: potsOn(date),
      trip: 'trip-2',
    };
  }
  // Only the gym; 26 and 27 December have no day to show.
  return { ...nothing, labels: gym.length > 0 ? gym : REST(date) };
}

/** The 13 checks: every second Sunday from 3 January, each with the two weeks before its evening. */
const CHECKS = Array.from({ length: 13 }, (_, i) => ({ n: i + 1, date: plus('2027-01-03', 14 * i) }));
const LAST_CHECK = CHECKS[12]!.date;

/** The line about the first check that counts: while it, or any other check, is still to come. */
function firstCheckOn(date: string, start: string | null): string | null {
  if (date > LAST_CHECK) return null;
  if (start === null) return "No check counts yet. First say on This week if you cook the plan's food.";
  if (start === 'later') return `No check counts${date < '2027-06-14' ? ' yet' : ''}: your food has not started.`;
  // Check 1 never counts; the others do when their first week comes after the first week of plan food.
  const first = CHECKS.find((c) => c.n > 1 && plus(c.date, -13) > start);
  if (!first) return `No check counts any more. The last one, ${long(LAST_CHECK)}, still has your first week of plan food in it.`;
  return date > first.date ? null : `The first check that counts is check ${first.n}, ${long(first.date)}.`;
}

const STARTS: [name: string, start: string | null][] = [
  ['food from 21 December', '2026-12-21'],
  ['food from 28 December', '2026-12-28'],
  ['food from 4 January', '2027-01-04'],
  ['food from 1 February', '2027-02-01'],
  ['food from 17 May', '2027-05-17'],
  ['food from 14 June, the last start', '2027-06-14'],
  ['no start weekend chosen', 'later'],
  ['no answer', null],
];

for (const [name, start] of STARTS) {
  test(`every day from 26 December to 25 June, ${name}: all four tabs are right and without an error`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await openAt(page, `${FIRST_DAY}T10:00:00Z`, start);

    for (let date = FIRST_DAY; date <= LAST_DAY; date = plus(date, 1)) {
      // The app stays open all these months.
      await page.clock.setFixedTime(new Date(`${date}T10:00:00Z`));
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await page.waitForSelector(`main[data-today="${date}"]`);
      const seen = await page.evaluate(async (date) => {
        const until = async (what: string, ok: () => boolean) => {
          for (let i = 0; i < 400; i++) {
            if (ok()) return;
            await new Promise((r) => setTimeout(r, 5));
          }
          throw new Error(`${date}: never saw ${what}`);
        };
        const main = document.querySelector('main')!;
        const broken: string[] = [];
        const check = (where: string) => {
          if (main.querySelector('[role=alert]')) broken.push(`${where}: ${main.querySelector('[role=alert]')!.textContent}`);
          if (/undefined|NaN|\bnull\b|\[object/.test(main.textContent ?? '')) broken.push(`${where}: a value is missing`);
        };
        const open = async (tab: string) => {
          [...document.querySelectorAll<HTMLElement>('nav button')].find((b) => b.textContent === tab)!.click();
          await until(tab, () => document.querySelector('nav [aria-current]')?.textContent === tab);
        };
        /** Opens the other week too, where there is a switch, and comes back. */
        const otherWeek = async (where: string) => {
          const other = main.querySelector<HTMLElement>('.week-switch-btn[aria-pressed=false]');
          if (!other) return false;
          const back = main.querySelector<HTMLElement>('.week-switch-btn[aria-pressed=true]')!.textContent;
          other.click();
          await until('the other week', () => main.querySelector('.week-switch-btn[aria-pressed=true]')?.textContent !== back);
          check(`${where}, the other week`);
          [...main.querySelectorAll<HTMLElement>('.week-switch-btn')].find((b) => b.textContent === back)!.click();
          await until('this week again', () => main.querySelector('.week-switch-btn[aria-pressed=true]')?.textContent === back);
          return true;
        };
        const ids = (root: Element, selector: string) => [...root.querySelectorAll(selector)].map((e) => e.getAttribute('data-testid'));
        /** The text as a person reads it, without the marks for a big font. */
        const text = (e: Element | null | undefined) => e?.textContent!.replace(/\u00AD/g, '').replace(/\u00A0/g, ' ') ?? '';

        await open('This week');
        // The first food week reads its ticks before it shows its days.
        const itsDays = () => until('the days', () => main.querySelector('.day, .question, [data-testid=food-lead]') !== null);
        await itsDays();
        check('This week');
        const weekSwitch = await otherWeek('This week');
        await itsDays();
        const question = main.querySelector('.question h2')?.textContent;
        const block = main.querySelector('.day.is-today');
        const notStarted = [...main.querySelectorAll('button')].find((b) => b.textContent === 'I did not start yet');
        const all = (selector: string) => [...(block?.querySelectorAll(selector) ?? [])];
        const week = question
          ? { question }
          : {
              lead: text(main.querySelector('[data-testid=food-lead]')) || null,
              labels: all('.badge').map(text),
              shopDay: text(all('[data-testid=shop-day]')[0]) || null,
              get: all('[data-testid=things-to-get]').map(text),
              firstWeek: main.textContent!.includes("This is your first week with the plan's food."),
              notStarted: !notStarted ? null : notStarted === block?.querySelector('.day-body')?.firstElementChild ? 'first' : notStarted === main.lastElementChild ? 'last' : 'elsewhere',
              meals: block ? ids(block, 'article[data-testid^=meal-]') : [],
              boxes: all('[data-testid=box-label]').map(text),
              pots: block ? ids(block, '[data-testid^=cook-]') : [],
              thaw: text(all('[data-testid=thaw]')[0]),
              trip: (block && ids(block, '[data-testid^=trip-]')[0]) ?? null,
            };

        await open('Shopping list');
        const shopIds = () => ids(main, '[data-testid^=shop-first-], [data-testid^=shop-A-], [data-testid^=shop-B-], [data-testid^=shop-last-]');
        if (shopIds().length > 0) await until('the lines', () => main.querySelectorAll('.shop-line').length > 10);
        check('Shopping list');
        const shopping = { question: main.querySelector('.question h2')?.textContent ?? null, shops: shopIds().map((s) => s!.replace('shop-', '')), empty: main.textContent!.includes('There is no shopping list') };
        await otherWeek('Shopping list');

        await open('Progress');
        await until('the checks', () => main.querySelector('.all-checks') !== null);
        check('Progress');
        const firstCheck = text(main.querySelector('[data-testid=first-counting] .lead')) || null;
        await open('Settings');
        await until('the food start', () => main.querySelector('[data-testid=food-start-answer]') !== null);
        check('Settings');
        return { week, weekSwitch, shopping, firstCheck, broken };
      }, date);

      expect(seen.broken, date).toEqual([]);
      expect(seen.week, `This week on ${date}`).toEqual(dayOn(date, start));
      expect(seen.firstCheck, `Progress on ${date}`).toBe(firstCheckOn(date, start));
      expect(seen.weekSwitch, `week switch on ${date}`).toBe(start !== null && weekday(date) >= 4 && date < '2027-06-21');
      const wanted =
        start === null
          ? { question: plan.foodStart.question, shops: [], empty: false }
          : start === 'later'
            ? { question: date < '2027-06-14' ? plan.foodStart.chooseWeekend : null, shops: [], empty: date >= '2027-06-14' }
            : { question: null, shops: shopsOn(date, start), empty: false };
      expect(seen.shopping, `Shopping list on ${date}`).toEqual(wanted);
    }
    expect(errors).toEqual([]);
  });
}

test('the oracle above knows the gym week of the plan', () => {
  expect(ROUTINES).toEqual(KEYS.map((k) => plan.gym.week[k]));
});
