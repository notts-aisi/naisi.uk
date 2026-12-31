/**
 * What every spec of the emulator browser suite shares: the origin, a way to
 * sign a seeded person in through the site's own /login form, a way to send a
 * request AS a signed-in browser, and the step recorder wired to this mode's
 * folders.
 *
 * Refuses to load outside the runner: the specs only mean anything against a
 * server the runner started under a `demo-` project, so a hand-run spec file
 * with no runner says so instead of reaching for some other target.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { approvePendingApplicant, createStepRecorder, newIdentityPage, openBrowser, stubRecaptchaOnLoopback } from "../lib/browser.mjs";
import { createPageKeeper, failedStepLine, keptPageText, pathForLog, slugOf } from "./keepFailedPage.mjs";
import { isLocalHost } from "./outside.mjs";
import { signInWithPassword } from "../lib/browser.mjs";
import { PEOPLE } from "./people.mjs";
import { SEEDED_PASSWORD, PROJECT_ID } from "./config.mjs";

export { approvePendingApplicant, openBrowser, stubRecaptchaOnLoopback, createStepRecorder };

/** Where this run is, from the environment the runner gave. Throws outside the runner. */
export function target() {
  const origin = process.env.E2E_EMULATORS_ORIGIN;
  if (process.env.E2E_EMULATORS !== "1" || !origin) {
    throw new Error("These specs run only under `npm run e2e:emulators`, which starts the emulators, the seed and the server they need.");
  }
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw new Error(`E2E_EMULATORS_ORIGIN must be a loopback origin, got ${origin}`);
  if (!String(process.env.GCLOUD_PROJECT ?? "").startsWith("demo-") || process.env.GCLOUD_PROJECT !== PROJECT_ID) {
    throw new Error("GCLOUD_PROJECT is not the reserved demo- project this mode runs under.");
  }
  return {
    origin,
    markerDir: process.env.E2E_EMULATORS_MARKER_DIR,
    artifactsDir: process.env.E2E_EMULATORS_ARTIFACTS_DIR,
  };
}

/**
 * NOTHING LEAVES THIS MACHINE FROM A BROWSER EITHER. Every context made here
 * refuses each request to a host that is not this machine and keeps the host
 * (never a path, a query or a body). A request the page's own stub already
 * answered (the reCAPTCHA script) never gets this far, because a page's route
 * runs before a context's. The runner fails the run on any host recorded here
 * that is not on the allowlist in `outside.mjs`.
 */
const refused = new Set();

/**
 * The one script a built page asks an outside host for: Google's sign-in button script, which the login page loads
 * and does without (its card comes in on a timer when the script is slow). In this mode it is answered here, empty,
 * and so never leaves; nothing else is.
 */
const SIGN_IN_SCRIPT = (url) => url.hostname === "accounts.google.com" && url.pathname.startsWith("/gsi/");

/**
 * The page a step failed on, kept as its context closes (see keepFailedPage.mjs): a picture of the whole page and its
 * text, read while it is still open. The step wrapper in `recorderFor` writes it when the step fails.
 */
const keeper = createPageKeeper({
  snapshot: async (page) => ({
    url: page.url(),
    png: await page.screenshot({ fullPage: true, timeout: 10_000 }).catch(() => null),
    text: await page.evaluate(() => document.body?.innerText ?? "").catch((err) => `(the text could not be read: ${err.message})`),
  }),
  isSiteWrite: (request) => !["GET", "HEAD", "OPTIONS"].includes(request.method()) && request.url().startsWith(`${target().origin}/`),
});

async function guardContext(context) {
  // Playwright's own classes, watched once (every context shares them), and every page of this context listened to.
  const [first] = context.pages();
  if (first) keeper.watch({ page: Object.getPrototypeOf(first), locator: Object.getPrototypeOf(first.locator("html")), context: Object.getPrototypeOf(context) });
  for (const page of context.pages()) keeper.listen(page);
  context.on("page", (page) => keeper.listen(page));
  await context.route(
    (url) => /^(https?|wss?):$/.test(url.protocol) && !isLocalHost(url.hostname),
    (route) => {
      refused.add(new URL(route.request().url()).hostname);
      return route.abort("blockedbyclient");
    },
  );
  // Registered last, so it is asked first: the sign-in script is answered here before the refusal below sees it.
  await context.route(SIGN_IN_SCRIPT, (route) => route.fulfill({ status: 200, contentType: "application/javascript", body: "/* answered here: nothing leaves this machine */" }));
}

/** A recorder for one spec, writing its marker and its failure artefacts to this mode's folders. */
export function recorderFor(specName, t, page) {
  const { markerDir, artifactsDir } = target();
  const recorder = createStepRecorder({
    t,
    page,
    markerPath: join(markerDir, `${specName}.json`),
    artifactsDir: join(artifactsDir, specName),
  });
  // A step that fails on a page of another context (a second identity's, closed by now or not) keeps THAT page too.
  const step = recorder.step;
  recorder.step = (name, fn) =>
    step(name, async (st) => {
      keeper.take();
      keeper.takeClosed();
      try {
        await fn(st);
      } catch (err) {
        // Where every page was, in the run's own output, before anything is read or written: readable with no picture.
        console.error(failedStepLine(name, keeper.openUrls(), keeper.takeClosed()));
        await keeper.keepOpen({ except: page });
        writeKept(join(artifactsDir, specName), name, keeper.take(), keeper.takeCutOff());
        throw err;
      } finally {
        // Dropped when the step passed. Not printed: pages send writes of their own as they open and as they read
        // again (one records each opening of an admin list's flag column), and a close cuts those off in most runs,
        // so a line for each would be noise in every run.
        keeper.take();
        keeper.takeCutOff();
        keeper.takeClosed();
      }
    });
  const writeMarker = recorder.writeMarker;
  recorder.writeMarker = () => {
    writeMarker();
    // Written even when empty, so the runner can tell a clean run from a spec that never reported.
    writeFileSync(join(markerDir, `outside-${specName}.json`), JSON.stringify([...refused]), "utf8");
  };
  return recorder;
}

