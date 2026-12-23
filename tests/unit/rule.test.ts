import { describe, it, expect } from 'vitest';
import plan from '../../src/data/rotation-weeks.json';
import {
  evaluateChecks,
  PLAN_RULE,
  LOW_LOSS,
  HIGH_LOSS,
  MIN_ENTRIES_PER_WEEK,
  STEP_KCAL,
  STEP_CHANGE,
  type AppliedChange,
  type CheckDay,
  type Rule,
  type WeightEntry,
} from '../../src/domain/progress';
import { addDays } from '../../src/domain/dates';

const CHECKS = plan.checks.days as unknown as CheckDay[];
/** Food from the first day of the plan, as the JSON's days, firstPossible and informationOnlyChecks mean it. */
const FROM_THE_START = '2026-12-21';
const R = plan.checks.rule;

/** `count` weigh-ins (Monday on) in plan week w (1 = Mon 21 Dec 2026), all at `kg`. */
function week(w: number, kg: number, count = 7): WeightEntry[] {
  return Array.from({ length: count }, (_, i) => ({ date: addDays('2026-12-21', (w - 1) * 7 + i), kg }));
}

/** Weights where check n's two weeks (plan weeks 2n-1 and 2n) lose `loss` kg; null = no weigh-ins. */
function losses(...perCheck: (number | null)[]): WeightEntry[] {
  let kg = 80;
  return perCheck.flatMap((loss, i) => {
    if (loss === null) return [];
    const out = [...week(2 * i + 1, kg), ...week(2 * i + 2, Math.round((kg - loss) * 100) / 100)];
    kg = Math.round((kg - loss - 0.1) * 100) / 100;
    return out;
  });
}

const change = (check: number, kind: AppliedChange['kind']): AppliedChange => {
  const c = CHECKS[check - 1]!;
  return { check, checkDate: c.date, kind, from: addDays(c.date, 1) };
};
const outcomes = (entries: WeightEntry[], changes: AppliedChange[], rule: Rule = PLAN_RULE) =>
  evaluateChecks(entries, changes, CHECKS, '2027-06-30', FROM_THE_START, rule).map((r) => r.outcome);

describe("the engine reads the plan's rule (rotation-weeks.json, checks.rule)", () => {
  it("its parameters are the JSON's", () => {
    expect(PLAN_RULE).toEqual({
      minWeighInsPerWeek: R.minWeighInsPerWeek,
      informationOnlyChecks: R.informationOnlyChecks,
      countsFromFoodWeek: R.countsFromFoodWeek,
      lowLoss: R.eatLess.underKgPerWeek,
      lowInARow: R.eatLess.checksInARow,
      resetAfterChange: R.eatLess.countStartsAgainAfterAChange,
      highLoss: R.eatMore.overKgPerWeek,
      highInARow: R.eatMore.checksInARow,
      notEnoughResetsCount: R.notEnoughWeighIns.countStartsAgain,
      stepKcal: R.stepKcal,
    });
    expect([PLAN_RULE.lowLoss, PLAN_RULE.highLoss]).toEqual(R.keepKgPerWeek);
  });

  it("the numbers the plan's own check tool reads in progress.ts are the same as the JSON's", () => {
    expect(LOW_LOSS).toBe(PLAN_RULE.lowLoss);
    expect(HIGH_LOSS).toBe(PLAN_RULE.highLoss);
    expect(MIN_ENTRIES_PER_WEEK).toBe(PLAN_RULE.minWeighInsPerWeek);
    expect(STEP_KCAL).toBe(PLAN_RULE.stepKcal);
    expect(STEP_CHANGE).toEqual({ eatLess: { deltaKcal: -PLAN_RULE.stepKcal }, eatMore: { deltaKcal: PLAN_RULE.stepKcal } });
  });

  it('the rules the engine has only one way are the way the plan says', () => {
    expect(R.eatMore.alsoRightAfterAChange).toBe(true);
    expect(R.notEnoughWeighIns.nothingChanges).toBe(true);
    expect(R.protein).toBe('unchanged');
    expect(R.changesStart).toBe('the Monday after the check');
    for (const r of evaluateChecks(losses(0.1, 0.1, 0.1), [], CHECKS, '2027-06-30', FROM_THE_START)) expect(r.from).toBe(addDays(r.check.date, 1));
    // A step only changes the meals the rule names.
    const slotOf = (part: string) => (part.endsWith('-breakfast') ? 'breakfast' : part.split(':')[0]!);
    for (const s of [...plan.swaps.less, ...plan.swaps.more]) for (const p of s.parts) expect(R.changeMeals).toContain(slotOf(p.meal));
  });

  it('the check days flagged "information only" are the rule\'s list, for food from 21 or 28 December (daysAreFor)', () => {
    expect(plan.checks.daysAreFor).toContain('are for plan food from 21 or 28 December');
    expect(plan.checks.days.filter((c) => c.informationOnly).map((c) => c.n)).toEqual(R.informationOnlyChecks);
  });

  it("the first checks that can change something are the plan's firstPossible", () => {
    const first = (o: string[], what: string) => o.indexOf(what) + 1;
    expect(first(outcomes(losses(0.1, 0.1, 0.1, 0.1), []), 'eat-less')).toBe(R.firstPossible.eatLess);
    expect(first(outcomes(losses(1.5, 1.5, 1.5), []), 'eat-more')).toBe(R.firstPossible.eatMore);
  });
});

