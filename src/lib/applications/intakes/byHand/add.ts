import "server-only";
import { FieldValue, type DocumentSnapshot, type Firestore } from "firebase-admin/firestore";
import { aboutYouFromAccount } from "@/lib/applications/applicant/account";
import { writeFirstPlacement } from "@/lib/courses/firstPlacement";
import { joinedWeekOnIntake } from "@/lib/courses/joinedWeekOnIntake";
import { isValidDateKey, londonDateKey } from "@/lib/courses/weekPlan";
import { formatRunStartShort } from "@/lib/courses/window";
import type { SessionUser } from "@/lib/firebase/session";
import { firstWord } from "@/lib/firestore/applicationEmails";
import { courseEnrolmentId, normalizeCourseEnrolment, placementIsTold } from "@/lib/firestore/courseEnrolments";
import { normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { normalizeUser } from "@/lib/firestore/users";
import { goByNameOf } from "@/lib/names/staffName";
import { runRef } from "../../handover/run";
import { isId, own } from "../../keys";
import { isApplicationForm, isPerCourseTerm } from "../../normalise";
import { formRef } from "../../repo";
import { roleOnIntake, type IntakeAccess } from "../access";
import { approveWaiting, isWaiting } from "../accountApproval";
import { normaliseIntakeApplication } from "../apply/normalise";
import { promisedGroupsDay, weekOneFirst } from "../apply/offerDays";
import { INTAKE_APPLICATIONS_COLLECTION, INTAKE_SETTINGS_COLLECTION, intakeApplicationId, intakeSettingsId, isIdPart } from "../collections";
import { refuseForAnAdmin, waitsForAnAdmin, WAITS_FOR_AN_ADMIN } from "../decide/adminFirst";
import { applyHandOver, planHandOver } from "../decide/handOver";
import { countPlaces, overPlaces, readPlaceHolders } from "../decide/places";
import { holdsAPlace } from "../decide/state";
import { alongsideOf, isSecondPlaceBeside } from "../heldAlongside";
import type { IntakeEntry } from "../model";
import { normaliseIntakeSettings, normalisePerCourseTerm } from "../normalise";
import { termRefusesWrites } from "../writable";
import { byHandTestIsCurrent } from "./emailTest";
import { groupFactsOf } from "./groupFacts";
import { recordStanding, rowStanding, seatStanding, type Standing } from "./standing";
import { placingWarningsOfAdd } from "./warnings";
import * as W from "./words";

/**
 * GIVING SOMEBODY A PLACE ON AN INTAKE BY HAND: "Add somebody" on the
 * intake's People tab, for an admin or the intake's lead.
 *
 * ## What is written, in one transaction
 *
 *  - The person's OWN record at the intake,
 *    `intakeApplications/{termId}__{intakeId}__{uid}`, `via: "hand"`: no
 *    answers, no shared copy, never sent (so never reviewed), and a `result`
 *    of a place with no message, no booking link and no suggested course,
 *    `sentAt` the moment it was given, with the day their group was promised
 *    by when one was; `addedByUid`, who gave it. Their own page reads it
 *    (`../apply/ownOutcome.ts`), and every count of places counts it.
 *  - Their row on the intake's run, the run's count and one line in the
 *    course log, exactly as an accept's hand-over writes them
 *    (`../decide/handOver.ts`).
 *  - With a group chosen, their seat, by the one writer of a first placement
 *    (`src/lib/courses/firstPlacement.ts`), and the group's count. The seat
 *    is written as a placement nobody has told. Before the groups have gone
 *    out, publishing the groups tells it; once they have, an add that emails
 *    names the group, and the seat is stamped told (`stampToldByHand`) only
 *    after that email went (`./email.ts`), so an email that did not go leaves
 *    it for the next publish to tell. The group's facilitators are not
 *    emailed.
 *  - A waiting account whose university email is confirmed is approved, in
 *    the giver's name, as an offer approves one (`../accountApproval.ts`).
 *  - A second place this term (an admin's alone, unless the two courses are
 *    held alongside, `../heldAlongside.ts`) is marked as one, by the admin,
 *    as an invitation is (`secondPlaceByUid`).
 *
 * ## In order, each a refusal that writes nothing
 *
 * The term, a per-course one with the course on it (404); who may, asked
 * again here, an admin or the intake's lead with standing (404 for anybody
 * else); a term that takes writes and a course still on it (409); never the
 * caller themselves; an account that exists (404) and was not turned down;
 * a waiting account only with its university email confirmed; nobody with a
 * record here already (an application, sent or started, an invitation, a
 * place held, given up or ended: each its own sentence, decided there); a run
 * the place can be handed over to; nobody already on that run, by a seat or
 * by an accepted row (`./standing.ts`, which the found card's line reads
 * too); a group, when one is chosen, that is one
 * of the run's groups that still meets; a second place for a lead; the
 * intake's week 1 set (a place says the day it starts, with or without its
 * email, as an offer waits for it: `weekOneFirst`); and what
 * an email needs (an address, the email's test to yourself for this intake
 * as it is worded now, `./emailTest.ts`, a group once the groups have gone
 * out, a day they will hear by before). Then the WARNINGS, each a question answered
 * before anything is written and gone on with an explicit yes
 * (`warningsSeen`): past the places set on the course, and the placing
 * board's own two (the group at its size, and two of their groups in the term
 * at the same time). LAST, and only for a press that would otherwise give
 * the place now, whether an admin decides about this person
 * (`../decide/adminFirst.ts`): refused for anybody who is not an admin with
 * that refusal's own words, its showing recorded first; never asked of an
 * admin.
 *
 * Two presses at once give one place: the record is CREATED, so the second
 * finds it there and is told so, and only the first press emails.
 */

export type AddWarningKind = "places" | "size" | "two-groups";
export const ADD_WARNING_KINDS: readonly AddWarningKind[] = ["places", "size", "two-groups"];

export type AddInput = {
  uid: string;
  /** The group chosen now, or null for "Place later". */
  groupId: string | null;
  /** "Add and email {first name}" (true) or "Add without emailing" (false). */
  email: boolean;
  /** The warnings the press was shown and said yes to. */
  warningsSeen: readonly AddWarningKind[];
};

export type AddWarning = { kind: AddWarningKind; words: string };

/** What the email and the person's page say about the place, as it was given. */
export type AddedPlace = {
  uid: string;
  to: string;
  firstName: string;
  courseName: string;
  term: string;
  facts: W.AddedFacts;
  emailing: boolean;
  /** The seat the email tells its group, stamped told once that email went (`stampToldByHand`); null for none. */
  tells: { runId: string; groupId: string } | null;
};

export type AddOutcome =
  | { ok: true; value: AddedPlace }
  | { ok: false; status: 400 | 403 | 404 | 409 | 429; error: string; question?: { warnings: AddWarning[] }; marker?: { admins: string[] } };

const refuse = (status: 400 | 403 | 404 | 409, error: string): AddOutcome => ({ ok: false, status, error });

/** The intake as the term reads it, and who the caller is on it, or null for no term, no intake and no role. */
export type AddGate = { entry: IntakeEntry; access: IntakeAccess; role: "admin" | "lead"; termLabel: string };

/** Who may add on this intake, from the term's own document: an admin, or the intake's lead with standing. */
function gateOf(actor: SessionUser, termId: string, intakeId: string, stored: unknown, id: string): AddGate | null {
  if (!stored || isApplicationForm(stored) || !isPerCourseTerm(stored)) return null;
  const term = normalisePerCourseTerm(id, stored);
  const entry = own(term.programmes, intakeId);
  if (!entry) return null;
  const access: IntakeAccess = { termId, intakeId, leadUid: entry.leadUid, coLeadUids: entry.coLeadUids, reviewerUids: [...entry.reviewerUids] };
  const role = roleOnIntake(actor, access);
  return role === "admin" || role === "lead" ? { entry, access, role, termLabel: term.round.label } : null;
}

/**
 * WHO MAY ADD, asked of the term alone (one read) before a route reads its
 * body: an admin, or this intake's lead with standing. Null for everybody
 * else, a term of the older kind, and an id that names nothing, alike.
 */
export async function readAddGate(db: Firestore, actor: SessionUser, termId: string, intakeId: string): Promise<AddGate | null> {
  if (!isId(termId) || !isIdPart(intakeId)) return null;
  const snap = await formRef(db, termId).get();
  return snap.exists ? gateOf(actor, termId, intakeId, snap.data(), snap.id) : null;
}

/** The first name an account goes by, for a sentence about them. */
const firstNameIn = (account: DocumentSnapshot | null, fallback: string) =>
  (account?.exists ? firstWord(goByNameOf(account.data()) ?? "") : "") || fallback;

/** A London civil date as the site says it. */
const dayWords = (key: string | null) => (key ? (formatRunStartShort(key) ?? key) : null);

/** Each standing on the course, as the add refuses it: the sentence the found card's line says too (`W.FOUND_LINE`). */
const REFUSAL_OF: Record<Standing, (first: string) => string> = {
  ended: W.placeEndedHere,
  "gave-up": W.gaveItUp,
  here: W.alreadyHere,
  invited: W.isInvited,
  applied: W.hasApplied,
  started: W.hasStarted,
};
const refusalFor = (standing: Standing, first: string): AddOutcome => refuse(409, REFUSAL_OF[standing](first));

/**
 * Give the place, or say why not, or ask. `now` is the moment the place is
 * given. Nothing is emailed here: the route sends email 1 after the commit
 * (`sendAddedEmail`) when `value.emailing`.
 */
export async function addByHand(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  input: AddInput,
  now: Date = new Date(),
): Promise<AddOutcome> {
  const { uid, groupId } = input;
  if (!isId(termId) || !isIdPart(intakeId) || !isIdPart(uid) || (groupId !== null && !isId(groupId))) return refuse(404, W.NOT_FOUND);
  const gate = await readAddGate(db, actor, termId, intakeId);
  if (!gate) return refuse(404, W.NOT_FOUND);

  // The placing board's two warnings, from the board read now (its own gate, its own rule), before the transaction.
  // The group's count they were worked from is found again inside it: changed, they are asked again, a few times.
  const nameSnap = groupId ? await db.collection("users").doc(uid).get() : null;
  const name = nameSnap?.exists ? (normalizeUser(uid, nameSnap.data() ?? {}).displayName ?? "") : "";
  for (let round = 0; round < 3; round += 1) {
    const groupBefore = groupId ? await db.collection("courseGroups").doc(groupId).get() : null;
    const countBefore = groupBefore?.exists ? normalizeCourseGroup(groupBefore.id, groupBefore.data() ?? {}).memberCount : null;
    const placing = groupId ? await placingWarningsOfAdd(db, actor, { termId, intakeId }, { uid, name }, groupId, now) : [];
    const outcome = await addOnce(db, actor, termId, intakeId, input, now, placing, countBefore);
    if (outcome === "changed") continue;
    if (outcome === WAITS_FOR_AN_ADMIN) return refuseForAnAdmin(db, actor, uid);
    return outcome;
  }
  return refuse(409, W.GROUP_CHANGED);
}

/** One try at the transaction, with the board's warnings worked out just before it. */
async function addOnce(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  input: AddInput,
  now: Date,
  placing: Awaited<ReturnType<typeof placingWarningsOfAdd>>,
  countBefore: number | null,
): Promise<AddOutcome | typeof WAITS_FOR_AN_ADMIN | "changed"> {
  const { uid, groupId } = input;
  return db.runTransaction(async (tx): Promise<AddOutcome | typeof WAITS_FOR_AN_ADMIN | "changed"> => {
    const termSnap = await tx.get(formRef(db, termId));
    const stored = termSnap.exists ? termSnap.data() : undefined;
    const again = termSnap.exists ? gateOf(actor, termId, intakeId, stored, termSnap.id) : null;
    if (!again) return refuse(404, W.NOT_FOUND);
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    const { entry, access, role } = again;
    if (entry.closed) return refuse(409, W.TAKEN_OFF_TERM);
    if (uid === actor.uid) return refuse(409, W.NOT_YOURSELF);

    const appRef = db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(termId, intakeId, uid));
    const [accountSnap, appSnap, settingsSnap, mine, holders, giverSnap] = await Promise.all([
      tx.get(db.collection("users").doc(uid)),
      tx.get(appRef),
      tx.get(db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId))),
      tx.get(db.collection(INTAKE_APPLICATIONS_COLLECTION).where("termId", "==", termId).where("uid", "==", uid)),
      readPlaceHolders(db, termId, intakeId, tx),
      tx.get(db.collection("users").doc(actor.uid)),
    ]);
    if (!accountSnap.exists) return refuse(404, W.NOT_FOUND);
    const account = normalizeUser(uid, accountSnap.data() ?? {});
    const first = firstNameIn(accountSnap, "This person");
    if (account.role === "rejected") return refuse(409, W.ACCOUNT_REFUSED);
    if (isWaiting(accountSnap) && !aboutYouFromAccount(accountSnap.data()).universityEmailVerified) return refuse(409, W.waitingUnconfirmed(first));
    const overwrite = appSnap.exists;
    if (appSnap.exists) {
      // A withdrawn invitation nobody answered is nobody's record: given afresh, as a new invitation is.
      const standing = recordStanding(appSnap.id, (appSnap.data() ?? {}) as Record<string, unknown>);
      if (standing) return refusalFor(standing, first);
    }

    // The run the place is handed over to, read with the rest, and the person's seat on it.
    const plan = await planHandOver(db, tx, termId, intakeId, entry, uid, now);
    if (!plan.ok) return refuse(409, plan.error === "Say which course run this programme places people on first." ? W.NO_RUN : plan.error);
    const runRaw = (await tx.get(runRef(db, plan.runId))).data() ?? {};
    const groupsOut = runRaw.allocationPublishedAt != null;
    const seatRef = db.collection("courseEnrolments").doc(courseEnrolmentId(plan.runId, uid));
    const seatSnap = await tx.get(seatRef);
    const seat = seatSnap.exists ? normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {}) : null;
    if (seat?.role === "facilitator" && groupId) return refuse(409, W.facilitatesHere(first));
    // Already on the run by any door: a seat, or an accepted row (a row that is there and is no place was refused above).
    const onTheRun = seatStanding(seat) ?? rowStanding(plan.rowExists && !plan.reopen ? { status: "accepted" } : null);
    if (onTheRun) return refusalFor(onTheRun, first);
    let group: CourseGroupDoc | null = null;
    if (groupId) {
      const groupSnap = await tx.get(db.collection("courseGroups").doc(groupId));
      group = groupSnap.exists ? normalizeCourseGroup(groupSnap.id, groupSnap.data() ?? {}) : null;
      if (!group || group.runId !== plan.runId || group.archived) return refuse(409, W.NOT_A_GROUP);
      // What the board's warnings were worked out from has changed since: ask them again.
      if (group.memberCount !== countBefore) return "changed";
    }

    // A SECOND PLACE IN THE TERM is an admin's alone, unless this course is held alongside the other.
    const settings = settingsSnap.exists ? normaliseIntakeSettings(settingsSnap.id, settingsSnap.data()) : null;
    let secondPlace = false;
    for (const doc of mine.docs) {
      const other = normaliseIntakeApplication(doc.id, doc.data());
      if (other && other.uid === uid && holdsAPlace(other) && isSecondPlaceBeside({ termId, intakeId }, other, alongsideOf(settings))) secondPlace = true;
    }
    if (secondPlace && role !== "admin") return refuse(403, W.SECOND_PLACE_BY_HAND);

    // WEEK 1 FIRST: no place is given, emailed or not, while the intake's week 1 is not set, as no offer is sent.
    if (weekOneFirst(entry.week1)) return refuse(409, W.WEEK_ONE_TO_ADD);

    // What an email needs: an address; its test; once the groups have gone out, their group; before, a day they will hear by.
    const today = londonDateKey(now);
    const groupsDay = plan.read.run.groupsGoOutOn;
    const promised = groupsOut ? null : promisedGroupsDay(groupsDay, today);
    if (input.email) {
      if (!account.email) return refuse(409, W.NO_ADDRESS);
      // Its test to yourself, for this intake, as it is worded now, comes first (read in this transaction).
      if (!settings || !byHandTestIsCurrent("added", settings)) return refuse(409, W.testFirstFor("added"));
      if (groupsOut && !group) return refuse(409, W.GROUP_TO_EMAIL);
      if (!groupsOut && !promised) {
        // A day that is set and has gone, said as the tree says a day gone; else no day is set.
        const gone = groupsDay && isValidDateKey(groupsDay) && groupsDay < today ? dayWords(groupsDay) : null;
        return refuse(409, gone ? W.dayToEmailPassed(gone) : W.DAY_TO_EMAIL);
      }
    }

    // THE WARNINGS, each a question until the press says it was shown it. Places are counted as this transaction reads them.
    const warnings: AddWarning[] = [];
    const over = overPlaces(countPlaces(entry.places, holders, { termId, intakeId }), 1);
    if (over) warnings.push({ kind: "places", words: W.overPlacesLead(over.offers, over.places) });
    for (const warning of placing) warnings.push({ kind: warning.kind as AddWarningKind, words: warning.words.lead });
    const unseen = warnings.filter((warning) => !input.warningsSeen.includes(warning.kind));
    if (unseen.length > 0) return { ok: false, status: 409, error: W.addQuestion(unseen.map((warning) => warning.words)), question: { warnings: unseen } };

    // LAST: whether an admin decides about this person. Asked only of a press that would give the place now.
    if (await waitsForAnAdmin(db, tx, actor, access, uid)) return WAITS_FOR_AN_ADMIN;

    // ---- The writes, every read above done ----
    if (isWaiting(accountSnap)) approveWaiting(tx, accountSnap, actor.uid);
    // The email names their group once the groups have gone out; the seat is stamped told only after it went.
    const told = input.email && groupsOut && group !== null;
    const record = {
      termId,
      intakeId,
      courseId: entry.courseId,
      uid,
      email: account.email ?? "",
      displayName: account.displayName ?? "",
      via: "hand",
      stage: "started",
      answers: {},
      sharedSnapshot: null,
      sentAt: null,
      afterDeadline: false,
      addedByUid: actor.uid,
      result: {
        outcome: "accept",
        sentAt: now,
        message: "",
        bookingLink: null,
        suggestedIntake: null,
        // The day their group was promised by, while the groups have not gone out: what their page says.
        ...(promised && !told ? { groupsBy: plan.read.run.groupsGoOutOn } : {}),
      },
      reply: null,
      ...(secondPlace ? { secondPlaceByUid: actor.uid } : {}),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };
    // A withdrawn invitation is overwritten whole; anything else there was refused above.
    if (overwrite) tx.set(appRef, record);
    else tx.create(appRef, record);
    applyHandOver(tx, db, plan, {
      termId,
      intakeId,
      term: again.termLabel,
      shortName: entry.shortName || entry.name,
      uid,
      displayName: account.displayName ?? "",
      actorUid: actor.uid,
      actorName: actor.displayName ?? "",
    });
    if (group) {
      // From the first week whose session in the group had not started now (`joinedWeekOnIntake`).
      writeFirstPlacement(tx, seatRef, plan.read.run, uid, group, {}, joinedWeekOnIntake(plan.read.run, group, now));
      tx.update(db.collection("courseGroups").doc(group.id), { memberCount: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
    }

    const week1 = entry.week1 && entry.week1 > today ? dayWords(entry.week1) : null;
    return {
      ok: true,
      value: {
        uid,
        to: account.email ?? "",
        firstName: firstNameIn(accountSnap, ""),
        courseName: entry.name,
        term: again.termLabel,
        facts: {
          who: firstNameIn(giverSnap, firstWord(actor.displayName ?? "")),
          courseName: entry.name,
          week1,
          group: told && group ? groupFactsOf(group) : null,
          groupsBy: told ? null : promised,
        },
        emailing: input.email,
        tells: told && group ? { runId: plan.runId, groupId: group.id } : null,
      },
    };
  });
}

