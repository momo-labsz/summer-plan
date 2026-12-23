import { useState } from 'preact/hooks';
import { addDays } from '../domain/dates';
import { thingsToGet } from '../domain/foodStart';
import { LAST_WEEK, letterOf, PLAN, PLAN_START, weekStartOf } from '../domain/plan';
import { firstShop, formatAmount, lineStatus, weekShops, type ShopLineView, type ShopView } from '../domain/shopping';
import type { StepLevel } from '../domain/steps';
import { getText } from './foodText';
import { formatDayLong, formatShopDays, readable } from './format';
import { settle } from './settle';
import { atHomeText, isForSunday, lineWords, shopName } from './shopText';
import { useShopTicks, type Ticks, type ToggleLine } from './useShopTicks';

const statusOf = (line: ShopLineView, ticks: Ticks) => lineStatus(line.nowGrams, line.ingredientId in ticks, ticks[line.ingredientId]);
const linesOf = (shop: ShopView) => shop.sections.flatMap((s) => s.lines);

/** Frozen chicken bought on the start Sunday does not thaw by the evening. */
const FRESH = 'Buying it today? Take it fresh, not frozen.';

type LineProps = {
  line: ShopLineView;
  ticks: Ticks;
  onToggle: (line: ShopLineView, on: boolean, row: Element) => void;
  showPrices: boolean;
  /** It is the start Sunday, and this trip was for yesterday. */
  lateTrip: boolean;
};

/**
 * One line: its name, in bold what to buy, and the rest under it. In the basket it folds to that struck
 * through line; only where the food goes at home stays, because at home everything is ticked.
 */
function Line({ line, ticks, onToggle, showPrices, lateTrip }: LineProps) {
  const { done, moreGrams } = statusOf(line, ticks);
  const words = lineWords(line);
  const buy = moreGrams > 0 ? `${formatAmount(moreGrams)} more` : words.bold;
  const atHome = atHomeText(line);
  const open = lateTrip && isForSunday(line) ? words.small.map((t) => (t === atHome ? FRESH : t)) : words.small;
  const under = done ? (atHome ? [atHome] : []) : open;
  return (
    <li class="shop-line" data-testid="shop-line">
      <label class={`tick-row${done ? ' is-ticked' : ''}`}>
        <input
          type="checkbox"
          checked={done}
          data-ingredient={line.ingredientId}
          aria-label={`${line.name}, ${buy}`}
          onChange={(e) => onToggle(line, e.currentTarget.checked, e.currentTarget.closest('label')!)}
        />
        <span class="tick-text">
          <span class="tick-name" lang="sv">
            {readable(line.name)}
          </span>
          <span class="tick-amount">{readable(buy)}</span>
        </span>
      </label>
      {under.length > 0 && (
        <div class="line-details">
          {under.map((t) => (
            <p lang={line.product && t.includes(line.product) ? 'sv' : undefined}>{readable(t)}</p>
          ))}
          {!done && showPrices && words.price && <p>Price: {readable(words.price)}</p>}
        </div>
      )}
    </li>
  );
}

type ShopProps = {
  shop: ShopView;
  /** Its ticks, or null while they are read. */
  ticks: Ticks | null;
  onToggle: ToggleLine;
  showPrices: boolean;
  /** What to know before shopping, open above the list. */
  notes: string[];
  /** What else to buy at this shop ("Before Sunday 3 January, get ..."). */
  things?: string[];
  /** What to do with the food at home. */
  atHome?: string;
  /** The lines of "About this shop". */
  about?: string[];
  /** Not for now: it waits closed, with its heading and these words. */
  closed?: string;
  lateTrip?: boolean;
};

