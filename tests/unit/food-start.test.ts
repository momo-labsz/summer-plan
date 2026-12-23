import { describe, it, expect } from 'vitest';
import { foodPhase, isFoodStart, LAST_START, LATER, possibleMondays, startMonday, startWeekends } from '../../src/domain/foodStart';
import { addDays, weekdayIndex } from '../../src/domain/dates';

describe('the stored answer: a Monday from 21 December to 14 June, or "later"', () => {
  it.each(['2026-12-21', '2026-12-28', '2027-03-29', '2027-06-14', 'later'])('%s is an answer', (v) => {
    expect(isFoodStart(v)).toBe(true);
  });

  it.each([
    ['a Tuesday', '2026-12-29'],
    ['a Sunday', '2026-12-27'],
    ['the Monday before the plan', '2026-12-14'],
    ['a Monday after 14 June', '2027-06-21'],
    ['a day that does not exist', '2027-02-29'],
    ['another word', 'soon'],
    ['an empty text', ''],
    ['nothing', null],
    ['a number', 20261221],
    ['a list', ['2026-12-21']],
  ])('%s is not', (_name, v) => {
    expect(isFoodStart(v)).toBe(false);
  });

  it('14 June is the Monday of week 26, the last week with a start', () => {
    expect(LAST_START).toBe('2027-06-14');
  });

  it('startMonday is the Monday, or null without one', () => {
    expect(startMonday('2027-01-04')).toBe('2027-01-04');
    expect(startMonday(LATER)).toBeNull();
    expect(startMonday(null)).toBeNull();
  });
});

describe('"Yes": the Mondays the food can have started on, newest first', () => {
  it('until 27 December there is only one, 21 December', () => {
    expect(possibleMondays('2026-12-26')).toEqual({ mondays: ['2026-12-21'], earlier: false });
    expect(possibleMondays('2026-12-27')).toEqual({ mondays: ['2026-12-21'], earlier: false });
  });

  it('from 28 December the list grows by one a week, up to 6', () => {
    expect(possibleMondays('2026-12-28')).toEqual({ mondays: ['2026-12-28', '2026-12-21'], earlier: false });
    expect(possibleMondays('2027-01-06')).toEqual({ mondays: ['2027-01-04', '2026-12-28', '2026-12-21'], earlier: false });
    expect(possibleMondays('2027-01-31')).toEqual({ mondays: ['2027-01-25', '2027-01-18', '2027-01-11', '2027-01-04', '2026-12-28', '2026-12-21'], earlier: false });
  });

  it('with more than 6, the rest is "Before that"', () => {
    expect(possibleMondays('2027-02-01')).toEqual({ mondays: ['2027-02-01', '2027-01-25', '2027-01-18', '2027-01-11', '2027-01-04', '2026-12-28'], earlier: true });
  });

  it('in the last days it stops at 14 June: no food week starts on 21 June', () => {
    expect(possibleMondays('2027-06-25').mondays).toEqual(['2027-06-14', '2027-06-07', '2027-05-31', '2027-05-24', '2027-05-17', '2027-05-10']);
  });

  it('is never empty, also with a wrong clock', () => {
    expect(possibleMondays('2020-01-01').mondays).toEqual(['2026-12-21']);
  });
});

describe('"Not yet": the weekends to start on', () => {
  const saturdays = (today: string) => startWeekends(today).map((w) => w.saturday);

  it('on Wed 23 Dec the first is 26 and 27 Dec, and there are 6', () => {
    const w = startWeekends('2026-12-23');
    expect(w[0]).toEqual({ saturday: '2026-12-26', sunday: '2026-12-27', monday: '2026-12-28', now: false });
    expect(w.map((x) => x.saturday)).toEqual(['2026-12-26', '2027-01-02', '2027-01-09', '2027-01-16', '2027-01-23', '2027-01-30']);
  });

  it('on Sat 26 and Sun 27 Dec it is still that weekend, and it is now', () => {
    for (const today of ['2026-12-26', '2026-12-27']) {
      expect(startWeekends(today)[0], today).toEqual({ saturday: '2026-12-26', sunday: '2026-12-27', monday: '2026-12-28', now: true });
      expect(startWeekends(today), today).toHaveLength(6);
      expect(startWeekends(today).slice(1).every((w) => !w.now), today).toBe(true);
    }
  });

  it('on Mon 28 Dec the first is 2 and 3 Jan', () => {
    expect(startWeekends('2026-12-28')[0]).toMatchObject({ saturday: '2027-01-02', sunday: '2027-01-03', now: false });
  });

  it('on Mon 7 June only 12 and 13 June; from Mon 14 June none', () => {
    expect(saturdays('2027-06-07')).toEqual(['2027-06-12']);
    expect(saturdays('2027-06-13')).toEqual(['2027-06-12']);
    expect(saturdays('2027-06-14')).toEqual([]);
    expect(saturdays('2027-06-25')).toEqual([]);
  });

  it('every weekend of every day leads to an answer that can be stored', () => {
    for (let today = '2026-12-21'; today <= '2027-06-25'; today = addDays(today, 1)) {
      for (const w of startWeekends(today)) {
        expect(isFoodStart(w.monday), `${today} ${w.monday}`).toBe(true);
        expect([weekdayIndex(w.saturday), weekdayIndex(w.sunday), weekdayIndex(w.monday)]).toEqual([5, 6, 0]);
        expect(w.sunday >= today, today).toBe(true);
      }
      for (const m of possibleMondays(today).mondays) expect(isFoodStart(m) && m <= today, `${today} ${m}`).toBe(true);
    }
  });
});

describe('what a day is, for food from a Monday', () => {
  it('trip 1 on Saturday, trip 2 on Sunday, food from Monday, nothing before', () => {
    const days = ['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-05-01'];
    expect(days.map((d) => foodPhase(d, '2027-01-04'))).toEqual(['not-yet', 'trip-1', 'trip-2', 'food', 'food']);
  });

  it('never food without a Monday', () => {
    expect(foodPhase('2027-05-01', LATER)).toBe('not-yet');
    expect(foodPhase('2027-05-01', null)).toBe('not-yet');
  });
});
