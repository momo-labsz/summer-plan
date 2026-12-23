import { useEffect, useState } from 'preact/hooks';
import { addDays } from '../domain/dates';
import { LAST_WEEK, letterOf, PLAN, PLAN_START, weekStartOf } from '../domain/plan';
import { firstShop, formatAmount, lineStatus, weekShops, type ShopLineView, type ShopView } from '../domain/shopping';
import type { StepLevel } from '../domain/steps';
import * as db from '../storage/db';
import { formatDayLong, formatShopDays, readable } from './format';
import { planWords } from './shopText';

function stepWords(line: ShopLineView): string | null {
  if (line.fromStep) return `For your change: buy ${formatAmount(line.deltaGrams)}.`;
  if (line.deltaGrams === 0) return null;
  const change = line.deltaGrams < 0 ? `${formatAmount(-line.deltaGrams)} less` : `${formatAmount(line.deltaGrams)} more`;
  return `Your change: ${change}. Need now: ${formatAmount(line.nowGrams)}.`;
}

function Line({ line, ticked, onToggle, showPrices }: { line: ShopLineView; ticked: number | undefined; onToggle: (l: ShopLineView, on: boolean) => Promise<void>; showPrices: boolean }) {
  const status = lineStatus(line.nowGrams, ticked !== undefined, ticked);
  const words = planWords(line);
  const change = stepWords(line);
  const amountText = status.moreGrams > 0 ? `${formatAmount(status.moreGrams)} more` : formatAmount(line.nowGrams);
  return (
    <li class="shop-line" data-testid="shop-line">
      <label class={`tick-row${status.done ? ' is-ticked' : ''}`}>
        <input
          type="checkbox"
          checked={status.done}
          data-ingredient={line.ingredientId}
          aria-label={`${line.name}, ${amountText}`}
          onChange={(e) => void onToggle(line, (e.currentTarget as HTMLInputElement).checked)}
        />
        <span class="tick-text">
          <span class="tick-name" lang="sv">
            {readable(line.name)}
          </span>
          <span class="tick-amount">{amountText}</span>
        </span>
      </label>
      <div class="line-details">
        {!line.fromStep && <p>{readable(words.buy)}</p>}
        {change && <p class="meal-note">{change}</p>}
        {words.details.map((d) => (
          <p lang="sv">{readable(d)}</p>
        ))}
        {showPrices && words.price && <p>Price: {readable(words.price)}</p>}
      </div>
    </li>
  );
}

/** A shop with its day: "Shop 1, Sat 2 or Sun 3 Jan", "Trip 1, Sat 2 Jan", "The last shop 2, Wed 23 Jun". */
function headingName(shop: ShopView): string {
  const trip = /^first-(\d)$/.exec(shop.key);
  // The last days' lists are titled "The last shop 1: Sat 19 Jun or Sun 20 Jun".
  return `${trip ? `Trip ${trip[1]}` : shop.title.split(':')[0]!}, ${formatShopDays(shop.days)}`;
}

type ShopProps = {
  shop: ShopView;
  /** The Monday of its week: names its ticks. */
  monday: string;
  showPrices: boolean;
  /** What to know before shopping, open above the list. */
  notes: string[];
  /** Behind: it waits closed, with only its heading. */
  past?: boolean;
  /** One more line for "About this shop". */
  about?: string;
};

