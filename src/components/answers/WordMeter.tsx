"use client";

import { useEffect, useRef, useState } from "react";
import { heldRange, wordMeterWords } from "@/lib/answers/wordRange";
import styles from "./WordMeter.module.css";

type Props = {
  /** What is in the box now. */
  text: string;
  minWords?: number | null;
  maxWords?: number | null;
  /**
   * The id of the count as a screen reader hears it. Give the box
   * `aria-describedby` this id, so the count is read when the box is reached.
   */
  id?: string;
  className?: string;
};

/** How long typing has to pause before the count is announced. */
export const ANNOUNCE_AFTER_MS = 1000;

/**
 * How many words are in a box, against the question's range.
 *
 * "180 words · at least 250, at most 1,000", and once within the range
 * "310 words ✓". The words come from `wordMeterWords`
 * (src/lib/answers/wordRange.ts), which counts as the server does, so the
 * meter never says an answer fits that the server then refuses.
 *
 * IT NEVER BLOCKS TYPING. It is drawn beside the box and only reads what is
 * in it: no limit is set on the box, and nothing is cut.
 *
 * IT ANNOUNCES POLITELY. A screen reader is told the count once typing has
 * paused for `ANNOUNCE_AFTER_MS`, not at every word, and is told nothing when
 * the page loads. The count is also kept in an element the box can point at
 * with `aria-describedby`. The bar and the line drawn on the screen are hidden
 * from a screen reader, which hears the same words with the tick said aloud.
 */
export default function WordMeter({ text, minWords, maxWords, id, className }: Props) {
  const range = { minWords, maxWords };
  const { count, fit, shown, spoken } = wordMeterWords(text, range);
  const { minWords: least, maxWords: most } = heldRange(range);

  // Nothing is announced until the count has changed since the page was drawn.
  const [announced, setAnnounced] = useState("");
  const drawnWith = useRef(spoken);
  const changed = useRef(false);
  useEffect(() => {
    if (!changed.current && spoken === drawnWith.current) return;
    changed.current = true;
    const timer = setTimeout(() => setAnnounced(spoken), ANNOUNCE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [spoken]);

  // The bar runs to the most allowed, or to the least asked for when there is no most.
  const top = most ?? least;
  const percent = (part: number, whole: number) => Math.round(Math.min(part / whole, 1) * 1000) / 10;
  const filled = top ? percent(count, top) : 0;
  const tick = least !== null && most !== null && least > 0 && least < most ? percent(least, most) : null;

  return (
    <div className={className ? `${styles.meter} ${className}` : styles.meter}>
      {top ? (
        <span className={styles.track} aria-hidden="true">
          <span className={styles.fill} data-fit={fit} style={{ width: `${filled}%` }} />
          {tick !== null ? <span className={styles.tick} style={{ left: `${tick}%` }} /> : null}
        </span>
      ) : null}
      <span className={styles.line} data-fit={fit} aria-hidden="true">
        {shown}
      </span>
      <span id={id} className="visually-hidden">
        {spoken}
      </span>
      <span className="visually-hidden" aria-live="polite" aria-atomic="true">
        {announced}
      </span>
    </div>
  );
}
