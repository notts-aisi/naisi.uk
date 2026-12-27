import type { IntakeApplicationDoc } from "../apply/model";

/**
 * WHERE ONE PERSON'S PLACE STANDS, AND WHERE THEIR GROUP STANDS: the two
 * answers the Offers view draws as its Place and Group pills, worked out from
 * what is stored and never stored themselves. Pure, so the view, a test and
 * any other reader ask the same two functions.
 *
 * A pill's tone: grey until it applies, amber while it waits on somebody,
 * green when done, red when it ended. Colour is never its only signal: each
 * answer carries its state, and the words for each state are here too.
 *
 * THE GROUP CAN ONLY BE NOT TOLD YET for now, because no offer names a group:
 * with the day it is promised by when a place was sent before the groups were
 * made. `GroupStands` is a union on `state`, so being told and waiting, having
 * accepted it, and having asked to move are each one more member, with the
 * facts they need added to `GroupFacts`, and no caller changes.
 */

export type PillTone = "grey" | "amber" | "green" | "red";

export type PlaceStands =
  /** No place has been sent: nothing decided, decided and waiting in Ready to send, another outcome, or reversed. */
  | { state: "not-emailed"; tone: "grey" }
  /** A place (or an invitation) was sent and they have not answered. Past the day to reply by it is still this: nothing lapses. */
  | { state: "emailed"; tone: "amber"; sentAt: Date | null; replyBy: string | null; pastReplyBy: boolean }
  /** They accepted the place ("Accept my place", or an invitation taken up). */
  | { state: "accepted"; tone: "green"; on: Date | null }
  /** They gave it back ("Decline", "I can't make it", or "No thanks" to an invitation). */
  | { state: "declined"; tone: "red"; on: Date | null };

/** The Place pill's words, as the Offers view draws each state. */
export const PLACE_PILL: Record<PlaceStands["state"], string> = {
  "not-emailed": "Not emailed",
  emailed: "Emailed, no answer",
  accepted: "Accepted",
  declined: "Declined",
};

/**
 * Where a person's place stands, from their own application: what was sent
 * (`result`) and what they answered (`reply`). It agrees with `holdsAPlace`:
 * a reply that cannot be read is no reply, so the place is still waiting.
 * `todayKey` is London's day, "YYYY-MM-DD", for whether the day to reply by
 * has gone.
 */
export function placeStandsOf(app: Pick<IntakeApplicationDoc, "result" | "reply">, todayKey: string): PlaceStands {
  const result = app.result;
  if (!result || (result.outcome !== "accept" && result.outcome !== "invitation")) return { state: "not-emailed", tone: "grey" };
  const answer = app.reply?.answer ?? null;
  const on = app.reply?.at ?? null;
  if (answer === "coming" || answer === "accepted") return { state: "accepted", tone: "green", on };
  if (answer === "cannot" || answer === "declined") return { state: "declined", tone: "red", on };
  const replyBy = result.outcome === "accept" ? result.replyBy : null;
  return { state: "emailed", tone: "amber", sentAt: result.sentAt, replyBy, pastReplyBy: replyBy !== null && replyBy < todayKey };
}

export type GroupStands =
  /**
   * Nobody has told them a group yet. `promisedBy` is the day ("YYYY-MM-DD") a place sent before the groups were
   * made promised it by (the day the intake's groups go out), while that place is held or waiting; null otherwise.
   */
  { state: "not-told"; tone: "grey"; promisedBy: string | null };

/** The Group pill's words, and the line under it for a place sent before the groups were made. */
export const GROUP_PILL: Record<GroupStands["state"], string> = {
  "not-told": "Not emailed",
};
/** "Timings by Wed 10 Feb", under the Group pill. */
export const timingsBy = (day: string) => `Timings by ${day}`;

/** What the Group pill is worked out from. More facts join this as the ways a group can stand do. */
export type GroupFacts = {
  /** Where their place stands (`placeStandsOf`). */
  place: PlaceStands;
  /** The day the intake's groups go out, as its run stores it, or null. */
  groupsGoOutOn: string | null;
};

/** Where a person's group stands. */
export function groupStandsOf(facts: GroupFacts): GroupStands {
  const waitingOrHeld = facts.place.state === "emailed" || facts.place.state === "accepted";
  return { state: "not-told", tone: "grey", promisedBy: waitingOrHeld ? facts.groupsGoOutOn : null };
}
