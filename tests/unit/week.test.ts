import { describe, it, expect } from 'vitest';
import { currentWeekStart, todayIso } from '../../src/ui/week';

describe('currentWeekStart (Europe/Stockholm)', () => {
  it('Sunday 23:30 in Stockholm is still the week that started Monday 21 December', () => {
    expect(currentWeekStart(new Date('2026-12-27T23:30:00+01:00'))).toBe('2026-12-21');
  });

  it('Monday 00:30 in Stockholm (still Sunday in UTC) starts the new week', () => {
    expect(currentWeekStart(new Date('2026-12-28T00:30:00+01:00'))).toBe('2026-12-28');
  });

  it('works on the summer-time switch weekend', () => {
    expect(currentWeekStart(new Date('2027-03-28T23:30:00+02:00'))).toBe('2027-03-22');
    expect(currentWeekStart(new Date('2027-03-29T00:30:00+02:00'))).toBe('2027-03-29');
  });

  it('a Wednesday gives the Monday of that week', () => {
    expect(currentWeekStart(new Date('2026-12-16T12:00:00+01:00'))).toBe('2026-12-14');
  });
});

describe('todayIso', () => {
  it('is the Stockholm calendar date', () => {
    expect(todayIso(new Date('2026-12-27T23:30:00Z'))).toBe('2026-12-28');
    expect(todayIso(new Date('2026-12-27T22:30:00Z'))).toBe('2026-12-27');
  });
});
