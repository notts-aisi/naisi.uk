import { redirect } from "next/navigation";
import GroupNotesCard from "@/features/courses/facilitator/GroupNotesCard";
import facilitator from "@/features/courses/facilitator/facilitator.module.css";
import { GroupWeeksCard } from "@/features/courses/facilitatorWeek/ThisWeeksWork";
import LiveMemberWrites from "@/features/courses/memberWritesLive";
import GroupSharedNotes from "@/features/courses/weekly/GroupSharedNotes";
import { NoProgrammeHere } from "@/features/applications/editor/Refusals";
import NotYours from "@/features/applications/groups/NotYours";
import ProgrammeAttendance from "@/features/applications/groups/ProgrammeAttendance";
import RunBlank from "@/features/applications/groups/RunBlank";
import { LeadWrittenAnswersCard } from "@/features/courses/written/ReviewQueueCard";
import { firstQuestionHref } from "@/lib/courses/coursework/forwards";
import { loadWrittenQueues } from "@/lib/courses/writtenAnswers/queue";
import { compareGroupsByMeeting } from "@/lib/firestore/courseGroups";
import { loadHubProgrammeRun } from "@/lib/applications/handover/programmeRun";
import { loadEverybodyOnIntake } from "@/lib/applications/intakes/everybody/load";
import { hubPageOpens } from "@/lib/applications/intakes/hubPages";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { peopleRowUidsOf } from "@/lib/applications/people/load";
import { runProgrammeOf } from "@/lib/applications/handover/runProgramme";
import { readRunLeads } from "@/lib/courses/programmeLead";
import { leadsSaidTo } from "@/lib/courses/leadNames";
import { leadNotesHeading, notesWhoLine } from "@/lib/courses/facilitatorPageWords";
import { readRunGroupNotes } from "@/lib/courses/groupNotes/readers";
import { runHasBlockWeeks, weekOfGroup } from "@/lib/courses/facilitatorWeek/readers";
import { sharedNotesForAttendance } from "@/lib/courses/sharedNotes/readers";
import { buildRunAttendance, readRunRecords } from "@/lib/courses/programmeAttendance";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * One programme's Attendance tab: every register of the
 * course run the programme names, as one grid, read only.
 *
 * FOR AN ADMIN AND THE PROGRAMME'S LEAD (`loadHubProgrammeRun`: a programme
 * on a combined form or an intake of a per-course term, answered the same
 * way), decided from the term before the run is read. A reviewer is told the
 * tab is the lead's and an admin's. The grid is worked out on the server, once
 * (`buildRunAttendance`), from the run's records: who is a row follows the
 * register's own rule, so a lead sees the people Publish has told, and an
 * admin everybody placed. Nothing here marks anything.
 *
 * EACH NAME OPENS THE PERSON'S PAGE on the programme, where that page would
 * open for this reader: the rows of their People tab. On a combined form
 * that is `peopleRowUidsOf`, the tab's own model over the applications and
 * decisions the programme's head has already read for its count (no run,
 * group or seat is read for it); on an intake, everybody the intake sent a
 * place or an invitation and everybody its run alone places (a learner's
 * seat or its accepted row with nothing sent), by the list behind its People
 * (`loadEverybodyOnIntake`, its participants). Any other name (on a combined
 * form somebody placed on the run with no application behind it; a
 * facilitator holding no place) stays words.
 *
 * `?group=<id>` opens the tab on one group: the Overview's "See it" links
 * here that way. An id that is not one of the run's groups is ignored.
 *
 * THE NOTES EACH GROUP'S FACILITATORS SHARE are read here too, under
 * the grid, a card per group that has any: the programme's lead and admins
 * read them and write none. They are read on the server after the tab's own
 * gate, and the cards are handed only what they show. The register's own
 * notes, on a person or a session, are not among them: those are the
 * group's facilitators' and admins' alone.
 *
 * THE NOTES EACH GROUP SHARES ON ITS WEEK PAGES are read here too, under
 * the facilitators' notes, a card per group that has any. The programme's
 * lead and admins read them and write none; `sharedNotesForAttendance` asks
 * who the reader is before it reads, and the cards are handed only what they
 * show.
 *
 * EACH GROUP'S WEEK, on a run whose weeks are written as blocks: a line per
 * group, the week it is getting ready for, and the way to the lead's view of
 * it (`../../week`), where the lead and admins read This week's work, who
 * ticked each source and the group's reflections, a facilitator's own among
 * them, marked as theirs. Worked out from the run's own calendar; nothing
 * about anybody is read for it.
 *
 * ON AN INTAKE the group's week and the written answers card link as on a
 * programme: each is drawn wherever its page (`../../week`, `../../question`)
 * opens (`hubPageOpens`), and both open for an intake.
 *
 * AN INTAKE OF A PER-COURSE TERM has its Sessions tab in this tab's place
 * (`../sessions`), counted by the one rule of who is due where, with these
 * cards under it: once the gate has answered, its lead and admins are sent
 * there. A reviewer is answered here as before.
 */
