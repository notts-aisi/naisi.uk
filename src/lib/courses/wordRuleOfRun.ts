import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { runNamedByIntake } from "@/lib/applications/intakes/placing/intakeRun";
import type { WordRule } from "@/lib/courses/weekBlocks/wordRule";

/**
 * WHICH WORD RULE A COURSE TAKES (`src/lib/courses/weekBlocks/wordRule.ts`):
 * "intake" on a run an intake of a per-course term names (the one test for
 * that, `runNamedByIntake`), "combined" on every other run. Asked by the week
 * page's payload, the written answer's save and Send, the week's old Submit,
 * a task's Finish, the reminders and Remind by hand: every place that holds
 * an answer to its words asks this and nothing else.
 *
 * Reads every term (two queries, one equality each), so a route asks it only
 * when the answer it holds has a fewest or a most to be held to.
 */
export async function wordRuleOfRun(db: Firestore, runId: string): Promise<WordRule> {
  return (await runNamedByIntake(db, runId)) ? "intake" : "combined";
}
