/**
 * Seafood check. The app never shows fish, crustaceans or molluscs: this is a safety rule.
 * It fails closed: when in doubt a word is blocked, and a false positive only hides something.
 *
 * Swedish makes long compound words ("laxfilé", "skaldjursfond"), so a word-boundary rule is not
 * enough. Most terms match anywhere in the text (SUBSTRING_TERMS). A few short terms would hit
 * everyday words, so they only match at the start of a word (WORD_START_TERMS) or as a whole
 * word (WHOLE_WORD_TERMS). Known innocent words that contain a blocked term ("kål" contains "ål",
 * "stång" contains "tång") are in ALLOWLIST: a hit is ignored only when it lies inside an
 * allowlisted word at that exact place, so "vitkål med rökt ål" is still blocked.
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
  'ansjovis', 'sardin', 'sardell', 'abborre', 'gädda', 'braxen', 'öring', 'röding', 'regnbåge',
  'flundra', 'spätta', 'sjötunga', 'skädda', 'skrubb', 'piggvar', 'slätvar', 'marulk', 'havskatt',
  'stenbit', 'siklöja', 'löjrom', 'gös', 'salmon', 'tuna', 'anchov', 'mackerel', 'herring', 'haddock',
  'pollock', 'trout', 'barramundi', 'dorade',
  // crustaceans
  'räk', 'kräft', 'hummer', 'humrar', 'krabb', 'languster', 'scampi', 'havskräfta', 'reker', 'rejer',
  'katkarap', 'shrimp', 'prawn', 'crab', 'lobster', 'krill',
  // molluscs
  'mussl', 'ostron', 'bläckfisk', 'calamar', 'sepia', 'snäck', 'snigl', 'escargot', 'abalone',
  'vongole', 'squid', 'octopus', 'mussel', 'oyster', 'scallop', 'sjöborre', 'sjögurka',
  // products made from fish or shellfish
  'surimi', 'kaviar', 'caviar', 'tobiko', 'masago', 'worcester', 'caesar', 'nam pla', 'nuoc mam',
  'dashi', 'bonito', 'katsuobushi', 'glukosamin', 'glucosamin', 'kitosan', 'chitosan',
  // seaweed (taste rule)
  'tång', 'sjögräs', 'alger', 'nori', 'wakame', 'kombu', 'kelp', 'dulse', 'hijiki', 'arame', 'seaweed',
];

/** Short terms that only match at the start of a word ("ålfilé" yes, "vitkål" no). */
export const WORD_START_TERMS: readonly string[] = [
  'ål', 'sej', 'sik', 'mört', 'harr', 'uer', 'haj', 'multe', 'forell', 'hoki', 'lake', 'lohi', 'kala',
  'cod', 'hake', 'clam', 'eel',
];

/** Terms that only match as a whole word. */
export const WHOLE_WORD_TERMS: readonly string[] = ['långa', 'lubb', 'rom', 'roe'];

/** Innocent words that contain a blocked term. A hit inside one of these, at that place, is ignored. */
export const ALLOWLIST: readonly string[] = [
  'kål', // vitkål, blomkål, grönkål (ål is word-start only, kept as a guard)
  'stång', // kanelstång, vaniljstång, rabarberstång (tång)
  'beräkn', 'räkn', // beräknat värde (räk)
  'flax', // flaxseed (lax)
  'kombucha', // (kombu)
  'kalamata', 'kalas', // kalamataoliver, kalaskorv (kala)
  'algeri', // Algeriet (alger)
  'rågsikt', // (sik)
  'cashew', // (hake is word-start, kept as a guard)
];

const LETTER = /\p{L}/u;

function normalise(text: string): string {
  return text.normalize('NFC').toLocaleLowerCase('sv-SE');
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
