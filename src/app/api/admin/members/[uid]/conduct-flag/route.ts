import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser, type SessionUser } from "@/lib/firebase/session";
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

/**
 * ADD A FLAG TO ONE PERSON'S RECORD: `POST
 * /api/admin/members/[uid]/conduct-flag`. One of the three writers of
 * `memberConductFlags/{uid}`; changing and removing one are
 * `./[entryId]/route.ts`, and reading the record is `./open/route.ts`, which
 * records each opening first.
 *
 * ## Why a route at all
 *
 * The collection is `allow read, write: if false`, admins included, so there
 * is no client path to it. The record carries free text about a named person,
 * and the person it describes must never be able to read it from a browser.
 *
 * ## Who may add one
 *
 * An admin, never in a view-as session, never on their own record (a note one
 * admin keeps about another person, so a self-set one has nobody outside it
 * who agreed to it), and only for a member who is there: a flag on an id with
 * no account would be a document the account-deletion sweep can never reach.
 *
 * ## What it answers: `{ ok, id }` and NOTHING of any flag
 *
 * Not the flag it added, not who set the others or when, not how many there
 * are. A write is not an opening, so it may say nothing a reader would learn
 * from one; the screen reads the record back through the opening route. The
 * one refusal that says something of the record, that it holds as many flags
 * as it can, is recorded as an opening before it is given.
 *
 * ## One transaction on the one document
 *
 * The member and the record are read in the transaction, so a flag added
 * beside another admin's change cannot drop theirs. A record still in the
 * shape from before there were several flags moves into the list in this same
 * write, with its words, who set it and when.
 */

type Ctx = { params: Promise<{ uid: string }> };

const COLLECTION = "memberConductFlags";

const NO_MEMBER = "No member with that id.";

type Gate = { actor: SessionUser; error: null } | { actor: null; error: NextResponse };

/** Admins only, decided on the live session before anything is read. */
async function requireAdmin(): Promise<Gate> {
  const actor = await getCurrentUser();
  if (!actor) {
    return { actor: null, error: NextResponse.json({ error: "Not signed in" }, { status: 401 }) };
  }
  if (actor.role !== "admin") {
    return {
      actor: null,
      error: NextResponse.json({ error: "Only an admin can read or change flags." }, { status: 403 }),
    };
  }
  return { actor, error: null };
}

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const gate = await requireAdmin();
  if (gate.error) return gate.error;
  const actor = gate.actor;

  const { uid } = await ctx.params;
  if (!uid || !isAddressableId(uid)) return NextResponse.json({ error: NO_MEMBER }, { status: 404 });

  // Not on their own record. Another admin can still flag this one: the
  // refusal is about the actor being the subject, not about the subject's
  // role, and it says the same whether a flag exists or not.
  if (uid === actor.uid) {
    return NextResponse.json({ error: "You cannot flag your own account. Ask another admin." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const now = new Date();
  const today = flagToday(now);
  const input = parseFlagInput(body, today);
  if (!input.ok) return NextResponse.json({ error: input.error }, { status: 400 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const ref = db.collection(COLLECTION).doc(uid);
  const by = { uid: actor.uid, name: flagActorName(actor.displayName) };
  try {
    const outcome = await db.runTransaction(async (tx) => {
      const [member, flags] = await tx.getAll(db.collection("users").doc(uid), ref);
      if (!member.exists) return { status: 404 as const, error: NO_MEMBER };
      const current = normalizeMemberConductFlag(uid, flags.exists ? (flags.data() ?? {}) : {}, today);
      const id = mintFlagEntryId(current.entries.map((entry) => entry.id));
      const next = addFlagEntry(current.entries, input.value, by, now, id);
      if (!next.ok) return { status: next.status, error: next.error };
      tx.set(ref, storedFlagDoc(uid, next.entries, now));
      return { id };
    });
    if ("error" in outcome) {
      // "This record is full" says how many flags a named person has, which
      // is an opening of their record: recorded first, and when it cannot be
      // recorded the refusal says nothing of the record.
      if (outcome.status === 409) {
        const opened = await openConductFlagRecorded(db, { actorUid: actor.uid, actorName: by.name, subjectUid: uid, where: "record" }, async () => true);
        if (!opened.ok) return NextResponse.json({ error: "Could not save the flag." }, { status: 500 });
      }
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }
    return NextResponse.json({ ok: true, id: outcome.id });
  } catch (err) {
    console.error("[conduct-flag] add failed:", uid, err);
    return NextResponse.json({ error: "Could not save the flag." }, { status: 500 });
  }
}
