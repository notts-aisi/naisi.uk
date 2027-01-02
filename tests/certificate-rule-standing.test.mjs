/**
 * WHERE SOMEBODY STANDS AGAINST AN INTAKE'S CERTIFICATE RULE
 * (`standingOf` in `src/lib/courses/certificateRule/standing.ts`).
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Held, as a table over one rule (4 of the 6 taught sessions, 3 of them in
 * person, one task that counts):
 *
 *  1. During the course: on track; at the limit by sessions; at the limit by
 *     in person (joined online twice); past the rule; a register not
 *     finished counted as still to come; coursework never puts anybody at
 *     the limit; nobody who already has what is needed is at the limit.
 *  2. A session that did not happen counts as came and in person for the
 *     certificate, and the register's own figures do not move.
 *  3. At the end: meets; short by sessions, by in person, by a piece, by two;
 *     somebody who joined late.
 *  4. A counting piece counts once handed in, read or not, late or not, and
 *     not while asked for again with nothing new in.
 *  5. A share, and a course with no certificate.
 *  6. Where presenting counts: during the course it moves nobody's state,
 *     recorded or not; at the end the rule is met only with a record that
 *     they presented, in each of the four ways, and short "not presented"
 *     without one; the answer carries the way chosen and the way recorded
 *     and nothing else; with presenting off every standing is what it was,
 *     whatever record is handed in.
 *
 * Every title, time and number here is made up.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./lib/tsLoader.mjs";

const { loadTs } = createLoader({ stubs: new Map([["server-only", "export {};"]]) });
const standing = await loadTs("lib/courses/certificateRule/standing.ts");
const line = await loadTs("lib/courses/dueAt/line.ts");

const RULE = { gives: true, sessions: { as: "count", atLeast: 4 }, inPerson: 3, taught: 6 };
const PIECE = { weekId: "w02", blockId: "tk", kind: "task", weekNumber: 2, name: "Draw the route" };

const at = (hours) => new Date(Date.UTC(2031, 0, 10, hours));
const DUE = at(18);
/** A task's facts: nothing in, handed in by the session, or first handed in after it. */
const facts = {
  none: { kind: "task", saved: false, savedAt: null, firstHandedInAt: null, handedInAt: null, dueAt: DUE, mark: null },
  sent: { kind: "task", saved: true, savedAt: at(10), firstHandedInAt: at(10), handedInAt: at(10), dueAt: DUE, mark: null },
  late: { kind: "task", saved: true, savedAt: at(20), firstHandedInAt: at(20), handedInAt: at(20), dueAt: DUE, mark: null },
};
const read = { ...facts.sent, mark: { at: at(12), version: at(10) } };
const piece = (piece = facts.sent, ask) => [{ piece: PIECE, facts: { piece, ...(ask ? { ask } : {}) } }];

const lines = (...kinds) => kinds.map((kind) => ({ kind }));
const of = (kinds, { over = false, pieces = piece(), rule = RULE, joinedWeekNumber = 1 } = {}) =>
  standing.standingOf({ rule, lines: lines(...kinds), pieces, over, joinedFrom: joinedWeekNumber });
const W = "waiting";
const WAYS = ["first-date", "second-date", "live-call", "recorded"];

