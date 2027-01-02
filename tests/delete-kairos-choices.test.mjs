/**
 * The script an admin runs by hand to delete every Kairos choice
 * (`scripts/delete-kairos-choices.mjs`, its work in
 * `scripts/lib/deleteKairosChoices.mjs`), against a stand-in for Firestore.
 *
 * Run with `npm test` (no emulator, no credentials, no network).
 *
 *  1. NO DEFAULT PROJECT. Without `--project`, with one that is not one of
 *     the two, or with an argument it does not know, it refuses: the script
 *     itself, run as a process, stops before it sets anything up. And while
 *     `FIRESTORE_EMULATOR_HOST` is set, which would point it at the emulator
 *     whatever the project, it refuses too, saying so.
 *  2. A DRY RUN UNLESS TOLD. Without `--apply` nothing is deleted.
 *  3. `--apply` EMPTIES THE COLLECTION AND TOUCHES NO OTHER, in batches, and
 *     a second run finds none.
 *  4. COUNTS ONLY. What it prints holds no id, no name and no address, and no
 *     document's fields are read at all.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { COLLECTION, PROJECTS, deleteKairosChoices, emulatorRefusal, errorLine, parseArgs, reportLines } from "../scripts/lib/deleteKairosChoices.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = join(REPO_ROOT, "scripts", "delete-kairos-choices.mjs");

/**
 * A stand-in for Firestore holding documents by path, recording every
 * collection asked for and every write. A document's fields are never handed
 * out: `data()` throws, so a script that read one would fail here.
 */
function fakeDb(paths) {
  const docs = new Map(paths.map((path) => [path, { marker: `fields of ${path}` }]));
  const asked = [];
  const writes = [];
  const commits = [];
  return {
    asked,
    writes,
    commits,
    paths: () => [...docs.keys()].sort(),
    collection(name) {
      asked.push(name);
      const inIt = () => [...docs.keys()].filter((path) => path.startsWith(`${name}/`) && path.split("/").length === 2);
      const snapshot = () => {
        const found = inIt().map((path) => ({
          id: path.split("/")[1],
          ref: { path },
          data() {
            throw new Error("a document's fields were read");
          },
        }));
        return { docs: found, size: found.length };
      };
      return {
        select: (...fields) => {
          assert.deepEqual(fields, [], "the script asks for a field of a document");
          return { get: async () => snapshot() };
        },
        get: async () => {
          throw new Error("the collection was read whole, fields and all");
        },
      };
    },
    batch() {
      const pending = [];
      return {
        delete(ref) {
          pending.push(ref.path);
        },
        set() {
          throw new Error("the script wrote a document");
        },
        update() {
          throw new Error("the script changed a document");
        },
        async commit() {
          commits.push(pending.length);
          for (const path of pending) {
            writes.push(path);
            docs.delete(path);
          }
        },
      };
    },
  };
}

/** Some of each: the collection's documents, keyed by made-up uids, and the collections beside it. */
function world(choices = 3) {
  const uids = Array.from({ length: choices }, (_, at) => `uid-person-${String(at + 1).padStart(4, "0")}`);
  return {
    uids,
    db: fakeDb([
      ...uids.map((uid) => `${COLLECTION}/${uid}`),
      "users/uid-person-0001",
      "surveyAnswers/answer-one",
      "dataExports/row-one",
      `${COLLECTION}Archive/uid-person-0001`,
    ]),
  };
}

describe("1. no default project, and nothing it does not know", () => {
  test("the arguments: a project of the two is required, --apply is the only other word it takes", () => {
    assert.deepEqual([...PROJECTS].sort(), ["naisi-uk", "naisi-uk-dev"]);
    assert.ok(parseArgs([]).error, "no project was taken as one");
    assert.ok(parseArgs(["--apply"]).error, "--apply alone was taken as a project");
    assert.ok(parseArgs(["--project"]).error);
    assert.ok(parseArgs(["--project", "somewhere-else"]).error);
    assert.ok(parseArgs(["--project", "naisi-uk", "--yes"]).error);
    assert.deepEqual(parseArgs(["--project", "naisi-uk-dev"]), { project: "naisi-uk-dev", apply: false });
    assert.deepEqual(parseArgs(["--apply", "--project", "naisi-uk"]), { project: "naisi-uk", apply: true });
  });

  test("the script, run as a process, refuses before it sets anything up", () => {
    // Pointed at a local address nothing answers on, so a script that got
    // past its refusal could reach nothing real.
    const env = { ...process.env, FIRESTORE_EMULATOR_HOST: "127.0.0.1:9", GOOGLE_APPLICATION_CREDENTIALS: join(REPO_ROOT, "no-such-credentials.json") };
    delete env.GCLOUD_PROJECT;
    delete env.GOOGLE_CLOUD_PROJECT;
    for (const args of [[], ["--apply"], ["--project", "somewhere-else", "--apply"], ["--project", "naisi-uk", "--force"]]) {
      const run = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: REPO_ROOT, env, encoding: "utf8" });
      assert.equal(run.status, 2, `${JSON.stringify(args)}: ${run.stderr}`);
      assert.match(run.stderr, /--project naisi-uk-dev or --project naisi-uk|Unknown argument/, JSON.stringify(args));
      assert.equal(run.stdout, "", `${JSON.stringify(args)} printed something besides its refusal`);
    }
  });

  test("while the emulator's host variable is set at all, even empty, it refuses, saying why", () => {
    assert.equal(emulatorRefusal({}), null);
    assert.equal(emulatorRefusal({ GCLOUD_PROJECT: "naisi-uk" }), null);
    for (const host of ["127.0.0.1:8080", "localhost:8080", ""]) {
      assert.match(emulatorRefusal({ FIRESTORE_EMULATOR_HOST: host }) ?? "", /^FIRESTORE_EMULATOR_HOST is set in this shell, so this would count the emulator, not the project\./, JSON.stringify(host));
    }
  });

  test("the script, run as a process with a project it takes while the emulator's host variable is set, refuses before it sets anything up", () => {
    // The emulator's address is one nothing answers on, so a script that got
    // past its refusal would reach nothing at all, and fail here.
    const env = { ...process.env, FIRESTORE_EMULATOR_HOST: "127.0.0.1:9", GOOGLE_APPLICATION_CREDENTIALS: join(REPO_ROOT, "no-such-credentials.json") };
    delete env.GCLOUD_PROJECT;
    delete env.GOOGLE_CLOUD_PROJECT;
    for (const args of [["--project", "naisi-uk-dev"], ["--project", "naisi-uk", "--apply"]]) {
      const run = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: REPO_ROOT, env, encoding: "utf8" });
      assert.equal(run.status, 2, `${JSON.stringify(args)}: ${run.stderr}`);
      assert.match(run.stderr, /FIRESTORE_EMULATOR_HOST is set in this shell, so this would count the emulator, not the project\./, JSON.stringify(args));
      assert.equal(run.stdout, "", `${JSON.stringify(args)} printed something besides its refusal`);
    }
  });
});

