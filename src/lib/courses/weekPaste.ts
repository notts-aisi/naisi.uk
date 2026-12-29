import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { COURSE_FIELD_LIMITS } from "@/lib/firestore/courses";
import { dayBeforeWords } from "@/lib/courses/weekBlocks/markdownWrite";
import { allBlocks, blockLabel, type WeekBlock, type WeekItem, type WrittenAnswerBlock } from "@/lib/courses/weekBlocks/model";
import { packHolders } from "@/lib/courses/weekEdit/counts";
import { MAX_PASTE_CHARS, readPastedWeek, type PastedWeek } from "@/lib/courses/weekBlocks/paste";
import {
  WHO_CHOOSES_REFUSAL,
  switchedChooseOnes,
  whoChoosesOf,
  whoChoosesWire,
  type Holders,
  type WhoChoosesOverride,
} from "@/lib/courses/weekBlocks/whoChooses";

/**
 * A PASTED WEEK, READ AND COUNTED: the one set of checks behind both routes
 * that load a week from its Markdown, the run's own
 * week (`/api/courses/runs/[runId]/weeks/[weekId]/blocks`) and a group's own
 * copy of it (`/api/courses/groups/[groupId]/weeks/[weekId]/blocks`).
 *
 * Each route keeps its own gate and decides which stored week a paste is
 * read against; everything a paste is held to is here, so a group's copy is
 * held to exactly what the run's week is: the same body, the same reading
 * (`readPastedWeek`, ids kept on the same kind of thing), the same caps, and
 * the same count of answers on whatever the paste would take out.
 */

/**
 * What a request to read or save a paste carries, or the sentence that says
 * what is wrong with it. `whoChooses` is the author's change to who chooses
 * a block, by place, sent with Read it and again with Save; none when absent.
 */
export type PasteBody = { markdown: string; confirmAnswers: number | null; whoChooses: WhoChoosesOverride[] };

export async function pasteBodyOf(req: Request): Promise<PasteBody | { error: string }> {
  let body: { markdown?: unknown; confirmAnswers?: unknown; whoChooses?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return { error: "Send the week’s Markdown as JSON." };
  }
  if (typeof body?.markdown !== "string" || body.markdown.trim() === "") {
    return { error: "Paste the week’s Markdown first." };
  }
  if (body.markdown.length > MAX_PASTE_CHARS) {
    return { error: `That is ${body.markdown.length} characters; a week’s Markdown can be at most ${MAX_PASTE_CHARS}.` };
  }
  const confirm = body.confirmAnswers;
  if (confirm !== undefined && confirm !== null && !(typeof confirm === "number" && Number.isInteger(confirm) && confirm >= 0)) {
    return { error: "The number of answers to confirm has to be a whole number." };
  }
  const whoChooses = whoChoosesOf(body.whoChooses);
  if (whoChooses === null) return { error: WHO_CHOOSES_REFUSAL.shape };
  return { markdown: body.markdown, confirmAnswers: typeof confirm === "number" ? confirm : null, whoChooses };
}

/** The week a paste is read against: the blocks stored now (null for a week written before blocks), its number and the course's day-before time. */
export type PasteTarget = { blocks: WeekBlock[] | null; weekNumber: number; dayBeforeTime: string | null };

/**
 * The paste, read against the week as stored, with the author's changes to
 * who chooses and the title's cap held too. What it takes out includes the
 * one box of a written answer it turns into labelled boxes
 * (`oneBoxesTakenOut`), so the words in it are counted with the rest.
 */
export function readPasteAgainst(sent: Pick<PasteBody, "markdown" | "whoChooses">, target: PasteTarget): PastedWeek {
  const read = readPastedWeek({
    markdown: sent.markdown,
    weekNumber: target.weekNumber,
    stored: target.blocks,
    dayBeforeTime: target.dayBeforeTime,
    whoChooses: sent.whoChooses,
  });
  if (read.title.length > COURSE_FIELD_LIMITS.weekTitle) {
    read.problems.push(`The title is ${read.title.length} characters; the most is ${COURSE_FIELD_LIMITS.weekTitle}.`);
  }
  read.removed.push(...oneBoxesTakenOut(target.blocks ?? [], read.blocks));
  return read;
}