/** One shop: its day, what to know before you go, and the list. */
function Shop({ shop, monday, showPrices, notes, past = false, about }: ShopProps) {
  const [ticks, setTicks] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    db.getShopTicks(monday, shop.key).then(setTicks);
  }, [monday, shop.key]);

  const lines = shop.sections.flatMap((s) => s.lines);
  const toggle = async (line: ShopLineView, on: boolean) => {
    // The tick is saved first, then shown, so what the screen shows is what is stored.
    await db.setShopTick(monday, shop.key, line.ingredientId, on, line.nowGrams);
    setTicks((t) => {
      const next = { ...(t ?? {}) };
      if (on) next[line.ingredientId] = line.nowGrams;
      else delete next[line.ingredientId];
      return next;
    });
  };
  const done = ticks ? lines.filter((l) => lineStatus(l.nowGrams, ticks[l.ingredientId] !== undefined, ticks[l.ingredientId]).done).length : 0;
  const headingId = `shop-${shop.key}`;

  const heading = <h2 id={headingId}>{readable(`${headingName(shop)}: ${done} of ${lines.length} in the basket`)}</h2>;
  const body = (
    <>
      {notes.map((t) => (
        <p class="note" data-testid="shop-note">
          {readable(t)}
        </p>
      ))}
      {ticks &&
        shop.sections.map((sec) => (
          <section class="shop-section" aria-label={sec.section}>
            <h3>{sec.section}</h3>
            <ul class="tick-list">
              {sec.lines.map((l) => (
                <Line key={l.ingredientId} line={l} ticked={ticks[l.ingredientId]} onToggle={toggle} showPrices={showPrices} />
              ))}
            </ul>
          </section>
        ))}
      {shop.spices && <Spices heading="h3" title="Spices" lead="Buy only what is missing: " spices={shop.spices} productNotes={shop.productNotes ?? []} />}
      {/* Planning, not needed in the aisle: it follows under the list. */}
      {shop.when && (
        <details class="shop-about">
          <summary>About this shop</summary>
          <p>When: {readable(shop.when)}</p>
          <p>For {readable(shop.for!)}</p>
          <p>Weight: {readable(shop.weight!)}</p>
          {about && <p>{readable(about)}</p>}
        </details>
      )}
    </>
  );
  if (past) {
    return (
      <details class="shop-past" data-testid={`shop-${shop.key}`}>
        <summary>
          {heading}
          <span class="shop-past-show">Before this week. Show the list</span>
          <span class="shop-past-hide">Hide the list</span>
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
export function FirstShopTab({ monday, today }: { monday: string; today: string }) {
  const [showPrices, setShowPrices] = useState(false);
  const { intro, trips } = firstShop(monday);
  // On Sunday trip 2 is next; trip 1 stays open, because both trips fit in one day.
  const sunday = today === addDays(monday, -1);
  const ordered = sunday ? [...trips].reverse() : trips;
  // Bought on Sunday, frozen chicken does not thaw by the evening: the plan's line for that day.
  const allOnSunday = intro.filter((t) => t.startsWith('Only Sunday free?'));
  return (
    <>
      {LABELS}
      <details class="shop-about" data-testid="about-first-shop">
        <summary>About the first shop</summary>
        {intro.map((t) => (
          <p>{readable(t)}</p>
        ))}
      </details>
      {ordered.map((s) => (
        <Shop key={s.key} shop={s} monday={monday} showPrices={showPrices} notes={sunday && s.key === 'first-1' ? allOnSunday : [s.note!]} />
      ))}
      <Prices show={showPrices} onToggle={() => setShowPrices(!showPrices)} />
    </>
  );
}

/** Shop 1 on 26 and 27 December, after a shop 2 with the older list: that one had no apples for these days. */
const APPLES = 'Only this time, also buy 3 apples. The old list had them here, the new one has them in shop 2.';

type Props = { n: number; level: StepLevel; today: string; /** The first Monday with the plan's food. */ start: string; weekSwitch: boolean };

/** The shops of a plan week. What was bought before the week waits closed at the end once it has started. */
export function ShoppingTab({ n, level, today, start, weekSwitch }: Props) {
  const [showPrices, setShowPrices] = useState(false);
  const monday = weekStartOf(n);
  const shops = weekShops(n, level, start);
  const isPast = (s: ShopView) => s.beforeWeek && today >= monday;
  const ordered = [...shops.filter((s) => !isPast(s)), ...shops.filter(isPast)];
  const letter = letterOf(n);
  const week = PLAN.shopping.weeks[letter];
  const notes = (s: ShopView) => [...(s.note ? [s.note] : []), ...(start === PLAN_START && n === 2 && s.beforeWeek ? [APPLES] : [])];
  return (
    <>
      {/* With the week switch above (from Friday), the switch says which week: no week line. */}
      {!weekSwitch && <p class="lead">{n === LAST_WEEK ? `The last days (${letter})` : `Week ${n} (${letter})`}</p>}
      {LABELS}
      {ordered.map((s) => (
        <Shop
          key={s.key}
          shop={s}
          monday={monday}
          showPrices={showPrices}
          notes={notes(s)}
          past={isPast(s)}
          // After a later start several packs run out in the same week: the lists of the food weeks get heavier.
          about={start > PLAN_START && n !== LAST_WEEK ? PLAN.foodStart.heavyShop : undefined}
        />
      ))}
      <Spices heading="h2" title="Check you have at home" spices={week.spices} productNotes={week.productNotes} />
      <Prices show={showPrices} onToggle={() => setShowPrices(!showPrices)} />
    </>
  );
}
