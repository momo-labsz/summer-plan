import { describe, it, expect } from 'vitest';
import { formatDayLong, formatDayShort, formatPortions, formatKcal, formatKg, formatWeekRange, formatLoss } from '../../src/ui/format';

describe('format', () => {
  it('formats a long day name', () => {
    expect(formatDayLong('2026-12-21')).toBe('Monday 21 December');
    expect(formatDayLong('2027-03-28')).toBe('Sunday 28 March');
  });

  it('formats a short day name', () => {
    expect(formatDayShort('2026-12-21')).toBe('Mon 21 Dec');
  });

  it.each([
    [0.5, '½ portion'],
    [0.75, '¾ portion'],
    [1, '1 portion'],
    [1.25, '1¼ portions'],
    [1.5, '1½ portions'],
    [2, '2 portions'],
    [3, '3 portions'],
  ])('portions %s is "%s"', (p, text) => {
    expect(formatPortions(p)).toBe(text);
  });

  it('has no thousands separator in kcal (a Swede reads 2,611 as 2.611)', () => {
    expect(formatKcal(2611.4)).toBe('2611 kcal');
  });

  it('formats kilos with one decimal and a Swedish decimal comma', () => {
    expect(formatKg(79.4)).toBe('79,4 kg');
    expect(formatKg(80)).toBe('80,0 kg');
  });

  it('formats a week range', () => {
    expect(formatWeekRange('2026-12-21')).toBe('21 to 27 December');
    expect(formatWeekRange('2026-12-28')).toBe('28 December to 3 January');
  });

  it('formats a weekly change in plain words', () => {
    expect(formatLoss(0.6)).toBe('lost 0,6 kg a week');
    expect(formatLoss(-0.2)).toBe('gained 0,2 kg a week');
    expect(formatLoss(0)).toBe('stayed the same');
  });
});

import { stepText } from '../../src/ui/format';

describe('stepText', () => {
  it('fills the batch size into a step', () => {
    expect(stepText('Share into {n} lunch boxes and cool them.', 3)).toBe('Share into 3 lunch boxes and cool them.');
    expect(stepText('Boil the rice.', 2)).toBe('Boil the rice.');
  });
});
