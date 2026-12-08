import ProgrammeHero from "@/features/programmes/ProgrammeHero";
import Section from "@/features/programmes/Section";
import shared from "@/features/programmes/programme.module.css";
import type { PublicPerCourseTerm } from "@/lib/applications/intakes/public";
import IntakeCards from "./IntakeCards";

/**
 * `/courses` WHEN THE PUBLIC TERM IS ONE WHOSE COURSES EACH TAKE THEIR OWN
 * APPLICATIONS: a heading, one sentence, and one card for each course shown
 * on the term, read from its records. Each card is a link to the course's own
 * page (`IntakeCards`). A Server Component.
 */
export default function CoursesListPage({ term }: { term: PublicPerCourseTerm }) {
  return (
    <>
      <ProgrammeHero>
        {term.label ? <p className={`meta ${shared.heroEyebrow}`}>{term.label}</p> : null}
        <h1 className={shared.pageTitle}>Courses</h1>
        <p className={shared.pageLede}>
          Small groups on campus, run by students. Each course has its own application, and the
          general questions carry over if you apply for more than one.
        </p>
      </ProgrammeHero>
      <Section rule={false} labelledBy="courses-this-term">
        <h2 id="courses-this-term" className="visually-hidden">
          The courses this term
        </h2>
        <IntakeCards intakes={term.intakes} />
      </Section>
    </>
  );
}
