import type { ReactNode } from "react";
import styles from "./EmptyState.module.css";

type Props = {
  /** One sentence naming what isn't here yet: "No reports for this week yet". */
  title: string;
  /** An optional second line: what will appear here, and when. */
  body?: string;
  /**
   * An optional next step, ONLY when this reader can take it (a Button or a
   * link). Leave it out for a reader who can't: an empty list that offers an
   * action somebody isn't allowed to press is worse than one that offers none.
   */
  action?: ReactNode;
  /**
   * `page` (the default) stands in for a whole page or a page's main list,
   * with room round it. `card` is the same block, smaller, for an empty list
   * inside a card or a table's place. `line` is one quiet line where a list
   * would be, for a card whose heading already names the list: the sentence
   * and its second line run on as one paragraph, muted, at the start.
   */
  size?: "page" | "card" | "line";
};

/**
 * THE EMPTY STATE: what a list or a page says when there is nothing in it.
 *
 * It says what will appear and when, and offers a next step only if this
 * person can take it. Copy that only reports the absence ("No items") leaves
 * the reader guessing whether something is wrong, and copy that tells them
 * to do something only somebody else can do blames them for it.
 *
 * No card, no border, no icon: an empty surface reads as room to fill, not
 * as an error to decode.
 *
 * The title is a <p>, not a heading: these mount inside pages that already own
 * their heading order, and a stray h2/h3 per empty list breaks it.
 */
export default function EmptyState({ title, body, action, size = "page" }: Props) {
  if (size === "line") {
    return (
      <div className={`${styles.root} ${styles.line}`}>
        <p className={styles.lineText}>{body ? `${title} ${body}` : title}</p>
        {action && <div className={styles.action}>{action}</div>}
      </div>
    );
  }
  return (
    <div className={size === "card" ? `${styles.root} ${styles.card}` : styles.root}>
      <p className={styles.title}>{title}</p>
      {body && <p className={styles.body}>{body}</p>}
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
}
