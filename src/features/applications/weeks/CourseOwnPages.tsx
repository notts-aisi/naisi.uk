import Link from "next/link";
import type { CourseOwnPagesCard } from "@/lib/courses/courseOwnPages/card";
import type { OlderCourseCard } from "@/lib/courses/courseOwnPages/paths";
import { COURSE_OWN_PAGES_WORDS as W } from "@/lib/courses/weekEditor/words/courseDetails";
import styles from "./weeks.module.css";
import own from "./weekSettings.module.css";

/**
 * "THE COURSE’S OWN PAGES", on an intake's Weeks tab under its Course pages
 * card, for an admin and the lead of an intake of the course that is not over
 * (`loadCourseOwnPages`): "These belong to the course, so a change shows in
 * every term of it.", then Course details with Edit into the editor; the
 * public page, the rubric for written answers, the routes and deadlines and
 * the predictions, each an admin's link to where it is changed today, and for
 * the lead the line that says an admin changes them for now. Nothing here
 * writes.
 */

const OLDER: ReadonlyArray<{ card: OlderCourseCard; name: string }> = [
  { card: "rubric", name: W.rubric },
  { card: "routes", name: W.routes },
  { card: "predictions", name: W.predictions },
];

function Row({ name, href, line = null }: { name: string; href: string | null; line?: string | null }) {
  return (
    <li className={own.documentRow}>
      <div className={own.reading}>
        <div className={own.readingText}>
          <p className={own.readingName}>{name}</p>
          {line && <p className={styles.muted}>{line}</p>}
        </div>
        {href && (
          <Link className={styles.button} href={href} aria-label={W.editLabel(name)}>
            {W.edit}
          </Link>
        )}
      </div>
    </li>
  );
}

export default function CourseOwnPages({ card }: { card: CourseOwnPagesCard }) {
  const { older } = card;
  return (
    <section className={styles.card} aria-labelledby="course-own-pages-title">
      <h2 id="course-own-pages-title" className={styles.subheading}>
        {W.title}
      </h2>
      <p className={styles.muted}>{W.belongToCourse}</p>
      <ul className={own.landed}>
        <Row name={W.details} href={card.detailsHref} />
        <Row name={W.publicPage} href={older?.publicPage ?? null} line={older ? null : W.publicPageByAdmin} />
        {OLDER.map(({ card: key, name }) => (
          <Row key={key} name={name} href={older?.cards[key] ?? null} />
        ))}
      </ul>
      {!older && <p className={styles.muted}>{W.theseByAdmin}</p>}
    </section>
  );
}
