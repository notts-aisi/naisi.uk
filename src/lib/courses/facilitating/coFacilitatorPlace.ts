import { normaliseIntakeApplication } from "@/lib/applications/intakes/apply/normalise";
import { storedResultSaysSent } from "@/lib/applications/intakes/apply/outcome";
import { recordStanding, seatStanding } from "@/lib/applications/intakes/byHand/standing";
import * as C from "./coFacilitatorWords";

/**
 * WHERE SOMEBODY STANDS ON AN INTAKE, FOR AN OFFER TO CO-FACILITATE: the one
 * answer the offer's writer, the decision panel's line and the person's own
 * answer are all asked of, so the three cannot differ.
 *
 *  - `holds`: they hold a place on the course now: a place given by hand, an
 *    accepted offer they said they are coming to, an invitation they took up,
 *    or a seat on the intake's run that reached them by another door. Their
 *    yes makes them a co-facilitator and writes no place.
 *  - `none`: no record on the intake at all (or an invitation withdrawn
 *    before anybody answered it, which is nobody's record), and no seat on
 *    the run. Their answer, either way, gives them an ordinary place, written
 *    as a place given by hand is.
 *  - `refused`, each with its own sentence and nothing written: an
 *    application to the course not decided yet, or started and not sent, or
 *    decided without a place ("Decide {Name}’s application to the course
 *    first."); an offer of a place, or an invitation, not answered yet
 *    ("{Name} has an offer of a place waiting for an answer."); a place that
 *    ended, was given back, or an invitation said no to ("{Name}’s place on
 *    this course has ended.").
 *
 * Asked of their own record at the intake first, then their seat on the run,
 * as the add by hand asks (`src/lib/applications/intakes/byHand/standing.ts`,
 * whose answer this reads). Pure: each caller reads the documents itself.
 */

export type CoFacilitatorRefusal = "decide-first" | "offer-waiting" | "ended";
export type PlaceOnIntake = { kind: "holds" } | { kind: "none" } | { kind: "refused"; why: CoFacilitatorRefusal };

export const REFUSAL_WORDS: Record<CoFacilitatorRefusal, (name: string) => string> = {
  "decide-first": C.decideTheirCourseFirst,
  "offer-waiting": C.offerWaiting,
  ended: C.placeEnded,
};

const refused = (why: CoFacilitatorRefusal): PlaceOnIntake => ({ kind: "refused", why });

/**
 * `record` is their `intakeApplications/{termId}__{intakeId}__{uid}` as stored (with its id), or null for none;
 * `seat` their seat on the intake's run, or null.
 */
export function placeOnIntake(
  record: { id: string; raw: Record<string, unknown> } | null,
  seat: { role: string; status: string } | null,
): PlaceOnIntake {
  const standing = record ? recordStanding(record.id, record.raw) : null;
  if (standing === "ended" || standing === "gave-up") return refused("ended");
  if (standing === "invited") return refused("offer-waiting");
  if (standing === "applied" || standing === "started") return refused("decide-first");
  if (standing === "here" && record) {
    const read = normaliseIntakeApplication(record.id, record.raw);
    if (!read) return refused("decide-first");
    if (read.via === "hand" || read.reply?.answer === "coming" || read.reply?.answer === "accepted") return { kind: "holds" };
    // An acceptance nobody has answered: an offer of a place still waiting, or a decision not sent yet.
    return storedResultSaysSent(record.raw.result) ? refused("offer-waiting") : refused("decide-first");
  }
  const onTheRun = seatStanding(seat);
  if (onTheRun === "ended") return refused("ended");
  if (onTheRun === "here") return { kind: "holds" };
  return { kind: "none" };
}
