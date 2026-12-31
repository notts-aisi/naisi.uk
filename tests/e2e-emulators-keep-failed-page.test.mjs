/**
 * THE EMULATOR SUITE KEEPS THE PAGE A STEP FAILED ON, IN WHICHEVER CONTEXT IT
 * WAS (scripts/e2e/emulators/keepFailedPage.mjs).
 *
 * A step that fails on a second identity's page used to keep the spec's first
 * page instead (often `about:blank`), because the spec's own `finally` closed
 * the second context before the step recorder heard of the failure. Held here:
 *
 *  1. a failed call on a page, then its context closed: THAT page is read
 *     before the close goes through, with the failure, why it was kept and what
 *     its console and requests said;
 *  2. a passing flow reads nothing and keeps nothing, every caller gets the
 *     same value or the very same error the call gave, and a failing call
 *     nobody awaits still ends its process as an unhandled rejection;
 *  3. the LAST call decides: a failure followed by a success on the same page
 *     keeps nothing;
 *  4. a locator's failure counts against its page; a page's own close keeps
 *     it too; a page still open when the step fails is kept, but the one the
 *     recorder keeps itself; watching twice wraps once; a page that cannot be
 *     read still closes;
 *  5. a close notes each write to the site that it cut off before the answer
 *     came (the wait that let a step go on too soon), and none that was
 *     answered, failed, only read, or went elsewhere;
 *  6. the same against a real browser, including a write the close cut off.
 *     Playwright is not a dependency of the repository: the browser suite's
 *     own job installs it, the unit jobs do not. So this one runs only on a
 *     machine with that install, and elsewhere it SKIPS, saying in the run's
 *     own output that it proved nothing there.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createPageKeeper, keptPageText, slugOf } from "../scripts/e2e/emulators/keepFailedPage.mjs";

/** A small stand-in for Playwright's three classes, fresh for each test because watching changes their prototypes. */
function fakePlaywright(events) {
  class Locator {
    constructor(page, ok) {
      this._page = page;
      this._ok = ok;
    }
    page() {
      return this._page;
    }
    async waitFor() {
      events.push(`wait ${this._page.name} ${this._ok ? "ok" : "failed"}`);
      if (!this._ok) throw new Error("locator.waitFor: Timeout 30000ms exceeded.\nCall log:\n  - waiting for the heading");
    }
  }
  class Page {
    constructor(context, name) {
      this.context_ = context;
      this.name = name;
      this.address = `http://site.test/${name}`;
      this.listeners = {};
    }
    url() {
      return this.address;
    }
    async goto(path) {
      this.address = `http://site.test${path}`;
    }
    give() {
      return this.made;
    }
    found() {
      return new Locator(this, true);
    }
    missing() {
      return new Locator(this, false);
    }
    on(name, listener) {
      (this.listeners[name] ??= []).push(listener);
      return this;
    }
    emit(name, value) {
      for (const listener of this.listeners[name] ?? []) listener(value);
    }
    async close() {
      events.push(`close page ${this.name}`);
      this.emit("close");
    }
  }
  class Context {
    constructor() {
      this.open = [];
    }
    pages() {
      return [...this.open];
    }
    newPage(name) {
      const page = new Page(this, name);
      this.open.push(page);
      return page;
    }
    async close() {
      events.push(`close context of ${this.open.map((page) => page.name).join(", ")}`);
      for (const page of this.open) page.emit("close");
      this.open = [];
    }
  }
  return { Locator, Page, Context };
}

function setUp({ snapshot } = {}) {
  const events = [];
  const { Locator, Page, Context } = fakePlaywright(events);
  const keeper = createPageKeeper({
    snapshot:
      snapshot ??
      (async (page) => {
        events.push(`read ${page.name}`);
        return { url: page.url(), png: Buffer.from(`picture of ${page.name}`), text: `the text of ${page.name}` };
      }),
  });
  keeper.watch({ page: Page.prototype, locator: Locator.prototype, context: Context.prototype });
  return { events, keeper, Context, Page, Locator };
}

/** The spec's own shape: work in a second context, closed in a `finally`. */
async function asSecondIdentity(Context, keeper, work) {
  const context = new Context();
  const page = context.newPage("lead");
  keeper.listen(page);
  try {
    return await work(page);
  } finally {
    await context.close();
  }
}

