import { useEffect, useState } from 'preact/hooks';
import { LAST_WEEK, PLAN, letterOf, weekProductNotes, weekShops, weekSpices, weekStartOf, type ShopLineView, type ShopView } from '../domain/plan';
import { formatAmount, lineStatus } from '../domain/shopping';
import type { StepLevel } from '../domain/steps';
import * as db from '../storage/db';
import { INGREDIENT_MAP } from './data';
import { formatDayLong, formatDayShort, formatKg, readable } from './format';
import { planWords } from './shopText';

const NAMES = new Map([...INGREDIENT_MAP.values()].map((i) => [i.id, i.nameSv]));


function stepWords(line: ShopLineView): string | null {
  if (line.fromStep) return `For your change: buy ${formatAmount(line.deltaGrams)}.`;
  if (line.deltaGrams === 0) return null;
  const change = line.deltaGrams < 0 ? `${formatAmount(-line.deltaGrams)} less` : `${formatAmount(line.deltaGrams)} more`;
  return line.nowGrams === 0 ? `Your change: ${change}, so you do not need this now.` : `Your change: ${change}. Need now: ${formatAmount(line.nowGrams)}.`;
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

/** A shop's name in its heading: "Shop 1", "Part 1, Sat 19 Dec", "The last shop 2". */
function headingName(shop: ShopView): string {
  if (shop.date) return `Part ${shop.key.slice(-1)}, ${formatDayShort(shop.date)}`;
  // The last days' lists are titled "The last shop 1: Sat 19 Jun or Sun 20 Jun": the day is in About.
  return shop.title.split(':')[0]!;
}

/**
 * One shop. A shop done before the shown week (shop 1, or the first shop's parts) is "past" once the
 * week has started: it waits closed at the end, so on Wednesday in the store shop 2 is first.
 */
function Shop({ shop, weekStart, showPrices, past }: { shop: ShopView; weekStart: string; showPrices: boolean; past: boolean }) {
  const [ticks, setTicks] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    db.getShopTicks(weekStart, shop.key).then(setTicks);
  }, [weekStart, shop.key]);

  const lines = shop.sections.flatMap((s) => s.lines);
  const toggle = async (line: ShopLineView, on: boolean) => {
    // The tick is saved first, then shown, so what the screen shows is what is stored.
    await db.setShopTick(weekStart, shop.key, line.ingredientId, on, line.nowGrams);
    setTicks((t) => {
      const next = { ...(t ?? {}) };
      if (on) next[line.ingredientId] = line.nowGrams;
      else delete next[line.ingredientId];
      return next;
    });
  };
  const needed = lines.filter((l) => l.nowGrams > 0);
  const done = ticks ? needed.filter((l) => lineStatus(l.nowGrams, ticks[l.ingredientId] !== undefined, ticks[l.ingredientId]).done).length : 0;
  const headingId = `shop-${shop.key}`;

  const heading = (
    <h2 id={headingId}>
      {readable(`${headingName(shop)}: ${done} of ${needed.length} in the basket`)}
    </h2>
  );
  // The list comes first, so its first line is on the first screen at a big font; when, for whom and
  // how heavy (planning, not needed in the aisle) follow under the list.
  const body = (
    <>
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
      <details class="shop-about">
        <summary>About this shop</summary>
        {shop.title !== headingName(shop) && <p>{readable(shop.title)}</p>}
        {shop.when && <p>When: {readable(shop.when)}</p>}
        {shop.for && <p>For {readable(shop.for)}</p>}
        {shop.weight && <p>Weight: {readable(shop.weight)}</p>}
        {shop.kg !== undefined && !shop.weight && <p>Weight: about {formatKg(shop.kg)} of food.</p>}
        {shop.note && <p class="note">{readable(shop.note)}</p>}
      </details>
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

/** The shops of a plan week (week 1: the two-part first shop, then shop 2). */
export function ShoppingTab({ n, level, today, weekSwitch = false }: { n: number; level: StepLevel; today: string; weekSwitch?: boolean }) {
  const [showPrices, setShowPrices] = useState(false);
  const weekStart = weekStartOf(n);
  const shops = weekShops(n, n === 1 ? 0 : level, NAMES);
  // What is already behind moves to the end, closed: once the week has started, what was bought
  // before it; before the start, a first-shop part whose day has passed.
  const started = today >= weekStart;
  const isPast = (s: ShopView) => (started && s.beforeWeek) || (s.date !== undefined && s.date < today);
  const ordered = [...shops.filter((s) => !isPast(s)), ...shops.filter(isPast)];
  const letter = letterOf(n);
  const prices = PLAN.shopping.prices;
  return (
    <>
      {/* With the week switch above (from Friday), the switch says which week: no week line. */}
      {!weekSwitch && <p class="lead">{n === LAST_WEEK ? `The last days (${letter})` : `Week ${n} (${letter})`}</p>}
      <p class="note">Always check labels for fish and shellfish.</p>
      {ordered.map((s) => (
        <Shop key={`${weekStart}-${s.key}`} shop={s} weekStart={weekStart} showPrices={showPrices} past={isPast(s)} />
      ))}
      <section class="shop-section" aria-labelledby="sec-spices">
        <h2 id="sec-spices">Check you have at home</h2>
        <p lang="sv">{weekSpices(letter).join(', ')}</p>
        {weekProductNotes(letter).map((t) => (
          <p class="note">{readable(t)}</p>
        ))}
      </section>
      <section class="shop-section" aria-labelledby="sec-prices">
        <h2 id="sec-prices">Prices</h2>
        <button type="button" class="btn btn-secondary btn-wide" aria-pressed={showPrices} onClick={() => setShowPrices(!showPrices)}>
          {showPrices ? 'Hide prices' : 'Show prices'}
        </button>
        {showPrices && (
          <p class="message">
            Prices from {prices.from}, {formatDayLong(prices.date)} {prices.date.slice(0, 4)}. {prices.note}
          </p>
        )}
      </section>
    </>
  );
}
