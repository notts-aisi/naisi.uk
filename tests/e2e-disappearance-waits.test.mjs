/**
 * A browser spec that waits for something to GO picks it out by what it is,
 * not by words a press can change; and where it does use words, a reason here
 * says why those words cannot go before the write the step depends on has
 * landed.
 *
 * WHY. A button's words change the moment it is pressed ("Let it into review"
 * becomes "Letting it through…"), before its request has reached the server.
 * A wait for "the row that says Let it into review" to go therefore ends at
 * the press. The second waiting spec waited that way and closed the admin's
 * page straight after, so now and then the close cancelled the let-through
 * before the server took it, and the lead was told the application was not
 * there. A wait for the row itself to go (the row named by the person, inside
 * the block it sits in) ends only once the page has heard the answer and read
 * the list again.
 *
 * WHAT IS READ (tests/lib/disappearanceWaits.mjs, on TypeScript's parser):
 * the waits for something to go in `tests/e2e`, `tests/e2e-emulators` and
 * `scripts/e2e` (no other folder), in the forms the tree uses
 * (`waitFor({ state: "detached" | "hidden" })`, a polled `count() === 0` or
 * `!isVisible()` in a call named `wait…` or `poll…`, and
 * `waitForFunction(() => !document.querySelector(<string>))`) and the expect
 * forms (`toBeHidden`, `not.toBeVisible`, `toHaveCount(0)`). The thing waited
 * on is followed through a variable declared in the same function or the ones
 * around it, and through a helper written in the same file. Fixed words are a
 * `hasText`, a `getByText`, a role's `name`, a `getByLabel` and its kin, and a
 * text selector written as a plain string (`text=`, `:has-text(`, `:text(`); a
 * name, an address or an id is identity, not words.
 *
 * TWO REGISTRIES, each checked in both directions (an entry nothing matches
 * fails, so a reason cannot outlive its wait):
 *  - ALLOWED: a wait picked out by words, with why those words cannot go
 *    before the write it waits on has landed (or why there is no write).
 *  - UNRESOLVED: a wait the reader reads but cannot follow (a locator handed
 *    in as a parameter, a helper from another file, a negated
 *    `waitForFunction` of another shape). Each is named with its reason, their
 *    number is held to `UNRESOLVED_COUNT`, and each is reported in the test's
 *    own output, so no wait it reads passes silently.
 *
 * ITS WRITTEN LIMIT: four spellings of the same fault it does NOT read, and so
 * passes without a word:
 *  1. a text selector built from a template with substitutions
 *     (`` `li:has-text("${who.displayName}") button:has-text("${R.LET_THROUGH}")` ``);
 *  2. words in an attribute selector (`button[aria-label="Let it into review"]`);
 *  3. a wait for the pressed button to stop being enabled, picked by its state
 *     rather than its words (`row.locator("button:not([disabled])")`);
 *  4. a `waitForFunction` or polled check of any shape but the ones above
 *     (`.every(…)` over the page's buttons, `isHidden()`, `=== null`), which
 *     it does not count as a wait at all.
 * Nor does it read helpers kept outside the three folders (`tests/lib`,
 * `scripts/e2e-fixtures`; neither holds a wait today).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { disappearanceWaits } from "./lib/disappearanceWaits.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIRS = ["tests/e2e", "tests/e2e-emulators", "scripts/e2e"];

const TOAST_AFTER_ITS_ANSWER =
  "A toast drawn from the press's answer, so it can only appear after the write; the wait for it to go only clears the backdrop it lays over the page before the next press.";

/** Waits picked out by fixed words, and why each cannot end before the write its step depends on has landed. `wait` is the waited-on expression as written. */
const ALLOWED = [
  {
    file: "tests/e2e-emulators/lead.spec.mjs",
    wait: "line",
    count: 1,
    reason: "The decided card's line that the email to the person did not go, which the server draws from the application's record and no press changes (Send the email again's own words are on its button and its status line, never this one): it goes only when the page is read again after the send has answered and written when they were told, and the step has already waited for that answer.",
  },
  {
    file: "tests/e2e-emulators/editor.spec.mjs",
    wait: "view",
    count: 3,
    reason: "See it as's view of the week as typed, named for the week, which no press changes: it goes only when Back to editing or the browser's Back closes it (once with nothing typed, once with something typed, once by Back to editing), and nothing is written for it to wait on (the step then reads that the week stored is unchanged).",
  },
  {
    file: "tests/e2e-emulators/editor.spec.mjs",
    wait: 'page.getByText("Not saved yet", { exact: true })',
    count: 1,
    reason: "The editor's own line while what is typed differs from the week as stored; it goes when the title is typed back to the stored one, which writes nothing, so there is no write for it to end before.",
  },
  {
    file: "tests/e2e-emulators/editor.spec.mjs",
    wait: "firstPasted",
    count: 1,
    reason: "The words of a text a paste made, named by the heading the paste gave it, waited for once in the step's own helper for the week as it was before the paste: it goes only when Ctrl or Cmd+Z or the line's Undo puts the week back, which happens in the page and writes nothing, so there is no write for it to end before (the step then reads that the week stored is unchanged).",
  },
  {
    file: "tests/e2e-emulators/waiting.spec.mjs",
    wait: "admin.getByText(BLOCK_HEADING)",
    count: 2,
    reason: "The waiting block's own heading, which no press changes: the block goes only when the list read again after the let-through finds nobody waiting.",
  },
  {
    file: "tests/e2e-emulators/waitingtwo.spec.mjs",
    wait: "waitingRow(page, who)",
    count: 1,
    reason: "The region is picked by the waiting block's title, which no press changes; the row in it is picked by the person, and goes only after the let-through has answered and the list is read again.",
  },
  {
    file: "tests/e2e/applicant-one-flow.spec.mjs",
    wait: 'page.getByText("Tell us what to call you.")',
    count: 1,
    reason: "A message of the form's own check in the browser, gone once the name is filled in; nothing is written for it to wait on.",
  },
  {
    file: "tests/e2e/course-hub-before-survey.spec.mjs",
    wait: "group.getByText(PAGE.blank, { exact: true })",
    count: 1,
    reason: "The page's own marker on a required question left blank, gone once the question is answered on the page; no write is pending when it goes.",
  },
  {
    file: "tests/e2e/course-hub-board-rings.spec.mjs",
    wait: "legend()",
    count: 1,
    reason: "The rings view's legend, gone after a link opens the columns view and the address has changed; a view change, no write.",
  },
  {
    file: "tests/e2e/course-hub-draw.spec.mjs",
    wait: "main.getByText(WORDS.ask, { exact: true })",
    count: 1,
    reason: "The question Save asks, gone when Cancel is pressed; Cancel writes nothing.",
  },
  {
    file: "tests/e2e/course-hub-explainers-and-lead-notes.spec.mjs",
    wait: "notes().getByText(changedText)",
    count: 1,
    reason: "The note's own words, which the delete press does not change; the DELETE's answer is awaited and checked before the wait starts.",
  },
  { file: "tests/e2e/course-hub-facilitators-week.spec.mjs", wait: "toast", count: 1, reason: TOAST_AFTER_ITS_ANSWER },
  { file: "tests/e2e/course-hub-groups-go-out.spec.mjs", wait: "said", count: 1, reason: TOAST_AFTER_ITS_ANSWER },
  {
    file: "tests/e2e/course-hub-search.spec.mjs",
    wait: "dialog",
    count: 2,
    reason: "The search dialog, by its own label, gone after Enter has taken the page to the result and the address has changed; no write.",
  },
  {
    file: "tests/e2e/course-hub-sessions-and-work.spec.mjs",
    wait: "press",
    count: 1,
    reason: "Send my answer goes after the send: the POST's answer is awaited with the press and its body checked before the wait starts.",
  },
  { file: "tests/e2e/course-hub-sessions-and-work.spec.mjs", wait: "toast", count: 1, reason: TOAST_AFTER_ITS_ANSWER },
  {
    file: "tests/e2e/course-hub-sessions-and-work.spec.mjs",
    wait: "add",
    count: 1,
    reason: "Add the link goes after the save: the POST's answer is awaited with the press and checked, and the box's next sentence is waited for, before the wait starts.",
  },
  { file: "tests/e2e/course-hub-week-one-before-groups.spec.mjs", wait: "said", count: 1, reason: TOAST_AFTER_ITS_ANSWER },
  {
    file: "tests/e2e/coursework-notes.spec.mjs",
    wait: 'notes().getByText("E2E note: asks the best questions")',
    count: 1,
    reason: "The note's own words, which the delete press does not change; the DELETE's 200 is awaited before the wait starts.",
  },
  {
    file: "tests/e2e/coursework-notes.spec.mjs",
    wait: "notes().getByText(text)",
    count: 1,
    reason: "The note's own words, which the delete press does not change; the DELETE's 200 is awaited before the wait starts.",
  },
  {
    file: "tests/e2e/events-authoring.spec.mjs",
    wait: 'page.getByText("Unsaved changes")',
    count: 1,
    reason: "The editor clears Unsaved changes only after its save has been awaited (EventEditor's flush sets it after updateEvent answers), so the words go after the write.",
  },
  {
    file: "tests/e2e/member-journey.spec.mjs",
    wait: "line",
    count: 1,
    reason: "The policy line's dismissal is kept in the browser and nowhere else, gone at the press by design; there is no write to the site to wait on.",
  },
  { file: "tests/e2e/register-push.spec.mjs", wait: "said", count: 1, reason: TOAST_AFTER_ITS_ANSWER },
  {
    file: "tests/e2e/round-authoring.spec.mjs",
    wait: "picker",
    count: 1,
    reason: "The date picker, by its own label, closed by Done; a field's value in the form, nothing written until the form is saved later.",
  },
];

