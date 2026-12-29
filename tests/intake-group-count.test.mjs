/**
 * A GROUP'S COUNT IS ITS PARTICIPANTS (run via `npm test`).
 *
 * On a run an intake names, the number set against a group's size is the
 * people who hold a place in it, each once (`groupCountOf`, beside
 * `groupSizeOf` in `src/lib/applications/intakes/placing/size.ts`). A
 * facilitator who holds a place in the group counts once; one who holds no
 * place in it is drawn in the group's card and not counted; one who holds a
 * place in another group counts there. Held here:
 *
 * 1. THE ONE FUNCTION: places by uid each once, or the run's stored count of
 *    them; never a facilitator.
 * 2. THE PLACING BOARD, AS THE ADMIN OR THE LEAD WHO PLACES READS IT: a group
 *    for 3 with a facilitator holding no place and two people reads 2 of 3,
 *    one place left, not over, asks nothing; a third reads 3 of 3; a fourth
 *    is asked the size warning and reads over. A co-facilitator who holds a
 *    place counts once and is drawn once; a facilitator of this group with a
 *    place in another counts there; two facilitators with no place; a group
 *    with nobody; a group with no facilitator. The drawing is as it was:
 *    facilitators first, then the people placed, each once, by name.
 * 3. THE GUARD: walks `src` for a group's count worked out beside its size
 *    another way (a sum that adds a group's facilitators, a column's list of
 *    names set against a size, a second counting function) and for every
 *    reader of the intake's size that does not ask the one count; every
 *    allowed entry has its reason and is held to still being true, and what
 *    the walk cannot resolve fails it.
 * 4. A COMBINED FORM'S RUN, AS BEFORE: its own board (the rings), its own
 *    size (Arrange's) and its own list (People in groups) ask nothing of the
 *    intake's count, and the rings still say what they said.
 *
 * The routes and pages that read the count (the move, a member's request,
 * the appointment, All groups, the run editor's group card, a one-week swap
 * and a seat taken by oneself) are held at the edge in
 * `tests/intake-group-size-paths.test.mjs`, and the board's Week view in
 * `tests/intake-start-group.test.mjs`.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { resolveImport, walkSource } from "./lib/functionScan.mjs";
import { createLoader } from "./lib/tsLoader.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const { loadTs } = createLoader({ stubs: [["server-only", "export {};"]] });
const sizeLib = await loadTs(join(SRC, "lib", "applications", "intakes", "placing", "size.ts"));
const model = await loadTs(join(SRC, "lib", "applications", "intakes", "placing", "model.ts"));
const words = await loadTs(join(SRC, "lib", "applications", "intakes", "placing", "words.ts"));
const { DEFAULT_AVAILABILITY_GRID } = await loadTs(join(SRC, "lib", "admissions", "availability.ts"));
const rings = await loadTs(join(SRC, "features", "applications", "groups", "ringsModel.ts"));
const { WARN } = await loadTs(join(SRC, "features", "applications", "circles", "circlesWords.ts"));

// ---------------------------------------------------------------------------
// 1. The one function
// ---------------------------------------------------------------------------

describe("1. the one count: the people who hold a place in the group, each once", () => {
  test("by uid each once, or the run's stored count of them; nothing else is handed in", () => {
    assert.equal(sizeLib.groupCountOf({ holders: ["eli", "fay"] }), 2);
    assert.equal(sizeLib.groupCountOf({ holders: ["eli", "fay", "eli"] }), 2, "each once");
    assert.equal(sizeLib.groupCountOf({ holders: [] }), 0);
    assert.equal(sizeLib.groupCountOf({ holders: new Set(["eli"]) }), 1);
    assert.equal(sizeLib.groupCountOf({ memberCount: 3 }), 3);
    for (const stored of [0, -1, 1.5, Number.NaN]) assert.equal(sizeLib.groupCountOf({ memberCount: stored }), 0, String(stored));
    assert.equal(sizeLib.groupCountOf.length, 1, "one argument: the places held, never the group's facilitators");
  });
});

// ---------------------------------------------------------------------------
// 2. The placing board
// ---------------------------------------------------------------------------

const NAME = {
  ada: "Ada Finch",
  ben: "Ben Holt",
  cai: "Cai Moss",
  dee: "Dee Park",
  eli: "Eli Shaw",
  fay: "Fay Wren",
  gwen: "Gwen Tarr",
  ivo: "Ivo Lund",
};
const FREE = { kind: "given", covers: () => true };
const NO_CAMPUS = { mainCampus: null, weekdayCampuses: null, weekendCampuses: null };
const SESSION = { weekday: 2, startTimeLocal: "10:00", durationMinutes: 120 };
const OTHER_SESSION = { weekday: 4, startTimeLocal: "14:00", durationMinutes: 120 };
const group = (id, facilitatorUids, capacity = 3, session = SESSION) => ({ id, name: `Group ${id}`, session, campus: null, facilitatorUids, room: "Room 1", capacity });
const person = (uid, groupId = null) => ({
  uid,
  name: NAME[uid],
  status: groupId ? "placed" : "coming",
  group: groupId ? { id: groupId, name: `Group ${groupId}`, told: false } : null,
  week: FREE,
  campuses: NO_CAMPUS,
  confirmedAt: null,
});
const facilitator = (uid, groupIds) => ({ uid, name: NAME[uid], groupIds, week: FREE, campuses: NO_CAMPUS });
/** The board as the admin or the course's lead who places is handed it. */
const boardOf = ({ groups, people = [], facilitators = [] }) =>
  model.placingBoardOf({
    roundId: "spring-term",
    programmeId: "agi-intake",
    runId: "agi-run",
    choice: "all",
    kind: "fellowship",
    grid: DEFAULT_AVAILABILITY_GRID,
    peoplePerGroup: null,
    groups,
    people,
    facilitators,
    offered: [],
    heldBack: new Set(),
    otherPlaces: new Map(),
    askElsewhereTested: false,
  });
