import type { ShopLineJson } from '../domain/plan';
import { formatAmount, type ShopLineView } from '../domain/shopping';

/**
 * The plan's price sentence at the end of a line's first text: "9,90 kr each.", "21,90 kr per kg.",
 * or two packs, "18,90 kr + 22,90 kr.".
 */
const PRICE = / (\d+,\d{2} kr(?: each| per kg)?(?: \+ \d+,\d{2} kr(?: each| per kg)?)*\.)$/;

/** "About 175 g each. Need: 450 g." in its sentences, each with its full stop. */
const sentences = (text: string): string[] => text.match(/\S.*?\.(?= |$)/g) ?? [];

const isNeed = (sentence: string) => /^(?:Need:? |Until the next shop: )/.test(sentence);

type PlanWords = {
  /** What to buy, with the words that limit it: "up to 1 bag (1 kg)", "about 3". */
  buy: string;
  /** "Need 450 g, for the whole week." */
  need: string | null;
  price: string | null;
  details: string[];
};

/**
 * The plan's own words for a line, taken apart. "Minus what you have at home" is not in them: it holds
 * for every line, so the list says it once.
 */
export function planWords(line: Pick<ShopLineJson, 'name' | 'text'>): PlanWords {
  const first = (line.text[0] ?? '').slice(`${line.name}: buy `.length);
  const price = PRICE.exec(first);
  const [buy = '', ...rest] = sentences(price ? first.slice(0, price.index) : first);
  // The app has no page "Notes on the products": those notes stand under the spices.
  const texts = [rest.join(' '), ...line.text.slice(1)].map((t) => sentences(t.replace(' (see Notes on the products)', '')));
  return {
    buy: buy.replace(/\.$/, '').replace(', minus what you have at home', ''),
    need: texts.flat().find(isNeed)?.replace(/^Need: /, 'Need ') ?? null,
    price: price ? price[1]! : null,
    details: texts.map((t) => t.filter((s) => !isNeed(s)).join(' ')).filter(Boolean),
  };
}

/**
 * What a line shows: in bold what to buy, small under it the rest. The plan's pack count and need are
 * right only for its own amount, so a line that an eat less or eat more step changes or adds shows its
 * new need, and the size of one pack to count with.
 */
export function lineWords(line: ShopLineView): { bold: string; small: string[]; price: string | null } {
  const { buy, need, details, price } = planWords(line);
  if (!line.fromStep && line.deltaGrams === 0) return { bold: buy, small: need ? [need, ...details] : details, price };
  const pack = line.buy?.size ? ` 1 ${line.buy.unit} is ${line.buy.size}.` : '';
  return { bold: formatAmount(line.nowGrams), small: [`Need with your change.${pack}`, ...details], price };
}

/** Where the food goes at home ("Straight into the freezer: ..."): needed when everything is ticked. */
export function atHomeText(line: Pick<ShopLineJson, 'hint'>): string | null {
  return line.hint && /straight into the (?:fridge|freezer)/i.test(line.hint) ? line.hint : null;
}

/** Food of the first shop that is cooked that same Sunday: it thaws in the fridge from Saturday on. */
export function isForSunday(line: Pick<ShopLineJson, 'hint'>): boolean {
  return /into the fridge.*for Sunday/i.test(atHomeText(line) ?? '');
}

/** The name of a shop, by its key: "Trip 1", "Shop 2", "Last shop 1". */
export function shopName(key: string): string {
  const [list, n] = key.split('-') as [string, string];
  return `${{ first: 'Trip', last: 'Last shop' }[list] ?? 'Shop'} ${n}`;
}
