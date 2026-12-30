/**
 * Who a group's people are named to, while somebody asked to accept the group
 * has not.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * A told seat whose owner Send groups asked to accept their group
 * (`groupReplyBy`) and who has not (`groupAcceptedAt`) is named to staff of
 * the intake alone (admins, and the course's lead): never to the group's
 * facilitators, co-facilitators or other members. One rule says it,
 * `placementIsNamedTo` (and `placementWasNamedIn`, for a group somebody has
 * left); `tests/course-hub-group-published-readers.test.mjs` holds every
 * reader to it. This file runs the readers that matter most: the
 * facilitators' group page and Home (one lister), the facilitator's cut of a
 * group's page, the register, Remind, and a staff move's emails, as a
 * facilitator, the lead and an admin, with somebody waiting, somebody who
 * accepted and somebody who declined, and again once the waiting one
 * accepts. The seats are poked as Send groups writes them: the rule reads
 * the seat alone, so a combined form's world carries it.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { B, NOW, RUN, makeFacilitatorWeekWorld } from "./lib/facilitatorWeekWorld.mjs";
import { D } from "./lib/hubAttendanceWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeFacilitatorWeekWorld("__groupAnswerNamed");
const R = {
  remind: await w.courseRoute("groups", "[groupId]", "remind"),
  register: await w.courseRoute("groups", "[groupId]", "attendance"),
  exercises: await w.courseRoute("groups", "[groupId]", "exercises"),
};
const rule = await w.loadTs(join("lib", "firestore", "courseEnrolments.ts"));
const facilitatorGroup = await w.loadTs(join("lib", "courses", "facilitatorGroup.ts"));
const groupPage = await w.loadTs(join("lib", "courses", "groupPage", "load.ts"));
const words = await w.loadTs(join("lib", "courses", "facilitatorPageWords.ts"));
const move = await w.loadTs(join("lib", "courses", "staffMove", "plan.ts"));
const { normalizeCourseRun } = await w.loadTs(join("lib", "firestore", "courses.ts"));
const { normalizeCourseGroup } = await w.loadTs(join("lib", "firestore", "courseGroups.ts"));

const read = (path) => w.world.db.read(path);
const seatPath = (uid) => `courseEnrolments/${RUN.agi}__${uid}`;
const ACCEPTED = new Date("2026-11-12T10:00:00Z");
const LEFT = new Date("2026-11-13T10:00:00Z");

/** Group B: Chloe asked and waiting, Kofi asked and accepted, Farah asked and declined. */
function fresh() {
  w.reset();
  w.world.db.poke(seatPath("chloe"), { groupReplyBy: "2026-11-30" });
  w.world.db.poke(seatPath("kofi"), { groupReplyBy: "2026-11-30", groupAcceptedAt: ACCEPTED, groupAcceptedGroupId: B });
  w.world.db.poke(seatPath("farah"), { groupReplyBy: "2026-11-30", status: "withdrawn", droppedOutAt: LEFT });
}

const runDoc = () => normalizeCourseRun(RUN.agi, read(`courseRuns/${RUN.agi}`));
const groupDoc = (id) => normalizeCourseGroup(id, read(`courseGroups/${id}`));
const modelAs = (who, viewer) => facilitatorGroup.loadFacilitatorGroup(w.world.db, runDoc(), groupDoc(B), { ...viewer, actor: w.sessionFor(who) }, new Date());
const uidsOf = (rows) => rows.map((row) => row.uid).sort();

async function registerAs(who, week = 3) {
  w.world.user = w.sessionFor(who);
  w.world.course = true;
  try {
    const response = await R.register.GET(new Request(`https://naisi.invalid/api?week=${week}`), { params: Promise.resolve({ groupId: B }) });
    return { status: response.status, body: await response.json() };
  } finally {
    w.world.course = false;
  }
}

