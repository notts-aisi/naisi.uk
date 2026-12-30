import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId } from "@/lib/applications/intakes/collections";
import { normaliseIntakeSettings } from "@/lib/applications/intakes/normalise";
import { heldOnline } from "@/lib/courses/joiningOnline/model";
import type { ResolvedSession } from "@/lib/courses/sessions";
import { campusForWeek, sessionModeForWeek, type CourseGroupDoc } from "@/lib/firestore/courseGroups";

/**
 * WHETHER A REGISTER ON AN INTAKE'S COURSE STARTS "HELD ONLINE FOR
 * EVERYBODY": the intake holds its sessions online (its settings'
 * `sessionsMode`), or this session is online for everybody, the way the rest
 * of the site asks it (`heldOnline`: the week's own mode, the campus for that
 * week, and the room). Asked by the register's first save, which writes it
 * on, and by the register's GET for a column not taken yet.
 */
export async function intakeHoldsSessionsOnline(db: Firestore, intake: { termId: string; intakeId: string }): Promise<boolean> {
  const snap = await db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(intake.termId, intake.intakeId)).get();
  return normaliseIntakeSettings(snap.id, snap.exists ? snap.data() : {}).sessionsMode === "online";
}

/** Whether one session meets online for everybody (`heldOnline`), as the cover route asks it. */
export function sessionHeldOnline(group: CourseGroupDoc, session: ResolvedSession): boolean {
  return heldOnline({
    mode: session.occurrence === 1 ? sessionModeForWeek(group, session.weekId) : null,
    campus: session.occurrence === 1 ? campusForWeek(group, session.weekId) : group.campus,
    room: session.session.location,
  });
}
