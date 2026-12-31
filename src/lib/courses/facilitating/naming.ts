import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import type { SessionUser } from "@/lib/firebase/session";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";
import { availabilityNeeded, standingFor, standingHolds } from "./standing";
import { readAvailabilitiesOf, standingRef } from "./standingStore";
import { cantBeGivenAGroupYet } from "./words";

/**
 * "CANNOT BE GIVEN A GROUP UNTIL THEY GIVE IT": asked by every route that
 * names a facilitator on a group of a run an intake names
 * (`POST /api/courses/groups/[groupId]/facilitators` and the placing board's
 * "Start the group"), before anything is written. Somebody whose standing on
 * the run holds and reads Availability needed (added by hand, and no main
 * campus and confirmed week since) is refused, in one sentence naming them.
 * Restoring an archived group asks it too (`allNeedingAvailability`) and puts
 * nobody it answers back on the group. Somebody with NO standing is named
 * exactly as before, and a run no intake names is never asked (`tests/facilitator-standing.test.mjs` holds every
 * route that names a facilitator to this).
 */

/** The first of these people whose availability is needed before they can be given a group on this run, or null. */
export async function firstNeedingAvailability(db: Firestore, runId: string, uids: readonly string[]): Promise<string | null> {
  return (await allNeedingAvailability(db, runId, uids))[0] ?? null;
}

/**
 * Every one of these people whose availability is needed before they can be
 * given a group on this run, in the order asked: the same question, for a
 * restore that puts back a group's whole list at once. A uid that cannot name
 * a document is nobody's standing, so it is never read.
 */
export async function allNeedingAvailability(db: Firestore, runId: string, uids: readonly string[]): Promise<string[]> {
  const asked = [...new Set(uids)].filter((uid) => isAddressableId(uid));
  if (asked.length === 0 || !isAddressableId(runId)) return [];
  const snaps = await db.getAll(...asked.map((uid) => standingRef(db, runId, uid)));
  const byHand = asked.flatMap((uid, at) => {
    const snap = snaps[at];
    const standing = snap?.exists ? standingFor(snap.data(), runId, uid) : null;
    return standing && standingHolds(standing) && standing.how === "by-hand" ? [standing] : [];
  });
  if (byHand.length === 0) return [];
  const records = await readAvailabilitiesOf(db, byHand.map((each) => each.uid));
  return byHand.filter((standing) => availabilityNeeded(standing, records.get(standing.uid) ?? null)).map((each) => each.uid);
}

/** The refusal's sentence, naming them as the caller is shown them. */
export async function needsAvailabilityWords(db: Firestore, viewer: SessionUser, uid: string): Promise<string> {
  const account = await db.collection("users").doc(uid).get();
  const name = account.exists ? nameForViewer(viewer, accountNamesOf(account.data() ?? {}), "That person") : "That person";
  return cantBeGivenAGroupYet(name);
}
