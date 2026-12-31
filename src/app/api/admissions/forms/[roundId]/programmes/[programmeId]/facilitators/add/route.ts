import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { readAddGate } from "@/lib/applications/intakes/byHand/add";
import { isIdPart } from "@/lib/applications/intakes/collections";
import { addFacilitatorByHand, emailTheAdded } from "@/lib/courses/facilitating/add";
import * as W from "@/lib/courses/facilitating/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { rateLimit } from "@/lib/rateLimit";

/**
 * ADD SOMEBODY AS A FACILITATOR OF AN INTAKE'S COURSE BY HAND: "Add {Name}"
 * and "Add and email {Name}" in the dialog "Add a facilitator".
 *
 *   POST - `{ uid, email: boolean }`
 *
 * In order: a view-as session is refused first; signed in (401); the term and
 * the intake from the address, and who may (an admin, or the intake's lead
 * with standing), read from the term before the body: everybody else, a
 * combined form's programme and an id that names nothing are told "Not found"
 * (404); the body (400); a limit on presses for the caller (429); then
 * `addFacilitatorByHand`, whose refusals each write nothing (an account not
 * there, 404; not approved, no run, already facilitating a group, the email's
 * test or the site's address missing for a ticked box, a term that takes no
 * writes, a standing that holds: 409). The standing is CREATED, so two presses
 * at once make one, and only the first emails. With the box ticked the email
 * goes after the commit, to that one person, by its claim on the standing.
 * Nothing else is written and nobody else is emailed.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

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
  const email = body?.email;
  if (typeof email !== "boolean") return NextResponse.json({ error: W.SAY_HOW }, { status: 400 });

  const hit = rateLimit(`intake-facilitator-add:${user.uid}`, PRESSES, WINDOW_MS);
  if (!hit.ok) return NextResponse.json({ error: W.TOO_MANY }, { status: 429 });

  const at = { termId: roundId, intakeId: programmeId };
  const now = new Date();
  let outcome: Awaited<ReturnType<typeof addFacilitatorByHand>>;
  try {
    outcome = await addFacilitatorByHand(db, user, at, gate, { uid, email }, now);
  } catch (err) {
    console.error("[add a facilitator] could not add", roundId, programmeId, err);
    return NextResponse.json({ error: W.COULD_NOT_ADD }, { status: 500 });
  }
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  if (!email) return NextResponse.json({ ok: true, emailed: false, said: W.added(outcome.first, false) });
  const fate = await emailTheAdded(db, user, at, outcome, now);
  const said =
    fate.kind === "went"
      ? W.added(outcome.first, true)
      : fate.kind === "may-have-gone"
        ? W.addedMayHaveGone(outcome.first)
        : fate.kind === "no-address"
          ? W.addedNoAddress(outcome.first)
          : W.addedNotEmailed(outcome.first);
  return NextResponse.json({ ok: true, emailed: fate.kind === "went", said });
}
