import { numberWords } from "@/lib/applications/intakes/stands";

/**
 * THE WORDS OF AN ADMIN'S FLAG COLUMNS beside a course's lists: an intake's
 * All applications and a course's People tab. Admins read every one; none
 * reaches a lead, a reviewer or the person. Pure, so a test can pin them.
 */

/** The column's heading on All applications and on a People tab of a course still running. */
export const FLAG_COLUMN = "Flag";

/** The two filters on All applications, each with its count. */
export const PRIORITISED = "Prioritised";
export const DEPRIORITISED = "Deprioritised";

/** What the two filters are, for a screen reader. */
export const FLAG_FILTERS_LABEL = "Show the prioritised or the deprioritised";

/** The line under All applications, for an admin alone. */
export const FLAG_LIST_FOOT =
  "A flag doesn’t change an average or the order. Only admins see the Flag column and these two filters. To read a reason, open the person’s record.";

/** The strip's way to the first prioritised person still waiting for a decision to go out. */
export const OPEN_THE_FIRST = "Open the first";

/** Where people prioritised on All applications stand while nobody has told them yet. */
export type NotOfferedCounts = { toDecide: number; onHold: number; offersReady: number; othersReady: number };

const total = (counts: NotOfferedCounts) => counts.toDecide + counts.onHold + counts.offersReady + counts.othersReady;

const capital = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : text);

/** "3 prioritised applicants haven’t been offered a place yet." */
export function notOfferedHead(counts: NotOfferedCounts): string {
  const n = total(counts);
  return n === 1 ? "1 prioritised applicant hasn’t been offered a place yet." : `${n} prioritised applicants haven’t been offered a place yet.`;
}

/**
 * Where they stand: "One is to decide, one is on hold, and one offer is ready
 * to send." For one person, where their application is.
 */
export function notOfferedLine(counts: NotOfferedCounts): string {
  if (total(counts) === 1) {
    if (counts.toDecide === 1) return "Their application is to decide.";
    if (counts.onHold === 1) return "Their application is on hold.";
    if (counts.offersReady === 1) return "Their offer is ready to send.";
    return "Their decision is ready to send.";
  }
  const is = (n: number) => (n === 1 ? "is" : "are");
  const parts: string[] = [];
  if (counts.toDecide > 0) parts.push(`${numberWords(counts.toDecide)} ${is(counts.toDecide)} to decide`);
  if (counts.onHold > 0) parts.push(`${numberWords(counts.onHold)} ${is(counts.onHold)} on hold`);
  if (counts.offersReady > 0) {
    parts.push(`${numberWords(counts.offersReady)} ${counts.offersReady === 1 ? "offer is" : "offers are"} ready to send`);
  }
  if (counts.othersReady > 0) {
    parts.push(`${numberWords(counts.othersReady)} other ${counts.othersReady === 1 ? "decision is" : "decisions are"} ready to send`);
  }
  const joined =
    parts.length <= 1 ? (parts[0] ?? "") : parts.length === 2 ? `${parts[0]} and ${parts[1]}` : `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
  return `${capital(joined)}.`;
}
