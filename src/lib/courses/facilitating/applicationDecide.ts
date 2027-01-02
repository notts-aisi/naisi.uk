import "server-only";
import type { DocumentReference, Firestore, Transaction } from "firebase-admin/firestore";
import { NOTHING_TO_SEND_AGAIN } from "@/lib/applications/intakes/decide/model";
import { facilitatorDecisionTestIsCurrent } from "@/lib/applications/intakes/decide/facilitatorDecisionTest";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "@/lib/applications/intakes/collections";
import { normaliseIntakeSettings } from "@/lib/applications/intakes/normalise";
import { formRef } from "@/lib/applications/repo";
import type { SessionUser } from "@/lib/firebase/session";
import { firstWord } from "@/lib/firestore/applicationEmails";
import { accountNamesOf, goByNameOf, nameForViewer } from "@/lib/names/staffName";
import { decisionEmailState, facilitatorApplicationFor, type FacilitatorApplication, type FacilitatorDecision } from "./application";
import { homeUrl, sendFacilitatorDecisionEmail, type DecisionEmailFate } from "./applicationEmails";
import { decides, decisionClosedWhy, gateOfTerm, readFacilitatorGate, type FacilitatorGate } from "./applicationRead";
import { facilitatorApplicationRef, mayApplyToFacilitate } from "./applicationStore";
import * as D from "./decideWords";
import { standingFor, standingHolds } from "./standing";
import { standingRef, writeStandingIn } from "./standingStore";
import { NO_SITE_ADDRESS, alreadyAFacilitator, askNotApproved, noAddress } from "./words";

/**
 * THE ONE WRITER OF A DECISION ON AN APPLICATION TO FACILITATE: "Make {Name}
 * a facilitator and email them" and "Say no and email {Name}", for an admin
 * or the intake's lead (a reviewer reads and never decides: refused "Not
 * found", as for an application that is not there). And of "Send the email
 * again", the same one email for a decision whose email did not go.
 *
 * ## Each a refusal that writes nothing and emails nobody, in order
 *
 * A uid that is an id part and not the caller's own (404, before anything is
 * read); who may, from the term (`readFacilitatorGate`, 404); a course still
 * on its term and a term that takes writes (409, the house's sentences). Then
 * ONE transaction: who may again and both closed checks, from the term it
 * reads; the run there and not being destroyed; THE RECORD FIRST, there and
 * SENT (404) and not decided already (409: a decision is final), before
 * anything of the person; then their account as the transaction reads it,
 * so the address the email goes to is the one it saw: there (404); nobody
 * whose standing on the run holds (409); approved (409: the email would open
 * a page that refuses them), an address (409), the site's own address for
 * the email whose button opens their Home (409), and a test of the
 * decision's email for THIS intake as it is worded now (409, the house's
 * "Send yourself the … test first"); then the decision written (`decision`, `byUid`, `decidedAt`,
 * `message`, the note to the person for No and "" otherwise; `toldAt` null)
 * and, for Facilitator, their standing created (`writeStandingIn`, `how:
 * "application"`, `role: "facilitator"`, `byUid` the decider), so the
 * decision and what it makes land together or not at all.
 *
 * ## Then its email, once, under a claim on the record
 *
 * The decision's transaction also takes the claim on its email (`sending`:
 * who is sending and since when), so nobody who opens the page between the
 * decision and its email is offered a press that would send it again. After
 * the commit the email goes, and the claim is settled in a transaction of its
 * own (`settleClaim`): `toldAt` written when it went, and the claim cleared,
 * when it is still this press's, whether the email went or not. One that did
 * not go, or may have gone, leaves `toldAt` empty and says so to the decider;
 * the page says so too on every later read (`decisionEmailState`). A mail
 * call that THREW, its error not showing the message was never handed over,
 * leaves a stamp (`emailThrewAt`: when, nothing else), so every later read
 * says nobody can say whether the email went, never that it did not go; a
 * send of it that goes clears the stamp.
 *
 * ## "Send the email again"
 *
 * `sendDecisionEmailAgain`, for the same deciders, through the same refusals
 * in the same order, then ONE transaction: the record decided (else "There is
 * no email waiting to be sent again for this application."), its email not
 * gone ("That email has gone already.") and no claim on it standing ("That
 * email is being sent now."; one older than ten minutes was left by a send
 * that never finished and is taken again); for a No, nobody whose standing on
 * the run holds ("{Name} is already a facilitator on this course.": they were
 * made one by hand since, and the No email would contradict it); then the
 * claim taken. Then THE SAME email, for the decision on the record with the
 * note on the record, to the account's address as the transaction read it,
 * settled as the first. It is offered after a send nobody can vouch for too
 * (the decider's informed choice: it may reach the person twice).
 *
 * Two presses at once, two tabs, and a retry after a lost answer send ONE
 * email: only one transaction can take the claim. A second copy can reach the
 * person in three rare ways, each after a send whose outcome nobody saw: a
 * press after a send nobody can vouch for (its mail call threw: the page says
 * so); a press after ten minutes when a request died after the provider
 * accepted the message and before the went-stamp; and a press after ten
 * minutes when both attempts to settle a send failed, after a good send or
 * after one that threw.
 */

