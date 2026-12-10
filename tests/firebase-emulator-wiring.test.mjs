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
