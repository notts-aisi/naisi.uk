import Link from "next/link";
import { redirect } from "next/navigation";
import Chip from "@/components/ui/Chip";
import PageHead from "@/components/ui/PageHead";
import shared from "@/features/applications/editor/editor.module.css";
import { NoProgrammeHere, ReviewerRefusal } from "@/features/applications/editor/Refusals";
import frame from "@/features/applications/intakeHome/IntakeFrame.module.css";
import NewIntake from "@/features/applications/intakeSetUp/NewIntake";
import ApplicationsRoot from "@/features/applications/kit/ApplicationsRoot";
import { applicationFormPath } from "@/lib/applications/editor/olderRounds";
import { loadIntakeSetUp } from "@/lib/applications/intakes/setUp/load";
import { doneCount, stepsOf, type StepKey } from "@/lib/applications/intakes/setUp/steps";
import { sharedInboxAddress } from "@/lib/applications/intakes/testDestination";
import { statusWordsOf } from "@/lib/applications/intakes/words";
import { PROGRAMMES_PATH } from "@/lib/applications/programmes/path";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * STARTING AN INTAKE: the guided page an admin lands on once a course is
 * added to a term, and that the intake's lead can come back to. Its steps
 * down the side, each Done, To do or Optional as what is stored says, the
 * step open beside them, and Open applications at the foot.
 *
 * Outside the intake's tabs, so it draws its own head: the way back to
 * Courses, the course and term, and how far setting up has come. For an admin
 * and the intake's lead (`loadIntakeSetUp`); its reviewer is turned away with
 * the way to Review, in the words every page that turns one away uses
 * (`ReviewerRefusal`), anybody else is shown there is no programme here, and a
 * programme on a combined form is sent to its own address. `?step=` opens one
 * step.
 */

const STEP_KEYS: readonly StepKey[] = ["course", "dates", "places", "joining", "who", "questions", "emails", "page"];

export default async function NewIntakePage({
  params,
  searchParams,
}: {
  params: Promise<{ roundId: string; programmeId: string }>;
  searchParams: Promise<{ step?: string | string[] }>;
}) {
  const [{ roundId, programmeId }, query, user] = await Promise.all([params, searchParams, requireAdmissionsPage()]);
  const db = getAdminDb();
  const now = new Date();
  const outcome = db ? await loadIntakeSetUp(db, user, roundId, programmeId, now, { lastTerm: true }) : null;
  if (!outcome || outcome.status === "none") return <NoProgrammeHere roundId={roundId} />;
  if (outcome.status === "not-yours") {
    return (
      <ReviewerRefusal roundId={roundId} programmeId={programmeId} perCourse title="Setting up this course is for the lead and admins">
        This course’s lead and admins set it up for the term. You can still read the applications.
      </ReviewerRefusal>
    );
  }
  const base = `${applicationFormPath(roundId)}/programmes/${encodeURIComponent(programmeId)}`;
  if (outcome.status === "combined") redirect(base);

  const { view } = outcome;
  const asked = typeof query.step === "string" ? query.step : null;
  const step = STEP_KEYS.find((key) => key === asked) ?? null;
  const counted = doneCount(stepsOf(view));
  const settingUp = view.applications === "draft";
  const facts = [`${counted.done} of ${counted.of} steps done`, ...(settingUp ? ["Nobody outside the team can see this yet"] : [])];
  // A per-course intake's page alone: a combined form's programme was sent to its own address above.
  const standing = statusWordsOf({ status: view.status, joinMode: view.joinMode, termKind: "per-course" });

  return (
    <ApplicationsRoot className={shared.page}>
      <PageHead
        className={frame.head}
        crumb={
          <nav aria-label="Breadcrumb" className={frame.crumb}>
            <Link href={PROGRAMMES_PATH}>Courses</Link>
            <span aria-hidden="true">›</span>
            <span aria-current="page">New intake</span>
          </nav>
        }
        title={`${view.name}, ${view.termLabel}`}
        badges={<Chip tone="accent">{settingUp ? "Setting up" : standing}</Chip>}
        meta={
          <span className={frame.facts}>
            {facts.flatMap((fact, at) =>
              at === 0
                ? [<span key={fact}>{fact}</span>]
                : [
                    <span className={frame.dot} aria-hidden="true" key={`dot-${at}`}>
                      ·
                    </span>,
                    <span key={fact}>{fact}</span>,
                  ],
            )}
          </span>
        }
      />
      <NewIntake view={view} now={now.toISOString()} initialStep={step} sharedInbox={sharedInboxAddress()} />
    </ApplicationsRoot>
  );
}
