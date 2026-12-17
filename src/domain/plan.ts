import planJson from '../data/rotation-weeks.json';
import { addDays, daysBetween, weekdayIndex } from './dates';
import type { MealSlot } from './types';
import { applySteps, mealDeltas, stepsForLevel, type StepLevel, type SwapStep } from './steps';

/**
 * The fixed plan, read from rotation-weeks.json (format 3.1, made by the plan's own tools). The app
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
export type PlanDayJson = { day: DayKey; gym: 'yes' | 'no' | 'from-week-3'; thaw: string[]; meals: PlanMeal[]; totals: { kcal: number; protein: number } };
export type Pot = {
  id: string;
  name: string;
  cookedOn: 'sunday-before-the-week' | 'wed' | 'fri';
  recipeId: string;
  scale: number;
  boxes: number;
  portionsPerBox: number;
  boxesEaten: string[];
  perBox: { kcal: number; protein: number };
  grams: Record<string, number>;
  spices: string[];
  productNote?: string;
  steps: string[];
};
export type Buy =
  | { kind: 'upTo'; count: number; unit: string; size: string }
  | { kind: 'packs'; packs: { grams: number; product: string; brand?: string; priceSek?: number }[] }
  | { kind: 'pieces'; count: number; each?: string }
  | { kind: 'about'; count: number }
  | { kind: 'aLittleMoreThan'; grams: number }
  | { kind: 'whenNearlyEmpty'; unit: string; size: string };
export type ShopLineJson = {
  ingredientId: string;
  name: string;
  needGrams: number;
  note: string;
  buy: Buy;
  product?: string;
  frozen?: boolean;
  priceSek?: number;
  pricePer?: string;
  hint?: string;
  text: string[];
};
type SectionJson = { section: string; lines: ShopLineJson[] };
type ShopJson = { shop: 1 | 2; when: string; for: string; weight: string; usualKg: number; maxKg: number; sections: SectionJson[] };
type FirstPartJson = { part: number; date: string; title: string; kg: number; note: string; sections: SectionJson[] };
/** A day of the last days: as a plan day, with its date and, on midsommarafton, the celebration dinner. */
type LastDayJson = PlanDayJson & { date: string; dinner?: { celebration: boolean; text: string } };
type LastShopJson = { shop: 1 | 2; title: string; when: string; for: string; weight: string; kg: number; sections: SectionJson[] };
type LastDaysJson = { from: string; to: string; foodWeek: WeekLetter; text: string[]; days: LastDayJson[]; shops: LastShopJson[]; after: string[] };
type QuickMeal = { recipeId: string; name: string; when: string; steps: string[] };

type PlanJson = {
  startDate: string;
  order: WeekLetter[];
  weekOfDate: string;
  targets: { kcal: number; kcalTolerance: number; proteinMin: number; proteinAim: number };
  cookEvenings: { sun: string[]; wed: string[]; fri: string[] };
  weeks: Record<WeekLetter, { pots: Pot[]; days: PlanDayJson[] }>;
  quickMeals: QuickMeal[];
  basics: string[];
  swaps: { howToUse: string[]; less: SwapStep[]; more: SwapStep[] };
  shopping: {
    prices: { date: string; currency: string; from: string; note: string };
    firstShop: { intro: string[]; parts: FirstPartJson[] };
    weeks: Record<WeekLetter, { shops: ShopJson[]; spices: string[]; productNotes: string[] }>;
  };
  lastDays: LastDaysJson;
  checks: { text: string[] };
};

export const PLAN = planJson as unknown as PlanJson;
export const PLAN_START = PLAN.startDate;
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
  return { kind: 'week', n, letter: letterOf(n), weekStart: addDays(PLAN_START, (n - 1) * 7) };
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

/** "Sunday pot 1", "Wednesday pot", "Friday pot" */
export function potName(id: string): string {
  const key = id.split('-')[1];
  if (key === 'sun1') return 'Sunday pot 1';
  if (key === 'sun2') return 'Sunday pot 2';
  if (key === 'wed') return 'Wednesday pot';
  if (key === 'fri') return 'Friday pot';
  throw new Error(`Unknown pot ${id}`);
}

