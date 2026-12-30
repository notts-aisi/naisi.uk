/**
 * Somebody asked to accept their group who has not is REACHED and COUNTED
 * wherever a facilitator writes to or counts the group, and NAMED to nobody
 * but an admin or the course's lead.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Held here, as a facilitator, the course's lead, a run's track lead and an
 * admin, on Group B of the facilitator pages' world (Chloe, Farah and Kofi in
 * it, Rahul facilitating it and holding a place in it, Sofia facilitating it
 * with none):
 *
 *  1. THE GROUP EMAIL AND THE ROOM NOTICE: the roster answers how many are
 *     asked (a count, no name, no uid) and how many a send reaches; each
 *     composer draws that number on its button, says who it goes to with the
 *     count line, and is on with everybody still asked; the route emails
 *     exactly the number on the button.
 *  2. THE MESSAGE PICKER: a group's tag counts and reaches the asked person,
 *     and See who lists everybody else and says how many more.
 *  3. TAKEN OFF WHILE ASKED: never shown to the group's facilitators as having
 *     left, though the lead had marked them; the lead still sees them.
 *  4. MOVED BY STAFF AFTER ACCEPTING, AND AGAIN: the group they leave is told.
 *  5. THE LEAD LOSES NOTHING: the attendance download and the group's
 *     attendance name the asked person to the lead; a run's track lead is
 *     not the lead.
 *  6. THE REGISTER'S COUNT and HOME'S COUNT LINE: the count line beside a
 *     number larger than the rows, and on Home as drawn.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AGI, B, NOW, ROUND, RUN, facilitatorSeed, makeFacilitatorPagesWorld } from "./lib/facilitatorPagesWorld.mjs";
import { enrolment } from "./lib/hubAttendanceWorld.mjs";
import { takeOff } from "./lib/takeOff.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

// The two composers are drawn with the roster hook handed the roster route's real answer; the group email
// pushes beside its emails, and nobody here has a device.
const page = { roster: null };
globalThis.__groupAskedReachedPage = page;
const HOOK = "export function useGroupRoster() { return globalThis.__groupAskedReachedPage.roster; }\nexport default useGroupRoster;";
const w = await makeFacilitatorPagesWorld("__groupAskedReached", [
  ["@/lib/push/noticeNotifications", "export async function sendNoticePush() { return false; }"],
  ["@/features/courses/useGroupRoster", HOOK],
  ["./useGroupRoster", HOOK],
]);
const R = {
  roster: await w.courseRoute("groups", "[groupId]", "roster"),
  email: await w.courseRoute("groups", "[groupId]", "email"),
  notice: await w.courseRoute("groups", "[groupId]", "notice"),
  register: await w.courseRoute("groups", "[groupId]", "attendance"),
  remove: await w.courseRoute("runs", "[runId]", "enrolments", "[uid]", "remove"),
  csv: await w.formRoute("programmes", "[programmeId]", "attendance", "export"),
};
const facilitatorGroup = await w.loadTs(join("lib", "courses", "facilitatorGroup.ts"));
const groupAttendance = await w.loadTs(join("lib", "courses", "groupAttendance", "load.ts"));
const words = await w.loadTs(join("lib", "courses", "facilitatorPageWords.ts"));
const move = await w.loadTs(join("lib", "courses", "staffMove", "plan.ts"));
const rule = await w.loadTs(join("lib", "firestore", "courseEnrolments.ts"));
const resolve = await w.loadTs(join("lib", "audience", "resolve.ts"));
const endingWords = await w.loadTs(join("features", "courses", "registerEndingWords.ts"));
// The hook's own file, by its path: its pure counts are what the stand-in hands the composers.
const { rosterCountsOf } = await w.loadTs(join("features", "courses", "useGroupRoster.ts"));
const { normalizeCourseRun } = await w.loadTs(join("lib", "firestore", "courses.ts"));
const { normalizeCourseGroup } = await w.loadTs(join("lib", "firestore", "courseGroups.ts"));
const StaffEmailComposer = (await w.loadTs(join("features", "courses", "StaffEmailComposer.tsx"))).default;
const RoomNoticeComposer = (await w.loadTs(join("features", "courses", "RoomNoticeComposer.tsx"))).default;

const textOf = (element) =>
  renderToStaticMarkup(element).replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const seatPath = (uid) => `courseEnrolments/${RUN.agi}__${uid}`;
const ACCEPTED = new Date("2026-11-12T10:00:00Z");
const ASKED = { groupReplyBy: "2026-11-30" };
const NAMES = /chloe|Chloe|Nguyen/;

/** Group B as Send groups leaves it, with `asked` waiting; `withRahul` keeps Rahul's own place in it. */
function fresh({ asked = ["chloe"], accepted = [], withRahul = true } = {}) {
  const seed = facilitatorSeed();
  // Rahul holds a place in Group B as well as facilitating it; Sofia facilitates with none.
  if (withRahul) seed[seatPath("rahul")] = enrolment("rahul", B);
  seed[seatPath("sofia")] = enrolment("sofia", null, { role: "facilitator", allocatedEmailAt: null });
  w.reset(seed);
  for (const uid of asked) w.world.db.poke(seatPath(uid), ASKED);
  for (const uid of accepted) w.world.db.poke(seatPath(uid), { ...ASKED, groupAcceptedAt: ACCEPTED, groupAcceptedGroupId: B });
}

