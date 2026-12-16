import { describe, it, expect } from 'vitest';
import ingredients from '../../src/data/ingredients.json';
import { STORE_SECTIONS, type Ingredient } from '../../src/domain/types';

const list = ingredients as Ingredient[];

describe('ingredients.json', () => {
  it('has unique ids', () => {
    expect(new Set(list.map((i) => i.id)).size).toBe(list.length);
  });

  it.each(list.map((i) => [i.id, i]))('%s has a Livsmedelsverket source and sane values', (_id, ing) => {
    const i = ing as Ingredient;
    expect(i.source).toMatch(/^Livsmedelsverket livsmedelsdatabas nr \d+ /);
    expect(STORE_SECTIONS).toContain(i.section);
    for (const v of Object.values(i.per100g)) expect(v).toBeGreaterThanOrEqual(0);
    // Energy roughly agrees with the macros (Atwater 4/9/4); catches a typo in a value.
    const atwater = i.per100g.protein * 4 + i.per100g.fat * 9 + i.per100g.carbs * 4;
    expect(Math.abs(atwater - i.per100g.kcal)).toBeLessThanOrEqual(Math.max(25, i.per100g.kcal * 0.2));
  });
});

import sources from '../../src/data/ingredient-sources.json';
import lmvSeafood from '../fixtures/lmv-seafood-foods.json';

describe('ingredients against the fish list (review 2, M5)', () => {
  it("no ingredient uses a Livsmedelsverket food from the fish and shellfish groups", () => {
    const fishNumbers = new Set(lmvSeafood.foods.map((f) => f.nummer));
    const hits = sources.filter((s) => fishNumbers.has(s.lmv)).map((s) => `${s.id} (${s.lmv})`);
    expect(hits).toEqual([]);
  });

  it('every ingredient comes from ingredient-sources.json, with the same food number', () => {
    const byId = new Map(sources.map((s) => [s.id, s.lmv]));
    for (const i of list) expect(i.source, i.id).toContain(`nr ${byId.get(i.id)} `);
  });

  it('the ingredient list is the reviewed one (adding an ingredient means reviewing it here)', () => {
    // Reviewed 2026-12-16: all 56 are plain foods with no fish, shellfish or seaweed.
    expect(list.map((i) => i.id)).toEqual([
      'banan', 'apple', 'lok', 'vitlok', 'morot', 'paprika', 'tomat', 'gurka', 'isberg', 'potatis', 'sotpotatis', 'champinjon', 'vitkal', 'purjolok', 'zucchini',
      'kycklingfile', 'kycklinglar', 'notfars', 'flaskfile', 'kalkonfile', 'skinka',
      'agg', 'kvarg', 'keso', 'mellanmjolk', 'yoghurt', 'ost', 'cremefraiche',
      'havregryn', 'ris', 'pasta', 'fullkornspasta', 'bulgur', 'aggnudlar', 'krossadetomater', 'tomatpure', 'kidneybonor', 'kikartor', 'linser', 'kokosmjolk', 'rapsolja', 'jordnotssmor', 'valnotter', 'honung', 'salsa', 'tacokrydda', 'sojasas',
      'blabar', 'broccoli', 'wokmix', 'spenat', 'arter', 'majs',
      'fullkornsbrod', 'knackebrod', 'tortilla',
    ]);
  });
});
