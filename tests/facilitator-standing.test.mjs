/**
 * A FACILITATOR'S STANDING ON A COURSE RUN (run via `npm test`).
 *
 * `src/lib/courses/facilitating/standing.ts` is one record for "a facilitator
 * of this course", whatever the way in. Held here:
 *
 *  1. The id, construct-only, and the normaliser: every field read, a missing
 *     or wrong one read safely, and a document whose `kind`, `role`, `how`,
 *     run or person cannot be read is NOT a standing, so a damaged record
 *     grants nothing.
 *  2. Availability needed, worked out: no record; a main campus with no
 *     confirmation; a confirmation made before they were added; both after;
 *     an invitation's and an application's never need it.
 *  3. ONE WRITER: no file but `standingStore.ts` writes a document at the
 *     standing's id or with `kind: "standing"`, and the callers of
 *     `writeStandingIn` are a registry checked both ways, a reason each.
 *  4. EVERY ROUTE THAT NAMES A FACILITATOR ON A GROUP asks Availability
 *     needed for an intake's run: every caller of `writeFacilitatorChange`
 *     and every route whose body takes a facilitator to set is classified,
 *     both ways.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createLoader } from "./lib/tsLoader.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import ts from "typescript";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const rel = (file) => relative(ROOT, file).split(sep).join("/");

const { loadTs } = createLoader({ stubs: new Map([["server-only", "export {};"]]) });
const S = await loadTs("lib/courses/facilitating/standing.ts");
const A = await loadTs("lib/applications/availability/model.ts");

const ADDED = new Date("2027-01-26T10:00:00Z");
const stored = (over = {}) => ({
  kind: "standing",
  runId: "agi-spring-2027__run00001",
  termId: "spring-2027__t3rm0001",
  intakeId: "agi-strategy",
  uid: "ana",
  role: "facilitator",
  how: "by-hand",
  byUid: "tess",
  at: ADDED,
  availabilityAskedAt: null,
  availabilityAsks: 0,
  endedAt: null,
  endedByUid: "",
  ...over,
});

describe("1. the id and the normaliser", () => {
  test("the id is the run, the word and the person", () => {
    assert.equal(S.standingId("agi-spring-2027__run00001", "ana"), "agi-spring-2027__run00001__standing__ana");
  });

  test("every field is read", () => {
    const asked = new Date("2027-01-27T09:00:00Z");
    const ended = new Date("2027-02-01T09:00:00Z");
    assert.deepEqual(S.normaliseStanding(stored({ availabilityAskedAt: asked, availabilityAsks: 2, endedAt: ended, endedByUid: "zach", role: "co-facilitator", how: "application" })), {
      kind: "standing",
      runId: "agi-spring-2027__run00001",
      termId: "spring-2027__t3rm0001",
      intakeId: "agi-strategy",
      uid: "ana",
      role: "co-facilitator",
      how: "application",
      byUid: "tess",
      at: ADDED,
      availabilityAskedAt: asked,
      availabilityAsks: 2,
      endedAt: ended,
      endedByUid: "zach",
    });
  });

  test("a stored timestamp is read as its date", () => {
    const read = S.normaliseStanding(stored({ at: { toDate: () => ADDED } }));
    assert.equal(read.at.getTime(), ADDED.getTime());
  });

  test("a missing or wrong field reads as its empty value", () => {
    const read = S.normaliseStanding({ kind: "standing", runId: "r", uid: "u", role: "facilitator", how: "invitation", byUid: 4, at: "not a date", availabilityAsks: -3, endedAt: 7, endedByUid: null, termId: [] });
    assert.deepEqual(
      { ...read },
      { kind: "standing", runId: "r", termId: "", intakeId: "", uid: "u", role: "facilitator", how: "invitation", byUid: "", at: null, availabilityAskedAt: null, availabilityAsks: 0, endedAt: null, endedByUid: "" },
    );
    assert.equal(S.normaliseStanding(stored({ availabilityAsks: 1.5 })).availabilityAsks, 0);
  });

  test("an unknown role or how, another kind, or no run or person is NOT a standing", () => {
    for (const over of [
      { role: "co-facilitators" },
      { role: "lead" },
      { role: undefined },
      { how: "by hand" },
      { how: "ask" },
      { kind: "ask" },
      { kind: undefined },
      { runId: "" },
      { uid: 3 },
    ]) {
      assert.equal(S.normaliseStanding(stored(over)), null, JSON.stringify(over));
    }
    for (const raw of [null, undefined, "standing", [stored()], 4]) assert.equal(S.normaliseStanding(raw), null);
  });

  test("a record whose own fields name another run or person is none for this one", () => {
    assert.notEqual(S.standingFor(stored(), "agi-spring-2027__run00001", "ana"), null);
    assert.equal(S.standingFor(stored(), "agi-spring-2027__run00001", "ben"), null);
    assert.equal(S.standingFor(stored(), "another__run00002", "ana"), null);
  });

  test("a standing holds until it has ended", () => {
    assert.equal(S.standingHolds(S.normaliseStanding(stored())), true);
    assert.equal(S.standingHolds(S.normaliseStanding(stored({ endedAt: new Date() }))), false);
    assert.equal(S.standingHolds(null), false);
  });

  test("the two roles, by name", () => {
    assert.deepEqual([...S.STANDING_ROLES], ["facilitator", "co-facilitator"]);
    assert.equal(S.coFacilitatorRole, "co-facilitator");
    assert.deepEqual([...S.STANDING_HOWS], ["by-hand", "invitation", "application"]);
  });
});

/** A week with Tuesday evening free, its campuses said, confirmed at `confirmed` (or not). */
function week({ main = "jubilee", confirmed = null, lists = true } = {}) {
  let record = A.emptyRecord();
  const days = record.usualWeek.days.map((day, index) => (index === 1 ? "0".repeat(32) + "ffff" + "0".repeat(12) : day));
  const at = new Date("2027-01-20T10:00:00Z");
  record = A.withUsualWeek(record, days, at);
  if (main) record = { ...record, mainCampus: main };
  if (lists) record = { ...record, weekdayCampuses: [], weekendCampuses: [] };
  if (confirmed) record = A.withUsualRight(record, confirmed);
  return record;
}

