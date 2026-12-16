import { useState } from 'preact/hooks';
import { dayFits, dayMacros, BATCH_SLOTS, type DayPlan, type PlannedMeal, type Targets, type WeekPlan } from '../domain/planner';
import { macrosPerPortion } from '../domain/nutrition';
import type { MealSlot } from '../domain/types';
import { INGREDIENT_MAP, RECIPES, RECIPE_MAP } from './data';
import { formatDayLong, formatGrams, formatKcal, formatPortions, formatWeekRange, stepText } from './format';

const SLOT_NAMES: Record<MealSlot, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch box',
  snack: 'Snack',
  dinner: 'Dinner',
  evening: 'Evening',
};

type Props = {
  plan: WeekPlan;
  today: string;
  targets: Targets;
  onSwap: (date: string, slot: MealSlot) => Promise<boolean>;
  /** Both return the days the recipes could not fit to the targets. */
  onReplan: () => Promise<string[]>;
  onRefit: () => Promise<string[]>;
};

/** For each batch meal: how many portions its batch makes, its cook day and the days it is eaten. */
type BatchInfo = { cookDate: string; batchPortions: number; dates: string[] };

function batchInfo(plan: WeekPlan): Map<string, BatchInfo> {
  const info = new Map<string, BatchInfo>();
  for (const slot of BATCH_SLOTS) {
    let current: { cookDate: string; dates: string[]; portions: number } | null = null;
    const close = () => {
      if (current) for (const d of current.dates) info.set(`${d}|${slot}`, { cookDate: current.cookDate, batchPortions: current.portions, dates: current.dates });
    };
    for (const day of plan.days) {
      const meal = day.meals.find((m) => m.slot === slot);
      if (!meal) continue;
      if (!meal.isLeftover || !current) {
        close();
        current = { cookDate: day.date, dates: [day.date], portions: meal.portions };
      } else {
        current.dates.push(day.date);
        current.portions += meal.portions;
      }
    }
    close();
  }
  return info;
}

function weekday(date: string): string {
  return formatDayLong(date).split(' ')[0]!;
}

function amountText(ingredientId: string, grams: number): string {
  const ing = INGREDIENT_MAP.get(ingredientId)!;
  if (ing.pieceGrams) {
    const pieces = Math.round((grams / ing.pieceGrams) * 2) / 2;
    const whole = Math.floor(pieces);
    const count = `${whole > 0 ? whole : ''}${pieces % 1 ? '½' : ''}`;
    return `${count} (${formatGrams(grams)})`;
  }
  return formatGrams(grams);
}

