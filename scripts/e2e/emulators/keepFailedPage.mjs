/**
 * KEEPS THE PAGE A STEP FAILED ON, IN WHICHEVER BROWSER CONTEXT IT WAS.
 *
 * The step recorder (`createStepRecorder` in scripts/e2e/lib/browser.mjs) keeps
 * the one page it was handed, which is the spec's first page. Most steps of
 * this suite act through a second identity instead: a context opened by
 * `newSitePage`, worked in, and closed in the spec's own `finally`. A wait that
 * times out on such a page throws, the `finally` closes the context, and only
 * then does the recorder hear of the failure, so what it kept was the first
 * page (often still `about:blank`) and the page that failed was gone.
 *
 * So the page is kept as it closes, and only when the close follows a failure
 * on it:
 *
 *  1. Every Playwright call on a page or a locator records how it ended, per
 *     page: the error it rejected with, or nothing once a call has succeeded.
 *     Nothing is asked of the browser to do that: the call goes through a small
 *     wrapper that hands back a promise settling as the call's own does, so a
 *     stack or a trace names this file as the first frame outside Playwright,
 *     with the spec's own line under it.
 *  2. Closing a context, or one page, whose page's LAST call failed keeps that
 *     page first: its address, a picture, its text, and what its console and
 *     its requests said since it opened. Held in memory and handed over by
 *     `take()`.
 *  3. When a step fails, a page that is still open and whose last call failed
 *     is kept the same way (`keepOpen`), but the recorder's own page, which
 *     the recorder keeps itself.
 *  4. A close also notes every write to the site (anything but GET, HEAD and
 *     OPTIONS) that a page of it had sent and not yet had answered: the close
 *     cancels it, and whether the server ever ran it is then a race, so what
 *     the next step reads may or may not include it (`takeCutOff`).
 *  5. The step wrapper in support.mjs writes what was kept, and the writes that
 *     were cut off, beside the recorder's own capture when the step fails, and
 *     drops both when the step passes.
 *  6. When a step fails, that wrapper also prints one line in the run's own
 *     output (`failedStepLine`): the step's name and the path of every page
 *     still open and of every page closed during the step, secrets left out
 *     (`pathForLog`), so the failure can be read from the log alone.
 *
 * On a passing run it listens and notes, nothing more: every page's console,
 * request, response and failed-request events are subscribed to (Playwright
 * sends those events only to a page that listens, so a page now gets them),
 * and every call passes through the wrapper in 1. It reads no page, takes no
 * picture and writes no file.
 *
 * What it cannot see: a failure that is not a Playwright call (an assertion
 * about a value already read) marks no page, and the recorder's own capture is
 * then what there is.
 */

/** How many lines of console and requests are kept per page: the first ones say the most, and a page that loops says it once. */
const MAX_LINES = 60;

/** A segment of a route's shape that a link carries as its secret, printed as `…`. `null` matches any one segment. */
const SECRET = Symbol("secret");

/**
 * The page routes whose address carries a secret, by their shape from the first segment: an emailed confirmation
 * link, a survey's own link, a feedback link, a certificate's code, and an RSVP's own pages. Every page route under
 * `src/app` with a dynamic segment named for a token, a code, a key or a secret must be one of these
 * (`tests/e2e-failed-step-line.test.mjs` walks them).
 */
const SECRET_ROUTES = [
  ["verify-email", SECRET],
  ["survey", SECRET],
  ["feedback", SECRET],
  ["c", SECRET],
  ["events", null, "rsvp", SECRET],
];

/** Query keys whose value is a secret wherever they appear (a signed token, Firebase's own action code and key, a link back). */
const SECRET_QUERY_KEYS = new Set(["t", "token", "code", "oobcode", "apikey", "key", "sig", "signature", "secret", "continueurl", "link"]);

/** A query value this long is taken for a token whatever its key: an id or a slug is shorter. */
const LONG_QUERY_VALUE = 32;

/**
 * Where a page is, for a log line anybody reading the run may see: the path and the query only. Never the origin
 * or anything after a `#`; a secret segment of a route in `SECRET_ROUTES`, and the value of a secret or a long
 * query parameter, are printed as `…`. An address that is not a web page's says only its scheme (`about:blank` in
 * full).
 */