/** "Box 2 of 3, Sunday pot 1" */
export function potLabel(id: string, box: number): string {
  return `Box ${box} of ${potById(id).boxes}, ${potName(id)}`;
}

export function quickMeal(recipeId: string): QuickMeal | undefined {
  return PLAN.quickMeals.find((q) => q.recipeId === recipeId);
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
  gym: boolean;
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
  if (week.kind !== 'week') return null;
  const i = weekdayIndex(date);
  // The last days have their own days in the JSON; their quick meals are Week A's, so the steps'
  // per-day numbers of Week A apply to them too (a test checks this).
  const json: PlanDayJson & { dinner?: { text: string } } = week.n === LAST_WEEK ? LAST_DAYS.days[i]! : PLAN.weeks[week.letter].days[i]!;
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
    gym: json.gym === 'yes' || (json.gym === 'from-week-3' && week.n >= 3),
    thaw: json.thaw,
    meals,
    totals: { kcal, protein },
    cooking: cookingTonight(date),
    ...(json.dinner ? { celebration: json.dinner.text } : {}),
  };
}

/**
 * The pots cooked this evening: Wednesday and Friday cook their week's pot; Sunday cooks the two
 * Sunday pots of the NEXT week (also Sunday 20 December, the day before the start).
 */
export function cookingTonight(date: string): Pot[] {
  const i = weekdayIndex(date);
  if (i === 6) {
    const next = planWeekOf(addDays(date, 1));
    if (next.kind !== 'week') return [];
    return PLAN.cookEvenings.sun.map((k) => potById(`${next.letter}-${k}`));
  }
  const week = planWeekOf(date);
  if (week.kind !== 'week') return [];
  const keys = i === 2 ? PLAN.cookEvenings.wed : i === 4 ? PLAN.cookEvenings.fri : [];
  const pots = keys.map((k) => potById(`${week.letter}-${k}`));
  // The last days cook only the pots their meals eat: no Friday pot on midsommarafton.
  return week.n === LAST_WEEK ? pots.filter((p) => LAST_DAYS_POTS.has(p.id)) : pots;
}

const LAST_DAYS_POTS = new Set(LAST_DAYS.days.flatMap((d) => d.meals.flatMap((m) => (m.pot ? [m.pot] : []))));

/** Before the start: the two-part first shop, and Sunday 20 December's cooking and dinner. */
export function startDay(): { firstShop: ShopView[]; cooking: Pot[]; dinnerTonight: { id: string; box: number }; intro: string[] } {
  const sunday = addDays(PLAN_START, -1);
  // The dinner of the Sunday before a week is box 1 of that week's Sunday pot 1 (as in Week B's Sunday).
  const before = PLAN.weeks[PLAN.order[PLAN.order.length - 1]!].days[6]!.meals.find((m) => m.slot === 'dinner')!;
  const firstLetter = PLAN.order[0]!;
  return {
    firstShop: PLAN.shopping.firstShop.parts.map(firstShopView),
    cooking: cookingTonight(sunday),
    dinnerTonight: { id: `${firstLetter}-${before.pot!.split('-')[1]}`, box: before.box! },
    intro: PLAN.shopping.firstShop.intro,
  };
}

// ---------- shops ----------

export type ShopLineView = ShopLineJson & {
  /** grams the applied steps add (+) or take away (-) for this shop */
  deltaGrams: number;
  /** what is needed now: needGrams + deltaGrams, at least 0 */
  nowGrams: number;
  /** true for a line only an applied step needs (not in the plan's list) */
  fromStep: boolean;
};
export type ShopView = {
  key: string;
  title: string;
  /** Done before the plan week starts (shop 1, or the first shop's parts); shop 2 is on its Wednesday. */
  beforeWeek: boolean;
  date?: string;
  when?: string;
  for?: string;
  weight?: string;
  usualKg?: number;
  maxKg?: number;
  kg?: number;
  note?: string;
  sections: { section: string; lines: ShopLineView[] }[];
};

function plainLine(l: ShopLineJson): ShopLineView {
  return { ...l, deltaGrams: 0, nowGrams: l.needGrams, fromStep: false };
}

