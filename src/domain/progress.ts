import planJson from '../data/rotation-weeks.json';
import { addDays } from './dates';
import { startMonday, type FoodStart } from './foodStart';
import type { StepLevel } from './steps';

export type WeightEntry = { date: string; kg: number };

/** The plan's 2-week rule, as the engine uses it. */
export type Rule = {
  /** A week's average needs at least this many weigh-ins. */
  minWeighInsPerWeek: number;
  /** Checks that only inform: nothing changes and they do not count. */
  informationOnlyChecks: number[];
  /** A check counts only when the earlier of its two weeks is at least this week of plan food. */
  countsFromFoodWeek: number;
  /** Weekly loss under this is a low check. */
  lowLoss: number;
  /** Low checks in a row that make "eat less". */
  lowInARow: number;
  /** After an applied change, the count of low checks starts again from zero. */
  resetAfterChange: boolean;
  /** Weekly loss over this is a high check. */
  highLoss: number;
  /** High checks in a row that make "eat more". */
  highInARow: number;
  /** A check without enough weigh-ins starts the count again. */
  notEnoughResetsCount: boolean;
  /** About this many kcal a step. */
  stepKcal: number;
};

const R = planJson.checks.rule;
/**
 * The engine reads the plan's rule from rotation-weeks.json (checks.rule). The plan's other yes/no
 * rules (eat more also right after a change, nothing changes without enough weigh-ins, protein
 * unchanged, a change starts the Monday after the check) are how the engine works; a unit test
 * checks the JSON still says so.
 */
export const PLAN_RULE: Rule = {
  minWeighInsPerWeek: R.minWeighInsPerWeek,
  informationOnlyChecks: R.informationOnlyChecks,
  countsFromFoodWeek: R.countsFromFoodWeek,
  lowLoss: R.eatLess.underKgPerWeek,
  lowInARow: R.eatLess.checksInARow,
  resetAfterChange: R.eatLess.countStartsAgainAfterAChange,
  highLoss: R.eatMore.overKgPerWeek,
  highInARow: R.eatMore.checksInARow,
  notEnoughResetsCount: R.notEnoughWeighIns.countStartsAgain,
  stepKcal: R.stepKcal,
};

// The plan's own check tool reads the four lines below as text and compares them with the plan, so
// they stay written out; a unit test keeps them equal to PLAN_RULE. The app uses PLAN_RULE.
export const MIN_ENTRIES_PER_WEEK = 4;
export const LOW_LOSS = 0.3;
export const HIGH_LOSS = 1.2;
export const STEP_CHANGE = { eatLess: { deltaKcal: -175 }, eatMore: { deltaKcal: 175 } } as const;

/** About this many kcal a step (from the plan's rule). */
export const STEP_KCAL = PLAN_RULE.stepKcal;

/** Average of the weigh-ins from weekStart to weekStart + 6, or null with too few of them. */
export function weekAverage(entries: WeightEntry[], weekStart: string, minWeighIns = PLAN_RULE.minWeighInsPerWeek): number | null {
  const weekEnd = addDays(weekStart, 6);
  const inWeek = entries.filter((e) => e.date >= weekStart && e.date <= weekEnd);
  if (inWeek.length < minWeighIns) return null;
  return inWeek.reduce((sum, e) => sum + e.kg, 0) / inWeek.length;
}

/** A check Sunday from the plan: it compares two Monday-to-Sunday weeks. */
export type CheckDay = {
  n: number;
  date: string;
  photosAndWaist: boolean;
  firstWeek: [string, string];
  secondWeek: [string, string];
};

/**
 * Whether a check only informs: it shows its loss, nothing changes, and it does not count for "in a
 * row". That is the plan's own list, and every check whose earlier week comes before the second week
 * of plan food. Without a Monday to count from, that is every check.
 */
export function isInformationOnly(check: CheckDay, foodStart: FoodStart | null, rule: Rule = PLAN_RULE): boolean {
  const monday = startMonday(foodStart);
  return rule.informationOnlyChecks.includes(check.n) || monday === null || check.firstWeek[0] < addDays(monday, 7 * (rule.countsFromFoodWeek - 1));
}

/** The first check that can change something, or null when none can (no start yet, or a very late one). */
export function firstCountingCheck(checks: CheckDay[], foodStart: FoodStart | null): CheckDay | null {
  return checks.find((c) => !isInformationOnly(c, foodStart)) ?? null;
}

export type ChangeKind = 'add-less' | 'remove-less' | 'add-more' | 'remove-more';

/** A change the user applied after a check. It starts on `from`, the Monday after the check. */
export type AppliedChange = { check: number; checkDate: string; kind: ChangeKind; from: string };

