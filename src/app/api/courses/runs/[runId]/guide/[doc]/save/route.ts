import { NextResponse } from "next/server";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { intakeNamingRun } from "@/lib/applications/intakes/placing/intakeRun";
import { isAddressableId } from "@/lib/addressableId";
import { GUIDE_FIELD, isGuideDocName, readGuideChange, readRunGlossary, readRunStartHere, type GuideDocName } from "@/lib/courses/guide/model";
import { MAX_PAGE_SAVE_CHARS, PAGE_NAME, PAGE_SAVE_WORDS, guidePageMark, leadSavesPage, pageProblems, readSentPage, storedPageOf } from "@/lib/courses/guide/pageSave";
import { intakeLedBy } from "@/lib/courses/intakeLead";
import { londonClockLabel, londonDayLabel } from "@/lib/courses/londonLabels";
import { holderNameOf } from "@/lib/courses/weekEdit/lock";
import { COURSE_PAGE_WORDS } from "@/lib/courses/weekEditor/words/coursePages";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * SAVING START HERE OR THE GLOSSARY FROM THE EDITOR, WHOLE, IN PLACE.
 *
 *   PUT ...  { mark, page }: the page as the editor holds it (Start here's
 *            opening, sections and credit line; the Glossary's opening,
 *            column headings, terms and what comes after), and the mark of the
 *            page as the editor opened it (`guidePageMark`).
 *
 * `[doc]` is `start-here` or `glossary`. Live at once for everybody with a
 * place: there is no draft and no earlier version is kept, as for the
 * loader. No lock: two people saving the same page meet the mark's refusal.
 * Nobody is emailed.
 *
 * WHO: an admin, or THE LEAD OF THE INTAKE that names the run while they
 * stand (`intakeLedBy`); never a facilitator, a reviewer or the lead of
 * another course, and not the lead of a programme on a combined form. The
 * lead saves Start here; the Glossary, which has no form in the editor yet,
 * only an admin saves for now (`leadSavesPage`: 403, in its own words). A
 * view-as session and a missing session are refused first, then the gate,
 * before the body or the run is read; everybody else meets the same 403. ON
 * WHAT: only a course an intake of a per-course term names: a run no intake
 * names (the older combined form's, and a run no form names) is refused for
 * an admin too, in the gate's own word, as the week editor's See it as
 * refuses one (its page loads these through the Markdown loader as today).
 *
 * REFUSED, and nothing written:
 *  - a page that has changed since the editor opened it (409, naming who
 *    and when from the two keys a save writes, `readGuideChange`; plainly
 *    when the page does not say), checked here and again inside the write;
 *  - the Glossary from anybody but an admin, for now (403, in staff words);
 *  - a run being destroyed (409, the loader's own sentence);
 *  - a page the model's own check refuses, or one its sanitiser would cut
 *    (400, the check's first sentence and every one of them).
 *
 * WRITES the page as its sanitiser reads it, never the request, never as
 * markup, with `changedAt` and `changedByUid` inside the stored map, beside
 * its own fields. Every reader of the page reads its named fields alone, so
 * neither key reaches a page, a copy or the Markdown. A Save that changes
 * nothing writes nothing.
 *
 * ANSWERS `{ saved, mark }`: whether it wrote, and the mark of the page as it
 * is stored now, for the editor's next Save.
 */

type Params = { params: Promise<{ runId: string; doc: string }> };

const FORBIDDEN = () => NextResponse.json({ error: "Forbidden" }, { status: 403 });

function storedOf(doc: GuideDocName, run: Record<string, unknown>) {
  return doc === "start-here" ? readRunStartHere(run) : readRunGlossary(run);
}

/** The refusal of a Save from a page that changed since it was opened: who and when, from the page's own two keys. */
async function changedRefusal(db: Firestore, doc: GuideDocName, run: Record<string, unknown>) {
  const change = readGuideChange(run, doc);
  const page = doc === "start-here" ? "Start here" : "the Glossary";
  if (change.at && change.byUid) {
    const name = await holderNameOf(db, change.byUid);
    return NextResponse.json(
      { error: COURSE_PAGE_WORDS.changedBy(name, page, londonClockLabel(change.at), londonDayLabel(change.at)), changed: { name, at: change.at.toISOString() } },
      { status: 409 },
    );
  }
  return NextResponse.json({ error: COURSE_PAGE_WORDS.changed(PAGE_NAME[doc]), changed: null }, { status: 409 });
}

export async function PUT(req: Request, ctx: Params) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });
  const { runId, doc } = await ctx.params;

  // The gate: an admin, or the lead of the intake that names the run, decided on the forms alone.
  const admin = actor.role === "admin";
  if (!admin && (await intakeLedBy(db, actor, runId)) === null) return FORBIDDEN();
  if (!isAddressableId(runId)) return NextResponse.json({ error: "That isn’t a run." }, { status: 400 });
  // Only a course an intake names: for the lead the gate has asked it; for an admin, asked now, before the body.
  if (admin && (await intakeNamingRun(db, runId)) === null) return FORBIDDEN();
  if (!isGuideDocName(doc)) return NextResponse.json({ error: "That isn’t a course page: it’s start-here or glossary." }, { status: 400 });
  if (!admin && !leadSavesPage(doc)) return NextResponse.json({ error: PAGE_SAVE_WORDS.glossaryByAdmin }, { status: 403 });

  // The body, before anything of the run is read.
  let text: string;
  try {
    text = await req.text();
  } catch {
    return NextResponse.json({ error: PAGE_SAVE_WORDS.body }, { status: 400 });
  }
  if (text.length > MAX_PAGE_SAVE_CHARS) return NextResponse.json({ error: PAGE_SAVE_WORDS.tooBig(MAX_PAGE_SAVE_CHARS) }, { status: 400 });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: PAGE_SAVE_WORDS.body }, { status: 400 });
  }
  const shaped = readSentPage(raw, doc, "");
  if ("error" in shaped) return NextResponse.json({ error: shaped.error }, { status: 400 });

  // The run, and the page as stored.
  const ref = db.collection("courseRuns").doc(runId);
  const snap = await ref.get();
  if (!snap.exists) return NextResponse.json({ error: "Run not found" }, { status: 404 });
  const run = snap.data() ?? {};
  if (run.destroying === true) return NextResponse.json({ error: PAGE_SAVE_WORDS.destroying }, { status: 409 });
  const stored = storedOf(doc, run);
  if (guidePageMark(stored) !== shaped.mark) return changedRefusal(db, doc, run);

  // The page as sent, with the stored title (never offered), held to the model's own check.
  const sent = { ...shaped.doc, title: stored?.title ?? "" };
  const problems = pageProblems(doc, sent);
  if (problems.length > 0) return NextResponse.json({ error: problems[0], problems }, { status: 400 });
  const page = storedPageOf(doc, sent);
  if (!page) return NextResponse.json({ error: PAGE_SAVE_WORDS.notKept }, { status: 400 });
  const mark = guidePageMark(page);
  if (mark === shaped.mark) return NextResponse.json({ saved: false, mark });

  // Written once more against the run as it is inside the write: a change landing meanwhile is refused, not lost.
  const now = new Date();
  const outcome = await db.runTransaction(async (tx) => {
    const inside = await tx.get(ref);
    const latest = inside.data() ?? {};
    if (!inside.exists) return { status: 404 as const };
    if (latest.destroying === true) return { status: 409 as const, destroying: true };
    if (guidePageMark(storedOf(doc, latest)) !== shaped.mark) return { status: 409 as const, run: latest };
    tx.update(ref, { [GUIDE_FIELD[doc]]: { ...page, changedAt: now, changedByUid: actor.uid }, updatedAt: FieldValue.serverTimestamp() });
    return { status: 200 as const };
  });
  if (outcome.status === 404) return NextResponse.json({ error: "Run not found" }, { status: 404 });
  if (outcome.status === 409) {
    if ("destroying" in outcome) return NextResponse.json({ error: PAGE_SAVE_WORDS.destroying }, { status: 409 });
    return changedRefusal(db, doc, outcome.run ?? {});
  }
  return NextResponse.json({ saved: true, mark });
}
