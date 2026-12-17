import { describe, it, expect } from 'vitest';
import { weekAverage, parseKg, type WeightEntry } from '../../src/domain/progress';
import { addDays } from '../../src/domain/dates';


/** One entry a day for `days` days from `from`, all at `kg`. */
function week(from: string, kg: number, days = 7): WeightEntry[] {
  return Array.from({ length: days }, (_, i) => ({ date: addDays(from, i), kg }));
}

describe('weekAverage', () => {
  it('averages the entries of the 7 days from weekStart', () => {
    const entries = [...week('2026-12-21', 80, 3), ...week('2026-12-24', 78, 4), { date: '2026-12-28', kg: 50 }];
    expect(weekAverage(entries, '2026-12-21')).toBeCloseTo((240 + 312) / 7, 6);
  });

  it('works with 4 entries', () => {
    expect(weekAverage(week('2026-12-21', 79, 4), '2026-12-21')).toBe(79);
  });

  it('returns null with only 3 entries that week (Review Focus 2)', () => {
    expect(weekAverage(week('2026-12-21', 79, 3), '2026-12-21')).toBeNull();
  });
});

describe('parseKg', () => {
  it.each([
    ['79,4', 79.4],
    ['79.4', 79.4],
    [' 79 ', 79],
    ['80,25', 80.25],
  ])('accepts "%s" as %s', (input, kg) => {
    expect(parseKg(input)).toBe(kg);
  });

  it.each(['', '   ', 'abc', '0', '-5', '29,9', '300,1', '1e2', '79,4,1', '79.', ',5', 'NaN', 'Infinity'])('refuses "%s"', (input) => {
    expect(parseKg(input)).toBeNull();
  });

  it('accepts the limits 30 and 300', () => {
    expect(parseKg('30')).toBe(30);
    expect(parseKg('300')).toBe(300);
  });
});

