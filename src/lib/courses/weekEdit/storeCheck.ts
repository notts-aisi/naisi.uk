import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { WeekBlock } from "../weekBlocks/model";
import { courseWordProblems } from "../wordRuleOfRun";
import { readSentWeek } from "./saveWeek";

/**
 * WHAT A SAVE OF A WHOLE WEEK ASKS OF THE BLOCKS IT WOULD STORE, once their
 * ids are settled: the one function the week editor's Save
 * (`PUT /api/courses/runs/[runId]/weeks/[weekId]/save`) and "Start from
 * another term" (`/api/courses/runs/[runId]/start-from`) both call, so a week
 * filled or replaced from another term is held to a Save's own checks, asked
 * of the source week as the week before.
 *
 *  1. What the reader of weeks stores, settled against the week before, with
 *     every time in words settling wrote (`readSentWeek`: the paste's checks,
 *     a block the reader would cut or drop, an answer's own due where its
 *     section sets one, a This week brought onto a week with sections,
 *     facilitator material), so nothing is cut or dropped on the way in;
 *  2. what this course may not set (`courseWordProblems`: on a course no
 *     intake names, a range with one end alone or a task's fewest).
 *
 * `stored` is the week before, null for a week with none: only a problem the
 * Save brings refuses it. The answer is the first sentence that refuses the
 * blocks, which each caller answers with a 400; or the blocks as they would
 * be stored, with the times in words written.
 */
export async function weekToStore(
  db: Firestore,
  runId: string,
  input: { sent: readonly unknown[]; stored: readonly WeekBlock[] | null; weekNumber: number; title: string },
): Promise<{ ok: true; blocks: WeekBlock[]; timesWritten: string[] } | { ok: false; error: string }> {
  const read = readSentWeek(input.sent, input.stored, { weekNumber: input.weekNumber, title: input.title });
  if (!read.ok) return read;
  const notHere = await courseWordProblems(db, runId, read.blocks, input.stored);
  if (notHere.length > 0) return { ok: false, error: notHere[0] };
  return read;
}
