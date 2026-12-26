/**
 * AN INTAKE'S MESSAGES TAB, THROUGH THE COURSE HUB: "New update" and the
 * updates posted on the run the intake names, for an intake of a term whose
 * courses each take their own applications, and the updates route the tab
 * sends, asked on that run as every kind of reader.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is `tests/lib/intakeHubWorld.mjs`: the Weeks tab's
 * (`tests/lib/weeksTabWorld.mjs`: Autumn's AGI Strategy programme names its
 * run, Claudia leads it) with Spring 2027 beside it (`termDoc` in
 * `tests/lib/perCourseTermWorld.mjs`): the AGI Strategy
 * intake names the AGI course's Spring run, Tess leads it and Lloyd reviews
 * it, and the term's other intake is Nadia's, on a course and run of its own.
 * On the Spring run there are two groups:
 *
 *  - Spring Tuesdays, which Fern facilitates: Mo and Gwen, told their group;
 *    Keira, placed and not told yet; Milo, who left the run; and Noor, whom
 *    staff took off it.
 *  - Spring Thursdays, which Kai facilitates: Paula and Lena, told.
 *
 * And Pia, accepted onto the intake and in no group. So an update to
 * everyone on the intake reaches Mo, Gwen, Paula and Lena; to Spring Tuesdays,
 * Mo and Gwen; to the facilitators, Fern and Kai. Nobody else, on any run.
 *
 * Held:
 *
 *  1. The tab opens for an admin and the intake's lead, through the hub's
 *     loader for a term of either kind (`loadHubProgrammeRun`), with the
 *     composer's audiences counted from the intake's run; the intake's
 *     reviewer is told the tab is the lead's; the lead of the term's other
 *     intake and the lead of an Autumn programme are shown there is no
 *     programme here; everybody else is sent away by the admissions pages'
 *     gate. "Write in Messages" is not drawn for an intake: Messages starts
 *     from a combined form only, and what an intake's lead meets there is
 *     held too.
 *  2. Every way the tab's composer posts, on the intake's run, as every kind
 *     of reader: who it emails, exactly, and that the number on the button is
 *     that number; nothing to anybody who left, was taken off, is not told
 *     yet or is in no group; a facilitator of one group posts to theirs and
 *     to no other; everybody else refused before anything is written or
 *     sent; a view-as session refused every write first.
 *  3. What the press writes lands on the intake's run, and nothing of
 *     Autumn's changes; a count that is no longer true is refused whole.
 *  4. Four more states (`fourMoreStates`, made by the product's own writers
 *     where one can make them here): a facilitator who also takes part is
 *     emailed once on each audience they are in; the facilitator of an
 *     archived group, somebody given a session to cover and a track lead are
 *     in no audience; the track lead posts as on an Autumn run, and the other
 *     two post nothing.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import {
  AGI,
  INTAKE,
  INTAKE_PATH,
  INTAKE_TWO,
  NOW,
  PERSONAS,
  PROGRAMME_PATH,
  ROUND,
  RUN,
  RUN_TWO,
  SPRING,
  TERM,
  THURSDAYS,
  TUESDAYS,
  FRIDAYS,
  findElements as find,
  fourMoreStates,
  intakeHubSeed as intakeSeed,
} from "./lib/intakeHubWorld.mjs";
import { makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__messagesIntake");
const { world, draw, tabsPage, call, courseRoute, loadTs } = w;

const MessagesTab = await tabsPage("messages", "page.tsx");
const MessagesPage = (await loadTs(join("app", "(app)", "messages", "page.tsx"))).default;
const updates = await courseRoute("runs", "[runId]", "updates");
const { postButtonWords } = await loadTs(join("lib", "courses", "updates", "words.ts"));
const { PAGE_WORDS, OPEN_IN_MESSAGES, messagesHrefFor } = await loadTs(join("lib", "messages", "words.ts"));
const { messageWriterOf } = await loadTs(join("lib", "messages", "writers.ts"));
const { postTargetsOf } = await loadTs(join("lib", "messages", "posting.ts"));
const { tagId } = await loadTs(join("lib", "audience", "tags.ts"));

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset(intakeSeed());
  // Nadia is named on the term, so the admissions pages' gate admits Nadia as it does the other leads.
  world.db.poke("users/nadia", { admissionsReviewer: true });
});

const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));
/** One request to a course route, as `who`. */
const ask = (who, handler, params, { body, viewAs = false } = {}) => call(who, handler, params, { body, course: true, viewAs });
const addresses = (uids) => uids.map((uid) => `${uid}@example.com`).sort();
const mailedTo = () => world.mail.map((message) => message.to).sort();

