import { describe, it, expect } from 'vitest';
import plan from '../../src/data/rotation-weeks.json';
import {
  changeTiming,
  cookingTonight,
  gymOn,
  GYM_START,
  planDay,
  planWeekOf,
  PLAN_END,
  PLAN_START,
  potLabel,
  quickMeal,
  startSunday,
  VALID_FROM,
  type DayView,
} from '../../src/domain/plan';
import { firstShop, shopOn, weekShops, type ShopView } from '../../src/domain/shopping';
import type { StepLevel } from '../../src/domain/steps';
import { addDays } from '../../src/domain/dates';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

describe('planWeekOf (week n = floor(days since 2026-12-21 / 7) + 1; odd A, even B)', () => {
  it.each([
    ['2026-12-21', 1, 'A', '2026-12-21'],
    ['2026-12-27', 1, 'A', '2026-12-21'],
    ['2026-12-28', 2, 'B', '2026-12-28'],
    ['2027-01-04', 3, 'A', '2027-01-04'],
    ['2027-03-28', 14, 'B', '2027-03-22'], // the summer-time Sunday
    ['2027-03-29', 15, 'A', '2027-03-29'],
    ['2027-06-20', 26, 'B', '2027-06-14'],
    ['2027-06-21', 27, 'A', '2027-06-21'], // the short last week, Monday to Friday
    ['2027-06-25', 27, 'A', '2027-06-21'], // midsommarafton, the last day
  ])('%s is week %s (%s), starting %s', (date, n, letter, weekStart) => {
    expect(planWeekOf(date)).toEqual({ kind: 'week', n, letter, weekStart });
  });

  it('is "before" until Sunday 20 December, and "done" after Friday 25 June', () => {
    expect(planWeekOf('2026-12-20')).toEqual({ kind: 'before' });
    expect(PLAN_END).toBe('2027-06-25');
    expect(planWeekOf('2027-06-26')).toEqual({ kind: 'done' });
  });

  it('agrees with the JSON rule text', () => {
    expect(plan.weekOfDate).toBe('plan week n = floor(days since startDate / 7) + 1; odd n = A, even n = B');
  });
});