describe("the one rule", () => {
  test("an asked seat that has not accepted is named to staff alone; accepted, never asked or staff, as anybody", () => {
    const asked = { groupReplyBy: "2026-11-30" };
    assert.equal(rule.placementIsNamedTo(asked, { staff: false }), false);
    assert.equal(rule.placementIsNamedTo(asked, { staff: true }), true);
    assert.equal(rule.placementIsNamedTo({ ...asked, groupAcceptedAt: ACCEPTED }, { staff: false }), true);
    assert.equal(rule.placementIsNamedTo({}, { staff: false }), true, "a seat never asked, as on a combined form's course");
  });

  test("a group somebody left: named there if never asked, or accepted by anything but the move out of it", () => {
    assert.equal(rule.placementWasNamedIn({}, B, null), true);
    assert.equal(rule.placementWasNamedIn({ groupReplyBy: "2026-11-30" }, B, null), false, "asked, never accepted");
    assert.equal(rule.placementWasNamedIn({ groupReplyBy: "2026-11-30", groupAcceptedAt: ACCEPTED, groupAcceptedGroupId: B }, B, null), true);
    assert.equal(rule.placementWasNamedIn({ groupReplyBy: "2026-11-30", groupAcceptedAt: ACCEPTED, groupAcceptedGroupId: D }, B, B), false, "moved to the group they asked for, out of this one");
    // CHANGED ON PURPOSE: whether an acceptance of another group came before they left this one is read off the seat
    // (`leftGroupAt`: here the told moment, while this is the group they were told about); with nothing on the seat to
    // say when they left, they are not named there.
    const toldHereLater = { role: "learner", groupId: "elsewhere", toldGroupId: B, allocatedEmailAt: new Date(ACCEPTED.getTime() + 86_400_000) };
    assert.equal(
      rule.placementWasNamedIn({ ...toldHereLater, groupReplyBy: "2026-11-30", groupAcceptedAt: ACCEPTED, groupAcceptedGroupId: D }, B, null, null),
      true,
      "accepted another group, then moved here and told, and on by staff",
    );
    assert.equal(
      rule.placementWasNamedIn({ groupReplyBy: "2026-11-30", groupAcceptedAt: ACCEPTED, groupAcceptedGroupId: D }, B, null, null),
      false,
      "accepted another group, and nothing says when they left this one",
    );
  });

  test("the count line: singular, plural, and nothing for nobody", () => {
    assert.equal(words.notAnsweredYetLine(1), "1 more has been asked and hasn’t answered yet.");
    assert.equal(words.notAnsweredYetLine(2), "2 more have been asked and haven’t answered yet.");
    assert.equal(words.notAnsweredYetLine(0), "");
  });
});

