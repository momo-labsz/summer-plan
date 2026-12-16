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
