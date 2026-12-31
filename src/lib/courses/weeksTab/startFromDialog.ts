/**
 * WHAT THE "START FROM ANOTHER TERM" DIALOG DECIDES, as pure functions, so
 * each rule is held by a test without drawing the dialog
 * (`src/features/applications/weeks/outline/StartFromAnotherTerm.tsx`).
 *
 * Pure: no server import, no React.
 */
import { START_FROM_WORDS as W } from "./startFromWords";

/** A source as the route names one. */
export type StartFromSourceRef = { kind: "term" | "saved"; id: string };

/** What the fill answered, as far as its line afterwards reads it. */
export type StartFromFilled = {
  filled: readonly number[];
  notFilled: readonly { weekNumber: number; why: string }[];
  guide: readonly ("startHere" | "glossary")[];
};

/**
 * The lines under the head's buttons after a fill: how many weeks were
 * filled; then Start here, the Glossary or both when they came (only ever
 * with a week filled); then one line for each week that was not, with why.
 */
export function afterFillLines(done: StartFromFilled): string[] {
  const lines = [W.filled(done.filled.length)];
  if (done.guide.length > 0) lines.push(W.guideCame(done.guide.includes("startHere"), done.guide.includes("glossary")));
  for (const week of done.notFilled) lines.push(W.notFilled(week.weekNumber, week.why));
  return lines;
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

/** The weeks the dialog says stay as they are: those that have something in them and that the source has a week for. */
export function staysDrawn(stays: readonly { weekNumber: number; source: unknown }[]): number[] {
  return stays.filter((week) => week.source !== null).map((week) => week.weekNumber);
}
