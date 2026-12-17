import { useState } from 'preact/hooks';
import { addDays } from '../domain/dates';
import { LAST_WEEK, PLAN, planDay, quickMeal, weekStartOf, type DayView, type MealView } from '../domain/plan';
import type { StepLevel } from '../domain/steps';
import type { MealSlot } from '../domain/types';
import { CookCard } from './CookCard';
import { INGREDIENT_MAP } from './data';
import { formatDayLong, formatGrams, formatKcal, formatWeekRange, readable } from './format';

const SLOT_NAMES: Record<MealSlot, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch box',
  snack: 'Snack',
  dinner: 'Dinner',
  evening: 'Evening meal',
};

export type Targets = { kcal: number; protein: number };

/** The plan's daily targets with the applied steps: about 175 kcal a step, protein unchanged. */
export function targetsFor(level: StepLevel, stepKcal: number): Targets {
  return { kcal: PLAN.targets.kcal + stepKcal * level, protein: PLAN.targets.proteinAim };
}

function amount(ingredientId: string, grams: number): string {
  const ing = INGREDIENT_MAP.get(ingredientId);
  if (ing?.pieceGrams) {
    const pieces = Math.round((grams / ing.pieceGrams) * 2) / 2;
    const whole = Math.floor(pieces);
    return `${whole > 0 ? whole : ''}${pieces % 1 ? '½' : ''} (${formatGrams(grams)})`;
  }
  return formatGrams(grams);
}

function GramsList({ grams }: { grams: Record<string, number> }) {
  return (
    <ul class="ingredients">
      {Object.entries(grams).map(([ingredientId, g]) => (
        <li>
          <span lang="sv">{readable(INGREDIENT_MAP.get(ingredientId)?.nameSv ?? ingredientId)}</span>
          <span class="amount">{amount(ingredientId, g)}</span>
        </li>
      ))}
    </ul>
  );
}

function QuickMealCard({ meal }: { meal: MealView }) {
  const [open, setOpen] = useState(false);
  const q = quickMeal(meal.recipeId);
  const name = q?.name ?? meal.recipeId;
  const id = `steps-${meal.slot}-${meal.recipeId}`;
  return (
    <article class="meal" data-testid={`meal-${meal.slot}`}>
      <p class="meal-slot">{SLOT_NAMES[meal.slot]}</p>
      <h3 class="meal-name" data-testid="meal-name">
        {name}
      </h3>
      <p class="meal-numbers">
        {formatKcal(meal.kcal)}, {formatGrams(meal.protein)} protein
      </p>
      <GramsList grams={meal.grams} />
      {meal.changedBy.map((c) => (
        <p class="meal-note">{readable(c)}</p>
      ))}
      {q && (
        <>
          <button type="button" class="btn btn-secondary btn-wide" aria-expanded={open} aria-controls={id} aria-label={`${open ? 'Hide the steps' : 'Show the steps'}: ${name}`} onClick={() => setOpen(!open)}>
            {open ? 'Hide the steps' : 'Show the steps'}
          </button>
          {open && (
            <ol class="steps" id={id}>
              {q.steps.map((s) => (
                <li>{readable(s)}</li>
              ))}
            </ol>
          )}
        </>
      )}
    </article>
  );
}

function BoxCard({ meal, weekLetter }: { meal: MealView; weekLetter: string }) {
  const [open, setOpen] = useState(false);
  const info = meal.potInfo!;
  const nextWeeks = !info.id.startsWith(`${weekLetter}-`);
  const id = `box-${meal.slot}-${info.id}-${info.box}`;
  return (
    <article class="meal" data-testid={`meal-${meal.slot}`}>
      <p class="meal-slot">{SLOT_NAMES[meal.slot]}</p>
      <h3 class="meal-name" data-testid="meal-name">
        {info.name}
      </h3>
      <p class="meal-box" data-testid="box-label">
        {info.cookedTonight ? 'Cooked tonight: ' : ''}
        {nextWeeks ? info.label.replace('Sunday pot', "next week's Sunday pot") : info.label}
      </p>
      <p class="meal-numbers">
        {formatKcal(meal.kcal)}, {formatGrams(meal.protein)} protein
      </p>
      {!info.cookedTonight && <p class="meal-note">From the fridge. Heat until hot all the way through.</p>}
      <button type="button" class="btn btn-secondary btn-wide" aria-expanded={open} aria-controls={id} aria-label={`${open ? 'Hide' : 'Show'} what is in the box: ${info.name}`} onClick={() => setOpen(!open)}>
        {open ? 'Hide what is in the box' : 'Show what is in the box'}
      </button>
      {open && (
        <div class="recipe" id={id}>
          <GramsList grams={meal.grams} />
        </div>
      )}
    </article>
  );
}