const roster = (who) => w.call(who, R.roster.GET, { groupId: B }, { course: true });
const realMail = () => w.world.mail.filter((mail) => !mail.subject.startsWith("[TEST]"));

/** What the hook hands a composer, from the roster route's own answer. */
function hookOf(body) {
  return { group: body.group, facilitators: body.facilitators, members: body.members, notYetTold: body.notYetTold, ...rosterCountsOf(body), loading: false, error: null, reload: () => {} };
}
const emailComposer = () =>
  textOf(createElement(StaffEmailComposer, { runId: RUN.agi, audience: { kind: "group", groupId: B, groupName: "Group B" } }));
const noticeComposer = () =>
  textOf(
    createElement(RoomNoticeComposer, {
      groupId: B,
      groupName: "Group B",
      groupHref: `/learn/${RUN.agi}/group/${B}`,
      session: { weekLabel: "Week 3", mode: "in-person", location: "B14", slotLabel: "on Tuesday at 6pm" },
    }),
  );

describe("1. the group email and the room notice reach and count somebody asked, and name them to no facilitator", () => {
  test("everybody still asked: the composers say so with the count line, Send is on, and the route emails the number on the button", async () => {
    fresh({ asked: ["chloe", "farah", "kofi"], withRahul: false });
    const got = await roster("sofia");
    assert.equal(got.status, 200, JSON.stringify(got.body));
    assert.deepEqual([got.body.members, got.body.notAnsweredYet, got.body.sendsTo, got.body.notYetTold], [[], 3, 3, false]);
    assert.doesNotMatch(JSON.stringify(got.body), /chloe|farah|kofi/i, "an asked person reached a facilitator's browser");

    page.roster = hookOf(got.body);
    const email = emailComposer();
    assert.ok(email.includes("Nobody is in this group yet. 3 more have been asked and haven’t answered yet."), email);
    assert.ok(email.includes("Send to 3 people") && !email.includes("No one is placed") && !email.includes("There is nobody in"), email);
    const notice = noticeComposer();
    assert.ok(notice.includes("Nobody is in this group yet. 3 more have been asked and haven’t answered yet."), notice);
    assert.ok(notice.includes("Send to 3 people") && !notice.includes("No one is placed"), notice);
    // The notice is written for the week, so the only thing between it and Send is the count: Send is on.
    assert.ok(notice.includes("You will get one more chance to confirm."), notice);

    w.world.mail.length = 0;
    const sent = await w.call("sofia", R.email.POST, { groupId: B }, { body: { subject: "Room change", body: "We are in B14 tonight." }, course: true });
    assert.deepEqual([sent.status, sent.body.sent], [200, 3], JSON.stringify(sent.body));
    assert.equal(realMail().length, 3);
    w.world.mail.length = 0;
    const told = await w.call("sofia", R.notice.POST, { groupId: B }, { body: { message: "We are in B14 tonight." }, course: true });
    assert.deepEqual([told.status, told.body.sent], [200, 3], JSON.stringify(told.body));
  });

  test("some accepted and one asked: named people, the count line, and a button that counts everybody the route emails", async () => {
    fresh({ asked: ["chloe"], accepted: ["kofi"] });
    // Sofia holds no place; Rahul holds one, and is never sent his own email.
    for (const [who, named, sends] of [["sofia", ["farah", "kofi", "rahul"], 4], ["rahul", ["farah", "kofi", "rahul"], 3]]) {
      const got = await roster(who);
      assert.equal(got.status, 200, JSON.stringify(got.body));
      assert.deepEqual([got.body.members.map((m) => m.uid).sort(), got.body.notAnsweredYet, got.body.sendsTo], [named, 1, sends]);
      assert.doesNotMatch(JSON.stringify(got.body), NAMES);
      page.roster = hookOf(got.body);
      const email = emailComposer();
      const others = sends - 1;
      assert.ok(email.includes(`This goes to the ${others} active ${others === 1 ? "member" : "members"} of Group B. 1 more has been asked and hasn’t answered yet.`), email);
      assert.ok(email.includes(`Send to ${sends} people`), email);
      assert.ok(noticeComposer().includes(`Send to ${sends} people`));
      w.world.mail.length = 0;
      const sent = await w.call(who, R.email.POST, { groupId: B }, { body: { subject: `Room change from ${who}`, body: "We are in B14 tonight." }, course: true });
      assert.deepEqual([sent.status, sent.body.sent], [200, sends], JSON.stringify(sent.body));
    }
  });

  test("an admin is named everybody and told of nobody unnamed; a member of the group is given no count", async () => {
    fresh({ asked: ["chloe"] });
    const admin = await roster("zach");
    assert.ok(admin.body.members.some((m) => m.uid === "chloe"));
    assert.equal(admin.body.notAnsweredYet, undefined);
    const member = await roster("kofi");
    assert.equal(member.status, 200, JSON.stringify(member.body));
    assert.deepEqual([member.body.notAnsweredYet, member.body.sendsTo], [undefined, undefined]);
    assert.doesNotMatch(JSON.stringify(member.body), NAMES);
  });
});

