import { redirect } from "next/navigation";
import GroupNotesCard from "@/features/courses/facilitator/GroupNotesCard";
import facilitator from "@/features/courses/facilitator/facilitator.module.css";
import { GroupWeeksCard } from "@/features/courses/facilitatorWeek/ThisWeeksWork";
import LiveMemberWrites from "@/features/courses/memberWritesLive";
import GroupSharedNotes from "@/features/courses/weekly/GroupSharedNotes";
import { NoProgrammeHere, ReviewerRefusal } from "@/features/applications/editor/Refusals";
import NotYours from "@/features/applications/groups/NotYours";
import RunBlank from "@/features/applications/groups/RunBlank";
import SessionsTab from "@/features/applications/sessions/SessionsTab";
import { LeadWrittenAnswersCard } from "@/features/courses/written/ReviewQueueCard";
import { firstQuestionHref } from "@/lib/courses/coursework/forwards";
import { loadWrittenQueues } from "@/lib/courses/writtenAnswers/queue";
import { compareGroupsByMeeting } from "@/lib/firestore/courseGroups";
import { hubPageOpens } from "@/lib/applications/intakes/hubPages";
import { readRunLeads } from "@/lib/courses/programmeLead";
import { leadsSaidTo } from "@/lib/courses/leadNames";
import { leadNotesHeading, notesWhoLine } from "@/lib/courses/facilitatorPageWords";
import { readRunGroupNotes } from "@/lib/courses/groupNotes/readers";
import { runHasBlockWeeks, weekOfGroup } from "@/lib/courses/facilitatorWeek/readers";
import { sharedNotesForAttendance } from "@/lib/courses/sharedNotes/readers";
import { requestsForRunPath } from "@/lib/courses/requests/paths";
import { intakePath, loadSessionsTab } from "@/lib/courses/sessionsTab/load";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

export const dynamic = "force-dynamic";

/**
 * AN INTAKE'S SESSIONS TAB: every session of the intake's run, by session
 * (a group a row, a week a column) or by person (`?view=person`, a
 * participant a row, one word a week), each cell or word opening that
 * session's register on the group's register page, for this week, a past one
 * or one to come. Every number comes from the one rule of who is due where
 * (`loadSessionsTab`, `src/lib/courses/sessionsTab/`). Nothing here marks
 * anything.
 *
 * FOR AN ADMIN AND THE INTAKE'S LEAD (`loadHubProgrammeRun`), decided from the
 * term before the run is read. A reviewer is sent back to Review; the lead of
 * another course, and an address that names nothing, are told there is no
 * programme here. A programme on a combined form keeps its Attendance tab:
 * this address forwards its lead and admins there, after the gate.
 *
 * UNDER THE TWO VIEWS, what the Attendance tab draws there for an intake, read
 * the same way after the same gate: the written answers waiting for the
 * lead's feedback, each group's week (on a run whose weeks are written as
 * blocks), the notes each group's facilitators share with the lead, and the
 * notes each group shares on its week pages. Each card is handed only what it
 * shows; the register's own notes are not among them.
 *
 * `?group=<id>` opens By person on one group. An id that is not one of the
 * run's groups is ignored.
 */
