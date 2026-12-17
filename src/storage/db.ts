import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { AppliedChange, ChangeKind, WeightEntry } from '../domain/progress';

/**
 * The user's personal data, stored only on the phone (IndexedDB). Nothing here is ever sent anywhere.
 * Backup is a JSON file the user saves and opens by hand (exportAll / importAll).
 *
 * Version 2 (the fixed plan): weights, ticks per shop with the ticked grams, the eat less / eat more
 * changes the user applied, and the last backup date. Moving from version 1 drops the old random
 * week plans and their ticks (they belong to lists the app no longer shows) and keeps the rest.
 */

/** Ticked lines of one shop of one week, with the grams each line had when it was ticked. */
type ShopTickRow = { key: string; grams: Record<string, number> };

interface SummerPlanDb extends DBSchema {
  settings: { key: string; value: unknown };
  weights: { key: string; value: WeightEntry };
  shopTicks: { key: string; value: ShopTickRow };
}

const DB_NAME = 'summer-plan';
const DB_VERSION = 2;
const CHANGES_KEY = 'changes';
const LAST_BACKUP_KEY = 'lastBackup';

let dbPromise: Promise<IDBPDatabase<SummerPlanDb>> | null = null;

function db(): Promise<IDBPDatabase<SummerPlanDb>> {
  dbPromise ??= openDB<SummerPlanDb>(DB_NAME, DB_VERSION, {
    upgrade(d, oldVersion) {
      if (oldVersion < 1) {
        d.createObjectStore('settings');
        d.createObjectStore('weights', { keyPath: 'date' });
      }
      if (oldVersion < 2) {
        // The first version's random week plans and their shopping ticks do not match the fixed plan.
        const old = d as unknown as IDBDatabase;
        if (old.objectStoreNames.contains('plans')) old.deleteObjectStore('plans');
        if (old.objectStoreNames.contains('ticks')) old.deleteObjectStore('ticks');
        d.createObjectStore('shopTicks', { keyPath: 'key' });
      }
    },
    // A newer version of the app (in another tab, or after an update) wants to upgrade the database:
    // close this connection so the upgrade is not blocked; the next call opens it again.
    blocking(_current, _next, event) {
      (event.target as IDBDatabase).close();
      dbPromise = null;
    },
    // The browser closed the connection (for example after clearing site data): open again next time.
    terminated() {
      dbPromise = null;
    },
  });
  return dbPromise;
}

/** Saves a weigh-in; a second one on the same date replaces the first. */
export async function addWeight(e: WeightEntry): Promise<void> {
  await (await db()).put('weights', e);
}

/** All weigh-ins, oldest first. */
export async function listWeights(): Promise<WeightEntry[]> {
  return (await db()).getAll('weights');
}

const tickKey = (weekStart: string, shop: string) => `${weekStart}|${shop}`;

/** The ticked lines of a shop: ingredient id -> grams the line had when it was ticked. */
export async function getShopTicks(weekStart: string, shop: string): Promise<Record<string, number>> {
  return { ...((await (await db()).get('shopTicks', tickKey(weekStart, shop)))?.grams ?? {}) };
}

/** Ticks or unticks a line of a shop; `grams` is the amount the line shows now. */
export async function setShopTick(weekStart: string, shop: string, ingredientId: string, ticked: boolean, grams = 0): Promise<void> {
  const d = await db();
  const tx = d.transaction('shopTicks', 'readwrite');
  const key = tickKey(weekStart, shop);
  const row = (await tx.store.get(key)) ?? { key, grams: {} };
  const amounts = { ...row.grams };
  if (ticked) amounts[ingredientId] = grams;
  else delete amounts[ingredientId];
  await tx.store.put({ key, grams: amounts });
  await tx.done;
}

/** The eat less / eat more changes the user applied, in the order of their checks. */
export async function getChanges(): Promise<AppliedChange[]> {
  const v = await (await db()).get('settings', CHANGES_KEY);
  return Array.isArray(v) ? (v as AppliedChange[]) : [];
}

