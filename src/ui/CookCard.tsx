import { useState } from 'preact/hooks';
import { PLAN, potName, type Pot } from '../domain/plan';
import { INGREDIENT_MAP } from './data';
import { formatGrams, softHyphens } from './format';

/** "Monday lunch, Monday dinner and Tuesday lunch" */
function list(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** One pot to cook tonight: what it makes, its amounts and the plan's steps, word for word. */
export function CookCard({ pot, forNextWeek }: { pot: Pot; forNextWeek: boolean }) {
  const [open, setOpen] = useState(false);
  const id = `cook-${pot.id}`;
  const usesBasics = pot.steps.some((s) => s.includes('Rice, pasta and potatoes'));
  return (
    <article class="cook" data-testid={`cook-${pot.id}`}>
      <p class="meal-slot">Cook tonight: {forNextWeek ? `next week's ${potName(pot.id)}` : potName(pot.id)}</p>
      <h3 class="meal-name">{pot.name}</h3>
      <p>
        {pot.boxes} boxes: {list(pot.boxesEaten)}.
      </p>
      {pot.productNote && <p class="note">{softHyphens(pot.productNote)}</p>}
      <button type="button" class="btn btn-secondary btn-wide" aria-expanded={open} aria-controls={id} aria-label={`${open ? 'Hide' : 'Show'} the cooking steps: ${pot.name}`} onClick={() => setOpen(!open)}>
        {open ? 'Hide the cooking steps' : 'Show the cooking steps'}
      </button>
      {open && (
        <div class="recipe" id={id}>
          <h4>Amounts for the whole pot</h4>
          <ul class="ingredients">
            {Object.entries(pot.grams).map(([ingredientId, grams]) => (
              <li>
                <span lang="sv">{softHyphens(INGREDIENT_MAP.get(ingredientId)?.nameSv ?? ingredientId)}</span>
                <span class="amount">{formatGrams(grams)}</span>
              </li>
            ))}
          </ul>
          {pot.spices.length > 0 && (
            <p>
              Spices: <span lang="sv">{pot.spices.join(', ')}</span>.
            </p>
          )}
          <h4>Steps</h4>
          <ol class="steps">
            {pot.steps.map((s) => (
              <li>{softHyphens(s)}</li>
            ))}
          </ol>
          {usesBasics && (
            <>
              <h4>Rice, pasta and potatoes</h4>
              <ul class="basics">
                {PLAN.basics.map((b) => (
                  <li>{softHyphens(b)}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </article>
  );
}
