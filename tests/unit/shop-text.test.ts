import { describe, it, expect } from 'vitest';
import plan from '../../src/data/rotation-weeks.json';
import { addDays } from '../../src/domain/dates';
import { PLAN_START } from '../../src/domain/plan';
import { firstShop, formatAmount, weekShops, type ShopView } from '../../src/domain/shopping';
import type { StepLevel } from '../../src/domain/steps';
import { atHomeText, isForSunday, lineWords, planWords, shopName } from '../../src/ui/shopText';

type Buy =
  | { kind: 'about'; count: number }
  | { kind: 'pieces'; count: number; each: string }
  | { kind: 'upTo'; count: number; unit: string; size: string }
  | { kind: 'packs'; packs: { grams: number }[] }
  | { kind: 'aLittleMoreThan'; grams: number }
  | { kind: 'whenNearlyEmpty'; unit: string; size: string };
type Line = { ingredientId: string; name: string; text: string[]; hint?: string; needGrams: number; buy: Buy };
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
      const at = `${where} ${line.ingredientId}`;
      expect([w.buy, w.need, ...w.details].join(' '), at).not.toMatch(/\d+,\d{2} kr/);
      expect(w.price, at).toMatch(/^\d+,\d{2} kr.*\.$/);
      expect(line.text[0]!.endsWith(` ${w.price}`), at).toBe(true);
    }
  });

  it('what to buy says the same as the plan\'s own numbers, with the words that limit it', () => {
    const words = (b: Buy): string => {
      switch (b.kind) {
        case 'about': return `about ${b.count}`;
        case 'pieces': return `${b.count}, ${b.each}`;
        case 'upTo': return `up to ${b.count} ${b.unit} (${b.size}${b.count > 1 ? ' each' : ''})`;
        case 'packs': return b.packs.map((p) => `1 × ${p.grams} g`).join(' and ');
        case 'aLittleMoreThan': return `a little more than ${b.grams < 1000 ? `${b.grams} g` : `${b.grams / 1000} kg`}`;
        case 'whenNearlyEmpty': return `1 ${b.unit} (${b.size}) when yours is nearly empty`;
      }
    };
    expect([...new Set(lines.map((l) => l.line.buy.kind))].sort()).toEqual(['aLittleMoreThan', 'about', 'packs', 'pieces', 'upTo', 'whenNearlyEmpty']);
    for (const { where, line } of lines) expect(planWords(line).buy, `${where} ${line.ingredientId}`).toBe(words(line.buy));
  });

  it('the need is one short sentence of its own, with the plan\'s amount', () => {
    for (const { where, line } of lines) {
      const at = `${where} ${line.ingredientId}`;
      const need = planWords(line).need;
      expect(need, at).toMatch(/^(?:Need|Until the next shop:) \d[^.]*\.$/);
      // 37,5 g is written 38 g, 1050 g is written 1,1 kg.
      expect(need, at).toContain(line.needGrams < 1000 ? `${Math.round(line.needGrams)} g` : `${String(Math.round(line.needGrams / 100) / 10).replace('.', ',')} kg`);
    }
    const need = (where: string, id: string) => planWords(lines.find((l) => l.where === where && l.line.ingredientId === id)!.line).need;
    expect(need('first-A-1', 'lok')).toBe('Need 450 g, for the whole week.');
    expect(need('first-B-2', 'agg')).toBe('Need 150 g (about 3 eggs).');
    expect(need('A-2', 'rapsolja')).toBe('Until the next shop: 15 g.');
  });

  it('nothing else is lost: what is not to buy, need or price stands in the details, and "minus what you have at home" is not on a line', () => {
    const sentences = (t: string) => t.split(/(?<=\.) /).filter(Boolean);
    for (const { where, line } of lines) {
      const w = planWords(line);
      const said = [`${line.name}: buy ${w.buy}`, w.need!, ...w.details, w.price!].flatMap(sentences).sort();
      const plans = line.text.flatMap(sentences).map((t) => t.replace(/^Need: /, 'Need ').replace(/ \(see [^)]*\)/, '').replace(/, minus what you have at home\.$/, '').replace(/ when yours is nearly empty\.$/, ' when yours is nearly empty')).sort();
      expect(said, `${where} ${line.ingredientId}`).toEqual(plans);
      expect(said.join(' '), where).not.toContain('minus what you have');
    }
  });

  it('leaves out the pointers to other pages of the plan ("see Notes on the products"): the app has no such page', () => {
    const pointing = lines.filter(({ line }) => line.text.some((t) => t.includes('(see ')));
    expect(new Set(pointing.map(({ line }) => line.ingredientId)).size).toBeGreaterThan(1);
    for (const { where, line } of pointing) expect(planWords(line).details.join(' '), where).not.toMatch(/\(see |notes/i);
    const zucchini = pointing.find(({ line }) => line.ingredientId === 'zucchini')!.line;
    expect(planWords(zucchini).details).toContain('About 360 g each, sold by the piece. Put the whole zucchini in the bolognese.');
  });

  it('a line bought as two packs keeps both prices together', () => {
    const ham = lines.find(({ where, line }) => where === 'A-2' && line.ingredientId === 'skinka')!.line;
    expect(planWords(ham).price).toBe('18,90 kr + 22,90 kr.');
  });
});