describe('planDay: every day shows exactly the JSON meals (level 0)', () => {
  for (const letter of ['A', 'B'] as const) {
    const weekStart = letter === 'A' ? '2027-01-04' : '2026-12-28';
    DAYS.forEach((day, i) => {
      it(`week ${letter} ${day}`, () => {
        const v = planDay(addDays(weekStart, i), 0) as DayView;
        const j = plan.weeks[letter].days[i]!;
        expect(v.weekLetter).toBe(letter);
        expect(v.meals.map((m) => ({ slot: m.slot, recipeId: m.recipeId, grams: m.grams, kcal: m.kcal, protein: m.protein, pot: m.pot, box: m.box }))).toEqual(
          j.meals.map((m) => ({ slot: m.slot, recipeId: m.recipeId, grams: m.grams, kcal: m.kcal, protein: m.protein, pot: (m as { pot?: string }).pot, box: (m as { box?: number }).box })),
        );
        expect(v.totals).toEqual(j.totals);
        expect(v.thaw).toEqual(j.thaw);
        expect(v.gym).toEqual({ routine: j.gym });
      });
    });
  }

  it('every meal that is not a box is a JSON quick meal with a name and steps', () => {
    for (const letter of ['A', 'B'] as const) {
      for (const d of plan.weeks[letter].days) {
        for (const m of d.meals.filter((m) => !(m as { pot?: string }).pot)) {
          const q = quickMeal(m.recipeId);
          expect(q, `${letter} ${d.day} ${m.recipeId}`).toBeDefined();
          expect(q!.name.length).toBeGreaterThan(0);
          expect(q!.steps.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('the last week has Monday to Friday only', () => {
    expect(planDay('2027-06-25', 0)).not.toBeNull();
    expect(planDay('2027-06-26', 0)).toBeNull();
  });

  it('the file is right from Saturday 26 December', () => {
    expect(VALID_FROM).toBe('2026-12-26');
  });
});

describe('gym: the routine of a day, from Monday 28 December', () => {
  it('names the routine, and null is a rest day', () => {
    expect(GYM_START).toBe('2026-12-28');
    const week = DAYS.map((_, i) => gymOn(addDays('2026-12-28', i))?.routine);
    expect(week).toEqual(['Upper', 'Lower', null, 'Push', 'Pull', 'Legs', null]);
    expect(week).toEqual(DAYS.map((d) => plan.gym.week[d]));
  });

  it('before 28 December the plan says nothing about the gym: not a gym day, not a rest day', () => {
    for (const date of ['2026-12-21', '2026-12-26', '2026-12-27']) {
      expect(gymOn(date), date).toBeNull();
      expect((planDay(date, 0) as DayView).gym, date).toBeNull();
    }
  });

  it('the last days have their own gym days (no Pull on midsommarafton); nothing after the plan', () => {
    expect(plan.lastDays.days.map((d) => gymOn(d.date)?.routine)).toEqual(plan.lastDays.days.map((d) => d.gym));
    expect(gymOn('2027-06-25')).toEqual({ routine: null });
    expect(gymOn('2027-06-26')).toBeNull();
  });
});

describe('cooking tonight', () => {
  const ids = (date: string) => cookingTonight(date).map((p) => p.id);

  it('Wednesday cooks the week\'s two Wednesday pots, Sunday next week\'s two Sunday pots, no other day cooks', () => {
    expect(ids('2026-12-30')).toEqual(['B-wed1', 'B-wed2']);
    expect(ids('2027-01-06')).toEqual(['A-wed1', 'A-wed2']);
    expect(ids('2026-12-27')).toEqual(['B-sun1', 'B-sun2']);
    expect(ids('2027-01-03')).toEqual(['A-sun1', 'A-sun2']);
    for (const date of ['2026-12-28', '2026-12-29', '2026-12-31', '2027-01-01', '2027-01-02']) expect(ids(date), date).toEqual([]);
  });

  it('Sunday 20 June cooks the last days\' two Sunday pots; nothing after the plan ends', () => {
    expect(ids('2027-06-20')).toEqual(['A-sun1', 'A-sun2']);
    expect(ids('2027-06-27')).toEqual([]);
  });

  it('pot steps are the JSON steps, word for word', () => {
    const wed = cookingTonight('2027-01-06');
    expect(wed.map((p) => p.steps)).toEqual(['A-wed1', 'A-wed2'].map((id) => plan.weeks.A.pots.find((p) => p.id === id)!.steps));
  });

  it('on every day, a box "cooked tonight" is from a pot cooked that evening, and every other box from an earlier pot', () => {
    for (let date = '2026-12-28'; date <= PLAN_END; date = addDays(date, 1)) {
      const tonight = ids(date);
      for (const m of (planDay(date, 0) as DayView).meals.filter((m) => m.potInfo)) {
        expect(tonight.includes(m.potInfo!.id), `${date} ${m.slot} ${m.potInfo!.id}`).toBe(m.potInfo!.cookedTonight);
      }
    }
  });
});

describe('box labels', () => {
  it.each([
    ['A-sun1', 2, 'Box 2 of 3, Sunday pot 1'],
    ['A-sun2', 3, 'Box 3 of 3, Sunday pot 2'],
    ['A-wed1', 1, 'Box 1 of 4, Wednesday pot 1'],
    ['B-wed2', 4, 'Box 4 of 4, Wednesday pot 2'],
  ])('%s box %s is "%s"', (id, box, label) => {
    expect(potLabel(id, box)).toBe(label);
  });
});

/** What a shop shows, next to what the JSON says. */
const lineOf = (l: { ingredientId: string; name: string; needGrams: number; text: string[] }) => [l.ingredientId, l.name, l.needGrams, l.text];
const linesOf = (sections: { section: string; lines: Parameters<typeof lineOf>[0][] }[]) => sections.map((s) => ({ section: s.section, lines: s.lines.map(lineOf) }));

describe('the first shop, for an empty kitchen, before any first Monday', () => {
  it.each([
    ['2026-12-28', 'B'],
    ['2027-01-04', 'A'],
    ['2027-01-11', 'B'],
    ['2027-01-18', 'A'],
    ['2027-05-10', 'A'],
    ['2027-05-17', 'B'],
    ['2027-06-07', 'A'],
    ['2027-06-14', 'B'],
  ] as const)('food from %s: the list before Week %s', (monday, letter) => {
    const f = firstShop(monday, 0);
    expect(f.letter).toBe(letter);
    expect(f.intro).toEqual(plan.shopping.firstShops[letter].intro);
  });

  it('has two trips, line for line as the JSON lists them, each with its day, its note, its spices and its product notes', () => {
    for (const [monday, letter] of [['2026-12-28', 'B'], ['2027-01-04', 'A']] as const) {
      const f = firstShop(monday, 0);
      const j = plan.shopping.firstShops[letter];
      expect(f.trips.map((t) => t.days)).toEqual([[addDays(monday, -2)], [addDays(monday, -1)]]);
      f.trips.forEach((t, i) => {
        const p = j.parts[i]!;
        expect([t.key, t.kg, t.note, t.atHome]).toEqual([`first-${p.part}`, p.kg, p.note, p.atHome]);
        expect(t.atHome, t.key).toMatch(/\S/);
        expect(t.spices).toEqual(j.spices);
        expect(t.productNotes).toEqual(j.productNotes);
        expect(linesOf(t.sections)).toEqual(linesOf(p.sections as never));
      });
    }
  });
});

describe('the first shop with an eat less or eat more step in use', () => {
  /** Mondays of the first food week: Week B and Week A. */
  const STARTS = [['2026-12-28', 'B'], ['2027-01-04', 'A'], ['2027-06-14', 'B'], ['2027-06-07', 'A']] as const;
  const needs = (monday: string, level: StepLevel) =>
    Object.fromEntries(firstShop(monday, level).trips.flatMap((t) => t.sections.flatMap((s) => s.lines.map((l) => [l.ingredientId, Math.round(l.nowGrams)]))));

  it('the rule behind it gives the plan\'s own amounts: shop 2\'s foods until Wednesday\'s snack, the others for the whole week', () => {
    const inPots = new Set(Object.values(plan.weeks).flatMap((w) => w.pots.flatMap((p) => Object.keys(p.grams))));
    let checked = 0;
    for (const [monday, letter] of STARTS) {
      const onWednesday = new Set(plan.shopping.weeks[letter].shops[1]!.sections.flatMap((s) => s.lines.map((l) => l.ingredientId)));
      const eaten: Record<string, number> = {};
      for (let i = -1; i <= 6; i++) {
        for (const m of (planDay(addDays(monday, i), 0) as DayView).meals.filter((m) => !m.pot && (i >= 0 || m.slot === 'evening'))) {
          for (const [id, g] of Object.entries(m.grams)) {
            const beforeShop2 = i < 2 || (i === 2 && m.slot !== 'evening');
            if (beforeShop2 || !onWednesday.has(id)) eaten[id] = (eaten[id] ?? 0) + g;
          }
        }
      }
      for (const [id, g] of Object.entries(eaten).filter(([id]) => !inPots.has(id))) {
        expect(Math.abs(needs(monday, 0)[id]! - g), `${monday} ${id}: ${g} g`).toBeLessThanOrEqual(0.6);
        checked++;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(40);
  });

  it.each([
    // [level, what the trips need now; 0 = the line is gone], for the food weeks A and B
    [-1, { banan: 0, havregryn: 150, valnotter: 0 }, { banan: 0, havregryn: 150, valnotter: 0 }],
    [-2, { banan: 0, havregryn: 150, valnotter: 0, apple: 0, gurka: 450, knackebrod: 0, fullkornsbrod: 0 }, { banan: 0, havregryn: 150, valnotter: 0, apple: 0, gurka: 450, knackebrod: 0, fullkornsbrod: 0, rapsolja: 45 }],
    [1, { valnotter: 213 }, { valnotter: 213 }],
    [2, { valnotter: 213, mellanmjolk: 1341, knackebrod: 304 }, { valnotter: 213, mellanmjolk: 1341, knackebrod: 264 }],
  ] as const)('level %s: only the food of that step changes', (level, a, b) => {
    for (const [monday, letter] of STARTS) {
      const [before, now] = [needs(monday, 0), needs(monday, level)];
      const changed = Object.fromEntries([...new Set([...Object.keys(before), ...Object.keys(now)])].filter((id) => before[id] !== now[id]).map((id) => [id, now[id] ?? 0]));
      expect(changed, monday).toEqual(letter === 'A' ? a : b);
    }
  });

  it('a changed food stays on the trip that lists it; what only a step needs is once on trip 2', () => {
    for (const [monday] of STARTS) {
      const places = (level: StepLevel) => firstShop(monday, level).trips.flatMap((t) => t.sections.flatMap((s) => s.lines.map((l) => `${t.key} ${l.ingredientId}`)));
      const plain = places(0);
      for (const level of [-1, 1, 2] as const) expect(places(level).filter((p) => !plain.includes(p)), `${monday} ${level}`).toEqual([]);
      expect(places(-2).filter((p) => !plain.includes(p)), monday).toEqual(['first-2 gurka']);
    }
  });

  it('the first food week shows the same trips, and shop 2 with the plan\'s own step numbers', () => {
    for (const level of [-2, -1, 1, 2] as const) {
      const [trip1, trip2, shop2] = weekShops(3, level, '2027-01-04');
      expect([trip1, trip2]).toEqual(firstShop('2027-01-04', level).trips);
      const grams = (s: ShopView) => s.sections.map((x) => [x.section, x.lines.map((l) => [l.ingredientId, l.needGrams, l.deltaGrams, l.nowGrams, l.fromStep])]);
      expect(grams(shop2!)).toEqual(grams(weekShops(3, level, '2026-12-28')[1]!));
    }
  });
});

describe('the start Sunday', () => {
  it('cooks the first food week\'s two Sunday pots; dinner is box 1 of the first, the evening meal is that Sunday\'s own, and Monday\'s oats start tonight', () => {
    const s = startSunday('2026-12-28');
    expect(s.cooking.map((p) => p.id)).toEqual(['B-sun1', 'B-sun2']);
    expect(s.dinner.potInfo).toMatchObject({ id: 'B-sun1', box: 1, cookedTonight: true });
    expect(s.evening.recipeId).toBe(plan.weeks.A.days[6]!.meals.find((m) => m.slot === 'evening')!.recipeId);
    expect(s.breakfast.recipeId).toBe(plan.weeks.B.days[0]!.meals.find((m) => m.slot === 'breakfast')!.recipeId);
    expect(quickMeal(s.breakfast.recipeId)!.steps[0]).toMatch(/^The evening before/);
  });

  it('works for every start weekend of the plan', () => {
    for (let monday = '2026-12-28'; monday <= '2027-06-14'; monday = addDays(monday, 7)) {
      const s = startSunday(monday);
      const letter = planWeekOf(monday).kind === 'week' ? (planWeekOf(monday) as { letter: string }).letter : '?';
      expect(s.cooking.map((p) => p.id), monday).toEqual([`${letter}-sun1`, `${letter}-sun2`]);
      expect(s.dinner.potInfo, monday).toMatchObject({ id: `${letter}-sun1`, box: 1, cookedTonight: true });
      expect(s.evening.slot, monday).toBe('evening');
    }
  });
});

describe('the shops of a week', () => {
  const keys = (shops: ShopView[]) => shops.map((s) => s.key);

  it('week 1, food from 21 December: only shop 2 (the old first list is not in this file)', () => {
    expect(keys(weekShops(1, 0, PLAN_START))).toEqual(['A-2']);
  });

  it('the first food week of a later start: the two trips, then shop 2', () => {
    expect(keys(weekShops(2, 0, '2026-12-28'))).toEqual(['first-1', 'first-2', 'B-2']);
    expect(keys(weekShops(3, 0, '2027-01-04'))).toEqual(['first-1', 'first-2', 'A-2']);
    expect(keys(weekShops(26, 0, '2027-06-14'))).toEqual(['first-1', 'first-2', 'B-2']);
  });

  it('every other week: shop 1 and shop 2 of its food week, line for line as the JSON lists them, with their days and shop 1\'s note', () => {
    for (const [n, start] of [[2, PLAN_START], [3, PLAN_START], [3, '2026-12-28'], [4, '2027-01-04']] as const) {
      const letter = n % 2 ? 'A' : 'B';
      const monday = addDays(PLAN_START, (n - 1) * 7);
      const shops = weekShops(n, 0, start);
      expect(keys(shops)).toEqual([`${letter}-1`, `${letter}-2`]);
      expect(shops.map((s) => s.days)).toEqual([[addDays(monday, -2), addDays(monday, -1)], [addDays(monday, 2)]]);
      shops.forEach((s, i) => {
        const j = plan.shopping.weeks[letter].shops[i]! as (typeof plan.shopping.weeks.A.shops)[number] & { note?: string };
        expect([s.when, s.for, s.weight, s.note]).toEqual([j.when, j.for, j.weight, j.note]);
        expect(linesOf(s.sections)).toEqual(linesOf(j.sections as never));
      });
      expect(shops[0]!.note).toMatch(/^Do this at home first: count everything in your fridge/);
      expect(shops[1]!.note).toBeUndefined();
    }
  });

  it('shop 2 of the first food week names the spices the first shop did not have, all of them for that Wednesday\'s pots', () => {
    for (const [n, monday, spices] of [[2, '2026-12-28', ['currypulver', 'oregano']], [3, '2027-01-04', ['chilipulver', 'spiskummin']]] as const) {
      const letter = n % 2 ? 'A' : 'B';
      const [first, , shop2] = weekShops(n, 0, monday);
      expect(shop2!.spices, letter).toEqual(spices);
      const wednesday = plan.weeks[letter].pots.filter((p) => p.id.includes('-wed')).flatMap((p) => p.spices);
      for (const s of spices) expect(wednesday, s).toContain(s);
      // Together with the first shop, nothing of the week is missing, and no note about them is lost.
      expect([...first!.spices!, ...shop2!.spices!].sort()).toEqual([...plan.shopping.weeks[letter].spices].sort());
      expect([...first!.productNotes!, ...shop2!.productNotes!], letter).toEqual(plan.shopping.weeks[letter].productNotes);
    }
    for (const s of [...weekShops(3, 0, '2026-12-28'), ...weekShops(1, 0, PLAN_START)]) expect(s.spices, s.key).toBeUndefined();
  });

  it('shop 2 of the first food week does not say what is enough in most weeks: the trips leave less than a shop 1', () => {
    // Trip 2 for week A has 120 g of ham, and that is eaten by Wednesday. "Most weeks only the 200 g
    // pack: what is left from shop 1 covers the rest" would leave Sunday's evening meal without.
    for (const [n, start] of [[2, '2026-12-28'], [3, '2027-01-04']] as const) {
      const texts = (from: string) => weekShops(n, 0, from).at(-1)!.sections.flatMap((s) => s.lines.flatMap((l) => l.text));
      const mostWeeks = texts(PLAN_START).filter((t) => t.startsWith('Most weeks '));
      expect(mostWeeks, start).toHaveLength(1);
      expect(texts(start), start).toEqual(texts(PLAN_START).filter((t) => !mostWeeks.includes(t)));
    }
  });

  it('marks what is bought before the week starts (shop 1, the two trips) apart from shop 2 on Wednesday', () => {
    expect(weekShops(2, 0, '2026-12-28').map((s) => s.beforeWeek)).toEqual([true, true, false]);
    expect(weekShops(3, 0, '2026-12-28').map((s) => s.beforeWeek)).toEqual([true, false]);
    expect(weekShops(27, 0, '2026-12-28').map((s) => s.beforeWeek)).toEqual([true, false]);
  });
});

describe('the shop days: shop 2 on Wednesday, the next week\'s shop 1 on Saturday', () => {
  it.each([
    ['2026-12-26', 'B-1'], // Saturday of week 1
    ['2026-12-30', 'B-2'],
    ['2027-01-02', 'A-1'],
    ['2027-01-06', 'A-2'],
    ['2027-06-19', 'last-1'],
    ['2027-06-23', 'last-2'],
    ['2026-12-27', null],
    ['2026-12-28', null],
    ['2027-01-01', null],
    ['2027-06-25', null],
    ['2027-06-26', null], // the plan is over
    ['2020-01-01', null],
  ])('%s: %s', (date, key) => {
    expect(shopOn(date)).toBe(key);
  });

  it('agrees with the days of the lists, every week of the plan', () => {
    for (let n = 2; n <= 27; n++) {
      const [shop1, shop2] = weekShops(n, 0, PLAN_START);
      expect(shopOn(shop1!.days[0]!), `shop 1 of week ${n}`).toBe(shop1!.key);
      expect(shopOn(shop2!.days[0]!), `shop 2 of week ${n}`).toBe(shop2!.key);
    }
  });
});

describe('the last days, Monday 21 to Friday 25 June (lastDays)', () => {
  const L = plan.lastDays;
  type LastMeal = (typeof L.days)[number]['meals'][number] & { pot?: string; box?: number; optional?: boolean };
  const view = (m: LastMeal) => ({ slot: m.slot, recipeId: m.recipeId, grams: m.grams, kcal: m.kcal, protein: m.protein, pot: m.pot, box: m.box, optional: m.optional });

  it("the last days are the JSON's food week (lastDays.foodWeek) and its number of days", () => {
    expect(planWeekOf(L.from)).toMatchObject({ letter: L.foodWeek });
    expect(L.days.map((d) => d.date)).toEqual(Array.from({ length: L.days.length }, (_, i) => addDays(L.from, i)));
    expect(L.days[L.days.length - 1]!.date).toBe(L.to);
  });

  it('the plan ends on lastDays.to; the day after is the after view', () => {
    expect(PLAN_END).toBe(L.to);
    expect(planWeekOf(L.from)).toEqual({ kind: 'week', n: 27, letter: 'A', weekStart: L.from });
    expect(planWeekOf(addDays(L.to, 1))).toEqual({ kind: 'done' });
  });

  for (const d of L.days) {
    it(`${d.date}: exactly the JSON day (meals, the optional evening meal, totals, thaw, gym, the celebration)`, () => {
      const v = planDay(d.date, 0) as DayView;
      expect(v.meals.map((m) => view(m as unknown as LastMeal))).toEqual((d.meals as LastMeal[]).map(view));
      expect(v.totals).toEqual(d.totals);
      expect(v.thaw).toEqual(d.thaw);
      expect(v.gym).toEqual({ routine: d.gym });
      expect(v.celebration ?? null).toBe((d as { dinner?: { text: string } }).dinner?.text ?? null);
    });
  }

  it('cooking: Wednesday 23 June only Wednesday pot 1, the last pot; Friday 25 nothing', () => {
    const ids = (date: string) => cookingTonight(date).map((p) => p.id);
    expect(ids('2027-06-23')).toEqual(['A-wed1']);
    expect(ids('2027-06-25')).toEqual([]);
  });

  it('the shops are the two last lists, line for line, with their days and shop 1\'s note', () => {
    const shops = weekShops(27, 0, PLAN_START);
    expect(shops.map((s) => [s.key, s.days])).toEqual([
      ['last-1', ['2027-06-19', '2027-06-20']],
      ['last-2', ['2027-06-23']],
    ]);
    shops.forEach((s, i) => {
      const j = L.shops[i]! as (typeof L.shops)[number] & { note?: string };
      expect([s.when, s.for, s.weight, s.note]).toEqual([j.when, j.for, j.weight, j.note]);
      expect(linesOf(s.sections)).toEqual(linesOf(j.sections as never));
    });
  });
});

describe('when a change starts (shown where Apply is)', () => {
  it('is the plan\'s own two lines: the Monday after the check, and what to do when shop 1 is already done', () => {
    expect(changeTiming()).toEqual([
      'A change starts on the Monday after the check.',
      "If shop 1 for that week is already done, use what you have at home until the next shop: a few bananas or apples too many don't matter. Buy the new amounts from the next shop.",
    ]);
    for (const t of changeTiming()) expect(plan.checks.text).toContain(t);
  });
});
