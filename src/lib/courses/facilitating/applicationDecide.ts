import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { facilitatorDecisionsTested } from "@/lib/applications/intakes/decide/facilitatorDecisionTest";
import { formRef } from "@/lib/applications/repo";
import type { SessionUser } from "@/lib/firebase/session";
import { firstWord } from "@/lib/firestore/applicationEmails";
import { accountNamesOf, goByNameOf, nameForViewer } from "@/lib/names/staffName";
import { facilitatorApplicationFor, type FacilitatorDecision } from "./application";
import { homeUrl, sendFacilitatorDecisionEmail, type DecisionEmailFate } from "./applicationEmails";
import { decides, decisionClosedWhy, gateOfTerm, readFacilitatorGate } from "./applicationRead";
import { facilitatorApplicationRef, mayApplyToFacilitate } from "./applicationStore";
import * as D from "./decideWords";
import { standingFor, standingHolds } from "./standing";
import { standingRef, writeStandingIn } from "./standingStore";
import { NO_SITE_ADDRESS, alreadyAFacilitator, askNotApproved, noAddress } from "./words";

/**
 * THE ONE WRITER OF A DECISION ON AN APPLICATION TO FACILITATE: "Make {Name}
 * a facilitator and email them" and "Say no and email {Name}", for an admin
 * or the intake's lead (a reviewer reads and never decides: refused "Not
 * found", as for an application that is not there).
 *
 * ## Each a refusal that writes nothing and emails nobody, in order
 *
 * Who may, from the term (`readFacilitatorGate`, 404); never the caller's own
 * application (404); a course still on its term and a term that takes writes
 * (409, the house's sentences); an account that is there (404), approved
 * (409: the email would open a page that refuses them) and has an address
 * (409); the site's own address, for the email whose button opens their Home
 * (409); a test of the decision's email for THIS intake as it is worded now
 * (409, the house's "Send yourself the … test first"). Then ONE transaction:
 * who may again and both closed checks, from the term it reads; the run there
 * and not being destroyed; the application there and SENT (404); not decided
 * already (409: a decision is final); nobody whose standing on the run holds
 * (409); then the decision written (`decision`, `byUid`, `decidedAt`,
 * `message`, the note to the person for No and "" otherwise; `toldAt` null)
 * and, for Facilitator, their standing created (`writeStandingIn`, `how:
 * "application"`, `role: "facilitator"`, `byUid` the decider), so the
 * decision and what it makes land together or not at all.
 *
 * ## Then its email, once
 *
 * After the commit, by the press that wrote it: the decision written once is
 * the claim, so two presses at once decide once and email once. When the
 * email went, `toldAt` is written (only while the decision is still the one
 * this press made). One that did not go, or may have gone, leaves `toldAt`
 * null and says so to the decider; it is not sent again.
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

const refuse = (status: 404 | 409, error: string): DecideOutcome => ({ ok: false, status, error });

/** What the decider is told of the email after the decision. */
function saidOf(decision: FacilitatorDecision, first: string, fate: DecisionEmailFate): string {
  if (fate === "went") return D.decidedAndEmailed(decision, first);
  return fate === "may-have-gone" ? D.decidedMayHaveGone(first) : D.decidedNotEmailed(first);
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
  const gate = await readFacilitatorGate(db, actor, termId, intakeId);
  if (!gate || !decides(gate.role) || uid === actor.uid) return refuse(404, D.NOT_FOUND);
  const closed = decisionClosedWhy(gate);
  if (closed) return refuse(409, closed);

  const account = await db.collection("users").doc(uid).get();
  if (!account.exists) return refuse(404, D.NOT_FOUND);
  const data = (account.data() ?? {}) as Record<string, unknown>;
  const shown = nameForViewer(actor, accountNamesOf(data), "");
  const first = firstWord(goByNameOf(data) ?? "") || firstWord(shown) || "They";
  if (!mayApplyToFacilitate({ role: data.role as SessionUser["role"] })) return refuse(409, askNotApproved(first));
  const to = typeof data.email === "string" ? data.email.trim() : "";
  if (!to) return refuse(409, noAddress(first));
  const kind = D.EMAIL_OF[input.decision];
  if (!kind) return refuse(409, D.SAY_WHICH);
  if (kind === "yes" && !homeUrl()) return refuse(409, NO_SITE_ADDRESS);
  if (!(await facilitatorDecisionsTested(db, termId, intakeId))[kind]) return refuse(409, D.testFirstOf(kind));

  const ref = facilitatorApplicationRef(db, gate.runId, uid);
  const written = await db.runTransaction(async (tx): Promise<DecideOutcome | null> => {
    const termSnap = await tx.get(formRef(db, termId));
    const again = termSnap.exists ? gateOfTerm(actor, termId, intakeId, termSnap.data(), termSnap.id) : null;
    if (!again || !decides(again.role) || again.runId !== gate.runId) return refuse(404, D.NOT_FOUND);
    const stillClosed = decisionClosedWhy(again);
    if (stillClosed) return refuse(409, stillClosed);
    const [runSnap, recordSnap, standingSnap] = await Promise.all([
      tx.get(db.collection("courseRuns").doc(gate.runId)),
      tx.get(ref),
      tx.get(standingRef(db, gate.runId, uid)),
    ]);
    if (!runSnap.exists || (runSnap.data() ?? {}).destroying === true) return refuse(404, D.NOT_FOUND);
    const record = recordSnap.exists ? facilitatorApplicationFor(recordSnap.data(), gate.runId, uid) : null;
    if (!record || !record.sentAt || record.termId !== termId || record.intakeId !== intakeId) return refuse(404, D.NOT_FOUND);
    if (record.decision !== null) return refuse(409, D.ALREADY_DECIDED);
    const standing = standingSnap.exists ? standingFor(standingSnap.data(), gate.runId, uid) : null;
    if (standingHolds(standing)) return refuse(409, alreadyAFacilitator(first));
    if (input.decision === "facilitator") {
      writeStandingIn(
        tx,
        db,
        { runId: gate.runId, termId, intakeId, uid, role: "facilitator", how: "application", byUid: actor.uid },
        now,
        standingSnap.exists,
      );
    }
    tx.update(ref, { decision: input.decision, byUid: actor.uid, decidedAt: now, toldAt: null, message: input.note });
    return null;
  });
  if (written) return written;

  const fate = await sendFacilitatorDecisionEmail({
    kind,
    to,
    firstName: firstWord(goByNameOf(data) ?? ""),
    courseName: gate.entry.name,
    note: input.note,
    byUid: actor.uid,
    runId: gate.runId,
    uid,
  });
  if (fate === "went") {
    await db
      .runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const record = snap.exists ? facilitatorApplicationFor(snap.data(), gate.runId, uid) : null;
        if (!record || record.decision !== input.decision || record.byUid !== actor.uid || record.decidedAt?.getTime() !== now.getTime()) return;
        tx.update(ref, { toldAt: new Date() });
      })
      .catch((err) => console.error("[facilitator decision] could not record that they were told", gate.runId, uid, err));
  }
  return { ok: true, decision: input.decision, emailed: fate === "went", said: saidOf(input.decision, first, fate) };
}
