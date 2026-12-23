import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { weekdayIndex } from '../domain/dates';
import { LATER, startMonday, startWeekends, type FoodStart } from '../domain/foodStart';
import { LAST_DAYS, LAST_WEEK, planWeekOf, weekStartOf } from '../domain/plan';
import { levelOn, STEP_KCAL, type AppliedChange } from '../domain/progress';
import * as db from '../storage/db';
import { BeforeFood } from './BeforeFood';
import { ErrorBoundary } from './ErrorBoundary';
import { FoodStartCard, type Question } from './FoodStartCard';
import { savedText } from './foodText';
import { readable } from './format';
import { ProgressTab } from './ProgressTab';
import { settle } from './settle';
import { SettingsTab } from './SettingsTab';
import { FirstShopTab, ShoppingTab } from './ShoppingTab';
import { todayIso } from './week';
import { WeekSwitch, type WeekView } from './WeekSwitch';
import { WeekTab } from './WeekTab';

export type TabId = 'week' | 'shopping' | 'progress' | 'settings';

const TABS: { id: TabId; label: string }[] = [
  { id: 'week', label: 'This week' },
  { id: 'shopping', label: 'Shopping list' },
  { id: 'progress', label: 'Progress' },
  { id: 'settings', label: 'Settings' },
];

/** From Friday, next week's days and shops can be opened, so shop 1 can be done at the weekend. */
const NEXT_WEEK_FROM_WEEKDAY = 4; // 0 = Monday ... 4 = Friday

type Loaded = { today: string; changes: AppliedChange[]; foodStart: FoodStart | null };

async function load(): Promise<Loaded> {
  return { today: todayIso(new Date()), changes: await db.getChanges(), foodStart: await db.getFoodStart() };
}

