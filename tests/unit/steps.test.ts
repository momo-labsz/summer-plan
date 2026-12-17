import { describe, it, expect } from 'vitest';
import plan from '../../src/data/rotation-weeks.json';
import { stepsForLevel, applySteps, type SwapStep, type StepLevel } from '../../src/domain/steps';
import { planDay, shopOfMeal, targetsFor, weekShops, type DayView } from '../../src/domain/plan';
import { macrosFor } from '../../src/domain/nutrition';
import { addDays } from '../../src/domain/dates';
import { ingredientMap } from './helpers';

const swaps = plan.swaps as unknown as { less: SwapStep[]; more: SwapStep[] };
const LEVELS: StepLevel[] = [-2, -1, 1, 2];
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

describe('stepsForLevel', () => {
  it('eat less uses step 1, then step 1 and 2; eat more the same; 0 uses none', () => {
    expect(stepsForLevel(swaps, 0)).toEqual([]);
    expect(stepsForLevel(swaps, -1).map((s) => s.name)).toEqual(['Eat less, step 1']);
    expect(stepsForLevel(swaps, -2).map((s) => s.name)).toEqual(['Eat less, step 1', 'Eat less, step 2 (only on top of step 1)']);
    expect(stepsForLevel(swaps, 1).map((s) => s.name)).toEqual(['Eat more, step 1']);
    expect(stepsForLevel(swaps, 2).map((s) => s.name)).toEqual(['Eat more, step 1', 'Eat more, step 2 (on top of step 1)']);
  });
});

describe('applySteps changes only breakfast, snack and the evening meal, never the pots', () => {
  for (const level of LEVELS) {
    it(`level ${level}`, () => {
      for (const letter of ['A', 'B'] as const) {
        plan.weeks[letter].days.forEach((day, i) => {
          for (const m of day.meals) {
            const out = applySteps(m as never, i, stepsForLevel(swaps, level));
            if (m.slot === 'lunch' || m.slot === 'dinner') expect(out.grams, `${letter} ${day.day} ${m.slot}`).toEqual(m.grams);
          }
        });
      }
    });
  }
});

describe('a step moves every day by the plan\'s own per-day numbers', () => {
  for (const level of LEVELS) {
    for (const letter of ['A', 'B'] as const) {
      it(`level ${level}, week ${letter}: day totals = JSON totals + JSON per-day changes, and they match the changed grams`, () => {
        const weekStart = letter === 'A' ? '2026-12-21' : '2026-12-28';
        DAYS.forEach((dayKey, i) => {
          const base = plan.weeks[letter].days[i]!;
          const v = planDay(addDays(weekStart, i), level) as DayView;
          let kcal = base.totals.kcal;
          let protein = base.totals.protein;
          for (const s of stepsForLevel(swaps, level)) {
            const p = s.perDay.find((x) => x.week === letter && x.day === dayKey)!;
            kcal += p.kcal;
            protein += p.protein;
          }
          expect(v.totals.kcal).toBeCloseTo(kcal, 6);
          expect(v.totals.protein).toBeCloseTo(protein, 6);
          // The grams the app changed give the same change (the plan rounds per day).
          const before = macrosFor(base.meals.flatMap((m) => Object.entries(m.grams).map(([ingredientId, grams]) => ({ ingredientId, grams }))), ingredientMap);
          const after = macrosFor(v.meals.flatMap((m) => Object.entries(m.grams).map(([ingredientId, grams]) => ({ ingredientId, grams }))), ingredientMap);
          expect(Math.abs(after.kcal - before.kcal - (kcal - base.totals.kcal)), `${letter} ${dayKey} kcal`).toBeLessThanOrEqual(1);
          expect(Math.abs(after.protein - before.protein - (protein - base.totals.protein)), `${letter} ${dayKey} protein`).toBeLessThanOrEqual(0.1);
        });
      });
    }
  }
});