export type DecideInput = { decision: FacilitatorDecision; note: string };

/** Read what a decision asks for: one of the panel's choices, and a note only where that choice takes one. */
export function parseDecide(raw: unknown): { ok: true; value: DecideInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: D.SAY_WHICH };
  const body = raw as Record<string, unknown>;
  const choice = D.DECISION_CHOICES.find((each) => each.decision === body.decision);
  if (!choice) return { ok: false, error: D.SAY_WHICH };
  const note = body.note === undefined || body.note === null ? "" : body.note;
  if (typeof note !== "string") return { ok: false, error: D.SAY_WHICH };
  const kept = choice.note ? note.trim() : "";
  if (kept.length > D.NOTE_MAX) return { ok: false, error: D.NOTE_TOO_LONG };
  return { ok: true, value: { decision: choice.decision, note: kept } };
}

export type DecideOutcome =
  | { ok: true; decision: FacilitatorDecision; emailed: boolean; said: string }
  | { ok: false; status: 404 | 409; error: string };

type Refusal = { ok: false; status: 404 | 409; error: string };
const refuse = (status: 404 | 409, error: string): Refusal => ({ ok: false, status, error });

/** The person a decision's email goes to, as the caller's transaction read their account. */
type Person = { ok: true; to: string; firstName: string; first: string };

/**
 * The first name the email greets them by (their own go-by name), and the one a decider's sentences say of them: as
 * the viewer may see it, else "this person" inside a sentence (`first`) and "This person" at its start (`start`).
 */
function firstNamesOf(actor: SessionUser, account: Record<string, unknown>): { firstName: string; first: string; start: string } {
  const firstName = firstWord(goByNameOf(account) ?? "");
  const shown = firstName || firstWord(nameForViewer(actor, accountNamesOf(account), ""));
  return { firstName, first: shown || D.THIS_PERSON, start: shown || D.THIS_PERSON_START };
}

/**
 * Whether the email of this kind may go to this account, asked inside the caller's transaction of the account it read:
 * approved (the email opens pages that refuse anybody else), an address, the site's own address for the email whose
 * button opens their Home, and a test of that email for THIS intake as it is worded now.
 */
async function mayBeEmailed(
  tx: Transaction,
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  account: Record<string, unknown>,
  kind: D.DecisionEmailKind,
): Promise<Person | Refusal> {
  const { firstName, first, start } = firstNamesOf(actor, account);
  if (!mayApplyToFacilitate({ role: account.role as SessionUser["role"] })) return refuse(409, askNotApproved(start));
  const to = typeof account.email === "string" ? account.email.trim() : "";
  if (!to) return refuse(409, noAddress(first));
  if (D.LINKS_HOME[kind] && !homeUrl()) return refuse(409, NO_SITE_ADDRESS);
  if (!(await testedIn(tx, db, termId, intakeId, kind))) return refuse(409, D.testFirstOf(kind));
  return { ok: true, to, firstName, first };
}

/** What the decider is told of the email after the decision. */
function saidOf(decision: FacilitatorDecision, first: string, fate: DecisionEmailFate): string {
  if (fate === "went") return D.decidedAndEmailed(decision, first);
  return fate === "may-have-gone" ? D.decidedMayHaveGone(first) : D.decidedNotEmailed(first);
}

/** Whether the email of this kind is tested for this intake as it is worded now, as the caller's transaction reads its settings. */
async function testedIn(tx: Transaction, db: Firestore, termId: string, intakeId: string, kind: D.DecisionEmailKind): Promise<boolean> {
  const snap = await tx.get(db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)));
  return snap.exists && facilitatorDecisionTestIsCurrent(normaliseIntakeSettings(snap.id, snap.data()), kind);
}

/** The claim a press takes on the decision's email: who is sending it, and since when. */
type Claim = { byUid: string; since: Date };

const isMine = (record: FacilitatorApplication, claim: Claim) =>
  record.sending !== null && record.sending.byUid === claim.byUid && record.sending.since.getTime() === claim.since.getTime();

