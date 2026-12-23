import { describe, it, expect } from 'vitest';
import { answerText, leadText, savedText } from '../../src/ui/foodText';

const plain = (t: string) => t.replace(/\u00A0/g, ' ');

describe('the words about the food start', () => {
  it.each([
    ['2026-12-28', '2026-12-26', 'Your food starts on Monday 28 December.'],
    ['2026-12-28', '2026-12-28', 'Your food started on Monday 28 December.'],
    ['2026-12-21', '2027-02-10', 'Your food started on Monday 21 December.'],
    ['later', '2027-02-10', 'You have not chosen a start weekend yet.'],
    ['later', '2027-06-14', 'You have not started with the food.'],
    [null, '2027-02-10', 'You have not answered yet.'],
  ])('answer %s on %s: %s', (start, today, text) => {
    expect(plain(answerText(start, today))).toBe(text);
  });

  it.each([
    ['2026-12-28', '2026-12-26', 'Saved. Your food starts on Monday 28 December.'],
    ['2026-12-21', '2026-12-26', 'Saved. Your food started on Monday 21 December.'],
    ['later', '2026-12-26', 'Saved. Choose your weekend when you know it.'],
    ['later', '2027-06-14', 'Saved. You have not started with the food.'],
  ])('after the answer %s on %s: %s', (start, today, text) => {
    expect(plain(savedText(start, today))).toBe(text);
  });

  it.each([
    ['2027-01-11', '2026-12-30', 'Your food starts on Monday 11 January. Until then, eat normal meals.'],
    // On the start weekend the days say what to eat, and this only names the start.
    ['2027-01-11', '2027-01-09', 'Your food starts on Monday 11 January.'],
    ['2027-01-11', '2027-01-10', 'Your food starts on Monday 11 January.'],
    ['later', '2026-12-30', 'You have not chosen a start weekend yet. Until you start, eat normal meals.'],
    ['later', '2027-06-20', 'There is no start weekend left: the plan ends on Friday 25 June. Eat normal meals and follow the gym days.'],
  ])('before the food, start %s on %s: %s', (start, today, text) => {
    expect(plain(leadText(start, today))).toBe(text);
  });
});
