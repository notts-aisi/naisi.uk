/**
 * THE BROWSER'S FIREBASE CLIENT TALKS TO THE EMULATORS ONLY WHEN A BUILD-TIME
 * FLAG IS ON AND THE PROJECT ID IS A RESERVED `demo-` ONE.
 *
 * The emulator browser suite needs the client's Auth, Firestore and Storage
 * pointed at local emulators (src/lib/firebase/emulatorWiring.ts). A switch
 * like that is only safe if it cannot be thrown by accident, so this file
 * holds:
 *
 *  1. The function, by execution: with the flag and a `demo-` id it answers
 *     loopback ports; with either missing, or the flag spelled any other way,
 *     or a real-looking id, or a port that is not a plain number, it answers
 *     null.
 *  2. The client module calls it for all three services and reads the flag
 *     as a literal `process.env.NEXT_PUBLIC_*` (which is how Next inlines it
 *     at build), and connects nothing outside `if (emulators)`.
 *  3. Nothing that ships or runs against a real project sets the flag: no
 *     `apphosting*.yaml`, no tracked `.env*` example, no workflow file at all
 *     (the runner sets it in the child's environment, next to a `demo-` id),
 *     and no file under `src` names it but the two above.
 *  4. The runner that does set it sets it only together with a `demo-` project
 *     id and refuses to start without one.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createLoader } from "./lib/tsLoader.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const FLAG = "NEXT_PUBLIC_FIREBASE_EMULATORS";

const { loadTs } = createLoader();
const { emulatorWiring, EMULATOR_HOST } = await loadTs("lib/firebase/emulatorWiring.ts");

const ON = {
  flag: "on",
  projectId: "demo-browser-spec",
  authPort: "9096",
  firestorePort: "8086",
  storagePort: "9196",
};

test("the wiring is applied only for the flag AND a demo- project id, on loopback", () => {
  assert.deepEqual(emulatorWiring(ON), {
    host: "127.0.0.1",
    authPort: 9096,
    firestorePort: 8086,
    storagePort: 9196,
  });
  assert.equal(EMULATOR_HOST, "127.0.0.1");
});

test("without the flag, or with a project id that is not a demo- one, nothing is wired", () => {
  const refused = [
    { ...ON, flag: undefined },
    { ...ON, flag: "" },
    { ...ON, flag: "ON" },
    { ...ON, flag: "1" },
    { ...ON, flag: "true" },
    { ...ON, projectId: undefined },
    { ...ON, projectId: "" },
    { ...ON, projectId: "demo" },
    { ...ON, projectId: "Demo-browser-spec" },
    { ...ON, projectId: " demo-browser-spec" },
    { ...ON, projectId: "my-demo-project" },
    { ...ON, projectId: "some-staging-project" },
    { ...ON, projectId: "some-production-project" },
    { ...ON, projectId: "demo" },
  ];
  for (const input of refused) assert.equal(emulatorWiring(input), null, JSON.stringify(input));
});

test("a port that is not a plain number in range wires nothing", () => {
  for (const bad of [undefined, "", "0", "80", "99999", "9096.5", "9096 ", "0x2380", "-9096", "abc", "9096;8086"]) {
    assert.equal(emulatorWiring({ ...ON, authPort: bad }), null, `auth ${bad}`);
    assert.equal(emulatorWiring({ ...ON, firestorePort: bad }), null, `firestore ${bad}`);
    assert.equal(emulatorWiring({ ...ON, storagePort: bad }), null, `storage ${bad}`);
  }
});

test("the client connects all three services, only when the wiring says so, from literal env reads", () => {
  const client = read("src/lib/firebase/client.ts");
  for (const name of [
    FLAG,
    "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
    "NEXT_PUBLIC_FIREBASE_EMULATOR_AUTH_PORT",
    "NEXT_PUBLIC_FIREBASE_EMULATOR_FIRESTORE_PORT",
    "NEXT_PUBLIC_FIREBASE_EMULATOR_STORAGE_PORT",
  ]) {
    assert.ok(client.includes(`process.env.${name}`), `${name} is not read as a literal (Next inlines only those)`);
  }
  assert.match(client, /const emulators = emulatorWiring\(/);
  for (const call of ["connectAuthEmulator", "connectFirestoreEmulator", "connectStorageEmulator"]) {
    const uses = client.split("\n").filter((line) => line.includes(`${call}(`));
    assert.equal(uses.length, 1, `${call} is called ${uses.length} times`);
    assert.match(uses[0], /^\s*if \(emulators\) /, `${call} is not behind the wiring`);
  }
  assert.ok(!/localhost|0\.0\.0\.0|https?:\/\/[a-z]/i.test(client.replace(/`http:\/\/\$\{emulators\.host\}/, "")), "the client names an address of its own");
});

function filesUnder(dir, skip = new Set(["node_modules", ".next", ".git"])) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (skip.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...filesUnder(path, skip));
    else out.push(path);
  }
  return out;
}

test("nothing that ships, and no workflow, sets the flag", () => {
  // The apphosting files, the tracked .env examples, and every other place a build setting can be written:
  // the Next config's `env` block, the package scripts and the Firebase configs.
  const names = readdirSync(ROOT).filter((n) => /^apphosting.*\.ya?ml$/.test(n) || /^\.env.*example/.test(n) || /^firebase.*\.json$/.test(n) || n === "next.config.ts" || n === "package.json");
  for (const needed of ["next.config.ts", "package.json", "firebase.json", "firebase.browser-spec.json"]) assert.ok(names.includes(needed), `${needed} is not scanned`);
  assert.ok(names.includes("apphosting.yaml"), "the apphosting files were not found");
  for (const name of names) assert.ok(!read(name).includes(FLAG), `${name} sets ${FLAG}`);
  for (const name of readdirSync(join(ROOT, ".github", "workflows"))) {
    assert.ok(!read(join(".github", "workflows", name)).includes(FLAG), `workflow ${name} names ${FLAG}: the runner sets it, in the child's environment`);
  }
});

/** Every file that may spell the flag, each with why. */
const MAY_NAME_THE_FLAG = {
  "src/lib/firebase/emulatorWiring.ts": "the rule itself",
  "src/lib/firebase/client.ts": "reads it as a literal so Next inlines it",
  "scripts/run-e2e-emulators.mjs": "the runner, the only place that sets it, beside a demo- project id",
  "scripts/e2e/README.md": "documents the mode",
  "docs/testing.md": "documents the mode",
  "tests/firebase-emulator-wiring.test.mjs": "this guard",
};

