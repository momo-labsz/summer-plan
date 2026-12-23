import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { addDays } from '../domain/dates';
import { thingsToGet } from '../domain/foodStart';
import { LAST_DAYS, LAST_WEEK, PLAN, PLAN_START, planDay, quickMeal, targetsFor, VALID_FROM, weekStartOf, type DayView, type MealView, type Targets } from '../domain/plan';
import { shopOn } from '../domain/shopping';
import type { StepLevel } from '../domain/steps';
import type { MealSlot } from '../domain/types';
import * as db from '../storage/db';
import { CookCard } from './CookCard';
import { DayFrame, dayLabels } from './DayFrame';
import { INGREDIENT_MAP } from './data';
import { getText } from './foodText';
import { formatGrams, formatKcal, formatWeekRange, readable, sentences, weekdayName } from './format';
import { shopName } from './shopText';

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

/**
 * A quick meal of one day. Its ids carry the date: the same breakfast can be open on two days.
 * `title` stands in for the meal's name in the day, when it has to say more.
 */
export function QuickMealCard({ meal, date, title }: { meal: MealView; date: string; title?: string }) {
  const [open, setOpen] = useState(false);
  const q = quickMeal(meal.recipeId);
  const name = q?.name ?? meal.recipeId;
  const id = `steps-${date}-${meal.slot}`;
  return (
    <article class="meal" data-testid={`meal-${meal.slot}`}>
      <p class="meal-slot">
        {title ?? SLOT_NAMES[meal.slot]}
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

/** A box of one day: from which pot, and how to get it on the table. */
export function BoxCard({ meal, weekLetter, date, today }: { meal: MealView; weekLetter: string; date: string; today: string }) {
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
        {info.cookedTonight ? `Cook it ${date === today ? 'tonight' : 'that evening'}. ` : ''}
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

/**
 * The dinner of midsommarafton, in the plan's own words: its first sentence names the dinner, the rest
 * is the reminder to check every dish.
 */
function Celebration({ text }: { text: string }) {
  const [name, ...reminder] = sentences(text);
  return (
    <article class="meal" data-testid="celebration">
      <p class="meal-slot">{SLOT_NAMES.dinner}</p>
      <h3 class="meal-name">{readable(name!)}</h3>
      {reminder.length > 0 && <p class="note">{readable(reminder.join(' '))}</p>}
    </article>
  );
}

/** What the day has to do with a shop, besides its label: shop 2 on Wednesday, shop 1 on Saturday or Sunday. */
function ShopDay({ day, isToday }: { day: DayView; isToday: boolean }) {
  const shop = day.day === 'wed' ? shopOn(day.date) : day.day === 'sun' ? shopOn(addDays(day.date, -1)) : null;
  if (!shop) return null;
  return (
    <p class="meal-note" data-testid="shop-day">
      {readable(
        day.day === 'wed'
          ? 'Before work, take a photo of your fridge and cupboard: in the store you see what is missing.'
          : `${shopName(shop)}, if you did not go ${isToday ? 'yesterday' : 'on Saturday'}. Shop before you cook.`,
      )}
    </p>
  );
}

type DayProps = {
  day: DayView;
  today: string;
  targets: Targets;
  /** What else stands under today's name, before the food. */
  children?: ComponentChildren;
};

function Day({ day, today, targets, children }: DayProps) {
  const isToday = day.date === today;
  const shop = shopOn(day.date);
  const labels = dayLabels(day.date, shop && shopName(shop), [...(day.cooking.length > 0 ? ['Cook evening'] : []), ...(day.celebration ? ['Midsommarafton'] : [])]);
  return (
    <DayFrame date={day.date} today={today} labels={labels}>
      {children}
      {day.thaw.length > 0 && (
        <p class="note" data-testid="thaw">
          {isToday ? 'Today' : `On ${weekdayName(day.date)}`}, move to the fridge: {readable(day.thaw.join('; '))}. In a bowl on the lowest shelf, to thaw for{' '}
          {isToday ? "tomorrow's" : `${weekdayName(addDays(day.date, 1))}'s`} cooking.
        </p>
      )}
      <ShopDay day={day} isToday={isToday} />
      {day.meals.map((m) => (
        <>
          {/* Midsommarafton's dinner sits where dinner is in the day: before the evening meal. */}
          {m.slot === 'evening' && day.celebration && <Celebration text={day.celebration} />}
          {m.potInfo ? <BoxCard meal={m} weekLetter={day.weekLetter} date={day.date} today={today} /> : <QuickMealCard meal={m} date={day.date} />}
        </>
      ))}
      {day.cooking.map((pot) => (
        <CookCard pot={pot} date={day.date} today={today} forNextWeek={day.day === 'sun'} />
      ))}
      <DayTotal day={day} targets={targets} />
    </DayFrame>
  );
}

type Props = {
  n: number;
  today: string;
  level: StepLevel;
  stepKcal: number;
  /** The first week with the plan's food. */
  first: boolean;
  /** In the first food week: the planned start did not happen. */
  onNotStarted?: () => void;
};

/** One plan week with the plan's food, today first; days before today are under "Earlier this week". */
export function WeekTab({ n, today, level, stepKcal, first, onNotStarted }: Props) {
  const weekStart = weekStartOf(n);
  // "I did not start yet" stands first in the first food week, until a line of its two trips is ticked:
  // then the shopping happened, and the button waits at the end. So it did for food from 21 December,
  // bought with an older list. The days wait for this answer (null): nothing moves under a thumb.
  const [bought, setBought] = useState<boolean | null>(onNotStarted && weekStart > PLAN_START ? null : true);
  useEffect(() => {
    if (bought === null) db.boughtFirstShops().then((mondays) => setBought(mondays.includes(weekStart)), () => setBought(false));
  }, []);
  const length = n === LAST_WEEK ? LAST_DAYS.days.length : 7;
  // The days before validFrom followed an older plan: this file is not right for them.
  const days = Array.from({ length }, (_, i) => planDay(addDays(weekStart, i), level)!).filter((d) => d.date >= VALID_FROM);
  const upcoming = days.filter((d) => d.date >= today);
  const past = days.filter((d) => d.date < today);
  const targets = targetsFor(level, stepKcal);
  const notStarted = onNotStarted && (
    <button type="button" class="btn btn-secondary btn-wide" onClick={onNotStarted}>
      I did not start yet
    </button>
  );
  return (
    <>
      <p class="lead">
        {readable(
          n === LAST_WEEK
            ? `The last days, food week ${days[0]!.weekLetter}: ${formatWeekRange(weekStart, length)}.`
            : `Week ${n} of 26, food week ${days[0]!.weekLetter}`,
        )}
      </p>
      {first && <p>This is your first week with the plan's food.</p>}
      {n === LAST_WEEK && (
        <details class="shop-about" data-testid="last-days-about">
          <summary>About the last days</summary>
          {LAST_DAYS.text.map((t) => (
            <p>{readable(t)}</p>
          ))}
        </details>
      )}
      {bought !== null &&
        upcoming.map((d) => (
          <Day key={d.date} day={d} today={today} targets={targets}>
            {d.date === today && !bought && notStarted}
            {d.date === today &&
              first &&
              thingsToGet(weekStart, today)
                .slice(0, 1) // the next one: the meals of the day must not wait screens further down
                .map((t) => (
                  <p class="note" data-testid="things-to-get">
                    {readable(getText(t))}
                  </p>
                ))}
          </Day>
        ))}
      {bought !== null && past.length > 0 && (
        <section class="past" aria-labelledby="past-title">
          <p class="past-title" id="past-title">
            Earlier this week
          </p>
          {past.map((d) => (
            <Day key={d.date} day={d} today={today} targets={targets} />
          ))}
        </section>
      )}
      {bought && notStarted}
    </>
  );
}
