import "server-only";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import type { PlacingWarningKind } from "@/lib/applications/intakes/placing/model";
import { stillAsChecked, type WarningsChecked } from "@/lib/applications/intakes/placing/warningsAgain";
import { groupHistoryRow } from "@/lib/courses/groupChange/facts";
import { closeOwnAsk, openAskBeforeStaffMove } from "@/lib/applications/intakes/apply/groupAskStore";
import { moveFromWeek, type MoveFromWeekRead } from "@/lib/courses/moveFromWeek";
import { moveGroupUrl, movePersonUrl, sendMoveEmail, type MoveEmailOutcome } from "@/lib/email/moveEmail";
import type { SessionUser } from "@/lib/firebase/session";
import { COURSE_AUDIT_COLLECTION } from "@/lib/firestore/courseAudit";
import type { GroupAskDoc } from "@/lib/firestore/courseMemberRequests";
import { weekDocId } from "@/lib/firestore/courses";
import { moveLimitsIn } from "./limits";
import { accountsIn, emailFor, moveRecipients, moveWeekFor, planMove, readMoveFacts, readNotHeld, runMoveRefusal, type MoveFacts, type MovePlan, type MoveRecipient, type MoveRefusal } from "./plan";
import { SIZE_WARNING, askSizeAgain } from "./size";
import { MOVE_REFUSAL, changedWords, moveReasonForm, movedInDetail, movedOutDetail, movedWords, type MoveEmailFacts, type MoveEmailWords } from "./words";

/**
 * THE SAVE OF A MOVE TO ANOTHER GROUP FOR GOOD, MADE MID-TERM: the route's
 * press (`POST .../programmes/[programmeId]/people/[uid]/move`), after its
 * gate.
 *
 * The press carries the week the page stated and the count of emails its
 * button showed. Both are worked out again INSIDE the move's transaction
 * (`moveFromWeek`, with what that transaction read: the run, its groups, the
 * place and the accounts of everybody it would email), and either differing
 * answers 409 with the new facts, before anything is written: a session can
 * start between the preview and the press.
 *
 * In the same transaction (`moveFromWeek`'s staff move): the group and the
 * record of groups by week, both groups' counts, the group they join as the
 * group they were told about (`toldGroupId`), Publish's markers for this move
 * forgotten, and one history row on EACH group (`member-moved`), with the
 * reason given, if any, which only the programme's lead and admins read. An
 * ask of theirs for a different group that is open (`openAskBeforeStaffMove`)
 * is closed, withdrawn by the staff member who moved them: the move decides
 * their group, so the ask is over.
 * `allocatedEmailAt` is left exactly as it is: it is the instant Late is
 * measured from. `timeAnswer` is left as it is too, as a move on the
 * allocation board leaves a told seat's: it is about the group it was given
 * about (`forGroupId`), and is shown only while they are in that group.
 *
 * IN THE SAME TRANSACTION, the limits on how often a move emails are read
 * and claimed (`moveLimitsIn`): past either, the move is refused (429) and
 * nothing is written, claimed or sent.
 *
 * THE THREE EMAILS GO AFTER THE COMMIT, to exactly the people the
 * transaction counted: a failed send never fails the move, and the answer
 * says what went. The reason is in none of them.
 *
 * ON A RUN AN INTAKE NAMES (`MoveFacts.intake`) a group's places are no
 * wall: the move is never refused for a group's size. Instead the placing
 * board's size warning is worked out again from what is stored now
 * (`askSizeAgain` in `./size.ts`), and a press that does not say it was
 * shown it (`warningsSeen` naming `size`) writes nothing and is answered 409
 * with the board's sentence as the question (`warnings: ["size"]`); the same
 * press naming it goes through. The group and the place the warning was
 * worked out from are read again inside the move's own transaction; if
 * either has changed, nothing is written and the warning is asked again
 * (three times at most, then the page is out of date: `changed`).
 */

export type MoveSaveInput = {
  runId: string;
  uid: string;
  toGroupId: string;
  /** The week the page stated. */
  weekNumber: number;
  /** The count of emails the button showed. */
  emailCount: number;
  reason: string;
  actor: SessionUser;
  now: Date;
  /**
   * The placing board's warnings the page showed over the button, on a run
   * an intake names (`MovePreviewView.sizeWarning`): absent or null reads as
   * none shown. Not read on any other run.
   */
  warningsSeen?: readonly PlacingWarningKind[] | null;
  /**
   * The person's own request this press approves (`../moveRequest/decide.ts`).
   * `inTransaction` reads it again IN THIS TRANSACTION, after every other
   * check, with what the transaction read, and hands back its decision's
   * write, made with the move's own writes: a move is never written without
   * its decision nor a decision without its move, and a withdraw or a second
   * press racing it cannot both land. Its refusal stops the move with nothing
   * written. The person's email is the approved one (`personWords`). Absent
   * for a move staff make, which this leaves exactly as it was.
   */
  approves?: {
    requestId: string;
    inTransaction: (tx: Transaction, read: MoveFromWeekRead, weekNumber: number) => Promise<{ ok: true; write: () => void } | MoveRefusal>;
    personWords: (facts: MoveEmailFacts) => MoveEmailWords;
  };
};

