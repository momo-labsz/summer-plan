import ingredientsJson from '../data/ingredients.json';
import { addDays, weekdayIndex } from './dates';
import { LAST_DAYS, LAST_WEEK, letterOf, PLAN, PLAN_START, planDay, planWeekOf, weekStartOf, type SectionJson, type ShopJson, type ShopLineJson, type StepGrams, type WeekLetter } from './plan';
import type { StepLevel } from './steps';
import type { Ingredient } from './types';

const NAMES = new Map((ingredientsJson as Ingredient[]).map((i) => [i.id, i.nameSv]));

export type ShopLineView = ShopLineJson & {
  /** grams the applied steps add (+) or take away (-) for this shop */
  deltaGrams: number;
  /** what is needed now: needGrams + deltaGrams */
  nowGrams: number;
  /** true for a line only an applied step needs (not in the plan's list) */
  fromStep: boolean;
};
export type ShopView = {
  /** Names this shop's ticks, together with the Monday of its week. */
  key: string;
  /** The day it is done, or the two days to choose from (shop 1: Saturday or Sunday). */
  days: string[];
  /** Done before its week starts (shop 1 and the two trips); shop 2 is on its Wednesday. */
  beforeWeek: boolean;
  when?: string;
  for?: string;
  /** The plan's sentence about the weight; a trip has only its kg. */
  weight?: string;
  kg?: number;
  /** What to know before the shop, and what to do with the food after it. */
  note?: string;
  atHome?: string;
  /** A trip has its own spices and product notes; the other shops share their week's. */
  spices?: string[];
  productNotes?: string[];
  sections: { section: string; lines: ShopLineView[] }[];
};

/** Less than half a gram is rounding (56,3 g of walnuts minus 56,2 g), not food. */
const NOTHING_LEFT = 0.5;

/** Grams the steps in use change on one shop's list: the plan's own numbers, added up. */
function stepDeltas(stepGrams: StepGrams, level: StepLevel): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of (level < 0 ? stepGrams.less : stepGrams.more).filter((s) => s.step <= Math.abs(level))) {
    for (const [id, g] of Object.entries(s.grams)) out[id] = (out[id] ?? 0) + g;
  }
  return out;
}

/** The lines of a shop with the step changes, without what is no longer needed, plus what only a step needs. */
function withSteps(sections: SectionJson[], deltas: Record<string, number>): ShopView['sections'] {
  const listed = new Set(sections.flatMap((s) => s.lines.map((l) => l.ingredientId)));
  const out: ShopView['sections'] = sections
    .map((s) => ({
      section: s.section,
      lines: s.lines
        .map((l) => ({ ...l, deltaGrams: deltas[l.ingredientId] ?? 0, nowGrams: l.needGrams + (deltas[l.ingredientId] ?? 0), fromStep: false }))
        .filter((l) => l.nowGrams >= NOTHING_LEFT),
    }))
    .filter((s) => s.lines.length > 0);
  const added = Object.entries(deltas).filter(([id, d]) => d >= NOTHING_LEFT && !listed.has(id));
  if (added.length > 0) {
    out.push({
      section: 'For your change',
      lines: added.map(([id, d]) => ({ ingredientId: id, name: NAMES.get(id) ?? id, needGrams: 0, text: [], deltaGrams: d, nowGrams: d, fromStep: true })),
    });
  }
  return out;
}

function shopView(key: string, shop: ShopJson, monday: string, level: StepLevel): ShopView {
  return {
    key,
    days: shop.shop === 1 ? [addDays(monday, -2), addDays(monday, -1)] : [addDays(monday, 2)],
    beforeWeek: shop.shop === 1,
    when: shop.when,
    for: shop.for,
    weight: shop.weight,
    note: shop.note,
    sections: withSteps(shop.sections, stepDeltas(shop.stepGrams, level)),
  };
}

/**
 * Grams the steps in use change on the two trips of the first shop. The plan has no step numbers for
 * them, so they are counted from the days, the way the trips themselves are: a food that shop 2 on
 * Wednesday has too is for Sunday evening to Wednesday's snack, any other food for the whole week.
 */
function tripDeltas(monday: string, letter: WeekLetter, level: StepLevel): Record<string, number> {
  const shop2 = PLAN.shopping.weeks[letter].shops[1]!;
  const steps = [...shop2.stepGrams.less, ...shop2.stepGrams.more];
  const againOnWednesday = new Set([...shop2.sections.flatMap((s) => s.lines.map((l) => l.ingredientId)), ...steps.flatMap((s) => Object.keys(s.grams))]);
  const out: Record<string, number> = {};
  for (let day = -1; day <= 6; day++) {
    const date = addDays(monday, day);
    planDay(date, level)!.meals.forEach((meal, i) => {
      if (day === -1 && meal.slot !== 'evening') return;
      const beforeShop2 = day < 2 || (day === 2 && meal.slot !== 'evening');
      const plain = planDay(date, 0)!.meals[i]!.grams;
      for (const id of new Set([...Object.keys(plain), ...Object.keys(meal.grams)])) {
        if (beforeShop2 || !againOnWednesday.has(id)) out[id] = (out[id] ?? 0) + (meal.grams[id] ?? 0) - (plain[id] ?? 0);
      }
    });
  }
  return out;
}

