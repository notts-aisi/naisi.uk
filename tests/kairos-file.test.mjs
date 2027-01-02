/**
 * THE KAIROS FILE WITH NAMES IS NOT MADE. The route that made it, the button
 * that asked for it and the code that built it came out; the Kairos page
 * stays as the way to each programme's report of totals.
 *
 *  - The address the button posted to answers as an address no route has:
 *    no route or page in the tree matches it. The same walk holds Profile's
 *    old address for the Kairos choice, `/api/account/kairos`, gone too.
 *  - The Kairos page, as an admin, before and after a programme's last
 *    session: each programme that names a run, with "See the report", and no
 *    button, no sentence about a file and no download line.
 *  - Its card on Reports says what the page holds now.
 *  - Nothing under `src` names the file's route, its button or its builder.
 *
 * The world is `tests/lib/ratingsWorld.mjs` (AGI Strategy once its run is
 * over). Run with `npm test`.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { AFTER, DURING, makeRatingsWorld, ratingsSeed } from "./lib/ratingsWorld.mjs";
import { walkSource } from "./lib/functionScan.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const APP = join(REPO_ROOT, "src", "app");

const w = await makeRatingsWorld("__kairosFile");
const page = (await w.loadTs(join("app", "(app)", "admin", "(admin-only)", "surveys", "kairos", "page.tsx"))).default;
const reportsPage = (await w.loadTs(join("app", "(app)", "admin", "(admin-only)", "reports", "page.tsx"))).default;
const { KAIROS_PAGE_WORDS, KAIROS_REPORT_WORDS } = await w.loadTs(join("lib", "kairos", "words.ts"));

/** The clock, set to `at` for one test: Date only. */
function clock(t, at = AFTER) {
  t.mock.timers.enable({ apis: ["Date"], now: at });
}

/** Every route and page file under src/app, as the address pattern Next serves it at. */
function addressPatterns(dir = APP) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...addressPatterns(full));
    else if (/^(route|page)\.tsx?$/.test(entry)) {
      const segments = relative(APP, dirname(full))
        .split(sep)
        .filter((segment) => segment !== "" && !/^\(.*\)$/.test(segment) && !segment.startsWith("@"));
      out.push({ file: relative(REPO_ROOT, full), segments });
    }
  }
  return out;
}

/** Whether a pattern's segments serve an address, by Next's own reading of `[x]`, `[...x]` and `[[...x]]`. */
function serves(segments, address) {
  const parts = address.split("/").filter(Boolean);
  for (let at = 0; at < segments.length; at += 1) {
    const segment = segments[at];
    if (/^\[\[?\.\.\./.test(segment)) return segment.startsWith("[[") ? parts.length >= at : parts.length > at;
    if (at >= parts.length) return false;
    if (!/^\[.*\]$/.test(segment) && segment !== parts[at]) return false;
  }
  return parts.length === segments.length;
}

describe("the named file's address is gone", () => {
  const patterns = addressPatterns();

  test("the reading of the tree finds the routes that are there", () => {
    assert.ok(patterns.length > 200, `read ${patterns.length} routes and pages`);
    assert.ok(patterns.some((p) => serves(p.segments, "/api/surveys/s1/export")), "the survey export's route is not read as serving its address");
    assert.ok(patterns.some((p) => serves(p.segments, "/admin/surveys/kairos")), "the Kairos page is not read as serving its address");
    assert.ok(patterns.some((p) => serves(p.segments, "/admin/surveys/kairos/r1/p1")), "the report page is not read as serving its address");
    assert.ok(patterns.some((p) => serves(p.segments, "/api/account/delete")), "the account's deletion route is not read as serving its address");
  });

  test("no route or page serves the file's address, so it answers as an address that is not there", () => {
    const serving = patterns.filter((p) => serves(p.segments, "/api/kairos/export")).map((p) => p.file);
    assert.deepEqual(serving, []);
    assert.equal(existsSync(join(APP, "api", "kairos")), false, "the file's route folder is back");
  });

  test("no route or page serves Profile's old address for the Kairos choice, so it answers as an address that is not there", () => {
    // A later route under src/app/api/account/, a `[x]` or a `[...x]` among
    // them, that would answer the old address fails this.
    const serving = patterns.filter((p) => serves(p.segments, "/api/account/kairos")).map((p) => p.file);
    assert.deepEqual(serving, []);
  });

  test("nothing under src names the file's route, its button, its builder or its layout", () => {
    const naming = [...walkSource(join(REPO_ROOT, "src"))]
      .filter((file) => /\/api\/kairos|KairosFileButton|buildKairosFile|kairosFileTable|kairosFilename|lib\/kairos\/file/.test(readFileSync(file, "utf8")))
      .map((file) => relative(REPO_ROOT, file));
    assert.deepEqual(naming, []);
    for (const gone of ["src/lib/kairos/file.ts", "src/lib/kairos/fileTable.ts", "src/features/kairos/KairosFileButton.tsx"]) {
      assert.equal(existsSync(join(REPO_ROOT, gone)), false, `${gone} is back`);
    }
  });
});

describe("the Kairos page is the way to each report, and nothing else", () => {
  for (const [when, at] of [
    ["after the programme's last session", AFTER],
    ["before it", DURING],
  ]) {
    test(`${when}: each programme with See the report, and no button or sentence about a file`, async (t) => {
      clock(t, at);
      w.reset(ratingsSeed());
      const drawn = await w.page(page, {}, "zach");
      assert.ok(drawn.text.includes(KAIROS_PAGE_WORDS.title));
      assert.ok(drawn.text.includes(KAIROS_PAGE_WORDS.lede));
      assert.ok(drawn.text.includes("AGI Strategy"));
      assert.ok(drawn.text.includes(KAIROS_REPORT_WORDS.see));
      assert.doesNotMatch(drawn.html, /<button/, "the Kairos page draws a button");
      assert.doesNotMatch(drawn.text, /Download|download|the file|Kairos file|said no|hasn’t said no|The file can be made/, "the Kairos page says something about a file");
    });
  }

  test("the page's line and its card on Reports say the same, and nothing about a file", async (t) => {
    clock(t);
    w.reset(ratingsSeed());
    assert.equal(KAIROS_PAGE_WORDS.lede, "What goes to Kairos, our funder, programme by programme: the report of totals.");
    const reports = await w.page(reportsPage, {}, "zach");
    assert.ok(reports.text.includes(`${KAIROS_PAGE_WORDS.title} ${KAIROS_PAGE_WORDS.lede}`), reports.text);
    assert.doesNotMatch(reports.text, /file with names/, "Reports still speaks of the file with names");
  });
});
