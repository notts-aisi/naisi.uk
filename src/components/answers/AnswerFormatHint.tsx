import { ANSWER_FORMAT_EXAMPLES, ANSWER_FORMAT_HINT } from "@/lib/answers/hints";
import styles from "./AnswerFormatHint.module.css";

/**
 * The line beside a long-answer box that says how the answer will be drawn:
 * the two marks as they are typed, then the sentence. The two marks are for
 * the eye; a screen reader hears the sentence, which says the same.
 *
 * Give the box `aria-describedby` this line's `id` so the sentence is read
 * when the box is reached.
 */
export default function AnswerFormatHint({ id }: { id?: string }) {
  return (
    <p id={id} className={styles.hint}>
      <span className={styles.examples} aria-hidden="true">
        <code className={styles.example}>{ANSWER_FORMAT_EXAMPLES.bullet}</code>
        <code className={styles.example}>{ANSWER_FORMAT_EXAMPLES.bold}</code>
      </span>
      <span>{ANSWER_FORMAT_HINT}</span>
    </p>
  );
}