describe("2. availability needed", () => {
  const byHand = S.normaliseStanding(stored());

  test("no record: needed", () => {
    assert.equal(S.availabilityNeeded(byHand, null), true);
    assert.equal(S.availabilityGivenAt(byHand, null), null);
  });

  test("a main campus with no confirmation: needed", () => {
    assert.equal(S.availabilityNeeded(byHand, week()), true);
  });

  test("a confirmation with no main campus: needed", () => {
    assert.equal(S.availabilityNeeded(byHand, week({ main: null, confirmed: new Date("2027-01-28T10:00:00Z") })), true);
  });

  test("a confirmation made before they were added never counts", () => {
    assert.equal(S.availabilityNeeded(byHand, week({ confirmed: new Date("2026-10-20T10:00:00Z") })), true);
  });

  test("both after they were added: given, and when", () => {
    const record = week({ confirmed: new Date("2027-01-28T10:00:00Z") });
    assert.equal(S.availabilityNeeded(byHand, record), false);
    assert.equal(S.availabilityGivenAt(byHand, record), "2027-01-28T10:00:00.000Z");
  });

  test("an invitation's and an application's never need it", () => {
    for (const how of ["invitation", "application"]) {
      const standing = S.normaliseStanding(stored({ how }));
      assert.equal(S.availabilityNeeded(standing, null), false, how);
      assert.equal(S.availabilityGivenAt(standing, null), null, how);
    }
  });

  test("a by-hand standing with no moment on it is needed whatever they hold: a damaged record gives nobody a group", () => {
    const damaged = S.normaliseStanding(stored({ at: "not a date" }));
    assert.equal(damaged.at, null);
    for (const confirmed of [new Date("2025-05-14T08:00:00Z"), new Date("2027-03-09T18:00:00Z")]) {
      const record = week({ confirmed });
      assert.equal(S.availabilityNeeded(damaged, record), true, confirmed.toISOString());
      assert.equal(S.availabilityGivenAt(damaged, record), null);
      assert.equal(S.confirmedForStanding(damaged, record), null);
    }
    assert.equal(S.availabilityNeeded(S.normaliseStanding(stored({ at: null })), null), true);
  });
});

