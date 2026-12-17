const DAY_MS = 86_400_000;

function utc(date: string): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}

const LONG = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
const SHORT = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
const DAY_MONTH = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long' });

/** "Monday 21 December" */
export function formatDayLong(date: string): string {
  return LONG.format(utc(date)).replace(',', '');
}

/** "Mon 21 Dec" */
export function formatDayShort(date: string): string {
  return SHORT.format(utc(date)).replace(',', '');
}

/** "21 to 27 December", or "28 December to 3 January" across months. */
export function formatWeekRange(weekStart: string): string {
  const start = utc(weekStart);
  const end = new Date(start.getTime() + 6 * DAY_MS);
  const endText = DAY_MONTH.format(end);
  if (start.getUTCMonth() === end.getUTCMonth()) return `${start.getUTCDate()} to ${endText}`;
  return `${DAY_MONTH.format(start)} to ${endText}`;
}

const FRACTIONS: Record<number, string> = { 0: '', 0.25: '¼', 0.5: '½', 0.75: '¾' };

/** "½ portion", "1 portion", "1¼ portions" */
export function formatPortions(p: number): string {
  const whole = Math.floor(p);
  const frac = FRACTIONS[Math.round((p - whole) * 4) / 4] ?? '';
  const text = `${whole > 0 ? whole : ''}${frac}` || '0';
  return `${text} ${p > 1 ? 'portions' : 'portion'}`;
}

/** "2611 kcal", no thousands separator on purpose. */
export function formatKcal(kcal: number): string {
  return `${Math.round(kcal)} kcal`;
}

/** "41 g" */
export function formatGrams(g: number): string {
  return `${Math.round(g)} g`;
}

/** "79,4 kg" (Swedish decimal comma, like the scale and the shop) */
export function formatKg(kg: number): string {
  return `${kg.toFixed(1).replace('.', ',')} kg`;
}

/** "lost 0.6 kg a week", "gained 0.2 kg a week" */
export function formatLoss(lossPerWeek: number): string {
  if (lossPerWeek === 0) return 'stayed the same';
  const kg = (v: number) => v.toFixed(2).replace('.', ',');
  return lossPerWeek > 0 ? `lost ${kg(lossPerWeek)} kg a week` : `gained ${kg(-lossPerWeek)} kg a week`;
}

/** A recipe step with the batch size filled in: "Share into {n} lunch boxes" -> "Share into 3 lunch boxes". */
export function stepText(step: string, portions: number): string {
  return step.split('{n}').join(String(portions));
}

/** Long Swedish compounds in the plan, with their joins. Only these words change. */
const COMPOUNDS: [RegExp, string][] = [
  [/(livsmedels)(verket)/gi, '$1­$2'],
  [/(kyckling)(lår)(filé)/gi, '$1­$2­$3'],
  [/(kyckling)(filé)/gi, '$1­$2'],
  [/(fullkorns)(pasta|bröd)/gi, '$1­$2'],
  [/(grönsaks)(blandning)/gi, '$1­$2'],
  [/(isbergs)(sallad)/gi, '$1­$2'],
  [/(jordnöts)(smör)/gi, '$1­$2'],
  [/(tortilla)(bröd)/gi, '$1­$2'],
];

/**
 * Adds soft hyphens at the joins of long Swedish compounds, so a big font on a narrow phone breaks
 * "Kyckling-lårfilé" there (with a hyphen) instead of in the middle of a word. Nothing is shown
 * unless a break is needed; removing U+00AD gives the plan's text back exactly.
 */
export function softHyphens(text: string): string {
  return COMPOUNDS.reduce((t, [re, to]) => t.replace(re, to), text);
}
