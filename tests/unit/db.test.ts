import { describe, it, expect, beforeEach, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import type { WeekPlan } from '../../src/domain/planner';

type Db = typeof import('../../src/storage/db');
let db: Db;

beforeEach(async () => {
  // A fresh, empty browser database and a fresh copy of the module for every test.
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  db = await import('../../src/storage/db');
});

const plan: WeekPlan = {
  weekStart: '2026-12-21',
  cookDays: ['2026-12-21'],
  days: [{ date: '2026-12-21', meals: [{ slot: 'breakfast', recipeId: 'quark-bowl', portions: 1.25, isLeftover: false }] }],
};

describe('settings', () => {
  it('has defaults 2600 kcal, 170 g protein, start 2026-12-21', async () => {
    expect(await db.getSettings()).toEqual({ kcal: 2600, protein: 170, startDate: '2026-12-21' });
  });

  it('saves settings', async () => {
    await db.saveSettings({ kcal: 2400, protein: 170, startDate: '2026-12-21' });
    expect(await db.getSettings()).toEqual({ kcal: 2400, protein: 170, startDate: '2026-12-21' });
  });
});

describe('weights', () => {
  it('a second weight on the same date replaces the first', async () => {
    await db.addWeight({ date: '2026-12-21', kg: 80.2 });
    await db.addWeight({ date: '2026-12-21', kg: 79.8 });
    expect(await db.listWeights()).toEqual([{ date: '2026-12-21', kg: 79.8 }]);
  });

  it('lists weights by date', async () => {
    await db.addWeight({ date: '2026-12-23', kg: 79 });
    await db.addWeight({ date: '2026-12-21', kg: 80 });
    expect((await db.listWeights()).map((w) => w.date)).toEqual(['2026-12-21', '2026-12-23']);
  });
});

describe('week plans and ticks', () => {
  it('returns null for a week with no plan, and the plan after saving it', async () => {
    expect(await db.getWeekPlan('2026-12-21')).toBeNull();
    await db.saveWeekPlan(plan);
    expect(await db.getWeekPlan('2026-12-21')).toEqual(plan);
  });

  it('ticks and unticks shopping lines per week', async () => {
    await db.setTick('2026-12-21', 'kvarg', true);
    await db.setTick('2026-12-21', 'ris', true);
    await db.setTick('2026-12-21', 'kvarg', false);
    await db.setTick('2026-12-28', 'agg', true);
    expect(await db.getTicks('2026-12-21')).toEqual(['ris']);
    expect(await db.getTicks('2026-12-28')).toEqual(['agg']);
    expect(await db.getTicks('2027-01-04')).toEqual([]);
  });
});

describe('backup', () => {
  async function fill() {
    await db.saveSettings({ kcal: 2425, protein: 170, startDate: '2026-12-21' });
    await db.addWeight({ date: '2026-12-21', kg: 80 });
    await db.addWeight({ date: '2026-12-22', kg: 79.6 });
    await db.saveWeekPlan(plan);
    await db.setTick('2026-12-21', 'kvarg', true);
  }

  it('export has version 1', async () => {
    expect(JSON.parse(await db.exportAll()).version).toBe(1);
  });

  it('export then import into an empty database gives the same data', async () => {
    await fill();
    const json = await db.exportAll();

    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    db = await import('../../src/storage/db');
    await db.importAll(json);

    expect(await db.getSettings()).toEqual({ kcal: 2425, protein: 170, startDate: '2026-12-21' });
    expect(await db.listWeights()).toEqual([{ date: '2026-12-21', kg: 80 }, { date: '2026-12-22', kg: 79.6 }]);
    expect(await db.getWeekPlan('2026-12-21')).toEqual(plan);
    expect(await db.getTicks('2026-12-21')).toEqual(['kvarg']);
  });

  it('import replaces what was there', async () => {
    await db.addWeight({ date: '2026-12-25', kg: 78 });
    const empty = await (async () => {
      globalThis.indexedDB = new IDBFactory();
      vi.resetModules();
      const other: Db = await import('../../src/storage/db');
      await other.addWeight({ date: '2026-12-21', kg: 80 });
      return other.exportAll();
    })();
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    db = await import('../../src/storage/db');
    await db.addWeight({ date: '2026-12-25', kg: 78 });
    await db.importAll(empty);
    expect(await db.listWeights()).toEqual([{ date: '2026-12-21', kg: 80 }]);
  });

  it.each([
    ['empty object', '{}'],
    ['not JSON', 'hello'],
    ['wrong version', JSON.stringify({ version: 2, settings: { kcal: 2600, protein: 170, startDate: '2026-12-21' }, weights: [], plans: [], ticks: [] })],
    ['bad weight', JSON.stringify({ version: 1, settings: { kcal: 2600, protein: 170, startDate: '2026-12-21' }, weights: [{ date: 'x', kg: 'heavy' }], plans: [], ticks: [] })],
    ['bad settings', JSON.stringify({ version: 1, settings: { kcal: -1, protein: 170, startDate: '2026-12-21' }, weights: [], plans: [], ticks: [] })],
  ])('refuses %s and keeps the stored data unchanged', async (_name, json) => {
    await fill();
    const before = await db.exportAll();
    await expect(db.importAll(json)).rejects.toThrow();
    expect(await db.exportAll()).toBe(before);
  });
});

describe('applied advice', () => {
  it('remembers which check dates were applied, also through a backup', async () => {
    expect(await db.getAppliedChecks()).toEqual([]);
    await db.markCheckApplied('2027-01-18');
    await db.markCheckApplied('2027-01-04');
    await db.markCheckApplied('2027-01-18');
    expect(await db.getAppliedChecks()).toEqual(['2027-01-04', '2027-01-18']);

    const json = await db.exportAll();
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    db = await import('../../src/storage/db');
    await db.importAll(json);
    expect(await db.getAppliedChecks()).toEqual(['2027-01-04', '2027-01-18']);
  });

  it('imports an older backup without applied checks', async () => {
    const old = JSON.stringify({ version: 1, app: 'summer-plan', settings: { kcal: 2600, protein: 170, startDate: '2026-12-21' }, weights: [], plans: [], ticks: [] });
    await db.importAll(old);
    expect(await db.getAppliedChecks()).toEqual([]);
  });
});

describe('ticked amounts (review 2, I3)', () => {
  it('stores the grams that were ticked, and forgets them on untick', async () => {
    await db.setTick('2026-12-21', 'kvarg', true, 2100);
    await db.setTick('2026-12-21', 'agg', true, 1100);
    await db.setTick('2026-12-21', 'agg', false);
    expect(await db.getTicks('2026-12-21')).toEqual(['kvarg']);
    expect(await db.getTickedGrams('2026-12-21')).toEqual({ kvarg: 2100 });
  });

  it('keeps ticked grams through a backup, and opens an older backup without them', async () => {
    await db.setTick('2026-12-21', 'kvarg', true, 2100);
    const json = await db.exportAll();
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    db = await import('../../src/storage/db');
    await db.importAll(json);
    expect(await db.getTickedGrams('2026-12-21')).toEqual({ kvarg: 2100 });

    const old = JSON.stringify({ version: 1, app: 'summer-plan', settings: { kcal: 2600, protein: 170, startDate: '2026-12-21' }, weights: [], plans: [], ticks: [{ weekStart: '2026-12-21', ids: ['ris'] }] });
    await db.importAll(old);
    expect(await db.getTicks('2026-12-21')).toEqual(['ris']);
    expect(await db.getTickedGrams('2026-12-21')).toEqual({});
  });

  it('refuses a backup with bad ticked grams', async () => {
    const bad = JSON.stringify({ version: 1, app: 'summer-plan', settings: { kcal: 2600, protein: 170, startDate: '2026-12-21' }, weights: [], plans: [], ticks: [{ weekStart: '2026-12-21', ids: ['ris'], grams: { ris: 'lots' } }] });
    await expect(db.importAll(bad)).rejects.toThrow();
  });
});

describe('last backup date (review 2, M7)', () => {
  it('is empty at first, remembered when set, and kept when a backup is opened', async () => {
    expect(await db.getLastBackup()).toBeNull();
    await db.setLastBackup('2026-12-16');
    expect(await db.getLastBackup()).toBe('2026-12-16');
    const json = await db.exportAll();
    await db.importAll(json);
    expect(await db.getLastBackup()).toBe('2026-12-16');
  });
});

describe('database upgrades (review 2, M11)', () => {
  it('an open app connection steps aside when a newer version of the database is opened', async () => {
    await db.getSettings(); // opens the app's connection
    const opened = await new Promise<string>((resolve) => {
      const req = indexedDB.open('summer-plan', 2);
      req.onsuccess = () => {
        req.result.close();
        resolve('opened');
      };
      req.onblocked = () => setTimeout(() => resolve('blocked'), 200);
      req.onerror = () => resolve('error');
    });
    expect(opened).toBe('opened');
  });
});
