import "server-only";
import type { DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import { aboutYouFromAccount } from "@/lib/applications/applicant/account";
import { runStaffingOf } from "@/lib/courses/runStaffing";
import type { SessionUser } from "@/lib/firebase/session";
import { RUN_APPLICATIONS_COLLECTION } from "../../handover/run";
import { firstWord } from "@/lib/firestore/applicationEmails";
import { courseApplicationId, normalizeCourseApplication, rowIsServedTo } from "@/lib/firestore/courseApplications";
import { courseEnrolmentId, normalizeCourseEnrolment } from "@/lib/firestore/courseEnrolments";
import { normaliseEmail } from "@/lib/firestore/emailDocId";
import { accountNamesOf, goByNameOf, nameForViewer } from "@/lib/names/staffName";
import { isId } from "../../keys";
import { INTAKE_APPLICATIONS_COLLECTION, intakeApplicationId, isIdPart } from "../collections";
import type { AddGate } from "./add";
import { recordStanding, rowStanding, seatStanding } from "./standing";
import { FOUND_LINE, facilitatesHere, waitingUnconfirmed, type FoundState } from "./words";

/**
 * FINDING AN ACCOUNT TO GIVE A PLACE TO, for "Add somebody": by any part of a
 * name (at least two letters, case ignored), or by one exact address. For an
 * admin and the intake's lead alone (the caller asks `readAddGate` first).
 *
 * It reads the account list the way the admin's search reads it (every
 * account, four fields of each: the three a name is made of, and the role),
 * or, for an address, the accounts with that address (one equality). Then,
 * for the people found, at most eight, their own record on this intake, their
 * seat on its run and their row on it, by id, for the card's one line: where
 * they stand on the course, asked of the one function the add refuses
 * through (`./standing.ts`), so the card says what the add will do. A row is
 * read only where it is served to the caller (`rowIsServedTo`, with their own
 * standing on the run). For a waiting account among them, whether its
 * university email is confirmed (its profile, by id): the add refuses one that
 * is not, and the card says so in the add's own words, as it says a
 * facilitator of a group on the course in the add's own words. Refused
 * accounts are not listed, nor is the caller.
 * Each person found is answered with their
 * uid, their name as the caller is shown it, its initials and the card's one
 * line, and nothing else: never an address, a role, an application or
 * anything about a flag, so the answer is the same for everybody alike.
 *
 * WHO MAY, AND WHY THIS WIDENS NOTHING: an intake's lead is an admin or
 * SU-recognised committee (`roleOnIntake`), who may already read the member
 * roster and find an account by its address.
 */

/** At most this many people found. */
export const FOUND_MOST = 8;

/** One account found, as the dialog draws its card. */
export type Found = { uid: string; name: string; initials: string; line: string };

/** The fields an account is read by to be found: its names and its role, nothing more. */
export const NAME_FIELDS = ["displayName", "profile.preferredName", "profile.fullName", "role"] as const;

/** The two letters a card's chip draws: the first of the first word and of the last. */
export function initialsOf(name: string): string {
  const words = name.replace(/\(.*?\)/g, " ").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const first = words[0].charAt(0);
  const last = words.length > 1 ? words[words.length - 1].charAt(0) : "";
  return `${first}${last}`.toLocaleUpperCase("en-GB");
}

/** What a search asks for: an exact address, a part of a name of at least two letters, or nothing to look for. */
export function parseFind(raw: string | null): { kind: "address"; address: string } | { kind: "name"; part: string } | null {
  const typed = (raw ?? "").trim();
  if (typed.length > 320) return null;
  if (typed.includes("@")) return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(typed) ? { kind: "address", address: normaliseEmail(typed) } : null;
  const part = typed.toLocaleLowerCase("en-GB");
  return part.replace(/[^\p{L}]/gu, "").length >= 2 ? { kind: "name", part } : null;
}

export async function findForAdd(
  db: Firestore,
  actor: SessionUser,
  at: { termId: string; intakeId: string },
  gate: Pick<AddGate, "entry">,
  wanted: NonNullable<ReturnType<typeof parseFind>>,
): Promise<Found[]> {
  const snap =
    wanted.kind === "address"
      ? await db.collection("users").where("email", "==", wanted.address).select(...NAME_FIELDS).get()
      : await db.collection("users").select(...NAME_FIELDS).get();
  const hits: { uid: string; name: string; first: string; waiting: boolean }[] = [];
  for (const doc of snap.docs) {
    if (!isIdPart(doc.id) || doc.id === actor.uid) continue;
    const data = (doc.data() ?? {}) as Record<string, unknown>;
    if (data.role === "rejected") continue;
    const name = nameForViewer(actor, accountNamesOf(data), "");
    if (!name) continue;
    if (wanted.kind === "name" && !name.toLocaleLowerCase("en-GB").includes(wanted.part)) continue;
    // The first name the add names them by in a sentence, so the card's line is the add's own.
    hits.push({ uid: doc.id, name, first: firstWord(goByNameOf(data) ?? "") || "This person", waiting: data.role === "pending" });
  }
  hits.sort((a, b) => a.name.localeCompare(b.name, "en-GB") || a.uid.localeCompare(b.uid));
  const shown = hits.slice(0, FOUND_MOST);
  if (shown.length === 0) return [];

  // Where each stands on this course: their own record here, their seat on its run and their row on it, by id.
  // A run's id holds the join, so it is checked as a whole id.
  const runId = gate.entry.runId && isId(gate.entry.runId) ? gate.entry.runId : null;
  const runSnap = runId ? await db.collection("courseRuns").doc(runId).get() : null;
  const run = runId && runSnap?.exists ? { id: runId, trackLeadUids: (runSnap.data() ?? {}).trackLeadUids } : null;
  const uids = shown.map((hit) => hit.uid);
  const [records, seats, onTheRun, unconfirmed]: [DocumentSnapshot[], DocumentSnapshot[], Set<string>, Set<string>] = await Promise.all([
    db.getAll(...uids.map((uid) => db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(at.termId, at.intakeId, uid)))),
    run ? db.getAll(...uids.map((uid) => db.collection("courseEnrolments").doc(courseEnrolmentId(run.id, uid)))) : Promise.resolve([]),
    run ? acceptedRowsServed(db, actor, run, uids) : Promise.resolve(new Set<string>()),
    unconfirmedAmong(db, shown.filter((hit) => hit.waiting).map((hit) => hit.uid)),
  ]);
  return shown.map((hit, index) => {
    const found = (line: string): Found => ({ uid: hit.uid, name: hit.name, initials: initialsOf(hit.name), line });
    // In the order the add asks: a waiting account it cannot approve first, then their record on this intake, then
    // their seat or row on the run, then a facilitator's own seat (the add refuses only a group for it).
    if (unconfirmed.has(hit.uid)) return found(waitingUnconfirmed(hit.first));
    const recordSnap = records[index];
    const record = recordSnap?.exists ? recordStanding(recordSnap.id, (recordSnap.data() ?? {}) as Record<string, unknown>) : null;
    const seatSnap = seats[index];
    const seatDoc = seatSnap?.exists ? normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {}) : null;
    const seat = seatStanding(seatDoc && seatDoc.uid === hit.uid ? seatDoc : null);
    const row = rowStanding(onTheRun.has(hit.uid) ? { status: "accepted" } : null);
    const standing = record ?? seat ?? row;
    // A facilitator's own seat is no place: the add gives one with Place later and refuses a group, and says so.
    if (!standing && seatDoc !== null && seatDoc.uid === hit.uid && seatDoc.role === "facilitator") return found(facilitatesHere(hit.first));
    const state: FoundState = standing ?? (hit.waiting ? "waiting" : "free");
    return found(FOUND_LINE[state]);
  });
}