describe("2. the message picker's group tag", () => {
  const tag = { id: "group:b", tag: { kind: "group", groupId: B }, label: "Group B", listLabel: "Group B", hint: null, heading: "AGI", members: new Map([["a:chloe", "asked"], ["a:kofi", "in"]]) };
  const world = {
    viewerUid: "sofia",
    scope: { admin: false },
    term: null,
    tags: [tag],
    nameable: new Map(),
    accounts: new Map(["chloe", "kofi"].map((uid) => [uid, { uid, name: uid === "chloe" ? "Chloe Nguyen" : "Kofi Asante", email: `${uid}@example.com`, universityEmail: null, universityVerified: false, profile: {} }])),
    guests: new Map(),
    runs: new Map([["a:chloe", new Set(["r:agi"])], ["a:kofi", new Set(["r:agi"])]]),
    holds: new Map(),
    gmailOnly: false,
  };
  test("counts and reaches the asked person, lists everybody else, and says how many more", () => {
    const people = new Map(tag.members);
    const plan = { picked: { ok: true, include: [tag.tag], people }, policy: "whole", mode: "notice", row: "courses", suggestedRow: "courses", tagsAllow: true, guestRow: null, noticeUnder: null };
    const resolution = resolve.resolutionOf(plan, resolve.reachedBy(world, plan, () => false));
    assert.deepEqual([resolution.counts.people, resolution.counts.emailed], [2, 2]);
    assert.deepEqual(resolve.projectWhoLines(world, resolution).map((line) => line.name), ["Kofi Asante"]);
    assert.equal(resolve.countUnnamed(resolution), 1);
    assert.equal(resolve.projectCatalogue(world).groups[0].tags[0].count, 2);
  });
});

