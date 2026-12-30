/**
 * What somebody the application form placed on a course run reads in their
 * own member area: nothing because of the hand-over, nothing because an admin
 * placed them, and then their group, once Publish has emailed it to them.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 *   GET /api/courses/me
 *   the gate every page under /learn/[runId] asks (`getRunAccess`)
 *   the card `/learn` draws for one run (`RunCard`)
 *
 * ## What this guards
 *
 * An admin's hand-over writes a row on a course run for each person who
 * holds a place, for the allocation board to place people from. The member
 * area was built for people who applied to a run itself, and has always
 * drawn that person's own accepted or waitlisted row as a card ("Place
 * offered", "Waitlisted").
 *
 * A row from the form is not news for its owner. What became of their
 * application is said on their own application page and on the list of their
 * applications, and nowhere else, and what comes next for their kind of
 * programme is said there too (`docs/applications.md`, "One set of words for
 * an outcome"). So this file holds:
 *
 *  - THE ROW IS ANNOUNCED AS NOTHING. After a hand-over the person's member
 *    area lists nothing because of it: no card and no chip. That is so
 *    whatever the run's own applications page then does to the row (accepts
 *    it again, moves it to the run's waiting list, rejects it, annotates
 *    it), so the words of the run's own form ("offered", "Waitlisted") are
 *    never drawn for somebody who never used that form.
 *  - NOTHING OF THE APPLICATION IS READ. The route reads the collections it
 *    read before forms existed, for the member and for an admin viewing the
 *    site as them alike; of the application system, only what the door for
 *    a place with no group yet on a per-course term reads (the person's own
 *    per-course applications and the terms), and nothing in a view-as
 *    session.
 *  - THEN THEIR GROUP, ONCE PUBLISH HAS TOLD THEM. An admin putting them in a
 *    group shows them nothing: the member area reads as it did before, and
 *    the run stays shut. Once Publish has emailed them their group, the run
 *    and the group show and the run opens to them, as for anybody in a
 *    group. From then on "I can’t make it" is leaving the programme, and
 *    takes them off the run as "Leave the programme" does. (The same
 *    rule for every reader of placements, and for facilitators, is held in
 *    `tests/course-hub-group-published-*.test.mjs`; the leave by either door
 *    in `tests/course-hub-cant-make-it-after-placement.test.mjs`.)
 *  - NOBODY ELSE IS CHANGED. Somebody who applied to the run itself reads
 *    the card they always did.
 *
 * `tests/lib/handoverWorld.mjs` says what is real and what is stubbed.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  AGI_HOLDERS,
  CAST,
  COURSE,
  GROUP,
  RUN,
  loadJoin,
  makeWorld,
  namedSeed,
} from "./lib/handoverWorld.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { takeOff } from "./lib/takeOff.mjs";

const made = makeWorld();
const { world, reset, call } = made;
const join_ = await loadJoin(made);
const { press, reply, place, publish, me, rowPath, routes } = join_;
const runAccess = await made.lib("..", "features", "courses", "runAccess.ts");

const NOW = new Date("2026-10-24T10:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

beforeEach(() => {
  // The reply route's own limiter is real, and counts by account.
  mock.timers.setTime(Date.now() + 15 * 60_000);
  reset(namedSeed());
});

/** The gate every page under `/learn/[runId]` asks, as this person. */
async function access(who) {
  world.user = { uid: who, role: world.db.read(`users/${who}`).role, suRecognised: false, permissions: CAST[who].permissions };
  world.course = true;
  try {
    return await runAccess.getRunAccess(RUN.agi);
  } finally {
    world.course = false;
  }
}

/** What the run's own applications page can do to one row, as an admin. */
const decide = (uid, action) =>
  call("zach", routes.decide.POST, { runId: RUN.agi, uid }, { body: { action }, course: true });
const annotate = (uid, body) =>
  call("zach", routes.notes.PATCH, { runId: RUN.agi, uid }, { body, course: true });