describe('what stands in bold, on every list and with every eat less and eat more step', () => {
  const all: { at: string; shop: ShopView }[] = [];
  for (const level of [-2, -1, 0, 1, 2] as StepLevel[]) {
    for (const n of [1, 2, 3, 27]) for (const start of [PLAN_START, addDays(PLAN_START, (n - 1) * 7)]) if (start <= '2027-06-14') for (const shop of weekShops(n, level, start)) all.push({ at: `level ${level}, week ${n}, ${shop.key}`, shop });
  }

  it('is what to buy where no step changes the line, and the new need where one does', () => {
    const seen = { plan: 0, changed: 0, added: 0 };
    for (const { at, shop } of all) {
      for (const l of shop.sections.flatMap((s) => s.lines)) {
        const { bold } = lineWords(l);
        if (l.fromStep) seen.added++;
        else if (l.deltaGrams !== 0) seen.changed++;
        else seen.plan++;
        if (l.fromStep || l.deltaGrams !== 0) expect(bold, `${at} ${l.ingredientId}`).toBe(formatAmount(l.nowGrams));
        else expect(bold, `${at} ${l.ingredientId}`).toBe(planWords(l).buy);
      }
    }
    expect(Math.min(seen.plan, seen.changed, seen.added)).toBeGreaterThan(0);
  });

  it('a line that a step changes shows the size of one pack, and nowhere the old need or the old pack count', () => {
    const packs = new Set<string>();
    for (const { at, shop } of all) {
      for (const l of shop.sections.flatMap((s) => s.lines)) {
        const { bold, small } = lineWords(l);
        const where = `${at} ${l.ingredientId}`;
        if (l.fromStep) expect(small, where).toEqual(['Need with your change.']);
        else if (l.deltaGrams !== 0) {
          const plans = planWords(l);
          expect(small[0], where).toBe(`Need with your change. 1 ${l.buy!.unit} is ${l.buy!.size}.`);
          expect(small.slice(1), where).toEqual(plans.details);
          const said = [bold, ...small].join(' ');
          expect(said, where).not.toContain(plans.buy);
          expect(said, where).not.toContain(formatAmount(l.needGrams).replace('\u00A0', ' '));
          expect(said, where).not.toMatch(/up to|Need \d|Need: |Until the next shop/);
          packs.add(`${l.ingredientId}: ${small[0]}`);
        } else expect(small, where).toEqual([planWords(l).need, ...planWords(l).details]);
      }
    }
    expect([...packs].sort()).toEqual([
      'havregryn: Need with your change. 1 bag is 1,5 kg.',
      'havregryn: Need with your change. 1 bag is 750 g.',
      'knackebrod: Need with your change. 1 pack is 260 g.',
      'knackebrod: Need with your change. 1 pack is 520 g.',
      'mellanmjolk: Need with your change. 1 carton is 1 litre.',
      'rapsolja: Need with your change. 1 bottle is 1 litre.',
      'valnotter: Need with your change. 1 bag is 110 g.',
      'valnotter: Need with your change. 1 bag is 400 g.',
    ]);
  });

  it('with eat more, step 2, every normal and last list needs 2 cartons of milk, and none says 1', () => {
    for (const n of [3, 4, 27]) {
      for (const shop of weekShops(n, 2, PLAN_START)) {
        const milk = shop.sections.flatMap((s) => s.lines).find((l) => l.ingredientId === 'mellanmjolk')!;
        // 1 litre of milk weighs about 1,03 kg.
        expect(milk.nowGrams, shop.key).toBeGreaterThan(1030);
        expect(lineWords(milk).bold, shop.key).toMatch(/^1,\d\u00A0kg$/);
      }
    }
  });
});

describe('the sentence that says where the food goes at home', () => {
  it('stands on exactly the chicken lines of the first lists', () => {
    const with_ = lines.filter(({ line }) => atHomeText(line) !== null).map(({ where, line }) => `${where} ${line.ingredientId}`);
    expect(with_).toEqual(['first-A-1 kycklingfile', 'first-A-1 kycklinglar', 'first-A-2 kycklingfile', 'first-B-1 kycklinglar', 'first-B-2 kycklingfile']);
    for (const { line } of lines) if (atHomeText(line) !== null) expect(line.text).toContain(atHomeText(line));
  });

  it('marks what is cooked that same Sunday: exactly the chicken the plan says to buy fresh when both trips are on Sunday', () => {
    for (const [monday, letter, ids] of [['2026-12-28', 'B', ['kycklinglar']], ['2027-01-04', 'A', ['kycklingfile', 'kycklinglar']]] as const) {
      const marked = firstShop(monday, 0).trips.map((t) => t.sections.flatMap((s) => s.lines).filter(isForSunday));
      expect(marked.map((m) => m.map((l) => l.ingredientId)), letter).toEqual([ids, []]);
      const line = plan.shopping.firstShops[letter].intro.find((t) => t.startsWith('Only Sunday free?'))!;
      for (const l of marked[0]!) expect(line, letter).toContain(`${l.needGrams} g ${l.name.toLowerCase()}`);
    }
  });
});

describe('the name of a shop, the same on every screen', () => {
  it.each([
    ['first-1', 'Trip 1'],
    ['first-2', 'Trip 2'],
    ['A-1', 'Shop 1'],
    ['B-2', 'Shop 2'],
    ['last-1', 'Last shop 1'],
    ['last-2', 'Last shop 2'],
  ])('%s is "%s"', (key, name) => {
    expect(shopName(key)).toBe(name);
  });
});
