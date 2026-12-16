import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { WeekPlan } from '../domain/planner';
import type { WeightEntry } from '../domain/progress';

/**
 * The user's personal data, stored only on the phone (IndexedDB). Nothing here is ever sent anywhere.
 * Backup is a JSON file the user saves and opens by hand (exportAll / importAll).
 */

export type Settings = { kcal: number; protein: number; startDate: string };

export const DEFAULT_SETTINGS: Settings = { kcal: 2600, protein: 170, startDate: '2026-12-21' };

/** Ticked shopping lines of a week. `grams`: the amount each line had when it was ticked (optional,
 * so ticks and backups from the first version still work). */
type TickRow = { weekStart: string; ids: string[]; grams?: Record<string, number> };

interface SummerPlanDb extends DBSchema {
  settings: { key: string; value: Settings | string[] | string };
  weights: { key: string; value: WeightEntry };
  plans: { key: string; value: WeekPlan };
  ticks: { key: string; value: TickRow };
}

const DB_NAME = 'summer-plan';
const SETTINGS_KEY = 'settings';
const APPLIED_KEY = 'appliedChecks';
const LAST_BACKUP_KEY = 'lastBackup';
const STORES = ['settings', 'weights', 'plans', 'ticks'] as const;

let dbPromise: Promise<IDBPDatabase<SummerPlanDb>> | null = null;

function db(): Promise<IDBPDatabase<SummerPlanDb>> {
  dbPromise ??= openDB<SummerPlanDb>(DB_NAME, 1, {
    upgrade(d) {
      d.createObjectStore('settings');
      d.createObjectStore('weights', { keyPath: 'date' });
      d.createObjectStore('plans', { keyPath: 'weekStart' });
      d.createObjectStore('ticks', { keyPath: 'weekStart' });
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

export async function getSettings(): Promise<Settings> {
  return ((await (await db()).get('settings', SETTINGS_KEY)) as Settings | undefined) ?? { ...DEFAULT_SETTINGS };
}

export async function saveSettings(s: Settings): Promise<void> {
  await (await db()).put('settings', s, SETTINGS_KEY);
}

/** Saves a weigh-in; a second one on the same date replaces the first. */
export async function addWeight(e: WeightEntry): Promise<void> {
  await (await db()).put('weights', e);
}

/** All weigh-ins, oldest first. */
export async function listWeights(): Promise<WeightEntry[]> {
  return (await db()).getAll('weights');
}

export async function getWeekPlan(weekStart: string): Promise<WeekPlan | null> {
  return (await (await db()).get('plans', weekStart)) ?? null;
}

export async function saveWeekPlan(p: WeekPlan): Promise<void> {
  await (await db()).put('plans', p);
}

export async function getTicks(weekStart: string): Promise<string[]> {
  return (await (await db()).get('ticks', weekStart))?.ids ?? [];
}

/** The grams each ticked line had when it was ticked. Lines ticked by the first version have none. */
export async function getTickedGrams(weekStart: string): Promise<Record<string, number>> {
  return { ...((await (await db()).get('ticks', weekStart))?.grams ?? {}) };
}

/** Ticks or unticks a line; `grams` is the amount the line has now, so a later increase can be shown. */
export async function setTick(weekStart: string, ingredientId: string, ticked: boolean, grams?: number): Promise<void> {
  const d = await db();
  const tx = d.transaction('ticks', 'readwrite');
  const row = (await tx.store.get(weekStart)) ?? { weekStart, ids: [] };
  const ids = new Set(row.ids);
  const amounts = { ...(row.grams ?? {}) };
  if (ticked) {
    ids.add(ingredientId);
    if (grams !== undefined) amounts[ingredientId] = grams;
  } else {
    ids.delete(ingredientId);
    delete amounts[ingredientId];
  }
  await tx.store.put({ weekStart, ids: [...ids].sort(), grams: amounts });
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

/** Check dates whose advice the user applied, so the same advice is never applied twice. */
export async function getAppliedChecks(): Promise<string[]> {
  return ((await (await db()).get('settings', APPLIED_KEY)) as string[] | undefined) ?? [];
}

export async function markCheckApplied(checkDate: string): Promise<void> {
  const d = await db();
  const tx = d.transaction('settings', 'readwrite');
  const list = new Set(((await tx.store.get(APPLIED_KEY)) as string[] | undefined) ?? []);
  list.add(checkDate);
  await tx.store.put([...list].sort(), APPLIED_KEY);
  await tx.done;
}

type Backup = {
  version: 1;
  app: 'summer-plan';
  settings: Settings;
  weights: WeightEntry[];
  plans: WeekPlan[];
  ticks: TickRow[];
  appliedChecks?: string[];
};

/** All of the user's data as JSON, for a backup file. */
export async function exportAll(): Promise<string> {
  const d = await db();
  const backup: Backup = {
    version: 1,
    app: 'summer-plan',
    settings: await getSettings(),
    weights: await d.getAll('weights'),
    plans: await d.getAll('plans'),
    ticks: await d.getAll('ticks'),
    appliedChecks: await getAppliedChecks(),
  };
  return JSON.stringify(backup);
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const isDate = (v: unknown): v is string => typeof v === 'string' && DATE.test(v);

function validBackup(v: unknown): v is Backup {
  if (!isObj(v) || v.version !== 1) return false;
  const s = v.settings;
  if (!isObj(s) || !isNum(s.kcal, 1000, 6000) || !isNum(s.protein, 20, 400) || !isDate(s.startDate)) return false;
  if (!Array.isArray(v.weights) || !v.weights.every((w) => isObj(w) && isDate(w.date) && isNum(w.kg, 30, 300))) return false;
  if (!Array.isArray(v.plans) || !v.plans.every((p) => isObj(p) && isDate(p.weekStart) && Array.isArray(p.days) && Array.isArray(p.cookDays))) return false;
  const validGrams = (g: unknown) => g === undefined || (isObj(g) && Object.values(g).every((x) => isNum(x, 0, 1_000_000)));
  if (!Array.isArray(v.ticks) || !v.ticks.every((t) => isObj(t) && isDate(t.weekStart) && Array.isArray(t.ids) && t.ids.every((i) => typeof i === 'string') && validGrams(t.grams))) return false;
  if (v.appliedChecks !== undefined && !(Array.isArray(v.appliedChecks) && v.appliedChecks.every(isDate))) return false;
  return true;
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
  if (!validBackup(parsed)) throw new Error('This file is not a Summer plan backup.');
  const d = await db();
  const tx = d.transaction(STORES, 'readwrite');
  // The date of the last backup saved on this phone is about this phone, not about the file: keep it.
  const lastBackup = await tx.objectStore('settings').get(LAST_BACKUP_KEY);
  await Promise.all(STORES.map((s) => tx.objectStore(s).clear()));
  await tx.objectStore('settings').put(parsed.settings, SETTINGS_KEY);
  if (typeof lastBackup === 'string') await tx.objectStore('settings').put(lastBackup, LAST_BACKUP_KEY);
  await tx.objectStore('settings').put([...(parsed.appliedChecks ?? [])].sort(), APPLIED_KEY);
  for (const w of parsed.weights) await tx.objectStore('weights').put(w);
  for (const p of parsed.plans) await tx.objectStore('plans').put(p);
  for (const t of parsed.ticks) await tx.objectStore('ticks').put(t);
  await tx.done;
}
