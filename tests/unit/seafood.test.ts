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
    // "stång" is allowlisted because it contains "tång", but real "tång" in the same text still counts.
    expect(findSeafoodTerms('kanelstång och tång')).toContain('tång');
    // "ål" only counts at the start of a word, so "vitkål" is clean but "rökt ål" is not.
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
  it.each(['vitkål', 'blomkål', 'kanelstång', 'vaniljstång', 'beräknat värde', 'flaxseed', 'kombucha', 'kalamataoliver', 'kalaskorv', 'rågsikt', 'karameller', 'fusilli', 'ostronskivling'])(
    'does not flag "%s"',
    (word) => {
      expect(findSeafoodTerms(word)).toEqual([]);
    },
  );
});

import lmvSeafood from '../fixtures/lmv-seafood-foods.json';

describe("every fish and shellfish food in Livsmedelsverket's database", () => {
  // 214 foods, chosen by Livsmedelsverket's own food groups (see the fixture's "selection").
  it.each(lmvSeafood.foods.map((f) => [f.nummer, f.namn]))('flags food %s "%s"', (_n, name) => {
    expect(findSeafoodTerms(name as string)).not.toEqual([]);
  });
});

describe('fish names, dishes and pack words found in review', () => {
  it.each([
    'Regnbågsforell', 'Bäckforell', 'Gråsejfilé', 'Havsål', 'Rökål', 'Böckling', 'Matjessill', 'Matjes', 'Langustiner', 'Skrei',
    'Pigghaj', 'Sjurygg', 'Rödtunga', 'Guldsparid',
    'Skagenröra', 'Gubbröra', 'Janssons frestelse', 'Sushi', 'Poké bowl', 'Poke bowl', 'Paella', 'Bouillabaisse', 'Ceviche', 'Taramasalata',
    'Kimchi', 'XO-sås', 'Omega-3', 'Omega 3', 'Möllers Tran', 'Lyr',
    'Sildefilet', 'Laksefilet', 'Reker', 'Rogn', 'Lachs', 'Thunfisch', 'Garnelen', 'Miesmuscheln', 'Kabeljau', 'Thon', 'Saumon', 'Crevettes',
  ])('flags "%s"', (word) => {
    expect(findSeafoodTerms(word)).not.toEqual([]);
  });

  it('is not fooled by a soft hyphen or a zero-width space inside a word', () => {
    expect(findSeafoodTerms('fi\u00ADsk')).toContain('fisk');
    expect(findSeafoodTerms('f\u200Bisk')).toContain('fisk');
    expect(findSeafoodTerms('to\u2060rsk')).toContain('torsk');
  });

  it.each(['Karameller', 'Gräddkarameller', 'Pasta fusilli', 'Ostronskivling', 'Ostronsvamp', 'Seitan', 'Lakrits', 'Rågsikt', 'Cashewnötter'])(
    'does not flag "%s"',
    (word) => {
      expect(findSeafoodTerms(word)).toEqual([]);
    },
  );
});

describe('more fish words found in review 2 (M5)', () => {
  it.each(['Karpfilé', 'Sutare', 'Halibut', 'Tonno in olio', 'Gambas al ajillo', 'Romsås', 'Husblas', 'Röd currypasta', 'Grön currypasta', 'Tapenade'])('flags "%s"', (word) => {
    expect(findSeafoodTerms(word)).not.toEqual([]);
  });

  it.each(['Skarp ost', 'Currypulver', 'Prästost skarp'])('does not flag "%s"', (word) => {
    expect(findSeafoodTerms(word)).toEqual([]);
  });
});
