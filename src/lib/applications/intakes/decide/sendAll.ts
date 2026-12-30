import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { STAGE_SEND_BUDGET_MS } from "../stageEmail/model";
import { MarkerNotAnswered } from "./adminFirst";
import { COULD_NOT_SEND_DECISION, DECIDE_LIMITS, overPlacesQuestion, type OverPlaces } from "./model";
import { overPlaces, readIntakePlaces, type PlacesCount } from "./places";
import { readReadyToSend, type ReadyRow, type ReadyView } from "./read";
import { deliverSentDecision, sendDecision, type SendRefusal } from "./sendOne";

/**
 * "Send n now": every listed application whose kind is TESTED, and only
 * those, one at a time. Each is its own `sendDecision` (its own transaction,
 * asking everything again), so a decision changed or sent by somebody else a
 * moment ago is skipped, not overridden. A second place is never in it: that
 * is an admin's own press, with the admin's own message. Counts only: nobody
 * is named in the answer (the one list of ids, `pastPlacesUids`, names rows the
 * caller's own Ready to send already lists, by account id).
 *
 * A PRESS THAT CANNOT FINISH IN THE REQUEST SAYS SO, as email by stage does
 * (`../stageEmail/press.ts`): the loop stops taking new applications at
 * `STAGE_SEND_BUDGET_MS` (the same constant's value; the clock is passed in so
 * a test can move it) and answers how many are LEFT, which stay exactly where
 * they were, ready to send, for the next press. An ordinary batch finishes
 * inside the budget and its answer is unchanged: `left` is only there when
 * something was left.
 *
 * A PLACE THAT CANNOT GO NOW (the intake has no day for its groups to go
 * out, or the day to reply by has gone) is left where it is and counted as
 * skipped, with the sentence its send would be refused with, and is never
 * counted towards the places question.
 *
 * A ROW WHOSE DECISION WAITS FOR AN ADMIN, sent by somebody who is not one,
 * is refused by its own send (`./adminFirst.ts`, the showing recorded) and
 * counted as skipped, with the marker's sentence as its refusal. The screen
 * never ticks one; a list of ids made by hand meets the refusal. When that
 * row's refusal cannot be given (its showing cannot be recorded, or the
 * admins it names cannot be read), the row alone is skipped, with the
 * route's own sentence for a send that failed, and the press goes on: the
 * rows already sent stay sent and are counted.
 *
 * PLACES ARE COUNTED FIRST. When the acceptances this press would send would
 * take the places held past the number set on the intake, nothing is sent:
 * the answer is the question ("That’s 13 offers for 12 places. Send
 * anyway?") with its two numbers, and the press goes only when it is made
 * again with the sender's yes (`confirmOverPlaces`), which every send in it
 * then carries. Without the yes each send still asks inside its own
 * transaction, so a send that lands from elsewhere while this press runs
 * stops each one that would go past, which is left where it was, ready to
 * send. The receipt then says how many (`pastPlaces`), which rows they are
 * (`pastPlacesUids`: account ids of rows the screen already lists), and the
 * question's two numbers for exactly those as the count stands once the press
 * is done (`overPlaces`), so the screen asks again about that one set and the
 * yes sends that set and nothing else.
 *
 * A GROUP'S PLACES ARE ASKED IN THE SAME QUESTION: the rows of the press that
 * name a group, against that group's places left as Ready to send lists them
 * (its size less its people and the open offers naming it). Past it, the one
 * question names each such group in its own line, beside the intake's while
 * the intake would go over too, and the one yes sends past every line. The
 * receipt's question for rows stopped part-way is asked the same way, with
 * each group's count as it stands once the press is done, so it never says
 * there is room when a group has none.
 */

/** The question for these rows, the intake's places and each group's, or null when none would go over. */
function questionFor(rows: readonly Pick<ReadyRow, "groupId">[], count: Pick<PlacesCount, "places" | "held"> | null, groups: ReadyView["groups"]): OverPlaces | null {
  const intake = count ? overPlaces(count, rows.length) : null;
  const over = groups.flatMap((group) => {
    const naming = rows.filter((row) => row.groupId === group.id).length;
    return naming > 0 && naming > group.left ? [{ id: group.id, offers: group.size - group.left + naming, places: group.size, name: group.name }] : [];
  });
  if (over.length === 0) return intake;
  // Only the groups would go over: the intake's line is left out of the question (its numbers are not past it).
  return { ...(intake ?? { offers: 0, places: 0 }), groups: over };
}

