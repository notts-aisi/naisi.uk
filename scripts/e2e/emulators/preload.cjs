/**
 * LOADED INTO THE SITE'S SERVER (`NODE_OPTIONS=--require`) BY THE EMULATOR
 * BROWSER SUITE, AND NOWHERE ELSE.
 *
 * Two jobs, both about the server's outgoing `fetch`:
 *
 *  1. IT FENCES. A request to anything but this machine is refused with an
 *     error, so no code path of the site can reach a real service in this
 *     mode, whatever a stray environment variable says. The one host it
 *     answers itself rather than refusing is the AI-writing detector's,
 *     below.
 *  2. IT STANDS IN for the AI-writing detector (the site's client has its
 *     address written in, with no setting to change), answering the same two
 *     calls it makes (`POST /task`, then `GET /task/<id>`) with a fixed,
 *     made-up reading. Every request it is asked is kept, and
 *     `GET http://127.0.0.1:<fake port>/…` is not involved: the log is read
 *     from the page's own result, never from here.
 *
 * Plain CommonJS, because `--require` loads before the server's own code and
 * before Next patches `fetch`. Nothing here is imported by the site.
 */
"use strict";

const STAND_IN_HOST = "text.external-api.pangram.com";
const original = globalThis.fetch;

function hostOf(input) {
  try {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    return new URL(raw).hostname;
  } catch {
    return "";
  }
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

globalThis.fetch = async function fenced(input, init) {
  const host = hostOf(input);
  if (host === STAND_IN_HOST) {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const path = new URL(raw).pathname;
    const method = String((init && init.method) || (typeof input === "object" && input.method) || "GET").toUpperCase();
    if (method === "POST" && path === "/task") return json(200, { task_id: "browser-spec-task" });
    if (method === "GET" && path.startsWith("/task/")) {
      return json(200, {
        stage: "STAGE_SUCCESS",
        prediction_short: "Human",
        headline: "Written by a person (stand-in answer)",
        fraction_ai: 0,
        fraction_ai_assisted: 0,
        fraction_human: 1,
        windows: [],
      });
    }
    return json(404, { error: "the stand-in does not know this call" });
  }
  if (!LOOPBACK.has(host)) {
    throw new TypeError(`the emulator browser suite refuses a request to ${host || "an unreadable address"}: only this machine is reachable`);
  }
  return original(input, init);
};
