import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { reportedSessionsByWeek } from "@/lib/courses/sessionReports/readers";
import { readCheckInWeeks } from "@/lib/firestore/checkInWeeks";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { normalizeCourseWeek, type CourseRunDoc } from "@/lib/firestore/courses";
import type { CheckInSurveyDoc, SurveyAnswerDoc } from "@/lib/firestore/surveys";
import { answersOf, checkInsOfRun, closedOn, sentCountOf } from "../repo";
import { leadWeekOf, weekHasBegun, type LeadCheckInWeek, type WeekSession } from "../checkIns/model";
import { marksOf, ofProgramme, readRunWeeks, sessionsOf, weekNumbersOf } from "../checkIns/weeks";

/**
 * WHAT AN INTAKE'S FEEDBACK TAB IS READ FROM, on the server, once its page's
 * gate has admitted the reader (the intake's lead, a co-lead who stands, or
 * an admin, `loadHubProgrammeRun`): nothing here asks who is reading, so nothing here
 * may be called before that decision, and nothing here leaves for a browser.
 * The views (`./participants.ts`, `./facilitators.ts`) and the line of weeks
 * (`./tiles.ts`) take what they need from it and hand the page only that.
 *
 *  - THE WEEKS are the run's taught weeks and every week a check-in was
 *    opened for (`weekNumbersOf`, as the lead's Check-ins reader has them).
 *  - THE CHECK-INS ARE READ A WEEK AT A TIME, ONCE THE WEEK IS FIXED, for an
 *    admin as for the lead: only the check-ins the week was fixed with
 *    (the week's record, read through `readCheckInWeeks`, written by the
 *    scheduler's job the first time the week was whole), and their answers
 *    only then. A week not fixed yet is read
 *    not at all, not even how many have answered it so far. The floors are
 *    the lead's, asked of `leadWeekOf` alone: totals from three answers and
 *    comments from five, counted as people who answered the week.
 *  - THE REPORTS are counted here by week and SESSION
 *    (`reportedSessionsByWeek`, which reads no word of one): a report answers
 *    for its own session, so "{r} of {g} reports are in" counts the same
 *    thing as "Not in yet". From facilitators reads them whole through the
 *    reports page's own reader.
 *
 * The answers read here carry their writer's account: they stay on the
 * server, in `WeekSource.sets`, and every view built from them hands the
 * page numbers, words and marks of what is new, never a name, an account or
 * the time of one answer (`tests/feedback-tab.test.mjs` walks what each
 * view hands the page).
 */

export type FeedbackReader = "admin" | "lead";

/** One check-in a week was fixed with, and its answers: the server's alone. */
export type CheckInSetRead = { survey: CheckInSurveyDoc; answers: SurveyAnswerDoc[]; of: number };

/** One session of the week, of one of the run's groups that still meet. */
export type WeekGroupSession = { groupId: string; groupName: string; sessionKey: string; startsAt: Date | null; endsAt: Date | null };

export type WeekSource = {
  weekNumber: number;
  /** The week's title, from the run's own copy of the week ("" for none). */
  title: string;
  /** The lead's reading of the week's check-ins, with its floors: `leadWeekOf`'s own answer. */
  lead: LeadCheckInWeek;
  /** The scheduler has fixed the week's check-ins: only then is anything of them read. */
  fixed: boolean;
  /** When the scheduler fixed them, or null while not fixed (or when the record cannot say). */
  frozenAt: Date | null;
  /** The check-ins the week was fixed with, with their answers. Empty while it is not fixed. */
  sets: CheckInSetRead[];
  /**
   * Every check-in opened for the week, fixed with it or not, by when its
   * session started: an id and its group's name, nothing of its answers. An
   * admin's way to each group's check-in on the admins' own pages.
   */
  checkIns: Array<{ id: string; groupName: string }>;
  /** When its last check-in closed, or null when none can be said. */
  closedAt: Date | null;
  /** Each session of the week that is not called off, of a group that still meets, by when it starts. */
  sessions: WeekGroupSession[];
  /** A session of it has started, or one of its check-ins exists. */
  begun: boolean;
  /**
   * Each session with a sent report on it, as `sessionReportKey` makes it;
   * counted against `sessions` by `sessionsReportedIn`.
   */
  reportedSessions: string[];
  /** How many reports it has, from any group. */
  reports: number;
};

export type FeedbackSource = {
  run: CourseRunDoc;
  /** The run's groups that still meet. */
  groups: CourseGroupDoc[];
  weeks: WeekSource[];
  /** The week under way: the latest that has begun and is not fixed yet, or null. */
  thisWeek: number | null;
};

/** Each week's title from the run's own weeks, by number. */
async function weekTitles(db: Firestore, runId: string): Promise<Map<number, string>> {
  const snap = await db.collection("courseRuns").doc(runId).collection("weeks").get();
  const out = new Map<number, string>();
  for (const doc of snap.docs) {
    const week = normalizeCourseWeek(doc.id, doc.data() ?? {});
    if (week.weekNumber > 0) out.set(week.weekNumber, week.title);
  }
  return out;
}