export default async function ProgrammeAttendancePage({
  params,
  searchParams,
}: {
  params: Promise<{ roundId: string; programmeId: string }>;
  searchParams?: Promise<{ group?: string | string[] }>;
}) {
  const [{ roundId, programmeId }, query, user] = await Promise.all([
    params,
    searchParams ?? Promise.resolve({} as { group?: string | string[] }),
    requireAdmissionsPage(),
  ]);
  const db = getAdminDb();
  const outcome = db ? await loadHubProgrammeRun(db, user, roundId, programmeId) : null;
  if (!db || !outcome || outcome.status === "none") return <NoProgrammeHere roundId={roundId} />;
  if (outcome.status === "not-yours") {
    // A reviewer goes back to what they are here for: an intake's Review tab, or the combined form's Applications.
    return <NotYours roundId={roundId} programmeId={programmeId} tab="Attendance" perCourse={outcome.perCourse === true} />;
  }
  const { view, form } = outcome;
  if (isPerCourseReading(form)) {
    redirect(`/admin/admissions/forms/${encodeURIComponent(view.roundId)}/programmes/${encodeURIComponent(view.programmeId)}/sessions`);
  }
  if (!view.run) return <RunBlank view={view} />;
  const perCourse = isPerCourseReading(form);
  const records = await readRunRecords(db, view.run.id);
  if (!records) return <RunBlank view={{ ...view, blank: "run-gone" }} />;
  // The viewer's role decides the name each row is shown by (`nameForViewer`). The lead and admins are staff of the
  // intake, named everybody placed (`placementIsNamedTo`).
  const model = buildRunAttendance(records, { isAdmin: view.viewer === "admin", role: user.role, staff: true }, new Date());
  const asked = typeof query.group === "string" ? query.group : "all";
  const [notes, leadsRead, people] = await Promise.all([
    readRunGroupNotes(db, view.run.id, user),
    // Who leads the programme naming the run, while they stand: a combined form's programme as ever (`runProgrammeOf`,
    // which reads combined forms alone), an intake's through the one door that reads a term of either kind.
    perCourse
      ? readRunLeads(db, view.run.id).then((leads) => ({ perCourse: leads, leadFirstName: null }))
      : runProgrammeOf(db, view.run.id).then((programme) => ({ perCourse: null, leadFirstName: programme?.leadFirstName ?? null })),
    // Whose name opens their page on the programme: the rows of this reader's People tab, the page's own test. On a
    // combined form from the applications and decisions the programme's head has already read for its count; on an
    // intake, its participants on the list behind its People, which asks the reader again.
    perCourse
      ? loadEverybodyOnIntake(db, user, view.roundId, view.programmeId).then(
          (answer) =>
            new Set(
              answer.status === "ok"
                ? answer.view.people.filter((person) => person.roles.some((role) => role.kind === "participant")).map((person) => person.uid)
                : [],
            ),
        )
      : peopleRowUidsOf(db, user, form, view.programmeId),
  ]);
  const personPath = `/admin/admissions/forms/${encodeURIComponent(view.roundId)}/programmes/${encodeURIComponent(view.programmeId)}/people`;
  const personHrefs = Object.fromEntries([...people].map((uid) => [uid, `${personPath}/${encodeURIComponent(uid)}`]));
  // Who reads the notes, as the line under each card says it: "you" to a
  // lead, then every other lead (an intake's co-leads) by first name; every
  // lead by first name to an admin. A combined form's programme has one lead.
  const readerUid = view.viewer === "lead" ? user.uid : null;
  const combinedLead = leadsRead.leadFirstName ? [leadsRead.leadFirstName] : [];
  const saidToReader = leadsRead.perCourse ? leadsSaidTo(leadsRead.perCourse, readerUid) : view.viewer === "lead" ? ["you"] : combinedLead;
  const lead = saidToReader.length > 0 ? { firstName: saidToReader, isReader: false } : null;
  const noted = model.groups.filter((group) => (notes.get(group.id) ?? []).length > 0);
  // The notes shared with each group: to a lead, "you" and then the OTHER leads; to an admin, every lead.
  const otherLeads = leadsRead.perCourse
    ? leadsSaidTo(leadsRead.perCourse.filter((each) => each.uid !== readerUid), null)
    : view.viewer === "lead"
      ? []
      : combinedLead;
  const shared = await sharedNotesForAttendance(db, user, records.run, records.groups, otherLeads);
  // Feedback to write: the written answers waiting for the lead's (or an
  // admin's) feedback, a line per group, a facilitator's own answer among
  // them: null on a run of the summer's weeks, which has none.
  const liveGroups = records.groups.filter((group) => !group.archived);
  const writtenQueues = await loadWrittenQueues(db, user, records.run, liveGroups);
  // Each group's written answers waiting: the page of one question across the group, at the written answer of the week the oldest is on.
  const questionPath = `/admin/admissions/forms/${encodeURIComponent(view.roundId)}/programmes/${encodeURIComponent(view.programmeId)}/question`;
  // Each group's week, on a run whose weeks are written as blocks.
  const now = new Date();
  const groupWeeks =
    records.groups.length > 0 && (await runHasBlockWeeks(db, records.run.id))
      ? records.groups.map((group) => ({
          id: group.id,
          name: group.name,
          weekNumber: weekOfGroup(records.run, group, now)?.weekNumber ?? null,
          // A page of this site written out from ids, never from stored text: the lead's view of a group's week,
          // drawn wherever that page opens (for an intake, while it is on the one list of pages that do).
          href: hubPageOpens(perCourse, "week")
            ? `/admin/admissions/forms/${encodeURIComponent(view.roundId)}/programmes/${encodeURIComponent(view.programmeId)}/week?group=${encodeURIComponent(group.id)}`
            : null,
        }))
      : null;
  return (
    <>
      <ProgrammeAttendance
        model={model}
        roundId={view.roundId}
        programmeId={view.programmeId}
        programmeName={view.programmeName}
        initialGroup={model.groups.some((group) => group.id === asked) ? asked : "all"}
        personHrefs={personHrefs}
        perCourse={perCourse}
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
                // The page of one question across the group, drawn wherever that page opens, for an intake as for a programme.
                href: hubPageOpens(perCourse, "question")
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
