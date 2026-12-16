import { useEffect, useRef, useState } from 'preact/hooks';
import { isUsablePlan, planWeek, refitFrom, replanFrom, swapMeal, type WeekPlan } from '../domain/planner';
import { addDays, weekdayIndex } from '../domain/dates';
import type { MealSlot } from '../domain/types';
import * as db from '../storage/db';
import { INGREDIENT_MAP, RECIPES, seedForWeek } from './data';
import { currentWeekStart, todayIso } from './week';
import { WeekTab } from './WeekTab';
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

/** From Friday, next week's plan and list can be opened, so the shopping can be done at the weekend. */
const NEXT_WEEK_FROM_WEEKDAY = 4; // 0 = Monday ... 4 = Friday

type Loaded = { settings: db.Settings; plan: WeekPlan; next: WeekPlan | null; today: string };

/** The stored plan of a week, or a new one when there is none or it no longer fits the recipe library. */
async function planFor(weekStart: string, settings: db.Settings): Promise<WeekPlan> {
  const stored = await db.getWeekPlan(weekStart);
  // A plan from an older app version or an old backup may name recipes that no longer exist.
  if (stored && isUsablePlan(stored, weekStart, RECIPES)) return stored;
  const plan = planWeek(weekStart, RECIPES, INGREDIENT_MAP, settings, seedForWeek(weekStart));
  await db.saveWeekPlan(plan);
  return plan;
}

async function loadWeek(): Promise<Loaded> {
  const now = new Date();
  const weekStart = currentWeekStart(now);
  const settings = await db.getSettings();
  const plan = await planFor(weekStart, settings);
  return { settings, plan, next: null, today: todayIso(now) };
}

export function App() {
  const [tab, setTab] = useState<TabId>('week');
  const [data, setData] = useState<Loaded | null>(null);
  const [view, setView] = useState<WeekView>('this');
  const [failed, setFailed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  const dataRef = useRef<Loaded | null>(null);
  dataRef.current = data;

  const load = () =>
    loadWeek().then(
      (loaded) => {
        const old = dataRef.current;
        const sameWeek = old !== null && old.plan.weekStart === loaded.plan.weekStart;
        // A new week started while the app was in the background: show it, not last week's "next".
        if (!sameWeek) setView('this');
        setData({ ...loaded, next: sameWeek ? old.next : null });
        setFailed(false);
      },
      () => setFailed(true),
    );

  useEffect(() => {
    void load();
    // Ask the browser to keep the user's data even when the phone runs low on space.
    void navigator.storage?.persist?.().catch(() => undefined);
    // A new day or week may have started while the app was in the background.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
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

  const canShowNext = data !== null && weekdayIndex(data.today) >= NEXT_WEEK_FROM_WEEKDAY;
  const showingNext = canShowNext && view === 'next' && data?.next != null;
  const shownPlan = data ? (showingNext ? data.next! : data.plan) : null;

  const chooseView = async (v: WeekView) => {
    if (!data) return;
    if (v === 'next' && !data.next) {
      const next = await planFor(addDays(data.plan.weekStart, 7), data.settings);
      setData((d) => (d ? { ...d, next } : d));
    }
    setView(v);
  };

  /** Saves a changed version of the plan on screen (this week or next week). */
  const saveShown = async (plan: WeekPlan) => {
    await db.saveWeekPlan(plan);
    setData((d) => (d ? (d.next && plan.weekStart === d.next.weekStart ? { ...d, next: plan } : { ...d, plan }) : d));
  };

  const fromDate = () => (data && shownPlan ? (data.today > shownPlan.weekStart ? data.today : shownPlan.weekStart) : '');

  const replan = async (): Promise<string[]> => {
    if (!data || !shownPlan) return [];
    const res = replanFrom(shownPlan, fromDate(), RECIPES, INGREDIENT_MAP, data.settings, Math.floor(Math.random() * 2 ** 32));
    await saveShown(res.plan);
    return res.unfit;
  };

  const refit = async (): Promise<string[]> => {
    if (!data || !shownPlan) return [];
    const res = refitFrom(shownPlan, fromDate(), RECIPES, INGREDIENT_MAP, data.settings);
    await saveShown(res.plan);
    return res.unfit;
  };

  const swap = async (date: string, slot: MealSlot): Promise<boolean> => {
    if (!data || !shownPlan) return false;
    const res = swapMeal(shownPlan, date, slot, RECIPES, INGREDIENT_MAP, data.settings);
    if ('error' in res) return false;
    await saveShown(res.plan);
    return true;
  };

  const saveSettings = async (settings: db.Settings) => {
    await db.saveSettings(settings);
    setData((d) => (d ? { ...d, settings } : d));
  };

  const reloadAll = async () => {
    setView('this');
    setData(await loadWeek());
  };

  const title = tab === 'week' && showingNext ? 'Next week' : TABS.find((t) => t.id === tab)!.label;
  const weekSwitch = canShowNext && (tab === 'week' || tab === 'shopping') ? <WeekSwitch view={showingNext ? 'next' : 'this'} onChange={chooseView} /> : null;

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
        {!data && !failed && <p>Loading your week…</p>}
        {data && shownPlan && (
          <ErrorBoundary resetKey={tab}>
            {weekSwitch}
            {tab === 'week' && (
              <WeekTab key={shownPlan.weekStart} plan={shownPlan} today={data.today} targets={data.settings} onSwap={swap} onReplan={replan} onRefit={refit} />
            )}
            {tab === 'shopping' && <ShoppingTab key={shownPlan.weekStart} plan={shownPlan} />}
            {tab === 'progress' && <ProgressTab settings={data.settings} today={data.today} onSaveSettings={saveSettings} />}
            {tab === 'settings' && <SettingsTab settings={data.settings} today={data.today} onSaveSettings={saveSettings} onImported={reloadAll} />}
          </ErrorBoundary>
        )}
      </main>
    </>
  );
}
