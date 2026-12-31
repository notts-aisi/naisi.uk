import Link from "next/link";
import Card from "@/components/ui/Card";
import type { WorkToRead as WorkToReadView } from "@/lib/courses/coursework/gridLoad";
import { HOME_CHANGED, HOME_SENT_LATE, HOME_TO_READ, START_READING, WORK_TO_READ } from "@/lib/courses/coursework/gridWords";
import home from "./IntakeHome.module.css";
import styles from "./WorkToRead.module.css";

/**
 * HOME'S "WORK TO READ" on an intake, once a week is on the reading list:
 * how much of that week waits to be read, how much was sent late and how
 * much changed, with the line of how much is read already, and "Start
 * reading", which opens the reading view where the Coursework tab's own
 * "Start reading" does. Worked out by the grid's own loader
 * (`loadWorkToRead`): nothing here decides a piece's state.
 */
export default function WorkToRead({ card }: { card: WorkToReadView }) {
  const numbers = [
    { key: "to-read", value: card.toRead, words: HOME_TO_READ },
    { key: "late", value: card.late, words: HOME_SENT_LATE },
    { key: "changed", value: card.changed, words: HOME_CHANGED },
  ];
  return (
    <Card as="section" padding="md" className={home.card} aria-labelledby="work-to-read">
      <div className={home.cardHead}>
        <h2 id="work-to-read" className={home.cardTitle}>
          {WORK_TO_READ}
        </h2>
        {card.startHref && (
          <Link href={card.startHref} className={styles.start}>
            {START_READING}
          </Link>
        )}
      </div>
      <ul className={styles.numbers}>
        {numbers.map((number) => (
          <li key={number.key} className={styles.number}>
            <span className={styles.value}>{number.value}</span> <span className={styles.words}>{number.words}</span>
          </li>
        ))}
      </ul>
      <p className={styles.line}>{card.line}</p>
    </Card>
  );
}