describe("1. during the course", () => {
  const cases = [
    ["on track", ["in-room", "in-room", W, W, W, W], "on-track"],
    ["at the limit by sessions", ["missed", "missed", "in-room", W, W, W], "at-the-limit"],
    ["at the limit by in person: joined online twice", ["online", "online", "in-room", "missed", W, W], "at-the-limit"],
    ["past the rule by sessions", ["missed", "missed", "missed", "in-room", W, W], "past-the-rule"],
    ["past the rule by in person", ["online", "online", "online", "in-room", W], "past-the-rule"],
    ["a register not finished is still to come: it may yet say they came", ["in-room", "in-room", "in-room", W, W, "missed"], "on-track"],
    ["nobody who already has what is needed is at the limit", ["in-room", "in-room", "in-room", "in-room", "missed", "missed"], "on-track"],
  ];
  for (const [name, kinds, state] of cases) {
    test(name, () => assert.equal(of(kinds).state, state));
  }

  test("the counts beside the state", () => {
    const answer = of(["online", "online", "in-room", "missed", W, W, "no-session"]);
    assert.deepEqual(
      { came: answer.came, inPerson: answer.inPerson, missed: answer.missed, toCome: answer.toCome, dueSoFar: answer.dueSoFar, needed: answer.needed, inPersonNeeded: answer.inPersonNeeded, taught: answer.taught, short: answer.short },
      { came: 3, inPerson: 1, missed: 1, toCome: 2, dueSoFar: 4, needed: 4, inPersonNeeded: 3, taught: 6, short: null },
    );
  });

  test("coursework never puts anybody at the limit or past the rule during the course: it is reported beside the state", () => {
    const answer = of(["in-room", "in-room", W, W, W, W], { pieces: piece(facts.none) });
    assert.equal(answer.state, "on-track");
    assert.deepEqual([answer.piecesCounting, answer.pieces[0].counts, answer.pieces[0].reading], [0, false, "not-started"]);
  });
});

describe("2. a session that did not happen", () => {
  test("counts as came and in person for the certificate", () => {
    const answer = of(["not-held", "not-held", "in-room", "in-room", "missed", "missed"], { over: true });
    assert.deepEqual([answer.state, answer.came, answer.inPerson, answer.short], ["meets", 4, 4, null]);
    assert.equal(of(["not-held", "missed", "missed", "missed", W, W]).state, "past-the-rule", "it counts once, not as a session still to come");
  });

  test("and the register's own figures do not move: they count it for nobody", () => {
    const reading = (weekNumber, held, status) => ({ sessionKey: `w${weekNumber}`, weekNumber, occurrence: 1, held, pushedAt: at(22), status });
    const sessionLines = [reading(1, false, null), reading(2, false, null), reading(3, true, "present"), reading(4, true, "late"), reading(5, true, "absent"), reading(6, true, null)].map((each) => line.lineOfRegister(each, 1));
    assert.deepEqual(sessionLines.map((each) => each.kind), ["not-held", "not-held", "in-room", "in-room", "missed", "missed"]);
    const rollup = line.rollupOfLines(sessionLines, at(23));
    assert.deepEqual([rollup.sessionsHeld, rollup.attendedInFull, rollup.late, rollup.absent], [4, 1, 1, 2]);
    assert.equal(of(sessionLines.map((each) => each.kind), { over: true }).came, 4);
  });
});

describe("3. at the end", () => {
  const over = (kinds, options = {}) => of(kinds, { over: true, ...options });
  const cases = [
    ["meets", ["in-room", "in-room", "in-room", "online", "missed", "missed"], {}, "meets", null],
    ["short by sessions", ["in-room", "in-room", "in-room", "missed", "missed", "missed"], {}, "short", "1 session short"],
    ["short by in person", ["online", "online", "online", "in-room", "in-room", "missed"], {}, "short", "2 in person, needs 3"],
    ["short by a piece", ["in-room", "in-room", "in-room", "in-room", "in-room", "in-room"], { pieces: piece(facts.none) }, "short", "No Draw the route"],
    ["short by two", ["in-room", "in-room", "in-room", "missed", "missed", "missed"], { pieces: piece(facts.none) }, "short", "1 session short, no Draw the route"],
    ["a register still not finished at the end counts as no session came to", ["in-room", "in-room", "in-room", W, "missed", "missed"], {}, "short", "1 session short"],
    ["joined late and meets: held to the same numbers", ["before-joined", "before-joined", "in-room", "in-room", "in-room", "in-room"], { joinedWeekNumber: 3 }, "meets", null],
    ["joined late and short: the words are the week they joined, alone", ["before-joined", "before-joined", "in-room", "in-room", "in-room", "missed"], { joinedWeekNumber: 3 }, "short", "Joined in week 3"],
  ];
  for (const [name, kinds, options, state, short] of cases) {
    test(name, () => {
      const answer = over(kinds, options);
      assert.deepEqual([answer.state, answer.short], [state, short]);
    });
  }

  test("the week they joined is said only for somebody who joined after a session they were due at", () => {
    assert.equal(over(["before-joined", "in-room", "in-room", "in-room", "in-room", "in-room"], { joinedWeekNumber: 2 }).joinedWeek, 2);
    assert.equal(over(["in-room", "in-room", "in-room", "in-room", "in-room", "in-room"], { joinedWeekNumber: 1 }).joinedWeek, null);
  });
});

