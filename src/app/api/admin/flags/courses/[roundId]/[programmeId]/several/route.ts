import { NextResponse } from "next/server";
import { CHOOSE_PEOPLE, SEVERAL_MOST } from "@/features/admin/flags/courseFlagWords";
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
 * of a combined form, once its run has finished by its own record), and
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
 * route does; when that cannot be recorded, nothing more is done.
 *
 * ## One transaction a person, on that person's own document, in the order sent
 *
 * The account and the record are read in each person's own transaction, so a
 * flag added beside another admin's change cannot drop theirs. Nobody is
 * emailed. The people are dealt with in the order sent, so a press that stops
 * part way (a write that fails, or a full record whose opening cannot be
 * recorded) has dealt with the first of them and nobody after: its answer is
 * the failure and how many, counted from the front of the list as sent, were
 * dealt with first (`done`), and nothing else about anybody. The screen unticks
 * exactly those, so a second press of the same bar after a stop flags nobody
 * twice. A write that landed but whose answer was lost, and two presses at the
 * same moment from two places, can still give somebody the flag twice, as
 * every door that sets a flag can. When none were dealt with, the answer is the
 * failure alone.
 *
 * In order: a view-as session is refused; the session (401); an admin alone
 * (403); the ids in the address ("Not found" when they cannot name a
 * document); a limit on presses counted for the caller alone, before anything
 * is read, whatever is named or chosen; the course and its tab ("Not found"
 * when they name nothing or the course is not over), before the body is read;
 * then the body.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

const COLLECTION = "memberConductFlags";

/** How many presses one admin makes in `WINDOW_MS`, counted before the course or anybody chosen is read. */
const PRESSES = 30;
const WINDOW_MS = 10 * 60 * 1000;

const OWN_ACCOUNT = "You cannot flag your own account. Ask another admin.";
const NOT_SAVED = "Could not save the flags.";
const STOPPED = "This stopped part way.";
const TOO_MANY = "Too many attempts. Please wait a few minutes and try again.";

/** The people chosen: 1 to 50 account ids, each once, or null. */
function chosenOf(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > SEVERAL_MOST) return null;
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

  // Counted for the caller alone, before the course or anybody chosen is read, so which limit answers says nothing of either.
  const hit = rateLimit(`admin-flags-several:${actor.uid}`, PRESSES, WINDOW_MS);
  if (!hit.ok) return NextResponse.json({ error: TOO_MANY }, { status: 429 });

  const now = new Date();
  const today = flagToday(now);
  // How many people, from the front of the list as sent, this press has dealt with: what it says when it stops part way.
  let done = 0;
  try {
    // The course and its People tab, as the admin's own tab reads them: only a course that is over takes several.
    const list = await peopleFlagList(db, actor, roundId, programmeId, now);
    if (!list || !list.column.forNextTime) return NextResponse.json({ error: "Not found" }, { status: 404 });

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
    // In the order sent, so that a press that stops part way has dealt with exactly the first `done` of them.
    for (const uid of uids) {
      // Somebody the tab does not list is not flagged, and nothing of theirs is read or recorded.
      if (!listed.has(uid)) {
        notAdded += 1;
        done += 1;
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
      // "This record is full" says how many flags a named person has: an opening of their record, recorded first.
      if (outcome === "full") {
        const opened = await openConductFlagRecorded(db, { actorUid: actor.uid, actorName: by.name, subjectUid: uid, where: "record" }, async () => true);
        // Unrecorded, it is not said, and the press stops here: those before it are dealt with, and nobody after.
        if (!opened.ok) {
          if (done === 0) return NextResponse.json({ error: NOT_SAVED }, { status: 500 });
          return NextResponse.json({ error: STOPPED, done }, { status: 500 });
        }
      }
      if (outcome === "added") added += 1;
      else notAdded += 1;
      done += 1;
    }
    return NextResponse.json({ ok: true, added, notAdded });
  } catch (err) {
    console.error("[flags] several people could not be flagged:", err);
    // A write that failed part way: those before it are dealt with, and nobody after.
    if (done === 0) return NextResponse.json({ error: NOT_SAVED }, { status: 500 });
    return NextResponse.json({ error: STOPPED, done }, { status: 500 });
  }
}
