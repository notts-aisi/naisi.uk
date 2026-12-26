import { NoProgrammeHere, Refusal } from "@/features/applications/editor/Refusals";
import shared from "@/features/applications/editor/editor.module.css";
import { groupsPath, groupsViewPath } from "@/features/applications/groups/GroupsViews";
import NotYours from "@/features/applications/groups/NotYours";
import RunBlank from "@/features/applications/groups/RunBlank";
import ApplicationsRoot from "@/features/applications/kit/ApplicationsRoot";
import GroupPage from "@/features/courses/groupPage/GroupPage";
import { isAddressableId } from "@/lib/addressableId";
import { loadHubProgrammeRun } from "@/lib/applications/handover/programmeRun";
import { hubPageOpens } from "@/lib/applications/intakes/hubPages";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { own } from "@/lib/applications/keys";
import { loadGroupAttendance } from "@/lib/courses/groupAttendance/load";
import { loadGroupPage } from "@/lib/courses/groupPage/load";
import { REQUESTS_PATH } from "@/lib/courses/requests/paths";
import { GO_TO_GROUPS, GROUP_NOT_HERE_LINE, GROUP_NOT_HERE_TITLE } from "@/lib/courses/groupPage/words";
import { messagesEntriesFor } from "@/lib/messages/handover";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { normalizeCourseEnrolment } from "@/lib/firestore/courseEnrolments";
import { placeTakesMove, runMoveRefusal } from "@/lib/courses/staffMove/plan";
import { normalizeCourseRun } from "@/lib/firestore/courses";
import { readRestoreQuestion } from "@/lib/courses/groupArchive/restoreQuestion";
import { archivedSentence, restoredSaidWords } from "@/lib/courses/groupArchive/words";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import { readPairsLink } from "@/lib/courses/pairs/link";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";

/**
 * ONE GROUP'S PAGE, under the programme's Groups tab, at
 * `.../programmes/[programmeId]/groups/[groupId]`: the one place a group is
 * run from. Its head, how it meets with a Change beside each part, every
 * week of its plan with its date and state, one week's change or a new
 * regular time from a week onwards with what will happen before anything is
 * saved, and its history (`GroupPage`, from `loadGroupPage`). Every group
 * the Groups tab lists links here.
 *
 * FOR AN ADMIN AND THE PROGRAMME'S LEAD (`loadHubProgrammeRun`, the gate every
 * Groups view uses), decided from the term before the run is read: a
 * reviewer is told the tab is the lead's and an admin's, and anybody with no
 * role on the programme that there is no programme here. The group must be
 * a group of the run the programme names, or the page says, calmly, that it
 * is not here. "How Group B meets" ends with "Archive Group B…", which asks
 * first. An archived group of the run is drawn read only (`archived`): when
 * and by whom it was archived (the name as the reader may see it), "Restore
 * Group B…" with what restoring would take off it (`restorePlan`, the
 * route's own rule, read here for the question's words), how it met, its
 * weeks and its History. Both go through
 * `PATCH /api/courses/groups/[groupId]/archive` and its checks, and every
 * route behind the live page's buttons refuses an archived group. The routes
 * behind every button ask again who the caller is. `?restored=1` says "Group
 * B is back. Nobody was emailed." while the group is live.
 *
 * THIS PAGE STANDS ALONE, as one person's coursework does: it is outside the
 * `(tabs)` route group beside it, so it is drawn with no programme head and
 * no tabs, and carries its own way back to the programme and its Groups tab.
 *
 * The chosen week's work (who has done it, who was late, and Remind) is read
 * for the week in the address (`?week=2`), or the week the page opens on,
 * and so is its way to the week's pairs ("Pairs and laptops" on the week's
 * card, when the week asks for pairs: `readPairsLink`). The Room panel holds
 * the group's campus too, saved through the programme's campus route.
 *
 * "Take the register" is the group's register under this page, which takes
 * an admin and the programme's lead; each week's ways to take a register in
 * a facilitator's place open from the week, and from the notice when a
 * session has started with nobody taking it (`?take=2` opens on week 2 with
 * them shown). "Write to Group C" is Messages, set to the group, wherever
 * Messages would start with it for this person.
 *
 * A TERM OF EITHER KIND (`loadHubProgrammeRun`): a programme on a combined
 * form, or an intake of a per-course term, whose run is its own. Everything
 * after the gate is keyed by the run and the group, so the page reads the
 * same for both.
 */

