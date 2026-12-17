import { describe, it, expect } from 'vitest';
import { todayIso } from '../../src/ui/week';

describe('todayIso', () => {
  it('is the Stockholm calendar date', () => {
    expect(todayIso(new Date('2026-12-27T23:30:00Z'))).toBe('2026-12-28');
    expect(todayIso(new Date('2026-12-27T22:30:00Z'))).toBe('2026-12-27');
  });
});