/**
 * THE SEAT TOLD, AFTER THE EMAIL THAT TOLD IT WENT: a place given by hand
 * once the groups have gone out, emailed with its group, is stamped as
 * Publish stamps a seat it told (`allocatedEmailAt`, how it went, and the
 * group it was about, `toldGroupId`), and only when that email went, or when
 * its mail call threw in a way that may have handed it over (`delivery` null:
 * how it went is not written, since nobody can say), so the next Publish does
 * not tell them a second time. A refusal, or a throw known to hand nothing
 * over, stamps nothing. Asked again in its own transaction: a seat that is no longer
 * active in that group, or was told already, is left as it is. False when
 * nothing was stamped. The caller is the add's own email (`./email.ts`),
 * after its claim.
 */
export async function stampToldByHand(
  db: Firestore,
  tells: { runId: string; groupId: string },
  uid: string,
  delivery: "sent" | null = "sent",
): Promise<boolean> {
  if (!isId(tells.runId) || !isIdPart(uid)) return false;
  const seatRef = db.collection("courseEnrolments").doc(courseEnrolmentId(tells.runId, uid));
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(seatRef);
    if (!snap.exists) return false;
    const seat = normalizeCourseEnrolment(snap.id, snap.data() ?? {});
    if (seat.uid !== uid || seat.role !== "learner" || seat.status !== "active" || seat.groupId !== tells.groupId || placementIsTold(seat)) return false;
    tx.update(seatRef, {
      allocatedEmailAt: FieldValue.serverTimestamp(),
      ...(delivery ? { allocatedEmailDelivery: delivery } : {}),
      toldGroupId: tells.groupId,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return true;
  });
}