export function pathForLog(url) {
  let parsed;
  try {
    parsed = new URL(String(url));
  } catch {
    return "(unknown)";
  }
  if (parsed.protocol === "about:") return `about:${parsed.pathname}`;
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return parsed.protocol;
  const segments = parsed.pathname.split("/");
  for (const shape of SECRET_ROUTES) {
    if (segments.length < shape.length + 1) continue;
    const fits = shape.every((part, at) => (part === SECRET || part === null ? segments[at + 1] !== "" : segments[at + 1] === part));
    if (!fits) continue;
    shape.forEach((part, at) => {
      if (part === SECRET) segments[at + 1] = "…";
    });
    break;
  }
  const query = [...parsed.searchParams].map(([key, value]) => {
    const secret = SECRET_QUERY_KEYS.has(key.toLowerCase()) || value.length >= LONG_QUERY_VALUE;
    return `${encodeURIComponent(key)}=${secret ? "…" : encodeURIComponent(value)}`;
  });
  return `${segments.join("/")}${query.length > 0 ? `?${query.join("&")}` : ""}`;
}

/**
 * The line a failed step prints in the run's own output: the step's name and where each page was, so a failure can
 * be read from the log when no picture is kept. `open` are the pages still open when the step's failure reached the
 * harness, `closed` those closed during the step (a spec's own `finally` closes a second identity's context before
 * the harness hears of the failure). Each by `pathForLog`.
 */
export function failedStepLine(name, open, closed = []) {
  const list = (urls) => (urls.length > 0 ? urls.map(pathForLog).join(", ") : "none");
  return `[e2e-spec] where the pages were when "${name}" failed: open: ${list(open)}${closed.length > 0 ? `; closed during the step: ${list(closed)}` : ""}.`;
}

