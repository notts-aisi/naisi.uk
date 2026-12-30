import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import {
  loadFacilitatorGroup,
  readNextEmailForHome,
  type GroupLeftRecently,
} from "@/lib/courses/facilitatorGroup";
import type { NextEmailLine } from "@/lib/courses/registerEnding";
import { facilitatorExplainerOn, type FacilitatorExplainer } from "@/lib/courses/explainers/readers";
import { readSlipsTonight } from "@/lib/courses/drawCard/reads";
import { resolveGroupCalendar } from "@/lib/courses/groupResolve";
import { drawPeople } from "@/lib/courses/packsAndCases/readers";
import { drawTitleWords } from "@/lib/courses/packsAndCases/words";
import { resolveSessions, sessionRange } from "@/lib/courses/sessions";
import { updateAudienceCounts } from "@/lib/courses/updates/audience";
import { loadRunGroups } from "@/lib/courses/updates/readers";
import { facilitatingOnRunOf } from "@/lib/courses/writtenAnswers/access";
import {
  firstSessionDayOf,
  isBeforeFirstSessionDay,
  readWhosComing,
  type WhosComingPerson,
} from "@/lib/courses/whosComing";
import { loadWrittenQueue } from "@/lib/courses/writtenAnswers/queue";
import { getAdminDb } from "@/lib/firebase/admin";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import { getCurrentUser } from "@/lib/firebase/session";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { normalizeCourseRun } from "@/lib/firestore/courses";

/**
 * WHAT A FACILITATOR'S HOME SAYS ABOUT THEIR GROUP (the facilitator's Home,
 * and, before the group's first session), beside what
 * the run's overview already says: how many are expected at the next session,
 * how many exercises wait for a review, when next week's email goes while it
 * is on its schedule, who left the group recently, the group's other
 * facilitators by first name, who has said they are coming, and how many an
 * update to the group reaches.
 *
 * WHO'S COMING is handed only to a facilitator of the group, only on a
 * day before the group's first session, and only about the people Publish has
 * told their group: each one's first name, and whether they have said they
 * are coming (`readWhosComing`). Never a reason, never anything else from an
 * application. An admin reads the group everywhere else, and is handed none
 * of it here: no admin's Home draws it.
 *
 *   GET  ->  FacilitatorSummary
 *
 * AN EXPLAINER an admin scheduled at the start of the group's next session
 * (the session the run's overview names for the group): how long, what
 * about, who gives it and who scheduled it, named as the reader sees people,
 * for Home's ticket, as the group page's ticket says it.
 *
 * THE SLIPS BEING HANDED OUT TONIGHT, for Home's card that points to the
 * pathways and cases page, handed only to a facilitator of the group: from
 * the start of the session that hands a week's slips out to the end of its
 * evening, while somebody has not got theirs (`readSlipsTonight`, the rule
 * the group page's card is pinned by), the week they are for, the session's
 * day and what the week gives out. Absent at any other time and for an admin
 * who does not facilitate the group; no draw is read to say so on any
 * other evening.
 *
 * WHO READS IT: a live facilitator of the group, and admins: the group
 * page's own gate. Everybody else, and a group that is not there, is one 403;
 * an admin is told the group is missing. A GET writes nothing.
 *
 * Every value is worked out by the module the group page draws from
 * (`src/lib/courses/facilitatorGroup.ts`), so Home and the group page never
 * disagree. Names only, never an address, and the answer is built field by
 * field.
 */

/** Next week's email, as Home says it: the states a session still to come can be in. */
export type HomeNextEmail = Exclude<NextEmailLine, { state: "missed" }>;

export type FacilitatorSummary = {
  groupId: string;
  /** The people taking part in the group: who is expected at the next session. */
  expected: number;
  /** Somebody placed in the group has not been told it yet. Never for an admin. */
  notYetTold: boolean;
  /**
   * How many people in the group were asked to accept it and have not answered yet, named to nobody here
   * (`placementIsNamedTo`), for the quiet line after Who's coming. Present only when somebody is; never for an admin.
   */
  notAnsweredYet?: number;
  /** Rows of exercises waiting for a review, as the group page lists them. */
  toReview: number;
  /**
   * Written answers waiting for the caller's feedback, as the group page's
   * Feedback to write lists them. Present only on a run whose weeks are
   * written as blocks; a run of the summer's weeks answers without it.
   */
  writtenToGive?: number;
  /** The week of each of them, oldest first, for Home's "3 week 2 answers". Present with `writtenToGive`. */
  writtenWeeks?: number[];
  /** The oldest of them, for Home's Write feedback: its week and whose it is. Present only when one waits. */
  writtenNext?: { weekNumber: number; uid: string };
  /** Null while next week's email is not on its schedule, or no email is left to go. */
  nextEmail: HomeNextEmail | null;
  /** Who left recently, by name, and the register they are off from. */
  leftRecently: GroupLeftRecently[];
  /** The group's other facilitators who stand behind the role, by first name, in the group's order. */
  coFacilitators: string[];
  /**
   * Before the group's first session's day, for a facilitator of the group:
   * each person Publish has told, by first name, and whether they have said
   * they are coming, the reader left out (a facilitator who holds a place is
   * one of the group's people). Null after that day, and for an admin.
   */
  whosComing: WhosComingPerson[] | null;
  /**
   * "Write to Group B (8)": who an update to the group is to and how many it
   * emails, counted as the group page's button counts, for Home's Say hello
   * before the group's first session's day. Null from that day, and for an
   * archived group: the group page has the button every week.
   */
  write: { people: number; emails: number; notYetTold: number } | null;
  /**
   * The explainer the group's next session starts with, as the ticket says
   * it, with that session's key so Home draws it on that session alone. Null
   * with none.
   */
  explainer: FacilitatorExplainer | null;
  /**
   * The slips being handed out tonight, for a facilitator of the group: the
   * week they are for, the hand-out session's date ("YYYY-MM-DD") and what
   * the week gives out ("Pathways and cases"). Absent at any other time, so
   * the answer is as it always was.
   */
  slips?: { weekNumber: number; handOutDateKey: string; title: string };
};

