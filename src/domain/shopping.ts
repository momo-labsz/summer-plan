import type { StoreSection } from './types';

export type ShoppingLine = { ingredientId: string; nameSv: string; grams: number; section: StoreSection };

/** "600 g" under 1 kg, "1,2 kg" from 1 kg up (Swedish decimal comma). */
export function formatAmount(grams: number): string {
  // A no-break space keeps the number on the same line as its unit at a big font.
  if (grams < 1000) return `${Math.round(grams)}\u00A0g`;
  const kg = Math.round(grams / 100) / 10;
  return `${String(kg).replace('.', ',')}\u00A0kg`;
}

/**
 * Whether a shopping line is done. A tick covers the amount the line had when it was ticked; when the
 * week later needs more (a swap or a re-plan), the line opens again for the extra grams. A tick saved
 * without an amount (first version) counts as done.
 */
export function lineStatus(line: ShoppingLine, ticked: boolean, tickedGrams: number | undefined): { done: boolean; moreGrams: number } {
  if (!ticked) return { done: false, moreGrams: 0 };
  if (tickedGrams === undefined || line.grams <= tickedGrams) return { done: true, moreGrams: 0 };
  return { done: false, moreGrams: line.grams - tickedGrams };
}
