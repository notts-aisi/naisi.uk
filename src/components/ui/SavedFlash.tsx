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
/**
 * A failed save, naming no cause. The default: the line beside a save cannot
 * know why it failed (a dropped connection, a refusal, a closed week), so it
 * says only that it did not save.
 */
export const NOT_SAVED_WORDS = "Not saved.";
/** For a caller that KNOWS the save failed because the network did. */
export const NOT_SAVED_CONNECTION_WORDS = "Not saved. Check your connection.";
/**
 * The sentence the screens that used this line before it took `errorWords`
 * have always shown. Each passes it, so each reads as it did; a screen moves
 * to `NOT_SAVED_WORDS`, or to words of its own, when it is next changed.
 */
export const LAST_CHANGE_NOT_STORED = "Couldn't save — your last change isn't stored.";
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
   * What a failed save says. `NOT_SAVED_WORDS` ("Not saved.") unless the
   * caller knows more: `NOT_SAVED_CONNECTION_WORDS` only when the failure
   * was the network, or the caller's own sentence when its route said why.
   */
  errorWords?: string;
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
 * 4:10pm" with a time, when it lands; "Not saved." when it did not (or the
 * caller's own words, which may say why), with "Try again" if the caller
 * can. The time, the words that say why and "Try again" are each the
 * caller's to ask for: a screen that asks for none reads as it always did.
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
export default function SavedFlash({ state, at, errorWords = NOT_SAVED_WORDS, onRetry }: Props) {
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
          <span className={styles.error}>{errorWords}</span>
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
