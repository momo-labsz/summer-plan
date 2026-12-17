/**
 * The plan's price sentence at the end of a line's first text: "9,90 kr each.", "21,90 kr per kg.",
 * or two packs, "18,90 kr + 22,90 kr.".
 */
const PRICE = / (\d+,\d{2} kr(?: each| per kg)?(?: \+ \d+,\d{2} kr(?: each| per kg)?)*\.)$/;

/** The plan's own words for a line: its first text without "Name: " and without the price. */
export function planWords(line: { name: string; text: string[] }): { buy: string; price: string | null; details: string[] } {
  const first = line.text[0] ?? '';
  const withoutName = first.startsWith(`${line.name}: `) ? first.slice(line.name.length + 2) : first;
  const m = PRICE.exec(withoutName);
  const buy = (m ? withoutName.slice(0, m.index) : withoutName).trim();
  return { buy: buy.charAt(0).toUpperCase() + buy.slice(1), price: m ? m[1]! : null, details: line.text.slice(1) };
}
