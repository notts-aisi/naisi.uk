"use client";

import { useId, type ReactNode } from "react";
import styles from "./EditorAddLine.module.css";

/**
 * THE EDITOR'S ADD LINE, ONCE: the place between two blocks (or at a foot,
 * or between two cards) where something can be added.
 *
 *  - Closed, between two blocks: only the space between them. Pointed at, or
 *    with the focus on its press, a line across and a round "+" on it, named
 *    to assistive technology by `label`. On a screen with no pointer that
 *    hovers, the "+" is always shown.
 *  - At a foot (`footLabel`, "Add to section N"): always there, the press
 *    with its words on the line, so adding is easy to find.
 *  - `shown`: the "+" drawn at rest too (an empty page, where it is the only
 *    place).
 *  - Open (`open`, the menu as `children`): the menu floats over the page
 *    under the line; nothing under it moves.
 *  - `notes`: lines under the press (a limit that is near; something taken
 *    out here).
 *
 * `EditorAddLineNote`: where something was taken out, one calm line and its
 * press; where the press cannot do anything (`off`), it is drawn off with
 * the reason beside it, and still reached by the keyboard with the reason
 * read with it.
 *
 * `at` is where it sits: "between" two blocks, a "foot", or a "gap" between
 * two cards, where it takes none of the page's room. The caller handles the
 * press (`onPress`) and whether it is `disabled`.
 */
export function EditorAddLine({
  at,
  label,
  footLabel = null,
  shown = false,
  open,
  disabled = false,
  controls,
  onPress,
  notes = null,
  children = null,
}: {
  at: "between" | "foot" | "gap";
  label: string;
  footLabel?: string | null;
  shown?: boolean;
  open: boolean;
  disabled?: boolean;
  controls: string;
  onPress: () => void;
  notes?: ReactNode;
  children?: ReactNode;
}) {
  const plus = (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
  return (
    // A foot with no words of its own (the foot of the blocks at a week's top) is drawn as the space between two blocks is.
    <div className={`${styles.line} ${at === "gap" ? styles.gap : ""} ${footLabel ? styles.foot : ""} ${shown || open ? styles.shown : ""}`}>
      <div className={styles.row}>
        <span className={styles.rule} aria-hidden="true" />
        {footLabel ? (
          <button type="button" className={styles.pill} aria-expanded={open} aria-controls={open ? controls : undefined} disabled={disabled} onClick={onPress}>
            {plus}
            <span>{footLabel}</span>
          </button>
        ) : (
          <button
            type="button"
            className={styles.plus}
            aria-label={label}
            aria-expanded={open}
            aria-controls={open ? controls : undefined}
            disabled={disabled}
            onClick={onPress}
          >
            {plus}
          </button>
        )}
        {children}
      </div>
      {notes && <div className={styles.notes}>{notes}</div>}
    </div>
  );
}

/** Where something was taken out: one calm line, and its press, off with its reason beside it when it can do nothing. */
export function EditorAddLineNote({
  id,
  words,
  action = null,
}: {
  id: string;
  words: string;
  action?: { label: string; off: string | null; onPress: () => void } | null;
}) {
  const reasonId = useId();
  return (
    <div id={id} className={styles.taken} role="status">
      <p className={styles.takenWords}>{words}</p>
      {action && (
        <div className={styles.takenPress}>
          <button
            type="button"
            className={styles.back}
            aria-disabled={action.off ? true : undefined}
            aria-describedby={action.off ? reasonId : undefined}
            onClick={action.off ? undefined : action.onPress}
          >
            {action.label}
          </button>
          {action.off && (
            <p id={reasonId} className={styles.backOff}>
              {action.off}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
