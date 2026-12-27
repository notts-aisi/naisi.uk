import { NextResponse } from "next/server";
import { askDayOf, freeConfirmUrl, readAskAudience, sendFreeAsks } from "@/lib/applications/intakes/whenFree/ask";
import { freeAskTested } from "@/lib/applications/intakes/whenFree/askTestRecord";
import { FREE_ASK_SUBJECT } from "@/lib/applications/intakes/whenFree/askEmail";
import { readPlacingWeeks } from "@/lib/applications/intakes/whenFree/read";
import { ASK_REFUSAL, noRunWords } from "@/lib/applications/intakes/whenFree/words";
import { testFirst } from "@/lib/applications/intakes/decide/model";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { rateLimit } from "@/lib/rateLimit";

/**
 * "Ask N people" on an intake's "When people are free": an email, now, to
 * each person holding a place who has not yet said their week is still right
 * and where they can get to, with a button to the page that asks them. It
 * emails them and nobody else.
 *
 *   POST - `{ emails }`: how many people the button said it emails.
 *
 * ## In this order
 *
 *  1. A view-as session is refused before anything else.
 *  2. Signed in (401), then the body (400), before any document is read.
 *  3. Who may, by the placing reader's own gate (`readPlacingWeeks`): an
 *     admin or the intake's lead. A reviewer is refused (403); a term, an
 *     intake or a role that is not there, a combined form, and anybody else,
 *     are answered as no programme here (404).
 *  4. The intake names a run, and the run has a day its groups go out that is
 *     still to come, because the email says "We’ll place you by [day]" (409,
 *     in the words that say which).
 *  5. The email has been tested as it is worded now, for this intake (409).
 *  6. Who it emails is worked out again (`readAskAudience`: never anybody
 *     told their group, at a cap, with no address we can email, or with an
 *     offer not yet answered) and must be the number the button showed (409
 *     otherwise). Each email names the day from the one function the person's
 *     own confirm page asks (`placeByDay`: their offer's promised day while it
 *     is to come, else the run's day), so the two cannot differ.
 *  7. Each person is claimed before their email goes, so two presses at once
 *     email nobody twice, and the caps hold (`src/lib/firestore/courseFreeAsks.ts`).
 *
 * The answer is counts: how many went, were held by this copy of the site,
 * were found on the do-not-email list on the way, or failed. Never an
 * address. The page says it back (`askedWords`): only what went is said to
 * be sent.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

/** No intake holds more places than this many: a ceiling on a body, not a setting. */
const MOST_EMAILS = 500;

function parseEmails(raw: unknown): number | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const emails = (raw as Record<string, unknown>).emails;
  return typeof emails === "number" && Number.isInteger(emails) && emails >= 1 && emails <= MOST_EMAILS ? emails : null;
}

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { roundId, programmeId } = await ctx.params;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const emails = parseEmails(await readJsonBody(req));
  if (emails === null) return NextResponse.json({ error: ASK_REFUSAL.emails }, { status: 400 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const hit = rateLimit(`intake-free-ask:${actor.uid}`, 10, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: ASK_REFUSAL.tooMany }, { status: 429 });

  const now = new Date();
  const read = await readPlacingWeeks(db, actor, roundId, programmeId, now);
  if (read.status === "none") return NextResponse.json({ error: ASK_REFUSAL.notHere }, { status: 404 });
  if (read.status === "not-yours") return NextResponse.json({ error: ASK_REFUSAL.notYours }, { status: 403 });
  const { reading } = read;
  if (!reading.run) return NextResponse.json({ error: noRunWords(reading.courseName) }, { status: 409 });

  const day = askDayOf(reading.run.groupsGoOutOn, now);
  if (!day.ok) return NextResponse.json({ error: day.refusal }, { status: 409 });
  if (!(await freeAskTested(db, reading.termId, reading.intakeId))) {
    return NextResponse.json({ error: testFirst(`“${FREE_ASK_SUBJECT}”`) }, { status: 409 });
  }
  if (!freeConfirmUrl(reading.termId, reading.intakeId)) return NextResponse.json({ error: ASK_REFUSAL.noAddress }, { status: 503 });

  const audience = await readAskAudience(db, reading, now, day.day);
  if (audience.sendable.length !== emails) return NextResponse.json({ error: ASK_REFUSAL.countMoved }, { status: 409 });

  const tally = await sendFreeAsks(db, { reading, people: audience.sendable, actor, now });
  if (tally.justAsked === audience.sendable.length) return NextResponse.json({ error: ASK_REFUSAL.justAsked }, { status: 409 });
  if (tally.sent + tally.held + tally.suppressed === 0) return NextResponse.json({ error: ASK_REFUSAL.notSent }, { status: 502 });
  return NextResponse.json({ sent: tally.sent, held: tally.held, suppressed: tally.suppressed, failed: tally.failed, justAsked: tally.justAsked });
}
