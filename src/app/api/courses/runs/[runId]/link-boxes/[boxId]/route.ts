import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { ownAskIn } from "@/lib/courses/askAgain/lock";
import { READ_SINCE_LOCKED } from "@/lib/courses/askAgain/words";
import { resolveWeekDoc } from "@/lib/courses/groupResolve";
import { linkBoxProblem } from "@/lib/courses/handIns/model";
import { LINK_BOX_NOT_HERE, ONLY_TAKING_PART, SAVE_FAILED, linkProblemWords } from "@/lib/courses/handIns/words";
import { isBlockWeek } from "@/lib/courses/weekBlocks/model";
import { weekLinkBoxes } from "@/lib/courses/weekBlocks/reader";
import { WorkClosedError, assertWeekTakesWork, logSave, logWork, ownSeatOn, shutWeekWords, weekStateIn } from "@/lib/courses/weekWork/own";
import { closedWords } from "@/lib/courses/weekWork/words";
import { instantOf } from "@/lib/courses/writtenAnswers/model";
import { exerciseResponseId, isLinkBoxResponse } from "@/lib/firestore/courseExercises";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { firstWrittenFor } from "@/lib/legal/courseworkUseStamp";
import type { ExerciseResponseWire } from "@/app/api/courses/runs/[runId]/exercises/[exerciseId]/submit/route";

/**
 * A PERSON'S OWN LINK BOX: `PUT /api/courses/runs/[runId]/link-boxes/[boxId]`
 * with `{ weekId, linkUrl }`, the box's one link as it stands. The only
 * writer of a link box.
 *
 * WHERE IT IS STORED. In `courseExerciseResponses`, as a row of its own kind
 * (`kind: "linkBox"`, `courseExercises.ts`): addressed by
 * `exerciseResponseId(runId, uid, weekId, boxId)`, the link in `linkUrl`, as
 * typed (ends trimmed). It is done while it holds a link (`isHandedIn`); an
 * emptied box deletes its row. Never reviewed, never counted as an answer
 * sent: the readers of answers leave it out (`isOwnBoxResponse`), and no staff
 * page reads the link yet.
 *
 * WHO MAY WRITE, always their OWN box (the row's id is built from the
 * caller's own uid), admitted as a task's (`ownSeatOn`). Nobody writes on
 * anybody else's behalf: not the lead, not an admin.
 *
 * WHICH BOX. A Link box block of the week as this person reads it, by the one
 * reader of a week (`weekLinkBoxes`). The link must be one the box takes:
 * one https address, at most the store's length, and on Google Drive or
 * Docs alone when the box says so, by the check an application's link
 * questions use.
 *
 * THE WEEK STAYS OPEN, as every box's route: refused only once the programme
 * has closed, asked inside the transaction that writes. A row of any other
 * kind is never written over. *
 * ASKED FOR AGAIN (`src/lib/courses/askAgain/`): once a new version handed
 * in after the latest ask for the piece again has been read, a change is
 * refused (409, "This has been read since you sent your new version, so it
 * can’t be changed now."). Every other piece stays open as before.
 */

/** Week doc ids are "w01".."w60" (`weekDocId`). */
const WEEK_ID = /^w(\d{2})$/;
const MAX_WEEK_NUMBER = 60;

