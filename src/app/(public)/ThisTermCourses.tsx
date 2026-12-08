import Link from "next/link";
import IntakeCards from "@/features/courses/perCourse/IntakeCards";
import type { PublicPerCourseTerm } from "@/lib/applications/intakes/public";
import ArrowIcon from "./ArrowIcon";
import { THIS_TERM_ID, programmesInWords } from "./homeWords";
import styles from "./landing.module.css";

/**
 * "THIS TERM" WHEN THE PUBLIC TERM IS ONE WHOSE COURSES EACH TAKE THEIR OWN
 * APPLICATIONS: the term's name, a sentence counting what it holds, and the
 * same cards `/courses` draws, one for each course shown. The combined form's
 * own block (`ThisTerm`) is not drawn then. Every word is read from the term;
 * none is about any one course. A Server Component.
 */
export default function ThisTermCourses({ term }: { term: PublicPerCourseTerm }) {
  const what = programmesInWords(term.intakes);
  return (
    <section id={THIS_TERM_ID} className={`${styles.section} ${styles.sectionFirst}`}>
      <div className="container">
        <div className={styles.head}>
          <div className={styles.headWords}>
            {term.label ? <p className={`meta ${styles.eyebrow} ${styles.eyebrowLive}`}>{term.label}</p> : null}
            <h2 className={styles.title}>This term.</h2>
            {what ? <p className={styles.lede}>We’re running {what}.</p> : null}
          </div>
          <Link href="/courses" className={`${styles.button} ${styles.outline}`}>
            <span>See all courses</span>
            <ArrowIcon />
          </Link>
        </div>
        <IntakeCards intakes={term.intakes} />
      </div>
    </section>
  );
}