/** The audiences the composer is handed on the intake's tab, as `who` reads it. */
async function composerAudiences(who) {
  const page = await draw(who, MessagesTab, { roundId: TERM, programmeId: INTAKE });
  const [composer] = find(page.element, "UpdateComposer");
  assert.ok(composer, `${who}: no composer`);
  assert.equal(composer.props.runId, SPRING, `${who}: the composer posts on the intake's run`);
  return composer.props.audiences;
}

// ---------------------------------------------------------------------------
// 1. The tab
// ---------------------------------------------------------------------------

describe("1. the Messages tab, for an intake", () => {
  for (const who of ["tess", "zach"]) {
    test(`${who === "zach" ? "an admin" : "the intake's lead"}: the composer, counted from the intake's run, and nothing written`, async () => {
      const before = everything();
      const page = await draw(who, MessagesTab, { roundId: TERM, programmeId: INTAKE });
      assert.equal(page.to, null);
      const [composer] = find(page.element, "UpdateComposer");
      assert.equal(composer.props.runId, SPRING);
      // Spring's groups in the order every tab lists them, Tuesday first; told
      // places only, and the email to everybody told: neither Milo, who left,
      // nor Noor, taken off, nor Pia, in no group, is anywhere.
      assert.deepEqual(
        composer.props.audiences.map((audience) => [audience.key, audience.label, audience.emails]),
        [
          ["everyone", "Everyone on AGI Strategy (4)", 4],
          [`group:${TUESDAYS}`, "Spring Tuesdays (2)", 2],
          [`group:${THURSDAYS}`, "Spring Thursdays (2)", 2],
          ["facilitators", "The facilitators (2)", 2],
        ],
      );
      // Keira is placed and not told: said under To, and in no number.
      assert.deepEqual(
        composer.props.audiences.map((audience) => [audience.key, audience.notYetTold !== null]),
        [["everyone", true], [`group:${TUESDAYS}`, true], [`group:${THURSDAYS}`, false], ["facilitators", false]],
      );
      assert.ok(page.text.includes("New update"), page.text);
      assert.ok(page.text.includes("Emails 4 people"), page.text);
      assert.ok(page.text.includes("Post and email 4 people"), page.text);
      const [list] = find(page.element, "StaffUpdatesSection");
      assert.deepEqual(list.props.updates, [], "no update is on the intake's run yet");
      // No way into Autumn's programme, and no address on the page.
      assert.ok(!page.html.includes(PROGRAMME_PATH), "a link into Autumn's programme");
      assert.ok(!page.html.includes("@example.com"), "an address reached the page");
      // Nor the props handed to the composer and the list, which travel to the browser whole.
      const handed = JSON.stringify(page.element, (key, value) => (typeof value === "function" ? undefined : value));
      assert.ok(handed.includes(`"runId":"${SPRING}"`), "the components' props were not read");
      assert.ok(!handed.includes("@example.com"), "an address was handed to a component");
      // Messages starts from a combined form only: the way to it is not drawn for an intake.
      assert.ok(!page.text.includes(OPEN_IN_MESSAGES.link), `${who}: "Write in Messages" is drawn for an intake`);
      assert.ok(!page.html.includes("/messages?for="), who);
      assert.equal(everything(), before, "drawing the tab writes nothing");
    });
  }

  test("an update posted through the tab is listed on it, with who it was to and what its email did", async () => {
    const audiences = await composerAudiences("tess");
    const group = audiences.find((audience) => audience.key === `group:${TUESDAYS}`);
    const posted = await ask("tess", updates.POST, { runId: SPRING }, {
      body: { to: "group", groupId: TUESDAYS, title: "Room for week 1", message: "We meet in the room on the board.", email: true, emailCount: group.emails },
    });
    assert.equal(posted.status, 200, JSON.stringify(posted.body));
    for (const who of ["tess", "zach"]) {
      const page = await draw(who, MessagesTab, { roundId: TERM, programmeId: INTAKE });
      const [list] = find(page.element, "StaffUpdatesSection");
      assert.deepEqual(
        list.props.updates.map((update) => [update.title, update.meta]),
        [["Room for week 1", "Tess → Spring Tuesdays · Tue 17 Nov · Emailed to 2"]],
        who,
      );
    }
    // Autumn's tab lists none of Spring's.
    const autumn = await draw("claudia", MessagesTab, { roundId: ROUND, programmeId: AGI });
    assert.ok(!autumn.text.includes("Room for week 1"));
  });

  test("everybody else is answered as on an Autumn programme, and nothing is written", async () => {
    const before = everything();
    for (const [who, what] of PERSONAS) {
      if (who === "zach" || who === "tess") continue;
      const page = await draw(who, MessagesTab, { roundId: TERM, programmeId: INTAKE });
      if (who === "lloyd") {
        assert.match(page.text, /Only the programme’s lead and admins can open Messages/, what);
        assert.equal(find(page.element, "UpdateComposer").length, 0, what);
      } else if (who === "nadia" || who === "claudia") {
        assert.match(page.text, /There is no programme here/, what);
        assert.equal(find(page.element, "UpdateComposer").length, 0, what);
      } else {
        assert.equal(page.to, "/dashboard", what);
      }
    }
    assert.equal(everything(), before);
  });

  test("Autumn's tab is drawn for its own lead as before, and the intake's lead is shown no programme there", async () => {
    const autumn = await draw("claudia", MessagesTab, { roundId: ROUND, programmeId: AGI });
    assert.equal(autumn.to, null);
    const [composer] = find(autumn.element, "UpdateComposer");
    assert.equal(composer.props.runId, RUN.agi);
    assert.ok(!composer.props.audiences.some((audience) => audience.label.includes("Spring")), "a Spring group on Autumn's tab");
    assert.match((await draw("tess", MessagesTab, { roundId: ROUND, programmeId: AGI })).text, /There is no programme here/);
  });

  test("what an intake's lead meets in Messages: no tag of the intake to start from, and nothing to write to unless they run a combined form's programme", async () => {
    const everyone = tagId({ kind: "programme", roundId: TERM, programmeId: INTAKE, part: "everyone" });
    // Nadia leads the term's other intake and nothing on Autumn: Messages is not for Nadia yet.
    world.course = true;
    const nadia = await messageWriterOf(world.courseDb, w.sessionFor("nadia"), NOW);
    const tess = await messageWriterOf(world.courseDb, w.sessionFor("tess"), NOW);
    const zach = await messageWriterOf(world.courseDb, w.sessionFor("zach"), NOW);
    world.course = false;
    assert.equal(nadia, null);
    const page = await draw("nadia", MessagesPage, {}, { searchParams: { for: everyone } });
    assert.ok(page.text.includes(PAGE_WORDS.notForYou), page.text);
    // Tess leads programmes on Autumn's form, so Tess writes there; an admin writes to anybody. Neither is offered the intake.
    for (const writer of [tess, zach]) {
      assert.ok(writer !== null);
      assert.ok(!postTargetsOf(writer).some((target) => target.tagId === everyone || target.runId === SPRING));
    }
    // The address the tab would link to, were the link drawn, starts the composer with nothing.
    assert.equal(messagesHrefFor(everyone), `/messages?for=${encodeURIComponent(everyone)}`);
  });
});

