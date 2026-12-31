/**
 * THE LINE A FAILED STEP OF THE EMULATOR SUITE PRINTS: WHERE EACH PAGE WAS,
 * WITH NO SECRET IN IT (`pathForLog` and `failedStepLine` in
 * scripts/e2e/emulators/keepFailedPage.mjs).
 *
 * The line is in the run's own output, which anybody reading the run may see,
 * so it says a path and a query and nothing else: never an origin, never what
 * follows a `#`, and never a link's secret. A route whose address carries one
 * is printed in its shape with the secret as `…`, and so is a query value under
 * a secret key or long enough to be a token. Held here by example, and over the
 * tree: every page route under `src/app` with a dynamic segment named for a
 * token, a code, a key or a secret prints that segment as `…`. That the harness
 * prints the line on a failed step is held in
 * `tests/e2e-emulators-keep-wiring.test.mjs`.
 *
 * The same holds for every address a failed step KEEPS, which a failing run
 * uploads: the recorder's own text file (both suites), a kept page's text and
 * the lines of what its requests said (here), and the writes a close cut off
 * (the wiring test). Each test below fails with the raw address put back.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { createPageKeeper, failedStepLine, keptPageText, pathForLog } from "../scripts/e2e/emulators/keepFailedPage.mjs";
import { createStepRecorder } from "../scripts/e2e/lib/browser.mjs";
import { REPO_ROOT } from "./lib/e2eFiles.mjs";

const ORIGIN = "http://127.0.0.1:3106";
const TOKEN = "Zq7sec4ret9Tok3nValue";

test("a page's address is printed as its path and query: no origin, nothing after a #", () => {
  assert.equal(pathForLog(`${ORIGIN}/learn/run-plums/weeks/2?open=reading#top`), "/learn/run-plums/weeks/2?open=reading");
  assert.equal(pathForLog(`${ORIGIN}/`), "/");
  assert.equal(pathForLog("about:blank"), "about:blank");
  assert.equal(pathForLog("chrome-error://chromewebdata/"), "chrome-error:");
  assert.equal(pathForLog("data:text/html,<p>words</p>"), "data:");
  assert.equal(pathForLog("not an address"), "(unknown)");
});

test("a link's secret is printed as … in the route's shape, in the path and in the query", () => {
  const cases = [
    [`${ORIGIN}/verify-email/${TOKEN}`, "/verify-email/…"],
    [`${ORIGIN}/survey/${TOKEN}?page=2`, "/survey/…?page=2"],
    [`${ORIGIN}/feedback/${TOKEN}`, "/feedback/…"],
    [`${ORIGIN}/c/${TOKEN}`, "/c/…"],
    [`${ORIGIN}/events/ev-cards/rsvp/${TOKEN}/change?t=${TOKEN}`, "/events/ev-cards/rsvp/…/change?t=…"],
    [`http://127.0.0.1:9099/emulator/action?mode=verifyEmail&oobCode=${TOKEN}&apiKey=${TOKEN}&continueUrl=${encodeURIComponent(`${ORIGIN}/login?next=/x`)}`, "/emulator/action?mode=verifyEmail&oobCode=…&apiKey=…&continueUrl=…"],
    [`${ORIGIN}/apply/term-x?token=${TOKEN}&from=mail`, "/apply/term-x?token=…&from=mail"],
    [`${ORIGIN}/learn/run-plums?anything=${"k".repeat(31)}${TOKEN}`, "/learn/run-plums?anything=…"],
  ];
  for (const [url, printed] of cases) {
    const got = pathForLog(url);
    assert.equal(got, printed, url);
    assert.ok(!got.includes(TOKEN), `${url} printed its secret`);
    assert.ok(!got.includes("127.0.0.1"), `${url} printed its origin`);
  }
  // A path that only starts like one is left as it is: the shape is matched segment by segment.
  assert.equal(pathForLog(`${ORIGIN}/courses/c-pottery`), "/courses/c-pottery");
  assert.equal(pathForLog(`${ORIGIN}/events/ev-cards`), "/events/ev-cards");
});

test("the line names the step and every page open and closed during it, each by its path", () => {
  assert.equal(
    failedStepLine("the lead opens the application", [`${ORIGIN}/admin/review?tab=sent`, `${ORIGIN}/verify-email/${TOKEN}`], [`${ORIGIN}/learn/run-plums#x`]),
    '[e2e-spec] where the pages were when "the lead opens the application" failed: open: /admin/review?tab=sent, /verify-email/…; closed during the step: /learn/run-plums.',
  );
  assert.equal(failedStepLine("a step", []), '[e2e-spec] where the pages were when "a step" failed: open: none.');
});

/** Every page route's folder under `src/app`, as its segments (route groups kept, so they can be dropped). */
function pageRoutes(dir, segments = [], out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (segments.length === 0 && entry.name === "api") continue;
      pageRoutes(join(dir, entry.name), [...segments, entry.name], out);
    } else if (/^page\.(tsx|ts|jsx|js)$/.test(entry.name)) {
      out.push(segments);
    }
  }
  return out;
}

