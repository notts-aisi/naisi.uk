import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { firstNameOfUser, fullNameOfUser, standingUserOf } from "@/lib/courses/programmeLead";
import { dayWords } from "@/lib/courses/sessionChange/words";
import { joiningOnlineGroupUrl } from "@/lib/email/joiningOnlineEmail";
import { sendMissedWeekEmail } from "@/lib/email/missedWeekEmail";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { missedWeekEmailWords } from "./words";

/**
 * THE GROUP'S FACILITATORS ARE TOLD THAT SOMEBODY WILL MISS THEIR SESSION, on
 * an intake's course, where saying so needs nobody's approval.
 *
 * WHO: each of the group's facilitators named on the group who still stands
 * behind the role and has an address (the bar `facilitatorsToTell` in
 * `../excused/decide.ts` holds them to, asked here without importing it,
 * which reads the register module this is called from), never the person
 * who said it: a facilitator holding a place in the group they run tells only
 * their co-facilitators. Only somebody NAMED to the group's facilitators
 * (`placementIsNamedTo`, asked by the press before it hands this on), so
 * somebody asked to accept their group and not yet accepted is never named
 * here; they cannot say it anyway.
 *
 * WHEN: the press of Can't make it that writes their line (`recordCantMakeIt`
 * in `src/lib/courses/cantMakeIt/seat.ts`), after its transaction, ONCE for
 * a person and a session: that press stamps the register (`missedEmailed`),
 * which taking it back leaves, so saying it again, taking it back, and
 * saying it once more send nothing. A course a combined form names sends
 * nothing, as before.
 *
 * TRANSACTIONAL in the notification classification: about a session its
 * reader runs, owed by the press. It never throws and returns counts.
 */

/** What the press hands on once it has written the line. Never sent to a browser. */
export type MissedWeekTell = {
  runId: string;
  group: Pick<CourseGroupDoc, "id" | "name" | "facilitatorUids">;
  /** The person who said it. */
  uid: string;
  weekNumber: number;
  /** The session's day, "2027-02-23". */
  dateKey: string;
};

export type MissedWeekTellOutcome = { sent: number; suppressed: number; failed: number };

export async function tellFacilitatorsMissedWeek(db: Firestore, said: MissedWeekTell): Promise<MissedWeekTellOutcome> {
  const done: MissedWeekTellOutcome = { sent: 0, suppressed: 0, failed: 0 };
  // The group's own document, read in the press's transaction: who it names as its facilitators is who may be told.
  const { group } = said;
  try {
    const uids = [...new Set([said.uid, ...group.facilitatorUids])].filter((uid) => uid && !uid.includes("/"));
    const snaps = await db.getAll(...uids.map((uid) => db.collection("users").doc(uid)));
    const accounts = new Map(snaps.filter((snap) => snap.exists).map((snap) => [snap.id, (snap.data() ?? {}) as Record<string, unknown>]));
    const facilitators = group.facilitatorUids.flatMap((uid) => {
      const data = accounts.get(uid);
      const email = typeof data?.email === "string" ? data.email.trim() : "";
      if (uid === said.uid || !data || !email) return [];
      if (!isNamedWithStanding(standingUserOf(uid, data), "courseGroups.facilitatorUids", group.facilitatorUids)) return [];
      return [{ email, firstName: firstNameOfUser(data) }];
    });
    if (facilitators.length === 0) return done;
    const words = missedWeekEmailWords({
      // The name they go by, as the register names its rows to its readers.
      personName: fullNameOfUser(accounts.get(said.uid) ?? {}),
      weekNumber: said.weekNumber,
      day: dayWords(said.dateKey),
    });
    const link = joiningOnlineGroupUrl(process.env.NEXT_PUBLIC_APP_URL ?? "", said.runId, group.id);
    for (const facilitator of facilitators) {
      const outcome = await sendMissedWeekEmail({ to: facilitator.email, name: facilitator.firstName, actorUid: said.uid, runId: said.runId, link, words });
      done[outcome] += 1;
    }
  } catch (err) {
    console.error("[missed week email] could not tell the facilitators", said.runId, err instanceof Error ? err.message : "unknown");
    done.failed += 1;
  }
  return done;
}
