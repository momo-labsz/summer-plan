import { useEffect, useState } from 'preact/hooks';
import { addDays, daysBetween } from '../domain/dates';
import { adviceAt, checkDates, parseKg, weekAverage, MIN_ENTRIES_PER_WEEK, type WeightEntry } from '../domain/progress';
import { targetsReachable } from '../domain/planner';
import { weekdayIndex } from '../domain/dates';
import { INGREDIENT_MAP, RECIPES } from './data';
import * as db from '../storage/db';
import { formatDayLong, formatDayShort, formatKg, formatLoss } from './format';
import { WeightChart, type WeekPoint } from './WeightChart';

type Props = { settings: db.Settings; today: string; onSaveSettings: (s: db.Settings) => Promise<void> };

function weeksSoFar(startDate: string, today: string): string[] {
  const weeks: string[] = [];
  for (let w = startDate; w <= today; w = addDays(w, 7)) weeks.push(w);
  return weeks;
}

/** The Apply button, or a plain note when the recipes cannot plan the new target. */
function ApplyButton({ settings, today, delta, onApply }: { settings: db.Settings; today: string; delta: number; onApply: (d: number) => void }) {
  const kcal = settings.kcal + delta;
  const monday = addDays(today, -weekdayIndex(today));
  if (!targetsReachable({ kcal, protein: settings.protein }, monday, RECIPES, INGREDIENT_MAP)) {
    return (
      <p class="message message-warn">
        The recipes in this app can't plan {kcal} kcal with {settings.protein} g protein a day yet, so this advice can't be applied here.
      </p>
    );
  }
  return (
    <button type="button" class="btn btn-primary btn-wide" onClick={() => onApply(delta)}>
      Apply: {kcal} kcal a day
    </button>
  );
}

function Advice({ settings, today, weights, onSaveSettings }: Props & { weights: WeightEntry[] }) {
  const [applied, setApplied] = useState<string[] | null>(null);
  const [message, setMessage] = useState('');
  useEffect(() => {
    db.getAppliedChecks().then(setApplied);
  }, []);

  const checks = checkDates(settings.startDate, today);
  const latest = checks[checks.length - 1];
  const next = latest ? addDays(latest, 14) : addDays(settings.startDate, 14);

  if (!latest) {
    return (
      <p>
        Your first check is on {formatDayLong(next)}. Weigh yourself at least {MIN_ENTRIES_PER_WEEK} mornings a week until then.
      </p>
    );
  }
  const advice = adviceAt(latest, weights, settings.startDate);
  const isApplied = applied?.includes(latest) ?? false;

  const apply = async (delta: number) => {
    const kcal = settings.kcal + delta;
    await db.markCheckApplied(latest);
    await onSaveSettings({ ...settings, kcal });
    setApplied([...(applied ?? []), latest]);
    setMessage(`New target saved: ${kcal} kcal a day. This week stays as it is: on This week, tap "Fit this week to the new target".`);
  };

  return (
    <>
      <p>Check on {formatDayLong(latest)}:</p>
      {advice.kind === 'not-enough-data' && (
        <p>Not enough weigh-ins for this check. Weigh yourself at least {MIN_ENTRIES_PER_WEEK} mornings a week.</p>
      )}
      {advice.kind === 'keep' && <p class="advice">You {formatLoss(advice.lossPerWeek)}. Keep everything the same.</p>}
      {advice.kind === 'eat-less' && (
        <>
          <p class="advice">You {formatLoss(advice.lossPerWeek)}, two checks in a row. Eat about 175 kcal less a day.</p>
          {!isApplied && applied && <ApplyButton settings={settings} today={today} delta={advice.deltaKcal} onApply={apply} />}
        </>
      )}
      {advice.kind === 'eat-more' && (
        <>
          <p class="advice">You {formatLoss(advice.lossPerWeek)}. That is faster than planned. Eat about 175 kcal more a day.</p>
          {!isApplied && applied && <ApplyButton settings={settings} today={today} delta={advice.deltaKcal} onApply={apply} />}
        </>
      )}
      {isApplied && !message && <p>You applied this advice.</p>}
      <p role="status">{message}</p>
      <p>Next check: {formatDayLong(next)}.</p>
    </>
  );
}

export function ProgressTab(props: Props) {
  const { settings, today } = props;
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
      setError('Type your weight as a number between 30 and 300, for example 99,4.');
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

  const weeks = weeksSoFar(settings.startDate, today);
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
          Weigh yourself in the morning, before you eat.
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

      <section aria-labelledby="h-average">
        <h2 id="h-average">Weekly average</h2>
        <WeightChart points={points} />
        <ul class="plain-list">
          {[...weeks].reverse().map((w) => {
            const avg = weekAverage(weights ?? [], w);
            return (
              <li>
                <span>Week of {formatDayShort(w)}</span>
                <span class="amount">{avg === null ? `${count(w)} of ${MIN_ENTRIES_PER_WEEK} weigh-ins` : formatKg(avg)}</span>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="h-advice">
        <h2 id="h-advice">Advice</h2>
        {weights && <Advice {...props} weights={weights} />}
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
