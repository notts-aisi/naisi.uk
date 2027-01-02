import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { facilitatorDecisionTestIsCurrent, facilitatorDecisionsTested } from "@/lib/applications/intakes/decide/facilitatorDecisionTest";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "@/lib/applications/intakes/collections";
import { normaliseIntakeSettings } from "@/lib/applications/intakes/normalise";
import { formRef } from "@/lib/applications/repo";
import { isAddressableId } from "@/lib/addressableId";
import type { SessionUser } from "@/lib/firebase/session";
import { firstWord } from "@/lib/firestore/applicationEmails";
import { courseEnrolmentId, normalizeCourseEnrolment, placementIsTold } from "@/lib/firestore/courseEnrolments";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";
import { decides, decisionClosedWhy, gateOfTerm, readFacilitatorGate } from "./applicationRead";
import { sendPutBackEmail } from "./coFacilitatorEmails";
import * as C from "./coFacilitatorWords";
import type { CoFacilitatorRow } from "./coFacilitatorWords";
import * as D from "./decideWords";
import { standingFor, standingHolds } from "./standing";
import { endStandingIn, readStandingsOfRun, standingRef } from "./standingStore";
import { greetedFirstNameOf, noAddress } from "./words";

/**
 * PUTTING A CO-FACILITATOR BACK TO A PARTICIPANT, and the list it is pressed
 * on: "Co-facilitators" on an intake's Facilitators view, for an admin or the
 * intake's leads (the deciders of an application to facilitate:
 * `readFacilitatorGate`, then `decides`, every lead who stands through
 * `intakeAccessOf`). Anybody else, a combined form's programme and an id
 * that names nothing are "Not found".
 *
 * ## "Put {Name} back to a participant and email them"
 *
 * Any time, on a standing with `role: "co-facilitator"` that holds. ONE
 * write, in one transaction that reads the term again: the standing ended
 * (`endStandingIn`: `endedAt`, `endedByUid`). Their place, their seat, their
 * register and their work are not touched, and nothing here reads or writes
 * a group's list of facilitators. They lose the facilitators' side, which is
 * read from a standing that holds.
 *
 * Its email, "Your part in {course}", ALWAYS goes (no tick box), with the
 * sender's note as their own words when there is one; so before anything is
 * written the press is refused when it cannot go: no address on the account,
 * or no test of the email for THIS intake as it is worded now. "[group]" is
 * the name of the group their seat is in once they have been told it; with no
 * group yet, or one Publish has not told them, the course.
 *
 * Refused, writing nothing: a standing that is a facilitator's, or none ("…
 * isn’t a co-facilitator on this course."); one put back already ("… was put
 * back to a participant already."); the caller themselves; a course taken off
 * its term or a term that takes no writes (the house's sentences).
 */

export type PutBackOutcome = { ok: true; emailed: boolean; said: string } | { ok: false; status: 404 | 409; error: string };

const refuse = (status: 404 | 409, error: string): { ok: false; status: 404 | 409; error: string } => ({ ok: false, status, error });

/** The note to the person, as a request carries it: trimmed, or null when it is too long or not text. */
export function putBackNoteIn(value: unknown): string | null {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null;
  const note = value.trim();
  return note.length <= D.NOTE_MAX ? note : null;
}

