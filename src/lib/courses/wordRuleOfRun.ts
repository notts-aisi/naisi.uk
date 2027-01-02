import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { runNamedByIntake } from "@/lib/applications/intakes/placing/intakeRun";
import { combinedCourseWordProblems, copiedWeeksWordProblem, type WeekBlock } from "@/lib/courses/weekBlocks/model";
import type { WordRule } from "@/lib/courses/weekBlocks/wordRule";

/**
 * WHICH WORD RULE A COURSE TAKES (`src/lib/courses/weekBlocks/wordRule.ts`):
 * "intake" on a run an intake of a per-course term names (the one test for
 * that, `runNamedByIntake`), "combined" on every other run. Asked by the week
 * page's payload, the written answer's save and Send, the week's old Submit,
 * a task's Finish, the reminders and Remind by hand: every place that holds
 * an answer to its words, or counts a written answer's words
 * (`writtenWords`), asks this and nothing else.
 *
 * Reads every term (two queries, one equality each), so a route asks it only
 * when the answer it holds has a fewest or a most to be held to.
 */
export async function wordRuleOfRun(db: Firestore, runId: string): Promise<WordRule> {
  return (await runNamedByIntake(db, runId)) ? "intake" : "combined";
}

/**
 * THE RULE AS ONE REQUEST READS IT: once at most, and only when it decides
 * something. `count` is asked when the two rules count an answer's words
 * differently (`countTurnsOnRule`, `writtenAnswers/model.ts`), `held` when
 * the answer has a fewest or a most to be held to; one read serves both.
 * When the read fails, `count` counts as a course of the older combined form
 * always has, so such a course counts exactly as it always did whatever the
 * database does; `held` throws, as the routes' other reads do, and the route
 * answers its own failure.
 */
export function wordRuleReader(db: Firestore, runId: string): { count: () => Promise<WordRule>; held: () => Promise<WordRule> } {
  let read: Promise<WordRule> | null = null;
  const once = () => (read ??= wordRuleOfRun(db, runId));
  return { count: () => once().catch((): WordRule => "combined"), held: once };
}

/**
 * WHAT A SAVE OF A WEEK'S BLOCKS MAY NOT SET ON THIS COURSE: on a course no
 * intake names, a written answer's range with one end alone and a task's
 * fewest words (`combinedCourseWordProblems`), which such a course would
 * never hold; on an intake's course, nothing. Asked by the paste of a run's
 * week and of a group's own copy (each its check and its save), the in-place
 * panel, the week editor's Save and a restore.
 * Only what `blocks` brings counts: a sentence the stored week (`stored`)
 * already gives refuses nothing, as `weekBlocksProblems` is asked by a Save.
 * The rule is read only when the blocks bring one of the two, so a save of
 * anything else reads nothing more. A read that fails throws, as the routes'
 * other reads do.
 */
export async function courseWordProblems(
  db: Firestore,
  runId: string,
  blocks: readonly WeekBlock[],
  stored: readonly WeekBlock[] | null,
): Promise<string[]> {
  const already = new Set(combinedCourseWordProblems(stored ?? []));
  const brought = combinedCourseWordProblems(blocks).filter((problem) => !already.has(problem));
  if (brought.length === 0) return [];
  return (await wordRuleOfRun(db, runId)) === "combined" ? brought : [];
}

/**
 * WHAT A COPY OF WHOLE WEEKS ONTO A RUN MAY NOT BRING (cloning another run's
 * weeks, a template replacing the run's weeks, a template filling its empty
 * weeks): on a course no intake names, the first week that carries a range
 * with one end alone or a task's fewest, refused in a sentence that names the
 * week and the part ("Part 4’s written answer of week 3: a word range is two
 * whole numbers, at least and at most, or none."); null on an intake's
 * course, or when no copied week carries either. Refused, never dropped, so
 * nothing staff wrote changes without their knowing. The rule is read once,
 * only when a copied week carries one.
 */
export async function copiedWeeksWordRefusal(
  db: Firestore,
  runId: string,
  weeks: readonly { weekNumber: number; blocks?: readonly WeekBlock[] | null }[],
): Promise<string | null> {
  const refused = copiedWeeksWordProblem(weeks);
  if (refused === null) return null;
  return (await wordRuleOfRun(db, runId)) === "combined" ? refused : null;
}
