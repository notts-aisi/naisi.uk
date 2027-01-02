import Link from "next/link";
import Card from "@/components/ui/Card";
import Chip from "@/components/ui/Chip";
import ReadOnlyAnswers from "@/features/applications/applyIntake/ReadOnlyAnswers";
import { facilitatorApplicationPath, facilitatorsViewPath, reviewTabPath } from "@/lib/courses/facilitating/application";
import type { FacilitatorApplicationView, WhereAndWhen } from "@/lib/courses/facilitating/applicationRead";
import * as D from "@/lib/courses/facilitating/decideWords";
import FacilitatorDecidePanel, { FacilitatorEmailAgain } from "./FacilitatorDecidePanel";
import styles from "./facilitatorDecide.module.css";

/**
 * ONE SENT APPLICATION TO FACILITATE, as its staff read it: the way back (to
 * the facilitators, or for a reviewer to Review), the person's name with "To decide" until it is decided,
 * when they applied, where it stands among those still to decide with
 * "Next", "About them" (what they study and whether they have done the
 * course; and, for a decider alone, their main campus, when they are free
 * and which groups they can make), "Their answers", and "Your decision" for
 * a decider. A reviewer is handed no main campus, week or groups, so neither
 * row is drawn for them. Once decided, under "Decision", the line saying what, by whom and when
 * (an offer to co-facilitate says who offered it, and to a decider what they answered),
 * and no panel; under it, while its email has not gone, the line saying so
 * to every reader, and for a decider "Send the email again". For a decider,
 * an undecided one whose person already facilitates the course reads
 * "Already a facilitator" and says so where the panel would be, with no
 * choices.
 *
 * Every fact was chosen on the server for the caller's role
 * (`readFacilitatorApplicationForStaff`); nothing here reads anything. A
 * Server Component: only the panel is the browser's.
 */
/** Where and when they can be, when the server handed it (a decider's alone), or null. */
function whereAndWhenIn(about: FacilitatorApplicationView["about"]): WhereAndWhen | null {
  return "mainCampus" in about ? about : null;
}

export default function FacilitatorApplicationScreen({ view }: { view: FacilitatorApplicationView }) {
  const where = whereAndWhenIn(view.about);
  const rows: { label: string; value: string; line?: string | null }[] = [
    { label: D.STUDYING, value: view.about.studying },
    { label: D.DONE_THIS_COURSE, value: view.about.done ? D.YES : D.NO },
    ...(where ? [{ label: D.MAIN_CAMPUS, value: where.mainCampus }] : []),
  ];
  return (
    <div className={styles.page}>
      {view.backTo === "review" ? (
        <Link href={reviewTabPath(view.termId, view.intakeId)} className={styles.back}>
          {D.BACK_TO_REVIEW}
        </Link>
      ) : (
        <Link href={facilitatorsViewPath(view.termId, view.intakeId)} className={styles.back}>
          {D.BACK_TO_FACILITATORS}
        </Link>
      )}
      <div className={styles.head}>
        <div className={styles.who}>
          <h2 className={styles.name}>{view.name}</h2>
          {view.decided ? null : view.already ? <Chip tone="neutral">{D.ALREADY_A_FACILITATOR}</Chip> : <Chip tone="warning">{D.TO_DECIDE}</Chip>}
          <span className={styles.quiet}>{view.appliedOn}</span>
        </div>
        {view.walk.line || view.walk.nextUid ? (
          <div className={styles.walk}>
            {view.walk.line ? <span className={styles.quiet}>{view.walk.line}</span> : null}
            {view.walk.nextUid ? (
              <Link href={facilitatorApplicationPath(view.termId, view.intakeId, view.walk.nextUid)} className={styles.next}>
                {D.NEXT}
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className={styles.split}>
        <div className={styles.main}>
          <Card padding="lg" as="section" className={styles.card}>
            <h2 className={styles.cardTitle}>{D.ABOUT_THEM}</h2>
            <dl className={styles.facts}>
              {rows.map((row) => (
                <div key={row.label} className={styles.fact}>
                  <dt>{row.label}</dt>
                  <dd>{row.value}</dd>
                </div>
              ))}
              {where ? (
                <div className={styles.fact}>
                  <dt>{D.WHEN_THEYRE_FREE}</dt>
                  <dd>
                    {where.free.map((line) => (
                      <span key={line} className={styles.line}>
                        {line}
                      </span>
                    ))}
                    {where.canMake ? <span className={styles.quiet}>{where.canMake}</span> : null}
                  </dd>
                </div>
              ) : null}
            </dl>
          </Card>
          <Card padding="lg" as="section" className={styles.card}>
            <ReadOnlyAnswers sections={[{ id: "facilitate", label: D.THEIR_ANSWERS, kind: "own", questions: view.answers }]} />
          </Card>
        </div>
        <aside className={styles.aside}>
          {view.decided ? (
            <Card padding="lg" as="section" className={styles.card}>
              <h2 className={styles.cardTitle}>{D.DECISION}</h2>
              <p className={styles.decided}>{view.decided}</p>
              {view.answered ? <p className={styles.quiet}>{view.answered}</p> : null}
              {view.email ? (
                <>
                  <p className={view.email.again ? styles.problem : styles.quiet}>{view.email.line}</p>
                  {view.email.again ? (
                    <FacilitatorEmailAgain
                      termId={view.termId}
                      intakeId={view.intakeId}
                      uid={view.uid}
                      kind={view.email.again.kind}
                      tested={view.email.again.tested}
                      closed={view.email.again.closed}
                    />
                  ) : null}
                </>
              ) : null}
            </Card>
          ) : view.already ? (
            <Card padding="lg" as="section" className={styles.card}>
              <h2 className={styles.cardTitle}>{D.DECISION}</h2>
              <p className={styles.decided}>{view.already}</p>
            </Card>
          ) : view.decide ? (
            <Card padding="lg" className={styles.card}>
              <FacilitatorDecidePanel
                // One application's choice, note and day: made afresh for another term, intake or person.
                key={`${view.termId}/${view.intakeId}/${view.uid}`}
                termId={view.termId}
                intakeId={view.intakeId}
                uid={view.uid}
                first={view.first}
                tested={{ ...view.decide.tested, "co-facilitator": view.offer?.tested ?? false }}
                closed={view.decide.closed}
                offer={{ refusal: view.offer?.refusal ?? null, line: view.offer?.line ?? null }}
              />
            </Card>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