/** "today and Tuesday", "today, Saturday and Sunday" */
function daysText(dates: string[], today: string): string {
  const names = dates.map((d) => (d === today ? 'today' : weekday(d)));
  return names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function MealCard({ meal, date, today, batch, onSwap }: { meal: PlannedMeal; date: string; today: string; batch?: BatchInfo; onSwap: Props['onSwap'] }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const recipe = RECIPE_MAP.get(meal.recipeId)!;
  const m = macrosPerPortion(recipe, INGREDIENT_MAP);
  // Amounts to make: the whole batch on a cook day (and for leftovers, what was cooked), else this meal.
  const makePortions = batch ? batch.batchPortions : meal.portions;
  const recipeId = `recipe-${date}-${meal.slot}`;

  const swap = async () => {
    setBusy(true);
    const ok = await onSwap(date, meal.slot);
    setBusy(false);
    setMessage(ok ? '' : 'No other meal fits here.');
  };

  return (
    <article class="meal" data-testid={`meal-${meal.slot}`}>
      <p class="meal-slot">{SLOT_NAMES[meal.slot]}</p>
      <h3 class="meal-name" data-testid="meal-name">
        {recipe.nameEn}
      </h3>
      <p class="meal-numbers">
        {formatPortions(meal.portions)}: {formatKcal(m.kcal * meal.portions)}, {formatGrams(m.protein * meal.portions)} protein
      </p>
      {batch && !meal.isLeftover && batch.dates.length > 1 && (
        <p class="meal-note">
          Cook {formatPortions(batch.batchPortions)}: for {daysText(batch.dates, today)}.
        </p>
      )}
      {meal.isLeftover && batch && <p class="meal-note">Leftovers from {weekday(batch.cookDate)}. Heat until hot all the way through.</p>}
      <div class="meal-actions">
        {/* The name starts with the visible words (WCAG label in name) and adds which meal, for screen readers. */}
        <button
          type="button"
          class="btn btn-secondary"
          aria-expanded={open}
          aria-controls={recipeId}
          aria-label={`${open ? 'Hide recipe' : 'Show recipe'}: ${recipe.nameEn}`}
          onClick={() => setOpen(!open)}
        >
          {open ? 'Hide recipe' : 'Show recipe'}
        </button>
        {/* Swapping only makes sense for meals still ahead; a leftover is swapped on its cook day. */}
        {date >= today && !meal.isLeftover && (
          <button type="button" class="btn btn-secondary" aria-label={`Swap meal: ${recipe.nameEn}`} onClick={swap} disabled={busy}>
            Swap meal
          </button>
        )}
      </div>
      {message && (
        <p class="message message-warn" role="status">
          {message}
        </p>
      )}
      {open && (
        <div class="recipe" id={recipeId}>
          <h4>{meal.isLeftover ? 'What was cooked' : `Ingredients for ${formatPortions(makePortions)}`}</h4>
          <ul class="ingredients">
            {recipe.ingredients.map((item) => (
              <li>
                <span lang="sv">{INGREDIENT_MAP.get(item.ingredientId)!.nameSv}</span>
                <span class="amount">{amountText(item.ingredientId, (item.grams * makePortions) / recipe.portions)}</span>
              </li>
            ))}
          </ul>
          {recipe.pantrySv && recipe.pantrySv.length > 0 && (
            <p>
              Also: <span lang="sv">{recipe.pantrySv.join(', ')}</span>.
            </p>
          )}
          <h4>Steps</h4>
          <ol class="steps">
            {recipe.stepsEn.map((s) => (
              <li>{stepText(s, makePortions)}</li>
            ))}
          </ol>
        </div>
      )}
    </article>
  );
}

function DayTotal({ day, targets }: { day: DayPlan; targets: Targets }) {
  const m = dayMacros(day, RECIPES, INGREDIENT_MAP);
  const kcalOff = Math.round(m.kcal - targets.kcal);
  const proteinShort = Math.round(targets.protein - m.protein);
  const fits = dayFits(m, targets);
  let status: string;
  if (fits) status = 'On target';
  else if (Math.abs(kcalOff) > 150) status = kcalOff > 0 ? `${kcalOff} kcal over target` : `${-kcalOff} kcal under target`;
  else status = `${proteinShort} g protein under target`;
  return (
    <div class={`day-total ${fits ? 'is-ok' : 'is-off'}`} data-testid="day-total">
      <p class="day-total-title">Day total</p>
      <p>
        {Math.round(m.kcal)} of {targets.kcal} kcal
      </p>
      <p>
        {Math.round(m.protein)} of {targets.protein} g protein
      </p>
      <p class="day-total-status">
        <span aria-hidden="true">{fits ? '✓ ' : '! '}</span>
        {status}
      </p>
    </div>
  );
}

function Day({ day, today, cook, targets, batches, onSwap }: { day: DayPlan; today: string; cook: boolean; targets: Targets; batches: Map<string, BatchInfo>; onSwap: Props['onSwap'] }) {
  const isToday = day.date === today;
  const [open, setOpen] = useState(isToday);
  const bodyId = `day-body-${day.date}`;
  return (
    <section class={`day${isToday ? ' is-today' : ''}`} data-testid="day" aria-labelledby={`day-${day.date}`}>
      {isToday ? (
        <div class="day-head">
          <h2 id={`day-${day.date}`}>Today, {formatDayLong(day.date)}</h2>
          {cook && <p class="badge">Cook today</p>}
        </div>
      ) : (
        <h2 class="day-toggle-heading">
          <button type="button" id={`day-${day.date}`} class="day-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}>
            <span class="day-toggle-name">{formatDayLong(day.date)}</span>
            <span class="day-toggle-sub">{cook ? 'Cook day' : 'Leftovers day'}</span>
            <span class="day-toggle-icon" aria-hidden="true">
              {open ? '−' : '+'}
            </span>
          </button>
        </h2>
      )}
      <div id={bodyId} class="day-body" hidden={!(isToday || open)}>
        {day.meals.map((meal) => (
          <MealCard key={`${day.date}-${meal.slot}-${meal.recipeId}`} meal={meal} date={day.date} today={today} batch={batches.get(`${day.date}|${meal.slot}`)} onSwap={onSwap} />
        ))}
        <DayTotal day={day} targets={targets} />
      </div>
    </section>
  );
}

/** "Thursday and Friday" */
function dayList(dates: string[]): string {
  const names = dates.map(weekday);
  return names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function resultText(unfit: string[], targets: Targets, done: string): string {
  if (unfit.length === 0) return done;
  return `The recipes can't reach ${targets.kcal} kcal with ${targets.protein} g protein on ${dayList(unfit)}. Those days are as close as the recipes allow.`;
}

function Replan({ onReplan, onDone }: { onReplan: () => Promise<void>; onDone?: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" class="btn btn-secondary btn-wide" onClick={() => setAsking(true)}>
        Re-plan this week
      </button>
    );
  }
  return (
    <div class="confirm" role="group" aria-labelledby="replan-q">
      <p id="replan-q">Make a new plan for the rest of the week? Meals already cooked stay as they are.</p>
      <button
        type="button"
        class="btn btn-primary btn-wide"
        onClick={async () => {
          await onReplan();
          setAsking(false);
          onDone?.();
        }}
      >
        Make a new plan
      </button>
      <button type="button" class="btn btn-secondary btn-wide" onClick={() => setAsking(false)}>
        Keep this plan
      </button>
    </div>
  );
}

export function WeekTab({ plan, today, targets, onSwap, onReplan, onRefit }: Props) {
  const [result, setResult] = useState('');
  const batches = batchInfo(plan);
  const upcoming = plan.days.filter((d) => d.date >= today);
  const past = plan.days.filter((d) => d.date < today);
  // Only today and later count: past days were eaten as planned, and nothing can change them now.
  const offTarget = upcoming.some((d) => !dayFits(dayMacros(d, RECIPES, INGREDIENT_MAP), targets));
  const dayProps = (d: DayPlan) => ({ day: d, today, cook: plan.cookDays.includes(d.date), targets, batches, onSwap });
  const started = plan.weekStart <= today;

  const refit = async () => {
    const unfit = await onRefit();
    setResult(resultText(unfit, targets, started ? `Today and the rest of the week now fit ${targets.kcal} kcal.` : `The week now fits ${targets.kcal} kcal.`));
  };
  const replan = async () => {
    const unfit = await onReplan();
    setResult(resultText(unfit, targets, 'New plan made.'));
  };

  return (
    <>
      <p class="lead">{formatWeekRange(plan.weekStart)}</p>
      {offTarget && (
        <div class="message message-warn">
          <p>Some days from today on do not match your targets.</p>
          <button type="button" class="btn btn-primary btn-wide" onClick={refit}>
            Fit this week to the new target
          </button>
        </div>
      )}
      <p role="status" class={result ? 'message' : undefined}>
        {result}
      </p>
      {upcoming.map((d) => (
        <Day key={d.date} {...dayProps(d)} />
      ))}
      {past.length > 0 && (
        <section class="past" aria-labelledby="past-title">
          <p class="past-title" id="past-title">
            Earlier this week
          </p>
          {past.map((d) => (
            <Day key={d.date} {...dayProps(d)} />
          ))}
        </section>
      )}
      <Replan onReplan={replan} />
    </>
  );
}