/**
 * Writes, for a failed step, the pages kept during it beside the recorder's own capture, and every write to the site
 * that a close during the step cut off before it was answered (what comes after such a close reads a world the write
 * may or may not have reached). Says where. Best effort.
 */
function writeKept(dir, name, pages, cutOff) {
  if (pages.length === 0 && cutOff.length === 0) return;
  try {
    mkdirSync(dir, { recursive: true });
    pages.forEach((entry, at) => {
      const base = join(dir, `${slugOf(name)}.failed-page-${at + 1}`);
      if (entry.png) writeFileSync(`${base}.png`, entry.png);
      writeFileSync(`${base}.txt`, keptPageText(entry), "utf8");
      console.error(`[e2e-spec] step failed: "${name}" on a page of another context. That page kept at ${entry.png ? `${base}.png and ` : ""}${base}.txt.`);
    });
    if (cutOff.length > 0) {
      const file = join(dir, `${slugOf(name)}.cut-off-writes.txt`);
      writeFileSync(file, `${cutOff.map((cut) => `${cut.at} ${cut.reason} with ${cut.writes.join(", ")} unanswered (page ${pathForLog(cut.url)})`).join("\n")}\n`, "utf8");
      console.error(`[e2e-spec] during "${name}", ${cutOff.length} close(s) cut off a write to the site before it was answered: ${file}.`);
    }
  } catch (err) {
    console.error(`[e2e-spec] could not write the page the step failed on: ${err.message}`);
  }
}

/** Signs a seeded person in through /login, as a person would. */
export async function signInAs(page, who) {
  const { origin } = target();
  return signInWithPassword(page, origin, { email: who.email, password: SEEDED_PASSWORD });
}

/** One browser with the reCAPTCHA stand-in armed, signed in as nobody yet. */
export async function openSiteBrowser() {
  const { origin } = target();
  const opened = await openBrowser();
  await guardContext(opened.context);
  await stubRecaptchaOnLoopback(opened.page, origin);
  return opened;
}

/** A second identity in the same browser, guarded the same way. */
export async function newSitePage(browser) {
  const opened = await newIdentityPage(browser);
  await guardContext(opened.context);
  return opened;
}

/**
 * Sends a request from inside the signed-in page, so it carries that person's
 * session cookie exactly as the page's own requests do. Returns the status and
 * the parsed body (null when it was not JSON).
 */
export async function requestAs(page, method, path, body) {
  return page.evaluate(
    async ({ method, path, body }) => {
      const res = await fetch(path, {
        method,
        headers: body === undefined ? {} : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: "same-origin",
      });
      const text = await res.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        /* not JSON */
      }
      return { status: res.status, json, text };
    },
    { method, path, body },
  );
}

export { PEOPLE };

/**
 * Keeps the text of every answer the browser receives from this site (pages,
 * data requests and API calls), so a spec can search all of it for something
 * that must never have been sent. Install it BEFORE the navigations to
 * be covered. `all()` waits for every body still being read.
 */
const BODY_WAIT_MS = 10_000;

export function recordEverythingReceived(page) {
  const { origin } = target();
  const reads = [];
  const onResponse = (response) => {
    if (!response.url().startsWith(origin)) return;
    const type = response.request().resourceType();
    if (type !== "document" && type !== "fetch" && type !== "xhr") return;
    reads.push(
      // A body that does not finish (a stream, or a page that navigated away) is not waited for for ever.
      Promise.race([
        response.text().then((text) => ({ url: new URL(response.url()).pathname, text })),
        new Promise((resolve) => setTimeout(() => resolve(null), BODY_WAIT_MS)),
      ]).catch(() => null),
    );
  };
  page.on("response", onResponse);
  return {
    async all() {
      return (await Promise.all(reads)).filter(Boolean);
    },
    stop: () => page.off("response", onResponse),
  };
}

/**
 * The whole mailbox, counted, for a spec that says "and nobody else": a count
 * before and a count after, never a short window per person. Reads the mail
 * catcher's API, which only ever lists what was handed to it.
 */
export async function mailbox() {
  const res = await fetch(`${process.env.MAILPIT_URL}/api/v1/messages?limit=1000`);
  if (!res.ok) throw new Error(`the mail catcher answered ${res.status}`);
  const body = await res.json();
  // The catcher lists the newest first; this is oldest first, so what a step added is `all.slice(before)`.
  return (body.messages ?? []).map((m) => ({ id: m.ID, subject: m.Subject, to: (m.To ?? []).map((t) => String(t.Address).toLowerCase()) })).reverse();
}

/** Waits (polling the catcher, up to `timeoutMs`) until the mailbox holds exactly `count` messages, and returns them. */
export async function waitForMailboxCount(count, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const all = await mailbox();
    if (all.length === count) return all;
    if (all.length > count || Date.now() > deadline) {
      throw new Error(`the mailbox holds ${all.length} messages, not ${count}: ${all.map((m) => `${m.to.join("+")} "${m.subject}"`).join("; ")}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
