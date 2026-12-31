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
 * tree, both ways: every dynamic page route is a secret's (printed with `…`)
 * or listed below as not one, with a reason, and every query key the site
 * reads is a secret's or listed as not one; a new route or key fails until it
 * is classified, and an entry nothing needs fails too. That the harness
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
import { execFileSync } from "node:child_process";
import { createPageKeeper, failedStepLine, keptPageText, pathForLog } from "../scripts/e2e/emulators/keepFailedPage.mjs";
import { SECRET_ROUTE_SHAPES, isSecretQueryKey } from "../scripts/e2e/lib/pathForLog.mjs";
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
    [`${ORIGIN}/api/events/ev-cards/rsvp/${TOKEN}/cancel?t=${TOKEN}`, "/api/events/ev-cards/rsvp/…/cancel?t=…"],
    [`${ORIGIN}/events/ev-cards/check-in?r=${TOKEN}&t=${TOKEN}`, "/events/ev-cards/check-in?r=…&t=…"],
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
  // A fixed route beside a secret's place is printed as it is.
  assert.equal(pathForLog(`${ORIGIN}/events/ev-cards/rsvp/submitted`), "/events/ev-cards/rsvp/submitted");
});

test("the line names the step and every page open and closed during it, each by its path", () => {
  assert.equal(
    failedStepLine("the lead opens the application", [`${ORIGIN}/admin/review?tab=sent`, `${ORIGIN}/verify-email/${TOKEN}`], [`${ORIGIN}/learn/run-plums#x`]),
    '[e2e-spec] where the pages were when "the lead opens the application" failed: open: /admin/review?tab=sent, /verify-email/…; closed during the step: /learn/run-plums.',
  );
  assert.equal(failedStepLine("a step", []), '[e2e-spec] where the pages were when "a step" failed: open: none.');
});

/**
 * Every dynamic page route that is NOT a secret's, by its folder under `src/app` (route groups kept), each with why.
 * A key ending in `/` covers every route under it. Held both ways: a key that covers no route fails, and so does a
 * route here that `pathForLog` prints with a `…`.
 */
const NOT_SECRET_PAGES = {
  "/(app)/": "signed in: its segments are ids of documents the session is checked against, so a link to it carries no secret",
  "/(public)/applications/": "a term's or an intake's public pages about applying, by their ids",
  "/(public)/apply/": "the apply pages of a term or an intake, by their ids; the account signed in is the key",
  "/(public)/courses/": "a course's public page and its public weeks, by the course's id and a week's number",
  "/(public)/events/[id]": "an event's public page, by the event's id",
  "/(public)/events/[id]/rsvp/submitted": "the page after an RSVP is sent, by the event's id",
  "/events/[id]/calendar": "an event's calendar page, by the event's id",
  "/events/[id]/check-in": "the door's check-in page, by the event's id; the RSVP and its token come in the query, under r and t",
  "/events/[id]/survey": "an event's survey, by the event's id, answered signed in",
  "/(public)/news/[slug]": "a published news piece, by its slug",
  "/(public)/privacy/v/[version]": "a published version of the privacy policy",
  "/(public)/terms/v/[version]": "a published version of the terms",
  "/(public)/sources/[slug]": "a published bibliography, by the slug printed on the poster",
  "/signs/[slug]": "a printable sign, by its slug",
};

/**
 * Every query key the site reads that is NOT a secret's, with why. Held both ways: a key read nowhere fails, and so
 * does a key the site reads that is neither here nor printed as `…` by `pathForLog`.
 */
const NOT_SECRET_QUERY_KEYS = {
  week: "a week's number",
  session: "a session's id or number, of a course the reader is signed in to",
  task: "a task's id, opened signed in",
  programme: "an intake's id, read by signed-in staff",
  run: "a course record's id, read by signed-in staff",
  runId: "a course record's id, read by signed-in staff",
  periodId: "a period's id, read by signed-in staff",
  questionId: "a question's id, read by signed-in staff",
  batchId: "an import's id, read by signed-in admins",
  audienceId: "a mailing list's id, read by signed-in admins",
  save: "a saved version's id, read by the course's staff",
  against: "which saved version to compare with, or now",
  limit: "how many rows a list answers",
  cursor: "where a list's next page starts",
  before: "where a list's next page starts, by time",
  q: "words typed into a staff search",
  next: "a path on this site to go back to",
  from: "where the page was opened from",
  open: "which part of a page starts open",
  tab: "which tab a page opens on",
  unsaved: "whether the page opens with work not yet saved",
  edit: "whether a page opens in its editing view",
  step: "which step of the apply page to open",
  join: "which way of joining a course the apply page offers",
  add: "whether a form opens to add a row",
  type: "which kind of account the sign-up page makes",
  place: "where a note about a member is kept",
  kind: "which kind of export is asked for",
  format: "which file format is asked for",
  download: "whether the answer is a file to save",
  archived: "whether archived rows are listed",
  pendingOnly: "whether only waiting rows are listed",
  minutes: "the length of a time slot",
  replyBy: "a day to reply by, in a preview",
  job: "which scheduled job an admin runs",
  probe: "a test's switch for an interrupted run, read only by the destroy routes",
  v: "a video's id, read from a YouTube address",
  group: "a group's id, read by signed-in staff",
  person: "a person's id, read by signed-in staff",
  to: "the group a move is to, read by signed-in staff",
  take: "the session whose register a group's page offers, read by signed-in staff",
  set: "a choice of what a signed-in staff page shows",
  show: "a choice of what a signed-in staff page shows",
  campus: "a choice of what a signed-in staff page shows",
  view: "a choice of what a signed-in staff page shows",
  only: "a choice of what a signed-in staff page shows",
  theme: "a choice of what a signed-in staff page shows",
  read: "a choice of what a signed-in staff page shows",
  length: "a time slot's length, on a signed-in staff page",
  restored: "whether a signed-in staff page says something was put back",
  course: "a course record's id, from an asked-again card's link to Ask the team, read signed in and decided on again from the reader's own records",
};

