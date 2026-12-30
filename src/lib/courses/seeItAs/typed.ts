import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { OverviewPayload } from "@/app/api/courses/runs/[runId]/overview/route";
import type { GuideLinks } from "@/lib/courses/guide/model";
import type { PredictionsView } from "@/lib/courses/predictions/wire";
import type { CourseRoutes } from "@/lib/courses/routes/model";
import { resolveWeekDoc } from "@/lib/courses/groupResolve";
import { isBlockWeek, type WeekBlock } from "@/lib/courses/weekBlocks/model";
import type { EditWeek } from "@/lib/courses/weekEdit/gate";
import { MAX_SAVE_CHARS, readSentWeek, settleIds, titleAndSummary } from "@/lib/courses/weekEdit/saveWeek";
import { EDIT_REFUSAL, SAVE_WORDS } from "@/lib/courses/weekEdit/words";
import { SEE_TYPED_REFUSAL, SEE_TYPED_WORDS } from "@/lib/courses/weekEditor/words/seeItAs";
import { courseWordProblems } from "@/lib/courses/wordRuleOfRun";
import { weekDocId, type CourseWeekDoc } from "@/lib/firestore/courses";
import { seeAsPayload } from "./payload";
import { seeAsPredictions } from "./predictions";
import { opensWeek, placeOfNobody, seeAsAccess, seeAsDoor } from "./reader";
import { isSeeAsRole, readsAsAGroup, type SeeAsRole } from "./roles";
import { chosenGroup, groupChoiceWords, readSeeAsRun } from "./run";
import { opensToReaderOf, seeAsWeekOf } from "./week";
import { cannotOpenWords, olderWeekWords, seeAsStaffLines } from "./words";

/**
 * "SEE IT AS" ON A WEEK AS TYPED, for the week editor: the week as its page
 * holds it, saved or not, drawn for one of "See it as"'s readers exactly as
 * the "See it as" week page draws the week as stored
 * (`src/app/(app)/see-as/[runId]/[role]/weeks/[n]/page.tsx`): the same reader
 * (`seeAsAccess`, `seeAsDoor`), the same payload builder (`seeAsPayload`,
 * handed the week as typed for this week alone), the same sealed predictions
 * card, the same group choices and staff lines.
 *
 * A GROUP WITH ITS OWN COPY OF THE WEEK: its people read that copy, which
 * nothing typed in the editor reaches, so for a reader in that group the
 * answer is the copy, exactly as the See it as week page draws it (the same
 * resolver, `resolveWeekDoc`, marked as that page marks it), with one more
 * staff line saying so (`SEE_TYPED_WORDS.ownCopy`). A copy written the older
 * way is not drawn, as that page does not draw it, and the same line says
 * whose copy it is. Staff only: nobody but an admin or the course's lead is
 * ever answered.
 *
 * READ AS THE SAVE READS IT: the body under the Save's own size limit, the
 * title by the Save's own check, the blocks by the Save's own reader
 * (`settleIds`, `readSentWeek`) and the course's own rule on words, so a week
 * the Save would refuse for what it holds is refused here in the same
 * sentence. What the Save also asks of people's work (who answered, who
 * sent, what a change would stop showing) is NOT asked: nothing about any
 * person is read, and a reading whose link changed is drawn as the same
 * reading.
 *
 * Nothing is written, and nothing of anybody's is read: the run, its weeks,
 * its groups and its course, and the names of its groups' facilitators, as
 * every "See it as" page reads them.
 */

/** What the editor sends: the reader, the group (or none), and the week as typed. */
export type SeeTypedBody = { role: SeeAsRole; groupId: string | null; title: string; blocks: unknown[] };

/** What the editor's "See it as" draws, as the "See it as" week page would draw the same week saved. */
export type SeeTypedAnswer = {
  /** The group the week is drawn for: the one asked for when it is one of the run's live groups, else the first to start; null for none. */
  groupId: string | null;
  /** The run's live groups, the first to start first, each as the choice of group names it. */
  groups: Array<{ id: string; label: string }>;
  /** One sentence each, for staff, under the reader's line. */
  staffLines: string[];
  /** In place of the week, when this reader cannot open it: one sentence; else null. */
  cannot: string | null;
  /** Nobody taking part can open this week yet: the page says so over it. */
  notOpenYet: boolean;
  /** The week as typed (or the chosen group's own copy of it), as the page hands it to the member's week page; null when the reader cannot open it. */
  week: (CourseWeekDoc & { blocks: WeekBlock[] }) | null;
  payload: OverviewPayload | null;
  guide: GuideLinks | null;
  routes: CourseRoutes | null;
  predictions: PredictionsView | null;
};

/** A plain object, or null. */
function asRaw(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** The body as sent, under the Save's own size limit, or the sentence that says what is wrong with it. Nothing of the run is read. */
export function readSeeTypedBody(text: string): { ok: true; body: SeeTypedBody } | { ok: false; error: string } {
  if (text.length > MAX_SAVE_CHARS) return { ok: false, error: SAVE_WORDS.tooBig(MAX_SAVE_CHARS) };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: SEE_TYPED_REFUSAL.body };
  }
  const body = asRaw(raw);
  if (!body || typeof body.title !== "string") return { ok: false, error: SEE_TYPED_REFUSAL.body };
  if (typeof body.role !== "string" || !isSeeAsRole(body.role)) return { ok: false, error: SEE_TYPED_REFUSAL.reader };
  const groupId = body.groupId === undefined || body.groupId === null ? null : body.groupId;
  if (groupId !== null && typeof groupId !== "string") return { ok: false, error: SEE_TYPED_REFUSAL.body };
  if (!Array.isArray(body.blocks)) return { ok: false, error: SAVE_WORDS.blocks };
  return { ok: true, body: { role: body.role, groupId, title: body.title, blocks: body.blocks } };
}

