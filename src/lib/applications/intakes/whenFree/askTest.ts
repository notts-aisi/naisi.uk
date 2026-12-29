import { createHash } from "node:crypto";
import type { ConfirmationTestStanding } from "../confirmationTest";
import type { IntakeSettingsDoc } from "../model";
import { FREE_ASK_SAMPLE, FREE_ASK_VERSIONS, freeAskEmail } from "./askEmail";

/**
 * THE TEST OF "ASK N PEOPLE"'S EMAIL, AND WHETHER IT STILL COUNTS: the
 * mechanism every email of an intake is tested by (`../confirmationTest.ts`,
 * `../decide/outcomeTest.ts`). The email may go only after somebody has sent
 * themselves it, as it is worded now, for THIS intake. The record is
 * `intakeSettings.emailTests["free-confirm"]` (`byUid`, `at`, and a
 * fingerprint of the words it went with); it stops counting the moment a
 * sentence changes, because the comparison is made here, where it is used.
 *
 * ONE TEST, BOTH VERSIONS: the email has a version for somebody with times on
 * file and one for somebody without (`./askEmail.ts`). The test sends both,
 * and the fingerprint is of both, so a test on record covers both as they are
 * worded now, and neither version can go to anybody until somebody has seen
 * both: a test made before the second version existed, of the first alone,
 * no longer counts.
 *
 * Pure: no Firestore import and no clock.
 */

/** The kind, in `emailTests`. */
export const FREE_ASK_TEST_KIND = "free-confirm" as const;

/** What the email says now, both versions, drawn with fixed sample values. */
export function freeAskFingerprint(emails = FREE_ASK_VERSIONS.map((timesOnFile) => freeAskEmail({ ...FREE_ASK_SAMPLE, timesOnFile }))): string {
  return createHash("sha256").update(JSON.stringify([FREE_ASK_TEST_KIND, ...emails]), "utf8").digest("hex");
}

export function freeAskTestStanding(settings: Pick<IntakeSettingsDoc, "emailTests">): ConfirmationTestStanding {
  const test = settings.emailTests[FREE_ASK_TEST_KIND];
  if (!test) return { state: "none" };
  return { state: test.wording === freeAskFingerprint() ? "fresh" : "stale", byUid: test.byUid, at: test.at };
}

/** Has somebody tested the email as it is worded now, for this intake? */
export function freeAskTestIsCurrent(settings: Pick<IntakeSettingsDoc, "emailTests">): boolean {
  return freeAskTestStanding(settings).state === "fresh";
}
