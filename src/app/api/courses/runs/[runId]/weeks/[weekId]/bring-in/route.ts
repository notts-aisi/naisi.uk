import { NextResponse } from "next/server";
import { intakeNamingRun } from "@/lib/applications/intakes/placing/intakeRun";
import { loadEditWeek, weekEditGate } from "@/lib/courses/weekEdit/gate";
import { MAX_BRING_IN_HTML, MAX_BRING_IN_TEXT, bringInRead, type BringInSent } from "@/lib/courses/weekEditor/bringIn";
import { BRING_IN_WORDS } from "@/lib/courses/weekEditor/words/bringIn";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * BRINGING A DOCUMENT INTO A WEEK, FOR THE WEEK EDITOR: what a pasted
 * document makes.
 *
 *   POST ...  { html, text }: the clipboard's HTML (null when it brought none,
 *             or when it is to be read as plain words) and its plain words.
 *
 * READS AND ANSWERS, AND WRITES NOTHING: no week, no history, no lock, and
 * nothing of what was sent is kept. The answer is what the paste makes, read
 * by the one reader a week's words have (`src/lib/courses/weekEditor/
 * bringIn.ts`): what was pasted as read, as plain words (`pasted`), the
 * title (`title`) and the blocks (`blocks`, every id new), the things to
 * check (`checks`) and what stops it being added (`problems`), and where it
 * came from (`source`). The editor's page puts the blocks into the week as
 * typed only when the person presses "Add these to week N", and the week is
 * stored only by its Save.
 *
 * WHO: an admin, or the lead of the programme or intake that names the run
 * while they stand (`weekEditGate`, the gate of every route the editor
 * calls), after a view-as session and a missing session are refused, decided
 * before the body or anything of the run is read. ON WHAT: only a course an
 * intake of a per-course term names (`intakeNamingRun`, which the editor's
 * page asks before it opens), also before the body is read: a course of the
 * older combined form is refused in the gate's own word, as See it as is.
 *
 * THE BODY is held to its caps: in all, before it is parsed (said without a
 * count); then the HTML to `MAX_BRING_IN_HTML` characters, and the plain
 * words, when there is no HTML to read, to the Weeks tab's paste's own, each
 * said in words (400). Then the run and the week are read
 * for the week's number (a title line naming another week is refused) and
 * the course's day-before time.
 */

type Params = { params: Promise<{ runId: string; weekId: string }> };

/** What a body may hold in all: both caps and room for the JSON round them. */
const MOST_BODY = MAX_BRING_IN_HTML + MAX_BRING_IN_TEXT + 10_000;

function refused(error: string) {
  return NextResponse.json({ error }, { status: 400 });
}

/** The body as sent, or the sentence that says what is wrong with it. */
function sentOf(raw: string): BringInSent | { error: string } {
  // Said without a count: the body's length counts its JSON and its plain words, so would not be the paste's.
  if (raw.length > MOST_BODY) return { error: BRING_IN_WORDS.sentTooLong };
  let body: { html?: unknown; text?: unknown };
  try {
    body = JSON.parse(raw) as typeof body;
  } catch {
    return { error: BRING_IN_WORDS.emptyPaste };
  }
  const html = body?.html;
  const text = body?.text;
  if ((html !== null && html !== undefined && typeof html !== "string") || typeof text !== "string") return { error: BRING_IN_WORDS.emptyPaste };
  if (typeof html === "string" && html.length > MAX_BRING_IN_HTML) return { error: BRING_IN_WORDS.tooLong(html.length, MAX_BRING_IN_HTML) };
  const sent = { html: typeof html === "string" && html.trim() !== "" ? html : null, text };
  // The plain words are read only when there is no HTML to read, so only then held to their cap.
  if (sent.html === null && text.length > MAX_BRING_IN_TEXT) return { error: BRING_IN_WORDS.textTooLong(text.length, MAX_BRING_IN_TEXT) };
  if (sent.html === null && text.trim() === "") return { error: BRING_IN_WORDS.emptyPaste };
  return sent;
}

export async function POST(req: Request, ctx: Params) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });
  const { runId, weekId } = await ctx.params;
  const gated = await weekEditGate(db, actor, { runId, weekId });
  if (!gated.ok) return NextResponse.json({ error: gated.error }, { status: gated.status });
  // Only on a course an intake names, as the editor's page asks (`openWeekEditor`), which opens nowhere else.
  if (!(await intakeNamingRun(db, runId))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  // The body, before anything of the run is read.
  let raw: string;
  try {
    raw = await req.text();
  } catch {
    return refused(BRING_IN_WORDS.emptyPaste);
  }
  const sent = sentOf(raw);
  if ("error" in sent) return refused(sent.error);

  // The week, for its number and the course's day-before time; then the paste, read.
  const loaded = await loadEditWeek(db, runId, weekId);
  if ("status" in loaded) return NextResponse.json({ error: loaded.error }, { status: loaded.status });
  const read = bringInRead(sent, { weekNumber: loaded.weekNumber, dayBeforeTime: loaded.dayBeforeTime });
  return NextResponse.json({
    source: read.source,
    pasted: read.pasted,
    title: read.title,
    blocks: read.blocks,
    checks: read.checks,
    problems: read.problems,
  });
}