/** 'high' is a high check that is not yet enough in a row (only when the rule asks for more than one). */
export type CheckOutcome = 'information' | 'not-enough-data' | 'keep' | 'low' | 'eat-less' | 'high' | 'eat-more';

export type CheckResult = {
  check: CheckDay;
  /** Weekly loss in kg (first week's average minus second week's), to 0.01 kg; null without enough weigh-ins. */
  loss: number | null;
  outcome: CheckOutcome;
  /** Low checks in a row, counted after this check (before any change it led to). */
  lowInARow: number;
  /** Steps in use on the check day (-2 ... 2). */
  levelBefore: StepLevel;
  /** The change the rule asks for, or null (nothing to change, or no further step). */
  proposal: ChangeKind | null;
  /** The Monday a change would start. */
  from: string;
  /** The change the user applied for this check, if any. */
  applied: AppliedChange | null;
};

const LEVEL_MOVE: Record<ChangeKind, number> = { 'add-less': -1, 'remove-less': 1, 'add-more': 1, 'remove-more': -1 };

/** The steps in use on a date: every applied change that has started by then. */
export function levelOn(date: string, changes: AppliedChange[]): StepLevel {
  const level = changes.filter((c) => c.from <= date).reduce((sum, c) => sum + LEVEL_MOVE[c.kind], 0);
  return Math.max(-2, Math.min(2, level)) as StepLevel;
}

/**
 * The change for "eat less" or "eat more" at a level. The steps are opposites: an opposite step in
 * use comes off first (going back); then a new step goes on; each side has 2 steps.
 */
export function nextChange(level: number, direction: 'less' | 'more'): ChangeKind | null {
  if (direction === 'more') return level < 0 ? 'remove-less' : level < 2 ? 'add-more' : null;
  return level > 0 ? 'remove-more' : level > -2 ? 'add-less' : null;
}

/** Weekly loss at a check, to 0.01 kg (the small epsilon keeps 0.295 from becoming 0.29). */
export function lossAtCheck(check: CheckDay, entries: WeightEntry[], minWeighIns = PLAN_RULE.minWeighInsPerWeek): number | null {
  const first = weekAverage(entries, check.firstWeek[0], minWeighIns);
  const second = weekAverage(entries, check.secondWeek[0], minWeighIns);
  if (first === null || second === null) return null;
  return Math.round((first - second) * 100 + 1e-9) / 100;
}

/** Judges every check up to `today`, in order, with the changes the user applied, by the plan's rule. */
export function evaluateChecks(
  entries: WeightEntry[],
  changes: AppliedChange[],
  checks: CheckDay[],
  today: string,
  foodStart: FoodStart | null,
  rule: Rule = PLAN_RULE,
): CheckResult[] {
  const results: CheckResult[] = [];
  let lowInARow = 0;
  let highInARow = 0;
  for (const check of checks) {
    if (check.date > today) break;
    const informationOnly = isInformationOnly(check, foodStart, rule);
    const loss = lossAtCheck(check, entries, rule.minWeighInsPerWeek);
    const levelBefore = levelOn(check.date, changes);
    let outcome: CheckOutcome;
    if (loss === null) {
      // Not enough weigh-ins: nothing changes; an information-only check still never counts.
      outcome = 'not-enough-data';
      if (!informationOnly && rule.notEnoughResetsCount) lowInARow = highInARow = 0;
    } else if (informationOnly) {
      outcome = 'information';
    } else if (loss > rule.highLoss) {
      highInARow += 1;
      lowInARow = 0;
      outcome = highInARow >= rule.highInARow ? 'eat-more' : 'high';
    } else if (loss < rule.lowLoss) {
      lowInARow += 1;
      highInARow = 0;
      outcome = lowInARow >= rule.lowInARow ? 'eat-less' : 'low';
    } else {
      outcome = 'keep';
      lowInARow = highInARow = 0;
    }
    const proposal = outcome === 'eat-more' ? nextChange(levelBefore, 'more') : outcome === 'eat-less' ? nextChange(levelBefore, 'less') : null;
    const applied = changes.find((c) => c.check === check.n) ?? null;
    results.push({ check, loss, outcome, lowInARow, levelBefore, proposal, from: addDays(check.date, 1), applied });
    // After an applied change the count of low checks starts again (eat more needs no count: it may
    // come right after a change).
    if (applied && rule.resetAfterChange) lowInARow = 0;
  }
  return results;
}

/**
 * Reads a weight typed on a phone: "99,4" (Swedish keyboard), "99.4" or " 99 ".
 * Returns null for anything else, and for weights outside 30-300 kg.
 */
export function parseKg(input: string): number | null {
  const m = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(input.trim());
  if (!m) return null;
  const kg = Number(`${m[1]}.${m[2] ?? '0'}`);
  if (!Number.isFinite(kg) || kg < 30 || kg > 300) return null;
  return kg;
}
