import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { firstName } from "@/app/(app)/dashboard/homeWords";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import { displayNameOf } from "@/lib/courses/registerAccess";
import type { RunAccess } from "../runAccess";

/** What `displayNameOf` answers for an account with no name of its own. */
const PLACEHOLDER_NAME = "NAISI member";

/**
 * WHO MAY OPEN A PROGRAMME'S START HERE AND GLOSSARY: exactly the people the
 * run's week 1 opens to. That is everybody who can open the run today (the
 * run gate's `canLearn`: somebody taking part, a facilitator of one of its
 * groups, an admin), and somebody holding a place before groups go out once
 * week 1 is Ready.
 *
 * THE SECOND HALF IS WEEK 1'S DOOR, AND THIS ASKS IT RATHER THAN REPEATING IT.
 * The door is `weekOneDoorFor` in `src/lib/courses/weekOne/door.ts`, which
 * `getRunAccess` asks for anybody with no other way in and carries as
 * `access.beforeGroups` (the place they hold, when week 1 is open to them).
 * Never a second copy of the door's rule here.
 *
 * On a course of a per-course term, somebody with a place and no group yet
 * opens them too, through their own door (`placeNoGroupDoorFor`, carried as
 * `access.placeNoGroup`): the course's home is theirs, so the way back is it.
 *
 * The course's lead on a per-course term (`access.intakeLead`) opens them
 * too: the participants' side of the pages they lead.
 *
 * "run" opens the page from the run (its way back is the programme page);
 * "week-one" opens it through week 1's door (the way back is week 1, the only
 * page of the run open to them); "lead" opens it to the course's lead, whose
 * way back is the intake's Weeks tab (the course's home is not theirs); null
 * sends them away.
 */
export type GuideDoor = "run" | "week-one" | "lead" | null;

export function guideDoor(access: RunAccess): GuideDoor {
  if (access.canLearn || access.placeNoGroup) return "run";
  if (access.beforeGroups) return "week-one";
  return access.intakeLead ? "lead" : null;
}

/**
 * WHETHER A READER WHO CAME IN BY `door` (`guideDoor`'s answer) OPENS THE
 * PAGE OF WEEK `weekNumber`: "run" and "lead" every week of the run,
 * "week-one" week 1 alone, null none. The one answer the member's week page
 * asks (`/learn/[runId]/weeks/[n]`), and "See it as" with it
 * (`src/lib/courses/seeItAs/reader.ts`), so what staff are shown a reader
 * opens is what that reader opens. What a week then shows them is the
 * overview's to say.
 */
export function opensWeekThrough(door: GuideDoor, weekNumber: number): boolean {
  return door === "run" || door === "lead" || (door === "week-one" && weekNumber === 1);
}

/**
 * Who reads this person's reflections, as Start here's box names them: a facilitator of one of the run's live groups takes part as
 * themselves, read by the programme's lead and admins only (Zach, Mon 26
 * Oct); somebody placed in a group and told it, by that group's
 * facilitators, first names from their accounts (never an address); anybody
 * else, the line's general form. Reads only the facilitators' own user
 * documents.
 */
export async function reflectionReadersFor(
  db: Firestore,
  access: RunAccess,
): Promise<{ facilitatorFirstNames: string[]; asFacilitator: boolean }> {
  const facilitates = access.groups.some((group) =>
    isNamedWithStanding(access.user, "courseGroups.facilitatorUids", group.facilitatorUids),
  );
  if (facilitates) return { facilitatorFirstNames: [], asFacilitator: true };
  const own = access.isEnrolled ? access.enrolment : null;
  const group = own?.groupId ? (access.groups.find((candidate) => candidate.id === own.groupId) ?? null) : null;
  return { facilitatorFirstNames: await facilitatorFirstNamesOf(db, group), asFacilitator: false };
}

/**
 * The first names of a group's facilitators, as Start here's box names them,
 * from their own accounts (never an address); none for no group. "See it as"
 * names a group's facilitators to a participant in it through this too.
 */
export async function facilitatorFirstNamesOf(db: Firestore, group: { facilitatorUids: readonly string[] } | null): Promise<string[]> {
  if (!group || group.facilitatorUids.length === 0) return [];
  const snaps = await Promise.all(group.facilitatorUids.map((uid) => db.collection("users").doc(uid).get()));
  return snaps
    .filter((snap) => snap.exists)
    .map((snap) => displayNameOf(snap.data() ?? {}))
    // An account with no name of its own reads as the placeholder: leave it out rather than call somebody "NAISI".
    .filter((name) => name !== PLACEHOLDER_NAME)
    .map((name) => firstName(name))
    .filter((name) => name !== "");
}
