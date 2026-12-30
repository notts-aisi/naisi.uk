import { createHash } from "node:crypto";
import { confirmationTestStanding, confirmationWordingFingerprint, type ConfirmationTestStanding } from "../confirmationTest";
import type { IntakeSettingsDoc } from "../model";
import {
  OUTCOME_SAMPLE,
  OUTCOME_SAMPLE_MOVED,
  OUTCOME_SAMPLE_WITH_GROUP,
  WITHDRAWN_SAMPLE,
  outcomeLines,
  withdrawnMessageTemplate,
  type OutcomeEmailKind,
} from "./words";

/**
 * THE TEST OF EACH OF AN INTAKE'S OUTCOME EMAILS, AND WHETHER IT STILL COUNTS.
 *
 * The confirmation email's mechanism (`../confirmationTest.ts`), extended to
 * the ten kinds a decision sends: a kind may go only after somebody has sent
 * themselves that kind, as it is worded now, for THIS intake. The record is
 * `intakeSettings.emailTests.<kind>` (`byUid`, `at`, and a fingerprint of the
 * wording it went with); it stops counting the moment the wording changes,
 * because the comparison is made here, where the test is used.
 *
 * `confirmation` is answered by the confirmation module itself, so the two
 * cannot disagree. Pure: no Firestore import and no clock.
 */

/**
 * What an intake's kind says now: the email's own sentences with fixed sample values, and the intake's own wording.
 * The Interview email is taken over its two test forms (in person; remote at a new time), which together carry every
 * sentence it can say, and the Accepted email over its two (before the groups are made; naming a group); a withdrawal over its one form and the approved words its message box starts from; every other
 * kind over the one.
 */
export function outcomeWordingFingerprint(
  kind: OutcomeEmailKind,
  settings: Pick<IntakeSettingsDoc, "outcomeWording">,
  lines = outcomeLines(kind, OUTCOME_SAMPLE, settings.outcomeWording[kind]),
): string {
  const worded = settings.outcomeWording[kind];
  const parts: unknown[] = [kind, worded?.subject ?? "", worded?.body ?? "", lines];
  if (kind === "interview") parts.push(outcomeLines(kind, OUTCOME_SAMPLE_MOVED, worded));
  // A place's two forms: a place that names a group is the second, which its test sends too.
  if (kind === "accept") parts.push(outcomeLines(kind, OUTCOME_SAMPLE_WITH_GROUP, worded));
  // A withdrawal's message box starts from approved words, which its test sends: a change to them makes the test stale.
  if (kind === "withdrawn") parts.push(withdrawnMessageTemplate(WITHDRAWN_SAMPLE));
  const line = JSON.stringify(parts);
  return createHash("sha256").update(line, "utf8").digest("hex");
}

export type EmailTestStanding = ConfirmationTestStanding;

export function outcomeTestStanding(kind: OutcomeEmailKind, settings: Pick<IntakeSettingsDoc, "emailTests" | "outcomeWording">): EmailTestStanding {
  const test = settings.emailTests[kind];
  if (!test) return { state: "none" };
  const fresh = test.wording === outcomeWordingFingerprint(kind, settings);
  return { state: fresh ? "fresh" : "stale", byUid: test.byUid, at: test.at };
}

/** Has somebody tested this kind as it is worded now? */
export function outcomeTestIsCurrent(kind: OutcomeEmailKind, settings: Pick<IntakeSettingsDoc, "emailTests" | "outcomeWording">): boolean {
  return outcomeTestStanding(kind, settings).state === "fresh";
}

/** The confirmation's own standing, so a screen can list every kind through one door. */
export { confirmationTestStanding, confirmationWordingFingerprint };
