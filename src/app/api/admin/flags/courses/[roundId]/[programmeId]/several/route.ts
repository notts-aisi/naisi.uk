import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { peopleFlagList } from "@/lib/applications/adminFlags/lists";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import {
  addFlagEntry,
  flagActorName,
  flagToday,
  mintFlagEntryId,
  normalizeMemberConductFlag,
  parseFlagInput,
  storedFlagDoc,
} from "@/lib/firestore/memberConductFlags";
import { openConductFlagRecorded } from "@/lib/firestore/recordOpenings";
import { rateLimit } from "@/lib/rateLimit";

/**
 * FLAG SEVERAL PEOPLE OF A FINISHED COURSE AT ONCE: `POST
 * /api/admin/flags/courses/[roundId]/[programmeId]/several`, from "For next
 * time" on the People tab of a course that is over. One kind, one reason and
 * one day to look again for every person chosen, each flag about this course.
 * A writer of `memberConductFlags/{uid}`, beside the add, change and remove
 * routes under `/api/admin/members/[uid]/conduct-flag`.
 *
 * ## Who may, and about whom
 *
 * An admin, never in a view-as session, only for a course whose People tab
 * draws "For next time" for them (`peopleFlagList`: an intake or a programme
 * of a combined form, once its course is over by the run's own record), and
 * only for people that tab lists: the list is worked out here from the tab's
 * own loader, never from the ids sent. Somebody it does not list is not
 * flagged, and nothing of theirs is read or recorded. Never the admin's own
 * account, and only an account that is there. One to fifty people.
 *
 * ## What it answers: how many were flagged and how many not, and nothing else
 *
 * `{ ok, added, notAdded }`: never an entry, a name or an id. A write is not
 * an opening, so it says nothing a reader would learn from one; the screen
 * reads the column back through its own recorded opening. The one thing that
 * says something of a person's record, that it holds as many flags as it can,
 * is recorded as an opening of that record before it is counted, as the add
 * route does; when that cannot be recorded, nothing more is done and nothing
 * is counted.
 *
 * ## One transaction a person, on that person's own document
 *
 * The account and the record are read in each person's own transaction, so a
 * flag added beside another admin's change cannot drop theirs. Nobody is
 * emailed.
 *
 * In order: a view-as session is refused; the session (401); an admin alone
 * (403); the ids, then the course and its tab, each "Not found" when they
 * name nothing or the course is not over, before the body is read; a limit on
 * presses counted for the caller alone, whoever is chosen; then the body.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

const COLLECTION = "memberConductFlags";

/** The most people one press flags. */
const MOST = 50;

/** How many presses one admin makes in `WINDOW_MS`, counted before anybody chosen is read. */
const PRESSES = 30;
const WINDOW_MS = 10 * 60 * 1000;

const CHOOSE_PEOPLE = "Choose between 1 and 50 people.";
const OWN_ACCOUNT = "You cannot flag your own account. Ask another admin.";
const NOT_SAVED = "Could not save the flags.";
const TOO_MANY = "Too many attempts. Please wait a few minutes and try again.";

/** The people chosen: 1 to 50 account ids, each once, or null. */
function chosenOf(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MOST) return null;
  if (!value.every((uid) => typeof uid === "string" && isAddressableId(uid))) return null;
  const uids = value as string[];
  return new Set(uids).size === uids.length ? uids : null;
}

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (actor.role !== "admin") {
    return NextResponse.json({ error: "Only an admin can read or change flags." }, { status: 403 });
  }

  const { roundId, programmeId } = await ctx.params;
  if (!isAddressableId(roundId) || !isAddressableId(programmeId)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const now = new Date();
  const today = flagToday(now);
  try {
    // The course and its People tab, as the admin's own tab reads them: only a course that is over takes several.
    const list = await peopleFlagList(db, actor, roundId, programmeId, now);
    if (!list || !list.column.forNextTime) return NextResponse.json({ error: "Not found" }, { status: 404 });

    // Counted for the caller alone, before anybody chosen is read, so which limit answers says nothing of a person.
    const hit = rateLimit(`admin-flags-several:${actor.uid}`, PRESSES, WINDOW_MS);
    if (!hit.ok) return NextResponse.json({ error: TOO_MANY }, { status: 429 });

    let body: Record<string, unknown>;
    try {
      const parsed: unknown = await req.json();
      body = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    const uids = chosenOf(body.uids);
    if (!uids) return NextResponse.json({ error: CHOOSE_PEOPLE }, { status: 400 });
    if (uids.includes(actor.uid)) return NextResponse.json({ error: OWN_ACCOUNT }, { status: 400 });
    // One kind, one reason and one day, about this course, by the rules every new flag keeps.
    const input = parseFlagInput(
      { kind: body.kind, about: { kind: "course", ...list.course }, reason: body.reason, lookAgainOn: body.lookAgainOn },
      today,
    );
    if (!input.ok) return NextResponse.json({ error: input.error }, { status: 400 });

    const by = { uid: actor.uid, name: flagActorName(actor.displayName) };
    const listed = new Set(list.uids);
    let added = 0;
    let notAdded = 0;
    for (const uid of uids) {
      // Somebody the tab does not list is not flagged, and nothing of theirs is read or recorded.
      if (!listed.has(uid)) {
        notAdded += 1;
        continue;
      }
      const ref = db.collection(COLLECTION).doc(uid);
      const outcome = await db.runTransaction(async (tx) => {
        const [member, flags] = await tx.getAll(db.collection("users").doc(uid), ref);
        if (!member.exists) return "no-member" as const;
        const current = normalizeMemberConductFlag(uid, flags.exists ? (flags.data() ?? {}) : {}, today);
        const next = addFlagEntry(current.entries, input.value, by, now, mintFlagEntryId(current.entries.map((entry) => entry.id)));
        if (!next.ok) return "full" as const;
        tx.set(ref, storedFlagDoc(uid, next.entries, now));
        return "added" as const;
      });
      if (outcome === "added") {
        added += 1;
        continue;
      }
      // "This record is full" says how many flags a named person has: an opening of their record, recorded first.
      if (outcome === "full") {
        const opened = await openConductFlagRecorded(db, { actorUid: actor.uid, actorName: by.name, subjectUid: uid, where: "record" }, async () => true);
        if (!opened.ok) return NextResponse.json({ error: NOT_SAVED }, { status: 500 });
      }
      notAdded += 1;
    }
    return NextResponse.json({ ok: true, added, notAdded });
  } catch (err) {
    console.error("[flags] several people could not be flagged:", err);
    return NextResponse.json({ error: NOT_SAVED }, { status: 500 });
  }
}
