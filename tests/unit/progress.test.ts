import { describe, it, expect } from 'vitest';
import { weekAverage, adviceAt, checkDates, parseKg, type WeightEntry } from '../../src/domain/progress';
import { addDays } from '../../src/domain/dates';

const START = '2026-12-21';

/** One entry a day for `days` days from `from`, all at `kg`. */
function week(from: string, kg: number, days = 7): WeightEntry[] {
  return Array.from({ length: days }, (_, i) => ({ date: addDays(from, i), kg }));
}

describe('weekAverage', () => {
  it('averages the entries of the 7 days from weekStart', () => {
    const entries = [...week('2026-12-21', 100, 3), ...week('2026-12-24', 98, 4), { date: '2026-12-28', kg: 50 }];
    expect(weekAverage(entries, '2026-12-21')).toBeCloseTo((300 + 392) / 7, 6);
  });

  it('works with 4 entries', () => {
    expect(weekAverage(week('2026-12-21', 99, 4), '2026-12-21')).toBe(99);
  });

  it('returns null with only 3 entries that week (Review Focus 2)', () => {
    expect(weekAverage(week('2026-12-21', 99, 3), '2026-12-21')).toBeNull();
  });
});

describe('checkDates', () => {
  it('returns every 14th day after the start', () => {
    expect(checkDates('2026-12-21', '2027-02-01')).toEqual(['2027-01-04', '2027-01-18', '2027-02-01']);
  });

  it('is empty before the first check', () => {
    expect(checkDates('2026-12-21', '2027-01-03')).toEqual([]);
  });
});

/**
 * Entries where the weekly average drops by `loss` every week, from 100 kg.
 * Week n (from START) averages 100 - n * loss.
 */
function steadyLoss(loss: number, weeks: number): WeightEntry[] {
  return Array.from({ length: weeks }, (_, n) => week(addDays(START, n * 7), Math.round((100 - n * loss) * 100) / 100)).flat();
}

describe('adviceAt', () => {
  it('first check (2027-01-04), loss 0.2 kg a week: keep, it is only one check', () => {
    expect(adviceAt('2027-01-04', steadyLoss(0.2, 2), START)).toEqual({ kind: 'keep', lossPerWeek: 0.2 });
  });

  it('second check in a row with 0.2 kg a week: eat less (-175 kcal)', () => {
    expect(adviceAt('2027-01-18', steadyLoss(0.2, 4), START)).toEqual({ kind: 'eat-less', lossPerWeek: 0.2, deltaKcal: -175 });
  });

  it('0.2 now but 0.5 at the check before: keep', () => {
    const entries = [...week(START, 100), ...week('2026-12-28', 99.5), ...week('2027-01-04', 99.3), ...week('2027-01-11', 99.1)];
    expect(adviceAt('2027-01-18', entries, START)).toEqual({ kind: 'keep', lossPerWeek: 0.2 });
  });

  it('gaining weight counts as a loss under 0.3', () => {
    const entries = [...week(START, 100), ...week('2026-12-28', 100.4), ...week('2027-01-04', 100.5), ...week('2027-01-11', 100.6)];
    expect(adviceAt('2027-01-18', entries, START)).toMatchObject({ kind: 'eat-less', deltaKcal: -175 });
  });

  it('loss of exactly 0.3 kg a week: keep', () => {
    expect(adviceAt('2027-01-18', steadyLoss(0.3, 4), START)).toEqual({ kind: 'keep', lossPerWeek: 0.3 });
  });

  it('loss of exactly 1.2 kg a week: keep', () => {
    expect(adviceAt('2027-01-04', steadyLoss(1.2, 2), START)).toEqual({ kind: 'keep', lossPerWeek: 1.2 });
  });

  it('loss of 1.3 kg a week: eat more (+175 kcal), one check is enough', () => {
    expect(adviceAt('2027-01-04', steadyLoss(1.3, 2), START)).toEqual({ kind: 'eat-more', lossPerWeek: 1.3, deltaKcal: 175 });
  });

  it('only 3 weigh-ins in the last week: not enough data (Review Focus 2)', () => {
    const entries = [...week(START, 100), ...week('2026-12-28', 99, 3)];
    expect(adviceAt('2027-01-04', entries, START)).toEqual({ kind: 'not-enough-data' });
  });

  it('only 3 weigh-ins in the week before: not enough data', () => {
    const entries = [...week(START, 100, 3), ...week('2026-12-28', 99)];
    expect(adviceAt('2027-01-04', entries, START)).toEqual({ kind: 'not-enough-data' });
  });

  it('no data at all: not enough data', () => {
    expect(adviceAt('2027-01-04', [], START)).toEqual({ kind: 'not-enough-data' });
  });

  it('second low check, but the first check had too few weigh-ins: keep, not eat less', () => {
    const entries = [...week(START, 100, 2), ...week('2026-12-28', 100), ...week('2027-01-04', 99.9), ...week('2027-01-11', 99.8)];
    expect(adviceAt('2027-01-18', entries, START)).toEqual({ kind: 'keep', lossPerWeek: 0.1 });
  });
});

describe('parseKg', () => {
  it.each([
    ['99,4', 99.4],
    ['99.4', 99.4],
    [' 99 ', 99],
    ['100,25', 100.25],
  ])('accepts "%s" as %s', (input, kg) => {
    expect(parseKg(input)).toBe(kg);
  });

  it.each(['', '   ', 'abc', '0', '-5', '29,9', '300,1', '1e2', '99,4,1', '99.', ',5', 'NaN', 'Infinity'])('refuses "%s"', (input) => {
    expect(parseKg(input)).toBeNull();
  });

  it('accepts the limits 30 and 300', () => {
    expect(parseKg('30')).toBe(30);
    expect(parseKg('300')).toBe(300);
  });
});

describe('adviceAt uses the loss as it is shown (one decimal)', () => {
  /** Two weeks before the check with averages `prev` and `cur`, and the same drop before the check before. */
  function drop(loss: number): WeightEntry[] {
    return [...week(START, 100), ...week('2026-12-28', 100 - loss), ...week('2027-01-04', 100 - 2 * loss), ...week('2027-01-11', 100 - 3 * loss)];
  }

  it('0.26 kg a week is shown as 0.3 and counts as 0.3: keep', () => {
    expect(adviceAt('2027-01-18', drop(0.26), START)).toEqual({ kind: 'keep', lossPerWeek: 0.3 });
  });

  it('0.24 kg a week is shown as 0.2: two checks in a row, eat less', () => {
    expect(adviceAt('2027-01-18', drop(0.24), START)).toEqual({ kind: 'eat-less', lossPerWeek: 0.2, deltaKcal: -175 });
  });

  it('1.24 kg a week is shown as 1.2: keep', () => {
    expect(adviceAt('2027-01-04', drop(1.24), START)).toEqual({ kind: 'keep', lossPerWeek: 1.2 });
  });

  it('1.26 kg a week is shown as 1.3: eat more', () => {
    expect(adviceAt('2027-01-04', drop(1.26), START)).toEqual({ kind: 'eat-more', lossPerWeek: 1.3, deltaKcal: 175 });
  });
});