describe("3. taken off while asked, after the lead marked them", () => {
  test("never a leaver to the group's facilitators; the lead still sees them as having left", async () => {
    fresh({ asked: ["chloe"] });
    const removed = await takeOff(w.call, "claudia", R.remove.POST, { runId: RUN.agi, uid: "chloe" });
    assert.equal(removed.status, 200, JSON.stringify(removed.body));
    assert.equal(w.world.db.read(seatPath("chloe")).groupReplyBy, "2026-11-30", "the take-off forgot that Chloe never accepted");
    const run = normalizeCourseRun(RUN.agi, w.world.db.read(`courseRuns/${RUN.agi}`));
    const group = normalizeCourseGroup(B, w.world.db.read(`courseGroups/${B}`));
    const as = (who, viewer) => facilitatorGroup.loadFacilitatorGroup(w.world.db, run, group, { ...viewer, actor: w.sessionFor(who) }, new Date());
    const rahul = await as("rahul", { isAdmin: false });
    assert.doesNotMatch(JSON.stringify([rahul.people, rahul.leavers, rahul.leftRecently]), NAMES);
    const lead = await as("claudia", { isAdmin: false, staff: true });
    assert.ok(lead.leavers.some((row) => row.uid === "chloe"), "the lead lost somebody taken off");
    w.world.course = true;
    const register = await w.call("rahul", R.register.GET, { groupId: B }, { course: true, query: "?week=1" });
    assert.equal(register.status, 200, JSON.stringify(register.body));
    assert.doesNotMatch(JSON.stringify(register.body), NAMES, "the register named somebody who never accepted the group");
    const home = await w.summary("rahul");
    assert.doesNotMatch(JSON.stringify(home.body), NAMES);
  });
});

describe("4. accepted, moved by staff, and moved again", () => {
  const accounts = new Map([
    ["rahul", { email: "rahul@example.invalid", firstName: "Rahul", role: "committee", suRecognised: true }],
    ["grace", { email: "grace@example.invalid", firstName: "Grace", role: "committee", suRecognised: true }],
  ]);
  test("the group they leave the second time is told, and counted in the move's emails", () => {
    // Accepted Group A, moved to B (Rahul's), now moved on to D (Grace's).
    const place = { groupReplyBy: "2026-11-30", groupAcceptedAt: ACCEPTED, groupAcceptedGroupId: "group-a" };
    const sent = move.moveRecipients({ person: { uid: "chloe", email: "chloe@example.invalid", firstName: "Chloe" }, place, from: { id: B, facilitatorUids: ["rahul"] }, to: { facilitatorUids: ["grace"] }, accounts, actorUid: "claudia" });
    assert.deepEqual(sent.map((each) => [each.as, each.uid]), [["person", "chloe"], ["new", "grace"], ["old", "rahul"]]);
  });
  test("Send groups' rule: named in every group since accepting, never in the group a move to the group asked for took them out of", () => {
    const seat = { groupReplyBy: "2026-11-30", groupAcceptedAt: ACCEPTED };
    assert.equal(rule.placementWasNamedIn(seat, B, null), true, "accepted, then moved twice");
    assert.equal(rule.placementWasNamedIn(seat, B, B), false, "accepted by the move out of B");
    assert.equal(rule.placementWasNamedIn({ groupReplyBy: "2026-11-30" }, B, null), false, "never accepted");
  });
});

describe("5. the course's lead loses nothing, and a run's track lead is not the lead", () => {
  test("the lead's attendance download lists the asked person, as the tab does", async () => {
    fresh({ asked: ["chloe"] });
    w.world.user = w.sessionFor("claudia");
    const res = await R.csv.POST(new Request("https://naisi.invalid/api", { method: "POST" }), { params: Promise.resolve({ roundId: ROUND, programmeId: AGI }) });
    const text = res instanceof Response ? await res.text() : JSON.stringify(res.body);
    assert.equal(res.status, 200, text.slice(0, 300));
    assert.match(text, /Chloe/, "the lead's download left out somebody the tab lists");
  });
  test("the group's attendance names the asked person to the lead and an admin, never to a track lead or a facilitator", async () => {
    fresh({ asked: ["chloe"] });
    const shown = async (who) => JSON.stringify(await groupAttendance.loadGroupAttendance(w.world.db, w.sessionFor(who), B, new Date()));
    assert.match(await shown("claudia"), /chloe/);
    assert.match(await shown("zach"), /chloe/);
    assert.doesNotMatch(await shown("yusuf"), /chloe/);
    assert.doesNotMatch(await shown("rahul"), /chloe/);
  });
});

