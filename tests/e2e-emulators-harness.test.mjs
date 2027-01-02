/**
 * THE EMULATOR BROWSER SUITE CAN ONLY EVER TOUCH THE EMULATORS, AND ITS FILES
 * SAY SO.
 *
 * `npm run e2e:emulators` (scripts/run-e2e-emulators.mjs) runs the specs in
 * tests/e2e-emulators/ against emulators it starts under a reserved `demo-`
 * project id, with seeded made-up data. What is held here, offline:
 *
 *  1. The seed files carry no address but the reserved ones (`example.com`,
 *     `example.org`, `*.invalid`, `*.test`), no `@nottingham.ac.uk`, and no
 *     real project id.
 *  2. The project id is a `demo-` one, the emulator hosts are loopback, and
 *     the ports in `firebase.browser-spec.json` are the ports in config.
 *  3. The seed refuses to write unless every environment fact says
 *     emulators-only (by execution).
 *  4. The runner builds every child's environment from a short list of names
 *     and refuses to start beside a `.env*` file.
 *  5. Every spec file registers its steps in steps.mjs and runs each by those
 *     names; the folder holds no spec the registry does not know, and the old
 *     suite's folder is untouched by this one (no spec of tests/e2e is named
 *     here). Each spec's code (its comments are not read) names
 *     `STEPS.<its own name>[n]` for every `n` of its list EXACTLY once, in the
 *     list's order, and no `n` beyond the list: a number joined in twice, one
 *     left out or two swapped is otherwise seen only by a browser run. Any other
 *     use of `STEPS` in a spec (an index that is not a written number, another
 *     spec's list, `STEPS["…"]`) is reported as unread, never passed.
 *     What it counts is where each number is WRITTEN in the spec's code, not
 *     how often the code runs it: a step written inside a helper that is
 *     called twice, or inside a loop, counts once and runs more than once; one
 *     behind an `if` not taken, after an early `return` or under `test.skip`
 *     counts once and runs never; a step's name held in a `const` and handed
 *     to `step` twice counts once. None of those shapes is in the folder (each
 *     step is written `await step(STEPS.<spec>[n], …)` straight down), and the
 *     browser run still catches them.
 *  6. The spec folder is not one the old suite's runner picks up.
 *  7. Every seeded run but the late intake's has a day for its groups to go
 *     out, worked out from the day the seed runs (a place is not sent without
 *     one), and the late intake has none.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const EMULATORS_DIR = "scripts/e2e/emulators";

const config = await import(join(ROOT, EMULATORS_DIR, "config.mjs"));
const seed = await import(join(ROOT, EMULATORS_DIR, "seed.mjs"));
const { STEPS } = await import(join(ROOT, EMULATORS_DIR, "steps.mjs"));

const RESERVED = /(^|\.)(example\.com|example\.org|example\.net|[a-z0-9-]+\.invalid|[a-z0-9-]+\.test|invalid|test|example)$/i;

test("the seed and people files carry only reserved addresses", async () => {
  const people = await import(join(ROOT, EMULATORS_DIR, "people.mjs"));
  const files = ["seed.mjs", "people.mjs", "config.mjs", "approvalsPeople.mjs"].map((name) => `${EMULATORS_DIR}/${name}`);
  const found = [];
  for (const file of files) {
    for (const match of read(file).matchAll(/[A-Za-z0-9._%+-]*@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g)) {
      // A template such as `${uid}@example.com` is read by its domain.
      found.push([file, match[0], match[1]]);
    }
  }
  assert.ok(found.length >= 2, "no address was found to check: the pattern has stopped matching");
  for (const [file, address, domain] of found) {
    assert.match(domain, RESERVED, `${file} carries ${address}, which is not on a reserved domain`);
    assert.ok(!/nottingham\.ac\.uk/i.test(domain), `${file} carries a university address`);
  }
  // The person who presses "Confirm it now" holds an address on the reserved domain the university-email rule takes
  // in emulator mode only (tests/firebase-emulator-wiring.test.mjs): no address in the seed is on a real domain.
  const withUniversity = Object.values(people.PEOPLE).filter((who) => /university\.example$/i.test(who.universityEmail ?? ""));
  assert.ok(!Object.values(people.PEOPLE).some((who) => /nottingham\.ac\.uk$/i.test(who.universityEmail ?? "")));
  assert.deepEqual(withUniversity.map((who) => who.universityEmail), [people.CONFIRMABLE_ADDRESS, people.MISTYPED_ADDRESS]);
  assert.match(people.CONFIRMABLE_ADDRESS, /^[a-z.]+@university\.example$/);
});

test("no file of the suite builds or names an address on the university's own domain, template or literal", () => {
  const files = [];
  for (const dir of [EMULATORS_DIR, "tests/e2e-emulators"]) {
    for (const name of readdirSync(join(ROOT, dir))) if (/\.(mjs|cjs|js|ts)$/.test(name)) files.push(`${dir}/${name}`);
  }
  assert.ok(files.length >= 10, "the suite's files were not found");
  for (const file of files) {
    const text = read(file);
    // Any mention of the domain in the suite: `${local}@nottingham.ac.uk` and the like, not only a literal address.
    assert.ok(!/nottingham\.ac\.uk/i.test(text.replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, "")), `${file} names the university's own domain in code`);
  }
});

test("no file in the folder names a real project, a key or a service account", () => {
  for (const name of readdirSync(join(ROOT, EMULATORS_DIR))) {
    const text = read(`${EMULATORS_DIR}/${name}`);
    for (const word of ["naisi-uk", "naisi-website", "iam.gserviceaccount.com", "BEGIN PRIVATE KEY"]) {
      assert.ok(!text.includes(word), `${name} names ${word}`);
    }
  }
});

test("the project id is a demo- one and every host is loopback, matching the emulator config", () => {
  assert.ok(config.PROJECT_ID.startsWith("demo-"));
  for (const host of [config.FIRESTORE_EMULATOR_HOST, config.AUTH_EMULATOR_HOST, config.STORAGE_EMULATOR_HOST]) {
    assert.match(host, /^127\.0\.0\.1:\d{4,5}$/);
  }
  const emulators = JSON.parse(read("firebase.browser-spec.json")).emulators;
  assert.equal(emulators.auth.port, config.PORTS.auth);
  assert.equal(emulators.firestore.port, config.PORTS.firestore);
  assert.equal(emulators.storage.port, config.PORTS.storage);
  assert.equal(emulators.hub.port, config.PORTS.hub);
  for (const name of ["auth", "firestore", "storage", "hub"]) assert.equal(emulators[name].host, "127.0.0.1");
  assert.equal(emulators.ui.enabled, false);
  // None of this mode's ports is a default another job on the machine uses.
  for (const taken of [3000, 3100, 3101, 3102, 8080, 8025, 1025, 9099, 9199, 4400, 4000]) {
    assert.ok(!Object.values(config.PORTS).includes(taken), `port ${taken} is a default`);
  }
});

test("the seed refuses unless every fact says emulators only", () => {
  const good = {
    GCLOUD_PROJECT: config.PROJECT_ID,
    FIRESTORE_EMULATOR_HOST: config.FIRESTORE_EMULATOR_HOST,
    FIREBASE_AUTH_EMULATOR_HOST: config.AUTH_EMULATOR_HOST,
  };
  assert.doesNotThrow(() => seed.assertEmulatorsOnly(good));
  const refused = [
    { ...good, GCLOUD_PROJECT: undefined },
    { ...good, GCLOUD_PROJECT: "some-real-project" },
    { ...good, GCLOUD_PROJECT: "demo-other" },
    { ...good, FIRESTORE_EMULATOR_HOST: undefined },
    { ...good, FIRESTORE_EMULATOR_HOST: "firestore.googleapis.com:443" },
    { ...good, FIRESTORE_EMULATOR_HOST: "10.0.0.5:8086" },
    { ...good, FIREBASE_AUTH_EMULATOR_HOST: undefined },
    { ...good, FIREBASE_AUTH_EMULATOR_HOST: "example.com:9096" },
    { ...good, GOOGLE_APPLICATION_CREDENTIALS: "/somewhere/key.json" },
  ];
  for (const env of refused) assert.throws(() => seed.assertEmulatorsOnly(env), /REFUSING/, JSON.stringify(env));
});

test("the seed's term is of the per-course kind and its documents carry no real person", () => {
  const docs = seed.termDocuments(new Date("2026-12-10T12:00:00Z"));
  const term = docs[`admissionRounds/${"spring-2027__bspec001"}`];
  assert.equal(term.formVersion, 3);
  assert.equal(seed.autumnDocuments()[`admissionRounds/autumn-2026__bspec000`].formVersion, 2);
  assert.ok(term.programmeIds.length >= 3);
});

test("every run but the late intake's has a day for its groups to go out, weeks after the day the seed runs in London and before week 1", async () => {
  // A place's email promises that day and none is sent without it, so the intake whose places the specs send must have
  // it on whatever day the suite runs. It is worked out from the seed's own clock: tried on the real clock and on
  // instants at a year's end and at both of London's clock changes, never against a day written down here.
  const people = await import(join(ROOT, EMULATORS_DIR, "people.mjs"));
  assert.deepEqual(seed.NO_GROUPS_DAY, [people.INTAKE.late], "a course other than the late intake's is left with no day for its groups");
  for (const now of [new Date(), new Date("2026-12-31T23:30:00Z"), new Date("2027-03-27T23:30:00Z"), new Date("2027-10-30T23:30:00Z")]) {
    const docs = seed.termDocuments(now);
    const today = seed.londonDay(now);
    const term = docs[`admissionRounds/${people.TERM}`];
    for (const [intakeId, entry] of Object.entries(term.programmes)) {
      const run = docs[`courseRuns/${entry.runId}`];
      assert.ok(run, `${intakeId} has no run`);
      if (seed.NO_GROUPS_DAY.includes(intakeId)) {
        assert.equal(run.groupsGoOutOn, null, `${intakeId} has a day for its groups, so the refusal without one is never shown`);
        continue;
      }
      assert.match(run.groupsGoOutOn, /^\d{4}-\d{2}-\d{2}$/, `${intakeId}: the day is not stored as a London day`);
      assert.ok(run.groupsGoOutOn >= seed.addDays(today, 28), `${intakeId}: groups go out on ${run.groupsGoOutOn}, under four weeks after ${today}`);
      assert.ok(entry.resultsBy < run.groupsGoOutOn && run.groupsGoOutOn < entry.week1, `${intakeId}: groups go out on ${run.groupsGoOutOn}, not between the results and week 1`);
    }
    assert.notEqual(docs[`courseRuns/${people.RUN.foundations}`].groupsGoOutOn, null, "the intake whose places the specs send has no day for its groups");
  }
});

test("the runner starts every child from a short list of names, refuses beside a .env file, and stops only what it started", () => {
  const runner = read("scripts/run-e2e-emulators.mjs");
  assert.match(runner, /const INHERITED = \[/);
  for (const dangerous of ["GOOGLE_APPLICATION_CREDENTIALS", "FIREBASE_ADMIN_PRIVATE_KEY", "GH_TOKEN", "GITHUB_TOKEN", "ANTHROPIC_API_KEY"]) {
    const list = /const INHERITED = \[([^\]]*)\]/.exec(runner)[1];
    assert.ok(!list.includes(dangerous), `${dangerous} is inherited`);
  }
  assert.ok(!/\.\.\.process\.env/.test(runner), "the runner spreads process.env into a child");
  assert.match(runner, /\\\.env/);
  assert.ok(!/\bpkill\b|\bkillall\b/.test(runner));
  assert.match(runner, /lsof/);
});

test("every spec file runs its steps by the registry's names, and the registry knows every spec", () => {
  const dir = join(ROOT, "tests", "e2e-emulators");
  const specs = readdirSync(dir).filter((n) => n.endsWith(".spec.mjs")).map((n) => n.replace(/\.spec\.mjs$/, ""));
  assert.ok(specs.length >= 1);
  for (const name of specs) {
    assert.ok(STEPS[name], `${name}.spec.mjs has no entry in steps.mjs`);
    const text = readFileSync(join(dir, `${name}.spec.mjs`), "utf8");
    assert.ok(text.includes(`recorderFor("${name}"`), `${name}.spec.mjs does not record under its own name`);
    STEPS[name].forEach((_, index) => assert.ok(text.includes(`STEPS.${name}[${index}]`), `${name}.spec.mjs never runs step ${index}`));
  }
  for (const name of Object.keys(STEPS)) assert.ok(specs.includes(name), `steps.mjs lists ${name}, which has no spec`);
  for (const [name, list] of Object.entries(STEPS)) assert.equal(new Set(list).size, list.length, `${name} repeats a step name`);
});

/**
 * Every use of `STEPS` in one spec's code, read from its syntax tree (so a comment or a string naming a step is no
 * call): `calls` holds each `STEPS.<spec>[<written number>]` as `{ index, line }` in the order it stands in the file;
 * `unread` holds every other use (the import that brings `STEPS` in aside), each with its line, to be reported.
 */
