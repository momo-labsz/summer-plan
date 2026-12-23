import planJson from '../data/rotation-weeks.json';
import { addDays, daysBetween, weekdayIndex } from './dates';
import type { MealSlot } from './types';
import { applySteps, mealDeltas, stepsForLevel, type StepLevel, type SwapStep } from './steps';

/**
 * The fixed plan, read from rotation-weeks.json (format 4.1, made by the plan's own tools). The app
 * shows exactly this plan: two food weeks, A and B, in turn from Monday 21 December 2026.
 */

export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export type WeekLetter = 'A' | 'B';

export type PlanMeal = {
  slot: MealSlot;
  recipeId: string;
  portions: number;
  isLeftover: boolean;
  grams: Record<string, number>;
  kcal: number;
  protein: number;
  pot?: string;
  box?: number;
  /** The last Friday's evening meal: only if hungry. */
  optional?: boolean;
};
/** `gym` is the routine's name, or null on a rest day; it counts from gym.startDate. */
type PlanDayJson = { day: DayKey; gym: string | null; thaw: string[]; meals: PlanMeal[]; totals: { kcal: number; protein: number } };
export type Pot = {
  id: string;
  name: string;
  recipeId: string;
  boxes: number;
  boxesEaten: string[];
  perBox: { kcal: number; protein: number };
  grams: Record<string, number>;
  spices: string[];
  productNote?: string;
  steps: string[];
};

/**
 * A line of a shop: `text` is the plan's own words, `needGrams` the amount the plan needs. `buy` is what
 * to buy for exactly that amount (`unit` and `size` name one pack), `hint` what else to know about it.
 */
/** A line of a shopping list; `product` is its Swedish name in the store, as it stands in `text`. */
export type ShopLineJson = { ingredientId: string; name: string; needGrams: number; text: string[]; buy?: { unit?: string; size?: string }; product?: string; hint?: string };
export type SectionJson = { section: string; lines: ShopLineJson[] };
/** What each eat less / eat more step changes on one shop's list, in grams per ingredient. */
export type StepGrams = Record<'less' | 'more', { step: number; grams: Record<string, number> }[]>;
export type ShopJson = { shop: 1 | 2; when: string; for: string; weight: string; note?: string; stepGrams: StepGrams; sections: SectionJson[] };
/** A trip of the first shop: `note` is for before the shop, `atHome` for after it. */
type TripJson = { part: 1 | 2; day: 'sat' | 'sun'; kg: number; note?: string; atHome: string; sections: SectionJson[] };
type FirstShopJson = { intro: string[]; parts: TripJson[]; spices: string[]; productNotes: string[] };

/** A day of the last days: as a plan day, with its date and, on midsommarafton, the celebration dinner. */
type LastDayJson = PlanDayJson & { date: string; dinner?: { celebration: boolean; text: string } };
type LastDaysJson = { from: string; to: string; foodWeek: WeekLetter; text: string[]; days: LastDayJson[]; shops: ShopJson[]; after: string[] };
type QuickMeal = { recipeId: string; name: string; when: string; steps: string[] };

type PlanJson = {
  startDate: string;
  validFrom: string;
  order: WeekLetter[];
  targets: { kcal: number; kcalTolerance: number; proteinMin: number; proteinAim: number };
  cookEvenings: { sun: string[]; wed: string[] };
  gym: { startDate: string };
  weeks: Record<WeekLetter, { pots: Pot[]; days: PlanDayJson[] }>;
  quickMeals: QuickMeal[];
  basics: string[];
  swaps: { less: SwapStep[]; more: SwapStep[] };
  shopping: {
    prices: { date: string; smallPacksDate: string; from: string; note: string };
    firstShops: Record<WeekLetter, FirstShopJson>;
    weeks: Record<WeekLetter, { shops: ShopJson[]; spices: string[]; productNotes: string[] }>;
  };
  lastDays: LastDaysJson;
  checks: { text: string[] };
  /** The texts for a start with the food; `getBefore` is what to have at home before each first day. */
  foodStart: {
    question: string;
    choices: { started: string; notStarted: string };
    getBefore: { day: 'sun' | 'mon' | 'wed'; things: string }[];
    chooseWeekend: string;
    weekendHelp: string;
    checks: string;
    heavyShop: string;
  };
};

