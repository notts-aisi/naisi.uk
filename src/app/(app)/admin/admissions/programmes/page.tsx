import Link from "next/link";
import { Chip } from "@/features/applications/editor/controls";
import shared from "@/features/applications/editor/editor.module.css";
import home from "@/features/applications/editor/FormHome.module.css";
import styles from "@/features/applications/editor/ProgrammesList.module.css";
import ApplicationsRoot from "@/features/applications/kit/ApplicationsRoot";
import kit from "@/features/applications/kit/kit.module.css";
import IntakeCards from "@/features/applications/intakeHome/IntakeCards";
import MakeTermButton from "@/features/courses/MakeTermButton";
import termStyles from "@/features/courses/courseAdmin.module.css";
import { canRunTerm } from "@/lib/applications/access";
import { listPerCourseTerms, type TermListing } from "@/lib/applications/intakes/adminLoad";
import { coursesReaderOf, loadIntakeCards, type CoursesReader, type IntakeCardsTerm } from "@/lib/applications/intakes/home/courses";
import {
  loadProgrammesList,
  type ProgrammeCard,
  type ProgrammesList,
  type TermEntry,
} from "@/lib/applications/programmes/list";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * COURSES: this term's intakes as cards, for a term whose courses each take
 * their own applications (`loadIntakeCards`: an admin every intake, a lead
 * the ones they lead, a reviewer the ones they review, each card opening the
 * intake's home or the reviewer's queue); then every programme of a combined
 * form that is not over that this reader may open, a section a term, drawn as
 * it always was; then the terms that are over.
 *
 * Behind the admissions tree's gate, and asked of it again here. What is
 * listed is decided on the server (`loadProgrammesList`): an admin every
 * programme, a lead the programmes they lead, a reviewer the ones they
 * review, and nothing anybody could not already open from the term's page.
 * Somebody the gate admits who is on no form sees the area's own empty
 * state, the one the list of forms draws.
 *
 * Each card has one first button: the programme's Overview for an admin and
 * its lead, and its applications for a reviewer, in the words the term's
 * page uses for them. "Review 3" sits beside the first for a lead with
 * applications waiting for them.
 */
