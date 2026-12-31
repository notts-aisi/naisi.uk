/**
 * What waits for the next privacy policy version. Each id, written `PL-<step>-<n>`, names an entry in a list kept outside this repository.
 * An entry holds the files under src that a walk of tests/privacy-policy.test.mjs finds on none of its lists, the Firestore collections that are its, and the labels of that test it meets.
 * tests/policy-awaiting.test.mjs holds every entry, and fails a pull request into main while this list holds anything.
 */
export const AWAITING = [];
