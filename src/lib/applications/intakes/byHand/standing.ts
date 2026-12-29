import { normaliseIntakeApplication } from "../apply/normalise";
import { storedReplySaysAnswered, storedResultSaysSent } from "../apply/outcome";
import { holdsAPlace } from "../apply/replyRules";

/**
 * WHERE SOMEBODY ALREADY STANDS ON AN INTAKE, for giving them a place by hand:
 * the one answer the add refuses through (`./add.ts`, each standing its own
 * sentence) and the found account's card says (`./find.ts`, each its own
 * line), so the card always says what the add will do.
 *
 * Asked in this order, the first that answers wins: their own record at the
 * intake, their seat on the intake's run, their row on that run. Null from all
 * three: nothing on the course stops the add.
 *
 * Pure, with no server import: each caller reads the documents itself.
 */

/**
 * - `ended`: staff ended their place (taken off, or recorded as having left), or their seat on the run left or was
 *   taken off. Put back through the run's own put-back, never given again by hand.
 * - `gave-up`: they said "I can't make it" to a place, or no to an invitation.
 * - `here`: they hold a place on the course, by any door: their record, a seat, or an accepted row on the run.
 * - `invited`: an invitation they have not answered.
 * - `applied`: an application sent (or kept back for a check), decided on its own page.
 * - `started`: an application started and not sent.
 */
export type Standing = "ended" | "gave-up" | "here" | "invited" | "applied" | "started";

/**
 * Where a record at the person's own id on the intake leaves them, or null when it is nobody's record (an invitation
 * withdrawn before anybody answered it, which a new invitation or an add gives afresh). `raw` is the stored document.
 */
export function recordStanding(id: string, raw: Record<string, unknown>): Standing | null {
  const record = normaliseIntakeApplication(id, raw);
  if (!record) return "applied";
  if (record.via === "invitation" && !record.wasSent && !storedResultSaysSent(raw.result) && !storedReplySaysAnswered(raw.reply)) return null;
  if (record.placeEnded) return "ended";
  if (record.reply?.answer === "cannot" || record.reply?.answer === "declined") return "gave-up";
  if (holdsAPlace(record)) return "here";
  if (record.via === "invitation") return "invited";
  if (record.wasSent || record.keptBack !== null) return "applied";
  return "started";
}

/** Where their seat on the intake's run leaves them: a facilitator's own seat is no place, so it says nothing here. */
export function seatStanding(seat: { role: string; status: string } | null): Standing | null {
  if (!seat || seat.role === "facilitator") return null;
  return seat.status === "withdrawn" || seat.status === "removed" ? "ended" : "here";
}

/** Where their row on the intake's run leaves them: an accepted row is a place held there already. */
export function rowStanding(row: { status: string } | null): Standing | null {
  return row && row.status === "accepted" ? "here" : null;
}
