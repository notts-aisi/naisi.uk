import { randomUUID } from "node:crypto";
import IntakeReviewScreen from "@/features/applications/intakeReview/IntakeReviewScreen";
import ApplicationsViews from "@/features/applications/intakeReview/ApplicationsViews";
import { reviewViewFor, rowViewOfReview } from "@/features/applications/intakeReview/viewsRow";
import EarlyRoundHead from "@/features/applications/intakeReview/EarlyRoundHead";
import { readEarlyRound } from "@/lib/applications/intakes/review/earlyRound";
import { NoProgrammeHere } from "@/features/applications/editor/Refusals";
import { isAddressableId } from "@/lib/addressableId";
import { readApplicationsCounts } from "@/lib/applications/intakes/review/applicationsCounts";
import { intakeRoleFor, readIntakeList, readReviewSetup, type SetupView } from "@/lib/applications/intakes/review/read";
import type { AllView, QueueView } from "@/lib/applications/intakes/review/project";
import { joinsByInvitation } from "@/lib/applications/intakes/review/world";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";
import { NO_FILTERS } from "@/lib/applications/intakes/review/parse";

/**
 * An intake's Review page, under its Applications tab: "All applications",
 * "Reviewers and batches" and "Email by stage" for its deciders (admins and
 * the course's lead), "My queue" (the row's "To review") for everybody who
 * reviews. A reviewer is drawn "My queue" alone, with no row of views. Above
 * it, for the deciders alone: the row of the tab's six views
 * (`ApplicationsViews`), and once the early deadline has passed, the early
 * round, named (`readEarlyRound`).
 *
 * EACH VIEW IS AN ADDRESS: `?view=mine`, `?view=all`, `?view=batches` or
 * `?view=emails`, read for the caller's role (`reviewViewFor`): a decider is
 * shown All applications when the address names no view, as this page always
 * opened for them; a reviewer is shown their queue whatever it names.
 *
 * Server-rendered on the Admin SDK for the view the address names, and that
 * view alone, through the same readers the GET routes use, which ask who the
 * caller is on THIS intake before they read an application. A change of view
 * draws this page again on the server, and the copy it reads, marked with an
 * id of its own, is that view's first paint, once (`servedViews.ts`): one
 * handed back again is fetched instead. Somebody with no role on it, and a
 * programme of Autumn's combined form, are shown the same "there is no
 * programme here", and so is everybody on a course people join by
 * invitation, which takes no applications.
 *
 * THIS PAGE IS NOT UNDER THE "ONE ADMIN USES A PAGE AT A TIME" LEASE: several
 * people review at once, and every write goes through a route that checks
 * inside a transaction (`src/features/admin/leaseExempt.ts`).
 */
export default async function IntakeReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ roundId: string; programmeId: string }>;
  searchParams?: Promise<{ view?: string | string[] }>;
}) {
  const [{ roundId, programmeId }, query, user] = await Promise.all([params, searchParams ?? Promise.resolve({} as { view?: string | string[] }), requireAdmissionsPage()]);
  const db = getAdminDb();
  if (!db || !isAddressableId(roundId) || !isAddressableId(programmeId)) return <NoProgrammeHere roundId={roundId} />;
  // A course people join by invitation takes no applications: this is not its page.
  if (await joinsByInvitation(db, roundId, programmeId)) return <NoProgrammeHere roundId={roundId} />;
  const role = await intakeRoleFor(db, user, roundId, programmeId);
  if (!role) return <NoProgrammeHere roundId={roundId} />;
  const decider = role === "admin" || role === "lead";
  const view = reviewViewFor(decider, query?.view);
  // The first paint of the view the address names, and of no other.
  let initialAll: AllView | null = null;
  let initialQueue: QueueView | null = null;
  let initialSetup: SetupView | null = null;
  if (view === "all" || view === "mine") {
    const first = await readIntakeList(db, user, roundId, programmeId, view === "all" ? "all" : "queue", NO_FILTERS);
    if (!first.ok) return <NoProgrammeHere roundId={roundId} />;
    if (first.value.view.kind === "all") initialAll = first.value.view;
    else initialQueue = first.value.view;
  } else if (view === "batches") {
    const setup = await readReviewSetup(db, user, roundId, programmeId);
    if (!setup.ok) return <NoProgrammeHere roundId={roundId} />;
    initialSetup = setup.value;
  }
  // Which view was read for this drawing, with an id of that read: the screen draws a copy once.
  const servedRead = initialAll || initialQueue || initialSetup ? { view, id: randomUUID() } : null;
  const base = `forms/${encodeURIComponent(roundId)}/programmes/${encodeURIComponent(programmeId)}/review`;
  // For its deciders: the tab's views with their numbers, and once the early deadline has passed, the early round, named.
  const counts = decider ? await readApplicationsCounts(db, user, roundId, programmeId) : null;
  const early = decider ? await readEarlyRound(db, user, roundId, programmeId, new Date()) : null;
  // The admins' flag column on All applications is read by its own POST, which records each drawing: only an admin
  // is handed the intake to ask it with, and nobody else's page carries the key.
  const adminFlags = role === "admin" ? { flags: { roundId, programmeId } } : {};
  return (
    <>
      {counts ? <ApplicationsViews roundId={roundId} programmeId={programmeId} current={rowViewOfReview(view)} counts={counts} /> : null}
      {early ? <EarlyRoundHead lines={early} /> : null}
      <IntakeReviewScreen
        paths={{ api: `/api/admissions/${base}`, page: `/admin/admissions/${base}` }}
        role={role}
        view={view}
        servedRead={servedRead}
        initialAll={initialAll}
        initialSetup={initialSetup}
        initialQueue={initialQueue}
        {...adminFlags}
      />
    </>
  );
}
