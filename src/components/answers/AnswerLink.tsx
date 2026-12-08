import { answerLinkHref } from "@/lib/answers/answerLink";
import styles from "./AnswerLink.module.css";

type Props = {
  /** The answer as the applicant typed it. */
  text: string;
  className?: string;
};

/**
 * A link an applicant gave, as an answer to a question that asks for one.
 *
 * The text is always shown as text, exactly as it was typed: it is never made
 * into a link itself. Beside it sits a separate Open button, drawn only when
 * `answerLinkHref` (src/lib/answers/answerLink.ts) reads the text as an
 * `http:` or `https:` address, and it goes to the address that function
 * returns. Anything else is the text alone.
 *
 * The button opens a new tab, which is given no way back into the page that
 * opened it (`noopener`), and the address earns nothing from being linked
 * from here (`nofollow`).
 */
export default function AnswerLink({ text, className }: Props) {
  const href = answerLinkHref(text);
  return (
    <div className={className ? `${styles.link} ${className}` : styles.link}>
      <span className={styles.address}>{text}</span>
      {href ? (
        <a href={href} target="_blank" rel="noopener nofollow" className={styles.open}>
          Open
          <span className="visually-hidden"> this link (opens in a new tab)</span>
          <span aria-hidden="true"> ↗</span>
        </a>
      ) : null}
    </div>
  );
}
