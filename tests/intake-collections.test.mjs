/**
 * A PER-COURSE TERM'S COLLECTIONS: NAMED ONCE, SHUT, AND THEIR IDS.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * A term whose courses each take their own applications keeps nine
 * collections (`src/lib/applications/intakes/collections.ts`, and the three
 * that hold what the committee thinks and does about applicants in
 * `staffCollections.ts`). This file holds three things about them:
 *
 *  1. THE NAMES ARE THE NINE, AND EACH IS SHUT. The two modules name exactly
 *     the collections the term is stored in, and `firestore.rules` holds a
 *     block for each one that says `allow read, write: if false` and nothing
 *     else. A name in a module with no block, or a block that lets anything
 *     through, fails here by name. (The emulator suite,
 *     `scripts/rules-tests/tests/intake-collections.test.mjs`, runs every verb
 *     as every kind of account against the same blocks.)
 *  2. NOBODY SPELLS A NAME BY HAND. Every string or template in `src` that
 *     holds one of the names, anywhere in it (a path, `intakeDecisions/${id}`,
 *     `"intakeReviews/" + id`), is in one of the two modules, so a later file
 *     reaches a collection only through the constant. (`availability` is a
 *     word the application form uses for a step, so for it the walk looks
 *     for the name handed to `collection(` or `collectionGroup(`, or a path
 *     that begins with it.)
 *  3. THE IDS. Each builder refuses a part that is not an id, and each id is
 *     read back apart only by a parser that checks every part, including the
 *     term's own double underscore.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { stripSource } from "./lib/stripSource.mjs";
import { createLoader } from "./lib/tsLoader.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");
const rel = (file) => relative(REPO_ROOT, file).split("\\").join("/");

const { loadTs } = createLoader({ stubs: new Map([["server-only", "export {};"]]) });
const names = await loadTs("lib/applications/intakes/collections.ts");
const staffNames = await loadTs("lib/applications/intakes/staffCollections.ts");

const NAMES_MODULE = "src/lib/applications/intakes/collections.ts";
const STAFF_NAMES_MODULE = "src/lib/applications/intakes/staffCollections.ts";

/** The nine, by the module that names each. */
const EXPECTED = {
  [NAMES_MODULE]: [
    "availability",
    "courseTestimonials",
    "intakeApplications",
    "intakeSettings",
    "savedAnswers",
    "termRankings",
  ],
  [STAFF_NAMES_MODULE]: ["intakeDecisions", "intakeReviews", "intakeStageEmails"],
};
const ALL = [...EXPECTED[NAMES_MODULE], ...EXPECTED[STAFF_NAMES_MODULE]].sort();

/** Every string constant a module exports whose name ends `_COLLECTION`. */
const collectionsOf = (module) =>
  Object.entries(module)
    .filter(([key, value]) => key.endsWith("_COLLECTION") && typeof value === "string")
    .map(([, value]) => value)
    .sort();

// ---------------------------------------------------------------------------
// 1. The nine, and each shut
// ---------------------------------------------------------------------------