export const dynamic = "force-dynamic";

export default async function ProgrammeGroupPage({
  params,
  searchParams,
}: {
  params: Promise<{ roundId: string; programmeId: string; groupId: string }>;
  searchParams?: Promise<{ take?: string | string[]; week?: string | string[]; restored?: string | string[] }>;
}) {
  const [{ roundId, programmeId, groupId }, user] = await Promise.all([params, requireAdmissionsPage()]);
  const search = await (searchParams ?? Promise.resolve({} as { take?: string | string[]; week?: string | string[]; restored?: string | string[] }));
  // "Take the register" on Overview's Needs attention: open on that week, with its ways to take it shown.
  const takeParam = search.take;
  const take = typeof takeParam === "string" && /^\d{1,2}$/.test(takeParam) ? Number(takeParam) : null;
  // The week whose work the page shows: chosen on the page, or opened from a link.
  const weekParam = search.week;
  const week = typeof weekParam === "string" && /^\d{1,2}$/.test(weekParam) ? Number(weekParam) : take;
  const db = getAdminDb();
  const outcome = db ? await loadHubProgrammeRun(db, user, roundId, programmeId) : null;
  if (!db || !outcome || outcome.status === "none") return <NoProgrammeHere roundId={roundId} />;
  if (outcome.status === "not-yours") return <NotYours roundId={roundId} programmeId={programmeId} tab="Groups" perCourse={outcome.perCourse} />;
  const { view } = outcome;
  // An intake of a per-course term: its first page is its home, and Times does not open for it.
  const perCourse = isPerCourseReading(outcome.form);
  const tabPath = groupsPath(view.roundId, view.programmeId);
  if (!view.run) {
    return (
      <ApplicationsRoot className={shared.page}>
        <RunBlank view={view} />
      </ApplicationsRoot>
    );
  }

  const notHere = (
    <Refusal title={GROUP_NOT_HERE_TITLE} href={tabPath} action={GO_TO_GROUPS}>
      {GROUP_NOT_HERE_LINE}
    </Refusal>
  );
  if (!isAddressableId(groupId)) return notHere;
  const [runSnap, groupSnap] = await Promise.all([
    db.collection("courseRuns").doc(view.run.id).get(),
    db.collection("courseGroups").doc(groupId).get(),
  ]);
  if (!runSnap.exists || !groupSnap.exists) return notHere;
  const run = normalizeCourseRun(runSnap.id, runSnap.data() ?? {});
  const group = normalizeCourseGroup(groupSnap.id, groupSnap.data() ?? {});
  if (group.runId !== run.id) return notHere;
  const now = new Date();
  const [page, messages, attendance, runGroups] = await Promise.all([
    loadGroupPage(db, { run, group, viewer: view.viewer, viewerUid: user.uid, now, week }),
    messagesEntriesFor(db, user, run.id, now).catch(() => null),
    // Attendance, all weeks: the register's own gate decides what it holds.
    // An admin or the programme's lead is given the tab; somebody here who
    // facilitates the group (a lead who also runs it) is answered as its
    // facilitator, and a facilitator has their own register pages, so the
    // tab is left out for them.
    loadGroupAttendance(db, user, group.id, now).catch(() => ({ status: "none" as const })),
    // Whether there is another group to move anybody to: one equality, no declared index.
    db.collection("courseGroups").where("runId", "==", run.id).get(),
  ]);
  const live = runGroups.docs.map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {})).filter((each) => !each.archived && each.runId === run.id);
  const liveGroups = live.length;
  // Moving somebody for good: never on an incubator's run, one with no other
  // group to go to, or one that is over, archived or being destroyed; and only
  // for the places the move would not refuse for what is known of them now
  // (`placeTakesMove`: told, and facilitating no group of the run).
  const movesHere = !page.incubator && liveGroups > 1 && runMoveRefusal(run, (runSnap.data() ?? {}).destroying === true) === null;
  const movable = movesHere
    ? (
        await db
          .collection("courseEnrolments")
          .where("runId", "==", run.id)
          .where("groupId", "==", group.id)
          .where("status", "==", "active")
          .get()
      ).docs
        .map((doc) => normalizeCourseEnrolment(doc.id, doc.data() ?? {}))
        .filter((seat) => seat.runId === run.id && seat.groupId === group.id && placeTakesMove(seat, live))
        .map((seat) => seat.uid)
    : [];
  const base = `/admin/admissions/forms/${encodeURIComponent(view.roundId)}/programmes/${encodeURIComponent(view.programmeId)}`;
  const self = `${base}/groups/${encodeURIComponent(group.id)}`;
  const groupApi = `/api/admissions/forms/${encodeURIComponent(view.roundId)}/programmes/${encodeURIComponent(view.programmeId)}/groups/${encodeURIComponent(group.id)}`;

  // AN ARCHIVED GROUP: when and by whom, and what restoring it would do,
  // by the route's own rule, for the question's words. Read only, so a read
  // that fails draws the page without the facilitators' line.
  let archived: { sentence: string; restoreBody: string; restoreNote: string } | null = null;
  if (group.archived) {
    const [byData, question] = await Promise.all([
      group.archivedByUid && isAddressableId(group.archivedByUid)
        ? db.collection("users").doc(group.archivedByUid).get().then((snap) => (snap.exists ? (snap.data() ?? {}) : null))
        : Promise.resolve(null),
      // The question All groups asks too, from the same reader.
      readRestoreQuestion(db, { group, viewer: user, now }),
    ]);
    // As the reader may see them (the names rule): the committee and admins the full name.
    const byName = byData ? nameForViewer(user, accountNamesOf(byData), "") : "";
    archived = {
      sentence: archivedSentence(group.name, group.archivedAt ? londonDayLabel(group.archivedAt) : "", group.archivedAt ? byName : ""),
      restoreBody: question.body,
      restoreNote: question.note,
    };
  }
  // "Pairs and laptops" on the week card, for the week the page opens on,
  // when that week asks for pairs: the way the lead reaches a group's pairs.
  // Read again for each week chosen, which puts the week in the address.
  const pairs = !group.archived && page.workWeek !== null ? await readPairsLink(db, run.id, group.id, page.workWeek).catch(() => null) : null;
  const restoredParam = Array.isArray(search.restored) ? search.restored[0] : search.restored;
  const said = !group.archived && restoredParam === "1" ? restoredSaidWords(group.name) : null;

  return (
    <ApplicationsRoot className={shared.page}>
      <GroupPage
        archived={archived}
        said={said}
        // An archived group's page opens no sheet: `?take=` is read only on a live group.
        view={{ ...page, programmeName: view.programmeName || page.programmeName }}
        take={group.archived ? null : take}
        attendance={attendance.status === "ok" && attendance.view.viewer !== "facilitator" ? attendance.view : null}
        links={{
          programme: `${base}/${perCourse ? "home" : "overview"}`,
          groups: tabPath,
          // The register under this page: an admin and the programme's lead
          // take any session's register, in a facilitator's place or helping.
          register: `${base}/groups/${encodeURIComponent(group.id)}/register`,
          write: messages ? (own(messages.groups, group.id) ?? null) : null,
          facilitators: groupsViewPath(view.roundId, view.programmeId, "facilitators"),
          // "Set the time" leads to Times, drawn only where Times opens.
          times: hubPageOpens(perCourse, "groups/times") ? groupsViewPath(view.roundId, view.programmeId, "times") : null,
          people: tabPath,
          requests: REQUESTS_PATH,
          // Each name in the week's people opens that person's week in the reading view.
          coursework: `${base}/coursework`,
          // Each name gets the way to move them to another group for good: never
          // on an incubator's run, or one with no other group to go to.
          move: movesHere ? `${base}/people` : null,
          movable,
          roomPath: `${groupApi}/room`,
          // The campus, in the Room panel: the programme's campus route, which asks again.
          campusAt: { roundId: view.roundId, programmeId: view.programmeId },
          pairs,
          // Places and Name: the programme's own routes, which count and check again.
          placesPath: `${groupApi}/places`,
          namePath: `${groupApi}/name`,
          // For a refusal's way to put it right, and where archiving goes next.
          self,
          person: `${base}/people`,
          allGroups: groupsViewPath(view.roundId, view.programmeId, "sessions"),
        }}
      />
    </ApplicationsRoot>
  );
}
