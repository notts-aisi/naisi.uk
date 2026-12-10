/**
 * THE EMULATOR BROWSER SUITE'S BLOCKER REFUSES AND RECORDS EVERYTHING THAT
 * WOULD LEAVE THIS MACHINE, AND LETS THIS MACHINE THROUGH.
 *
 * `scripts/e2e/emulators/preload.cjs` is loaded into the site's server by the
 * runner. This test loads it into a child process and tries, in turn, each
 * outbound door the server can use with a reserved outside host (`.invalid`
 * never resolves, and the blocker refuses before any lookup):
 *
 *  - fetch, http.request, https.get, http2.connect, net.connect, tls.connect:
 *    each throws (or errors) and appends the HOST, and only the host, to the
 *    record file;
 *  - the same doors to 127.0.0.1 pass;
 *  - the AI-writing detector's and the reCAPTCHA check's addresses are
 *    answered by the stand-ins they are pointed at, and are not recorded.
 *
 * It also holds the allowlist helpers and that the stand-ins answer only the
 * calls the site makes.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isLocalHost, unallowedHosts } from "../scripts/e2e/emulators/outside.mjs";
import { startStandIns } from "../scripts/e2e/emulators/standIns.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PRELOAD = join(ROOT, "scripts", "e2e", "emulators", "preload.cjs");

/** Runs `source` in a child with the blocker loaded; resolves its stdout lines and the record. */
function inChild(source, env = {}) {
  const dir = mkdtempSync(join(tmpdir(), "blocker-"));
  const log = join(dir, "outbound.log");
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--require", PRELOAD, "-e", source], {
      env: { PATH: process.env.PATH, BROWSER_SPEC_OUTBOUND_LOG: log, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    child.on("exit", (code) => {
      const record = existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean) : [];
      rmSync(dir, { recursive: true, force: true });
      resolve({ code, lines: out.split("\n").filter(Boolean), err, record });
    });
  });
}

test("every outbound door refuses a reserved outside host and records its host only", async () => {
  const source = `
    const http = require("node:http"), https = require("node:https"), http2 = require("node:http2"), net = require("node:net"), tls = require("node:tls");
    const attempt = (name, run) => new Promise((done) => {
      try {
        const out = run();
        if (out && typeof out.then === "function") out.then(() => done(name + " PASSED"), (e) => done(name + " refused " + e.code));
        else if (out && typeof out.on === "function") { out.on("error", (e) => done(name + " refused " + e.code)); out.on("connect", () => done(name + " PASSED")); }
        else done(name + " PASSED");
      } catch (e) { done(name + " refused " + e.code); }
    });
    (async () => {
      const results = [];
      results.push(await attempt("fetch", () => fetch("https://secret-path-and-key.outside-one.invalid/v1/secret?key=abc", { method: "POST", body: "a body that must never be recorded" })));
      results.push(await attempt("http.request", () => http.request({ host: "outside-two.invalid", path: "/p" })));
      results.push(await attempt("https.get", () => https.get("https://outside-three.invalid/q")));
      results.push(await attempt("http2.connect", () => http2.connect("https://outside-four.invalid")));
      results.push(await attempt("net.connect", () => net.connect({ host: "outside-five.invalid", port: 9 })));
      results.push(await attempt("tls.connect", () => tls.connect({ host: "outside-six.invalid", port: 9 })));
      console.log(results.join("\\n"));
    })();
  `;
  const { lines, record } = await inChild(source);
  assert.equal(lines.length, 6, `the child printed ${lines.length} results`);
  for (const line of lines) assert.match(line, / refused EBROWSERSPECOUTBOUND$/, line);
  const hosts = new Set(record);
  for (const host of ["secret-path-and-key.outside-one.invalid", "outside-two.invalid", "outside-three.invalid", "outside-four.invalid", "outside-five.invalid", "outside-six.invalid"]) {
    assert.ok(hosts.has(host), `${host} was not recorded (${[...hosts].join(", ")})`);
  }
  const text = record.join("\n");
  for (const never of ["/v1/secret", "key=abc", "a body that must never", "/p", "/q"]) assert.ok(!text.includes(never), `the record carries ${never}`);
});