/** Waits the reader cannot follow, each with its reason. Held to this number. */
const UNRESOLVED = [];
const UNRESOLVED_COUNT = 0;

function walk(dir) {
  return readdirSync(join(ROOT, dir)).flatMap((name) => {
    const path = `${dir}/${name}`;
    if (statSync(join(ROOT, path)).isDirectory()) return name === "node_modules" ? [] : walk(path);
    return name.endsWith(".mjs") ? [path] : [];
  });
}

const read = (source) => disappearanceWaits(source);
const wordsOf = (source) => read(source).map((wait) => wait.words);

/** What the registries say of one file's waits: an offence for each wait that neither names. */
function judge(file, waits) {
  const offences = [];
  for (const wait of waits) {
    if (wait.unresolved && !UNRESOLVED.some((entry) => entry.file === file && entry.wait === wait.wait)) {
      offences.push(`${file}:${wait.line} waits for ${wait.wait} to go, which the reader cannot follow (${wait.unresolved}), and UNRESOLVED does not name it`);
    }
    if (wait.words.length > 0 && !ALLOWED.some((entry) => entry.file === file && entry.wait === wait.wait)) {
      offences.push(`${file}:${wait.line} waits for ${wait.wait} to go, picked out by ${wait.words.join(" and ")}`);
    }
  }
  return offences;
}

