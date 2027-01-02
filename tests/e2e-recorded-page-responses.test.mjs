/**
 * `recordPageResponses`, the harness function that keeps what a page was told
 * (run via `npm test`, Node's built-in test runner, no dependencies).
 *
 * WHY. A spec that drew a block from a page and then fetched the same route
 * itself compared two reads made seconds apart. "What's next" on Home is read
 * from every application form in the project, and the suite's nine shards write
 * that database at the same moment, so a form opened or closed by another
 * shard between the two reads made the spec fail with nothing wrong. The spec
 * now holds the drawing to the answer the page received, and these tests hold
 * that function to its contract: the newest answer for ONE path, GET only,
 * the status kept, a body that is not JSON kept as words, one that cannot be
 * read left out, and nothing recorded after `stop()`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { recordPageResponses, recordPageTroubles } from "../scripts/e2e/lib/browser.mjs";

/** A page that only emits `response`, with responses shaped as Playwright's are. */
function fakePage() {
  const page = new EventEmitter();
  page.off = page.removeListener.bind(page);
  return page;
}

function response(url, { method = "GET", status = 200, text = "{}", fail = false } = {}) {
  return {
    url: () => url,
    status: () => status,
    request: () => ({ method: () => method }),
    text: () => (fail ? Promise.reject(new Error("Target closed")) : Promise.resolve(text)),
  };
}

const PATH = "/api/courses/runs/run-1/overview";
const ORIGIN = "http://127.0.0.1:3100";

test("nothing received reads as null, not as an empty answer", async () => {
  const page = fakePage();
  const seen = recordPageResponses(page, PATH);
  assert.equal(await seen.latest(), null);
  assert.equal(seen.count(), 0);
});

test("the newest answer for the path is the one kept, with its status and parsed body", async () => {
  const page = fakePage();
  const seen = recordPageResponses(page, PATH);
  page.emit("response", response(`${ORIGIN}${PATH}`, { text: JSON.stringify({ whatsNext: { facilitate: true } }) }));
  page.emit("response", response(`${ORIGIN}${PATH}?again=1`, { status: 200, text: JSON.stringify({ whatsNext: null }) }));
  assert.deepEqual(await seen.latest(), { status: 200, body: { whatsNext: null } });
  assert.equal(seen.count(), 2);
});

test("another path, another method and a body that cannot be read are not answers", async () => {
  const page = fakePage();
  const seen = recordPageResponses(page, PATH);
  page.emit("response", response(`${ORIGIN}${PATH}`, { text: JSON.stringify({ n: 1 }) }));
  page.emit("response", response(`${ORIGIN}/api/courses/runs/run-2/overview`, { text: JSON.stringify({ n: 2 }) }));
  page.emit("response", response(`${ORIGIN}${PATH}`, { method: "POST", text: JSON.stringify({ n: 3 }) }));
  page.emit("response", response(`${ORIGIN}${PATH}`, { fail: true }));
  assert.deepEqual(await seen.latest(), { status: 200, body: { n: 1 } });
});

test("a body that is not JSON is kept as the words it is, and a refusal keeps its status", async () => {
  const page = fakePage();
  const seen = recordPageResponses(page, PATH);
  page.emit("response", response(`${ORIGIN}${PATH}`, { status: 403, text: "Forbidden" }));
  assert.deepEqual(await seen.latest(), { status: 403, body: "Forbidden" });
});

test("stop() ends the recording", async () => {
  const page = fakePage();
  const seen = recordPageResponses(page, PATH);
  seen.stop();
  page.emit("response", response(`${ORIGIN}${PATH}`, { text: JSON.stringify({ n: 1 }) }));
  assert.equal(await seen.latest(), null);
  assert.equal(page.listenerCount("response"), 0);
});

test("the programme-end spec holds What's next to the page's own answer and never to a fetch of its own", () => {
  const spec = readFileSync(new URL("./e2e/course-hub-programme-end.spec.mjs", import.meta.url), "utf8");
  assert.match(spec, /recordPageResponses\(lwAdaPage, `\/api\/courses\/runs\/\$\{enc\(lastWeek\.runId\)\}\/overview`\)/);
  assert.doesNotMatch(
    spec,
    /fetchAs\(\s*lwAdaPage,\s*`\/api\/courses\/runs\/\$\{enc\(lastWeek\.runId\)\}\/overview`/,
    "the spec reads the overview route itself again, seconds after the page did",
  );
});

test("recordPageTroubles keeps the page's errors and refusals with no address, text or encoded path in them", () => {
  const page = fakePage();
  const troubles = recordPageTroubles(page, { max: 4 });
  const message = (type, text) => ({ type: () => type, text: () => text });
  page.emit("console", message("log", "not a trouble"));
  page.emit("console", message("error", "FirebaseError: Could not write for someone@example.invalid"));
  page.emit("response", response(`${ORIGIN}/api/admin/thing?email=someone@example.invalid`, { status: 403 }));
  page.emit("response", response(`${ORIGIN}/api/by/someone%40example.invalid/abcdefghijklmnopqrstuvwxyz0123`, { status: 500 }));
  page.emit("requestfailed", {
    url: () => `${ORIGIN}/api/x?token=secret`,
    method: () => "POST",
    failure: () => ({ errorText: "net::ERR_ABORTED" }),
  });
  page.emit("console", message("warning", "a fifth line, over the cap"));
  assert.deepEqual(troubles.lines(), [
    "console error: FirebaseError",
    "response 403: GET /api/admin/thing",
    "response 500: GET /api/by/<encoded>/…",
    "request failed: POST /api/x net::ERR_ABORTED",
  ]);
  troubles.stop();
  assert.equal(page.listenerCount("console"), 0);
});