// ---------------------------------------------------------------------------
// 2. Every way the tab's composer posts, on the intake's run
// ---------------------------------------------------------------------------

/** Who each post emails, by who presses it: the writer is never one. */
const EVERYONE = ["mo", "gwen", "paula", "lena"];
const TUESDAYS_PEOPLE = ["mo", "gwen"];
const THURSDAYS_PEOPLE = ["paula", "lena"];
const FACILITATORS = ["fern", "kai"];
const without = (uids, who) => uids.filter((uid) => uid !== who);

const update = (over) => ({ title: "Week 1 is ready", message: "Read the two pieces before Tuesday.", ...over });

/**
 * Every way the tab's composer posts (`UpdateComposer`, `POST
 * /api/courses/runs/[runId]/updates`), with who it is posted by and, for each
 * of them, exactly who it emails. `body(who)` is what the composer sends for
 * that writer: the number on its button is the count made for them.
 */
const ROWS = [
  {
    label: "to everyone on the intake, emailed",
    key: "everyone",
    through: ["zach", "tess"],
    body: (n) => update({ to: "everyone", email: true, emailCount: n }),
    emails: (who) => without(EVERYONE, who),
  },
  {
    label: "to Spring Tuesdays, emailed",
    key: `group:${TUESDAYS}`,
    through: ["zach", "tess", "fern"],
    body: (n) => update({ to: "group", groupId: TUESDAYS, email: true, emailCount: n }),
    emails: (who) => without(TUESDAYS_PEOPLE, who),
  },
  {
    label: "to Spring Thursdays, emailed",
    key: `group:${THURSDAYS}`,
    through: ["zach", "tess", "kai"],
    body: (n) => update({ to: "group", groupId: THURSDAYS, email: true, emailCount: n }),
    emails: (who) => without(THURSDAYS_PEOPLE, who),
  },
  {
    label: "to the facilitators, emailed",
    key: "facilitators",
    through: ["zach", "tess"],
    body: (n) => update({ to: "facilitators", email: true, emailCount: n }),
    emails: (who) => without(FACILITATORS, who),
  },
  {
    label: "to everyone, posted without an email",
    key: "everyone",
    through: ["zach", "tess"],
    body: () => update({ to: "everyone", email: false }),
    emails: () => [],
  },
  {
    label: "Send a test to me",
    key: "everyone",
    through: ["zach", "tess"],
    body: () => update({ to: "everyone", test: true }),
    // A test reaches the presser alone, and posts nothing.
    emails: (who) => [who],
    posts: false,
  },
];

