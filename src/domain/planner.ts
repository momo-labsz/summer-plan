import { addMacros, macrosPerPortion, scaleMacros, ZERO } from './nutrition';
import { addDays } from './dates';
import type { Ingredient, Macros, MealSlot, Recipe } from './types';

export type PlannedMeal = { slot: MealSlot; recipeId: string; portions: number; isLeftover: boolean };
export type DayPlan = { date: string; meals: PlannedMeal[] };
export type WeekPlan = { weekStart: string; days: DayPlan[]; cookDays: string[] };
export type Targets = { kcal: number; protein: number };

/** The order meals are shown in during a day. */
export const SLOT_ORDER: readonly MealSlot[] = ['breakfast', 'lunch', 'snack', 'dinner', 'evening'];
/** Lunch and dinner are cooked in batches on cook days and eaten as leftovers. */
export const BATCH_SLOTS: readonly MealSlot[] = ['lunch', 'dinner'];
/** Breakfast, snack and evening can repeat, and their portion size fills the day up to the target. */
export const FILL_SLOTS: readonly MealSlot[] = ['breakfast', 'snack', 'evening'];

/**
 * Cook days: Monday, Wednesday and Friday (day 0, 2, 4). Each cooks one lunch batch and one dinner
 * batch for itself and the days up to the next cook day, so no leftover is more than 2 days old.
 */
export const COOK_DAY_INDEXES: readonly number[] = [0, 2, 4];

/** A day fits when kcal is within this many kcal of the target ... */
export const KCAL_TOLERANCE = 150;
/** ... and protein is at most this many grams under the target. */
export const PROTEIN_SLACK = 10;

const SCALES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export function dayFits(m: Macros, targets: Targets): boolean {
  return Math.abs(m.kcal - targets.kcal) <= KCAL_TOLERANCE && m.protein >= targets.protein - PROTEIN_SLACK;
}

/** Seeded random numbers (mulberry32), so the same seed gives the same plan. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: T[], rand: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

type PortionMacros = Map<string, Macros>;

function portionMacros(recipes: Recipe[], ingredients: Map<string, Ingredient>): PortionMacros {
  return new Map(recipes.map((r) => [r.id, macrosPerPortion(r, ingredients)]));
}

export function dayMacros(day: DayPlan, recipes: Recipe[], ingredients: Map<string, Ingredient>): Macros {
  const byId = new Map(recipes.map((r) => [r.id, r]));
  let total = ZERO;
  for (const meal of day.meals) {
    const r = byId.get(meal.recipeId);
    if (!r) throw new Error(`Unknown recipe: ${meal.recipeId}`);
    total = addMacros(total, scaleMacros(macrosPerPortion(r, ingredients), meal.portions));
  }
  return total;
}

function fixedMacros(day: DayPlan, pm: PortionMacros): Macros {
  let total = ZERO;
  for (const meal of day.meals) {
    if (FILL_SLOTS.includes(meal.slot)) continue;
    total = addMacros(total, scaleMacros(pm.get(meal.recipeId)!, meal.portions));
  }
  return total;
}

type Fill = { recipeIds: [string, string, string]; scales: [number, number, number]; score: number; fits: boolean };

/**
 * Finds the breakfast, snack and evening recipes and portion sizes that bring the day closest to the
 * targets. `choices` lists the allowed recipes per fill slot; `bias` adds a small seeded preference
 * per recipe so weeks are not all the same.
 */
function bestFill(
  fixed: Macros,
  choices: [string[], string[], string[]],
  pm: PortionMacros,
  targets: Targets,
  bias: (slotIndex: number, recipeId: string) => number,
): Fill | null {
  let best: Fill | null = null;
  for (const b of choices[0]) {
    const mb = pm.get(b)!;
    for (const s of choices[1]) {
      const ms = pm.get(s)!;
      for (const e of choices[2]) {
        const me = pm.get(e)!;
        const recipeBias = bias(0, b) + bias(1, s) + bias(2, e);
        for (const xb of SCALES) {
          for (const xs of SCALES) {
            for (const xe of SCALES) {
              const kcal = fixed.kcal + mb.kcal * xb + ms.kcal * xs + me.kcal * xe;
              const protein = fixed.protein + mb.protein * xb + ms.protein * xs + me.protein * xe;
              const kcalOff = Math.abs(kcal - targets.kcal);
              const proteinShort = Math.max(0, targets.protein - protein);
              const fits = kcalOff <= KCAL_TOLERANCE && protein >= targets.protein - PROTEIN_SLACK;
              // Close to the kcal target, protein not under target, portions near normal size.
              const score =
                kcalOff + proteinShort * 20 + (Math.abs(xb - 1) + Math.abs(xs - 1) + Math.abs(xe - 1)) * 40 + recipeBias + (fits ? 0 : 10_000);
              if (!best || score < best.score) best = { recipeIds: [b, s, e], scales: [xb, xs, xe], score, fits };
            }
          }
        }
      }
    }
  }
  return best;
}

