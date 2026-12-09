import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { COULD_NOT_SAVE_REVIEW } from "@/lib/applications/intakes/review/model";
import { parseSettingsChange } from "@/lib/applications/intakes/review/parse";
import { readApplicantUids, readReviewSetup } from "@/lib/applications/intakes/review/read";
import { answerRead, idsOk, NOT_KEPT, notConfigured, notFound, notSignedIn, throttleStaffRead } from "@/lib/applications/intakes/review/routeKit";
import { changeReviewSettings } from "@/lib/applications/intakes/review/settingsWrite";
import { readJsonBody } from "@/lib/applications/applicant/requests";

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

/**
 * Who reviews what, for an intake's deciders (admins and its lead): the mode,
 * reviews needed, the batches, the coverage, each reviewer's batch and how
 * many they have done, and the people who could be added. Everybody else is
 * told "Not found" or, as a reviewer of the intake, that this is for the
 * deciders. A GET: nothing is written.
 */
export async function GET(_req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const slow = throttleStaffRead(user.uid);
  if (slow) return slow;
  const db = getAdminDb();
  if (!db) return notConfigured();
  return answerRead(await readReviewSetup(db, user, roundId, programmeId), (value) => ({ setup: value }));
}

/**
 * Change how the intake's applications are shared: the mode, reviews needed,
 * "split evenly", a batch made from a filter, or one reviewer moved to a
 * batch. The body (400) is checked before anything is read; the writer asks
 * again, inside its transaction, who may and whether each reviewer it moves
 * still clears the bar, and checks each application is sent.
 */
export async function PUT(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const parsed = parseSettingsChange(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return notConfigured();
  const change = parsed.value;
  let saved: Awaited<ReturnType<typeof changeReviewSettings>>;
  try {
    const applicants =
      change.kind === "split" ? await readApplicantUids(db, user, roundId, programmeId, null)
      : change.kind === "from-filter" ? await readApplicantUids(db, user, roundId, programmeId, change.filters)
      : [];
    saved = await changeReviewSettings(db, user, roundId, programmeId, change, applicants);
  } catch (err) {
    console.error("[intake-review] could not change review settings", roundId, programmeId, err);
    return NextResponse.json({ error: COULD_NOT_SAVE_REVIEW }, { status: 500, headers: NOT_KEPT });
  }
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status, headers: NOT_KEPT });
  return NextResponse.json({ ok: true, sentence: saved.value.sentence, preview: saved.value.preview }, { headers: NOT_KEPT });
}