/** The latest close among a week's check-ins. */
function lastClose(sets: readonly CheckInSetRead[]): Date | null {
  let latest: Date | null = null;
  for (const { survey } of sets) {
    const closed = closedOn(survey);
    if (closed && (!latest || closed.getTime() > latest.getTime())) latest = closed;
  }
  return latest;
}

/**
 * Read the tab's source for one intake's run: null when the run is not there
 * or is being destroyed. `roundId` and `programmeId` are the term's and the
 * intake's ids, which an intake's check-ins carry.
 */
export async function readFeedbackSource(
  db: Firestore,
  input: { roundId: string; programmeId: string; runId: string; now: Date },
): Promise<FeedbackSource | null> {
  const { roundId, programmeId, runId, now } = input;
  const read = await readRunWeeks(db, runId);
  if (!read) return null;
  const { run, groups } = read;
  const [ofRun, frozen, titles, reported] = await Promise.all([
    checkInsOfRun(db, run.id),
    readCheckInWeeks(db, run.id),
    weekTitles(db, run.id),
    reportedSessionsByWeek(db, run.id),
  ]);
  const checkIns = ofProgramme(ofRun, roundId, programmeId);
  const sessions: WeekSession[] = sessionsOf(run, groups);
  const marks = marksOf(checkIns, now);
  const names = new Map(groups.map((group) => [group.id, group.name.trim() || "Untitled group"] as const));

  // Answers only for the check-ins a fixed week names: nothing of a week not fixed yet is read.
  const fixedSets = new Map<number, CheckInSetRead[]>();
  await Promise.all(
    [...frozen.entries()].map(async ([weekNumber, record]) => {
      const named = new Set(record.surveyIds);
      const surveys = checkIns.filter((survey) => survey.audience.weekNumber === weekNumber && named.has(survey.id));
      const sets = await Promise.all(surveys.map(async (survey) => ({ survey, answers: await answersOf(db, survey), of: sentCountOf(survey) })));
      fixedSets.set(weekNumber, sets);
    }),
  );

  const weeks: WeekSource[] = weekNumbersOf(read.weeks, checkIns).map((weekNumber) => {
    const record = frozen.get(weekNumber) ?? null;
    const sets = record ? (fixedSets.get(weekNumber) ?? []) : [];
    const lead = leadWeekOf(
      weekNumber,
      record !== null,
      sets.map(({ survey, answers, of }) => ({ items: survey.items, answers, of })),
    );
    const own = sessions
      .filter((session) => session.weekNumber === weekNumber && !session.cancelled && names.has(session.groupId))
      .map((session) => ({
        groupId: session.groupId,
        groupName: names.get(session.groupId) ?? "Untitled group",
        sessionKey: session.sessionKey,
        startsAt: session.startsAt,
        endsAt: session.endsAt,
      }))
      .sort((a, b) => (a.startsAt?.getTime() ?? Number.MAX_SAFE_INTEGER) - (b.startsAt?.getTime() ?? Number.MAX_SAFE_INTEGER) || a.groupName.localeCompare(b.groupName));
    const counted = reported.find((entry) => entry.weekNumber === weekNumber);
    return {
      weekNumber,
      title: titles.get(weekNumber) ?? "",
      lead,
      fixed: record !== null,
      frozenAt: record ? (record.frozenAt ?? null) : null,
      sets,
      checkIns: checkIns
        .filter((survey) => survey.audience.weekNumber === weekNumber)
        .map((survey) => ({ id: survey.id, groupName: survey.checkIn.groupName || names.get(survey.audience.groupId) || "Untitled group" })),
      closedAt: lastClose(sets),
      sessions: own,
      begun: record !== null || weekHasBegun(weekNumber, sessions, marks, now),
      reportedSessions: [...new Set((counted?.sessions ?? []).map((on) => sessionReportKey(on.groupId, on.sessionKey)))].sort(),
      reports: counted?.reports ?? 0,
    };
  });
  const under = weeks.filter((week) => week.begun && !week.fixed && week.sessions.some((session) => session.startsAt !== null && session.startsAt.getTime() <= now.getTime()));
  return { run, groups, weeks, thisWeek: under.length > 0 ? under[under.length - 1].weekNumber : null };
}

/** One session of one group, as a report on it is counted: `{groupId}__{sessionKey}`. */
export function sessionReportKey(groupId: string, sessionKey: string): string {
  return `${groupId}__${sessionKey}`;
}

/** How many sessions meet in a week: the "of" of its reports, one report a session. */
export function sessionsMeetingIn(week: Pick<WeekSource, "sessions">): number {
  return week.sessions.length;
}

/** How many of a week's sessions have a report in: the "{r}" of "{r} of {g} reports are in". */
export function sessionsReportedIn(week: Pick<WeekSource, "sessions" | "reportedSessions">): number {
  const reported = new Set(week.reportedSessions);
  return week.sessions.filter((session) => reported.has(sessionReportKey(session.groupId, session.sessionKey))).length;
}