/** Thrown out of the transaction to refuse with a status. */
class LinkBoxRefusal extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function PUT(req: Request, ctx: { params: Promise<{ runId: string; boxId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { runId, boxId } = await ctx.params;
  if (!isAddressableId(runId) || !isAddressableId(boxId)) {
    return NextResponse.json({ error: LINK_BOX_NOT_HERE }, { status: 404 });
  }

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  // ---- The body, before any document is read --------------------------------
  let body: { weekId?: unknown; linkUrl?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Send the week and your link." }, { status: 400 });
  }
  const weekId = typeof body?.weekId === "string" ? body.weekId : "";
  const match = WEEK_ID.exec(weekId);
  const weekNumber = match ? Number(match[1]) : 0;
  if (weekNumber < 1 || weekNumber > MAX_WEEK_NUMBER) {
    return NextResponse.json({ error: 'Say which week the box is on, like "w03".' }, { status: 400 });
  }
  if (typeof body.linkUrl !== "string") return NextResponse.json({ error: "Send your link as text." }, { status: 400 });
  const linkUrl = body.linkUrl.trim();

  // ---- Who: somebody taking part, for their own box -------------------------
  const seat = await ownSeatOn(db, actor, runId, weekNumber);
  // A week shut to somebody taking part is refused in the one sentence (`shutWeekWords`), everybody else as before.
  if (!seat) return NextResponse.json({ error: (await shutWeekWords(db, actor, runId, weekNumber)) ?? ONLY_TAKING_PART }, { status: 403 });

  // ---- Which box: a Link box of the week as they read it --------------------
  const { week } = await resolveWeekDoc(db, runId, seat.copyGroupId, weekId);
  const box = week && isBlockWeek(week) ? (weekLinkBoxes(week).find((entry) => entry.block.id === boxId)?.block ?? null) : null;
  if (!box) return NextResponse.json({ error: LINK_BOX_NOT_HERE }, { status: 404 });
  const problem = linkBoxProblem(box, linkUrl);
  if (problem) return NextResponse.json({ error: linkProblemWords(problem) }, { status: 400 });

  const id = exerciseResponseId(runId, actor.uid, weekId, boxId);
  const ref = db.collection("courseExerciseResponses").doc(id);
  const now = new Date();
  // When the link was saved, for the echo: now, the last save when nothing changed, or none once emptied.
  const found: { savedAt: Date | null } = { savedAt: now };
  const logged = { runId, uid: actor.uid, weekId, weekNumber, itemKind: "linkBox" as const, itemId: boxId };

  try {
    await db.runTransaction(async (tx) => {
      found.savedAt = now;
      const [snap, standing] = await Promise.all([
        tx.get(ref),
        weekStateIn(tx, db, { runId, uid: actor.uid, weekId, weekNumber, source: seat.source, closesAt: seat.closesAt, staysOpen: seat.staysOpen, now }),
      ]);
      // Only a closed programme refuses: nothing closes at the session.
      assertWeekTakesWork(standing.state);
      const prior = snap.exists ? ((snap.data() ?? {}) as Record<string, unknown>) : null;
      if (prior && (!isLinkBoxResponse(prior) || prior.uid !== actor.uid)) throw new LinkBoxRefusal("That box holds something else.", 409);
      if (prior && (typeof prior.linkUrl === "string" ? prior.linkUrl : "") === linkUrl) {
        found.savedAt = instantOf(prior.updatedAt);
        return;
      }
      // Asked for again: a new version once read is not changed.
      const own = await ownAskIn(tx, db, { runId, uid: actor.uid, weekId, piece: { id: boxId, kind: "linkBox" }, dueAt: standing.due.at, viewer: actor, now });
      if (own.locked) throw new LinkBoxRefusal(READ_SINCE_LOCKED, 409);
      if (!linkUrl) {
        found.savedAt = null;
        if (!prior) return;
        // An emptied box holds nothing, so it is not done: nothing written is nothing stored.
        logWork(tx, db, { ...logged, kind: "cleared" });
        tx.delete(ref);
        return;
      }
      logSave(tx, db, { ...logged, lastSavedAt: prior ? instantOf(prior.updatedAt) : null, now });
      tx.set(ref, {
        runId,
        uid: actor.uid,
        weekId,
        // The number derived from the week's id, as every row of the store stores it.
        weekNumber,
        exerciseId: boxId,
        kind: "linkBox",
        responseType: "link",
        linkUrl,
        // Never reviewed, and never an answer sent: stated so a reader filtering on either finds nothing.
        submittedAt: null,
        reviewStatus: "unreviewed",
        updatedAt: FieldValue.serverTimestamp(),
        // When the box first held a link, kept across every write after (courseworkUse.ts).
        ...firstWrittenFor(prior),
      });
    });
  } catch (err) {
    if (err instanceof LinkBoxRefusal) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof WorkClosedError) return NextResponse.json({ error: closedWords(err.at) }, { status: 409 });
    console.error("[courses link box] save failed", runId, weekId, boxId, err);
    return NextResponse.json({ error: SAVE_FAILED }, { status: 500 });
  }

  const saved = found.savedAt;
  // Echoed from what was written: the box shows what it holds, to its writer.
  const response: ExerciseResponseWire = {
    id,
    weekId,
    weekNumber,
    exerciseId: boxId,
    kind: "linkBox",
    savedAt: linkUrl && saved ? saved.toISOString() : null,
    responseType: "link",
    text: null,
    linkUrl: linkUrl || null,
    submittedAt: null,
    reviewStatus: "unreviewed",
    reviewerName: null,
    reviewerComment: null,
    reviewedAt: null,
  };
  return NextResponse.json({ ok: true, response });
}
