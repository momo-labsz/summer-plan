import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * The plan's data (rotation-weeks.json, format v3) is made outside this repo, from a private plan.
 * scripts/sync-plan.mjs copies it in; the committed copy is what the app and CI use. Where the source
 * lives is kept out of this public repo, in the git-ignored file .plan-source (owner's computer only).
 */
const COPY = path.resolve('src', 'data', 'rotation-weeks.json');
const POINTER = path.resolve('.plan-source');
const SOURCE = fs.existsSync(POINTER) ? path.resolve(fs.readFileSync(POINTER, 'utf8').trim()) : '';

describe('plan data copy', () => {
  it('exists and is format summer-plan/rotation-weeks, version 3, starting Monday 2026-12-21', () => {
    const j = JSON.parse(fs.readFileSync(COPY, 'utf8'));
    expect(j.format).toBe('summer-plan/rotation-weeks');
    expect(j.version).toBe(3);
    expect(j.startDate).toBe('2026-12-21');
    expect(j.order).toEqual(['A', 'B']);
  });

  it.skipIf(!SOURCE || !fs.existsSync(SOURCE))('is byte for byte the same as the source (run: npm run sync-plan)', () => {
    expect(fs.readFileSync(COPY, 'utf8')).toBe(fs.readFileSync(SOURCE, 'utf8'));
  });
});
