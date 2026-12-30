import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { getAdminDb } from "@/lib/firebase/admin";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { copyGroupIdFor } from "@/lib/courses/weekCopy";
import { placeNoGroupTakesPartIn } from "@/lib/courses/placeNoGroup/door";
import { weekShutToParticipant } from "@/lib/courses/weekOpensRead";
import { notUpYetWords } from "@/lib/courses/memberPageWords";
import { resolveWeekDoc } from "@/lib/courses/groupResolve";
import { weekFillInBoxes } from "@/lib/courses/weekBlocks/reader";
import { isBlockWeek } from "@/lib/courses/weekBlocks/model";
import {
  courseEnrolmentId,
  normalizeCourseEnrolment,
  placementIsShownTo,
} from "@/lib/firestore/courseEnrolments";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import {
  FILL_IN_MAX_CHARS,
  exerciseResponseId,
  isFillInResponse,
} from "@/lib/firestore/courseExercises";
import { firstWrittenFor } from "@/lib/legal/courseworkUseStamp";
import { instantOf } from "@/lib/courses/writtenAnswers/model";
import {
  WorkClosedError,
  assertWeekTakesWork,
  logSave,
  logWork,
  ownSessionSource,
  readRunForWork,
  storedEarlierVersions,
  versionsToKeep,
  weekStateIn,
  shutWeekWords,
} from "@/lib/courses/weekWork/own";
import { workCloseFor } from "@/lib/courses/weekWork/closeFor";
import { readPieceFacts } from "@/lib/courses/weekWork/versions";
import { closedWords } from "@/lib/courses/weekWork/words";
import type { ExerciseResponseWire } from "@/app/api/courses/runs/[runId]/exercises/[exerciseId]/submit/route";

/**
 * A PERSON WRITING IN ONE FILL-IN BOX (week 6's action
 * plan): the box saves as they type, and this route is the only writer of a
 * fill-in box.
 *
 * WHERE IT IS STORED. In `courseExerciseResponses`, as a row of its own kind
 * (`kind: "fillIn"`, see `courseExercises.ts`): addressed by
 * `exerciseResponseId(runId, uid, weekId, boxId)`, readable by its writer
 * (and by admins, as every row of that store is) and by nobody else from a
 * browser, written only by routes, and deleted with the account and in the
 * run's destroy, like every row of the store. A fill-in box is NEVER reviewed
 * and never sent: this route stores no `submittedAt`, no verdict and no
 * feedback, and the readers that review, queue or count answers leave it out
 * (`isOwnBoxResponse`).
 *
 * WHO MAY WRITE, always their OWN box (the row's id is built from the
 * caller's own uid; nothing here can address anybody else's). The same people
 * as a reflection box's (`../../reflections/[promptId]/route.ts`; keep the two
 * the same):
 *  - somebody taking part: an ACTIVE learner enrolment on this run, told its
 *    group by Publish, on an account in standing;
 *  - a facilitator of a live group of this run, as themselves (Zach, Mon 26
 *    Oct: facilitators are fellows). Their own boxes are read by the
 *    programme's lead and admins only, never by their co-facilitators
 *    (`../route.ts`, the one reader of somebody else's).
 * Nobody writes on anybody else's behalf: not the lead, not an admin.
 *
 * WHICH BOX. The box must be one of the fill-in boxes of the week as this
 * person reads it: their own group's copy of the week when it has one (a
 * learner's placement, or the one group a facilitator holds, the overview
 * route's own choice), the run's otherwise (`resolveWeekDoc`), found by the
 * one reader of a week's content (`weekFillInBoxes`). A week written before
 * blocks has none. An id that is a reflection prompt's, a written answer's,
 * or anything else's, is refused, so this route can never write over another
 * kind of row, and a row that already holds one is refused again inside the
 * transaction.
 *
 * AN EMPTIED BOX deletes the row: nothing written is nothing stored, and the
 * count ("every box has something in it") reads the same either way. Unless
 * an earlier version is kept on the row: then the row stays, empty, with
 * `emptiedAt`, and reads as nothing written (`boxIsWritten`).
 *
 * THE WEEK STAYS OPEN (`src/lib/courses/weekWork/`), as the reflection route
 * says: refused only once the programme has closed, asked inside the
 * transaction that writes; the first change after the session keeps the
 * words it replaces on the row. The first save of a writing spell, and an
 * emptied box, go in the work log.
 *
 * What a person writes is plain text, stored as typed (ends trimmed) and
 * drawn as text nodes only.
 */

/** The run's groups read for who facilitates: the overview route's own bound. */
const MAX_GROUPS = 50;

