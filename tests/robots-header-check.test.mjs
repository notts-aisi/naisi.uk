/**
 * THE DAILY CHECK THAT PRODUCTION IS NOT TOLD "NOINDEX" AND STAGING IS (run via
 * `npm test`: offline, nothing here makes a request).
 *
 * `scripts/check-robots-header.mjs` asks the two live sites what they answer.
 * This file holds the part that can be held offline: the decision it makes on
 * what comes back (canned answers), that its registry says why for every site,
 * that its production address is the one `next.config.ts` treats as production,
 * and that the daily workflow runs it and reports it through the alert.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SITES, checkSites, judge, look } from "../scripts/check-robots-header.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => readFileSync(join(REPO_ROOT, file), "utf8");
const PRODUCTION = Object.keys(SITES).find((site) => SITES[site].expect === "indexable");
const STAGING = Object.keys(SITES).find((site) => SITES[site].expect === "noindex");

describe("what a look at each site is held to", () => {
  test("production passes with no header, and fails with any", () => {
    assert.equal(judge(PRODUCTION, { status: 200, header: null }).state, "pass");
    assert.equal(judge(PRODUCTION, { status: 200, header: "noindex" }).state, "fail");
    assert.equal(judge(PRODUCTION, { status: 200, header: "noindex, nofollow" }).state, "fail");
    // Any header at all is a finding, not only one that says noindex: the expectation is NO header.
    assert.equal(judge(PRODUCTION, { status: 200, header: "all" }).state, "fail");
    assert.equal(judge(PRODUCTION, { status: 200, header: "" }).state, "fail");
  });

  test("production that did not answer 200 is not a pass and not a finding: the look is incomplete", () => {
    for (const status of [301, 302, 307, 308, 404, 500, 503]) {
      assert.equal(judge(PRODUCTION, { status, header: null }).state, "unknown", String(status));
      assert.equal(judge(PRODUCTION, { status, header: "noindex" }).state, "unknown", String(status));
    }
  });

  test("staging passes only with noindex in the header", () => {
    assert.equal(judge(STAGING, { status: 200, header: "noindex" }).state, "pass");
    assert.equal(judge(STAGING, { status: 200, header: "NOINDEX" }).state, "pass");
    assert.equal(judge(STAGING, { status: 200, header: "noindex, nofollow" }).state, "pass");
    assert.equal(judge(STAGING, { status: 404, header: "noindex" }).state, "pass", "the header rides every response of the build");
    assert.equal(judge(STAGING, { status: 200, header: null }).state, "fail");
    assert.equal(judge(STAGING, { status: 200, header: "all" }).state, "fail");
    assert.equal(judge(STAGING, { status: 200, header: "nonoindex" }).state, "fail", "a word that contains noindex is not noindex");
    assert.equal(judge(STAGING, { status: 503, header: null }).state, "unknown", "a platform error before the app answers says nothing");
  });

  test("a missing status is never read as a pass", () => {
    for (const site of Object.keys(SITES)) {
      assert.equal(judge(site, { status: undefined, header: null }).state, "unknown");
      assert.equal(judge(site, {}).state, "unknown");
    }
  });

  test("a site that is not in the registry is refused", () => {
    assert.throws(() => judge("https://example.invalid/", { status: 200, header: null }), /not a site/);
  });
});

describe("a look goes through the network it is given, and only asks", () => {
  const fake = (answers) => async (url, init) => {
    const answer = answers[url];
    if (answer instanceof Error) throw answer;
    return { status: answer.status, headers: new Headers(answer.headers ?? {}), url, init };
  };

  test("the answer's status and header are read, with no redirect followed", async () => {
    let seen;
    const net = async (url, init) => {
      seen = { url, init };
      return { status: 200, headers: new Headers({ "x-robots-tag": "noindex" }) };
    };
    assert.deepEqual(await look(STAGING, net), { status: 200, header: "noindex" });
    assert.equal(seen.url, STAGING);
    assert.equal(seen.init.method, "GET");
    assert.equal(seen.init.redirect, "manual");
  });

  test("both sites right: no failure and no unknown", async () => {
    const { failures, unknowns, lines } = await checkSites(undefined, fake({ [PRODUCTION]: { status: 200 }, [STAGING]: { status: 200, headers: { "x-robots-tag": "noindex" } } }));
    assert.deepEqual([failures, unknowns], [[], []]);
    assert.equal(lines.length, 2);
  });

  test("production told noindex is a failure that says what to fix", async () => {
    const { failures } = await checkSites(undefined, fake({ [PRODUCTION]: { status: 200, headers: { "x-robots-tag": "noindex" } }, [STAGING]: { status: 200, headers: { "x-robots-tag": "noindex" } } }));
    assert.equal(failures.length, 1);
    assert.ok(failures[0].startsWith(PRODUCTION));
    assert.match(failures[0], /NEXT_PUBLIC_APP_URL/);
  });

  test("staging with no header is a failure", async () => {
    const { failures } = await checkSites(undefined, fake({ [PRODUCTION]: { status: 200 }, [STAGING]: { status: 200 } }));
    assert.equal(failures.length, 1);
    assert.ok(failures[0].startsWith(STAGING));
  });

  test("a network error is a look that could not be completed, not a pass", async () => {
    const { failures, unknowns } = await checkSites(undefined, fake({ [PRODUCTION]: new Error("connect refused"), [STAGING]: { status: 200, headers: { "x-robots-tag": "noindex" } } }));
    assert.deepEqual(failures, []);
    assert.equal(unknowns.length, 1);
    assert.match(unknowns[0], /connect refused/);
  });
});

describe("the registry and the places that depend on it", () => {
  test("every site carries a reason that says why, and an expectation the check understands", () => {
    for (const [site, entry] of Object.entries(SITES)) {
      assert.match(site, /^https:\/\/[a-z.]+\/$/, "a site is an https origin with its trailing slash");
      assert.ok(["indexable", "noindex"].includes(entry.expect), site);
      assert.ok(entry.reason.length >= 60, `${site}: the reason is a sentence about why`);
    }
    assert.ok(PRODUCTION && STAGING, "one site of each kind");
  });

  test("the production address here is the one the build treats as production", () => {
    const config = read("next.config.ts");
    const origin = /const INDEXED_ORIGIN = "([^"]+)";/.exec(config)?.[1];
    assert.ok(origin, "next.config.ts names no INDEXED_ORIGIN");
    assert.equal(PRODUCTION, `${origin}/`);
    assert.ok(config.includes('key: "X-Robots-Tag", value: "noindex"'), "the header this check looks for is not the one the build sends");
  });

  test("the daily workflow runs it, with no credential, and its result reaches the alert", () => {
    const workflow = read(".github/workflows/config-drift.yml");
    assert.match(workflow, /\n {6}- run: node scripts\/check-robots-header\.mjs\n/);
    assert.match(workflow, /\n {2}search-listing:\n/);
    assert.match(workflow, /needs: \[[^\]]*\bsearch-listing\b[^\]]*\]/, "the alert does not wait for it");
    assert.match(workflow, /ALERT_RESULT:[^\n]*needs\.search-listing\.result == 'success'/, "its result does not decide the alert");
    assert.match(workflow, /scripts\/check-robots-header\.mjs\n/, "a change to the check is not run on a pull request");
    assert.doesNotMatch(workflow, /id-token|google-github-actions\/auth|secrets\./);
  });

  test("it makes no request of its own when imported", () => {
    // The script's header says it needs no credential and its tests no network: importing it must do nothing.
    const source = read("scripts/check-robots-header.mjs");
    assert.doesNotMatch(source.replace(/^\s*\/\/.*$/gm, ""), /\bawait fetch\(/, "a bare fetch at import would reach out in a test");
  });
});
