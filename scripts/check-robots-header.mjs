#!/usr/bin/env node
/**
 * Search-listing guard: does production's home page go out WITHOUT
 * `X-Robots-Tag`, and does staging's go out WITH `noindex`?
 *
 * WHY THIS EXISTS. `next.config.ts` sends `X-Robots-Tag: noindex` on every
 * response of every build whose own address is not production's, and leaves it
 * off production's alone. Whether production is the one build that is left out
 * rests on a single build setting (`NEXT_PUBLIC_APP_URL`) on the production
 * backend, and nothing looked at what production actually answers. The day that
 * setting is lost, production tells every search engine to forget the site, and
 * nobody finds out until the traffic does. A header is a setting that lives in
 * a running site, not in a file, so the expectation is written down HERE and
 * the live site is held to it, the way `check-auth-providers.mjs` holds the
 * sign-in providers and `check-branch-rules.mjs` the branch rules.
 *
 * TWO LAYERS.
 *  1. Code against this file: `tests/robots-header-check.test.mjs` (offline, in
 *     `npm test`) holds the decision below to canned answers, and holds the
 *     production address here to the one `next.config.ts` treats as production.
 *  2. This file against the sites: what running this script does. It needs no
 *     credential, because it asks what anybody visiting the address is told.
 *     It runs daily from `.github/workflows/config-drift.yml`.
 *
 * A FAILED LOOK IS A FAILURE. A network error, a redirect, a server error or an
 * answer this file does not recognise exits 2: a guard that passes when it could
 * not look reports an all-clear it did not earn. Drift exits 1.
 *
 * USAGE
 *   node scripts/check-robots-header.mjs                 # every site below
 *   node scripts/check-robots-header.mjs --site <ADDRESS>
 */

import { pathToFileURL } from "node:url";

/**
 * Every address held to an expectation, each with the reason. `indexable`:
 * the home page answers 200 and carries no `X-Robots-Tag` at all. `noindex`:
 * the header is there and says `noindex`. A new site is one entry here.
 */
export const SITES = {
  "https://naisi.uk/": {
    expect: "indexable",
    reason:
      "Production is the one build search engines may list. The header is left off only when the " +
      "build's own address is production's; if that setting is lost every page goes out with " +
      "noindex and the site drops out of search.",
  },
  "https://dev.naisi.uk/": {
    expect: "noindex",
    reason:
      "Staging holds test courses and real accounts and is never to be listed. Every build that " +
      "is not production's answers every request with noindex; staging without it would be " +
      "listed beside the real site.",
  },
};

/**
 * What a look at one address says. `response` is `{ status, header }` where
 * `header` is the value of `X-Robots-Tag` (null when there is none). Returns
 * `{ state: "pass" | "fail" | "unknown", detail }`.
 */
export function judge(site, response) {
  const entry = SITES[site];
  if (!entry) throw new Error(`${site} is not a site this check knows`);
  const { status, header } = response;
  if (!Number.isInteger(status)) return { state: "unknown", detail: "no status came back" };
  const tag = header === null || header === undefined ? null : String(header);
  if (entry.expect === "indexable") {
    // A redirect or an error says nothing about the page itself: not a pass, and not a finding either.
    if (status !== 200) return { state: "unknown", detail: `the home page answered ${status}, not 200` };
    if (tag === null) return { state: "pass", detail: "answered 200 with no X-Robots-Tag" };
    return { state: "fail", detail: `answered 200 WITH X-Robots-Tag: ${tag}` };
  }
  // noindex: the header rides every response of the build, errors and redirects included, but a gateway
  // error from the platform before the app answers carries none, which is no answer about the build.
  if (status >= 500) return { state: "unknown", detail: `the site answered ${status}` };
  if (tag !== null && /(^|[\s,])noindex([\s,]|$)/i.test(tag)) return { state: "pass", detail: `answered ${status} with X-Robots-Tag: ${tag}` };
  if (tag === null) return { state: "fail", detail: `answered ${status} with NO X-Robots-Tag` };
  return { state: "fail", detail: `answered ${status} with X-Robots-Tag: ${tag}, which does not say noindex` };
}

/** One look at one address. `fetchImpl` is the network, replaceable so a test never touches it. */
export async function look(site, fetchImpl = fetch) {
  // Not followed: the question is what THIS address answers.
  const res = await fetchImpl(site, { method: "GET", redirect: "manual", headers: { "user-agent": "naisi-config-drift-check" } });
  return { status: res.status, header: res.headers.get("x-robots-tag") };
}

/** Looks at each site and says what is wrong. Returns `{ lines, failures, unknowns }`. */
export async function checkSites(sites = Object.keys(SITES), fetchImpl = fetch) {
  const lines = [];
  const failures = [];
  const unknowns = [];
  for (const site of sites) {
    let result;
    try {
      result = judge(site, await look(site, fetchImpl));
    } catch (err) {
      unknowns.push(`${site}: could not look (${err.message})`);
      continue;
    }
    const { expect, reason } = SITES[site];
    if (result.state === "pass") lines.push(`PASS  ${site}: ${result.detail}`);
    else if (result.state === "fail") {
      failures.push(
        `${site}: expected ${expect === "indexable" ? "no X-Robots-Tag" : "X-Robots-Tag: noindex"}, ${result.detail}.\n` +
          `  ${reason}\n` +
          "  Fix: the build's NEXT_PUBLIC_APP_URL decides it (next.config.ts, mayBeIndexed): production's backend\n" +
          "  must carry production's address, every other backend must not.",
      );
    } else unknowns.push(`${site}: could not tell (${result.detail})`);
  }
  return { lines, failures, unknowns };
}

function parseArgs(argv) {
  let sites = Object.keys(SITES);
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--site") {
      const site = argv[i + 1];
      i += 1;
      if (!(site in SITES)) throw new Error(`Unknown site "${site}". Expected one of: ${Object.keys(SITES).join(", ")}.`);
      sites = [site];
    } else throw new Error(`Unknown argument "${argv[i]}".`);
  }
  return { sites };
}

async function main() {
  const { sites } = parseArgs(process.argv.slice(2));
  const { lines, failures, unknowns } = await checkSites(sites);
  for (const line of lines) console.log(line);
  if (failures.length) {
    console.error(`\nSearch-listing guard: ${failures.length} problem(s)\n`);
    for (const f of failures) console.error(`FAIL  ${f}\n`);
  }
  if (unknowns.length) {
    console.error(`\nSearch-listing guard: ${unknowns.length} look(s) could not be completed\n`);
    for (const u of unknowns) console.error(`FAIL  ${u}\n`);
  }
  if (failures.length) process.exit(1);
  if (unknowns.length) process.exit(2);
  console.log(`\nSearch listing OK on ${sites.join(" and ")}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`FAIL  ${err.message}`);
    process.exit(2);
  });
}
