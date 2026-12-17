import { describe, it, expect } from 'vitest';
import { formatAmount } from '../../src/domain/shopping';
describe('formatAmount', () => {
  it.each([
    [600, '600 g'],
    [999, '999 g'],
    [1000, '1 kg'],
    [1200, '1,2 kg'],
    [1250, '1,3 kg'],
    [2040, '2 kg'],
  ])('%s g is "%s", the number kept on the line of its unit', (g, text) => {
    expect(formatAmount(g)).toBe(text.replace(' ', '\u00A0'));
  });
});

import { lineStatus } from '../../src/domain/shopping';

describe('lineStatus: a tick covers the amount that was ticked (review 2, I3)', () => {
  const line = { ingredientId: 'kyckling', nameSv: 'Kycklingfilé', grams: 900, section: 'kott-chark' as const };

  it('an unticked line is open', () => {
    expect(lineStatus(line, false, undefined)).toEqual({ done: false, moreGrams: 0 });
  });

  it('a line ticked for the same or a bigger amount is done', () => {
    expect(lineStatus(line, true, 900)).toEqual({ done: true, moreGrams: 0 });
    expect(lineStatus({ ...line, grams: 600 }, true, 900)).toEqual({ done: true, moreGrams: 0 });
  });

  it('a line ticked for 600 g that now needs 900 g is open again for 300 g more', () => {
    expect(lineStatus(line, true, 600)).toEqual({ done: false, moreGrams: 300 });
  });

  it('a tick saved by an older version (no amount) counts as done', () => {
    expect(lineStatus(line, true, undefined)).toEqual({ done: true, moreGrams: 0 });
  });
});
