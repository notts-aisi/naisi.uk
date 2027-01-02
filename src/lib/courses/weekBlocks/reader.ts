import type {
  ChecklistItem,
  CourseWeekDoc,
  MaterialType,
} from "@/lib/firestore/courses";
import {
  SOURCE_KIND_LABEL,
  canCountTowardsCertificate,
  isBlockWeek,
  type GoFurtherItem,
  type LinkBoxBlock,
  type PartBlock,
  type SourceFields,
  type SourceKind,
  type TaskBlock,
  type ThisWeekBlock,
  type ThisWeekRow,
  type When,
  type WeekBlock,
  type WordRange,
} from "./model";
import { proseText, runsText } from "./prose";
import { weekIsReady } from "../weekReady";
import type { HandedInKind } from "../coursework/pieceState";

/**
 * THE ONE READER OF A WEEK'S CONTENT, FOR BOTH SHAPES OF WEEK.
 *
 * A week written before blocks keeps its sources in `materials`, its
 * questions in `exercises` and its steps in `checklist`; a block week keeps
 * them in its blocks (`model.ts`). Every server-side reader that asks "what
 * can a person tick, answer or read in this week" asks here, so the two
 * shapes can never be counted two ways. On a week written before blocks
 * every answer below is exactly what the old arrays held, in their order.
 *
 * WHAT COUNTS AS THE PATH. A block week's sources are the ones in its parts
 * (and any outside a part), and every pack, each pack one source ticked as
 * one (its reading is one line with as many links as it has) and tagged
 * with its own id, because which pack is a person's is a per-person record
 * and not the week's. Go further is never on the path and never counted
 * (`weekGoFurther` lists it apart).
 *
 * Structural parameter types throughout, so a normalised `CourseWeekDoc` or a
 * group's copy of one passes straight in, and so this file can be read from
 * a browser as well as a server: it imports no server module.
 */

/** The fields of a week this reader reads. */
export type ReadableWeek = Pick<CourseWeekDoc, "summary" | "materials" | "exercises" | "checklist"> & {
  blocks?: WeekBlock[];
  ready?: boolean;
  published?: boolean;
  guideBlocks?: CourseWeekDoc["guideBlocks"];
};

/** One source on a week's path. */
export type WeekSource = {
  id: string;
  title: string;
  /** Its address, or null (a note on a week written before blocks has none). */
  url: string | null;
  /** The word a page shows for its kind: "Read", "Watch", ... or, on a week written before blocks, "Reading", "Video", "Link", "Note". */
  kindLabel: string;
  /** A block week's kind; null on a week written before blocks. */
  kind: SourceKind | null;
  /** A week written before blocks' material type; null on a block week. */
  legacyType: MaterialType | null;
  by: string;
  date: string;
  /** "22 minutes", "About 35 minutes", or "" (a block week's time is words). */
  time: string;
  /** Whole minutes where the week stores a number (weeks written before blocks), else null. */
  minutes: number | null;
  /**
   * An optional material on a week written before blocks: excluded from
   * completion, as it always was. Always false on a block week, whose
   * optional sources are Go further, which is not on the path.
   */
  optional: boolean;
  /** The pack it belongs to, or null when it is on everybody's path. */
  packId: string | null;
  /** The part it sits in, or null. */
  partId: string | null;
  /** Its note in plain text, or "". */
  note: string;
};

/** One written answer (a week written before blocks: one exercise). */
export type WeekWrittenAnswer = {
  id: string;
  /** The question, in plain text. */
  prompt: string;
  /** A block week's labelled boxes (week 6's one-page plan), or none: an answer of one box. */
  boxes: Array<{ id: string; label: string }>;
  /** A block week's word range, or null. */
  words: WordRange | null;
  /** An exercise's cap in characters, or null on a block week (which counts words). */
  maxLength: number | null;
  /** An exercise's own switch; a block week's written answer is always the week's one. */
  required: boolean;
  /** A block week's due rule (`due.ts` gives each group its moment), or null. */
  due: When | null;
  /** The part it sits in, or null. */
  partId: string | null;
};

/** One reflection prompt: a box a person writes in. Weeks written before blocks have none. */
export type WeekReflectionPrompt = {
  id: string;
  /** The stop it is in. */
  stopId: string;
  partId: string | null;
  text: string;
};

/** Every block of a block week with the part it sits in, in page order. */
function placed(blocks: readonly WeekBlock[]): Array<{ block: WeekBlock; part: PartBlock | null }> {
  const out: Array<{ block: WeekBlock; part: PartBlock | null }> = [];
  for (const block of blocks) {
    if (block.type === "part") {
      out.push({ block, part: null });
      for (const child of block.blocks) out.push({ block: child, part: block });
    } else {
      out.push({ block, part: null });
    }
  }
  return out;
}

