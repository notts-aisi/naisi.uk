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
 *    another way: a sum, a count kept or a set's size that takes in a name
 *    saying facilitator; a call of the one count handed one; a list's length
 *    or the stored counter set against a size, a capacity, places, the
 *    intake's people in a group, or a call of a function so named; a
 *    column's list of names worded or kept as a count; a second counting
 *    function. A local is read one level back, as what it was initialised
 *    from. It also finds every reader of the intake's size that does not ask
 *    the one count. Every allowed entry has its reason and, but for the
 *    second counting functions, its number of sites, and is held to still
 *    being true; what the walk cannot resolve fails it; and changes that once
 *    got through are read into the real files they were made in, and fail.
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
  "src/lib/applications/intakes/apply/groupAsk.ts":
    "asking for a different group: each group's places left (Full below one), on the person's page and the decision under Needs you, from the group's stored count of its places and the open offers naming it, against the intake's size",
  "src/lib/courses/allGroups/load.ts": "All groups: \"N of M\" and Full, from the places held in each group",
  "src/features/courses/GroupEditor.tsx": "the run editor's group card: \"N/M placed\", from the group's stored count of its places",
  "src/lib/courses/placesAndName/set.ts": "the places route: a group's places never below the people who hold a place in it",
  "src/lib/courses/groupPage/load.ts":
    "the group page's Places: the floor its number cannot go below, as the places route counts it; and on a run an intake names its header's \"{n} people\", the same number for the page's staff",
  "src/lib/applications/intakes/decide/offerGroup.ts":
    "a place that names a group: each group's places left in the decider's choice and in the send's own count, from the group's stored count of its places and the open offers naming it, against the intake's size",
  "src/features/applications/groups/StartGroupDialog.tsx":
    "Start a group's Places hint: the people put in, and the facilitator only when starting the group places them, against the places typed",
};

/**
 * FILES THAT CALL THE INTAKE'S `groupSizeOf` AND SET NO COUNT AGAINST IT,
 * each with its reason. Held both ways.
 */
const SIZE_ALONE = {
  "src/lib/courses/visit/plan.ts":
    "a participant's own swap on an intake's course: the size alone (`swapSizedGroup`), set against who is due at that one week's session (`placesLeftInWeek`), not against the places held in the group, so a week's visitors and people away count and the group's stored count does not",
};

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
    hits: 1,
    why: "the rings of a combined form's People in groups, whose members are the people sitting in the group (a facilitator outside it is drawn apart): that board keeps its own count and its own warning",
  },
};

/**
 * A SUM, A COUNT KEPT OR A SET'S SIZE THAT TAKES IN FACILITATORS, allowed with
 * its reason: none of these is a group's count against its size. Each entry
 * is the number of places in the file the walk finds, so a new one in the
 * same file fails too.
 */
const FACILITATOR_SUMS = {
  "src/lib/applications/arrange/changes.ts": {
    hits: 1,
    why: "how many changes an arrangement of a combined form's programme makes, facilitators named among them: no group's count",
  },
  "src/lib/courses/allocationPublish.ts": {
    hits: 2,
    why: "how many emails Publish sends, and how many different people it emails (Send groups' number), the facilitators it tells among them: no group's count",
  },
  "src/lib/applications/arrange/advise.ts": {
    hits: 1,
    why: "Arrange on a combined form's programme: how many facilitators each group has, to say whether it is staffed; never set against a size",
  },
  "src/lib/courses/excused/page.ts": { hits: 1, why: "how many emails approving somebody's missed week sends, the person and the facilitators told: no group's count" },
  "src/lib/courses/excused/words.ts": { hits: 1, why: "the same number of emails in its sentence (\"2 emails: …\"): no group's count" },
  "src/lib/courses/registerEnding.ts": {
    hits: 1,
    why: "whether a register's reminder goes to every facilitator of the group (the facilitators chased against the group's facilitators): no group's count",
  },
};

/**
 * A CALL OF THE ONE COUNT HANDED A FACILITATOR, allowed only where the act it
 * counts PLACES that facilitator in the group (they then hold a place in it).
 * Each entry is the number of such calls in the file.
 */
const FACILITATOR_PLACED = {
  "src/features/applications/groups/StartGroupDialog.tsx": {
    hits: 1,
    why: "the facilitator chosen for a new group is handed in only when starting it places them (a place on the course, in no group: the facilitators route seats them here)",
  },
};