describe("the readers, as each kind of reader", () => {
  test("the facilitators' group page and Home: the waiting one is counted, not named; the declined one is never there", async () => {
    fresh();
    const before = await modelAs("rahul", { isAdmin: false });
    // Rahul facilitates the group and holds a place in it: one of its people, as always.
    assert.deepEqual(uidsOf(before.people), ["kofi", "rahul"]);
    assert.ok(!before.leavers.some((row) => row.uid === "farah"), "somebody who declined never left, to the facilitators");
    assert.equal(before.notAnsweredYet, 1);
    assert.equal(before.expected, 2);
    assert.ok(!before.leftRecently.some((row) => row.uid === "farah"));
    // An admin, and the lead's door (staff of the intake), see everybody as before.
    for (const viewer of [{ isAdmin: true }, { isAdmin: false, staff: true }]) {
      const staff = await modelAs(viewer.isAdmin ? "zach" : "claudia", viewer);
      assert.deepEqual(uidsOf(staff.people), ["chloe", "kofi", "rahul"]);
      assert.equal(staff.notAnsweredYet, 0);
    }
    // Once Chloe accepts, she is named like anybody, and nobody is waiting.
    w.world.db.poke(seatPath("chloe"), { groupAcceptedAt: ACCEPTED, groupAcceptedGroupId: B });
    const after = await modelAs("rahul", { isAdmin: false });
    assert.deepEqual(uidsOf(after.people), ["chloe", "kofi", "rahul"]);
    assert.equal(after.notAnsweredYet, 0);
  });

  test("the facilitator's cut of the group's page counts only the people named; the lead's counts everybody", async () => {
    fresh();
    const facilitator = await groupPage.loadGroupPage(w.world.db, { run: runDoc(), group: groupDoc(B), viewer: "facilitator", viewerUid: "rahul", now: new Date(), week: 3 });
    const lead = await groupPage.loadGroupPage(w.world.db, { run: runDoc(), group: groupDoc(B), viewer: "lead", viewerUid: "claudia", now: new Date(), week: 3 });
    assert.ok(!facilitator.work.rows.some((row) => row.uid === "chloe"));
    assert.ok(lead.work.rows.some((row) => row.uid === "chloe"));
  });

  test("the register: a facilitator can neither see nor mark the waiting one; the lead can", async () => {
    fresh();
    const rahul = await registerAs("rahul");
    assert.equal(rahul.status, 200, JSON.stringify(rahul.body));
    assert.ok(!rahul.body.members.some((member) => member.uid === "chloe"));
    assert.ok(rahul.body.members.some((member) => member.uid === "kofi"));
    const claudia = await registerAs("claudia");
    assert.equal(claudia.status, 200, JSON.stringify(claudia.body));
    assert.ok(claudia.body.members.some((member) => member.uid === "chloe"));
  });

  test("the review queue's answer: a facilitator gets how many are asked and not answered, never who; with everybody asked, no rows and the count; an admin gets everybody and no count", async () => {
    fresh();
    const queueAs = async (who, week = 1) => {
      w.world.user = w.sessionFor(who);
      w.world.course = true;
      try {
        const response = await R.exercises.GET(new Request(`https://naisi.invalid/api?week=${week}`), { params: Promise.resolve({ groupId: B }) });
        return { status: response.status, body: await response.json() };
      } finally {
        w.world.course = false;
      }
    };
    const rahul = await queueAs("rahul");
    assert.equal(rahul.status, 200, JSON.stringify(rahul.body));
    assert.equal(rahul.body.notAnsweredYet, 1, "Chloe, asked and waiting");
    assert.ok(!rahul.body.rows.some((row) => row.uid === "chloe"));
    assert.ok(rahul.body.rows.some((row) => row.uid === "kofi"));
    assert.doesNotMatch(JSON.stringify(rahul.body), /chloe|Chloe|Nguyen/);
    // Kofi asked and waiting too: nobody in the group is a row the facilitator reviews (their own work never is).
    w.world.db.poke(seatPath("kofi"), { groupAcceptedAt: null, groupAcceptedGroupId: null });
    const everybody = await queueAs("rahul");
    assert.equal(everybody.status, 200, JSON.stringify(everybody.body));
    assert.deepEqual(everybody.body.rows.map((row) => row.uid), []);
    assert.equal(everybody.body.notAnsweredYet, 2);
    assert.equal(everybody.body.notYetTold, false, "they were told their group: the names-to-come sentence would be untrue");
    const zach = await queueAs("zach");
    assert.equal(zach.status, 200, JSON.stringify(zach.body));
    assert.equal("notAnsweredYet" in zach.body, false, "an admin is counted nobody");
    assert.ok(zach.body.rows.some((row) => row.uid === "chloe") && zach.body.rows.some((row) => row.uid === "kofi"));
  });

  test("Remind as a facilitator neither names nor reaches the waiting one, whatever it answers", async () => {
    fresh();
    const shown = await w.call("rahul", R.remind.POST, { groupId: B }, { body: { week: 3, preview: true }, course: true });
    assert.notEqual(shown.status, 500, JSON.stringify(shown.body));
    assert.doesNotMatch(JSON.stringify(shown.body), /chloe|Chloe|Nguyen/, "Remind named somebody who has not accepted the group");
    if (shown.status === 200) assert.ok(!shown.body.preview.people.some((person) => person.uid === "chloe"));
  });
});

describe("the facilitators' emails", () => {
  const accounts = new Map([
    ["rahul", { email: "rahul@example.invalid", firstName: "Rahul", role: "committee", suRecognised: true }],
    ["grace", { email: "grace@example.invalid", firstName: "Grace", role: "committee", suRecognised: true }],
  ]);
  const person = { uid: "chloe", email: "chloe@example.invalid", firstName: "Chloe" };
  const from = { id: B, facilitatorUids: ["rahul"] };
  const to = { facilitatorUids: ["grace"] };
  const asOf = (place) => move.moveRecipients({ person, place, from, to, accounts, actorUid: "claudia" }).map((each) => each.as);

  test("a staff move tells neither group of somebody asked who has not accepted, and the person still", () => {
    assert.deepEqual(asOf({ groupReplyBy: "2026-11-30" }), ["person"]);
  });

  test("somebody who accepted the group they leave: both groups, as before; never asked: as before", () => {
    assert.deepEqual(asOf({ groupReplyBy: "2026-11-30", groupAcceptedAt: ACCEPTED, groupAcceptedGroupId: B }), ["person", "new", "old"]);
    assert.deepEqual(asOf({}), ["person", "new", "old"]);
  });
});
