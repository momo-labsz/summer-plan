export type WeekView = 'this' | 'next';

/** Two buttons to show this week or next week (shown from Friday, for weekend shopping). */
export function WeekSwitch({ view, onChange }: { view: WeekView; onChange: (v: WeekView) => void }) {
  return (
    <div class="week-switch" role="group" aria-label="Week to show">
      <button type="button" class="week-switch-btn" aria-pressed={view === 'this'} onClick={() => onChange('this')}>
        This week
      </button>
      <button type="button" class="week-switch-btn" aria-pressed={view === 'next'} onClick={() => onChange('next')}>
        Next week
      </button>
    </div>
  );
}