describe("the names", () => {
  test("the two modules name the nine collections, each once, and the applicant-safe one none of the staff's", () => {
    assert.deepEqual(collectionsOf(names), EXPECTED[NAMES_MODULE]);
    assert.deepEqual(collectionsOf(staffNames), EXPECTED[STAFF_NAMES_MODULE]);
    assert.equal(new Set(ALL).size, 9);
    assert.match(readFileSync(join(REPO_ROOT, STAFF_NAMES_MODULE), "utf8"), /^import "server-only";/m);
  });

  /** The body of `match /<name>/{...} { ... }`, top level, or null. */
  function ruleBlock(rules, name) {
    const at = rules.search(new RegExp(`match /${name}/\\{[A-Za-z]+\\}\\s*\\{`));
    if (at === -1) return null;
    const open = rules.indexOf("{", rules.indexOf("}", at) + 1);
    let depth = 0;
    for (let i = open; i < rules.length; i += 1) {
      if (rules[i] === "{") depth += 1;
      else if (rules[i] === "}") {
        depth -= 1;
        if (depth === 0) return rules.slice(open + 1, i);
      }
    }
    return null;
  }

  test("firestore.rules shuts each one to every browser, and says nothing else about it", () => {
    const rules = readFileSync(join(REPO_ROOT, "firestore.rules"), "utf8")
      .split("\n")
      .map((line) => line.replace(/\/\/.*$/, ""))
      .join("\n");
    for (const name of ALL) {
      const body = ruleBlock(rules, name);
      assert.notEqual(body, null, `firestore.rules has no block for ${name}`);
      assert.equal(
        body.replace(/\s+/g, " ").trim(),
        "allow read, write: if false;",
        `the ${name} block must be \`allow read, write: if false;\` and nothing else: routes on the Admin SDK ` +
          "are its only readers and writers",
      );
      const matches = rules.match(new RegExp(`match /${name}/\\{`, "g")) ?? [];
      assert.equal(matches.length, 1, `${name} has one block, not ${matches.length}`);
    }
    assert.doesNotMatch(rules, /match \/\{[^}]*=\*\*\}/, "a wildcard above the blocks could open them");
  });

  test("the negative control: a block that lets a browser read is caught", () => {
    const opened = "match /savedAnswers/{uid} {\n  allow read: if isSignedIn();\n  allow write: if false;\n}";
    const body = ruleBlock(opened, "savedAnswers");
    assert.notEqual(body.replace(/\s+/g, " ").trim(), "allow read, write: if false;");
    assert.equal(ruleBlock("match /intakeDecisions/{id} { allow read, write: if false; }", "intakeReviews"), null);
  });
});

// ---------------------------------------------------------------------------
// 2. Nobody spells a name by hand
// ---------------------------------------------------------------------------

function sourceFiles(dir = SRC, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(path, found);
    else if (/\.tsx?$/.test(entry.name)) found.push(path);
  }
  return found;
}

/** The eight names nothing else in `src` is called, anywhere inside a string or a template. */
const DISTINCT = ALL.filter((name) => name !== "availability");
const DISTINCT_NAME = new RegExp(`(?:${DISTINCT.join("|")})`, "g");
/**
 * `availability` addressed as a collection: a string that IS the name handed
 * to `collection(` or `collectionGroup(`, or a path that begins with it. The
 * word alone, as the application form's step is called, is not an address.
 */