const column = (view, id) => {
  const each = view.groups[id];
  return { count: each.count, size: each.size, countLine: each.countLine, left: each.left, over: each.over };
};
const drawn = (view, id) => view.groups[id].members.map((member) => [member.uid, member.facilitator, member.movable]);
const sizeAsked = (view, uid, id) => model.warningsOfPlacing(view, uid, id).filter((warning) => warning.kind === "size").map((warning) => warning.words.lead);
const overPills = (view) => view.foot.pills.filter((pill) => /is over/.test(pill.text)).map((pill) => pill.text);

describe("2. the placing board counts the people who hold a place, and draws everybody as before", () => {
  test("a group for 3 with a facilitator holding no place and two people: 2 of 3, one place left, nothing asked; a third makes 3 of 3; a fourth is asked and goes over", () => {
    const groups = [group("A", ["dee"])];
    const facilitators = [facilitator("dee", ["A"])];
    const two = boardOf({ groups, facilitators, people: [person("eli", "A"), person("fay", "A"), person("ada"), person("ben")] });
    assert.deepEqual(column(two, "A"), { count: 2, size: 3, countLine: "2 of 3", left: "1 place left", over: false });
    assert.deepEqual(drawn(two, "A"), [["dee", true, false], ["eli", false, true], ["fay", false, true]], "Dee is drawn first, and not counted");
    assert.deepEqual(sizeAsked(two, "ada", "A"), [], "a third place asks nothing");
    assert.deepEqual(overPills(two), []);

    const three = boardOf({ groups, facilitators, people: [person("eli", "A"), person("fay", "A"), person("ada", "A"), person("ben")] });
    assert.deepEqual(column(three, "A"), { count: 3, size: 3, countLine: "3 of 3", left: "0 places left", over: false });
    assert.deepEqual(sizeAsked(three, "ben", "A"), ["Group A already has 3, the group size for this course."], "a fourth is asked, as the board asks at a group's size");
    assert.equal(words.barSentence(three.groups.A.sizeBar), "Group A already has 3, the group size for this course. Nobody is emailed.");

    const four = boardOf({ groups, facilitators, people: [person("eli", "A"), person("fay", "A"), person("ada", "A"), person("ben", "A")] });
    assert.deepEqual(column(four, "A"), { count: 4, size: 3, countLine: "4 of 3", left: "1 over", over: true });
    assert.deepEqual(overPills(four), ["Group A is over 3"]);
    assert.equal(four.groups.A.sizeBar.lead, "Group A already has 4, over its size of 3.");
  });

  test("a co-facilitator who holds a place in the group counts once and is drawn once, as a facilitator", () => {
    const view = boardOf({
      groups: [group("A", ["dee", "eli"])],
      facilitators: [facilitator("dee", ["A"]), facilitator("eli", ["A"])],
      people: [person("eli", "A"), person("fay", "A")],
    });
    assert.deepEqual(column(view, "A"), { count: 2, size: 3, countLine: "2 of 3", left: "1 place left", over: false }, "Eli and Fay; Dee holds no place");
    assert.deepEqual(drawn(view, "A"), [["dee", true, false], ["eli", true, false], ["fay", false, true]], "Eli once, among the facilitators");
  });

  test("a facilitator of this group who holds a place in another counts there, not here", () => {
    const view = boardOf({
      groups: [group("A", ["eli"]), group("B", [], 3, OTHER_SESSION)],
      facilitators: [facilitator("eli", ["A"])],
      people: [person("eli", "B"), person("fay", "A"), person("gwen", "B")],
    });
    assert.deepEqual(column(view, "A"), { count: 1, size: 3, countLine: "1 of 3", left: "2 places left", over: false }, "Fay alone");
    assert.deepEqual(column(view, "B"), { count: 2, size: 3, countLine: "2 of 3", left: "1 place left", over: false }, "Eli and Gwen");
    assert.deepEqual(drawn(view, "A"), [["eli", true, false], ["fay", false, true]], "Eli drawn in Group A's card as its facilitator");
    assert.deepEqual(drawn(view, "B"), [["eli", false, true], ["gwen", false, true]], "and in Group B's as one of its people, movable");
    assert.deepEqual(sizeAsked(view, "eli", "A"), [], "moving Eli's place into Group A would make 2 of 3: nothing asked");
  });

  test("two facilitators with no place; a group with nobody; a group with no facilitator", () => {
    const view = boardOf({
      groups: [group("A", ["dee", "ivo"], 2), group("B", ["cai"], 2, OTHER_SESSION), group("C", [], 2, { weekday: 5, startTimeLocal: "12:00", durationMinutes: 120 })],
      facilitators: [facilitator("dee", ["A"]), facilitator("ivo", ["A"]), facilitator("cai", ["B"])],
      people: [person("eli", "A"), person("fay", "A"), person("gwen", "C")],
    });
    assert.deepEqual(column(view, "A"), { count: 2, size: 2, countLine: "2 of 2", left: "0 places left", over: false }, "two facilitators with no place, two people");
    assert.deepEqual(drawn(view, "A"), [["dee", true, false], ["ivo", true, false], ["eli", false, true], ["fay", false, true]]);
    assert.deepEqual(column(view, "B"), { count: 0, size: 2, countLine: "0 of 2", left: "2 places left", over: false }, "nobody holds a place: Cai is drawn, not counted");
    assert.deepEqual(view.groups.B.note, { heading: null, lines: ["Nobody is in it yet."] });
    assert.ok(view.foot.pills.some((pill) => pill.text === "Group B is empty"));
    assert.deepEqual(column(view, "C"), { count: 1, size: 2, countLine: "1 of 2", left: "1 place left", over: false });
    assert.equal(view.groups.C.note.heading, "No facilitator yet");
    assert.deepEqual(sizeAsked(view, "eli", "B"), [], "Group B has room by its people");
  });

  test("the drawing is as it was: facilitators first by name, then the people placed by name, each once", () => {
    const view = boardOf({
      groups: [group("A", ["ivo", "dee", "fay"], 6)],
      facilitators: [facilitator("ivo", ["A"]), facilitator("dee", ["A"]), facilitator("fay", ["A"])],
      people: [person("gwen", "A"), person("fay", "A"), person("ben", "A")],
    });
    assert.deepEqual(view.groups.A.members.map((member) => member.name), ["Dee Park", "Fay Wren", "Ivo Lund", "Ben Holt", "Gwen Tarr"]);
    assert.equal(view.groups.A.count, 3, "Fay, Ben and Gwen hold places");
  });
});

