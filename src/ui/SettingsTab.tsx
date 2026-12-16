import { useEffect, useRef, useState } from 'preact/hooks';
import * as db from '../storage/db';
import { formatDayLong } from './format';

type Props = { settings: db.Settings; onSaveSettings: (s: db.Settings) => Promise<void>; onImported: () => Promise<void> };

function readInt(text: string): number | null {
  const t = text.trim();
  return /^\d{1,4}$/.test(t) ? Number(t) : null;
}

export function SettingsTab({ settings, onSaveSettings, onImported }: Props) {
  const [kcal, setKcal] = useState(String(settings.kcal));
  const [protein, setProtein] = useState(String(settings.protein));
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  // When the targets change from outside (a restored backup), show them. Not on the first render:
  // the fields already start from the settings, and a late reset would wipe what was just typed.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    setKcal(String(settings.kcal));
    setProtein(String(settings.protein));
  }, [settings.kcal, settings.protein]);

  const saveTargets = async (e: Event) => {
    e.preventDefault();
    const k = readInt(kcal);
    const p = readInt(protein);
    if (k === null || k < 1000 || k > 6000) {
      setError('Type calories as a whole number between 1000 and 6000.');
      return;
    }
    if (p === null || p < 20 || p > 400) {
      setError('Type protein as a whole number between 20 and 400.');
      return;
    }
    await onSaveSettings({ ...settings, kcal: k, protein: p });
    setError('');
    setStatus('Targets saved. This week\'s meals stay the same; use "Re-plan this week" to plan with the new targets.');
  };

  const saveBackup = async () => {
    const json = await db.exportAll();
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `summer-plan-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setStatus('Backup file saved to your downloads.');
  };

  const pickFile = async (e: Event) => {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    (e.currentTarget as HTMLInputElement).value = '';
    if (!f) return;
    setPending(await f.text());
  };

  const replace = async () => {
    if (pending === null) return;
    try {
      await db.importAll(pending);
      await onImported();
      setStatus('Backup opened. Your data is back.');
    } catch {
      setStatus('This file is not a Summer plan backup. Nothing was changed.');
    }
    setPending(null);
  };

  return (
    <>
      <p role="status" class={status ? 'message message-ok' : undefined}>
        {status}
      </p>

      <section aria-labelledby="h-targets">
        <h2 id="h-targets">Daily targets</h2>
        <form class="stack" onSubmit={saveTargets} noValidate>
          <label for="kcal">Calories, kcal a day</label>
          <input id="kcal" type="text" inputMode="numeric" autoComplete="off" value={kcal} onInput={(e) => setKcal((e.currentTarget as HTMLInputElement).value)} />
          <label for="protein">Protein, g a day</label>
          <input id="protein" type="text" inputMode="numeric" autoComplete="off" value={protein} onInput={(e) => setProtein((e.currentTarget as HTMLInputElement).value)} />
          <button type="submit" class="btn btn-primary btn-wide">
            Save targets
          </button>
          {error && (
            <p class="message message-warn" role="alert">
              {error}
            </p>
          )}
        </form>
      </section>

      <section aria-labelledby="h-backup">
        <h2 id="h-backup">Backup</h2>
        <p>Your weights and plans are only on this phone. Save a backup file now and then, and keep it somewhere safe.</p>
        <div class="stack">
          <button type="button" class="btn btn-secondary btn-wide" onClick={saveBackup}>
            Save backup file
          </button>
          <button type="button" class="btn btn-secondary btn-wide" onClick={() => file.current?.click()}>
            Open backup file
          </button>
          <input ref={file} type="file" accept=".json,application/json" class="visually-hidden" tabIndex={-1} aria-hidden="true" onChange={pickFile} />
        </div>
        {pending !== null && (
          <div class="confirm" role="group" aria-labelledby="import-q">
            <p id="import-q">Replace everything on this phone with the backup?</p>
            <button type="button" class="btn btn-primary btn-wide" onClick={replace}>
              Replace my data
            </button>
            <button type="button" class="btn btn-secondary btn-wide" onClick={() => setPending(null)}>
              Keep my data
            </button>
          </div>
        )}
      </section>

      <section aria-labelledby="h-about">
        <h2 id="h-about">About</h2>
        <p>
          Plan started on {formatDayLong(settings.startDate)} {settings.startDate.slice(0, 4)}.
        </p>
        <p>
          Nutrition values come from the food database of{' '}
          <span lang="sv">Livsmedels{'\u00AD'}verket</span>, the Swedish Food Agency (
          <a href="https://www.livsmedelsverket.se/en/about-us/open-data/food-composition-data/" target="_blank" rel="noopener noreferrer">
            open data, CC BY 4.0
          </a>
          ).
        </p>
      </section>
    </>
  );
}
