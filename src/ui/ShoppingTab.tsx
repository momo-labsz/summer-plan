import { useEffect, useState } from 'preact/hooks';
import type { WeekPlan } from '../domain/planner';
import { buildPantryList, buildShoppingList, formatAmount, lineStatus, type ShoppingLine } from '../domain/shopping';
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

/** "1,2 kg", eggs as "about 22 (1,1 kg)" */
function amountText(ingredientId: string, grams: number): string {
  const piece = INGREDIENT_MAP.get(ingredientId)?.pieceGrams;
  const text = formatAmount(grams);
  return piece ? `about ${Math.ceil(grams / piece)} (${text})` : text;
}

type Ticks = { ids: Set<string>; grams: Record<string, number> };

function Row({ line, ticks, onToggle }: { line: ShoppingLine; ticks: Ticks; onToggle: (line: ShoppingLine, on: boolean) => Promise<void> }) {
  const status = lineStatus(line, ticks.ids.has(line.ingredientId), ticks.grams[line.ingredientId]);
  // A line ticked for less than the week now needs is open again, for the extra only.
  const amount = status.moreGrams > 0 ? `${amountText(line.ingredientId, status.moreGrams)} more` : amountText(line.ingredientId, line.grams);
  return (
    <li>
      <label class={`tick-row${status.done ? ' is-ticked' : ''}`}>
        <input
          type="checkbox"
          checked={status.done}
          data-ingredient={line.ingredientId}
          aria-label={`${line.nameSv}, ${amount}`}
          onChange={(e) => void onToggle(line, (e.currentTarget as HTMLInputElement).checked)}
        />
        <span class="tick-text">
          <span class="tick-name" lang="sv">
            {line.nameSv}
          </span>
          <span class="tick-amount">{amount}</span>
        </span>
      </label>
    </li>
  );
}

export function ShoppingTab({ plan }: { plan: WeekPlan }) {
  const [ticks, setTicks] = useState<Ticks | null>(null);
  const lines = buildShoppingList(plan, RECIPES, INGREDIENT_MAP);
  const pantry = buildPantryList(plan, RECIPES);

  useEffect(() => {
    Promise.all([db.getTicks(plan.weekStart), db.getTickedGrams(plan.weekStart)]).then(([ids, grams]) => setTicks({ ids: new Set(ids), grams }));
  }, [plan.weekStart]);

  if (!ticks) return <p>Loading the list…</p>;

  // The tick is saved first, then shown, so what the screen shows is what is stored.
  const toggle = async (line: ShoppingLine, on: boolean) => {
    await db.setTick(plan.weekStart, line.ingredientId, on, on ? line.grams : undefined);
    const ids = new Set(ticks.ids);
    const grams = { ...ticks.grams };
    if (on) {
      ids.add(line.ingredientId);
      grams[line.ingredientId] = line.grams;
    } else {
      ids.delete(line.ingredientId);
      delete grams[line.ingredientId];
    }
    setTicks({ ids, grams });
  };

  const done = lines.filter((l) => lineStatus(l, ticks.ids.has(l.ingredientId), ticks.grams[l.ingredientId]).done).length;

  return (
    <>
      <p class="lead">For {formatWeekRange(plan.weekStart)}</p>
      <p class="note">Always check labels for fish and shellfish.</p>
      <p>
        {done} of {lines.length} in the basket
      </p>
      {STORE_SECTIONS.map((section) => {
        const inSection = lines.filter((l) => l.section === section);
        if (inSection.length === 0) return null;
        return (
          <section class="shop-section" aria-labelledby={`sec-${section}`}>
            <h2 id={`sec-${section}`}>{SECTION_NAMES[section]}</h2>
            <ul class="tick-list">
              {inSection.map((l) => (
                <Row key={l.ingredientId} line={l} ticks={ticks} onToggle={toggle} />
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
    </>
  );
}
