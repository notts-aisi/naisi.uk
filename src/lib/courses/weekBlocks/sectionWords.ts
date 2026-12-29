import { namesAnd } from "@/lib/courses/writtenAnswerWords";
import { minutesInTime, simpleTime } from "./minutes";
import type { SectionCloses, SectionRow } from "./sections";

/**
 * THE WORDS OF A WEEK IN SECTIONS, as a participant reads them: "Section 2",
 * "40 min", "1 hour 50 min", what finishes each section ("tick both pieces",
 * "write a sentence or two", "leave a link and a short answer", "send your
 * answer"), "2 of 4 sections done", and the chip on the section to do next.
 * A Part is a section on every page drawn in sections, where the word "part"
 * is never shown; a week drawn as it always was (`drawnInSections`) keeps its
 * author's "Part 2".
 *
 * Pure, with nothing but words.
 */

/** "Section 2". */
export function sectionWords(n: number): string {
  return `Section ${n}`;
}

/** "40 min", "1 hour", "1 hour 50 min", "2 hours 5 min". */
export function minutesWords(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${hours} ${hours === 1 ? "hour" : "hours"}${rest > 0 ? ` ${rest} min` : ""}`;
}

/**
 * A section's time, short, as This week's list, the phone's section button
 * and the programme page's card say it: its blocks' minutes added up when it
 * has them; else the time it was written with, said the same short way when
 * those words are ONE simple time of a whole number of minutes and nothing
 * beside it ("About 25 minutes" is "25 min", "About 1 hour" is "1 hour", by
 * the rule that decides when a section's time may be rewritten, `simpleTime`
 * and `minutesInTime`); else the author's words exactly as written ("20 to 30
 * minutes", "200 to 300 words, about 30 minutes", "A full day"); else "".
 */
export function sectionTimeWords(row: Pick<SectionRow, "minutes" | "time">): string {
  const minutes = row.minutes ?? writtenMinutes(row.time);
  return minutes !== null ? minutesWords(minutes) : row.time;
}

/** The minutes a section's written time says, when it is one simple time with no word range beside it; null otherwise. */
function writtenMinutes(time: string): number | null {
  const shape = simpleTime(time);
  return shape !== null && shape.range === "" && shape.time !== "" ? minutesInTime(shape.time) : null;
}

function tickWords(count: number, one: string, many: string): string {
  if (count === 1) return `tick the ${one}`;
  if (count === 2) return `tick both ${many}`;
  return `tick all ${count} ${many}`;
}

function closeWords(close: SectionCloses): string {
  switch (close.kind) {
    case "readings":
      return tickWords(close.count, "piece", "pieces");
    case "steps":
      return tickWords(close.count, "step", "steps");
    case "pack":
      return "tick your pick’s reading";
    case "reflections":
      return close.count === 1 ? "write a sentence or two" : "write a sentence or two in each box";
    case "boxes":
      return "fill in the boxes";
    case "task":
      if (close.link && close.answer) return "leave a link and a short answer";
      if (close.link) return "leave a link";
      if (close.answer) return "write a short answer";
      return "finish the task";
    case "links":
      return close.count === 1 ? "leave a link" : `leave ${close.count} links`;
    case "answer":
      return "send your answer";
    case "talk":
      return "get ready for your talk";
  }
}

/** What finishes a section, in a phrase: "tick both pieces and write a sentence or two"; "" for a section of words alone. */
export function sectionClosesWords(closes: readonly SectionCloses[]): string {
  return namesAnd([...new Set(closes.map(closeWords))]);
}

/** A section's line under its title on the programme page's This week card: "40 min · tick both pieces". */
export function sectionLineWords(row: Pick<SectionRow, "minutes" | "time" | "closes">): string {
  return [sectionTimeWords(row), sectionClosesWords(row.closes)].filter(Boolean).join(" · ");
}

/** "2 of 4 sections done". */
export function sectionsDoneWords(done: number, of: number): string {
  return `${done} of ${of} ${of === 1 ? "section" : "sections"} done`;
}

/** The chip on the first section not done yet, for somebody taking part. */
export const NEXT_SECTION = "Next";

/** A section's caption under its title, on a phone: "Done · 40 min", or the time alone. */
export function sectionCaptionWords(done: boolean, time: string): string {
  return [done ? "Done" : "", time].filter(Boolean).join(" · ");
}

/** Under an open section, on a laptop. */
export function lookBackWords(n: number): string {
  return `Look back at section ${n}`;
}

export function goToSectionWords(n: number, title: string): string {
  return `Go to section ${n}: ${title}`;
}

/** The left column's name, to a screen reader. */
export const SECTIONS_NAV = "This week’s sections";

/**
 * A section's one line under its title in This week's list: its time and
 * when it is due, "25 min · before your session". What finishes the
 * section is said in the section's own head, not here. The due line after the
 * " · " starts lower case; alone it keeps its capital. A time alone is the
 * time; nothing of either, no line ("").
 */
export function sectionListLineWords(time: string, due: string | null): string {
  if (!due) return time;
  if (!time) return due;
  return `${time} · ${due.charAt(0).toLowerCase()}${due.slice(1)}`;
}
