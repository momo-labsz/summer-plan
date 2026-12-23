import { describe, it, expect } from 'vitest';
import plan from '../../src/data/rotation-weeks.json';
import {
  evaluateChecks,
  levelOn,
  nextChange,
  LOW_LOSS,
  HIGH_LOSS,
  STEP_KCAL,
  type AppliedChange,
  type CheckDay,
  type WeightEntry,
} from '../../src/domain/progress';
import { addDays } from '../../src/domain/dates';

const CHECKS = plan.checks.days as unknown as CheckDay[];
/** Food from the first day of the plan: only check 1 is information only. */
const FROM_THE_START = '2026-12-21';

/** One weigh-in every day of plan week w (1 = Mon 21 Dec 2026) at `kg`. */
function week(w: number, kg: number): WeightEntry[] {
  return Array.from({ length: 7 }, (_, i) => ({ date: addDays('2026-12-21', (w - 1) * 7 + i), kg }));
}

/** Weights where each check's two weeks are [a, a - loss]: check n compares plan weeks 2n-1 and 2n. */
function losses(...perCheck: number[]): WeightEntry[] {
  let kg = 80;
  return perCheck.flatMap((loss, i) => {
    const out = [...week(2 * i + 1, kg), ...week(2 * i + 2, Math.round((kg - loss) * 100) / 100)];
    kg = Math.round((kg - loss - 0.1) * 100) / 100;
    return out;
  });
}

const change = (check: number, kind: AppliedChange['kind']): AppliedChange => {
  const c = CHECKS[check - 1]!;
  return { check, checkDate: c.date, kind, from: addDays(c.date, 1) };
};

describe('the rule numbers', () => {
  it('match the plan JSON', () => {
    const r = plan.checks.rule;
    expect(LOW_LOSS).toBe(r.eatLess.underKgPerWeek);
    expect(HIGH_LOSS).toBe(r.eatMore.overKgPerWeek);
    expect([LOW_LOSS, HIGH_LOSS]).toEqual(r.keepKgPerWeek);
    expect(STEP_KCAL).toBe(r.stepKcal);
    expect(r.informationOnlyChecks).toEqual([1]);
    expect(r.eatLess.checksInARow).toBe(2);
    expect(r.eatMore.checksInARow).toBe(1);
    expect(r.eatLess.countStartsAgainAfterAChange).toBe(true);
    expect(r.eatMore.alsoRightAfterAChange).toBe(true);
  });

  it('the 13 checks are the plan\'s Sundays, each comparing the two weeks before it', () => {
    expect(CHECKS.map((c) => c.date)).toEqual(plan.checkDays);
    for (const c of CHECKS) {
      expect(c.secondWeek[1]).toBe(c.date);
      expect(c.firstWeek[0]).toBe(addDays(c.date, -13));
    }
  });
});

describe("the plan's worked example, with its dates", () => {
  // Check 1: 1.5 (information only); 2: 0.2; 3: 0.1 -> eat less step 1 from Mon 1 Feb;
  // 4: 0.2; 5: 0.2 -> step 2 from Mon 1 Mar; 6: 1.3 -> step 2 off from Mon 15 Mar.
  const weights = losses(1.5, 0.2, 0.1, 0.2, 0.2, 1.3);
  const applied = [change(3, 'add-less'), change(5, 'add-less'), change(6, 'remove-less')];
  const r = evaluateChecks(weights, applied, CHECKS, '2027-03-14', FROM_THE_START);

  it('check 1, Sun 3 Jan: information only, nothing changes', () => {
    expect(r[0]).toMatchObject({ outcome: 'information', loss: 1.5, proposal: null });
  });
  it('check 2, Sun 17 Jan: the first low check, nothing changes yet', () => {
    expect(r[1]).toMatchObject({ outcome: 'low', loss: 0.2, lowInARow: 1, proposal: null });
  });
  it('check 3, Sun 31 Jan: the second low check in a row, eat less step 1 from Mon 1 Feb', () => {
    expect(r[2]).toMatchObject({ outcome: 'eat-less', loss: 0.1, proposal: 'add-less', from: '2027-02-01' });
    expect(levelOn('2027-01-31', applied)).toBe(0);
    expect(levelOn('2027-02-01', applied)).toBe(-1);
  });
  it('check 4, Sun 14 Feb: the first low check after the change, nothing changes yet', () => {
    expect(r[3]).toMatchObject({ outcome: 'low', lowInARow: 1, proposal: null });
  });
  it('check 5, Sun 28 Feb: two new low checks in a row, add step 2 from Mon 1 Mar', () => {
    expect(r[4]).toMatchObject({ outcome: 'eat-less', proposal: 'add-less', levelBefore: -1, from: '2027-03-01' });
    expect(levelOn('2027-03-01', applied)).toBe(-2);
  });
  it('check 6, Sun 14 Mar: 1.3 kg, one check is enough, step 2 comes off from Mon 15 Mar', () => {
    expect(r[5]).toMatchObject({ outcome: 'eat-more', loss: 1.3, proposal: 'remove-less', levelBefore: -2, from: '2027-03-15' });
    expect(levelOn('2027-03-15', applied)).toBe(-1);
  });
  it('only checks up to today are judged', () => {
    expect(r).toHaveLength(6);
  });
});

