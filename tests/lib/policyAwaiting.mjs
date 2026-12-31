/**
 * How a walk of `tests/privacy-policy.test.mjs` reads the registry of what
 * waits for the next policy version (`tests/policy-awaiting.registry.mjs`).
 *
 * A walk finds every file under `src` that does a thing the policy speaks of,
 * and holds them to a named list, each with a reason true of the policy as it
 * stands. A file the walk finds that is on no list passes when an entry of
 * the registry holds it in `files`: the policy does not say it yet, and the
 * entry's id names the step's entry in a list kept outside the repository.
 * A file on the list and in an entry is one or the other, and fails.
 *
 * Pure functions of their arguments, so `tests/policy-awaiting.test.mjs` runs
 * each over made-up lists that break it.
 */

/** Every file an entry of the registry holds. */
export function awaitingFilesOf(awaiting) {
  return new Set(awaiting.flatMap((entry) => entry.files));
}

/** The files a walk found that are on no list and that no entry holds: each a failure. */
export function filesOnNoList(found, expected, awaitingFiles) {
  return found.filter((file) => !expected.has(file) && !awaitingFiles.has(file));
}

/** The files on a walk's list that an entry also holds: each a failure. */
export function filesOnBoth(expected, awaitingFiles) {
  return [...expected.keys()].filter((file) => awaitingFiles.has(file)).sort();
}

/** What a walk's failure says to do with a file it found on no list. */
export const BOTH_WAYS_OUT =
  "Either put it on this list, with a reason that is true of the policy as it stands, or, when the policy " +
  "does not say it yet, put it in the `files` of the entry of tests/policy-awaiting.registry.mjs whose id " +
  "names the step's entry in the list kept outside the repository.";

/** What a walk's failure says of a file that is on its list and in an entry. */
export const ONE_OR_THE_OTHER =
  "A file is one or the other: on the list, with a reason true of the policy as it stands, or in the " +
  "registry (tests/policy-awaiting.registry.mjs) while the policy does not say it yet.";
