import { describe, it, expect } from 'vitest';
import { formatDayLong, formatDayShort, formatGrams, formatKcal, formatKg, formatWeekRange, formatLoss } from '../../src/ui/format';

/** A no-break space: a number stays on the same line as its unit or month at a big font. */
const NB = '\u00A0';

describe('format', () => {
  it('formats a long day name', () => {
    expect(formatDayLong('2026-12-21')).toBe(`Monday 21${NB}December`);
    expect(formatDayLong('2027-03-28')).toBe(`Sunday 28${NB}March`);
  });

  it('formats a short day name', () => {
    expect(formatDayShort('2026-12-21')).toBe(`Mon 21${NB}Dec`);
  });

  it('formats grams', () => {
    expect(formatGrams(40.6)).toBe(`41${NB}g`);
  });

  it('has no thousands separator in kcal (a Swede reads 2,611 as 2.611)', () => {
    expect(formatKcal(2611.4)).toBe(`2611${NB}kcal`);
  });

  it('formats kilos with one decimal and a Swedish decimal comma', () => {
    expect(formatKg(79.4)).toBe(`79,4${NB}kg`);
    expect(formatKg(80)).toBe(`80,0${NB}kg`);
  });

  it('formats a week range', () => {
    expect(formatWeekRange('2026-12-21')).toBe(`21 to 27${NB}December`);
    expect(formatWeekRange('2026-12-28')).toBe(`28${NB}December to 3${NB}January`);
    // The last days of the plan: Monday 21 to Friday 25 June.
    expect(formatWeekRange('2027-06-21', 5)).toBe(`21 to 25${NB}June`);
  });

  it('formats a weekly change in plain words', () => {
    // Two decimals, the precision the check rule uses (0,29 is under 0,3).
    expect(formatLoss(0.6)).toBe(`lost 0,60${NB}kg a week`);
    expect(formatLoss(0.29)).toBe(`lost 0,29${NB}kg a week`);
    expect(formatLoss(-0.2)).toBe(`gained 0,20${NB}kg a week`);
    expect(formatLoss(0)).toBe('stayed the same');
  });
});


import { softHyphens } from '../../src/ui/format';

describe('softHyphens: long Swedish compounds may break at their joins', () => {
  it.each([
    ['Kycklinglårfilé', 'Kyckling­lår­filé'],
    ['600 g kycklinglårfilé, thawed', '600 g kyckling­lår­filé, thawed'],
    ['(Livsmedelsverket\'s answer service)', '(Livsmedels­verket\'s answer service)'],
    ['Fullkornspasta', 'Fullkorns­pasta'],
    ['Grönsaksblandning, fryst', 'Grönsaks­blandning, fryst'],
    ['Midsommarafton', 'Midsommar­afton'],
    ['Rågknäckebröd, Wasa', 'Råg­knäcke­bröd, Wasa'],
    ['Knäckebröd, fullkorn', 'Knäcke­bröd, fullkorn'],
    ['Akaciahonung', 'Akacia­honung'],
    ['Champinjoner', 'Champin­joner'],
    ['Fullkornpasta', 'Fullkorn­pasta'],
    ['paprikapulver', 'paprika­pulver'],
  ])('%s', (text, out) => {
    expect(softHyphens(text)).toBe(out);
  });

  it('changes nothing else: removing the soft hyphens gives the same text', () => {
    const t = 'Weigh 600 g kycklingfilé (about 4 to 5 frozen fillets), thawed.';
    expect(softHyphens(t).replace(/­/g, '')).toBe(t);
  });
});

import { readable } from '../../src/ui/format';

describe('readable: plan text that holds together at a big font', () => {
  it.each([
    ['Mellanmjölk 1,5 %', `Mellanmjölk 1,5${NB}%`],
    ['Weigh 100 g peeled for each breakfast. Need: 300 g peeled.', `Weigh 100${NB}g peeled for each breakfast. Need: 300${NB}g peeled.`],
    ['Fry 500 g nötfärs 10 % (1 pack (500 g)), fresh or thawed', `Fry 500${NB}g nötfärs 10${NB}% (1${NB}pack (500${NB}g)), fresh or thawed`],
    ['then weigh 150 g gul lök (about 1 onion).', `then weigh 150${NB}g gul lök (about 1${NB}onion).`],
    ['Shop 2 for Week A follows on Wednesday 23 Dec 2026.', `Shop 2${NB}for Week A follows on Wednesday 23${NB}Dec${NB}2026.`],
  ])('keeps a number with the word after it: %s', (text, out) => {
    expect(readable(text)).toBe(out);
  });

  it.each([
    ['First shop, trip 1', `First shop, trip${NB}1`],
    ['Loose: Paprika Röd Klass 1.', `Loose: Paprika Röd Klass${NB}1.`],
    ['Buy 2, one for each oats breakfast', `Buy${NB}2, one for each oats breakfast`],
    ['Shop 1: 0 of 21 in the basket', `Shop${NB}1: 0${NB}of 21${NB}in the basket`],
    // A decimal number goes with its unit, not with the word before it.
    ['Need 1,3 kg, for this weekend', `Need 1,3${NB}kg, for this weekend`],
  ])('keeps a number that ends a phrase with the word before it: %s', (text, out) => {
    expect(readable(text)).toBe(out);
  });

  it('still adds the soft hyphens, and gives the plan text back when both marks are taken out', () => {
    const t = 'Weigh 233 g kycklinglårfilé, about 1 pack (Livsmedelsverket: at least 70 °C).';
    expect(readable(t)).toContain('kyckling\u00ADlår\u00ADfilé');
    expect(readable(t).replace(/\u00AD/g, '').replace(/\u00A0/g, ' ')).toBe(t);
  });
});

import { formatNumber } from '../../src/ui/format';

describe('formatNumber: a decimal comma, as the plan writes numbers', () => {
  it.each([
    [1.2, '1,2'],
    [0.3, '0,3'],
    [4, '4'],
  ])('%s is "%s"', (n, text) => {
    expect(formatNumber(n)).toBe(text);
  });
});

import { formatShopDays, formatWeekend } from '../../src/ui/format';

describe('the start weekends and the day of a shop', () => {
  it('a weekend by its two days', () => {
    expect(formatWeekend('2026-12-26')).toBe(`26${NB}and 27${NB}December`);
    expect(formatWeekend('2027-01-02')).toBe(`2${NB}and 3${NB}January`);
    // No start weekend crosses a month, but the words would still be right.
    expect(formatWeekend('2027-07-31')).toBe(`31${NB}July and 1${NB}August`);
  });

  it('a shop on one day, or on Saturday or Sunday', () => {
    expect(formatShopDays(['2026-12-30'])).toBe(`Wed 30${NB}Dec`);
    expect(formatShopDays(['2027-01-02', '2027-01-03'])).toBe(`Sat 2 or Sun 3${NB}Jan`);
    expect(formatShopDays(['2027-07-31', '2027-08-01'])).toBe(`Sat 31${NB}Jul or Sun 1${NB}Aug`);
  });

  it('kilos round half up, as on paper: a trip of 8,45 kg is about 8,5 kg', () => {
    expect(formatKg(8.45)).toBe(`8,5${NB}kg`);
    expect(formatKg(8.44)).toBe(`8,4${NB}kg`);
    expect(formatKg(8.63)).toBe(`8,6${NB}kg`);
  });
});