test("a request to this machine passes, over fetch, http and a socket, and is not recorded", async () => {
  const source = `
    const http = require("node:http"), net = require("node:net");
    const server = http.createServer((req, res) => res.end("here"));
    server.listen(0, "127.0.0.1", async () => {
      const port = server.address().port;
      const viaFetch = await (await fetch("http://127.0.0.1:" + port + "/x")).text();
      const viaLocalhost = await (await fetch("http://localhost:" + port + "/x")).text();
      const viaHttp = await new Promise((done) => http.get({ host: "127.0.0.1", port, path: "/" }, (r) => { let b = ""; r.on("data", (d) => (b += d)); r.on("end", () => done(b)); }));
      const viaSocket = await new Promise((done) => { const s = net.connect(port, "127.0.0.1", () => { s.destroy(); done("connected"); }); });
      console.log([viaFetch, viaLocalhost, viaHttp, viaSocket].join(","));
      server.close();
    });
  `;
  const { lines, record, err } = await inChild(source);
  assert.equal(lines[0], "here,here,here,connected", err);
  assert.deepEqual(record, []);
});

test("the detector's and the reCAPTCHA check's addresses are answered by the stand-ins they are pointed at, and nothing else is", async () => {
  // A fixed port the unit test owns, off every port the suite uses.
  const fixed = 39407;
  const live = await startStandIns({ port: fixed });
  try {
    const source = `
      (async () => {
        const task = await (await fetch("https://text.external-api.pangram.com/task", { method: "POST", body: "{}" })).json();
        const read = await (await fetch("https://text.external-api.pangram.com/task/" + task.task_id)).json();
        const check = await (await fetch("https://www.google.com/recaptcha/api/siteverify", { method: "POST" })).json();
        let other = "none";
        try { await fetch("https://www.google.com/somewhere-else"); other = "answered"; } catch (e) { other = e.code; }
        let another = "none";
        try { await fetch("https://api.anthropic.com/v1/messages"); another = "answered"; } catch (e) { another = e.code; }
        console.log([task.task_id, read.stage, check.success, other, another].join(","));
      })();
    `;
    const { lines, record, err } = await inChild(source, { BROWSER_SPEC_STAND_INS: `http://127.0.0.1:${fixed}` });
    const [taskId, stage, success, other, another] = (lines[0] ?? "").split(",");
    assert.equal(taskId, "browser-spec-task", err);
    assert.equal(stage, "STAGE_SUCCESS");
    assert.equal(success, "true");
    // The address is pointed at the stand-in, which does not know a call the site does not make.
    assert.equal(other, "answered");
    assert.deepEqual(live.asked.slice(0, 3), ["POST detector/task", "GET detector/task/browser-spec-task", "POST recaptcha/recaptcha/api/siteverify"]);
    assert.ok(live.asked.includes("GET recaptcha/somewhere-else"));
    assert.equal(another, "EBROWSERSPECOUTBOUND");
    assert.deepEqual(record, ["api.anthropic.com"]);
  } finally {
    await live.close();
  }
});

test("local hosts and the allowlist", () => {
  for (const host of ["127.0.0.1", "localhost", "::1", "[::1]", "LOCALHOST"]) assert.equal(isLocalHost(host), true, host);
  for (const host of ["127.0.0.2", "0.0.0.0", "example.com", "localhost.example.com", "", undefined]) assert.equal(isLocalHost(host), false, String(host));
  assert.deepEqual(unallowedHosts(["127.0.0.1", "fonts.example.invalid", "fonts.example.invalid", "localhost"]), ["fonts.example.invalid"]);
  assert.deepEqual(unallowedHosts(["fonts.example.invalid"], [{ host: "fonts.example.invalid", why: "a test entry" }]), []);
});