/** What became of each email, by recipient. */
export type MoveSent = { uid: string; as: MoveRecipient["as"]; outcome: MoveEmailOutcome };

export type MoveSaveAnswer = {
  ok: true;
  toGroupId: string;
  fromGroupId: string;
  weekNumber: number;
  message: string;
  /** What each email did: sent, held back by the do-not-email list, or failed. */
  emails: { sent: number; suppressed: number; failed: number; each: MoveSent[] };
};

/** 409 with the facts as they now are: the week the move would be from, and its count. */
export type MoveChanged = { ok: false; status: 409; error: string; weekNumber: number | null; emails: number | null };

/** 409 on a run an intake names: the placing board's warning the press did not say it was shown, as the question. Nothing written. */
export type MoveAsked = { ok: false; status: 409; error: string; warnings: PlacingWarningKind[] };

type Stop =
  | { kind: "changed"; weekNumber: number | null; emails: number | null; error: string }
  | { kind: "limit"; error: string }
  | { kind: "request"; status: number; error: string }
  | { kind: "again" };

/** How many times the size warning is asked again before the page is out of date. */
const ASKED_AT_MOST = 3;

export async function saveMove(db: Firestore, input: MoveSaveInput): Promise<MoveSaveAnswer | MoveRefusal | MoveChanged | MoveAsked> {
  const read = await readMoveFacts(db, input.runId, input.uid);
  if (!read.ok) return read;
  const { facts } = read;
  const planned = await planMove(db, facts, input.toGroupId, input.actor.uid, input.now);
  if (!planned.ok) return planned;
  const plan: MovePlan = planned.plan;

  for (let round = 1; ; round += 1) {
    // On a run an intake names: the board's size warning, from what is stored now (see the note at the top).
    let checked: WarningsChecked | null = null;
    if (facts.intake !== null) {
      if (round > ASKED_AT_MOST) return { ok: false, status: 409, error: MOVE_REFUSAL.changed, weekNumber: null, emails: null };
      const asked = await askSizeAgain(db, input.actor, facts, input.toGroupId, input.warningsSeen ?? [], input.now);
      if (asked.kind === "ask") return { ok: false, status: 409, error: asked.sentence, warnings: [SIZE_WARNING] };
      if (asked.kind === "clear") checked = asked.checked;
    }
    const outcome = await saveOnce(db, input, facts, plan, checked);
    if (outcome !== "again") return outcome;
  }
}