function stepCallsIn(source, file, spec) {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const calls = [];
  const unread = [];
  const lineOf = (node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  const visit = (node) => {
    if (ts.isIdentifier(node) && node.text === "STEPS" && !ts.isImportSpecifier(node.parent)) {
      const access = node.parent;
      const indexed = access?.parent;
      if (
        ts.isPropertyAccessExpression(access) &&
        access.expression === node &&
        access.name.text === spec &&
        ts.isElementAccessExpression(indexed) &&
        indexed.expression === access &&
        ts.isNumericLiteral(indexed.argumentExpression)
      ) {
        calls.push({ index: Number(indexed.argumentExpression.text), line: lineOf(node) });
      } else {
        const whole = ts.isPropertyAccessExpression(access) || ts.isElementAccessExpression(access) ? (ts.isElementAccessExpression(indexed) && indexed.expression === access ? indexed : access) : node;
        unread.push({ line: lineOf(node), text: whole.getText(sf).slice(0, 60) });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return { calls, unread };
}

/** What is wrong with a spec's calls against a list of `length` steps: a number twice, one missing, one beyond the list, two out of order. */
function stepCallProblems(spec, calls, length) {
  const problems = [];
  const seen = new Map();
  for (const { index, line } of calls) seen.set(index, [...(seen.get(index) ?? []), line]);
  for (const [index, lines] of [...seen].sort((a, b) => a[0] - b[0])) {
    if (index >= length) problems.push(`calls STEPS.${spec}[${index}] (line ${lines.join(", ")}), beyond its list of ${length}`);
    if (lines.length > 1) problems.push(`calls STEPS.${spec}[${index}] ${lines.length} times (lines ${lines.join(", ")})`);
  }
  for (let index = 0; index < length; index += 1) if (!seen.has(index)) problems.push(`never calls STEPS.${spec}[${index}]`);
  for (let at = 1; at < calls.length; at += 1) {
    const [before, after] = [calls[at - 1], calls[at]];
    if (after.index < before.index) problems.push(`calls STEPS.${spec}[${after.index}] (line ${after.line}) after STEPS.${spec}[${before.index}] (line ${before.line})`);
  }
  return problems;
}

test("the reader of a spec's step calls finds a number twice, one missing, one beyond the list, two out of order, and reports what it cannot read (red cases)", () => {
  const spec = (lines) => ['import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";', ...lines].join("\n");
  const read = (lines, length = 3) => {
    const { calls, unread } = stepCallsIn(spec(lines), "demo.spec.mjs", "demo");
    return { problems: stepCallProblems("demo", calls, length), unread: unread.map((u) => [u.line, u.text]) };
  };
  const good = ["await step(STEPS.demo[0], async () => {});", "// STEPS.demo[1] is named in a comment only", "await step(STEPS.demo[1], async () => {});", 'const words = "STEPS.demo[2] in a string";', "await step(STEPS.demo[2], async () => {});"];
  assert.deepEqual(read(good), { problems: [], unread: [] }, "each number once, in order; a comment and a string are not calls");
  assert.deepEqual(
    read(["await step(STEPS.demo[0], async () => {});", "await step(STEPS.demo[1], async () => {});", "await step(STEPS.demo[1], async () => {});", "await step(STEPS.demo[2], async () => {});"]).problems,
    ["calls STEPS.demo[1] 2 times (lines 3, 4)"],
    "a number called twice",
  );
  assert.deepEqual(read(["await step(STEPS.demo[0], async () => {});", "await step(STEPS.demo[2], async () => {});"]).problems, ["never calls STEPS.demo[1]"], "a number missing");
  assert.deepEqual(
    read(["await step(STEPS.demo[0], async () => {});", "await step(STEPS.demo[2], async () => {});", "await step(STEPS.demo[1], async () => {});"]).problems,
    ["calls STEPS.demo[1] (line 4) after STEPS.demo[2] (line 3)"],
    "two numbers out of order",
  );
  assert.deepEqual(read([...good, "await step(STEPS.demo[3], async () => {});"]).problems, ["calls STEPS.demo[3] (line 7), beyond its list of 3"], "a number beyond the list");
  assert.deepEqual(
    read([...good, "await step(STEPS.demo[at], async () => {});", "await step(STEPS.other[0], async () => {});", 'await step(STEPS["demo"][0], async () => {});', "const { demo } = STEPS;"]).unread,
    [
      [7, "STEPS.demo[at]"],
      [8, "STEPS.other[0]"],
      [9, 'STEPS["demo"][0]'],
      [10, "STEPS"],
    ],
    "an index that is not a written number, another spec's list, a bracketed name and a destructuring are each reported",
  );
});

test("every spec calls each step of its list exactly once, in the list's order, and nothing beyond it", () => {
  const dir = join(ROOT, "tests", "e2e-emulators");
  const specs = readdirSync(dir).filter((n) => n.endsWith(".spec.mjs")).map((n) => n.replace(/\.spec\.mjs$/, ""));
  assert.ok(specs.length >= 10, "the emulator suite's specs were not found");
  const problems = [];
  const unread = [];
  let read = 0;
  for (const name of specs) {
    const file = `tests/e2e-emulators/${name}.spec.mjs`;
    const { calls, unread: notRead } = stepCallsIn(readFileSync(join(ROOT, file), "utf8"), file, name);
    read += calls.length;
    for (const problem of stepCallProblems(name, calls, STEPS[name]?.length ?? 0)) problems.push(`${file} ${problem}`);
    for (const u of notRead) unread.push(`${file}:${u.line}: ${u.text} is a use of STEPS this cannot read`);
  }
  assert.ok(read >= Object.values(STEPS).reduce((sum, list) => sum + list.length, 0), "fewer step calls were read than the lists hold");
  assert.deepEqual(unread, [], "a use of STEPS that is not a written number of the spec's own list is reported, not passed");
  assert.deepEqual(problems, [], "each step of a spec's list is called exactly once, in order");
});

test("the old suite does not pick this folder up", () => {
  const old = read("scripts/run-e2e.mjs");
  assert.ok(!old.includes("e2e-emulators"), "the old runner names the emulator folder");
  assert.ok(!read("scripts/e2e/lib/shard.mjs").includes("e2e-emulators"));
});

test("everything but the browser runs in a scratch home with no credential to find", async () => {
  const runner = await import(join(ROOT, "scripts", "run-e2e-emulators.mjs"));
  const scratch = "/tmp/a-scratch-home";
  const env = runner.homeEnv(scratch);
  assert.equal(env.HOME, scratch);
  assert.equal(env.XDG_CONFIG_HOME.startsWith(scratch), true);
  assert.equal(env.XDG_CACHE_HOME.startsWith(scratch), true);
  assert.equal(env.CLOUDSDK_CONFIG.startsWith(scratch), true);
  assert.ok(!("GOOGLE_APPLICATION_CREDENTIALS" in env));
  const source = read("scripts/run-e2e-emulators.mjs");
  const inherited = /const INHERITED = \[([^\]]*)\]/.exec(source)[1];
  for (const name of ["HOME", "GOOGLE_APPLICATION_CREDENTIALS", "CLOUDSDK_CONFIG", "XDG_CONFIG_HOME"]) assert.ok(!inherited.includes(`"${name}"`), `${name} is inherited`);
  // Only the specs' own process, which holds the browser, is given the real home.
  assert.equal([...source.matchAll(/baseEnv\(\{ realHome: true \}\)/g)].length, 1);
  assert.match(source, /rmSync\(scratchHome, \{ recursive: true, force: true \}\)/, "the scratch home is not removed");
  assert.match(source, /--test-timeout=/, "a spec file has no time limit");
});

test("the run fails on anything that tried to leave this machine, and the server's blocker is loaded", () => {
  const source = read("scripts/run-e2e-emulators.mjs");
  assert.match(source, /export function outsideProblems\(\)/);
  assert.match(source, /\.\.\.outsideProblems\(\)/, "the run does not read the record at the end");
  assert.match(source, /BROWSER_SPEC_OUTBOUND_LOG: OUTBOUND_LOG/);
  assert.match(source, /BROWSER_SPEC_STAND_INS: STAND_INS_URL/);
  assert.match(source, /NODE_OPTIONS: `--require \$\{PRELOAD\}`/);
  const support = read("scripts/e2e/emulators/support.mjs");
  assert.match(support, /context\.route\(/, "a browser context does not refuse requests to another host");
  // Every spec makes its contexts through the guarded helpers.
  for (const name of readdirSync(join(ROOT, "tests", "e2e-emulators")).filter((n) => n.endsWith(".spec.mjs"))) {
    const text = read(`tests/e2e-emulators/${name}`);
    assert.ok(!/newIdentityPage|chromium\.launch|openBrowser\(/.test(text), `${name} makes a browser context without the guard`);
  }
});

test("--repeat repeats only specs whose people are put back, needs --spec, keeps each repeat's artefacts apart, and fails on any failed repeat", async () => {
  const runner = await import(join(ROOT, "scripts", "run-e2e-emulators.mjs"));
  const files = (name) => [`tests/e2e-emulators/${name}.spec.mjs`];
  assert.equal(runner.repeatProblem({ repeat: 3, only: "approvals", files: files("approvals") }), null);
  assert.match(runner.repeatProblem({ repeat: 3, only: null, files: [] }), /needs --spec/);
  assert.match(runner.repeatProblem({ repeat: 0, only: "approvals", files: files("approvals") }), /whole number/);
  assert.match(runner.repeatProblem({ repeat: 2, only: "lead", files: files("lead") }), /cannot repeat lead/);
  // Every spec with a reset names a file that exists and exports `reset`.
  for (const [name, file] of Object.entries(runner.SPEC_RESETS)) {
    assert.ok(runner.SPEC_ORDER.includes(name), `${name} has a reset but no place in the run order`);
    assert.match(read(`${EMULATORS_DIR}/${file}`), /export async function reset\(/, `${file} exports no reset`);
  }
  const source = read("scripts/run-e2e-emulators.mjs");
  assert.match(source, /repeat-\$\{run\}/, "a repeat's artefacts are not in a folder of their own");
  assert.match(source, /passedCount === repeat/, "the exit code does not depend on every repeat passing");
  assert.match(source, /\$\{passedCount\} of \$\{repeat\} passed/);
  // The CI job runs every spec once, without the flag.
  assert.ok(!read(".github/workflows/browser-spec.yml").includes("--repeat"));
});
