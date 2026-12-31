import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import * as W from "@/lib/courses/facilitating/applyWords";
import { parseFacilitatorFormChange } from "@/lib/courses/facilitating/form";
import { loadFacilitatorFormCard, mayEditFacilitatorForm, saveFacilitatorForm } from "@/lib/courses/facilitating/formStore";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { rateLimit } from "@/lib/rateLimit";

/**
 * AN INTAKE'S FORM FOR APPLYING TO FACILITATE, on its Settings tab ("Applying
 * to facilitate"), for an admin or the intake's lead.
 *
 *   GET - `{ form: { questions, closesOn, open, locked, path, earlier } }`
 *   PUT - `{ questions?, closesOn? }` -> `{ ok, form }`
 *
 * In order: a view-as session is refused first (reads included); signed in
 * (401); who may (an admin, or the intake's lead with standing), read from the
 * term before any body: everybody else, a combined form's programme and an id
 * that names nothing are told "Not found" (404). A PUT then reads its body
 * (400), a limit on presses for the caller (429), and saves through the
 * form's one writer (`saveFacilitatorForm`), which asks who may again inside
 * its transaction and refuses the questions once an application to facilitate
 * has been sent (409), never the closing day. Nobody is emailed.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

const PRESSES = 60;
const WINDOW_MS = 10 * 60 * 1000;

export async function GET(_req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { roundId, programmeId } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  try {
    const form = await loadFacilitatorFormCard(db, user, roundId, programmeId, new Date());
    if (!form) return NextResponse.json({ error: W.NOT_FOUND }, { status: 404 });
    return NextResponse.json({ form }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[facilitator form] could not read", roundId, programmeId, err);
    return NextResponse.json({ error: W.NOT_LOADED }, { status: 500 });
  }
}

export async function PUT(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { roundId, programmeId } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  if (!(await mayEditFacilitatorForm(db, user, roundId, programmeId))) return NextResponse.json({ error: W.NOT_FOUND }, { status: 404 });
  const parsed = parseFacilitatorFormChange(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const hit = rateLimit(`facilitator-form:${user.uid}`, PRESSES, WINDOW_MS);
  if (!hit.ok) return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429 });

  try {
    const saved = await saveFacilitatorForm(db, user, roundId, programmeId, parsed.value, new Date());
    if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status });
    return NextResponse.json({ ok: true, form: saved.value });
  } catch (err) {
    console.error("[facilitator form] could not save", roundId, programmeId, err);
    return NextResponse.json({ error: W.COULD_NOT_SAVE_FORM }, { status: 500 });
  }
}