/** One try at the move's transaction and, once it commits, its emails; "again" when the size warning's facts changed. */
async function saveOnce(
  db: Firestore,
  input: MoveSaveInput,
  facts: MoveFacts,
  plan: MovePlan,
  checked: WarningsChecked | null,
): Promise<MoveSaveAnswer | MoveRefusal | MoveChanged | "again"> {
  // Filled inside the transaction: who it counted, so the send goes to them and nobody else.
  let counted: MoveRecipient[] = [];
  // Claims the limits on how often a move emails, once the move is going to be written.
  let claimLimits: () => void = () => {};
  // Writes the decision of the request this press approves, with the move's own writes.
  let writeDecision: () => void = () => {};
  // An ask of theirs for a different group open now: this move supersedes it, and closes it in its own write.
  let openAsk: GroupAskDoc | null = null;
  const result = await moveFromWeek<Stop>(
    db,
    // On a run an intake names a group's places are no wall (see the note at the top).
    { runId: input.runId, uid: input.uid, toGroupId: input.toGroupId, fromWeek: plan.weekNumber, placesNoWall: facts.intake !== null },
    {
      async confirm(tx, seen: MoveFromWeekRead) {
        // What the size warning was worked out from, as this transaction read it: changed, ask again.
        if (checked !== null && !stillAsChecked(checked, seen.to, seen.place)) return { kind: "again" };
        // The run's state again, as this transaction read it: it may have ended,
        // been archived or begun to be destroyed since the facts were read.
        const runRefusal = runMoveRefusal(seen.run, seen.destroying);
        if (runRefusal) return { kind: "changed", weekNumber: null, emails: null, error: runRefusal };
        // The limits on how often a move emails, read here and claimed with the move's own writes.
        const limits = await moveLimitsIn(tx, db, input.runId, facts.person, input.actor.uid);
        if (limits.refusal) return { kind: "limit", error: limits.refusal };
        claimLimits = limits.write;
        // The week, by the rule, from the documents this transaction read.
        const notHeld = await readNotHeld((refs) => tx.getAll(...refs), db, seen.run, seen.place, seen.groups, input.now);
        const week = moveWeekFor(seen.run, seen.place, seen.groups, seen.to, input.now, notHeld);
        const weekNumber = week.ok ? week.weekNumber : null;
        const accounts = await accountsIn(tx, db, [input.uid, ...seen.from.facilitatorUids, ...seen.to.facilitatorUids]);
        const data = accounts.get(input.uid);
        const recipients = moveRecipients({
          person: { ...facts.person, email: typeof data?.email === "string" ? data.email.trim() : "" },
          place: seen.place,
          from: seen.from,
          to: seen.to,
          accounts,
          actorUid: input.actor.uid,
        });
        if (weekNumber !== input.weekNumber || weekNumber !== plan.weekNumber || recipients.length !== input.emailCount) {
          const error = weekNumber === null ? MOVE_REFUSAL.changed : changedWords(weekNumber, recipients.length);
          return { kind: "changed", weekNumber, emails: weekNumber === null ? null : recipients.length, error };
        }
        counted = recipients;
        // The request this press approves, read again here, after every other check.
        if (input.approves) {
          const decision = await input.approves.inTransaction(tx, seen, input.weekNumber);
          if (!decision.ok) return { kind: "request", status: decision.status, error: decision.error };
          writeDecision = decision.write;
        }
        openAsk = await openAskBeforeStaffMove(tx, db, input.uid, input.runId, seen.place);
        return null;
      },
      alsoWrite(tx, seen) {
        claimLimits();
        writeDecision();
        if (openAsk) closeOwnAsk(tx, db, openAsk, input.actor.uid, input.now);
        const actor = { uid: input.actor.uid, displayName: input.actor.displayName ?? "" };
        const shared = { run: seen.run, actor, weekId: weekDocId(plan.weekNumber), reason: moveReasonForm(input.reason) || null, emailed: counted.length, subjectUid: input.uid };
        tx.create(
          db.collection(COURSE_AUDIT_COLLECTION).doc(),
          groupHistoryRow({
            ...shared,
            kind: "member-moved",
            group: seen.from,
            detail: movedOutDetail(facts.person.name, seen.to.name, plan.weekNumber, input.reason),
            after: { groupId: seen.to.id, group: seen.to.name.trim() },
          }),
        );
        tx.create(
          db.collection(COURSE_AUDIT_COLLECTION).doc(),
          groupHistoryRow({
            ...shared,
            kind: "member-moved",
            group: seen.to,
            detail: movedInDetail(facts.person.name, seen.from.name, plan.weekNumber, input.reason),
            before: { groupId: seen.from.id, group: seen.from.name.trim() },
          }),
        );
      },
    },
  );

  if (!result.ok) {
    if (result.refusal === "stopped") {
      if (result.stop.kind === "again") return "again";
      if (result.stop.kind === "limit") return { ok: false, status: 429, error: result.stop.error };
      if (result.stop.kind === "request") return { ok: false, status: result.stop.status, error: result.stop.error };
      return { ok: false, status: 409, error: result.stop.error, weekNumber: result.stop.weekNumber, emails: result.stop.emails };
    }
    if (result.refusal === "group-full") return { ok: false, status: 409, error: MOVE_REFUSAL.changed };
    if (result.refusal === "group-not-found") return { ok: false, status: 404, error: MOVE_REFUSAL.noGroup };
    return { ok: false, status: 409, error: MOVE_REFUSAL.changed };
  }

  // The emails, once the move is written, to exactly the people counted.
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  const each: MoveSent[] = [];
  for (const recipient of counted) {
    const outcome = await sendMoveEmail({
      to: recipient.email,
      name: recipient.firstName,
      actorUid: input.actor.uid,
      runId: input.runId,
      link: recipient.as === "person" ? movePersonUrl(appUrl, input.runId) : moveGroupUrl(appUrl, input.runId, recipient.as === "new" ? result.toGroupId : result.fromGroupId),
      words: recipient.as === "person" && input.approves ? input.approves.personWords(plan.emailFacts) : emailFor(plan, recipient),
    });
    each.push({ uid: recipient.uid, as: recipient.as, outcome });
  }
  const tally = (outcome: MoveEmailOutcome) => each.filter((sent) => sent.outcome === outcome).length;
  const emails = { sent: tally("sent"), suppressed: tally("suppressed"), failed: tally("failed"), each };
  return {
    ok: true,
    toGroupId: result.toGroupId,
    fromGroupId: result.fromGroupId,
    weekNumber: plan.weekNumber,
    message: movedWords({ firstName: facts.person.firstName, toName: plan.toName, weekNumber: plan.weekNumber, sent: emails.sent, failed: emails.failed }),
    emails,
  };
}
