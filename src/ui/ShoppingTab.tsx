import { useEffect, useState } from 'preact/hooks';
import type { WeekPlan } from '../domain/planner';
import { buildPantryList, buildShoppingList, formatAmount, type ShoppingLine } from '../domain/shopping';
import { STORE_SECTIONS, type StoreSection } from '../domain/types';
import * as db from '../storage/db';
import { INGREDIENT_MAP, RECIPES } from './data';
import { formatWeekRange } from './format';

const SECTION_NAMES: Record<StoreSection, string> = {
  'frukt-gront': 'Fruit and vegetables',
  'kott-chark': 'Meat and chicken',
  mejeri: 'Dairy and eggs',
  skafferi: 'Pantry',
  frys: 'Frozen',
  brod: 'Bread',
  ovrigt: 'Other',
};

function amount(line: ShoppingLine): string {
  const piece = INGREDIENT_MAP.get(line.ingredientId)?.pieceGrams;
  const text = formatAmount(line.grams);
  return piece ? `about ${Math.ceil(line.grams / piece)} (${text})` : text;
}

function Row({ line, ticked, onToggle }: { line: ShoppingLine; ticked: boolean; onToggle: (id: string, on: boolean) => void }) {
  const amountText = amount(line);
  return (
    <li>
      <label class={`tick-row${ticked ? ' is-ticked' : ''}`}>
        <input
          type="checkbox"
          checked={ticked}
          aria-label={`${line.nameSv}, ${amountText}`}
          onChange={(e) => onToggle(line.ingredientId, (e.currentTarget as HTMLInputElement).checked)}
        />
        <span class="tick-name" lang="sv">
          {line.nameSv}
        </span>
        <span class="tick-amount">{amountText}</span>
      </label>
    </li>
  );
}

export function ShoppingTab({ plan }: { plan: WeekPlan }) {
  const [ticks, setTicks] = useState<Set<string> | null>(null);
  const lines = buildShoppingList(plan, RECIPES, INGREDIENT_MAP);
  const pantry = buildPantryList(plan, RECIPES);

  useEffect(() => {
    db.getTicks(plan.weekStart).then((ids) => setTicks(new Set(ids)));
  }, [plan.weekStart]);

  if (!ticks) return <p>Loading the list…</p>;

  const toggle = (id: string, on: boolean) => {
    const next = new Set(ticks);
    if (on) next.add(id);
    else next.delete(id);
    setTicks(next);
    void db.setTick(plan.weekStart, id, on);
  };

  const open = lines.filter((l) => !ticks.has(l.ingredientId));
  const done = lines.filter((l) => ticks.has(l.ingredientId));

  return (
    <>
      <p class="lead">For {formatWeekRange(plan.weekStart)}</p>
      <p class="message">Check every label for fish, as always. The list names foods, not brands.</p>
      <p>
        {done.length} of {lines.length} in the basket
      </p>
      {open.length === 0 && <p class="message message-ok">Everything is in the basket.</p>}
      {STORE_SECTIONS.map((section) => {
        const inSection = open.filter((l) => l.section === section);
        if (inSection.length === 0) return null;
        return (
          <section class="shop-section" aria-labelledby={`sec-${section}`}>
            <h2 id={`sec-${section}`}>{SECTION_NAMES[section]}</h2>
            <ul class="tick-list">
              {inSection.map((l) => (
                <Row key={l.ingredientId} line={l} ticked={false} onToggle={toggle} />
              ))}
            </ul>
          </section>
        );
      })}
      {pantry.length > 0 && (
        <section class="shop-section" aria-labelledby="sec-pantry">
          <h2 id="sec-pantry">Check you have at home</h2>
          <p lang="sv">{pantry.join(', ')}</p>
        </section>
      )}
      {done.length > 0 && (
        <section class="shop-section" aria-labelledby="sec-done">
          <h2 id="sec-done">In the basket</h2>
          <ul class="tick-list">
            {done.map((l) => (
              <Row key={l.ingredientId} line={l} ticked={true} onToggle={toggle} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
