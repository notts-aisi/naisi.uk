/**
 * `kairosChoices/{uid}`: WHAT A PERSON LAST SAID ABOUT THEIR NAME AND
 * PROGRAMME RECORD GOING TO KAIROS, one document per person who ever changed
 * it: `{ uid, shared, at, via }`.
 *
 * NOTHING ASKS, READS OR WRITES IT ANY MORE. No file with names goes to
 * Kairos, no survey draws the box and Profile has no section, so no page or
 * route reads a choice and none writes one. The documents written before then
 * stay until they are deleted: with the person's account (`accountDeletion.ts`
 * through `deleteKairosChoice` in `./choice.ts`, the one thing in `src` that
 * touches the collection), or all at once by the script an admin runs by hand
 * (`scripts/delete-kairos-choices.mjs`). `tests/kairos-choice.test.mjs` walks
 * the tree for anything else that names it.
 *
 * Server-only in both directions: firestore.rules shuts the collection to
 * every browser, its owner's included.
 */
export const KAIROS_CHOICES_COLLECTION = "kairosChoices";