describe('the engine follows its parameters (it reads them, they are not written into it)', () => {
  it('eat less after 3 low checks in a row, when the rule says 3', () => {
    expect(outcomes(losses(0.5, 0.1, 0.1, 0.1), [], { ...PLAN_RULE, lowInARow: 3 }).slice(0, 4)).toEqual(['information', 'low', 'low', 'eat-less']);
  });

  it('5 weigh-ins a week needed, when the rule says 5: a week with 4 is not enough', () => {
    const four = [...week(3, 80, 4), ...week(4, 79.5, 4)]; // 0,5 kg a week: in the keep band
    expect(outcomes(four, [], PLAN_RULE)[1]).toBe('keep');
    expect(outcomes(four, [], { ...PLAN_RULE, minWeighInsPerWeek: 5 })[1]).toBe('not-enough-data');
  });

  it('the count goes on after a change, when the rule says it does not start again', () => {
    const entries = losses(0.5, 0.1, 0.1, 0.1);
    expect(outcomes(entries, [change(3, 'add-less')]).slice(1, 4)).toEqual(['low', 'eat-less', 'low']);
    expect(outcomes(entries, [change(3, 'add-less')], { ...PLAN_RULE, resetAfterChange: false }).slice(1, 4)).toEqual(['low', 'eat-less', 'eat-less']);
  });

  it('a check without enough weigh-ins keeps the count, when the rule says the count does not start again', () => {
    const entries = losses(0.5, 0.1, null, 0.1);
    expect(outcomes(entries, []).slice(1, 4)).toEqual(['low', 'not-enough-data', 'low']);
    expect(outcomes(entries, [], { ...PLAN_RULE, notEnoughResetsCount: false }).slice(1, 4)).toEqual(['low', 'not-enough-data', 'eat-less']);
  });

  it('checks 1 and 2 are information only, when the rule lists both', () => {
    expect(outcomes(losses(0.1, 0.1, 0.1), [], { ...PLAN_RULE, informationOnlyChecks: [1, 2] }).slice(0, 3)).toEqual(['information', 'information', 'low']);
  });

  it('eat more after 2 high checks in a row, when the rule says 2', () => {
    expect(outcomes(losses(0.5, 1.5, 1.5), [], { ...PLAN_RULE, highInARow: 2 }).slice(1, 3)).toEqual(['high', 'eat-more']);
  });

  it('the keep band moves with the rule\'s limits', () => {
    expect(outcomes(losses(0.5, 0.4), [], { ...PLAN_RULE, lowLoss: 0.5 })[1]).toBe('low');
    expect(outcomes(losses(0.5, 1.1), [], { ...PLAN_RULE, highLoss: 1 })[1]).toBe('eat-more');
  });
});

describe('the two rules the plan session asked about (the v1 adviceAt is gone since v1.1)', () => {
  it('check 1 is information only: a big loss or a small one there changes nothing, and it does not count as a low check', () => {
    for (const loss of [0.1, 1.5]) {
      const [c1, c2] = evaluateChecks(losses(loss, 0.1), [], CHECKS, '2027-01-17', FROM_THE_START);
      expect(c1!.outcome).toBe('information');
      expect(c1!.proposal).toBeNull();
      expect(c2!.outcome).toBe('low'); // the first low check, not the second
    }
  });

  it('after an applied change, the count of low checks starts again from zero', () => {
    const r = evaluateChecks(losses(0.5, 0.1, 0.1, 0.1, 0.1), [change(3, 'add-less')], CHECKS, '2027-02-28', FROM_THE_START);
    expect(r.map((x) => [x.check.n, x.outcome, x.lowInARow])).toEqual([
      [1, 'information', 0],
      [2, 'low', 1],
      [3, 'eat-less', 2],
      [4, 'low', 1],
      [5, 'eat-less', 2],
    ]);
  });
});