test("no file names the flag but the ones listed, each for a reason", () => {
  const found = [];
  for (const dir of ["src", "scripts", "docs", "tests", ".github"]) {
    for (const file of filesUnder(join(ROOT, dir))) {
      if (!/\.(ts|tsx|js|mjs|cjs|json|md|ya?ml)$/.test(file)) continue;
      if (readFileSync(file, "utf8").includes(FLAG)) found.push(relative(ROOT, file));
    }
  }
  const unlisted = found.filter((f) => !(f in MAY_NAME_THE_FLAG));
  assert.deepEqual(unlisted, [], "a file names the emulator flag and is not on the list");
  assert.ok(found.includes("scripts/run-e2e-emulators.mjs"), "the runner does not set the flag");
});

test("the runner sets the flag only beside a demo- project id, and refuses to start without one", () => {
  const runner = read("scripts/run-e2e-emulators.mjs");
  assert.match(read("scripts/e2e/emulators/config.mjs"), /export const PROJECT_ID = "demo-[a-z0-9-]+";/);
  assert.match(runner, /PROJECT_ID\.startsWith\("demo-"\)/, "the runner does not check the prefix");
  assert.match(runner, new RegExp(`${FLAG}: "on"`));
  const setsAt = runner.indexOf(`${FLAG}: "on"`);
  const nearby = runner.slice(Math.max(0, setsAt - 1500), setsAt + 1500);
  assert.match(nearby, /NEXT_PUBLIC_FIREBASE_PROJECT_ID: PROJECT_ID/);
});

