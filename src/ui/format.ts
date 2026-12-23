const DAY_MS = 86_400_000;

/**
 * A no-break space. At a big font a line may end anywhere; a number should still stay on the same
 * line as its unit or month ("100 g", "1,5 %", "20 January"), so it never reads as "100" then "g".
 */
const NB = '\u00A0';

function utc(date: string): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}

const LONG = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
const SHORT = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
const DAY_MONTH = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long' });

/** "Monday 21 December" (the day number stays with its month) */
export function formatDayLong(date: string): string {
  return LONG.format(utc(date)).replace(',', '').replace(/(\d) /, `$1${NB}`);
}

/** "Monday" */
export function weekdayName(date: string): string {
  return formatDayLong(date).split(' ')[0]!;
}

/** "Mon 21 Dec" (the day number stays with its month) */
export function formatDayShort(date: string): string {
  return SHORT.format(utc(date)).replace(',', '').replace(/(\d) /, `$1${NB}`);
}

/** "21 to 27 December", or "28 December to 3 January" across months; `days` for a shorter week. */
export function formatWeekRange(weekStart: string, days = 7): string {
  const start = utc(weekStart);
  const end = new Date(start.getTime() + (days - 1) * DAY_MS);
  const text = (d: Date) => DAY_MONTH.format(d).replace(' ', NB);
  if (start.getUTCMonth() === end.getUTCMonth()) return `${start.getUTCDate()} to ${text(end)}`;
  return `${text(start)} to ${text(end)}`;
}

const sameMonth = (a: string, b: string) => a.slice(0, 7) === b.slice(0, 7);
const dayMonth = (date: string) => DAY_MONTH.format(utc(date)).replace(' ', NB);
const nextDay = (date: string) => new Date(utc(date).getTime() + DAY_MS).toISOString().slice(0, 10);

/** A weekend by its Saturday: "26 and 27 December". */
export function formatWeekend(saturday: string): string {
  const sunday = nextDay(saturday);
  return `${sameMonth(saturday, sunday) ? `${utc(saturday).getUTCDate()}${NB}` : `${dayMonth(saturday)} `}and ${dayMonth(sunday)}`;
}

/** The day of a shop: "Wed 30 Dec", or the two days to choose from: "Sat 2 or Sun 3 Jan". */
export function formatShopDays(days: string[]): string {
  const last = days[days.length - 1]!;
  return days.map((d) => (d !== last && sameMonth(d, last) ? formatDayShort(d).replace(/\u00A0.*$/, '') : formatDayShort(d))).join(' or ');
}

/** A number with a decimal comma, as the plan writes them: 1.2 -> "1,2". */
export function formatNumber(n: number): string {
  return String(n).replace('.', ',');
}

/** "2611 kcal", no thousands separator on purpose. */
export function formatKcal(kcal: number): string {
  return `${Math.round(kcal)}${NB}kcal`;
}

/** "41 g" */
export function formatGrams(g: number): string {
  return `${Math.round(g)}${NB}g`;
}

/** "79,4 kg" (Swedish decimal comma, like the scale and the shop); 8,45 rounds up to 8,5. */
export function formatKg(kg: number): string {
  return `${(Math.round(kg * 10 + 1e-9) / 10).toFixed(1).replace('.', ',')}${NB}kg`;
}

/** "lost 0,60 kg a week", "gained 0,20 kg a week" */
export function formatLoss(lossPerWeek: number): string {
  if (lossPerWeek === 0) return 'stayed the same';
  const kg = (v: number) => v.toFixed(2).replace('.', ',');
  return lossPerWeek > 0 ? `lost ${kg(lossPerWeek)}${NB}kg a week` : `gained ${kg(-lossPerWeek)}${NB}kg a week`;
}

/** Long Swedish compounds in the plan, with their joins. Only these words change. */
const COMPOUNDS: [RegExp, string][] = [
  [/(livsmedels)(verket)/gi, '$1­$2'],
  [/(kyckling)(lår)(filé)/gi, '$1­$2­$3'],
  [/(kyckling)(filé)/gi, '$1­$2'],
  [/(fullkorns?)(pasta|bröd)/gi, '$1­$2'],
  [/(råg)(knäcke)/gi, '$1­$2'],
  [/(knäcke)(bröd)/gi, '$1­$2'],
  [/(akacia)(honung)/gi, '$1­$2'],
  [/(champin)(joner)/gi, '$1­$2'],
  [/(paprika)(pulver)/gi, '$1­$2'],
  [/(grönsaks)(blandning)/gi, '$1­$2'],
  [/(isbergs)(sallad)/gi, '$1­$2'],
  [/(jordnöts)(smör)/gi, '$1­$2'],
  [/(tortilla)(bröd)/gi, '$1­$2'],
  [/(midsommar)(afton)/gi, '$1­$2'],
];

/** "About 175 g each. Need: 450 g." in its sentences, each with its full stop. */
export function sentences(text: string): string[] {
  return text.match(/\S.*?\.(?= |$)/g) ?? [];
}

/**
 * Adds soft hyphens at the joins of long Swedish compounds, so a big font on a narrow phone breaks
 * "Kyckling-lårfilé" there (with a hyphen) instead of in the middle of a word. Nothing is shown
 * unless a break is needed; removing U+00AD gives the plan's text back exactly.
 */
export function softHyphens(text: string): string {
  return COMPOUNDS.reduce((t, [re, to]) => t.replace(re, to), text);
}

/**
 * The plan's text, made to hold together at a big font: soft hyphens at long compounds, and every
 * number kept on the same line as the word after it ("100 g", "1,5 %", "about 1 onion"), or, when it
 * ends a phrase, as the word before it ("trip 1", "Klass 1."). Taking out U+00AD and turning U+00A0
 * back into a space gives the plan's text exactly.
 */
export function readable(text: string): string {
  return softHyphens(text)
    .replace(/(\d) (?=\S)/g, `$1${NB}`)
    .replace(/ (\d+)(?=[.,:;)]?(?:\s|$))(?!\u00A0)/g, `${NB}$1`);
}
