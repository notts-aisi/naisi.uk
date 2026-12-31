import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import * as W from "@/lib/courses/facilitating/applyWords";
import { mayEditFacilitatorForm, startFacilitatorFormFrom } from "@/lib/courses/facilitating/formStore";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { rateLimit } from "@/lib/rateLimit";

/**
 * "START FROM {TERM}'S QUESTIONS" on an intake's card "Applying to
 * facilitate": an earlier term's facilitating questions (a combined form's
 * set for facilitators) copied by text and type into the intake's EMPTY form.
 *
 *   POST - `{ fromTermId }` -> `{ ok, form, cut }`
 *
 * In order: a view-as session is refused first; signed in (401); who may (an
 * admin, or the intake's lead with standing), read from the term before the
 * body, everybody else, a combined form's programme and an id that names
 * nothing told "Not found" (404); the body (400); a limit on presses (429);
 * then `startFacilitatorFormFrom`, which refuses a term with no questions for
 * facilitators, a form that has questions already (never copied over them)
 * and a locked one (409, nothing changed). `cut` says a question's text was
 * cut to fit. The earlier term's questions are read, never written. Nobody is
 * emailed.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

const PRESSES = 20;
const WINDOW_MS = 10 * 60 * 1000;

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { roundId, programmeId } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  if (!(await mayEditFacilitatorForm(db, user, roundId, programmeId))) return NextResponse.json({ error: W.NOT_FOUND }, { status: 404 });
  const body = await readJsonBody(req);
  const fromTermId = body?.fromTermId;
  if (typeof fromTermId !== "string" || !fromTermId) return NextResponse.json({ error: W.SAY_WHICH_TERM }, { status: 400 });
  const hit = rateLimit(`facilitator-form-start:${user.uid}`, PRESSES, WINDOW_MS);
  if (!hit.ok) return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429 });

  try {
    const started = await startFacilitatorFormFrom(db, user, roundId, programmeId, fromTermId, new Date());
    if (!started.ok) return NextResponse.json({ error: started.error }, { status: started.status });
    return NextResponse.json({ ok: true, form: started.value.view, cut: started.value.cut });
  } catch (err) {
    console.error("[facilitator form] could not start from another term", roundId, programmeId, err);
    return NextResponse.json({ error: W.COULD_NOT_SAVE_FORM }, { status: 500 });
  }
}
