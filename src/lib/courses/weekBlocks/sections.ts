import { blockMinutes, closesWithAnswer, closesWithLink, takesTime, type PartBlock, type WeekBlock } from "./model";
import { isCounted, noNeeds, partNeeds, taskNeeds, type TaskNeeds } from "./progress";

/**
 * THIS WEEK, WORKED OUT FROM THE SECTIONS. A week is sections (a Part, in the
 * store), and "This week" at the top of its page lists them: each with its
 * title, its time, and what finishes it ("tick both pieces", "leave a link
 * and a short answer", "send your answer"). This is the one function that
 * works it out, from the blocks alone, on every read: nothing is stored by
 * it. The week page draws it, and on a week drawn in sections
 * (`drawnInSections`) every other reader of a week's work counts these same
 * rows through `thisWeekRows.ts` (the emails, the reminders, the programme
 * page, Home and every staff count), which also works out when each is due
 * and the week's time. A week with a This week of its author's own keeps it,
 * for every reader.
 *
 * A ROW is a section, or a case study at the top of a week (a talk to get
 * ready for, in a week written before sections), in page order. Each row's
 * needs are the section's own (`partNeeds`), counted by the one meaning of
 * done (`progress.ts`): a row with nothing anybody could finish (a section
 * of words alone) is listed and never counted.
 *
 * ITS TIME is the section's minutes, added up from its blocks' minutes
 * (`blockMinutes`, one reader for every kind: a Choose one counts as its
 * longest pack, and an In the session inside it counts), when every block of
 * it that takes time carries a number, or when the section was written with
 * no time of its own; otherwise the time the section was written with
 * ("About 40 minutes"); otherwise none. A case study at the top of a week is
 * its block's own minutes. The week's total is the sum of the rows' minutes,
 * and only when every counted row has them. In the session and Go further
 * inside a section finish nothing: neither is in what closes it.
 *
 * Pure: imports nothing but the model and the count.
 */

/** One thing that finishes a section, with how many of it. */
export type SectionCloses =
  | { kind: "readings"; count: number }
  | { kind: "steps"; count: number }
  | { kind: "pack" }
  | { kind: "reflections"; count: number }
  | { kind: "boxes" }
  | { kind: "answer" }
  | { kind: "talk" }
  | { kind: "task"; link: boolean; answer: boolean }
  | { kind: "links"; count: number };

export type SectionRow = {
  /** The section's block id (or the case study's): what This week's rows will cover. */
  id: string;
  /** Its number among the week's sections (1 for the first), or null for a case study at the top. */
  number: number | null;
  title: string;
  /** Whole minutes, added up from its blocks, or null when they carry none or the sum would leave out one that takes time (`minutesOf`). */
  minutes: number | null;
  /** The time as the section was written ("About 40 minutes"), or "". Read only when `minutes` is null. */
  time: string;
  closes: SectionCloses[];
  needs: TaskNeeds;
  /** It has something somebody could finish, so it is in the count. */
  counted: boolean;
};

export type WeekSections = {
  rows: SectionRow[];
  /** The week's minutes, when every counted row has them; null otherwise. */
  totalMinutes: number | null;
};

/**
 * A section's minutes, summed from its blocks (`blockMinutes`), or null when
 * the sum would not be the section's time. The sum stands only when every
 * block that takes time (`takesTime`: words alone and Go further take none)
 * carries a number, or when the section was written with no time of its own;
 * otherwise a reading with no number would be left out of it, and the time
 * the section was written with ("About 40 minutes") is the truer one. Null
 * too when no block carries a number. Never stored: worked out on every read,
 * and the server writes the section's time from it at each save
 * (`settleWeekBlocks`).
 */
export function minutesOf(part: PartBlock): number | null {
  const { sum, everyOne } = addUp(part);
  if (sum === null) return null;
  return everyOne || !part.time.trim() ? sum : null;
}

/**
 * A section's minutes only when EVERY block of it that takes time carries
 * them (and one does), or null: what the server writes as the section's time
 * in words (`settleWeekBlocks`) and what Before the session adds up. A sum
 * with a block left out of it is never written down.
 */
