import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser, type SessionUser } from "@/lib/firebase/session";
import {
  changeFlagEntry,
  flagActorName,
  flagToday,
  isFlagEntryId,
  normalizeMemberConductFlag,
  parseFlagChange,
  removeFlagEntry,
  storedFlagDoc,
  type FlagEntry,
  type FlagWrite,
} from "@/lib/firestore/memberConductFlags";

/**
 * ONE FLAG ON ONE PERSON'S RECORD: change it (`PATCH`) or remove it
 * (`DELETE`). With `../route.ts`, which adds one, the only writers of
 * `memberConductFlags/{uid}`.
 *
 * PATCH takes any of the flag's four parts (its kind, what it is about, its
 * reason, its day to look again), or "Keep it" at a second look with a new
 * day. New words are recorded as written by the admin who wrote them, beside
 * the admin who set the flag, so a reworded flag never shows one admin's
 * words under another's name. Who set it and when never moves.
 *
 * DELETE takes the flag and its words away. The openings of the record are
 * in another collection and stay. Removing the last flag deletes the
 * document, so an empty record and no record read the same.
 *
 * Both are an admin's, never in a view-as session, never on their own record,
 * only for a member who is there; each is one transaction on the one
 * document; each answers `{ ok, id }` and NOTHING of any flag. A record still
 * in the shape from before there were several flags moves into the list in
 * the same write.
 */

type Ctx = { params: Promise<{ uid: string; entryId: string }> };

const COLLECTION = "memberConductFlags";

const NO_MEMBER = "No member with that id.";
const NO_FLAG = "That flag is not on this record any more.";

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

type Target = { actor: SessionUser; uid: string; entryId: string; error: null } | { error: NextResponse };

/** The gate, then the address: a member's id, not the admin's own, and a flag's id. */
async function target(ctx: Ctx): Promise<Target> {
  const gate = await requireAdmin();
  if (gate.error) return { error: gate.error };
  const { uid, entryId } = await ctx.params;
  if (!uid || !isAddressableId(uid)) return { error: NextResponse.json({ error: NO_MEMBER }, { status: 404 }) };
  if (uid === gate.actor.uid) {
    return {
      error: NextResponse.json({ error: "You cannot change flags on your own account. Ask another admin." }, { status: 400 }),
    };
  }
  if (!isFlagEntryId(entryId)) return { error: NextResponse.json({ error: NO_FLAG }, { status: 404 }) };
  return { actor: gate.actor, uid, entryId, error: null };
}

type Refused = { status: 404 | 409 | 500; error: string };

/**
 * One transaction on the record: the member must be there, the flag must be
 * on it, and `write` decides the new list. An empty list deletes the
 * document. Null when it is written, else what to refuse with.
 */
async function writeRecord(uid: string, today: string, now: Date, write: (entries: FlagEntry[]) => FlagWrite): Promise<Refused | null> {
  const db = getAdminDb();
  if (!db) return { status: 500, error: "Server not configured" };
  const ref = db.collection(COLLECTION).doc(uid);
  return db.runTransaction<Refused | null>(async (tx) => {
    const [member, flags] = await tx.getAll(db.collection("users").doc(uid), ref);
    if (!member.exists) return { status: 404, error: NO_MEMBER };
    const current = normalizeMemberConductFlag(uid, flags.exists ? (flags.data() ?? {}) : {}, today);
    const next = write(current.entries);
    if (!next.ok) return { status: next.status, error: next.error };
    if (next.entries.length === 0) tx.delete(ref);
    else tx.set(ref, storedFlagDoc(uid, next.entries, now));
    return null;
  });
}

export async function PATCH(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const found = await target(ctx);
  if (found.error) return found.error;
  const { actor, uid, entryId } = found;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const now = new Date();
  const today = flagToday(now);
  const change = parseFlagChange(body, today);
  if (!change.ok) return NextResponse.json({ error: change.error }, { status: 400 });

  const by = { uid: actor.uid, name: flagActorName(actor.displayName) };
  try {
    const refused = await writeRecord(uid, today, now, (entries) => changeFlagEntry(entries, entryId, change.value, by, now));
    if (refused) return NextResponse.json({ error: refused.error }, { status: refused.status });
    return NextResponse.json({ ok: true, id: entryId });
  } catch (err) {
    console.error("[conduct-flag] change failed:", uid, err);
    return NextResponse.json({ error: "Could not save the change." }, { status: 500 });
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const found = await target(ctx);
  if (found.error) return found.error;
  const { uid, entryId } = found;

  const now = new Date();
  try {
    const refused = await writeRecord(uid, flagToday(now), now, (entries) => removeFlagEntry(entries, entryId));
    if (refused) return NextResponse.json({ error: refused.error }, { status: refused.status });
    return NextResponse.json({ ok: true, id: entryId });
  } catch (err) {
    console.error("[conduct-flag] remove failed:", uid, err);
    return NextResponse.json({ error: "Could not remove the flag." }, { status: 500 });
  }
}
