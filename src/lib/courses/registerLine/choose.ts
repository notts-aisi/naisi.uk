import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { runNamedByIntake } from "@/lib/applications/intakes/placing/intakeRun";

/**
 * WHICH REGISTER A GROUP'S REGISTER PAGE DRAWS, decided here and nowhere
 * else (`tests/session-register-choice.test.mjs` fails on a second place):
 *
 *  - `"line"`: a course an intake names. One session at a time, two buttons
 *    a line, each answer saved as it is chosen (`SessionRegister`).
 *  - `"grid"`: every other course, a combined form's included, and Autumn
 *    2026: the register exactly as it always was (`AttendanceGrid`).
 *
 * The register's two pages (the facilitators' and the one under the
 * programme's group page) both draw `RegisterPageBody`, which asks this once.
 * A read of the terms that fails draws the grid, as the page did before this
 * question existed, and says so in one short line. The register's routes ask
 * again on every press: the line route takes only an intake's register.
 */
export type RegisterKind = "line" | "grid";

export async function registerKindOf(db: Firestore, runId: string): Promise<RegisterKind> {
  try {
    return (await runNamedByIntake(db, runId)) ? "line" : "grid";
  } catch (err) {
    console.error("[register page] whether an intake names the run could not be read", runId, err instanceof Error ? err.message : String(err));
    return "grid";
  }
}
