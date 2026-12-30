import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import type { DocumentReference, DocumentSnapshot } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { doesTrackLeadWork, runStaffingOf } from "@/lib/courses/runStaffing";
import { canApproveCourse } from "@/lib/firestore/users";
import { asUidList } from "@/lib/firestore/events";
import {
  COURSE_FIELD_LIMITS,
  normalizeCourseWeek,
  sanitizeWeekPlan,
  type CourseWeekDoc,
} from "@/lib/firestore/courses";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { weekBlocksField } from "@/lib/courses/weekBlocks/model";
import { RUN_GUIDE_FIELDS, runGuideFields } from "@/lib/courses/guide/model";
import { runStarted } from "@/lib/courses/olderEditor/runStarted";
import { firstWeekMet } from "@/lib/courses/olderEditor/weekInUse";
import { COPY_CANT_REPLACE, weekStaysPublishedWords } from "@/lib/courses/olderEditor/words";
import { isAddressableId } from "@/lib/addressableId";
import { weekGuidesRefusal } from "@/lib/courses/weekGuideRefusal";
import { copiedWeeksWordRefusal } from "@/lib/courses/wordRuleOfRun";

/**
 * Copy-forward: clone one run's `weeks` subcollection into another run of the
 * SAME course.
 *
 * ## Where this sits now (updated in V2-2 — the old rule here was abandoned)
 *
 * This comment used to argue that there was deliberately NO curriculum
 * template collection, and that a course's most recent run WAS the master
 * copy. That is no longer the design and must not be read as guidance:
 * `courseTemplates` exists (v2 decision 2) as append-only frozen SNAPSHOTS —
 * a saved iteration is what a finished cohort was actually taught, and it
 * cannot be edited afterwards, which is exactly the property a live run
 * cannot offer. `POST /api/courses/runs/[runId]/apply-template` is the
 * template-shaped counterpart of this route.
 *
 * Copy-forward SURVIVES alongside it, deliberately, because the two answer
 * different questions:
 *
 *  - a TEMPLATE answers "start next year from the version we agreed was
 *    finished", and carries its retrospective evidence with it;
 *  - THIS ROUTE answers "start from what that other delivery has right now",
 *    which is what an author wants mid-term, between snapshots, or when the
 *    run worth copying was never frozen.
 *
 * The old objection — a third place curriculum can live — is answered by
 * making every copy go through ONE id-preserving shape
 * (`templateWeekFields()`, which both directions of the snapshot copy and the
 * apply route also use) rather than by refusing to have a second place. Note
 * the one real difference in behaviour: `apply-template` REMOVES target weeks
 * its snapshot has no counterpart for; this route only skips or overwrites.
 * Both refuse to REPLACE a week once anybody has started the run (any
 * `courseProgress` or `courseExerciseResponses` row with its id,
 * `runStarted`): overwriting weeks people have ticked and answered would
 * leave their rows pointing at items the copy may not hold. Counted inside
 * the same transaction as the writes, so a tick racing the copy is either
 * counted (and the copy refused) or lands on the new weeks. Copying into
 * weeks the run does not have yet is never refused for it. Both also refuse
 * to take back a published week whose session has ended for a live group
 * (`firstWeekMet`, the judgement the unpublish route makes), here when the
 * source's copy of the week is not published, asked in the same transaction
 * and answered with that route's sentence. A week that stays published, or
 * was not published, copies as before.
 *
 * WHO, decided before either run is read for anything else: an approver on
 * the session; anybody else on the TARGET run's own track leads and the
 * programme that names it (`runStaffingOf`), with one 403 whether or not
 * the target run, or the run copied from, is there.
 *
 * Two properties make this route safe to press twice:
 *
 *  - **Id-preserving.** Week doc ids ("w01".."w60") are copied verbatim, and so
 *    is every `material.id` / `exercise.id` / `checklist.id` inside them.
 *    Member progress is keyed on those ids — `courseProgress/{runId}__{uid}__
 *    {itemId}` and `courseExerciseResponses/{runId}__{uid}__{weekId}__
 *    {exerciseId}` — so a copy that re-minted ids would silently orphan every
 *    check-off and submission on a re-run of the same material. Nothing here
 *    may generate an id.
 *  - **Idempotent.** A week id that already exists in the target is skipped
 *    unless the caller asks to overwrite, so re-running the copy after
 *    authoring three weeks by hand doesn't wipe them.
 *
 * The programme's guide travels with its weeks: the source run's Start here
 * and Glossary (`runGuideFields`, the one copy of them) go onto the target
 * run on the same terms, each kept when the target already has its own
 * unless the caller asks to overwrite.
 */