export async function putBackCoFacilitator(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
  note: string,
  now: Date = new Date(),
): Promise<PutBackOutcome> {
  if (!isIdPart(uid) || uid === actor.uid) return refuse(404, D.NOT_FOUND);
  const gate = await readFacilitatorGate(db, actor, termId, intakeId);
  if (!gate || !decides(gate.role)) return refuse(404, D.NOT_FOUND);
  const closed = decisionClosedWhy(gate);
  if (closed) return refuse(409, closed);

  type Planned = { ok: true; to: string; firstName: string; first: string; group: string };
  const planned = await db.runTransaction(async (tx): Promise<Planned | ReturnType<typeof refuse>> => {
    const termSnap = await tx.get(formRef(db, termId));
    const again = termSnap.exists ? gateOfTerm(actor, termId, intakeId, termSnap.data(), termSnap.id) : null;
    if (!again || !decides(again.role) || again.runId !== gate.runId) return refuse(404, D.NOT_FOUND);
    const stillClosed = decisionClosedWhy(again);
    if (stillClosed) return refuse(409, stillClosed);
    const [standingSnap, accountSnap, seatSnap, settingsSnap] = await Promise.all([
      tx.get(standingRef(db, gate.runId, uid)),
      tx.get(db.collection("users").doc(uid)),
      tx.get(db.collection("courseEnrolments").doc(courseEnrolmentId(gate.runId, uid))),
      tx.get(db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId))),
    ]);
    const account = (accountSnap.exists ? accountSnap.data() : {}) ?? {};
    const shown = firstWord(nameForViewer(actor, accountNamesOf(account), ""));
    const name = shown || D.THIS_PERSON_START;
    const standing = standingSnap.exists ? standingFor(standingSnap.data(), gate.runId, uid) : null;
    if (!standing || standing.role !== "co-facilitator") return refuse(409, C.notACoFacilitator(name));
    if (!standingHolds(standing)) return refuse(409, C.putBackAlready(name));
    // The email always goes, so what it needs is asked before anything is written: an address, and its test.
    const to = typeof account.email === "string" ? account.email.trim() : "";
    if (!to) return refuse(409, noAddress(shown));
    const settings = settingsSnap.exists ? normaliseIntakeSettings(settingsSnap.id, settingsSnap.data()) : null;
    if (!settings || !facilitatorDecisionTestIsCurrent(settings, "put-back")) return refuse(409, D.testFirstOf("put-back"));
    // Their group, as the email names it: the group their seat is in, once they have been told it (a placement Publish
    // has not told is never named to them); else the course. Read before the one write.
    const seat = seatSnap.exists ? normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {}) : null;
    const told = seat !== null && seat.status === "active" && placementIsTold(seat);
    const groupSnap = told && seat?.groupId && isAddressableId(seat.groupId) ? await tx.get(db.collection("courseGroups").doc(seat.groupId)) : null;
    const group = groupSnap?.exists ? normalizeCourseGroup(groupSnap.id, groupSnap.data() ?? {}) : null;
    endStandingIn(tx, db, gate.runId, uid, actor.uid, now);
    return { ok: true, to, firstName: greetedFirstNameOf(account), first: shown || D.THIS_PERSON, group: group && group.runId === gate.runId ? group.name.trim() : "" };
  });
  if (!planned.ok) return planned;

  const fate = await sendPutBackEmail({
    to: planned.to,
    firstName: planned.firstName,
    courseName: gate.entry.name,
    group: planned.group,
    note,
    byUid: actor.uid,
    runId: gate.runId,
  });
  const said = fate === "went" ? C.putBackDone(planned.first) : fate === "may-have-gone" ? C.putBackMayHaveGone(planned.first) : C.putBackNotEmailed(planned.first);
  return { ok: true, emailed: fate === "went", said };
}


/**
 * "Co-facilitators" on an intake's Facilitators view: every standing on the run with the co-facilitator role that
 * holds, by name, with whether "Your part in …" is tested for the intake and why nobody can be put back now. For an
 * admin and the intake's leads; null for anybody else, the intake's reviewers included.
 */
export async function listCoFacilitators(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
): Promise<{ rows: CoFacilitatorRow[]; tested: boolean; closed: string | null } | null> {
  const gate = await readFacilitatorGate(db, actor, termId, intakeId);
  if (!gate || !decides(gate.role)) return null;
  const standings = (await readStandingsOfRun(db, gate.runId)).filter((each) => each.role === "co-facilitator" && standingHolds(each));
  const wanted = [...new Set(standings.map((each) => each.uid))].filter(isAddressableId);
  const [snaps, tested] = await Promise.all([
    wanted.length > 0 ? db.getAll(...wanted.map((each) => db.collection("users").doc(each))) : Promise.resolve([]),
    facilitatorDecisionsTested(db, termId, intakeId),
  ]);
  const rows = snaps.map((snap) => {
    const data = snap.exists ? (snap.data() ?? {}) : {};
    const name = nameForViewer(actor, accountNamesOf(data), "No name");
    return { uid: snap.id, name, first: firstWord(nameForViewer(actor, accountNamesOf(data), "")) || D.THIS_PERSON_START };
  });
  rows.sort((a, b) => a.name.localeCompare(b.name, "en") || a.uid.localeCompare(b.uid));
  return { rows, tested: tested["put-back"], closed: decisionClosedWhy(gate) };
}