export async function GET(_req: Request, ctx: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await ctx.params;
  if (!isAddressableId(groupId)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const groupSnap = await db.collection("courseGroups").doc(groupId).get();
  const group = groupSnap.exists ? normalizeCourseGroup(groupSnap.id, groupSnap.data() ?? {}) : null;
  const isAdmin = actor.role === "admin";
  const facilitates = Boolean(
    group && !group.archived && isNamedWithStanding(actor, "courseGroups.facilitatorUids", group.facilitatorUids),
  );
  if (!isAdmin && !facilitates) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!group || !isAddressableId(group.runId)) return NextResponse.json({ error: "Group not found" }, { status: 404 });

  const runSnap = await db.collection("courseRuns").doc(group.runId).get();
  if (!runSnap.exists || (runSnap.data() ?? {}).destroying === true) {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }
  const run = normalizeCourseRun(runSnap.id, runSnap.data() ?? {});
  const now = new Date();
  const model = await loadFacilitatorGroup(db, run, group, { isAdmin, actor }, now);
  // The group's next session, on its own calendar, as the overview names it.
  const next = sessionRange(resolveSessions(run, group, resolveGroupCalendar(run, group, now).calendar), now).next;
  const [line, writtenQueue, explainer, slips] = await Promise.all([
    readNextEmailForHome(db, run, group, model.scheduled, now),
    loadWrittenQueue(db, actor, run, group),
    facilitatorExplainerOn(db, actor, run.id, group.id, next?.sessionKey),
    // The group's people as the group page puts them in the draw; a read that fails says nothing.
    facilitates
      ? readSlipsTonight(db, { run, group, now, people: async () => drawPeople(model.people, model.facilitators, facilitatingOnRunOf(group, await loadRunGroups(db, run.id))) }).catch((err: unknown) => {
          console.error("[group summary] the slips read failed", group.id, err);
          return null;
        })
      : Promise.resolve(null),
  ]);
  // Who's coming: a facilitator's, before the first session's day, about the
  // people the facilitator's own view of the group lists (told, taking part),
  // the reader left out: a facilitator who holds a place is one of the
  // group's people, and is not told whether they themselves have said so.
  const whosComing =
    !isAdmin && isBeforeFirstSessionDay(firstSessionDayOf(run, group, now), now)
      ? await readWhosComing(
          db,
          run.id,
          model.people
            .filter((person) => person.uid !== actor.uid)
            .map((person) => ({ uid: person.uid, firstName: person.firstName })),
        )
      : null;
  // The way to write to the group, for Home's Say hello, counted as the group
  // page counts it: only while Home draws it, before the first session's day.
  const [count] =
    !group.archived && isBeforeFirstSessionDay(firstSessionDayOf(run, group, now), now)
      ? await updateAudienceCounts(db, run, await loadRunGroups(db, run.id), { groupIds: [group.id] }, actor.uid)
      : [];

  const answer: FacilitatorSummary = {
    groupId: group.id,
    expected: model.expected,
    notYetTold: model.notYetTold,
    ...(model.notAnsweredYet > 0 ? { notAnsweredYet: model.notAnsweredYet } : {}),
    toReview: model.toReview.length,
    ...(writtenQueue !== null ? { writtenToGive: writtenQueue.length, writtenWeeks: writtenQueue.map((row) => row.weekNumber) } : {}),
    ...(writtenQueue && writtenQueue[0] ? { writtenNext: { weekNumber: writtenQueue[0].weekNumber, uid: writtenQueue[0].uid } } : {}),
    nextEmail: line && line.state !== "missed" ? line : null,
    leftRecently: model.leftRecently.map((person) => ({
      uid: person.uid,
      name: person.name,
      firstName: person.firstName,
      leftDateKey: person.leftDateKey,
      from: person.from,
    })),
    coFacilitators: model.facilitators.filter((person) => person.uid !== actor.uid).map((person) => person.firstName),
    whosComing: whosComing
      ? whosComing.map((person) => ({ firstName: person.firstName, coming: person.coming }))
      : null,
    write: count ? { people: count.people, emails: count.emails, notYetTold: count.notYetTold } : null,
    explainer: explainer
      ? {
          sessionKey: explainer.sessionKey,
          minutes: explainer.minutes,
          topic: explainer.topic,
          by: explainer.by,
          scheduledBy: explainer.scheduledBy,
          fromWeekNumber: explainer.fromWeekNumber,
        }
      : null,
    ...(slips ? { slips: { weekNumber: slips.weekNumber, handOutDateKey: slips.handOut.session.dateKey, title: drawTitleWords(slips.draw) } } : {}),
  };
  return NextResponse.json(answer);
}
