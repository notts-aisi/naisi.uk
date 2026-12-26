import { cameBy, type AttendanceStatus } from "@/lib/firestore/courseAttendance";
import {
  EMPTY_ATTENDANCE_ROLLUP,
  type CourseEnrolmentDoc,
  type EnrolmentAttendanceRollup,
} from "@/lib/firestore/courseEnrolments";
import type { ResolvedSession } from "../sessions";
import { dueSessionOf, dueSessionsOf, type DueHow, type DuePlace } from "./rule";

/**
 * THE ONE LINE A PERSON HAS FOR A WEEK, AND WHAT IT COUNTS AS.
 *
 * A person's week is the line on the register of the session they were due
 * at that week (`./rule.ts`), and nothing else: a mark left for them on
 * another group's register that week is read by nobody. What the line counts
 * as:
 *
 *  - `in-room`: marked present, late or left early, and not recorded online;
 *  - `online`: the same, recorded online;
 *  - `missed`: marked absent or excused, or no mark at all on a finished
 *    register of a session held (once the register is finished, "nobody
 *    wrote anything down" is what an absence looks like from the room);
 *  - `not-held`: the session did not happen (`held: false`, or called off
 *    through "Change a session"): it counts for nobody;
 *  - `waiting`: the register is not finished, or nobody has opened it yet:
 *    nothing yet;
 *  - `before-joined`: a week before the one they joined: nothing;
 *  - `no-session`: no session to be due at that week (a week with no
 *    session, a group that no longer meets, a place in no group): nothing.
 *
 * The attendance figures on a place (`courseEnrolments.attendance`) are the
 * lines that count (`in-room`, `online`, `missed`) added up by
 * `rollupOfLines`, each kept apart by its mark as the figures always were:
 * present, late, left early, absent (a missing mark included), excused, and of
 * those who came, how many online.
 *
 * Pure: no reads, no clock beyond the `now` a caller stamps.
 */

/** What a line counts as. See the module header. */
export type LineKind = "in-room" | "online" | "missed" | "not-held" | "waiting" | "before-joined" | "no-session";

/** One register, reduced to what a line needs to know about ONE person. */
export type RegisterReading = {
  /** `sessionKey(weekNumber, occurrence)`. */
  sessionKey: string;
  weekNumber: number;
  /** 1-based. Orders two sessions inside one week. */
  occurrence: number;
  /** False = the session did not happen. */
  held: boolean;
  /** Null while the register is still a draft. */
  pushedAt: Date | null;
  /** This person's mark, or null when the register does not name them. */
  status: AttendanceStatus | null;
  /** Whether the register records them as having joined online. Read only beside a mark that says they came. */
  online?: boolean;
};

/** One person's line on one register, and what it counts as. */
export type SessionLine = {
  kind: LineKind;
  sessionKey: string | null;
  weekNumber: number;
  occurrence: number;
  /** The mark as stored, or null when there is none. */
  status: AttendanceStatus | null;
};

/** The line of the session a person was due at in a week: its group, and how they came to be due there. */
export type WeekLine = SessionLine & { groupId: string | null; how: DueHow | null };

/** The lines that count in the figures. */
export function countsInFigures(kind: LineKind): boolean {
  return kind === "in-room" || kind === "online" || kind === "missed";
}

/** The week somebody joined as a floor: a whole week from 1, and week 1 when it is not a number. */
export function joinedFloor(joinedWeekNumber: number): number {
  return Number.isFinite(joinedWeekNumber) ? Math.max(1, Math.floor(joinedWeekNumber)) : 1;
}

/**
 * THE LINE ONE REGISTER HOLDS FOR ONE PERSON: before the week they joined,
 * nothing; a session that did not happen, nothing for anybody; a register
 * not finished, nothing yet; otherwise in the room, online or missed, by the
 * mark.
 */
export function lineOfRegister(reading: RegisterReading, joinedWeekNumber: number): SessionLine {
  const base = { sessionKey: reading.sessionKey, weekNumber: reading.weekNumber, occurrence: reading.occurrence, status: reading.status };
  if (reading.weekNumber < joinedFloor(joinedWeekNumber)) return { ...base, kind: "before-joined" };
  if (!reading.held) return { ...base, kind: "not-held" };
  if (reading.pushedAt === null) return { ...base, kind: "waiting" };
  if (cameBy(reading.status)) return { ...base, kind: reading.online === true ? "online" : "in-room" };
  return { ...base, kind: "missed" };
}

