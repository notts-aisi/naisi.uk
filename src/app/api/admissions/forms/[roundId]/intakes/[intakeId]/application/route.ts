import { NextResponse } from "next/server";
import { requireIntakeApplicant } from "@/lib/applications/intakes/applicantGate";
import { parseSave } from "@/lib/applications/intakes/apply/parse";
import { NOT_KEPT, answerRefusal, throttle } from "@/lib/applications/intakes/apply/routeKit";
import { saveIntakeApplication } from "@/lib/applications/intakes/apply/store";
import { applicationsPaused, readJsonBody } from "@/lib/applications/applicant/requests";
import { COULD_NOT_SAVE } from "@/lib/applications/intakes/apply/model";

/**
 * Save one thing of the caller's own application to one intake of a term:
 *
 *   PUT - `{ kind: "start" }`, `{ kind: "answers", setId, answers }` or
 *         `{ kind: "week", days }`
 *
 * The first of them creates the application, and only while the intake is
 * taking applications, read LIVE from the stored term at this instant (never
 * from what a public page showed). A section the term shares is saved on the
 * PERSON (`savedAnswers`) and read by every application of theirs; a
 * section of this course's own is saved on the application; the week is the
 * person's usual week.
 *
 * ## Whose
 *
 * The caller's, always: the application's id is built from the SESSION's uid,
 * so no id in the path or the body names anybody else's. A view-as session is
 * refused first, by the applicant gate. A pending account is let in: the whole
 * funnel is register, then apply.
 *
 * ## Once sent, nothing changes
 *
 * The application is read inside the save's own transaction, and one that
 * reads as sent in any way is refused with a 409 before anything is written.
 *
 * ## What comes back
 *
 * `{ ok, created, savedAt }` and nothing else. The screen holds what it sent.
 */

type Ctx = { params: Promise<{ roundId: string; intakeId: string }> };

export async function PUT(req: Request, ctx: Ctx) {
  const caller = await requireIntakeApplicant();
  if (caller instanceof NextResponse) return caller;
  const { user, db } = caller;
  const { roundId, intakeId } = await ctx.params;

  const slowed = throttle(req, user.uid, "save");
  if (slowed) return slowed;

  const parsed = parseSave(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });

  try {
    const paused = await applicationsPaused(db);
    if (paused) return NextResponse.json({ error: paused }, { status: 503, headers: NOT_KEPT });
    const now = new Date();
    const saved = await saveIntakeApplication(
      db,
      { uid: user.uid, email: user.email ?? null, role: user.role, displayName: user.displayName ?? null },
      roundId,
      intakeId,
      parsed.body,
      now,
    );
    return NextResponse.json({ ok: true, created: saved.created, savedAt: now.toISOString() }, { headers: NOT_KEPT });
  } catch (err) {
    const answered = answerRefusal(err);
    if (answered) return answered;
    // Two first saves raced, and this one lost: the application exists now.
    if ((err as { code?: number }).code === 6) {
      return NextResponse.json(
        { error: "Your application was being started in another tab. Nothing is lost, and this will be saved again in a moment.", retry: true },
        { status: 409, headers: NOT_KEPT },
      );
    }
    console.error("[intake-apply] save failed", roundId, intakeId, err);
    return NextResponse.json({ error: COULD_NOT_SAVE }, { status: 500, headers: NOT_KEPT });
  }
}