// ---------------------------------------------------------------------------
// The one other thing emulator mode changes: the university-email rule takes the reserved domain `university.example`
// ---------------------------------------------------------------------------

const { isEmulatorMode } = await loadTs("lib/firebase/emulatorWiring.ts");
const users = await loadTs("lib/firestore/users.ts");

/** Run `body` with the two build-time facts set (or unset) as a build would have them, then put them back. */
function withFacts({ flag, projectId }, body) {
  const before = { flag: process.env[FLAG], projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID };
  const set = (name, value) => (value === undefined ? delete process.env[name] : (process.env[name] = value));
  set(FLAG, flag);
  set("NEXT_PUBLIC_FIREBASE_PROJECT_ID", projectId);
  try {
    return body();
  } finally {
    set(FLAG, before.flag);
    set("NEXT_PUBLIC_FIREBASE_PROJECT_ID", before.projectId);
  }
}

const UNI_DOMAIN = ["nottingham", "ac", "uk"].join(".");
const RESERVED_ADDRESS = "una.fenwick@university.example";
const REAL_ADDRESS = `una.fenwick@${["nottingham", "ac", "uk"].join(".")}`;

test("one predicate: the wiring and the university-email rule both ask the same two facts", () => {
  assert.equal(isEmulatorMode({ flag: "on", projectId: "demo-browser-spec" }), true);
  for (const input of [
    { flag: undefined, projectId: "demo-browser-spec" },
    { flag: "ON", projectId: "demo-browser-spec" },
    { flag: "on", projectId: undefined },
    { flag: "on", projectId: "naisi-uk-dev" },
    { flag: "on", projectId: "my-demo-project" },
  ]) {
    assert.equal(isEmulatorMode(input), false, JSON.stringify(input));
  }
  // The wiring is wired exactly when the predicate says so (and its ports are good).
  for (const input of [ON, { ...ON, flag: undefined }, { ...ON, projectId: "real-project" }]) {
    assert.equal(emulatorWiring(input) !== null, isEmulatorMode(input), JSON.stringify(input));
  }
  const wiring = read("src/lib/firebase/emulatorWiring.ts");
  assert.match(wiring, /if \(!isEmulatorMode\(input\)\) return null;/, "the wiring does not ask the shared predicate");
  assert.ok(wiring.includes("process.env.NEXT_PUBLIC_FIREBASE_EMULATORS") && wiring.includes("process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID"), "the two facts are not read as literals");
  const rule = read("src/lib/firestore/users.ts");
  assert.match(rule, /emulatorModeNow\(\) && EMULATOR_UNI_EMAIL_PATTERN\.test\(trimmed\)/);
  assert.ok(!rule.includes(FLAG) && !rule.includes("demo-"), "the rule decides emulator mode in one place only: the shared predicate");
});