function fromSource(
  id: string,
  source: SourceFields,
  part: PartBlock | null,
  packId: string | null,
): WeekSource {
  return {
    id,
    title: source.title,
    url: source.url || (source.note.find((run) => run.href)?.href ?? null),
    kindLabel: SOURCE_KIND_LABEL[source.kind],
    kind: source.kind,
    legacyType: null,
    by: source.by,
    date: source.date,
    time: source.time,
    minutes: null,
    optional: false,
    packId,
    partId: part?.id ?? null,
    note: runsText(source.note),
  };
}

const LEGACY_KIND_LABEL: Record<MaterialType, string> = {
  reading: "Reading",
  video: "Video",
  link: "Link",
  note: "Note",
};

/**
 * The sources on a week's path, in page order: a block week's Source blocks
 * and every pack, each pack one source ticked as one (its reading is one
 * line, with as many links as it has), never Go further; a week written
 * before blocks' materials, every one, as stored.
 */
export function weekSources(week: ReadableWeek): WeekSource[] {
  if (isBlockWeek(week)) {
    const out: WeekSource[] = [];
    for (const { block, part } of placed(week.blocks)) {
      if (block.type === "source") out.push(fromSource(block.id, block, part, null));
      if (block.type === "chooseOne") {
        for (const pack of block.packs) {
          out.push({
            id: pack.id,
            title: pack.name,
            url: pack.read.find((run) => run.href)?.href ?? null,
            kindLabel: SOURCE_KIND_LABEL[block.kind],
            kind: block.kind,
            legacyType: null,
            by: "",
            date: "",
            time: pack.time || block.time,
            minutes: null,
            optional: false,
            packId: pack.id,
            partId: part?.id ?? null,
            note: runsText(pack.read),
          });
        }
      }
    }
    return out;
  }
  return week.materials.map((material) => ({
    id: material.id,
    title: material.title,
    url: material.type === "note" ? null : material.url,
    kindLabel: LEGACY_KIND_LABEL[material.type],
    kind: null,
    legacyType: material.type,
    by: material.type === "reading" ? (material.author ?? "") : "",
    date: "",
    time: "",
    minutes: typeof material.estimatedMinutes === "number" ? material.estimatedMinutes : null,
    optional: material.optional === true,
    packId: null,
    partId: null,
    note: material.type === "note" ? material.body : material.type === "link" ? (material.description ?? "") : "",
  }));
}

/** Is this a source to read: a block week's "Read", or a reading on a week written before blocks. */
export function isReading(source: WeekSource): boolean {
  return source.kind === "read" || source.legacyType === "reading";
}

/** The week's written answers: a block week's Written answer blocks; otherwise its exercises, as stored. */
export function weekWrittenAnswers(week: ReadableWeek): WeekWrittenAnswer[] {
  if (isBlockWeek(week)) {
    return placed(week.blocks).flatMap(({ block, part }) =>
      block.type === "writtenAnswer"
        ? [
            {
              id: block.id,
              prompt: proseText(block.prompt),
              boxes: block.boxes.map((box) => ({ id: box.id, label: box.label })),
              words: block.words,
              maxLength: null,
              required: true,
              due: block.due,
              partId: part?.id ?? null,
            },
          ]
        : [],
    );
  }
  return week.exercises.map((exercise) => ({
    id: exercise.id,
    prompt: exercise.prompt,
    boxes: [],
    words: null,
    maxLength: exercise.maxLength,
    required: exercise.required,
    due: null,
    partId: null,
  }));
}

/** The week's reflection prompts, in page order. A week written before blocks has none. */
export function weekReflectionPrompts(week: ReadableWeek): WeekReflectionPrompt[] {
  if (!isBlockWeek(week)) return [];
  return placed(week.blocks).flatMap(({ block, part }) =>
    block.type === "reflection"
      ? block.prompts.map((prompt) => ({ id: prompt.id, stopId: block.id, partId: part?.id ?? null, text: prompt.text }))
      : [],
  );
}

/** One fill-in box: a box a person writes in, under a numbered heading of a Fill-in block. */
export type WeekFillInBox = {
  id: string;
  /** The Fill-in block it is in ("My action plan"). */
  blockId: string;
  partId: string | null;
  /** Its numbered heading's words, and its own label ("" for a heading's one box). */
  heading: string;
  label: string;
};

/** The week's fill-in boxes, in page order. A week written before blocks has none. */
export function weekFillInBoxes(week: ReadableWeek): WeekFillInBox[] {
  if (!isBlockWeek(week)) return [];
  return placed(week.blocks).flatMap(({ block, part }) =>
    block.type === "fillIn"
      ? block.groups.flatMap((group) =>
          group.boxes.map((box) => ({ id: box.id, blockId: block.id, partId: part?.id ?? null, heading: group.heading, label: box.label })),
        )
      : [],
  );
}

/**
 * The week's Task blocks, each with the section it sits in (a task sits only
 * in one). A week written before blocks has none.
 */
export function weekTaskBlocks(week: ReadableWeek): Array<{ block: TaskBlock; partId: string | null }> {
  if (!isBlockWeek(week)) return [];
  return placed(week.blocks).flatMap(({ block, part }) => (block.type === "task" ? [{ block, partId: part?.id ?? null }] : []));
}