// ---------------------------------------------------------------------------
// 3. The guard
// ---------------------------------------------------------------------------

const SIZE_FILE = join(SRC, "lib", "applications", "intakes", "placing", "size.ts");
const rel = (file) => relative(ROOT, file).split(sep).join("/");

/**
 * EVERY FILE THAT ASKS THE ONE COUNT, with what it sets the count against.
 * Held both ways: a file that calls `groupCountOf` and is not here fails, and
 * so does a file here that no longer calls it.
 */
const READERS = {
  "src/lib/applications/intakes/placing/size.ts": "defines it, beside the size it is set against",
  "src/lib/applications/intakes/placing/model.ts":
    "the placing board: each column's count line, places left, over, its size bar and the foot's over pill, from the people placed in it; " +
    "the move's warning, the request's page and the appointment read the board's column, never a count of their own",
  "src/lib/courses/moveRequest/facts.ts": "a member's request to change group: Full and the places left, from the group's stored count of its places, against the intake's size",
  "src/lib/courses/allGroups/load.ts": "All groups: \"N of M\" and Full, from the places held in each group",
  "src/features/courses/GroupEditor.tsx": "the run editor's group card: \"N/M placed\", from the group's stored count of its places",
  "src/lib/courses/placesAndName/set.ts": "the places route: a group's places never below the people who hold a place in it",
  "src/lib/courses/groupPage/load.ts": "the group page's Places: the floor its number cannot go below, as the places route counts it",
};

