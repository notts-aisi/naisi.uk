import { NextResponse } from "next/server";
import { loadHubProgrammeRun } from "@/lib/applications/handover/programmeRun";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { askBeforeStart, parseStartSeen } from "@/lib/applications/intakes/placing/slotLoad";
import { isId } from "@/lib/applications/normalise";
import { START_PLACES_MOST, parseStartGroup, startGroup, type GroupStarted } from "@/lib/courses/groupTimes/start";
import { startDoorsFor } from "@/lib/courses/groupTimes/startDoors";
import { REFUSAL } from "@/lib/courses/groupTimes/words";
import { firstNeedingAvailability, needsAvailabilityWords } from "@/lib/courses/facilitating/naming";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * "START THE GROUP" on an intake's placing board: one press makes a group at
 * a day, time and campus, with its room, sets its facilitator, and puts the
 * people ticked in it (`startGroup` in `src/lib/courses/groupTimes/start.ts`):
 *
 *   POST { name, weekday, start, minutes, places, campus, room, facilitatorUid, place, warningsSeen }
 *
 * `campus` is required (one of the four, Online among them): a group is never
 * started without one. `warningsSeen` is `[{ uid, kinds }]`, the kinds of the
 * placing board's warnings the dialog showed for each person it puts in.
 *
 * WHO MAY is the intake's lead or an admin, decided from the term once a valid
 * body has arrived and before the run is read (`loadHubProgrammeRun`, the gate
 * of the Groups tab and of "Add a group"). A reviewer is refused; anybody with
 * no role on it, and a combined form's programme, is told the programme is
 * not there. A view-as session is turned away first. The facilitator and the
 * people go through their own routes with this request's session, so each
 * asks its own gate again.
 *
 * BEFORE ANYTHING IS MADE, for the people it would put in, the placing
 * board's own questions, read behind the placing reader's gate
 * (`askBeforeStart`, whose cleared answer `startGroup` requires): each holds
 * a place for placing (a place that has ended does not), else the hold
 * route's "They don’t hold a place on this course now. …", one sentence for
 * every such id; each is in no group, else "{name} is in a group now. …";
 * nobody is held back (the board's rule), else "{name} is held back. Reload
 * the board to see where they stand."; and every warning the board's rules find for the new
 * group (a campus they said they cannot get to, two groups of theirs at once)
 * was shown, else 409 with the question (`{ error, warnings }`, the board's
 * bars) and NOTHING made: no group, no facilitator, nobody placed. A press
 * that names them goes through; a warning never refuses.
 *
 * A FACILITATOR WHOSE AVAILABILITY IS NEEDED (added to the course by hand, and
 * no main campus and confirmed week since: `firstNeedingAvailability`) is
 * refused before anything is read of the people, in one sentence (409), and
 * nothing is made. Somebody with no standing is named as before.
 *
 * A refusal of the group itself (`addGroup`'s: a name taken, as many groups as
 * a run holds, a length no new group may last, places a group may not have)
 * makes nothing. Once the group is made it stays made: the answer says what
 * was done of the rest and what was not, field by field, and a part that
 * stopped part way is `unsure`, never said not to be done. NOBODY IS EMAILED.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

export type GroupStartedAnswer = GroupStarted;

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { roundId, programmeId } = await ctx.params;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    raw = null;
  }
  const parsed = parseStartGroup(raw);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const seen = parseStartSeen(raw, START_PLACES_MOST);
  if (!seen.ok) return NextResponse.json({ error: REFUSAL.body }, { status: 400 });
  if (!isId(roundId) || !isId(programmeId)) {
    return NextResponse.json({ error: REFUSAL.noProgramme }, { status: 404 });
  }

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const outcome = await loadHubProgrammeRun(db, user, roundId, programmeId);
  if (outcome.status === "none") return NextResponse.json({ error: REFUSAL.noProgramme }, { status: 404 });
  if (outcome.status === "not-yours") return NextResponse.json({ error: REFUSAL.notYoursAdd }, { status: 403 });
  // The placing board is an intake's: a combined form's programme adds groups from its Times view.
  if (!isPerCourseReading(outcome.form)) return NextResponse.json({ error: REFUSAL.noProgramme }, { status: 404 });
  const { view } = outcome;
  if (!view.run) {
    return NextResponse.json({ error: view.blank === "run-gone" ? REFUSAL.runGone : REFUSAL.noRun }, { status: 409 });
  }

  // A facilitator added by hand whose availability is still needed cannot be given a group: nothing is made.
  const waiting = parsed.value.facilitatorUid ? await firstNeedingAvailability(db, view.run.id, [parsed.value.facilitatorUid]) : null;
  if (waiting) return NextResponse.json({ error: await needsAvailabilityWords(db, user, waiting) }, { status: 409 });

  const asked = await askBeforeStart(db, user, { termId: roundId, intakeId: programmeId }, view.run.id, parsed.value, seen.seen);
  if (asked.kind === "refused") return NextResponse.json({ error: asked.error }, { status: asked.status });
  if (asked.kind === "ask") {
    return NextResponse.json(
      { error: asked.question, warnings: asked.warnings.map((each) => ({ uid: each.uid, kind: each.kind, words: { lead: each.words.lead, rest: each.words.rest } })) },
      { status: 409 },
    );
  }

  const result = await startGroup(db, view.run.id, parsed.value, startDoorsFor(req), asked);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  const answer: GroupStartedAnswer = {
    ok: true,
    groupId: result.groupId,
    groupName: result.groupName,
    meets: result.meets,
    message: result.message,
    facilitator: result.facilitator
      ? { uid: result.facilitator.uid, set: result.facilitator.set, error: result.facilitator.error, unsure: result.facilitator.unsure }
      : null,
    placing: result.placing
      ? {
          placed: [...result.placing.placed],
          refused: result.placing.refused.map((each) => (each.words ? { uid: each.uid, reason: each.reason, words: each.words } : { uid: each.uid, reason: each.reason })),
          error: result.placing.error,
          unsure: result.placing.unsure,
        }
      : null,
  };
  return NextResponse.json(answer);
}
