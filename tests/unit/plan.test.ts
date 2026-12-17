import { describe, it, expect } from 'vitest';
import plan from '../../src/data/rotation-weeks.json';
import {
  planWeekOf,
  planDay,
  cookingTonight,
  potLabel,
  startDay,
  weekShops,
  PLAN_END,
  shopOfMeal,
  quickMeal,
  type DayView,
} from '../../src/domain/plan';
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
    expect(planWeekOf('2026-12-17')).toEqual({ kind: 'before' });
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
    const weekStart = letter === 'A' ? '2026-12-21' : '2026-12-28';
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
      });
    });
  }

  it('gym: Mon, Tue, Thu; Saturday only from week 3; never Wed, Fri, Sun', () => {
    const gym = (date: string) => (planDay(date, 0) as DayView).gym;
    expect(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'].map(gym)).toEqual([true, true, false, true, false, false, false]);
    expect(gym('2027-01-02')).toBe(false); // week 2 Saturday
    expect(gym('2027-01-09')).toBe(true); // week 3 Saturday
  });

  it('every meal that is not a box is a JSON quick meal with a name and steps (the recipe library is not needed on screen)', () => {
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
});

describe('cooking tonight', () => {
  const ids = (date: string) => cookingTonight(date).map((p) => p.id);

  it('Wednesday and Friday cook their week pot; Sunday cooks next week\'s two Sunday pots', () => {
    expect(ids('2026-12-23')).toEqual(['A-wed']);
    expect(ids('2026-12-25')).toEqual(['A-fri']);
    expect(ids('2026-12-27')).toEqual(['B-sun1', 'B-sun2']);
    expect(ids('2027-01-03')).toEqual(['A-sun1', 'A-sun2']);
    expect(ids('2026-12-22')).toEqual([]);
  });

  it('Sunday 20 December, the day before the start, cooks Week A\'s two Sunday pots', () => {
    expect(ids('2026-12-20')).toEqual(['A-sun1', 'A-sun2']);
  });

  it('Sunday 20 June cooks the short last week\'s pots; nothing after the plan ends', () => {
    expect(ids('2027-06-20')).toEqual(['A-sun1', 'A-sun2']);
    expect(ids('2027-06-27')).toEqual([]);
  });

  it('pot steps are the JSON steps, word for word', () => {
    const wed = cookingTonight('2026-12-23')[0]!;
    expect(wed.steps).toEqual(plan.weeks.A.pots.find((p) => p.id === 'A-wed')!.steps);
  });
});

describe('box labels', () => {
  it.each([
    ['A-sun1', 2, 'Box 2 of 3, Sunday pot 1'],
    ['A-sun2', 3, 'Box 3 of 3, Sunday pot 2'],
    ['A-wed', 1, 'Box 1 of 4, Wednesday pot'],
    ['B-fri', 4, 'Box 4 of 4, Friday pot'],
  ])('%s box %s is "%s"', (id, box, label) => {
    expect(potLabel(id, box)).toBe(label);
  });
});

describe('the start (before Monday 21 December)', () => {
  it('has the two-part first shop and Sunday 20 December\'s cooking', () => {
    const s = startDay();
    expect(s.firstShop.map((p) => p.date)).toEqual(['2026-12-19', '2026-12-20']);
    expect(s.cooking.map((p) => p.id)).toEqual(['A-sun1', 'A-sun2']);
    expect(s.dinnerTonight).toEqual({ id: 'A-sun1', box: 1 });
  });
});

describe('shops', () => {
  it('week 1 uses the two-part first shop instead of shop 1, then shop 2 of Week A', () => {
    const shops = weekShops(1, 0);
    expect(shops.map((s) => s.key)).toEqual(['first-1', 'first-2', 'A-2']);
  });

  it('later weeks use their week letter\'s shop 1 and shop 2, line for line as the JSON lists them', () => {
    for (const n of [2, 3]) {
      const letter = n % 2 ? 'A' : 'B';
      const shops = weekShops(n, 0);
      expect(shops.map((s) => s.key)).toEqual([`${letter}-1`, `${letter}-2`]);
      shops.forEach((s, i) => {
        const j = plan.shopping.weeks[letter].shops[i]!;
        expect(s.when).toBe(j.when);
        expect(s.for).toBe(j.for);
        expect(s.usualKg).toBe(j.usualKg);
        expect(s.sections.map((sec) => ({ section: sec.section, lines: sec.lines.map((l) => [l.ingredientId, l.name, l.needGrams, l.note]) }))).toEqual(
          j.sections.map((sec) => ({ section: sec.section, lines: sec.lines.map((l) => [l.ingredientId, l.name, l.needGrams, l.note]) })),
        );
      });
    }
  });

  it('what the plan buys once a week ("for the whole week", "until next Wednesday") is in only one shop of that week', () => {
    for (const letter of ['A', 'B'] as const) {
      type Shop = { sections: { lines: { ingredientId: string; note: string }[] }[] };
      const [s1, s2] = plan.shopping.weeks[letter].shops as unknown as [Shop, Shop];
      const ids = (s: Shop) => new Set(s.sections.flatMap((x) => x.lines.map((l) => l.ingredientId)));
      const once = [s1, s2].flatMap((s) => s.sections.flatMap((x) => x.lines)).filter((l) => /for the whole week|until next Wednesday/.test(l.note));
      expect(once.length).toBeGreaterThan(0);
      for (const l of once) expect(ids(s1).has(l.ingredientId) && ids(s2).has(l.ingredientId), `${letter} ${l.ingredientId}`).toBe(false);
    }
  });

  it('marks the shops done before the week starts (shop 1, the first shop parts) apart from shop 2 on Wednesday', () => {
    expect(weekShops(1, 0).map((s) => [s.key, s.beforeWeek])).toEqual([
      ['first-1', true],
      ['first-2', true],
      ['A-2', false],
    ]);
    expect(weekShops(2, 0).map((s) => [s.key, s.beforeWeek])).toEqual([
      ['B-1', true],
      ['B-2', false],
    ]);
  });

  it('the first shop parts are line for line the JSON first shop', () => {
    const shops = weekShops(1, 0).slice(0, 2);
    shops.forEach((s, i) => {
      const j = plan.shopping.firstShop.parts[i]!;
      expect(s.title).toBe(j.title);
      expect(s.sections.flatMap((sec) => sec.lines.map((l) => [l.ingredientId, l.needGrams]))).toEqual(j.sections.flatMap((sec) => sec.lines.map((l) => [l.ingredientId, l.needGrams])));
    });
  });

  it('shop 1 covers Monday to Wednesday\'s snack, shop 2 the rest (the JSON says so for both weeks)', () => {
    for (const letter of ['A', 'B'] as const) {
      const [s1, s2] = plan.shopping.weeks[letter].shops;
      expect(s1!.for).toContain("the quick meals from Monday to Wednesday's snack");
      expect(s2!.for).toContain('the quick meals from Wednesday evening to Sunday');
    }
    expect(shopOfMeal(0, 'breakfast')).toBe(1);
    expect(shopOfMeal(2, 'snack')).toBe(1);
    expect(shopOfMeal(2, 'evening')).toBe(2);
    expect(shopOfMeal(6, 'breakfast')).toBe(2);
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
      expect(v.gym).toBe(d.gym === 'yes');
      expect(v.celebration ?? null).toBe((d as { dinner?: { text: string } }).dinner?.text ?? null);
    });
  }

  it('cooking: Sunday 20 June the two Sunday pots, Wednesday 23 the Wednesday pot, Friday 25 nothing (no Friday pot)', () => {
    const ids = (date: string) => cookingTonight(date).map((p) => p.id);
    expect(ids('2027-06-20')).toEqual(['A-sun1', 'A-sun2']);
    expect(ids('2027-06-23')).toEqual(['A-wed']);
    expect(ids('2027-06-25')).toEqual([]);
  });

  it('the shops are the two last lists, line for line; the last shop 1 is before the days start', () => {
    const shops = weekShops(27, 0);
    expect(shops.map((s) => [s.key, s.beforeWeek])).toEqual([
      ['last-1', true],
      ['last-2', false],
    ]);
    shops.forEach((s, i) => {
      const j = L.shops[i]!;
      expect([s.title, s.when, s.for, s.weight, s.kg]).toEqual([j.title, j.when, j.for, j.weight, j.kg]);
      expect(s.sections.map((sec) => ({ section: sec.section, lines: sec.lines.map((l) => [l.ingredientId, l.name, l.needGrams, l.note, l.text]) }))).toEqual(
        j.sections.map((sec) => ({ section: sec.section, lines: sec.lines.map((l) => [l.ingredientId, l.name, l.needGrams, l.note, l.text]) })),
      );
    });
  });
});

import { changeTiming } from '../../src/domain/plan';

describe('when a change starts (shown where Apply is)', () => {
  it('is the plan\'s own two lines: the Monday after the check, and what to do when shop 1 is already done', () => {
    expect(changeTiming()).toEqual([
      'A change starts on the Monday after the check.',
      "If shop 1 for that week is already done, use what you have at home until the next shop: a few bananas or apples too many don't matter. Buy the new amounts from the next shop.",
    ]);
    for (const t of changeTiming()) expect(plan.checks.text).toContain(t);
  });
});
