import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { PredictionsTaker } from "@/lib/courses/predictions/taker";
import { stageOf, viewFor } from "@/lib/courses/predictions/view";
import type { PredictionsView } from "@/lib/courses/predictions/wire";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { NOBODY } from "./reader";
import { readsAsAGroup, type SeeAsRole } from "./roles";
import type { SeeAsRun } from "./run";

/**
 * THE SEALED PREDICTIONS CARD IN "SEE IT AS": the card a reader who has
 * sealed nothing meets on this week, from the course's own card and no
 * record, through the member's own rules (`viewFor`, `stageOf`), with the
 * card's own clock asked of the chosen group (`cardOpenTo`, by way of
 * `viewFor`). Nobody's record is read.
 *
 * WHO HAS ONE, as the predictions gate says (`predictionsTakerOf`): somebody
 * taking part in a group (a participant, a co-facilitator, who takes part as
 * one, and a facilitator of the group), and a participant on a course with no
 * groups, whose card goes by the run's own calendar. Somebody with a place
 * and no group yet has not been told their group, and a facilitator with no
 * group runs none: neither has a card.
 */
export async function seeAsPredictions(
  db: Firestore,
  seeAs: SeeAsRun,
  role: SeeAsRole,
  group: CourseGroupDoc | null,
  weekNumber: number,
  now: Date,
): Promise<PredictionsView | null> {
  const card = seeAs.courseDoc?.predictionCard ?? null;
  if (!card || !readsAsAGroup(role)) return null;
  if (role === "facilitator" && group === null) return null;
  const stage = stageOf(card, null, weekNumber);
  if (!stage) return null;
  // As the gate builds a taker placed in one group with no moves, or with no group on a course with none.
  const taker: PredictionsTaker = {
    actor: NOBODY,
    run: seeAs.run,
    enrolment: null,
    ownGroup: group,
    calendarGroups: group ? [group] : [],
    sessionsByWeek: null,
    copyGroupIdOf: () => group?.id ?? null,
  };
  return viewFor(db, taker, card, null, stage, now);
}
