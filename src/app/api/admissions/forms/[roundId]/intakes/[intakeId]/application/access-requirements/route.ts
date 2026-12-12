import { NextResponse } from "next/server";
import { requireIntakeApplicant } from "@/lib/applications/intakes/applicantGate";
import {
  loadOwnTermAccessRequirements,
  readAccessInput,
  saveOwnTermAccessRequirements,
} from "@/lib/applications/intakes/apply/accessRequirements";
import { loadApplyContext, readerOf } from "@/lib/applications/intakes/apply/context";
import { NO_SUCH_FORM } from "@/lib/applications/intakes/apply/model";
import { NOT_KEPT, answerRefusal, throttle } from "@/lib/applications/intakes/apply/routeKit";
import { draftIsHiddenFrom } from "@/lib/applications/intakes/apply/store";
import { APPLICANT_RATE_LIMITS, applicationsPaused, readJsonBody, tooManyAttempts } from "@/lib/applications/applicant/requests";
import { rateLimit } from "@/lib/rateLimit";

/**
 * One person's own access-requirements answer for a term whose courses each
 * take their own applications.
 *
 *   GET - what the caller wrote, to put back in their own box
 *   PUT - save what the caller has typed
 *
 * ONE ANSWER PER PERSON PER TERM, however many applications they make, kept
 * apart from every application, snapshot and saved answer
 * (`src/lib/applications/intakes/apply/accessRequirements.ts` says where and
 * why). The row's id is built from the term and the SESSION's uid: no id in
 * the path or the body names anybody else's. Only an admin reads it, through
 * a staff reader that records every read; this route serves its author alone,
 * so no read is logged here, and a view-as session is refused first (by the
 * applicant gate), the read included.
 *
 * A save is made only beside an application of the caller's own on this
 * intake. Beside one not yet sent it needs the intake to be taking
 * applications; beside a SENT one it writes the row alone and the application
 * stays exactly as it was (the box stays editable after sending).
 */

type Ctx = { params: Promise<{ roundId: string; intakeId: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const caller = await requireIntakeApplicant();
  if (caller instanceof NextResponse) return caller;
  const { user, db } = caller;
  const { roundId, intakeId } = await ctx.params;
  // The same per-person read allowance the availability read takes.
  const hit = rateLimit(`intake-apply:access:read:${user.uid}`, APPLICANT_RATE_LIMITS.saveUidMax, APPLICANT_RATE_LIMITS.windowMs);
  if (!hit.ok) return tooManyAttempts(hit.retryAfterSeconds);
  try {
    // Nothing here reads a question: the term and the run are enough.
    const here = await loadApplyContext(db, readerOf(db), roundId, intakeId, new Date(), { withSets: false });
    if (!here.ok || (await draftIsHiddenFrom(db, readerOf(db), here.context, user.uid))) {
      return NextResponse.json({ error: NO_SUCH_FORM }, { status: 404, headers: NOT_KEPT });
    }
    const accessRequirements = await loadOwnTermAccessRequirements(db, roundId, user.uid);
    return NextResponse.json({ accessRequirements }, { headers: NOT_KEPT });
  } catch (err) {
    console.error("[intake-apply] access requirements read failed", roundId, intakeId, err);
    return NextResponse.json({ error: "Could not load what you wrote under Access requirements." }, { status: 500, headers: NOT_KEPT });
  }
}

export async function PUT(req: Request, ctx: Ctx) {
  const caller = await requireIntakeApplicant();
  if (caller instanceof NextResponse) return caller;
  const { user, db } = caller;
  const { roundId, intakeId } = await ctx.params;

  const slowed = throttle(req, user.uid, "save");
  if (slowed) return slowed;

  const body = await readJsonBody(req);
  const given = readAccessInput(body?.accessRequirements);
  if (!given.ok) return NextResponse.json({ error: given.error }, { status: 400, headers: NOT_KEPT });

  try {
    const paused = await applicationsPaused(db);
    if (paused) return NextResponse.json({ error: paused }, { status: 503, headers: NOT_KEPT });
    const accessRequirements = await saveOwnTermAccessRequirements(
      db,
      { uid: user.uid, email: user.email ?? null, role: user.role, displayName: user.displayName ?? null },
      roundId,
      intakeId,
      given.value,
      new Date(),
    );
    return NextResponse.json({ ok: true, accessRequirements }, { headers: NOT_KEPT });
  } catch (err) {
    const answered = answerRefusal(err);
    if (answered) return answered;
    console.error("[intake-apply] access requirements save failed", roundId, intakeId, err);
    return NextResponse.json({ error: "Could not save what you wrote under Access requirements." }, { status: 500, headers: NOT_KEPT });
  }
}
