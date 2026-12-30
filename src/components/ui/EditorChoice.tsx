"use client";

import parts from "./EditorParts.module.css";
import styles from "./EditorChoice.module.css";

/**
 * TWO TO FOUR CHOICES, ANY OF WHICH MAY BE OFF, ONCE: the kit's choice of a
 * few (`ChoiceOfFew` in `EditorParts.tsx`, whose look it shares), for a
 * setting where one choice can be closed by something else on the page (a
 * week's one Why this week, taken by another text). A choice that is off
 * cannot be pressed, and the line under the group says why, so the reason
 * is never only its greyed look. Every choice is 44px tall on a phone.
 */
export function ChoiceOfFewWithOff<T extends string>({
  label,
  options,
  value,
  onChange,
  stacked = false,
  disabled = false,
}: {
  label: string;
  /** Each choice; `off` is why it cannot be chosen now, or nothing. */
  options: ReadonlyArray<{ value: T; label: string; off?: string | null }>;
  /** The choice that is on, or null when none of these is. */
  value: T | null;
  onChange: (next: T) => void;
  stacked?: boolean;
  disabled?: boolean;
}) {
  const reasons = options.filter((option) => option.off).map((option) => option.off as string);
  return (
    <div className={parts.field}>
      <span className={parts.label}>{label}</span>
      <div role="radiogroup" aria-label={label} className={`${parts.choice} ${stacked ? parts.choiceStack : ""}`}>
        {options.map((option) => {
          const on = option.value === value;
          const off = Boolean(option.off) && !on;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled || off}
              className={`${parts.choiceOpt} ${styles.opt} ${on ? parts.choiceOn : ""} ${off ? styles.off : ""}`}
              onClick={() => onChange(option.value)}
            >
              <span className={parts.choiceMark} aria-hidden="true" />
              <span className={parts.choiceWords}>
                <span>{option.label}</span>
              </span>
            </button>
          );
        })}
      </div>
      {reasons.map((reason) => (
        <p key={reason} className={parts.hint}>
          {reason}
        </p>
      ))}
    </div>
  );
}
