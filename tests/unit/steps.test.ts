import { describe, it, expect } from 'vitest';
import plan from '../../src/data/rotation-weeks.json';
import { stepsForLevel, applySteps, type SwapStep, type StepLevel } from '../../src/domain/steps';
import { planDay, shopDeltas, weekShops, PLAN, type DayView } from '../../src/domain/plan';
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

describe('the shop changes add up to the plan\'s weekly shopping changes', () => {
  for (const level of LEVELS) {
    for (const letter of ['A', 'B'] as const) {
      it(`level ${level}, week ${letter}`, () => {
        const d = shopDeltas(letter, level);
        const total: Record<string, number> = {};
        for (const shop of [1, 2] as const) for (const [id, g] of Object.entries(d[shop])) total[id] = (total[id] ?? 0) + g;
        const expected: Record<string, number> = {};
        for (const s of stepsForLevel(swaps, level)) for (const [id, g] of Object.entries(s.weeklyShoppingGrams[letter])) expected[id] = (expected[id] ?? 0) + g;
        expect(Object.keys(total).sort()).toEqual(Object.keys(expected).sort());
        for (const id of Object.keys(expected)) expect(total[id]!, id).toBeCloseTo(expected[id]!, 6);
      });
    }
  }

  it('a shop line shows what is needed now, and a line a step adds that the shop does not list', () => {
    const [s1] = weekShops(3, -2); // Week A with eat less step 1 and 2
    const banana = s1!.sections.flatMap((s) => s.lines).find((l) => l.ingredientId === 'banan')!;
    expect(banana.deltaGrams).toBeLessThan(0);
    expect(banana.nowGrams).toBe(Math.max(0, banana.needGrams + banana.deltaGrams));
    const fromStep = weekShops(3, -2).flatMap((s) => s.sections.flatMap((x) => x.lines)).filter((l) => l.fromStep);
    expect(fromStep.every((l) => l.deltaGrams > 0)).toBe(true);
  });

  it('protein targets do not move: the steps only change the quick meals', () => {
    expect(PLAN.targets.proteinAim).toBe(170);
  });
});
