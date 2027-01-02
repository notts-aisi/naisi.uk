import type { ReactNode } from "react";
import OptionRow from "./OptionRow";
import styles from "./ChoiceCards.module.css";

export type ChoiceCard<T extends string> = {
  value: T;
  label: string;
  /**
   * A muted second line under the card's words, part of what the card says; or several paragraphs, each on a line of
   * its own inside the card.
   */
  note?: string | readonly string[] | null;
  /** This card cannot be chosen (the set says why, in its `note`); the others still can. */
  disabled?: boolean;
};

type ChoiceCardsProps<T extends string> = {
  /** The radios' shared name, and the stem of the ids the lines under the cards take. Unique on the page. */
  name: string;
  /** What is being chosen: the set's legend. */
  legend: ReactNode;
  /** An accessible name for the whole set, where the legend alone does not say which thing it is for. */
  ariaLabel?: string;
  /** A muted line between the legend and the cards. */
  line?: ReactNode;
  options: readonly ChoiceCard<T>[];
  /** The chosen value, or null while none is chosen: then no card is ticked. */
  value: T | null;
  onChange: (value: T) => void;
  /** One card a row, or two side by side (one a row wherever the set is narrower than 24rem: a phone, a narrow card). */
  columns?: 1 | 2;
  /** A muted line under the cards. */
  note?: ReactNode;
  /** What is wrong, under the cards. */
  error?: string | null;
  disabled?: boolean;
};

/** A card's own line as the row's description: the line, or each of its paragraphs on a line of its own; nothing for none. */
function cardNote(note: ChoiceCard<string>["note"]): ReactNode {
  if (typeof note === "string") return note || undefined;
  if (!note || note.length === 0) return undefined;
  return note.map((part, at) => (
    <span key={`${at}:${part}`} className={styles.notePart}>
      {part}
    </span>
  ));
}

/**
 * ONE OF A FEW, AS CARDS: a fieldset of the kit's round `OptionRow`s, each a
 * real radio with its whole row as the target, one or two a row, with a
 * legend, an optional line above, a note and an error below. A card may
 * carry a muted second line of its own (`note`, `OptionRow`'s description),
 * or several paragraphs of its own, and may be one that cannot be chosen
 * (`disabled`), drawn shut beside the others.
 *
 * Controlled: `value` and `onChange`. Nothing chosen ticks no card, and there
 * is no card for "none": a set that starts empty is chosen into, never back
 * out of.
 */
export default function ChoiceCards<T extends string>({
  name,
  legend,
  ariaLabel,
  line,
  options,
  value,
  onChange,
  columns = 1,
  note,
  error,
  disabled = false,
}: ChoiceCardsProps<T>) {
  const describedBy = [line ? `${name}-line` : "", note ? `${name}-note` : "", error ? `${name}-error` : ""].filter(Boolean).join(" ");
  return (
    <fieldset className={styles.set} aria-label={ariaLabel} aria-describedby={describedBy || undefined}>
      <legend className={styles.legend}>{legend}</legend>
      {line ? (
        <p id={`${name}-line`} className={styles.line}>
          {line}
        </p>
      ) : null}
      <div className={styles.frame}>
        <div className={styles.cards} data-columns={columns}>
          {options.map((option) => (
            <OptionRow
              key={option.value}
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              disabled={disabled || option.disabled === true}
              description={cardNote(option.note)}
            >
              {option.label}
            </OptionRow>
          ))}
        </div>
      </div>
      {note ? (
        <p id={`${name}-note`} className={styles.note}>
          {note}
        </p>
      ) : null}
      {error ? (
        <p id={`${name}-error`} className={styles.error}>
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

type TickCardsProps<T extends string> = Omit<ChoiceCardsProps<T>, "value" | "onChange"> & {
  /** The ticked values: none ticks no card. */
  value: readonly T[];
  /** The ticked values after a tick or an untick, in the order the cards are drawn. */
  onChange: (value: T[]) => void;
};

/**
 * ANY OF A FEW, AS CARDS: `ChoiceCards`' fieldset, legend, lines and layout,
 * with the kit's square `OptionRow` ticks, so any number of cards (none
 * included) can be ticked. Controlled: `value` and `onChange`.
 */
export function TickCards<T extends string>({
  name,
  legend,
  ariaLabel,
  line,
  options,
  value,
  onChange,
  columns = 1,
  note,
  error,
  disabled = false,
}: TickCardsProps<T>) {
  const describedBy = [line ? `${name}-line` : "", note ? `${name}-note` : "", error ? `${name}-error` : ""].filter(Boolean).join(" ");
  const toggle = (option: T, on: boolean) =>
    onChange(options.map((each) => each.value).filter((each) => (each === option ? on : value.includes(each))));
  return (
    <fieldset className={styles.set} aria-label={ariaLabel} aria-describedby={describedBy || undefined}>
      <legend className={styles.legend}>{legend}</legend>
      {line ? (
        <p id={`${name}-line`} className={styles.line}>
          {line}
        </p>
      ) : null}
      <div className={styles.frame}>
        <div className={styles.cards} data-columns={columns}>
          {options.map((option) => (
            <OptionRow
              key={option.value}
              type="checkbox"
              name={name}
              value={option.value}
              checked={value.includes(option.value)}
              onChange={(event) => toggle(option.value, event.currentTarget.checked)}
              disabled={disabled || option.disabled === true}
              description={cardNote(option.note)}
            >
              {option.label}
            </OptionRow>
          ))}
        </div>
      </div>
      {note ? (
        <p id={`${name}-note`} className={styles.note}>
          {note}
        </p>
      ) : null}
      {error ? (
        <p id={`${name}-error`} className={styles.error}>
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
