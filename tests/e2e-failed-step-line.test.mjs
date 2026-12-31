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
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { failedStepLine, pathForLog } from "../scripts/e2e/emulators/keepFailedPage.mjs";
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