test("a failed wait on a second identity's page keeps THAT page, read before its context closes", async () => {
  const { events, keeper, Context } = setUp();
  await assert.rejects(
    asSecondIdentity(Context, keeper, async (page) => {
      await page.goto("/review/applications/someone");
      page.emit("response", { status: () => 404, url: () => "http://site.test/api/thing", request: () => ({ method: () => "GET" }) });
      page.emit("console", { type: () => "error", text: () => "Something broke" });
      page.emit("console", { type: () => "log", text: () => "only chatter" });
      await page.missing().waitFor();
    }),
    /Timeout 30000ms exceeded/,
  );
  assert.deepEqual(events, ["wait lead failed", "read lead", "close context of lead"]);
  const kept = keeper.take();
  assert.equal(kept.length, 1);
  const [entry] = kept;
  assert.equal(entry.url, "http://site.test/review/applications/someone");
  assert.equal(String(entry.png), "picture of lead");
  assert.equal(entry.text, "the text of lead");
  assert.equal(entry.failure, "locator.waitFor: Timeout 30000ms exceeded.");
  assert.equal(entry.reason, "its context was closed");
  assert.equal(entry.heard.length, 2, "what the page heard was not kept, or the chatter was");
  assert.match(entry.heard[0], /response 404: GET \/api\/thing$/, "a request's address is kept as its path, never its origin");
  assert.match(entry.heard[1], /console error: Something broke$/);
  assert.deepEqual(keeper.take(), [], "a kept page is handed over once");
  const text = keptPageText(entry);
  assert.ok(text.startsWith("/review/applications/someone\n"), "the kept text starts with where the page was, as its path");
  assert.ok(!text.includes("site.test"), "the kept text names the page's origin");
  for (const part of [entry.failure, "Something broke", "the text of lead"]) assert.ok(text.includes(part), `the kept text lacks ${part}`);
});

test("a passing flow reads nothing and keeps nothing, and each call settles for its caller exactly as it would have", async () => {
  const { events, keeper, Context, Page } = setUp();
  await asSecondIdentity(Context, keeper, async (page) => {
    await page.goto("/review");
    await page.found().waitFor();
  });
  assert.deepEqual(events, ["wait lead ok", "close context of lead"]);
  assert.deepEqual(keeper.take(), []);
  // The same value and the very same error reach the caller; a method that gives back no promise is handed on as it is.
  const page = new Context().newPage("other");
  const made = { said: "as made" };
  page.made = Promise.resolve(made);
  assert.equal(await page.give(), made, "the caller was handed a different value from the one the call made");
  const thrown = new Error("locator.waitFor: Timeout 30000ms exceeded.");
  page.made = Promise.reject(thrown);
  await assert.rejects(page.give(), (err) => err === thrown, "the caller was handed a different error from the one the call made");
  assert.ok(page.found() instanceof Object && typeof page.found().waitFor === "function", "a method that gives back a locator was changed");
  assert.equal(Object.getOwnPropertyDescriptor(Page.prototype, "give").enumerable, false, "a wrapped method changed its shape");
});

