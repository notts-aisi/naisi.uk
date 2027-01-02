import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { londonClockLabel, londonDayLabel } from "@/lib/courses/londonLabels";
import { readRunSessionReports, type RunReportView } from "@/lib/courses/sessionReports/readers";
import { leadFirstNames } from "@/lib/courses/sessionReports/context";
import { reportAnchorId, shouldKnowLabel } from "@/lib/courses/sessionReports/words";
import { sessionKey } from "@/lib/firestore/courses";
import { accountNamesOf, nameForViewer, type NameViewer } from "@/lib/names/staffName";
import { feedbackViewPath } from "./paths";
import type { FeedbackSource, WeekSource } from "./source";
import { sessionReportKey, sessionsMeetingIn, sessionsReportedIn } from "./source";
import type { FacilitatorsWeekView, NotInCard, ReportCardView } from "./types";
import { metWords, reportsLine, sentWords } from "./words";

/**
 * FROM FACILITATORS, ON AN INTAKE'S FEEDBACK TAB: one week's session reports
 * as cards, for the intake's leads and admins, built on the server through the
 * reports page's own reader (`readRunSessionReports`, named by the names rule
 * for the reader) and handed over as the cards draw them.
 *
 *  - A REPORT IN TWO PARTS draws part two alone: how it went in its words,
 *    what the lead should know, and whether the facilitator wants a hand
 *    with what would help. Part one ("Anybody to mention?") is never drawn
 *    here: the notes about people stay on the person's own page and the
 *    reports page, for the readers the notes' own module allows.
 *  - AN OLDER REPORT OF THE EIGHT QUESTIONS draws today's card, whole.
 *  - ORDER: the reports that want a hand, then the new ones (sent after the
 *    reader last looked at this view), then the rest in the order the
 *    reports page lists them (by group, in meeting order), then each
 *    session of the week that has ENDED with no report on it. A report
 *    answers for its own session, so a group that meets twice in a week
 *    with one report in still shows its other session.
 *  - TWO NAMED PLACES, EMPTY HERE, for the pieces that fill them: each
 *    report's `followUpSlot` (Follow up, or the line it puts in Needs you)
 *    and each group's `remindSlot` (its reminder line, and Remind).
 *
 * Who may read is the page's gate (`openFeedbackTab`); nothing here asks.
 */

/** One name, or "Odile Marr and Teo Vance", from the group's facilitators' accounts by the names rule. */
async function facilitatorNames(db: Firestore, uids: readonly string[], viewer: NameViewer): Promise<Map<string, string>> {
  const addressable = [...new Set(uids)].filter((uid) => uid && !uid.includes("/"));
  const out = new Map<string, string>();
  if (addressable.length === 0) return out;
  for (const snap of await db.getAll(...addressable.map((uid) => db.collection("users").doc(uid)))) {
    out.set(snap.id, nameForViewer(viewer, accountNamesOf(snap.exists ? (snap.data() ?? {}) : {}), "NAISI member"));
  }
  return out;
}

