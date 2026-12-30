/**
 * WHETHER THIS COPY OF THE SITE IS THE TEST COPY, for the week editor's one
 * staff line: weeks are finished on the test copy and carried to the live
 * site once, and changed on the live site after that.
 *
 * Decided on the server from `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, which the
 * test copy's backend sets to its own project. The line shows ONLY when the
 * site knows it is the test copy: the id EQUALS the test project's own id
 * (`TEST_PROJECT_ID`, held to `.firebaserc`'s test alias by its own test). A
 * missing, misspelt or new id shows nothing, and so does the live site's:
 * the one thing the line must never do is appear on the live site. A laptop
 * and the test harness show nothing either, which harms nobody. No hostname
 * is read.
 *
 * Pure: the caller hands it the environment, and the tests a table.
 */

/** The project the test copy of the site runs as. */
export const TEST_PROJECT_ID = "naisi-uk-dev";

export function isTestCopy(env: Readonly<Record<string, string | undefined>>): boolean {
  return (env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "").trim() === TEST_PROJECT_ID;
}
