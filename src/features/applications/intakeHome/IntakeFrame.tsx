import Link from "next/link";
import type { ReactNode } from "react";
import type { Firestore } from "firebase-admin/firestore";
import Chip from "@/components/ui/Chip";
import InitialsChip from "@/components/ui/InitialsChip";
import PageHead from "@/components/ui/PageHead";
import shared from "@/features/applications/editor/editor.module.css";
import ApplicationsRoot from "@/features/applications/kit/ApplicationsRoot";
import { opensProgrammeGroups } from "@/lib/applications/access";
import type { LoadedProgramme } from "@/lib/applications/editor/load";
import { applicationFormPath } from "@/lib/applications/editor/olderRounds";
import { leadNamesFor, leadsWords } from "@/lib/applications/intakes/home/leadName";
import { leadsOf } from "@/lib/applications/leads";
import { loadIntakeStanding } from "@/lib/applications/intakes/home/standing";
import { reviewCountFor } from "@/lib/applications/intakes/review/applicationsCounts";
import { PROGRAMMES_PATH } from "@/lib/applications/programmes/path";
import { programmeRequestsWords } from "@/lib/courses/registerCorrection/pageWords";
import { requestsWaitingOnRunOnce } from "@/lib/courses/requests/home";
import { requestsForRunPath } from "@/lib/courses/requests/paths";
import type { SessionUser } from "@/lib/firebase/session";
import IntakeTabs from "./IntakeTabs";
import styles from "./IntakeFrame.module.css";

/**
 * THE HEAD AND THE TABS OF AN INTAKE OF A PER-COURSE TERM, over every page
 * of it in the course hub, in the place of the head a programme on a combined
 * form has (which is drawn exactly as before).
 *
 * The head: the way back to Courses, the course's name, the term,
 * and one line worked out from the intake's dates, its switch and its run's
 * records (`loadIntakeStanding`, `../../../lib/applications/intakes/stands.ts`),
 * never the term's stored status: "Applications open · Apply by {day} ·
 * {n} places", "Week {n} of {m} · {n} people in {g} groups". Then who leads it, and
 * the way to the requests waiting on its run, as a programme's head has.
 *
 * Drawn for whoever the head's own gate let in (an admin, the intake's lead,
 * or its reviewer, `loadHubProgrammeForStaff`). A reviewer's line says where
 * the applications stand and nothing of the run, and their bar is
 * Applications over their own queue (none at all on a course people join by
 * invitation, which has no Applications tab).
 *
 * The number beside Applications is the menu's "Review N" for the reader:
 * the menu's own copy, kept for a minute per reader and intake, and asked only
 * while the intake takes applications (`reviewCountFor`). The head reads none
 * of the intake's applications for it outside that one kept reading, and the
 * row of views on the tab's pages says the same number from the same copy. The
 * head is not drawn again as the reader moves between the intake's pages, so
 * its number stays as it was drawn until the head is drawn again.
 */
export async function intakeFrame({
  db,
  user,
  loaded,
  children,
  now = new Date(),
}: {
  db: Firestore;
  user: SessionUser;
  loaded: LoadedProgramme;
  children: ReactNode;
  now?: Date;
}): Promise<ReactNode> {
  const { form, programme, role } = loaded;
  const staff = opensProgrammeGroups(role);
  const standing = await loadIntakeStanding(db, form, programme.id, staff ? (role === "admin" ? "admin" : "lead") : "reviewer", now);
  const name = programme.name.trim() || programme.shortName;
  const base = `${applicationFormPath(form.round.id)}/programmes/${programme.id}`;
  // Every lead (the lead, then an intake's co-leads) by the name staff see for them everywhere else on the hub.
  const leadNames = await leadNamesFor(db, user, leadsOf(programme));

  const facts: ReactNode[] = (standing?.head ?? []).map((words, at) => (
    <span key={`line-${at}`} className={at === 0 ? styles.stands : undefined}>
      {words}
    </span>
  ));
  facts.push(
    leadNames.length > 0 ? (
      <span className={styles.lead} key="lead">
        <InitialsChip name={leadNames[0].name} uid={leadNames[0].uid} size="sm" />
        <span>{leadsWords(leadNames.map((each) => each.name))}</span>
      </span>
    ) : (
      <span key="lead">No lead yet</span>
    ),
  );
  // Facilitators' asks waiting on the run, for the two who decide them, as a programme's head has them.
  const runId = standing?.run?.id ?? null;
  const waiting = staff && runId ? await requestsWaitingOnRunOnce(db, user, runId, { excused: role === "admin" }) : 0;
  if (waiting > 0 && runId) {
    facts.push(
      <Link href={requestsForRunPath(runId)} key="requests">
        {programmeRequestsWords(waiting)}
      </Link>,
    );
  }

  const run = standing?.run ?? null;
  // Beside Applications: the menu's Review N for this reader, while the intake takes applications.
  const invitation = standing?.facts.joinMode === "invitation";
  const applications = standing && !invitation ? await reviewCountFor(user, form.round.id, programme.id, standing.view.status) : null;
  return (
    <ApplicationsRoot className={shared.page}>
      <PageHead
        className={styles.head}
        crumb={
          <nav aria-label="Breadcrumb" className={styles.crumb}>
            <Link href={PROGRAMMES_PATH}>Courses</Link>
            <span aria-hidden="true">›</span>
            <span aria-current="page">{name}</span>
          </nav>
        }
        title={name}
        badges={<Chip tone="accent">{`${form.round.label} intake`}</Chip>}
        meta={
          <span className={styles.facts}>
            {facts.flatMap((fact, at) =>
              at === 0
                ? [fact]
                : [
                    <span className={styles.dot} aria-hidden="true" key={`dot-${at}`}>
                      ·
                    </span>,
                    fact,
                  ],
            )}
          </span>
        }
      />
      <IntakeTabs
        base={base}
        groupsOpen={staff}
        offerSent={standing ? standing.facts.offerSent || standing.facts.placeGiven : false}
        groupsOut={standing?.facts.run?.groupsOutAt != null}
        groups={run ? (standing?.groups.length ?? 0) : null}
        weeks={run ? run.weekPlan.filter((entry) => entry.kind === "week").length : null}
        invitation={invitation}
        applications={applications}
      />
      {children}
    </ApplicationsRoot>
  );
}