function applyFill(day: DayPlan, fill: Fill): DayPlan {
  const meals = day.meals.filter((m) => !FILL_SLOTS.includes(m.slot));
  FILL_SLOTS.forEach((slot, i) => meals.push({ slot, recipeId: fill.recipeIds[i]!, portions: fill.scales[i]!, isLeftover: false }));
  meals.sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));
  return { ...day, meals };
}

function idsForSlot(recipes: Recipe[], slot: MealSlot): string[] {
  return recipes.filter((r) => r.slot === slot).map((r) => r.id);
}

export function planWeek(weekStart: string, recipes: Recipe[], ingredients: Map<string, Ingredient>, targets: Targets, seed: number): WeekPlan {
  const rand = mulberry32(seed);
  const pm = portionMacros(recipes, ingredients);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const cookDays = COOK_DAY_INDEXES.map((i) => dates[i]!);

  // Batch recipes: a different one per cook day where the library allows it.
  const batches = new Map<MealSlot, string[]>();
  for (const slot of BATCH_SLOTS) {
    const pool = shuffled(idsForSlot(recipes, slot), rand);
    if (pool.length === 0) throw new Error(`No ${slot} recipes`);
    batches.set(slot, COOK_DAY_INDEXES.map((_, i) => pool[i % pool.length]!));
  }

  // Seeded preference per fill recipe, so different seeds give different breakfasts and snacks.
  const fillChoices = FILL_SLOTS.map((slot) => idsForSlot(recipes, slot)) as [string[], string[], string[]];
  if (fillChoices.some((c) => c.length === 0)) throw new Error('Missing breakfast, snack or evening recipes');

  const days: DayPlan[] = dates.map((date, dayIndex) => {
    const block = COOK_DAY_INDEXES.filter((c) => c <= dayIndex).length - 1;
    const isCookDay = COOK_DAY_INDEXES.includes(dayIndex);
    const meals: PlannedMeal[] = BATCH_SLOTS.map((slot) => ({ slot, recipeId: batches.get(slot)![block]!, portions: 1, isLeftover: !isCookDay }));
    const day: DayPlan = { date, meals };
    const noise = new Map<string, number>();
    const bias = (slotIndex: number, id: string) => {
      const key = `${slotIndex}:${id}`;
      if (!noise.has(key)) noise.set(key, rand() * 60);
      return noise.get(key)!;
    };
    const fill = bestFill(fixedMacros(day, pm), fillChoices, pm, targets, bias)!;
    return applyFill(day, fill);
  });

  return { weekStart, days, cookDays };
}

function mealAt(plan: WeekPlan, date: string, slot: MealSlot): PlannedMeal | undefined {
  return plan.days.find((d) => d.date === date)?.meals.find((m) => m.slot === slot);
}

/** The dates that share the batch eaten on `date` in a batch slot: its cook day and the leftover days after it. */
function batchDates(plan: WeekPlan, date: string, slot: MealSlot): string[] {
  const index = plan.days.findIndex((d) => d.date === date);
  let start = index;
  while (start > 0 && mealAt(plan, plan.days[start]!.date, slot)!.isLeftover) start--;
  const dates = [plan.days[start]!.date];
  for (let i = start + 1; i < plan.days.length && mealAt(plan, plan.days[i]!.date, slot)!.isLeftover; i++) dates.push(plan.days[i]!.date);
  return dates;
}

/** Recipes of the slot in library order, starting after the current one, so swapping again cycles through all of them. */
function rotation(recipes: Recipe[], slot: MealSlot, currentId: string): string[] {
  const ids = idsForSlot(recipes, slot);
  const i = ids.indexOf(currentId);
  return [...ids.slice(i + 1), ...ids.slice(0, Math.max(i, 0))].filter((id) => id !== currentId);
}

/**
 * Swaps one meal for another recipe of the same slot.
 * - Breakfast, snack, evening: only that day changes; the day's portion sizes are fitted again.
 * - Lunch, dinner: the whole batch changes (its cook day and its leftover days); the portion sizes of
 *   breakfast, snack and evening on those days are fitted again.
 * Every changed day must still fit the targets; when no other recipe can do that, the answer is
 * { error: 'no-alternative' } and the plan stays as it was. The given plan is never changed.
 */