export const PLAN = planJson as unknown as PlanJson;
export const PLAN_START = PLAN.startDate;
/** The first day this file is right for; the days before it followed an older plan. */
export const VALID_FROM = PLAN.validFrom;
/** The gym days count from here. */
export const GYM_START = PLAN.gym.startDate;
/** 26 full weeks, then the last days: Monday 21 to Friday 25 June 2027 (midsommarafton). */
export const PLAN_WEEKS = 26;
export const LAST_DAYS = PLAN.lastDays;
export const PLAN_END = LAST_DAYS.to;
/** The last days count as plan week 27. */
export const LAST_WEEK = PLAN_WEEKS + 1;

export type PlanWeek = { kind: 'week'; n: number; letter: WeekLetter; weekStart: string } | { kind: 'before' } | { kind: 'done' };

/** Plan week n = floor(days since the start / 7) + 1; odd weeks are A, even weeks are B. */
export function planWeekOf(date: string): PlanWeek {
  if (date < PLAN_START) return { kind: 'before' };
  if (date > PLAN_END) return { kind: 'done' };
  const n = Math.floor(daysBetween(PLAN_START, date) / 7) + 1;
  return { kind: 'week', n, letter: letterOf(n), weekStart: weekStartOf(n) };
}

export function letterOf(n: number): WeekLetter {
  return PLAN.order[(n - 1) % PLAN.order.length]!;
}

export function weekStartOf(n: number): string {
  return addDays(PLAN_START, (n - 1) * 7);
}

export function potById(id: string): Pot {
  const letter = id.split('-')[0] as WeekLetter;
  const pot = PLAN.weeks[letter]?.pots.find((p) => p.id === id);
  if (!pot) throw new Error(`Unknown pot ${id}`);
  return pot;
}

/** "Sunday pot 1", "Wednesday pot 2" */
export function potName(id: string): string {
  const m = /^[AB]-(sun|wed)([12])$/.exec(id);
  if (!m) throw new Error(`Unknown pot ${id}`);
  return `${m[1] === 'sun' ? 'Sunday' : 'Wednesday'} pot ${m[2]}`;
}

/** "Box 2 of 3, Sunday pot 1" */
export function potLabel(id: string, box: number): string {
  return `Box ${box} of ${potById(id).boxes}, ${potName(id)}`;
}

export function quickMeal(recipeId: string): QuickMeal | undefined {
  return PLAN.quickMeals.find((q) => q.recipeId === recipeId);
}

/** The JSON day of a date, or null outside the plan. The last days have their own days. */
function jsonDay(date: string): (PlanDayJson & { dinner?: { text: string } }) | null {
  const week = planWeekOf(date);
  if (week.kind !== 'week') return null;
  const i = weekdayIndex(date);
  return week.n === LAST_WEEK ? LAST_DAYS.days[i]! : PLAN.weeks[week.letter].days[i]!;
}

/** What the plan says about the gym on a date: the routine ("Upper"), or null for a rest day. */
export type GymDay = { routine: string | null };

/** The gym on a date; null when the plan says nothing (before gym.startDate, and after the plan). */
export function gymOn(date: string): GymDay | null {
  const day = date < GYM_START ? null : jsonDay(date);
  return day && { routine: day.gym };
}

export type MealView = PlanMeal & {
  /** For a box: which pot, which box, and whether it is cooked this evening. */
  potInfo?: { id: string; box: number; label: string; name: string; cookedTonight: boolean };
  /** The eat less / eat more parts that changed this meal. */
  changedBy: string[];
};

export type DayView = {
  date: string;
  n: number;
  weekLetter: WeekLetter;
  day: DayKey;
  gym: GymDay | null;
  thaw: string[];
  meals: MealView[];
  totals: { kcal: number; protein: number };
  cooking: Pot[];
  /** Midsommarafton's dinner: the plan's own words (it is not planned and not counted). */
  celebration?: string;
};

