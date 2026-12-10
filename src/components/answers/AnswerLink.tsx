import { answerLinks, type AnswerLinkLine } from "@/lib/answers/answerLink";
import styles from "./AnswerLink.module.css";

type Props = {
  /** The answer as the applicant typed it. */
  text: string;
  className?: string;
  /** Per-course applications: an address that does not start `https://` is drawn as text, with no button. */
  httpsOnly?: boolean;
};

/**
 * An answer to a question that asks for a link, or for a few.
 *
 * `answerLinks` (src/lib/answers/answerLink.ts) says how it is drawn. An
 * answer that is nothing but addresses, five at most, is one line per
 * address; anything else is the text alone. Every address is always shown as
 * text, exactly as it was typed, and is never made into a link itself. Beside
 * an address sits a separate button, "Open docs.google.com", drawn only when
 * the function found somewhere for it to go, and naming the site it goes to.
 *
 * The button opens a new tab, which is given no way back into the page that
 * opened it (`noopener`), is sent no address of the page (`noreferrer`), and
 * earns the address nothing from being linked from here (`nofollow`).
 */
export default function AnswerLink({ text, className, httpsOnly = false }: Props) {
  const read = answerLinks(text, { httpsOnly });
  const lines: AnswerLinkLine[] = read.kind === "text" ? [{ text: read.text, target: null }] : read.lines;
  return (
    <div className={className ? `${styles.links} ${className}` : styles.links}>
      {lines.map((line, at) => (
        <div key={at} className={styles.link}>
          <span className={styles.address}>{line.text}</span>
          {line.target ? (
            <a href={line.target.href} target="_blank" rel="noopener noreferrer nofollow" className={styles.open}>
              {`Open ${line.target.host}`}
              <span className="visually-hidden"> (opens in a new tab)</span>
              <span aria-hidden="true"> ↗</span>
            </a>
          ) : null}
        </div>
      ))}
    </div>
  );
}