/** A page not written as blocks that holds the older kind of content, as the Save asks it: a Save of blocks would hide it, so it is refused. */
function holdsOlderContent(week: CourseWeekDoc): boolean {
  return week.guideBlocks.length > 0 || week.materials.length > 0 || week.exercises.length > 0 || week.checklist.length > 0;
}

/**
 * The run's week as typed: the week as stored (or the empty page of a week of
 * the plan nobody has written), with the title and the blocks typed laid over
 * it, read as the Save reads them; or the Save's own sentence for what it
 * would refuse.
 */
export async function typedWeekOf(
  db: Firestore,
  loaded: EditWeek,
  body: Pick<SeeTypedBody, "title" | "blocks">,
): Promise<{ ok: true; week: CourseWeekDoc & { blocks: WeekBlock[] } } | { ok: false; error: string }> {
  if (loaded.exists && !isBlockWeek(loaded.week) && holdsOlderContent(loaded.week)) return { ok: false, error: EDIT_REFUSAL.notBlocks };
  const settings = titleAndSummary({ title: body.title, summary: loaded.week.summary });
  if (!settings.ok) return { ok: false, error: settings.error };
  const storedOrNone: WeekBlock[] | null = isBlockWeek(loaded.week) ? loaded.week.blocks : null;
  // Nobody's work is read: a reading whose link changed is drawn as the same reading.
  const settled = settleIds(body.blocks, storedOrNone ?? [], new Map(), undefined, () => 0);
  if (!settled.ok) return { ok: false, error: settled.error };
  const read = readSentWeek(settled.blocks, storedOrNone, { weekNumber: loaded.weekNumber, title: settings.title });
  if (!read.ok) return { ok: false, error: read.error };
  const notHere = await courseWordProblems(db, loaded.run.id, read.blocks, storedOrNone);
  if (notHere.length > 0) return { ok: false, error: notHere[0] };
  return { ok: true, week: { ...loaded.week, title: settings.title, blocks: read.blocks } };
}

/**
 * The week as typed, drawn for `role` reading as `askedGroup`, as the "See it
 * as" week page draws it; null when the run is not there to read.
 */
export async function seeTypedWeek(
  db: Firestore,
  input: { loaded: EditWeek; typed: CourseWeekDoc & { blocks: WeekBlock[] }; role: SeeAsRole; askedGroup: string | null },
  now: Date = new Date(),
): Promise<SeeTypedAnswer | null> {
  const { loaded, typed, role, askedGroup } = input;
  const seeAs = await readSeeAsRun(db, loaded.run.id);
  if (!seeAs) return null;
  const weekNumber = loaded.weekNumber;
  const group = readsAsAGroup(role) ? chosenGroup(seeAs, askedGroup) : null;
  const base = {
    groupId: group?.id ?? null,
    groups: seeAs.groups.map((each) => ({ id: each.id, label: groupChoiceWords(seeAs, each) })),
    staffLines: seeAsStaffLines(role, { kind: "week", weekNumber }, seeAs.groups.length),
    guide: seeAs.guide,
    routes: seeAs.routes,
  };
  const shut = { ...base, cannot: cannotOpenWords(role), notOpenYet: false, week: null, payload: null, predictions: null };
  const place = role === "no-group" ? await placeOfNobody(db, seeAs) : null;
  if (!opensWeek(seeAsDoor(seeAsAccess(seeAs, role, place)), weekNumber)) return shut;
  // A group with its own copy of this week reads that copy, as the See it as week page draws it (the same resolver):
  // drawn here in place of the typing, which never reaches its people, under one staff line that says so.
  const resolved = group ? await resolveWeekDoc(db, seeAs.run.id, group.id, weekDocId(weekNumber)) : null;
  const copy = resolved?.source === "group" ? resolved.week : null;
  // The line that says the group reads its own copy, under whichever way that copy is written.
  const ownCopyLines = copy && group ? [...base.staffLines, SEE_TYPED_WORDS.ownCopy(group.name, weekNumber)] : base.staffLines;
  if (copy && !isBlockWeek(copy)) return { ...shut, staffLines: ownCopyLines, cannot: olderWeekWords(weekNumber) };
  const ownCopy = copy && isBlockWeek(copy) ? copy : null;
  const [payload, predictions] = await Promise.all([
    seeAsPayload(db, seeAs, role, group, place, now, typed),
    seeAsPredictions(db, seeAs, role, group, weekNumber, now),
  ]);
  if (!payload) return shut;
  return {
    ...base,
    staffLines: ownCopyLines,
    cannot: null,
    notOpenYet: !opensToReaderOf(role, payload, weekNumber),
    week: seeAsWeekOf(ownCopy ?? typed, weekNumber),
    payload,
    predictions,
  };
}
