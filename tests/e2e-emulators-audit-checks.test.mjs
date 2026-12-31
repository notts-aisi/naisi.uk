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
 *  - a row is not `held`: every row is held by a step that runs, or by a unit test.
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
    assert.ok(row.finding && row.checks && row.state === "held", `a row is malformed: ${JSON.stringify(row)}`);
  }
});

test("every spec step and unit test a row names exists", () => {
  let steps = 0;
  let files = 0;
  for (const row of rows) {
    const named = [...row.checks.matchAll(/`([a-z]+)\.spec\.mjs`(?: "([^"]+)")?/g)];
    for (const [, spec, step] of named) {
      assert.ok(existsSync(join(SPECS, `${spec}.spec.mjs`)), `${spec}.spec.mjs does not exist (row: ${row.finding})`);
      assert.ok(step, `${spec}.spec.mjs is named with no step (row: ${row.finding})`);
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

test("every step of every spec that runs is named by at least one row, so no step is idle", () => {
  const named = new Set();
  for (const row of rows) for (const [, spec, step] of row.checks.matchAll(/`([a-z]+)\.spec\.mjs` "([^"]+)"/g)) named.add(`${spec}:${step}`);
  // The sign-up steps of the applicant, the smoke step, the staff reading steps and the week editor's do not answer a finding of their own.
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
    "lead:four decisions are added to Ready to send: accept, the waiting list with a line from the lead, another course and not this time",
    "lead:one person is put on hold with a reason",
    "negative:a reviewer opening an admin-only page is told there is no form here, and an admin-only request is refused",
    "negative:an Autumn application still opens and draws what its record holds",
    "approvals:one admin approves several waiting accounts one after another, reloading between them, and each card leaves the queue and each stored account is a member, approved by that admin just now",
    "approvals:an approval made while a second admin session has the queue open leaves no card for that account on the second session after its own refresh, and leaves the other waiting account there",
    "smoke:a seeded member signs in through the login form and reaches the member area",
    // The week editor's steps belong to the course editor, which no audit of the apply, review and decide journey covers.
    "editor:the intake's lead opens week 1 from Edit on the intake's Weeks tab, and the editor draws it on a page of its own",
    "editor:a section's title typed in place is not stored until Save, and after Save the saved line reads Saved at and the week holds the new title",
    "editor:after a reload the section's title is the one saved",
    "editor:with a title typed and not saved, the browser's Back asks first, and staying keeps the title typed",
    // The week page's list of sections, seen as a participant in a real browser at two widths: a check on the
    // stylesheet's two forms of a row, which no audit of that journey covers either.
    "editor:seen as a participant, the week's list of sections draws one form of each row for the width (the state first in its line beside the sections, a chip above them) and a screen reader is given each row's line once",
    // The week editor's own steps again, back on its page.
    "editor:in the panel, This week sets a section's due, a reading's minutes change and its note is typed through the words slot, and a reflection takes a second question typed in place; after Save the week holds all four, and after a reload the note is drawn again",
    "editor:words typed in a section's opening words are made bold and linked from the text toolbar, saved, and stored as a week's own words with their marks",
    "editor:a section added from the rail and titled, moved up among the sections with its menu, and a reading taken out with its block's menu, are stored by Save in that order, with section 1's title typed before them",
    "editor:in the panel, a task's Fewest words and a written answer's Most words are set and saved, and the week seen as a participant says each range",
    "editor:with a title typed and not saved, See it as draws the week as typed for a participant, Back to editing keeps the typing, and nothing is saved",
    "editor:a Google Doc's words pasted into a text make each of its headings a text of its own and say under the words what was kept and left out; Ctrl or Cmd+Z straight after takes the whole paste back with nothing stored and a redo brings none of it back, the line's Undo does the same, and a last paste is stored by Save as a week's own words",
    "editor:readings dragged by the keyboard and the mouse land where the line shows and are saved, and one is copied to week 2",
    "editor:the Weeks tab says week 1's sections, its minutes so far and what it lacks, and its Edit opens the editor",
    "editor:outcomes with two lines put in order and Go further with a piece and its link are saved and seen as a participant",
    // A course's Start here in the editor, on a page of its own: the course editor's again, which no audit of that journey covers.
    "editor:Start here opened from the Weeks tab takes a heading typed in place, is saved, and See it as shows the new section",
    "editor:a Google Doc brought in from the week's menu shows what it made, is added, undone, added again and stored by Save",
    "editor:the lead fills the empty week 2 from an earlier term with Start from another term, ids kept, and opens it in the editor",
    "editor:In the session switched to people working in pairs is saved, and the group's pairs page then asks for pairs for that week",
    "editor:Mark as ready is off while the week lacks minutes, and once nothing is missing it marks the week ready through its route, which publishes it",
    // Adding a facilitator by hand belongs to the course's facilitators, which no audit of the apply, review and decide
    // journey covers.
    "lead:a facilitator the lead adds by hand, emailing nobody, is listed with no group as needing availability and refused a new group",
    // Applying to facilitate the course belongs to the course's facilitators too, which no audit of the apply, review
    // and decide journey covers.
    "lead:an approved member on nothing applies to facilitate: answers, confirms their week, sends, reloads, sees it sent, no email",
    // The week editor's top bar measured in a real browser at one width: the course editor's own, which no audit covers.
    "editor:at a window 1,050 px wide, with a title typed, what is missing said and an empty line of the outcomes refused, the top bar keeps Save in the window, See it as no narrower than its label and clear of the week's menu, and the title at least its least width, and scrolled, the rail and the panel start under it",
  ]);
  for (const [spec, list] of Object.entries(STEPS)) {
    for (const step of list) {
      assert.ok(named.has(`${spec}:${step}`) || OWN_JOURNEY.has(`${spec}:${step}`), `${spec}.spec.mjs step ${JSON.stringify(step)} answers no row and is not listed as the journey's own`);
    }
  }
});
