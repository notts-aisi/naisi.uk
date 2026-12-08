import { Fragment } from "react";
import { answerBlocks, type AnswerRun } from "@/lib/answers/answerText";
import styles from "./AnswerText.module.css";

type Props = {
  /** The answer as the applicant typed it. */
  text: string;
  className?: string;
};

/** A line's runs: plain text as a text node, bold text as a text node inside `<strong>`. */
function Runs({ runs }: { runs: readonly AnswerRun[] }) {
  return (
    <>
      {runs.map((run, at) =>
        run.bold ? <strong key={at}>{run.text}</strong> : <Fragment key={at}>{run.text}</Fragment>,
      )}
    </>
  );
}

/**
 * An applicant's answer, as plain text with bullets and bold.
 *
 * `answerBlocks` (src/lib/answers/answerText.ts) reads the text into
 * paragraphs, bullet lists and runs of plain and bold text, and this draws
 * them: a paragraph as `<p>`, a list as `<ul>`, bold as `<strong>`, and every
 * character the applicant typed as a React text node, which React escapes.
 * Nothing is set as HTML, nothing becomes a link, and nothing is drawn as
 * maths. `tests/answers-markup-boundary.test.mjs` holds that this file and
 * everything it imports never reach the maths renderer.
 *
 * It sits beside `MemberText` (src/components/ui/MemberText.tsx) and keeps its
 * look: white space and line breaks as typed, a long word wrapped wherever it
 * has to be, the same colour and line height.
 */
export default function AnswerText({ text, className }: Props) {
  return (
    <div className={className ? `${styles.text} ${className}` : styles.text}>
      {answerBlocks(text).map((block, at) =>
        block.kind === "paragraph" ? (
          <p key={at} className={styles.paragraph}>
            <Runs runs={block.runs} />
          </p>
        ) : (
          <ul key={at} className={styles.bullets}>
            {block.items.map((item, index) => (
              <li key={index} className={styles.item}>
                <Runs runs={item} />
              </li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}