export default async function IntakeSessionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ roundId: string; programmeId: string }>;
  searchParams?: Promise<{ view?: string | string[]; group?: string | string[] }>;
}) {
  const [{ roundId, programmeId }, query, user] = await Promise.all([
    params,
    searchParams ?? Promise.resolve({} as { view?: string | string[]; group?: string | string[] }),
    requireAdmissionsPage(),
  ]);
  const db = getAdminDb();
  const now = new Date();
  const outcome = db ? await loadSessionsTab(db, user, roundId, programmeId, now) : null;
  if (!db || !outcome || outcome.status === "none") return <NoProgrammeHere roundId={roundId} />;
  if (outcome.status === "not-yours") {
    // A combined form's reviewer is answered as its Attendance tab answers them; an intake's is sent back to Review.
    if (!outcome.perCourse) return <NotYours roundId={roundId} programmeId={programmeId} tab="Attendance" />;
    return (
      <ReviewerRefusal roundId={roundId} programmeId={programmeId} perCourse title="Only the course’s lead and admins can open Sessions">
        Sessions shows every group’s register, by name, so only the course’s lead or an admin can open it.
      </ReviewerRefusal>
    );
  }
  // A programme on a combined form has no Sessions tab: its Attendance tab is unchanged.
  if (outcome.status === "combined") redirect(`${intakePath(outcome.view)}/attendance`);
  if (outcome.status === "blank") return <RunBlank view={outcome.view} />;

  const { view, records, model, waiting } = outcome;
  const base = intakePath(view);
  const askedView = typeof query.view === "string" && query.view === "person" ? "person" : "session";
  const askedGroup = typeof query.group === "string" ? query.group : "all";

  const [notes, leads] = await Promise.all([readRunGroupNotes(db, records.run.id, user), readRunLeads(db, records.run.id)]);
  // Who reads the notes, as the line under each card says it: "you" to a
  // lead, then every other lead (an intake's co-leads) by first name; every
  // lead by first name to an admin.
  const readerUid = view.viewer === "lead" ? user.uid : null;
  const saidToReader = leadsSaidTo(leads, readerUid);
  const lead = saidToReader.length > 0 ? { firstName: saidToReader, isReader: false } : null;
  const noted = records.groups.filter((group) => (notes.get(group.id) ?? []).length > 0);
  // The notes shared with each group: to a lead, "you" and then the OTHER leads; to an admin, every lead.
  const otherLeads = leadsSaidTo(leads.filter((each) => each.uid !== readerUid), null);
  const shared = await sharedNotesForAttendance(db, user, records.run, records.groups, otherLeads);
  // The written answers waiting for the lead's (or an admin's) feedback, a line per group; null on a run with none.
  const liveGroups = records.groups.filter((group) => !group.archived);
  const writtenQueues = await loadWrittenQueues(db, user, records.run, liveGroups);
  const questionPath = `${base}/question`;
  // Each group's week, on a run whose weeks are written as blocks: a page of this site written out from ids.
  const groupWeeks =
    records.groups.length > 0 && (await runHasBlockWeeks(db, records.run.id))
      ? records.groups.map((group) => ({
          id: group.id,
          name: group.name,
          weekNumber: weekOfGroup(records.run, group, now)?.weekNumber ?? null,
          href: hubPageOpens(true, "week") ? `${base}/week?group=${encodeURIComponent(group.id)}` : null,
        }))
      : null;

  return (
    <>
      <SessionsTab
        model={model}
        view={askedView}
        base={base}
        waiting={waiting}
        requestsHref={requestsForRunPath(records.run.id)}
        initialGroup={askedGroup}
      />
      {writtenQueues && liveGroups.length > 0 && (
        <div className={facilitator.leadNotes}>
          <LeadWrittenAnswersCard
            groups={[...liveGroups]
              .sort(compareGroupsByMeeting)
              .map((group) => ({
                id: group.id,
                name: group.name.trim() || "Untitled group",
                weeks: (writtenQueues.get(group.id) ?? []).map((row) => row.weekNumber),
                href: hubPageOpens(true, "question")
                  ? firstQuestionHref(
                      `${questionPath}?group=${encodeURIComponent(group.id)}`,
                      (writtenQueues.get(group.id) ?? [])[0]?.weekNumber ?? null,
                      "answer",
                    )
                  : null,
              }))}
          />
        </div>
      )}
      {groupWeeks && (
        <div className={facilitator.leadNotes}>
          <GroupWeeksCard groups={groupWeeks} />
        </div>
      )}
      {noted.length > 0 && (
        <div className={facilitator.leadNotes}>
          {noted.map((group) => (
            <GroupNotesCard
              key={group.id}
              title={leadNotesHeading(group.name)}
              whoLine={notesWhoLine(group.name, lead)}
              notes={notes.get(group.id) ?? []}
              writeFor={null}
              headingId={`notes-${group.id}`}
            />
          ))}
        </div>
      )}
      {shared.length > 0 && (
        <div className={facilitator.leadNotes}>
          {/* A note's own writer may delete it here, through the shared notes routes, as on a week page. */}
          <LiveMemberWrites>
            {shared.map((section) => (
              <GroupSharedNotes key={section.groupId} section={section} weekNumber={null} />
            ))}
          </LiveMemberWrites>
        </div>
      )}
    </>
  );
}
