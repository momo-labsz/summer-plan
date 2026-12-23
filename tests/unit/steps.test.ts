import { describe, it, expect } from 'vitest';
import plan from '../../src/data/rotation-weeks.json';
import { stepsForLevel, applySteps, type SwapStep, type StepLevel } from '../../src/domain/steps';
import { planDay, PLAN_START, targetsFor, type DayView } from '../../src/domain/plan';
import { weekShops } from '../../src/domain/shopping';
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
        const weekStart = letter === 'A' ? '2027-01-04' : '2026-12-28';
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

type StepGrams = { less: { step: number; grams: Record<string, number> }[]; more: { step: number; grams: Record<string, number> }[] };
type JsonShop = { stepGrams: StepGrams; sections: { lines: { ingredientId: string; needGrams: number }[] }[] };

/** Every shop of the plan that has step numbers: both food weeks and the last days. */
const SHOPS: { name: string; n: number; index: 0 | 1; json: JsonShop }[] = [
  ...(['A', 'B'] as const).flatMap((l) => ([0, 1] as const).map((index) => ({ name: `${l}-${index + 1}`, n: l === 'A' ? 11 : 12, index, json: plan.shopping.weeks[l].shops[index] as unknown as JsonShop }))),
  ...([0, 1] as const).map((index) => ({ name: `last-${index + 1}`, n: 27, index, json: plan.lastDays.shops[index] as unknown as JsonShop })),
];
const linesOf = (n: number, level: StepLevel, index: 0 | 1) => weekShops(n, level, PLAN_START)[index]!.sections.flatMap((s) => s.lines);
/** The grams a line shows now, or null when the shop does not have it. */
const gramsOf = (n: number, level: StepLevel, index: 0 | 1, id: string) => linesOf(n, level, index).find((l) => l.ingredientId === id)?.nowGrams ?? null;

describe("a step changes each shop by the plan's own numbers (stepGrams), never by the app's own split", () => {
  for (const { name, n, index, json } of SHOPS) {
    for (const level of LEVELS) {
      it(`${name}, level ${level}: every amount is the plan's need plus the steps in use; a need of 0 leaves the line out`, () => {
        const steps = level < 0 ? json.stepGrams.less : json.stepGrams.more;
        const change: Record<string, number> = {};
        for (const s of steps.filter((s) => s.step <= Math.abs(level))) for (const [id, g] of Object.entries(s.grams)) change[id] = (change[id] ?? 0) + g;
        const need = Object.fromEntries(json.sections.flatMap((s) => s.lines).map((l) => [l.ingredientId, l.needGrams]));
        const expected: Record<string, number> = {};
        for (const id of new Set([...Object.keys(need), ...Object.keys(change)])) {
          const now = (need[id] ?? 0) + (change[id] ?? 0);
          // Less than half a gram is rounding (56,3 g of walnuts minus 56,2 g), not food.
          expect(now, `${name} ${id}`).toBeGreaterThan(-0.5);
          if (now >= 0.5) expected[id] = Math.round(now * 10) / 10;
        }
        const shown = linesOf(n, level, index);
        expect(new Set(shown.map((l) => l.ingredientId)).size, 'no ingredient twice').toBe(shown.length);
        expect(Object.fromEntries(shown.map((l) => [l.ingredientId, Math.round(l.nowGrams * 10) / 10]))).toEqual(expected);
        // A line only a step needs is marked; it was not in the plan's list.
        expect(shown.filter((l) => l.fromStep).map((l) => l.ingredientId).sort()).toEqual(Object.keys(expected).filter((id) => !(id in need)).sort());
      });
    }
  }

  it('eat less, steps 1 and 2, in plain numbers (Week A)', () => {
    for (const id of ['banan', 'valnotter', 'fullkornsbrod', 'knackebrod']) expect(gramsOf(11, -2, 0, id), id).toBeNull();
    expect(gramsOf(11, -2, 0, 'gurka')).toBe(750);
    for (const id of ['banan', 'apple', 'rapsolja']) expect(gramsOf(11, -2, 1, id), id).toBeNull();
    expect(gramsOf(11, -2, 1, 'havregryn')).toBe(350);
    expect(gramsOf(11, -2, 1, 'gurka')).toBe(600);
  });

  it('eat more, steps 1 and 2, in plain numbers (Week A)', () => {
    expect(gramsOf(11, 1, 0, 'valnotter')).toBeCloseTo(281.3, 6);
    expect(gramsOf(11, 1, 1, 'valnotter')).toBeNull();
    expect(gramsOf(11, 2, 0, 'knackebrod')).toBe(357);
    expect(gramsOf(11, 2, 0, 'mellanmjolk')).toBe(1638);
    expect(gramsOf(11, 2, 1, 'mellanmjolk')).toBe(1785);
  });

  it('the last shops, in plain numbers', () => {
    expect(gramsOf(27, -1, 1, 'havregryn')).toBe(100);
    expect(gramsOf(27, -2, 1, 'apple')).toBeNull();
    expect(gramsOf(27, -2, 1, 'gurka')).toBe(300);
    expect(gramsOf(27, 2, 0, 'knackebrod')).toBe(291);
  });

  it('an aisle with nothing left to buy is not shown', () => {
    for (const { n, index } of SHOPS) for (const level of LEVELS) for (const s of weekShops(n, level, PLAN_START)[index]!.sections) expect(s.lines.length, s.section).toBeGreaterThan(0);
  });
});

describe('the daily targets with a step', () => {
  it('about 175 kcal a step, and protein never moves', () => {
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
});