describe('the rule, case by case', () => {
  it('check 1 does not count for "two in a row": low at checks 1 and 2 is only one', () => {
    const r = evaluateChecks(losses(0.1, 0.1), [], CHECKS, '2027-01-17', FROM_THE_START);
    expect(r.map((x) => x.outcome)).toEqual(['information', 'low']);
  });

  it('eat more needs one check, also right after a change', () => {
    const r = evaluateChecks(losses(0.5, 0.1, 0.1, 1.4), [change(3, 'add-less')], CHECKS, '2027-02-14', FROM_THE_START);
    expect(r[3]).toMatchObject({ outcome: 'eat-more', proposal: 'remove-less' });
  });

  it('advice that was not applied keeps counting: a third low check still says eat less', () => {
    const r = evaluateChecks(losses(0.5, 0.1, 0.1, 0.1), [], CHECKS, '2027-02-14', FROM_THE_START);
    expect(r.map((x) => x.outcome)).toEqual(['information', 'low', 'eat-less', 'eat-less']);
  });

  it('a check in the keep band, or one without enough weigh-ins, breaks the row', () => {
    const keep = evaluateChecks(losses(0.5, 0.1, 0.6, 0.1), [], CHECKS, '2027-02-14', FROM_THE_START);
    expect(keep.map((x) => x.outcome)).toEqual(['information', 'low', 'keep', 'low']);
    const gap = [...losses(0.5, 0.1), ...week(6, 79)]; // check 3 has only its second week
    const r = evaluateChecks(gap, [], CHECKS, '2027-01-31', FROM_THE_START);
    expect(r.map((x) => x.outcome)).toEqual(['information', 'low', 'not-enough-data']);
  });

  it('a week with only 3 weigh-ins is not enough', () => {
    const w = [...week(1, 80).slice(0, 3), ...week(2, 79)];
    expect(evaluateChecks(w, [], CHECKS, '2027-01-03', FROM_THE_START)[0]).toMatchObject({ outcome: 'not-enough-data', loss: null });
  });

  it('going back: eat less while an eat-more step is in use takes that step off first', () => {
    const applied = [change(2, 'add-more')];
    const r = evaluateChecks(losses(0.5, 1.5, 0.1, 0.1), applied, CHECKS, '2027-02-14', FROM_THE_START);
    expect(r[1]).toMatchObject({ outcome: 'eat-more', proposal: 'add-more' });
    expect(r[3]).toMatchObject({ outcome: 'eat-less', proposal: 'remove-more', levelBefore: 1 });
  });

  it('the limits 0.3 and 1.2 keep everything the same', () => {
    const r = evaluateChecks(losses(0.5, 0.3, 1.2), [], CHECKS, '2027-01-31', FROM_THE_START);
    expect(r.map((x) => x.outcome)).toEqual(['information', 'keep', 'keep']);
  });

  it('gaining weight is a low check', () => {
    const r = evaluateChecks(losses(0.5, -0.4), [], CHECKS, '2027-01-17', FROM_THE_START);
    expect(r[1]).toMatchObject({ outcome: 'low', loss: -0.4 });
  });

  it('the loss is compared at 0.01 kg, the way it is shown (no extra rounding)', () => {
    const r = evaluateChecks(losses(0.5, 0.29), [], CHECKS, '2027-01-17', FROM_THE_START);
    expect(r[1]).toMatchObject({ outcome: 'low', loss: 0.29 });
  });
});

describe('nextChange: the steps are opposites, and each side has 2', () => {
  it.each([
    [0, 'less', 'add-less'],
    [-1, 'less', 'add-less'],
    [-2, 'less', null],
    [1, 'less', 'remove-more'],
    [0, 'more', 'add-more'],
    [1, 'more', 'add-more'],
    [2, 'more', null],
    [-1, 'more', 'remove-less'],
  ] as const)('level %s, %s: %s', (level, dir, kind) => {
    expect(nextChange(level, dir)).toBe(kind);
  });
});
