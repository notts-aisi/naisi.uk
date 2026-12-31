import "server-only";
import type { DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import type { AvailabilityRecord } from "@/lib/applications/availability/model";
import type { AddGate } from "@/lib/applications/intakes/byHand/add";
import { FOUND_MOST, NAME_FIELDS, initialsOf, type parseFind } from "@/lib/applications/intakes/byHand/find";
import { facilitatorAddedTested } from "@/lib/applications/intakes/byHand/facilitatorTest";
import { roleOnIntake } from "@/lib/applications/intakes/access";
import { isIdPart } from "@/lib/applications/intakes/collections";
import { normalisePerCourseTerm } from "@/lib/applications/intakes/normalise";
import { termRefusesWrites } from "@/lib/applications/intakes/writable";
import { isId, own } from "@/lib/applications/keys";
import { isApplicationForm, isPerCourseTerm } from "@/lib/applications/normalise";
import { formRef } from "@/lib/applications/repo";
import { londonDateKey } from "@/lib/courses/weekPlan";
import type { SessionUser } from "@/lib/firebase/session";
import { firstWord } from "@/lib/firestore/applicationEmails";
import { courseEnrolmentId, enrolmentHasLeft, normalizeCourseEnrolment } from "@/lib/firestore/courseEnrolments";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { accountNamesOf, goByNameOf, nameForViewer } from "@/lib/names/staffName";
import { freePageUrl, sendAvailabilityAsk, type AskFate } from "./addEmail";
import { availabilityNeeded, standingFor, standingHolds, type FacilitatorStanding } from "./standing";
import { readStandingsOfRun, standingRef, writeStandingIn } from "./standingStore";
import * as W from "./words";

/**
 * ADDING SOMEBODY AS A FACILITATOR OF AN INTAKE'S COURSE BY HAND, AND ASKING
 * THEM WHEN THEY ARE FREE: "Add a facilitator" and "Ask for their
 * availability", for an admin or the intake's lead (the caller has asked
 * `readAddGate` before reading the body).
 *
 * ## The add, each a refusal that writes nothing, in order
 *
 * An account that exists ("Not found") and is approved (a member, committee or
 * an admin: the accounts a group's facilitators route takes); a run the intake
 * names; nobody already named on one of the run's groups that still meets
 * ("{Name} already facilitates {group}."); with the box ticked, the site's own
 * address and a test of the email for this intake as it is worded now. Then
 * one transaction: who may again, from the term it reads; a term that takes
 * writes; nobody whose standing on the run holds ("{Name} is already a
 * facilitator on this course."); and the standing CREATED (`writeStandingIn`),
 * `how: "by-hand"`, `role: "facilitator"`, so two presses at once make one.
 * The caller may add themselves. It writes NO group's list and NO seat.
 *
 * ## The email
 *
 * After the commit, with the box ticked, once (`sendAvailabilityAsk`, claimed
 * on the standing). "Ask for their availability" sends the same email again,
 * only while their availability is needed and at most once a London day.
 */

/** The accounts a facilitator may be: as `courseGroups.facilitatorUids` takes them. */
const ELIGIBLE_ROLES = ["member", "committee", "admin"] as const;
export const isEligible = (role: unknown) => ELIGIBLE_ROLES.some((each) => each === role);

export type FacilitatorFound = { uid: string; name: string; initials: string; line: string; first: string; state: "free" | "already" | "facilitates" };

/** The run the intake names, when it is there and not being destroyed. */
export async function runOf(db: Firestore, gate: Pick<AddGate, "entry">): Promise<string | null> {
  const runId = gate.entry.runId && isId(gate.entry.runId) ? gate.entry.runId : null;
  if (!runId) return null;
  const snap = await db.collection("courseRuns").doc(runId).get();
  return snap.exists && (snap.data() ?? {}).destroying !== true ? runId : null;
}

/** Each live group of the run that names this person among its facilitators, by uid: the first group's name. */
export async function facilitatingOn(db: Firestore, runId: string): Promise<Map<string, string>> {
  const snap = await db.collection("courseGroups").where("runId", "==", runId).get();
  const out = new Map<string, string>();
  for (const doc of snap.docs) {
    const group = normalizeCourseGroup(doc.id, doc.data() ?? {});
    if (group.archived || group.runId !== runId) continue;
    for (const uid of group.facilitatorUids) if (!out.has(uid)) out.set(uid, group.name.trim() || "a group");
  }
  return out;
}

/** Which of these people take part in the run: a seat on it as a participant that has not left. */
async function takingPart(db: Firestore, runId: string, uids: readonly string[]): Promise<Set<string>> {
  if (uids.length === 0) return new Set();
  const snaps = await db.getAll(...uids.map((uid) => db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid))));
  const out = new Set<string>();
  snaps.forEach((snap, at) => {
    if (!snap.exists) return;
    const seat = normalizeCourseEnrolment(snap.id, snap.data() ?? {});
    if (seat.runId === runId && seat.uid === uids[at] && seat.role === "learner" && !enrolmentHasLeft(seat.status)) out.add(uids[at]);
  });
  return out;
}