/** Exactly the JSON day, with the applied eat less / eat more steps (level) on the quick meals. */
export function planDay(date: string, level: StepLevel): DayView | null {
  const week = planWeekOf(date);
  const json = jsonDay(date);
  if (week.kind !== 'week' || !json) return null;
  const i = weekdayIndex(date);
  // The quick meals of the last days are Week A's, so the steps' per-day numbers of Week A apply to
  // them too (a test checks this).
  const steps = stepsForLevel(PLAN.swaps, level);
  let kcal = json.totals.kcal;
  let protein = json.totals.protein;
  const meals: MealView[] = json.meals.map((m) => {
    const changed = applySteps(m, i, steps);
    const d = mealDeltas(m, changed.grams);
    return {
      ...m,
      grams: changed.grams,
      kcal: m.kcal + d.kcal,
      protein: m.protein + d.protein,
      changedBy: changed.labels,
      ...(m.pot && m.box
        ? { potInfo: { id: m.pot, box: m.box, label: potLabel(m.pot, m.box), name: potById(m.pot).name, cookedTonight: !m.isLeftover } }
        : {}),
    };
  });
  // The day total moves by the plan's own per-day numbers for each step.
  for (const s of steps) {
    const p = s.perDay.find((x) => x.week === week.letter && x.day === json.day);
    if (p) {
      kcal += p.kcal;
      protein += p.protein;
    }
  }
  return {
    date,
    n: week.n,
    weekLetter: week.letter,
    day: json.day,
    gym: gymOn(date),
    thaw: json.thaw,
    meals,
    totals: { kcal, protein },
    cooking: cookingTonight(date),
    ...(json.dinner ? { celebration: json.dinner.text } : {}),
  };
}

const LAST_DAYS_POTS = new Set(LAST_DAYS.days.flatMap((d) => d.meals.flatMap((m) => (m.pot ? [m.pot] : []))));

/** The pots cooked this evening: Wednesday cooks for its own week, Sunday for the NEXT week. */
export function cookingTonight(date: string): Pot[] {
  const i = weekdayIndex(date);
  const week = planWeekOf(i === 6 ? addDays(date, 1) : date);
  if (week.kind !== 'week') return [];
  const keys = i === 6 ? PLAN.cookEvenings.sun : i === 2 ? PLAN.cookEvenings.wed : [];
  const pots = keys.map((k) => potById(`${week.letter}-${k}`));
  // The last days cook only the pots their meals eat: no second Wednesday pot.
  return week.n === LAST_WEEK ? pots.filter((p) => LAST_DAYS_POTS.has(p.id)) : pots;
}

export type StartSunday = { cooking: Pot[]; dinner: MealView; evening: MealView; breakfast: MealView };

/**
 * The Sunday before the first Monday with the plan's food: the first food week's two Sunday pots, with
 * dinner from the first one, that Sunday's own evening meal, and Monday's breakfast, which starts
 * the evening before.
 */
export function startSunday(monday: string, level: StepLevel = 0): StartSunday {
  const sunday = addDays(monday, -1);
  const meal = (date: string, slot: MealSlot): MealView => {
    const m = planDay(date, level)?.meals.find((x) => x.slot === slot);
    if (!m) throw new Error(`No ${slot} on ${date}`);
    return m;
  };
  return { cooking: cookingTonight(sunday), dinner: meal(sunday, 'dinner'), evening: meal(sunday, 'evening'), breakfast: meal(monday, 'breakfast') };
}

export type Targets = { kcal: number; protein: number };

/** The plan's daily targets with the applied steps: about stepKcal a step, protein unchanged. */
export function targetsFor(level: StepLevel, stepKcal: number): Targets {
  return { kcal: PLAN.targets.kcal + stepKcal * level, protein: PLAN.targets.proteinAim };
}

/**
 * When a change starts, in the plan's own words (checks.text): on the Monday after the check, and
 * what to do when that week's shop 1 is already done.
 */
export function changeTiming(): string[] {
  return PLAN.checks.text.filter((t) => t.startsWith('A change starts on the Monday after the check') || t.startsWith('If shop 1 for that week is already done'));
}