test("each way of writing the old wait is red, in the very file it was in, and the wait that mended it reads by the block's title alone", () => {
  const head = `const R = {}; const WAIT = 1;\n`;
  const SPEC = "tests/e2e-emulators/waitingtwo.spec.mjs";
  const red = (source) => assert.equal(judge(SPEC, read(source)).length, 1, `this way of writing the old wait passes the guard:\n${source}`);
  const asItWas = `${head}async function letIn(admin, who) {\n  await admin.locator("li", { hasText: who.displayName }).filter({ hasText: "Let it into review" }).waitFor({ state: "detached", timeout: WAIT });\n}`;
  const inAVariable = `${head}async function letIn(admin, who) {\n  const row = admin.locator("li", { hasText: who.displayName }).filter({ hasText: "Let it into review" }).first();\n  await row.waitFor({ timeout: WAIT });\n  await row.getByRole("button", { name: R.LET_THROUGH, exact: true }).click();\n  await row.waitFor({ state: "detached", timeout: WAIT });\n}`;
  const theButtonByName = `${head}async function letIn(admin, who) {\n  const row = admin.locator("li", { hasText: who.displayName });\n  await row.getByRole("button", { name: R.LET_THROUGH, exact: true }).waitFor({ state: "detached", timeout: WAIT });\n}`;
  const theWordsAsText = `${head}async function letIn(admin) {\n  await admin.getByText(R.LET_THROUGH).waitFor({ state: "detached", timeout: WAIT });\n}`;
  // The wait as it was; the same row kept in a variable two lines above the wait; the button found by its name; the
  // button's words found as text. Each is read for the words, and each is red against the registries as they stand.
  assert.deepEqual(wordsOf(asItWas), [['"Let it into review"']]);
  assert.deepEqual(wordsOf(inAVariable), [['"Let it into review"']]);
  assert.deepEqual(wordsOf(theButtonByName), [["R.LET_THROUGH"]]);
  assert.deepEqual(wordsOf(theWordsAsText), [["R.LET_THROUGH"]]);
  for (const source of [asItWas, inAVariable, theButtonByName, theWordsAsText]) red(source);
  // The mend: the row is picked by the person, inside the region picked by the block's title.
  const mended = read(
    `${head}const waitingRow = (page, who) => page.getByRole("region", { name: R.WAITING_TITLE }).locator("li", { hasText: who.displayName });\nconst leftWaiting = (page, who) => waitingRow(page, who).waitFor({ state: "detached", timeout: WAIT });`,
  );
  assert.deepEqual(mended.map((wait) => [wait.wait, wait.words, wait.unresolved]), [["waitingRow(page, who)", ["R.WAITING_TITLE"], null]]);
});