/**
 * A COUNT SET AGAINST A SIZE ANOTHER WAY: the `.length` of any list, or a
 * group's stored `memberCount`, compared with (or taken from) something named
 * a size, a capacity or places. Each file with its number of such places and
 * the reason it is not the count set against a group's size on a run an
 * intake names, or is that count read the one way.
 */
const COUNTS_AGAINST_A_SIZE = {
  "src/lib/firestore/courseGroups.ts": {
    hits: 1,
    why: "groupFullError, a member taking a seat on an open course by themselves and the reinstate route on a run no intake names: the stored count of the places held, refused at the group's own places, never on an intake's run but for a seat a member takes with nobody's approval",
  },
  "src/lib/courses/moveFromWeek.ts": { hits: 1, why: "a move's own wall on a run no intake names (placesNoWall turns it off on an intake's run): the stored count of places held" },
  "src/lib/courses/groupFacilitators.ts": { hits: 1, why: "an appointment's placements on a run no intake names (placesNoWall turns it off on an intake's run, where the board's warning is asked instead)" },
  "src/lib/courses/staffMove/plan.ts": { hits: 2, why: "a move for good on a run no intake names: the run's own refusal at a full group, never read on an intake's run (facts.intake === null)" },
  "src/lib/courses/facilitatorAsks/act.ts": { hits: 1, why: "a yes to an ask to facilitate, which is never made on an intake's run: a combined form's refusal at a full group" },
  "src/lib/courses/moveRequest/facts.ts": {
    hits: 1,
    why:
      "placesLeftNow, the staff move's own places left: the stored count of places held against the group's own places, on a run no intake names, and on an intake's run " +
      "where the request's page did not read the board (a viewer who cannot read it, or a request no longer waiting), where a group with no number of its own shows " +
      "neither places left nor Full; wherever the board was read an intake's run reads groupCountOf against groupSizeOf",
  },
  "src/app/api/courses/runs/[runId]/allocate/route.ts": { hits: 1, why: "the room left on a run no intake names, where a full group is refused; an intake's run never refuses for size" },
  "src/lib/courses/dueAt/roster.ts": { hits: 1, why: "a session's roster in one week (visitors in and out) against the group's own places: a one-week swap's count, not a group's" },
  "src/lib/applications/freedPlaces/rules.ts": { hits: 1, why: "the places a combined form's freed places can offer in a group" },
  "src/features/courses/fetchGroupPicker.ts": { hits: 1, why: "an open course's session picker, advisory, for a member choosing a session by themselves" },
  "src/features/applications/groups/PeopleInGroups.tsx": {
    hits: 2,
    why: "a combined form's People in groups board: its own count, its own Full and a move's room left, from the people sitting in each column",
  },
  "src/features/applications/intakeReview/ReadyToSendScreen.tsx": { hits: 1, why: "the offers a batch of decisions would still send against the places the course has: no group" },
  "src/features/courses/AllocationBoard.tsx": {
    hits: 1,
    why: "the run editor's allocation board: a column's people still on the run (no facilitator among them) against the group's own places, for its at-capacity mark; a group with no number of its own is never marked",
  },
  "src/features/applications/groups/ringsModel.ts": { hits: 1, why: "the rings of a combined form's People in groups: the people sitting in the group against its places" },
  "src/app/api/admin/registrations/route.ts": { hits: 1, why: "a page of sign-ups against the page's size: no group" },
  "src/features/aiSurvey/Questions.tsx": { hits: 1, why: "a survey answer's ranked choices against the places a question ranks: no group" },
  "src/lib/aiSurvey/answers.ts": { hits: 1, why: "a survey answer against the places a question ranks: no group" },
  "src/lib/applications/review/board.ts": { hits: 1, why: "the top of a review's ranking against its places: no group" },
};

/** A SECOND FUNCTION THAT COUNTS A GROUP, by its name, allowed with its reason. `groupCountOf` is the one. */
const SECOND_COUNTERS = {
  "src/lib/courses/finishing/headcount.ts": "the run's headcount at its end (who finished, who is owed a certificate): no group's count against its size",
  "src/features/applications/groups/SendGroups.tsx":
    "how many different people one press of Send groups emails, read off Publish's summary (`headcount`): no group's count against its size",
};

/** The names a second function counting one group would go by: "…GroupCount", "…ColumnCountOf", "countInGroup", "countGroupPeople", "headcountOf" and the like. */
const COUNTER_NAME = /(?:group|column)count(?:of|for)?$|^count(?:of|in)?(?:group|column)(?:people|members|places)?$|^headcount/i;
/**
 * What a count would be set against: an identifier, the last name of a
 * property path, or the name of a function called, that is a size, a
 * capacity, places or the intake's people in a group (`groupSizeOf(…)`,
 * `group.capacity`, `settings.peoplePerGroup`).
 */
