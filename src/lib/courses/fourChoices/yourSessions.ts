import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { dueSessionsOf } from "@/lib/courses/dueAt/rule";
import { linesOf, type LineReads } from "@/lib/courses/dueAt/line";
import { resolveSessions, sessionInstants, type ResolvedSession } from "@/lib/courses/sessions";
import { dayWords } from "@/lib/courses/sessionChange/words";
import { tonightWord } from "@/lib/courses/memberPageWords";
import { attendanceDocId, normalizeCourseAttendance } from "@/lib/firestore/courseAttendance";
import type { CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { sessionModeForWeek, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import type { CourseRunDoc } from "@/lib/firestore/courses";
import { londonKeyOf, nextDayKey, type WeekState, type YourWeek } from "./pageWords";

/**
 * YOUR SESSIONS, ONE ROW A WEEK, for a participant on an intake's course:
 * each week they were or are due at a session (`linesOf`, the one line a
 * person has for a week), with its day, the group and room it is at (the
 * host's, in a week they went to another session; no room for a week held
 * online) and how it counted, as
 * the line says it: in person, online, missed, or a session that did not
 * happen; for a week still to come, tonight, today, tomorrow or to come. A
 * session over whose register is not finished says nothing yet.
 *
 * Never a count, and nothing against what a certificate needs: that is said
 * at its own step. Only the person's own place and the registers of the
 * sessions they were due at are read, by their ids.
 */

export type { YourWeek };

export async function yourSessionsFor(
  db: Firestore,
  input: { run: CourseRunDoc; enrolment: CourseEnrolmentDoc; groups: readonly CourseGroupDoc[]; now: Date },
): Promise<YourWeek[]> {
  const { run, enrolment: place, now } = input;
  const live = input.groups.filter((group) => group.runId === run.id && !group.archived);
  const byId = new Map(live.map((group) => [group.id, group]));
  const sessionsOf = (groupId: string): readonly ResolvedSession[] | null => {
    const group = byId.get(groupId);
    return group ? resolveSessions(run, group) : null;
  };
  const due = dueSessionsOf(place, sessionsOf).filter((each) => each.session.occurrence === 1);
  const ids = due.map((each) => attendanceDocId(run.id, each.groupId, each.session.weekNumber, each.session.occurrence));
  const registers = new Map<string, Record<string, unknown>>();
  if (ids.length > 0) {
    for (const snap of await db.getAll(...ids.map((id) => db.collection("courseAttendance").doc(id)))) {
      if (snap.exists) registers.set(snap.id, (snap.data() ?? {}) as Record<string, unknown>);
    }
  }
  const reads: LineReads = {
    sessionsOf,
    registerOf: (groupId, session) => {
      const id = attendanceDocId(run.id, groupId, session.weekNumber, session.occurrence);
      const data = registers.get(id);
      if (!data) return null;
      const register = normalizeCourseAttendance(id, data);
      // A session called off through Change a session did not happen, whatever its register says (the line asks it too).
      return { held: !session.cancelled && register.held, pushedAt: register.pushedAt, status: register.records[place.uid] ?? null, online: register.online[place.uid] === true };
    },
  };
  const todayKey = londonKeyOf(now);
  const tomorrowKey = nextDayKey(todayKey);
  const out: YourWeek[] = [];
  for (const line of linesOf(place, reads)) {
    if (line.kind === "before-joined" || line.kind === "no-session" || line.occurrence !== 1 || !line.groupId) continue;
    const group = byId.get(line.groupId);
    const session = sessionsOf(line.groupId)?.find((each) => each.weekNumber === line.weekNumber && each.occurrence === 1) ?? null;
    if (!group || !session) continue;
    const { startsAt, endsAt } = sessionInstants(session);
    const started = startsAt !== null && startsAt.getTime() <= now.getTime();
    let state: WeekState;
    if (line.kind === "in-room") state = "in-person";
    else if (line.kind === "online") state = "online";
    else if (line.kind === "missed") state = "missed";
    else if (line.kind === "not-held") state = "not-held";
    else if (started) state = "waiting";
    else if (session.dateKey === todayKey) state = tonightWord(session.session.startTimeLocal) === "Tonight" ? "tonight" : "today";
    else if (session.dateKey === tomorrowKey) state = "tomorrow";
    else state = "to-come";
    out.push({
      weekNumber: line.weekNumber,
      dateKey: session.dateKey,
      day: dayWords(session.dateKey),
      groupName: group.name.trim() || "Untitled group",
      // A week held online has no room to go to (the session card's own rule).
      room: sessionModeForWeek(group, session.weekId) === "virtual" ? "" : (session.session.location ?? "").trim(),
      startsAt: startsAt ? startsAt.toISOString() : null,
      endsAt: endsAt ? endsAt.toISOString() : null,
      state,
      ahead: !started && line.kind === "waiting",
    });
  }
  return out.sort((a, b) => a.weekNumber - b.weekNumber);
}
