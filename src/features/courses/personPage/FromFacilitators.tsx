import MemberText from "@/components/ui/MemberText";
import LinePress from "@/features/applications/intakeHome/LinePress";
import type { FromFacilitatorsView } from "@/lib/courses/personPage/model";
import styles from "./FromFacilitators.module.css";

/**
 * "FROM FACILITATORS" ON ONE PERSON'S PANEL AND PAGE, drawn from the words the
 * server worked out (`fromFacilitatorsOf`): how many notes; after a second
 * "Hadn’t done the reading", the prompt with "Mark as spoken to", or who
 * spoke to them and when with "Undo" and that another such note asks again;
 * each note, newest first, with who wrote it; and who reads them. A server
 * component: only the two presses run in the browser (`LinePress`), each
 * sending to the route the server named and drawing the page again.
 */
export default function FromFacilitators({ card, id, heading }: { card: FromFacilitatorsView; id: string; heading: "h2" | "h3" }) {
  const Heading = heading;
  return (
    <section className={styles.card} aria-labelledby={id}>
      <div className={styles.head}>
        <Heading id={id} className={styles.title}>
          {card.title}
        </Heading>
        <span className={styles.count}>{card.count}</span>
      </div>

      {card.prompt ? (
        <div className={styles.prompt}>
          <p className={styles.promptLine}>{card.prompt}</p>
          <div className={styles.actions}>
            <LinePress label={card.press.mark} busyLabel={card.press.saving} failed={card.press.failed} action={card.action} method="POST" variant="secondary" className={styles.mark} />
          </div>
        </div>
      ) : null}

      {card.spoken ? (
        <div className={styles.spokenBlock}>
          <div className={styles.spoken}>
            <p className={styles.spokenLine}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12l5 5L20 7" />
              </svg>
              {card.spoken.line}
            </p>
            {card.spoken.at ? (
              <LinePress
                label={card.press.undo}
                busyLabel={card.press.saving}
                failed={card.press.failed}
                action={card.action}
                method="DELETE"
                body={{ at: card.spoken.at }}
                className={styles.undo}
              />
            ) : null}
          </div>
          <p className={styles.quiet}>{card.spoken.again}</p>
        </div>
      ) : null}

      <ul className={styles.notes}>
        {card.notes.map((note) => (
          <li key={note.key} className={styles.note}>
            <p className={styles.when}>{note.when}</p>
            <p className={styles.kinds}>{note.kinds}</p>
            {note.note ? <MemberText text={note.note} className={styles.text} /> : null}
            <p className={styles.by}>{note.by}</p>
          </li>
        ))}
      </ul>

      <p className={styles.quiet}>{card.foot}</p>
    </section>
  );
}