describe('a step removes an ingredient whole, never leaving a crumb', () => {
  for (const level of LEVELS) {
    it(`level ${level}: no quick meal lists an ingredient under 1 g`, () => {
      for (const letter of ['A', 'B'] as const) {
        const weekStart = letter === 'A' ? '2027-01-04' : '2027-01-11';
        DAYS.forEach((day, i) => {
          for (const m of (planDay(addDays(weekStart, i), level) as DayView).meals) {
            for (const [id, g] of Object.entries(m.grams)) expect(g, `${letter} ${day} ${m.slot} ${id}`).toBeGreaterThanOrEqual(1);
          }
        });
      }
    });
  }
});

/** All lines of plan week n's shops, at a step level. */
const shopLines = (n: number, level: StepLevel) => weekShops(n, level).flatMap((s) => s.sections.flatMap((x) => x.lines));
const shopGrams = (n: number, level: StepLevel, shop: 0 | 1, id: string) =>
  weekShops(n, level)[shop]!.sections.flatMap((x) => x.lines).filter((l) => l.ingredientId === id).map((l) => l.nowGrams);

describe('the shop lines change as the plan\'s weekly shopping changes say', () => {
  for (const level of LEVELS) {
    for (const n of [3, 4]) {
      const letter = n % 2 ? 'A' : 'B';
      it(`level ${level}, week ${n} (${letter}): per ingredient, the lines on screen move by the weekly change (never below 0 g)`, () => {
        const lines = shopLines(n, level);
        const weekly: Record<string, number> = {};
        for (const s of stepsForLevel(swaps, level)) for (const [id, g] of Object.entries(s.weeklyShoppingGrams[letter])) weekly[id] = (weekly[id] ?? 0) + g;
        expect(Object.keys(weekly).length).toBeGreaterThan(0);
        for (const [id, change] of Object.entries(weekly)) {
          const mine = lines.filter((l) => l.ingredientId === id);
          const need = mine.reduce((a, l) => a + (l.fromStep ? 0 : l.needGrams), 0);
          const now = mine.reduce((a, l) => a + l.nowGrams, 0);
          expect(now - need, id).toBeCloseTo(Math.max(change, -need), 6);
        }
      });

      it(`level ${level}, week ${n} (${letter}): a change never adds a second line for something the week's shops already list`, () => {
        const lines = shopLines(n, level);
        const listed = new Set(lines.filter((l) => !l.fromStep).map((l) => l.ingredientId));
        expect(lines.filter((l) => l.fromStep && listed.has(l.ingredientId)).map((l) => l.ingredientId)).toEqual([]);
      });
    }
  }

  it('eat less, step 1 and 2: what the plan takes away for the whole week is gone from shop 1, and havregryn in shop 2 is 125 g less', () => {
    // Week 11 is food week A.
    for (const id of ['apple', 'knackebrod', 'fullkornsbrod', 'valnotter']) expect(shopGrams(11, -2, 0, id), id).toEqual([0]);
    expect(shopGrams(11, -2, 1, 'havregryn')).toEqual([350]);
  });

  it('eat more, step 1: the walnuts for the whole week are on shop 1\'s line, not a second bag in shop 2', () => {
    expect(shopGrams(5, 1, 0, 'valnotter')).toEqual([37.5 + 175]);
    expect(shopGrams(5, 1, 1, 'valnotter')).toEqual([]);
  });

  it('eat less, step 2 adds gurka, which no shop lists: as its own lines, by the days it is eaten', () => {
    const gurka = weekShops(11, -2).map((s) => s.sections.flatMap((x) => x.lines).filter((l) => l.ingredientId === 'gurka'));
    expect(gurka.map((ls) => ls.map((l) => [l.fromStep, l.nowGrams]))).toEqual([[[true, 450]], [[true, 600]]]);
  });
  it('targets: about 175 kcal a step, and protein never moves', () => {
    expect([-2, -1, 0, 1, 2].map((l) => targetsFor(l as StepLevel, 175))).toEqual([
      { kcal: 2250, protein: 170 },
      { kcal: 2425, protein: 170 },
      { kcal: 2600, protein: 170 },
      { kcal: 2775, protein: 170 },
      { kcal: 2950, protein: 170 },
    ]);
  });
});

