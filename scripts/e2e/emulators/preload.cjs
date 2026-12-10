/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS file, loaded with --require before anything else */
/**
 * LOADED INTO THE SITE'S SERVER (`NODE_OPTIONS=--require`) BY THE EMULATOR
 * BROWSER SUITE, AND NOWHERE ELSE: THE BLOCKER.
 *
 * Nothing may leave this machine in this mode. This file patches every
 * outbound door the server can use, so that a call to any host that is not
 * this machine (127.0.0.1, localhost, ::1) THROWS and is RECORDED:
 *
 *   - `fetch` (undici's dispatcher sits behind it),
 *   - `http.request`/`http.get`, `https.request`/`https.get`,
 *   - `http2.connect`,
 *   - `net.Socket.prototype.connect`, which `net.connect`, `tls.connect`,
 *     undici and every other client reach in the end.
 *
 * A record is one line, the HOST, appended to the file named by
 * `BROWSER_SPEC_OUTBOUND_LOG`: never a path, a query or a body. The runner
 * reads that file when the run ends and FAILS the run if it is not empty.
 *
 * The two services the site calls by an address written into its code (the
 * AI-writing detector and the reCAPTCHA check) have no setting to change, so
 * this file POINTS those two addresses at the stand-ins the runner starts on
 * loopback (`BROWSER_SPEC_STAND_INS`, `http://127.0.0.1:<port>`), and they
 * answer because they are pointed there, not because the block is loose:
 * every other address is refused. Claude is the fake Claude on loopback by
 * its own setting (ANTHROPIC_BASE_URL).
 *
 * Plain CommonJS, because `--require` loads before the server's own code and
 * before Next patches `fetch`. Nothing here is imported by the site.
 */
"use strict";

const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const http2 = require("node:http2");
const net = require("node:net");

const LOG = process.env.BROWSER_SPEC_OUTBOUND_LOG;
const STAND_INS = process.env.BROWSER_SPEC_STAND_INS;
const POINTED = new Map([
  ["text.external-api.pangram.com", "detector"],
  ["www.google.com", "recaptcha"],
]);
const LOCAL = new Set(["127.0.0.1", "localhost", "[::1]", "::1", "::ffff:127.0.0.1"]);

const isLocal = (host) => LOCAL.has(String(host || "").toLowerCase());

function record(host) {
  const name = String(host || "an-unreadable-address").replace(/[^A-Za-z0-9.:_[\]-]/g, "?").slice(0, 253);
  if (LOG) {
    try {
      fs.appendFileSync(LOG, `${name}\n`);
    } catch {
      /* the refusal below still stands */
    }
  }
  return name;
}

function refuse(host) {
  const name = record(host);
  const error = new Error(`the emulator browser suite refuses a connection to ${name}: only this machine is reachable`);
  error.code = "EBROWSERSPECOUTBOUND";
  return error;
}

/** The host of whatever a request door was handed. */
function hostOfRequestArgs(args) {
  const [first, second] = args;
  try {
    if (typeof first === "string") return new URL(first).hostname;
    if (first instanceof URL) return first.hostname;
    const options = first && typeof first === "object" ? first : second && typeof second === "object" ? second : {};
    return options.hostname || options.host || "localhost";
  } catch {
    return "";
  }
}

// fetch: the two pointed addresses go to the stand-ins; anything else not local is refused.
const originalFetch = globalThis.fetch;
globalThis.fetch = async function guardedFetch(input, init) {
  let url;
  try {
    url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  } catch {
    throw refuse("");
  }
  const service = POINTED.get(url.hostname);
  if (service && STAND_INS) {
    const target = new URL(`${STAND_INS}/${service}${url.pathname}${url.search}`);
    const method = (init && init.method) || (typeof input === "object" && input && input.method) || "GET";
    const headers = (init && init.headers) || (typeof input === "object" && input && input.headers) || undefined;
    const body = init && init.body;
    return originalFetch(target, { method, headers, body });
  }
  if (!isLocal(url.hostname)) throw refuse(url.hostname);
  return originalFetch(input, init);
};

for (const [module, name] of [[http, "http"], [https, "https"]]) {
  for (const method of ["request", "get"]) {
    const original = module[method];
    module[method] = function guarded(...args) {
      const host = hostOfRequestArgs(args);
      if (!isLocal(host)) throw refuse(host);
      return original.apply(this, args);
    };
  }
  void name;
}

const originalHttp2Connect = http2.connect;
http2.connect = function guardedHttp2(authority, ...rest) {
  let host = "";
  try {
    host = new URL(typeof authority === "string" ? authority : authority.href).hostname;
  } catch {
    host = "";
  }
  if (!isLocal(host)) throw refuse(host);
  return originalHttp2Connect.call(this, authority, ...rest);
};

// The last door: every client's socket.
const originalConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function guardedConnect(...args) {
  let [first, second] = args;
  if (Array.isArray(first)) [first, second] = first;
  let host;
  if (first && typeof first === "object") {
    // A local (unix) socket carries a path and no host.
    if (first.path && !first.host && !first.port) return originalConnect.apply(this, args);
    host = first.host || first.hostname || "localhost";
  } else if (typeof first === "string" && Number.isNaN(Number(first))) {
    // (path) for a local socket.
    return originalConnect.apply(this, args);
  } else {
    host = typeof second === "string" ? second : "localhost";
  }
  if (!isLocal(host)) {
    const error = refuse(host);
    process.nextTick(() => this.destroy(error));
    return this;
  }
  return originalConnect.apply(this, args);
};