/** The first shop, for an empty kitchen, on the weekend before the first Monday with the plan's food. */
export function firstShop(monday: string, level: StepLevel): { letter: WeekLetter; intro: string[]; trips: ShopView[] } {
  const week = planWeekOf(monday);
  if (week.kind !== 'week') throw new Error(`No food week starts on ${monday}`);
  const json = PLAN.shopping.firstShops[week.letter];
  const deltas = Object.entries(tripDeltas(monday, week.letter, level));
  const onTrip1 = new Set(json.parts[0]!.sections.flatMap((s) => s.lines.map((l) => l.ingredientId)));
  return {
    letter: week.letter,
    intro: json.intro,
    trips: json.parts.map((p) => ({
      key: `first-${p.part}`,
      days: [addDays(monday, p.day === 'sat' ? -2 : -1)],
      beforeWeek: true,
      kg: p.kg,
      note: p.note,
      atHome: p.atHome,
      spices: json.spices,
      productNotes: json.productNotes,
      sections: withSteps(p.sections, Object.fromEntries(deltas.filter(([id]) => onTrip1.has(id) === (p.part === 1)))),
    })),
  };
}

/** Without "Most weeks only the 200 g pack: what is left from shop 1 covers the rest." */
const withoutMostWeeks = (sections: ShopView['sections']): ShopView['sections'] =>
  sections.map((s) => ({ ...s, lines: s.lines.map((l) => ({ ...l, text: l.text.filter((t) => !t.startsWith('Most weeks ')) })) }));

/**
 * The shops of plan week n, as the JSON lists them, for food from the Monday `start`. In the first
 * food week the two trips of the first shop stand in for shop 1. They leave less for later than a shop
 * 1 does, so shop 2 does not say what is enough in most weeks, and it names the spices they did not
 * have. Food from 21 December was bought with an older list, so that week has only shop 2. The last
 * days have their own two lists.
 */
export function weekShops(n: number, level: StepLevel, start: string): ShopView[] {
  const monday = weekStartOf(n);
  if (n === LAST_WEEK) return LAST_DAYS.shops.map((s) => shopView(`last-${s.shop}`, s, monday, level));
  const letter = letterOf(n);
  const [shop1, shop2] = PLAN.shopping.weeks[letter].shops.map((s) => shopView(`${letter}-${s.shop}`, s, monday, level)) as [ShopView, ShopView];
  if (monday !== start) return [shop1, shop2];
  if (start === PLAN_START) return [shop2];
  const { trips } = firstShop(start, level);
  const missing = (all: string[], had: string[]) => all.filter((x) => !had.includes(x));
  const week = PLAN.shopping.weeks[letter];
  return [
    ...trips,
    { ...shop2, sections: withoutMostWeeks(shop2.sections), spices: missing(week.spices, trips[0]!.spices!), productNotes: missing(week.productNotes, trips[0]!.productNotes!) },
  ];
}

/** The shop that falls on a date: shop 2 on Wednesday, the next week's shop 1 on Saturday. Its key, or null. */
export function shopOn(date: string): string | null {
  const day = weekdayIndex(date);
  if (day !== 2 && day !== 5) return null;
  const week = planWeekOf(day === 5 ? addDays(date, 2) : date);
  return week.kind === 'week' ? `${week.n === LAST_WEEK ? 'last' : week.letter}-${day === 5 ? 1 : 2}` : null;
}

/** "600 g" under 1 kg, "1,2 kg" from 1 kg up (Swedish decimal comma). */
export function formatAmount(grams: number): string {
  // A no-break space keeps the number on the same line as its unit at a big font.
  if (grams < 1000) return `${Math.round(grams)}\u00A0g`;
  const kg = Math.round(grams / 100) / 10;
  return `${String(kg).replace('.', ',')}\u00A0kg`;
}

/**
 * Whether a shopping line that needs `grams` now is done. A tick covers the amount the line had when
 * it was ticked; when the week later needs more (an applied step), the line opens again for the extra
 * grams. A tick saved without an amount (first version) counts as done.
 */
export function lineStatus(grams: number, ticked: boolean, tickedGrams: number | undefined): { done: boolean; moreGrams: number } {
  if (!ticked) return { done: false, moreGrams: 0 };
  if (tickedGrams === undefined || grams <= tickedGrams) return { done: true, moreGrams: 0 };
  return { done: false, moreGrams: grams - tickedGrams };
}
