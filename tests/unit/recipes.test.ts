import { describe, it, expect } from 'vitest';
import { findSeafoodTerms } from '../../src/domain/seafood';
import { macrosPerPortion } from '../../src/domain/nutrition';
import type { MealSlot } from '../../src/domain/types';
import { recipes, ingredientMap } from './helpers';

const SLOTS: MealSlot[] = ['breakfast', 'lunch', 'snack', 'dinner', 'evening'];

describe('recipe library', () => {
  it('has at least 30 recipes', () => {
    expect(recipes.length).toBeGreaterThanOrEqual(30);
  });

  it('has unique ids', () => {
    expect(new Set(recipes.map((r) => r.id)).size).toBe(recipes.length);
  });

  it.each(SLOTS)('has at least 4 %s recipes', (slot) => {
    expect(recipes.filter((r) => r.slot === slot).length).toBeGreaterThanOrEqual(4);
  });

  it('every lunch recipe reheats well (lunch box)', () => {
    for (const r of recipes.filter((r) => r.slot === 'lunch')) expect(r.reheats, r.id).toBe(true);
  });

  it('every ingredient id exists and every amount is positive', () => {
    for (const r of recipes) {
      for (const item of r.ingredients) {
        expect(ingredientMap.has(item.ingredientId), `${r.id}: ${item.ingredientId}`).toBe(true);
        expect(item.grams, `${r.id}: ${item.ingredientId}`).toBeGreaterThan(0);
      }
    }
  });

  it('no recipe name, step, pantry item or ingredient hits the seafood check', () => {
    for (const r of recipes) {
      expect(findSeafoodTerms(r.nameEn), r.id).toEqual([]);
      for (const s of r.stepsEn) expect(findSeafoodTerms(s), `${r.id}: ${s}`).toEqual([]);
      for (const p of r.pantrySv ?? []) expect(findSeafoodTerms(p), `${r.id}: ${p}`).toEqual([]);
      for (const item of r.ingredients) expect(findSeafoodTerms(ingredientMap.get(item.ingredientId)!.nameSv), r.id).toEqual([]);
    }
  });

  it('every recipe has steps and a positive number of portions', () => {
    for (const r of recipes) {
      expect(r.stepsEn.length, r.id).toBeGreaterThan(0);
      expect(r.portions, r.id).toBeGreaterThan(0);
    }
  });

  it('lunch and dinner portions are real meals (400 to 800 kcal, at least 30 g protein)', () => {
    for (const r of recipes.filter((r) => r.slot === 'lunch' || r.slot === 'dinner')) {
      const m = macrosPerPortion(r, ingredientMap);
      expect(m.kcal, r.id).toBeGreaterThanOrEqual(400);
      expect(m.kcal, r.id).toBeLessThanOrEqual(800);
      expect(m.protein, r.id).toBeGreaterThanOrEqual(30);
    }
  });
});
