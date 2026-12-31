/**
 * THE EMULATOR SUITE'S OWN HELPERS ARE WIRED TO THE KEEPER
 * (scripts/e2e/emulators/support.mjs), held with stand-in browser objects and
 * no browser.
 *
 * `tests/e2e-emulators-keep-failed-page.test.mjs` holds the keeper itself.
 * This holds that the suite uses it: a context made by `newSitePage` is
 * watched and listened to, and a step run through `recorderFor` that fails on
 * that context's page, closed in the step's own `finally` as the specs do,
 * writes THAT page beside the recorder's capture, with the write the close cut
 * off; a passing step writes nothing. Without the wiring the suite would go
 * back to keeping only the spec's first page, and every test of the keeper
 * would still pass.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PROJECT_ID } from "../scripts/e2e/emulators/config.mjs";

const ORIGIN = "http://127.0.0.1:3106";
const work = mkdtempSync(join(tmpdir(), "keep-wiring-"));
// What the runner hands a spec; `target()` in support.mjs refuses without it.
Object.assign(process.env, {
  E2E_EMULATORS: "1",
  E2E_EMULATORS_ORIGIN: ORIGIN,
  GCLOUD_PROJECT: PROJECT_ID,
  E2E_EMULATORS_MARKER_DIR: join(work, "markers"),
  E2E_EMULATORS_ARTIFACTS_DIR: join(work, "artifacts"),
});
delete process.env.E2E_TRACE;
const { newSitePage, recorderFor } = await import("../scripts/e2e/emulators/support.mjs");

/** Just enough of Playwright's page, locator, context and browser for the helpers, each class its own. */
class Locator {
  constructor(page, found) {
    this.owner = page;
    this.found = found;
  }
  page() {
    return this.owner;
  }
  async waitFor() {
    if (!this.found) throw new Error("locator.waitFor: Timeout 30000ms exceeded.");
  }
  async innerText() {
    return this.owner.words;
  }
}
class Page {
  constructor(context, words) {
    this.owner = context;
    this.words = words;
    this.address = "about:blank";
    this.listeners = {};
  }
  url() {
    return this.address;
  }
  async goto(path) {
    this.address = `${ORIGIN}${path}`;
  }
  locator() {
    return new Locator(this, true);
  }
  getByRole(role, options) {
    return new Locator(this, options?.name !== "Somebody");
  }
  context() {
    return this.owner;
  }
  on(name, listener) {
    (this.listeners[name] ??= []).push(listener);
    return this;
  }
  emit(name, value) {
    for (const listener of this.listeners[name] ?? []) listener(value);
  }
  async screenshot() {
    return Buffer.from(`picture: ${this.words}`);
  }
  async evaluate() {
    return this.words;
  }
}
class Context {
  constructor(words) {
    this.words = words;
    this.open = [];
    this.routes = 0;
    this.closed = false;
  }
  pages() {
    return [...this.open];
  }
  async newPage() {
    const page = new Page(this, this.words);
    this.open.push(page);
    return page;
  }
  on() {}
  async route() {
    this.routes += 1;
  }
  async close() {
    this.closed = true;
    for (const page of this.open) page.emit("close");
    this.open = [];
  }
}
const browser = {
  async newContext() {
    return new Context("We can’t find that. There’s no application here that you review.");
  },
};

/** node:test's `t`, as the recorder uses it: run the step and keep its error, as the runner would report it. */
function standInT() {
  const failed = [];
  return {
    failed,
    async test(_name, fn) {
      try {
        await fn({});
      } catch (err) {
        failed.push(err);
      }
    },
  };
}