test("a university.example address is refused unless BOTH facts hold; a real university address is accepted in every case", () => {
  const cases = [
    { flag: undefined, projectId: undefined, reserved: false },
    { flag: "on", projectId: undefined, reserved: false },
    { flag: undefined, projectId: "demo-browser-spec", reserved: false },
    { flag: "on", projectId: "naisi-uk-dev", reserved: false },
    { flag: "on", projectId: "some-production-project", reserved: false },
    { flag: "true", projectId: "demo-browser-spec", reserved: false },
    { flag: "on", projectId: "demo-browser-spec", reserved: true },
  ];
  for (const facts of cases) {
    withFacts(facts, () => {
      assert.equal(users.validateUniversityEmail(RESERVED_ADDRESS) === null, facts.reserved, JSON.stringify(facts));
      assert.equal(users.validateUniversityEmail(REAL_ADDRESS), null, JSON.stringify(facts));
    });
  }
  // The pattern the rule has always held is untouched, byte for byte.
  assert.equal(String(users.UNI_EMAIL_PATTERN), String(/^[^@\s]+@([a-z0-9-]+\.)*nottingham\.ac\.uk$/i));
  // And what the reserved domain admits is only that domain: a look-alike is refused even in emulator mode.
  withFacts({ flag: "on", projectId: "demo-browser-spec" }, () => {
    for (const bad of ["a@university.example.com", "a@notuniversity.example", "a@example.com", "a@university.example@x", "@university.example"]) {
      assert.notEqual(users.validateUniversityEmail(bad), null, bad);
    }
    assert.equal(users.validateUniversityEmail("a@sub.university.example"), null);
  });
});

test("the reserved domain is named in the rule and in the emulator suite's seed, and nowhere that ships", () => {
  const found = [];
  for (const dir of ["src", "scripts", "tests", ".github"]) {
    for (const file of filesUnder(join(ROOT, dir))) {
      if (!/\.(ts|tsx|js|mjs|cjs|json|ya?ml)$/.test(file)) continue;
      if (readFileSync(file, "utf8").includes("university.example")) found.push(relative(ROOT, file));
    }
  }
  const allowed = new Set(["src/lib/firebase/emulatorWiring.ts", "src/lib/firestore/users.ts", "scripts/e2e/emulators/people.mjs", "tests/firebase-emulator-wiring.test.mjs", "tests/e2e-emulators-harness.test.mjs", "tests/e2e-emulators/applicant.spec.mjs", "tests/public-tree.test.mjs"]);
  assert.deepEqual(found.filter((file) => !allowed.has(file)), [], "a file names the reserved domain and is not on the list");
  assert.ok(found.includes("src/lib/firestore/users.ts"));
  // The flag is already held out of every apphosting file, example env file, workflow and config by the tests above, and
  // the rule can only take the domain when the flag is on: so nothing that ships can accept it, by construction.
  for (const name of readdirSync(ROOT).filter((n) => /^apphosting.*\.ya?ml$/.test(n) || /^\.env.*example/.test(n))) {
    assert.ok(!read(name).includes("university.example"), `${name} names the reserved domain`);
  }
});

test("the register page's HTML pattern is derived from the same rule: today's string without both facts, the reserved domain too with them", () => {
  const today = "^[^@\\s]+@([a-zA-Z0-9-]+\\.)*nottingham\\.ac\\.uk$";
  for (const facts of [
    { flag: undefined, projectId: undefined },
    { flag: "on", projectId: undefined },
    { flag: undefined, projectId: "demo-browser-spec" },
    { flag: "on", projectId: "naisi-uk-dev" },
  ]) {
    withFacts(facts, () => assert.equal(users.universityEmailHtmlPattern(), today, JSON.stringify(facts)));
  }
  withFacts({ flag: "on", projectId: "demo-browser-spec" }, () => {
    const pattern = users.universityEmailHtmlPattern();
    assert.notEqual(pattern, today);
    // The attribute accepts what the rule accepts, in the engine's own terms (the browser's, minus its flag).
    const re = new RegExp(pattern);
    for (const address of ["a@university.example", "a@sub.university.example", "a@" + UNI_DOMAIN, "a@students." + UNI_DOMAIN]) {
      assert.ok(re.test(address), address);
      assert.equal(users.validateUniversityEmail(address), null, address);
    }
    for (const address of ["a@university.example.com", "a@example.com"]) assert.ok(!re.test(address), address);
  });
  const page = read("src/app/(auth)/register/page.tsx");
  assert.match(page, /pattern=\{universityEmailHtmlPattern\(\)\}/);
  assert.ok(!/pattern="/.test(page), "the register page carries a literal pattern again");
});
