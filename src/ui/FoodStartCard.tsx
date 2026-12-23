import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { LATER, possibleMondays, startWeekends, type FoodStart } from '../domain/foodStart';
import { PLAN, PLAN_START } from '../domain/plan';
import { formatDayLong, formatWeekend } from './format';

export type Question = 'cooking' | 'weekend';

type Props = {
  today: string;
  /** The question to begin with: whether the food has started, or which weekend it will. */
  first: Question;
  onAnswer: (v: FoodStart) => void;
  /** Set when a stored answer is being changed: then there is a way back without a change. */
  onCancel?: () => void;
};

/** A double tap on an answer must not also answer the next question, which stands in the same place. */
const SETTLE_MS = 400;

/**
 * When does the food start? One question at a time, each alone on its screen. "Yes" asks for the
 * Monday (or takes it, when only one is possible), "Not yet" for the weekend.
 */
export function FoodStartCard({ today, first, onAnswer, onCancel }: Props) {
  const [step, setStep] = useState<Question | 'monday'>(first);
  const [settled, setSettled] = useState(true);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const go = (next: Question | 'monday') => {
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
  const { mondays, earlier } = possibleMondays(today);
  const weekends = startWeekends(today);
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

  return (
    <section class="question" data-testid="food-question" aria-labelledby="food-question">
      <h2 id="food-question" ref={heading} tabIndex={-1}>
        {step === 'cooking' ? texts.question : step === 'monday' ? 'When did you start?' : texts.chooseWeekend}
      </h2>
      {step === 'monday' && <p>Pick your first Monday with the plan's food.</p>}
      {step === 'weekend' && <p>{texts.midWeek}</p>}
      <div class="question-answers">
        {step === 'cooking' && (
          <>
            {answer(texts.choices.started, () => (mondays.length > 1 ? go('monday') : onAnswer(mondays[0]!)))}
            {answer(texts.choices.notStarted, () => (weekends.length > 0 ? go('weekend') : onAnswer(LATER)))}
          </>
        )}
        {step === 'monday' && (
          <>
            {mondays.map((m) => answer(formatDayLong(m), () => onAnswer(m)))}
            {earlier && answer('Before that', () => onAnswer(PLAN_START))}
          </>
        )}
        {step === 'weekend' && (
          <>
            {weekends.map((w) =>
              answer(
                <>
                  {w.now && 'This weekend, '}
                  <span class="keep">{formatWeekend(w.saturday)}</span>
                </>,
                () => onAnswer(w.monday),
              ),
            )}
            {other("I don't know yet", () => onAnswer(LATER))}
          </>
        )}
        {back && other('Go back', back)}
      </div>
    </section>
  );
}
