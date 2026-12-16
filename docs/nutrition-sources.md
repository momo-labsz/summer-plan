# Nutrition sources

All nutrition values in `src/data/ingredients.json` come from **Livsmedelsverket's food database**
(Livsmedelsdatabasen, the Swedish Food Agency). The data is published under the
[Creative Commons Attribution 4.0 licence](https://creativecommons.org/licenses/by/4.0/);
source: Livsmedelsverket (the Swedish Food Agency),
<https://www.livsmedelsverket.se/en/about-us/open-data/food-composition-data/>.

## Method

1. `src/data/ingredient-sources.json` maps each of our ingredients (id, the name on the shelf in Swedish,
   the store section) to one food number in the database. The food chosen is the raw or dry form that
   is bought and weighed in the recipes (raw chicken, uncooked rice, dry pasta, canned beans drained).
2. `node scripts/fetch-nutrition.mjs` reads, for each food, from the open API
   `https://dataportal.livsmedelsverket.se/livsmedel/api/v1/livsmedel/{nummer}/naringsvarden?sprak=1`
   these values per 100 g edible part:
   - `ENERC` in kcal (Energi (kcal))
   - `PROT` (Protein)
   - `FAT` (Fett, totalt)
   - `CHO` (Kolhydrater, tillgängliga)
3. It writes `src/data/ingredients.json`, rounded to 1 decimal. Each entry's `source` names the food
   number, the food's name in the database and the database version date.
4. A unit test checks that every entry has a source, and that its energy roughly agrees with
   protein × 4 + fat × 9 + carbs × 4 (catches a typo).

No value is typed by hand. To change an ingredient, change the mapping and run the script again.

## Name mapping notes

The shelf name is what the user looks for in the store. Where it differs from the database name:

| Our name | Database food |
|---|---|
| Röda linser (torra) | 884 Linser torkade (the database has no separate dry red lentil) |
| Grönsaksblandning, fryst | 387 Grönsaksblandning m. ärtor bönor morot blomkål, frysvara |
| Kokosmjölk lätt | 1566 Kokosmjölk fett ca 6 % |
| Salsa | 462 Tomatsalsa kall |
| Japansk soja | 909 Sojasås |
| Fullkornsbröd | 3794 Bröd fullkorn vete råg fibrer ca 6 % |
| Knäckebröd, fullkorn | 166 Hårt bröd fullkorn råg fibrer 16 % |

## Eggs by count

Eggs are sold by count, so the shopping list also shows a count. `pieceGrams: 50` for `agg` is a
display-only conversion, not a nutrition value:

- An egg of size M weighs 53 g to under 63 g with shell (EU marketing standard for eggs,
  Commission Regulation (EC) No 589/2008, Article 4), so about 58 g.
- Livsmedelsverket food 1225 "Ägg rått" gives 12 % waste (shell).
- 58 g × 0.88 ≈ 51 g edible, rounded to 50 g.

## Spices

Dried spices (salt, pepper, curry powder, paprika powder) are not in the database as single foods and
add almost no energy, so recipes list them in `pantrySv` and they are not counted.
Tacokrydda is counted (food 5973 "Kryddblandning taco") because a recipe uses a whole bag.
