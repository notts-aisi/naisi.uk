import Link from "next/link";
import { DESK_WORDS } from "@/lib/courses/coursework/deskWords";
import styles from "./desk.module.css";

/**
 * BY PERSON OR BY QUESTION, on an intake's course: the one switch both of its
 * reading views draw (one person's week, `DeskView`; one question across the
 * groups, `ByQuestionView`), with one set of words. The way being read is
 * marked as the page; the other is a link on the same side and week, drawn
 * only where there is one to open. A course of a combined form keeps its own
 * (`../ViewSwitch.tsx`).
 */
export default function ReadingSwitch({ current, personHref, questionHref }: { current: "person" | "question"; personHref: string | null; questionHref: string | null }) {
  const way = (which: "person" | "question", label: string, href: string | null) =>
    which === current ? (
      <span className={styles.switchLink} aria-current="page">
        {label}
      </span>
    ) : (
      href && (
        <Link href={href} className={styles.switchLink}>
          {label}
        </Link>
      )
    );
  return (
    <nav className={styles.switch} aria-label={`${DESK_WORDS.byPerson}, ${DESK_WORDS.byQuestion}`}>
      {way("person", DESK_WORDS.byPerson, personHref)}
      {way("question", DESK_WORDS.byQuestion, questionHref)}
    </nav>
  );
}
