/**
 * ONLY PRODUCTION MAY BE LISTED BY A SEARCH ENGINE (run via `npm test`).
 *
 * The staging backend is a working copy of the site with test courses and real
 * accounts on it. `next.config.ts` therefore sends `X-Robots-Tag: noindex` on
 * every response of every build whose own address is not production's, and
 * leaves the header out for production alone.
 *
 * Three things have to stay true together, and each lives in a different file:
 *
 *  1. the rule is in the block every route carries (`source: "/:path*"`), so a
 *     page, an API answer and a static file all say it;
 *  2. the address the rule treats as production is the address apphosting.yaml
 *     gives the production build, or production would stop being listed (or
 *     staging would start);
 *  3. robots.txt does not forbid crawling: a crawler that may not fetch a page
 *     never reads its noindex, and an address it was only forbidden to fetch
 *     can still be listed from a link elsewhere.
 *
 * The header on the wire is asserted on a real build by
 * scripts/e2e/tests/security-headers.test.mjs.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");

const config = read("next.config.ts");
const indexedOrigin = /const INDEXED_ORIGIN = "([^"]+)";/.exec(config)?.[1] ?? null;

test("the rule sits in the headers every route carries", () => {
  const everyRoute = /source: "\/:path\*",\s*headers: \[([\s\S]*?)\n        \],\n      \},/.exec(config);
  assert.ok(everyRoute, "next.config.ts no longer has a headers block for every route");
  assert.match(
    everyRoute[1],
    /\.\.\.\(mayBeIndexed\(\) \? \[\] : \[\{ key: "X-Robots-Tag", value: "noindex" \}\]\)/,
    "the every-route block must send X-Robots-Tag: noindex unless the build may be indexed",
  );
});

test("a build may be indexed only when its own address is exactly production's", () => {
  assert.ok(indexedOrigin, "next.config.ts must name the one indexed address as INDEXED_ORIGIN");
  const body = /function mayBeIndexed\(\): boolean \{([\s\S]*?)\n\}/.exec(config)?.[1] ?? "";
  assert.match(body, /process\.env\.NEXT_PUBLIC_APP_URL/, "the rule must read the build's own address");
  assert.match(body, /=== INDEXED_ORIGIN/, "the rule must be an exact match, never a prefix or a contains");
  // The same comparison, run on the addresses that matter.
  const mayBeIndexed = (value) => (value ?? "").trim().replace(/\/+$/, "") === indexedOrigin;
  assert.equal(mayBeIndexed("https://naisi.uk"), true);
  assert.equal(mayBeIndexed("https://naisi.uk/"), true);
  for (const other of ["https://dev.naisi.uk", "http://naisi.uk", "https://naisi.uk.example.org", "http://127.0.0.1:3000", "", undefined]) {
    assert.equal(mayBeIndexed(other), false, `${String(other)} must not be indexed`);
  }
});

test("production's build is given exactly that address", () => {
  const yaml = read("apphosting.yaml");
  const entry = /- variable: NEXT_PUBLIC_APP_URL\s*\n\s*value: (\S+)\s*\n\s*availability: \[([^\]]*)\]/.exec(yaml);
  assert.ok(entry, "apphosting.yaml must give NEXT_PUBLIC_APP_URL as a typed value");
  assert.equal(entry[1], indexedOrigin, "production's address in apphosting.yaml and the indexed address in next.config.ts differ");
  assert.match(entry[2], /BUILD/, "the address must be there at build time: next.config.ts reads it then");
});

test("robots.txt lets ordinary crawlers fetch the site, so they can read the header", () => {
  const robots = read("src/app/robots.ts");
  // The rule for every crawler. (The list of AI-training crawlers below it is
  // refused the whole site on purpose; that is a different promise.)
  const forAll = /\{\s*userAgent: "\*",([^}]*)\}/.exec(robots)?.[1] ?? null;
  assert.ok(forAll, 'src/app/robots.ts has no rule for userAgent "*"');
  assert.match(forAll, /allow: "\/"/, 'the rule for every crawler must allow "/"');
  const disallowed = /disallow: \[([^\]]*)\]/.exec(forAll)?.[1] ?? /disallow: ("[^"]*")/.exec(forAll)?.[1] ?? "";
  const paths = [...disallowed.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  assert.ok(!paths.includes("/"), 'a rule that disallows "/" would hide the noindex header from the crawlers it is for');
});