/**
 * After the email: `toldAt` written when it went (whoever holds the claim now, since it did go), clearing a stamp left by
 * an earlier send that threw; when the mail call threw, the stamp (`emailThrewAt`: when, nothing else) written, since
 * nobody can say whether it went; and the claim cleared when it is still this press's, whatever the fate. Tried twice;
 * a claim that still stands after that is taken again once it is older than ten minutes. Never throws.
 */
async function settleClaim(db: Firestore, ref: DocumentReference, runId: string, uid: string, claim: Claim, fate: DecisionEmailFate): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const record = snap.exists ? facilitatorApplicationFor(snap.data(), runId, uid) : null;
        if (!record) return;
        const patch: Record<string, unknown> = {};
        if (fate === "went" && record.toldAt === null) patch.toldAt = new Date();
        if (fate === "went" && record.emailThrewAt !== null) patch.emailThrewAt = null;
        if (fate === "may-have-gone" && record.toldAt === null) patch.emailThrewAt = new Date();
        if (isMine(record, claim)) patch.sending = null;
        if (Object.keys(patch).length > 0) tx.update(ref, patch);
      });
      return;
    } catch (err) {
      console.error("[facilitator decision] could not settle the email's claim", runId, uid, fate, attempt, err);
    }
  }
}

/** The one email for a decision, sent under the claim this press holds, then settled. */
async function sendUnderClaim(
  db: Firestore,
  gate: FacilitatorGate,
  uid: string,
  claim: Claim,
  email: { decision: FacilitatorDecision; to: string; firstName: string; note: string },
): Promise<DecisionEmailFate> {
  const kind = D.EMAIL_OF[email.decision];
  const fate: DecisionEmailFate = kind
    ? await sendFacilitatorDecisionEmail({
        kind,
        to: email.to,
        firstName: email.firstName,
        courseName: gate.entry.name,
        note: email.note,
        byUid: claim.byUid,
        runId: gate.runId,
      })
    : "not-sent";
  await settleClaim(db, facilitatorApplicationRef(db, gate.runId, uid), gate.runId, uid, claim, fate);
  return fate;
}

export async function decideFacilitatorApplication(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
  input: DecideInput,
  now: Date = new Date(),
): Promise<DecideOutcome> {
  if (!isIdPart(uid) || uid === actor.uid) return refuse(404, D.NOT_FOUND);
  const gate = await readFacilitatorGate(db, actor, termId, intakeId);
  if (!gate || !decides(gate.role)) return refuse(404, D.NOT_FOUND);
  const closed = decisionClosedWhy(gate);
  if (closed) return refuse(409, closed);
  const kind = D.EMAIL_OF[input.decision];
  if (!kind) return refuse(409, D.SAY_WHICH);

  const ref = facilitatorApplicationRef(db, gate.runId, uid);
  const claim: Claim = { byUid: actor.uid, since: now };
  const planned = await db.runTransaction(async (tx): Promise<Person | Refusal> => {
    const termSnap = await tx.get(formRef(db, termId));
    const again = termSnap.exists ? gateOfTerm(actor, termId, intakeId, termSnap.data(), termSnap.id) : null;
    if (!again || !decides(again.role) || again.runId !== gate.runId) return refuse(404, D.NOT_FOUND);
    const stillClosed = decisionClosedWhy(again);
    if (stillClosed) return refuse(409, stillClosed);
    const [runSnap, recordSnap] = await Promise.all([tx.get(db.collection("courseRuns").doc(gate.runId)), tx.get(ref)]);
    if (!runSnap.exists || (runSnap.data() ?? {}).destroying === true) return refuse(404, D.NOT_FOUND);
    // The record first: there, sent and undecided, before anything of the person is read.
    const record = recordSnap.exists ? facilitatorApplicationFor(recordSnap.data(), gate.runId, uid) : null;
    if (!record || !record.sentAt || record.termId !== termId || record.intakeId !== intakeId) return refuse(404, D.NOT_FOUND);
    if (record.decision !== null) return refuse(409, D.ALREADY_DECIDED);
    const [standingSnap, accountSnap] = await Promise.all([tx.get(standingRef(db, gate.runId, uid)), tx.get(db.collection("users").doc(uid))]);
    if (!accountSnap.exists) return refuse(404, D.NOT_FOUND);
    const account = (accountSnap.data() ?? {}) as Record<string, unknown>;
    const standing = standingSnap.exists ? standingFor(standingSnap.data(), gate.runId, uid) : null;
    if (standingHolds(standing)) return refuse(409, alreadyAFacilitator(firstNamesOf(actor, account).start));
    const person = await mayBeEmailed(tx, db, actor, termId, intakeId, account, kind);
    if (!person.ok) return person;
    if (input.decision === "facilitator") {
      writeStandingIn(
        tx,
        db,
        { runId: gate.runId, termId, intakeId, uid, role: "facilitator", how: "application", byUid: actor.uid },
        now,
        standingSnap.exists,
      );
    }
    // The decision, and the claim on its email in the same write: nobody is offered a second send while this one is out.
    tx.update(ref, { decision: input.decision, byUid: actor.uid, decidedAt: now, toldAt: null, message: input.note, sending: claim });
    return person;
  });
  if (!planned.ok) return planned;

  const fate = await sendUnderClaim(db, gate, uid, claim, { decision: input.decision, to: planned.to, firstName: planned.firstName, note: input.note });
  return { ok: true, decision: input.decision, emailed: fate === "went", said: saidOf(input.decision, planned.first, fate) };
}