/** The names a sentence about the person uses: the one the caller is shown, and the first name. */
function namesOf(actor: SessionUser, account: DocumentSnapshot): { name: string; first: string } {
  const data = (account.data() ?? {}) as Record<string, unknown>;
  const name = nameForViewer(actor, accountNamesOf(data), "That person");
  return { name, first: firstWord(goByNameOf(data) ?? "") || firstWord(name) || "They" };
}

// ---------------------------------------------------------------------------
// Finding somebody to add
// ---------------------------------------------------------------------------


/**
 * FINDING AN ACCOUNT TO ADD AS A FACILITATOR: the search "Add somebody" makes
 * (by two letters of a name or one exact address, at most eight), among the
 * approved accounts alone (only they can be added), the caller included. Each
 * with the card's one line: already a facilitator here, already facilitates a
 * group of the run, or free; somebody free who takes part in the course is
 * said only to have an account, never "Not on this course yet". Answered
 * with uid, name, initials, the first name the dialog's sentences use, and
 * the line: never an address or a role. Each account is read by its names
 * and role alone (`NAME_FIELDS`, the same fields "Add somebody" reads), its
 * names only through `accountNamesOf`.
 */
export async function findFacilitatorsForAdd(
  db: Firestore,
  actor: SessionUser,
  gate: Pick<AddGate, "entry">,
  wanted: NonNullable<ReturnType<typeof parseFind>>,
): Promise<FacilitatorFound[]> {
  const snap =
    wanted.kind === "address"
      ? await db.collection("users").where("email", "==", wanted.address).select(...NAME_FIELDS).get()
      : await db.collection("users").select(...NAME_FIELDS).get();
  const hits: { uid: string; name: string; first: string }[] = [];
  for (const doc of snap.docs) {
    if (!isIdPart(doc.id)) continue;
    const data = (doc.data() ?? {}) as Record<string, unknown>;
    if (!isEligible(data.role)) continue;
    const name = nameForViewer(actor, accountNamesOf(data), "");
    if (!name) continue;
    if (wanted.kind === "name" && !name.toLocaleLowerCase("en-GB").includes(wanted.part)) continue;
    hits.push({ uid: doc.id, name, first: firstWord(goByNameOf(data) ?? "") || firstWord(name) });
  }
  hits.sort((a, b) => a.name.localeCompare(b.name, "en-GB") || a.uid.localeCompare(b.uid));
  const shown = hits.slice(0, FOUND_MOST);
  if (shown.length === 0) return [];
  const runId = await runOf(db, gate);
  const [standings, groups, seated]: [FacilitatorStanding[], Map<string, string>, Set<string>] = runId
    ? await Promise.all([readStandingsOfRun(db, runId), facilitatingOn(db, runId), takingPart(db, runId, shown.map((hit) => hit.uid))])
    : [[], new Map<string, string>(), new Set<string>()];
  const holding = new Set(standings.filter((each) => standingHolds(each)).map((each) => each.uid));
  return shown.map((hit) => {
    const base = { uid: hit.uid, name: hit.name, initials: initialsOf(hit.name), first: hit.first };
    if (holding.has(hit.uid)) return { ...base, line: W.FOUND_ALREADY, state: "already" as const };
    const group = groups.get(hit.uid);
    if (group !== undefined) return { ...base, line: W.foundFacilitates(group), state: "facilitates" as const };
    return { ...base, line: seated.has(hit.uid) ? W.FOUND_TAKES_PART : W.FOUND_FREE, state: "free" as const };
  });
}

// ---------------------------------------------------------------------------
// The add
// ---------------------------------------------------------------------------

export type AddFacilitatorOutcome =
  | { ok: true; uid: string; first: string; runId: string; courseName: string }
  | { ok: false; status: 404 | 409; error: string };

const refuse = (status: 404 | 409, error: string): AddFacilitatorOutcome => ({ ok: false, status, error });

/** Who may add, asked again of the term the transaction read: an admin, or this intake's lead or a co-lead with standing, as the route's gate asks. */
export function stillMayAdd(actor: SessionUser, termId: string, intakeId: string, stored: unknown, id: string, runId: string): boolean {
  if (!stored || isApplicationForm(stored) || !isPerCourseTerm(stored)) return false;
  const entry = own(normalisePerCourseTerm(id, stored).programmes, intakeId);
  if (!entry || entry.runId !== runId) return false;
  const role = roleOnIntake(actor, { termId, intakeId, leadUid: entry.leadUid, coLeadUids: entry.coLeadUids, reviewerUids: [...entry.reviewerUids] });
  return role === "admin" || role === "lead";
}

