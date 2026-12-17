import { addDays } from './dates';
import type { StepLevel } from './steps';

export type WeightEntry = { date: string; kg: number };

/** A 7-day average needs at least this many weigh-ins in the week. */
export const MIN_ENTRIES_PER_WEEK = 4;

/**
 * The plan's 2-week rule (rotation-weeks.json, checks.rule; a unit test keeps these equal):
 * weekly loss 0.3 to 1.2 kg: keep; over 1.2 kg: eat more (one check is enough, also right after a
 * change); under 0.3 kg on two checks in a row: eat less. Check 1 is information only and does not
 * count. After any applied change the count starts again from zero. A step is about 175 kcal.
 */
export const LOW_LOSS = 0.3;
export const HIGH_LOSS = 1.2;
export const STEP_KCAL = 175;
/** What a step does to the day's calories; protein stays the same. */
// Not used by the app itself: the plan's own check tool reads these numbers in this file and compares
// them with the plan. Keep the names and values as they are.
export const STEP_CHANGE = { eatLess: { deltaKcal: -175 }, eatMore: { deltaKcal: 175 } } as const;

/** Average of the weigh-ins from weekStart to weekStart + 6, or null with fewer than 4 of them. */
export function weekAverage(entries: WeightEntry[], weekStart: string): number | null {
  const weekEnd = addDays(weekStart, 6);
  const inWeek = entries.filter((e) => e.date >= weekStart && e.date <= weekEnd);
  if (inWeek.length < MIN_ENTRIES_PER_WEEK) return null;
  return inWeek.reduce((sum, e) => sum + e.kg, 0) / inWeek.length;
}

/** A check Sunday from the plan: it compares two Monday-to-Sunday weeks. */
export type CheckDay = {
  n: number;
  date: string;
  informationOnly: boolean;
  photosAndWaist: boolean;
  firstWeek: [string, string];
  secondWeek: [string, string];
  note: string;
};

export type ChangeKind = 'add-less' | 'remove-less' | 'add-more' | 'remove-more';

/** A change the user applied after a check. It starts on `from`, the Monday after the check. */
export type AppliedChange = { check: number; checkDate: string; kind: ChangeKind; from: string };

export type CheckOutcome = 'information' | 'not-enough-data' | 'keep' | 'low' | 'eat-less' | 'eat-more';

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
export function lossAtCheck(check: CheckDay, entries: WeightEntry[]): number | null {
  const first = weekAverage(entries, check.firstWeek[0]);
  const second = weekAverage(entries, check.secondWeek[0]);
  if (first === null || second === null) return null;
  return Math.round((first - second) * 100 + 1e-9) / 100;
}

/** Judges every check up to `today`, in order, with the changes the user applied. */
export function evaluateChecks(entries: WeightEntry[], changes: AppliedChange[], checks: CheckDay[], today: string): CheckResult[] {
  const results: CheckResult[] = [];
  let lowInARow = 0;
  for (const check of checks) {
    if (check.date > today) break;
    const loss = lossAtCheck(check, entries);
    const levelBefore = levelOn(check.date, changes);
    let outcome: CheckOutcome;
    if (loss === null) {
      // Without two weeks of at least 4 weigh-ins there is no loss; an information-only check still never counts.
      outcome = 'not-enough-data';
      if (!check.informationOnly) lowInARow = 0;
    } else if (check.informationOnly) {
      outcome = 'information';
    } else if (loss > HIGH_LOSS) {
      outcome = 'eat-more';
      lowInARow = 0;
    } else if (loss < LOW_LOSS) {
      lowInARow += 1;
      outcome = lowInARow >= 2 ? 'eat-less' : 'low';
    } else {
      outcome = 'keep';
      lowInARow = 0;
    }
    const proposal = outcome === 'eat-more' ? nextChange(levelBefore, 'more') : outcome === 'eat-less' ? nextChange(levelBefore, 'less') : null;
    const applied = changes.find((c) => c.check === check.n) ?? null;
    results.push({ check, loss, outcome, lowInARow, levelBefore, proposal, from: addDays(check.date, 1), applied });
    // After any applied change, the count starts again from zero.
    if (applied) lowInARow = 0;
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