/** One shop: its day, what to know before you go, the list, and what comes after the last product. */
function Shop({ shop, ticks, onToggle, showPrices, notes, things = [], atHome, about = [], closed, lateTrip = false }: ShopProps) {
  const lines = linesOf(shop);
  const done = ticks ? lines.filter((l) => statusOf(l, ticks).done).length : 0;
  const headingId = `shop-${shop.key}`;
  const heading = (
    <h2 id={headingId} tabIndex={-1}>
      {readable(`${shopName(shop.key)}, ${formatShopDays(shop.days)}: ${done} of ${lines.length} in the basket`)}
    </h2>
  );
  const body = (
    <>
      {notes.map((t) => (
        <p class="note" data-testid="shop-note">
          {readable(t)}
        </p>
      ))}
      <p class="shop-minus">Minus what you have at home.</p>
      {ticks &&
        shop.sections.map((sec) => (
          <section class="shop-section" aria-label={sec.section}>
            <h3>{sec.section}</h3>
            <ul class="tick-list">
              {sec.lines.map((l) => (
                <Line key={l.ingredientId} line={l} ticks={ticks} onToggle={(line, on, row) => void onToggle(shop.key, line, on, row)} showPrices={showPrices} lateTrip={lateTrip} />
              ))}
            </ul>
          </section>
        ))}
      {shop.spices && <Spices heading="h3" title="Spices" lead="Buy only what is missing: " spices={shop.spices} productNotes={shop.productNotes ?? []} />}
      {things.length > 0 && (
        <section class="shop-section" aria-label="Things to get">
          <h3>Things to get</h3>
          {things.map((t) => (
            <p>{readable(t)}</p>
          ))}
        </section>
      )}
      {atHome && (
        <section class="shop-section" aria-label="When you are home">
          <h3>When you are home</h3>
          <p>{readable(atHome)}</p>
        </section>
      )}
      {/* Planning, not needed in the aisle: it follows under the list. */}
      {about.length > 0 && (
        <details class="shop-about">
          <summary>About this shop</summary>
          {about.map((t) => (
            <p>{readable(t)}</p>
          ))}
        </details>
      )}
    </>
  );
  if (closed) {
    return (
      <details class="shop-closed" data-testid={`shop-${shop.key}`}>
        <summary>
          {heading}
          <span class="shop-closed-show">{closed} Show the list</span>
          <span class="shop-closed-hide">Hide the list</span>
        </summary>
        <div class="shop">{body}</div>
      </details>
    );
  }
  return (
    <section class="shop" aria-labelledby={headingId} data-testid={`shop-${shop.key}`}>
      {heading}
      {body}
    </section>
  );
}

/** The spices of a list, with the plan's product notes (which curry powder). */
function Spices({ heading: Heading, title, lead = '', spices, productNotes }: { heading: 'h2' | 'h3'; title: string; lead?: string; spices: string[]; productNotes: string[] }) {
  return (
    <section class="shop-section" aria-label={title}>
      <Heading>{title}</Heading>
      <p>
        {lead}
        <span lang="sv">{spices.join(', ')}</span>.
      </p>
      {productNotes.map((t) => (
        <p class="note">{readable(t)}</p>
      ))}
    </section>
  );
}

function Prices({ show, onToggle }: { show: boolean; onToggle: () => void }) {
  const p = PLAN.shopping.prices;
  const day = (date: string) => `${formatDayLong(date)} ${date.slice(0, 4)}`;
  return (
    <section class="shop-section" aria-labelledby="sec-prices">
      <h2 id="sec-prices">Prices</h2>
      <button type="button" class="btn btn-secondary btn-wide" aria-pressed={show} onClick={onToggle}>
        {show ? 'Hide prices' : 'Show prices'}
      </button>
      {show && (
        <p class="message">
          Prices from {p.from}, {day(p.date)}. Small packs: {day(p.smallPacksDate)}. {p.note}
        </p>
      )}
    </section>
  );
}

const LABELS = <p class="note">Always check labels for fish and shellfish.</p>;