/** The count the composer puts on the button for `who`, for this row's audience: zach's for somebody it does not draw for. */
async function buttonCount(row, who) {
  const reader = ["zach", "tess"].includes(who) ? who : "zach";
  const audiences = await composerAudiences(reader);
  return audiences.find((audience) => audience.key === row.key)?.emails ?? 0;
}

describe("2. every way the tab posts, on the intake's run", () => {
  test("the tab's numbers, read by each of its readers, are exactly the people each post would email", async () => {
    for (const who of ["zach", "tess"]) {
      const audiences = await composerAudiences(who);
      for (const row of ROWS.filter((each) => each.posts !== false && each.body(0).email)) {
        const audience = audiences.find((each) => each.key === row.key);
        assert.equal(audience.emails, row.emails(who).length, `${who}: ${row.label}`);
        assert.equal(postButtonWords(true, audience.emails), `Post and email ${audience.emails === 1 ? "1 person" : `${audience.emails} people`}`);
      }
    }
  });

  for (const row of ROWS) {
    test(`${row.label}: done for ${row.through.join(", ")}, emailing exactly who it says; refused for everybody else, who changes nothing`, async () => {
      for (const [who, what] of PERSONAS) {
        w.reset(intakeSeed());
        world.db.poke("users/nadia", { admissionsReviewer: true });
        // A facilitator's own count is made for them, as their group page's composer makes it.
        const n = row.through.includes(who) ? row.emails(who).length : await buttonCount(row, who);
        if (["zach", "tess"].includes(who) && row.posts !== false && row.body(0).email) {
          assert.equal(await buttonCount(row, who), n, `${what}: the number on the button`);
        }
        world.mail.length = 0;
        const before = everything();
        const answer = await ask(who, updates.POST, { runId: SPRING }, { body: row.body(n) });
        if (row.through.includes(who)) {
          assert.equal(answer.status, 200, `${what}: ${JSON.stringify(answer.body)}`);
          assert.deepEqual(mailedTo(), addresses(row.emails(who)), `${what}: who was emailed`);
          if (row.body(n).email) assert.equal(world.mail.length, n, `${what}: the number on the button is the number emailed`);
          const stored = world.db.paths().filter((path) => path.startsWith("courseUpdates/"));
          assert.equal(stored.length, row.posts === false ? 0 : 1, what);
        } else {
          assert.equal(answer.status, who === null ? 401 : 403, `${what}: ${JSON.stringify(answer.body)}`);
          assert.equal(everything(), before, `${what}: a refusal wrote something`);
          assert.equal(world.mail.length, 0, `${what}: a refusal emailed somebody`);
        }
      }
    });
  }

  test("a facilitator writes to their own group and to no other, nor to everyone, nor to the facilitators", async () => {
    for (const [who, own, other] of [
      ["fern", TUESDAYS, THURSDAYS],
      ["kai", THURSDAYS, TUESDAYS],
    ]) {
      const before = everything();
      for (const body of [
        update({ to: "group", groupId: other, email: true, emailCount: 2 }),
        update({ to: "group", groupId: other, email: false }),
        update({ to: "everyone", email: true, emailCount: 4 }),
        update({ to: "facilitators", email: true, emailCount: 1 }),
      ]) {
        const answer = await ask(who, updates.POST, { runId: SPRING }, { body });
        assert.deepEqual([answer.status, answer.body.error], [403, "You can write to your own group only."], `${who}: ${JSON.stringify(body)}`);
      }
      assert.equal(everything(), before, who);
      assert.equal(world.mail.length, 0, who);
      const mine = await ask(who, updates.POST, { runId: SPRING }, { body: update({ to: "group", groupId: own, email: true, emailCount: 2 }) });
      assert.equal(mine.status, 200, `${who}: ${JSON.stringify(mine.body)}`);
      world.mail.length = 0;
    }
  });

  test("reading the updates: the intake's staff and its told people, nobody else", async () => {
    const posted = await ask("tess", updates.POST, { runId: SPRING }, { body: update({ to: "everyone", email: false }) });
    assert.equal(posted.status, 200, JSON.stringify(posted.body));
    const reads = ["zach", "tess", "fern", "kai", "mo"];
    const before = everything();
    for (const [who, what] of PERSONAS) {
      const answer = await ask(who, updates.GET, { runId: SPRING });
      if (reads.includes(who)) {
        assert.equal(answer.status, 200, `${what}: ${JSON.stringify(answer.body)}`);
        assert.deepEqual(answer.body.updates.map((each) => [each.title, each.toWords]), [["Week 1 is ready", "to everyone on AGI Strategy"]], what);
      } else {
        assert.equal(answer.status, who === null ? 401 : 403, `${what}: ${JSON.stringify(answer.body)}`);
      }
    }
    assert.equal(everything(), before);
  });

  test("a view-as session is refused every post first: nothing written, nobody emailed", async () => {
    for (const row of ROWS) {
      const n = row.emails("zach").length;
      const before = everything();
      const answer = await ask("zach", updates.POST, { runId: SPRING }, { body: row.body(n), viewAs: true });
      assert.equal(answer.status, 403, row.label);
      assert.equal(everything(), before, row.label);
      assert.equal(world.mail.length, 0, row.label);
    }
  });
});

