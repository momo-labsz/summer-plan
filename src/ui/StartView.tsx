import { potById, potLabel, startDay } from '../domain/plan';
import { CookCard } from './CookCard';
import { formatDayLong, formatKg, softHyphens } from './format';

/** Before Monday 21 December: the two-part first shop, and Sunday 20 December's two pots. */
export function StartView({ onOpenShopping }: { onOpenShopping: () => void }) {
  const s = startDay();
  const [part1, part2] = s.firstShop;
  const dinner = potById(s.dinnerTonight.id);
  return (
    <>
      <p class="lead">Your plan starts on Monday 21 December. Before that, two shops and one cooking evening.</p>

      <section class="day" aria-labelledby="start-sat">
        <h2 id="start-sat">{formatDayLong(part1!.date!)}: shop, part 1</h2>
        <p>
          About {formatKg(part1!.kg!)} of food. {softHyphens(part1!.note!)}
        </p>
        <button type="button" class="btn btn-primary btn-wide" onClick={onOpenShopping}>
          Open the shopping list
        </button>
      </section>

      <section class="day" aria-labelledby="start-sun">
        <h2 id="start-sun">{formatDayLong(part2!.date!)}: shop, part 2, then cook</h2>
        <p>
          About {formatKg(part2!.kg!)} of food. {softHyphens(part2!.note!)}
        </p>
        {s.intro.map((t) => (
          <p>{softHyphens(t)}</p>
        ))}
        <article class="meal" data-testid="start-dinner">
          <p class="meal-slot">Your dinner tonight</p>
          <h3 class="meal-name">{dinner.name}</h3>
          <p>{potLabel(s.dinnerTonight.id, s.dinnerTonight.box)}, cooked tonight.</p>
        </article>
        {s.cooking.map((pot) => (
          <CookCard pot={pot} forNextWeek={false} />
        ))}
      </section>
    </>
  );
}
