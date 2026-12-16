// Builds src/data/ingredients.json from Livsmedelsverket's food database (Livsmedelsdatabasen).
// Input: src/data/ingredient-sources.json (our id, shelf name, store section, Livsmedelsverket food number).
// Usage: node scripts/fetch-nutrition.mjs
// Values used per 100 g edible part: Energi (kcal), Protein, Fett totalt, Kolhydrater tillgängliga.
import fs from 'node:fs';

const API = 'https://dataportal.livsmedelsverket.se/livsmedel/api/v1/livsmedel';
const sources = JSON.parse(fs.readFileSync('src/data/ingredient-sources.json', 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (res.ok) return res.json();
    if (attempt === 3) throw new Error(`${url} -> HTTP ${res.status}`);
    await sleep(1000 * attempt);
  }
}

const round1 = (v) => Math.round(v * 10) / 10;
const out = [];
for (const s of sources) {
  const food = await getJson(`${API}/${s.lmv}?sprak=1`);
  const values = await getJson(`${API}/${s.lmv}/naringsvarden?sprak=1`);
  const pick = (code, unit) => {
    const v = values.find((n) => n.euroFIRkod === code && n.enhet === unit);
    if (!v) throw new Error(`food ${s.lmv} (${food.namn}) has no ${code} in ${unit}`);
    if (v.viktGram !== 100) throw new Error(`food ${s.lmv}: ${code} is not per 100 g`);
    return v.varde;
  };
  out.push({
    id: s.id,
    nameSv: s.nameSv,
    section: s.section,
    per100g: { kcal: round1(pick('ENERC', 'kcal')), protein: round1(pick('PROT', 'g')), fat: round1(pick('FAT', 'g')), carbs: round1(pick('CHO', 'g')) },
    source: `Livsmedelsverket livsmedelsdatabas nr ${s.lmv} "${food.namn.trim()}", version ${food.version.slice(0, 10)}`,
    ...(s.pieceGrams ? { pieceGrams: s.pieceGrams } : {}),
  });
  await sleep(200);
}
fs.writeFileSync('src/data/ingredients.json', JSON.stringify(out, null, 2) + '\n');
console.log(`wrote ${out.length} ingredients`);
