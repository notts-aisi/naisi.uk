import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import {
  flagActorName,
  flagNamedUids,
  flagToday,
  normalizeMemberConductFlag,
  projectFlagRecordForAdmin,
} from "@/lib/firestore/memberConductFlags";
import { accountNamesOf, staffNameOf } from "@/lib/names/staffName";
import { conductFlagOpeningsOf, openConductFlagRecorded, type ConductFlagWhere } from "@/lib/firestore/recordOpenings";

/**
 * AN ADMIN OPENS ONE PERSON'S FLAGS: `POST
 * /api/admin/members/[uid]/conduct-flag/open`, from the Flags card on that
 * person's record in the admin area, when the admin presses Open. The only
 * way anybody reads a flag's reason.
 *
 * A POST and not a GET, because opening it writes: EVERY OPENING IS RECORDED
 * FIRST (`openConductFlagRecorded`, `src/lib/firestore/recordOpenings.ts`),
 * with who opened it, whose it was by account id, where it was opened from
 * and when, never what it says. Nothing of the record is read until that row
 * is stored, and when it cannot be stored the record stays closed. The
 * privacy policy says it from version 17: "we record each time one is
 * opened". An opening of somebody with no flag is recorded too, as an
 * opening.
 *
 * ADMINS ONLY, decided before anything is read. NOT THEIR OWN: a reason is
 * free text that may name whoever reported them, so the person a flag
 * describes never reads it, an admin included, refused before anything is
 * read or recorded with the same answer whether a flag exists or not. Refused
 * in a view-as session like every other write. An opening is recorded only
 * against a member that is there, so a made-up id records nothing.
 *
 * WHERE IT IS OPENED FROM is the body: none is the record itself, and
 * `{ "where": "application" }` is the strip beside an application's decision,
 * recorded so. Anything else is refused before anything is read or recorded.
 *
 * The answer is `projectFlagRecordForAdmin` and nothing beside it: every flag
 * with its reason, who set it and who wrote its words, the openings of the
 * record by admin and day, this one included, and who was shown "Talk to an
 * admin first" about the person, by day.
 */

type Ctx = { params: Promise<{ uid: string }> };

/** What an admin is told when they ask about their own account. */
const OWN_ACCOUNT = "The flags on your own account are not shown to you. Ask another admin.";

/** What an admin is told when the opening could not be recorded. */
const NOT_RECORDED = "We couldn’t record that you opened it, so it stays closed. Try again.";

/** What an admin is told when the body names anywhere else. */
const BODY_NOT_READ = "That could not be read. Reload the page and try again.";

/**
 * Where the record is opened from, as the body says it: no body is the record
 * itself ("record"), exactly `{ "where": "application" }` is the strip beside
 * an application's decision, and anything else is null, refused.
 */
function whereOpened(body: string | null): ConductFlagWhere | null {
  if (body === null || body.length > 200) return null;
  if (body.trim() === "") return "record";
  try {
    const parsed: unknown = JSON.parse(body);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const keys = Object.keys(parsed);
    return keys.length === 1 && keys[0] === "where" && (parsed as { where: unknown }).where === "application" ? "application" : null;
  } catch {
    return null;
  }
}

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (actor.role !== "admin") {
    return NextResponse.json({ error: "Only an admin can read or change flags." }, { status: 403 });
  }

  const { uid } = await ctx.params;
  if (!isAddressableId(uid)) return NextResponse.json({ error: "No member with that id." }, { status: 404 });
  // The person a flag describes never reads it, an admin included: refused
  // before anything is read or recorded, the same answer whether a flag
  // exists or not.
  if (uid === actor.uid) return NextResponse.json({ error: OWN_ACCOUNT }, { status: 400 });

  const said = await req.text().catch(() => null);

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  try {
    // The member, so an opening is recorded only against somebody who is there: asked before the body is read
    // for where, so a made-up id is "no member" whatever is sent with it.
    const member = await db.collection("users").doc(uid).get();
    if (!member.exists) return NextResponse.json({ error: "No member with that id." }, { status: 404 });

    // Where it is opened from: no body is the record itself; `{ where: "application" }` is the strip beside an application.
    const where = whereOpened(said);
    if (!where) return NextResponse.json({ error: BODY_NOT_READ }, { status: 400 });

    // Recorded first; read only once the record is stored.
    const opened = await openConductFlagRecorded(
      db,
      { actorUid: actor.uid, actorName: flagActorName(actor.displayName), subjectUid: uid, where },
      () => Promise.all([db.collection("memberConductFlags").doc(uid).get(), conductFlagOpeningsOf(db, uid)]),
    );
    if (!opened.ok) return NextResponse.json({ error: NOT_RECORDED }, { status: 500 });
    const [snap, openings] = opened.value;
    const today = flagToday();
    const flags = normalizeMemberConductFlag(uid, snap.exists ? (snap.data() ?? {}) : {}, today);
    // The admins it names (who set, wrote, changed and opened), by their whole names as their accounts hold
    // them now; an admin whose account is gone keeps the name kept beside the flag.
    const named = flagNamedUids(flags.entries, openings);
    const accounts = named.length > 0 ? await db.getAll(...named.map((each) => db.collection("users").doc(each))) : [];
    const names = new Map<string, string>();
    for (const account of accounts) {
      if (account.exists) names.set(account.id, staffNameOf(accountNamesOf(account.data()), "").name);
    }
    return NextResponse.json(projectFlagRecordForAdmin(flags.entries, openings, today, names), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[conduct-flag] open failed:", uid, err);
    return NextResponse.json({ error: "Could not read the flags." }, { status: 500 });
  }
}