export type SendAllReceipt = {
  sent: number;
  emailed: number;
  /** Sent, and the email did not go (held, suppressed or refused): each can be sent again from its row. */
  notEmailed: number;
  skipped: number;
  untested: number;
  /** The first sentence a skipped one was refused with, so the screen can say why. Null when nothing was refused. */
  firstRefusal: string | null;
  /** How many that would have gone were not reached before the press ran out of time: press Send again. Absent when none. */
  left?: number;
  /** Sent, and the account stays waiting because its university email is not confirmed: an admin approves it from Approvals. Absent when none. */
  stayedWaiting?: number;
  /** Left where they were because, by the time each was sent, it would have gone past the places. Absent when none. */
  pastPlaces?: number;
  /** Those rows, by account id, in the order they were met. Absent when none. */
  pastPlacesUids?: string[];
  /** The question for those, with the count as it stands once the press is done. Absent when none would still go past. */
  overPlaces?: OverPlaces;
};

export async function sendAllReady(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  /** Only these, when given (the rows ticked on the screen); each is still asked of the server again. */
  only: readonly string[] | null = null,
  now: Date = new Date(),
  clock: () => number = () => Date.now(),
  confirmOverPlaces = false,
): Promise<{ ok: true; value: SendAllReceipt } | SendRefusal> {
  const view = await readReadyToSend(db, actor, termId, intakeId);
  if (!view.ok) return { ok: false, status: 404, error: view.error };
  const receipt: SendAllReceipt = { sent: 0, emailed: 0, notEmailed: 0, skipped: 0, untested: 0, firstRefusal: null };
  const rows = view.value.ready.filter((each) => only === null || only.includes(each.uid)).slice(0, DECIDE_LIMITS.maxSendAll);
  // The acceptances this press would send, against the places held now: past the number set, it asks before anything goes.
  const offers = rows.filter((row) => row.tested && row.mayPress && !row.secondPlace && row.blocked === null && row.outcome === "accept");
  if (offers.length > 0 && !confirmOverPlaces) {
    const count = await readIntakePlaces(db, termId, intakeId);
    const over = questionFor(offers, count, view.value.groups);
    if (over) return { ok: false, status: 409, error: overPlacesQuestion(over), overPlaces: over };
  }
  const startedAt = clock();
  for (const [at, row] of rows.entries()) {
    // Out of time: stop taking new ones, and say how many that would have gone are still waiting.
    if (clock() - startedAt >= STAGE_SEND_BUDGET_MS) {
      const left = rows.slice(at).filter((each) => each.tested && !each.secondPlace && each.mayPress && each.blocked === null).length;
      if (left > 0) receipt.left = left;
      break;
    }
    if (!row.tested) {
      receipt.untested += 1;
      continue;
    }
    if (row.secondPlace || !row.mayPress) {
      receipt.skipped += 1;
      continue;
    }
    // A place that cannot go now (no day for groups to go out, or the day to reply by gone) is left, and says why.
    if (row.blocked !== null) {
      receipt.skipped += 1;
      receipt.firstRefusal ??= row.blocked;
      continue;
    }
    let sent: Awaited<ReturnType<typeof sendDecision>>;
    try {
      sent = await sendDecision(db, actor, termId, intakeId, row.uid, { message: "", confirmOverPlaces }, now);
    } catch (err) {
      // A row whose refusal could not be given: that row alone is skipped, said as a send that failed.
      if (!(err instanceof MarkerNotAnswered)) throw err;
      receipt.skipped += 1;
      receipt.firstRefusal ??= COULD_NOT_SEND_DECISION;
      continue;
    }
    if (!sent.ok && sent.overPlaces) {
      // Somebody else's send tipped the count while this press ran: this one stays, to be asked about.
      receipt.pastPlaces = (receipt.pastPlaces ?? 0) + 1;
      receipt.pastPlacesUids = [...(receipt.pastPlacesUids ?? []), row.uid];
      continue;
    }
    if (!sent.ok) {
      receipt.skipped += 1;
      receipt.firstRefusal ??= sent.error;
      continue;
    }
    receipt.sent += 1;
    if (sent.value.accountStillWaiting) receipt.stayedWaiting = (receipt.stayedWaiting ?? 0) + 1;
    const delivery = await deliverSentDecision(db, actor, termId, intakeId, row.uid, sent.value);
    if (delivery.emailed) receipt.emailed += 1;
    else if (sent.value.kind) receipt.notEmailed += 1;
  }
  if (receipt.pastPlaces) {
    // Each group's places as they stand once the press is done: the offers it sent are open offers now.
    const [count, after] = await Promise.all([readIntakePlaces(db, termId, intakeId), readReadyToSend(db, actor, termId, intakeId)]);
    const stopped = rows.filter((row) => receipt.pastPlacesUids?.includes(row.uid));
    const over = questionFor(stopped, count, after.ok ? after.value.groups : view.value.groups);
    if (over) receipt.overPlaces = over;
  }
  return { ok: true, value: receipt };
}