export function swapMeal(
  plan: WeekPlan,
  date: string,
  slot: MealSlot,
  recipes: Recipe[],
  ingredients: Map<string, Ingredient>,
  targets: Targets,
): { plan: WeekPlan } | { error: 'no-alternative' } {
  const current = mealAt(plan, date, slot);
  if (!current) return { error: 'no-alternative' };
  const pm = portionMacros(recipes, ingredients);
  const noBias = () => 0;

  if (FILL_SLOTS.includes(slot)) {
    const day = plan.days.find((d) => d.date === date)!;
    const slotIndex = FILL_SLOTS.indexOf(slot);
    for (const candidate of rotation(recipes, slot, current.recipeId)) {
      const choices = FILL_SLOTS.map((s, i) =>
        i === slotIndex ? [candidate] : [day.meals.find((m) => m.slot === s)!.recipeId],
      ) as [string[], string[], string[]];
      const fill = bestFill(fixedMacros(day, pm), choices, pm, targets, noBias);
      if (fill?.fits) {
        return { plan: { ...plan, days: plan.days.map((d) => (d.date === date ? applyFill(d, fill) : d)) } };
      }
    }
    return { error: 'no-alternative' };
  }

  const dates = batchDates(plan, date, slot);
  const usedElsewhere = new Set(
    plan.days.filter((d) => !dates.includes(d.date)).map((d) => mealAt(plan, d.date, slot)!.recipeId),
  );
  const order = rotation(recipes, slot, current.recipeId);
  const candidates = [...order.filter((id) => !usedElsewhere.has(id)), ...order.filter((id) => usedElsewhere.has(id))];
  for (const candidate of candidates) {
    const changed = new Map<string, DayPlan>();
    let allFit = true;
    for (const d of plan.days.filter((d) => dates.includes(d.date))) {
      const swapped: DayPlan = { ...d, meals: d.meals.map((m) => (m.slot === slot ? { ...m, recipeId: candidate } : m)) };
      // First keep the day's breakfast, snack and evening and only fit portion sizes; if that is not
      // enough, let it pick other ones.
      const keep = FILL_SLOTS.map((s) => [swapped.meals.find((m) => m.slot === s)!.recipeId]) as [string[], string[], string[]];
      let fill = bestFill(fixedMacros(swapped, pm), keep, pm, targets, noBias);
      if (!fill?.fits) {
        const all = FILL_SLOTS.map((s) => idsForSlot(recipes, s)) as [string[], string[], string[]];
        fill = bestFill(fixedMacros(swapped, pm), all, pm, targets, noBias);
      }
      if (!fill?.fits) {
        allFit = false;
        break;
      }
      changed.set(d.date, applyFill(swapped, fill));
    }
    if (allFit) return { plan: { ...plan, days: plan.days.map((d) => changed.get(d.date) ?? d) } };
  }
  return { error: 'no-alternative' };
}

/**
 * Whether a stored or restored plan can still be shown: the right week, 7 days in order, the five
 * meals each day from recipes that exist in this slot, sane portions, cook days inside the week.
 * A plan saved by an older version of the app (a recipe renamed or removed) fails, and is re-planned.
 */
export function isUsablePlan(plan: WeekPlan, weekStart: string, recipes: Recipe[]): boolean {
  try {
    if (!plan || plan.weekStart !== weekStart || !Array.isArray(plan.days) || plan.days.length !== 7) return false;
    if (!Array.isArray(plan.cookDays)) return false;
    const slotOf = new Map(recipes.map((r) => [r.id, r.slot]));
    const dates = plan.days.map((_, i) => addDays(weekStart, i));
    if (!plan.cookDays.every((c) => dates.includes(c))) return false;
    return plan.days.every((day, i) => {
      if (day.date !== dates[i] || !Array.isArray(day.meals) || day.meals.length !== SLOT_ORDER.length) return false;
      const slots = day.meals.map((m) => m.slot).sort();
      if (slots.join() !== [...SLOT_ORDER].sort().join()) return false;
      return day.meals.every(
        (m) => slotOf.get(m.recipeId) === m.slot && typeof m.portions === 'number' && m.portions > 0 && m.portions <= 4 && typeof m.isLeftover === 'boolean',
      );
    });
  } catch {
    return false;
  }
}

/** For one batch slot: the blocks of the week, each a cook day index and the day indexes it feeds. */
function batchBlocks(plan: WeekPlan, slot: MealSlot): { cook: number; days: number[]; recipeId: string }[] {
  const blocks: { cook: number; days: number[]; recipeId: string }[] = [];
  plan.days.forEach((day, i) => {
    const meal = day.meals.find((m) => m.slot === slot)!;
    const open = blocks[blocks.length - 1];
    if (meal.isLeftover && open && open.recipeId === meal.recipeId) open.days.push(i);
    else blocks.push({ cook: i, days: [i], recipeId: meal.recipeId });
  });
  return blocks;
}

