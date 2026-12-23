import { useEffect, useRef, useState } from 'preact/hooks';
import planJson from '../data/rotation-weeks.json';
import { addDays, daysBetween } from '../domain/dates';
import { startMonday, startWeekends, type FoodStart } from '../domain/foodStart';
import { changeTiming, LAST_WEEK, PLAN, PLAN_START, planWeekOf, weekStartOf } from '../domain/plan';
import { evaluateChecks, firstCountingCheck, isInformationOnly, levelOn, parseKg, PLAN_RULE, weekAverage, type AppliedChange, type CheckDay, type CheckResult, type ChangeKind, type WeightEntry } from '../domain/progress';
import { stepsForLevel, type StepLevel, type SwapStep } from '../domain/steps';
import * as db from '../storage/db';
import { formatDayLong, formatDayShort, formatKg, formatLoss, formatNumber, readable } from './format';
import { WeightChart, type WeekPoint } from './WeightChart';

const CHECKS = planJson.checks.days as unknown as CheckDay[];
const SWAPS = planJson.swaps as unknown as { less: SwapStep[]; more: SwapStep[] };

type Props = { today: string; changes: AppliedChange[]; foodStart: FoodStart | null; onChangesSaved: () => Promise<void> };

/** "eat less, step 1", "take away eat more, step 2" */
export function changeName(kind: ChangeKind, levelBefore: number): string {
  if (kind === 'add-less') return `eat less, step ${-levelBefore + 1}`;
  if (kind === 'remove-less') return `take away eat less, step ${-levelBefore}`;
  if (kind === 'add-more') return `eat more, step ${levelBefore + 1}`;
  return `take away eat more, step ${levelBefore}`;
}

/** "Two", "Three": the counts the rule uses, in words. */
function countWord(n: number): string {
  return ['None', 'One', 'Two', 'Three', 'Four'][n] ?? String(n);
}

/**
 * Which check is the first that can change something. For a start after the plan's own first days it
 * comes with the plan's reason. Nothing once that check is behind (then every new check counts), and
 * nothing when no check is left.
 */
function FirstCounting({ today, foodStart }: { today: string; foodStart: FoodStart | null }) {
  const first = firstCountingCheck(CHECKS, foodStart);
  const last = CHECKS[CHECKS.length - 1]!;
  if ((first ?? last).date < today) return null;
  const text = first
    ? `The first check that counts is check ${first.n}, ${formatDayLong(first.date)}.`
    : foodStart === null
      ? "No check counts yet. First say on This week if you cook the plan's food."
      : startMonday(foodStart) === null
        ? `No check counts${startWeekends(today).length > 0 ? ' yet' : ''}: your food has not started.`
        : `No check counts any more. The last one, ${formatDayLong(last.date)}, still has your first week of plan food in it.`;
  return (
    <div class="check-latest" data-testid="first-counting">
      <p class="lead">{readable(text)}</p>
      {first?.n !== firstCountingCheck(CHECKS, PLAN_START)?.n && <p>{readable(PLAN.foodStart.checks)}</p>}
    </div>
  );
}

function outcomeText(r: CheckResult, informationOnly: boolean): string {
  const lost = r.loss === null ? '' : `You ${formatLoss(r.loss)}. `;
  const over = `Over ${formatNumber(PLAN_RULE.highLoss)} kg a week`;
  switch (r.outcome) {
    case 'information':
      return `${lost}Information only: nothing changes.`;
    case 'not-enough-data':
      return informationOnly
        ? 'No result: too few weigh-ins. It was information only, so nothing changes.'
        : `Not enough weigh-ins: each of the two weeks needs at least ${PLAN_RULE.minWeighInsPerWeek}. Nothing changes${PLAN_RULE.notEnoughResetsCount ? ', and the count of low checks starts again' : ''}.`;
    case 'keep':
      return `${lost}Keep everything the same.`;
    case 'low':
      return `${lost}${r.lowInARow === 1 ? 'The first low check: nothing changes yet.' : 'Nothing changes yet.'}`;
    case 'eat-less': {
      const row = `${countWord(PLAN_RULE.lowInARow)} low checks in a row`;
      return r.proposal
        ? `${lost}${row}: ${changeName(r.proposal, r.levelBefore)}, from ${formatDayLong(r.from)}.`
        : `${lost}${row}, but you already use both eat less steps: the plan has no further step.`;
    }
    case 'high':
      return `${lost}${over}: nothing changes yet.`;
    case 'eat-more': {
      const enough = PLAN_RULE.highInARow === 1 ? ', so one check is enough' : ` on ${countWord(PLAN_RULE.highInARow).toLowerCase()} checks in a row`;
      return r.proposal
        ? `${lost}${over}${enough}: ${changeName(r.proposal, r.levelBefore)}, from ${formatDayLong(r.from)}.`
        : `${lost}${over}, but you already use both eat more steps: the plan has no further step.`;
    }
  }
}

