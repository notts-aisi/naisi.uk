import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { freeConfirmPath } from "@/lib/applications/intakes/apply/placing";
import { readTraining } from "@/lib/courses/facilitatorAsks/read";
import { trainingLine, trainingText, trainingWords } from "@/lib/courses/facilitatorAsks/words";
import { facilitatorGuidePath } from "@/lib/courses/facilitatorGuide/model";
import { runCountsForMenu } from "@/lib/courses/facilitatingMenu";
import { facilitatingGroupsOf } from "@/lib/courses/facilitatingMenuRead";
import { readRunLead } from "@/lib/courses/programmeLead";
import type { SessionUser } from "@/lib/firebase/session";
import { heldStandingsOf, type HeldStanding } from "./noGroup";
import type { NoGroupYetCard } from "./noGroupCard";
import { availabilityNeeded } from "./standing";
import { readAvailabilityOf } from "./standingStore";

/**
 * THE CARDS ON A FACILITATOR'S HOME FOR EACH COURSE THEY FACILITATE WITH NO
 * GROUP YET (`./noGroupCard.ts` is the shape): one a course, for a standing
 * as `heldStandingsOf` counts one, on a run that counts for the menu
 * (`runCountsForMenu`, the groups' own rule), on a course none of their live
 * groups is on (the menu's own read of their groups). A facilitator of a
 * group on the course is drawn the Home that group gives, and no card.
 *
 * Each card: the course's name; Availability needed, worked out as the
 * staff's list works it out (`availabilityNeeded`, from their own saved week);
 * the way to their own page for when they are free; the course's guide; and
 * the run's training while it is set, said as the page that asks somebody to
 * facilitate says it, naming the programme's lead through the one reader of
 * who leads a run (`readRunLead`). Nothing about any participant, and nothing
 * of any group.
 *
 * Reads, only for somebody holding such a standing: their own groups and
 * those runs (the menu's read), their saved week by id, and per card the
 * run's training by id and, while it is set, the lead's account. Nothing is
 * written.
 */
export async function noGroupYetCardsFor(db: Firestore, user: SessionUser): Promise<NoGroupYetCard[]> {
  const held = await heldStandingsOf(db, user);
  if (held.length === 0) return [];
  const grouped = new Set((await facilitatingGroupsOf(db, user)).map((group) => group.courseId));
  const chosen = new Map<string, HeldStanding>();
  for (const each of held) {
    const { run } = each;
    if (!runCountsForMenu({ status: run.status, archived: run.archived, destroying: false, courseId: run.courseId })) continue;
    if (grouped.has(run.courseId) || chosen.has(run.courseId)) continue;
    chosen.set(run.courseId, each);
  }
  if (chosen.size === 0) return [];
  const week = await readAvailabilityOf(db, user.uid);
  const cards = await Promise.all(
    [...chosen.values()].map(async ({ standing, run }): Promise<NoGroupYetCard> => {
      const said = trainingWords(await readTraining(db, run.id));
      const lead = said ? await readRunLead(db, run.id) : null;
      const intake = isAddressableId(standing.termId) && isAddressableId(standing.intakeId);
      return {
        courseId: run.courseId,
        courseName: run.courseTitle.replace(/\s+/g, " ").trim(),
        needed: availabilityNeeded(standing, week),
        freeHref: intake ? freeConfirmPath(standing.termId, standing.intakeId) : null,
        guideHref: facilitatorGuidePath(run.courseId),
        training: said ? { line: trainingLine(said), text: trainingText(lead?.firstName ?? "") } : null,
      };
    }),
  );
  return cards.sort((a, b) => a.courseName.localeCompare(b.courseName, "en") || a.courseId.localeCompare(b.courseId));
}
