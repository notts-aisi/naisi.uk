import { own } from "@/lib/applications/keys";
import { LEAN_LABEL, STAGE_LABEL, type Lean, type StageName } from "@/lib/applications/intakes/review/model";
import { ordinal } from "@/lib/applications/intakes/review/ordinal";

/**
 * The filter of the deciders' list, as the screen holds it. One object, kept
 * by the Review screen and handed to the list (which shows and changes it)
 * and to "Make a batch from the filter" (which sends it as it stands), so the
 * batch is made from exactly what the list shows.
 */

export type FilterState = { stage: string; batch: string; lean: string; score: string; late: string; ranked: string; flagged: boolean; q: string };

export const NO_FILTER: FilterState = { stage: "", batch: "", lean: "", score: "", late: "", ranked: "", flagged: false, q: "" };

/** The names the server reads a filter by: the same ones the list's address carries. */
export function filterBody(f: FilterState): Record<string, string> {
  const out: Record<string, string> = {};
  if (f.stage) out.stage = f.stage;
  if (f.batch) out.batch = f.batch;
  if (f.lean) out.lean = f.lean;
  if (f.score) out.score = f.score;
  if (f.late) out.late = "1";
  if (f.ranked) out.ranked = f.ranked;
  if (f.flagged) out.flagged = "1";
  if (f.q.trim()) out.q = f.q.trim();
  return out;
}

export function queryOf(f: FilterState): string {
  const text = new URLSearchParams(filterBody(f)).toString();
  return text ? `&${text}` : "";
}

const SCORE_LABEL: Record<string, string> = { high: "4 and over", mid: "3 to under 4", low: "Under 3", none: "Not scored" };

/** What is set, in words, for the screen that makes a batch from it. Empty when nothing is. */
export function describeFilter(f: FilterState, batches: readonly { id: string; label: string }[]): string[] {
  const lines: string[] = [];
  if (f.stage) lines.push(`Stage: ${STAGE_LABEL[f.stage as StageName] ?? f.stage}`);
  if (f.batch) lines.push(`Batch: ${f.batch === "none" ? "In no batch" : (batches.find((b) => b.id === f.batch)?.label ?? f.batch)}`);
  if (f.lean) lines.push(`Lean: ${LEAN_LABEL[f.lean as Lean] ?? f.lean}`);
  if (f.score) lines.push(`Score: ${own(SCORE_LABEL, f.score) ?? f.score}`);
  if (f.late) lines.push("Only after the deadline");
  if (f.ranked) lines.push(f.ranked === "none" ? "Not ranked" : `Ranked ${ordinal(Number(f.ranked))}`);
  if (f.flagged) lines.push("Flagged");
  if (f.q.trim()) lines.push(`Search: ${f.q.trim()}`);
  return lines;
}
