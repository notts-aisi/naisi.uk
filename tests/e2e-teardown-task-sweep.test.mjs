/**
 * The term fixture's teardown sweeps `tasks` once more after the run is gone
 * (run via `npm test`, Node's built-in test runner, no dependencies).
 *
 * WHY. The deployed dev backend shares the database the browser suite seeds
 * into, and its scheduler jobs (the unmarked-register follow-up and the held
 * next-week-email cards) mint a `tasks` row, with the run's id as
 * `sourceRef.cohortId`, for a live run, for example one that holds an
 * unfinished register 60 to 84 hours past its session.
 * A tick that read the run before the teardown deleted it can write that task
 * after the teardown's first sweep of `tasks`, and the run then reported "TEARDOWN
 * LEFT 1 ROW(S) BEHIND" with every spec green. The first sweep has to stay
 * (a task is also minted by a member opening a page), and a second one has to
 * come AFTER the run, its groups and its weeks are deleted, so a tick that
 * starts later finds nothing to scan and one already in flight is very unlikely
 * to write after it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = readFileSync(join(ROOT, "scripts/e2e-fixtures/worlds/course-hub-term.mjs"), "utf8");

/** The text of `teardownTerm`, from its signature to the next top-level section rule. */
function teardownBody() {
  const start = SOURCE.indexOf("export async function teardownTerm(");
  assert.ok(start >= 0, "teardownTerm is not in the term world any more");
  const end = SOURCE.indexOf("// Two points at once", start);
  assert.ok(end > start, "could not find where teardownTerm ends");
  return SOURCE.slice(start, end);
}

test("teardownTerm sweeps tasks after the run, its groups and its weeks are deleted, and before the accounts", () => {
  const body = teardownBody();
  const sweeps = [...body.matchAll(/fixtureQuery\("tasks"\)\.where\("sourceRef\.cohortId", "==", runId\)/g)].map(
    (m) => m.index,
  );
  assert.ok(sweeps.length >= 2, "the first sweep of tasks is needed too, and a second one after the run is gone");
  const runDeleted = body.indexOf('fixtureDoc("courseRuns", runId).delete()');
  const groupsDeleted = body.indexOf('fixtureQuery("courseGroups").where("runId", "==", runId)');
  const accounts = body.indexOf("for (const account of accounts) {\n    // The users document first");
  assert.ok(runDeleted > 0 && groupsDeleted > 0 && accounts > 0, "teardownTerm no longer has the steps this guard orders");
  const last = sweeps[sweeps.length - 1];
  assert.ok(last > runDeleted, "the last sweep of tasks comes before the run is deleted, so a tick that read the run can still land a card behind it");
  assert.ok(last > groupsDeleted, "the last sweep of tasks comes before the run's groups are deleted");
  assert.ok(last < accounts, "the last sweep of tasks comes after the accounts' deletion starts, past the last point the count could be taken");
  assert.ok(sweeps[0] < runDeleted, "the first sweep moved to after the run: a member's mirrored card would then wait on the run");
});

test("the late sweep says what it removed, by source and never by a person", () => {
  const body = teardownBody();
  const late = body.slice(body.lastIndexOf('fixtureQuery("tasks")'));
  assert.match(late, /source \$\{JSON\.stringify\(doc\.data\(\)\.source \?\? null\)\}/);
  assert.doesNotMatch(late.split("for (const account of accounts)")[0], /completerUids|email|displayName/);
});
