/**
 * THE WORK BEHIND `scripts/delete-kairos-choices.mjs`: every document in
 * `kairosChoices` found, and deleted only when asked. Nothing in the site
 * reads or writes the collection any more (`src/lib/kairos/model.ts`); this
 * empties what was written before.
 *
 *  - NO DEFAULT PROJECT: `--project` must name one of `PROJECTS`.
 *  - NEVER THE EMULATOR BY ACCIDENT: while `FIRESTORE_EMULATOR_HOST` is set
 *    the Admin SDK talks to the emulator whatever project it is given, so a
 *    run would count the emulator and report it as the project. It refuses
 *    instead (`emulatorRefusal`), saying so.
 *  - A DRY RUN unless `--apply` is given: it counts and deletes nothing.
 *  - COUNTS ONLY in what it says: how many it found, how many it deleted and
 *    how many are left. Never an id (each document's id is a person's uid),
 *    a name or an address, and no document's fields are read at all.
 *  - SAFE TO RUN AGAIN: a second run finds none and deletes none.
 *  - ONE COLLECTION: it reads and writes `kairosChoices` and nothing else.
 *
 * Plain JavaScript with no import of its own, so `tests/delete-kairos-choices.test.mjs`
 * drives it against a stand-in for Firestore.
 */

/** The one collection this touches. */
export const COLLECTION = "kairosChoices";

/** The only projects it may be pointed at. */
export const PROJECTS = new Set(["naisi-uk-dev", "naisi-uk"]);

/** Deletes per batch, well inside Firestore's limit of 500 writes. */
const BATCH = 400;

/** `--project <id>` (required) and `--apply` (optional), or an error to print. */
export function parseArgs(argv) {
  let project = null;
  let apply = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--project") {
      project = argv[i + 1] ?? null;
      i += 1;
    } else if (arg === "--apply") {
      apply = true;
    } else {
      return { error: `Unknown argument ${JSON.stringify(arg)}. Use --project and, to delete, --apply.` };
    }
  }
  if (!project) return { error: "Say which project: --project naisi-uk-dev or --project naisi-uk. There is no default." };
  if (!PROJECTS.has(project)) return { error: "That is not a project this may touch. Say --project naisi-uk-dev or --project naisi-uk." };
  return { project, apply };
}

/**
 * The refusal to print when the emulator's host variable is set at all (even
 * empty), or null when it is not: the script stops on it before it sets
 * anything up.
 */
export function emulatorRefusal(env) {
  if (env.FIRESTORE_EMULATOR_HOST === undefined) return null;
  return "FIRESTORE_EMULATOR_HOST is set in this shell, so this would count the emulator, not the project. Run `unset FIRESTORE_EMULATOR_HOST` and try again.";
}

/** Every document's reference in the collection, reading no field of any. */
async function refsOf(db) {
  const snap = await db.collection(COLLECTION).select().get();
  return snap.docs.map((doc) => doc.ref);
}

/**
 * Count the documents, and delete them all when `apply` is true.
 * Answers `{ found, deleted, left }`, counts only.
 */
export async function deleteKairosChoices(db, { apply }) {
  const refs = await refsOf(db);
  if (!apply) return { found: refs.length, deleted: 0, left: refs.length };
  let deleted = 0;
  for (let at = 0; at < refs.length; at += BATCH) {
    const batch = db.batch();
    const slice = refs.slice(at, at + BATCH);
    for (const ref of slice) batch.delete(ref);
    await batch.commit();
    deleted += slice.length;
  }
  return { found: refs.length, deleted, left: (await refsOf(db)).length };
}

/** What the script prints: counts and fixed words, nothing else. */
export function reportLines({ apply }, { found, deleted, left }) {
  const lines = [`Found ${found} Kairos choice document${found === 1 ? "" : "s"}.`];
  if (apply) lines.push(`Deleted ${deleted}. ${left} left.`);
  else lines.push("Dry run: deleted 0. Add --apply to delete them.");
  return lines;
}

/** An error as the script prints it: its code, or its message with any document path taken out. */
export function errorLine(err) {
  const code = err && typeof err === "object" && "code" in err ? String(err.code) : "";
  const message = err instanceof Error ? err.message : String(err);
  const clean = message.replace(/kairosChoices\/[^\s"'`]+/g, "kairosChoices/(a document)").split("\n")[0];
  return `Stopped${code ? ` (${code})` : ""}: ${clean}`;
}
