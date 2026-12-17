import { useEffect, useState } from 'preact/hooks';
import { PLAN, letterOf, weekProductNotes, weekShops, weekSpices, weekStartOf, type ShopLineView, type ShopView } from '../domain/plan';
import { formatAmount, lineStatus } from '../domain/shopping';
import type { StepLevel } from '../domain/steps';
import * as db from '../storage/db';
import { INGREDIENT_MAP } from './data';
import { formatDayLong, formatDayShort, formatKg, readable } from './format';

const NAMES = new Map([...INGREDIENT_MAP.values()].map((i) => [i.id, i.nameSv]));

/** The plan's price sentence at the end of a line's first text, e.g. "9,90 kr each." */
const PRICE = / (\d+,\d{2} kr(?: each| per kg)?\.)$/;

/** The plan's own words for a line: its first text without "Name: " and without the price. */
function planWords(line: ShopLineView): { buy: string; price: string | null; details: string[] } {
  const first = line.text[0] ?? '';
  const withoutName = first.startsWith(`${line.name}: `) ? first.slice(line.name.length + 2) : first;
  const m = PRICE.exec(withoutName);
  const buy = (m ? withoutName.slice(0, m.index) : withoutName).trim();
  return { buy: buy.charAt(0).toUpperCase() + buy.slice(1), price: m ? m[1]! : null, details: line.text.slice(1) };
}

function stepWords(line: ShopLineView): string | null {
  if (line.fromStep) return `For your change: buy ${formatAmount(line.deltaGrams)}.`;
  if (line.deltaGrams === 0) return null;
  const change = line.deltaGrams < 0 ? `${formatAmount(-line.deltaGrams)} less` : `${formatAmount(line.deltaGrams)} more`;
  return line.nowGrams === 0 ? `Your change: ${change}, so you do not need this now.` : `Your change: ${change}. Need now: ${formatAmount(line.nowGrams)}.`;
}

function Line({ line, ticked, onToggle, showPrices }: { line: ShopLineView; ticked: number | undefined; onToggle: (l: ShopLineView, on: boolean) => Promise<void>; showPrices: boolean }) {
  const status = lineStatus({ ingredientId: line.ingredientId, nameSv: line.name, grams: line.nowGrams, section: 'ovrigt' }, ticked !== undefined, ticked);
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
  const done = ticks ? needed.filter((l) => lineStatus({ ingredientId: l.ingredientId, nameSv: l.name, grams: l.nowGrams, section: 'ovrigt' }, ticks[l.ingredientId] !== undefined, ticks[l.ingredientId]).done).length : 0;
  const headingId = `shop-${shop.key}`;

  const heading = (
    <h2 id={headingId}>
      {readable(`${shop.date ? `Part ${shop.key.slice(-1)}, ${formatDayShort(shop.date)}` : shop.title}: ${done} of ${needed.length} in the basket`)}
    </h2>
  );
  const body = (
    <>
      <details class="shop-about">
        <summary>About this shop</summary>
        {shop.date && <p>{readable(shop.title)}</p>}
        {shop.when && <p>When: {readable(shop.when)}</p>}
        {shop.for && <p>For {readable(shop.for)}</p>}
        {shop.weight && <p>Weight: {readable(shop.weight)}</p>}
        {shop.kg !== undefined && <p>Weight: about {formatKg(shop.kg)} of food.</p>}
        {shop.note && <p class="note">{readable(shop.note)}</p>}
      </details>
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
export function ShoppingTab({ n, level, today }: { n: number; level: StepLevel; today: string }) {
  const [showPrices, setShowPrices] = useState(false);
  const weekStart = weekStartOf(n);
  const shops = weekShops(n, n === 1 ? 0 : level, NAMES);
  // Once the week has started, what was bought before it moves to the end, closed.
  const started = today >= weekStart;
  const ordered = started ? [...shops.filter((s) => !s.beforeWeek), ...shops.filter((s) => s.beforeWeek)] : shops;
  const letter = letterOf(n);
  const prices = PLAN.shopping.prices;
  return (
    <>
      <p class="lead">
        Week {Math.min(n, 26)} ({letter})
      </p>
      <p class="note">Always check labels for fish and shellfish.</p>
      {ordered.map((s) => (
        <Shop key={`${weekStart}-${s.key}`} shop={s} weekStart={weekStart} showPrices={showPrices} past={started && s.beforeWeek} />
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