/** One step's name as a file name, the way the recorder names its own capture. */
export function slugOf(name) {
  return String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function urlOf(page) {
  try {
    return page.url();
  } catch {
    return "(unknown)";
  }
}

/**
 * The keeper. `snapshot(page)` reads a page that is still open and answers
 * `{ url, png, text }`; it is handed in so these rules run without a browser.
 */
export function createPageKeeper({ snapshot, isSiteWrite = () => false }) {
  /** Each page's last Playwright call, when it failed: the error. Absent once a call has succeeded. */
  const failedLast = new WeakMap();
  /** What each page's console and requests said, as short lines. */
  const heard = new WeakMap();
  /** Each page's writes to the site that have not been answered yet, as "METHOD path". */
  const unanswered = new WeakMap();
  /** Closes that cut off a write to the site, since `takeCutOff` was last called. */
  let cutOff = [];
  /** The pages listened to that have not closed. */
  const open = new Set();
  const methodsWatched = new WeakSet();
  const closeWatched = new WeakSet();
  /** The pages kept since `take` was last called. */
  let kept = [];
  /** The address of each page closed since `takeClosed` was last called, as it closed. */
  let closed = [];

  /**
   * A promise that settles exactly as the call's own does (the same value, the same error), having noted how it ended
   * first. The caller gets this one, never the call's own with a handler added: a caller that forgets to await a
   * failing call still meets an unhandled rejection, which fails its test as it did before.
   */
  function noted(page, result) {
    return result.then(
      (value) => {
        failedLast.delete(page);
        return value;
      },
      (error) => {
        failedLast.set(page, error);
        throw error;
      },
    );
  }

  function watchMethods(proto, pageOf) {
    if (!proto || methodsWatched.has(proto)) return;
    methodsWatched.add(proto);
    for (const name of Object.getOwnPropertyNames(proto)) {
      if (name === "constructor" || name === "close" || name.startsWith("_")) continue;
      const descriptor = Object.getOwnPropertyDescriptor(proto, name);
      if (!descriptor || typeof descriptor.value !== "function") continue;
      const original = descriptor.value;
      Object.defineProperty(proto, name, {
        ...descriptor,
        value: function (...args) {
          const result = original.apply(this, args);
          if (!result || typeof result.then !== "function") return result;
          const page = pageOf(this);
          return page ? noted(page, result) : result;
        },
      });
    }
  }

  /** Keeps `page` when its last call failed, once per failure. Never throws: a close must still close. */
  async function keepIfFailed(page, reason) {
    const error = failedLast.get(page);
    if (!error) return;
    failedLast.delete(page);
    let read;
    try {
      read = await snapshot(page);
    } catch (err) {
      read = { url: urlOf(page), png: null, text: `(the page could not be read: ${err?.message ?? err})` };
    }
    kept.push({
      url: read.url,
      png: read.png,
      text: read.text,
      at: new Date().toISOString(),
      reason,
      failure: String(error?.message ?? error).split("\n")[0],
      heard: [...(heard.get(page) ?? [])],
    });
  }

  /** Wraps `close` so it keeps first. `pagesOf(this)` lists the pages the close is about to end. */
  function watchClose(proto, pagesOf, reason) {
    if (!proto || closeWatched.has(proto) || typeof proto.close !== "function") return;
    closeWatched.add(proto);
    const descriptor = Object.getOwnPropertyDescriptor(proto, "close");
    const original = proto.close;
    Object.defineProperty(proto, "close", {
      ...descriptor,
      value: async function (...args) {
        for (const page of pagesOf(this)) {
          if (open.has(page)) closed.push(urlOf(page));
          const writes = [...(unanswered.get(page)?.values() ?? [])];
          if (writes.length > 0) cutOff.push({ at: new Date().toISOString(), url: urlOf(page), writes, reason });
          await keepIfFailed(page, reason);
        }
        return original.apply(this, args);
      },
    });
  }

  return {
    /** Watches Playwright's own classes, once, by the prototypes of a page, a locator and a context: every page of every context shares them. */
    watch({ page, locator, context }) {
      watchMethods(page, (self) => self);
      watchMethods(locator, (self) => (typeof self.page === "function" ? self.page() : null));
      watchClose(page, (self) => [self], "the page was closed");
      watchClose(context, (self) => (typeof self.pages === "function" ? self.pages() : []), "its context was closed");
    },

    /**
     * When a step fails: keeps every page still open whose last call failed, but `except` (the page the recorder
     * keeps itself). A page the spec has not closed yet is the page the step failed on as surely as a closed one.
     */
    async keepOpen({ except = null } = {}) {
      for (const page of [...open]) if (page !== except) await keepIfFailed(page, "the step failed");
    },

    /** Starts recording what a page's console and its requests say. It only listens. */
    listen(page) {
      if (!page || heard.has(page)) return;
      const lines = [];
      heard.set(page, lines);
      open.add(page);
      page.on("close", () => open.delete(page));
      const writes = new Map();
      unanswered.set(page, writes);
      page.on("request", (request) => {
        if (isSiteWrite(request)) writes.set(request, `${request.method()} ${pathOf(request.url())}`);
      });
      // Answered once its response arrives: the site's routes do their work before they answer.
      page.on("response", (response) => writes.delete(response.request()));
      page.on("requestfailed", (request) => writes.delete(request));
      const add = (line) => {
        if (lines.length < MAX_LINES) lines.push(`${new Date().toISOString()} ${String(line).replace(/\s+/g, " ").slice(0, 400)}`);
      };
      page.on("console", (message) => {
        const type = message.type();
        if (type === "error" || type === "warning") add(`console ${type}: ${message.text()}`);
      });
      page.on("pageerror", (error) => add(`uncaught: ${error?.message ?? error}`));
      page.on("requestfailed", (request) => add(`request failed: ${request.method()} ${request.url()} ${request.failure()?.errorText ?? ""}`));
      page.on("response", (response) => {
        if (response.status() >= 400) add(`response ${response.status()}: ${response.request().method()} ${response.url()}`);
      });
    },

    /** The pages kept since the last call, handed over once. */
    take() {
      const out = kept;
      kept = [];
      return out;
    },

    /** The address of every page listened to that is still open, in the order they opened. Reads nothing of a page but its address. */
    openUrls() {
      return [...open].map(urlOf);
    },

    /** The address of each page closed since the last call, as it closed, handed over once. */
    takeClosed() {
      const out = closed;
      closed = [];
      return out;
    },

    /** The closes that cut off a write to the site since the last call, handed over once. */
    takeCutOff() {
      const out = cutOff;
      cutOff = [];
      return out;
    },
  };
}

function pathOf(url) {
  try {
    return new URL(url).pathname;
  } catch {
    return "(unknown)";
  }
}

/** The text file for one kept page: where it was, why it was kept, what failed on it, what its console and requests said, then its text. */
export function keptPageText(entry) {
  return [
    entry.url,
    "",
    `Kept at ${entry.at}, as ${entry.reason}, the last call on it having failed:`,
    entry.failure,
    "",
    "What its console and its requests said since it opened:",
    ...(entry.heard.length > 0 ? entry.heard : ["(nothing)"]),
    "",
    "Its text:",
    entry.text ?? "",
    "",
  ].join("\n");
}
