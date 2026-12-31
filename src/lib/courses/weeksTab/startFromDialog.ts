/**
 * WHAT THE "START FROM ANOTHER TERM" DIALOG DECIDES, as pure functions, so
 * each rule is held by a test without drawing the dialog
 * (`src/features/applications/weeks/outline/StartFromAnotherTerm.tsx`).
 *
 * Pure: no server import, no React.
 */
import { REPLACE_WORDS as R, START_FROM_WORDS as W, type CoursePage } from "./startFromWords";

/** A source as the route names one. */
export type StartFromSourceRef = { kind: "term" | "saved"; id: string };

/** What the fill answered, as far as its line afterwards reads it. A fill with nothing marked Replace answers none of the replace keys' words. */
export type StartFromFilled = {
  filled: readonly number[];
  notFilled: readonly { weekNumber: number; why: string }[];
  guide: readonly ("startHere" | "glossary")[];
  replaced?: readonly number[];
  notReplaced?: readonly { weekNumber: number; why: string }[];
  pages?: readonly CoursePage[];
  pagesNotReplaced?: readonly { page: CoursePage; why: string }[];
};

/**
 * The lines under the head's buttons after a fill: how many weeks were
 * filled (said first unless weeks were replaced and none filled); how many
 * were replaced; then Start here, the Glossary or both when they came (only
 * ever with a week filled), and those replaced; then one line for each week
 * or page that was not, with why.
 */
export function afterFillLines(done: StartFromFilled): string[] {
  const replaced = done.replaced ?? [];
  const pages = done.pages ?? [];
  const lines: string[] = [];
  if (done.filled.length > 0 || (replaced.length === 0 && pages.length === 0)) lines.push(W.filled(done.filled.length));
  if (replaced.length > 0) lines.push(R.replaced(replaced.length));
  if (done.guide.length > 0) lines.push(W.guideCame(done.guide.includes("startHere"), done.guide.includes("glossary")));
  if (pages.length > 0) lines.push(R.pagesReplaced(pages));
  for (const week of done.notFilled) lines.push(W.notFilled(week.weekNumber, week.why));
  for (const week of done.notReplaced ?? []) lines.push(R.notReplaced(week.weekNumber, week.why));
  for (const page of done.pagesNotReplaced ?? []) lines.push(R.pageNotReplaced(page.page, page.why));
  return lines;
}

// ---------------------------------------------------------------------------
// Keep or replace
// ---------------------------------------------------------------------------

/** What replacing a week would do, as the read answers it (`ReplacePreview` on the server). */
export type ReplacePreviewRead = { ok: true; takesOut: readonly { line: string; people: number }[]; total: number; confirm: string; question: string | null } | { ok: false; why: string };

/** A week that stays, as far as the dialog's choices read it. */
export type StayRead = { weekNumber: number; source: unknown; mark: string; replace: ReplacePreviewRead | null };

/** The weeks offered as Keep mine or Replace: those that stay and that the source has a week for, lowest first. */
export function rowsOffered<S extends StayRead>(stays: readonly S[]): S[] {
  return stays.filter((week) => week.source !== null);
}

/**
 * Whether the press may be made: every week marked Replace was read with it
 * marked, so its question (or its refusal) is under its row. A week marked
 * since the last read is not.
 */
export function everyMarkRead(stays: readonly StayRead[], marked: readonly number[]): boolean {
  return marked.every((n) => stays.some((week) => week.weekNumber === n && week.replace !== null));
}

/**
 * The weeks marked Replace that a read just landed offers as rows: a mark
 * taken while a read for another source was out, on a week that source has
 * no week for, is let go, since no row is drawn to unmark it and the press
 * would wait on it for ever.
 */
export function marksOffered(stays: readonly StayRead[], marked: readonly number[]): number[] {
  const offered = new Set(rowsOffered(stays).map((week) => week.weekNumber));
  return marked.filter((n) => offered.has(n));
}

/** The weeks the press replaces: marked, offered, and read as one it can replace. */
export function weeksToReplace(stays: readonly StayRead[], marked: readonly number[]): number[] {
  return rowsOffered(stays)
    .filter((week) => marked.includes(week.weekNumber) && week.replace?.ok === true)
    .map((week) => week.weekNumber);
}