describe("6. the register's count and Home's count line", () => {
  test("a count larger than the register's rows has the count line beside it; without anybody asked, nothing more", () => {
    const line = { kind: "sends", weekNumber: 4, day: "Tue 24 Nov", cancelled: false, emails: 4, people: 4 };
    assert.equal(endingWords.pushEmailSentence("Group B", { ...line, notAnsweredYet: 1 }), "Everyone in Group B gets one email about week 4 on Tue 24 Nov: 4 people. 1 more has been asked and hasn’t answered yet.");
    assert.equal(endingWords.pushEmailSentence("Group B", line), "Everyone in Group B gets one email about week 4 on Tue 24 Nov: 4 people.");
    assert.equal(words.groupSendReachWords("Group B", 0, 0), "");
  });
  test("Home, as drawn for the group's facilitator, says how many more were asked, and names none of them", async () => {
    fresh({ asked: ["chloe"] });
    // Sun 1 Nov: before Group B's first session, when Home says who is coming.
    w.at(new Date("2026-11-01T12:00:00Z"));
    try {
      const home = await w.home("rahul");
      assert.ok(home.text.includes("1 more has been asked and hasn’t answered yet."), home.text);
      assert.doesNotMatch(home.text, /Chloe/);
    } finally {
      w.at(NOW);
    }
  });
});

