import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { findSeafoodTerms } from '../../src/domain/seafood';

/**
 * The plan's data (rotation-weeks.json, format 4.1) is made outside this repo, from a private plan.
 * scripts/sync-plan.mjs copies it in; the committed copy is what the app and CI use. Where the source
 * lives is kept out of this public repo, in the git-ignored file .plan-source (owner's computer only).
 */
const COPY = path.resolve('src', 'data', 'rotation-weeks.json');
const POINTER = path.resolve('.plan-source');
const SOURCE = fs.existsSync(POINTER) ? path.resolve(fs.readFileSync(POINTER, 'utf8').trim()) : '';

describe('plan data copy', () => {
  it('exists and is format summer-plan/rotation-weeks, version 4.1, starting Monday 2026-12-21 and right from Saturday 2026-12-26', () => {
    const j = JSON.parse(fs.readFileSync(COPY, 'utf8'));
    expect(j.format).toBe('summer-plan/rotation-weeks');
    expect(j.version).toBe(4.1);
    expect(j.validFrom).toBe('2026-12-26');
    expect(j.gym.startDate).toBe('2026-12-28');
    expect(j.lastDays.from).toBe('2027-06-21');
    expect(j.lastDays.to).toBe('2027-06-25');
    expect(j.startDate).toBe('2026-12-21');
    expect(j.order).toEqual(['A', 'B']);
  });

  it('every text in it passes the seafood check, except three known warnings, each as a whole string', () => {
    // They only tell the reader to check or to avoid something; nothing in them is eaten.
    const WARNINGS = [
      'Use currypulver (dry curry powder), not Thai currypasta: currypasta can contain shrimp.',
      'lastDays: gym as a routine name or null, only Wednesday pot 1 is cooked, no thawing on Tuesday; texts without "below"; a fish and shellfish reminder on the celebration dinner.',
      'The midsommar celebration: not planned and not counted. Midsommar tables often have fish and shellfish, so check every dish first.',
    ];
    const hits = (v: unknown, where = ''): string[] => {
      if (typeof v === 'string') return !WARNINGS.includes(v) && findSeafoodTerms(v).length > 0 ? [`${where}: ${v}`] : [];
      if (Array.isArray(v)) return v.flatMap((x, i) => hits(x, `${where}[${i}]`));
      if (v && typeof v === 'object') return Object.entries(v).flatMap(([k, x]) => [...hits(k, `${where}.${k} (key)`), ...hits(x, `${where}.${k}`)]);
      return [];
    };
    const plan = JSON.parse(fs.readFileSync(COPY, 'utf8'));
    expect(hits(plan)).toEqual([]);
    // The walk reaches the deepest texts: a fish word in a shop line's detail is found.
    plan.shopping.weeks.B.shops[1].sections[0].lines[0].text[1] = 'Laxfilé, frozen.';
    expect(hits(plan)).toHaveLength(1);
  });

  it.skipIf(!SOURCE || !fs.existsSync(SOURCE))('is byte for byte the same as the source (run: npm run sync-plan)', () => {
    expect(fs.readFileSync(COPY, 'utf8')).toBe(fs.readFileSync(SOURCE, 'utf8'));
  });
});
