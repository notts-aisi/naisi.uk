import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { getAdminDb } from "@/lib/firebase/admin";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { copyGroupIdFor } from "@/lib/courses/weekCopy";
import { ownAskIn } from "@/lib/courses/askAgain/lock";
import { READ_SINCE_LOCKED } from "@/lib/courses/askAgain/words";
import { placeNoGroupTakesPartIn } from "@/lib/courses/placeNoGroup/door";
import { weekShutToParticipant } from "@/lib/courses/weekOpensRead";
import { notUpYetWords } from "@/lib/courses/memberPageWords";
import { resolveWeekDoc } from "@/lib/courses/groupResolve";
import { isBlockWeek } from "@/lib/courses/weekBlocks/model";
import { weekWrittenAnswers } from "@/lib/courses/weekBlocks/reader";
import { stopsChangeToSent, wordsAgainst } from "@/lib/courses/weekBlocks/wordRule";
import { wordRuleReader } from "@/lib/courses/wordRuleOfRun";
import {
  WRITTEN_ANSWER_LIMITS,
  answerPiece,
  answerWords,
  countTurnsOnRule,
  isWordCountedAnswer,
  readWrittenAnswer,
} from "@/lib/courses/writtenAnswers/model";
import { writtenAnswerWire, type WrittenAnswerWire } from "@/lib/courses/writtenAnswers/wire";
import {
  courseEnrolmentId,
  normalizeCourseEnrolment,
  placementIsShownTo,
} from "@/lib/firestore/courseEnrolments";
import { exerciseResponseId, isReflectionResponse } from "@/lib/firestore/courseExercises";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import {
  ANSWER_NOT_HERE,
  ANSWER_NOT_SAVED,
  ANSWER_SEND_RELOAD,
  ANSWER_SENT_CANNOT_EMPTY,
  ANSWER_TOO_LONG_TO_STORE,
  overLimitWords,
} from "@/lib/courses/writtenAnswerWords";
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
import { holdsAny, sameWords, wordsElsewhere } from "@/lib/courses/weekWork/versions";
import { closedWords } from "@/lib/courses/weekWork/words";
import type { ExerciseResponseWire } from "@/app/api/courses/runs/[runId]/exercises/[exerciseId]/submit/route";

/**
 * A PERSON WRITING THEIR OWN WRITTEN ANSWER: `PUT /api/courses/runs/[runId]/written-answers/[answerId]` with
 * `{ weekId, text }` (an answer of one box) or `{ weekId, boxes }` (an answer
 * in labelled boxes, box id to words). The box saves as they type; this route
 * is the only writer of what they wrote. It is sent by its own Send
 * (`./send`), or by the week's old Submit, never here: a body still asking
 * to send comes from a page opened before weeks were submitted, and is told
 * to reload.
 *
 * WHO MAY WRITE, always their OWN answer (the row's id is built from the
 * caller's own uid; nothing here can address anybody else's): somebody taking
 * part, an active learner enrolment on the run, told its group by Publish,
 * on an account in standing; or a facilitator of a live group of the run, as
 * themselves (Zach, Mon 26 Oct: facilitators take part too, and their own
 * answer is the lead's and admins' to give feedback on). Nobody writes on
 * anybody else's behalf: not a facilitator, not the lead, not an admin.
 *
 * WHICH ANSWER: the Written answer block of that id on the week as this
 * person reads it, their group's own copy when it has one (the reflection
 * route's choice), found by the one reader of a week's content. A week
 * written before blocks has none here: its exercises keep their own route.
 *
 * THE WEEK STAYS OPEN (`src/lib/courses/weekWork/`): nothing closes at the
 * session or at a send. A write is refused (409) only once the programme has
 * closed, asked inside the transaction that writes, with when it closed. An
 * answer already sent saves as they type ("Change my answer"), each change
 * stamping `editedAt`; its readers go on reading it as last sent until it is
 * sent again (or the session starts). It can no longer be emptied. On a
 * combined form's course it is held to its word range's top, which is a
 * limit there (the guides: "Word limits are limits, not targets"); on an
 * intake's course typing always saves, over the most or under the fewest
 * (`weekBlocks/wordRule.ts`, `wordRuleOfRun`). While it is a draft its length
 * is checked only when it is sent.
 *
 * EARLIER VERSIONS (`src/lib/courses/weekWork/versions.ts`): the first change
 * after the session started, after a send before it, or after feedback or a
 * rating keeps the words it replaces on the row, in the same write. An unsent
 * answer emptied when a version is owed keeps its row, empty, for that
 * version. A save that changes nothing writes nothing.
 *
 * A BLOCK THAT CHANGED UNDER THE WORDS. A paste or a restore of the week can
 * turn an answer of one box into labelled boxes or back, drop a labelled
 * box, or bring labelled boxes back under new ids, after people have written
 * in it. Their words stay where they were until they next save, and that
 * save writes only where the block asks now. So when the row holds words
 * anywhere else (`wordsElsewhere`: the one box while it asks for boxes, any
 * box while it asks for one, a box id it no longer has), the save keeps the
 * row's words as an earlier version (`shape`) in the same write, an emptied
 * box included, and only then takes those places off: each place goes only
 * when it holds no words or the version this write keeps holds them. No
 * empty map is ever written over boxes, and the row is never deleted while
 * it holds words nobody has kept. Such a version is the last to go at the
 * cap on earlier versions (12 of them, or 120,000 characters between them),
 * reached only after many such changes on one answer, fewer for very long
 * answers. Their writer sees the
 * words above the box (`keptShapes` on the wire); who else reads an earlier
 * version is unchanged.
 *
 * THE LOG: the first save of a writing spell, and an emptied answer, go in
 * the work log (`courseWorkLog`).
 *
 * Counted in words by the course's rule (`writtenWords`), stored with `words`:
 * on an intake's course a run holding a letter or a digit, on every other
 * course any run that is not white space, as always. Words that hold no
 * letter or digit are kept, counted as none. Plain text, drawn as text nodes.
 *
 * ASKED FOR AGAIN (`src/lib/courses/askAgain/`): the first change after
 * somebody on the team asked for the answer again keeps the version asked
 * about, and once a new version sent after the latest ask has been read, a
 * change is refused (409, "This has been read since you sent your new
 * version, so it can’t be changed now.").
 */

