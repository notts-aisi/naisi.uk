import type { DocumentSnapshot } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { peopleFlagList } from "@/lib/applications/adminFlags/lists";
import { throttleStaffRead } from "@/lib/applications/intakes/review/routeKit";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { flagActorName, flagToday, normalizeMemberConductFlag, projectFlagMarksForAdmin } from "@/lib/firestore/memberConductFlags";
import { recordConductFlagsListOpened } from "@/lib/firestore/recordOpenings";

/**
 * THE FLAG COLUMN OF A COURSE'S PEOPLE TAB, FOR AN ADMIN: `POST
 * /api/admin/flags/courses/[roundId]/[programmeId]/people`. For each person
 * on the admin's own tab who holds at least one flag, the kinds they hold
 * (each once, Prioritise, then Deprioritise, then For the record), and
 * nothing else: never what one is about, a reason, who set it, a day or how
 * many. Once the course is over the column is "For next time", and read
 * again after several people are flagged at once.
 *
 * WHERE THERE IS ONE: an intake's People tab, whatever its stage, and a
 * combined form's only once its course is over (`peopleFlagList`, which asks
 * the run's own record, never a date in code). A combined form's course still
 * running is "Not found" here, as its tab draws no column.
 *
 * THE LIST IS THE ADMIN'S OWN, worked out here from the tab's own loader,
 * never from ids the browser sends; the admin's own row is never on it. The
 * flags of the people listed are read, one opening is recorded naming exactly
 * those answered a kind (`recordConductFlagsListOpened`, `where: "people"`),
 * and only then is anything answered; when it cannot be recorded, nothing is.
 * Nobody flagged: an empty answer, and nothing recorded.
 *
 * A POST and not a GET, because drawing it writes. In order: a view-as session
 * is refused; the session (401); an admin alone (403, before anything is
 * read); the ids, then the course, each "Not found" when they name nothing;
 * the shared limit on staff reads, counted for the caller whoever is listed.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

const COLLECTION = "memberConductFlags";

const NOT_RECORDED = "We couldn’t record that you opened the list, so it stays closed. Try again.";

/** The most flag records asked of the database in one read. */
const AT_ONCE = 100;

export async function POST(_req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (actor.role !== "admin") {
    return NextResponse.json({ error: "Only an admin can read or change flags." }, { status: 403 });
  }

  const { roundId, programmeId } = await ctx.params;
  if (!isAddressableId(roundId) || !isAddressableId(programmeId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const slow = throttleStaffRead(actor.uid);
  if (slow) return slow;

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  try {
    // The admin's own tab, as their own page reads it.
    const list = await peopleFlagList(db, actor, roundId, programmeId);
    if (!list) return NextResponse.json({ error: "Not found" }, { status: 404 });

    // The flags of exactly the people on it, by id, in the tab's order.
    const today = flagToday();
    const refs = list.uids.map((uid) => db.collection(COLLECTION).doc(uid));
    const snaps: DocumentSnapshot[] = [];
    for (let at = 0; at < refs.length; at += AT_ONCE) snaps.push(...(await db.getAll(...refs.slice(at, at + AT_ONCE))));
    const people = snaps
      .filter((snap) => snap.exists)
      .map((snap) => normalizeMemberConductFlag(snap.id, snap.data() ?? {}, today));
    const marks = projectFlagMarksForAdmin(people, false);

    // Recorded before anything of the list is answered, naming exactly the people answered a kind.
    const recorded = await recordConductFlagsListOpened(db, {
      actorUid: actor.uid,
      actorName: flagActorName(actor.displayName),
      subjectUids: marks.map((mark) => mark.uid),
      where: "people",
    });
    if (!recorded) return NextResponse.json({ error: NOT_RECORDED }, { status: 500 });

    return NextResponse.json({ marks }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[flags] a course's People column could not be drawn:", err);
    return NextResponse.json({ error: "Could not read the flags." }, { status: 500 });
  }
}