describe('the last days (Monday 21 to Friday 25 June) with a step in use', () => {
  it('their quick meals are Week A\'s, so Week A\'s per-day step numbers apply to them', () => {
    type M = { slot: string; recipeId: string; grams: unknown; pot?: string };
    const quick = (meals: unknown) => (meals as M[]).filter((m) => !m.pot).map((m) => [m.slot, m.recipeId, m.grams]);
    plan.lastDays.days.forEach((d, i) => expect(quick(d.meals), d.date).toEqual(quick(plan.weeks.A.days[i]!.meals)));
  });

  for (const level of LEVELS) {
    it(`level ${level}: per ingredient, the two last shops move by their days' meal changes (never below 0 g), with no second line for a listed item`, () => {
      const steps = stepsForLevel(swaps, level);
      // The change of the meals each last shop buys for: shop 1 Monday to Wednesday's snack, shop 2
      // from Wednesday evening on.
      const change: Record<string, number> = {};
      const fromShop2: Record<string, number> = {};
      type Meal = Parameters<typeof applySteps>[0];
      plan.lastDays.days.forEach((d, i) => {
        for (const m of d.meals as unknown as Meal[]) {
          const g = applySteps(m, i, steps).grams;
          for (const id of new Set([...Object.keys(m.grams), ...Object.keys(g)])) {
            const delta = (g[id] ?? 0) - (m.grams[id] ?? 0);
            change[id] = (change[id] ?? 0) + delta;
            if (shopOfMeal(i, m.slot) === 2) fromShop2[id] = (fromShop2[id] ?? 0) + delta;
          }
        }
      });
      const lines = shopLines(27, level);
      const listedIn = (shop: number, id: string) => plan.lastDays.shops[shop]!.sections.some((s) => s.lines.some((l) => l.ingredientId === id));
      for (const [id, five] of Object.entries(change).filter(([, c]) => c !== 0)) {
        // The last shop 1 buys "until Friday 25 June" (all five days); an item only the last shop 2
        // buys covers only its own days (Monday to Wednesday came from the shop 2 before).
        const c = listedIn(1, id) && !listedIn(0, id) ? (fromShop2[id] ?? 0) : five;
        const mine = lines.filter((l) => l.ingredientId === id);
        const need = mine.reduce((a, l) => a + (l.fromStep ? 0 : l.needGrams), 0);
        const now = mine.reduce((a, l) => a + l.nowGrams, 0);
        expect(now - need, id).toBeCloseTo(Math.max(c, -need), 6);
      }
      const listed = new Set(lines.filter((l) => !l.fromStep).map((l) => l.ingredientId));
      expect(lines.filter((l) => l.fromStep && listed.has(l.ingredientId)).map((l) => l.ingredientId)).toEqual([]);
    });
  }
});

describe('the last shops with a step in use, in plain numbers', () => {
  it('the last shop 2 buys oats for Thursday and Friday only (Monday to Wednesday came from the shop 2 before): eat less leaves 2 x 50 g', () => {
    expect(shopGrams(27, -1, 1, 'havregryn')).toEqual([100]);
    expect(shopGrams(27, -2, 1, 'havregryn')).toEqual([100]);
  });

  it('the last shop 1 buys for all five days ("until Friday 25 June"): it takes the whole change', () => {
    expect(shopGrams(27, -2, 0, 'apple')).toEqual([0]);
    expect(shopGrams(27, -2, 0, 'knackebrod')).toEqual([0]);
    expect(shopGrams(27, -2, 0, 'fullkornsbrod')).toEqual([0]);
    expect(shopGrams(27, 2, 0, 'knackebrod')).toEqual([120 + 5 * 13]);
  });
});