function firstShopView(p: FirstPartJson): ShopView {
  return { key: `first-${p.part}`, title: p.title, beforeWeek: true, date: p.date, kg: p.kg, note: p.note, sections: p.sections.map((s) => ({ section: s.section, lines: s.lines.map(plainLine) })) };
}

/** Which shop buys a quick meal: shop 1 covers Monday to Wednesday's snack, shop 2 the rest. */
export function shopOfMeal(dayIndex: number, slot: MealSlot): 1 | 2 {
  if (dayIndex < 2) return 1;
  if (dayIndex === 2 && (slot === 'breakfast' || slot === 'snack')) return 1;
  return 2;
}

export type Targets = { kcal: number; protein: number };

/** The plan's daily targets with the applied steps: about stepKcal a step, protein unchanged. */
export function targetsFor(level: StepLevel, stepKcal: number): Targets {
  return { kcal: PLAN.targets.kcal + stepKcal * level, protein: PLAN.targets.proteinAim };
}

/**
 * Grams each of two shops must change for the applied steps, over the given days. The total per
 * ingredient is the plan's own weekly change (swaps weeklyShoppingGrams) when there is one (a food
 * week), else the change of the days' meals (the last days). Where it lands follows the lists:
 * - only one of the two shops lists the ingredient (apples, walnuts and bread "for the whole week"
 *   in shop 1, oats "until next Wednesday" in shop 2): the whole change is on that line;
 * - both shops list it (banana, milk, oil), or neither does (gurka, which a step adds): it is split by
 *   the day each changed meal is eaten (shopOfMeal).
 */
function deltasFor(days: PlanDayJson[], shops: [{ sections: SectionJson[] }, { sections: SectionJson[] }], steps: SwapStep[], weekly: Record<string, number> | null): Record<1 | 2, Record<string, number>> {
  const out: Record<1 | 2, Record<string, number>> = { 1: {}, 2: {} };
  if (steps.length === 0) return out;

  const byDay: Record<1 | 2, Record<string, number>> = { 1: {}, 2: {} };
  days.forEach((day, i) => {
    for (const m of day.meals) {
      const changed = applySteps(m, i, steps).grams;
      const shop = shopOfMeal(i, m.slot);
      for (const id of new Set([...Object.keys(m.grams), ...Object.keys(changed)])) {
        const d = (changed[id] ?? 0) - (m.grams[id] ?? 0);
        if (d !== 0) byDay[shop][id] = (byDay[shop][id] ?? 0) + d;
      }
    }
  });

  const total: Record<string, number> = { ...(weekly ?? {}) };
  if (!weekly) for (const shop of [1, 2] as const) for (const [id, d] of Object.entries(byDay[shop])) total[id] = (total[id] ?? 0) + d;
  const lists = (shop: { sections: SectionJson[] }, id: string) => shop.sections.some((sec) => sec.lines.some((l) => l.ingredientId === id));

  for (const [id, change] of Object.entries(total)) {
    const in1 = lists(shops[0], id);
    const in2 = lists(shops[1], id);
    if (in1 !== in2) {
      // One shop buys it. In a food week that shop buys for the whole week (the plan's weekly
      // number). In the last days the last shop 1 buys "until Friday 25 June", all five days, but
      // the last shop 2 only from Wednesday evening on: Monday to Wednesday came from the shop 2 of
      // the week before, which already had the step's amounts.
      out[in1 ? 1 : 2][id] = weekly || in1 ? change : (byDay[2][id] ?? 0);
      continue;
    }
    const d1 = byDay[1][id] ?? 0;
    const d2 = byDay[2][id] ?? 0;
    if (d1 + d2 === 0) continue;
    // Scaled so the two shops add up to the total exactly.
    if (d1 !== 0) out[1][id] = (change * d1) / (d1 + d2);
    if (d2 !== 0) out[2][id] = (change * d2) / (d1 + d2);
  }
  return out;
}

/** Grams each shop of a food week must change for the applied steps (the plan's weekly numbers). */
export function shopDeltas(letter: WeekLetter, level: StepLevel): Record<1 | 2, Record<string, number>> {
  const steps = stepsForLevel(PLAN.swaps, level);
  const weekly: Record<string, number> = {};
  for (const step of steps) for (const [id, g] of Object.entries(step.weeklyShoppingGrams[letter])) weekly[id] = (weekly[id] ?? 0) + g;
  return deltasFor(PLAN.weeks[letter].days, PLAN.shopping.weeks[letter].shops as [ShopJson, ShopJson], steps, weekly);
}

