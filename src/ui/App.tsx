import { useState } from 'preact/hooks';

export type TabId = 'week' | 'shopping' | 'progress' | 'settings';

const TABS: { id: TabId; label: string }[] = [
  { id: 'week', label: 'This week' },
  { id: 'shopping', label: 'Shopping list' },
  { id: 'progress', label: 'Progress' },
  { id: 'settings', label: 'Settings' },
];

export function App() {
  const [tab, setTab] = useState<TabId>('week');
  const current = TABS.find((t) => t.id === tab)!;
  return (
    <>
      <nav class="tabs" aria-label="Main">
        {TABS.map((t) => (
          <button
            type="button"
            class="tab"
            aria-current={t.id === tab ? 'page' : undefined}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>
      <main class="screen">
        <h1>{current.label}</h1>
      </main>
    </>
  );
}
