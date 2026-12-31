import "server-only";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import type { SessionUser } from "@/lib/firebase/session";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { facilitatesOnRun, readsFacilitatorsOwnWork, type OwnerFacts, type ReviewerFacts } from "../writtenAnswers/access";
import type { AskerRole } from "./model";

/**
 * WHO MAY ASK FOR A PIECE OF SOMEBODY'S WORK AGAIN, decided here and asked by
 * the asking route alone (`POST /api/courses/runs/[runId]/asked-again`),
 * after the one gate on whose work (`feedbackGate`) has admitted the caller.
 *
 *  - an admin;
 *  - the course's lead (`programmeLedBy`, read by `reviewerFactsOf`);
 *  - a facilitator NAMED, with standing, on the live group the person's place
 *    is in (`isNamedWithStanding` over that group's `facilitatorUids`), for
 *    that group's people;
 *  - a facilitator's own work (somebody who facilitates a live group of the
 *    run): the lead's and admins' alone, never a facilitator's;
 *  - never the person themselves, an admin included.
 *
 * It reads nothing else: no co-facilitator's standing, no switch about who
 * may read a group's work. A co-facilitator is never in a group's
 * `facilitatorUids`, so they are refused (`tests/course-ask-again.test.mjs`
 * holds what this file may import, both ways).
 *
 * As what the ask is signed (`byRole`): the person's group's facilitator when
 * the caller is one, whatever else they are; otherwise the lead as the lead,
 * and an admin as an admin.
 *
 * Pure: every fact is read by the gate.
 */

export type MayAsk = { byRole: AskerRole } | null;

export function mayAskAgain(actor: SessionUser, facts: ReviewerFacts, owner: OwnerFacts, liveGroups: readonly CourseGroupDoc[]): MayAsk {
  // Nobody asks for their own work again, an admin included.
  if (!actor.uid || actor.uid === owner.uid) return null;
  // A facilitator's own work: the lead's and admins' alone.
  if (facilitatesOnRun(owner.uid, liveGroups)) {
    if (!readsFacilitatorsOwnWork(actor, facts, owner.uid)) return null;
    return { byRole: facts.isAdmin ? "admin" : "lead" };
  }
  const group = owner.placedGroupId ? (liveGroups.find((candidate) => candidate.id === owner.placedGroupId) ?? null) : null;
  if (group !== null && isNamedWithStanding(actor, "courseGroups.facilitatorUids", group.facilitatorUids)) return { byRole: "facilitator" };
  if (facts.isAdmin) return { byRole: "admin" };
  if (facts.isLead) return { byRole: "lead" };
  return null;
}
