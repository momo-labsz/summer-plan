import { useEffect, useRef, useState } from 'preact/hooks';
import { isUsablePlan, planWeek, swapMeal, type WeekPlan } from '../domain/planner';
import type { MealSlot } from '../domain/types';
import * as db from '../storage/db';
import { INGREDIENT_MAP, RECIPES, seedForWeek } from './data';
import { currentWeekStart, todayIso } from './week';
import { WeekTab } from './WeekTab';
import { ShoppingTab } from './ShoppingTab';
import { ProgressTab } from './ProgressTab';
import { SettingsTab } from './SettingsTab';
import { ErrorBoundary } from './ErrorBoundary';

export type TabId = 'week' | 'shopping' | 'progress' | 'settings';

const TABS: { id: TabId; label: string }[] = [
  { id: 'week', label: 'This week' },
  { id: 'shopping', label: 'Shopping list' },
  { id: 'progress', label: 'Progress' },
  { id: 'settings', label: 'Settings' },
];

type Loaded = { settings: db.Settings; plan: WeekPlan; today: string };

async function loadWeek(): Promise<Loaded> {
  const now = new Date();
  const weekStart = currentWeekStart(now);
  const settings = await db.getSettings();
  let plan = await db.getWeekPlan(weekStart);
  // A plan from an older app version or an old backup may name recipes that no longer exist.
  if (!plan || !isUsablePlan(plan, weekStart, RECIPES)) {
    plan = planWeek(weekStart, RECIPES, INGREDIENT_MAP, settings, seedForWeek(weekStart));
    await db.saveWeekPlan(plan);
  }
  return { settings, plan, today: todayIso(now) };
}

export function App() {
  const [tab, setTab] = useState<TabId>('week');
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    loadWeek().then(setData, () => setFailed(true));
    // Ask the browser to keep the user's data even when the phone runs low on space.
    void navigator.storage?.persist?.().catch(() => undefined);
    // A new week may have started while the app was in the background.
    const onVisible = () => {
      if (document.visibilityState === 'visible') loadWeek().then(setData, () => setFailed(true));
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo(0, 0);
    heading.current?.focus();
  }, [tab]);

  const current = TABS.find((t) => t.id === tab)!;

  const replan = async () => {
    if (!data) return;
    const plan = planWeek(data.plan.weekStart, RECIPES, INGREDIENT_MAP, data.settings, Math.floor(Math.random() * 2 ** 32));
    await db.saveWeekPlan(plan);
    setData({ ...data, plan });
  };

  const swap = async (date: string, slot: MealSlot): Promise<boolean> => {
    if (!data) return false;
    const res = swapMeal(data.plan, date, slot, RECIPES, INGREDIENT_MAP, data.settings);
    if ('error' in res) return false;
    await db.saveWeekPlan(res.plan);
    setData({ ...data, plan: res.plan });
    return true;
  };

  const saveSettings = async (settings: db.Settings) => {
    await db.saveSettings(settings);
    setData((d) => (d ? { ...d, settings } : d));
  };

  const reloadAll = async () => {
    setData(await loadWeek());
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
          {current.label}
        </h1>
        {failed && (
          <p class="message message-warn" role="alert">
            The app could not open its storage on this phone. Close the app and open it again.
          </p>
        )}
        {!data && !failed && <p>Loading your week…</p>}
        {data && (
          <ErrorBoundary resetKey={tab}>
            {tab === 'week' && <WeekTab plan={data.plan} today={data.today} targets={data.settings} onSwap={swap} onReplan={replan} />}
            {tab === 'shopping' && <ShoppingTab plan={data.plan} />}
            {tab === 'progress' && <ProgressTab settings={data.settings} today={data.today} onSaveSettings={saveSettings} />}
            {tab === 'settings' && <SettingsTab settings={data.settings} onSaveSettings={saveSettings} onImported={reloadAll} />}
          </ErrorBoundary>
        )}
      </main>
    </>
  );
}
