import TestimonialDrift from "@/features/testimonials/TestimonialDrift";
import shared from "@/features/programmes/programme.module.css";
import { PUBLIC_HEADING } from "@/lib/testimonials/words";
import { keptTestimonials } from "./keptReads";
import styles from "./perCourse.module.css";

/**
 * "FROM PAST FELLOWS": the drifting row of what earlier fellows said about a
 * course, between the three cards and the questions on a course's page.
 *
 * It is only ever reached for a course the page has already found PUBLISHED
 * and is drawing (that is where it sits, after the page stopped for a course
 * that is not there), which is what the testimonials read relies on: it does
 * not decide that a course is public. It is drawn on a course people can apply
 * to and not on one joined by invitation, whose page has no such row.
 *
 * With no published testimonial it renders nothing: no heading, no band, no
 * spacing, and the page is as it was. The row runs edge to edge (the board's
 * viewport), under a heading set like the page's other sections'.
 *
 * The row is a client component and is handed the fields it draws, never a
 * document.
 */
export default async function PastFellows({ courseId }: { courseId: string }) {
  const found = await keptTestimonials(courseId);
  if (found.length === 0) return null;
  const items = found.map((one) => ({
    quote: one.quote,
    who: one.who,
    meta: one.meta,
    links: one.links.map((link) => ({ label: link.label, href: link.href })),
  }));
  return (
    <section
      aria-labelledby="past-fellows-heading"
      className={`${shared.section} ${shared.rule} ${styles.fellows}`}
    >
      <div className="container">
        <h2 id="past-fellows-heading" className={`${shared.title} ${styles.fellowsHead}`}>
          {PUBLIC_HEADING}
        </h2>
      </div>
      <TestimonialDrift items={items} />
    </section>
  );
}
