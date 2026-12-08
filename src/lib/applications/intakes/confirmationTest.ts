import { createHash } from "node:crypto";
import { CONFIRMATION_SAMPLE, confirmationLines } from "./confirmationWords";
import type { IntakeSettingsDoc } from "./model";

/**
 * THE TEST OF AN INTAKE'S CONFIRMATION EMAIL, AND WHETHER IT STILL COUNTS.
 *
 * An intake cannot take applications until an admin has sent themselves the
 * email an applicant is sent when they send an application, as it is worded
 * now. The record of that test is `intakeSettings.emailTests.confirmation`
 * and carries a fingerprint of the wording it went with. It stops counting the
 * moment the wording changes, because the comparison is made here, where the
 * test is used, and nothing has to remember to stamp a change.
 *
 * Two things read this file: the writer that opens applications
 * (`updateIntake`), and whatever records a test. The second stores
 * {@link confirmationWordingFingerprint} of the settings as they stood when
 * the test went, and nothing else, so the two always compare like with like.
 *
 * Pure: no Firestore import and no clock.
 */

/**
 * What the intake's confirmation email says now: the email's own sentences,
 * drawn with fixed sample values (`./confirmationWords.ts`, which the template
 * draws from and writes nothing beside), and the intake's own subject and
 * body, if it has any. Editing a sentence of the template changes this, and so
 * makes every test already recorded stale. `lines` is for a test to hand in
 * the words as they would be after an edit.
 */
export function confirmationWordingFingerprint(
  settings: Pick<IntakeSettingsDoc, "outcomeWording">,
  lines = confirmationLines(CONFIRMATION_SAMPLE, settings.outcomeWording.confirmation),
): string {
  const worded = settings.outcomeWording.confirmation;
  const line = JSON.stringify(["confirmation", worded?.subject ?? "", worded?.body ?? "", lines]);
  return createHash("sha256").update(line, "utf8").digest("hex");
}

/** Where an intake stands on its confirmation test: none sent, one that no longer counts, or one that does. */
export type ConfirmationTestStanding =
  | { state: "none" }
  | { state: "stale" | "fresh"; byUid: string; at: Date | null };

export function confirmationTestStanding(
  settings: Pick<IntakeSettingsDoc, "emailTests" | "outcomeWording">,
): ConfirmationTestStanding {
  const test = settings.emailTests.confirmation;
  if (!test) return { state: "none" };
  const fresh = test.wording === confirmationWordingFingerprint(settings);
  return { state: fresh ? "fresh" : "stale", byUid: test.byUid, at: test.at };
}

/** Has an admin tested the confirmation email as it is worded now? */
export function confirmationTestIsCurrent(
  settings: Pick<IntakeSettingsDoc, "emailTests" | "outcomeWording">,
): boolean {
  return confirmationTestStanding(settings).state === "fresh";
}