describe("2b. which confirmation counts on their own page, by how they came", () => {
  const before = new Date("2026-11-03T15:00:00Z");
  const after = new Date("2027-02-02T09:00:00Z");

  test("by hand: only one made after they were added", () => {
    const byHand = S.normaliseStanding(stored());
    assert.equal(S.confirmedForStanding(byHand, week({ confirmed: before })), null);
    assert.equal(S.confirmedForStanding(byHand, week({ confirmed: after })), after.toISOString());
    assert.equal(S.confirmedForStanding(byHand, null), null);
  });

  test("an invitation or an application: one made before the standing began counts, as does one after", () => {
    for (const how of ["invitation", "application"]) {
      const standing = S.normaliseStanding(stored({ how }));
      assert.equal(S.confirmedForStanding(standing, week({ confirmed: before })), before.toISOString(), how);
      assert.equal(S.confirmedForStanding(standing, week({ confirmed: after })), after.toISOString(), how);
      assert.equal(S.confirmedForStanding(standing, week()), null, `${how}: nothing confirmed`);
      assert.equal(S.confirmedForStanding(standing, null), null, how);
    }
  });

  test("the free page asks the standing's rule, never the standing's moment alone", () => {
    const page = stripSource(readFileSync(join(SRC, "lib", "applications", "intakes", "apply", "freePage.ts"), "utf8"));
    assert.match(page, /confirmedForStanding\(standing, record\)/);
    assert.doesNotMatch(page, /standing\.at\b/);
  });
});

// ---------------------------------------------------------------------------
// 3. One writer
// ---------------------------------------------------------------------------

const STORE = "src/lib/courses/facilitating/standingStore.ts";

/**
 * Every file allowed to call `writeStandingIn`, with why. Checked both ways: a
 * caller not here fails, and an entry that no longer calls it fails.
 */
const WRITE_STANDING_CALLERS = {
  "src/lib/courses/facilitating/add.ts":
    "adding a facilitator by hand on an intake: an admin or the intake's lead, in the transaction that reads the term again and refuses somebody whose standing holds",
  "src/lib/courses/facilitating/invitationAnswer.ts":
    "the person's own yes to an invitation to facilitate (`how: \"invitation\"`, by whoever invited them): in the one transaction that records the answer, after their main campus and a week confirmed since the invitation, and only when no standing of theirs holds",
  "src/lib/courses/facilitating/coFacilitatorAnswer.ts":
    "the person's own yes to an offer to co-facilitate (`role: \"co-facilitator\"`, `how: \"application\"`, by whoever made the offer): in the one transaction that records the answer and any place it gives, and only when no standing of theirs holds",
  "src/lib/courses/facilitating/applicationDecide.ts":
    "deciding Facilitator on somebody's sent application to facilitate: an admin or the intake's lead, in the transaction that reads the term again, writes the decision once and refuses somebody whose standing holds",
};

const sourceOf = (file) => stripSource(readFileSync(file, "utf8"), { keepStrings: true });