/** The week's Link box blocks, each with the section it sits in. A week written before blocks has none. */
export function weekLinkBoxes(week: ReadableWeek): Array<{ block: LinkBoxBlock; partId: string | null }> {
  if (!isBlockWeek(week)) return [];
  return placed(week.blocks).flatMap(({ block, part }) => (block.type === "linkBox" ? [{ block, partId: part?.id ?? null }] : []));
}

/** One piece switched on to count towards the course's certificate, where it is and what it is called. */
export type CountingPiece = {
  weekNumber: number;
  weekId: string;
  blockId: string;
  /** A task, a link box, or a written answer (`"answer"`, as a piece of the week is named everywhere). */
  kind: HandedInKind;
  /** A task's title or a link box's label, exactly as the editor holds it; "" for a written answer, which has none. */
  name: string;
};

/**
 * EVERY PIECE SWITCHED ON TO COUNT TOWARDS THE CERTIFICATE, across the weeks
 * handed in: each task, link box and written answer whose block says
 * `countsForCertificate: true`, in page order, the weeks in their order. A
 * week written before blocks has none, and neither has a block without the
 * key. A task closed by a tick alone is LEFT OUT even with the key stored on
 * it (a week copied in, or a task whose way of closing changed after it was
 * switched on): only a piece with something handed in can count
 * (`canCountTowardsCertificate`). The certificate rule's save lists these
 * (`src/lib/courses/certificateRule/`): nobody types the list.
 */
export function countingPiecesOf(weeks: ReadonlyArray<ReadableWeek & { id: string; weekNumber: number }>): CountingPiece[] {
  const out: CountingPiece[] = [];
  for (const week of [...weeks].sort((a, b) => a.weekNumber - b.weekNumber)) {
    if (!isBlockWeek(week)) continue;
    for (const { block } of placed(week.blocks)) {
      if (!canCountTowardsCertificate(block)) continue;
      const at = { weekNumber: week.weekNumber, weekId: week.id, blockId: block.id };
      if (block.type === "task" && block.countsForCertificate === true) out.push({ ...at, kind: "task", name: block.title });
      else if (block.type === "linkBox" && block.countsForCertificate === true) out.push({ ...at, kind: "linkBox", name: block.label });
      else if (block.type === "writtenAnswer" && block.countsForCertificate === true) out.push({ ...at, kind: "answer", name: "" });
    }
  }
  return out;
}

/** The week's checklist items: a block week's Checklist blocks' items; otherwise its checklist, as stored. */
export function weekChecklistItems(week: ReadableWeek): ChecklistItem[] {
  if (!isBlockWeek(week)) return week.checklist;
  return placed(week.blocks).flatMap(({ block }) => (block.type === "checklist" ? block.items : []));
}

/** A block week's Go further items, every list in order, at the top or inside a section. Never counted. Weeks written before blocks have none. */
export function weekGoFurther(week: ReadableWeek): GoFurtherItem[] {
  if (!isBlockWeek(week)) return [];
  return placed(week.blocks).flatMap(({ block }) => (block.type === "goFurther" ? block.items : []));
}

/** A block week's This week block, or null. */
export function weekThisWeek(week: ReadableWeek): ThisWeekBlock | null {
  if (!isBlockWeek(week)) return null;
  return (week.blocks.find((block) => block.type === "thisWeek") as ThisWeekBlock | undefined) ?? null;
}

/** This week's tasks (rows with something to do), or none. */
export function weekTasks(week: ReadableWeek): Extract<ThisWeekRow, { type: "task" }>[] {
  return (weekThisWeek(week)?.rows ?? []).filter(
    (row): row is Extract<ThisWeekRow, { type: "task" }> => row.type === "task",
  );
}

/**
 * The week's summary in plain text: its own `summary` when it has one;
 * otherwise, on a block week, the first paragraph of Why this week. The My
 * Work mirror's description and next week's email read this.
 */
export function weekSummaryText(week: { summary?: string | null; blocks?: readonly WeekBlock[] | null }): string {
  const own = (week.summary ?? "").trim();
  if (own || !Array.isArray(week.blocks)) return own;
  const why = week.blocks.find((block) => block.type === "text" && block.role === "why");
  if (!why || why.type !== "text") return "";
  const first = why.body[0];
  return first ? proseText([first]).trim() : "";
}

/**
 * Where a week stands on a lead's list of weeks: Ready once
 * the lead has marked it (`weekIsReady`, the one answer: marked, on a
 * published week), Empty while there is nothing in it, Draft otherwise.
 */
export function weekReadiness(week: ReadableWeek): "ready" | "draft" | "empty" {
  if (weekIsReady(week)) return "ready";
  const empty = isBlockWeek(week)
    ? week.blocks.length === 0
    : week.materials.length === 0 &&
      week.exercises.length === 0 &&
      week.checklist.length === 0 &&
      (week.guideBlocks?.length ?? 0) === 0;
  return empty ? "empty" : "draft";
}