/** A row from the run's own form, for somebody who applied to the run itself. */
const ownRow = (uid, status) => ({
  runId: RUN.agi,
  courseId: COURSE.agi,
  uid,
  displayName: CAST[uid].displayName,
  status,
  availability: "",
});

// ---------------------------------------------------------------------------
// The card, drawn for real
// ---------------------------------------------------------------------------

const drawn = { createElement };
globalThis.__runCard = drawn;
const { loadTs: loadCard } = createLoader({
  stubs: new Map([
    ["./RunCard.module.css", "export default new Proxy({}, { get: (_, name) => String(name) });"],
    // The card draws the run's crest, or the emblem in its place.
    ["./BrandMark.module.css", "export default new Proxy({}, { get: (_, name) => String(name) });"],
    [
      "next/link",
      "export default function Link({ href, children }) {\n" +
        "  return globalThis.__runCard.createElement('a', { href }, children);\n" +
        "}",
    ],
    ["@/components/ui/Card", "export default function Card({ children }) { return globalThis.__runCard.createElement('article', null, children); }"],
    ["@/components/ui/Chip", "export default function Chip({ children }) { return globalThis.__runCard.createElement('span', { 'data-chip': '' }, children); }"],
    ["@/components/ui/ProgressRing", "export default function ProgressRing() { return null; }"],
  ]),
});
const { default: RunCard } = await loadCard(join("features", "courses", "RunCard.tsx"));
const card = (entry) => renderToStaticMarkup(createElement(RunCard, { entry }));

