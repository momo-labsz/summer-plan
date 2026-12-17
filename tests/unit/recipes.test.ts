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

describe('recipe steps and batch sizes', () => {
  it('no step names a fixed number of boxes or portions (the batch size comes from the plan)', () => {
    for (const r of recipes) {
      for (const s of r.stepsEn) expect(s, `${r.id}: ${s}`).not.toMatch(/\b\d+\s+(lunch\s+)?(boxes|portions)\b/i);
    }
  });

  it('every lunch recipe says how many boxes to fill, with the {n} placeholder', () => {
    for (const r of recipes.filter((r) => r.slot === 'lunch')) expect(r.stepsEn.join(' '), r.id).toContain('{n} lunch boxes');
  });
});

import planJson from '../../src/data/rotation-weeks.json';

describe('food safety in the steps (Livsmedelsverket)', () => {
  const pots = [...planJson.weeks.A.pots, ...planJson.weeks.B.pots];

  it('every recipe with mince checks 70 °C with a thermometer (the colour is not enough)', () => {
    for (const r of recipes.filter((r) => r.ingredients.some((i) => i.ingredientId === 'notfars'))) {
      expect(r.stepsEn.join(' '), r.id).toMatch(/70 °C/);
      expect(r.stepsEn.join(' '), r.id).not.toMatch(/until brown/);
    }
    for (const p of pots.filter((p) => 'notfars' in p.grams)) expect(p.steps.join(' '), p.id).toMatch(/at least 70 °C/);
  });

  it('every batch is cooled fast before the fridge (more than half a litre)', () => {
    for (const r of recipes.filter((r) => r.slot === 'lunch' || r.slot === 'dinner')) {
      expect(r.stepsEn.join(' '), r.id).toMatch(/Cool (them|the box|the boxes) fast/);
      expect(r.stepsEn.join(' '), r.id).not.toMatch(/cool them in the fridge/);
    }
    for (const p of pots) expect(p.steps.join(' '), p.id).toMatch(/Cool the boxes fast/);
  });

  it('curry is made with dry curry powder, never Thai curry paste', () => {
    for (const r of recipes) for (const s of [...r.stepsEn, ...(r.pantrySv ?? [])]) expect(s, r.id).not.toMatch(/currypasta|curry paste/i);
    for (const p of pots) for (const s of p.steps) expect(s, p.id).not.toMatch(/currypasta|curry paste/i);
  });
});
