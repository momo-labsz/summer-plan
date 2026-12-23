import { useState } from 'preact/hooks';
import { addDays } from '../domain/dates';
import { LAST_DAYS, LAST_WEEK, PLAN, planDay, quickMeal, targetsFor, VALID_FROM, weekStartOf, type DayView, type MealView, type Targets } from '../domain/plan';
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

/** A quick meal of one day. Its ids carry the date: the same breakfast can be open on two days. */
export function QuickMealCard({ meal, date }: { meal: MealView; date: string }) {
  const [open, setOpen] = useState(false);
  const q = quickMeal(meal.recipeId);
  const name = q?.name ?? meal.recipeId;
  const id = `steps-${date}-${meal.slot}`;
  return (
    <article class="meal" data-testid={`meal-${meal.slot}`}>
      <p class="meal-slot">
        {SLOT_NAMES[meal.slot]}
        {meal.optional ? ', optional' : ''}
      </p>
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

function BoxCard({ meal, weekLetter, date }: { meal: MealView; weekLetter: string; date: string }) {
  const [open, setOpen] = useState(false);
  const info = meal.potInfo!;
  const nextWeeks = !info.id.startsWith(`${weekLetter}-`);
  const id = `box-${date}-${meal.slot}`;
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
  if (day.celebration) {
    // Midsommarafton: the dinner is not planned and not counted, so there is no target to meet.
    const withoutOptional = Math.round(day.meals.filter((m) => !m.optional).reduce((sum, m) => sum + m.kcal, 0));
    const optional = day.meals.some((m) => m.optional);
    return (
      <p class="day-total" data-testid="day-total">
        Planned meals without the dinner: {formatKcal(kcal)} and {formatGrams(protein)} protein
        {optional ? ` (${formatKcal(withoutOptional)} without the evening meal)` : ''}.
      </p>
    );
  }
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

/** "Midsommarafton" is Swedish (and one long word that may break at its join); the other badges are English. */
function badgeLang(badge: string): string | undefined {
  return badge === 'Midsommarafton' ? 'sv' : undefined;
}

/**
 * The dinner of midsommarafton, in the plan's own words: its first sentence names the dinner, the rest
 * is the reminder to check every dish.
 */
function Celebration({ text }: { text: string }) {
  const [name, ...reminder] = text.split(/(?<=\.) /);
  return (
    <article class="meal" data-testid="celebration">
      <p class="meal-slot">{SLOT_NAMES.dinner}</p>
      <h3 class="meal-name">{readable(name!)}</h3>
      {reminder.length > 0 && <p class="note">{readable(reminder.join(' '))}</p>}
    </article>
  );
}

function Day({ day, today, targets }: { day: DayView; today: string; targets: Targets }) {
  const isToday = day.date === today;
  const [open, setOpen] = useState(isToday);
  const bodyId = `day-body-${day.date}`;
  const cookingNextWeek = day.day === 'sun';
  const badges = [day.gym?.routine ? `Gym: ${day.gym.routine}` : null, day.cooking.length > 0 ? 'Cook evening' : null, day.celebration ? 'Midsommarafton' : null].filter(Boolean) as string[];
  return (
    <section class={`day${isToday ? ' is-today' : ''}`} data-testid="day" aria-labelledby={`day-${day.date}`}>
      {isToday ? (
        <div class="day-head">
          <h2 id={`day-${day.date}`}>Today, {formatDayLong(day.date)}</h2>
          {badges.map((b) => (
            <p class="badge" lang={badgeLang(b)}>
              {readable(b)}
            </p>
          ))}
        </div>
      ) : (
        <h2 class="day-toggle-heading">
          <button type="button" id={`day-${day.date}`} class="day-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}>
            <span class="day-toggle-name">{formatDayLong(day.date)}</span>
            <span class="day-toggle-sub">
              {badges.length
                ? badges.map((b, i) => (
                    <>
                      {i > 0 ? ', ' : ''}
                      <span lang={badgeLang(b)}>{readable(b)}</span>
                    </>
                  ))
                : day.gym && 'Rest day'}
            </span>
            <span class="day-toggle-icon" aria-hidden="true">
              {open ? '−' : '+'}
            </span>
          </button>
        </h2>
      )}
      <div id={bodyId} class="day-body" hidden={!(isToday || open)}>
        {day.thaw.length > 0 && (
          <p class="note" data-testid="thaw">
            Today, move to the fridge, in a bowl on the lowest shelf, to thaw for tomorrow's cooking: {readable(day.thaw.join('; '))}.
          </p>
        )}
        {day.meals.map((m) => (
          <>
            {/* Midsommarafton's dinner sits where dinner is in the day: before the evening meal. */}
            {m.slot === 'evening' && day.celebration && <Celebration text={day.celebration} />}
            {m.potInfo ? <BoxCard meal={m} weekLetter={day.weekLetter} date={day.date} /> : <QuickMealCard meal={m} date={day.date} />}
          </>
        ))}
        {day.celebration && !day.meals.some((m) => m.slot === 'evening') && <Celebration text={day.celebration} />}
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
  const length = n === LAST_WEEK ? LAST_DAYS.days.length : 7;
  // The days before validFrom followed an older plan: this file is not right for them.
  const days = Array.from({ length }, (_, i) => planDay(addDays(weekStart, i), level)!).filter((d) => d.date >= VALID_FROM);
  const upcoming = days.filter((d) => d.date >= today);
  const past = days.filter((d) => d.date < today);
  const targets = targetsFor(level, stepKcal);
  return (
    <>
      <p class="lead">
        {readable(
          n === LAST_WEEK
            ? `The last days, food week ${days[0]!.weekLetter}: ${formatWeekRange(weekStart, length)}.`
            : `Week ${n} of 26, food week ${days[0]!.weekLetter}`,
        )}
      </p>
      {n === LAST_WEEK && (
        <details class="shop-about" data-testid="last-days-about">
          <summary>About the last days</summary>
          {LAST_DAYS.text.map((t) => (
            <p>{readable(t)}</p>
          ))}
          {/* The plan's text says the lists are "below"; in the app they are on their own tab. */}
          <p>The two last lists are on the Shopping list tab.</p>
        </details>
      )}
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
