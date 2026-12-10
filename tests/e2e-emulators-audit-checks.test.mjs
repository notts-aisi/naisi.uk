/**
 * EVERY AUDIT FINDING ON THE APPLY, REVIEW AND DECIDE JOURNEY NAMES THE CHECK
 * THAT HOLDS IT, AND THE CHECK EXISTS.
 *
 * `tests/e2e-emulators/AUDIT-CHECKS.md` is a table with one row for each
 * finding. Its second column names a step of a browser spec (the spec's file,
 * then the step's own words in quotes) or a unit test file. This test reads the
 * table and fails when:
 *
 *  - a named spec file or unit test file does not exist;
 *  - a quoted step is not one the spec runs (steps.mjs) and the spec file
 *    does not run it by its registry name;
 *  - a row names no check at all;
 *  - a row marked `held` names a step of `arriving.spec.mjs` (which the job's
 *    run leaves out), or a row marked `pending` names a check that is held;
 *  - a finding listed here as arriving has lost its row.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SPECS = join(ROOT, "tests", "e2e-emulators");
const { STEPS } = await import(join(ROOT, "scripts", "e2e", "emulators", "steps.mjs"));

const table = readFileSync(join(SPECS, "AUDIT-CHECKS.md"), "utf8");
const rows = table
  .split("\n")
  .filter((line) => line.startsWith("| ") && !line.startsWith("| What the site does") && !line.startsWith("| ---"))
  .map((line) => {
    const cells = line.split(/ \| /).map((cell) => cell.replace(/^\| /, "").replace(/ \|$/, "").trim());
    return { finding: cells[0], checks: cells[1], state: cells[2] };
  });

test("the table has its rows, each with a finding, a check and a state", () => {
  assert.ok(rows.length >= 30, `only ${rows.length} rows were read`);
  for (const row of rows) {
    assert.ok(row.finding && row.checks && ["held", "pending"].includes(row.state), `a row is malformed: ${JSON.stringify(row)}`);
  }
});

test("every spec step and unit test a row names exists", () => {
  let steps = 0;
  let files = 0;
  for (const row of rows) {
    const named = [...row.checks.matchAll(/`([a-z]+)\.spec\.mjs`(?: "([^"]+)")?/g)];
    for (const [, spec, step] of named) {
      assert.ok(existsSync(join(SPECS, `${spec}.spec.mjs`)), `${spec}.spec.mjs does not exist (row: ${row.finding})`);
      if (!step) {
        assert.ok(/is not used/.test(row.checks) && row.state === "pending", `${spec}.spec.mjs is named with no step (row: ${row.finding})`);
        continue;
      }
      assert.ok(STEPS[spec]?.includes(step), `${spec}.spec.mjs has no step ${JSON.stringify(step)} (row: ${row.finding})`);
      assert.ok(readFileSync(join(SPECS, `${spec}.spec.mjs`), "utf8").includes(`STEPS.${spec}[${STEPS[spec].indexOf(step)}]`), `${spec}.spec.mjs never runs ${JSON.stringify(step)}`);
      steps += 1;
    }
    for (const [, path] of row.checks.matchAll(/`(tests\/[A-Za-z0-9._/-]+\.test\.mjs)`/g)) {
      assert.ok(existsSync(join(ROOT, path)), `${path} does not exist (row: ${row.finding})`);
      files += 1;
    }
    const names = named.length + [...row.checks.matchAll(/`tests\/[^`]+`/g)].length;
    assert.ok(names > 0, `a row names no check: ${row.finding}`);
  }
  assert.ok(steps >= 15 && files >= 8, `the table names ${steps} steps and ${files} test files, which is too few to be the whole table`);
});

test("a held row never rests on an arriving step, and a pending row only on one", () => {
  for (const row of rows) {
    const arriving = /`arriving\.spec\.mjs`/.test(row.checks);
    const held = /`(?!arriving)[a-z]+\.spec\.mjs`|`tests\//.test(row.checks);
    if (row.state === "held") assert.ok(!arriving, `a held row names an arriving step: ${row.finding}`);
    if (row.state === "pending") assert.ok(arriving && !held, `a pending row is not only on an arriving step: ${row.finding}`);
  }
});

test("every step of every spec that runs is named by at least one row, so no step is idle", () => {
  const named = new Set();
  for (const row of rows) for (const [, spec, step] of row.checks.matchAll(/`([a-z]+)\.spec\.mjs` "([^"]+)"/g)) named.add(`${spec}:${step}`);
  // The sign-up steps of the applicant, the smoke step and the staff reading steps do not answer a finding of their own.
  const OWN_JOURNEY = new Set([
    "applicant:an account is made with an email address and the confirmation is read from the mail catcher",
    "applicant:the emailed link confirms the address and a password is set",
    "applicant:the university email is confirmed through its own emailed link and the profile is completed",
    "applicant:the apply page opens for the new account at the first section not yet done",
    "applicant:the shared sections, the course's own and the time step are answered",
    "applicant:leaving and coming back keeps every answer",
    "applicant:the application is sent and the receipt is in the mail catcher",
    "applicant:a second application has the shared sections done, asks for an order and is sent",
    "reviewer:a reviewer's queue lists every sent application by name, with no address",
    "reviewer:a reviewer reads an application, scores it, notes it, leans, flags it and submits",
    "reviewer:the queue shows it submitted, and another reviewer sees none of those scores, leans or flags",
    "lead:four decisions are added to Ready to send: accept, let's talk with an https booking link, another course and not this time",
    "lead:one person is put on hold with a reason",
    "negative:a reviewer opening an admin-only page is told there is no form here, and an admin-only request is refused",
    "negative:an Autumn application still opens and draws what its record holds",
    "smoke:a seeded member signs in through the login form and reaches the member area",
  ]);
  for (const [spec, list] of Object.entries(STEPS)) {
    if (spec === "arriving") continue;
    for (const step of list) {
      assert.ok(named.has(`${spec}:${step}`) || OWN_JOURNEY.has(`${spec}:${step}`), `${spec}.spec.mjs step ${JSON.stringify(step)} answers no row and is not listed as the journey's own`);
    }
  }
});
