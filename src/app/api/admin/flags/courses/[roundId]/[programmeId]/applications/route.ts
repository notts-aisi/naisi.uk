import type { DocumentSnapshot } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { applicationsFlagList, notOfferedAmong } from "@/lib/applications/adminFlags/lists";
import { throttleStaffRead } from "@/lib/applications/intakes/review/routeKit";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { flagActorName, flagToday, normalizeMemberConductFlag, projectFlagMarksForAdmin } from "@/lib/firestore/memberConductFlags";
import { recordConductFlagsListOpened } from "@/lib/firestore/recordOpenings";

/**
 * THE FLAG COLUMN OF AN INTAKE'S ALL APPLICATIONS, FOR AN ADMIN: `POST
 * /api/admin/flags/courses/[roundId]/[programmeId]/applications`. For each
 * person on the admin's own list who holds at least one flag: the kinds they
 * hold (each once, Prioritise, then Deprioritise, then For the record) and what
 * the newest is about. And, when anybody prioritised has not been offered a
 * place, how many are to decide, on hold, invited to interview, past an
 * interview with nothing decided since, on the waiting list, or decided and
 * waiting to be sent, with the first of them by the oldest send. NEVER a reason, who set a flag, a day or how many flags anybody
 * holds.
 *
 * THE LIST IS THE ADMIN'S OWN, worked out here from their own reading of the
 * intake (`applicationsFlagList`, every row of All applications with no
 * filter), never from ids the browser sends. Nobody else's flags are read, and
 * the admin's own row is never on it.
 *
 * A list that shows a named person's flag, even only its kind, is an opening
 * of their record: the flags of the people listed are read, one opening is
 * recorded naming exactly those answered a kind (`recordConductFlagsListOpened`,
 * `where: "applications"`), and only then is anything answered. When it
 * cannot be recorded, nothing is. Nobody flagged: an empty answer, and nothing
 * recorded. A flag changes no row, average, count or order of the list: this
 * answers beside it and changes nothing in it.
 *
 * A POST and not a GET, because drawing it writes. In order: a view-as session
 * is refused; the session (401); an admin alone (403, before anything is
 * read); the ids, then the intake, each "Not found" when they name nothing;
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
    // The admin's own list, as their own page reads it.
    const list = await applicationsFlagList(db, actor, roundId, programmeId);
    if (!list.ok) return NextResponse.json({ error: list.error }, { status: list.status });

    // The flags of exactly the people on it, by id, in the list's order.
    const today = flagToday();
    const refs = list.rows.map((row) => db.collection(COLLECTION).doc(row.uid));
    const snaps: DocumentSnapshot[] = [];
    for (let at = 0; at < refs.length; at += AT_ONCE) snaps.push(...(await db.getAll(...refs.slice(at, at + AT_ONCE))));
    const people = snaps
      .filter((snap) => snap.exists)
      .map((snap) => normalizeMemberConductFlag(snap.id, snap.data() ?? {}, today));
    const marks = projectFlagMarksForAdmin(people, true);

    // Recorded before anything of the list is answered, naming exactly the people answered a kind.
    const recorded = await recordConductFlagsListOpened(db, {
      actorUid: actor.uid,
      actorName: flagActorName(actor.displayName),
      subjectUids: marks.map((mark) => mark.uid),
      where: "applications",
    });
    if (!recorded) return NextResponse.json({ error: NOT_RECORDED }, { status: 500 });

    const prioritised = new Set(marks.filter((mark) => mark.kinds.includes("prioritise")).map((mark) => mark.uid));
    return NextResponse.json(
      { marks, notOffered: notOfferedAmong(list.rows, prioritised) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[flags] an intake's applications column could not be drawn:", err);
    return NextResponse.json({ error: "Could not read the flags." }, { status: 500 });
  }
}
