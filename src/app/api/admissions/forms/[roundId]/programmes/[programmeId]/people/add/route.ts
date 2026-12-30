import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { ADD_WARNING_KINDS, addByHand, readAddGate, type AddWarningKind } from "@/lib/applications/intakes/byHand/add";
import { sendAddedEmail } from "@/lib/applications/intakes/byHand/email";
import * as W from "@/lib/applications/intakes/byHand/words";
import { isIdPart } from "@/lib/applications/intakes/collections";
import { isId } from "@/lib/applications/keys";
import { releasePressLock, takePressLock } from "@/lib/courses/publishLock";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { rateLimit } from "@/lib/rateLimit";

/**
 * GIVE SOMEBODY A PLACE ON AN INTAKE BY HAND: "Add without emailing" and "Add
 * and email {first name}" in the dialog "Add somebody" on the intake's People
 * tab.
 *
 *   POST - `{ uid, groupId: string | null, email: boolean, warningsSeen?: ("places" | "size" | "two-groups")[] }`
 *
 * In order: a view-as session is refused first; signed in (401); the term and
 * the intake from the address, and who may (an admin, or the intake's lead
 * with standing), read from the term before the body: everybody else, a
 * combined form's programme and an id that names nothing are told "Not found"
 * (404); the person (400 for none), whose account must exist ("Not found",
 * before anything else of the body is read); the rest of the body (400); a
 * limit on presses for the caller, counted for every press alike (429); then
 * one transaction (`addByHand`), which asks who may again and every rule, and
 * answers a warning as a question (409 with `warnings`), never a refusal. The
 * email goes after the commit, once, to the person alone, and a seat it names
 * the group of is stamped told once it went, or once its mail call threw in a
 * way that may have handed it over (it may have gone, and is never sent
 * again); a refusal, or a throw known to hand nothing over, leaves it untold.
 * The group's facilitators are not emailed. An add with a group and its
 * email holds the run's press lock throughout (`takePressLock`), so a press
 * of Send groups or Publish cannot tell the same person in between; while a
 * press or another such add holds it, the add is refused (409) with nothing
 * written. The hold is the press's own document (`courseNudges/publishing__`
 * the run), created here and deleted once the email is done; one left by a
 * crash counts for five minutes (`PRESS_STALE_MS`), then the next press or
 * add takes it over.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

/** Presses a caller may make in a window, whatever they are about. */
const PRESSES = 30;
const WINDOW_MS = 10 * 60 * 1000;

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { roundId, programmeId } = await ctx.params;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const gate = await readAddGate(db, user, roundId, programmeId);
  if (!gate) return NextResponse.json({ error: W.NOT_FOUND }, { status: 404 });

  const body = await readJsonBody(req);
  const uid = body?.uid;
  if (!isIdPart(uid)) return NextResponse.json({ error: W.SAY_WHO }, { status: 400 });
  // A person that does not exist is not found, before anything else of the body is read.
  if (!(await db.collection("users").doc(uid).get()).exists) return NextResponse.json({ error: W.NOT_FOUND }, { status: 404 });
  const groupId = body?.groupId;
  const email = body?.email;
  const seenRaw = body?.warningsSeen ?? [];
  if (!(groupId === null || isId(groupId)) || typeof email !== "boolean" || !Array.isArray(seenRaw) || seenRaw.length > ADD_WARNING_KINDS.length) {
    return NextResponse.json({ error: W.SAY_HOW }, { status: 400 });
  }
  const warningsSeen: AddWarningKind[] = [];
  for (const kind of seenRaw) {
    const known = ADD_WARNING_KINDS.find((each) => each === kind);
    if (!known) return NextResponse.json({ error: W.SAY_HOW }, { status: 400 });
    if (!warningsSeen.includes(known)) warningsSeen.push(known);
  }

  const hit = rateLimit(`intake-add-by-hand:${user.uid}`, PRESSES, WINDOW_MS);
  if (!hit.ok) return NextResponse.json({ error: W.TOO_MANY }, { status: 429 });

  // A PLACE GIVEN WITH ITS GROUP AND ITS EMAIL holds the run's press lock (`takePressLock`, the one Send groups and
  // Publish take) from before its seat is written until its email has gone and the seat is stamped told: so a press
  // never reads that seat between the two, untold, and tells them a second time. Only such an add can name a group in
  // its email; while a press or another such add holds the run, it is refused with nothing written, and a hold that
  // cannot be taken at all is refused as an add that could not be made.
  const lockRun = email && groupId !== null && isId(gate.entry.runId) ? gate.entry.runId : null;
  let lock: Awaited<ReturnType<typeof takePressLock>> | null = null;
  try {
    lock = lockRun ? await takePressLock(db, lockRun, user.uid) : null;
  } catch (err) {
    console.error("[add by hand] could not hold the run", lockRun, err);
    return NextResponse.json({ error: W.COULD_NOT_ADD }, { status: 500 });
  }
  if (lock && !lock.ok) return NextResponse.json({ error: W.RUN_HELD }, { status: 409 });
  try {
    let outcome: Awaited<ReturnType<typeof addByHand>>;
    try {
      outcome = await addByHand(db, user, roundId, programmeId, { uid, groupId, email, warningsSeen });
    } catch (err) {
      console.error("[add by hand] could not add", roundId, programmeId, err);
      return NextResponse.json({ error: W.COULD_NOT_ADD }, { status: 500 });
    }
    if (!outcome.ok) {
      return NextResponse.json(
        { error: outcome.error, ...(outcome.question ? { warnings: outcome.question.warnings } : {}), ...(outcome.marker ? { marker: outcome.marker } : {}) },
        { status: outcome.status },
      );
    }
    const added = outcome.value;
    const first = added.firstName || "them";
    if (!added.emailing) return NextResponse.json({ ok: true, emailed: false, said: W.added(first, false) });
    const fate = await sendAddedEmail(db, added, user, { termId: roundId, intakeId: programmeId });
    // An email that named their group and did not go (a refusal included) leaves the seat untold: publishing the groups
    // tells them, which only an admin does. One whose mail call threw in a way that may have handed it over: nobody can
    // say, and it is not sent again.
    const said =
      fate === "went"
        ? W.added(first, true)
        : fate === "may-have-gone"
          ? W.addedMayHaveGone(first)
          : added.tells
            ? W.addedNotEmailedUntold(first, gate.role === "admin")
            : W.addedNotEmailed(first);
    return NextResponse.json({ ok: true, emailed: fate === "went", said });
  } finally {
    if (lockRun && lock?.ok) {
      await releasePressLock(db, lockRun, lock.token).catch((err) => console.error("[add by hand] could not give the run back", lockRun, err));
    }
  }
}
