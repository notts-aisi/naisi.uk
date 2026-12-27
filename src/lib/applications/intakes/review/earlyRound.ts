import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { loadApplyContext, readerOf } from "../apply/context";
import { INTAKE_APPLICATIONS_COLLECTION } from "../collections";
import { applicationsStandOf } from "../stands";
import { earlyRoundLines, type EarlyRoundLines } from "./earlyRoundWords";
import { readRoleOnIntake } from "./world";

/**
 * THE EARLY ROUND, NAMED, at the head of an intake's applications for its
 * deciders (an admin, or the intake's lead): how many applications were sent
 * by the early deadline and the day their decisions are due, then how many
 * have come since. Read once the deadline has passed, from the intake's own
 * dates (`applyBy`, `resultsBy`) and two counts the database makes without
 * reading an application (`afterDeadline`, stamped on each when it was sent).
 * Nothing is stored for it.
 *
 * "Rolling: {n} since." is said only while the intake is taking rolling
 * applications, asked of the one answer every head takes for where the
 * applications stand (`applicationsStandOf`, which says "Rolling
 * applications" by the same rule): switched off, closed by its own closing
 * day or its term, or never rolling, it is not said, and nothing since is
 * counted.
 *
 * Null for anybody who does not decide on the intake (asked of the term alone,
 * before anything else is read), for an intake with no deadline, and while the
 * deadline is still ahead. Staff only.
 */
export async function readEarlyRound(db: Firestore, user: SessionUser, termId: string, intakeId: string, now: Date): Promise<EarlyRoundLines | null> {
  // The role is asked of the term alone, BEFORE anything of the intake is read.
  const opened = await readRoleOnIntake(db, user, termId, intakeId);
  if (!opened || (opened.role !== "admin" && opened.role !== "lead")) return null;
  const loaded = await loadApplyContext(db, readerOf(db), termId, intakeId, now, { withSets: false });
  if (!loaded.ok) return null;
  const { entry, view } = loaded.context;
  if (!entry.applyBy || now.getTime() <= entry.applyBy.getTime()) return null;
  const rolling = applicationsStandOf(view).stand === "rolling";
  const [early, since] = await Promise.all([countSent(db, termId, intakeId, false), rolling ? countSent(db, termId, intakeId, true) : Promise.resolve(null)]);
  return earlyRoundLines({ early, since, applyBy: entry.applyBy, resultsBy: entry.resultsBy });
}

/** How many of the intake's sent applications came by its deadline, or after it, counted by the database: none is read. */
async function countSent(db: Firestore, termId: string, intakeId: string, afterDeadline: boolean): Promise<number> {
  const snap = await db
    .collection(INTAKE_APPLICATIONS_COLLECTION)
    .where("termId", "==", termId)
    .where("intakeId", "==", intakeId)
    .where("stage", "==", "sent")
    .where("afterDeadline", "==", afterDeadline)
    .count()
    .get();
  return snap.data().count;
}
