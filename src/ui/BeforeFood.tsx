import { addDays } from '../domain/dates';
import { foodPhase, startMonday, startWeekends, type FoodStart } from '../domain/foodStart';
import { gymOn, GYM_START, PLAN, PLAN_END, planWeekOf, startSunday, VALID_FROM } from '../domain/plan';
import { firstShop, type ShopView } from '../domain/shopping';
import type { StepLevel } from '../domain/steps';
import { CookCard } from './CookCard';
import { DayFrame, dayLabels } from './DayFrame';
import { leadText } from './foodText';
import { formatDayLong, formatKg, readable } from './format';
import { BoxCard, QuickMealCard } from './WeekTab';

/** One trip of the first shop: how heavy, what to know, and the way to its list. */
function TripCard({ trip, isToday, onOpenShopping }: { trip: ShopView; isToday: boolean; onOpenShopping: () => void }) {
  const n = trip.key.slice(-1);
  return (
    <article class="cook" data-testid={`trip-${n}`}>
      <h3 class="meal-name">{readable(`First shop, trip ${n}`)}</h3>
      <p>About {formatKg(trip.kg!)} of food.</p>
      <p class="note">{readable(trip.note!)}</p>
      {n === '2' && isToday && <p>No trip 1 yesterday? Do both today. The Shopping list has both.</p>}
      <button type="button" class="btn btn-primary btn-wide" onClick={onOpenShopping}>
        Open the shopping list
      </button>
    </article>
  );
}

/** The Sunday before the first food Monday: trip 2, the two Sunday pots, and what to eat from them. */
function StartSunday({ monday, level }: { monday: string; level: StepLevel }) {
  const s = startSunday(monday, level);
  const week = planWeekOf(monday);
  const letter = week.kind === 'week' ? week.letter : '';
  const sunday = addDays(monday, -1);
  return (
    <>
      {s.cooking.map((pot) => (
        <CookCard pot={pot} forNextWeek={false} />
      ))}
      <BoxCard meal={s.dinner} weekLetter={letter} date={sunday} />
      <QuickMealCard meal={s.evening} date={sunday} />
      <p class="lead">Tomorrow's breakfast starts this evening.</p>
      <QuickMealCard meal={s.breakfast} date={monday} />
    </>
  );
}

type Props = {
  weekStart: string;
  today: string;
  foodStart: FoodStart;
  level: StepLevel;
  /** The week that is shown is next week: only its days. */
  next: boolean;
  onOpenShopping: () => void;
  onChooseWeekend: () => void;
};

/**
 * A week without the plan's food: normal meals, and only the gym days. The start weekend has its real
 * jobs: two trips to the shop, the first two pots, and the first dinner.
 */
export function BeforeFood({ weekStart, today, foodStart, level, next, onOpenShopping, onChooseWeekend }: Props) {
  const monday = startMonday(foodStart);
  const phase = (date: string) => foodPhase(date, foodStart);
  const startWeekend = phase(today) === 'trip-1' || phase(today) === 'trip-2';
  const trips = monday ? firstShop(monday).trips : [];

  // A day with nothing to say (26 and 27 December, before the gym days count) is left out.
  const dates = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).filter(
    (d) => d >= today && d >= VALID_FROM && d <= PLAN_END && (gymOn(d) !== null || phase(d) !== 'not-yet'),
  );
  const days = dates.map((date) => {
    const p = phase(date);
    if (p === 'not-yet') return <DayFrame key={date} date={date} today={today} labels={dayLabels(date)} />;
    const saturday = p === 'trip-1';
    return (
      <DayFrame
        key={date}
        date={date}
        today={today}
        labels={dayLabels(date, saturday ? [] : ['Cook evening'])}
        folded={dayLabels(date, saturday ? ['Shop: trip 1'] : ['Shop: trip 2', 'Cook evening'])}
      >
        <TripCard trip={trips[saturday ? 0 : 1]!} isToday={date === today} onOpenShopping={onOpenShopping} />
        <p class="lead">Eat normal meals until {saturday ? "Sunday's dinner" : 'dinner tonight'}.</p>
        {!saturday && <StartSunday monday={monday!} level={level} />}
      </DayFrame>
    );
  });
  const weekendsLeft = startWeekends(today).length > 0;
  const before = weekendsLeft && (
    <section data-testid="before-you-start" aria-labelledby="before-you-start">
      <h2 id="before-you-start">Before you start</h2>
      <ul class="basics">
        {PLAN.foodStart.notStarted.map((t) => (
          <li>{readable(t)}</li>
        ))}
      </ul>
    </section>
  );
  const change = weekendsLeft && (
    <button type="button" class={`btn btn-wide ${monday ? 'btn-secondary' : 'btn-primary'}`} onClick={onChooseWeekend}>
      {monday ? 'Change my start weekend' : 'Choose my start weekend'}
    </button>
  );

  const lead = (
    <p class="lead" data-testid="food-lead">
      {leadText(foodStart, today)}
    </p>
  );
  const gymStart = today < GYM_START && <p>The gym days start on {formatDayLong(GYM_START)}.</p>;

  if (next) {
    return (
      <>
        {lead}
        {days}
      </>
    );
  }
  // On the start weekend what there is to do comes first; before it, what to have ready.
  return startWeekend ? (
    <>
      {days}
      {before}
      {gymStart}
      {lead}
      {change}
    </>
  ) : (
    <>
      {lead}
      {change}
      {before}
      {days}
      {gymStart}
    </>
  );
}