describe("2. a dry run unless told", () => {
  test("without --apply it counts and deletes nothing", async () => {
    const { db } = world(3);
    const before = db.paths();
    const counts = await deleteKairosChoices(db, { apply: false });
    assert.deepEqual(counts, { found: 3, deleted: 0, left: 3 });
    assert.deepEqual(db.paths(), before, "a dry run deleted something");
    assert.deepEqual(db.writes, []);
    assert.deepEqual(reportLines({ apply: false }, counts), ["Found 3 Kairos choice documents.", "Dry run: deleted 0. Add --apply to delete them."]);
  });
});

describe("3. --apply empties the collection and touches no other", () => {
  test("every document of the collection goes, nothing else does, and a second run finds none", async () => {
    const { db, uids } = world(3);
    const others = db.paths().filter((path) => !path.startsWith(`${COLLECTION}/`));
    const counts = await deleteKairosChoices(db, { apply: true });
    assert.deepEqual(counts, { found: 3, deleted: 3, left: 0 });
    assert.deepEqual(db.paths(), others, "a document outside the collection went, or one inside it stayed");
    assert.deepEqual([...db.writes].sort(), uids.map((uid) => `${COLLECTION}/${uid}`));
    assert.deepEqual([...new Set(db.asked)], [COLLECTION], "the script asked for another collection");
    assert.deepEqual(reportLines({ apply: true }, counts), ["Found 3 Kairos choice documents.", "Deleted 3. 0 left."]);
    const again = await deleteKairosChoices(db, { apply: true });
    assert.deepEqual(again, { found: 0, deleted: 0, left: 0 });
    assert.deepEqual(reportLines({ apply: true }, again), ["Found 0 Kairos choice documents.", "Deleted 0. 0 left."]);
  });

  test("a collection bigger than one batch goes in batches of at most 400", async () => {
    const { db } = world(901);
    const counts = await deleteKairosChoices(db, { apply: true });
    assert.deepEqual(counts, { found: 901, deleted: 901, left: 0 });
    assert.deepEqual(db.commits, [400, 400, 101]);
    assert.equal(db.paths().filter((path) => path.startsWith(`${COLLECTION}/`)).length, 0);
  });

  test("an empty collection is a count of none", async () => {
    const db = fakeDb(["users/uid-person-0001"]);
    assert.deepEqual(await deleteKairosChoices(db, { apply: true }), { found: 0, deleted: 0, left: 0 });
    assert.deepEqual(db.writes, []);
    assert.deepEqual(reportLines({ apply: true }, { found: 1, deleted: 1, left: 0 }), ["Found 1 Kairos choice document.", "Deleted 1. 0 left."]);
  });
});

describe("4. counts only", () => {
  test("nothing it prints holds an id, a name or an address, and an error loses its document path", async () => {
    const { db, uids } = world(5);
    const lines = [
      ...reportLines({ apply: false }, await deleteKairosChoices(db, { apply: false })),
      ...reportLines({ apply: true }, await deleteKairosChoices(db, { apply: true })),
    ];
    for (const line of lines) {
      assert.match(line, /^(Found \d+ Kairos choice documents?\.|Deleted \d+\. \d+ left\.|Dry run: deleted 0\. Add --apply to delete them\.)$/, line);
      for (const uid of uids) assert.ok(!line.includes(uid), `a line names ${uid}`);
      assert.doesNotMatch(line, /@|uid-/);
    }
    const failed = errorLine(Object.assign(new Error(`5 NOT_FOUND: no entity kairosChoices/${uids[0]}\nat a stack line`), { code: 5 }));
    assert.equal(failed, "Stopped (5): 5 NOT_FOUND: no entity kairosChoices/(a document)");
    assert.ok(!failed.includes(uids[0]));
  });
});