/**
 * FILES THAT CALL THE INTAKE'S `groupSizeOf` AND SET NO COUNT AGAINST IT.
 * Empty: every reader of the size asks the count too. Held both ways.
 */
const SIZE_ALONE = {};

/**
 * A `groupSizeOf` OF A FILE'S OWN, which is not the intake's. Held both ways:
 * the file must still declare it and must not take the intake's.
 */
const OWN_SIZE = {
  "src/lib/applications/arrange/load.ts":
    "Arrange's own size for a combined form's programme (\"Up to 8\" on its card, or the places its run's groups share): a run no intake names keeps its own",
};

/**
 * A COLUMN'S LIST OF NAMES SET AGAINST A SIZE, allowed with its reason. Each
 * entry is the number of places in the file the walk finds, so a new one in
 * the same file fails too.
 */
const COLUMN_LISTS = {
  "src/features/applications/groups/ringsModel.ts": {
    hits: 2,
    why: "the rings of a combined form's People in groups, whose members are the people sitting in the group (a facilitator outside it is drawn apart): that board keeps its own count and its own warning",
  },
};

/** A SUM THAT ADDS A GROUP'S FACILITATORS TO A COUNT, allowed with its reason. Empty. */
const FACILITATOR_SUMS = {};

/** A SECOND FUNCTION THAT COUNTS A GROUP, allowed with its reason. Empty: `groupCountOf` is the one. */
const SECOND_COUNTERS = {};

/** The names a second function counting one group would go by: "…GroupCount", "…ColumnCountOf", "countInGroup", "countGroupPeople" and the like. */
const COUNTER_NAME = /(?:group|column)count(?:of|for)?$|^count(?:of|in)?(?:group|column)(?:people|members|places)?$/i;
/** What a column's list of names would be set against. */
const SIZE_NAME = /size|capacity|places/i;
/** The words that carry a group's count against its size. */
const COUNT_WORDS = /^(?:countOfWords|placesLeftWords|sizeBar|overPill|WARN\.over|groupFullError)$/;

