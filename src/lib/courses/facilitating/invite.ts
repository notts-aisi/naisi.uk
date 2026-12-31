import "server-only";
import type { DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import type { AddGate } from "@/lib/applications/intakes/byHand/add";
import { invitationTested } from "@/lib/applications/intakes/byHand/invitationTest";
import { isPerCourseTerm } from "@/lib/applications/normalise";
import { formRef } from "@/lib/applications/repo";
import { termRefusesWrites } from "@/lib/applications/intakes/writable";
import { londonDayAndClock } from "@/lib/courses/londonLabels";
import { isValidDateKey } from "@/lib/courses/weekPlan";
import type { SessionUser } from "@/lib/firebase/session";
import { firstWord } from "@/lib/firestore/applicationEmails";
import { normalizeCourseRun } from "@/lib/firestore/courses";
import { accountNamesOf, goByNameOf, nameForViewer } from "@/lib/names/staffName";
import { facilitatingOn, isEligible, runOf, stillMayAdd } from "./add";
import { INVITATION_LIMITS, dayLabel, invitationLive, invitationOpen, sessionWeeksOf } from "./invitation";
import { invitationUrl, sendInvitationEmail } from "./invitationEmail";
import { claimReminder, createInvitationIn, invitationsOfRunIn, newInvitationRef, readInvitation, releaseReminder, settleDelivery } from "./invitationStore";
import * as I from "./invitationWords";
import { standingFor, standingHolds } from "./standing";
import { standingRef } from "./standingStore";
import * as W from "./words";

/**
 * INVITING SOMEBODY TO FACILITATE AN INTAKE'S COURSE, AND REMINDING THEM:
 * "Invite and email {Name}" and "Remind {Name}", for an admin or the intake's
 * lead (the caller has asked `readAddGate` before reading the body).
 *
 * ## The invitation, each a refusal that writes nothing, in order
 *
 * An account that exists ("Not found") and is approved; a run the intake
 * names; nobody already named on one of the run's groups that still meets;
 * the intake's week 1 set and weeks with a session on the run (the email says
 * both); an address on their account; the site's own address; a test of the
 * email for this intake as it is worded now. Then one transaction: who may
 * again, from the term it reads; a term that takes writes; nobody whose
 * standing on the run holds; nobody with an invitation on the run still
 * waiting for an answer ("{Name} already has an invitation. Remind them
 * instead."); and the invitation CREATED, so two presses at once make one and
 * only the first emails. It writes no standing, no group's list and no seat:
 * the person's yes does (`./invitationAnswer.ts`).
 *
 * ## The email
 *
 * After the commit, to that one person: the invitation records what became
 * of it. One that did not go is marked so (`delivery: "not-sent"`), and from
 * then on is nobody's invitation: nothing reads it as one, and they may be
 * invited again at once.
 *
 * ## A reminder
 *
 * The same email as it went, with its one line above it, to the same person
 * while their account is still approved (the "add a facilitator" ask's own
 * sentence otherwise, nothing claimed), only while the invitation waits for an
 * answer, at most three times, and at
 * least twelve hours after the last email about it. Counted before it goes
 * (`claimReminder`), so two presses send one, and taken back when it did not
 * go. Nothing lapses on the day to answer by: a reminder may go after it.
 */

export type InviteInput = { uid: string; line: string; replyBy: string };

export type InviteOutcome =
  | { ok: true; inviteId: string; first: string; fate: "went" | "may-have-gone" }
  | { ok: false; status: 404 | 409 | 502; error: string };

const refuse = (status: 404 | 409 | 502, error: string) => ({ ok: false as const, status, error });


/** What the caller is shown for an account that holds no name at all (`namesOf` hands it to `nameForViewer`). */
const NO_NAME = "That person";

/** The first word of a name for a sentence, never a word cut from the stand-in for no name. */
const firstOfName = (name: string) => (name && name !== NO_NAME ? firstWord(name) : "");

/**
 * The names a sentence and the email use: the one the caller is shown, the first name the email greets, and one for a
 * sentence, which is "They" for an account that holds no name at all.
 */
function namesOf(actor: SessionUser, account: DocumentSnapshot) {
  const data = (account.data() ?? {}) as Record<string, unknown>;
  const name = nameForViewer(actor, accountNamesOf(data), "That person");
  const greeted = W.greetedFirstNameOf(data);
  return { name, greeted, first: greeted || firstOfName(name) || "They" };
}

/** The sender's own name, as the person's page shows it under their line: the name they go by, or "". */
async function senderNameOf(db: Firestore, actor: SessionUser): Promise<string> {
  const snap = await db.collection("users").doc(actor.uid).get();
  return (snap.exists ? (goByNameOf(snap.data() ?? {}) ?? "") : "").slice(0, 200);
}

export async function inviteToFacilitate(
  db: Firestore,
  actor: SessionUser,
  at: { termId: string; intakeId: string },
  gate: Pick<AddGate, "entry">,
  input: InviteInput,
  now: Date = new Date(),
): Promise<InviteOutcome> {
  const { uid } = input;
  const account = await db.collection("users").doc(uid).get();
  if (!account.exists) return refuse(404, W.NOT_FOUND);
  const names = namesOf(actor, account);
  const { first } = names;
  const data = (account.data() ?? {}) as Record<string, unknown>;
  if (!isEligible(data.role)) return refuse(409, I.notApprovedToInvite(first));
  const runId = await runOf(db, gate);
  if (!runId) return refuse(409, W.NO_RUN);
  const group = (await facilitatingOn(db, runId)).get(uid);
  if (group !== undefined) return refuse(409, W.alreadyFacilitates(first, group));
  if (!gate.entry.week1 || !isValidDateKey(gate.entry.week1)) return refuse(409, I.WEEK_ONE_TO_INVITE);
  const runSnap = await db.collection("courseRuns").doc(runId).get();
  const weeks = sessionWeeksOf(normalizeCourseRun(runId, runSnap.data() ?? {}).weekPlan);
  if (weeks === 0) return refuse(409, I.NO_SESSION_WEEKS);
  const to = typeof data.email === "string" ? data.email.trim() : "";
  if (!to) return refuse(409, W.noAddress(first));
  const ref = newInvitationRef(db);
  const link = invitationUrl(ref.id);
  if (!link) return refuse(409, W.NO_SITE_ADDRESS);
  if (!(await invitationTested(db, at.termId, at.intakeId))) return refuse(409, I.TEST_FIRST);

  const email = I.invitationEmail({
    firstName: names.greeted,
    courseName: gate.entry.name,
    line: input.line,
    weeks,
    from: dayLabel(gate.entry.week1),
    replyBy: dayLabel(input.replyBy),
    link,
  });
  const senderName = await senderNameOf(db, actor);

  const claimed = await db.runTransaction(async (tx) => {
    const termSnap = await tx.get(formRef(db, at.termId));
    const stored = termSnap.exists ? termSnap.data() : undefined;
    if (!termSnap.exists || !isPerCourseTerm(stored) || !stillMayAdd(actor, at.termId, at.intakeId, stored, termSnap.id, runId)) return refuse(404, W.NOT_FOUND);
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    const standingSnap = await tx.get(standingRef(db, runId, uid));
    if (standingHolds(standingSnap.exists ? standingFor(standingSnap.data(), runId, uid) : null)) return refuse(409, W.alreadyAFacilitator(first));
    const { invitations, documents } = await invitationsOfRunIn(tx, db, runId);
    if (invitations.some((each) => each.uid === uid && invitationOpen(each))) return refuse(409, I.alreadyInvited(first));
    if (documents >= INVITATION_LIMITS.maxPerRun) return refuse(409, I.TOO_MANY_INVITATIONS);
    createInvitationIn(
      tx,
      ref,
      {
        runId,
        termId: at.termId,
        intakeId: at.intakeId,
        uid,
        byUid: actor.uid,
        replyBy: input.replyBy,
        line: input.line,
        email,
        toName: names.name.slice(0, 200),
        firstName: names.greeted.slice(0, 120),
        senderName,
      },
      now,
    );
    return null;
  });
  if (claimed) return claimed;

  const fate = await sendInvitationEmail({ to, message: email, byUid: actor.uid, runId, inviteId: ref.id });
  if (fate === "went") await settleDelivery(db, ref.id, "sent").catch((err) => console.error("[facilitator invitation] could not record the delivery", ref.id, err));
  if (fate === "not-sent") {
    await settleDelivery(db, ref.id, "not-sent").catch((err) => console.error("[facilitator invitation] could not record the delivery", ref.id, err));
    return refuse(502, I.inviteNotSent(first));
  }
  return { ok: true, inviteId: ref.id, first, fate };
}

export type RemindOutcome = { ok: true; first: string; fate: "went" | "may-have-gone" } | { ok: false; status: 404 | 409 | 502; error: string };

export async function remindInvitation(
  db: Firestore,
  actor: SessionUser,
  at: { termId: string; intakeId: string },
  gate: Pick<AddGate, "entry">,
  inviteId: string,
  now: Date = new Date(),
): Promise<RemindOutcome> {
  const runId = await runOf(db, gate);
  const invitation = runId ? await readInvitation(db, inviteId) : null;
  if (!runId || !invitation || !invitationLive(invitation) || invitation.runId !== runId || invitation.termId !== at.termId || invitation.intakeId !== at.intakeId) {
    return refuse(404, I.NO_INVITATION_TO_REMIND);
  }
  const account = await db.collection("users").doc(invitation.uid).get();
  const data = account.exists ? ((account.data() ?? {}) as Record<string, unknown>) : {};
  const first = invitation.firstName || firstOfName(invitation.toName) || (account.exists ? namesOf(actor, account).first : "They");
  if (!invitationOpen(invitation)) return refuse(409, I.NOT_WAITING);
  // An account no longer approved is reminded of nothing: the page the email opens would refuse them.
  if (!isEligible(data.role)) return refuse(409, W.askNotApproved(first));
  const to = typeof data.email === "string" ? data.email.trim() : "";
  if (!to) return refuse(409, W.noAddress(first));
  if (!(await invitationTested(db, at.termId, at.intakeId))) return refuse(409, I.TEST_FIRST);

  const claim = await claimReminder(db, inviteId, runId, now);
  if (!claim.ok) {
    if (claim.block === "missing") return refuse(404, I.NO_INVITATION_TO_REMIND);
    if (claim.block?.kind === "enough") return refuse(409, I.remindersUsed(first));
    if (claim.block?.kind === "recent") return refuse(409, I.remindAfter(first, londonDayAndClock(claim.block.sentAt), londonDayAndClock(claim.block.nextAt)));
    return refuse(409, I.NOT_WAITING);
  }
  const email = I.reminderOf(claim.invitation.email, dayLabel(claim.invitation.replyBy));
  const fate = await sendInvitationEmail({ to, message: email, byUid: actor.uid, runId, inviteId });
  if (fate === "not-sent") {
    await releaseReminder(db, inviteId, now, claim.previous).catch((err) =>
      console.error("[facilitator invitation] the reminder's claim could not be taken back", inviteId, err),
    );
    return refuse(502, I.reminderNotSent(first));
  }
  return { ok: true, first, fate };
}