export function App() {
  const [tab, setTab] = useState<TabId>('week');
  const [data, setData] = useState<Loaded | null>(null);
  // The person's own choice of week per tab, or null for the default (see viewFor).
  const [views, setViews] = useState<{ week: WeekView | null; shopping: WeekView | null }>({ week: null, shopping: null });
  // The question about the food start that is open because a stored answer is being changed.
  const [changing, setChanging] = useState<Question | null>(null);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  // Counts the moments the screen starts again at its title: another tab, a question, an answer.
  const [fresh, setFresh] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  const todayRef = useRef<string | null>(null);

  const show = (loaded: Loaded) => {
    const before = todayRef.current;
    todayRef.current = loaded.today;
    if (before && before !== loaded.today) {
      // Another day has come while the app was open: what was said or asked yesterday is over.
      setMessage('');
      setChanging(null);
      // A new week shows itself, not last week's "next".
      const [was, now] = [planWeekOf(before), planWeekOf(loaded.today)];
      if (was.kind !== now.kind || (was.kind === 'week' && now.kind === 'week' && was.n !== now.n)) setViews({ week: null, shopping: null });
    }
    setData(loaded);
    setFailed(false);
  };
  const reload = () => load().then(show, () => setFailed(true));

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

  useLayoutEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    settle();
    // Bring the screen's title to the top, so a big font does not leave the content below the fold.
    heading.current?.scrollIntoView({ block: 'start' });
    heading.current?.focus({ preventScroll: true });
  }, [tab, fresh]);

  const openTab = (id: TabId) => {
    setTab(id);
    setChanging(null);
    setMessage('');
  };
  const openQuestion = (q: Question | null) => {
    setChanging(q);
    setMessage('');
    setFresh((n) => n + 1);
  };
  const answer = async (foodStart: FoodStart, beforeWeekend?: string) => {
    let loaded: Loaded;
    let bought: string[];
    try {
      await db.setFoodStart(foodStart);
      bought = await db.boughtFirstShops();
      loaded = await load();
    } catch {
      setFailed(true);
      return;
    }
    const now = loaded.today;
    // The first shop is still to come, and food for another start is already at home.
    const again = foodStart !== LATER && foodStart > now && bought.some((monday) => monday !== foodStart);
    show(loaded);
    setViews({ week: null, shopping: null });
    setChanging(null);
    setMessage(savedText(foodStart, now, beforeWeekend) + (again ? ' The shopping list is a new one. Use first what you already bought.' : ''));
    setFresh((n) => n + 1);
  };
  const reloadChanges = async () => {
    const changes = await db.getChanges();
    setData((d) => (d ? { ...d, changes } : d));
  };

  const label = TABS.find((t) => t.id === tab)!.label;
  const screen = data && screenFor(data);

  /** What the open tab shows today, for this food start: its title and its content. */
  function screenFor({ today, changes, foodStart }: Loaded) {
    if (tab === 'progress') return { title: label, content: <ProgressTab today={today} changes={changes} foodStart={foodStart} onChangesSaved={reloadChanges} /> };

    const week = planWeekOf(today);
    const done = week.kind === 'done';
    const monday = startMonday(foodStart);
    const weekendsLeft = startWeekends(today).length > 0;

    // The answer decides what is right to show, so until it is there the question stands alone.
    const unanswered: Question | null =
      done || tab === 'settings' ? null : foodStart === null ? 'cooking' : tab === 'shopping' && monday === null && weekendsLeft ? 'weekend' : null;
    const question = changing ?? unanswered;
    if (question) {
      return {
        title: label,
        content: (
          <FoodStartCard
            key={`${tab}-${question}-${today}`}
            today={today}
            first={question}
            stored={foodStart}
            weekendHelp={tab === 'shopping' && foodStart === LATER ? 'There is no list yet. It comes when you choose your start weekend.' : undefined}
            onAnswer={(v, beforeWeekend) => void answer(v, beforeWeekend)}
            onCancel={changing ? () => openQuestion(null) : undefined}
          />
        ),
      };
    }
    if (tab === 'settings') {
      return {
        title: label,
        content: <SettingsTab today={today} changes={changes} foodStart={foodStart} onChangeFoodStart={() => openQuestion('cooking')} onImported={reload} onStatus={setMessage} />,
      };
    }

    if (done) {
      if (tab === 'shopping') return { title: label, content: <p class="lead">There is no shopping list after midsommar.</p> };
      return {
        title: 'After midsommar',
        content: (
          <div class="after" data-testid="after">
            {LAST_DAYS.after.map((t, i) => (
              <p class={i === 0 ? 'lead' : undefined}>{readable(t)}</p>
            ))}
            <p>Your weigh-ins go on the Progress tab, as before.</p>
          </div>
        ),
      };
    }

    // A date before the plan (a wrong clock) shows its first week.
    const n = week.kind === 'week' ? week.n : 1;
    const eatsOn = (weekNumber: number) => monday !== null && monday <= weekStartOf(weekNumber);
    const canShowNext = n < LAST_WEEK && weekdayIndex(today) >= NEXT_WEEK_FROM_WEEKDAY;
    // This week shows this week. From Friday the Shopping list opens on next week: both of this week's
    // shops are behind, and the next one is next week's shop 1, on Saturday.
    const showingNext = canShowNext && (views[tab] ?? (tab === 'shopping' ? 'next' : 'this')) === 'next';
    const shownN = n + (showingNext ? 1 : 0);
    const level = levelOn(weekStartOf(shownN), changes);
    const weekSwitch = canShowNext && <WeekSwitch view={showingNext ? 'next' : 'this'} onChange={(v) => setViews((s) => ({ ...s, [tab]: v }))} />;

    if (tab === 'shopping') {
      if (monday === null) return { title: label, content: <p class="lead">There is no shopping list: no start weekend is left.</p> };
      // Before the food has started there is only one list, the first shop, so no switch to next week.
      if (!eatsOn(n)) return { title: label, content: <FirstShopTab key={monday} monday={monday} level={levelOn(monday, changes)} today={today} /> };
      return {
        title: label,
        content: (
          <>
            {weekSwitch}
            <ShoppingTab key={shownN} n={shownN} level={level} today={today} start={monday} />
          </>
        ),
      };
    }

    // The start did not happen: ask for another weekend, or, when none is left, that is the answer.
    const notStarted = () => (weekendsLeft ? openQuestion('weekend') : void answer(LATER));
    const first = monday === weekStartOf(shownN);
    return {
      title: showingNext ? 'Next week' : label,
      content: (
        <>
          {weekSwitch}
          {eatsOn(shownN) ? (
            <WeekTab key={shownN} n={shownN} today={today} level={level} stepKcal={STEP_KCAL} first={first} onNotStarted={first && !showingNext ? notStarted : undefined} />
          ) : (
            <BeforeFood
              key={shownN}
              weekStart={weekStartOf(shownN)}
              today={today}
              foodStart={foodStart!}
              level={monday ? levelOn(monday, changes) : 0}
              next={showingNext}
              onOpenShopping={() => openTab('shopping')}
              onChooseWeekend={() => openQuestion('weekend')}
            />
          )}
        </>
      ),
    };
  }

  return (
    <>
      <nav class="tabs" aria-label="Main">
        {TABS.map((t) => (
          <button type="button" class="tab" aria-current={t.id === tab ? 'page' : undefined} onClick={() => openTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>
      <main class="screen" data-today={data?.today}>
        <h1 ref={heading} tabIndex={-1}>
          {screen?.title ?? label}
        </h1>
        {failed && (
          <p class="message message-warn" role="alert">
            The app could not open its storage on this phone. Close the app and open it again.
          </p>
        )}
        {/* Progress has its own lines, next to what they are about. */}
        {tab !== 'progress' && (
          <p role="status" class={message ? 'message message-ok' : undefined}>
            {message}
          </p>
        )}
        {!data && !failed && <p>Loading your plan…</p>}
        {screen && <ErrorBoundary resetKey={`${tab}-${fresh}`}>{screen.content}</ErrorBoundary>}
      </main>
    </>
  );
}
