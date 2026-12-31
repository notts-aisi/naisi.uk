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
    "lead:four decisions go to Ready to send: accept, the waiting list with the lead's line, another course and not this time",
    "lead:one person is put on hold with a reason",
    "negative:a reviewer opening an admin-only page is told there is no form here, and an admin-only request is refused",
    "negative:an Autumn application still opens and draws what its record holds",
    "approvals:one admin approves several waiting accounts in turn, reloading between: each leaves the queue, a member approved by them",
    "approvals:an approval made while a second admin has the queue open leaves no card there after its refresh; the other account stays",
    "smoke:a seeded member signs in through the login form and reaches the member area",
    // The week editor's steps belong to the course editor, which no audit of the apply, review and decide journey covers.
    "editor:the intake's lead opens week 1 from Edit on the intake's Weeks tab, and the editor draws it on a page of its own",
    "editor:a section's title typed in place is not stored until Save, then Saved at shows and the week holds the title",
    "editor:after a reload the section's title is the one saved",
    "editor:with a title typed and not saved, the browser's Back asks first, and staying keeps the title typed",
    // The week page's list of sections, seen as a participant in a real browser at two widths: a check on the
    // stylesheet's two forms of a row, which no audit of that journey covers either.
    "editor:seen as a participant, the week's list of sections draws one form of each row for the width, read once aloud",
    // The week editor's own steps again, back on its page.
    "editor:in the panel, a section's due, a reading's minutes and note, and a second question are saved, and the note reloads",
    "editor:words in a section's opening words are made bold and linked from the toolbar, saved, and stored with their marks",
    "editor:a section added from the rail, titled and moved up, and a reading taken out, are stored by Save in that order",
    "editor:in the panel, a task's Fewest words and a written answer's Most words are saved, and a participant reads each range",
    "editor:with a title typed and not saved, See it as draws the week as typed, Back to editing keeps it, and nothing is saved",
    "editor:a Google Doc pasted into a text splits at its headings and says what it kept; undo takes it back, and a last paste saves",
    "editor:readings dragged by the keyboard and the mouse land where the line shows and are saved, and one is copied to week 2",
    "editor:the Weeks tab says week 1's sections, its minutes so far and what it lacks, and its Edit opens the editor",
    "editor:outcomes with two lines put in order and Go further with a piece and its link are saved and seen as a participant",
    // A course's Start here in the editor, on a page of its own: the course editor's again, which no audit of that journey covers.
    "editor:Start here opened from the Weeks tab takes a heading typed in place, is saved, and See it as shows the new section",
    // Start here's toolbar under the course page's top bar, measured scrolled in a real browser at two widths: the course
    // editor's own, which no audit covers.
    "editor:a long Start here, scrolled at 1,050 and 320 px, keeps its toolbar under the top bar and Date from the course in view",
    "editor:a Google Doc brought in from the week's menu shows what it made, is added, undone, added again and stored by Save",
    "editor:the lead fills the empty week 2 from an earlier term with Start from another term, ids kept, and opens it in the editor",
    "editor:In the session switched to people working in pairs is saved, and the group's pairs page asks for pairs for that week",
    // A date from the course in Start here and a term typed into the Glossary, on pages of their own: the course editor's again.
    "editor:Start here takes First day from Date from the course, stored as its name and read as a date; the Glossary takes a term",
    "editor:Course details opened from the Weeks tab takes a new tagline, saved, and the course's public page shows it",
    "editor:the lead replaces week 2, holding a reading somebody ticked, from another term after its question; its History lists it",
    "editor:the public page from the Weeks tab takes a journey step's day from its date field, saved, and the course page shows it",
    "editor:Mark as ready is off while the week lacks minutes, then marks the week ready through its route, which publishes it",
    // Adding a facilitator by hand belongs to the course's facilitators, which no audit of the apply, review and decide
    // journey covers.
    "lead:the lead adds a facilitator by hand, emailing nobody: listed with no group as needing availability, refused a new group",
    // Applying to facilitate the course belongs to the course's facilitators too, which no audit of the apply, review
    // and decide journey covers.
    "lead:a member on nothing applies to facilitate: answers, confirms their week, sends, reloads, sees it sent, no email",
    // The week editor's top bar measured in a real browser at one width: the course editor's own, which no audit covers.
    "editor:at 1,050 px the top bar keeps Save in the window and See it as clear of the menu, and the rail and panel sit under it",
    // An intake's People list and a person's panel: the course's own staff pages, which no audit of the apply, review
    // and decide journey covers.
    "people:an intake's lead opens People, shows its participants and finds one by name, and the list draws those rows alone",
    "people:a name pressed opens that person's panel beside the list with focus on its heading, the filter and search kept",
    "people:a note half typed for one person is gone when another name is pressed, and that panel's empty box saves nothing",
    "people:closing the panel gives the keyboard back to the name that opened it, and the list is as it was",
    "people:an admin makes a reviewer a lead from the panel and takes them off again, the pills following and nobody emailed",
    "people:taking off the one lead left says the intake would then have no lead, and Keep as lead changes nothing",
    "people:on a phone a name far down the list opens the person's page at its top, with their panel in view",
    // Inviting somebody to facilitate belongs to the course's facilitators as well, which no audit of the apply, review
    // and decide journey covers.
    "lead:the lead invites a member on nothing after its test, who says yes on their own page and is listed with no group",
    // The running course's coursework grid and session report belong to a course under way, which no audit of the
    // apply, review and decide journey covers.
    "coursework:the lead's Coursework tab: a row a group, the reading list's week at the top with its counts, a count in each row",
    "coursework:a filter narrows the grid to the rows its count says, and a group's link leaves that group alone with its own count",
    "coursework:at phone width the tab draws one week at a time, each group with its people, and the page does not scroll sideways",
    "coursework:Home has the Work to read card with its count, and its Start reading opens the reading view at the first to read",
    "coursework:the lead is offered no press that sends, and reads the feedback waiting and that an admin sends those emails",
    "coursework:an admin opens the feedback emails' list, its test first, and closes it without sending; the mailbox did not grow",
    "session:a facilitator on a phone opens the report from a finished register, and part one lists only who came, Online beside one",
    "session:one person is noted as not having done the reading, with a note typed once the box has the keyboard",
    "session:Save and go to the questions puts the focus on the questions' heading, and Back to part 1 still holds the note",
    "session:the three questions are answered and Send my report sends it, saying all done for the week",
    "session:the intake's lead reads on the reports page how it went, the hand asked for and the note with the person's name",
    "session:the person noted finds nothing of the note on any of their course pages, and the mailbox did not grow",
    // Deciding an application to facilitate belongs to the course's facilitators as well, which no audit of the apply,
    // review and decide journey covers.
    "lead:the lead reads an application to facilitate, says no with a note, is told its email did not go, sends it again once",
  ]);
  for (const [spec, list] of Object.entries(STEPS)) {
    for (const step of list) {
      assert.ok(named.has(`${spec}:${step}`) || OWN_JOURNEY.has(`${spec}:${step}`), `${spec}.spec.mjs step ${JSON.stringify(step)} answers no row and is not listed as the journey's own`);
    }
  }
});
