import { describe, it, expect } from 'vitest';
import { addDays, daysBetween, weekdayIndex } from '../../src/domain/dates';
import { LAST_START } from '../../src/domain/foodStart';
import { cookingTonight, planDay, planWeekOf, PLAN_END, PLAN_START, startSunday, type MealView } from '../../src/domain/plan';
import { firstShop, weekShops, type ShopView } from '../../src/domain/shopping';
import type { StepLevel } from '../../src/domain/steps';

/**
 * The lists and the days, played through together: a kitchen that buys only what the lists say (each
 * line minus what is at home) and eats and cooks what the days say. Nothing may ever be missing.
 */
const STARTS: string[] = [];
for (let monday = addDays(PLAN_START, 7); monday <= LAST_START; monday = addDays(monday, 7)) STARTS.push(monday);

/** The list has a bottle of oil "when yours is nearly empty", so its grams are not counted. */
const NOT_COUNTED = new Set(['rapsolja']);
/** A box is eaten within four days. */
const BOX_DAYS = 4;
/** Chicken for the next pots is thawing when the shop is done: the plan says not to count it. */
const THAWS = ['kycklingfile', 'kycklinglar'];

function shortages(start: string, level: StepLevel, shop1On: 'sat' | 'sun'): string[] {
  const missing: string[] = [];
  const stock: Record<string, number> = {};
  const boxes = new Map<string, string>(); // "A-sun1 2" -> the evening it was cooked

  /** Buys what is missing; `cookDay` is the evening the next pots are cooked. */
  const buy = (shop: ShopView, cookDay: string) => {
    const pots = cookingTonight(cookDay);
    for (const l of shop.sections.flatMap((s) => s.lines)) {
      const have = stock[l.ingredientId] ?? 0;
      const forPots = pots.reduce((sum, p) => sum + (p.grams[l.ingredientId] ?? 0), 0);
      const thawing = THAWS.includes(l.ingredientId) ? Math.min(have, forPots) : 0;
      stock[l.ingredientId] = thawing + Math.max(have - thawing, l.nowGrams);
    }
  };
  const take = (grams: Record<string, number>, what: string) => {
    for (const [id, g] of Object.entries(grams)) {
      if ((stock[id] ?? 0) < g - 0.6 && !NOT_COUNTED.has(id)) missing.push(`${what}: ${id}, needs ${g}, has ${stock[id] ?? 0}`);
      stock[id] = Math.max(0, (stock[id] ?? 0) - g);
    }
  };
  const eat = (meals: MealView[], date: string) => {
    for (const m of meals) {
      if (!m.potInfo) {
        take(m.grams, `${date} ${m.slot}`);
        continue;
      }
      const box = `${m.potInfo.id} ${m.potInfo.box}`;
      const cooked = boxes.get(box);
      if (!cooked || daysBetween(cooked, date) > BOX_DAYS) missing.push(`${date} ${m.slot}: box ${box}, cooked ${cooked}`);
      boxes.delete(box);
    }
  };
  const cook = (date: string) => {
    for (const pot of cookingTonight(date)) {
      take(pot.grams, `${date} cooks ${pot.id}`);
      for (let b = 1; b <= pot.boxes; b++) boxes.set(`${pot.id} ${b}`, date);
    }
  };

  // The start weekend, with an empty kitchen.
  const sunday = addDays(start, -1);
  for (const trip of firstShop(start, level).trips) buy(trip, sunday);
  const first = startSunday(start, level);
  cook(sunday);
  eat([first.dinner, first.evening], sunday);

  for (let date = start; date <= PLAN_END; date = addDays(date, 1)) {
    const day = weekdayIndex(date);
    const { meals } = planDay(date, level)!;
    const nextWeek = planWeekOf(addDays(date, 2));
    const evening = (m: MealView) => m.slot === 'dinner' || m.slot === 'evening';
    eat(meals.filter((m) => !evening(m)), date);
    if (day === 2) buy(weekShops((planWeekOf(date) as { n: number }).n, level, start).at(-1)!, date);
    if (day === (shop1On === 'sat' ? 5 : 6) && nextWeek.kind === 'week') buy(weekShops(nextWeek.n, level, start)[0]!, addDays(date, 6 - day));
    cook(date);
    eat(meals.filter(evening), date);
  }
  return missing;
}

describe('the kitchen never runs short, for every later start', () => {
  it.each([-2, -1, 0, 1, 2] as const)('with step level %s, and shop 1 on Saturday or on Sunday', (level) => {
    expect(STARTS.length).toBe(25);
    for (const start of STARTS) for (const day of ['sat', 'sun'] as const) expect(shortages(start, level, day), `food from ${start}, shop 1 on ${day}`).toEqual([]);
  });
});