/** Add them, or say why not. Nothing is emailed here: the route asks `askForAvailability`'s email after. */
export async function addFacilitatorByHand(
  db: Firestore,
  actor: SessionUser,
  at: { termId: string; intakeId: string },
  gate: Pick<AddGate, "entry">,
  input: { uid: string; email: boolean },
  now: Date = new Date(),
): Promise<AddFacilitatorOutcome> {
  const { uid } = input;
  const account = await db.collection("users").doc(uid).get();
  if (!account.exists) return refuse(404, W.NOT_FOUND);
  const { first } = namesOf(actor, account);
  if (!isEligible((account.data() ?? {}).role)) return refuse(409, W.notApproved(first));
  const runId = await runOf(db, gate);
  if (!runId) return refuse(409, W.NO_RUN);
  const group = (await facilitatingOn(db, runId)).get(uid);
  if (group !== undefined) return refuse(409, W.alreadyFacilitates(first, group));
  if (input.email) {
    if (!freePageUrl(at.termId, at.intakeId)) return refuse(409, W.NO_SITE_ADDRESS);
    if (!(await facilitatorAddedTested(db, at.termId, at.intakeId))) return refuse(409, W.TEST_FIRST);
  }
  return db.runTransaction(async (tx): Promise<AddFacilitatorOutcome> => {
    const termSnap = await tx.get(formRef(db, at.termId));
    const stored = termSnap.exists ? termSnap.data() : undefined;
    if (!termSnap.exists || !stillMayAdd(actor, at.termId, at.intakeId, stored, termSnap.id, runId)) return refuse(404, W.NOT_FOUND);
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    const standingSnap = await tx.get(standingRef(db, runId, uid));
    const before = standingSnap.exists ? standingFor(standingSnap.data(), runId, uid) : null;
    if (standingHolds(before)) return refuse(409, W.alreadyAFacilitator(first));
    writeStandingIn(
      tx,
      db,
      { runId, termId: at.termId, intakeId: at.intakeId, uid, role: "facilitator", how: "by-hand", byUid: actor.uid },
      now,
      standingSnap.exists,
    );
    return { ok: true, uid, first, runId, courseName: gate.entry.name };
  });
}

// ---------------------------------------------------------------------------
// Asking for their availability
// ---------------------------------------------------------------------------

/** The claim's question, the same for the add's email and "Ask for their availability": a sentence refuses, null goes on. */
export function askRefusal(first: string, now: Date) {
  return (standing: FacilitatorStanding | null, record: AvailabilityRecord | null): string | null => {
    if (!standing || !standingHolds(standing)) return W.notAFacilitatorHere(first);
    if (!availabilityNeeded(standing, record)) return W.availabilityAlreadyGiven(first);
    if (standing.availabilityAskedAt && londonDateKey(standing.availabilityAskedAt) === londonDateKey(now)) return W.askedToday(first);
    return null;
  };
}

/** The email, for a standing just made by the add (the box ticked). */
export function emailTheAdded(db: Firestore, actor: SessionUser, at: { termId: string; intakeId: string }, added: Extract<AddFacilitatorOutcome, { ok: true }>, now: Date): Promise<AskFate> {
  return sendAvailabilityAsk(
    db,
    { runId: added.runId, termId: at.termId, intakeId: at.intakeId, uid: added.uid, courseName: added.courseName, byUid: actor.uid },
    now,
    askRefusal(added.first, now),
  );
}

export type AskOutcome = { ok: true; first: string; fate: AskFate } | { ok: false; status: 404 | 409; error: string };

/**
 * "Ask for their availability": who (an approved account), the run, the
 * email's test and the site's address, then the email by its claim. An
 * account with no address is told so (409), nothing claimed.
 */
export async function askForAvailability(
  db: Firestore,
  actor: SessionUser,
  at: { termId: string; intakeId: string },
  gate: Pick<AddGate, "entry">,
  uid: string,
  now: Date = new Date(),
): Promise<AskOutcome> {
  const account = await db.collection("users").doc(uid).get();
  if (!account.exists) return { ok: false, status: 404, error: W.NOT_FOUND };
  const { first } = namesOf(actor, account);
  // An account no longer approved is emailed nothing: the page the email opens would refuse them.
  if (!isEligible((account.data() ?? {}).role)) return { ok: false, status: 409, error: W.askNotApproved(first) };
  const runId = await runOf(db, gate);
  if (!runId) return { ok: false, status: 409, error: W.NO_RUN };
  if (!freePageUrl(at.termId, at.intakeId)) return { ok: false, status: 409, error: W.NO_SITE_ADDRESS };
  if (!(await facilitatorAddedTested(db, at.termId, at.intakeId))) return { ok: false, status: 409, error: W.TEST_FIRST };
  const fate = await sendAvailabilityAsk(
    db,
    { runId, termId: at.termId, intakeId: at.intakeId, uid, courseName: gate.entry.name, byUid: actor.uid },
    now,
    askRefusal(first, now),
  );
  if (fate.kind === "refused") return { ok: false, status: 409, error: fate.error };
  if (fate.kind === "no-address") return { ok: false, status: 409, error: W.noAddress(first) };
  return { ok: true, first, fate };
}
