import { describe, it, expect } from 'vitest';
import plan from '../../src/data/rotation-weeks.json';
import { planWords } from '../../src/ui/shopText';

type Line = { ingredientId: string; name: string; text: string[] };
const lines: { where: string; line: Line }[] = [
  ...(['A', 'B'] as const).flatMap((l) =>
    plan.shopping.firstShops[l].parts.flatMap((p) => p.sections.flatMap((s) => s.lines.map((line) => ({ where: `first-${l}-${p.part}`, line: line as Line })))),
  ),
  ...plan.lastDays.shops.flatMap((shop) => shop.sections.flatMap((s) => s.lines.map((line) => ({ where: `last-${shop.shop}`, line: line as Line })))),
  ...(['A', 'B'] as const).flatMap((l) =>
    plan.shopping.weeks[l].shops.flatMap((shop) => shop.sections.flatMap((s) => s.lines.map((line) => ({ where: `${l}-${shop.shop}`, line: line as Line })))),
  ),
];

describe('a shop line in the plan\'s own words, with the price kept apart', () => {
  it('covers every line of every shop', () => {
    expect(lines.length).toBe(176);
  });

  it('no price stays in the words shown when prices are hidden, and the price is the whole price sentence', () => {
    for (const { where, line } of lines) {
      const w = planWords(line);
      expect(w.buy, `${where} ${line.ingredientId}`).not.toMatch(/\d+,\d{2} kr/);
      expect(w.price, `${where} ${line.ingredientId}`).toMatch(/^\d+,\d{2} kr.*\.$/);
      // Nothing is lost: the plan's sentence comes back from the two parts.
      expect(`${line.name}: ${w.buy.charAt(0).toLowerCase()}${w.buy.slice(1)} ${w.price}`, `${where} ${line.ingredientId}`).toBe(line.text[0]);
    }
  });

  it('a line bought as two packs keeps both prices together', () => {
    const ham = lines.find(({ where, line }) => where === 'A-2' && line.ingredientId === 'skinka')!.line;
    expect(planWords(ham).price).toBe('18,90 kr + 22,90 kr.');
  });
});