/**
 * Writes per batch. Firestore's hard limit is 500; 300 leaves headroom and a
 * run can hold at most 60 weeks (`maxWeekPlanEntries`), so in practice this
 * commits once — the chunking is here so a future longer-form course can't
 * turn into a 500-write failure.
 */
const MAX_DOCS_PER_BATCH = 300;

type WeekWrite = { ref: DocumentReference; data: Record<string, unknown> };

/** Thrown out of the transaction to refuse a replace with a status. */
class CloneRefusal extends Error {
  constructor(
    message: string,
    public status: number,
    /** Keys merged into the answer beside `error`. */
    public detail: Record<string, unknown>,
  ) {
    super(message);
  }
}

export async function POST(
  req: Request,
  ctx: { params: Promise<{ runId: string }> },
) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { runId } = await ctx.params;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  let body: { fromRunId?: unknown; overwrite?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const fromRunId = typeof body.fromRunId === "string" ? body.fromRunId.trim() : "";
  if (!fromRunId) {
    return NextResponse.json({ error: "Choose a run to copy from." }, { status: 400 });
  }
  if (fromRunId === runId) {
    return NextResponse.json(
      { error: "That's this run — pick a different one to copy from." },
      { status: 400 },
    );
  }
  const overwrite = body.overwrite === true;

  const runsCol = db.collection("courseRuns");

  // The gate. An approver needs nothing read. Anybody else is decided on the
  // TARGET run's track leads and on the forms for the lead of the programme
  // that names it (`runStaffingOf`): the people who own this run's
  // curriculum, with one answer for a run that is not there. Authority over
  // the source run isn't required separately because of the same-course
  // check below: a track lead can only ever pull content out of a run of the
  // course they already lead.
  let gatedTarget: DocumentSnapshot | null = null;
  if (!canApproveCourse(actor)) {
    gatedTarget = isAddressableId(runId) ? await runsCol.doc(runId).get() : null;
    const data = gatedTarget?.exists ? (gatedTarget.data() ?? {}) : null;
    const staffing = data !== null ? await runStaffingOf(db, actor, { id: runId, trackLeadUids: asUidList(data.trackLeadUids) }) : null;
    if (!(staffing && doesTrackLeadWork(staffing))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  const [targetSnap, sourceSnap] = await Promise.all([
    gatedTarget ?? runsCol.doc(runId).get(),
    runsCol.doc(fromRunId).get(),
  ]);
  if (!targetSnap.exists) {
    return NextResponse.json({ error: "Run not found" }, { status: 404 });
  }
  if (!sourceSnap.exists) {
    return NextResponse.json(
      { error: "The run you're copying from no longer exists." },
      { status: 404 },
    );
  }
  const target = targetSnap.data() ?? {};
  const source = sourceSnap.data() ?? {};

  const courseId = typeof target.courseId === "string" ? target.courseId : "";
  if (!courseId || courseId !== source.courseId) {
    return NextResponse.json(
      { error: "Both runs must belong to the same course." },
      { status: 400 },
    );
  }

  const sourceWeeks = await runsCol.doc(fromRunId).collection("weeks").get();
  if (sourceWeeks.empty) {
    return NextResponse.json(
      { error: "That run has no weeks to copy yet." },
      { status: 400 },
    );
  }

  const targetWeeks = runsCol.doc(runId).collection("weeks");
  // `select()` with no fields fetches ids only — this is an existence check,
  // not a read of the content we may be about to replace.
  const existingIds = new Set(
    (await targetWeeks.select().get()).docs.map((d) => d.id),
  );

  /**
   * The TARGET run's plan decides what number a copied week carries: the same
   * `w03` can be week 3 in a run with no breaks and week 3 of a differently
   * shaped plan elsewhere, and the number the cohort sees must match the plan
   * they're being paced by. Falls back to the source's own number when the
   * target plan has no slot for that id yet (copy-first, plan-later is a normal
   * order to work in).
   */
  const planNumbers = new Map<string, number>();
  for (const entry of sanitizeWeekPlan(target.weekPlan)) {
    if (entry.kind === "week") planNumbers.set(entry.weekId, entry.weekNumber);
  }

  const pending: WeekWrite[] = [];
  /** Each week the copy writes, by its number, with its guide. */
  const copied: { weekNumber: number; guideBlocks: CourseWeekDoc["guideBlocks"]; blocks?: CourseWeekDoc["blocks"] }[] = [];
  let skipped = 0;

  for (const docSnap of sourceWeeks.docs) {
    if (existingIds.has(docSnap.id) && !overwrite) {
      skipped += 1;
      continue;
    }

    // Normalising on the way through caps every array at the authored limits
    // and drops anything stale — and, critically, preserves the ids INSIDE
    // materials / exercises / checklist items (see the module comment).
    const week = normalizeCourseWeek(docSnap.id, docSnap.data() ?? {});
    const rawNumber = planNumbers.get(docSnap.id) ?? week.weekNumber;
    const weekNumber = Math.min(
      COURSE_FIELD_LIMITS.maxWeekPlanEntries,
      Math.max(1, Math.floor(rawNumber) || 1),
    );

    copied.push({ weekNumber, guideBlocks: week.guideBlocks, blocks: week.blocks });
    pending.push({
      ref: targetWeeks.doc(docSnap.id),
      data: {
        weekNumber,
        title: week.title,
        summary: week.summary,
        guideBlocks: week.guideBlocks,
        materials: week.materials,
        exercises: week.exercises,
        checklist: week.checklist,
        questions: week.questions,
        // A block week's blocks, ids and all (`weekBlocksField`); a week
        // written before blocks gets no `blocks` key.
        ...weekBlocksField(week),
        estimatedMinutes: week.estimatedMinutes,
        // Carried verbatim: the copy is a faithful clone of authored state, and
        // publication is scoped to this run anyway (the public catalogue reads
        // the course's showcase run, the cohort reads its own).
        published: week.published,
        updatedAt: FieldValue.serverTimestamp(),
        updatedByUid: actor.uid,
      },
    });
  }

  // A week whose guide holds a part longer than the week page draws is not
  // copied, nor is any other: the line names the week and the part.
  const tooLong = weekGuidesRefusal(copied);
  if (tooLong) return NextResponse.json({ error: tooLong }, { status: 400 });
  // Nor is any week onto a course of the older combined form that carries a range with one end alone or a task's
  // fewest, which such a course never holds: refused, never dropped, naming the week and the part.
  const notHere = await copiedWeeksWordRefusal(db, runId, copied);
  if (notHere) return NextResponse.json({ error: notHere }, { status: 400 });

  // With `overwrite`, the copy may replace weeks the run already has, so it
  // runs in one transaction with its writes: the run's weeks are read again
  // in it, and when the copy would replace any of them, whether anybody has
  // started the run is counted in it too, and whether a group has met for a
  // published week the copy would unpublish. The run holds at most 60 weeks,
  // well inside a transaction's writes. Without `overwrite` the copy only
  // fills weeks the run does not have and writes in batches, as always.
  if (overwrite) {
    try {
      await db.runTransaction(async (tx) => {
        const storedSnap = await tx.get(targetWeeks.select("published"));
        const stored = new Set(storedSnap.docs.map((d) => d.id));
        const replaces = pending.some((write) => stored.has(write.ref.id));
        if (replaces && (await runStarted(db, runId, tx))) throw new CloneRefusal(COPY_CANT_REPLACE, 409, { peopleStarted: true });
        const published = new Set(storedSnap.docs.filter((d) => (d.data() ?? {}).published === true).map((d) => d.id));
        const unpublishes = pending.filter((write) => published.has(write.ref.id) && write.data.published !== true).map((write) => write.ref.id);
        const met = await firstWeekMet(db, tx, { runId, weekIds: unpublishes, now: new Date() });
        if (met) throw new CloneRefusal(weekStaysPublishedWords(met.weekNumber), 409, { inUse: "met" });
        // `set` (not `update`): an overwrite must replace the week wholesale
        // rather than merge two curricula.
        for (const write of pending) tx.set(write.ref, write.data);
      });
    } catch (err) {
      if (err instanceof CloneRefusal) return NextResponse.json({ error: err.message, ...err.detail }, { status: err.status });
      throw err;
    }
  } else {
    for (let i = 0; i < pending.length; i += MAX_DOCS_PER_BATCH) {
      const batch = db.batch();
      for (const write of pending.slice(i, i + MAX_DOCS_PER_BATCH)) {
        // `set` (not `update`): every target here is a week the run lacks.
        batch.set(write.ref, write.data);
      }
      await batch.commit();
    }
  }

  // The programme's Start here and Glossary, on the weeks' terms: each the
  // source has goes onto the target, unless the target has its own and the
  // caller did not ask to overwrite.
  const sourceGuide = runGuideFields(source);
  const targetGuide = runGuideFields(target);
  const guide = RUN_GUIDE_FIELDS.filter((field) => sourceGuide[field] !== undefined && (overwrite || targetGuide[field] === undefined));
  if (guide.length > 0) {
    await runsCol.doc(runId).update(Object.fromEntries(guide.map((field) => [field, sourceGuide[field]])));
  }

  return NextResponse.json({ ok: true, created: pending.length, skipped, guide });
}