/** The run's groups read for who facilitates: the overview route's own bound. */
const MAX_GROUPS = 50;
/** Week doc ids are "w01".."w60" (`weekDocId`). */
const WEEK_ID = /^w(\d{2})$/;
const MAX_WEEK_NUMBER = 60;

/** Whether a stored field holds any words: an answer's text, or any box of its boxes. */
function holdsWords(value: unknown): boolean {
  if (typeof value === "string") return value.trim() !== "";
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value as Record<string, unknown>).some((words) => typeof words === "string" && words.trim() !== "");
}

/** A row's stored boxes, box id to words, or none. */
function storedBoxesOf(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** `boxes` without `ids`. */
function withoutIds(boxes: Record<string, unknown>, ids: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(boxes).filter(([boxId]) => !ids.includes(boxId)));
}

/** Thrown out of the transaction to refuse with a status. */
class AnswerError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function PUT(
  req: Request,
  ctx: { params: Promise<{ runId: string; answerId: string }> },
) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { runId, answerId } = await ctx.params;
  if (!isAddressableId(runId) || !isAddressableId(answerId)) {
    return NextResponse.json({ error: ANSWER_NOT_HERE }, { status: 404 });
  }

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  // ---- The body, before any document is read --------------------------------
  let body: { weekId?: unknown; text?: unknown; boxes?: unknown; send?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Send the week and what you wrote." }, { status: 400 });
  }
  const weekId = typeof body.weekId === "string" ? body.weekId : "";
  const match = WEEK_ID.exec(weekId);
  const weekNumber = match ? Number(match[1]) : 0;
  if (weekNumber < 1 || weekNumber > MAX_WEEK_NUMBER) {
    return NextResponse.json({ error: 'Say which week the answer is on, like "w03".' }, { status: 400 });
  }
  // Sending is submitting the week now: a page that still asks to send is one opened before that.
  if (body.send !== undefined && body.send !== false) {
    return NextResponse.json({ error: ANSWER_SEND_RELOAD }, { status: 400 });
  }
  const sentText = body.text !== undefined;
  const sentBoxes = body.boxes !== undefined;
  if (sentText === sentBoxes) {
    return NextResponse.json({ error: "Send what you wrote: the answer as text, or its boxes." }, { status: 400 });
  }
  let text = "";
  let boxes: Record<string, string> | null = null;
  if (sentText) {
    if (typeof body.text !== "string") return NextResponse.json({ error: "Send what you wrote as text." }, { status: 400 });
    text = body.text.trim();
    if (text.length > WRITTEN_ANSWER_LIMITS.maxChars) return NextResponse.json({ error: ANSWER_TOO_LONG_TO_STORE }, { status: 400 });
  } else {
    if (!body.boxes || typeof body.boxes !== "object" || Array.isArray(body.boxes)) {
      return NextResponse.json({ error: "Send the boxes as each box's id and what is in it." }, { status: 400 });
    }
    boxes = {};
    let total = 0;
    for (const [id, value] of Object.entries(body.boxes as Record<string, unknown>)) {
      if (!isAddressableId(id) || typeof value !== "string") {
        return NextResponse.json({ error: "Send each box as its id and what is in it, as text." }, { status: 400 });
      }
      const trimmed = value.trim();
      if (trimmed.length > WRITTEN_ANSWER_LIMITS.boxChars) return NextResponse.json({ error: ANSWER_TOO_LONG_TO_STORE }, { status: 400 });
      total += trimmed.length;
      if (trimmed) boxes[id] = trimmed;
    }
    if (total > WRITTEN_ANSWER_LIMITS.maxChars) return NextResponse.json({ error: ANSWER_TOO_LONG_TO_STORE }, { status: 400 });
  }

  // ---- Who may write: their own answer, on a run they take part in ----------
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
      { error: (await shutWeekWords(db, actor, runId, weekNumber)) ?? "Only somebody taking part in this programme can write its written answers." },
      { status: 403 },
    );
  }

  // Somebody told their group, on a course of a per-course term: a week shut to them (the one function) takes nothing.
  if (takesPart && facilitates.length === 0 && (await weekShutToParticipant(db, runId, weekNumber))) {
    return NextResponse.json({ error: notUpYetWords(weekNumber) }, { status: 403 });
  }

  // ---- Which answer: a written answer of the week as this person reads it ---
  const ownGroup =
    (takesPart && enrolment?.groupId ? (liveGroups.find((g) => g.id === enrolment.groupId) ?? null) : null) ??
    (facilitates.length === 1 ? facilitates[0] : null);
  // The copy of the week: the group their place belonged to in THIS week
  // (`copyGroupIdFor`), so somebody moved mid-term works in the copy they
  // saw, whether or not that group still meets.
  const copyGroupId =
    takesPart && enrolment?.groupId ? copyGroupIdFor(enrolment, weekNumber, ownGroup?.id ?? null) : (ownGroup?.id ?? null);
  const { week } = await resolveWeekDoc(db, runId, copyGroupId, weekId);
  const answer = week && isBlockWeek(week) ? (weekWrittenAnswers(week).find((candidate) => candidate.id === answerId) ?? null) : null;
  if (!answer) return NextResponse.json({ error: ANSWER_NOT_HERE }, { status: 404 });
  // The answer's shape is the block's: boxes for an answer in boxes, one box otherwise.
  if (answer.boxes.length > 0) {
    if (!boxes) return NextResponse.json({ error: "This answer is written in its boxes: send each box." }, { status: 400 });
    const known = new Set(answer.boxes.map((box) => box.id));
    if (Object.keys(boxes).some((id) => !known.has(id))) {
      return NextResponse.json({ error: "One of those boxes isn’t on this answer any more. Reload the page." }, { status: 400 });
    }
  } else if (boxes) {
    return NextResponse.json({ error: "This answer is one box: send it as text." }, { status: 400 });
  }
  // Its words by the course's rule (`writtenWords`), the rule read only when it decides the count: the two rules
  // count these words differently. Ordinary prose counts the same under both, so most saves read nothing more.
  const rule = wordRuleReader(db, runId);
  const words = answerWords(text, boxes, countTurnsOnRule(text, boxes) ? await rule.count() : "combined");
  // Nothing written, whatever the count: words that hold no letter or digit count as none on an intake's course,
  // and are kept all the same. Under the combined form's count these are the same test, as they always were.
  const nothingWritten = boxes ? Object.keys(boxes).length === 0 : text === "";
  // Where the block asks for words now: its labelled boxes' ids, none for an answer of one box.
  const asked = answer.boxes.map((box) => box.id);
  // A change to an answer already sent, over its most, is not saved on a combined form's course; on an
  // intake's it is. The course's rule is read for a count over the most, the one case it decides here.
  const stand = wordsAgainst(words, answer.words);
  let overStopsChange = false;
  if (stand.kind === "over") {
    try {
      overStopsChange = stopsChangeToSent(stand, await rule.held());
    } catch (err) {
      console.error("[courses written answer] word rule unread", runId, weekId, answerId, err);
      return NextResponse.json({ error: ANSWER_NOT_SAVED }, { status: 500 });
    }
  }

  const id = exerciseResponseId(runId, actor.uid, weekId, answerId);
  const ref = db.collection("courseExerciseResponses").doc(id);
  // Whose sessions lock this week for them: their own placement's group, or the groups they facilitate.
  const source = ownSessionSource(run, liveGroups, actor.uid, takesPart ? enrolment : null);
  // The run's close for work, by the kind of course it is (`workCloseOf`): none on a course of a per-course term.
  const { closesAt, staysOpen } = run ? await workCloseFor(db, run, liveGroups) : { closesAt: null, staysOpen: false };
  const clock = new Date();
  const logged = { runId, uid: actor.uid, weekId, weekNumber, itemKind: "writtenAnswer" as const, itemId: answerId };

  let stored: Record<string, unknown> | null;
  try {
    stored = await db.runTransaction(async (tx) => {
      const [snap, week] = await Promise.all([
        tx.get(ref),
        weekStateIn(tx, db, { runId, uid: actor.uid, weekId, weekNumber, source, closesAt, staysOpen, now: clock }),
      ]);
      // Only a closed programme refuses: nothing closes at the session or at a send.
      assertWeekTakesWork(week.state);
      const prior = snap.exists ? ((snap.data() ?? {}) as Record<string, unknown>) : null;
      // A reflection's row, or an answer counted some other way, is never written
      // over: every row this route writes carries its count of words.
      if (prior && (isReflectionResponse(prior) || !isWordCountedAnswer(prior))) {
        throw new AnswerError("That box holds something else. Reload the page.", 409);
      }
      const record = prior ? readWrittenAnswer(prior) : null;
      const alreadySent = record?.firstSentAt != null;
      // A save that changes nothing writes nothing: the words' last save stays their version's mark.
      if (record && sameWords(record, { text, boxes, words })) return prior;
      // Asked for again: a new version once read is not changed, and the first change after an ask keeps the version asked about.
      const own = await ownAskIn(tx, db, { runId, uid: actor.uid, weekId, piece: { id: answerId, kind: "answer" }, dueAt: week.due.at, viewer: actor, now: clock });
      if (own.locked) throw new AnswerError(READ_SINCE_LOCKED, 409);
      // The first change across a line keeps the words it replaces, and so does the first while words sit where the block no longer asks.
      const kept = versionsToKeep({ prior: record ? answerPiece(record) : null, itemId: answerId, standing: week, now: clock, asked, askedAbout: own.askedAbout });
      const keptList = kept?.list ?? record?.earlierVersions ?? [];
      // A place on the row goes only when nothing in it is lost: it holds no words, or the version this write keeps holds them.
      const version = kept ? kept.list[kept.list.length - 1] : null;
      const goes = (stored: unknown, inVersion: string | undefined) => !holdsWords(stored) || inVersion === stored;
      const storedBoxes = storedBoxesOf(prior?.boxes);
      const textGoes = prior !== null && "text" in prior && goes(prior.text, version && !version.boxes ? version.text : undefined);
      const boxIdsGo = Object.keys(storedBoxes).filter((boxId) => goes(storedBoxes[boxId], version?.boxes?.[boxId]));
      // The boxes the block no longer has, each taken off once its words are kept; for an answer of one box, all of them.
      const goneIds = boxIdsGo.filter((boxId) => !asked.includes(boxId));
      const boxesGo = prior !== null && "boxes" in prior && boxIdsGo.length === Object.keys(storedBoxes).length;
      const heldElsewhere = prior !== null && holdsAny(wordsElsewhere(prior, asked));

      if (nothingWritten) {
        if (alreadySent) throw new AnswerError(ANSWER_SENT_CANNOT_EMPTY, 400);
        if (!prior) return null;
        logWork(tx, db, { ...logged, kind: "cleared" });
        // Nothing written is nothing stored, unless an earlier version is kept on the row, or words sit where nothing could keep them.
        if (keptList.length === 0 && !heldElsewhere) {
          tx.delete(ref);
          return null;
        }
        const emptied: Record<string, unknown> = {
          words: 0,
          earlierVersions: storedEarlierVersions(keptList),
          updatedAt: FieldValue.serverTimestamp(),
        };
        // Their own boxes emptied, and the boxes the block no longer has once kept: each by its id, never an empty map.
        const emptiedIds = boxes ? Object.keys(storedBoxes).filter((boxId) => asked.includes(boxId) || goneIds.includes(boxId)) : [];
        if (emptiedIds.length > 0) emptied.boxes = Object.fromEntries(emptiedIds.map((boxId) => [boxId, FieldValue.delete()]));
        if (!boxes) emptied.text = "";
        if (boxes && textGoes) emptied.text = FieldValue.delete();
        if (!boxes && boxesGo) emptied.boxes = FieldValue.delete();
        tx.set(ref, emptied, { merge: true });
        const after: Record<string, unknown> = { ...prior, ...emptied, updatedAt: new Date() };
        if ("boxes" in prior) after.boxes = withoutIds(storedBoxes, emptiedIds);
        if (boxes && textGoes) delete after.text;
        if (!boxes && boxesGo) delete after.boxes;
        return after;
      }
      // On a combined form's course the top of the range is a limit for what was sent, and for every change to it after.
      if (alreadySent && overStopsChange && stand.kind === "over") {
        throw new AnswerError(overLimitWords(words, stand.most, true), 400);
      }
      logSave(tx, db, { ...logged, lastSavedAt: prior ? instantOf(prior.updatedAt) : null, now: clock });

      const now = new Date();
      const write: Record<string, unknown> = {
        runId,
        uid: actor.uid,
        weekId,
        // The number derived from the week's id, as every answer stores it.
        weekNumber,
        exerciseId: answerId,
        responseType: "text",
        words,
        // Stated, never used for a written answer: summer's verdicts keep their meaning.
        reviewStatus: "unreviewed",
        updatedAt: FieldValue.serverTimestamp(),
      };
      // Only where the block asks: the other field, and each box it no longer has, go once nothing in them is lost.
      if (boxes) {
        write.boxes = { ...boxes, ...Object.fromEntries(goneIds.map((boxId) => [boxId, FieldValue.delete()])) };
        if (textGoes) write.text = FieldValue.delete();
      } else {
        write.text = text;
        if (boxesGo) write.boxes = FieldValue.delete();
      }
      if (kept) write.earlierVersions = storedEarlierVersions(kept.list);
      if (alreadySent) {
        write.editedAt = FieldValue.serverTimestamp();
      } else if (!prior) {
        write.submittedAt = null;
      }
      // When the row was first written, stamped once on a new row (the merge
      // keeps it after): an answer counts outside its programme only when it
      // was written entirely after its writer agreed to privacy v13
      // (courseworkUse.ts).
      if (!prior) Object.assign(write, firstWrittenFor(null));
      tx.set(ref, write, { merge: true });
      // What the row holds once written, for the echo: the stamps are this moment's.
      const after: Record<string, unknown> = { ...(prior ?? {}), ...write, updatedAt: now };
      if (boxes) after.boxes = { ...withoutIds(storedBoxes, goneIds), ...boxes };
      if (boxes && textGoes) delete after.text;
      if (!boxes && boxesGo) delete after.boxes;
      if (write.editedAt) after.editedAt = now;
      if (kept) after.earlierVersions = kept.list;
      if (!alreadySent && !prior) after.submittedAt = null;
      return after;
    });
  } catch (err) {
    if (err instanceof AnswerError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof WorkClosedError) return NextResponse.json({ error: closedWords(err.at) }, { status: 409 });
    console.error("[courses written answer] write failed", runId, weekId, answerId, err);
    return NextResponse.json({ error: ANSWER_NOT_SAVED }, { status: 500 });
  }

  const written: WrittenAnswerWire | null = stored ? writtenAnswerWire(readWrittenAnswer(stored), new Map()) : null;
  const response: ExerciseResponseWire = {
    id,
    weekId,
    weekNumber,
    exerciseId: answerId,
    responseType: "text",
    text: stored && !boxes ? text || null : null,
    linkUrl: null,
    submittedAt: written?.firstSentAt ?? null,
    reviewStatus: "unreviewed",
    reviewerName: null,
    reviewerComment: null,
    reviewedAt: null,
    written: written ?? undefined,
  };
  return NextResponse.json({ ok: true, response });
}