// ---------------------------------------------------------------------------
// 3. What a post writes, and a count that is no longer true
// ---------------------------------------------------------------------------

describe("3. what the intake's lead posts lands on the intake's run, and nothing of Autumn's changes", () => {
  test("the update is the intake's run's, and every other write is a send counter", async () => {
    const before = new Map(world.db.paths().map((path) => [path, JSON.stringify(world.db.read(path))]));
    const answer = await ask("tess", updates.POST, { runId: SPRING }, { body: update({ to: "everyone", email: true, emailCount: 4 }) });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    const changed = world.db.paths().filter((path) => before.get(path) !== JSON.stringify(world.db.read(path)));
    const stored = changed.filter((path) => path.startsWith("courseUpdates/"));
    assert.equal(stored.length, 1);
    const doc = world.db.read(stored[0]);
    assert.deepEqual([doc.runId, doc.to, doc.groupId, doc.authorUid], [SPRING, "everyone", null, "tess"]);
    assert.deepEqual(doc.email && [doc.email.planned, doc.email.sent, doc.email.settled], [4, 4, true]);
    // Everything else written is the notice lane's counters, keyed by the intake's run.
    const rest = changed.filter((path) => !path.startsWith("courseUpdates/"));
    assert.ok(rest.length > 0 && rest.every((path) => path.startsWith("courseNudges/emailrate__")), rest.join(", "));
    assert.ok(rest.every((path) => path.includes(SPRING)), rest.join(", "));
    // Nothing of Autumn's: no Autumn person is emailed, and no Autumn document changed.
    assert.deepEqual(mailedTo(), addresses(EVERYONE));
    assert.ok(changed.every((path) => !path.includes(RUN.agi)), changed.join(", "));
  });

  test("somebody who leaves after the button was drawn: the press is refused whole with the new number, and nothing is written or sent", async () => {
    const audiences = await composerAudiences("tess");
    const drawn = audiences.find((audience) => audience.key === "everyone").emails;
    assert.equal(drawn, 4);
    world.db.poke(`courseEnrolments/${SPRING}__gwen`, { status: "withdrawn" });
    const before = everything();
    const answer = await ask("tess", updates.POST, { runId: SPRING }, { body: update({ to: "everyone", email: true, emailCount: drawn }) });
    assert.equal(answer.status, 409, JSON.stringify(answer.body));
    assert.equal(answer.body.emails, 3);
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
    // The press with the new number reaches the three still on the run.
    const again = await ask("tess", updates.POST, { runId: SPRING }, { body: update({ to: "everyone", email: true, emailCount: 3 }) });
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.deepEqual(mailedTo(), addresses(["mo", "paula", "lena"]));
  });

  test("the lead of an Autumn programme cannot post on the intake's run, nor the intake's lead on Autumn's", async () => {
    const before = everything();
    assert.equal((await ask("claudia", updates.POST, { runId: SPRING }, { body: update({ to: "everyone", email: false }) })).status, 403);
    assert.equal((await ask("tess", updates.POST, { runId: RUN.agi }, { body: update({ to: "everyone", email: false }) })).status, 403);
    assert.equal((await ask("nadia", updates.POST, { runId: SPRING }, { body: update({ to: "everyone", email: false }) })).status, 403);
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("the other intake's run is Nadia's to post on, and its tab shows nothing of Tess's intake", async () => {
    const page = await draw("nadia", MessagesTab, { roundId: TERM, programmeId: INTAKE_TWO });
    assert.equal(page.to, null);
    const [composer] = find(page.element, "UpdateComposer");
    assert.equal(composer.props.runId, RUN_TWO);
    assert.deepEqual(
      composer.props.audiences.map((audience) => [audience.key, audience.label, audience.emails]),
      [
        ["everyone", "Everyone on Alignment Research (0)", 0],
        ["facilitators", "The facilitators (0)", 0],
      ],
      "a run with no groups and no told places: nobody to email",
    );
    assert.ok(page.text.includes("Nobody to email yet"), page.text);
    assert.ok(!page.html.includes(INTAKE_PATH));
  });
});

// ---------------------------------------------------------------------------
// 4. Four more states of somebody on the intake's run
// ---------------------------------------------------------------------------

describe("4. a facilitator who also takes part, the facilitator of an archived group, a session's cover and a track lead", () => {
  test("who each audience emails: the facilitator who takes part once on each audience they are in, and never the other three; the number on the button is the number emailed", async () => {
    await fourMoreStates(w, (ms) => mock.timers.setTime(ms));
    const audiences = await composerAudiences("tess");
    // The archived group is not offered, and the counts take in Kai's place in Spring Tuesdays.
    assert.deepEqual(
      audiences.map((audience) => [audience.key, audience.label, audience.emails]),
      [
        ["everyone", "Everyone on AGI Strategy (5)", 5],
        [`group:${TUESDAYS}`, "Spring Tuesdays (3)", 3],
        [`group:${THURSDAYS}`, "Spring Thursdays (2)", 2],
        ["facilitators", "The facilitators (2)", 2],
      ],
    );
    for (const [key, body, emailed] of [
      ["everyone", update({ to: "everyone" }), ["mo", "gwen", "paula", "lena", "kai"]],
      [`group:${TUESDAYS}`, update({ to: "group", groupId: TUESDAYS }), ["mo", "gwen", "kai"]],
      [`group:${THURSDAYS}`, update({ to: "group", groupId: THURSDAYS }), ["paula", "lena"]],
      ["facilitators", update({ to: "facilitators" }), ["fern", "kai"]],
    ]) {
      world.mail.length = 0;
      const n = audiences.find((audience) => audience.key === key).emails;
      const answer = await ask("tess", updates.POST, { runId: SPRING }, { body: { ...body, email: true, emailCount: n } });
      assert.equal(answer.status, 200, `${key}: ${JSON.stringify(answer.body)}`);
      assert.deepEqual(mailedTo(), addresses(emailed), key);
      assert.equal(world.mail.length, n, `${key}: the number on the button`);
    }
  });

  test("who may post: the track lead to any audience, as on an Autumn run; the archived group's facilitator and the cover nothing; the facilitator who takes part to their own group alone", async () => {
    await fourMoreStates(w, (ms) => mock.timers.setTime(ms));
    const before = everything();
    for (const [who, body, why] of [
      ["tomas", update({ to: "group", groupId: FRIDAYS, email: false }), "Forbidden"],
      ["tomas", update({ to: "everyone", email: false }), "Forbidden"],
      ["iris", update({ to: "group", groupId: TUESDAYS, email: false }), "Forbidden"],
      ["iris", update({ to: "everyone", email: false }), "Forbidden"],
      // Kai takes part in Spring Tuesdays and facilitates Spring Thursdays.
      ["kai", update({ to: "group", groupId: TUESDAYS, email: false }), "You can write to your own group only."],
      ["kai", update({ to: "everyone", email: false }), "You can write to your own group only."],
    ]) {
      const answer = await ask(who, updates.POST, { runId: SPRING }, { body });
      assert.deepEqual([answer.status, answer.body.error], [403, why], `${who}: ${JSON.stringify(body)}`);
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
    // The track lead posts to everyone and the email reaches the run's told people, never the track lead.
    const posted = await ask("rhea", updates.POST, { runId: SPRING }, { body: update({ to: "everyone", email: true, emailCount: 5 }) });
    assert.equal(posted.status, 200, JSON.stringify(posted.body));
    assert.deepEqual(mailedTo(), addresses(["mo", "gwen", "paula", "lena", "kai"]));
    // And Kai posts to Spring Thursdays, never emailing themselves.
    world.mail.length = 0;
    const own = await ask("kai", updates.POST, { runId: SPRING }, { body: update({ to: "group", groupId: THURSDAYS, email: true, emailCount: 2 }) });
    assert.equal(own.status, 200, JSON.stringify(own.body));
    assert.deepEqual(mailedTo(), addresses(["paula", "lena"]));
  });

  test("who reads the updates: the track lead and the facilitator who takes part, never the archived group's facilitator or the cover", async () => {
    await fourMoreStates(w, (ms) => mock.timers.setTime(ms));
    const posted = await ask("tess", updates.POST, { runId: SPRING }, { body: update({ to: "everyone", email: false }) });
    assert.equal(posted.status, 200, JSON.stringify(posted.body));
    for (const [who, status] of [
      ["rhea", 200],
      ["kai", 200],
      ["tomas", 403],
      ["iris", 403],
    ]) {
      assert.equal((await ask(who, updates.GET, { runId: SPRING })).status, status, who);
    }
  });
});
