import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { nextWeekEmailMarkerId } from "@/lib/courses/nextWeekEmail";
import { nextWeekEmailTiming } from "@/lib/courses/registerChase";
import { resolveSessions } from "@/lib/courses/sessions";
import { nextWeekEmailIsScheduled } from "@/lib/scheduler/nextWeekEmailSchedule";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import type { CourseRunDoc } from "@/lib/firestore/courses";

/** The run's groups read: the overview route's own bound. */
const MAX_GROUPS = 50;

/**
 * THE GROUPS MARKING A WEEK READY WOULD EMAIL AT THE NEXT CHECK, on a course
 * of a per-course term: with the weekly email on its schedule
 * (`nextWeekEmailIsScheduled`), each live group whose session for the week is
 * due its email now (`nextWeekEmailTiming`: its send moment has passed and the
 * session has not started) and has not had it (no marker). The email is held
 * for a week not marked ready and asked again every check until the session,
 * so marking it ready sends it then. Names only, in the order read; none when
 * the schedule is off. Changes nothing about when the email goes.
 */
export async function groupsEmailedOnReady(db: Firestore, run: CourseRunDoc, weekNumber: number, now: Date): Promise<string[]> {
  if (!(await nextWeekEmailIsScheduled(db))) return [];
  const snap = await db.collection("courseGroups").where("runId", "==", run.id).limit(MAX_GROUPS).get();
  const groups = snap.docs.map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {})).filter((group) => !group.archived);
  const names: string[] = [];
  for (const group of groups) {
    const sessions = resolveSessions(run, group);
    const index = sessions.findIndex((session) => session.weekNumber === weekNumber && session.occurrence === 1);
    if (index < 0 || nextWeekEmailTiming(sessions, index, now).state !== "due") continue;
    const markerId = nextWeekEmailMarkerId(run.id, group.id, sessions[index]);
    if (!markerId || (await db.collection("courseNudges").doc(markerId).get()).exists) continue;
    names.push(group.name);
  }
  return names;
}
