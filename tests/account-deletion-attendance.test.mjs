/**
 * `clearCourseAttendanceMarks` from the account-deletion cascade, EXECUTED.
 *
 * ## Why this step gets a real test
 *
 * A register is SHARED: one document per (group, session), with the member's
 * uid as a MAP KEY in three different maps. `records` holds their marks;
 * `participantNotes` holds a facilitator's prose ABOUT them, which is personal
 * data written by another student and reachable by a subject access request;
 * `excusedInAdvance` holds when they told us they could not make the session.
 * Deleting an account has to take all three, and it has to take them WITHOUT
 * deleting the document, because the document is the whole group's session.
 *
 * Three ways that goes wrong, each of them silent:
 *  · Clearing only `records` leaves the notes behind in a collection that is
 *    `read, write: if false`, with nothing naming the uid: unreachable and
 *    undeletable.
 *  · Deleting the document erases the marks of everyone else in the room.
 *  · Using a dotted `"participantNotes.<uid>"` string re-interprets a uid as a
 *    nested field PATH, so a uid containing a dot would clear the wrong key
 *    (or nothing). It has to be a `FieldPath`.
 *
 * Faked: `firebase-admin/firestore` (sentinels this store can interpret) and
 * `server-only`. The function under test is the real one. Nothing here can
 * reach a Firestore project.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");

const SPECIFIER = /(\bfrom\s*|\bimport\s*\(?\s*)(["'])([^"']+)\2/g;

/** A field path, kept as an object so an assertion can read its segments. */
const FIRESTORE_STUB =
  "export const FieldValue = {\n" +
  "  serverTimestamp: () => ({ __op: 'serverTimestamp' }),\n" +
  "  arrayUnion: (...values) => ({ __op: 'arrayUnion', values }),\n" +
  "  arrayRemove: (...values) => ({ __op: 'arrayRemove', values }),\n" +
  "  increment: (by) => ({ __op: 'increment', by }),\n" +
  "  delete: () => ({ __op: 'delete' }),\n" +
  "};\n" +
  "export class FieldPath {\n" +
  "  constructor(...segments) { this.segments = segments; }\n" +
  "  static documentId() { return '__name__'; }\n" +
  "}\n" +
  "export const Timestamp = { fromDate: (d) => d, now: () => new Date() };";

const STUBS = new Map([
  ["server-only", "export {};"],
  ["firebase-admin/firestore", FIRESTORE_STUB],
]);

