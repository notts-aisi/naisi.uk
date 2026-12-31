import {
  type CasesBlock,
  type PartBlock,
  type TextBlock,
  type ThisWeekBlock,
  type ThisWeekTask,
  type When,
  type WeekBlock,
} from "./model";
import { taskNeeds, type TaskNeeds } from "./progress";
import { drawnInSections, weekSections, type SectionRow } from "./sections";
import { shownMinutesWords } from "./sectionWords";

/**
 * THIS WEEK OF A WEEK WRITTEN AS BLOCKS: what each of its rows needs before
 * it is done, when each is due, and how long the week takes. THE ONE
 * FUNCTION every page, email, reminder and staff count asks, so a week is
 * never counted two ways.
 *
 * A week has one of three shapes, decided by `drawnInSections` and nothing
 * else:
 *  - TABLE: a This week of its author's own (every week stored before
 *    sections). Its rows are the table's task rows, in order, each needing
 *    what it covers (`taskNeeds`), due by its own stored `when`; its time is
 *    the table's "In all", as written.
 *  - SECTIONS: sections and no table of the author's. Its rows are the ones
 *    the week page's This week lists (`weekSections`): each section, and a
 *    case study at the top of the week, in page order, each needing what is
 *    in it. Nothing outside a section is counted, as on the page (Go
 *    further, the hands-on route and In the session ask nothing, at the top
 *    or inside a section). WHEN EACH IS DUE is the section's own Due when it
 *    has one (`PartBlock.due`, which its written answers take). Otherwise it
 *    is worked out from the blocks, as for every section stored before a
 *    section had a Due: a section holding a written answer takes the
 *    earliest of its answers' own rules ("the day before" comes before
 *    "before the session", which comes before "at the session"); otherwise a
 *    section, or a case study at the top, holding a talk is due at the
 *    session; everything else is due before the session. Its time is the
 *    sections' minutes added up, when the page draws that total (every
 *    counted section carries its minutes as a number), otherwise the time
 *    written in Before the session's heading (which the server writes from
 *    the sections' minutes once they all carry them), otherwise none.
 *  - NONE: neither. No rows and no time.
 *
 * Nothing is stored by it: it is worked out on every read from blocks every
 * reader already holds, so a week reads the same on every page the moment it
 * is saved, a group's own copy included.
 *
 * Pure: no reads, no clock. The pages in the browser import it.
 */

/** Which of the three shapes a week is. */
export type WeekShape = "table" | "sections" | "none";

/** One row of This week, with what it needs, when it is due and where it came from. */
export type ThisWeekEntry = {
  /** Stable for the week as stored: a section's block id, or the table's id and the row's place in it. */
  key: string;
  needs: TaskNeeds;
  when: When;
  from: { kind: "table"; row: ThisWeekTask } | { kind: "section"; row: SectionRow };
};

export type ThisWeekRows = {
  shape: WeekShape;
  /** Every row that could count, in order: the table's task rows, or the sections (and a case study at the top). */
  rows: ThisWeekEntry[];
  /**
   * How long the week takes, in the words a page draws it: the table's "In
   * all" as written ("About 2 hours"), the sections' total ("1 hour 50 min")
   * or Before the session's time ("About 4¼ hours"); "" for none.
   */
  time: string;
  /** The author's own This week, on a week of that shape (its rows with nothing to do are read from it); null otherwise. */
  table: ThisWeekBlock | null;
};

/** A section is due by the earliest of these that applies: the day before comes first. */
const WHEN_ORDER: readonly When[] = ["dayBefore", "before", "atSession"];

function earliest(whens: readonly When[]): When {
  return WHEN_ORDER.find((when) => whens.includes(when)) ?? "before";
}

/**
 * When one row of a week in sections is due: the section's own Due first,
 * then from what it holds. Also what decides which sections Before the
 * session adds up (`settleWeekBlocks`).
 */
export function sectionWhen(block: PartBlock | CasesBlock): When {
  if (block.type === "cases") return "atSession";
  if (block.due) return block.due;
  const answers = block.blocks.flatMap((child) => (child.type === "writtenAnswer" ? [child.due] : []));
  if (answers.length > 0) return earliest(answers);
  if (block.blocks.some((child) => child.type === "cases")) return "atSession";
  return "before";
}

function tableOf(blocks: readonly WeekBlock[]): ThisWeekBlock | null {
  return (blocks.find((block) => block.type === "thisWeek") as ThisWeekBlock | undefined) ?? null;
}

/** Which shape a week is: decided by `drawnInSections` and nothing else. */
export function weekShape(blocks: readonly WeekBlock[]): WeekShape {
  if (drawnInSections(blocks)) return "sections";
  return tableOf(blocks) ? "table" : "none";
}

/** This week of a week, whatever its shape. */
export function thisWeekRows(blocks: readonly WeekBlock[]): ThisWeekRows {
  const shape = weekShape(blocks);
  if (shape === "table") {
    const table = tableOf(blocks) as ThisWeekBlock;
    const rows = table.rows.flatMap((row, index): ThisWeekEntry[] =>
      row.type === "task" ? [{ key: `${table.id}#${index}`, needs: taskNeeds(blocks, row), when: row.when, from: { kind: "table", row } }] : [],
    );
    return { shape, rows, time: table.total, table };
  }
  if (shape === "none") return { shape, rows: [], time: "", table: null };
  const sections = weekSections(blocks);
  const byId = new Map(
    blocks.flatMap((block) => (block.type === "part" || block.type === "cases" ? [[block.id, block] as const] : [])),
  );
  const rows = sections.rows.flatMap((row): ThisWeekEntry[] => {
    const block = byId.get(row.id);
    return block ? [{ key: row.id, needs: row.needs, when: sectionWhen(block), from: { kind: "section", row } }] : [];
  });
  const before = blocks.find((block): block is TextBlock => block.type === "text" && block.role === "before");
  const time = sections.totalMinutes !== null ? shownMinutesWords(sections.totalMinutes) : (before?.time.trim() ?? "");
  return { shape, rows, time, table: null };
}

/**
 * What each row of This week needs, in order: the one list every count of a
 * week's work reads (`tasksDone`, `weekDone`, what a week asks for, what is
 * left). None for a week of neither shape.
 */
export function weekTaskNeeds(blocks: readonly WeekBlock[]): TaskNeeds[] {
  return thisWeekRows(blocks).rows.map((row) => row.needs);
}

/** How long a week takes, in words, or "" for none (`ThisWeekRows.time`). */
export function weekTimeOf(blocks: readonly WeekBlock[]): string {
  return thisWeekRows(blocks).time;
}