/** The lines of a shop with the step changes, plus the lines only a step needs. */
function changedSections(sections: SectionJson[], deltas: Record<string, number>, names: Map<string, string>): ShopView['sections'] {
  const seen = new Set<string>();
  const out: ShopView['sections'] = sections.map((s) => ({
    section: s.section,
    lines: s.lines.map((l) => {
      seen.add(l.ingredientId);
      const d = deltas[l.ingredientId] ?? 0;
      return { ...l, deltaGrams: d, nowGrams: Math.max(0, l.needGrams + d), fromStep: false };
    }),
  }));
  // An ingredient a step adds that this shop does not list yet (e.g. gurka for eat less, step 2).
  const extra = Object.entries(deltas).filter(([id, d]) => d > 0 && !seen.has(id));
  if (extra.length > 0) {
    out.push({
      section: 'For your change',
      lines: extra.map(([id, d]) => ({
        ingredientId: id,
        name: names.get(id) ?? id,
        needGrams: 0,
        note: '',
        buy: { kind: 'aLittleMoreThan', grams: d } as Buy,
        text: [],
        deltaGrams: d,
        nowGrams: d,
        fromStep: true,
      })),
    });
  }
  return out;
}

function shopView(letter: WeekLetter, shop: ShopJson, deltas: Record<string, number>, names: Map<string, string>): ShopView {
  return {
    key: `${letter}-${shop.shop}`,
    title: `Shop ${shop.shop}`,
    beforeWeek: shop.shop === 1,
    when: shop.when,
    for: shop.for,
    weight: shop.weight,
    usualKg: shop.usualKg,
    maxKg: shop.maxKg,
    sections: changedSections(shop.sections, deltas, names),
  };
}

/** The last days' own shop: the last shop 1 (before the days) and the last shop 2 (Wednesday 23 June). */
function lastShopView(shop: LastShopJson, deltas: Record<string, number>, names: Map<string, string>): ShopView {
  return {
    key: `last-${shop.shop}`,
    title: shop.title,
    beforeWeek: shop.shop === 1,
    when: shop.when,
    for: shop.for,
    weight: shop.weight,
    kg: shop.kg,
    sections: changedSections(shop.sections, deltas, names),
  };
}

/**
 * The shops of plan week n, as the JSON lists them. Week 1 has the two-part first shop instead of
 * shop 1; the last days (week 27) have their own two lists. Applied steps change the amounts of
 * the lines they touch (see deltasFor).
 */
export function weekShops(n: number, level: StepLevel, names: Map<string, string> = new Map()): ShopView[] {
  if (n === LAST_WEEK) {
    const [l1, l2] = LAST_DAYS.shops as [LastShopJson, LastShopJson];
    const deltas = deltasFor(LAST_DAYS.days, [l1, l2], stepsForLevel(PLAN.swaps, level), null);
    return [lastShopView(l1, deltas[1], names), lastShopView(l2, deltas[2], names)];
  }
  const letter = letterOf(n);
  const deltas = shopDeltas(letter, level);
  const [s1, s2] = PLAN.shopping.weeks[letter].shops as [ShopJson, ShopJson];
  if (n === 1) return [...PLAN.shopping.firstShop.parts.map(firstShopView), shopView(letter, s2, deltas[2], names)];
  return [shopView(letter, s1, deltas[1], names), shopView(letter, s2, deltas[2], names)];
}

/**
 * When a change starts, in the plan's own words (checks.text): on the Monday after the check, and
 * what to do when that week's shop 1 is already done.
 */
export function changeTiming(): string[] {
  return PLAN.checks.text.filter((t) => t.startsWith('A change starts on the Monday after the check') || t.startsWith('If shop 1 for that week is already done'));
}

export function weekSpices(letter: WeekLetter): string[] {
  return PLAN.shopping.weeks[letter].spices;
}

export function weekProductNotes(letter: WeekLetter): string[] {
  return PLAN.shopping.weeks[letter].productNotes;
}