function DayTotal({ day, targets }: { day: DayView; targets: Targets }) {
  const kcal = Math.round(day.totals.kcal);
  const protein = Math.round(day.totals.protein);
  const fits = Math.abs(day.totals.kcal - targets.kcal) <= PLAN.targets.kcalTolerance && day.totals.protein >= PLAN.targets.proteinMin;
  return (
    <div class={`day-total ${fits ? 'is-ok' : 'is-off'}`} data-testid="day-total">
      <p class="day-total-title">Day total</p>
      <p>
        {kcal} of {targets.kcal} kcal
      </p>
      <p>
        {protein} of {targets.protein} g protein
      </p>
      <p class="day-total-status">
        <span aria-hidden="true">{fits ? '✓ ' : '! '}</span>
        {fits ? 'On target' : 'Off target'}
      </p>
    </div>
  );
}

function Day({ day, today, targets }: { day: DayView; today: string; targets: Targets }) {
  const isToday = day.date === today;
  const [open, setOpen] = useState(isToday);
  const bodyId = `day-body-${day.date}`;
  const cookingNextWeek = day.day === 'sun';
  const badges = [day.gym ? 'Gym day' : null, day.cooking.length > 0 ? 'Cook evening' : null].filter(Boolean) as string[];
  return (
    <section class={`day${isToday ? ' is-today' : ''}`} data-testid="day" aria-labelledby={`day-${day.date}`}>
      {isToday ? (
        <div class="day-head">
          <h2 id={`day-${day.date}`}>Today, {formatDayLong(day.date)}</h2>
          {badges.map((b) => (
            <p class="badge">{b}</p>
          ))}
        </div>
      ) : (
        <h2 class="day-toggle-heading">
          <button type="button" id={`day-${day.date}`} class="day-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}>
            <span class="day-toggle-name">{formatDayLong(day.date)}</span>
            <span class="day-toggle-sub">{badges.length ? badges.join(', ') : 'Rest day'}</span>
            <span class="day-toggle-icon" aria-hidden="true">
              {open ? '−' : '+'}
            </span>
          </button>
        </h2>
      )}
      <div id={bodyId} class="day-body" hidden={!(isToday || open)}>
        {day.thaw.length > 0 && (
          <p class="note" data-testid="thaw">
            Today, move to the fridge to thaw for tomorrow's cooking: {readable(day.thaw.join('; '))}.
          </p>
        )}
        {day.meals.map((m) => (m.potInfo ? <BoxCard meal={m} weekLetter={day.weekLetter} /> : <QuickMealCard meal={m} />))}
        {day.cooking.map((pot) => (
          <CookCard pot={pot} forNextWeek={cookingNextWeek} />
        ))}
        <DayTotal day={day} targets={targets} />
      </div>
    </section>
  );
}

/** One plan week, today first; days before today are folded under "Earlier this week". */
export function WeekTab({ n, today, level, stepKcal }: { n: number; today: string; level: StepLevel; stepKcal: number }) {
  const weekStart = weekStartOf(n);
  const length = n === LAST_WEEK ? 5 : 7;
  const days = Array.from({ length }, (_, i) => planDay(addDays(weekStart, i), level)!);
  const upcoming = days.filter((d) => d.date >= today);
  const past = days.filter((d) => d.date < today);
  const targets = targetsFor(level, stepKcal);
  return (
    <>
      <p class="lead">
        {readable(`Week ${Math.min(n, 26)} of 26, food week ${days[0]!.weekLetter}: ${formatWeekRange(weekStart)}`)}
        {n === LAST_WEEK ? '. The last days: the plan ends on Friday 25 June.' : ''}
      </p>
      {upcoming.map((d) => (
        <Day key={d.date} day={d} today={today} targets={targets} />
      ))}
      {past.length > 0 && (
        <section class="past" aria-labelledby="past-title">
          <p class="past-title" id="past-title">
            Earlier this week
          </p>
          {past.map((d) => (
            <Day key={d.date} day={d} today={today} targets={targets} />
          ))}
        </section>
      )}
    </>
  );
}