/**
 * Fits the week to (new) targets from `fromDate` on, without touching any lunch or dinner batch:
 * breakfast, snack and evening of today and later get new portion sizes, and other recipes only if
 * new sizes are not enough. Days before `fromDate` stay exactly as they were. `unfit` lists the days
 * that still miss the targets (the recipes cannot reach them); those days get the closest fit.
 */
export function refitFrom(
  plan: WeekPlan,
  fromDate: string,
  recipes: Recipe[],
  ingredients: Map<string, Ingredient>,
  targets: Targets,
): { plan: WeekPlan; unfit: string[] } {
  const pm = portionMacros(recipes, ingredients);
  const all = FILL_SLOTS.map((s) => idsForSlot(recipes, s)) as [string[], string[], string[]];
  const noBias = () => 0;
  const unfit: string[] = [];
  const days = plan.days.map((day) => {
    if (day.date < fromDate) return day;
    const fixed = fixedMacros(day, pm);
    const keep = FILL_SLOTS.map((s) => [day.meals.find((m) => m.slot === s)!.recipeId]) as [string[], string[], string[]];
    let fill = bestFill(fixed, keep, pm, targets, noBias)!;
    if (!fill.fits) {
      const other = bestFill(fixed, all, pm, targets, noBias)!;
      if (other.score < fill.score) fill = other;
    }
    if (!fill.fits) unfit.push(day.date);
    return applyFill(day, fill);
  });
  return { plan: { ...plan, days }, unfit };
}

/**
 * A new plan for the rest of the week. Food that is already cooked stays: every lunch and dinner
 * batch whose cook day is `fromDate` (today) or earlier is kept, with its leftover days. Batches
 * cooked after today get new recipes, and breakfast, snack and evening from today on are chosen
 * again. Days before `fromDate` stay exactly as they were. For a week that has not started yet,
 * everything is new.
 */
export function replanFrom(
  plan: WeekPlan,
  fromDate: string,
  recipes: Recipe[],
  ingredients: Map<string, Ingredient>,
  targets: Targets,
  seed: number,
): { plan: WeekPlan; unfit: string[] } {
  const rand = mulberry32(seed);
  const pm = portionMacros(recipes, ingredients);
  const recipeFor = new Map<string, string>(); // `${dayIndex}|${slot}` -> recipe id
  for (const slot of BATCH_SLOTS) {
    const blocks = batchBlocks(plan, slot);
    const kept = blocks.filter((b) => plan.days[b.cook]!.date <= fromDate);
    const keptIds = new Set(kept.map((b) => b.recipeId));
    const pool = shuffled(idsForSlot(recipes, slot), rand);
    const order = [...pool.filter((id) => !keptIds.has(id)), ...pool.filter((id) => keptIds.has(id))];
    let next = 0;
    for (const b of blocks) {
      const id = plan.days[b.cook]!.date <= fromDate ? b.recipeId : order[next++ % order.length]!;
      for (const d of b.days) recipeFor.set(`${d}|${slot}`, id);
    }
  }
  const fillChoices = FILL_SLOTS.map((s) => idsForSlot(recipes, s)) as [string[], string[], string[]];
  const unfit: string[] = [];
  const days = plan.days.map((day, i) => {
    if (day.date < fromDate) return day;
    const meals = day.meals
      .filter((m) => BATCH_SLOTS.includes(m.slot))
      .map((m) => ({ ...m, recipeId: recipeFor.get(`${i}|${m.slot}`) ?? m.recipeId }));
    const base: DayPlan = { date: day.date, meals };
    const noise = new Map<string, number>();
    const bias = (slotIndex: number, id: string) => {
      const key = `${slotIndex}:${id}`;
      if (!noise.has(key)) noise.set(key, rand() * 60);
      return noise.get(key)!;
    };
    const fill = bestFill(fixedMacros(base, pm), fillChoices, pm, targets, bias)!;
    if (!fill.fits) unfit.push(day.date);
    return applyFill(base, fill);
  });
  return { plan: { ...plan, days }, unfit };
}

/**
 * Whether the recipe library can make every day of a week fit these targets (checked by planning
 * the week; about 30 ms). Used before saving targets, so the app never promises what it cannot plan.
 */
export function targetsReachable(targets: Targets, weekStart: string, recipes: Recipe[], ingredients: Map<string, Ingredient>): boolean {
  const plan = planWeek(weekStart, recipes, ingredients, targets, 1);
  return plan.days.every((d) => dayFits(dayMacros(d, recipes, ingredients), targets));
}