/** One file read as syntax: what it takes from size.ts, what it calls, and each pattern the guard looks for. */
function readSource(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out = {
    fromSize: new Set(),
    unresolved: [],
    calls: new Map(),
    declares: new Set(),
    columnLists: [],
    facilitatorSums: [],
    counters: [],
  };
  const line = (node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const isSize = (specifier) => resolveImport(file, specifier, SRC) === SIZE_FILE;
  const visit = (node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && isSize(node.moduleSpecifier.text)) {
      const clause = node.importClause;
      if (clause?.name) out.unresolved.push(`line ${line(node)}: a default import of size.ts`);
      const bindings = clause?.namedBindings;
      if (bindings && ts.isNamespaceImport(bindings)) out.unresolved.push(`line ${line(node)}: size.ts imported as a namespace`);
      if (bindings && ts.isNamedImports(bindings)) {
        for (const element of bindings.elements) {
          const taken = (element.propertyName ?? element.name).text;
          if (element.propertyName && element.propertyName.text !== element.name.text) out.unresolved.push(`line ${line(node)}: ${taken} imported under another name`);
          out.fromSize.add(taken);
        }
      }
    }
    if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) && isSize(node.moduleSpecifier.text)) {
      out.unresolved.push(`line ${line(node)}: size.ts exported again from here`);
    }
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const isDynamic = callee.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(callee) && callee.text === "require");
      const [first] = node.arguments;
      if (isDynamic && first && ts.isStringLiteral(first) && isSize(first.text)) out.unresolved.push(`line ${line(node)}: size.ts loaded at run time`);
      if (ts.isIdentifier(callee)) out.calls.set(callee.text, (out.calls.get(callee.text) ?? 0) + 1);
    }
    if ((ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) && node.name && ts.isIdentifier(node.name)) {
      out.declares.add(node.name.text);
      if (COUNTER_NAME.test(node.name.text)) out.counters.push(`line ${line(node)}: ${node.name.text}`);
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))) {
      out.declares.add(node.name.text);
      if (COUNTER_NAME.test(node.name.text)) out.counters.push(`line ${line(node)}: ${node.name.text}`);
    }
    // A column's list of names set against a size: `members.length` compared with or taken from a size, handed to the count's words, or kept as a count.
    if (ts.isPropertyAccessExpression(node) && node.name.text === "length" && /(?:^|\.)members$/.test(node.expression.getText(source))) {
      const parent = node.parent;
      const against =
        ts.isBinaryExpression(parent) &&
        [ts.SyntaxKind.LessThanToken, ts.SyntaxKind.LessThanEqualsToken, ts.SyntaxKind.GreaterThanToken, ts.SyntaxKind.GreaterThanEqualsToken, ts.SyntaxKind.MinusToken, ts.SyntaxKind.EqualsEqualsEqualsToken].includes(parent.operatorToken.kind) &&
        SIZE_NAME.test((parent.left === node ? parent.right : parent.left).getText(source));
      const worded = ts.isCallExpression(parent) && COUNT_WORDS.test(parent.expression.getText(source));
      const kept = ts.isVariableDeclaration(parent) && /count/i.test(parent.name.getText(source));
      const field = ts.isPropertyAssignment(parent) && /^count$/i.test(parent.name.getText(source));
      if (against || worded || kept || field) out.columnLists.push(`line ${line(node)}: ${parent.getText(source).slice(0, 100)}`);
    }
    // A sum that adds a group's facilitators to a count.
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const said = node.getText(source);
      if (/\bfacilitatorUids\b/.test(said) && /\.(?:length|size)\b|\bmemberCount\b|\bcount\b/.test(said) && !ts.isBinaryExpression(node.parent)) {
        out.facilitatorSums.push(`line ${line(node)}: ${said.slice(0, 100)}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}

const readFile = (file) => readSource(file, readFileSync(file, "utf8"));

const FILES = [...walkSource(SRC)].map((file) => ({ file, path: rel(file), read: readFile(file) }));

/** Both directions of one allowlist: every hit allowed, every allowed entry still a hit. */
function heldBothWays(label, hits, allowed, countOf = () => null) {
  const problems = [];
  for (const [path, found] of hits) {
    if (!(path in allowed)) problems.push(`${path}: ${label} with no reason given here:\n    ${found.join("\n    ")}`);
    else if (countOf(path) !== null && countOf(path) !== found.length) problems.push(`${path}: ${found.length} ${label} where ${countOf(path)} are allowed:\n    ${found.join("\n    ")}`);
  }
  for (const path of Object.keys(allowed)) {
    if (!existsSync(join(ROOT, path))) problems.push(`${path}: allowed here, and there is no such file`);
    else if (!hits.has(path)) problems.push(`${path}: allowed here, and it no longer has ${label}: take the entry out`);
  }
  return problems;
}

describe("3. the guard: nothing in src works a group's count out a second way, and every reader of the size asks the one count", () => {
  test("the walk reads what it is looking at: size.ts and its readers are found, and nothing is left unresolved", () => {
    assert.ok(FILES.length > 500, `the walk found ${FILES.length} files`);
    assert.ok(FILES.some((each) => each.file === SIZE_FILE), "size.ts is among them");
    const unresolved = FILES.filter((each) => each.read.unresolved.length > 0).map((each) => `${each.path}:\n    ${each.read.unresolved.join("\n    ")}`);
    assert.deepEqual(unresolved, [], `the guard cannot follow these, so it cannot say whether they ask the one count:\n${unresolved.join("\n")}`);
    const size = FILES.find((each) => each.file === SIZE_FILE).read;
    assert.ok(size.declares.has("groupCountOf") && size.declares.has("groupSizeOf"), "size.ts declares both");
  });

  test("every file that asks the one count is listed with what it sets it against, and every listed file asks it", () => {
    const asking = new Map(FILES.filter((each) => each.file === SIZE_FILE || each.read.calls.has("groupCountOf")).map((each) => [each.path, ["calls groupCountOf"]]));
    assert.deepEqual(heldBothWays("a call of groupCountOf", asking, READERS), []);
    for (const each of FILES) {
      if (each.file === SIZE_FILE || !each.read.calls.has("groupCountOf")) continue;
      assert.ok(each.read.fromSize.has("groupCountOf"), `${each.path} calls a groupCountOf it does not take from size.ts`);
    }
  });

  test("every file that sets the intake's size takes the one count with it, or is listed as reading the size alone", () => {
    const problems = [];
    const ownSize = new Map();
    const alone = new Map();
    for (const each of FILES) {
      if (each.file === SIZE_FILE || !each.read.calls.has("groupSizeOf")) continue;
      const intakes = each.read.fromSize.has("groupSizeOf");
      const own = each.read.declares.has("groupSizeOf");
      if (own && !intakes) ownSize.set(each.path, ["declares its own groupSizeOf"]);
      else if (intakes && !own) {
        if (!each.read.calls.has("groupCountOf")) alone.set(each.path, ["calls groupSizeOf and not groupCountOf"]);
      } else problems.push(`${each.path}: calls groupSizeOf, which it ${own ? "both declares and takes from size.ts" : "neither declares nor takes from size.ts"}: the guard cannot say which size it is`);
    }
    problems.push(...heldBothWays("a groupSizeOf of its own", ownSize, OWN_SIZE));
    problems.push(...heldBothWays("the intake's size with no count", alone, SIZE_ALONE));
    assert.deepEqual(problems, []);
  });

  test("no column's list of names is set against a size, no sum adds a group's facilitators, and there is no second counting function", () => {
    const columns = new Map(FILES.filter((each) => each.read.columnLists.length > 0).map((each) => [each.path, each.read.columnLists]));
    const sums = new Map(FILES.filter((each) => each.read.facilitatorSums.length > 0).map((each) => [each.path, each.read.facilitatorSums]));
    const counters = new Map(
      FILES.map((each) => [each.path, each.read.counters.filter((found) => !(each.file === SIZE_FILE && found.endsWith(": groupCountOf")))]).filter(([, found]) => found.length > 0),
    );
    assert.deepEqual(
      [
        ...heldBothWays("a column's list of names set against a size", columns, COLUMN_LISTS, (path) => COLUMN_LISTS[path]?.hits ?? null),
        ...heldBothWays("a sum adding a group's facilitators to a count", sums, FACILITATOR_SUMS),
        ...heldBothWays("a second function counting a group", counters, SECOND_COUNTERS),
      ],
      [],
    );
  });

  test("the walk finds each pattern it looks for, so a quiet pass means none is there", () => {
    // Each pattern as code once wrote it, read as if it sat beside size.ts.
    const beside = join(SRC, "lib", "applications", "intakes", "placing", "sample.ts");
    const readSample = (text) => readSource(beside, text);
    const sum = readSample(
      "export function intakeGroupCount(group, seatedHere) { return group.memberCount + [...new Set(group.facilitatorUids)].filter((uid) => !seatedHere.has(uid)).length; }",
    );
    assert.equal(sum.facilitatorSums.length, 1, "the sum the count used to be");
    assert.deepEqual(sum.counters, ["line 1: intakeGroupCount"], "and its name");
    const columns = readSample("const count = members.length;\nconst over = view.members.length > group.capacity;\nconst line = countOfWords(members.length, size);");
    assert.equal(columns.columnLists.length, 3, "a column's list kept as a count, set against a size, and worded");
    assert.equal(readSample("const counted = { count: members.length };").columnLists.length, 1, "handed on as a count");
    assert.equal(readSample("const anyone = members.length > 0;").columnLists.length, 0, "a list asked whether it is empty is no count");
    assert.equal(readSample('import { groupCountOf as count } from "./size";').unresolved.length, 1, "an import under another name is reported");
    assert.equal(readSample('import * as size from "./size";').unresolved.length, 1, "a namespace import is reported");
    assert.equal(readSample('export { groupCountOf } from "./size";').unresolved.length, 1, "an export again is reported");
    assert.equal(readSample('const size = await import("./size");').unresolved.length, 1, "a load at run time is reported");
    const asks = readSample('import { groupCountOf, groupSizeOf } from "./size";\nconst n = groupCountOf({ holders: [] });\nconst m = groupSizeOf({ capacity: null }, null);');
    assert.deepEqual([[...asks.fromSize].sort(), asks.calls.get("groupCountOf"), asks.calls.get("groupSizeOf")], [["groupCountOf", "groupSizeOf"], 1, 1]);
  });
});

// ---------------------------------------------------------------------------
// 4. A combined form's run, as before
// ---------------------------------------------------------------------------

describe("4. a combined form's run keeps its own board, its own size and its own count", () => {
  test("People in groups, Arrange and the rings take nothing from the intake's count", () => {
    for (const path of [
      "src/lib/applications/handover/peopleInGroups.ts",
      "src/lib/applications/arrange/load.ts",
      "src/features/applications/groups/ringsModel.ts",
      "src/features/courses/AllocationBoard.tsx",
    ]) {
      const each = FILES.find((file) => file.path === path);
      assert.ok(each, `${path} is in the walk`);
      assert.equal(each.read.fromSize.size, 0, `${path} takes nothing from size.ts`);
      assert.equal(each.read.calls.has("groupCountOf"), false, path);
    }
  });

  test("the rings count the people sitting in a group against its places, a facilitator outside it apart, as they did", () => {
    const allocGroup = { id: "monday", name: "Monday evening", capacity: 2, sessionLabel: "", facilitatorNames: ["Dee"], facilitatorUids: ["dee"], facilitatorFirstNames: ["Dee"], tag: "A", when: "Mon 6pm", room: "", campus: null };
    const row = (uid) => ({ uid, groupId: "monday", enrolmentStatus: "active", allocatedEmailAt: null, moved: false, timeAnswer: null });
    const ringOf = (uids) =>
      rings.ringsOf({ groups: [allocGroup], membersOf: () => uids.map(row), nameOf: (uid) => NAME[uid] ?? "NAISI member", panel: null, admin: true, published: false })[0];
    const two = ringOf(["eli", "fay"]);
    assert.deepEqual([two.members.length, two.outside.map((each) => each.uid), two.warnings], [2, ["dee"], []], "two of two, Dee outside: no warning");
    const three = ringOf(["eli", "fay", "ada"]);
    assert.deepEqual(three.warnings, [WARN.over(3, 2)]);
    assert.equal(WARN.over(3, 2), "3 people, and room for 2.");
  });
});
