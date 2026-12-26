"use client";

import { useEffect, useState } from "react";
import { londonClockLabel } from "@/lib/courses/londonLabels";
import Button from "./Button";
import styles from "./SavedFlash.module.css";

export type SaveState = "idle" | "saving" | "saved" | "error";

// 120ms in / 1400ms hold / 200ms out. The in/out halves are CSS (and collapse
// under reduced motion); the hold is here because it is read time, not motion.
const IN_MS = 120;
const HOLD_MS = 1400;
const OUT_MS = 200;

export const SAVING_WORDS = "Saving…";
export const SAVED_WORDS = "Saved";
export const NOT_SAVED_WORDS = "Not saved. Check your connection.";
export const TRY_AGAIN_WORDS = "Try again";

/** "Saved 4:10pm", read in London; "Saved" when there is no usable time. */
export function savedWords(at?: Date | number | null): string {
  if (at === null || at === undefined) return SAVED_WORDS;
  const when = at instanceof Date ? at : new Date(at);
  return Number.isNaN(when.getTime()) ? SAVED_WORDS : `${SAVED_WORDS} ${londonClockLabel(when)}`;
}

type Props = {
  state: SaveState;
  /**
   * When the save landed. Given, the line reads "Saved 4:10pm" and stays
   * beside what was saved, because a time is worth reading later. Without
   * it, "Saved" shows for a moment and goes.
   */
  at?: Date | number | null;
  /**
   * Given, a save that failed offers "Try again" beside its words, so the
   * same line says what went wrong and what to do.
   */
  onRetry?: () => void;
};

/**
 * SAVING, ONE WAY: the line beside what was saved. It never covers the page.
 *
 * Inline feedback for keep-working saves: check-offs, ratings, autosave, a
 * field that saves itself. "Saving…" while it goes; "Saved", or "Saved
 * 4:10pm" with a time, when it lands; "Not saved. Check your connection."
 * when it did not, with "Try again" if the caller can.
 *
 * The parent owns `state` as the save *result* and may leave it at "saved"
 * indefinitely; without a time the flash owns its own lifetime and returns to
 * visually idle on an internal timer. A fresh flash therefore needs the state
 * to leave "saved" and come back (idle → saving → saved), which is what every
 * real save cycle does.
 *
 * Errors persist until the parent clears them, since the reader needs to know
 * the change didn't land.
 */
export default function SavedFlash({ state, at, onRetry }: Props) {
  const [phase, setPhase] = useState<"in" | "out" | "gone">("gone");

  useEffect(() => {
    if (state !== "saved") return;
    // Deliberate set-state-in-effect (same pattern as AppShell's sign-in
    // entrance): the flash starts on the transition into "saved", and there is
    // no event to hang it off — the parent's state change is the event.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPhase("in");
    const out = window.setTimeout(() => setPhase("out"), IN_MS + HOLD_MS);
    const gone = window.setTimeout(() => setPhase("gone"), IN_MS + HOLD_MS + OUT_MS);
    return () => {
      window.clearTimeout(out);
      window.clearTimeout(gone);
    };
  }, [state]);

  const words = savedWords(at);
  // A time keeps the line: it is a fact about the page, not a flash.
  const stays = words !== SAVED_WORDS;
  const showSaved = state === "saved" && (stays || phase !== "gone");
  const leaving = !stays && phase === "out";

  return (
    <span className={styles.root} role="status" aria-live="polite">
      {state === "saving" && <span className={styles.saving}>{SAVING_WORDS}</span>}
      {showSaved && (
        <span className={leaving ? `${styles.saved} ${styles.leaving}` : styles.saved}>
          <span className={styles.check} aria-hidden="true">
            ✓
          </span>
          {words}
        </span>
      )}
      {state === "error" && (
        <>
          <span className={styles.error}>{NOT_SAVED_WORDS}</span>
          {onRetry && (
            <Button type="button" variant="secondary" size="sm" className={styles.retry} onClick={onRetry}>
              {TRY_AGAIN_WORDS}
            </Button>
          )}
        </>
      )}
    </span>
  );
}
