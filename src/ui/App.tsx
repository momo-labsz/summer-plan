import { useEffect, useRef, useState } from 'preact/hooks';
import { weekdayIndex } from '../domain/dates';
import { LAST_DAYS, LAST_WEEK, planWeekOf, weekStartOf } from '../domain/plan';
import { levelOn, STEP_KCAL, type AppliedChange } from '../domain/progress';
import type { StepLevel } from '../domain/steps';
import * as db from '../storage/db';
import { readable } from './format';
import { todayIso } from './week';
import { WeekTab } from './WeekTab';
import { StartView } from './StartView';
import { ShoppingTab } from './ShoppingTab';
import { ProgressTab } from './ProgressTab';
import { SettingsTab } from './SettingsTab';
import { ErrorBoundary } from './ErrorBoundary';
import { WeekSwitch, type WeekView } from './WeekSwitch';

export type TabId = 'week' | 'shopping' | 'progress' | 'settings';

const TABS: { id: TabId; label: string }[] = [
  { id: 'week', label: 'This week' },
  { id: 'shopping', label: 'Shopping list' },
  { id: 'progress', label: 'Progress' },
  { id: 'settings', label: 'Settings' },
];

/** From Friday, next week's days and shops can be opened, so shop 1 can be done at the weekend. */
const NEXT_WEEK_FROM_WEEKDAY = 4; // 0 = Monday ... 4 = Friday

type Loaded = { today: string; changes: AppliedChange[] };

async function load(): Promise<Loaded> {
  return { today: todayIso(new Date()), changes: await db.getChanges() };
}

export function App() {
  const [tab, setTab] = useState<TabId>('week');
  const [data, setData] = useState<Loaded | null>(null);
  // The person's own choice of week per tab, or null for the default (see viewFor).
  const [views, setViews] = useState<{ week: WeekView | null; shopping: WeekView | null }>({ week: null, shopping: null });
  const [failed, setFailed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  const todayRef = useRef<string | null>(null);

  const reload = () =>
    load().then(
      (loaded) => {
        // A new week may have started while the app was in the background: show it, not last week's "next".
        const before = todayRef.current ? planWeekOf(todayRef.current) : null;
        const now = planWeekOf(loaded.today);
        if (before && (before.kind !== now.kind || (before.kind === 'week' && now.kind === 'week' && before.n !== now.n))) setViews({ week: null, shopping: null });
        todayRef.current = loaded.today;
        setData(loaded);
        setFailed(false);
      },
      () => setFailed(true),
    );

  useEffect(() => {
    void reload();
    // Ask the browser to keep the user's data even when the phone runs low on space.
    void navigator.storage?.persist?.().catch(() => undefined);
    // A new day or week may have started while the app was in the background.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    // Bring the screen's title to the top, so a big font does not leave the content below the fold.
    heading.current?.scrollIntoView({ block: 'start' });
    heading.current?.focus({ preventScroll: true });
  }, [tab]);

  const week = data ? planWeekOf(data.today) : null;
  const canShowNext = data !== null && week?.kind === 'week' && week.n < LAST_WEEK && weekdayIndex(data.today) >= NEXT_WEEK_FROM_WEEKDAY;
  // This week shows this week. From Friday the Shopping list opens on next week: both of this week's
  // shops are behind, and the next one is next week's shop 1, on Saturday.
  const viewFor = (t: TabId): WeekView => (t === 'shopping' ? (views.shopping ?? 'next') : (views.week ?? 'this'));
  const showingNext = canShowNext && (tab === 'week' || tab === 'shopping') && viewFor(tab) === 'next';
  const shownN = week?.kind === 'week' ? week.n + (showingNext ? 1 : 0) : 1;
  const levelFor = (n: number) => (data ? (levelOn(weekStartOf(n), data.changes) as StepLevel) : 0);

  let title = TABS.find((t) => t.id === tab)!.label;
  if (tab === 'week' && week?.kind === 'before') title = 'Starts Monday 21 December';
  if (tab === 'week' && week?.kind === 'done') title = 'After midsommar';
  if (tab === 'week' && showingNext) title = 'Next week';

  const weekSwitch = canShowNext && (tab === 'week' || tab === 'shopping') ? <WeekSwitch view={showingNext ? 'next' : 'this'} onChange={(v) => setViews((s) => ({ ...s, [tab === 'shopping' ? 'shopping' : 'week']: v }))} /> : null;

  const reloadChanges = async () => {
    const changes = await db.getChanges();
    setData((d) => (d ? { ...d, changes } : d));
  };

  return (
    <>
      <nav class="tabs" aria-label="Main">
        {TABS.map((t) => (
          <button type="button" class="tab" aria-current={t.id === tab ? 'page' : undefined} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>
      <main class="screen">
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        {failed && (
          <p class="message message-warn" role="alert">
            The app could not open its storage on this phone. Close the app and open it again.
          </p>
        )}
        {!data && !failed && <p>Loading your plan…</p>}
        {data && week && (
          <ErrorBoundary resetKey={tab}>
            {weekSwitch}
            {tab === 'week' && week.kind === 'before' && <StartView onOpenShopping={() => setTab('shopping')} />}
            {tab === 'week' && week.kind === 'done' && (
              <div class="after" data-testid="after">
                {LAST_DAYS.after.map((t, i) => (
                  <p class={i === 0 ? 'lead' : undefined}>{readable(t)}</p>
                ))}
                <p>Your weigh-ins go on the Progress tab, as before.</p>
              </div>
            )}
            {tab === 'week' && week.kind === 'week' && <WeekTab key={shownN} n={shownN} today={data.today} level={levelFor(shownN)} stepKcal={STEP_KCAL} />}
            {tab === 'shopping' && week.kind !== 'done' && <ShoppingTab key={`${tab}-${shownN}`} n={shownN} level={levelFor(shownN)} today={data.today} weekSwitch={weekSwitch !== null} />}
            {tab === 'shopping' && week.kind === 'done' && <p class="lead">There is no shopping list after midsommar.</p>}
            {tab === 'progress' && <ProgressTab today={data.today} changes={data.changes} onChangesSaved={reloadChanges} />}
            {tab === 'settings' && <SettingsTab today={data.today} changes={data.changes} onImported={reload} />}
          </ErrorBoundary>
        )}
      </main>
    </>
  );
}
