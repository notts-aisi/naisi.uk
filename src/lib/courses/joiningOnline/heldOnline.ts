import type { ResolvedSession } from "@/lib/courses/sessions";
import { campusForWeek, sessionModeForWeek, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { heldOnline } from "./model";

/**
 * WHETHER ONE SESSION OF A GROUP IS HELD ONLINE FOR EVERYBODY, from its own
 * week (`heldOnline`: the week set online, or the group meeting online): the
 * one reading, asked by joining online's rule (`./seat.ts`), by the four
 * choices' list of the week's other sessions, and by who is handed a
 * session's meeting link on an intake's course. Pure: it reads nothing.
 */
export function sessionHeldOnline(group: CourseGroupDoc, session: ResolvedSession): boolean {
  // The week's mode is kept for the week's first session only (the override
  // maps have no occurrence dimension; `src/lib/courses/sessions.ts`).
  const mode = session.occurrence === 1 ? sessionModeForWeek(group, session.weekId) : null;
  const campus = session.occurrence === 1 ? campusForWeek(group, session.weekId) : group.campus;
  return heldOnline({ mode, campus, room: session.session.location });
}