/**
 * Which of these waiting accounts have no confirmed university email, by id, the profile alone: the add refuses to
 * approve one (`waitingUnconfirmed`), asked as the add asks it (`aboutYouFromAccount`). Only whether leaves, never the
 * address or anything else of the profile.
 */
async function unconfirmedAmong(db: Firestore, uids: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (uids.length === 0) return out;
  const snaps: DocumentSnapshot[] = await db.getAll(...uids.map((uid) => db.collection("users").doc(uid)), { fieldMask: ["profile"] });
  snaps.forEach((snap, at) => {
    if (snap.exists && !aboutYouFromAccount(snap.data()).universityEmailVerified) out.add(uids[at]);
  });
  return out;
}

/**
 * Which of these people hold an accepted row on the intake's run, by id, among the rows served to the caller
 * (`rowIsServedTo`, with their own standing on the run, `runStaffingOf`): every row for an admin, and for the
 * intake's lead the rows their intake's hand-over wrote and those made by hand. Only whether, never anything else of
 * the row.
 */
async function acceptedRowsServed(db: Firestore, actor: SessionUser, run: { id: string; trackLeadUids: unknown }, uids: string[]): Promise<Set<string>> {
  const staffing = await runStaffingOf(db, actor, run);
  const snaps: DocumentSnapshot[] = await db.getAll(...uids.map((uid) => db.collection(RUN_APPLICATIONS_COLLECTION).doc(courseApplicationId(run.id, uid))));
  const out = new Set<string>();
  for (const snap of snaps) {
    if (!snap.exists) continue;
    const row = normalizeCourseApplication(snap.id, snap.data() ?? {});
    if (row.runId !== run.id || !uids.includes(row.uid) || rowStanding(row) === null || !rowIsServedTo(row, staffing)) continue;
    out.add(row.uid);
  }
  return out;
}
