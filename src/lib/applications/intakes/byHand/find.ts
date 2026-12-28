import "server-only";
import type { DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { courseEnrolmentId, normalizeCourseEnrolment } from "@/lib/firestore/courseEnrolments";
import { normaliseEmail } from "@/lib/firestore/emailDocId";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";
import { normaliseIntakeApplication } from "../apply/normalise";
import { INTAKE_APPLICATIONS_COLLECTION, intakeApplicationId, isIdPart } from "../collections";
import { holdsAPlace } from "../decide/state";
import type { AddGate } from "./add";
import { FOUND_LINE, type FoundState } from "./words";

/**
 * FINDING AN ACCOUNT TO GIVE A PLACE TO, for "Add somebody": by any part of a
 * name (at least two letters, case ignored), or by one exact address. For an
 * admin and the intake's lead alone (the caller asks `readAddGate` first).
 *
 * It reads the account list the way the admin's search reads it (every
 * account, four fields of each: the three a name is made of, and the role),
 * or, for an address, the accounts with that address (one equality). Then,
 * for the people found, at most eight, their own record on this intake and
 * their seat on its run, by id, for the card's one line. Refused accounts
 * are not listed, nor is the caller. Each person found is answered with their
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

const NAME_FIELDS = ["displayName", "profile.preferredName", "profile.fullName", "role"] as const;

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
  const hits: { uid: string; name: string; waiting: boolean }[] = [];
  for (const doc of snap.docs) {
    if (!isIdPart(doc.id) || doc.id === actor.uid) continue;
    const data = (doc.data() ?? {}) as Record<string, unknown>;
    if (data.role === "rejected") continue;
    const name = nameForViewer(actor, accountNamesOf(data), "");
    if (!name) continue;
    if (wanted.kind === "name" && !name.toLocaleLowerCase("en-GB").includes(wanted.part)) continue;
    hits.push({ uid: doc.id, name, waiting: data.role === "pending" });
  }
  hits.sort((a, b) => a.name.localeCompare(b.name, "en-GB") || a.uid.localeCompare(b.uid));
  const shown = hits.slice(0, FOUND_MOST);
  if (shown.length === 0) return [];

  // Where each stands on this course: their own record here, and their seat on its run, by id.
  const runId = gate.entry.runId && isIdPart(gate.entry.runId) ? gate.entry.runId : null;
  const records: DocumentSnapshot[] = await db.getAll(
    ...shown.map((hit) => db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(at.termId, at.intakeId, hit.uid))),
  );
  const seats: DocumentSnapshot[] = runId ? await db.getAll(...shown.map((hit) => db.collection("courseEnrolments").doc(courseEnrolmentId(runId, hit.uid)))) : [];
  return shown.map((hit, index) => {
    const record = records[index]?.exists ? normaliseIntakeApplication(records[index].id, records[index].data()) : null;
    const seat = seats[index]?.exists ? normalizeCourseEnrolment(seats[index].id, seats[index].data() ?? {}) : null;
    const onCourse = (record !== null && holdsAPlace(record)) || (seat !== null && seat.role === "learner" && (seat.status === "active" || seat.status === "completed"));
    const state: FoundState = onCourse ? "here" : record !== null && record.via === "form" ? "applied" : hit.waiting ? "waiting" : "free";
    return { uid: hit.uid, name: hit.name, initials: initialsOf(hit.name), line: FOUND_LINE[state] };
  });
}
