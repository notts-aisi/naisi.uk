import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { COURSE_FIELD_LIMITS } from "@/lib/firestore/courses";
import { dayBeforeWords } from "@/lib/courses/weekBlocks/markdownWrite";
import { allBlocks, blockLabel, type WeekBlock, type WeekItem, type WrittenAnswerBlock } from "@/lib/courses/weekBlocks/model";
import { packHolders } from "@/lib/courses/weekEdit/counts";
import { holdsAny, wordsElsewhere } from "@/lib/courses/weekWork/versions";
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

/** The paste, read against the week as stored, with the author's changes to who chooses and the title's cap held too. */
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
  return read;
}

/**
 * WHAT PEOPLE WROTE WHERE A WRITTEN ANSWER NO LONGER ASKS. A save of the
 * whole week (a paste, a group's copy, a restore) can move where an answer
 * asks for words: one box to labelled boxes or back, a labelled box dropped,
 * or labelled boxes brought back under new ids (a paste mints fresh ids for
 * boxes the stored week no longer holds). A person whose row holds words
 * anywhere the answer as saved does not ask (`wordsElsewhere`), a draft or a
 * sent answer, is counted ONCE for that answer, under one item named for it
 * (`answerBox`, the answer's own id), so the question each save already asks
 * counts them and "… with N answers" stays true. The words are kept: the
 * written answer's route keeps them as an earlier version at the person's
 * next save, and shows them to them.
 */
function writtenAnswersIn(blocks: readonly WeekBlock[]): WrittenAnswerBlock[] {
  return allBlocks(blocks).filter((block): block is WrittenAnswerBlock => block.type === "writtenAnswer");
}

/** A written answer, as the list of what a save takes out names the words people wrote where it no longer asks. */
const ELSEWHERE_IN = (label: string) => `${label} (in a box it no longer has)`;

/**
 * `answersOnRemoved` with the written answers of `after` (the week as the save
 * would leave it) counted too, and an item added to `removed` for each one
 * somebody has written in where it no longer asks.
 */
export async function answersTakenOut(
  db: Firestore,
  runId: string,
  weekId: string,
  removed: WeekItem[],
  after: readonly WeekBlock[],
  owners: ReadonlySet<string> | null = null,
): Promise<Map<string, number>> {
  const counts = await answersOnRemoved(db, runId, weekId, removed, owners, after);
  for (const block of writtenAnswersIn(after)) {
    if ((counts.get(block.id) ?? 0) > 0) removed.push({ id: block.id, kind: "answerBox", label: ELSEWHERE_IN(blockLabel(block)) });
  }
  return counts;
}

/**
 * What a save's record counts as taken out (`takenOut`, which picks the
 * notice's words), and what the paste's comparison line says is kept with
 * the people who wrote it: the answers on the items it takes out, leaving out
 * what people wrote where a written answer that stays no longer asks, which
 * the record has never counted, so a notice says what it said.
 */
export function answersOnRemovedItems(removed: readonly WeekItem[], counts: ReadonlyMap<string, number>): number {
  return removed.filter((item) => item.kind !== "answerBox").reduce((sum, item) => sum + (counts.get(item.id) ?? 0), 0);
}

/**
 * The answers on the items a paste takes out, by item id: ticks and ratings
 * (`courseProgress`), written answers and reflections (`courseExerciseResponses`,
 * this week's), and facilitators' notes on a source (`courseMaterialNotes`).
 * With `after`, also, by a written answer's id, each person whose row holds
 * words where that answer as saved no longer asks (`answersTakenOut`).
 *
 * `owners` narrows the count to the answers of the people who read the week
 * being pasted: null for the run's own week (every row of the run, which can
 * only over-count, never under-count, for a group that reads its own copy),
 * or a group's people and its facilitators for a group's own copy, whose
 * paste changes nothing anybody else reads.
 *
 * Each read is equality on the run alone, filtered here, so no read needs a
 * composite index. Nothing is read when nothing goes and no answer stays.
 */
export async function answersOnRemoved(
  db: Firestore,
  runId: string,
  weekId: string,
  removed: readonly WeekItem[],
  owners: ReadonlySet<string> | null = null,
  after: readonly WeekBlock[] | null = null,
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const ids = new Set(removed.map((item) => item.id));
  // Where each written answer that stays asks for words: its boxes' ids, none for one box.
  const asks = new Map(writtenAnswersIn(after ?? []).map((block) => [block.id, block.boxes.map((box) => box.id)] as const));
  if (ids.size === 0 && asks.size === 0) return counts;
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
    add(row.exerciseId);
    // A written answer that stays: once for the person, when anything they wrote sits where it no longer asks.
    const asked = typeof row.exerciseId === "string" ? asks.get(row.exerciseId) : undefined;
    if (asked && holdsAny(wordsElsewhere(row, asked))) counts.set(row.exerciseId, (counts.get(row.exerciseId) ?? 0) + 1);
  }
  for (const doc of notes.docs) {
    const row = doc.data();
    if (counted(row)) add(row?.itemId);
  }
  return counts;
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