export type AgainOutcome = { ok: true; emailed: boolean; said: string } | { ok: false; status: 404 | 409; error: string };

/** "Send the email again": the same one email for the decision on the record, once, under the claim. */
export async function sendDecisionEmailAgain(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
  now: Date = new Date(),
): Promise<AgainOutcome> {
  if (!isIdPart(uid) || uid === actor.uid) return refuse(404, D.NOT_FOUND);
  const gate = await readFacilitatorGate(db, actor, termId, intakeId);
  if (!gate || !decides(gate.role)) return refuse(404, D.NOT_FOUND);
  const closed = decisionClosedWhy(gate);
  if (closed) return refuse(409, closed);

  const ref = facilitatorApplicationRef(db, gate.runId, uid);
  const claim: Claim = { byUid: actor.uid, since: now };
  type Planned = Person & { decision: FacilitatorDecision; note: string };
  const planned = await db.runTransaction(async (tx): Promise<Planned | Refusal> => {
    const termSnap = await tx.get(formRef(db, termId));
    const again = termSnap.exists ? gateOfTerm(actor, termId, intakeId, termSnap.data(), termSnap.id) : null;
    if (!again || !decides(again.role) || again.runId !== gate.runId) return refuse(404, D.NOT_FOUND);
    const stillClosed = decisionClosedWhy(again);
    if (stillClosed) return refuse(409, stillClosed);
    const [runSnap, recordSnap] = await Promise.all([tx.get(db.collection("courseRuns").doc(gate.runId)), tx.get(ref)]);
    if (!runSnap.exists || (runSnap.data() ?? {}).destroying === true) return refuse(404, D.NOT_FOUND);
    const record = recordSnap.exists ? facilitatorApplicationFor(recordSnap.data(), gate.runId, uid) : null;
    if (!record || !record.sentAt || record.termId !== termId || record.intakeId !== intakeId) return refuse(404, D.NOT_FOUND);
    const state = decisionEmailState(record, now);
    if (state === null || record.decision === null) return refuse(409, NOTHING_TO_SEND_AGAIN);
    if (state === "went") return refuse(409, D.GONE_ALREADY);
    if (state === "sending") return refuse(409, D.BEING_SENT_NOW);
    const kind = D.EMAIL_OF[record.decision];
    if (!kind) return refuse(409, NOTHING_TO_SEND_AGAIN);
    // Of the account only now, as this transaction reads it: the address the email goes to is the one it saw. For a No,
    // the standing too: somebody made a facilitator by hand since is never sent the No.
    const [accountSnap, standingSnap] = await Promise.all([
      tx.get(db.collection("users").doc(uid)),
      record.decision === "no" ? tx.get(standingRef(db, gate.runId, uid)) : Promise.resolve(null),
    ]);
    if (!accountSnap.exists) return refuse(404, D.NOT_FOUND);
    const account = (accountSnap.data() ?? {}) as Record<string, unknown>;
    if (standingSnap?.exists && standingHolds(standingFor(standingSnap.data(), gate.runId, uid))) {
      return refuse(409, alreadyAFacilitator(firstNamesOf(actor, account).start));
    }
    const person = await mayBeEmailed(tx, db, actor, termId, intakeId, account, kind);
    if (!person.ok) return person;
    tx.update(ref, { sending: claim });
    return { ...person, decision: record.decision, note: record.message };
  });
  if (!planned.ok) return planned;

  const fate = await sendUnderClaim(db, gate, uid, claim, { decision: planned.decision, to: planned.to, firstName: planned.firstName, note: planned.note });
  return { ok: true, emailed: fate === "went", said: saidOf(planned.decision, planned.first, fate) };
}