/** Words the run's own application form speaks in, and the form's applicants never read here. */
const OLDER_FORMS_WORDS = /offered|waitlist|you[’']re in\b|accepted|rejected|unsuccessful|a place/i;

// ---------------------------------------------------------------------------
// The row is announced as nothing
// ---------------------------------------------------------------------------

describe("a row the hand-over wrote is announced as nothing", () => {
  test("after a hand-over the person's member area lists nothing, and the run does not open", async () => {
    for (const who of AGI_HOLDERS) assert.deepEqual(await me(who), [], `${who}, before`);
    await press();
    for (const who of AGI_HOLDERS) {
      assert.equal(world.db.read(rowPath(who)).status, "accepted");
      assert.deepEqual(await me(who), [], `${who} is told something because of the hand-over`);
      assert.equal((await access(who)).canLearn, false, who);
    }
    // Nobody who was not handed over reads anything either, whatever was decided about them.
    for (const who of ["nina", "ines", "omar", "wen", "nobody"]) assert.deepEqual(await me(who), [], who);
  });

  test("whatever the run's own applications page then does to the row, nothing is announced", async () => {
    await press();
    const steps = [
      ["moved to the run's waiting list", () => decide("tariq", "waitlist"), "waitlisted"],
      ["annotated, with a group preferred", () => annotate("tariq", { reviewerNotes: "Keen.", reviewerPreferredGroupId: GROUP.monday }), "waitlisted"],
      ["accepted again", () => decide("tariq", "accept"), "accepted"],
      ["rejected", () => decide("tariq", "reject"), "rejected"],
      ["accepted after that", () => decide("tariq", "accept"), "accepted"],
    ];
    for (const [what, act, status] of steps) {
      const answer = await act();
      assert.equal(answer.status, 200, `${what}: ${answer.body?.error}`);
      assert.equal(world.db.read(rowPath("tariq")).status, status, what);
      assert.deepEqual(await me("tariq"), [], `${what}: the member area announces it`);
    }
    // And nobody was written to about any of it: a row from the form carries no address.
    await new Promise((done) => setImmediate(done));
    assert.equal(world.mail.length, 0);
  });

  test("a status the run's own form would announce is announced for nobody from the form", async () => {
    await press();
    // Written straight to the store, so this does not depend on what the page offers today.
    for (const status of ["accepted", "waitlisted", "pending", "rejected", "withdrawn"]) {
      world.db.poke(rowPath("amara"), { status });
      assert.deepEqual(await me("amara"), [], status);
    }
  });

  test("a place given back changes nothing here: nothing was said before, and nothing is said after", async () => {
    await press();
    assert.deepEqual(await me("tariq"), []);
    assert.equal((await reply("tariq", { reply: "cant-make-it", reason: { kind: "times", other: "" } })).status, 200);
    assert.deepEqual(await me("tariq"), []);
    assert.equal((await reply("amara", { reply: "coming" })).status, 200);
    assert.deepEqual(await me("amara"), []);
  });

  test("somebody who applied to the run itself reads the card they always did", async () => {
    await press();
    world.db.seed(rowPath("nobody"), ownRow("nobody", "accepted"));
    world.db.seed(rowPath("omar"), ownRow("omar", "waitlisted"));
    const [offered] = await me("nobody");
    const [waiting] = await me("omar");
    assert.deepEqual([offered.runId, offered.membership, offered.roles], [RUN.agi, "offered", []]);
    assert.deepEqual([waiting.runId, waiting.membership, waiting.roles], [RUN.agi, "waitlisted", []]);
    assert.ok(card(offered).includes("Place offered"));
    assert.ok(card(waiting).includes("Waitlisted"));
    // The same rows with the form's mark on them say nothing.
    for (const who of ["nobody", "omar"]) {
      world.db.poke(rowPath(who), { fromForm: world.db.read(rowPath("amara")).fromForm });
      assert.deepEqual(await me(who), [], who);
    }
  });
});

// ---------------------------------------------------------------------------
// Nothing of the application is read
// ---------------------------------------------------------------------------

describe("the member area reads nothing of the application form", () => {
  /**
   * Every collection one read of the member area opens, in order; with `asked`, also every `where` and `doc` asked of
   * a person's applications to an intake (`intakeApplications`), so a test can hold that only the caller's own are.
   */
  async function collectionsRead(who, options, asked = []) {
    const reads = [];
    const collection = world.courseDb.collection;
    world.courseDb.collection = (path) => {
      reads.push(path);
      const ref = collection(path);
      if (path !== "intakeApplications") return ref;
      return new Proxy(ref, {
        get(target, prop) {
          if (prop === "where") return (field, op, value) => (asked.push(["where", field, op, value]), target.where(field, op, value));
          if (prop === "doc") return (id) => (asked.push(["doc", id]), target.doc(id));
          const value = target[prop];
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
    };
    try {
      await me(who, options);
    } finally {
      world.courseDb.collection = collection;
    }
    return reads;
  }

  /** Each ask of `intakeApplications` is the caller's own: their uid by equality, or a document keyed on it. */
  function ownAsksOnly(who, asked) {
    for (const ask of asked) {
      const own = (ask[0] === "where" && ask[1] === "uid" && ask[2] === "==" && ask[3] === who) || (ask[0] === "doc" && String(ask[1]).endsWith(`__${who}`));
      assert.ok(own, `${who}: asked ${JSON.stringify(ask)} of intakeApplications`);
    }
  }

  // CHANGED ON PURPOSE: on a course of a per-course term, somebody with an accepted place and no group yet
  // opens the course through a door of its own, and the member area lists it for them exactly when that door
  // opens (`placesWithNoGroupFor`). That door is the one thing the member area asks of the application system:
  // the person's own per-course applications, by their uid, and the terms, read only when something of their
  // own points at a place. This test used to hold that nothing of the application system was opened at all;
  // it now holds that exactly those two are, and nothing of the combined form's applications or decisions.
  // On this combined form's run the door never opens, so every answer below is as it was.
  const COURSE_SIDE = ["courseEnrolments", "courseRuns", "courseApplications", "courseGroups"];
  const THE_PLACE_DOOR = ["intakeApplications", "admissionRounds"];

  test("it opens the collections it always did, and of the application system only what the door for a place with no group yet reads", async () => {
    await press();
    await place("zach", [{ uid: "dev", groupId: GROUP.monday }]);
    for (const who of ["amara", "dev", "nobody"]) {
      const asked = [];
      const reads = await collectionsRead(who, undefined, asked);
      // The door asks only the caller's own applications to an intake, by their uid.
      assert.ok(asked.length > 0, `${who}: the door asked nothing of intakeApplications`);
      ownAsksOnly(who, asked);
      assert.ok(reads.includes("courseApplications") && reads.includes("courseEnrolments"), who);
      for (const path of reads) {
        assert.ok(!/^admission(Applications|Decisions)/.test(path), `${who}: the member area read ${path}`);
        assert.ok([...COURSE_SIDE, ...THE_PLACE_DOOR].includes(path), `${who}: ${path}`);
      }
    }
    // Nothing of theirs points at a place: their own per-course applications are asked, and no term is read.
    assert.ok(!(await collectionsRead("nobody")).includes("admissionRounds"), "the terms were read for somebody on nothing");
  });

  test("in a view-as session it reads what it reads for the member on the course side, the door reads nothing, and it answers the same", async () => {
    await press();
    await place("zach", [{ uid: "dev", groupId: GROUP.monday }]);
    for (const who of ["amara", "dev"]) {
      const own = await collectionsRead(who);
      const borrowed = await collectionsRead(who, { viewAs: true });
      assert.deepEqual(borrowed, own.filter((path) => !THE_PLACE_DOOR.includes(path)), who);
      assert.deepEqual(await me(who, { viewAs: true }), await me(who), who);
    }
  });

  test("the route asks nothing of the application system but the one door, and passes a row from the form over before its status", () => {
    const file = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "app", "api", "courses", "me", "route.ts");
    const code = stripSource(readFileSync(file, "utf8"), { keepStrings: true });
    const imports = [...code.matchAll(/from\s+["']([^"']+)["']/g)].map((match) => match[1]);
    // CHANGED ON PURPOSE (This week follows a person's own sessions on a course of a per-course term): the one rule
    // that says whether an intake of such a term names a run, asked of a list of runs at once. It reads the terms and
    // the programmes on them, never anybody's application, and is held to that one name.
    assert.deepEqual(imports.filter((from) => /applications\//.test(from) || /impersonation/.test(from)), ["@/lib/applications/intakes/placing/intakeRun"]);
    assert.match(code, /import \{ runsOpeningWeeksWhenReady \} from "@\/lib\/applications\/intakes\/placing\/intakeRun";/);
    // CHANGED ON PURPOSE (see above): the door for a place with no group yet, by its one function for a list.
    assert.match(code, /import \{ placesWithNoGroupFor \} from "@\/lib\/courses\/placeNoGroup\/door";/);
    assert.deepEqual(imports.filter((from) => /placeNoGroup/.test(from)), ["@/lib/courses/placeNoGroup/door"]);
    const passedOver = code.indexOf("if (app.fromForm !== null) continue;");
    const status = code.indexOf('if (app.status !== "accepted" && app.status !== "waitlisted") continue;');
    assert.ok(passedOver !== -1 && status !== -1 && passedOver < status, "the status of a row from the form is looked at");
    // Nothing a row from the form carries is sent on: the payload has no field for it.
    assert.ok(!/viaForm|fromForm\s*:/.test(code), "the hub is sent where a row came from");
  });
});

// ---------------------------------------------------------------------------
// Then their group
// ---------------------------------------------------------------------------

/**
 * Everybody who holds a place on AGI Strategy, each in a group: Publish
 * refuses while anybody accepted is not in one, so this is the board an admin
 * publishes from.
 */
const EVERYBODY_IN_A_GROUP = [
  { uid: "amara", groupId: GROUP.thursday },
  { uid: "dev", groupId: GROUP.monday },
  { uid: "bea", groupId: GROUP.monday },
  { uid: "tariq", groupId: GROUP.thursday },
];

/** An admin's Publish, which has to work for the step after it to mean anything. */
async function publishes() {
  const published = await publish();
  assert.equal(published.status, 200, JSON.stringify(published.body));
}

describe("once an admin puts them in a group, the run and the group show when Publish has told them", () => {
  // CHANGED ON PURPOSE (course hub: "only once it's published and emailed").
  // This test used to hold that the run and the group showed as soon as an
  // admin placed somebody, before Publish. It now holds the opposite at that
  // moment, and the same five facts as before once Publish has emailed them.
  test("placed: nothing, and the run stays shut. Told by Publish: the run and the group, and the run opens", async () => {
    await press();
    await place("zach", EVERYBODY_IN_A_GROUP);
    assert.deepEqual(await me("amara"), [], "a placement shows before Publish has told its owner");
    assert.equal(world.mail.length, 0, "nobody has been emailed yet");
    assert.equal((await access("amara")).canLearn, false, "the run opens before Publish");

    await publishes();
    const told = await me("amara");
    assert.equal(told.length, 1);
    assert.deepEqual(
      [told[0].runId, told[0].membership, told[0].roles, told[0].groupName, told[0].courseTitle],
      [RUN.agi, "enrolled", ["learner"], "Thursday morning", "AGI Strategy Fellowship"],
    );
    const admitted = await access("amara");
    assert.deepEqual([admitted.canLearn, admitted.isEnrolled, admitted.run.id], [true, true, RUN.agi]);
  });

  test("the card is the one anybody in a group reads, with none of the run's own form's words", async () => {
    await press();
    await place("zach", EVERYBODY_IN_A_GROUP);
    await publishes();
    const [entry] = await me("amara");
    assert.deepEqual(Object.keys(entry).sort(), Object.keys((await memberOfTheRunItself())).sort(), "a field only somebody from the form is sent");
    const html = card(entry);
    assert.ok(html.includes("Learner") && html.includes("Thursday morning"), html);
    assert.ok(html.includes(`href="/learn/${RUN.agi}"`), html);
    assert.doesNotMatch(html.replace(/<[^>]+>/g, " "), OLDER_FORMS_WORDS);
    // The words this file looks for are the run's own form's, so the search is not empty.
    assert.match(card({ ...entry, roles: [], membership: "offered", groupName: null }), OLDER_FORMS_WORDS);
    assert.match(card({ ...entry, roles: [], membership: "waitlisted", groupName: null }), OLDER_FORMS_WORDS);

    /** What somebody who applied to the run itself and was placed is sent, for its shape. */
    async function memberOfTheRunItself() {
      world.db.seed(rowPath("nobody"), ownRow("nobody", "accepted"));
      await place("zach", [{ uid: "nobody", groupId: GROUP.monday }]);
      // Placed, and not told yet: they read the card they read before, their offer.
      const [waiting] = await me("nobody");
      assert.equal(waiting.membership, "offered");
      await publishes();
      const [own] = await me("nobody");
      assert.equal(own.membership, "enrolled");
      return own;
    }
  });

  // CHANGED ON PURPOSE. The people left out of a group used to stand
  // beside somebody placed and not yet published; they now stand beside
  // somebody Publish has told, because nobody is shown a group before that.
  // CHANGED ON PURPOSE AGAIN (November 2026): until then taking somebody out
  // of their group after Publish made them untold, and they read nothing. A
  // move now keeps somebody told, out of every group included: they keep the
  // run, with no group named, until they are placed again (the next Publish
  // tells them only if that is not the group they were told about).
  // Somebody nobody has told, in no group, still reads nothing: taken off the
  // run and put back with no group, which is coming back afresh.
  test("somebody not in a group reads nothing unless Publish told them a group, beside people who are in one", async () => {
    await press();
    await place("zach", EVERYBODY_IN_A_GROUP);
    await publishes();
    // Taken out of their groups after Publish: in no group, and still told.
    await place("zach", ["dev", "bea", "tariq"].map((uid) => ({ uid, groupId: null })));
    assert.equal((await me("amara")).length, 1);
    for (const who of ["dev", "bea", "tariq"]) {
      const entries = await me(who);
      assert.deepEqual(
        entries.map((entry) => [entry.runId, entry.membership, entry.roles, entry.groupName]),
        [[RUN.agi, "enrolled", ["learner"], null]],
        who,
      );
      assert.equal((await access(who)).canLearn, true, who);
    }
    // Taken off the run and put back with no group: nobody has told them anything since.
    const removed = await takeOff(call, "zach", routes.remove.POST, { runId: RUN.agi, uid: "tariq" });
    assert.equal(removed.status, 200, JSON.stringify(removed.body));
    await place("zach", [{ uid: "tariq", groupId: null }]);
    const seat = world.db.read(`courseEnrolments/${RUN.agi}__tariq`);
    assert.deepEqual([seat.status, seat.groupId, "allocatedEmailAt" in seat], ["active", null, false]);
    assert.deepEqual(await me("tariq"), []);
    assert.equal((await access("tariq")).canLearn, false);
  });

  // CHANGED ON PURPOSE: the reply now comes after Publish has told them.
  // CHANGED ON PURPOSE AGAIN: until then a seat stayed whatever they
  // replied, until an admin removed them. Once Publish has told somebody
  // their group, "I can’t make it" is leaving the programme, the same leave
  // as "Leave the programme": off the run at once, the group and the day
  // kept on their seat, and the reason with it. The people still in the
  // group read it as before.
  test("once somebody is in a group Publish told them about, I can’t make it takes them off the run", async () => {
    await press();
    await place("zach", [
      { uid: "amara", groupId: GROUP.thursday },
      { uid: "dev", groupId: GROUP.monday },
      { uid: "bea", groupId: GROUP.monday },
      { uid: "tariq", groupId: GROUP.monday },
    ]);
    await publishes();
    const before = await me("tariq");
    assert.deepEqual([before.length, before[0].membership, before[0].groupName], [1, "enrolled", "Monday evening"]);
    const answer = await reply("tariq", { reply: "cant-make-it", reason: { kind: "times", other: "" } });
    assert.equal(answer.status, 200, answer.body?.error);
    assert.deepEqual(await me("tariq"), []);
    const seat = world.db.read(`courseEnrolments/${RUN.agi}__tariq`);
    assert.deepEqual(
      [seat.status, seat.groupId, seat.droppedOutAt instanceof Date, seat.dropOutReason],
      ["withdrawn", GROUP.monday, true, "The times don’t work for me"],
    );
    assert.equal((await access("tariq")).canLearn, false);
    const dev = await me("dev");
    assert.deepEqual([dev.length, dev[0].membership, dev[0].groupName], [1, "enrolled", "Monday evening"]);
  });

  // CHANGED ON PURPOSE: somebody in a group reads it once Publish has
  // told them, so the people placed here are published before they are read.
  test("when the form has been destroyed: nothing until they are placed and told, and their group once they are", async () => {
    await press();
    await place("zach", [
      { uid: "dev", groupId: GROUP.monday },
      { uid: "bea", groupId: GROUP.monday },
      { uid: "tariq", groupId: GROUP.thursday },
    ]);
    for (const path of world.db.paths()) {
      const [collection, id, more] = path.split("/");
      if (more === undefined && ["admissionRounds", "admissionApplications", "admissionDecisions"].includes(collection)) {
        await world.db.collection(collection).doc(id).delete();
      }
    }
    // The rows a hand-over wrote stay on the run, and still say nothing by themselves.
    assert.equal(world.db.read(rowPath("amara")).status, "accepted");
    assert.deepEqual(await me("amara"), []);
    // Placed and not told: nothing either.
    assert.deepEqual(await me("dev"), []);
    // And the board can still place the rest, and Publish still tells them.
    await place("zach", [{ uid: "amara", groupId: GROUP.thursday }]);
    await publishes();
    const [placed] = await me("dev");
    assert.deepEqual([placed.membership, placed.groupName], ["enrolled", "Monday evening"]);
    assert.equal((await me("amara"))[0].groupName, "Thursday morning");
  });
});
