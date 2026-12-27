import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { defaultLength, lengthFromGroups, lengthOptions, pickLength, type TimesGroup } from "@/lib/applications/handover/times";
import type { ProgrammeKind } from "@/lib/applications/model";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { nextGroupName, sharedPlaces } from "./rules";

/** What "Add a group" starts on: the lengths a new group may last, the one it starts on, its name and its places. */
export type AddGroupOffer = { lengths: number[]; counted: number; nextName: string; places: number | null };

/**
 * WHAT "ADD A GROUP" OFFERS on a run, worked out from the run's own live
 * groups as the Times view works it out (`loadTimesPicture`, with no length
 * asked for): the lengths a new group may last (`lengthOptions`, which the
 * add route holds a new group to as well) and the one it starts on, the next
 * "Group" letter and the places every live group shares. Nobody's week and
 * nobody's application is read, and nothing is written.
 *
 * For All groups, which draws Times' own dialog in place for an intake of a
 * per-course term, whose Times view does not open.
 */
export async function addGroupOffer(db: Firestore, runId: string, kind: ProgrammeKind): Promise<AddGroupOffer> {
  // One equality on one field, as the Times view reads a run's groups: no declared index.
  const snap = await db.collection("courseGroups").where("runId", "==", runId).get();
  const live = snap.docs
    .map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {}))
    .filter((group) => group.runId === runId && !group.archived);
  const groups: TimesGroup[] = live.map((group) => ({
    id: group.id,
    name: group.name.trim() || "Untitled group",
    session: {
      weekday: group.session.weekday,
      startTimeLocal: group.session.startTimeLocal,
      durationMinutes: group.session.durationMinutes,
    },
  }));
  const lengths = lengthOptions(groups);
  return {
    lengths,
    counted: pickLength(null, lengths, defaultLength(lengthFromGroups(groups), kind)),
    nextName: nextGroupName(groups.map((group) => group.name)),
    places: sharedPlaces(live.map((group) => group.capacity)),
  };
}
