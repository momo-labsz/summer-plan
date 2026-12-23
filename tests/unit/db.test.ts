import { describe, it, expect, beforeEach, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import type { AppliedChange } from '../../src/domain/progress';

type Db = typeof import('../../src/storage/db');
let db: Db;

async function freshModule() {
  vi.resetModules();
  db = await import('../../src/storage/db');
}

beforeEach(async () => {
  // A fresh, empty browser database and a fresh copy of the module for every test.
  globalThis.indexedDB = new IDBFactory();
  await freshModule();
});

const step1: AppliedChange = { check: 3, checkDate: '2027-01-31', kind: 'add-less', from: '2027-02-01' };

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

describe('ticks, per shop, with the amount that was ticked', () => {
  it('stores the grams per line and forgets them on untick', async () => {
    await db.setShopTick('2026-12-28', 'B-1', 'kvarg', true, 2100);
    await db.setShopTick('2026-12-28', 'B-1', 'agg', true, 1100);
    await db.setShopTick('2026-12-28', 'B-1', 'agg', false);
    await db.setShopTick('2026-12-28', 'B-2', 'ris', true, 280);
    expect(await db.getShopTicks('2026-12-28', 'B-1')).toEqual({ kvarg: 2100 });
    expect(await db.getShopTicks('2026-12-28', 'B-2')).toEqual({ ris: 280 });
    expect(await db.getShopTicks('2027-01-04', 'A-1')).toEqual({});
  });

  it('knows for which start a line of the first shop is ticked: there the shopping happened', async () => {
    expect(await db.boughtFirstShops()).toEqual([]);
    await db.setShopTick('2026-12-28', 'B-2', 'ris', true, 280); // a normal shop says nothing about a start
    await db.setShopTick('2027-01-04', 'first-2', 'agg', true, 600);
    await db.setShopTick('2027-01-11', 'first-1', 'lok', true, 450);
    await db.setShopTick('2027-01-11', 'first-2', 'agg', true, 600);
    expect(await db.boughtFirstShops()).toEqual(['2027-01-04', '2027-01-11']);
    await db.setShopTick('2027-01-04', 'first-2', 'agg', false);
    expect(await db.boughtFirstShops()).toEqual(['2027-01-11']);
  });
});

describe('applied changes (eat less / eat more)', () => {
  it('are stored in order, one per check, and the change of one check can be taken back', async () => {
    expect(await db.getChanges()).toEqual([]);
    await db.addChange(step1);
    await db.addChange({ check: 5, checkDate: '2027-02-28', kind: 'add-less', from: '2027-03-01' });
    await db.addChange({ ...step1, kind: 'add-less' }); // the same check again: no duplicate
    expect((await db.getChanges()).map((c) => c.check)).toEqual([3, 5]);
    await db.removeChange(5);
    expect(await db.getChanges()).toEqual([step1]);
  });

  it('taking back the same check twice (a double tap) removes only that one change', async () => {
    await db.addChange(step1);
    await db.addChange({ check: 5, checkDate: '2027-02-28', kind: 'add-less', from: '2027-03-01' });
    await Promise.all([db.removeChange(5), db.removeChange(5)]);
    expect(await db.getChanges()).toEqual([step1]);
  });
});

describe('last backup date', () => {
  it('is empty at first, remembered when set, and kept when a backup is opened', async () => {
    expect(await db.getLastBackup()).toBeNull();
    await db.setLastBackup('2026-12-16');
    await db.importAll(await db.exportAll());
    expect(await db.getLastBackup()).toBe('2026-12-16');
  });
});

describe('when the food starts', () => {
  it('is nothing until it is answered, then the answer', async () => {
    expect(await db.getFoodStart()).toBeNull();
    await db.setFoodStart('2027-01-04');
    expect(await db.getFoodStart()).toBe('2027-01-04');
    await db.setFoodStart('later');
    expect(await db.getFoodStart()).toBe('later');
  });

  it('never stores a day that is not an answer, and changing it keeps weights, ticks and changes', async () => {
    await db.addWeight({ date: '2027-01-31', kg: 80 });
    await db.setShopTick('2027-01-04', 'first-1', 'lok', true, 450);
    await db.addChange(step1);
    await db.setFoodStart('2026-12-28');
    await expect(db.setFoodStart('2027-01-05')).rejects.toThrow();
    expect(await db.getFoodStart()).toBe('2026-12-28');
    await db.setFoodStart('2027-01-11');
    expect(await db.listWeights()).toEqual([{ date: '2027-01-31', kg: 80 }]);
    expect(await db.getShopTicks('2027-01-04', 'first-1')).toEqual({ lok: 450 });
    expect(await db.getChanges()).toEqual([step1]);
  });
});

describe('backup', () => {
  async function fill() {
    await db.addWeight({ date: '2026-12-21', kg: 80 });
    await db.addWeight({ date: '2026-12-22', kg: 79.6 });
    await db.setShopTick('2026-12-21', 'A-2', 'kvarg', true, 700);
    await db.addChange(step1);
  }

  it('ticks of the last days\' own shops go into the backup and come back', async () => {
    await db.setShopTick('2027-06-21', 'last-2', 'notfars', true, 500);
    const json = await db.exportAll();
    globalThis.indexedDB = new IDBFactory();
    await freshModule();
    await db.importAll(json);
    expect(await db.getShopTicks('2027-06-21', 'last-2')).toEqual({ notfars: 500 });
  });

  it('export has version 2, and says when the food starts only when that is answered', async () => {
    expect(JSON.parse(await db.exportAll())).toEqual({ version: 2, app: 'summer-plan', weights: [], shopTicks: [], changes: [] });
    await db.setFoodStart('2027-01-04');
    expect(JSON.parse(await db.exportAll())).toMatchObject({ version: 2, foodStart: '2027-01-04' });
  });

  it.each(['2027-01-04', 'later'])('there and back with foodStart %s', async (answer) => {
    await fill();
    await db.setFoodStart(answer);
    const json = await db.exportAll();
    globalThis.indexedDB = new IDBFactory();
    await freshModule();
    await db.importAll(json);
    expect(await db.getFoodStart()).toBe(answer);
    expect(await db.exportAll()).toBe(json);
  });

  it('a file without foodStart (from an older app) keeps the phone\'s own answer', async () => {
    const v2 = JSON.stringify({ version: 2, app: 'summer-plan', weights: [{ date: '2026-12-22', kg: 80.2 }], shopTicks: [], changes: [] });
    const v1 = JSON.stringify({ version: 1, app: 'summer-plan', settings: {}, weights: [{ date: '2026-12-15', kg: 80.6 }], plans: [] });
    await db.setFoodStart('2027-01-11');
    for (const file of [v2, v1]) {
      await db.importAll(file);
      expect(await db.getFoodStart()).toBe('2027-01-11');
    }
    globalThis.indexedDB = new IDBFactory();
    await freshModule();
    await db.importAll(v2);
    expect(await db.getFoodStart()).toBeNull();
  });

  it('export then import into an empty database gives the same data', async () => {
    await fill();
    const json = await db.exportAll();
    globalThis.indexedDB = new IDBFactory();
    await freshModule();
    await db.importAll(json);
    expect(await db.listWeights()).toEqual([{ date: '2026-12-21', kg: 80 }, { date: '2026-12-22', kg: 79.6 }]);
    expect(await db.getShopTicks('2026-12-21', 'A-2')).toEqual({ kvarg: 700 });
    expect(await db.getChanges()).toEqual([step1]);
  });

  it('an old version 1 backup still opens: its weights are kept, its old random plans and ticks are not', async () => {
    const v1 = JSON.stringify({
      version: 1,
      app: 'summer-plan',
      settings: { kcal: 2600, protein: 170, startDate: '2026-12-21' },
      weights: [{ date: '2026-12-14', kg: 80.5 }],
      plans: [{ weekStart: '2026-12-14', days: [], cookDays: [] }],
      ticks: [{ weekStart: '2026-12-14', ids: ['ris'], grams: { ris: 280 } }],
      appliedChecks: ['2027-01-04'],
    });
    await db.addWeight({ date: '2026-12-20', kg: 81 });
    await db.importAll(v1);
    expect(await db.listWeights()).toEqual([{ date: '2026-12-14', kg: 80.5 }]);
    expect(await db.getChanges()).toEqual([]);
  });

  it.each([
    ['empty object', '{}'],
    ['not JSON', 'hello'],
    ['wrong version', JSON.stringify({ version: 3, app: 'summer-plan', weights: [], shopTicks: [], changes: [] })],
    ['bad weight', JSON.stringify({ version: 2, app: 'summer-plan', weights: [{ date: 'x', kg: 'heavy' }], shopTicks: [], changes: [] })],
    ['bad change', JSON.stringify({ version: 2, app: 'summer-plan', weights: [], shopTicks: [], changes: [{ check: 3, checkDate: '2027-01-31', kind: 'eat-everything', from: '2027-02-01' }] })],
    ['bad tick grams', JSON.stringify({ version: 2, app: 'summer-plan', weights: [], shopTicks: [{ key: '2026-12-21|A-2', grams: { ris: 'lots' } }], changes: [] })],
    ['another app\'s file', JSON.stringify({ version: 2, app: 'other-app', weights: [], shopTicks: [], changes: [] })],
    ['a day that does not exist', JSON.stringify({ version: 2, app: 'summer-plan', weights: [{ date: '2027-02-31', kg: 79.4 }], shopTicks: [], changes: [] })],
    ['a check number that is not a whole number', JSON.stringify({ version: 2, app: 'summer-plan', weights: [], shopTicks: [], changes: [{ check: 3.5, checkDate: '2027-01-31', kind: 'add-less', from: '2027-02-01' }] })],
    ['a check the plan does not have', JSON.stringify({ version: 2, app: 'summer-plan', weights: [], shopTicks: [], changes: [{ check: 14, checkDate: '2027-07-04', kind: 'add-less', from: '2027-07-05' }] })],
    ['the same check twice', JSON.stringify({ version: 2, app: 'summer-plan', weights: [], shopTicks: [], changes: [{ check: 3, checkDate: '2027-01-31', kind: 'add-less', from: '2027-02-01' }, { check: 3, checkDate: '2027-01-31', kind: 'add-less', from: '2027-02-01' }] })],
    ['a tick for a shop the plan does not have', JSON.stringify({ version: 2, app: 'summer-plan', weights: [], shopTicks: [{ key: '2026-12-21|C-9', grams: { ris: 100 } }], changes: [] })],
    ['a food start on a Tuesday', JSON.stringify({ version: 2, app: 'summer-plan', weights: [], shopTicks: [], changes: [], foodStart: '2026-12-29' })],
    ['a food start on a Monday after 14 June', JSON.stringify({ version: 2, app: 'summer-plan', weights: [], shopTicks: [], changes: [], foodStart: '2027-06-21' })],
    ['a food start before the plan', JSON.stringify({ version: 2, app: 'summer-plan', weights: [], shopTicks: [], changes: [], foodStart: '2026-12-14' })],
    ['an empty food start', JSON.stringify({ version: 2, app: 'summer-plan', weights: [], shopTicks: [], changes: [], foodStart: null })],
    ['a first-version file from another app', JSON.stringify({ version: 1, app: 'other-app', settings: {}, weights: [], plans: [] })],
  ])('refuses %s and keeps the stored data unchanged', async (_name, json) => {
    await fill();
    await db.setFoodStart('2026-12-28');
    const before = await db.exportAll();
    await expect(db.importAll(json)).rejects.toThrow();
    expect(await db.exportAll()).toBe(before);
  });
});

describe('moving from the first version of the app (database version 1)', () => {
  it('keeps weights and settings, and drops the old random plans and ticks', async () => {
    // Make a version 1 database the way the first app version did.
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('summer-plan', 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        d.createObjectStore('settings');
        d.createObjectStore('weights', { keyPath: 'date' });
        d.createObjectStore('plans', { keyPath: 'weekStart' });
        d.createObjectStore('ticks', { keyPath: 'weekStart' });
      };
      req.onsuccess = () => {
        const d = req.result;
        const tx = d.transaction(['settings', 'weights', 'plans', 'ticks'], 'readwrite');
        tx.objectStore('settings').put({ kcal: 2600, protein: 170, startDate: '2026-12-21' }, 'settings');
        tx.objectStore('settings').put('2026-12-16', 'lastBackup');
        tx.objectStore('weights').put({ date: '2026-12-15', kg: 80.4 });
        tx.objectStore('plans').put({ weekStart: '2026-12-14', days: [], cookDays: [] });
        tx.objectStore('ticks').put({ weekStart: '2026-12-14', ids: ['ris'] });
        tx.oncomplete = () => {
          d.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
    await freshModule();
    expect(await db.listWeights()).toEqual([{ date: '2026-12-15', kg: 80.4 }]);
    expect(await db.getLastBackup()).toBe('2026-12-16');
    const stores = await new Promise<string[]>((resolve) => {
      const req = indexedDB.open('summer-plan');
      req.onsuccess = () => {
        const names = Array.from(req.result.objectStoreNames);
        req.result.close();
        resolve(names);
      };
    });
    expect(stores.sort()).toEqual(['settings', 'shopTicks', 'weights']);
  });
});

describe('moving from app 1.2 (database version 2, no food start)', () => {
  it('keeps weights, ticks, changes and the last backup date, and the food start is not answered yet', async () => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('summer-plan', 2);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('settings');
        req.result.createObjectStore('weights', { keyPath: 'date' });
        req.result.createObjectStore('shopTicks', { keyPath: 'key' });
      };
      req.onsuccess = () => {
        const d = req.result;
        const tx = d.transaction(['settings', 'weights', 'shopTicks'], 'readwrite');
        tx.objectStore('settings').put('2026-12-22', 'lastBackup');
        tx.objectStore('settings').put([step1], 'changes');
        tx.objectStore('weights').put({ date: '2026-12-22', kg: 80.4 });
        tx.objectStore('shopTicks').put({ key: '2026-12-21|A-2', grams: { ris: 280 } });
        tx.oncomplete = () => {
          d.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
    await freshModule();
    expect(await db.getFoodStart()).toBeNull();
    expect(await db.listWeights()).toEqual([{ date: '2026-12-22', kg: 80.4 }]);
    expect(await db.getShopTicks('2026-12-21', 'A-2')).toEqual({ ris: 280 });
    expect(await db.getChanges()).toEqual([step1]);
    expect(await db.getLastBackup()).toBe('2026-12-22');
  });
});

describe('database upgrades', () => {
  it('an open app connection steps aside when a newer version of the database is opened', async () => {
    await db.listWeights(); // opens the app's connection
    const opened = await new Promise<string>((resolve) => {
      const req = indexedDB.open('summer-plan', 3);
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
