import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { gymOn } from '../domain/plan';
import { formatDayLong, readable } from './format';

/** What a day is, in a few words: its gym routine, then the rest; "Rest day" when there is nothing else. */
export function dayLabels(date: string, others: string[] = []): string[] {
  const gym = gymOn(date);
  const labels = [...(gym?.routine ? [`Gym: ${gym.routine}`] : []), ...others];
  return labels.length === 0 && gym ? ['Rest day'] : labels;
}

/** "Midsommarafton" is Swedish (and one long word that may break at its join); the other labels are English. */
const labelLang = (label: string) => (label === 'Midsommarafton' ? 'sv' : undefined);

/**
 * "Wednesday 30 December" in a row. The day number stays with its month, but next to the + of a folded
 * day on a small phone it may break when there is no other way.
 */
function RowName({ date }: { date: string }) {
  const [weekday, dayMonth] = formatDayLong(date).split(/ (?=\d)/);
  return (
    <>
      {weekday} <span class="keep">{dayMonth!.replace('\u00A0', ' ')}</span>
    </>
  );
}

type Props = {
  date: string;
  today: string;
  labels: string[];
  /** The words of the folded row, when it has to say more than the open day. */
  folded?: string[];
  /** What the day holds. A day without anything to open is a plain row, not a button. */
  children?: ComponentChildren;
};

/** One day: today is open, the other days are rows that open. */
export function DayFrame({ date, today, labels, folded = labels, children }: Props) {
  const isToday = date === today;
  const [open, setOpen] = useState(false);
  const bodyId = `day-body-${date}`;
  const row = folded.map((l, i) => (
    <>
      {i > 0 ? ', ' : ''}
      <span lang={labelLang(l)}>{readable(l)}</span>
    </>
  ));
  return (
    <section class={`day${isToday ? ' is-today' : ''}`} data-testid="day" aria-labelledby={`day-${date}`}>
      {isToday && (
        <div class="day-head">
          <h2 id={`day-${date}`}>Today, {formatDayLong(date)}</h2>
          {labels.map((l) => (
            <p class="badge" lang={labelLang(l)}>
              {readable(l)}
            </p>
          ))}
        </div>
      )}
      {!isToday && children && (
        <h2 class="day-toggle-heading">
          <button type="button" id={`day-${date}`} class="day-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}>
            <span class="day-toggle-name">
              <RowName date={date} />
            </span>
            <span class="day-toggle-sub">{row}</span>
            <span class="day-toggle-icon" aria-hidden="true">
              {open ? '−' : '+'}
            </span>
          </button>
        </h2>
      )}
      {!isToday && !children && (
        <div class="day-row">
          <h2 id={`day-${date}`} class="day-toggle-heading">
            <RowName date={date} />
          </h2>
          <p>{row}</p>
        </div>
      )}
      {children && (
        <div id={bodyId} class="day-body" hidden={!(isToday || open)}>
          {children}
        </div>
      )}
    </section>
  );
}