describe("4. a counting piece counts once handed in, read or not, late or not, and not while asked for again with nothing new in", () => {
  const ALL = ["in-room", "in-room", "in-room", "in-room", "in-room", "in-room"];
  const asked = { askedAt: at(14), wantedBy: "2031-01-17" };
  const cases = [
    ["handed in by the session, unread", facts.sent, null, "sent", true],
    ["handed in late, unread", facts.late, null, "late", true],
    ["read", read, null, "read", true],
    ["saved again after it was read", { ...read, savedAt: at(13) }, null, "changed", true],
    ["asked for again, nothing new in", read, asked, "asked-again", false],
    ["asked for again, a new version in", { ...read, savedAt: at(16), handedInAt: at(16) }, asked, "new-version", true],
    ["started, not handed in", { ...facts.none, saved: true, savedAt: at(9) }, null, "started", false],
    ["nothing at all", facts.none, null, "not-started", false],
  ];
  for (const [name, pieceFacts, ask, reading, counts] of cases) {
    test(name, () => {
      const answer = of(ALL, { over: true, pieces: piece(pieceFacts, ask) });
      assert.deepEqual([answer.pieces[0].reading, answer.pieces[0].counts, answer.state], [reading, counts, counts ? "meets" : "short"]);
    });
  }

  test("each piece is reported with where it is and its name", () => {
    assert.deepEqual(of(ALL).pieces, [{ weekId: "w02", blockId: "tk", kind: "task", weekNumber: 2, name: "Draw the route", counts: true, reading: "sent" }]);
  });

  test("the states that count, and no other", () => {
    assert.deepEqual([...standing.COUNTING_STATES].sort(), ["changed", "late", "new-version", "read", "sent"]);
    for (const state of ["not-started", "started", "asked-again", "written"]) assert.equal(standing.pieceCounts(state), false, state);
  });
});

describe("5. a share, and a course with no certificate", () => {
  test("a share of the taught sessions the rule said, rounded up", () => {
    const rule = { gives: true, sessions: { as: "share", percent: 60 }, inPerson: 0, taught: 6 };
    const answer = of(["in-room", "in-room", "in-room", "missed", W, "missed"], { rule });
    assert.deepEqual([answer.needed, answer.inPersonNeeded, answer.state], [4, 0, "at-the-limit"]);
    assert.equal(of(["in-room", "in-room", "in-room", "missed", "missed", "missed"], { rule, over: true }).short, "1 session short");
  });

  test("no rule in person asks nothing in person", () => {
    const rule = { ...RULE, inPerson: 0 };
    assert.equal(of(["online", "online", "online", "online", "missed", "missed"], { rule, over: true }).state, "meets");
  });

  test("a course that gives no certificate has no standing", () => {
    assert.equal(of(["in-room"], { rule: { gives: false, sessions: null, inPerson: 0, taught: 0 } }), null);
  });
});