/** Before the food has started: the first shop of the start weekend, for an empty kitchen, in two trips. */
export function FirstShopTab({ monday, level, today }: { monday: string; level: StepLevel; today: string }) {
  const [showPrices, setShowPrices] = useState(false);
  const { intro, trips } = firstShop(monday, level);
  const [ticks, toggle] = useShopTicks(monday, trips.map((t) => t.key));
  // On Sunday trip 2 is next; trip 1 stays open, because both trips fit in one day.
  const sunday = today === addDays(monday, -1);
  const startWeekend = sunday || today === addDays(monday, -2);
  const trip1Open = sunday && ticks && linesOf(trips[0]!).some((l) => !statusOf(l, ticks['first-1']!).done);
  const things = thingsToGet(monday, today).map(getText);
  const goToTrip1 = () => {
    const heading = document.getElementById('shop-first-1')!;
    settle();
    heading.scrollIntoView({ block: 'start' });
    heading.focus({ preventScroll: true });
  };
  const about = (
    <details class="shop-about" data-testid="about-first-shop">
      <summary>About the first shop</summary>
      {intro.map((t) => (
        <p>{readable(t)}</p>
      ))}
    </details>
  );
  return (
    <>
      {LABELS}
      {trip1Open && (
        <section data-testid="trip-1-open" aria-label="Trip 1">
          <p>Trip 1 not done? Do it today too.</p>
          <button type="button" class="btn btn-secondary btn-wide" onClick={goToTrip1}>
            Go to trip 1
          </button>
        </section>
      )}
      {/* Planning comes first; in the store, on the start weekend, the list does. */}
      {!startWeekend && about}
      {(sunday ? [...trips].reverse() : trips).map((s) => {
        // Trip 1 on Sunday: the plan has its own line for that day, and the chicken goes into the pots.
        const lateTrip = sunday && s.key === 'first-1';
        return (
          <Shop
            key={s.key}
            shop={s}
            ticks={ticks && ticks[s.key]!}
            onToggle={toggle}
            showPrices={showPrices}
            notes={lateTrip ? intro.filter((t) => t.startsWith('Only Sunday free?')) : s.note ? [s.note] : []}
            things={things}
            atHome={lateTrip ? undefined : s.atHome}
            closed={!sunday && s.key === 'first-2' ? 'For Sunday.' : undefined}
            lateTrip={lateTrip}
          />
        );
      })}
      {startWeekend && about}
      <Prices show={showPrices} onToggle={() => setShowPrices(!showPrices)} />
    </>
  );
}

/** Shop 1 on 26 and 27 December, after a shop 2 with the older list: that one had no apples for these days. */
const APPLES = 'Did you use the old list on 23 December? Then also buy 3 apples here. The new list has them in shop 2.';

type Props = { n: number; level: StepLevel; today: string; /** The first Monday with the plan's food. */ start: string };

/** The shops of a plan week. What was bought before the week waits closed at the end once it has started. */
export function ShoppingTab({ n, level, today, start }: Props) {
  const [showPrices, setShowPrices] = useState(false);
  const monday = weekStartOf(n);
  const shops = weekShops(n, level, start);
  const [ticks, toggle] = useShopTicks(monday, shops.map((s) => s.key));
  const isPast = (s: ShopView) => s.beforeWeek && today >= monday;
  const ordered = [...shops.filter((s) => !isPast(s)), ...shops.filter(isPast)];
  const letter = letterOf(n);
  const week = PLAN.shopping.weeks[letter];
  // In the first food week the lists have the spices themselves.
  const firstShops = monday === start && start > PLAN_START;
  const notes = (s: ShopView) => [...(s.note ? [s.note] : []), ...(start === PLAN_START && n === 2 && s.beforeWeek ? [APPLES] : [])];
  const about = (s: ShopView) =>
    s.when
      ? [
          ...(n === LAST_WEEK ? [] : [`Week ${n} of 26, food week ${letter}.`]),
          `When: ${s.when}`,
          `For ${s.for}`,
          `Weight: ${s.weight}`,
          // After a later start several packs run out in the same week: the lists of the food weeks get heavier.
          ...(start > PLAN_START && n !== LAST_WEEK ? [PLAN.foodStart.heavyShop] : []),
        ]
      : [];
  return (
    <>
      {LABELS}
      {ordered.map((s) => (
        <Shop
          key={s.key}
          shop={s}
          ticks={ticks && ticks[s.key]!}
          onToggle={toggle}
          showPrices={showPrices}
          notes={notes(s)}
          things={firstShops && !isPast(s) ? thingsToGet(start, today).map(getText) : []}
          atHome={s.atHome}
          about={about(s)}
          closed={isPast(s) ? 'Before this week.' : undefined}
        />
      ))}
      {!firstShops && <Spices heading="h2" title="Check you have at home" spices={week.spices} productNotes={week.productNotes} />}
      <Prices show={showPrices} onToggle={() => setShowPrices(!showPrices)} />
    </>
  );
}
