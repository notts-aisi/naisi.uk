import { PRODUCTION_PROJECT_ID } from "@/lib/email/audience";

/**
 * WHETHER THIS COPY OF THE SITE IS THE TEST COPY, for the week editor's one
 * staff line: weeks are finished on the test copy and carried to the live
 * site once, and changed on the live site after that.
 *
 * Decided on the server from `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, which both
 * backends already set (the live one from `apphosting.yaml`, the test one
 * over it in its own settings), against the project the live site runs as
 * (`PRODUCTION_PROJECT_ID`, the one name the email audience reads, held to
 * `apphosting.yaml` by its own test). Every copy that is not running as the
 * live project (the test copy, a laptop, the test harness) is a test copy; a
 * missing or empty setting is one too, so the line is never left off a copy
 * that is not the live site for want of a setting. No hostname is read.
 *
 * Pure: the caller hands it the environment, and the tests a table.
 */
export function isTestCopy(env: Readonly<Record<string, string | undefined>>): boolean {
  return (env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "").trim() !== PRODUCTION_PROJECT_ID;
}
