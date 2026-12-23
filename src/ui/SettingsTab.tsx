import { useEffect, useRef, useState } from 'preact/hooks';
import planJson from '../data/rotation-weeks.json';
import { addDays } from '../domain/dates';
import type { FoodStart } from '../domain/foodStart';
import { targetsFor } from '../domain/plan';
import { levelOn, STEP_KCAL, type AppliedChange } from '../domain/progress';
import { stepsForLevel, type StepLevel, type SwapStep } from '../domain/steps';
import * as db from '../storage/db';
import { answerText } from './foodText';
import { formatDayLong, readable } from './format';
import { changeName } from './ProgressTab';

const SWAPS = planJson.swaps as unknown as { less: SwapStep[]; more: SwapStep[] };

type Props = {
  today: string;
  changes: AppliedChange[];
  foodStart: FoodStart | null;
  onChangeFoodStart: () => void;
  onImported: () => Promise<void>;
  /** Shows one line at the top of the tab. */
  onStatus: (text: string) => void;
};

export function SettingsTab({ today, changes, foodStart, onChangeFoodStart, onImported, onStatus }: Props) {
  const [pending, setPending] = useState<string | null>(null);
  const [lastBackup, setLastBackup] = useState<string | null | undefined>(undefined);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    db.getLastBackup().then(setLastBackup, () => setLastBackup(null));
  }, []);

  const level = levelOn(addDays(today, 1), changes) as StepLevel;
  const targets = targetsFor(level, STEP_KCAL);
  const inUse = stepsForLevel(SWAPS, level);

  const saveBackup = async () => {
    const name = `summer-plan-backup-${today}.json`;
    const json = await db.exportAll();
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    await db.setLastBackup(today);
    setLastBackup(today);
    // The app cannot see whether the phone finished saving, so it says what it asked for.
    onStatus(`Your phone is saving the backup as ${name}. Look for it in Downloads.`);
  };

  const pickFile = async (e: Event) => {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    (e.currentTarget as HTMLInputElement).value = '';
    if (!f) return;
    setPending(await f.text());
  };

  const replace = async () => {
    if (pending === null) return;
    const json = pending;
    setPending(null);
    try {
      await db.importAll(json);
    } catch {
      onStatus('This file is not a Summer plan backup. Nothing was changed.');
      return;
    }
    try {
      await onImported();
      onStatus('Backup opened. Your data is back.');
    } catch {
      onStatus('The backup was opened, but the app could not show it. Close the app and open it again.');
    }
  };

  return (
    <>
      <section aria-labelledby="h-targets">
        <h2 id="h-targets">Daily targets</h2>
        <p class="lead" data-testid="targets">
          {targets.kcal} kcal and {targets.protein} g protein a day
        </p>
        <p data-testid="targets-why">
          {inUse.length > 0
            ? readable(
                `Your plan's ${planJson.targets.kcal} kcal a day, ${level < 0 ? 'minus' : 'plus'} about ${STEP_KCAL * Math.abs(level)} kcal for ${level < 0 ? 'eat less' : 'eat more'}, ${Math.abs(level) === 2 ? 'steps 1 and 2' : 'step 1'}. Protein stays the same.`,
              )
            : "These are your plan's targets."}
        </p>
        <p>They change only at a 2-week check, on the Progress tab.</p>
        {changes.length > 0 && (
          <ul class="plain-list" aria-label="Changes you applied">
            {changes.map((c) => (
              <li>
                <span>Check {c.check}</span>
                <span class="amount">
                  {changeName(c.kind, levelOn(c.checkDate, changes))}, from {formatDayLong(c.from)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="h-food-start">
        <h2 id="h-food-start">Food start</h2>
        <p class="lead" data-testid="food-start-answer">
          {answerText(foodStart, today)}
        </p>
        <button type="button" class="btn btn-secondary btn-wide" onClick={onChangeFoodStart}>
          {foodStart === null ? 'Answer now' : 'Change my food start'}
        </button>
      </section>

      <section aria-labelledby="h-backup">
        <h2 id="h-backup">Backup</h2>
        <p>Your weights, ticks, changes and food start are only on this phone. Save a backup file now and then, and keep it somewhere safe.</p>
        {lastBackup !== undefined && <p class="lead">{lastBackup ? `Last backup: ${formatDayLong(lastBackup)}` : 'No backup saved on this phone yet.'}</p>}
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
        <p>Plan from {formatDayLong(planJson.startDate)} 2026 to Friday 25 June 2027.</p>
        <p>
          Nutrition values come from the food database of <span lang="sv">Livsmedels{'­'}verket</span>, the Swedish Food Agency.
        </p>
        <p>
          <a class="link-block" href="https://www.livsmedelsverket.se/en/about-us/open-data/food-composition-data/" target="_blank" rel="noopener noreferrer">
            Open data, CC BY 4.0
          </a>
        </p>
        <p>App build {__APP_BUILD__}</p>
      </section>
    </>
  );
}