function andList(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Whether a report was sent after the reader last looked at this view (never looked: every report). */
function sentAfter(report: Pick<RunReportView, "sentAt">, lastLook: Date | null): boolean {
  return lastLook === null || (report.sentAt !== null && report.sentAt.getTime() > lastLook.getTime());
}

/** Each sent report of the run, by week, as the reports page reads them for this reader. */
export async function readWeekReports(db: Firestore, runId: string, viewer: NameViewer): Promise<Map<number, RunReportView[]>> {
  const weeks = await readRunSessionReports(db, runId, viewer);
  return new Map(weeks.map((week) => [week.weekNumber, week.reports] as const));
}

/** How many reports of each week came after the reader last looked at From facilitators. */
export function facilitatorsNews(reports: ReadonlyMap<number, readonly RunReportView[]>, lastLook: Date | null): Map<number, number> {
  const out = new Map<number, number>();
  for (const [weekNumber, list] of reports) {
    const fresh = list.filter((report) => sentAfter(report, lastLook)).length;
    if (fresh > 0) out.set(weekNumber, fresh);
  }
  return out;
}

/** One report as its card draws it. */
function cardOf(report: RunReportView, lastLook: Date | null, knowLabel: string): ReportCardView {
  const isNew = sentAfter(report, lastLook);
  const sent = report.sentAt ? sentWords(report.groupName, londonDayLabel(report.sentAt), londonClockLabel(report.sentAt)) : report.groupName;
  const followUpSlot = null;
  if (!report.twoPart) {
    // Today's card, whole: an older report of the eight questions, nothing of a report in two parts in it.
    return { kind: "eight", id: report.id, anchorId: reportAnchorId(report.id), isNew, wantsHand: false, report: { ...report }, followUpSlot };
  }
  const { how, wantsHand, handNote } = report.twoPart;
  return {
    kind: "two-part",
    id: report.id,
    anchorId: reportAnchorId(report.id),
    writerName: report.writerName,
    groupName: report.groupName,
    sent,
    isNew,
    wantsHand: wantsHand === true,
    how,
    knowLabel,
    forLead: report.forLead,
    hand: wantsHand === null ? null : { wanted: wantsHand, note: wantsHand ? handNote : "" },
    followUpSlot,
  };
}

/** One week of From facilitators for this reader. `lastLook` is when they last looked at this view, or null. */
export async function facilitatorsWeekOf(
  db: Firestore,
  source: FeedbackSource,
  week: WeekSource,
  input: { roundId: string; programmeId: string; reports: ReadonlyMap<number, readonly RunReportView[]>; viewer: NameViewer; lastLook: Date | null; now: Date },
): Promise<FacilitatorsWeekView> {
  const { lastLook, now } = input;
  const listed = input.reports.get(week.weekNumber) ?? [];
  const knowLabel = shouldKnowLabel(await leadFirstNames(db, source.run.id));
  const cards = listed.map((report) => cardOf(report, lastLook, knowLabel));
  const rank = (card: ReportCardView) => (card.wantsHand ? 0 : card.isNew ? 1 : 2);
  const ordered = cards.map((card, at) => ({ card, at })).sort((a, b) => rank(a.card) - rank(b.card) || a.at - b.at).map(({ card }) => card);

  // Each session of the week that has ended with no report on it: a report answers for its own session.
  const reported = new Set(listed.map((report) => sessionReportKey(report.groupId, sessionKey(report.weekNumber, report.occurrence))));
  const ended = week.sessions.filter((session) => {
    const end = session.endsAt ?? session.startsAt;
    return end !== null && end.getTime() <= now.getTime() && !reported.has(sessionReportKey(session.groupId, session.sessionKey));
  });
  const groups = new Map(source.groups.map((group) => [group.id, group] as const));
  const names = await facilitatorNames(db, [...new Set(ended.map((session) => session.groupId))].flatMap((groupId) => groups.get(groupId)?.facilitatorUids ?? []), input.viewer);
  const notIn: NotInCard[] = ended.map((session) => {
    const who = (groups.get(session.groupId)?.facilitatorUids ?? []).map((uid) => names.get(uid) ?? "").filter(Boolean);
    const startsAt = session.startsAt ?? now;
    return {
      groupId: session.groupId,
      sessionKey: session.sessionKey,
      title: andList(who) || session.groupName,
      groupName: session.groupName,
      met: metWords(session.groupName, londonDayLabel(startsAt), londonClockLabel(startsAt)),
      remindSlot: null,
    };
  });
  const hand = ordered.filter((card) => card.wantsHand).length;
  return {
    weekNumber: week.weekNumber,
    // Sessions, as Not in yet counts them: a group that meets twice is two of the "of".
    line: listed.length > 0 || notIn.length > 0 ? reportsLine(sessionsReportedIn(week), sessionsMeetingIn(week), hand) : null,
    counts: { in: sessionsReportedIn(week), of: sessionsMeetingIn(week) },
    href: feedbackViewPath(input.roundId, input.programmeId, "facilitators", week.weekNumber),
    cards: ordered,
    notIn,
  };
}