/**
 * A WRITTEN ANSWER'S SHAPE CHANGED BY A SAVE OF THE WHOLE WEEK. Labelled
 * boxes that go are items of their own (`answerBox`), taken out like any
 * other. An answer of one box that becomes labelled boxes loses its one box,
 * which has no id of its own: it is named here as an `answerBox` item under
 * the answer's own id, so what people wrote in it is counted as answers on
 * what the save takes out, and the save asks first. The words are kept
 * either way (the written answer's route keeps the old shape's words as an
 * earlier version at the next save).
 */
export function oneBoxesTakenOut(before: readonly WeekBlock[], after: readonly WeekBlock[]): WeekItem[] {
  const was = new Map(writtenAnswersIn(before).map((block) => [block.id, block] as const));
  return writtenAnswersIn(after).flatMap((block) => {
    const old = was.get(block.id);
    return old && old.boxes.length === 0 && block.boxes.length > 0 ? [{ id: block.id, kind: "answerBox" as const, label: ONE_BOX_OF(blockLabel(old)) }] : [];
  });
}

/** The one box of a written answer, as the list of what a save takes out names it. */
const ONE_BOX_OF = (label: string) => `${label} (its one box)`;

function writtenAnswersIn(blocks: readonly WeekBlock[]): WrittenAnswerBlock[] {
  return allBlocks(blocks).filter((block): block is WrittenAnswerBlock => block.type === "writtenAnswer");
}

/**
 * What a save's record counts as taken out (`takenOut`, which picks the
 * notice's words): the answers on what it takes out, leaving out words in a
 * written answer's boxes, which its record has never counted, so a notice
 * says what it said before they were asked about.
 */
export function answersOutsideBoxes(removed: readonly WeekItem[], counts: ReadonlyMap<string, number>): number {
  return removed.filter((item) => item.kind !== "answerBox").reduce((sum, item) => sum + (counts.get(item.id) ?? 0), 0);
}

/**
 * The answers on the items a paste takes out, by item id: ticks and ratings
 * (`courseProgress`), written answers and reflections (`courseExerciseResponses`,
 * this week's), facilitators' notes on a source (`courseMaterialNotes`), and
 * the words in a written answer's box that goes (`answerBox`: a labelled
 * box, by its id, or an answer's one box, by the answer's id), one for each
 * person who has written in it, a draft or a sent answer.
 *
 * `owners` narrows the count to the answers of the people who read the week
 * being pasted: null for the run's own week (every row of the run, which can
 * only over-count, never under-count, for a group that reads its own copy),
 * or a group's people and its facilitators for a group's own copy, whose
 * paste changes nothing anybody else reads.
 *
 * Each read is equality on the run alone, filtered here, so no read needs a
 * composite index. Nothing is read when nothing goes.
 */
export async function answersOnRemoved(
  db: Firestore,
  runId: string,
  weekId: string,
  removed: readonly WeekItem[],
  owners: ReadonlySet<string> | null = null,
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const ids = new Set(removed.map((item) => item.id));
  if (ids.size === 0) return counts;
  // A written answer's boxes that go: their words are counted where they sit, inside the answer's row.
  const boxes = new Set(removed.filter((item) => item.kind === "answerBox").map((item) => item.id));
  const counted = (row: Record<string, unknown> | undefined) =>
    owners === null || (typeof row?.uid === "string" && owners.has(row.uid));
  const add = (id: unknown) => {
    if (typeof id === "string" && ids.has(id)) counts.set(id, (counts.get(id) ?? 0) + 1);
  };
  const [progress, responses, notes] = await Promise.all([
    db.collection("courseProgress").where("runId", "==", runId).get(),
    db.collection("courseExerciseResponses").where("runId", "==", runId).get(),
    db.collection("courseMaterialNotes").where("runId", "==", runId).get(),
  ]);
  for (const doc of progress.docs) {
    const row = doc.data();
    if (counted(row)) add(row?.itemId);
  }
  for (const doc of responses.docs) {
    const row = doc.data();
    if (row?.weekId !== weekId || !counted(row)) continue;
    // A row of an item taken out whole counts once.
    if (ids.has(row.exerciseId) && !boxes.has(row.exerciseId)) {
      add(row.exerciseId);
      continue;
    }
    // A written answer that stays: each of its boxes that goes counts once for the words in it.
    for (const boxId of boxesWrittenIn(row)) if (boxes.has(boxId)) add(boxId);
  }
  for (const doc of notes.docs) {
    const row = doc.data();
    if (counted(row)) add(row?.itemId);
  }
  return counts;
}