export function wholeMinutesOf(part: PartBlock): number | null {
  const { sum, everyOne } = addUp(part);
  return everyOne ? sum : null;
}

function addUp(part: PartBlock): { sum: number | null; everyOne: boolean } {
  let sum: number | null = null;
  let everyOne = true;
  for (const child of part.blocks) {
    if (!takesTime(child)) continue;
    const minutes = blockMinutes(child);
    if (minutes === null) everyOne = false;
    else sum = (sum ?? 0) + minutes;
  }
  return { sum, everyOne };
}

/**
 * What finishes one section, in the order its blocks come in: each kind said
 * once, where its first block is, with how many of it the section holds
 * (both pieces, all three steps, two links); a task is said where it is, in
 * its own words, as each task is finished on its own.
 */
function closesOf(part: PartBlock): SectionCloses[] {
  const out: SectionCloses[] = [];
  const counted = (kind: "readings" | "steps" | "reflections" | "links", by: number) => {
    const seen = out.find((close): close is Extract<SectionCloses, { count: number }> => close.kind === kind);
    if (seen) seen.count += by;
    else out.push({ kind, count: by });
  };
  const once = (close: Extract<SectionCloses, { kind: "pack" | "boxes" | "answer" | "talk" }>) => {
    if (!out.some((each) => each.kind === close.kind)) out.push(close);
  };
  for (const child of part.blocks) {
    if (child.type === "source") counted("readings", 1);
    else if (child.type === "checklist") {
      if (child.items.length > 0) counted("steps", child.items.length);
    } else if (child.type === "chooseOne") once({ kind: "pack" });
    else if (child.type === "reflection") counted("reflections", 1);
    else if (child.type === "fillIn") once({ kind: "boxes" });
    else if (child.type === "task") out.push({ kind: "task", link: closesWithLink(child.closes), answer: closesWithAnswer(child.closes) });
    else if (child.type === "linkBox") counted("links", 1);
    else if (child.type === "writtenAnswer") once({ kind: "answer" });
    else if (child.type === "cases") once({ kind: "talk" });
  }
  return out;
}

/** This week's rows, worked out from the week's sections (and a case study at its top), in page order. */
export function weekSections(blocks: readonly WeekBlock[]): WeekSections {
  const rows: SectionRow[] = [];
  let number = 0;
  for (const block of blocks) {
    if (block.type === "part") {
      number += 1;
      const needs = partNeeds(block);
      rows.push({
        id: block.id,
        number,
        title: block.title,
        minutes: minutesOf(block),
        time: block.time,
        closes: closesOf(block),
        needs,
        counted: isCounted(needs),
      });
    } else if (block.type === "cases") {
      // A case study at the top of a week: a talk to get ready for, counted as a section is.
      const needs = taskNeeds(blocks, { type: "task", what: "", time: "", when: "before", whenText: "", covers: [block.id] });
      rows.push({
        id: block.id,
        number: null,
        title: block.heading || "Your case study",
        minutes: blockMinutes(block),
        time: "",
        closes: [{ kind: "talk" }],
        needs: isCounted(needs) ? needs : noNeeds(),
        counted: isCounted(needs),
      });
    }
  }
  const counted = rows.filter((row) => row.counted);
  const totalMinutes =
    counted.length > 0 && counted.every((row) => row.minutes !== null) ? counted.reduce((sum, row) => sum + (row.minutes ?? 0), 0) : null;
  return { rows, totalMinutes };
}

/** Whether a week is drawn in sections: it has at least one. A week with none keeps its This week as written. */
export function hasSections(blocks: readonly WeekBlock[]): boolean {
  return blocks.some((block) => block.type === "part");
}

/**
 * WHETHER A WEEK IS DRAWN IN SECTIONS: it has at least one, and no This week
 * of its author's own. A week stored with its own This week block (every
 * week written before sections, whose This week its author wrote row by row,
 * each row's words, time and when) is drawn as it always was, This week's
 * rows exactly as written and counted, its sections down the page: a This
 * week worked out from the sections would put words in place of the
 * author's. A week with no section keeps its This week as written too.
 */
export function drawnInSections(blocks: readonly WeekBlock[]): boolean {
  return hasSections(blocks) && !blocks.some((block) => block.type === "thisWeek");
}
