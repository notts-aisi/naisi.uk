/**
 * CAMPUSES (run via `npm test`): a group's four, a person's main three, and
 * whether one matches the other.
 *
 * Held here:
 *
 *  - a group meets at Jubilee, University Park, Sutton Bonington or online, in
 *    that order wherever a control offers them; a person's main campus is one
 *    of the first three and never Online;
 *  - the match placing will show: a match, a mismatch, or nothing to say when
 *    either side is not set or the group meets online (never a mismatch);
 *  - the access rules hold a group's campus to exactly the code's list, so a
 *    group saved with a campus the code knows is never refused in a browser;
 *  - no file but the campus module spells a campus's stored value, so the
 *    list has one home.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { createLoader } from "./lib/tsLoader.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const loader = createLoader({ stubs: new Map() });
const campus = await loader.loadTs("lib/courses/campus.ts");
const words = await loader.loadTs("lib/courses/campusWords.ts");

describe("the campuses", () => {
  test("a group's four, in the order a control offers them, each with its name", () => {
    assert.deepEqual([...campus.GROUP_CAMPUSES], ["jubilee", "university-park", "sutton-bonington", "online"]);
    assert.deepEqual(
      campus.GROUP_CAMPUSES.map((each) => words.CAMPUS_LABEL[each]),
      ["Jubilee", "University Park", "Sutton Bonington", "Online"],
    );
    assert.equal(campus.campusOf("sutton-bonington"), "sutton-bonington");
    assert.equal(campus.campusLabel("sutton-bonington"), "Sutton Bonington");
    assert.equal(words.campusWhereWords("sutton-bonington"), "on Sutton Bonington campus");
  });

  test("a person's main three: the group's less Online, in the same order, and nothing else reads as one", () => {
    assert.deepEqual([...campus.MAIN_CAMPUSES], ["jubilee", "university-park", "sutton-bonington"]);
    assert.deepEqual([...campus.MAIN_CAMPUSES], campus.GROUP_CAMPUSES.filter((each) => each !== "online"));
    for (const each of campus.MAIN_CAMPUSES) assert.equal(campus.mainCampusOf(each), each);
    for (const value of ["online", "Online", "Jubilee", "Sutton Bonington", "", null, undefined, 3, {}, ["jubilee"]]) {
      assert.equal(campus.mainCampusOf(value), null, String(value));
      assert.equal(campus.isMainCampus(value), false, String(value));
    }
  });
});

describe("does a person's main campus match a group's", () => {
  test("the same campus matches; another campus does not", () => {
    for (const main of campus.MAIN_CAMPUSES) {
      for (const group of campus.MAIN_CAMPUSES) {
        assert.equal(campus.mainCampusMatch(main, group), main === group ? "matches" : "does-not-match", `${main} and ${group}`);
      }
    }
  });

  test("an online group is never a mismatch, whatever the person's campus", () => {
    for (const main of [...campus.MAIN_CAMPUSES, null]) {
      assert.equal(campus.mainCampusMatch(main, "online"), "nothing-to-say", String(main));
    }
  });

  test("nothing to say while the person has not said, or the group has no campus yet", () => {
    for (const main of campus.MAIN_CAMPUSES) assert.equal(campus.mainCampusMatch(main, null), "nothing-to-say");
    for (const group of campus.GROUP_CAMPUSES) assert.equal(campus.mainCampusMatch(null, group), "nothing-to-say");
    assert.equal(campus.mainCampusMatch(null, null), "nothing-to-say");
    assert.equal(campus.mainCampusMatch(undefined, undefined), "nothing-to-say");
  });

  test("a value that is not a campus says nothing, never a mismatch", () => {
    for (const garbled of ["Jubilee", "online", "", 3, {}]) {
      assert.equal(campus.mainCampusMatch(garbled, "jubilee"), "nothing-to-say", `person ${String(garbled)}`);
      assert.equal(campus.mainCampusMatch("jubilee", garbled === "online" ? "Online" : garbled), "nothing-to-say", `group ${String(garbled)}`);
    }
  });
});

describe("one list, in the code and in the rules", () => {
  test("the rules hold a group's campus to exactly the code's four, or none", () => {
    const rules = readFileSync(join(ROOT, "firestore.rules"), "utf8");
    const found = [...rules.matchAll(/request\.resource\.data\.get\('campus', null\) in \[([^\]]*)\]/g)];
    assert.equal(found.length, 1, "one place in the rules names the campuses");
    const listed = found[0][1].split(",").map((each) => each.trim()).map((each) => (each === "null" ? null : each.replace(/^'|'$/g, "")));
    assert.deepEqual(new Set(listed), new Set([null, ...campus.GROUP_CAMPUSES]));
    assert.equal(listed.length, campus.GROUP_CAMPUSES.length + 1, "no value twice");
  });

  test("no file in src but the campus module spells a campus's stored value", () => {
    const values = campus.GROUP_CAMPUSES.filter((each) => each !== "online");
    const pattern = values.map((each) => `["'\`]${each}["'\`]`).join("|");
    const hits = execFileSync("git", ["grep", "-l", "-E", pattern, "--", "src"], { cwd: ROOT, encoding: "utf8" })
      .split("\n")
      .filter(Boolean)
      .sort();
    assert.deepEqual(hits, ["src/lib/courses/campus.ts", "src/lib/courses/campusWords.ts"]);
  });
});