const AVAILABILITY_HANDED = /collection(?:Group)?\(\s*["'`]availability["'`]/g;
const AVAILABILITY_PATH = /^\/?availability\//;

/** How many times one source spells a name: inside any string or template, comments never. */
function spellingsIn(source) {
  const literals = [];
  const code = stripSource(source, { keepStrings: true, literals });
  let hits = (code.match(AVAILABILITY_HANDED) ?? []).length;
  for (const literal of literals) {
    // A template's `${...}` is code, not text: `${intakeSettingsId(a, b)}`
    // calls a builder and spells nothing.
    const body = literal.replace(/\$\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g, " ");
    hits += (body.match(DISTINCT_NAME) ?? []).length;
    if (AVAILABILITY_PATH.test(body)) hits += 1;
  }
  return hits;
}

/** Every file in `src` whose code spells a name, with how many times. */
function spellers() {
  const out = new Map();
  for (const file of sourceFiles()) {
    const hits = spellingsIn(readFileSync(file, "utf8"));
    if (hits > 0) out.set(rel(file), hits);
  }
  return out;
}

describe("nobody spells a name by hand", () => {
  test("every string that holds one of the names is in the module that declares it, once", () => {
    const found = Object.fromEntries([...spellers()].sort(([a], [b]) => a.localeCompare(b)));
    assert.deepEqual(
      found,
      { [NAMES_MODULE]: 5, [STAFF_NAMES_MODULE]: 3 },
      "a file spells one of a per-course term's collection names by hand, in a string, a path or a template. " +
        `Import the constant from ${NAMES_MODULE} (or, for the reviews, decisions and stage emails, ` +
        `${STAFF_NAMES_MODULE}) and build the id with the module's builders instead.`,
    );
    // The five above are the distinct names; `availability` is the sixth,
    // declared as a constant and handed to no `collection(` call by hand.
    assert.equal(names.AVAILABILITY_COLLECTION, "availability");
  });

  test("the walk reads every string and template as code, and comments as nothing", () => {
    const counted = [
      ['db.collection("termRankings").doc(id);', 1],
      ["db.doc(`intakeDecisions/${id}`);", 1],
      ['db.doc("intakeReviews/" + id);', 1],
      ["db.doc(`${base}/savedAnswers/${uid}`);", 1],
      ["const path = 'courseTestimonials/' + id;", 1],
      ["db.collection('availability');", 1],
      ['db.doc("availability/" + uid);', 1],
      ["db.doc(`availability/${uid}`);", 1],
      ['// the "intakeReviews" collection, in prose', 0],
      ["/* `savedAnswers/${uid}` */", 0],
      ['const step = "availability";', 0],
      ["const id = `${intakeSettingsId(term, intake)}__${uid}`;", 0],
      ['const label = "When they are free (availability)";', 0],
      ["const count = { intakeDecisions: 2 };", 0],
    ];
    for (const [code, hits] of counted) assert.equal(spellingsIn(code), hits, code);
  });
});

// ---------------------------------------------------------------------------
// 3. The ids
// ---------------------------------------------------------------------------

/** A term's id as the round writer mints one: a slug, a double underscore, eight characters. */
const TERM = "spring-2027__k3f9a2b1";
const INTAKE = "agi-strategy-fellowship-k2p9";
const UID = "Xy7Qm2LpR9sT4vW1nB8cD3eF6gH0";
const REVIEWER = "aB3dE5gH7jK9mN1pQ3sT5vX7zY9w";

describe("the ids", () => {
  test("each builder joins its parts, and the term's own double underscore survives the trip back", () => {
    const application = names.intakeApplicationId(TERM, INTAKE, UID);
    assert.equal(names.intakeSettingsId(TERM, INTAKE), `${TERM}__${INTAKE}`);
    assert.equal(application, `${TERM}__${INTAKE}__${UID}`);
    assert.equal(names.intakeReviewId(application, REVIEWER), `${application}__${REVIEWER}`);
    assert.equal(names.intakeDecisionId(application), application);
    assert.equal(names.savedAnswersId(UID), UID);
    assert.equal(names.availabilityId(UID), UID);
    assert.equal(names.termRankingId(TERM, UID), `${TERM}__${UID}`);

    assert.deepEqual(names.parseIntakeSettingsId(`${TERM}__${INTAKE}`), { termId: TERM, intakeId: INTAKE });
    assert.deepEqual(names.parseIntakeApplicationId(application), { termId: TERM, intakeId: INTAKE, uid: UID });
    assert.deepEqual(names.parseIntakeReviewId(`${application}__${REVIEWER}`), {
      termId: TERM,
      intakeId: INTAKE,
      uid: UID,
      applicationId: application,
      reviewerUid: REVIEWER,
    });
    assert.deepEqual(names.parseTermRankingId(`${TERM}__${UID}`), { termId: TERM, uid: UID });
  });

  test("a builder refuses a part that is not an id, by throwing: a route asks first", () => {
    const notParts = ["", "a.b", "a/b", "a b", "constructor", "toString", "__proto__", "x".repeat(81), "a__b", "_a", null, 7];
    for (const bad of notParts) {
      assert.throws(() => names.intakeApplicationId(TERM, INTAKE, bad), names.IntakeIdError, `uid ${String(bad)}`);
      assert.throws(() => names.intakeApplicationId(TERM, bad, UID), names.IntakeIdError, `intake ${String(bad)}`);
      assert.throws(() => names.intakeSettingsId(TERM, bad), names.IntakeIdError);
      assert.throws(() => names.savedAnswersId(bad), names.IntakeIdError);
      assert.throws(() => names.availabilityId(bad), names.IntakeIdError);
      assert.throws(() => names.termRankingId(TERM, bad), names.IntakeIdError);
      assert.throws(() => names.intakeReviewId(`${TERM}__${INTAKE}__${UID}`, bad), names.IntakeIdError);
    }
    // A term's id is an id, and may carry its own double underscore; anything else is refused.
    for (const bad of ["", "a.b", "a/b", "constructor", "x".repeat(81), null]) {
      assert.throws(() => names.intakeSettingsId(bad, INTAKE), names.IntakeIdError, `term ${String(bad)}`);
      assert.throws(() => names.termRankingId(bad, UID), names.IntakeIdError);
    }
    // A review and a decision are built from an application's id, which is held to the parser.
    assert.throws(() => names.intakeReviewId("not-an-application", REVIEWER), names.IntakeIdError);
    assert.throws(() => names.intakeDecisionId(TERM), names.IntakeIdError);
    assert.throws(() => names.intakeDecisionId(`${TERM}__${INTAKE}__${UID}/x`), names.IntakeIdError);
  });

  test("a parser reads a shape, not a collection: the caller parses the kind of id it read", () => {
    // A side document's id on a term whose own id carries a double
    // underscore has the shape of an application's id on a term whose id
    // does not. Each parser checks every part and that the parts build the
    // id again; which kind of id it is comes from the collection it was read
    // from, and the cascades never parse at all: they find documents by the
    // fields each carries.
    assert.deepEqual(names.parseIntakeApplicationId(`${TERM}__${INTAKE}`), {
      termId: "spring-2027",
      intakeId: "k3f9a2b1",
      uid: INTAKE,
    });
  });

  test("a parser answers null for anything it could not have built", () => {
    for (const bad of [
      undefined,
      null,
      42,
      "",
      "no-separator",
      "__leading",
      `${TERM}__`,
      `${TERM}__${INTAKE}__`,
      `${TERM}__${INTAKE}__${UID}/extra`,
      `${TERM}__${INTAKE}__${UID}__`,
      `${TERM}__${INTAKE}__constructor`,
      `${TERM}__${INTAKE}__a.b`,
      `${"x".repeat(81)}__${INTAKE}__${UID}`,
    ]) {
      assert.equal(names.parseIntakeApplicationId(bad), null, `application ${String(bad)}`);
    }
    assert.equal(names.parseIntakeSettingsId(`${TERM}__a.b`), null);
    assert.equal(names.parseIntakeSettingsId("__x"), null);
    assert.equal(names.parseIntakeReviewId(`${TERM}__${INTAKE}__${UID}`.replace(`__${UID}`, "")), null);
    assert.equal(names.parseIntakeReviewId(`${TERM}__${INTAKE}__${UID}__`), null);
    assert.equal(names.parseTermRankingId(`${TERM}__`), null);
    assert.equal(names.parseTermRankingId("onepart"), null);
  });

  test("every part after the term's is one way only: no double underscore, no leading underscore", () => {
    assert.equal(names.isIdPart(INTAKE), true);
    assert.equal(names.isIdPart(UID), true);
    assert.equal(names.isIdPart("ends_"), true);
    assert.equal(names.isIdPart("a__b"), false);
    assert.equal(names.isIdPart("_a"), false);
    // Two different sets of parts can never build the same id.
    const one = names.intakeApplicationId("t_", "i", "u");
    const two = names.intakeApplicationId("t", "i", "u");
    assert.notEqual(one, two);
    assert.deepEqual(names.parseIntakeApplicationId(one), { termId: "t_", intakeId: "i", uid: "u" });
    assert.deepEqual(names.parseIntakeApplicationId(two), { termId: "t", intakeId: "i", uid: "u" });
    assert.deepEqual(names.parseIntakeApplicationId(names.intakeApplicationId("t", "i_", "u")), {
      termId: "t",
      intakeId: "i_",
      uid: "u",
    });
  });

  test("a stored application is unsent only when it positively says so", () => {
    assert.equal(names.storedApplicationWasSent({ sentAt: null }), false);
    assert.equal(names.storedApplicationWasSent({ sentAt: null, stage: "started" }), false);
    assert.equal(names.storedApplicationWasSent({}), false);
    assert.equal(names.storedApplicationWasSent({ sentAt: new Date() }), true);
    assert.equal(names.storedApplicationWasSent({ sentAt: "yesterday" }), true);
    assert.equal(names.storedApplicationWasSent({ sentAt: null, stage: "sent" }), true);
    assert.equal(names.storedApplicationWasSent({ stage: "something-new" }), true);
  });
});
