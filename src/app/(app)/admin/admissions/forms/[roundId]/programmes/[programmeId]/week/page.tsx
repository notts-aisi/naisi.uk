import Link from "next/link";
import { NoProgrammeHere } from "@/features/applications/editor/Refusals";
import NotYours from "@/features/applications/groups/NotYours";
import RunBlank from "@/features/applications/groups/RunBlank";
import facilitator from "@/features/courses/facilitator/facilitator.module.css";
import ThisWeeksWork, { ReflectionsQueueCard, workColumnsOf } from "@/features/courses/facilitatorWeek/ThisWeeksWork";
import weekly from "@/features/courses/weekly/weekly.module.css";
import { firstQuestionHref, readingAnswerHref } from "@/lib/courses/coursework/forwards";
import { groupBoxesFirstRead } from "@/lib/courses/coursework/question";
import { loadFacilitatorGroup } from "@/lib/courses/facilitatorGroup";
import { openLeadDoor } from "@/lib/courses/facilitatorWeek/leadDoor";
import { loadGroupWeek, loadGroupWeekBoxes } from "@/lib/courses/facilitatorWeek/readers";
import { loadWorkColumns } from "@/lib/courses/facilitatorWeek/workColumns";
import { drawPeople } from "@/lib/courses/packsAndCases/readers";
import { facilitatingOnRunOf, liveGroupsOf } from "@/lib/courses/writtenAnswers/access";
import { ATTENDANCE, NO_WEEK_TO_SHOW, groupWeekTitleWords, noGroupsWords, ownCountedApartLine } from "@/lib/courses/facilitatorWeek/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";
import { weekDocId } from "@/lib/firestore/courses";

/**
 * THE LEAD'S AND ADMINS' VIEW OF ONE GROUP'S WEEK, at
 * `.../programmes/[programmeId]/week?group=`, reached from the Attendance
 * tab's "Each group’s week": This week's work for the week the group is
 * getting ready for, who ticked each source by name, and how many have
 * written each part's reflection, with the way to read them.
 *
 * THE GROUP'S FACILITATORS' OWN WORK IS HERE, marked as theirs (Zach, Mon 26
 * Oct: a facilitator does the group's coursework as themselves, and their
 * own ticks and reflections are read by the programme's lead and admins),
 * which no page a facilitator opens ever shows. It is counted in no number:
 * the reflections and the ticks are both out of the group's fellows, as on
 * the facilitators' own page, and a line under the table says so. The private notes left on a
 * source are not shown to the lead (the group's facilitators and admins
 * read them); an admin reads them here as on the group page.
 *
 * FOR AN ADMIN AND THE PROGRAMME'S LEAD (`openLeadDoor`), decided from the
 * term before the run is read; a reviewer is told it is the lead's and an
 * admin's. A programme here is one on a combined form or an intake of a
 * per-course term: after the door everything is keyed by the run and the
 * group. Outside the tabs, as a single application is: a screen of its own,
 * with the way back to the Attendance tab. Nothing here writes: once a
 * person's boxes are opened in the browser, the page names them to the
 * first-read route, so the day each was first read is kept, never who.
 */

export const dynamic = "force-dynamic";

export default async function LeadGroupWeekPage({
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
  const door = db ? await openLeadDoor(db, user, roundId, programmeId, query.group) : null;
  if (!db || !door || door.kind === "none") return <NoProgrammeHere roundId={roundId} />;
  if (door.kind === "not-yours") return <NotYours roundId={roundId} programmeId={programmeId} tab="Attendance" perCourse={door.perCourse} />;
  if (door.kind === "blank") return <RunBlank view={door.view} />;

  // Every address here is a page of this site written out from ids, never from stored text.
  const round = encodeURIComponent(roundId);
  const programmeKey = encodeURIComponent(programmeId);
  const back = (
    <Link href={`/admin/admissions/forms/${round}/programmes/${programmeKey}/attendance`} className={facilitator.crumb}>
      {ATTENDANCE}
    </Link>
  );
  if (door.kind === "no-groups") {
    return (
      <div className={facilitator.page}>
        <header className={facilitator.wkReadHead}>{back}</header>
        <p className={weekly.cardLine}>{noGroupsWords(door.view.programmeName)}</p>
      </div>
    );
  }

  const { run, group, viewer } = door;
  const now = new Date();
  // The lead's door: staff of the intake, named everybody placed (`placementIsNamedTo`).
  const model = await loadFacilitatorGroup(db, run, group, { isAdmin: viewer === "admin", staff: true, actor: user }, now);
  const week = await loadGroupWeek(db, { run, group, model, viewer, now });
  // Pathway, Written answer and Case for the same week, as the group's page draws them: a facilitator's own
  // pick and answer are the lead's and admins', so both are shown here, and feedback is given on the reading
  // view of the person's week, at the answer.
  const columns = week
    ? await loadWorkColumns(db, {
        run,
        group,
        actor: user,
        viewer: { isAdmin: viewer === "admin", leadOf: viewer === "lead" ? { roundId, programmeId } : null },
        weekNumber: week.weekNumber,
        people: drawPeople(model.people, model.facilitators, facilitatingOnRunOf(group, await liveGroupsOf(db, run.id))),
        reviewHref: (uid, n) => readingAnswerHref(`/admin/admissions/forms/${round}/programmes/${programmeKey}/coursework`, uid, n),
        now,
      })
    : [];
  // Each person's fill-in boxes on that week, a facilitator's own included: the lead and admins read them all.
  const boxes = week ? await loadGroupWeekBoxes(db, { run, actor: user, week }) : [];
  // Each person's boxes are drawn in full under their name once their Read it is opened: the ones with words are
  // named then as first read, never the reader's own; the route asks its own gates again.
  const boxesRead =
    week && week.fillIn
      ? groupBoxesFirstRead({ weekId: weekDocId(week.weekNumber), readerUid: user.uid, boxIds: week.fillIn.boxes.map((box) => box.id), people: boxes })
      : null;

  return (
    <div className={facilitator.page}>
      <header className={facilitator.wkReadHead}>
        {back}
        <h1 className={facilitator.wkReadTitle}>{groupWeekTitleWords(group.name)}</h1>
      </header>
      {week === null ? (
        <p className={weekly.cardLine}>{NO_WEEK_TO_SHOW}</p>
      ) : (
        <div className={facilitator.wkRows}>
          {week.counts.length > 0 && week.counts[0].of > 0 && (
            <ReflectionsQueueCard
              counts={week.counts}
              href={firstQuestionHref(`/admin/admissions/forms/${round}/programmes/${programmeKey}/question?group=${encodeURIComponent(group.id)}`, week.weekNumber, "reflection")}
              lead
            />
          )}
          <ThisWeeksWork
            week={week}
            groupName={group.name}
            columns={workColumnsOf(columns)}
            boxes={boxes}
            boxesFirstRead={boxesRead ? { runId: run.id, ...boxesRead } : null}
            ownLine={week.ownApart ? ownCountedApartLine(week.of) : null}
          />
        </div>
      )}
    </div>
  );
}
