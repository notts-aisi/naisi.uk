import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import {
  beforeGroupsPayloadOf,
  openToParticipants,
  shutWeeksEmptied,
  placeNoGroupPayloadOf,
  groupCardsFor,
  groupWithNoFacts,
  weekIndexOf,
  weekScheduleOf,
  type OverviewPayload,
} from "@/app/api/courses/runs/[runId]/overview/route";
import { NO_OWN_WORK, thisWeekCourseOf, weekEntryFacts } from "@/lib/courses/overviewWeek";
import { readRunExplainers } from "@/lib/courses/explainers/readers";
import { resolveGroupCalendar, resolveGroupCalendars, resolveWeekDocs, type GroupCalendar, type ResolvedWeekEntry } from "@/lib/courses/groupResolve";
import type { OwnPicks } from "@/lib/courses/packsAndCases/readers";
import { resolveSessions, type ResolvedSession } from "@/lib/courses/sessions";
import { workCloseOf, workClosesAt } from "@/lib/courses/weekWork/closes";
import { runTaughtWeeks } from "@/lib/courses/weekPlan";
import { ownCurrentWeek } from "@/lib/courses/ownWeek";
import { weekWorkState, weekWorkWire, type WeekWorkWire } from "@/lib/courses/weekWork/model";
import { NO_GROUP, weekDueOf, type SessionSource } from "@/lib/courses/weekWork/sessionDue";
import type { CourseExplainerDoc } from "@/lib/firestore/courseExplainers";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { normalizeCourseWeek, weekDocId, type CourseWeekDoc } from "@/lib/firestore/courses";
import type { SeeAsPlace } from "./reader";
import type { SeeAsRole } from "./roles";
import type { SeeAsRun } from "./run";

/**
 * THE PAGE'S OWN READ FOR A READER WHO IS NOBODY: the payload the member's
 * week page is drawn from (`GET /api/courses/runs/[runId]/overview`), built
 * for one of "See it as"'s readers from the run's own documents and the
 * route's own pieces (`weekIndexOf`, `weekEntryFacts`, `weekScheduleOf`,
 * `groupCardsFor`, `beforeGroupsPayloadOf`), never a copy of them, with the
 * reader's own facts EMPTY: no box written, nothing ticked, sent, finished,
 * picked or given, no feedback, no attendance.
 *
 * - A participant (and a co-facilitator, who is drawn as one): a place in
 *   `group`, told, nothing done; with no group (a course whose groups are not
 *   made yet) a place in none, so nothing is dated.
 * - A facilitator: a facilitator of `group`, taking part as themselves; with
 *   no group, a facilitator of a group that has no facts yet, so their own
 *   work is still drawn and nothing is dated.
 * - Somebody with a place and no group yet: on a combined form, week 1 as
 *   week 1's door hands it to them (`beforeGroupsPayloadOf`); on a course of
 *   a per-course term, the course as its own door hands it to them
 *   (`placeNoGroupPayloadOf`); each when its door is open for a place
 *   (`place`), nothing otherwise.
 *
 * NEVER HANDED: the meeting link (each group card is built with the link's
 * gate shut), any person's name but the group's facilitators', and anything
 * read for a person. The reader's id is empty and matches no document.
 *
 * "Exactly" is held by `tests/see-as-payload-agrees.test.mjs`: for a seeded
 * participant and facilitator with nothing done, and a holder before groups
 * go out, this deep-equals the route's own answer but for the fields that
 * name them or their place.
 *
 * A WEEK AS TYPED (`typed`): the week editor's "See it as" hands the run's
 * week as its page holds it, saved or not (the week as stored, with the title
 * and blocks typed laid over it). It is put in the place of the run's own
 * week, and every other week is read as it is stored. A group with its own
 * copy of that week reads the copy, which the typing never reaches, so for
 * its reader nothing changes. With none handed, nothing changes.
 */

/** The weeks as the reader reads them, with the week as typed in the place of the same week: the run's own; none where their group has its own copy. */
function withTyped(entries: ResolvedWeekEntry[], typed: CourseWeekDoc | null): ResolvedWeekEntry[] {
  if (!typed) return entries;
  if (entries.some((entry) => entry.week.id === typed.id && entry.source === "group")) return entries;
  const laid: ResolvedWeekEntry[] = [...entries.filter((entry) => entry.week.id !== typed.id), { source: "run", week: typed }];
  // In the order the weeks are read in (`resolveWeekDocs`: by id).
  return laid.sort((a, b) => (a.week.id < b.week.id ? -1 : a.week.id > b.week.id ? 1 : 0));
}

/** No pack picked or given, no case, no ready mark. */
const NOTHING_PICKED: OwnPicks = { packs: {}, cases: {}, ready: [] };

/**
 * The payload for `role`, reading as `group` (null on a course with no live
 * group, and for somebody with a place and no group yet). Null for somebody
 * with a place and no group yet when both doors are shut to a place (`place`
 * null).
 */