/** Applies a change for a check (one per check; applying a check again replaces its change). */
export async function addChange(c: AppliedChange): Promise<void> {
  const d = await db();
  const tx = d.transaction('settings', 'readwrite');
  const list = ((await tx.store.get(CHANGES_KEY)) as AppliedChange[] | undefined) ?? [];
  const next = [...list.filter((x) => x.check !== c.check), c].sort((a, b) => a.check - b.check);
  await tx.store.put(next, CHANGES_KEY);
  await tx.done;
}

/** Takes the last applied change away again (for a tap by mistake). */
export async function undoLastChange(): Promise<void> {
  const d = await db();
  const tx = d.transaction('settings', 'readwrite');
  const list = ((await tx.store.get(CHANGES_KEY)) as AppliedChange[] | undefined) ?? [];
  await tx.store.put(list.slice(0, -1), CHANGES_KEY);
  await tx.done;
}

/** The date of the last backup file saved on this phone, or null. */
export async function getLastBackup(): Promise<string | null> {
  const v = await (await db()).get('settings', LAST_BACKUP_KEY);
  return typeof v === 'string' ? v : null;
}

export async function setLastBackup(date: string): Promise<void> {
  await (await db()).put('settings', date, LAST_BACKUP_KEY);
}

type Backup = { version: 2; app: 'summer-plan'; weights: WeightEntry[]; shopTicks: ShopTickRow[]; changes: AppliedChange[] };

/** All of the user's data as JSON, for a backup file. */
export async function exportAll(): Promise<string> {
  const d = await db();
  const backup: Backup = {
    version: 2,
    app: 'summer-plan',
    weights: await d.getAll('weights'),
    shopTicks: await d.getAll('shopTicks'),
    changes: await getChanges(),
  };
  return JSON.stringify(backup);
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const KINDS: ChangeKind[] = ['add-less', 'remove-less', 'add-more', 'remove-more'];
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const isDate = (v: unknown): v is string => typeof v === 'string' && DATE.test(v);
const validWeights = (w: unknown) => Array.isArray(w) && w.every((x) => isObj(x) && isDate(x.date) && isNum(x.kg, 30, 300));

/** Reads a backup file: version 2, or an old version 1 file (only its weights are used). */
function readBackup(v: unknown): Backup | null {
  if (!isObj(v)) return null;
  if (v.version === 1) {
    // The first version: settings, random plans and ticks belong to the old app; weights are kept.
    if (!isObj(v.settings) || !validWeights(v.weights)) return null;
    return { version: 2, app: 'summer-plan', weights: v.weights as WeightEntry[], shopTicks: [], changes: [] };
  }
  if (v.version !== 2) return null;
  if (!validWeights(v.weights)) return null;
  if (!Array.isArray(v.shopTicks) || !v.shopTicks.every((t) => isObj(t) && typeof t.key === 'string' && isObj(t.grams) && Object.values(t.grams).every((g) => isNum(g, 0, 1_000_000)))) return null;
  if (!Array.isArray(v.changes) || !v.changes.every((c) => isObj(c) && isNum(c.check, 1, 99) && isDate(c.checkDate) && isDate(c.from) && KINDS.includes(c.kind as ChangeKind))) return null;
  return v as Backup;
}

/**
 * Replaces all data with a backup. Checks the whole file first and throws on bad JSON, a wrong
 * version or bad values, without changing anything. The write is one transaction.
 */
export async function importAll(json: string): Promise<void> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('This file is not a Summer plan backup.');
  }
  const backup = readBackup(parsed);
  if (!backup) throw new Error('This file is not a Summer plan backup.');
  const d = await db();
  const tx = d.transaction(['settings', 'weights', 'shopTicks'], 'readwrite');
  // The date of the last backup saved on this phone is about this phone, not about the file: keep it.
  const lastBackup = await tx.objectStore('settings').get(LAST_BACKUP_KEY);
  await Promise.all([tx.objectStore('settings').clear(), tx.objectStore('weights').clear(), tx.objectStore('shopTicks').clear()]);
  if (typeof lastBackup === 'string') await tx.objectStore('settings').put(lastBackup, LAST_BACKUP_KEY);
  await tx.objectStore('settings').put(backup.changes, CHANGES_KEY);
  for (const w of backup.weights) await tx.objectStore('weights').put(w);
  for (const t of backup.shopTicks) await tx.objectStore('shopTicks').put(t);
  await tx.done;
}
