import { addDays } from '../domain/dates';
import { foodPhase, startMonday, startWeekends, thingsToGet, type FoodStart } from '../domain/foodStart';
import { gymOn, GYM_START, PLAN_END, planWeekOf, startSunday, VALID_FROM } from '../domain/plan';
import { firstShop, type ShopView } from '../domain/shopping';
import type { StepLevel } from '../domain/steps';
import { CookCard } from './CookCard';
import { DayFrame, dayLabels } from './DayFrame';
import { getText, leadText, shopAndCookText } from './foodText';
import { formatDayLong, formatKg, readable } from './format';
import { shopName } from './shopText';
import { BoxCard, QuickMealCard } from './WeekTab';

/**
 * One trip of the first shop. The way to its list comes first, on the day itself; then how heavy it
 * is, what to know before it, and what to do with the food after it.
 */
function TripCard({ trip, isToday, onOpenShopping }: { trip: ShopView; isToday: boolean; onOpenShopping: () => void }) {
  return (
    <article class="cook" data-testid={trip.key.replace('first', 'trip')}>
      <h3 class="meal-name">{readable(`First shop, ${shopName(trip.key).toLowerCase()}`)}</h3>
      {isToday && (
        <button type="button" class="btn btn-primary btn-wide" onClick={onOpenShopping}>
          Open the shopping list
        </button>
      )}
      {/* What to take along is said here too: the list is opened in the store. */}
      <p>About {formatKg(trip.kg!)} of food. Take a trolley or a big backpack.</p>
      {trip.key === 'first-2' && isToday && <p>No trip 1 yesterday? Do both today. The Shopping list has both.</p>}
      {trip.note && <p class="note">{readable(trip.note)}</p>}
      <h4>When you are home</h4>
      <p>{readable(trip.atHome!)}</p>
    </article>
  );
}

/** The Sunday before the first food Monday: after trip 2 the two Sunday pots, and what to eat from them. */
function StartSunday({ monday, today, level }: { monday: string; today: string; level: StepLevel }) {
  const s = startSunday(monday, level);
  const week = planWeekOf(monday);
  const letter = week.kind === 'week' ? week.letter : '';
  const sunday = addDays(monday, -1);
  return (
    <>
      {s.cooking.map((pot) => (
        <CookCard pot={pot} date={sunday} today={today} forNextWeek={false} />
      ))}
      <BoxCard meal={s.dinner} weekLetter={letter} date={sunday} today={today} />
      <QuickMealCard meal={s.evening} date={sunday} />
      {/* Monday's oats stand in the fridge overnight, so they are made on Sunday. */}
      <QuickMealCard meal={s.breakfast} date={monday} title={`Make ${sunday === today ? 'tonight' : 'on Sunday evening'}: breakfast for Monday`} />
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
  const trips = monday ? firstShop(monday, level).trips : [];

  const lead = (
    <p class="lead" data-testid="food-lead">
      {leadText(foodStart, today)}
    </p>
  );
  const when = monday && <p>{shopAndCookText(monday)}</p>;

  // A day with nothing to say (26 and 27 December, before the gym days count) is left out.
  const dates = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).filter(
    (d) => d >= today && d >= VALID_FROM && d <= PLAN_END && (gymOn(d) !== null || phase(d) !== 'not-yet'),
  );
  const day = (date: string) => {
    const p = phase(date);
    if (p === 'not-yet') return <DayFrame key={date} date={date} today={today} labels={dayLabels(date)} />;
    const trip = trips[p === 'trip-1' ? 0 : 1]!;
    return (
      <DayFrame key={date} date={date} today={today} labels={dayLabels(date, `Shop: ${shopName(trip.key).toLowerCase()}`, p === 'trip-2' ? ['Cook evening'] : [])}>
        <TripCard trip={trip} isToday={date === today} onOpenShopping={onOpenShopping} />
        {date === today && lead}
        {p === 'trip-2' && <StartSunday monday={monday!} today={today} level={level} />}
      </DayFrame>
    );
  };
  if (next) {
    return (
      <>
        {lead}
        {when}
        {dates.map(day)}
      </>
    );
  }

  const weekendsLeft = startWeekends(today).length > 0;
  const before = weekendsLeft && (
    <section data-testid="before-you-start" aria-labelledby="before-you-start">
      <h2 id="before-you-start">Before you start</h2>
      <ul class="basics">
        {thingsToGet(foodStart, today).map((t) => (
          <li>{readable(getText(t))}</li>
        ))}
      </ul>
    </section>
  );
  const change = weekendsLeft && (
    <button type="button" class={`btn btn-wide ${monday ? 'btn-secondary' : 'btn-primary'}`} onClick={onChooseWeekend}>
      {monday ? 'Change my start weekend' : 'Choose my start weekend'}
    </button>
  );
  const gymStart = today < GYM_START && <p>The gym days start on {formatDayLong(GYM_START)}.</p>;

  // Today always comes first. On the start weekend the other day belongs to it; before that, what
  // matters after today is when it starts and what to have ready.
  return startWeekend ? (
    <>
      {dates.map(day)}
      {before}
      {gymStart}
      {change}
    </>
  ) : (
    <>
      {dates.filter((d) => d === today).map(day)}
      {lead}
      {when}
      {change}
      {before}
      {dates.filter((d) => d !== today).map(day)}
      {gymStart}
    </>
  );
}