test("a step that fails on a second identity's page writes that page and the write its close cut off, and a passing step writes nothing", async (t) => {
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const firstContext = new Context("");
  const first = await firstContext.newPage();
  const runner = standInT();
  const recorder = recorderFor("wiring", runner, first);
  const dir = join(work, "artifacts", "wiring");

  await recorder.step("a passing step", async () => {
    const { context, page } = await newSitePage(browser);
    try {
      await page.goto("/admin/review");
      await page.getByRole("heading", { name: "Nobody" }).waitFor();
    } finally {
      await context.close();
    }
  });
  assert.deepEqual(runner.failed, []);
  assert.ok(!existsSync(dir) || readdirSync(dir).length === 0, "a passing step wrote something");

  let second = null;
  await recorder.step("the lead opens the application", async () => {
    const { context, page } = await newSitePage(browser);
    second = context;
    try {
      await page.goto("/admin/review/applications/someone");
      page.emit("request", { method: () => "POST", url: () => `${ORIGIN}/api/review/applications/someone/let-through` });
      await page.getByRole("heading", { name: "Somebody" }).waitFor();
    } finally {
      await context.close();
    }
  });
  assert.equal(runner.failed.length, 1, "the failing step did not fail");
  assert.equal(second.routes, 2, "the second identity's context was not guarded");
  const kept = readFileSync(join(dir, "the-lead-opens-the-application.failed-page-1.txt"), "utf8");
  assert.match(kept, /^\/admin\/review\/applications\/someone\n/, "the kept page's address is its path, never its origin");
  assert.match(kept, /locator\.waitFor: Timeout 30000ms exceeded\./);
  assert.match(kept, /There’s no application here that you review\./);
  assert.equal(String(readFileSync(join(dir, "the-lead-opens-the-application.failed-page-1.png"))), "picture: We can’t find that. There’s no application here that you review.");
  assert.match(readFileSync(join(dir, "the-lead-opens-the-application.cut-off-writes.txt"), "utf8"), /POST \/api\/review\/applications\/someone\/let-through unanswered/);
});

test("a failed step prints where every page was, open and closed during the step, by path with the link's secret left out; a passing step prints nothing", async (t) => {
  const firstContext = new Context("");
  const first = await firstContext.newPage();
  const runner = standInT();
  const recorder = recorderFor("where", runner, first);
  const said = t.mock.method(console, "error", () => {});
  const where = () => said.mock.calls.map((call) => String(call.arguments[0])).filter((line) => line.startsWith("[e2e-spec] where the pages were"));
  const stays = await newSitePage(browser);
  t.after(() => stays.context.close());
  await stays.page.goto("/learn/run-plums/weeks/2?open=reading#top");

  await recorder.step("a passing step", async () => {
    const { context, page } = await newSitePage(browser);
    await page.goto("/admin/review");
    await context.close();
  });
  assert.deepEqual(where(), [], "a passing step printed where the pages were");

  await recorder.step("the confirmation link is opened", async () => {
    const { context, page } = await newSitePage(browser);
    try {
      await page.goto("/verify-email/Zq7sec4ret9Tok3nValue?t=Zq7sec4ret9Tok3nValue");
      page.emit("request", { method: () => "POST", url: () => `${ORIGIN}/api/verify-email/confirm` });
      await page.getByRole("heading", { name: "Somebody" }).waitFor();
    } finally {
      await context.close();
    }
  });
  assert.equal(runner.failed.length, 1, "the failing step did not fail");
  assert.deepEqual(where(), ['[e2e-spec] where the pages were when "the confirmation link is opened" failed: open: /learn/run-plums/weeks/2?open=reading; closed during the step: /verify-email/…?t=….']);
  assert.ok(!said.mock.calls.some((call) => String(call.arguments[0]).includes("Zq7sec4ret9Tok3nValue")), "the link's secret was printed");
  // What the step keeps, which a failing run uploads, holds the page's address as its path with the secret left out.
  const dir = join(work, "artifacts", "where");
  const kept = readFileSync(join(dir, "the-confirmation-link-is-opened.failed-page-1.txt"), "utf8");
  assert.ok(kept.startsWith("/verify-email/…?t=…\n"), `the kept page does not start with its path: ${kept.split("\n")[0]}`);
  const cutOff = readFileSync(join(dir, "the-confirmation-link-is-opened.cut-off-writes.txt"), "utf8");
  assert.match(cutOff, /POST \/api\/verify-email\/confirm unanswered \(page \/verify-email\/…\?t=…\)\n$/);
  for (const file of [kept, cutOff]) assert.ok(!file.includes("Zq7sec4ret9Tok3nValue") && !file.includes("127.0.0.1"), "a kept file holds the link's secret or the origin");
});
