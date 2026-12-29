import type { IntakeApplicationDoc } from "../apply/model";
import { storedReplySaysAnswered } from "../apply/outcome";
import { pendingOutcome } from "../decide/state";
import type { IntakeDecisionDoc } from "../review/decision";
import { stageOf, type StageInput } from "../review/stage";
import { STAGE_GROUPS, type StageGroup } from "./model";

/**
 * WHO IS IN EACH OF THE FIVE GROUPS, worked out here and nowhere else, from
 * what is stored on each person's own application and the decision on it.
 * Never stored. The count the screen shows and the list a send emails are the
 * SAME function of the same facts, read again at the moment of the send.
 *
 * Fail closed in the direction that matters: a person is emailed as "still in
 * review" or "on hold" only when nothing says they were told something. An
 * application whose `result` cannot be read counts as told, a decision that
 * cannot be read puts nobody in either group, and a reply that cannot be read
 * counts as an answer given. A place given by hand is no application and no
 * offer: it is in none of the five groups.
 *
 * Pure.
 */

export type StageFact = {
  uid: string;
  /** "sent" only when the stored stage says exactly so. */
  stage: "started" | "sent";
  /** The document reads as sent in ANY way (`IntakeApplicationDoc.wasSent`). */
  wasSent: boolean;
  /** What was sent to the person, as it reads: null for none or for one that cannot be read. */
  resultOutcome: string | null;
  /** The stored `result` says something was sent, readable or not. */
  resultWasSent: boolean;
  /** Sent and kept back for a check: in none of the five groups. Absent reads as not kept back. */
  keptBack?: boolean;
  /** A decider invited them to an invitation-only course and they have applied for nothing (`via` an invitation, with an invitation sent). */
  invited: boolean;
  /** The stored `reply` says the person answered, readable or not. */
  replyGiven: boolean;
  /**
   * Staff ended the place it gave (`placeEnded`: taken off the course, or recorded as having left it). Such a place
   * awaits no reply and is held by nobody, so it is in no group that means holding a place.
   */
  placeEnded: boolean;
  /**
   * A place given by hand (`via: "hand"`): never sent, never read, and never an offer waiting for an answer, so in no
   * group, whatever else its record says. Absent reads as not given by hand.
   */
  byHand?: boolean;
  /** The decision, in the form the stage function takes. */
  decision: StageInput["decision"];
};

/**
 * One person's facts, from their application as the normaliser read it, the stored document (for whether a reply was
 * given at all, readable or not) and the decision on it. The one place they are worked out: the reader and the tests
 * ask this.
 */
export function stageFactOf(read: IntakeApplicationDoc, raw: Record<string, unknown>, decision: IntakeDecisionDoc | null): StageFact {
  return {
    uid: read.uid,
    stage: read.stage,
    keptBack: read.keptBack !== null,
    wasSent: read.wasSent,
    resultOutcome: read.result?.outcome ?? null,
    resultWasSent: read.resultWasSent,
    invited: read.via === "invitation" && read.result?.outcome === "invitation",
    replyGiven: storedReplySaysAnswered(raw.reply),
    placeEnded: read.placeEnded !== null,
    byHand: read.via === "hand",
    decision: decision
      ? {
          outcome: decision.outcome,
          hold: decision.hold,
          wasSent: decision.wasSent,
          unreadable: decision.unreadable,
          pendingSend: decision.wasSent && pendingOutcome(decision) !== null,
        }
      : null,
  };
}

/** Whether this person is in this group. `taking` is whether the intake takes applications right now. */
export function inGroup(group: StageGroup, fact: StageFact, taking: boolean): boolean {
  // An application kept back for a check is in NO group: nobody is emailed about an application nobody has read.
  if (fact.keptBack === true) return false;
  // Nor is a place given by hand: there is no application to write about, and no offer waiting for an answer.
  if (fact.byHand === true) return false;
  const sent = fact.stage === "sent";
  switch (group) {
    case "started":
      // Only while the intake still takes applications, and never somebody whose document reads as sent.
      return taking && !fact.wasSent && !sent && !fact.invited;
    case "everyone":
      return sent;
    case "accepted-no-reply":
      // An ended place awaits no reply: their own email said it has ended.
      return sent && fact.resultOutcome === "accept" && !fact.replyGiven && !fact.placeEnded;
    case "in-review":
    case "on-hold": {
      if (!sent || fact.resultWasSent) return false;
      if (fact.decision?.unreadable) return false;
      const stage = stageOf({ applicationStage: "sent", reviewsSubmitted: 0, decision: fact.decision });
      if (group === "on-hold") return stage === "on-hold";
      // Decided but not told is still "in review" to the person. A decision that has been sent is not.
      return stage === "sent" || stage === "in-review" || stage === "ready-to-send";
    }
  }
}

/** Every group this person is in. */
export function groupsOf(fact: StageFact, taking: boolean): StageGroup[] {
  return STAGE_GROUPS.filter((group) => inGroup(group, fact, taking));
}