/** What the press sends of the weeks it replaces: each with the mark of the week as read and the mark of the question shown under it (the yes). */
export function replaceAsks(stays: readonly StayRead[], marked: readonly number[]): { weekNumber: number; mark: string; confirm: string }[] {
  const out: { weekNumber: number; mark: string; confirm: string }[] = [];
  for (const week of rowsOffered(stays)) {
    const preview = week.replace;
    if (!marked.includes(week.weekNumber) || preview === null || !preview.ok) continue;
    out.push({ weekNumber: week.weekNumber, mark: week.mark, confirm: preview.confirm });
  }
  return out;
}

/**
 * The lines around the rows: under the weeks' rows, both of their sentences
 * ("What you replace stays in its History. A course page that already has
 * words asks the same: keep, or replace."), whatever the course pages; and
 * with course pages offered and no week's row, the second alone before the
 * course pages' rows, so those never stand with nothing saying what they ask.
 */
export function rowLines(weekRows: number, pageRows: number): { afterWeeks: string | null; beforePages: string | null } {
  return {
    afterWeeks: weekRows > 0 ? `${R.inHistory} ${R.pagesAskToo}` : null,
    beforePages: weekRows === 0 && pageRows > 0 ? R.pagesAskToo : null,
  };
}

/** The press's words: "Fill {n} weeks", "Fill {n} weeks and replace {m}", "Replace {m} weeks", or the course pages alone. */
export function pressWords(fills: number, stays: readonly StayRead[], marked: readonly number[], pages: readonly CoursePage[]): string {
  return R.press(fills, weeksToReplace(stays, marked).length, pages);
}

/** Whether the press writes anything: a week to fill, a week to replace, or a course page to replace. */
export function pressWrites(fills: number, stays: readonly StayRead[], marked: readonly number[], pages: readonly CoursePage[]): boolean {
  return fills > 0 || weeksToReplace(stays, marked).length > 0 || pages.length > 0;
}

/**
 * The choice of source: the one last asked for while its read is on its way
 * (`asked`), and the last read that came back (`read`, whose `source` is what
 * Fill sends).
 */
export type StartFromChoice<R extends { source: StartFromSourceRef | null }> = { asked: StartFromSourceRef | null; read: R | null };

/** A source chosen: ticked at once, while its read is on its way. */
export function choose<R extends { source: StartFromSourceRef | null }>(state: StartFromChoice<R>, source: StartFromSourceRef | null): StartFromChoice<R> {
  return { asked: source, read: state.read };
}

/**
 * Its read came back. Read: the new read is the choice. Not read: the choice
 * goes back to the source last read, which is what Fill would send, so the
 * card ticked and the press never disagree.
 */
export function answered<R extends { source: StartFromSourceRef | null }>(state: StartFromChoice<R>, answer: { ok: true; read: R } | { ok: false }): StartFromChoice<R> {
  return answer.ok ? { asked: null, read: answer.read } : { asked: null, read: state.read };
}

/** The card ticked: the source asked for while its read is on its way, else the source last read. */
export function ticked<R extends { source: StartFromSourceRef | null }>(state: StartFromChoice<R>): StartFromSourceRef | null {
  return state.asked ?? state.read?.source ?? null;
}

/** What a choice card says under its name: a term's count of weeks, said to be earlier only when it is; a saved set's saver. */
export function sourceNote(source: { kind: "term"; weeks: number; earlier: boolean } | { kind: "saved"; by: string }): string {
  if (source.kind === "saved") return W.savedSet(source.by);
  return source.earlier ? W.earlierTerm(source.weeks) : W.termWeeks(source.weeks);
}

/** A choice card's name: a saved set's with the day it was saved, when that is stored, so two of one name can be told apart. */
export function sourceName(source: { kind: "term"; label: string } | { kind: "saved"; label: string; savedOn: string | null }): string {
  return source.kind === "saved" && source.savedOn ? W.savedLabel(source.label, source.savedOn) : source.label;
}