describe("7. moved by staff while asked, then accepting the group they are in now", () => {
  // Group B's week 1, then Group D's from week 2 (Thu 5 Nov): a staff move from week 2 leaves that record.
  const D = "agi-autumn-2026-mondays__grp00004";
  const movedOut = (accepted) => ({ groupId: D, groupsByWeek: [{ groupId: B, fromWeek: 1 }, { groupId: D, fromWeek: 2 }], ...accepted });
  const week1 = (who) => w.call(who, R.register.GET, { groupId: B }, { course: true, query: "?week=1" });
  const uidsOn = (body) => JSON.stringify(body);

  // CHANGED ON PURPOSE: the rule takes the run, not a moment worked out by its caller, and works out itself when they
  // left the group: the week their record of groups by week says, or else the told moment while the group they were
  // told about is that group. An acceptance of the group they are in now no longer decides it.
  test("the rule: named in a group they left if and only if they accepted that group, or accepted before they left it", () => {
    fresh({ asked: ["chloe"] });
    const run = normalizeCourseRun(RUN.agi, w.world.db.read(`courseRuns/${RUN.agi}`));
    const A = "agi-autumn-2026-mondays__grp00009";
    const C = "agi-autumn-2026-mondays__grp00010";
    // Told by Send groups on Tue 20 Oct and again on Wed 28 Oct; week 2 opens Thu 5 Nov.
    const FIRST = new Date("2026-10-20T10:00:00Z");
    const AGAIN = new Date("2026-10-28T10:00:00Z");
    const seat = (over) => ({ role: "learner", selfEnrolled: false, groupReplyBy: "2026-11-30", allocatedEmailAt: FIRST, ...over });
    const named = (over, group, settledOutOf = null, given = run) => rule.placementWasNamedIn(seat(over), group, settledOutOf, given);
    const acceptedOn = (iso, group) => ({ groupAcceptedAt: new Date(iso), groupAcceptedGroupId: group });

    // Accepted A, moved to B and told, moved back to A before the next press: named in B.
    assert.equal(named({ groupId: A, toldGroupId: B, allocatedEmailAt: AGAIN, ...acceptedOn("2026-10-22T10:00:00Z", A) }, B), true);
    // Asked in A, moved to B while still asked, accepting B, moved to C before the next press: never named in A.
    assert.equal(named({ groupId: C, toldGroupId: A, ...acceptedOn("2026-10-22T10:00:00Z", B) }, A), false);
    // The two that always held: accepted A, moved to B and told, then to C: named in B. Asked in A, moved to B,
    // accepting B: never named in A.
    assert.equal(named({ groupId: C, toldGroupId: B, allocatedEmailAt: AGAIN, ...acceptedOn("2026-10-22T10:00:00Z", A) }, B), true);
    assert.equal(named({ groupId: B, toldGroupId: A, ...acceptedOn("2026-10-22T10:00:00Z", B) }, A), false);

    // The People tab's move writes the group told about and never the told moment, and leaves a record of weeks:
    // accepted A on Tue 3 Nov, moved on the People tab to B from week 2, then on the board to D from week 3. The told
    // moment (A's, before the acceptance) would say never; the record says they left B when week 3 opened, after it.
    const byWeek = (...groups) => groups.map((groupId, index) => ({ groupId, fromWeek: index + 1 }));
    const peopleTab = { groupId: D, toldGroupId: B, groupsByWeek: byWeek(A, B, D), ...acceptedOn("2026-11-03T10:00:00Z", A) };
    assert.equal(named(peopleTab, B), true);
    // Accepted only after leaving B: never named there.
    assert.equal(named({ ...peopleTab, ...acceptedOn("2026-11-14T10:00:00Z", D) }, B), false);
    // The lead's Move from week 2 does the same: decided on Tue 3 Nov to B, then moved on the board to D from week 3.
    // Named in B (they accepted B); never in A, which the move took them out of (`settledOutOfByAsk`).
    const leadsMove = { groupId: D, toldGroupId: B, groupsByWeek: byWeek(A, B, D), ...acceptedOn("2026-11-03T10:00:00Z", B) };
    assert.equal(named(leadsMove, B), true);
    assert.equal(named(leadsMove, A, A), false);
    // With no run to date the week, the told moment decides.
    assert.equal(named(peopleTab, B, null, null), false);

    // Never asked: named everywhere, as always. Never accepted: nowhere. Back in a group a move to the group they
    // asked for took them out of: named there now, as anybody in it is.
    assert.equal(rule.placementWasNamedIn({ role: "learner", groupId: D }, B, null, run), true);
    assert.equal(named({ groupId: D, toldGroupId: B }, B), false);
    assert.equal(named({ groupId: B, ...acceptedOn("2026-11-03T10:00:00Z", A) }, B, B), true);
  });

  test("the register of the group they left keeps no row for them for its facilitators after an acceptance made after they left; the lead keeps it", async () => {
    fresh({ asked: ["chloe"] });
    w.world.course = true;
    // Accepted Group D on Tue 10 Nov, after leaving Group B from week 2.
    w.world.db.poke(seatPath("chloe"), movedOut({ groupAcceptedAt: new Date("2026-11-10T10:00:00Z"), groupAcceptedGroupId: D }));
    const rahul = await week1("rahul");
    assert.equal(rahul.status, 200, JSON.stringify(rahul.body));
    assert.doesNotMatch(uidsOn(rahul.body), NAMES, "Group B's register named somebody never named in it");
    const lead = await week1("claudia");
    assert.equal(lead.status, 200, JSON.stringify(lead.body));
    assert.match(uidsOn(lead.body), /chloe/, "the lead lost a row");
  });

  test("an acceptance made while they were still due at the group's sessions, or of that group itself, keeps the row", async () => {
    for (const accepted of [
      { groupAcceptedAt: new Date("2026-11-03T10:00:00Z"), groupAcceptedGroupId: D },
      { groupAcceptedAt: new Date("2026-11-10T10:00:00Z"), groupAcceptedGroupId: B },
    ]) {
      fresh({ asked: ["chloe"] });
      w.world.course = true;
      w.world.db.poke(seatPath("chloe"), movedOut(accepted));
      const rahul = await week1("rahul");
      assert.equal(rahul.status, 200, JSON.stringify(rahul.body));
      assert.match(uidsOn(rahul.body), /chloe/, JSON.stringify(accepted));
    }
  });
});