function Checks({ today, changes, foodStart, weights, onChangesSaved }: Props & { weights: WeightEntry[] }) {
  const [message, setMessage] = useState('');
  const results = evaluateChecks(weights, changes, CHECKS, today, foodStart);
  const onlyInforms = (c: CheckDay) => isInformationOnly(c, foodStart);
  const latest = results[results.length - 1];
  const next = CHECKS.find((c) => c.date > today);
  const level = levelOn(addDays(today, 1), changes);
  const inUse = stepsForLevel(SWAPS, level as StepLevel);

  // Only the latest check's own change can be taken back, and only while that check is the latest:
  // after the next check it is part of what the rule builds on.
  const lastChange = changes[changes.length - 1];
  const undoable = latest && lastChange && lastChange.check === latest.check.n ? lastChange : null;
  const undoName = undoable && latest ? changeName(undoable.kind, latest.levelBefore) : '';
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);

  /** Runs one save at a time: a second tap while the first is saving does nothing. */
  const once = async (work: () => Promise<void>) => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      await work();
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const apply = (r: CheckResult) =>
    once(async () => {
      if (!r.proposal) return;
      await db.addChange({ check: r.check.n, checkDate: r.check.date, kind: r.proposal, from: r.from });
      await onChangesSaved();
      setMessage(`Applied: ${changeName(r.proposal, r.levelBefore)}, from ${formatDayLong(r.from)}. The meals and the shopping list change from that day.`);
    });
  const undo = () =>
    once(async () => {
      if (!undoable) return;
      await db.removeChange(undoable.check);
      await onChangesSaved();
      setConfirming(false);
      setMessage(`Taken back: ${undoName}. The meals and the shopping list are as they were.`);
    });

  return (
    <>
      {latest ? (
        <div class="check-latest" data-testid="check-latest">
          <p class="lead">
            Check {latest.check.n}, {formatDayLong(latest.check.date)}:
          </p>
          <p class="advice">{outcomeText(latest, onlyInforms(latest.check))}</p>
          {latest.proposal && !latest.applied && (
            <button type="button" class="btn btn-primary btn-wide" disabled={busy} onClick={() => apply(latest)}>
              Apply: {changeName(latest.proposal, latest.levelBefore)}
            </button>
          )}
          {/* When the change starts, also after Apply: "if shop 1 is already done" matters most then. */}
          {latest.proposal && (
            <div class="message" data-testid="change-timing">
              {changeTiming().map((t) => (
                <p>{readable(t)}</p>
              ))}
            </div>
          )}
          {/* A new food start or a corrected weight can make the rule say something else now. */}
          {latest.applied && !message && (
            <p>{latest.applied.kind === latest.proposal ? 'You applied this change.' : `The change you applied at this check stays: ${changeName(latest.applied.kind, latest.levelBefore)}.`}</p>
          )}
        </div>
      ) : (
        <p>
          The first check is on {formatDayLong(CHECKS[0]!.date)}.{onlyInforms(CHECKS[0]!) ? ' It is information only.' : ''} Weigh yourself every morning; each week needs at least {PLAN_RULE.minWeighInsPerWeek} weigh-ins.
        </p>
      )}
      <p role="status" class={message ? 'message message-ok' : undefined}>
        {message}
      </p>
      {next && (
        <p>
          Next check: {formatDayLong(next.date)}, after the weigh-in{next.photosAndWaist ? ', with photos and waist' : ''}.{onlyInforms(next) ? ' Information only.' : ''}
        </p>
      )}
      <FirstCounting today={today} foodStart={foodStart} />
      {inUse.length > 0 && (
        <div class="message" data-testid="steps-in-use">
          <p class="lead">In use now:</p>
          {inUse.map((s) => (
            <>
              <p>{s.name}</p>
              {s.parts.map((p) => (
                <p class="meal-note">{readable(p.label)}</p>
              ))}
            </>
          ))}
        </div>
      )}
      {undoable && !confirming && (
        <button type="button" class="btn btn-secondary btn-wide" onClick={() => setConfirming(true)}>
          Undo: {undoName}
        </button>
      )}
      {undoable && confirming && (
        <div class="confirm" role="group" aria-labelledby="undo-q">
          <p id="undo-q">Take back "{undoName}"? The meals and the shopping list go back to how they were.</p>
          <button type="button" class="btn btn-primary btn-wide" disabled={busy} onClick={undo}>
            Yes, take it back
          </button>
          <button type="button" class="btn btn-secondary btn-wide" disabled={busy} onClick={() => setConfirming(false)}>
            No, keep it
          </button>
        </div>
      )}
      <details class="all-checks" data-testid="all-checks">
        <summary>All 13 checks</summary>
        <ul class="plain-list">
          {CHECKS.map((c) => {
            const r = results.find((x) => x.check.n === c.n);
            return (
              <li>
                <span>
                  Check {c.n}, {formatDayShort(c.date)}
                </span>
                <span class="amount">{!r ? (onlyInforms(c) ? 'information only' : 'coming') : r.loss === null ? 'no data' : `${formatLoss(r.loss)}${onlyInforms(c) ? ', information only' : ''}`}</span>
              </li>
            );
          })}
        </ul>
      </details>
    </>
  );
}