/**
 * THE FIGURES ON A PLACE, ADDED UP FROM ITS LINES: every line that counts,
 * once each, in any order. `lastPushedSessionKey` names the last of them in
 * the schedule's order (week, then occurrence), never the order the
 * registers were finished in. A full recompute, never a delta.
 */
export function rollupOfLines(lines: readonly SessionLine[], now: Date): EnrolmentAttendanceRollup {
  const counted = lines
    .filter((line) => countsInFigures(line.kind))
    .sort((a, b) => a.weekNumber - b.weekNumber || a.occurrence - b.occurrence);
  const rollup: EnrolmentAttendanceRollup = { ...EMPTY_ATTENDANCE_ROLLUP, lastComputedAt: now };
  for (const line of counted) {
    rollup.sessionsHeld += 1;
    if (line.kind === "online") rollup.online += 1;
    switch (line.status) {
      case "present":
        rollup.attendedInFull += 1;
        break;
      case "late":
        rollup.late += 1;
        break;
      case "left-early":
        rollup.leftEarly += 1;
        break;
      case "excused":
        rollup.excused += 1;
        break;
      // An explicit absence and no mark on a finished register are one fact.
      case "absent":
      default:
        rollup.absent += 1;
        break;
    }
  }
  const last = counted[counted.length - 1];
  rollup.lastPushedSessionKey = last ? last.sessionKey : null;
  return rollup;
}

/** What a reader hands the line function: each group's sessions, and one register's reading for one person. */
export type LineReads = {
  /** A group's own sessions (`resolveSessions`), or null for a group that no longer meets. */
  sessionsOf: (groupId: string) => readonly ResolvedSession[] | null;
  /**
   * What the register of one group's session says about this person, or null
   * when that register does not exist. `held` as the register stores it; a
   * session called off through "Change a session" is read off the session.
   */
  registerOf: (groupId: string, session: ResolvedSession) => Omit<RegisterReading, "sessionKey" | "weekNumber" | "occurrence"> | null;
};

/** The fields of a place a line reads. */
export type LinePlace = DuePlace & Pick<CourseEnrolmentDoc, "joinedWeekNumber">;

/** The line of one session a person was due at. */
function lineOfDue(place: LinePlace, groupId: string, how: DueHow, session: ResolvedSession, reads: LineReads): WeekLine {
  const at = { groupId, how };
  const stored = reads.registerOf(groupId, session);
  const reading: RegisterReading = {
    sessionKey: session.sessionKey,
    weekNumber: session.weekNumber,
    occurrence: session.occurrence,
    held: !session.cancelled && (stored?.held ?? true),
    pushedAt: stored?.pushedAt ?? null,
    status: stored?.status ?? null,
    online: stored?.online,
  };
  // No register at all (nobody has opened it) reads as a draft: `waiting`, or
  // `not-held` for a session called off.
  return { ...lineOfRegister(reading, place.joinedWeekNumber), ...at };
}

/**
 * THE ONE LINE A PERSON HAS FOR A WEEK: the line on the register of the
 * session they were due at (`dueSessionOf`), and what it counts as. A week
 * whose due group holds no session that week (a week with no session, or a
 * group that no longer meets) has no line: `no-session`. `occurrence` names a
 * group's second session in a week, which no group holds today.
 */
export function weekLineOf(place: LinePlace, weekNumber: number, reads: LineReads, occurrence = 1): WeekLine {
  const none: WeekLine = { kind: "no-session", sessionKey: null, weekNumber, occurrence, status: null, groupId: null, how: null };
  const due = dueSessionOf(place, weekNumber);
  if (!due) return none;
  const session = (reads.sessionsOf(due.groupId) ?? []).find((each) => each.weekNumber === weekNumber && each.occurrence === occurrence);
  if (!session) return { ...none, groupId: due.groupId, how: due.how };
  return lineOfDue(place, due.groupId, due.how, session, reads);
}

/** Every line a person has, one for each session they were due at, in the schedule's order. */
export function linesOf(place: LinePlace, reads: LineReads): WeekLine[] {
  return dueSessionsOf(place, reads.sessionsOf).map((due) => lineOfDue(place, due.groupId, due.how, due.session, reads));
}
