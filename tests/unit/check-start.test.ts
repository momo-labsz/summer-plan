import { describe, it, expect } from 'vitest';
import plan from '../../src/data/rotation-weeks.json';
import { evaluateChecks, firstCountingCheck, isInformationOnly, PLAN_RULE, type AppliedChange, type CheckDay, type WeightEntry } from '../../src/domain/progress';
import { LATER } from '../../src/domain/foodStart';
import { addDays } from '../../src/domain/dates';

const CHECKS = plan.checks.days as unknown as CheckDay[];

/** Weights where check n's two weeks (plan weeks 2n-1 and 2n) lose `loss` kg. */
function losses(...perCheck: number[]): WeightEntry[] {
  let kg = 80;
  const week = (w: number, at: number) => Array.from({ length: 7 }, (_, i) => ({ date: addDays('2026-12-21', (w - 1) * 7 + i), kg: at }));
  return perCheck.flatMap((loss, i) => {
    const out = [...week(2 * i + 1, kg), ...week(2 * i + 2, Math.round((kg - loss) * 100) / 100)];
    kg = Math.round((kg - loss - 0.1) * 100) / 100;
    return out;
  });
}
const informationOnly = (start: string | null) => CHECKS.filter((c) => isInformationOnly(c, start)).map((c) => c.n);

describe('a check counts from the second week of plan food', () => {
  it.each([
    ['2026-12-21', [1]],
    ['2026-12-28', [1]],
    ['2027-01-04', [1, 2]],
    ['2027-01-11', [1, 2]],
    ['2027-01-18', [1, 2, 3]],
    ['2027-01-25', [1, 2, 3]],
    ['2027-02-01', [1, 2, 3, 4]],
    ['2027-02-08', [1, 2, 3, 4]],
  ])('food from %s: checks %j are information only', (start, ns) => {
    expect(informationOnly(start)).toEqual(ns);
  });

  it('no answer yet, and "later": all 13 are information only', () => {
    const all = CHECKS.map((c) => c.n);
    expect(all).toHaveLength(13);
    expect(informationOnly(null)).toEqual(all);
    expect(informationOnly(LATER)).toEqual(all);
  });

  it('the first check that counts, and none for the last two start weekends', () => {
    expect(firstCountingCheck(CHECKS, '2026-12-28')?.n).toBe(2);
    expect(firstCountingCheck(CHECKS, '2027-01-11')?.n).toBe(3);
    expect(firstCountingCheck(CHECKS, '2027-05-31')?.n).toBe(13);
    expect(firstCountingCheck(CHECKS, '2027-06-07')).toBeNull();
    expect(firstCountingCheck(CHECKS, '2027-06-14')).toBeNull();
    expect(firstCountingCheck(CHECKS, LATER)).toBeNull();
    expect(firstCountingCheck(CHECKS, null)).toBeNull();
  });

  it('reads "the second week" from the plan\'s rule', () => {
    expect(PLAN_RULE.countsFromFoodWeek).toBe(plan.checks.rule.countsFromFoodWeek);
    expect(CHECKS.filter((c) => isInformationOnly(c, '2026-12-28', { ...PLAN_RULE, countsFromFoodWeek: 4 })).map((c) => c.n)).toEqual([1, 2]);
  });

  it("agrees with the plan's own sentence about later starts", () => {
    expect(plan.checks.text).toContain('Plan food from 21 or 28 December: only check 1. From 4 or 11 January: checks 1 and 2. From 18 or 25 January: checks 1 to 3. From 1 or 8 February: checks 1 to 4.');
  });
});

describe('an information-only check shows its loss and changes nothing', () => {
  const run = (weights: WeightEntry[], start: string | null, changes: AppliedChange[] = []) => evaluateChecks(weights, changes, CHECKS, '2027-03-14', start);

  it('a low one does not count for "two in a row": food from 11 January, low at checks 2, 3 and 4', () => {
    const r = run(losses(0.1, 0.1, 0.1, 0.1), '2027-01-11').slice(0, 4);
    expect(r.map((x) => [x.check.n, x.outcome, x.loss, x.proposal])).toEqual([
      [1, 'information', 0.1, null],
      [2, 'information', 0.1, null],
      [3, 'low', 0.1, null],
      [4, 'eat-less', 0.1, 'add-less'],
    ]);
  });

  it('a big loss in the first food week does not say "eat more"; the first check that counts can', () => {
    const r = run(losses(0.5, 2, 1.5), '2027-01-11').slice(0, 3);
    expect(r.map((x) => [x.outcome, x.proposal])).toEqual([
      ['information', null],
      ['information', null],
      ['eat-more', 'add-more'],
    ]);
  });

  it('without an answer nothing is ever proposed', () => {
    for (const start of [null, LATER]) expect(run(losses(2, 2, 0.1, 0.1, 0.1), start).slice(0, 5).map((x) => [x.outcome, x.proposal]), String(start)).toEqual(Array(5).fill(['information', null]));
  });

  it('a change that is already applied stays when the food start moves later', () => {
    const applied: AppliedChange[] = [{ check: 2, checkDate: '2027-01-17', kind: 'add-more', from: '2027-01-18' }];
    const r = run(losses(0.5, 1.5, 0.6), '2027-01-11', applied);
    expect(r[1]).toMatchObject({ outcome: 'information', proposal: null, applied: applied[0] });
    expect(r[2]).toMatchObject({ outcome: 'keep', levelBefore: 1 });
  });
});
