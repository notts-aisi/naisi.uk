import { createHash } from "node:crypto";
import type { ConfirmationTestStanding } from "../confirmationTest";
import type { IntakeSettingsDoc } from "../model";
import { ELSEWHERE_SAMPLE, elsewhereEmail } from "./elsewhereEmail";

/**
 * THE TEST OF "ASK IF THEY CAN GET ELSEWHERE"'S EMAIL, AND WHETHER IT STILL
 * COUNTS: the mechanism every email of an intake is tested by
 * (`../confirmationTest.ts`, `../whenFree/askTest.ts`). The email may go
 * only after somebody has sent themselves it, as it is worded now, for THIS
 * intake. The record is `intakeSettings.emailTests["free-elsewhere"]`
 * (`byUid`, `at`, and a fingerprint of the words it went with); it stops
 * counting the moment a sentence changes, because the comparison is made
 * here, where it is used.
 *
 * Pure: no Firestore import and no clock.
 */

/** The kind, in `emailTests`. */
export const ELSEWHERE_TEST_KIND = "free-elsewhere" as const;

/** What the email says now, drawn with fixed sample values. */
export function elsewhereFingerprint(email = elsewhereEmail(ELSEWHERE_SAMPLE)): string {
  return createHash("sha256").update(JSON.stringify([ELSEWHERE_TEST_KIND, email]), "utf8").digest("hex");
}

export function elsewhereTestStanding(settings: Pick<IntakeSettingsDoc, "emailTests">): ConfirmationTestStanding {
  const test = settings.emailTests[ELSEWHERE_TEST_KIND];
  if (!test) return { state: "none" };
  return { state: test.wording === elsewhereFingerprint() ? "fresh" : "stale", byUid: test.byUid, at: test.at };
}

/** Has somebody tested the email as it is worded now, for this intake? */
export function elsewhereTestIsCurrent(settings: Pick<IntakeSettingsDoc, "emailTests">): boolean {
  return elsewhereTestStanding(settings).state === "fresh";
}
