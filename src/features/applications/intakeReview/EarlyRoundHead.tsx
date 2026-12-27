import type { EarlyRoundLines } from "@/lib/applications/intakes/review/earlyRoundWords";
import styles from "./EarlyRoundHead.module.css";

/**
 * THE EARLY ROUND, NAMED, at the head of an intake's applications: its lines
 * as the server worked them out for a decider (`readEarlyRound`), the second
 * only while the intake takes rolling applications. A Server Component: it is
 * handed the words and nothing else.
 */
export default function EarlyRoundHead({ lines }: { lines: EarlyRoundLines }) {
  return (
    <div className={styles.head}>
      <p className={styles.line}>{lines.early}</p>
      {lines.rolling ? <p className={styles.line}>{lines.rolling}</p> : null}
    </div>
  );
}
