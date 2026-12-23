import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { LATER, startedWeekends, startWeekends, type FoodStart, type StartWeekend } from '../domain/foodStart';
import { PLAN, PLAN_START } from '../domain/plan';
import { formatWeekend } from './format';

export type Question = 'cooking' | 'weekend';

type Props = {
  today: string;
  /** The question to begin with: whether the food has started, or which weekend it will. */
  first: Question;
  /** The answer so far: "I don't know yet" is not offered again to who said it already. */
  stored: FoodStart | null;
  /** The line under "which weekend", when the screen has to say something of its own there. */
  weekendHelp?: string;
  /** `beforeWeekend`: the answer was "Before that", so an unknown weekend before this one (its Saturday). */
  onAnswer: (v: FoodStart, beforeWeekend?: string) => void;
  /** Set when a stored answer is being changed: then there is a way back without a change. */
  onCancel?: () => void;
};

/** A double tap on an answer must not also answer the next question, which stands in the same place. */
const SETTLE_MS = 400;

/**
 * When does the food start? One question at a time, each alone on its screen. Both "Yes" and "Not yet"
 * ask for a weekend, because that is what a person remembers and plans: the one the first shop was on,
 * or the one it will be on.
 */
export function FoodStartCard({ today, first, stored, weekendHelp = PLAN.foodStart.weekendHelp, onAnswer, onCancel }: Props) {
  const [step, setStep] = useState<Question | 'started'>(first);
  const [settled, setSettled] = useState(true);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const go = (next: Question | 'started') => {
    moved.current = true;
    setSettled(false);
    setStep(next);
  };
  useLayoutEffect(() => {
    // A new question starts at the top of the screen, also when the last answer was further down.
    if (!moved.current) return;
    heading.current?.scrollIntoView({ block: 'start' });
    heading.current?.focus({ preventScroll: true });
  }, [step]);
  useEffect(() => {
    if (settled) return;
    const timer = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [settled]);

  const texts = PLAN.foodStart;
  const started = startedWeekends(today);
  const coming = startWeekends(today);
  const back = step === first ? onCancel : () => go(first);

  const answer = (label: ComponentChildren, onClick: () => void) => (
    <button type="button" class="btn btn-primary btn-wide" disabled={!settled} onClick={onClick}>
      {label}
    </button>
  );
  const other = (label: string, onClick: () => void) => (
    <button type="button" class="btn btn-secondary btn-wide" disabled={!settled} onClick={onClick}>
      {label}
    </button>
  );
  const weekend = (w: StartWeekend) =>
    answer(
      <>
        {w.now && 'This weekend, '}
        <span class="keep">{formatWeekend(w.saturday)}</span>
      </>,
      () => onAnswer(w.monday),
    );

  return (
    <section class="question" data-testid="food-question" aria-labelledby="food-question">
      <h2 id="food-question" ref={heading} tabIndex={-1}>
        {step === 'cooking' ? texts.question : step === 'started' ? 'When did you start?' : texts.chooseWeekend}
      </h2>
      {step === 'started' && <p>Pick the weekend you shopped and cooked for the first time.</p>}
      {step === 'weekend' && <p>{weekendHelp}</p>}
      <div class="question-answers">
        {step === 'cooking' && (
          <>
            {answer(texts.choices.started, () => go('started'))}
            {answer(texts.choices.notStarted, () => (coming.length > 0 ? go('weekend') : onAnswer(LATER)))}
          </>
        )}
        {step === 'started' && (
          <>
            {started.weekends.map(weekend)}
            {started.earlier && answer('Before that', () => onAnswer(PLAN_START, started.weekends.at(-1)!.saturday))}
          </>
        )}
        {step === 'weekend' && (
          <>
            {coming.map(weekend)}
            {stored !== LATER && other("I don't know yet", () => onAnswer(LATER))}
          </>
        )}
        {back && other('Go back', back)}
      </div>
    </section>
  );
}