const SIZE_NAME = /^(?:size|capacity|places|peoplePerGroup)|Size|Capacity|Places|PeoplePerGroup/;
/** A name that says facilitator. */
const FACILITATOR = /facilitator/i;
/** The operators that set one number against another. */
const AGAINST = [
  ts.SyntaxKind.LessThanToken,
  ts.SyntaxKind.LessThanEqualsToken,
  ts.SyntaxKind.GreaterThanToken,
  ts.SyntaxKind.GreaterThanEqualsToken,
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.MinusToken,
];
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
    facilitatorCounts: [],
    countsAgainstSize: [],
    counters: [],
  };
  // Every identifier under a node, by its text.
  const names = (node) => {
    const found = [];
    const walk = (each) => {
      if (ts.isIdentifier(each) || ts.isPrivateIdentifier(each)) found.push(each.text);
      ts.forEachChild(each, walk);
    };
    walk(node);
    return found;
  };
  // ONE LEVEL OF ALIASING: a local initialised from an expression that names a facilitator, the stored
  // counter or a list's length (`const staff = group.facilitatorUids`, `const held = group.memberCount`)
  // is read, wherever it stands in its scope, as what it was initialised from. A name is looked up as the
  // language looks it up, outwards from where it stands: a parameter of that name, or a local of that
  // name initialised from anything else, is what it is, and is read no further (one level).
  const binds = (name, target) =>
    ts.isIdentifier(target)
      ? target.text === name
      : (ts.isObjectBindingPattern(target) || ts.isArrayBindingPattern(target)) && target.elements.some((element) => !ts.isOmittedExpression(element) && binds(name, element.name));
  const declaredIn = (scope) => {
    if (ts.isSourceFile(scope) || ts.isBlock(scope) || ts.isModuleBlock(scope) || ts.isCaseClause(scope) || ts.isDefaultClause(scope)) {
      return scope.statements.flatMap((statement) => (ts.isVariableStatement(statement) ? statement.declarationList.declarations : []));
    }
    if ((ts.isForStatement(scope) || ts.isForOfStatement(scope) || ts.isForInStatement(scope)) && scope.initializer && ts.isVariableDeclarationList(scope.initializer)) return scope.initializer.declarations;
    if (ts.isCatchClause(scope) && scope.variableDeclaration) return [scope.variableDeclaration];
    return [];
  };
  const aliasOf = (identifier) => {
    const name = identifier.text;
    for (let scope = identifier.parent; scope; scope = scope.parent) {
      if (ts.isFunctionLike(scope) && scope.parameters.some((parameter) => binds(name, parameter.name))) return null;
      const declared = declaredIn(scope).find((declaration) => binds(name, declaration.name));
      if (!declared) continue;
      if (!ts.isIdentifier(declared.name) || !declared.initializer || ts.isArrowFunction(declared.initializer) || ts.isFunctionExpression(declared.initializer)) return null;
      const from = names(declared.initializer);
      return from.some((each) => FACILITATOR.test(each) || each === "memberCount" || each === "length") ? from : null;
    }
    return null;
  };
  // A name that stands for a value here: not a property's own name, nor the name a declaration gives.
  const isReference = (identifier) => ts.isShorthandPropertyAssignment(identifier.parent) || identifier.parent.name !== identifier;
  // Every identifier under a node with each alias among them read as what it was initialised from;
  // `skip` leaves out what a call of the one count is handed.
  const said = (node, { skip = false } = {}) => {
    const found = [];
    const walk = (each) => {
      if (skip && ts.isCallExpression(each) && ts.isIdentifier(each.expression) && each.expression.text === "groupCountOf") return;
      if (ts.isIdentifier(each) || ts.isPrivateIdentifier(each)) {
        found.push(each.text);
        if (ts.isIdentifier(each) && isReference(each)) found.push(...(aliasOf(each) ?? []));
      }
      ts.forEachChild(each, walk);
    };
    walk(node);
    return found;
  };
  // An operand with its brackets, `!`, `?? fallback` and `as` taken off.
  const bare = (node) => {
    let each = node;
    for (;;) {
      if (ts.isParenthesizedExpression(each) || ts.isNonNullExpression(each) || ts.isAsExpression(each)) each = each.expression;
      else if (ts.isBinaryExpression(each) && each.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) each = each.left;
      else return each;
    }
  };
  // The last name of a path (`group.capacity` is "capacity"), or an identifier's own.
  const lastName = (node) => (ts.isIdentifier(node) ? node.text : ts.isPropertyAccessExpression(node) ? node.name.text : null);
  // Named a size: `capacity`, `places`, `peoplePerGroup` and the like, or a call of a function so named
  // (`groupSizeOf(…)`, `groupPlacesOf(…)`); `.size` only of a group, a column or a board (`column.size`),
  // never a set's or a map's own size.
  const sized = (node) => {
    if (ts.isCallExpression(node)) {
      const callee = lastName(bare(node.expression));
      return callee !== null && SIZE_NAME.test(callee);
    }
    const name = lastName(node);
    if (name === null || !SIZE_NAME.test(name)) return false;
    if (name !== "size" || !ts.isPropertyAccessExpression(node)) return true;
    const owner = bare(node.expression);
    return !ts.isNewExpression(owner) && /group|column|board/i.test(lastName(owner) ?? "");
  };
  // A count another way: the length of any list, or a group's stored counter, anywhere in the operand or
  // in a local it names; never what the one count is handed (`groupCountOf({ memberCount })` is the count).
  const isCountOperand = (node) => said(node, { skip: true }).some((name) => name === "length" || name === "memberCount");
  // A facilitator count is reported once, at its outermost: a sum, or a count kept, holding a set's size is one.
  const reported = [];
  const facilitatorHit = (node) => {
    const start = node.getStart(source);
    if (reported.some(([from, to]) => start >= from && node.end <= to)) return;
    reported.push([start, node.end]);
    out.facilitatorSums.push(`line ${line(node)}: ${node.getText(source).slice(0, 100)}`);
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
    // A column's list of names handed to the count's words, or kept as a count (set against a size, it is a count against a size below).
    if (ts.isPropertyAccessExpression(node) && node.name.text === "length" && /(?:^|\.)members$/.test(node.expression.getText(source))) {
      const parent = node.parent;
      const worded = ts.isCallExpression(parent) && COUNT_WORDS.test(parent.expression.getText(source));
      const kept = ts.isVariableDeclaration(parent) && /count/i.test(parent.name.getText(source));
      const field = ts.isPropertyAssignment(parent) && /^count$/i.test(parent.name.getText(source));
      if (worded || kept || field) out.columnLists.push(`line ${line(node)}: ${parent.getText(source).slice(0, 100)}`);
    }
    // A count set against a size another way: a list's length, or the stored counter, against something named a size, a capacity or places.
    if (ts.isBinaryExpression(node) && AGAINST.includes(node.operatorToken.kind)) {
      const left = bare(node.left);
      const right = bare(node.right);
      if ((isCountOperand(left) && sized(right)) || (isCountOperand(right) && sized(left))) {
        out.countsAgainstSize.push(`line ${line(node)}: ${node.getText(source).slice(0, 100)}`);
      }
    }
    // A sum that adds a group's facilitators (a name with "facilitator" in it, or a local initialised from
    // one) to a count, the outermost sum once, whether it stands alone or is set straight against a size.
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const inner = ts.isBinaryExpression(node.parent) && node.parent.operatorToken.kind === ts.SyntaxKind.PlusToken;
      const read = said(node);
      if (!inner && read.some((name) => FACILITATOR.test(name)) && read.some((name) => ["length", "size", "memberCount", "count"].includes(name))) facilitatorHit(node);
    }
    // A count kept from a list that takes in facilitators: `const count = [...group.facilitatorUids, ...seated].length`.
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && /^count|Count/.test(node.name.text) && node.initializer && !ts.isBinaryExpression(node.initializer)) {
      const read = said(node.initializer);
      if (read.some((name) => FACILITATOR.test(name)) && read.some((name) => name === "length" || name === "size")) facilitatorHit(node);
    }
    // The size of a new set whose elements name a facilitator, wherever it stands: `new Set([...group.facilitatorUids, ...seated]).size`.
    if (ts.isPropertyAccessExpression(node) && node.name.text === "size") {
      const owner = bare(node.expression);
      const ofSet = ts.isNewExpression(owner) && ts.isIdentifier(owner.expression) && owner.expression.text === "Set";
      if (ofSet && (owner.arguments ?? []).some((arg) => said(arg).some((name) => FACILITATOR.test(name)))) facilitatorHit(node);
    }
    // The one count handed a facilitator, by name or through a local initialised from one.
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "groupCountOf" && node.arguments.some((arg) => said(arg).some((name) => FACILITATOR.test(name)))) {
      out.facilitatorCounts.push(`line ${line(node)}: ${node.getText(source).slice(0, 100)}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}

const readFile = (file) => readSource(file, readFileSync(file, "utf8"));

const FILES = [...walkSource(SRC)].map((file) => ({ file, path: rel(file), read: readFile(file) }));

/** Both directions of one allowlist: every hit allowed, every allowed entry still a hit, and by number where the list gives one. */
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

/** The kinds of site the walk finds, each held both ways against its list, by number where the list gives one. */
const KINDS = [
  { label: "a column's list of names set against a size", found: "columnLists", allowed: COLUMN_LISTS },
  { label: "a sum adding a group's facilitators to a count", found: "facilitatorSums", allowed: FACILITATOR_SUMS },
  { label: "a call of the one count handed a facilitator", found: "facilitatorCounts", allowed: FACILITATOR_PLACED },
  { label: "a count set against a size another way", found: "countsAgainstSize", allowed: COUNTS_AGAINST_A_SIZE },
  { label: "a second function counting a group", found: "counters", allowed: SECOND_COUNTERS },
];
/** What one file holds of one kind (size.ts's own `groupCountOf` is the one counting function, not a second). */
const hitsOf = (file, read, kind) => read[kind.found].filter((found) => !(kind.found === "counters" && file === SIZE_FILE && found.endsWith(": groupCountOf")));
const numberOf = (kind, path) => (typeof kind.allowed[path] === "object" ? kind.allowed[path].hits : null);
const problemsOf = (kind, files) =>
  heldBothWays(
    kind.label,
    new Map(files.map(({ file, path, read }) => [path, hitsOf(file, read, kind)]).filter(([, found]) => found.length > 0)),
    files.length === 1 ? Object.fromEntries(Object.entries(kind.allowed).filter(([path]) => path === files[0].path)) : kind.allowed,
    (path) => numberOf(kind, path),
  );
/** One file's problems of every kind, as the walk of the tree would report them. */
const problemsIn = (path, text) => {
  const file = join(ROOT, path);
  return KINDS.flatMap((kind) => problemsOf(kind, [{ file, path, read: readSource(file, text) }]));
};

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
    assert.deepEqual(
      KINDS.flatMap((kind) => problemsOf(kind, FILES)),
      [],
    );
  });

  test("a change that once got through fails in the file it was made in: each file passes as it is and fails with the change", () => {
    const [SUM, HANDED, AGAINST_SIZE] = [KINDS[1].label, KINDS[2].label, KINDS[3].label];
    const CHANGES = [
      // All groups: the board's old way, the facilitators and the places in one set, its size set straight against the size.
      ["src/lib/courses/allGroups/load.ts", "const overOld = new Set([...group.facilitatorUids, ...placesInGroup({ group, places }).map((p) => p.uid)]).size > (size ?? 0);", [SUM]],
      // Start a group: the facilitator handed in whether or not starting the group places them (a second such call where one is allowed).
      ["src/features/applications/groups/StartGroupDialog.tsx", "const holdingAgain = groupCountOf({ holders: [...ticked, facilitatorUid] });", [HANDED]],
      // A member's request: the facilitators under another name, added to the stored count and set against the intake's own size.
      [
        "src/lib/courses/moveRequest/facts.ts",
        "function heldOf(group, settings) { const staff = group.facilitatorUids; const held = group.memberCount + staff.length; return held > settings.peoplePerGroup; }",
        [SUM, AGAINST_SIZE],
      ],
      // The placing board's own file: its column's list set straight against a call of the size.
      ["src/lib/applications/intakes/placing/model.ts", "const over = members.length > groupSizeOf(group, peoplePerGroup);", [AGAINST_SIZE]],
    ];
    for (const [path, change, kinds] of CHANGES) {
      const text = readFileSync(join(ROOT, path), "utf8");
      assert.deepEqual(problemsIn(path, text), [], `${path} as it is`);
      const changed = problemsIn(path, `${text}\n${change}\n`);
      for (const kind of kinds) assert.ok(changed.some((problem) => problem.startsWith(`${path}: `) && problem.includes(kind)), `${path} with "${change}": no "${kind}" in:\n${changed.join("\n")}`);
    }
  });

  test("the walk finds each pattern it looks for, so a quiet pass means none is there", () => {
    // Each pattern as code once wrote it, or could, read as if it sat beside size.ts.
    const beside = join(SRC, "lib", "applications", "intakes", "placing", "sample.ts");
    const readSample = (text) => readSource(beside, text);
    const found = (text) => {
      const read = readSample(text);
      return { sums: read.facilitatorSums.length, handed: read.facilitatorCounts.length, against: read.countsAgainstSize.length, columns: read.columnLists.length, counters: read.counters.length };
    };
    const none = { sums: 0, handed: 0, against: 0, columns: 0, counters: 0 };
    const samples = [
      // The request's count before this rule, and its name.
      ["export function intakeGroupCount(group, seatedHere) { return group.memberCount + [...new Set(group.facilitatorUids)].filter((uid) => !seatedHere.has(uid)).length; }", { ...none, sums: 1, counters: 1 }],
      // The same sum set straight against a size.
      ["const over = group.memberCount + group.facilitatorUids.length >= size;", { ...none, sums: 1, against: 1 }],
      // Start a group's count before this rule, verbatim: the facilitator under another name.
      ["export function startCount(ticked, facilitatorUid) { return ticked.length + (facilitatorUid && !ticked.includes(facilitatorUid) ? 1 : 0); }", { ...none, sums: 1 }],
      // The board's own way before this rule, kept as a count.
      ["const count = new Set([...group.facilitatorUids, ...seated]).size;", { ...none, sums: 1 }],
      // Facilitators handed into the one count.
      ["const count = groupCountOf({ holders: [...group.facilitatorUids, ...placed] });", { ...none, handed: 1 }],
      // A filtered list's length, and the stored counter, against a size, a capacity or places.
      ["const full = placesInGroup({ group, places }).length >= group.capacity;", { ...none, against: 1 }],
      ["const full = group.memberCount >= group.capacity;", { ...none, against: 1 }],
      ["const left = (group?.capacity ?? 0) - (group?.memberCount ?? 0);", { ...none, against: 1 }],
      ["const over = column.people.length > column.size;", { ...none, against: 1 }],
      ["const over = members.length > placesNumber;", { ...none, against: 1 }],
      // A list's length against a CALL of the size, either way round.
      ["const over = members.length > groupSizeOf(group, ppg);", { ...none, against: 1 }],
      ["const over = column.members.length >= groupPlacesOf(group, sizing);", { ...none, against: 1 }],
      ["const left = groupSizeOf(group, ppg) - members.length;", { ...none, against: 1 }],
      // The stored counter against the intake's people in a group.
      ["const full = group.memberCount >= settings.peoplePerGroup;", { ...none, against: 1 }],
      // A set of facilitators and places: its size counted wherever it stands, once.
      ["const overOld = new Set([...group.facilitatorUids, ...placed]).size > (size ?? 0);", { ...none, sums: 1 }],
      ["const line = countOfWords(new Set([...facilitatorUids, ...seated]).size, size);", { ...none, sums: 1 }],
      // One level of aliasing: a local read as what it was initialised from.
      ["const staff = group.facilitatorUids; const held = group.memberCount + staff.length; const over = held > settings.peoplePerGroup;", { ...none, sums: 1, against: 1 }],
      ["const held = group.memberCount; const full = held >= group.capacity;", { ...none, against: 1 }],
      ["const placed = seated.filter((seat) => seat.active).length; const left = size - placed;", { ...none, against: 1 }],
      ["const lead = facilitatorUid; const count = groupCountOf({ holders: [...ticked, lead] });", { ...none, handed: 1 }],
      // A column's list kept as a count, handed on as one, or worded.
      ["const count = members.length;", { ...none, columns: 1 }],
      ["const counted = { count: members.length };", { ...none, columns: 1 }],
      ["const line = countOfWords(members.length, size);", { ...none, columns: 1 }],
      // A second counting function by another name.
      ["function headcountOf(group) { return 0; }", { ...none, counters: 1 }],
      // Not a count against a size: a set's own size, a list asked whether it is empty, a sentence about a facilitator,
      // the one count itself (what it is handed is not another count), a local that is none of the three.
      ["const unique = new Set(ids).size === ids.length;", none],
      ["const missing = rows.length - confirmed.size;", none],
      ["const anyone = members.length > 0;", none],
      ['const said = "Facilitator: " + name;', none],
      ["const over = groupCountOf({ memberCount: group.memberCount }) > groupSizeOf(group, ppg);", none],
      ["const named = group.name; const full = named === places;", none],
    ];
    for (const [text, expected] of samples) assert.deepEqual(found(text), expected, text);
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
