import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { freeConfirmPath } from "@/lib/applications/intakes/apply/placing";
import { readTraining } from "@/lib/courses/facilitatorAsks/read";
import { trainingLine, trainingText, trainingWords } from "@/lib/courses/facilitatorAsks/words";
import { facilitatorGuidePath } from "@/lib/courses/facilitatorGuide/model";
import { facilitatingGroupsOf } from "@/lib/courses/facilitatingMenuRead";
import { leadFirstNamesOf, readRunLeads } from "@/lib/courses/programmeLead";
import { siteDayKey } from "@/lib/datetime/siteTime";
import type { SessionUser } from "@/lib/firebase/session";
import { heldStandingsOf, type HeldStanding } from "./noGroup";
import type { NoGroupYetCard } from "./noGroupCard";
import { availabilityNeeded } from "./standing";
import { readAvailabilityOf } from "./standingStore";

/**
 * THE CARDS ON A FACILITATOR'S HOME FOR EACH RUN THEY FACILITATE WITH NO
 * GROUP YET (`./noGroupCard.ts` is the shape): one a run, for a standing as
 * `heldStandingsOf` counts one (its run counting for the menu by the groups'
 * own rule, asked there for every door alike), on a run none of their live
 * groups is on (the menu's own read of their groups). Keyed by run, not by
 * course: what the card asks of them (their week, for this run's groups) is
 * the run's, so somebody whose group on an earlier run of the same course
 * still counts is drawn the card for the new run beside the Home that group
 * gives. A facilitator of a group on the run itself is drawn that Home, and
 * no card.
 *
 * Each card: the course's name; Availability needed, worked out as the
 * staff's list works it out (`availabilityNeeded`, from their own saved week);
 * the way to their own page for when they are free; the course's guide; and
 * the run's training while it is set and its day has not passed (London's
 * day, `siteDayKey`: the training stays on the card through its own day),
 * said as the page that asks somebody to facilitate says it, naming EVERY
 * lead of the programme who stands, the lead first, through the one reader of
 * who leads a run (`readRunLeads`) and the one helper that joins their names
 * (`trainingText`, `leadNames.ts`). Nothing about any participant, and
 * nothing of any group.
 *
 * Reads, only for somebody holding such a standing: their own groups and
 * those runs (the menu's read), their saved week by id, and per card the
 * run's training by id and, while it is to come, each named lead's account.
 * Nothing is written.
 */
export async function noGroupYetCardsFor(db: Firestore, user: SessionUser, now: Date = new Date()): Promise<NoGroupYetCard[]> {
  const held = await heldStandingsOf(db, user);
  if (held.length === 0) return [];
  const grouped = new Set((await facilitatingGroupsOf(db, user)).map((group) => group.runId));
  const chosen = new Map<string, HeldStanding>();
  for (const each of held) {
    const { run } = each;
    if (grouped.has(run.id) || chosen.has(run.id)) continue;
    chosen.set(run.id, each);
  }
  if (chosen.size === 0) return [];
  const week = await readAvailabilityOf(db, user.uid);
  const today = siteDayKey(now);
  const cards = await Promise.all(
    [...chosen.values()].map(async ({ standing, run }): Promise<NoGroupYetCard> => {
      const training = await readTraining(db, run.id);
      const said = training && training.dateKey >= today ? trainingWords(training) : null;
      const leads = said ? leadFirstNamesOf(await readRunLeads(db, run.id)) : [];
      const intake = isAddressableId(standing.termId) && isAddressableId(standing.intakeId);
      return {
        runId: run.id,
        courseId: run.courseId,
        courseName: run.courseTitle.replace(/\s+/g, " ").trim(),
        needed: availabilityNeeded(standing, week),
        freeHref: intake ? freeConfirmPath(standing.termId, standing.intakeId) : null,
        guideHref: facilitatorGuidePath(run.courseId),
        training: said ? { line: trainingLine(said), text: trainingText(leads) } : null,
      };
    }),
  );
  return cards.sort(
    (a, b) => a.courseName.localeCompare(b.courseName, "en") || a.courseId.localeCompare(b.courseId) || a.runId.localeCompare(b.runId),
  );
}
