import { describe, it, expect } from 'vitest';
import { answerText, getText, leadText, savedText, shopAndCookText } from '../../src/ui/foodText';

const plain = (t: string) => t.replace(/\u00A0/g, ' ');

describe('the words about the food start', () => {
  it.each([
    ['2026-12-28', '2026-12-26', 'Your food starts on Monday 28 December.'],
    ['2026-12-28', '2026-12-28', 'Your food started on Monday 28 December.'],
    ['2026-12-21', '2027-02-10', 'Your food started on Monday 21 December.'],
    ['later', '2027-02-10', 'You have not chosen a start weekend yet.'],
    ['later', '2027-06-14', 'You have not started with the food.'],
    [null, '2027-02-10', "The app does not know yet if you cook the plan's food."],
  ])('answer %s on %s: %s', (start, today, text) => {
    expect(plain(answerText(start, today))).toBe(text);
  });

  it.each([
    // Every answer is a weekend: the line says it back, then what it means.
    ['2026-12-28', '2026-12-26', 'Saved: 26 and 27 December. Your food starts on Monday 28 December.'],
    ['2027-02-01', '2027-01-20', 'Saved: 30 and 31 January. Your food starts on Monday 1 February.'],
    ['2026-12-28', '2026-12-28', 'Saved: 26 and 27 December. Your food started on Monday 28 December.'],
    ['2026-12-21', '2026-12-26', 'Saved: 19 and 20 December. Your food started on Monday 21 December.'],
    ['later', '2026-12-26', 'Saved. Choose your weekend when you know it.'],
    ['later', '2027-06-14', 'Saved. You have not started with the food.'],
  ])('after the answer %s on %s: %s', (start, today, text) => {
    expect(plain(savedText(start, today))).toBe(text);
  });

  it('"Before that" is no exact weekend: the line says what was tapped and which day the app takes', () => {
    expect(plain(savedText('2026-12-21', '2027-05-12', '2027-04-03'))).toBe('Saved: before 3 and 4 April. The app counts from Monday 21 December.');
  });

  it('what to get: before the real day, or before the first one while there is no weekend', () => {
    expect(plain(getText({ day: 'Monday', date: '2027-01-04', things: 'a bathroom scale and a tape measure' }))).toBe('Before Monday 4 January, get a bathroom scale and a tape measure.');
    expect(plain(getText({ day: 'Sunday', date: null, things: 'pots' }))).toBe('Before the first Sunday, get pots.');
  });

  it('when to shop and cook, for the days before the start weekend', () => {
    expect(plain(shopAndCookText('2027-01-04'))).toBe('You shop and cook on 2 and 3 January.');
    expect(plain(shopAndCookText('2027-02-01'))).toBe('You shop and cook on 30 and 31 January.');
  });

  it.each([
    // The same sentence on every day before the start, with the date: "Sunday" alone would be the next one.
    ['2027-01-11', '2026-12-30', 'Your food starts on Monday 11 January. Eat normal meals until dinner on Sunday 10 January.'],
    ['2027-01-11', '2027-01-09', 'Your food starts on Monday 11 January. Eat normal meals until dinner on Sunday 10 January.'],
    ['2027-01-11', '2027-01-10', 'Your food starts on Monday 11 January. Eat normal meals until dinner on Sunday 10 January.'],
    ['later', '2026-12-30', 'You have not chosen a start weekend yet. Until you start, eat normal meals.'],
    ['later', '2027-06-20', 'There is no start weekend left: the plan ends on Friday 25 June. Eat normal meals and follow the gym days.'],
  ])('before the food, start %s on %s: %s', (start, today, text) => {
    expect(plain(leadText(start, today))).toBe(text);
  });
});
