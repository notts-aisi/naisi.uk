import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import {
  flagActorName,
  flagToday,
  normalizeMemberConductFlag,
  projectFlagListForAdmin,
  type FlagListSource,
} from "@/lib/firestore/memberConductFlags";
import { recordConductFlagsListOpened } from "@/lib/firestore/recordOpenings";
import { accountNamesOf, staffNameOf } from "@/lib/names/staffName";

/**
 * THE FLAGS PAGE, DRAWN FOR AN ADMIN: `POST /api/admin/flags/open`. Every
 * flag on every record, one row a flag: whose it is, its kind, what it is
 * about, who set it and when, its day to look again and whether it is due.
 * NEVER A REASON: reading one means opening the person's record.
 *
 * A list that shows a named person's flag, even only its kind, is an opening
 * of their record. So the flags are read, the list's opening is recorded
 * naming everybody on it (`recordConductFlagsListOpened`, kind
 * `conduct-flags-list`, `where: "flags-page"`), and only then answered; when
 * the opening cannot be recorded the list stays shut and the answer says
 * nothing of it. Each drawing is another opening. A list with nobody on it
 * records nothing.
 *
 * A POST and not a GET, because drawing it writes. Admins only, decided on
 * the session before anything is read, and never in a view-as session. The
 * admin's own flags are left out of their list, as their own record is shut
 * to them.
 *
 * Reads: the whole collection, one read (a few hundred documents at most,
 * one a person), each flagged person's account by id for their name, and the
 * account of each admin who set a flag, for "Set by" in their whole name (a
 * handful). No query needs an index; "due a second look" is worked out in
 * memory.
 */

const NOT_RECORDED = "We couldn’t record that you opened the list, so it stays closed. Try again.";

export async function POST() {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (actor.role !== "admin") {
    return NextResponse.json({ error: "Only an admin can read or change flags." }, { status: 403 });
  }

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  try {
    const today = flagToday();
    const snap = await db.collection("memberConductFlags").get();
    // Never the admin's own: the person a flag describes never reads it, an
    // admin included, and a list that showed their row would show its kind.
    const flagged = snap.docs
      .filter((doc) => doc.id !== actor.uid)
      .map((doc) => normalizeMemberConductFlag(doc.id, doc.data() ?? {}, today))
      .filter((record) => record.entries.length > 0);
    const accounts = flagged.length > 0 ? await db.getAll(...flagged.map((record) => db.collection("users").doc(record.uid))) : [];
    // An account that has been deleted, with its flags left behind by a
    // deletion that failed part way, has no name to show: its row says so,
    // and the only thing an admin can do with it is remove its flags.
    const people: FlagListSource[] = flagged.map((record, at) => {
      const account = accounts[at];
      if (!account?.exists) return { uid: record.uid, name: "", goBy: null, accountGone: true, entries: record.entries };
      const name = staffNameOf(accountNamesOf(account.data()), "An account with no name");
      return { uid: record.uid, name: name.name, goBy: name.goBy, accountGone: false, entries: record.entries };
    });

    // Who set each flag, by their whole name as their account holds it now; a deleted admin keeps the name kept.
    const setters = [...new Set(flagged.flatMap((record) => record.entries.map((entry) => entry.setByUid)).filter((uid) => uid !== ""))];
    const setterAccounts = setters.length > 0 ? await db.getAll(...setters.map((uid) => db.collection("users").doc(uid))) : [];
    const names = new Map<string, string>();
    for (const account of setterAccounts) {
      if (account.exists) names.set(account.id, staffNameOf(accountNamesOf(account.data()), "").name);
    }

    // Recorded before anything of the list is answered.
    const recorded = await recordConductFlagsListOpened(db, {
      actorUid: actor.uid,
      actorName: flagActorName(actor.displayName),
      subjectUids: people.map((person) => person.uid),
      where: "flags-page",
    });
    if (!recorded) return NextResponse.json({ error: NOT_RECORDED }, { status: 500 });

    return NextResponse.json(projectFlagListForAdmin(people, today, names), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[flags] the list could not be drawn:", err);
    return NextResponse.json({ error: "Could not read the flags." }, { status: 500 });
  }
}