test("a failing call nobody awaits still ends its process as an unhandled rejection, as it did before the keeper", async () => {
  // In a child of its own, so the rejection ends that process and not this one.
  const { execFileSync } = await import("node:child_process");
  const keeperModule = new URL("../scripts/e2e/emulators/keepFailedPage.mjs", import.meta.url).href;
  const script = [
    `const { createPageKeeper } = await import(${JSON.stringify(keeperModule)});`,
    "class Page { async waitFor() { throw new Error('never awaited'); } }",
    "createPageKeeper({ snapshot: async () => ({}) }).watch({ page: Page.prototype });",
    "new Page().waitFor();",
    "await new Promise((resolve) => setTimeout(resolve, 50));",
    "console.log('the rejection was swallowed');",
  ].join("\n");
  let ended = null;
  try {
    execFileSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (err) {
    ended = err;
  }
  assert.ok(ended, "a failing call nobody awaited was swallowed by the keeper");
  assert.match(String(ended.stderr), /never awaited/);
  assert.doesNotMatch(String(ended.stdout), /swallowed/);
});

test("the last call decides: a failure the spec moved past keeps nothing", async () => {
  const { events, keeper, Context } = setUp();
  await asSecondIdentity(Context, keeper, async (page) => {
    await page.missing().waitFor().catch(() => {});
    await page.found().waitFor();
  });
  assert.ok(!events.includes("read lead"), "a page whose last call succeeded was read");
  assert.deepEqual(keeper.take(), []);
});

test("a page's own close keeps it, a page still open is kept when the step fails, and the recorder's own page is left to the recorder", async () => {
  const { keeper, Context } = setUp();
  const context = new Context();
  const tab = context.newPage("tab");
  keeper.listen(tab);
  await tab.missing().waitFor().catch(() => {});
  await tab.close();
  assert.deepEqual(
    keeper.take().map((entry) => [entry.url, entry.reason]),
    [["http://site.test/tab", "the page was closed"]],
  );

  const first = context.newPage("first");
  const stillOpen = new Context().newPage("admin");
  keeper.listen(first);
  keeper.listen(stillOpen);
  await first.missing().waitFor().catch(() => {});
  await stillOpen.missing().waitFor().catch(() => {});
  await keeper.keepOpen({ except: first });
  assert.deepEqual(
    keeper.take().map((entry) => [entry.url, entry.reason]),
    [["http://site.test/admin", "the step failed"]],
  );
});

test("watching twice wraps once, and a page that cannot be read still closes and says so", async () => {
  const events = [];
  const { Locator, Page, Context } = fakePlaywright(events);
  const keeper = createPageKeeper({
    snapshot: async () => {
      events.push("read");
      throw new Error("Target page, context or browser has been closed");
    },
  });
  keeper.watch({ page: Page.prototype, locator: Locator.prototype, context: Context.prototype });
  keeper.watch({ page: Page.prototype, locator: Locator.prototype, context: Context.prototype });
  await assert.rejects(asSecondIdentity(Context, keeper, (page) => page.missing().waitFor()));
  assert.deepEqual(events, ["wait lead failed", "read", "close context of lead"]);
  const [entry] = keeper.take();
  assert.equal(entry.png, null);
  assert.match(entry.text, /could not be read: Target page, context or browser has been closed/);
});

test("a close notes a write to the site it cut off before the answer, and nothing that was answered, failed or only read", async () => {
  const events = [];
  const { Locator, Page, Context } = fakePlaywright(events);
  const keeper = createPageKeeper({
    snapshot: async () => ({ url: "", png: null, text: "" }),
    isSiteWrite: (request) => request.method() !== "GET" && request.url().startsWith("http://site.test/"),
  });
  keeper.watch({ page: Page.prototype, locator: Locator.prototype, context: Context.prototype });
  const request = (method, url) => ({ method: () => method, url: () => url });
  const context = new Context();
  const page = context.newPage("admin");
  keeper.listen(page);
  await page.goto("/review");
  const letThrough = request("POST", "http://site.test/api/review/applications/someone/let-through?x=1");
  const answered = request("PUT", "http://site.test/api/review/setup");
  const failed = request("DELETE", "http://site.test/api/review/thing");
  for (const each of [letThrough, answered, failed, request("GET", "http://site.test/api/review"), request("POST", "http://other.test/api")]) page.emit("request", each);
  page.emit("response", { status: () => 200, url: () => answered.url(), request: () => answered });
  page.emit("requestfailed", Object.assign(failed, { failure: () => ({ errorText: "net::ERR_FAILED" }) }));
  await context.close();
  const cut = keeper.takeCutOff();
  assert.equal(cut.length, 1);
  assert.deepEqual(cut[0].writes, ["POST /api/review/applications/someone/let-through"], "the query string is kept out, and only the unanswered write is named");
  assert.equal(cut[0].url, "http://site.test/review");
  assert.equal(cut[0].reason, "its context was closed");
  assert.deepEqual(keeper.takeCutOff(), [], "a cut-off write is handed over once");
  assert.deepEqual(keeper.take(), [], "a page whose calls all succeeded was kept");
});

test("a step's name is a file name the way the recorder names its own capture", () => {
  assert.equal(slugOf("A batch sent with Send n now says how many accounts stayed waiting"), "a-batch-sent-with-send-n-now-says-how-many-accounts-stayed-waiting");
});

// ---- Against a real browser --------------------------------------------------------------

/** A launched Chromium, or why there is none: Playwright missing, or installed with no browser that starts. */
async function realBrowser() {
  let playwright;
  try {
    playwright = await import("playwright");
  } catch {
    return { why: "Playwright is not installed here (it is not a dependency; only the browser suite's own install has it)" };
  }
  try {
    return { browser: await playwright.chromium.launch() };
  } catch (err) {
    return { why: `Playwright is installed but its Chromium did not start (${String(err?.message ?? err).split("\n")[0]})` };
  }
}

test("with a real browser: the page a wait failed on in a second context is kept with its address, picture, text and console, and a passing one is not", async (t) => {
  const { browser, why } = await realBrowser();
  if (!browser) {
    // Said in the run's own output, so a skip here is never read as a pass.
    t.diagnostic(`NOT PROVED IN THIS RUN: ${why}. The keep is held above by stand-ins only; the proof against Playwright's real classes runs where the browser suite is installed.`);
    return t.skip(`not proved here: ${why}`);
  }
  try {
    const keeper = createPageKeeper({
      snapshot: async (page) => ({ url: page.url(), png: await page.screenshot({ fullPage: true }), text: await page.evaluate(() => document.body.innerText) }),
      isSiteWrite: (request) => request.method() === "POST" && request.url().startsWith("http://keep.test/"),
    });
    const first = await browser.newContext();
    const firstPage = await first.newPage();
    keeper.watch({ page: Object.getPrototypeOf(firstPage), locator: Object.getPrototypeOf(firstPage.locator("html")), context: Object.getPrototypeOf(first) });

    const open = async (work) => {
      const context = await browser.newContext();
      const page = await context.newPage();
      keeper.listen(page);
      await page.route("http://keep.test/**", (route) =>
        route.fulfill({ status: 200, contentType: "text/html", body: "<h1>Nothing here</h1><p>That is not here.</p><script>console.error('drawn without the heading')</script>" }),
      );
      try {
        await page.goto("http://keep.test/review/applications/someone");
        return await work(page);
      } finally {
        await context.close();
      }
    };

    await open((page) => page.getByRole("heading", { name: "Nothing here" }).waitFor({ timeout: 5_000 }));
    assert.deepEqual(keeper.take(), [], "a passing page was kept");

    await assert.rejects(open((page) => page.getByRole("heading", { name: "Somebody" }).waitFor({ timeout: 300 })), /Timeout 300ms exceeded/);
    const kept = keeper.take();
    assert.equal(kept.length, 1);
    const [entry] = kept;
    assert.equal(entry.url, "http://keep.test/review/applications/someone");
    assert.match(entry.text, /That is not here\./);
    assert.ok(entry.png && entry.png.length > 100, "no picture was kept");
    assert.match(entry.failure, /waitFor: Timeout 300ms exceeded/);
    assert.ok(entry.heard.some((line) => line.endsWith("console error: drawn without the heading")), "the console was not kept");
    assert.deepEqual(keeper.takeCutOff(), [], "a close that cut off nothing noted a write");

    // The wait this suite once made: on the button's own busy words, which the press itself puts there, so the
    // close comes while the write is still on its way. The server here never answers it.
    const context = await browser.newContext();
    const page = await context.newPage();
    keeper.listen(page);
    await page.route("http://keep.test/api/**", () => {});
    await page.route("http://keep.test/row", (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<button id='go' onclick=\"this.textContent='Letting it through…'; fetch('/api/let-through', { method: 'POST' })\">Let it into review</button>",
      }),
    );
    await page.goto("http://keep.test/row");
    await page.getByRole("button", { name: "Let it into review" }).click();
    await page.getByRole("button", { name: "Let it into review" }).waitFor({ state: "detached", timeout: 5_000 });
    await context.close();
    const [cut] = keeper.takeCutOff();
    assert.deepEqual(cut?.writes, ["POST /api/let-through"], "the write the close cut off was not noted");
    await first.close();
  } finally {
    await browser.close();
  }
});