test("every page route with a segment named for a token, a code, a key or a secret prints that segment as …", () => {
  const SECRET_NAMED = /token|code|secret|key|signed/i;
  const found = [];
  for (const segments of pageRoutes(join(REPO_ROOT, "src", "app"))) {
    const shown = segments.filter((segment) => !/^\(.*\)$/.test(segment) && !segment.startsWith("@"));
    const secrets = shown.filter((segment) => /^\[/.test(segment) && SECRET_NAMED.test(segment));
    if (secrets.length === 0) continue;
    const values = new Map(shown.map((segment, at) => [segment, /^\[/.test(segment) ? `${TOKEN}${at}` : segment]));
    const path = `/${shown.map((segment) => values.get(segment)).join("/")}`;
    const printed = pathForLog(`${ORIGIN}${path}`);
    found.push(`/${shown.join("/")}`);
    for (const secret of secrets) assert.ok(!printed.includes(values.get(secret)), `the page route /${shown.join("/")} prints its ${secret} (${printed}): add its shape to SECRET_ROUTES in keepFailedPage.mjs`);
  }
  // Not an empty walk: the routes this was written against are among those found.
  for (const known of ["/verify-email/[tokenId]", "/survey/[token]", "/feedback/[token]", "/c/[code]"]) assert.ok(found.includes(known), `${known} was not found by the walk: ${found.join(", ")}`);
});

/** A link with its secret in the path and in the query, as an emailed confirmation link is. */
const SECRET_LINK = `${ORIGIN}/verify-email/${TOKEN}?t=${TOKEN}x&from=mail#done`;
const SECRET_LINK_PRINTED = "/verify-email/…?t=…&from=mail";

test("the recorder's own text file of a failed step starts with where the page was as a path, its secret left out (both suites)", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "failed-step-kept-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  delete process.env.E2E_TRACE;
  const page = {
    url: () => SECRET_LINK,
    screenshot: async () => Buffer.from("picture"),
    locator: () => ({ innerText: async () => "Your address is confirmed." }),
    context: () => ({}),
  };
  const runner = { test: async (_name, fn) => fn({}).catch(() => {}) };
  t.mock.method(console, "error", () => {});
  const recorder = createStepRecorder({ t: runner, page, markerPath: join(dir, "marker.json"), artifactsDir: dir });
  await recorder.step("the confirmation link is opened", async () => {
    throw new Error("the heading never came");
  });
  const file = join(dir, "the-confirmation-link-is-opened.txt");
  assert.ok(existsSync(file), "the recorder kept no text file");
  const text = readFileSync(file, "utf8");
  assert.equal(text, `${SECRET_LINK_PRINTED}\n\nYour address is confirmed.\n`);
  assert.ok(!text.includes(TOKEN) && !text.includes("127.0.0.1"), "the kept text holds the link's secret or its origin");
});

test("a kept page's text and the lines of what its requests said give each address as a path, its secret left out", async () => {
  class StandInPage {
    constructor() {
      this.listeners = {};
    }
    url() {
      return SECRET_LINK;
    }
    on(name, listener) {
      (this.listeners[name] ??= []).push(listener);
      return this;
    }
    emit(name, value) {
      for (const listener of this.listeners[name] ?? []) listener(value);
    }
    async waitFor() {
      throw new Error("locator.waitFor: Timeout 30000ms exceeded.");
    }
  }
  const keeper = createPageKeeper({ snapshot: async (page) => ({ url: page.url(), png: null, text: "the page's text" }) });
  keeper.watch({ page: StandInPage.prototype });
  const page = new StandInPage();
  keeper.listen(page);
  const asked = { method: () => "GET", url: () => `${ORIGIN}/survey/${TOKEN}/answers?code=${TOKEN}`, failure: () => ({ errorText: "net::ERR_FAILED" }) };
  page.emit("response", { status: () => 404, url: () => asked.url(), request: () => asked });
  page.emit("requestfailed", asked);
  await assert.rejects(page.waitFor(), /Timeout/);
  await keeper.keepOpen();
  const [entry] = keeper.take();
  assert.ok(entry, "the page was not kept");
  assert.deepEqual(
    entry.heard.map((line) => line.replace(/^\S+ /, "")),
    ["response 404: GET /survey/…/answers?code=…", "request failed: GET /survey/…/answers?code=… net::ERR_FAILED"],
  );
  const text = keptPageText(entry);
  assert.ok(text.startsWith(`${SECRET_LINK_PRINTED}\n`), "the kept text does not start with the page's path");
  assert.ok(!text.includes(TOKEN) && !text.includes("127.0.0.1"), "the kept text holds a link's secret or an origin");
});