/** Plan weeks that have started by today (the averages are per plan week, Monday to Sunday). */
function weeksSoFar(today: string): string[] {
  const w = planWeekOf(today);
  const last = w.kind === 'week' ? w.n : w.kind === 'done' ? LAST_WEEK : 0;
  return Array.from({ length: last }, (_, i) => weekStartOf(i + 1));
}

export function ProgressTab(props: Props) {
  const { today } = props;
  const [weights, setWeights] = useState<WeightEntry[] | null>(null);
  const [input, setInput] = useState('');
  // Only a date the user picked is kept; otherwise the field follows today (also after the app was
  // left open overnight), and it goes back to today after each save.
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? today;
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  useEffect(() => {
    db.listWeights().then(setWeights);
  }, []);

  const save = async (e: Event) => {
    e.preventDefault();
    const kg = parseKg(input);
    if (kg === null) {
      setSaved('');
      setError('Type your weight as a number between 30 and 300, with one or two decimals, for example 79,4.');
      return;
    }
    if (!date || date > today || daysBetween(date, today) > 365) {
      setSaved('');
      setError('Pick today or a day before it.');
      return;
    }
    await db.addWeight({ date, kg });
    setWeights(await db.listWeights());
    setError('');
    setInput('');
    setPicked(null);
    setSaved(`Saved ${formatKg(kg)} for ${formatDayLong(date)}.`);
  };

  const weeks = weeksSoFar(today);
  const points: WeekPoint[] = weeks.flatMap((w) => {
    const avg = weekAverage(weights ?? [], w);
    return avg === null ? [] : [{ weekStart: w, kg: avg }];
  });
  const count = (w: string) => (weights ?? []).filter((e) => e.date >= w && e.date <= addDays(w, 6)).length;
  const recent = [...(weights ?? [])].reverse().slice(0, 14);

  return (
    <>
      <form class="weigh-form" onSubmit={save} noValidate>
        <label for="kg">Weight in kg</label>
        <p class="hint" id="kg-hint">
          Weigh yourself in the morning, after the toilet, before you eat or drink.
        </p>
        <input
          id="kg"
          class="kg-input"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          aria-describedby={error ? 'kg-hint kg-error' : 'kg-hint'}
          aria-invalid={error ? true : undefined}
          value={input}
          onInput={(e) => setInput((e.currentTarget as HTMLInputElement).value)}
        />
        <label for="kg-date">Date</label>
        <input id="kg-date" type="date" max={today} value={date} onInput={(e) => setPicked((e.currentTarget as HTMLInputElement).value || null)} />
        <button type="submit" class="btn btn-primary btn-wide">
          Save weight
        </button>
        {error && (
          <p id="kg-error" class="message message-warn" role="alert">
            {error}
          </p>
        )}
        <p role="status" class={saved ? 'message message-ok' : undefined}>
          {saved}
        </p>
      </form>

      <section aria-labelledby="h-checks">
        <h2 id="h-checks">2-week check</h2>
        {weights && <Checks {...props} weights={weights} />}
      </section>

      <section aria-labelledby="h-average">
        <h2 id="h-average">Weekly average</h2>
        {weeks.length === 0 ? (
          <p>Weekly averages start with the plan, on {formatDayLong(PLAN_START)}.</p>
        ) : (
          <>
            <WeightChart points={points} />
            <ul class="plain-list">
              {[...weeks].reverse().map((w) => {
                const avg = weekAverage(weights ?? [], w);
                return (
                  <li>
                    <span>Week of {formatDayShort(w)}</span>
                    <span class="amount">{avg === null ? `${count(w)} of ${PLAN_RULE.minWeighInsPerWeek} weigh-ins` : formatKg(avg)}</span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      {recent.length > 0 && (
        <section aria-labelledby="h-weighins">
          <h2 id="h-weighins">Weigh-ins</h2>
          <ul class="plain-list" data-testid="weigh-ins">
            {recent.map((e) => (
              <li>
                <span>{formatDayShort(e.date)}</span>
                <span class="amount">{formatKg(e.kg)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
