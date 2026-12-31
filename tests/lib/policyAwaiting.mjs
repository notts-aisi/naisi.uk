/**
 * How a walk of `tests/privacy-policy.test.mjs` reads the registry of what
 * waits for the next policy version (`tests/policy-awaiting.registry.mjs`).
 *
 * A walk finds every file under `src` that does a thing the policy speaks of,
 * and holds them to a named list, each with a reason true of the policy as it
 * stands. An entry of the registry holds a file FOR ONE WALK, written
 * `{ file, walk }`, where `walk` is the description that walk passes to its
 * helper. A file the walk finds that is on no list passes when an entry holds
 * it for that walk: the policy does not say it yet, and the entry's id names
 * the step's entry in a list kept outside the repository. A held file
 * satisfies its own walk and no other, so a file on one walk's list can be
 * held for a second walk that newly finds it. A file on a walk's list and held
 * for the same walk is one or the other, and fails; so does a held file its
 * walk no longer finds (a dead entry).
 *
 * Pure functions of their arguments, so `tests/policy-awaiting.test.mjs` runs
 * each over made-up lists that break it.
 */

/** The files the registry holds for one walk, named by the walk's description. */
export function heldFor(awaiting, walk) {
  return new Set(awaiting.flatMap((entry) => entry.files.filter((held) => held.walk === walk).map((held) => held.file)));
}

/** The files a walk found that are on no list and that no entry holds for it: each a failure. */
export function filesOnNoList(found, expected, held) {
  return found.filter((file) => !expected.has(file) && !held.has(file));
}

/** The files on a walk's list that an entry also holds for it: each a failure. */
export function filesOnBoth(expected, held) {
  return [...expected.keys()].filter((file) => held.has(file)).sort();
}

/** The files an entry holds for a walk that the walk does not find: each a dead entry, and a failure. */
export function heldNotFound(found, held) {
  const seen = new Set(found);
  return [...held].filter((file) => !seen.has(file)).sort();
}

/** The file an item of a walk stands for: the item, or the first part of a pair such as `[file, calls]`. */
export const fileOf = (item) => (Array.isArray(item) ? item[0] : item);

/** What a walk found, less the files held for it, in the order it found them. */
export function withoutHeld(found, held) {
  return found.filter((item) => !held.has(fileOf(item)));
}

/** What a walk's failure says to do with a file it found on no list. */
export function bothWaysOut(walk) {
  return (
    "Either put it on this list, with a reason that is true of the policy as it stands, or, when the policy " +
    "does not say it yet, put `{ file, walk }` in the `files` of the entry of tests/policy-awaiting.registry.mjs " +
    `whose id names the step's entry in the list kept outside the repository, with walk: ${JSON.stringify(walk)}.`
  );
}

/** What a walk's failure says of a file that is on its list and held for it. */
export const ONE_OR_THE_OTHER =
  "A file is one or the other for a walk: on its list, with a reason true of the policy as it stands, or held " +
  "for it in the registry (tests/policy-awaiting.registry.mjs) while the policy does not say it yet.";

/** What a walk's failure says of a file an entry holds for it that it no longer finds. */
export const DEAD_ENTRY =
  "An entry of tests/policy-awaiting.registry.mjs holds these files for this walk, and the walk does not find " +
  "them. Take them out of the entry, or hold them for the walk that finds them.";
