import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { isCheckIn, isEventSurvey } from "@/lib/firestore/surveys";
import { testRefusal } from "@/lib/surveys/emails";
import { pressAnswer, pressEventRemind } from "@/lib/surveys/events/sending";
import { EVENT_REFUSAL } from "@/lib/surveys/events/words";
import { canRunSurveys, isOpen, isSurveyId, readSurvey } from "@/lib/surveys/repo";
import { intakePlacesFor } from "@/lib/surveys/intakePlaces";
import { pressRemind, signerOf, testStateFor } from "@/lib/surveys/sending";
import { REFUSAL } from "@/lib/surveys/words";

type Ctx = { params: Promise<{ surveyId: string }> };

/**
 * REMIND, BY HAND: the reminder, to the people a survey
 * was sent to who have not answered and still hold a place. Nothing goes
 * until an admin presses it; no reminder goes on its own.
 *
 * Body `{ emails }`, the number on the button: when it is not the number the
 * reminder would reach now, nothing is sent and the answer carries the new
 * number. Refused until the presser has sent themselves a test of the
 * reminder's wording. Admins only. Answers with counts, never addresses.
 */
export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: REFUSAL.notSignedIn }, { status: 401 });
  if (!canRunSurveys(actor)) return NextResponse.json({ error: REFUSAL.adminOnly }, { status: 403 });

  const { surveyId } = await ctx.params;
  let raw: unknown = null;
  try {
    raw = await req.json();
  } catch {
    raw = null;
  }
  const emails = raw && typeof raw === "object" ? (raw as { emails?: unknown }).emails : undefined;
  if (!isSurveyId(surveyId) || typeof emails !== "number" || !Number.isInteger(emails) || emails < 0) {
    return NextResponse.json({ error: REFUSAL.body }, { status: 400 });
  }

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const survey = await readSurvey(db, surveyId);
  if (!survey) return NextResponse.json({ error: REFUSAL.noSurvey }, { status: 404 });
  // A leaving survey is never sent: it reaches each person as they leave.
  if (survey.kind === "leaving") return NextResponse.json({ error: REFUSAL.leavingNotSent }, { status: 409 });
  // Nor is a check-in: its group's facilitator opens it from the register.
  if (isCheckIn(survey)) return NextResponse.json({ error: REFUSAL.checkInNotSent }, { status: 409 });
  const now = new Date();
  // A survey after an event may have opened at the event before its email
  // went: it reminds the people its email reached (src/lib/surveys/events/sending.ts).
  if (isEventSurvey(survey)) {
    if (!survey.presses.some((press) => press.kind === "first")) return NextResponse.json({ error: EVENT_REFUSAL.notEmailed }, { status: 409 });
    if (!isOpen(survey, now)) return NextResponse.json({ error: REFUSAL.closedSend }, { status: 409 });
    const refusal = testRefusal(testStateFor(survey, "reminder", await signerOf(db, actor.uid)));
    if (refusal) return NextResponse.json({ error: refusal }, { status: 409 });
    const answer = pressAnswer(await pressEventRemind(db, { survey, presserUid: actor.uid, emails, audience: null, now }));
    return NextResponse.json(answer.body, { status: answer.status, headers: answer.headers });
  }
  if (!survey.firstSentAt) return NextResponse.json({ error: REFUSAL.notSentYet }, { status: 409 });
  if (!isOpen(survey, now)) return NextResponse.json({ error: REFUSAL.closedSend }, { status: 409 });

  const refusal = testRefusal(testStateFor(survey, "reminder", await signerOf(db, actor.uid)));
  if (refusal) return NextResponse.json({ error: refusal }, { status: 409 });

  const outcome = await pressRemind(db, { survey, presserUid: actor.uid, placesOf: intakePlacesFor(db, actor), emails, namesOffOn: survey.namesOffOn, now });
  if (!outcome.ok) {
    const headers = outcome.retryAfterSeconds ? { "Retry-After": String(outcome.retryAfterSeconds) } : undefined;
    return NextResponse.json(
      outcome.emails === undefined ? { error: outcome.error } : { error: outcome.error, emails: outcome.emails },
      { status: outcome.status, headers },
    );
  }
  const { sent, held, suppressed, failed, noAddress } = outcome.tally;
  return NextResponse.json({ ok: true, sent, held, suppressed, failed, noAddress });
}