describe("3. one writer of a standing", () => {
  test("no file but the store writes at the standing's id or with kind standing", () => {
    const offenders = [];
    for (const file of walkSource(SRC)) {
      const path = rel(file);
      if (path === STORE) continue;
      const code = sourceOf(file);
      const writes = /\.(?:set|update|create|delete)\s*\(/.test(code);
      if (!writes) continue;
      if (/\bstandingId\s*\(/.test(code) || /\bstandingRef\s*\(/.test(code)) {
        // Reading by id is allowed; a write through the id is not.
        if (/(?:standingRef\([^)]*\)|doc\(\s*standingId\([^)]*\)\s*\))\s*\.\s*(?:set|update|create|delete)\s*\(/.test(code)) offenders.push(`${path} (writes at the standing's id)`);
        if (/\b(?:tx|txn|transaction|batch)\.(?:set|update|create|delete)\s*\(\s*(?:standingRef|[\w.]*doc\(\s*standingId)/.test(code)) offenders.push(`${path} (writes at the standing's id in a transaction)`);
      }
      if (/kind:\s*["']standing["']/.test(code)) offenders.push(`${path} (data with kind "standing")`);
    }
    assert.deepEqual(offenders, [], "only standingStore.ts writes a standing");
  });

  test("the callers of writeStandingIn, both ways", () => {
    const found = [];
    for (const file of walkSource(SRC)) {
      const path = rel(file);
      if (path === STORE) continue;
      if (/\bwriteStandingIn\s*\(/.test(sourceOf(file))) found.push(path);
    }
    assert.deepEqual(found.sort(), Object.keys(WRITE_STANDING_CALLERS).sort(), "a caller of writeStandingIn is not in the registry, or an entry no longer calls it");
    for (const [file, why] of Object.entries(WRITE_STANDING_CALLERS)) assert.ok(why.length > 60, `${file}: a reason, not a placeholder`);
  });

  test("the store's own writes are the standing's, and the walk above can see a write", () => {
    const code = sourceOf(join(ROOT, STORE));
    assert.match(code, /tx\.create\(ref, data\)/);
    assert.match(code, /kind: STANDING_KIND/);
    // The walk's patterns, on synthetic snippets, so a pattern that stopped matching fails.
    assert.match('tx.set(standingRef(db, run, uid), {})', /\b(?:tx|txn|transaction|batch)\.(?:set|update|create|delete)\s*\(\s*(?:standingRef|[\w.]*doc\(\s*standingId)/);
    assert.match('await standingRef(db, r, u).update({})', /(?:standingRef\([^)]*\)|doc\(\s*standingId\([^)]*\)\s*\))\s*\.\s*(?:set|update|create|delete)\s*\(/);
    assert.match('const data = { kind: "standing" }', /kind:\s*["']standing["']/);
  });
});

// ---------------------------------------------------------------------------
// 4. Every route that names a facilitator on a group asks Availability needed
// ---------------------------------------------------------------------------

/**
 * Every file that names somebody among a group's facilitators: a caller of
 * `writeFacilitatorChange` (the one writer of a group's list), a route whose
 * body takes a facilitator to set (`parseStartGroup`), and the doors a start
 * goes through. `asks: true` must ask the question for an intake's run
 * (`firstNeedingAvailability`, or `allNeedingAvailability` for a whole list
 * at once); `asks: false` says why it need not. Checked both ways.
 */
const NAMES_A_FACILITATOR = {
  "src/app/api/courses/groups/[groupId]/facilitators/route.ts": {
    asks: true,
    why: "the group's facilitators route, by hand from the run editor and the Facilitators view's Change, and the door a start goes through: asked of the people a press adds, on a run an intake names",
  },
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/start/route.ts": {
    asks: true,
    why: "Start the group on an intake's placing board, whose body names its facilitator: asked before anything is made, and again by the facilitators route it goes through",
  },
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/suggest/route.ts": {
    asks: false,
    why: "Use these groups on an intake's placing board, through the start's doors: it names nobody, since every group placeSuggestedGroups starts is started with no facilitator (startGroup calls the facilitators door only for one named), and its places go through the allocate route, which writes no group's list",
  },
  "src/app/api/courses/groups/[groupId]/archive/route.ts": {
    asks: true,
    why: "restoring a group puts its archived list back: on a run an intake names, anybody on it whose availability is needed (added to the course by hand after the group was archived) is left off, asked before the transaction",
  },
  "src/lib/courses/facilitatorAsks/answer.ts": {
    asks: false,
    why: "an ask's yes puts the person asked on the group: an intake asks nobody (the Facilitators view of an intake lists nobody to ask), so this is a combined form's run alone",
  },
  "src/lib/courses/groupTimes/start.ts": {
    asks: false,
    why: "the start's own steps, which reach the facilitators route through its doors with the request's session, so that route asks; the placing board's route asks before it starts",
  },
  "src/lib/courses/groupTimes/startDoors.ts": {
    asks: false,
    why: "the doors a start goes through: it calls the facilitators route itself, which asks, and names nobody of its own",
  },
};

const NAMES = /\bwriteFacilitatorChange\s*\(|\bparseStartGroup\s*\(|\bstartDoorsFor\s*\(/;

describe("4. every route that names a facilitator on a group asks Availability needed", () => {
  test("every such file is classified, both ways, and those that ask call the question", () => {
    const found = [];
    for (const file of walkSource(SRC)) {
      const path = rel(file);
      if (path === "src/lib/courses/groupFacilitators.ts") continue;
      const code = sourceOf(file);
      if (!NAMES.test(code)) continue;
      found.push(path);
      const entry = NAMES_A_FACILITATOR[path];
      if (entry?.asks) assert.match(code, /\b(?:first|all)NeedingAvailability\s*\(/, `${path} names a facilitator and does not ask whether their availability is needed`);
    }
    assert.deepEqual(found.sort(), Object.keys(NAMES_A_FACILITATOR).sort(), "a file that names a facilitator is not classified, or an entry no longer names one");
    for (const [file, entry] of Object.entries(NAMES_A_FACILITATOR)) assert.ok(entry.why.length > 60, `${file}: a reason, not a placeholder`);
  });

  test("the question is asked only on a run an intake names, and before anything is written", () => {
    const route = sourceOf(join(SRC, "app", "api", "courses", "groups", "[groupId]", "facilitators", "route.ts"));
    const asked = route.indexOf("firstNeedingAvailability(");
    assert.ok(asked > route.indexOf("const intake = await intakeNamingRun(db, runId);"), "asked after the run is known to be an intake's");
    assert.ok(asked < route.indexOf("const appoint = "), "asked before the transaction that writes");
    assert.match(route, /if \(intake\) \{\s*const named = new Set\(asUidList\(group\.facilitatorUids\)\);/);
    const start = sourceOf(join(SRC, "app", "api", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "placing", "start", "route.ts"));
    assert.ok(start.indexOf("firstNeedingAvailability(") < start.indexOf("await startGroup("), "asked before the group is made");
    const archive = sourceOf(join(SRC, "app", "api", "courses", "groups", "[groupId]", "archive", "route.ts"));
    const restoreAsked = archive.indexOf("allNeedingAvailability(");
    assert.match(archive, /!archived && \(await intakeNamingRun\(db, first\.group\.runId\)\) !== null\s*\?\s*new Set\(await allNeedingAvailability\(/, "asked only at a restore, and only on a run an intake names");
    assert.ok(restoreAsked > 0 && restoreAsked < archive.indexOf("db.runTransaction("), "asked before the transaction that writes");
  });
});

// ---------------------------------------------------------------------------
// 4b. The backstop: every place a group's list could be written
// ---------------------------------------------------------------------------

/**
 * THE BACKSTOP, for a writer the three names above cannot see: a route that
 * writes a group's `facilitatorUids` itself, or builds the list from its own
 * body. Every object literal in `src` with a `facilitatorUids` key whose value
 * is not an empty list (a group made with nobody on it names nobody), every
 * assignment to a `facilitatorUids` property, and every
 * `update("facilitatorUids", …)`, read with the compiler's parser, is listed
 * here with what it is. `groupFacilitators.ts` is the one writer of a group's
 * list; every other entry is a read, an answer or a lookup. Checked both ways.
 */
const FACILITATOR_UIDS_BESIDE = {
  "src/lib/courses/groupFacilitators.ts": "THE ONE WRITER of a group's list (`writeFacilitatorChange`'s patch), whose callers are classified above",
  "src/lib/firestore/courseGroups.ts": "the group normaliser, reading the stored list",
  "src/app/api/courses/groups/[groupId]/facilitators/route.ts": "the facilitators route's answer: the list it has just saved through the one writer",
  "src/app/api/courses/groups/[groupId]/attendance/facilitators/route.ts": "the argument of a lookup of one facilitator's first name (`facilitatorsByFirstName`), not a group",
  "src/app/api/courses/groups/[groupId]/attendance/push/route.ts": "the group's list as read, into the facts a register's push is decided on",
  "src/app/api/courses/groups/[groupId]/attendance/route.ts": "the group's list as read, into what a register line is decided on",
  "src/app/api/courses/groups/[groupId]/attendance/line/route.ts": "the group's list as read, into what one register line's save is decided on: whether it takes the register in a facilitator's place, and who is running the session",
  "src/lib/courses/registerLine/view.ts": "the group's list as read, handed in by the register's route, into what a register line's view is decided on: who is running each session",
  "src/app/api/courses/runs/[runId]/allocation/route.ts": "the allocation board's answer: each group's list as read",
  "src/features/applications/circles/circlesModel.ts": "the circles view's own picture of each group's list as read, which works out the changes it sends to the facilitators route",
  "src/lib/applications/arrange/advise.ts": "the arranging advice's picture of a live group's list as read",
  "src/lib/applications/handover/timesLoad.ts": "the Times view's groups as read",
  "src/lib/applications/intakes/everybody/load.ts": "the Everybody view's groups as read, for who facilitates which",
  "src/lib/applications/intakes/placing/slotLoad.ts": "the placing board's groups as read, handed to its slot view",
  "src/lib/applications/intakes/whenFree/read.ts": "the groups as read, beside when people are free",
  "src/lib/applications/people/load.ts": "the People list's set of who facilitates on the run, as read",
  "src/lib/courses/cantMakeIt/seat.ts": "the group as read, handed to the tell that somebody can't make a session (`tellFacilitatorsMissedWeek`)",
  "src/lib/courses/facilitatorAsks/load.ts": "the Facilitators view's group as read",
  "src/lib/courses/groupWeekWork/load.ts": "the run's own list of facilitators (`runFacilitatorUids`), read into who a reminder is not sent to; not a group's",
  "src/lib/courses/joiningOnline/seat.ts": "the group as read, handed to the tell that somebody joins online",
  "src/lib/courses/weekReview/store.ts": "the groups as read, in a week's review",
  "src/lib/ratings/view.ts": "the group's list as read, for whose ratings are asked",
};

const unwrapNode = (node) => {
  let out = node;
  while (ts.isAsExpression(out) || ts.isParenthesizedExpression(out) || ts.isNonNullExpression(out) || (ts.isSatisfiesExpression && ts.isSatisfiesExpression(out))) out = out.expression;
  return out;
};

/** The lines of a file that could write a `facilitatorUids` list. */
function facilitatorUidsWritesIn(file, text = readFileSync(file, "utf8")) {
  if (!text.includes("facilitatorUids")) return [];
  const kind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : file.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.JS;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const lines = [];
  const at = (node) => sf.getLineAndCharacterOfPosition(node.getStart()).line + 1;
  const named = (name) => name && (ts.isIdentifier(name) || ts.isStringLiteral(name)) && name.text === "facilitatorUids";
  const visit = (node) => {
    if (ts.isObjectLiteralExpression(node)) {
      for (const p of node.properties) {
        if (ts.isShorthandPropertyAssignment(p) && p.name.text === "facilitatorUids") lines.push(at(p));
        else if (ts.isPropertyAssignment(p) && named(p.name)) {
          const value = unwrapNode(p.initializer);
          if (!(ts.isArrayLiteralExpression(value) && value.elements.length === 0)) lines.push(at(p));
        }
      }
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const left = unwrapNode(node.left);
      if ((ts.isPropertyAccessExpression(left) && left.name.text === "facilitatorUids") || (ts.isElementAccessExpression(left) && ts.isStringLiteral(left.argumentExpression) && left.argumentExpression.text === "facilitatorUids")) lines.push(at(node));
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === "update") {
      const first = node.arguments[0];
      if (first && ts.isStringLiteral(first) && first.text === "facilitatorUids") lines.push(at(node));
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return lines;
}

describe("4b. nothing but the one writer writes a group's list of facilitators", () => {
  test("every place a facilitatorUids list is built or assigned is listed with what it is, both ways", () => {
    const found = new Map();
    for (const file of walkSource(SRC)) {
      const lines = facilitatorUidsWritesIn(file);
      if (lines.length > 0) found.set(rel(file), lines);
    }
    assert.deepEqual(
      [...found].filter(([path]) => !(path in FACILITATOR_UIDS_BESIDE)).map(([path, lines]) => `${path}: line ${lines.join(", ")}`),
      [],
      "a new place that builds or assigns a facilitatorUids list: a group's list is written only through writeFacilitatorChange; anything else is listed with what it is",
    );
    assert.deepEqual(Object.keys(FACILITATOR_UIDS_BESIDE).filter((path) => !found.has(path)), [], "listed, and no longer there");
    for (const [path, why] of Object.entries(FACILITATOR_UIDS_BESIDE)) assert.ok(why.length > 30, `${path}: a reason, not a placeholder`);
  });

  test("the walk sees the forms a write takes, and lets a group made with nobody on it by", () => {
    const fixtures = [
      ["tx.update(groupRef, { facilitatorUids: next });", 1],
      ["await ref.set({ name, facilitatorUids }, { merge: true });", 1],
      ["await ref.update({ facilitatorUids: FieldValue.arrayUnion(uid) });", 1],
      ['await ref.update("facilitatorUids", next);', 1],
      ["const patch = {}; patch.facilitatorUids = next;", 1],
      ['const patch = {}; patch["facilitatorUids"] = next;', 1],
      ["tx.create(ref, { name, facilitatorUids: [] });", 0],
      ["const uids = group.facilitatorUids;", 0],
    ];
    for (const [source, expected] of fixtures) assert.equal(facilitatorUidsWritesIn("fixture.ts", source).length, expected, source);
  });
});
