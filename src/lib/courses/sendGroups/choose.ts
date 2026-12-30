import type { SendPlace } from "@/lib/applications/intakes/placing/sendFacts";

/**
 * WHICH EMAIL TELLS SOMEBODY THEIR GROUP, chosen for each person in this one
 * place. Publish's plan (`loadPublishPlan` in `../allocationPublish.ts`) asks
 * it once for every person it owes their first email about a group, and
 * writes that email with the writer and the wording it names. Everything
 * after asks only what the email asked of them (`PlannedPerson.asks`):
 * the stamp that they were told, the push, and whether their group's
 * facilitators are told they have joined.
 *
 * THE ANSWERS:
 *
 *  - On a run an incubator names: "Placed on an incubator", as Publish has
 *    always chosen, whoever they are.
 *  - "group-to-answer", THE GROUP EMAIL THAT TAKES AN ANSWER
 *    (`./answerEmail.ts`): on a run an intake names, for somebody whose place
 *    came from an OFFER (not a place given by hand, not an invitation) that
 *    named no group, who said yes to it, and who does not facilitate the
 *    group they sit in. They accepted their place before groups were made,
 *    so the email asks them to accept their group by a day, or ask for a
 *    different one, or decline.
 *  - Everybody else, and everybody on a run no intake names: "Placed in a
 *    group" ("Your group" in Email designs), which asks nothing. A place
 *    given by hand asks for no answer; an invitation was accepted as it
 *    stands; a facilitator placed in their own group is not asked about it.
 *
 * A NEW KIND OF EMAIL is a new member of `GroupEmailKind`, answered here; the
 * plan's table of writers then asks for its writer (the type will not let
 * one be left out), and its words belong in what a test to yourself is
 * fingerprinted over.
 *
 * Pure: one type import.
 */

export type GroupEmailKind = "placed-in-a-group" | "placed-on-an-incubator" | "group-to-answer";

/** What the choice is asked of one person. */
export type GroupEmailAsk = {
  uid: string;
  /** The programme that names the run is an incubator. */
  incubator: boolean;
  /** The intake of a per-course term that names the run, or null. */
  intake: { termId: string; intakeId: string } | null;
  /**
   * How they came to hold their place, from their own application on the
   * intake (`SendPlace`); null on a run no intake names, and for somebody
   * nothing on file says it of.
   */
  place: SendPlace | null;
  /** They facilitate the group they sit in. */
  facilitatesTheirGroup: boolean;
};

export function groupEmailFor(ask: GroupEmailAsk): GroupEmailKind {
  if (ask.incubator) return "placed-on-an-incubator";
  const place = ask.place;
  if (ask.intake !== null && place !== null && place.via === "offer" && !place.namedGroup && place.saidYes && !ask.facilitatesTheirGroup) {
    return "group-to-answer";
  }
  return "placed-in-a-group";
}