/** Week doc ids are "w01".."w60" (`weekDocId`). */
const WEEK_ID = /^w(\d{2})$/;
/** The rules' and the plan's bound on a week number. */
const MAX_WEEK_NUMBER = 60;

/** Thrown out of the transaction to refuse with a status. */
class FillInError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function PUT(
  req: Request,
  ctx: { params: Promise<{ runId: string; boxId: string }> },
) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { runId, boxId } = await ctx.params;
  if (!isAddressableId(runId) || !isAddressableId(boxId)) {
    return NextResponse.json({ error: "That box isn’t on this programme." }, { status: 404 });
  }

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  // ---- The body, before any document is read --------------------------------
  let body: { weekId?: unknown; text?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Send the week and what you wrote." }, { status: 400 });
  }
  const weekId = typeof body.weekId === "string" ? body.weekId : "";
  const match = WEEK_ID.exec(weekId);
  const weekNumber = match ? Number(match[1]) : 0;
  if (weekNumber < 1 || weekNumber > MAX_WEEK_NUMBER) {
    return NextResponse.json({ error: 'Say which week the box is on, like "w06".' }, { status: 400 });
  }
  if (typeof body.text !== "string") {
    return NextResponse.json({ error: "Send what you wrote as text." }, { status: 400 });
  }
  const text = body.text.trim();
  if (text.length > FILL_IN_MAX_CHARS) {
    return NextResponse.json(
      { error: `That’s too long for one box: keep it under ${FILL_IN_MAX_CHARS} characters.` },
      { status: 400 },
    );
  }

  // ---- Who may write: their own box, on a run they take part in -------------
  // The enrolment is addressed (one read, nobody else's), the run's groups
  // are one equality on the run, as the overview route reads them.
  const [enrolSnap, groupSnap, run] = await Promise.all([
    db.collection("courseEnrolments").doc(courseEnrolmentId(runId, actor.uid)).get(),
    db.collection("courseGroups").where("runId", "==", runId).limit(MAX_GROUPS).get(),
    readRunForWork(db, runId),
  ]);
  const enrolment = enrolSnap.exists ? normalizeCourseEnrolment(enrolSnap.id, enrolSnap.data() ?? {}) : null;
  const takesPart =
    enrolment !== null &&
    enrolment.status === "active" &&
    enrolment.role === "learner" &&
    // The enrolment row is an authority written for an approved account, so
    // that account's standing is asked again here.
    isNamedWithStanding(actor, "courseEnrolments.uid", enrolment.uid) &&
    // A placement Publish has not told its owner about opens nothing yet.
    placementIsShownTo(enrolment, { isAdmin: actor.role === "admin" });
  // Archived groups staff nobody, as everywhere else.
  const liveGroups = groupSnap.docs.map((d) => normalizeCourseGroup(d.id, d.data() ?? {})).filter((g) => !g.archived);
  const facilitates = liveGroups.filter((g) => isNamedWithStanding(actor, "courseGroups.facilitatorUids", g.facilitatorUids));
  // A place and no group yet, on a course of a per-course term: through its
  // door, in a week open to them, in the run's own week (they have no group).
  const placeNoGroup = !takesPart && facilitates.length === 0 && (await placeNoGroupTakesPartIn(db, actor, runId, weekNumber));
  if (!takesPart && facilitates.length === 0 && !placeNoGroup) {
    return NextResponse.json(
      // A week shut to somebody taking part is refused in the one sentence (`shutWeekWords`), everybody else as before.
      { error: (await shutWeekWords(db, actor, runId, weekNumber)) ?? "Only somebody taking part in this programme can write in its boxes." },
      { status: 403 },
    );
  }

  // Somebody told their group, on a course of a per-course term: a week shut to them (the one function) takes nothing.
  if (takesPart && facilitates.length === 0 && (await weekShutToParticipant(db, runId, weekNumber))) {
    return NextResponse.json({ error: notUpYetWords(weekNumber) }, { status: 403 });
  }

  // ---- Which box: a fill-in box of the week as this person reads it ---------
  // Their own group: their placement, or else the one group they facilitate
  // (the overview's `ownGroup`); somebody holding two groups reads the run's.
  const ownGroup =
    (takesPart && enrolment?.groupId ? (liveGroups.find((g) => g.id === enrolment.groupId) ?? null) : null) ??
    (facilitates.length === 1 ? facilitates[0] : null);
  // The copy of the week: the group their place belonged to in THIS week
  // (`copyGroupIdFor`), so somebody moved mid-term works in the copy they
  // saw, whether or not that group still meets.
  const copyGroupId =
    takesPart && enrolment?.groupId ? copyGroupIdFor(enrolment, weekNumber, ownGroup?.id ?? null) : (ownGroup?.id ?? null);
  const { week } = await resolveWeekDoc(db, runId, copyGroupId, weekId);
  if (!week || !isBlockWeek(week) || !weekFillInBoxes(week).some((box) => box.id === boxId)) {
    return NextResponse.json({ error: "That box isn’t on this week any more. Reload the page." }, { status: 404 });
  }

  const id = exerciseResponseId(runId, actor.uid, weekId, boxId);
  const ref = db.collection("courseExerciseResponses").doc(id);
  // Whose sessions lock this week for them: their own placement's group, or the groups they facilitate.
  const source = ownSessionSource(run, liveGroups, actor.uid, takesPart ? enrolment : null);
  // The run's close for work, by the kind of course it is (`workCloseOf`): none on a course of a per-course term.
  const { closesAt, staysOpen } = run ? await workCloseFor(db, run, liveGroups) : { closesAt: null, staysOpen: false };
  const now = new Date();
  // When the words the box now holds were saved, for the writer's page: now, or, when nothing changed, their last save.
  let savedAt: Date | null = now;
  const logged = { runId, uid: actor.uid, weekId, weekNumber, itemKind: "fillIn" as const, itemId: boxId };

  try {
    await db.runTransaction(async (tx) => {
      const [snap, week] = await Promise.all([
        tx.get(ref),
        weekStateIn(tx, db, { runId, uid: actor.uid, weekId, weekNumber, source, closesAt, staysOpen, now }),
      ]);
      // Only a closed programme refuses: nothing closes at the session.
      assertWeekTakesWork(week.state);
      // A row of any other kind is never written over, whatever its id says.
      if (snap.exists && !isFillInResponse(snap.data() ?? {})) {
        throw new FillInError("That box holds something else, not what you fill in here.", 409);
      }
      const prior = snap.exists ? ((snap.data() ?? {}) as Record<string, unknown>) : null;
      const priorFacts = prior ? readPieceFacts(prior) : null;
      // A save that changes nothing writes nothing: the words' last save stays their version's mark.
      if (prior && (typeof prior.text === "string" ? prior.text : "") === text) {
        savedAt = priorFacts?.savedAt ?? null;
        return;
      }
      // The first change after the session keeps the words it replaces.
      const kept = versionsToKeep({ prior: priorFacts, itemId: boxId, standing: week, now });
      const keptList = kept?.list ?? priorFacts?.earlierVersions ?? [];
      if (!text) {
        if (!prior) return;
        logWork(tx, db, { ...logged, kind: "cleared" });
        // Nothing written is nothing stored, unless an earlier version is kept on the row: then the
        // row stays, empty, and reads as nothing written (`boxIsWritten`).
        if (keptList.length === 0) {
          tx.delete(ref);
          return;
        }
        tx.set(
          ref,
          {
            text: "",
            emptiedAt: FieldValue.serverTimestamp(),
            earlierVersions: storedEarlierVersions(keptList),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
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
        kind: "fillIn",
        responseType: "text",
        text,
        // Never sent, never reviewed: stated so a reader filtering on either
        // finds a fill-in box where it expects nothing.
        submittedAt: null,
        reviewStatus: "unreviewed",
        updatedAt: FieldValue.serverTimestamp(),
        // The earlier versions kept on the row go on with it (a whole write would drop them).
        ...(keptList.length > 0 ? { earlierVersions: storedEarlierVersions(keptList) } : {}),
        // When the row was first written, kept across every write after: a
        // box counts outside its programme only when it was written entirely
        // after its writer agreed to privacy v13 (courseworkUse.ts).
        ...firstWrittenFor(snap.exists ? (snap.data() ?? {}) : null),
      });
    });
  } catch (err) {
    if (err instanceof FillInError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof WorkClosedError) return NextResponse.json({ error: closedWords(err.at) }, { status: 409 });
    console.error("[courses fill-in box] write failed", runId, weekId, boxId, err);
    return NextResponse.json({ error: "Couldn’t save that just now. It tries again as you type." }, { status: 500 });
  }

  // Echoed from what was written: the box shows what it holds.
  const response: ExerciseResponseWire = {
    id,
    weekId,
    weekNumber,
    exerciseId: boxId,
    kind: "fillIn",
    // When its words were last saved, which the writer's week page tells against their session (`savedLineWords`).
    savedAt: text && savedAt ? savedAt.toISOString() : null,
    responseType: "text",
    text: text || null,
    linkUrl: null,
    submittedAt: null,
    reviewStatus: "unreviewed",
    reviewerName: null,
    reviewerComment: null,
    reviewedAt: null,
  };
  return NextResponse.json({ ok: true, response });
}