export default async function ProgrammesPage() {
  const user = await requireAdmissionsPage();
  const db = getAdminDb();
  const list: ProgrammesList = db
    ? await loadProgrammesList(db, user)
    : { terms: [], earlier: [], reader: "none", anyForm: false };
  const admin = canRunTerm(user);
  // The terms whose courses each take their own applications, for an admin
  // alone: they have no programmes of their own on this page, and a lead or a
  // reviewer reads nothing of them here.
  const courseTerms: TermListing[] = db && admin ? await listPerCourseTerms(db) : [];
  // This term's intakes, for whoever has a role on one, asked at the point of use.
  const intakeTerms: IntakeCardsTerm[] = db ? await loadIntakeCards(db, user) : [];
  // The area's empty state is for somebody who may see no form and no intake at all.
  const nothing = !list.anyForm && intakeTerms.length === 0;
  // The opening line is for what the reader leads or reviews on a combined form and on this term's intakes alike.
  const reader = coursesReaderOf(list.reader, intakeTerms, admin);

  return (
    <ApplicationsRoot className={shared.page}>
      <header className={shared.head}>
        <div className={shared.headMain}>
          <div className={shared.titleRow}>
            <h1 className={shared.title}>Courses</h1>
          </div>
          {reader !== "none" && <p className={shared.lede}>{LEDE[reader]}</p>}
        </div>
        {admin && (
          <div className={shared.headActions}>
            <MakeTermButton />
          </div>
        )}
      </header>

      {courseTerms.length > 0 && (
        <section className={`${shared.card} ${styles.termsByCourse}`} aria-label="Terms by course">
          <h2 className={shared.cardTitle}>Terms by course</h2>
          <p className={shared.cardNote}>Each course in these terms takes its own applications.</p>
          <ul className={termStyles.termList}>
            {courseTerms.map((term) => (
              <li key={term.id} className={termStyles.termRow}>
                <Link href={`/admin/admissions/forms/${encodeURIComponent(term.id)}`} className={styles.termLink}>
                  {term.label}
                </Link>
                <span className={termStyles.quietNote}>
                  {term.intakeCount === 1 ? "1 course" : `${term.intakeCount} courses`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <IntakeCards terms={intakeTerms} />

      {nothing ? (
        <section className={`${shared.card} ${shared.empty}`}>
          <h2 className={shared.cardTitle}>
            {admin ? "No application forms yet" : "You are not on an application form at the moment"}
          </h2>
          <p className={shared.cardNote}>
            {admin
              ? "Make one for the term, add its programmes, then write their questions."
              : "When an admin names you a programme’s lead or one of its reviewers, its form is listed here."}
          </p>
        </section>
      ) : (
        <>
          {list.terms.map((term) => (
            <TermSection key={term.id} term={term} />
          ))}
          {(admin || list.earlier.length > 0) && <EarlierTerms terms={list.earlier} />}
        </>
      )}
    </ApplicationsRoot>
  );
}

const LEDE: Record<CoursesReader, string> = {
  admin:
    "Every course of a term that isn’t over. Open one to run it: its groups, weeks, people and settings are all inside.",
  lead: "The courses you lead. Open one to run it.",
  reviewer: "The courses you review. Open one to read its applications.",
  both: "The courses you lead or review.",
  none: "",
};

const STAGE_TONE: Record<TermEntry["stage"], "neutral" | "accent" | "live"> = {
  "Not open yet": "neutral",
  "Taking applications": "accent",
  Deciding: "accent",
  Starting: "neutral",
  Running: "live",
};

function TermSection({ term }: { term: TermEntry }) {
  return (
    <section className={styles.term} aria-label={term.label}>
      <div className={styles.termHead}>
        <h2 className={styles.termName}>{term.label}</h2>
        <Chip tone={STAGE_TONE[term.stage]}>{term.stage}</Chip>
      </div>
      <div className={styles.termLine}>
        <p>{term.line}</p>
        <Link href={term.href} className={styles.termLink}>
          {term.pageLabel}
        </Link>
      </div>
      <div className={home.grid}>
        {term.programmes.map((programme) => (
          <Card key={programme.id} programme={programme} />
        ))}
      </div>
    </section>
  );
}

function Card({ programme }: { programme: ProgrammeCard }) {
  return (
    <section className={home.programme} aria-label={programme.shortName}>
      <div className={kit.mono}>{programme.kindWord}</div>
      <h3 className={home.programmeName}>{programme.shortName}</h3>
      <p className={home.programmeNote}>{programme.lead}</p>
      {programme.line && <p className={styles.cardLine}>{programme.line}</p>}
      {programme.needsYou && <p className={styles.needsYou}>{programme.needsYou}</p>}
      <div className={styles.cardFoot}>
        <Link href={programme.open.href} className={kit.primary}>
          {programme.open.label}
        </Link>
        {programme.review && (
          <Link href={programme.review.href} className={shared.btn}>
            {programme.review.label}
          </Link>
        )}
      </div>
    </section>
  );
}

function EarlierTerms({ terms }: { terms: ProgrammesList["earlier"] }) {
  return (
    <section className={`${shared.card} ${styles.earlier}`} aria-label="Earlier terms">
      <div className={styles.earlierHead}>
        <h2 className={shared.cardTitle}>Earlier terms</h2>
        {terms.length === 0 && <Chip>None yet</Chip>}
      </div>
      <p className={shared.cardNote}>
        A term moves here once its last session is over, and its programmes leave the menu then. Everything in it stays.
      </p>
      {terms.length > 0 && (
        <ul className={styles.earlierList}>
          {terms.map((term) => (
            <li key={term.id}>
              <Link href={term.href} className={styles.termLink}>
                {term.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
