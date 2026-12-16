import { describe, it, expect } from 'vitest';
import { findSeafoodTerms } from '../../src/domain/seafood';
import ingredients from '../../src/data/ingredients.json';

const mustMatch = [
  // fish words
  'lax', 'laxfilé', 'tonfisk', 'Torskrygg', 'räkor', 'ansjovis', 'fisksås',
  // other sea foods
  'kräftdjur', 'blötdjur', 'musslor', 'surimi', 'kaviar', 'Kalles kaviar', 'skaldjursfond',
  // sauces and oils
  'Worcestershiresås', 'caesardressing', 'fiskolja', 'fiskgelatin',
  // seaweed words
  'tång', 'nori', 'alger', 'wakame',
];

const clean = ['kyckling', 'kalkon', 'blandfärs', 'potatis', 'majs', 'salladslök', 'karragenan', 'agar'];

describe('findSeafoodTerms', () => {
  it.each(mustMatch)('flags "%s"', (word) => {
    expect(findSeafoodTerms(word)).not.toEqual([]);
  });

  it.each(mustMatch)('flags "%s" in upper case inside a sentence', (word) => {
    expect(findSeafoodTerms(`Innehåller ${word.toUpperCase()} och salt`)).not.toEqual([]);
  });

  it.each(clean)('does not flag "%s"', (word) => {
    expect(findSeafoodTerms(word)).toEqual([]);
  });

  it('returns the matched terms', () => {
    expect(findSeafoodTerms('Pasta med lax och räkor')).toEqual(expect.arrayContaining(['lax', 'räk']));
  });

  it('flags a blocked term next to an allowlisted word', () => {
    // "kål" is allowlisted because it contains "ål", but a real "ål" in the same text still counts.
    expect(findSeafoodTerms('vitkål med rökt ål')).toContain('ål');
  });
});

describe('ingredient names', () => {
  it.each(ingredients.map((i) => [i.id, i.nameSv]))('%s (%s) is clean', (_id, name) => {
    expect(findSeafoodTerms(name as string)).toEqual([]);
  });
});

describe('allowlisted false positives', () => {
  // Each of these contains a blocked term but is innocent food (or a word on food labels).
  it.each(['vitkål', 'blomkål', 'kanelstång', 'vaniljstång', 'beräknat värde', 'flaxseed', 'kombucha', 'kalamataoliver', 'kalaskorv', 'rågsikt'])(
    'does not flag "%s"',
    (word) => {
      expect(findSeafoodTerms(word)).toEqual([]);
    },
  );
});