export async function seeAsPayload(
  db: Firestore,
  seeAs: SeeAsRun,
  role: SeeAsRole,
  group: CourseGroupDoc | null,
  place: SeeAsPlace | null,
  now: Date = new Date(),
  typed: CourseWeekDoc | null = null,
): Promise<OverviewPayload | null> {
  const { run } = seeAs;
  const thisWeekCourse = thisWeekCourseOf(seeAs.courseDoc);

  if (role === "no-group") {
    if (!place) return null;
    if (place.kind === "no-group") {
      // A course of a per-course term: every week of the run as somebody with a place and no group reads it.
      const weekEntries = withTyped(await resolveWeekDocs(db, run.id, null), typed);
      // The door opens only on a course of a per-course term, whose weeks never close for work (`workCloseOf`).
      const close = workCloseOf(run, seeAs.groups, true);
      // Where each week written as blocks stands for somebody with no group: no session, nothing late.
      const weekWorks = new Map(
        weekEntries.flatMap(({ week }) =>
          Array.isArray(week.blocks)
            ? [[week.id, weekWorkWire(weekWorkState({ due: weekDueOf(NO_GROUP, week.weekNumber), ...close, facts: null, now }), now)] as const]
            : [],
        ),
      );
      return placeNoGroupPayloadOf({
        run,
        weekEntries,
        programme: seeAs.programme,
        leadFirstName: seeAs.leadFirstName,
        leadFirstNames: seeAs.leadFirstNames,
        shownCrest: seeAs.shownCrest,
        thisWeekCourse,
        work: NO_OWN_WORK,
        weekWorks,
        // Nothing picked, as `NOTHING_PICKED` says of every week.
        picks: new Map<string, OwnPicks>(),
        wordRule: seeAs.wordRule,
        place: place.place,
        roles: { isReviewer: false, isTrackLead: false },
        now,
      });
    }
    const weekSnap = await db.collection("courseRuns").doc(run.id).collection("weeks").doc(weekDocId(1)).get();
    const stored = weekSnap.exists ? normalizeCourseWeek(weekSnap.id, weekSnap.data() ?? {}) : null;
    const week = typed && typed.id === weekDocId(1) ? typed : stored;
    // Where week 1 stands for somebody with no group: no session, nothing late, open until the programme closes.
    const weekWork: WeekWorkWire | null =
      week && Array.isArray(week.blocks)
        ? weekWorkWire(weekWorkState({ due: weekDueOf(NO_GROUP, 1), closesAt: workClosesAt(run, seeAs.groups), facts: null, now }), now)
        : null;
    return beforeGroupsPayloadOf({
      run,
      week,
      programme: seeAs.programme,
      leadFirstName: seeAs.leadFirstName,
      leadFirstNames: seeAs.leadFirstNames,
      wordRule: seeAs.wordRule,
      shownCrest: seeAs.shownCrest,
      thisWeekCourse,
      work: NO_OWN_WORK,
      weekWork,
      place: place.place,
      roles: { isReviewer: false, isTrackLead: false },
      now,
    });
  }

  const facilitator = role === "facilitator";
  // The one group every top-level field resolves through, as the route's `ownGroup` is for a placed
  // participant or the facilitator of one group; none on a course with no live group.
  const ownGroup = group;
  const scheduled = run.status !== "draft";
  const asScheduled = (resolved: GroupCalendar): GroupCalendar => (scheduled ? resolved : { ...resolved, currentWeek: null });
  const calendars = resolveGroupCalendars(run, ownGroup ? [ownGroup] : [], now);
  const runCalendar = asScheduled(resolveGroupCalendar(run, null, now));
  const groupCalendarOf = (each: CourseGroupDoc | null): GroupCalendar => {
    if (!each) return runCalendar;
    const resolved = calendars.get(each.id);
    return resolved ? asScheduled(resolved) : asScheduled(resolveGroupCalendar(run, each, now));
  };
  // This week for them, by the one function the route asks (`ownCurrentWeek`): the week of the group's next session
  // that has not ended, on a course of a per-course term; the calendar with no group, and on every other course.
  // Worked out once, for the top-level fields; laid over the group's card for a participant only, as the route lays
  // it over a participant's own group's: a facilitator's panel keeps the group's calendar.
  const groupOwn = groupCalendarOf(ownGroup);
  const sessionLists = ownGroup ? [resolveSessions(run, ownGroup)] : [];
  const own: GroupCalendar = { ...groupOwn, currentWeek: ownCurrentWeek({ calendar: groupOwn.currentWeek, plan: groupOwn.calendar, perCourse: seeAs.namedForCertain, sessionLists, now }) };
  const calendarFor = (each: CourseGroupDoc | null): GroupCalendar => (!facilitator && each !== null && each.id === ownGroup?.id ? own : groupCalendarOf(each));
  const calendar = own.calendar;

  const [weekEntries, explainers] = await Promise.all([
    resolveWeekDocs(db, run.id, ownGroup?.id ?? null).then((entries) => withTyped(entries, typed)),
    ownGroup
      ? readRunExplainers(db, run.id).catch(() => [] as CourseExplainerDoc[])
      : Promise.resolve([] as CourseExplainerDoc[]),
  ]);

  // The group's card, built with the link's gate shut and nobody left out of its facilitators.
  const toCard = groupCardsFor({
    run,
    calendarFor,
    now,
    explainers,
    canSeeMeetingUrlFor: () => false,
    nameByUid: seeAs.namesByUid,
    actor: { uid: "" },
    ownLearnerGroup: null,
    liveEnrolment: null,
  });
  const cards = ownGroup ? [toCard(ownGroup)] : facilitator ? [groupWithNoFacts(own)] : [];

  const { weeks, forkedWeekIds } = weekIndexOf(weekEntries, false);
  const blocksByWeekId = new Map(weekEntries.flatMap(({ week: w }) => (Array.isArray(w.blocks) ? [[w.id, w.blocks] as const] : [])));
  // Which weeks are open to them, by the one function, as the route works it out: for a participant on a course
  // of a per-course term, the run's own weeks marked ready; for a facilitator (staff), and on a combined form,
  // each published week, as before.
  const perCourse = seeAs.perCourse && !facilitator;
  const runWeeksForReady = !perCourse ? [] : weekEntries.some((entry) => entry.source === "group") ? await resolveWeekDocs(db, run.id, null) : weekEntries;
  const openWeeks = openToParticipants(perCourse, weeks, runWeeksForReady);
  // Their sessions: the group's, on the group's own calendar, as the route reads a placed participant's.
  const ownSessionsAll: ResolvedSession[] = resolveSessions(run, ownGroup, calendar);
  const weekSchedule = ownSessionsAll.filter((session) => session.occurrence === 1).map((session) => weekScheduleOf(session, ownGroup, openWeeks, now));
  // The sessions their work is due by: the group's, as the route's `sessionSourceFor` reads them, told from the start.
  const source: SessionSource = ownGroup ? { sessionLists: [resolveSessions(run, ownGroup)], toldAt: null } : NO_GROUP;
  // The run's close for work, by the kind of course it is, as the route reads it: none on a per-course term.
  const close = workCloseOf(run, seeAs.groups, seeAs.perCourse);
  for (const entry of weeks) {
    const blocks = blocksByWeekId.get(entry.id);
    weekEntryFacts(entry, blocks, {
      wordRule: seeAs.wordRule,
      work: blocks ? weekWorkWire(weekWorkState({ due: weekDueOf(source, entry.weekNumber), ...close, facts: null, now }), now) : null,
      takesPart: true,
      ownWork: NO_OWN_WORK,
      picks: NOTHING_PICKED,
      learnerGroupFacilitators: !facilitator && ownGroup ? ownGroup.facilitatorUids : [],
      hasGroup: ownGroup !== null,
      dueSessions: ownSessionsAll,
      thisWeekCourse,
      answersReadBy: facilitator ? "lead" : "facilitators",
      now,
    });
  }

  // Who they ask to swap a pack or a case: their group's facilitators; nobody, for a facilitator's own pick.
  const askToSwap = ownGroup
    ? ownGroup.facilitatorUids.map((uid) => (seeAs.namesByUid.get(uid) ?? "").trim().split(/\s+/)[0] ?? "").filter(Boolean)
    : [];
  return {
    run: {
      id: run.id,
      courseId: run.courseId,
      courseTitle: run.courseTitle,
      label: run.label,
      academicYear: run.academicYear,
      status: run.status,
      startDate: calendar.startDate,
      weekPlan: calendar.weekPlan,
      totalWeeks: own.totalWeeks,
      planWeekCount: runTaughtWeeks(run),
    },
    calendarSource: calendar.source,
    currentWeek: own.currentWeek,
    // A participant on a course of a per-course term is handed nothing of a week shut to them.
    weeks: perCourse ? shutWeeksEmptied(weeks, openWeeks) : weeks,
    weekSchedule,
    askToSwap,
    askToSwapPicked: facilitator ? [] : askToSwap,
    programme: seeAs.programme ? { name: seeAs.programme.shortName, kind: seeAs.programme.kind, leadFirstName: seeAs.programme.leadFirstName } : null,
    leadFirstName: seeAs.leadFirstName,
    // Every lead, only when more than one stands, as the overview route answers it.
    ...(seeAs.leadFirstNames.length > 1 ? { leadFirstNames: [...seeAs.leadFirstNames] } : {}),
    wordRule: seeAs.wordRule,
    shownCrest: seeAs.shownCrest,
    forkedWeekIds,
    enrolment: facilitator
      ? { status: "active", role: "facilitator", groupId: null, joinedWeekNumber: 1 }
      : { status: "active", role: "learner", groupId: ownGroup?.id ?? null, joinedWeekNumber: 1 },
    // A group with no facts yet is not anybody's group: it is listed for the facilitator, and named nowhere.
    group: ownGroup ? (cards[0] ?? null) : null,
    groups: cards,
    ownAttendance: null,
    finished: false,
    access: { isAdmin: false, isEnrolled: !facilitator, isFacilitator: facilitator, isReviewer: false, isTrackLead: false },
    beforeGroups: null,
    whatsNext: null,
    certificateNeeds: null,
  };
}
