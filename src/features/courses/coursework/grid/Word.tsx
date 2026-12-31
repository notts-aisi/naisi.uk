import type { GridCell } from "@/lib/courses/coursework/gridLoad";
import type { WeekWord } from "@/lib/courses/coursework/pieceState";
import styles from "./grid.module.css";

/** Each word's look: the words carry the meaning, the colour only repeats it. */
const WORD_CLASS: Record<WeekWord, string> = {
  sent: styles.sent,
  late: styles.late,
  changed: styles.changed,
  read: styles.read,
  started: styles.plain,
  "not-started": styles.plain,
  "asked-again": styles.askedAgain,
  "new-version": styles.newVersion,
};

/** One week's word, as the server worded it, with a tick before Read. */
export default function Word({ cell }: { cell: Pick<GridCell, "word" | "label"> }) {
  if (!cell.word || !cell.label) return null;
  return (
    <span className={WORD_CLASS[cell.word]}>
      {cell.word === "read" && (
        <svg className={styles.tick} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          <path d="M5 12l5 5L20 7" />
        </svg>
      )}
      {cell.label}
    </span>
  );
}
