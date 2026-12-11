/**
 * A RUN THAT AN INTAKE LEADS TO CANNOT BE DESTROYED WHILE ITS TERM EXISTS (run via `npm test`).
 *
 * `runDestroyBlockers` is run for real against a small stand-in for the terms
 * collection. The blocker is in the destroy dialog's own list, in its own
 * words, names the term, appears once per term that leads to the run, and
 * does not appear for a run no intake leads to, for a combined form that
 * names a run, or for another run.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLoader } from "./lib/tsLoader.mjs";

const { loadTs } = createLoader({ stubs: new Map([["server-only", "export {};"]]) });
const { runDestroyBlockers } = await loadTs("lib/firestore/courseDeletion.ts");

function dbOf(rounds) {
  const queries = [];
  return {
    queries,
    collection(name) {
      return {
        where(field, op, value) {
          queries.push([name, field, op, value]);
          return {
            get: async () => ({ docs: rounds.filter((round) => round.data[field] === value).map((round) => ({ id: round.id, data: () => round.data })) }),
          };
        },
      };
    },
  };
}

const draft = (id) => ({ id, status: "draft", applicationsOpenAt: null, applicationsCloseAt: null });
const term = (id, label, programmes) => ({ id, data: { formVersion: 3, label, programmes } });

describe("runDestroyBlockers and the intakes that lead to a run", () => {
  test("a run an intake leads to is blocked, in words that name the term", async () => {
    const db = dbOf([term("spring-2027__t3rm0001", "Spring 2027", { agi: { runId: "run-a" }, tech: { runId: "run-b" } })]);
    assert.deepEqual(await runDestroyBlockers(db, draft("run-a")), ["Spring 2027’s applications to this course lead to this run."]);
    assert.deepEqual(await runDestroyBlockers(db, draft("run-b")), ["Spring 2027’s applications to this course lead to this run."]);
  });

  test("a run no intake leads to is not blocked, and a combined form (version 2) that names it does not count", async () => {
    const db = dbOf([term("spring-2027__t3rm0001", "Spring 2027", { agi: { runId: "run-a" } }), { id: "autumn-2026__sm4llt3rm", data: { formVersion: 2, label: "Autumn 2026", programmes: { agi: { runId: "run-c" } } } }]);
    assert.deepEqual(await runDestroyBlockers(db, draft("run-z")), []);
    assert.deepEqual(await runDestroyBlockers(db, draft("run-c")), []);
  });

  test("one line per term that leads to it, and the others in the list are kept beside it", async () => {
    const db = dbOf([term("a__x", "Spring 2027", { agi: { runId: "run-a" } }), term("b__y", "Summer 2027", { agi: { runId: "run-a" } })]);
    const blockers = await runDestroyBlockers(db, { ...draft("run-a"), status: "applications-open" });
    assert.equal(blockers.length, 3);
    assert.match(blockers[0], /Applications for this run are currently open/);
    assert.deepEqual(blockers.slice(1), ["Spring 2027’s applications to this course lead to this run.", "Summer 2027’s applications to this course lead to this run."]);
  });

  test("a term with no readable label is named by its id, and a damaged programmes map blocks nothing and throws nothing", async () => {
    const db = dbOf([{ id: "c__z", data: { formVersion: 3, programmes: { agi: { runId: "run-a" } } } }, { id: "d__w", data: { formVersion: 3, programmes: "nope" } }, { id: "e__v", data: { formVersion: 3, programmes: { agi: null } } }]);
    assert.deepEqual(await runDestroyBlockers(db, draft("run-a")), ["c__z’s applications to this course lead to this run."]);
  });

  test("it asks one equality on one field, which needs no index of its own", async () => {
    const db = dbOf([]);
    await runDestroyBlockers(db, draft("run-a"));
    assert.deepEqual(db.queries, [["admissionRounds", "formVersion", "==", 3]]);
  });

  test("the sentence is in the engine, word for word", () => {
    const engine = readFileSync(new URL("../src/lib/firestore/courseDeletion.ts", import.meta.url), "utf8");
    assert.match(engine, /\}’s applications to this course lead to this run\./);
  });
});