function resolveLocalTs(specifier, fromFile) {
  const base = specifier.startsWith("@/")
    ? join(SRC, specifier.slice(2))
    : resolve(dirname(fromFile), specifier);
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts")]) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

const graph = new Map();
let tsc = null;

function dataUrl(source) {
  return `data:text/javascript;base64,${Buffer.from(source, "utf8").toString("base64")}`;
}

function stubUrl(key) {
  const cached = graph.get(key);
  if (cached) return cached;
  const url = dataUrl(STUBS.get(key));
  graph.set(key, url);
  return url;
}

async function transpileToDataUrl(file) {
  if (STUBS.has(file)) return stubUrl(file);
  const cached = graph.get(file);
  if (cached) return cached;

  const { outputText } = tsc.transpileModule(readFileSync(file, "utf8"), {
    fileName: file,
    compilerOptions: {
      target: tsc.ScriptTarget.ES2022,
      module: tsc.ModuleKind.ESNext,
    },
  });

  const rewrites = new Map();
  for (const [, , , specifier] of outputText.matchAll(SPECIFIER)) {
    if (rewrites.has(specifier)) continue;
    if (STUBS.has(specifier)) {
      rewrites.set(specifier, stubUrl(specifier));
    } else if (specifier.startsWith(".") || specifier.startsWith("@/")) {
      const target = resolveLocalTs(specifier, file);
      if (!target) throw new Error(`cannot resolve "${specifier}" imported from ${file}`);
      rewrites.set(specifier, await transpileToDataUrl(target));
    } else {
      // The scan is a regex over source text, so a plain string literal can
      // look like an import: "su-import", in the membership module the
      // deletion cascade now reaches, carries the word import inside it and
      // the match that follows is not a module specifier at all. Anything
      // that will not resolve is left exactly as it was written.
      try {
        rewrites.set(specifier, import.meta.resolve(specifier));
      } catch {
        // Not a module. Leave the source alone.
      }
    }
  }

  const rewritten = outputText.replace(
    SPECIFIER,
    (whole, prefix, quote, specifier) =>
      rewrites.has(specifier)
        ? `${prefix}${quote}${rewrites.get(specifier)}${quote}`
        : whole,
  );
  const url = dataUrl(rewritten);
  graph.set(file, url);
  return url;
}

async function loadTs(relativePath) {
  if (!tsc) {
    try {
      tsc = (await import("typescript")).default;
    } catch (err) {
      throw new Error(
        "the `typescript` devDependency is not installed. Run `npm install`.",
        { cause: err },
      );
    }
  }
  return import(await transpileToDataUrl(join(SRC, relativePath)));
}

// ---------------------------------------------------------------------------
// A Firestore small enough to read: one collection, the one query this
// function makes, and batched field-path updates that apply together.
// ---------------------------------------------------------------------------

function makeDb(registers) {
  const docs = new Map(
    Object.entries(registers).map(([id, data]) => [id, structuredClone(data)]),
  );
  const deletedDocs = [];

  function snapshot(entries) {
    return {
      empty: entries.length === 0,
      size: entries.length,
      docs: entries.map(([id, data]) => ({
        id,
        exists: true,
        ref: { id },
        data: () => structuredClone(data),
      })),
    };
  }

  function collection(name) {
    if (name !== "courseAttendance") throw new Error(`unexpected collection ${name}`);
    const query = (filters) => ({
      where(field, op, value) {
        return query([...filters, [field, op, value]]);
      },
      orderBy() {
        return query(filters);
      },
      limit() {
        return query(filters);
      },
      startAfter() {
        // Every fixture here fits in one page, so a cursor would only be
        // exercising the fake rather than the function.
        return query([["__none__", "==", "__none__"]]);
      },
      async get() {
        return snapshot(
          [...docs.entries()].filter(([, data]) =>
            filters.every(([field, , value]) => data[field] === value),
          ),
        );
      },
    });
    return query([]);
  }

  return {
    collection,
    batch() {
      const writes = [];
      return {
        update(ref, fieldPath, value) {
          writes.push([ref.id, fieldPath, value]);
        },
        delete(ref) {
          deletedDocs.push(ref.id);
        },
        async commit() {
          for (const [id, fieldPath, value] of writes) {
            const doc = docs.get(id);
            if (!doc) throw new Error(`NOT_FOUND: ${id}`);
            // A FieldPath is the ONLY form this fake honours, which is the
            // point: a dotted string would silently do nothing here, exactly
            // as it would silently do the wrong thing in Firestore.
            if (!fieldPath || !Array.isArray(fieldPath.segments)) {
              throw new Error(
                "a map key must be cleared with a FieldPath, not a dotted string",
              );
            }
            const [map, key] = fieldPath.segments;
            if (value?.__op !== "delete") throw new Error("expected a delete sentinel");
            if (doc[map] && typeof doc[map] === "object") delete doc[map][key];
          }
        },
      };
    },
    raw: docs,
    deletedDocs,
  };
}

const { clearCourseAttendanceMarks, deleteCourseRequestsOf } = await loadTs("lib/firestore/accountDeletion.ts");

function register(overrides = {}) {
  return {
    runId: "run1",
    groupId: "grp1",
    records: { gone: "present", stays: "absent" },
    participantNotes: { gone: "Asked a good question about deceptive alignment." },
    ...overrides,
  };
}

// ---------------------------------------------------------------------------

test("both map keys go, and the rest of the register stays", async () => {
  const db = makeDb({ run1__grp1__w01: register() });

  const cleared = await clearCourseAttendanceMarks(db, ["run1"], "gone");

  assert.equal(cleared, 1);
  const doc = db.raw.get("run1__grp1__w01");
  assert.equal("gone" in doc.records, false, "their mark is gone");
  assert.equal("gone" in doc.participantNotes, false, "and so is the note about them");
  assert.equal(doc.records.stays, "absent", "everyone else's session is untouched");
  assert.deepEqual(db.deletedDocs, [], "the register document itself is never deleted");
});

// ---------------------------------------------------------------------------
// The scan's end. A run's registers are read a page at a time, and the scan
// throws when it stops without having drained, so that its caller keeps the
// person's places (the only index back to the runs) for a second try. An
// empty page is an end like any other.

/** The page size the scan reads by, from the source: a fixture that ends exactly on a page has to follow it. */
const PAGE_SIZE = Number(
  /const COURSE_PAGE_SIZE = (\d+);/.exec(readFileSync(join(SRC, "lib", "firestore", "accountDeletion.ts"), "utf8"))?.[1],
);

test("a run with no register yet has drained: nothing to clear, and nothing thrown", async () => {
  const db = makeDb({});
  assert.equal(await clearCourseAttendanceMarks(db, ["run1"], "gone"), 0);
});

test("a run with no register does not stop the runs after it", async () => {
  const db = makeDb({ run2__grp1__w01: register({ runId: "run2" }) });
  assert.equal(await clearCourseAttendanceMarks(db, ["run1", "run2", "run3"], "gone"), 1);
  assert.deepEqual(db.raw.get("run2__grp1__w01").records, { stays: "absent" });
});

test("registers that end exactly on a page have drained, and every one is cleared", async () => {
  assert.ok(Number.isInteger(PAGE_SIZE) && PAGE_SIZE > 1, "the scan's page size could not be read from the source");
  const exact = Object.fromEntries(
    Array.from({ length: PAGE_SIZE }, (_, i) => [`run1__grp1__s${String(i).padStart(4, "0")}`, register()]),
  );
  const db = makeDb(exact);
  assert.equal(await clearCourseAttendanceMarks(db, ["run1"], "gone"), PAGE_SIZE);
  assert.ok([...db.raw.values()].every((doc) => !("gone" in doc.records) && doc.records.stays === "absent"));
});

/**
 * The walk for the class: a paged scan under `src` that carries a `drained`
 * flag and throws when it is not set. Every way out of such a loop has to set
 * the flag first: a `break` that does not is a scan that ended and then says
 * it did not. What it reads is the loop from `let drained = false` to the
 * `if (!drained)` that follows it; a scan that tracks its end some other way
 * is not seen.
 */
function scanBreaksThatDoNotDrain(source) {
  const lines = source.split("\n");
  const findings = [];
  for (let at = 0; at < lines.length; at += 1) {
    if (!/\blet drained = false;/.test(lines[at])) continue;
    let end = at + 1;
    while (end < lines.length && !/\bif \(!drained\)/.test(lines[end])) end += 1;
    for (let i = at + 1; i < end; i += 1) {
      if (!/\bbreak;/.test(lines[i])) continue;
      let before = i - 1;
      while (before > at && lines[before].trim() === "") before -= 1;
      if (!/\bdrained = true;/.test(lines[before])) findings.push(i + 1);
    }
  }
  return findings;
}

function sourceFilesUnder(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) sourceFilesUnder(full, out);
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

test("every paged scan in src that throws when it has not drained says it has before every break", () => {
  const findings = [];
  let scans = 0;
  for (const file of sourceFilesUnder(SRC)) {
    const source = readFileSync(file, "utf8");
    scans += (source.match(/\blet drained = false;/g) ?? []).length;
    for (const line of scanBreaksThatDoNotDrain(source)) findings.push(`${relative(REPO_ROOT, file).split(sep).join("/")}:${line}`);
  }
  assert.ok(scans >= 2, "the walk found fewer scans than the tree has, so it is reading it wrongly");
  assert.deepEqual(findings, [], "a break that leaves a scan without setting drained makes its check throw for a scan that ended. Set drained = true first.");
});

test("the walk reads the scan of the Feedback tab's record of what each reader last looked at, which says when it has not drained", () => {
  const source = readFileSync(join(SRC, "lib", "firestore", "courseLookedAt.ts"), "utf8");
  assert.equal((source.match(/\blet drained = false;/g) ?? []).length, 1, "its one paged scan carries the flag the walk reads");
  assert.match(source, /\bif \(!drained\) throw new Error\(/);
  assert.deepEqual(scanBreaksThatDoNotDrain(source), []);
});

test("the walk can fail: a bare break on an empty page, and it is not fooled by one that sets the flag", () => {
  const bare = "let drained = false;\nfor (;;) {\n  const snap = await q.get();\n  if (snap.empty) break;\n  if (snap.size < N) {\n    drained = true;\n    break;\n  }\n}\nif (!drained) throw new Error();";
  assert.deepEqual(scanBreaksThatDoNotDrain(bare), [4]);
  const held = bare.replace("  if (snap.empty) break;", "  if (snap.empty) {\n    drained = true;\n    break;\n  }");
  assert.deepEqual(scanBreaksThatDoNotDrain(held), []);
  // A break in a loop that carries no such flag is nothing to this walk.
  assert.deepEqual(scanBreaksThatDoNotDrain("for (const a of b) {\n  if (a) break;\n}"), []);
});

test("a note with no mark is still cleared", async () => {
  // A facilitator writes notes about the people they have something to say
  // about, so a register can hold a note for somebody it never marked. Testing
  // the two keys separately is what stops a `records`-shaped filter from
  // deciding this document does not qualify.
  const db = makeDb({
    run1__grp1__w02: register({
      records: { stays: "present" },
      participantNotes: { gone: "Quiet this week, worth checking in." },
    }),
  });

  assert.equal(await clearCourseAttendanceMarks(db, ["run1"], "gone"), 1);
  assert.deepEqual(db.raw.get("run1__grp1__w02").participantNotes, {});
  assert.deepEqual(db.raw.get("run1__grp1__w02").records, { stays: "present" });
});

test("a mark with no note is cleared without inventing a notes map", async () => {
  const db = makeDb({
    run1__grp1__w03: register({ participantNotes: {} }),
  });

  assert.equal(await clearCourseAttendanceMarks(db, ["run1"], "gone"), 1);
  assert.deepEqual(db.raw.get("run1__grp1__w03").records, { stays: "absent" });
  assert.deepEqual(db.raw.get("run1__grp1__w03").participantNotes, {});
});

test("a register naming nobody relevant is not written to at all", async () => {
  const db = makeDb({
    run1__grp1__w04: register({
      records: { stays: "present" },
      participantNotes: { other: "Led the discussion." },
    }),
  });

  assert.equal(await clearCourseAttendanceMarks(db, ["run1"], "gone"), 0);
  assert.deepEqual(db.raw.get("run1__grp1__w04").participantNotes, {
    other: "Led the discussion.",
  });
});

test("a hand-edited register with a malformed map is survivable", async () => {
  // `uid in map` throws on a non-object, and this collection is written by
  // routes today but was hand-editable in the console yesterday.
  const db = makeDb({
    run1__grp1__w05: register({ participantNotes: "not a map" }),
  });

  assert.equal(await clearCourseAttendanceMarks(db, ["run1"], "gone"), 1);
  assert.equal("gone" in db.raw.get("run1__grp1__w05").records, false);
});

test("occurrence-2 registers are swept by the same scan", async () => {
  // The scan is a query on `runId` plus a document-id page, never a list of
  // week ids, so a second session in a week is reached with no change: the
  // exact reason the occurrence dimension kept register ids constructable.
  const db = makeDb({
    "run1__grp1__w01": register(),
    "run1__grp1__w01-2": register(),
  });

  assert.equal(await clearCourseAttendanceMarks(db, ["run1"], "gone"), 2);
  for (const id of ["run1__grp1__w01", "run1__grp1__w01-2"]) {
    assert.equal("gone" in db.raw.get(id).records, false, id);
    assert.equal("gone" in db.raw.get(id).participantNotes, false, id);
  }
});

test("when they told us in advance they could not make a session goes too, with the mark it came with", async () => {
  const db = makeDb({
    run1__grp1__w06: register({
      records: { gone: "excused", stays: "excused" },
      participantNotes: {},
      excusedInAdvance: { gone: "2026-11-16T09:00:00.000Z", stays: "2026-11-16T10:00:00.000Z" },
    }),
  });

  assert.equal(await clearCourseAttendanceMarks(db, ["run1"], "gone"), 1);
  const doc = db.raw.get("run1__grp1__w06");
  assert.deepEqual(doc.records, { stays: "excused" });
  assert.deepEqual(doc.excusedInAdvance, { stays: "2026-11-16T10:00:00.000Z" }, "somebody else's word is untouched");
});

test("a register holding only their word in advance still qualifies", async () => {
  // A facilitator may have taken the mark over and cleared it; the note of
  // when they told us stays theirs, and goes with their account.
  const db = makeDb({
    run1__grp1__w07: register({ records: { stays: "present" }, participantNotes: {}, excusedInAdvance: { gone: "2026-11-16T09:00:00.000Z" } }),
  });

  assert.equal(await clearCourseAttendanceMarks(db, ["run1"], "gone"), 1);
  assert.deepEqual(db.raw.get("run1__grp1__w07").excusedInAdvance, {});
});

test("when they said they were joining a session online, and where the register records they were, go too", async () => {
  const db = makeDb({
    run1__grp1__w08: register({
      records: { gone: "present", stays: "late" },
      participantNotes: {},
      onlineSaid: { gone: "2026-11-23T09:00:00.000Z", stays: "2026-11-23T10:00:00.000Z" },
      online: { gone: true, stays: false },
    }),
  });

  assert.equal(await clearCourseAttendanceMarks(db, ["run1"], "gone"), 1);
  const doc = db.raw.get("run1__grp1__w08");
  assert.deepEqual(doc.records, { stays: "late" });
  assert.deepEqual(doc.onlineSaid, { stays: "2026-11-23T10:00:00.000Z" }, "somebody else's word is untouched");
  assert.deepEqual(doc.online, { stays: false }, "where somebody else was is untouched");
  assert.deepEqual(db.deletedDocs, [], "the shared register was deleted");
});

test("a register holding only their word that they were joining online still qualifies, and so does one holding only where they were", async () => {
  // Said before a session nobody marked yet: no mark, no note, only the word.
  // And a hand-edited register could keep where they were after the mark went.
  const db = makeDb({
    run1__grp1__w09: register({ records: { stays: "present" }, participantNotes: {}, onlineSaid: { gone: "2026-11-30T09:00:00.000Z" } }),
    run1__grp1__w10: register({ records: { stays: "present" }, participantNotes: {}, online: { gone: true } }),
  });

  assert.equal(await clearCourseAttendanceMarks(db, ["run1"], "gone"), 2);
  assert.deepEqual(db.raw.get("run1__grp1__w09").onlineSaid, {});
  assert.deepEqual(db.raw.get("run1__grp1__w10").online, {});
});

test("when the group's facilitators were emailed that they can't make a session goes too; somebody else's stays", async () => {
  // Like the joining online stamp, it outlives their word (taking it back leaves it), so a register can hold it alone.
  const db = makeDb({
    run1__grp1__w15: register({ records: { stays: "present" }, participantNotes: {}, missedEmailed: { gone: "2026-12-14T09:00:00.000Z", stays: "2026-12-14T10:00:00.000Z" } }),
    run1__grp1__w16: register({ records: { stays: "present" }, participantNotes: {}, missedEmailed: { gone: "2026-12-21T09:00:00.000Z" } }),
  });
  assert.equal(await clearCourseAttendanceMarks(db, ["run1"], "gone"), 2);
  assert.deepEqual(db.raw.get("run1__grp1__w15").missedEmailed, { stays: "2026-12-14T10:00:00.000Z" }, "somebody else's record is untouched");
  assert.deepEqual(db.raw.get("run1__grp1__w16").missedEmailed, {}, "a register holding only the record still qualifies");
});

test("when the group's facilitators were emailed that they were joining online goes too, with their word; somebody else's stays", async () => {
  // The record of having told them is about the person it is keyed by, and
  // outlives their word (taking it back leaves it), so a register can hold
  // it alone.
  const db = makeDb({
    run1__grp1__w13: register({
      records: { stays: "present" },
      participantNotes: {},
      onlineSaid: { gone: "2026-12-14T09:00:00.000Z" },
      onlineEmailed: { gone: "2026-12-14T09:00:00.000Z", stays: "2026-12-14T10:00:00.000Z" },
    }),
    run1__grp1__w14: register({ records: { stays: "present" }, participantNotes: {}, onlineEmailed: { gone: "2026-12-21T09:00:00.000Z" } }),
  });

  assert.equal(await clearCourseAttendanceMarks(db, ["run1"], "gone"), 2);
  assert.deepEqual(db.raw.get("run1__grp1__w13").onlineSaid, {});
  assert.deepEqual(db.raw.get("run1__grp1__w13").onlineEmailed, { stays: "2026-12-14T10:00:00.000Z" }, "somebody else's record is untouched");
  assert.deepEqual(db.raw.get("run1__grp1__w14").onlineEmailed, {}, "a register holding only the record still qualifies");
  assert.deepEqual(db.raw.get("run1__grp1__w14").records, { stays: "present" });
  assert.deepEqual(db.deletedDocs, [], "the shared register was deleted");
});

test("who set the person's own line, and whether they were there when they facilitated, go too; who acted stays", async () => {
  // A line's stamp and a facilitator's entry are about the person they are
  // keyed by, so they go with the account, as `records` does. The uids that
  // name who acted (a stamp's byUid, a cover's byUid and covering, an
  // entry's byUid) stay, as `markedByUid` and `pushedByUid` always have.
  const db = makeDb({
    run1__grp1__w11: register({
      records: { gone: "present", stays: "absent" },
      participantNotes: {},
      setBy: { gone: { byUid: "lead", at: "2026-11-30T18:10:00.000Z", how: "cover" }, stays: { byUid: "gone", at: "2026-11-30T18:11:00.000Z", how: "cover" } },
      cover: { kind: "self", byUid: "gone", at: "2026-11-30T18:05:00.000Z", covering: ["fac"] },
      facilitatorRecord: { fac: { state: "not-there", byUid: "gone", at: "2026-11-30T18:05:00.000Z", how: "cover" } },
    }),
    run1__grp1__w12: register({
      records: { stays: "present" },
      participantNotes: {},
      facilitatorRecord: { gone: { state: "late", arrivedAt: "2026-12-07T18:40:00.000Z", byUid: "gone", at: "2026-12-07T18:40:00.000Z", how: "arrived" } },
    }),
  });

  assert.equal(await clearCourseAttendanceMarks(db, ["run1"], "gone"), 2);
  const first = db.raw.get("run1__grp1__w11");
  assert.deepEqual(Object.keys(first.setBy), ["stays"]);
  assert.equal(first.setBy.stays.byUid, "gone", "who acted on somebody else's line stays");
  assert.equal(first.cover.byUid, "gone", "who took the register stays, as markedByUid does");
  assert.equal(first.facilitatorRecord.fac.byUid, "gone");
  assert.deepEqual(db.raw.get("run1__grp1__w12").facilitatorRecord, {}, "their own entry as a facilitator goes");
  assert.deepEqual(db.deletedDocs, [], "the shared register was deleted");
});

test("when the person's own line was corrected goes too; who corrected somebody else's stays", async () => {
  // `corrected` is keyed by the person whose line it is, as `records` is, so
  // their own entry goes with the account. A stamp on somebody else's line
  // naming them as who corrected it stays, as `pushedByUid` does.
  const db = makeDb({
    run1__grp1__w13: register({
      records: { gone: "present", stays: "absent" },
      participantNotes: {},
      corrected: {
        gone: { at: "2026-12-08T10:05:00.000Z", byUid: "lead" },
        stays: { at: "2026-12-08T10:06:00.000Z", byUid: "gone" },
      },
    }),
    run1__grp1__w14: register({
      records: { stays: "present" },
      participantNotes: {},
      corrected: { gone: { at: "2026-12-15T10:05:00.000Z", byUid: "lead" } },
    }),
  });

  assert.equal(await clearCourseAttendanceMarks(db, ["run1"], "gone"), 2);
  const first = db.raw.get("run1__grp1__w13");
  assert.deepEqual(Object.keys(first.corrected), ["stays"], "their own corrected stamp goes");
  assert.equal(first.corrected.stays.byUid, "gone", "who corrected somebody else's line stays");
  assert.deepEqual(db.raw.get("run1__grp1__w14").corrected, {}, "a register holding only their stamp is found and cleared");
  assert.deepEqual(db.deletedDocs, [], "the shared register was deleted");
});

test("that an excusal stood on the person's own line goes too, with the line; somebody else's stays, and who acted stays", async () => {
  // `excusalKept` is keyed by the person whose line it is, as `records` is:
  // `true`, or the stamp of the excused line it displaced, whose `byUid`
  // names who acted and stays, as a stamp's in `setBy` does.
  const stamp = { byUid: "gone", at: "2026-11-30T18:10:00.000Z", how: "approval" };
  const db = makeDb({
    run1__grp1__w15: register({
      records: { gone: "present", stays: "late" },
      participantNotes: {},
      excusalKept: { gone: { byUid: "admin", at: "2026-11-30T18:09:00.000Z", how: "cover" }, stays: stamp },
    }),
    run1__grp1__w16: register({ records: { stays: "present" }, participantNotes: {}, excusalKept: { gone: true } }),
  });

  assert.equal(await clearCourseAttendanceMarks(db, ["run1"], "gone"), 2);
  assert.deepEqual(db.raw.get("run1__grp1__w15").excusalKept, { stays: stamp }, "somebody else's is untouched, who acted with it");
  assert.deepEqual(db.raw.get("run1__grp1__w16").excusalKept, {}, "a register holding only theirs is found and cleared");
  assert.deepEqual(db.deletedDocs, [], "the shared register was deleted");
});

test("how late they arrived and the note on their own line go too, on a register of an intake's course; who wrote a note, and who switched it online, stay as ids", async () => {
  // `lateBy` and `lineNotes` are keyed by the person whose line it is, as
  // `records` is. A note's `byUid` names who wrote it, and
  // `heldOnlineForAll.byUid` who switched it: both stay, as `setBy`'s do.
  const db = makeDb({
    run1__grp1__w17: register({
      shape: 2,
      records: { gone: "late", stays: "late" },
      participantNotes: {},
      lateBy: { gone: 30, stays: 15 },
      lineNotes: {
        gone: { text: "Came in after the break.", byUid: "fac", at: "2026-12-01T18:30:00.000Z" },
        stays: { text: "Asked to borrow a charger.", byUid: "gone", at: "2026-12-01T18:31:00.000Z" },
      },
      heldOnlineForAll: { byUid: "gone", at: "2026-12-01T17:55:00.000Z" },
    }),
    run1__grp1__w18: register({ shape: 2, records: { stays: "present" }, participantNotes: {}, lateBy: { gone: 60 } }),
    run1__grp1__w19: register({
      shape: 2,
      records: { stays: "present" },
      participantNotes: {},
      lineNotes: { gone: { text: "Said they would try next week.", byUid: "fac", at: "2026-12-15T18:30:00.000Z" } },
    }),
  });

  assert.equal(await clearCourseAttendanceMarks(db, ["run1"], "gone"), 3);
  const first = db.raw.get("run1__grp1__w17");
  assert.deepEqual(first.lateBy, { stays: 15 }, "their own how late goes, somebody else's stays");
  assert.deepEqual(Object.keys(first.lineNotes), ["stays"], "the note on their own line goes");
  assert.equal(first.lineNotes.stays.byUid, "gone", "who wrote a note on somebody else's line stays, as an id");
  assert.equal(first.heldOnlineForAll.byUid, "gone", "who switched the register online stays, as an id");
  assert.equal(first.shape, 2, "the register keeps its kind");
  assert.deepEqual(db.raw.get("run1__grp1__w18").lateBy, {}, "a register holding only their how late is found and cleared");
  assert.deepEqual(db.raw.get("run1__grp1__w19").lineNotes, {}, "a register holding only the note on their line is found and cleared");
  assert.deepEqual(db.deletedDocs, [], "the shared register was deleted");
});

// ---------------------------------------------------------------------------
// Requests go with the account: the privacy policy keeps requests "while your
// account exists, like your other records". Every request the person asked,
// and every request about them, is deleted; one the person only took or
// decided stays, naming them by an id that no longer resolves.
// ---------------------------------------------------------------------------

function makeRequestsDb(requests) {
  const docs = new Map(Object.entries(requests).map(([id, data]) => [id, structuredClone(data)]));
  const queries = [];
  function collection(name) {
    if (name !== "courseRequests") throw new Error(`unexpected collection ${name}`);
    return {
      where(field, op, value) {
        assert.equal(op, "==", "one equality, so no declared index");
        queries.push(field);
        return {
          limit(n) {
            return {
              async get() {
                const hits = [...docs.entries()].filter(([, data]) => data[field] === value).slice(0, n);
                return {
                  empty: hits.length === 0,
                  size: hits.length,
                  docs: hits.map(([id]) => ({ id, ref: { id } })),
                };
              },
            };
          },
        };
      },
    };
  }
  return {
    collection,
    batch() {
      const doomed = [];
      return {
        delete(ref) {
          doomed.push(ref.id);
        },
        async commit() {
          for (const id of doomed) docs.delete(id);
        },
      };
    },
    docs,
    queries,
  };
}

test("requests the person asked and requests about them go with the account; one they only decided stays", async () => {
  const db = makeRequestsDb({
    asked: { askedByUid: "gone", subjectUid: "someone", handlingUid: null, decidedByUid: null },
    about: { askedByUid: "facilitator", subjectUid: "gone", handlingUid: "lead", decidedByUid: null },
    both: { askedByUid: "gone", subjectUid: "gone", handlingUid: null, decidedByUid: null },
    decided: { askedByUid: "facilitator", subjectUid: "someone", handlingUid: "gone", decidedByUid: "gone" },
    other: { askedByUid: "facilitator", subjectUid: "someone", handlingUid: null, decidedByUid: null },
  });

  assert.equal(await deleteCourseRequestsOf(db, "gone"), 3, "each request is counted once");
  assert.deepEqual([...db.docs.keys()].sort(), ["decided", "other"]);
  assert.deepEqual(db.queries.slice(0, 1), ["askedByUid"]);
  assert.ok(db.queries.includes("subjectUid"), "requests about the person are read by subjectUid");
  assert.ok(!db.queries.includes("handlingUid") && !db.queries.includes("decidedByUid"), "who acted on a request is not a reason to delete it");
});

test("a request to be excused goes with the account of the person who asked; one an admin only decided stays", async () => {
  // An excused request is asked by and about the same person, and each of its
  // weeks names who decided it inside the request, never in a field the sweep
  // reads: deciding a week is no reason to delete the request.
  const db = makeRequestsDb({
    theirs: { kind: "excused", askedByUid: "gone", subjectUid: "gone", decidedByUid: "admin", change: { weeks: [{ sessionKey: "w02", decidedByUid: "admin" }] } },
    decidedByThem: { kind: "excused", askedByUid: "someone", subjectUid: "someone", decidedByUid: "gone", change: { weeks: [{ sessionKey: "w02", decidedByUid: "gone" }] } },
  });
  assert.equal(await deleteCourseRequestsOf(db, "gone"), 1, "the request is counted once");
  assert.deepEqual([...db.docs.keys()], ["decidedByThem"]);
});

test("a request to go to another session goes with the account of the person who asked; one an admin decided, replied to or took stays", async () => {
  // Asked by and about the same person; who decided, replied or took it is
  // named in fields the sweep never reads.
  const db = makeRequestsDb({
    theirs: { kind: "visit", askedByUid: "gone", subjectUid: "gone", decidedByUid: "admin", handlingUid: "admin", change: { weekNumber: 2, hostGroupId: "grpI", replies: [{ text: "Any news?", byUid: "admin" }] } },
    actedOnByThem: { kind: "visit", askedByUid: "someone", subjectUid: "someone", decidedByUid: "gone", handlingUid: "gone", change: { weekNumber: 2, hostGroupId: "grpI", replies: [{ text: "Yes.", byUid: "gone" }] } },
  });
  assert.equal(await deleteCourseRequestsOf(db, "gone"), 1, "the request is counted once");
  assert.deepEqual([...db.docs.keys()], ["actedOnByThem"]);
});

test("a message to the team goes with the account of the person who sent it; one they replied to or took stays", async () => {
  // Sent by and about the same person, with no run; who took or replied to
  // it is named in fields the sweep never reads.
  const db = makeRequestsDb({
    theirs: {
      kind: "team-message",
      runId: "",
      askedByUid: "gone",
      subjectUid: "gone",
      handlingUid: "admin",
      decidedByUid: "admin",
      change: { topic: "site", words: "Week 2's second reading link goes nowhere.", replies: [{ text: "Fixed now.", byUid: "admin" }] },
    },
    repliedByThem: {
      kind: "team-message",
      runId: "",
      askedByUid: "someone",
      subjectUid: "someone",
      handlingUid: "gone",
      decidedByUid: "gone",
      change: { topic: "else", words: "Can I bring a friend to a social?", replies: [{ text: "Yes.", byUid: "gone" }] },
    },
  });
  assert.equal(await deleteCourseRequestsOf(db, "gone"), 1, "the message is counted once");
  assert.deepEqual([...db.docs.keys()], ["repliedByThem"]);
});

test("a request to change group goes with the account of the person who asked, reason and all; one an admin decided, replied to or took stays", async () => {
  // Asked by and about the same person, with their own words; who decided,
  // replied or took it is named in fields the sweep never reads.
  const db = makeRequestsDb({
    theirs: { kind: "move", askedByUid: "gone", subjectUid: "gone", reason: "My lab runs all term.", decidedByUid: "admin", handlingUid: "admin", change: { toGroupId: "grpF", replies: [{ text: "Any news?", byUid: "admin" }] } },
    actedOnByThem: { kind: "move", askedByUid: "someone", subjectUid: "someone", decidedByUid: "gone", handlingUid: "gone", change: { toGroupId: "grpF", replies: [{ text: "Yes.", byUid: "gone" }] } },
  });
  assert.equal(await deleteCourseRequestsOf(db, "gone"), 1, "the request is counted once");
  assert.deepEqual([...db.docs.keys()], ["actedOnByThem"]);
});

test("an access-needs ask goes with the account of the person who sent it, words and all; one they replied to stays", async () => {
  const db = makeRequestsDb({
    theirs: {
      kind: "access-needs",
      runId: "",
      askedByUid: "gone",
      subjectUid: "gone",
      decidedByUid: "admin",
      change: { words: "A step-free room, please.", tellFacilitator: true, replies: [{ text: "Booked.", byUid: "admin" }] },
    },
    repliedByThem: {
      kind: "access-needs",
      runId: "",
      askedByUid: "someone",
      subjectUid: "someone",
      decidedByUid: "gone",
      change: { words: "A seat near the door.", tellFacilitator: false, replies: [{ text: "Done.", byUid: "gone" }] },
    },
  });
  assert.equal(await deleteCourseRequestsOf(db, "gone"), 1, "the ask is counted once");
  assert.deepEqual([...db.docs.keys()], ["repliedByThem"]);
});

test("the cascade calls the requests sweep, and its summary counts it", () => {
  const cascade = readFileSync(join(SRC, "lib", "firestore", "accountDeletion.ts"), "utf8");
  assert.match(cascade, /summary\.courseRequestsDeleted = await deleteCourseRequestsOf\(db, uid\);/);
  assert.match(cascade, /deleteOwnedCourseRows\(db, COURSE_REQUESTS_COLLECTION, uid, "askedByUid"\)/);
  assert.match(cascade, /deleteOwnedCourseRows\(db, COURSE_REQUESTS_COLLECTION, uid, "subjectUid"\)/);
  assert.match(cascade, /courseRequestsDeleted: 0,/);
});