test("every form of a wait for something to go is read, a wait to appear is not, and what cannot be followed is reported", () => {
  const forms = read(
    [
      `async function all(page, who, waitFor, expect) {`,
      `  await page.getByText("Saving").waitFor({ timeout: 5, state: "hidden" });`,
      `  await waitFor("it to go", async () => (await page.getByRole("button", { name: "Send" }).count()) === 0);`,
      `  await waitFor("it to hide", async () => !(await page.locator("text=Sending").isVisible()));`,
      `  await page.waitForFunction(() => !document.querySelector("textarea[disabled]"));`,
      `  await expect(page.locator("#row")).toBeHidden();`,
      `  await expect(page.getByText(who.displayName)).not.toBeVisible();`,
      `  await expect(page.locator("li").filter({ has: page.getByText("Ready") })).toHaveCount(0);`,
      `  await page.getByText("Saved").waitFor({ timeout: 5 });`,
      `  await page.getByText("Saved").waitFor({ state: "visible" });`,
      `}`,
    ].join("\n"),
  );
  assert.deepEqual(
    forms.map((wait) => [wait.form, wait.words, wait.unresolved]),
    [
      ["waitFor hidden", ['"Saving"'], null],
      ["polled count 0", ['"Send"'], null],
      ["polled not visible", ['"text=Sending"'], null],
      ["waitForFunction not", [], null],
      ["expect toBeHidden", [], null],
      ["expect not.toBeVisible", [], null],
      ["expect toHaveCount(0)", ['"Ready"'], null],
    ],
  );
  const unresolved = read(
    [
      `import { cardOf } from "./elsewhere.mjs";`,
      `function first(page) { const row = page.getByText("Let it into review"); return row; }`,
      `async function second(row, page) {`,
      `  await row.waitFor({ state: "detached" });`,
      `  await cardOf(page).waitFor({ state: "detached" });`,
      `  const { sheet } = await open(page);`,
      `  await sheet.waitFor({ state: "detached" });`,
      `}`,
    ].join("\n"),
  );
  assert.deepEqual(
    unresolved.map((wait) => [wait.wait, wait.words.length, Boolean(wait.unresolved)]),
    [
      ["row", 0, true],
      ["cardOf(page)", 0, true],
      ["sheet", 0, true],
    ],
    "a wait on a name handed in, on another file's helper or on a destructured name was not reported (or another function's variable was read for it)",
  );
  assert.match(unresolved[0].unresolved, /^row is a parameter name, handed in from elsewhere$/);
});

test("no browser spec or harness file waits for something to go by words it cannot justify, and every wait the reader cannot follow is named", (t) => {
  const files = DIRS.flatMap(walk);
  assert.ok(files.length > 50, "the browser suites and their harness were not found");
  let total = 0;
  const flagged = new Map();
  const unresolved = new Map();
  const offences = [];
  for (const file of files) {
    const waits = disappearanceWaits(readFileSync(join(ROOT, file), "utf8"), file);
    offences.push(...judge(file, waits));
    for (const wait of waits) {
      total += 1;
      const key = `${file}\u0000${wait.wait}`;
      if (wait.unresolved) {
        unresolved.set(key, (unresolved.get(key) ?? 0) + 1);
        t.diagnostic(`unresolved: ${file}:${wait.line} ${wait.form} on ${wait.wait} (${wait.unresolved})`);
      }
      if (wait.words.length > 0) flagged.set(key, (flagged.get(key) ?? 0) + 1);
    }
  }
  // Read as a count so the scan cannot pass by finding nothing.
  assert.ok(total >= 40, `only ${total} waits for something to go were found: the reader has stopped matching`);
  assert.deepEqual(
    offences,
    [],
    "A wait for something to go is picked out by words a press can change. Pick it out by what it is (a name, an address, an id, " +
      "inside the block it sits in), so it ends only when the page has heard the answer and read again; or, where the words cannot " +
      "go before the write lands, say why in ALLOWED. A wait the reader cannot follow goes in UNRESOLVED with its reason.",
  );
  for (const [registry, seen] of [
    [ALLOWED, flagged],
    [UNRESOLVED, unresolved],
  ]) {
    for (const entry of registry) {
      assert.equal(seen.get(`${entry.file}\u0000${entry.wait}`) ?? 0, entry.count, `an entry covers ${entry.count} of ${entry.wait} in ${entry.file}, which has ${seen.get(`${entry.file}\u0000${entry.wait}`) ?? 0}`);
      assert.ok(typeof entry.reason === "string" && entry.reason.length > 40, `the entry for ${entry.wait} in ${entry.file} needs a reason a reader can check`);
    }
  }
  const unresolvedTotal = [...unresolved.values()].reduce((sum, n) => sum + n, 0);
  assert.equal(unresolvedTotal, UNRESOLVED_COUNT, `${unresolvedTotal} waits the reader cannot follow, where ${UNRESOLVED_COUNT} are written down`);
  assert.equal(UNRESOLVED.reduce((sum, entry) => sum + entry.count, 0), UNRESOLVED_COUNT, "UNRESOLVED and UNRESOLVED_COUNT disagree");
});