/** The boxes a row holds words in: each labelled box by its id, and an answer's one box by the answer's id. */
function boxesWrittenIn(row: Record<string, unknown>): string[] {
  const holds = (value: unknown) => typeof value === "string" && value.trim() !== "";
  const out: string[] = [];
  if (row.boxes && typeof row.boxes === "object" && !Array.isArray(row.boxes)) {
    for (const [id, words] of Object.entries(row.boxes as Record<string, unknown>)) if (holds(words)) out.push(id);
  }
  if (holds(row.text) && typeof row.exerciseId === "string") out.push(row.exerciseId);
  return out;
}

/**
 * How many people hold a pack in each Choose one whose chooser the paste
 * changes (`packHolders`), for the check to say what the change does to
 * them. Never needed to decide a save, so a save reads it only to answer a
 * refusal with the check. `owners` as for `answersOnRemoved`. Nothing is
 * read when no block's chooser changes.
 */
export async function holdersFor(db: Firestore, runId: string, read: PastedWeek, owners: ReadonlySet<string> | null): Promise<Map<string, Holders>> {
  return packHolders(db, runId, switchedChooseOnes(read.whoChooses, read.blocks), owners);
}

/**
 * What "Read it" and a refused save show: the read, field by field, the
 * answers at stake, and who chooses each Choose one and Cases block, with how
 * many people hold a pack in each Choose one whose chooser the paste changes
 * (`holders`, by block id: `packHolders` in `src/lib/courses/weekEdit/counts.ts`;
 * none given, no count is said). `wholeRun`: the counts are of everybody on
 * the programme (the run's own week), which the check says.
 */
export function pasteAnswer(
  read: PastedWeek,
  counts: Map<string, number>,
  dayBeforeTime: string | null,
  holders: ReadonlyMap<string, Holders> = new Map(),
  wholeRun = false,
) {
  const answers = [...counts.values()].reduce((sum, n) => sum + n, 0);
  return {
    /** The course's day-before rule in words ("by noon the day before"), for the line under the found list. */
    due: dayBeforeWords(dayBeforeTime),
    title: read.title,
    found: read.found.map((row) => ({ state: row.state, label: row.label, detail: row.detail, indent: row.indent })),
    checks: [...read.checks],
    problems: [...read.problems],
    removed: read.removed.map((item) => ({ id: item.id, kind: item.kind, label: item.label, answers: counts.get(item.id) ?? 0 })),
    answers,
    kept: read.kept,
    minted: read.minted,
    blockCount: read.blocks.length,
    whoChooses: read.whoChooses.map((row) => whoChoosesWire(row, holders, wholeRun)),
  };
}

export type PasteAnswer = ReturnType<typeof pasteAnswer>;

/** Whether a save must wait for the count it takes out to be confirmed, and the sentence that asks. */
export function unconfirmedAnswers(answer: PasteAnswer, confirmAnswers: number | null): string | null {
  if (answer.answers === 0 || confirmAnswers === answer.answers) return null;
  const items = answer.removed.filter((item) => item.answers > 0).length === 1 ? "an item" : "items";
  return `This paste takes out ${items} with ${answer.answers} ${answer.answers === 1 ? "answer" : "answers"}. Confirm to save it anyway.`;
}