/** Every page route's folder under `src/app` (`api` aside), as its segments, route groups kept. */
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

/** Every API route's folder under `src/app/api`, as its segments with `api` first. */
function apiRoutes(dir = join(REPO_ROOT, "src", "app", "api"), segments = ["api"], out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) apiRoutes(join(dir, entry.name), [...segments, entry.name], out);
    else if (/^route\.(ts|js)$/.test(entry.name)) out.push(segments);
  }
  return out;
}

const isGroup = (segment) => /^\(.*\)$/.test(segment) || segment.startsWith("@");
const isDynamic = (segment) => segment.startsWith("[");

test("every dynamic page route is a secret's, printed with …, or listed as not one with a reason, and the lists hold no stale entry", () => {
  const unclassified = [];
  const wrong = [];
  const used = new Set();
  let secretRoutes = 0;
  for (const segments of pageRoutes(join(REPO_ROOT, "src", "app"))) {
    if (!segments.some(isDynamic)) continue;
    const route = `/${segments.join("/")}`;
    const shown = segments.filter((segment) => !isGroup(segment));
    const values = shown.map((segment, at) => (isDynamic(segment) ? `${TOKEN}${at}` : segment));
    const printed = pathForLog(`${ORIGIN}/${values.join("/")}`);
    const hidden = shown.filter((segment, at) => isDynamic(segment) && !printed.includes(values[at]));
    const key = Object.keys(NOT_SECRET_PAGES).find((entry) => entry === route || (entry.endsWith("/") && route.startsWith(entry)));
    if (key) used.add(key);
    const namedForSecret = shown.filter((segment, at) => isDynamic(segment) && /token|code|secret|key|signed/i.test(segment) && printed.includes(values[at]));
    if (namedForSecret.length > 0) wrong.push(`${route}: its ${namedForSecret.join(", ")} is printed (${printed})`);
    else if (key && hidden.length > 0) wrong.push(`${route} is listed as not a secret's under ${key}, but its ${hidden.join(", ")} is printed as … (${printed})`);
    else if (!key && hidden.length === 0) unclassified.push(`${route} (printed ${printed})`);
    if (hidden.length > 0) secretRoutes += 1;
  }
  assert.deepEqual(wrong, []);
  assert.deepEqual(unclassified, [], "a dynamic page route is neither a secret's (add its shape to SECRET_ROUTES in scripts/e2e/lib/pathForLog.mjs) nor listed in NOT_SECRET_PAGES with a reason");
  assert.deepEqual(Object.keys(NOT_SECRET_PAGES).filter((entry) => !used.has(entry)), [], "a NOT_SECRET_PAGES entry covers no route");
  assert.ok(secretRoutes >= 6, `only ${secretRoutes} routes were printed with a secret left out`);
  // Every secret shape is the shape of a real route, page or API: a shape for nothing is a stale one.
  const all = [...pageRoutes(join(REPO_ROOT, "src", "app")), ...apiRoutes()].map((segments) => segments.filter((segment) => !isGroup(segment)));
  for (const shape of SECRET_ROUTE_SHAPES) {
    const parts = shape.slice(1).split("/");
    const real = all.some((segments) => parts.every((part, at) => (part === "…" || part === "*" ? isDynamic(segments[at] ?? "") : segments[at] === part)));
    assert.ok(real, `the secret route shape ${shape} is the shape of no route under src/app`);
  }
});

test("every query key the site reads is a secret's, printed as …, or listed as not one with a reason, and none is listed that nothing reads", () => {
  const read = new Map();
  const files = execFileSync("git", ["ls-files", "src"], { cwd: REPO_ROOT, encoding: "utf8" }).trim().split("\n").filter((file) => /\.(ts|tsx|js|mjs)$/.test(file));
  for (const file of files) {
    const source = readFileSync(join(REPO_ROOT, file), "utf8");
    const add = (key) => read.set(key, read.get(key) ?? file);
    for (const found of source.matchAll(/[sS]earchParams(?:\(\))?\??\.(?:get|getAll|has)\(\s*["']([^"']+)["']/g)) add(found[1]);
    for (const found of source.matchAll(/searchParams\??\s*:\s*Promise<\{([^}]*)\}>/g)) for (const key of found[1].matchAll(/([A-Za-z_]\w*)\??\s*:/g)) add(key[1]);
  }
  assert.ok(read.size > 10, `only ${read.size} query keys were found`);
  const unclassified = [...read].filter(([key]) => !isSecretQueryKey(key) && !(key in NOT_SECRET_QUERY_KEYS)).map(([key, file]) => `${key} (read in ${file})`);
  assert.deepEqual(unclassified, [], "a query key the site reads is neither a secret's (SECRET_QUERY_KEYS in scripts/e2e/lib/pathForLog.mjs) nor listed in NOT_SECRET_QUERY_KEYS with a reason");
  assert.deepEqual(Object.keys(NOT_SECRET_QUERY_KEYS).filter((key) => !read.has(key)), [], "a NOT_SECRET_QUERY_KEYS entry is read nowhere");
  assert.deepEqual(Object.keys(NOT_SECRET_QUERY_KEYS).filter((key) => isSecretQueryKey(key)), [], "a key is listed as not a secret's and printed as one");
  // The keys an emailed link carries its secret under are among those printed as …: a signed token, and the RSVP beside it.
  for (const key of ["t", "r"]) assert.ok(isSecretQueryKey(key), `${key} is not printed as …`);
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