describe("6. where presenting counts", () => {
  const PRESENTING = { ...RULE, presenting: true };
  const with_ = (kinds, presenting, options = {}) =>
    standing.standingOf({ rule: PRESENTING, lines: lines(...kinds), pieces: piece(), over: false, joinedFrom: 1, presenting, ...options });
  const DURING = [
    ["in-room", "in-room", W, W, W, W],
    ["missed", "missed", "in-room", W, W, W],
    ["online", "online", "in-room", "missed", W, W],
    ["missed", "missed", "missed", "in-room", W, W],
    ["online", "online", "online", "in-room", W],
    ["in-room", "in-room", "in-room", "in-room", "missed", "missed"],
  ];
  const RECORDS = [null, undefined, { chose: null, presented: null }, { chose: "live-call", presented: null }, { chose: "recorded", presented: "recorded" }];

  test("during the course it moves nobody's state, recorded or not", () => {
    for (const kinds of DURING) {
      for (const record of RECORDS) {
        const answer = with_(kinds, record);
        assert.equal(answer.state, of(kinds).state, `${kinds.join(",")} ${JSON.stringify(record)}`);
        assert.equal(answer.short, null);
      }
    }
  });

  const ALL = ["in-room", "in-room", "in-room", "in-room", "in-room", "in-room"];
  test("at the end, the rule is met only with a record that they presented, in each of the four ways", () => {
    for (const way of WAYS) {
      for (const chose of [null, ...WAYS]) {
        const answer = with_(ALL, { chose, presented: way }, { over: true });
        assert.deepEqual([answer.state, answer.short], ["meets", null], `${chose} then ${way}`);
      }
    }
    for (const record of [null, { chose: null, presented: null }, { chose: "first-date", presented: null }, { chose: "live-call", presented: null }]) {
      assert.deepEqual([with_(ALL, record, { over: true }).state, with_(ALL, record, { over: true }).short], ["short", "Not presented"], JSON.stringify(record));
    }
  });

  test("without a record, not presented comes last of what is short", () => {
    const over = (kinds, options = {}) => with_(kinds, null, { over: true, ...options }).short;
    assert.equal(over(["in-room", "in-room", "in-room", "missed", "missed", "missed"]), "1 session short, not presented");
    assert.equal(over(ALL, { pieces: piece(facts.none) }), "No Draw the route, not presented");
    assert.equal(over(["before-joined", "before-joined", "in-room", "in-room", "in-room", "in-room"], { joinedFrom: 3 }), "Joined in week 3", "a late joiner reads the week they joined alone");
    assert.equal(with_(["in-room", "in-room", "in-room", "missed", "missed", "missed"], { chose: null, presented: "live-call" }, { over: true }).short, "1 session short", "presented, and short of sessions alone");
  });

  test("the answer carries that it counts, the way chosen and the way recorded, and nothing else of the record", () => {
    const record = { chose: "live-call", presented: "recorded", why: "a line that must never be handed on", choseAt: new Date() };
    const answer = with_(ALL, record, { over: true });
    assert.deepEqual(answer.presenting, { counts: true, chose: "live-call", presented: "recorded" });
    assert.doesNotMatch(JSON.stringify(answer), /never be handed on|"why"|choseAt/);
    assert.deepEqual(with_(ALL, null).presenting, { counts: true, chose: null, presented: null });
  });

  test("with presenting off, every standing is what it was, whatever record is handed in", () => {
    for (const kinds of [...DURING, ALL]) {
      for (const over of [false, true]) {
        for (const record of RECORDS) {
          const answer = standing.standingOf({ rule: RULE, lines: lines(...kinds), pieces: piece(), over, joinedFrom: 1, presenting: record });
          assert.deepEqual(answer, of(kinds, { over }), `${kinds.join(",")} ${over} ${JSON.stringify(record)}`);
          assert.equal("presenting" in answer, false);
        }
      }
    }
    assert.equal(standing.standingOf({ rule: { gives: false, sessions: null, inPerson: 0, taught: 0, presenting: true }, lines: lines("in-room"), pieces: [], over: true, joinedFrom: 1, presenting: null }), null);
  });
});
