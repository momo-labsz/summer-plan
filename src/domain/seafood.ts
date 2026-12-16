/**
 * Seafood check. The app never shows fish, crustaceans or molluscs: this is a safety rule.
 * It fails closed: when in doubt a word is blocked, and a false positive only hides something.
 *
 * Swedish makes long compound words ("laxfilé", "skaldjursfond"), so a word-boundary rule is not
 * enough. Most terms match anywhere in the text (SUBSTRING_TERMS). A few short terms would hit
 * everyday words, so they only match at the start of a word (WORD_START_TERMS) or as a whole
 * word (WHOLE_WORD_TERMS). Known innocent words that contain a blocked term ("stång" contains
 * "tång", "karamell" contains "arame") are in ALLOWLIST: a hit is ignored only when it lies inside
 * an allowlisted word at that exact place, so "kanelstång och tång" is still blocked.
 *
 * Tested against every food in Livsmedelsverket's fish and shellfish groups
 * (tests/fixtures/lmv-seafood-foods.json).
 *
 * Seaweed is a taste rule, not a safety rule, but recipes must not contain it, so the
 * seaweed words are blocked too. Additives made from algae (carrageenan E407, agar, alginate)
 * are allowed on purpose.
 */

/** Terms that match anywhere, also inside compound words. Lower case. */
export const SUBSTRING_TERMS: readonly string[] = [
  // group words, Swedish, Danish, Norwegian, Finnish, English
  'fisk', 'skaldjur', 'kräftdjur', 'blötdjur', 'havsfrukt', 'havets frukt', 'frutti di mare', 'sjömat',
  'krebsdyr', 'bløddyr', 'blautdyr', 'skalldyr', 'skaldyr', 'äyriäi', 'nilviäi',
  'fish', 'seafood', 'shellfish', 'crustacean', 'mollus',
  // fish
  'lax', 'torsk', 'kolja', 'kummel', 'vitling', 'pangasius', 'tilapia', 'makrill', 'sill', 'strömming',
  'ansjovis', 'sardin', 'sardell', 'abborre', 'gädda', 'braxen', 'öring', 'röding', 'regnbåg', 'forell', 'sej',
  'böckling', 'matjes', 'skrei', 'sparid', 'sjurygg', 'rödtunga', 'pigghaj', 'havsål', 'rökål', 'sutare', 'halibut',
  'flundra', 'spätta', 'sjötunga', 'skädda', 'skrubb', 'piggvar', 'slätvar', 'marulk', 'havskatt',
  'stenbit', 'siklöja', 'löjrom', 'gös', 'salmon', 'tuna', 'anchov', 'mackerel', 'herring', 'haddock',
  'pollock', 'trout', 'barramundi', 'dorade', 'fisch', 'lachs', 'kabeljau', 'saumon',
  // crustaceans
  'räk', 'kräft', 'hummer', 'humrar', 'krabb', 'langust', 'scampi', 'havskräfta', 'reker', 'rejer',
  'katkarap', 'shrimp', 'prawn', 'crab', 'lobster', 'krill', 'crevett', 'garnel', 'gambas',
  // molluscs
  'mussl', 'ostron', 'bläckfisk', 'calamar', 'sepia', 'snäck', 'snigl', 'escargot', 'abalone',
  'vongole', 'squid', 'octopus', 'mussel', 'oyster', 'scallop', 'sjöborre', 'sjögurka', 'muschel',
  // products made from fish or shellfish
  'surimi', 'kaviar', 'caviar', 'tobiko', 'masago', 'worcester', 'caesar', 'nam pla', 'nuoc mam',
  'dashi', 'bonito', 'katsuobushi', 'glukosamin', 'glucosamin', 'kitosan', 'chitosan',
  // dishes that are made with fish or shellfish
  'skagen', 'gubbröra', 'jansson', 'sushi', 'paella', 'bouillabaisse', 'ceviche', 'tarama', 'tapenade',
  'romsås', // roe sauce (also rum sauce: blocked anyway, fail closed)
  'husblas', // isinglass, made from fish
  'currypasta', // Thai curry pastes are often made with shrimp paste
  // often made with fish or fish oil, and not said on the front: unsure, so blocked
  'kimchi', 'xo-sås', 'omega-3', 'omega 3',
  // seaweed (taste rule)
  'tång', 'sjögräs', 'alger', 'nori', 'wakame', 'kombu', 'kelp', 'dulse', 'hijiki', 'arame', 'seaweed',
];

/** Short terms that only match at the start of a word ("ålfilé" yes, "vitkål" no). */
export const WORD_START_TERMS: readonly string[] = [
  'ål', 'sik', 'mört', 'harr', 'uer', 'haj', 'multe', 'hoki', 'lake', 'lohi', 'kala',
  'sild', 'laks', 'reke', 'rogn', // Danish and Norwegian on Nordic labels
  'cod', 'hake', 'clam', 'eel', 'thon', 'poke', 'poké',
  'karp', 'tonno', // carp ("skarp" = sharp stays clean), Italian tuna
];

/** Terms that only match as a whole word. */
export const WHOLE_WORD_TERMS: readonly string[] = ['långa', 'lubb', 'rom', 'roe', 'tran', 'lyr'];

/** Innocent words that contain a blocked term. A hit inside one of these, at that place, is ignored. */
export const ALLOWLIST: readonly string[] = [
  'stång', // kanelstång, vaniljstång, rabarberstång (tång)
  'beräkn', 'räkn', // beräknat värde (räk)
  'flax', // flaxseed (lax)
  'kombucha', // (kombu)
  'kalamata', 'kalas', // kalamataoliver, kalaskorv (kala)
  'algeri', // Algeriet (alger)
  'karamell', // karameller, gräddkarameller (arame)
  'fusilli', // a pasta shape (sill)
  'ostronskivling', 'ostronsvamp', // oyster mushroom (ostron)
];

const LETTER = /\p{L}/u;

/** Soft hyphen and zero-width characters can sit inside a word on a label ("fi\u00ADsk"); they go. */
const INVISIBLE = /[\u00AD\u200B-\u200D\u2060\uFEFF]/g;

function normalise(text: string): string {
  return text.normalize('NFC').replace(INVISIBLE, '').toLocaleLowerCase('sv-SE');
}

function isLetter(ch: string | undefined): boolean {
  return ch !== undefined && LETTER.test(ch);
}

function allowedSpans(text: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  for (const word of ALLOWLIST) {
    let i = text.indexOf(word);
    while (i !== -1) {
      spans.push([i, i + word.length]);
      i = text.indexOf(word, i + 1);
    }
  }
  return spans;
}

/**
 * Returns the blocked terms found in the text, each once, in list order.
 * An empty array means the text is clean.
 */
export function findSeafoodTerms(text: string): string[] {
  const t = normalise(text);
  const spans = allowedSpans(t);
  const covered = (start: number, end: number) => spans.some(([a, b]) => a <= start && end <= b);
  const found: string[] = [];

  const scan = (term: string, accept: (start: number, end: number) => boolean) => {
    let i = t.indexOf(term);
    while (i !== -1) {
      const end = i + term.length;
      if (accept(i, end) && !covered(i, end)) {
        found.push(term);
        return;
      }
      i = t.indexOf(term, i + 1);
    }
  };

  for (const term of SUBSTRING_TERMS) scan(term, () => true);
  for (const term of WORD_START_TERMS) scan(term, (s) => !isLetter(t[s - 1]));
  for (const term of WHOLE_WORD_TERMS) scan(term, (s, e) => !isLetter(t[s - 1]) && !isLetter(t[e]));
  return found;
}
