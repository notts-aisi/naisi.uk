/**
 * MORE THAN ONE LEAD ON AN INTAKE (run via `npm test`).
 *
 * An intake of a per-course term names its lead in `leadUid` and up to three
 * co-leads beside it in `coLeadUids`. One helper says who leads
 * (`leadsOf`, `src/lib/applications/leads.ts`) and one asks whether somebody
 * stands as one of them (`leadsWithStanding`). This suite holds:
 *
 * 1. THE WRITER: only an admin changes the leads, ONE lead a request (added
 *    or taken off, applied to the list the writer's transaction reads, so a
 *    stale screen never puts back a lead taken off); a lead or a co-lead
 *    sending either key is refused; each new lead's live account is held to
 *    the lead's bar; a fifth lead is refused; taking the lead off moves the
 *    first co-lead up in the same write; the round's union and the reviewer
 *    flag follow; a combined form's programme takes none.
 * 2. A CO-LEAD IS A LEAD: every gate a lead passes on the intake, asked as a
 *    co-lead (the role, the menu, the run, the hub's programme role, the
 *    invitation's approver, the list of everybody, and the tabs drawn), and
 *    a co-lead below the bar holds nothing. A co-lead of one intake is nobody
 *    on the term's other intake.
 * 3. SETTINGS: every lead, "Add a lead" while there is room, "Take off" for
 *    each, to an admin; none of it pressable for a lead.
 * 4. THE GUARD: every file under `src/` that reads `leadUid` is listed here
 *    with what it does about co-leads, in both directions.
 *
 * Real: the routes, the writer, the loaders and pages. Faked: the session and
 * the store. The clock is pinned.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, TERM, appPath, applySeed } from "./lib/intakeApplyWorld.mjs";
import { groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { RUN, RUN_TWO } from "./lib/perCourseTermWorld.mjs";
import { AGI, ROUND, makePeopleWorld } from "./lib/peopleWorld.mjs";

const NOW = new Date("2027-01-11T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makePeopleWorld("__intakeLeads", [
  ["@/hooks/useHydrated", "export function useHydrated() { return true; }"],
  [
    "next/navigation",
    "export function redirect(to) { throw Object.assign(new Error('NEXT_REDIRECT'), { to }); }\n" +
      "export function notFound() { throw new Error('NEXT_NOT_FOUND'); }\n" +
      "export function useRouter() { return { replace() {}, push() {}, refresh() {}, back() {} }; }\n" +
      "export function usePathname() { return '/admin'; }\n" +
      "export function useSelectedLayoutSegment() { return 'settings'; }\n" +
      "export function useSearchParams() { return new URLSearchParams(); }",
  ],
]);
const { world, call, formRoute, lib, loadTs, everything } = w;

const leads = await lib("applications", "leads.ts");
const access = await lib("applications", "intakes", "access.ts");
const formAccess = await lib("applications", "access.ts");
const parse = await lib("applications", "intakes", "parse.ts");
const write = await lib("applications", "intakes", "write.ts");
const menu = await lib("applications", "intakes", "menu.ts");
const normalise = await lib("applications", "intakes", "normalise.ts");
const programmeLead = await lib("courses", "programmeLead.ts");
const approval = await lib("applications", "intakes", "accountApproval.ts");
const setUpModel = await lib("applications", "intakes", "setUp", "model.ts");
const leadName = await lib("applications", "intakes", "home", "leadName.ts");
const intakeRoute = await formRoute("programmes", "[programmeId]", "intake");

const HUB = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]");
const TABS = ["home", "review", "ready", "people", "groups", "weeks", "settings"];
const tabPage = {};
for (const tab of TABS) tabPage[tab] = (await loadTs(join(HUB, "(tabs)", tab, "page.tsx"))).default;

const TERM_PATH = `admissionRounds/${TERM}`;
const COLE = session("cole", "committee", false, "Cole Whitaker");

/** The term with Spring's AGI intake led by Tess, and `coLeads` beside her (null: the field is not stored at all). */
function fresh(coLeads = []) {
  const seed = applySeed();
  if (coLeads !== null) seed[TERM_PATH].programmes[INTAKE].coLeadUids = [...coLeads];
  seed["users/cole"] = userDoc(COLE);
  w.reset(seed);
  w.at(NOW);
}

const entry = () => world.db.read(TERM_PATH).programmes[INTAKE];
const put = (uid, body, programmeId = INTAKE, roundId = TERM) => call(uid, intakeRoute.PUT, { roundId, programmeId }, { body });
/** An admin adds each lead in turn, one request each; every one is saved. */
async function addLeads(...uids) {
  for (const uid of uids) {
    const saved = await put("zach", { addLead: uid });
    assert.equal(saved.status, 200, `${uid}: ${JSON.stringify(saved.body)}`);
  }
}
const userOf = (uid) => w.sessionOf(uid);
const termRead = () => normalise.normalisePerCourseTerm(TERM, world.db.read(TERM_PATH));
const accessOf = (intakeId = INTAKE) => {
  const e = termRead().programmes[intakeId];
  return { termId: TERM, intakeId, leadUid: e.leadUid, coLeadUids: e.coLeadUids, reviewerUids: e.reviewerUids };
};

// ---------------------------------------------------------------------------
// 1. The writer
// ---------------------------------------------------------------------------

describe("1. only an admin changes who leads, and each new lead is held to the lead's bar", () => {
  test("an admin adds co-leads one at a time: stored beside the lead, in the round's union, and flagged", async () => {
    fresh();
    await addLeads("yusuf", "claudia");
    assert.equal(entry().leadUid, "tess");
    assert.deepEqual(entry().coLeadUids, ["yusuf", "claudia"]);
    const round = world.db.read(TERM_PATH);
    for (const uid of ["tess", "yusuf", "claudia"]) assert.ok(round.reviewerUids.includes(uid), uid);
    assert.equal(world.db.read("users/yusuf").admissionsReviewer, true);
    assert.deepEqual(termRead().programmes[INTAKE].coLeadUids, ["yusuf", "claudia"]);
  });

  test("the lead, a co-lead, a reviewer and the other intake's lead are refused the key, and nothing is written", async () => {
    fresh(["yusuf"]);
    const before = everything();
    for (const uid of ["tess", "yusuf"]) {
      for (const body of [{ addLead: "claudia" }, { takeOffLead: "yusuf" }, { takeOffLead: "tess" }]) {
        const refused = await put(uid, body);
        assert.equal(refused.status, 403, `${uid}: ${JSON.stringify(body)}`);
      }
    }
    for (const uid of ["lloyd", "nadia", "amara"]) {
      const refused = await put(uid, { addLead: "claudia" });
      // Exactly 403: the intake's writer refuses them before reading the body, whoever they are on the term.
      assert.equal(refused.status, 403, `${uid}: ${JSON.stringify(refused.body)}`);
    }
    assert.equal(everything(), before);
  });

  test("a member, an account that is not there and committee who are not SU-recognised cannot be named", async () => {
    fresh();
    const before = everything();
    for (const uid of ["amara", "nobody-here", "cole"]) {
      const refused = await put("zach", { addLead: uid });
      assert.equal(refused.status, 400, uid);
      assert.match(refused.body.error, /no longer has an account|cannot be named here/, uid);
    }
    assert.equal(everything(), before);
  });

  test("a fifth lead, a malformed one, a list and two lead changes at once are refused in the request's own words", async () => {
    fresh(["yusuf", "claudia", "lloyd"]);
    const before = everything();
    const fifth = await put("zach", { addLead: "nadia" });
    assert.deepEqual([fifth.status, fifth.body.error], [400, parse.TOO_MANY_LEADS]);
    assert.equal(parse.TOO_MANY_LEADS, "An intake has 4 leads at the most. Take one off first.");
    for (const bad of ["a/b", 7, "__proto__", ["nadia"], null]) {
      for (const key of ["addLead", "takeOffLead"]) {
        const refused = await put("zach", { [key]: bad });
        assert.deepEqual([refused.status, refused.body.error], [400, parse.NOT_A_LEAD], `${key}: ${JSON.stringify(bad)}`);
      }
    }
    for (const body of [{ addLead: "nadia", takeOffLead: "yusuf" }, { leadUid: "nadia", addLead: "zach" }, { leadUid: null, takeOffLead: "yusuf" }]) {
      const refused = await put("zach", body);
      assert.deepEqual([refused.status, refused.body.error], [400, parse.ONE_LEAD_CHANGE], JSON.stringify(body));
    }
    assert.equal(parse.ONE_LEAD_CHANGE, "Change one lead at a time.");
    const list = await put("zach", { coLeadUids: ["nadia"] });
    assert.equal(list.status, 400, "the whole list is no longer a key: a body of it alone says nothing to change");
    assert.equal(everything(), before);
  });

  test("adding somebody who already leads, or taking off somebody who does not, changes nothing", async () => {
    fresh(["yusuf"]);
    const union = [...world.db.read(TERM_PATH).reviewerUids];
    for (const body of [{ addLead: "tess" }, { addLead: "yusuf" }, { takeOffLead: "claudia" }]) {
      const saved = await put("zach", body);
      assert.equal(saved.status, 200, JSON.stringify(body));
      assert.equal(entry().leadUid, "tess", JSON.stringify(body));
      assert.deepEqual(entry().coLeadUids, ["yusuf"], JSON.stringify(body));
      assert.deepEqual(world.db.read(TERM_PATH).reviewerUids, union, JSON.stringify(body));
    }
  });

  test("two admins: one takes a lead off while the other's stale page adds another, and the one taken off stays off", async () => {
    fresh(["yusuf", "claudia"]);
    // Both pages were drawn with Tess, Yusuf and Claudia. The first admin takes Claudia off.
    assert.equal((await put("zach", { takeOffLead: "claudia" })).status, 200);
    // The second page still shows Claudia, and adds Lloyd: only Lloyd is added.
    assert.equal((await put("zach", { addLead: "lloyd" })).status, 200);
    assert.deepEqual(leads.leadsOf(entry()), ["tess", "yusuf", "lloyd"]);
    assert.ok(!world.db.read(TERM_PATH).reviewerUids.includes("claudia"), "Claudia leaves the round's union and stays out");
    // The reverse: one adds Nadia while the other's stale page takes Yusuf off. Nadia stays.
    fresh(["yusuf"]);
    assert.equal((await put("zach", { addLead: "nadia" })).status, 200);
    assert.equal((await put("zach", { takeOffLead: "yusuf" })).status, 200);
    assert.deepEqual(leads.leadsOf(entry()), ["tess", "nadia"]);
  });

  test("three co-leads beside the lead are four leads, and allowed", async () => {
    fresh();
    await addLeads("yusuf", "claudia", "zach");
    assert.deepEqual(leads.leadsOf(entry()), ["tess", "yusuf", "claudia", "zach"]);
  });

  test("taking the lead off moves the first co-lead up in the same write; taking a co-lead off leaves the lead", async () => {
    fresh(["yusuf", "claudia"]);
    const off = await put("zach", { leadUid: null });
    assert.equal(off.status, 200, JSON.stringify(off.body));
    assert.equal(entry().leadUid, "yusuf");
    assert.deepEqual(entry().coLeadUids, ["claudia"]);
    assert.ok(!world.db.read(TERM_PATH).reviewerUids.includes("tess"), "the lead taken off leaves the union");
    const coOff = await put("zach", { takeOffLead: "claudia" });
    assert.equal(coOff.status, 200);
    assert.equal(entry().leadUid, "yusuf");
    assert.deepEqual(entry().coLeadUids, []);
    const last = await put("zach", { leadUid: null });
    assert.equal(last.status, 200);
    assert.equal(entry().leadUid, null);
  });

  test("the lead taken off is followed by the first co-lead who STILL meets the bar; with none who does, nobody leads", async () => {
    fresh(["yusuf", "claudia"]);
    world.db.poke("users/yusuf", { suRecognised: false });
    const off = await put("zach", { takeOffLead: "tess" });
    assert.equal(off.status, 200, JSON.stringify(off.body));
    assert.equal(entry().leadUid, "claudia", "the first co-lead lost the bar, so the next who stands moves up");
    assert.deepEqual(entry().coLeadUids, ["yusuf"]);
    fresh(["yusuf", "claudia"]);
    world.db.poke("users/yusuf", { suRecognised: false });
    world.db.poke("users/claudia", { suRecognised: false });
    assert.equal((await put("zach", { leadUid: null })).status, 200);
    assert.equal(entry().leadUid, null, "nobody who stands: the intake has no lead");
    assert.deepEqual(entry().coLeadUids, ["yusuf", "claudia"], "the co-leads stay listed for an admin to take off");
  });

  test("a co-lead made the lead leaves the co-leads, and the lead is never listed twice", async () => {
    fresh(["yusuf", "claudia"]);
    const made = await put("zach", { leadUid: "claudia" });
    assert.equal(made.status, 200, JSON.stringify(made.body));
    assert.equal(entry().leadUid, "claudia");
    assert.deepEqual(entry().coLeadUids, ["yusuf"]);
    const again = await put("zach", { addLead: "claudia" });
    assert.equal(again.status, 200);
    assert.deepEqual(leads.leadsOf(entry()), ["claudia", "yusuf"]);
  });

  test("an intake that never had co-leads keeps the shape it was made with when its lead changes", async () => {
    fresh(null);
    assert.equal("coLeadUids" in entry(), false);
    const replaced = await put("zach", { leadUid: "yusuf", places: 20 });
    assert.equal(replaced.status, 200, JSON.stringify(replaced.body));
    assert.equal(entry().leadUid, "yusuf");
    assert.equal("coLeadUids" in entry(), false, "no co-leads are written for an intake that names none");
  });

  test("a combined form's programme takes no co-leads, and nothing is written", async () => {
    fresh();
    const before = everything();
    for (const uid of ["zach", "claudia"]) {
      const refused = await put(uid, { addLead: "yusuf" }, AGI, ROUND);
      // Exactly: an admin is told a combined form's programme has no intake to change (409); its lead may not
      // change the leads at all (403).
      assert.equal(refused.status, uid === "zach" ? 409 : 403, `${uid}: ${JSON.stringify(refused.body)}`);
    }
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 2. A co-lead is a lead
// ---------------------------------------------------------------------------

const everybody = await lib("applications", "intakes", "everybody", "load.ts");
const params = (programmeId = INTAKE) => ({ roundId: TERM, programmeId });

/** The term, then Yusuf (SU-recognised committee, named on nothing) and Claudia added as co-leads by an admin. */
async function withCoLeads() {
  fresh();
  await addLeads("yusuf", "claudia");
}

describe("2. a co-lead does everything the lead does on the intake, and nothing on another", () => {
  test("every tab a lead opens draws for a co-lead exactly as it draws for the lead", async () => {
    await withCoLeads();
    for (const tab of TABS) {
      const lead = await w.draw(tabPage[tab], "tess", params());
      const co = await w.draw(tabPage[tab], "yusuf", params());
      assert.equal(lead.to, null, `${tab}: the lead is let in`);
      assert.equal(co.to, null, `${tab}: the co-lead is let in`);
      assert.ok(co.text.length > 0, tab);
      assert.equal(co.text, lead.text, `${tab}: the co-lead reads what the lead reads`);
    }
  });

  test("before an admin names them, and on the term's other intake, the same person opens nothing", async () => {
    fresh();
    for (const tab of TABS) {
      const before = await w.draw(tabPage[tab], "yusuf", params());
      assert.notEqual(before.to, null, `${tab}: named on nothing`);
    }
    await withCoLeads();
    for (const tab of TABS) {
      const other = await w.draw(tabPage[tab], "yusuf", params(INTAKE_TWO));
      // Sent away, or (Home) drawn as the page that says there is no programme here: never the other intake's page.
      assert.ok(other.to !== null || other.text.startsWith("There is no programme here"), `${tab}: another intake's tab opened for a co-lead of this one: ${other.text.slice(0, 120)}`);
    }
    assert.equal(access.roleOnIntake(userOf("yusuf"), accessOf(INTAKE_TWO)), null);
  });

  test("the role, the decider, the hub's programme role, the run and the menu all answer lead", async () => {
    await withCoLeads();
    const yusuf = userOf("yusuf");
    assert.equal(access.roleOnIntake(yusuf, accessOf()), "lead");
    assert.equal(access.isDecider(yusuf, accessOf()), true);
    const hub = normalise.hubFormOfTerm(termRead());
    assert.equal(formAccess.roleOnProgramme(yusuf, hub, INTAKE), "lead");
    assert.deepEqual(hub.programmes[INTAKE].coLeadUids, ["yusuf", "claudia"]);
    assert.deepEqual(await programmeLead.programmeLedBy(world.db, yusuf, RUN.agiSpring), { roundId: TERM, programmeId: INTAKE });
    assert.equal(await programmeLead.programmeLedBy(world.db, yusuf, RUN_TWO), null);
    const listed = menu.intakesListedFor(yusuf, { kind: "per-course", term: termRead() }, NOW);
    assert.deepEqual(listed.map((each) => [each.intakeId, each.role]), [[INTAKE, "lead"]]);
    // A sender names one lead: the lead, Tess. A reader that tells somebody who reads names every lead.
    assert.equal((await programmeLead.readRunLead(world.db, RUN.agiSpring)).uid, "tess");
    assert.deepEqual((await programmeLead.readRunLeads(world.db, RUN.agiSpring)).map((lead) => lead.uid), ["tess", "yusuf", "claudia"]);
  });

  test("the names taken out of written work before it leaves the site include every lead's", async () => {
    const door = await lib("courses", "coursework", "door.ts");
    fresh();
    assert.ok((await door.runStaffUids(world.db, RUN.agiSpring)).includes("tess"));
    assert.ok(!(await door.runStaffUids(world.db, RUN.agiSpring)).includes("yusuf"), "before an admin names them");
    await withCoLeads();
    const staff = await door.runStaffUids(world.db, RUN.agiSpring);
    for (const uid of ["tess", "yusuf", "claudia"]) assert.ok(staff.includes(uid), uid);
    assert.equal(door.RUNNING_LABEL, "someone running the programme");
  });

  test("a co-lead is a week's owner to choose from, stored by their account, and the lead still stored as null", async () => {
    const weeksLoad = await lib("courses", "weeksTab", "load.ts");
    const ownerRoute = await loadTs(join("app", "api", "courses", "runs", "[runId]", "weeks", "[weekId]", "owner", "route.ts"));
    await withCoLeads();
    await world.db.collection("courseRuns").doc(RUN.agiSpring).collection("weeks").doc("w01").set({ weekNumber: 1, ownerUid: null });
    const run = (await lib("firestore", "courses.ts")).normalizeCourseRun(RUN.agiSpring, world.db.read(`courseRuns/${RUN.agiSpring}`));
    const owners = await weeksLoad.weekOwnersOf(world.db, run);
    assert.deepEqual(owners.slice(0, 3).map((owner) => [owner.uid, owner.lead]), [["tess", true], ["yusuf", false], ["claudia", false]]);
    const own = (who, ownerUid) => call(who, ownerRoute.PUT, { runId: RUN.agiSpring, weekId: "w01" }, { body: { ownerUid }, course: true });
    for (const who of ["zach", "tess", "yusuf"]) {
      const saved = await own(who, "claudia");
      assert.equal(saved.status, 200, `${who}: ${JSON.stringify(saved.body)}`);
      assert.equal(world.db.read(`courseRuns/${RUN.agiSpring}/weeks/w01`).ownerUid, "claudia", who);
    }
    assert.equal((await own("zach", "tess")).status, 200);
    assert.equal(world.db.read(`courseRuns/${RUN.agiSpring}/weeks/w01`).ownerUid, null, "the lead is stored as null, as before");
  });

  test("a register card and the held next-week email's card go to every lead and the admins", async () => {
    const people = await lib("courses", "registerTaskPeople.ts");
    await withCoLeads();
    const cards = await people.registerTaskPeople(world.db, RUN.agiSpring, ["zach"], new Map());
    assert.deepEqual(cards.completerUids, ["tess", "yusuf", "claudia", "zach"]);
    assert.equal(cards.lead.uid, "tess");
    world.db.poke("users/yusuf", { suRecognised: false });
    assert.deepEqual((await people.registerTaskPeople(world.db, RUN.agiSpring, ["zach"], new Map())).completerUids, ["tess", "claudia", "zach"], "a co-lead below the bar gets no card");
  });

  test("an email a lead sends is signed by the lead who pressed; an admin pressing signs as the lead", async () => {
    await withCoLeads();
    const signer = (actor) => programmeLead.readSigningLead(world.db, RUN.agiSpring, actor).then((lead) => lead?.uid ?? null);
    assert.equal(await signer("claudia"), "claudia");
    assert.equal(await signer("tess"), "tess");
    assert.equal(await signer("zach"), "tess");
    world.db.poke("users/claudia", { suRecognised: false });
    assert.equal(await signer("claudia"), "tess", "a co-lead below the bar signs nothing");
    const code = (path) => readFileSync(join(SRC, ...path), "utf8");
    assert.match(code(["app", "api", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "when-free", "remind", "route.ts"]), /readSigningLead\(db, view\.run\.id, actor\.uid\)/);
    assert.match(code(["lib", "applications", "handover", "teamsTell.ts"]), /readSigningLead\(db, context\.run\.id, senderUid\)/);
    // Asking somebody to facilitate: the ask, its test and its reminder are signed by whoever pressed, and the page
    // shows the name an ask from its reader is signed with.
    const asks = code(["lib", "courses", "facilitatorAsks", "act.ts"]);
    assert.match(asks, /readSigningLead\(db, runId, actorUid\)/);
    assert.equal(asks.match(/runFacts\(db, context\.run\.id, actor\.uid\)/g)?.length, 3, "the ask, its test and its reminder each sign as who pressed");
    assert.doesNotMatch(asks, /readRunLead\(/);
    assert.match(code(["lib", "courses", "facilitatorAsks", "load.ts"]), /readSigningLead\(db, run\.id, actor\.uid\)/);
    // The email that sends groups: the plan is signed by who reads or presses, and every caller of the plan says who.
    const publish = code(["lib", "courses", "allocationPublish.ts"]);
    assert.match(publish, /const lead = await readSigningLead\(db, runId, signerUid, naming\);/);
    assert.match(publish, /namingOf\(db, runId, input\.signerUid \?\? ""\)/);
    const callers = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.tsx?$/.test(name) && path !== join(SRC, "lib", "courses", "allocationPublish.ts")) {
          const text = readFileSync(path, "utf8");
          for (const call of text.matchAll(/loadPublishPlan\(db, run, \{([^}]*)\}\)/g)) callers.push([relative(SRC, path), call[1]]);
        }
      }
    };
    walk(SRC);
    assert.ok(callers.length >= 5, `the plan's callers: ${callers.map(([path]) => path).join(", ")}`);
    for (const [path, body] of callers) assert.match(body, /signerUid: actor\.uid,/, `${path} reads the plan without saying who signs it`);
  });

  test("a co-lead who presses signs as themselves wherever a lead signs; the lead and an admin sign as before", async () => {
    await withCoLeads();
    const naming = await programmeLead.readNamingProgramme(world.db, RUN.agiSpring);
    const signs = async (actor) => (await programmeLead.readSigningLead(world.db, RUN.agiSpring, actor, naming))?.firstName ?? "";
    const first = (uid) => programmeLead.firstNameOfUser(world.db.read(`users/${uid}`));
    assert.notEqual(first("yusuf"), first("tess"), "the two leads go by different names");
    assert.equal(await signs("yusuf"), first("yusuf"), "a co-lead signs their own email");
    assert.equal(await signs("tess"), first("tess"));
    assert.equal(await signs("zach"), first("tess"), "an admin pressing signs as the lead");
    assert.equal(await signs(""), first("tess"), "a reader of the plan who says nobody signs as the lead");
  });

  test("with the lead below the bar, the one-lead door falls to the first co-lead who stands, never to nobody", async () => {
    await withCoLeads();
    world.db.poke("users/tess", { suRecognised: false, role: "member" });
    assert.equal((await programmeLead.readRunLead(world.db, RUN.agiSpring)).uid, "yusuf");
    assert.deepEqual((await programmeLead.readRunLeads(world.db, RUN.agiSpring)).map((lead) => lead.uid), ["yusuf", "claudia"]);
    world.db.poke("users/yusuf", { suRecognised: false });
    world.db.poke("users/claudia", { suRecognised: false });
    assert.equal(await programmeLead.readRunLead(world.db, RUN.agiSpring), null, "nobody who stands");
    assert.deepEqual(await programmeLead.readRunLeads(world.db, RUN.agiSpring), []);
  });

  test("a co-lead saves what a lead may save, and is refused what only an admin may", async () => {
    await withCoLeads();
    const saved = await put("yusuf", { places: 20 });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(entry().places, 20);
    for (const body of [{ leadUid: "yusuf" }, { joinMode: "invitation" }, { addLead: "lloyd" }, { takeOffLead: "claudia" }]) {
      const refused = await put("yusuf", body);
      assert.equal(refused.status, 403, JSON.stringify(body));
    }
    assert.equal(await write.mayConfigureIntake(world.db, userOf("yusuf"), TERM, INTAKE), true);
  });

  test("an invitation a co-lead sent still stands behind an approval while they lead", async () => {
    await withCoLeads();
    const snapOf = (uid) => ({ id: uid, exists: true, data: () => world.db.read(`users/${uid}`) });
    const e = termRead().programmes[INTAKE];
    assert.equal(approval.inviterStillMay(snapOf("yusuf"), e), true);
    assert.equal(approval.inviterStillMay(snapOf("lloyd"), e), false, "a reviewer approves nobody");
    world.db.poke("users/yusuf", { suRecognised: false });
    assert.equal(approval.inviterStillMay(snapOf("yusuf"), e), false);
  });

  test("everybody on the intake lists each co-lead as a lead, and the lead's list is the co-lead's", async () => {
    await withCoLeads();
    const asLead = await everybody.loadEverybodyOnIntake(world.db, userOf("tess"), TERM, INTAKE, NOW);
    const asCo = await everybody.loadEverybodyOnIntake(world.db, userOf("yusuf"), TERM, INTAKE, NOW);
    assert.equal(asLead.status, "ok");
    assert.equal(asCo.status, "ok");
    assert.equal(asCo.view.reader, "lead");
    const leadsIn = (v) => v.people.filter((person) => person.roles.some((role) => role.kind === "lead" && role.standing === "holds")).map((person) => person.uid).sort();
    assert.deepEqual(leadsIn(asLead.view), ["claudia", "tess", "yusuf"]);
    assert.deepEqual(asCo.view.counts, asLead.view.counts);
    assert.equal(asLead.view.counts.leads, 3);
  });

  test("a co-lead below the bar holds nothing: no role, no run, no tab, and their row is lapsed", async () => {
    await withCoLeads();
    world.db.poke("users/yusuf", { suRecognised: false });
    const yusuf = userOf("yusuf");
    assert.equal(access.roleOnIntake(yusuf, accessOf()), null);
    assert.equal(formAccess.roleOnProgramme(yusuf, normalise.hubFormOfTerm(termRead()), INTAKE), null);
    assert.equal(await programmeLead.programmeLedBy(world.db, yusuf, RUN.agiSpring), null);
    assert.deepEqual(menu.intakesListedFor(yusuf, { kind: "per-course", term: termRead() }, NOW), []);
    for (const tab of TABS) assert.notEqual((await w.draw(tabPage[tab], "yusuf", params())).to, null, tab);
    const list = await everybody.loadEverybodyOnIntake(world.db, userOf("tess"), TERM, INTAKE, NOW);
    const row = list.view.people.find((person) => person.uid === "yusuf");
    assert.deepEqual(row.roles.map((role) => [role.kind, role.standing]), [["lead", "lapsed"]]);
    assert.equal(list.view.counts.leads, 2);
  });
});

// ---------------------------------------------------------------------------
// 3. Settings, and the head
// ---------------------------------------------------------------------------

describe("3. Settings shows every lead; only an admin adds one or takes one off", () => {
  const viewOf = (drawn) => {
    const visit = (node) => {
      if (!node || typeof node !== "object") return null;
      if (Array.isArray(node)) {
        for (const child of node) {
          const found = visit(child);
          if (found) return found;
        }
        return null;
      }
      if (node.props?.view && "coLeads" in node.props.view) return node.props.view;
      return visit(node.props?.children);
    };
    return drawn.element ? visit(drawn.element) : null;
  };

  test("an admin reads every lead, is offered Add a lead and Take off, and is not offered a lead already named", async () => {
    await withCoLeads();
    const drawn = await w.draw(tabPage.settings, "zach", params());
    const v = viewOf(drawn);
    assert.deepEqual(v.lead.uid, "tess");
    assert.deepEqual(v.coLeads.map((person) => person.uid), ["yusuf", "claudia"]);
    assert.equal(v.roomForALead, true);
    assert.ok(v.leadChoices.every((person) => !["tess", "yusuf", "claudia"].includes(person.uid)));
    assert.match(drawn.text, /Leads · 3/);
    assert.match(drawn.html, /Change the lead/);
    assert.match(drawn.html, /Add a lead/);
    assert.equal((drawn.html.match(/aria-label="Take off: (Tess Okoro|Yusuf Demir|Claudia Reyes)"/g) ?? []).length, 3);
  });

  test("with four leads there is no room for another", async () => {
    fresh();
    await addLeads("yusuf", "claudia", "zach");
    const v = viewOf(await w.draw(tabPage.settings, "zach", params()));
    assert.equal(v.roomForALead, false);
  });

  test("the lead and a co-lead read every lead and are offered none of it", async () => {
    await withCoLeads();
    for (const who of ["tess", "yusuf"]) {
      const drawn = await w.draw(tabPage.settings, who, params());
      const v = viewOf(drawn);
      assert.equal(v.reader, "lead", who);
      assert.deepEqual(v.leadChoices, [], who);
      assert.doesNotMatch(drawn.html, /Change the lead|Add a lead|Take off: (Tess|Yusuf|Claudia)/, who);
      assert.match(drawn.text, /Leads · 3/, who);
    }
  });

  test("the head names every lead", () => {
    assert.equal(leadName.leadsWords([]), "No lead yet");
    assert.equal(leadName.leadsWords(["Tess Okoro"]), "Lead: Tess Okoro");
    assert.equal(leadName.leadsWords(["Tess Okoro", "Yusuf Demir"]), "Leads: Tess Okoro and Yusuf Demir");
    assert.equal(leadName.leadsWords(["A B", "C D", "E F"]), "Leads: A B, C D and E F");
    assert.equal(setUpModel.leadsKicker(1), "Lead");
    assert.equal(setUpModel.leadsKicker(3), "Leads · 3");
    assert.equal(setUpModel.takeOffLeadQuestion("Tess Okoro"), "Take Tess Okoro off as a lead? Nobody is emailed.");
  });

  test("the intake's head over every tab names the co-leads too, and one lead as before", async () => {
    const layout = (await loadTs(join(HUB, "(tabs)", "layout.tsx"))).default;
    const head = (who) => w.draw(({ params: p }) => layout({ children: null, params: p }), who, params());
    fresh();
    assert.match((await head("zach")).text, /Lead: Tess Okoro/);
    await withCoLeads();
    for (const who of ["zach", "tess", "yusuf"]) {
      assert.match((await head(who)).text, /Leads: Tess Okoro, Yusuf Demir and Claudia Reyes/, who);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. The guard: every reader of `leadUid`, and what it does about co-leads
// ---------------------------------------------------------------------------

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");

/** Asks `leadsOf` or `leadsWithStanding`, or carries `coLeadUids` beside the lead: co-leads lead here. */
const ASKS = "asks";
/** Names the lead the term names (`leadUid` keeps its meaning): one person, shown or signed for, never a gate. */
const THE_LEAD = "the lead";
/** The combined form's own reader or writer: its programmes never carry co-leads. */
const COMBINED = "combined";
/** A project's lead, nothing to do with a course. */
const PROJECT = "project";
/**
 * A screen that changes the leads: it sends the intake's writer ONE change (`addLead`, `takeOffLead`, or the lead
 * replaced by `leadUid`), which the writer applies to the list its own transaction reads. Never a list.
 */
const ONE_CHANGE = "one change";

const READERS = {
  // Asks the helper, or carries the co-leads.
  "lib/applications/leads.ts": [ASKS, "the one answer: leadsOf and leadsWithStanding"],
  "lib/firebase/eligibility.ts": [ASKS, "the registry of bars: the co-leads' bar is the lead's"],
  "lib/applications/model.ts": [ASKS, "the programme's shape: coLeadUids beside leadUid, optional, an intake's alone"],
  "lib/applications/intakes/model.ts": [ASKS, "the intake entry's shape: coLeadUids required on an intake"],
  "lib/applications/intakes/normalise.ts": [ASKS, "reads the co-leads and hands them to the hub's reading of the term when there are any"],
  "lib/applications/intakes/parse.ts": [ASKS, "the request's one-lead changes to leadUid and coLeadUids, admin-only keys"],
  "lib/applications/intakes/write.ts": [ASKS, "updateIntake: writes the co-leads, moves the first up, asks roleOnIntake with them"],
  "lib/applications/intakes/access.ts": [ASKS, "roleOnIntake asks leadsWithStanding"],
  "lib/applications/intakes/accountApproval.ts": [ASKS, "inviterStillMay asks leadsWithStanding"],
  "lib/applications/intakes/byHand/add.ts": [ASKS, "Add somebody's gate hands roleOnIntake the co-leads"],
  "lib/applications/intakes/byHand/dialog.ts": [ASKS, "what giving a role needs, for Add somebody, People's menus and a person's panel and page (`addRolesOf`): every lead by name, the lead and co-leads a new lead is added beside"],
  "lib/applications/intakes/byHand/emailTestRecord.ts": [ASKS, "the test emails' gate hands roleOnIntake the co-leads"],
  "lib/applications/intakes/placing/elsewhereTestRecord.ts": [ASKS, "the elsewhere test's gate hands roleOnIntake the co-leads"],
  "lib/applications/intakes/whenFree/askTestRecord.ts": [ASKS, "the free-confirm test's gate hands roleOnIntake the co-leads"],
  "lib/applications/intakes/byHand/facilitatorTest.ts": [ASKS, "the facilitators' email test's gate hands isDecider the co-leads, as Add a facilitator's own gate does"],
  "lib/courses/facilitating/add.ts": [ASKS, "adding a facilitator by hand asks roleOnIntake again in its transaction with the co-leads, as the route's gate does"],
  "lib/courses/facilitating/formStore.ts": [ASKS, "the facilitators' form and its Settings card: the gate hands roleOnIntake the co-leads"],
  "lib/applications/intakes/byHand/invitationTest.ts": [ASKS, "the invitation to facilitate's email test: its gate hands isDecider the co-leads, as the facilitators' email test's does"],
  "lib/courses/facilitating/invitationPage.ts": [ASKS, "the invited person's page names every lead (leadsOf) the intake's gate lets read the answers, asked with the co-leads"],
  "lib/courses/facilitating/intakeAccess.ts": [ASKS, "an application to facilitate's one access (intakeAccessOf): the reader's gate, the decision, Send the email again and the decision email's test hand roleOnIntake or isDecider the co-leads"],
  "lib/applications/intakes/confirmationRecord.ts": [ASKS, "the confirmation test's gate hands isDecider the co-leads"],
  "lib/applications/intakes/decide/outcomeRecord.ts": [ASKS, "the outcome tests' gate hands isDecider the co-leads"],
  "lib/applications/intakes/everybody/load.ts": [ASKS, "reads every lead's account and hands the co-leads to the model"],
  "lib/applications/intakes/everybody/model.ts": [ASKS, "lists each co-lead as a lead, held to the co-leads' bar"],
  "lib/applications/intakes/formAccess.ts": [ASKS, "an intake's own sections: its leads edit them"],
  "lib/applications/intakes/menu.ts": [ASKS, "the menu's entry asks roleOnIntake with the co-leads"],
  "lib/applications/intakes/review/world.ts": [ASKS, "accessOfIntake carries the co-leads to every Review and decide gate"],
  "lib/applications/intakes/setUp/load.ts": [ASKS, "Settings: every lead, and the gate asks roleOnIntake with them"],
  "lib/applications/intakes/view.ts": [ASKS, "IntakeView carries the co-leads (none on a combined form)"],
  "lib/applications/roles.ts": [ASKS, "everyoneNamedOn counts every lead in the round's union; the combined writer's gate is the combined form's"],
  "lib/courses/programmeLead.ts": [ASKS, "the run's lead question asks leadsWithStanding; a sender still names leadUid"],
  "lib/firestore/accountDeletion.ts": [ASKS, "a deleted account comes off the co-leads, the first moving up when it was the lead"],
  "lib/admissions/destroy.ts": [ASKS, "a destroyed term's named people include its co-leads, for the reviewer flag"],
  "features/applications/people/AddSomebody.tsx": [ONE_CHANGE, "Add somebody's Lead card adds one lead: beside the lead, or the lead when there is none"],
  "features/applications/intakeSetUp/WhoSection.tsx": [ONE_CHANGE, "Settings draws every lead, and an admin adds one or takes one off at a time"],
  "lib/applications/people/roleActions.ts": [ONE_CHANGE, "People's row menu and panel add one lead or take one off, whoever leads now; whether somebody leads here is the lead or a co-lead"],
  // The lead, by name, or as one person.
  "lib/applications/intakes/adminLoad.ts": [THE_LEAD, "the admin's list of a course's terms names the lead the term names, as before"],
  "lib/applications/intakes/panel.ts": [THE_LEAD, "that list's panel carries the lead's uid and name; the route that answers it is unchanged"],
  "lib/applications/intakes/home/leadName.ts": [THE_LEAD, "names the one uid it is handed; leadNamesFor asks it for each of leadsOf"],
  "lib/applications/intakes/formState.ts": [THE_LEAD, "the form that adds a course to a term names its first lead; co-leads are added on Settings"],
  "features/courses/IntakeFields.tsx": [THE_LEAD, "that form's lead field"],
  "lib/courses/takeOff/intake.ts": [THE_LEAD, "carries the run's naming lead uid beside the intake; no gate reads it"],
  "lib/courses/unmarkedRegisters.ts": [THE_LEAD, "the job's task goes to one lead's uid or every lead's (registerTaskCompleters, from readRunLeads), the leads first, then the admins"],
  "app/(app)/learn/[runId]/page.tsx": [THE_LEAD, "a comment: the gate it describes is programmeLedBy"],
  // The combined form's.
  "app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/layout.tsx": [COMBINED, "a combined programme's head; an intake's head is IntakeFrame, which asks leadsOf"],
  "features/applications/editor/ProgrammeSetup.tsx": [COMBINED, "the combined form's editor"],
  "features/applications/editor/editorClient.ts": [COMBINED, "the combined form's editor"],
  "lib/applications/editor/parse.ts": [COMBINED, "the combined form's editor"],
  "lib/applications/editor/views.ts": [COMBINED, "the combined form's editor"],
  "lib/applications/editor/write.ts": [COMBINED, "the combined form's editor"],
  "lib/applications/applicant/shape.ts": [COMBINED, "the combined form's applicant view"],
  "lib/applications/decisionDay/letters.ts": [COMBINED, "the combined form's decision day"],
  "lib/applications/freedPlaces/load.ts": [COMBINED, "loadForm answers null for a per-course term"],
  "lib/applications/freedPlaces/offer.ts": [COMBINED, "loadForm answers null for a per-course term"],
  "lib/applications/lifecycle/load.ts": [COMBINED, "the combined form's readiness"],
  "lib/applications/lifecycle/readiness.ts": [COMBINED, "the combined form's readiness"],
  "lib/applications/normalise.ts": [COMBINED, "the combined form's normaliser never reads co-leads"],
  "lib/applications/programmes/list.ts": [COMBINED, "listVisibleForms reads combined forms alone"],
  "lib/applications/review/board.ts": [COMBINED, "the combined form's review"],
  "lib/applications/review/detail.ts": [COMBINED, "the combined form's review"],
  "lib/applications/review/load.ts": [COMBINED, "loadForm answers null for a per-course term"],
  "lib/audience/load.ts": [COMBINED, "listForms reads combined forms alone"],
  "lib/events/eventProgramme.ts": [COMBINED, "listForms reads combined forms alone"],
  "lib/search/load.ts": [COMBINED, "listForms reads combined forms alone"],
  // Projects.
  "features/admin/ProjectCard.tsx": [PROJECT, "a project's lead"],
  "features/admin/ProjectForm.tsx": [PROJECT, "a project's lead"],
  "features/admin/adminMutations.ts": [PROJECT, "a project's lead"],
  "lib/firestore/projects.ts": [PROJECT, "a project's lead"],
};

/**
 * A list of co-leads written out as a literal. WHAT IT SEES: `coLeadUids:` followed by an array written in place, the
 * body a page once built. WHAT IT DOES NOT SEE: a list handed in by name (`{ coLeadUids: next }`). Safe today because
 * no body changes the leads by a list: the intake route's parser (`parseIntakeChange`) reads no `coLeadUids` key at
 * all, only `addLead` and `takeOffLead` (one change a request), so a list sent by any name changes no lead (alone it
 * is refused as a body that says nothing to change), whatever this pattern sees.
 */
const LIST_OF_CO_LEADS = /coLeadUids:\s*\[/;
/**
 * Every file under src that writes out a list of co-leads: each a shape the server reads or carries, never a body a
 * page sends the intake's writer (a page sends one change). Checked both ways: a new file fails until it is listed.
 */
const CO_LEAD_LISTS = {
  "lib/applications/intakes/view.ts": "the intake as staff pages read it: none for a combined form's programme, else a copy of the entry's",
  "lib/applications/intakes/formAccess.ts": "a probe access with nobody but the caller, to ask whether they could decide an intake at all",
  "lib/applications/intakes/normalise.ts": "the hub's reading of an intake's entry carries its co-leads when there are any",
  "lib/applications/intakes/everybody/load.ts": "the programme the list of everybody names carries its co-leads when there are any",
  "lib/applications/intakes/review/world.ts": "an intake's access, copied from its entry for the gate",
  "lib/applications/intakes/byHand/dialog.ts": "the roles Add somebody, People and a person's page are handed (`addRolesOf`): a copy of the entry's co-leads, read to decide what to offer",
  "lib/courses/programmeLead.ts": "the programme a run is named by carries its co-leads when there are any",
  "lib/courses/facilitating/intakeAccess.ts": "an application to facilitate's access, copied from the intake's entry for the gate",
};

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (/\.(ts|tsx)$/.test(name)) yield path;
  }
}

const inSrc = (path) => relative(SRC, path).split(sep).join("/");
const READING = [...walk(SRC)].filter((path) => /\bleadUid\b/.test(readFileSync(path, "utf8")));

describe("4. every file that reads a lead is listed with what it does about co-leads", () => {
  test("every file under src that names leadUid is listed, and every listed file still names it", () => {
    const found = READING.map(inSrc).sort();
    assert.deepEqual(
      found.filter((file) => !(file in READERS)),
      [],
      "A file reads `leadUid` and is not listed. If it is about an intake, ask leadsOf or leadsWithStanding (src/lib/applications/leads.ts), and list it here with its reason.",
    );
    assert.deepEqual(Object.keys(READERS).filter((file) => !found.includes(file)).sort(), [], "listed, and no longer reads leadUid");
  });

  test("each listed file says why, and a file that asks the helper does ask it", () => {
    for (const [file, [kind, why]] of Object.entries(READERS)) {
      assert.ok([ASKS, THE_LEAD, COMBINED, PROJECT, ONE_CHANGE].includes(kind), file);
      assert.ok(why.length > 10, file);
      const code = readFileSync(join(SRC, file), "utf8");
      if (kind === ASKS) assert.match(code, /leadsOf\(|leadsWithStanding\(|coLeadUids/, file);
      if (kind === ONE_CHANGE) {
        assert.match(code, /\{ addLead: /, `${file} adds one lead`);
        assert.doesNotMatch(code, /coLeadUids:\s*\[/, `${file} sends a list of leads`);
      }
    }
    // A one-change sender takes nobody off by sending the lead replaced with nobody.
    for (const [file, [kind]] of Object.entries(READERS)) {
      if (kind === ONE_CHANGE) assert.doesNotMatch(readFileSync(join(SRC, file), "utf8"), /\{ leadUid: null \}|\? \{ leadUid: /, `${file} replaces the lead`);
    }
  });

  test("nothing anywhere under src builds a list of co-leads to send: every list written out is a shape read or carried, listed with why", () => {
    const found = [...walk(SRC)].filter((path) => LIST_OF_CO_LEADS.test(readFileSync(path, "utf8"))).map(inSrc).sort();
    assert.deepEqual(
      found.filter((file) => !(file in CO_LEAD_LISTS)),
      [],
      "A file writes out a list of co-leads and is not listed. A page changes the leads one at a time (`{ addLead }`, `{ takeOffLead }`); a shape the server reads or carries is listed in CO_LEAD_LISTS with why.",
    );
    assert.deepEqual(Object.keys(CO_LEAD_LISTS).filter((file) => !found.includes(file)).sort(), [], "listed, and no longer writes a list of co-leads");
    for (const [file, why] of Object.entries(CO_LEAD_LISTS)) {
      assert.ok(why.length > 10, file);
      assert.ok(!file.startsWith("features/") && !file.startsWith("app/"), `${file}: a screen or a route never writes out a list of co-leads`);
      assert.doesNotMatch(readFileSync(join(SRC, file), "utf8"), /saveIntakeRequest|IntakeBody|leadChangeBody/, `${file} is sent to the writer`);
    }
    // Red: the pattern sees the bodies a page once built, inside a function or in a ternary.
    for (const body of ["{ coLeadUids: [...roles.coLeadUids, uid] }", "? { leadUid: uid } : { coLeadUids: [] }", "{coLeadUids:[x]}"]) {
      assert.match(body, LIST_OF_CO_LEADS, body);
    }
    assert.doesNotMatch("{ addLead: uid }", LIST_OF_CO_LEADS);
  });

  test("the hub's gates ask the helper, never the lead's bar by itself", () => {
    for (const file of ["lib/applications/access.ts", "lib/applications/intakes/access.ts", "lib/applications/intakes/accountApproval.ts"]) {
      const code = readFileSync(join(SRC, file), "utf8");
      assert.match(code, /leadsWithStanding\(/, file);
      assert.doesNotMatch(code, /"admissionRounds\.leadUid"/, file);
    }
    assert.match(readFileSync(join(SRC, "lib/courses/requests/load.ts"), "utf8"), /leadsOf\(programme\)\.includes\(actor\.uid\)/);
  });
});

// ---------------------------------------------------------------------------
// 5. Roles given from People: Add somebody's Reviewer and Lead
// ---------------------------------------------------------------------------

const dialog = await lib("applications", "intakes", "byHand", "dialog.ts");
const R = await lib("applications", "intakes", "byHand", "roleWords.ts");
const reviewersRoute = await formRoute("programmes", "[programmeId]", "review", "setup", "reviewers");
const addReviewer = (uid, who, programmeId = INTAKE) => call(uid, reviewersRoute.PUT, { roundId: TERM, programmeId }, { body: { add: who } });

describe("5. Add somebody gives a reviewer (an admin or a lead) and a lead (an admin), and emails nobody", () => {
  test("the dialog is handed who may hold a role, who leads and reviews, and whether the reader may make a lead", async () => {
    await withCoLeads();
    for (const [who, reader] of [["zach", "admin"], ["tess", "lead"], ["yusuf", "lead"]]) {
      const view = await dialog.loadAddDialog(world.db, userOf(who), TERM, INTAKE, NOW);
      assert.equal(view.roles.reader, reader, who);
      const eligible = new Map(view.roles.eligible.map((each) => [each.uid, each.admin]));
      assert.equal(eligible.get("zach"), true, who);
      assert.equal(eligible.get("yusuf"), false, who);
      assert.equal(eligible.has("amara"), false, `${who}: a member holds no role`);
      assert.equal(eligible.has("cole"), false, `${who}: committee off the SU's list holds no role`);
      assert.deepEqual(view.roles.leadNames, ["Tess Okoro", "Yusuf Demir", "Claudia Reyes"], who);
      assert.deepEqual([view.roles.leadUid, view.roles.coLeadUids, view.roles.reviewerUids], ["tess", ["yusuf", "claudia"], ["lloyd"]], who);
      assert.equal(view.roles.roomForALead, true, who);
      assert.equal(view.roles.courseName, "AGI Strategy", who);
    }
    for (const who of ["lloyd", "nadia", "amara", "cole"]) {
      assert.equal(await dialog.loadAddDialog(world.db, userOf(who), TERM, INTAKE, NOW), null, who);
    }
  });

  test("a lead and an admin add a reviewer through the reviewers' route; nobody else can, and nobody is emailed", async () => {
    fresh();
    for (const who of ["lloyd", "nadia", "amara", "cole"]) {
      const refused = await addReviewer(who, "yusuf");
      // Exactly 404: the reviewers' route tells anybody but an admin and the intake's leads there is nothing here.
      assert.equal(refused.status, 404, `${who}: ${JSON.stringify(refused.body)}`);
    }
    assert.ok(!entry().reviewerUids.includes("yusuf"));
    assert.equal((await addReviewer("tess", "yusuf")).status, 200);
    assert.ok(entry().reviewerUids.includes("yusuf"));
    assert.equal((await addReviewer("zach", "claudia")).status, 200);
    const below = await addReviewer("zach", "cole");
    assert.equal(below.status, 400, "somebody off the SU's list is refused by the server too");
    assert.deepEqual(world.mail, []);
  });

  test("an admin's Lead adds them beside the lead; a lead's is refused; nobody is emailed", async () => {
    fresh();
    assert.equal((await put("tess", { addLead: "yusuf" })).status, 403);
    assert.equal((await put("zach", { addLead: "yusuf" })).status, 200);
    assert.deepEqual(leads.leadsOf(entry()), ["tess", "yusuf"]);
    assert.deepEqual(world.mail, []);
  });

  test("what making a lead says, word for word", () => {
    assert.equal(R.makeLeadTitle("Yusuf Demir"), "Make Yusuf Demir a lead of this intake?");
    assert.equal(R.nowAndAfter("Yusuf", ["Reviewer"]), "Reviewer now. Yusuf will be Lead and Reviewer.");
    assert.equal(R.nowAndAfter("Yusuf", []), "Yusuf will be Lead.");
    assert.equal(R.leadCanTitle("AGI Strategy", "Spring 2027"), "On AGI Strategy, Spring 2027, a lead can");
    assert.deepEqual(R.LEAD_CAN, [
      "Offer places and decide applications",
      "Place and move people, add somebody, or take somebody off",
      "Open any session, find cover, and take or correct its register",
      "Read everybody’s work, the feedback and the facilitators’ reports",
    ]);
    assert.ok(!R.LEAD_CAN.some((line) => /certificate/i.test(line)), "certificates are not built, so not said");
    assert.equal(R.staysALead(["Tess Okoro"]), "Tess Okoro stays a lead too.");
    assert.equal(R.staysALead(["Tess Okoro", "Claudia Reyes"]), "Tess Okoro and Claudia Reyes stay leads too.");
    assert.equal(R.staysALead([]), null);
    assert.equal(R.canLeadBecause("Yusuf", false), "Yusuf is on the SU’s committee list, so they can lead.");
    assert.equal(R.canLeadBecause("Zach", true), "Zach is an admin, so they can lead.");
    assert.equal(R.findsItUnderCourses("Yusuf"), "Nobody is emailed. Yusuf will find this intake under Courses in the menu.");
    assert.equal(R.makeALead("Yusuf"), "Make Yusuf a lead");
    assert.equal(R.addAsReviewer("Yusuf"), "Add Yusuf as a reviewer");
    assert.equal(R.NOT_ON_THE_LIST, "Not on the SU’s committee list");
    for (const words of [R.makeALead("Yusuf"), R.addAsReviewer("Yusuf")]) assert.doesNotMatch(words, /email/i);
  });

  test("the dialog's source: two more cards, the Lead card for an admin alone, and the role's one button", () => {
    const code = readFileSync(join(SRC, "features", "applications", "people", "AddSomebody.tsx"), "utf8");
    assert.match(code, /roles\?\.reader === "admin"\s*\n?\s*\? \[\{ value: "lead" as const/);
    assert.match(code, /await changeReviewer\(roles\.reviewApi, \{ add: chosen\.uid \}\)/);
    assert.match(code, /await saveIntakeRequest\(termId, intakeId, \{ addLead: chosen\.uid \}\)/);
    assert.match(code, /!standing \? R\.NOT_ON_THE_LIST/);
  });

  test("the role cards, drawn for each person chosen: shut below the bar, shut for a role already held, and the Lead card an admin's alone", async () => {
    const { roleCardsFor } = await loadTs(join("features", "applications", "people", "AddSomebody.tsx"));
    await withCoLeads();
    const cards = async (reader, chosen) => {
      const view = await dialog.loadAddDialog(world.db, userOf(reader), TERM, INTAKE, NOW);
      return roleCardsFor(chosen ? { uid: chosen } : null, view.roles).options.map((card) => [card.value, card.note, card.disabled === true]);
    };
    // Nobody chosen yet: every card open, with its role's line.
    assert.deepEqual((await cards("zach", null)).slice(1), [["reviewer", R.REVIEWER_LINE, false], ["lead", R.LEAD_LINE, false]]);
    // Somebody below the bar: both cards shut, saying why.
    world.db.poke("users/cole", { role: "committee", suRecognised: false });
    assert.deepEqual((await cards("zach", "cole")).slice(1), [["reviewer", R.NOT_ON_THE_LIST, true], ["lead", R.NOT_ON_THE_LIST, true]]);
    // A reviewer already: that card shut; a lead already: the Lead card shut.
    assert.deepEqual((await cards("zach", "lloyd")).slice(1)[0], ["reviewer", R.ALREADY_REVIEWS, true]);
    assert.deepEqual((await cards("zach", "yusuf")).slice(1)[1], ["lead", R.ALREADY_LEADS, true]);
    // A lead reads no Lead card at all: only an admin makes a lead.
    assert.deepEqual((await cards("tess", null)).map(([value]) => value), ["participant", "reviewer"]);
    assert.deepEqual((await cards("yusuf", null)).map(([value]) => value), ["participant", "reviewer"]);
  });
});

// ---------------------------------------------------------------------------
// 6. The team's notes: the quiet line by both fields, in the one shared component
// ---------------------------------------------------------------------------

describe("6. the team's notes ask for words fit to be read by the person they describe", () => {
  test("both the new note's field and a note being changed carry the quiet line, described by it", () => {
    const code = readFileSync(join(SRC, "features", "admin", "memberNotes", "PersonNotes.tsx"), "utf8");
    for (const id of ["`new-note-${uid}-may-read`", "`edit-${note.id}-may-read`"]) {
      assert.ok(code.includes(`aria-describedby={${id}}`), id);
      assert.ok(code.includes(`<MayReadLine id={${id}} />`), id);
    }
    assert.equal(code.split("<CountedTextarea").length - 1, 2, "a third notes field would need the line too");
  });
});

// ---------------------------------------------------------------------------
// 7. Who names one lead, and why: every caller of the one-lead reader, both ways
// ---------------------------------------------------------------------------

/**
 * `readRunLead` names ONE lead (the first who stands). A sentence that tells a
 * member, an applicant or a facilitator who reads or decides something of
 * theirs names EVERY lead, through `readRunLeads` and the one helper that
 * joins their names (`src/lib/courses/leadNames.ts`); an email a lead sends is
 * signed through `readSigningLead`. So every file that still calls
 * `readRunLead(` is listed here with why one name is enough, and a new caller
 * fails until somebody says why. Kinds: ONE_STAFF (read by an admin or a lead
 * only), ONE_ASK (a name to ask or talk to, saying nothing about who reads or
 * decides), ONE_ANY (asks whether any lead stands), ONE_COMBINED (a combined form's
 * programme, which has one lead), ONE_LEFT (tells a person who decides; listed to
 * be moved to every lead).
 */
const ONE_STAFF = "staff only: the first lead who stands is enough";
const ONE_ASK = "a name to ask: says nothing about who reads or decides";
const ONE_ANY = "asks whether any lead stands, which the first who stands answers";
const ONE_COMBINED = "a combined form's programme, which has one lead";
const ONE_LEFT = "tells a person who decides, and still names one lead";
const ONE_LEAD_READERS = {
  "app/(app)/learn/[runId]/group/[groupId]/page.tsx": [ONE_ASK, "an archived group's notice tells its facilitator who to ask; the page's lines about who reads name every lead"],
  "lib/applications/handover/runProgramme.ts": [ONE_COMBINED, "reads combined forms alone"],
  "lib/applications/intakes/everybody/load.ts": [ONE_STAFF, "the People list's cover rows, read by an admin or a lead"],
  "lib/courses/facilitatorGuide/weekRows.ts": [ONE_ANY, "whether a lead loads the facilitators' guide"],
};

/**
 * Files drawn for members or facilitators, by AUDIENCE wherever they sit in the tree: never staff only. A facilitator
 * presses Push and reads its answer; the group page's loader feeds the facilitator's page; the guide's rows are the
 * facilitators'. The prefixes below hold every page and words file under them besides.
 */
const READ_BY_MEMBERS_OR_FACILITATORS = new Set([
  "app/api/courses/groups/[groupId]/attendance/push/route.ts",
  "lib/courses/groupPage/load.ts",
  "lib/courses/facilitatorGuide/weekRows.ts",
  "lib/courses/coursework/questionLoad.ts",
  "lib/courses/sharedNotes/readers.ts",
]);
const facesMembersOrFacilitators = (path) =>
  READ_BY_MEMBERS_OR_FACILITATORS.has(path) ||
  path.startsWith("app/(app)/learn/") ||
  path.startsWith("lib/surveys/") ||
  path.startsWith("features/courses/");

/** Files under `src` that call the one-lead reader, as paths relative to `src`. */
function oneLeadCallers(dir = SRC, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) oneLeadCallers(path, out);
    else if (/\.tsx?$/.test(name) && callsOneLead(readFileSync(path, "utf8"))) out.push(relative(SRC, path).split(sep).join("/"));
  }
  return out;
}

/** Whether source calls `readRunLead(` itself (never `readRunLeads(`), its comments left out. */
function callsOneLead(text) {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ");
  return /\breadRunLead\s*\(/.test(code) && !/^export async function readRunLead\(/m.test(code);
}

describe("7. every caller of the one-lead reader says why one name is enough", () => {
  test("the scanner sees a call, and not the plural reader, a comment or the definition", () => {
    assert.equal(callsOneLead("const lead = await readRunLead(db, runId);"), true);
    assert.equal(callsOneLead("const leads = await readRunLeads(db, runId);"), false);
    assert.equal(callsOneLead("// readRunLead(db, runId) names one lead\nconst x = 1;"), false);
    assert.equal(callsOneLead("export async function readRunLead(\n  db: Firestore,\n) {}"), false);
  });

  test("every caller is listed with its reason, and every listed file still calls it", () => {
    const callers = oneLeadCallers().sort();
    const unlisted = callers.filter((path) => !(path in ONE_LEAD_READERS));
    assert.deepEqual(unlisted, [], "a new reader of ONE lead: if it tells a person who reads or decides something of theirs, ask readRunLeads and the names helper; otherwise list it here with why");
    for (const [path, [kind, why]] of Object.entries(ONE_LEAD_READERS)) {
      assert.ok(callers.includes(path), `${path} no longer calls readRunLead: take it off the list`);
      assert.ok([ONE_STAFF, ONE_ASK, ONE_ANY, ONE_COMBINED, ONE_LEFT].includes(kind), `${path}: an unknown kind`);
      assert.ok(typeof why === "string" && why.length > 20, `${path}: a reason`);
    }
  });

  test("no member's or facilitator's page is listed as staff only, read by audience as well as by place", () => {
    // Red cases: a facilitator's route and loader outside the prefixes are seen; a staff tab is not.
    assert.equal(facesMembersOrFacilitators("app/api/courses/groups/[groupId]/attendance/push/route.ts"), true);
    assert.equal(facesMembersOrFacilitators("lib/courses/groupPage/load.ts"), true);
    assert.equal(facesMembersOrFacilitators("app/(app)/learn/[runId]/leave/page.tsx"), true);
    assert.equal(facesMembersOrFacilitators("lib/courses/programmeOverview.ts"), false);
    for (const path of READ_BY_MEMBERS_OR_FACILITATORS) assert.ok(statSync(join(SRC, path)).isFile(), `${path} is not a file`);
    for (const [path, [kind]] of Object.entries(ONE_LEAD_READERS)) {
      if (facesMembersOrFacilitators(path)) {
        assert.notEqual(kind, ONE_STAFF, `${path} is drawn for members or facilitators, so it is never staff only`);
      }
    }
  });

  test("the lines a member or a facilitator reads about who reads take their names from the one helper", () => {
    const words = [
      "lib/courses/fillInWords.ts",
      "lib/courses/handIns/words.ts",
      "lib/courses/weekWork/words.ts",
      "lib/courses/writtenAnswerWords.ts",
      "lib/courses/sharedNotes/words.ts",
      "lib/courses/facilitatorPageWords.ts",
      "lib/courses/facilitatorWeek/words.ts",
      "lib/courses/leavingWords.ts",
      "lib/courses/sessionReports/words.ts",
      "lib/courses/memberPageWords.ts",
      "lib/courses/guide/words.ts",
      "lib/surveys/words.ts",
      "lib/surveys/checkIns/words.ts",
      "features/courses/registerEndingWords.ts",
      "lib/email/registerReminderEmail.ts",
      "lib/applications/intakes/apply/groupAskWords.ts",
      "lib/courses/fourChoices/words.ts",
      "lib/courses/facilitating/applyWords.ts",
      "lib/courses/facilitating/invitationWords.ts",
      "lib/courses/facilitatorAsks/words.ts",
      "lib/courses/askAgain/words.ts",
    ];
    for (const path of words) {
      const code = readFileSync(join(SRC, path), "utf8");
      assert.match(code, /from "(?:\.\.?\/|@\/lib\/courses\/)(?:\.\.\/)*leadNames"/, `${path} no longer names its leads through the one helper`);
      assert.match(code, /\bLeadNames\b/, `${path}: a lead's slot that takes every lead`);
    }
  });
});

// ---------------------------------------------------------------------------
// 8. Asking for a different group: the person is told every lead who decides it
// ---------------------------------------------------------------------------

const askStore = await lib("applications", "intakes", "apply", "groupAskStore.ts");
const askWords = await lib("applications", "intakes", "apply", "groupAskWords.ts");
const ASKER = session("odette", "member", false, "Odette Varga");
const ASK_RUN = RUN.agiSpring;
const ASK_GROUPS = { first: "agi-spring-first__grp00801", second: "agi-spring-second__grp00802" };
const ASK_SENT = new Date("2026-12-04T11:20:00Z");

/**
 * Spring's AGI intake led by Tess with `coLeads` beside her, and Odette, who said yes to her place, was told her group
 * and is asked to accept it: the page for asking for a different group is hers to open.
 */
function freshAsk(coLeads = []) {
  const seed = applySeed({ intake: { week1: "2027-02-22" } });
  seed[TERM_PATH].programmes[INTAKE].coLeadUids = [...coLeads];
  seed["users/cole"] = userDoc(COLE);
  seed[`users/${ASKER.uid}`] = userDoc(ASKER);
  seed[`courseRuns/${ASK_RUN}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-22", groupsGoOutOn: GROUPS_OUT });
  const slot = (weekday) => ({ weekday, startTimeLocal: "16:30", durationMinutes: 90, location: "Room 4", meetingUrl: null, notes: "" });
  seed[`courseGroups/${ASK_GROUPS.first}`] = groupDoc({ runId: ASK_RUN, name: "First group", session: slot(2), campus: "jubilee", facilitatorUids: [], capacity: null, memberCount: 1 });
  seed[`courseGroups/${ASK_GROUPS.second}`] = groupDoc({ runId: ASK_RUN, name: "Second group", session: slot(4), campus: "jubilee", facilitatorUids: [], capacity: null, memberCount: 0 });
  seed[appPath(ASKER.uid)] = {
    termId: TERM,
    intakeId: INTAKE,
    uid: ASKER.uid,
    courseId: null,
    email: ASKER.email,
    displayName: ASKER.displayName,
    stage: "sent",
    answers: {},
    sharedSnapshot: null,
    sentAt: ASK_SENT,
    afterDeadline: false,
    createdAt: ASK_SENT,
    updatedAt: ASK_SENT,
    via: "form",
    result: { outcome: "accept", sentAt: ASK_SENT, message: "", bookingLink: null, suggestedIntake: null, replyBy: null, groupsBy: GROUPS_OUT },
    reply: { answer: "coming", at: ASK_SENT, reason: "" },
  };
  seed[`courseEnrolments/${ASK_RUN}__${ASKER.uid}`] = {
    runId: ASK_RUN,
    uid: ASKER.uid,
    courseId: "c",
    groupId: ASK_GROUPS.first,
    status: "active",
    role: "learner",
    allocatedEmailAt: new Date("2027-01-06T09:40:00Z"),
    toldGroupId: ASK_GROUPS.first,
    groupReplyBy: "2027-02-03",
  };
  w.reset(seed);
  w.at(NOW);
}

const askPage = () => askStore.loadGroupAskPage(world.db, ASKER.uid, TERM, INTAKE, new Date());

describe("8. asking for a different group names every lead who decides the ask", () => {
  test("the two notes: one lead word for word as before, two and three with the verb agreeing, and nobody", () => {
    const after = " One of them will email you.";
    const group = "Your place is safe while we sort out the group.";
    const offer = "It’s safe while we sort out the group.";
    assert.equal(askWords.groupAskNote(["Tess"]), `${group} Your ask goes to Tess, who leads the course, and NAISI’s admins.${after}`);
    assert.equal(askWords.groupAskNote(["Tess", "Yusuf"]), `${group} Your ask goes to Tess and Yusuf, who lead the course, and NAISI’s admins.${after}`);
    assert.equal(askWords.groupAskNote(["Tess", "Yusuf", "Claudia"]), `${group} Your ask goes to Tess, Yusuf and Claudia, who lead the course, and NAISI’s admins.${after}`);
    assert.equal(askWords.groupAskNote([]), `${group} Your ask goes to NAISI’s admins.${after}`);
    assert.equal(askWords.offerAskNote(["Tess"]), `${offer} Your ask goes to Tess, who leads the course, and NAISI’s admins.${after}`);
    assert.equal(askWords.offerAskNote(["Tess", "Yusuf"]), `${offer} Your ask goes to Tess and Yusuf, who lead the course, and NAISI’s admins.${after}`);
    assert.equal(askWords.offerAskNote([]), `${offer} Your ask goes to NAISI’s admins.${after}`);
    // A name's spaces are tidied as before, and an empty name is nobody.
    assert.equal(askWords.groupAskNote(["  Tess   Hale ", ""]), `${group} Your ask goes to Tess Hale, who leads the course, and NAISI’s admins.${after}`);
  });

  test("the page hands every lead who stands, the lead first, each by the name they go by", async () => {
    freshAsk();
    const one = await askPage();
    assert.equal(one.state, "ask");
    assert.deepEqual(one.leads, ["Tess"], "one lead: as before");
    freshAsk(["yusuf", "claudia"]);
    const three = await askPage();
    assert.equal(three.state, "ask");
    assert.deepEqual(three.leads, ["Tess", "Yusuf", "Claudia"]);
    assert.equal(
      askWords.groupAskNote(three.leads),
      "Your place is safe while we sort out the group. Your ask goes to Tess, Yusuf and Claudia, who lead the course, and NAISI’s admins. One of them will email you.",
    );
  });

  test("a lead below the bar decides no ask, so is not named; with nobody who stands, the admins alone", async () => {
    freshAsk(["yusuf", "claudia"]);
    world.db.poke("users/yusuf", { suRecognised: false });
    assert.deepEqual((await askPage()).leads, ["Tess", "Claudia"]);
    world.db.poke("users/tess", { suRecognised: false, role: "member" });
    assert.deepEqual((await askPage()).leads, ["Claudia"]);
    world.db.poke("users/claudia", { suRecognised: false });
    const none = await askPage();
    assert.deepEqual(none.leads, []);
    assert.equal(askWords.groupAskNote(none.leads), "Your place is safe while we sort out the group. Your ask goes to NAISI’s admins. One of them will email you.");
  });

  test("the page reads every lead through the intake's own list, never the lead's field by itself", () => {
    const code = readFileSync(join(SRC, "lib", "applications", "intakes", "apply", "groupAskStore.ts"), "utf8");
    assert.match(code, /leadsOf\(ctx\.entry\)/);
    assert.match(code, /leadsWithStanding\(standingUserOf\(/);
    assert.doesNotMatch(code, /\bentry\.leadUid\b/);
  });
});

// ---------------------------------------------------------------------------
// 9. The review's lines: every lead named, "you" first to a lead who reads them, and one lead word for word as before
// ---------------------------------------------------------------------------

const names = await lib("courses", "leadNames.ts");
const ending = await loadTs(join("features", "courses", "registerEndingWords.ts"));
const groupWords = await lib("courses", "groupPage", "words.ts");
const drawWords = await lib("courses", "drawCard", "words.ts");
const ownWeek = await lib("courses", "groupWeekWork", "words.ts");
const courseworkWords = await lib("courses", "coursework", "words.ts");
const sharedWords = await lib("courses", "sharedNotes", "words.ts");
const facilitatorWeekWords = await lib("courses", "facilitatorWeek", "words.ts");
const takeOffWords = await lib("courses", "takeOff", "intakeWords.ts");
const weekWorkWords = await lib("courses", "weekWork", "words.ts");
const memberWords = await lib("courses", "memberPageWords.ts");
const TWO = [{ uid: "tess", firstName: "Tess" }, { uid: "odile", firstName: "Odile" }];

describe("9. every lead is named in the lines the review found naming one, and a lead reading them is \"you\"", () => {
  test("the helper: \"you\" first to a lead, every other lead after; an admin reads every lead; two who share a name are two", () => {
    assert.deepEqual(names.leadsSaidTo([TWO[0]], "tess"), ["you"], "one lead, reading: as before");
    assert.deepEqual(names.leadsSaidTo([TWO[0]], "an-admin"), ["Tess"], "one lead, an admin reading: as before");
    assert.deepEqual(names.leadsSaidTo(TWO, "odile"), ["you", "Tess"]);
    assert.deepEqual(names.leadsSaidTo(TWO, null), ["Tess", "Odile"]);
    assert.deepEqual(names.leadsSaidTo([], "tess"), []);
    assert.deepEqual(names.leadNamesOf(["Sam", "Sam"]), ["Sam", "Sam"], "two leads called Sam are two people");
    assert.equal(names.leadsInWords(["Sam", "Sam"]), "Sam and Sam");
    assert.equal(names.leadsVerb(["Sam", "Sam"], "sees", "see"), "see");
    assert.equal(names.leadsOrAnAdminWords("Tess"), "Tess or an admin");
    assert.equal(names.leadsOrAnAdminWords(["Tess", "Odile"]), "Tess, Odile or an admin");
    assert.equal(names.leadsOrAnAdminWords([]), "an admin");
  });

  test("Push: who marks next week ready, for one lead as before and for two", () => {
    const words = (reader, leads) => ending.unpublishedPushWords(3, ending.marksReadyOf(reader, leads));
    const lead = "Week 3 isn’t published yet, so nobody was emailed.";
    assert.equal(words({ uid: "claudia", isAdmin: false }, [TWO[0]]), `${lead} Tess marks it ready.`, "a facilitator, one lead");
    assert.equal(words({ uid: "tess", isAdmin: false }, [TWO[0]]), `${lead} Marking it ready publishes it.`, "the lead");
    assert.equal(words({ uid: "an-admin", isAdmin: true }, TWO), `${lead} Mark it ready, then use Resend on this register.`);
    assert.equal(words({ uid: "claudia", isAdmin: false }, []), `${lead} An admin marks it ready.`);
    assert.equal(words({ uid: "claudia", isAdmin: false }, TWO), `${lead} Tess and Odile mark it ready.`, "a facilitator, two leads");
    assert.equal(words({ uid: "odile", isAdmin: false }, TWO), `${lead} Marking it ready publishes it.`, "a co-lead is never told another lead marks it");
    assert.equal(
      ending.notReadyPushWords(3, ending.marksReadyOf({ uid: "claudia", isAdmin: false }, TWO)),
      "Week 3 isn’t marked ready yet, so nobody was emailed. Tess and Odile mark it ready.",
    );
    const route = readFileSync(join(SRC, "app", "api", "courses", "groups", "[groupId]", "attendance", "push", "route.ts"), "utf8");
    assert.match(route, /readRunLeads\(db, runId\)/);
    assert.match(route, /marksReadyOf\(\{ uid: actor\.uid, isAdmin: false \}, leads\)/);
  });

  test("the group page's facilitator lines, the draw card's and a facilitator's own week, for one lead and two", () => {
    assert.equal(groupWords.facilitatorWhoLine("Tess"), "Tess or an admin changes the regular time or room.");
    assert.equal(groupWords.facilitatorWhoLine(["Tess", "Odile"]), "Tess, Odile or an admin changes the regular time or room.");
    assert.equal(groupWords.facilitatorWhoLine(null), "An admin changes the regular time or room.");
    assert.equal(groupWords.facilitatorCanLine("Tess"), "You can change one week and set the link. Tess or an admin changes the regular time.");
    assert.equal(groupWords.facilitatorCanLine(["Tess", "Odile"]), "You can change one week and set the link. Tess, Odile or an admin changes the regular time.");
    assert.equal(groupWords.facilitatorCanLine(null), "You can change one week and set the link. An admin changes the regular time.");
    assert.match(drawWords.casesNotSetWords(4, "Tess"), / To give them out, ask Tess or an admin to change the week\.$/);
    assert.match(drawWords.casesNotSetWords(4, ["Tess", "Odile"]), / To give them out, ask Tess, Odile or an admin to change the week\.$/);
    assert.match(drawWords.casesNotSetWords(4, null), / To give them out, an admin can change the week\.$/);
    assert.match(drawWords.pickedWords(4, "Pick a path", ["Tess", "Odile"]), / If you meant to hand them out, ask Tess, Odile or an admin to change the week\.$/);
    const own = (leadFirstName) => ownWeek.ownWeekLine({ firstName: "Kai", weekNumber: 2, text: "Done late", leadFirstName });
    assert.equal(own("Tess"), "Kai’s own week 2: done late. Tess and admins only.");
    assert.equal(own(["Tess", "Odile"]), "Kai’s own week 2: done late. Tess, Odile and admins only.");
    assert.equal(own(null), "Kai’s own week 2: done late. Admins only.");
    // To one of several leads, "you" first, as every staff line says it.
    assert.equal(own(names.leadsSaidTo([{ uid: "tess", firstName: "Tess" }, { uid: "odile", firstName: "Odile" }], "odile")), "Kai’s own week 2: done late. You, Tess and admins only.");
    assert.equal(own(names.leadsSaidTo([{ uid: "tess", firstName: "Tess" }, { uid: "odile", firstName: "Odile" }], "tess")), "Kai’s own week 2: done late. You, Odile and admins only.");
    // Only "you" is given a capital: a lead's first name stored in lower case is drawn as stored, so a combined form's
    // group page reads byte for byte as it did before "you" was said here (the phrase as it is, then " only.").
    for (const stored of ["perpetua", ["perpetua", "cosimo"], "Perpetua", ["cosimo", "Perpetua"]]) {
      assert.equal(own(stored), `Kai’s own week 2: done late. ${names.leadsAndAdminsWords(stored)} only.`, JSON.stringify(stored));
    }
    assert.equal(own("perpetua"), "Kai’s own week 2: done late. perpetua and admins only.");
    assert.equal(own(names.leadsSaidTo([{ uid: "lead-p", firstName: "perpetua" }, { uid: "lead-c", firstName: "cosimo" }], "lead-c")), "Kai’s own week 2: done late. You, perpetua and admins only.");
    const load = readFileSync(join(SRC, "lib", "courses", "groupPage", "load.ts"), "utf8");
    assert.match(load, /readRunLeads\(db, run\.id, found\)/);
    // CHANGED ON PURPOSE: the facilitators' own weeks say "you" to one of several leads; the view still names each.
    assert.equal(load.match(/leadFirstName: leadNameSlotOf\(leads\) \|\| null/g)?.length, 1, "the view");
    assert.match(load, /leadFirstName: leads\.length > 1 \? leadsSaidTo\(leads, viewerUid\) : leadNameSlotOf\(leads\) \|\| null/, "the facilitators' own weeks");
  });

  test("the staff lines: one lead as before, every lead to an admin, \"you\" then the others to a co-lead", () => {
    const said = (reader) => names.leadsSaidTo(TWO, reader);
    // Coursework.
    assert.equal(courseworkWords.courseworkWhoLine({ firstName: "Tess", isReader: false }), "Only Tess and admins can open Coursework. Open a name to read everything that person wrote.");
    assert.equal(courseworkWords.courseworkWhoLine({ firstName: ["you"], isReader: false }), "Only you and admins can open Coursework. Open a name to read everything that person wrote.");
    assert.equal(courseworkWords.courseworkWhoLine({ firstName: said("odile"), isReader: false }), "Only you, Tess and admins can open Coursework. Open a name to read everything that person wrote.");
    assert.equal(courseworkWords.courseworkWhoLine({ firstName: said(null), isReader: false }), "Only Tess, Odile and admins can open Coursework. Open a name to read everything that person wrote.");
    assert.equal(courseworkWords.courseworkWhoLine(null), "Only admins can open Coursework. Open a name to read everything that person wrote.");
    // A facilitator's own work on the page of one question.
    assert.equal(facilitatorWeekWords.facilitatorsOwnLine({ firstName: ["you"], isReader: false }), "Only you and admins read these. They’re never read out.");
    assert.equal(facilitatorWeekWords.facilitatorsOwnLine({ firstName: said("odile"), isReader: false }), "Only you, Tess and admins read these. They’re never read out.");
    assert.equal(facilitatorWeekWords.facilitatorsOwnLine({ firstName: said(null), isReader: false }), "Only Tess, Odile and admins read these. They’re never read out.");
    // The notes shared with a group, on the Attendance tab: to a lead, the OTHER leads.
    const shared = (leadFirstName, reader) => sharedWords.sharedNotesWhoLine({ groupName: "Group K", reader, leadFirstName });
    assert.equal(shared([], "lead"), "Everyone in Group K, its facilitators, you and admins can see these.");
    assert.equal(shared(["Tess"], "lead"), "Everyone in Group K, its facilitators, you, Tess and admins can see these.");
    assert.equal(shared(["Tess", "Odile"], "admin"), "Everyone in Group K, its facilitators, Tess, Odile and admins can see these.");
    // The take-off sheet's flag part, an admin's.
    const copies = (leadFirstName) => takeOffWords.flagPart({ firstName: "Kai", leadFirstName, lookAgainOn: "2027-09-01" }).copies;
    assert.equal(copies("Tess"), "The flag copies the reason above, which Tess can read. Tess isn’t shown the flag.");
    assert.equal(copies(["Tess", "Odile"]), "The flag copies the reason above, which Tess and Odile can read. Tess and Odile aren’t shown the flag.");
    assert.equal(copies([]), "The flag copies the reason above. Only admins are shown the flag.");
    // The Overview's task line, and the pages that hand these lines their names, read every lead.
    assert.equal(names.leadsAndAdminsWords(names.leadsSaidTo([TWO[0]], "tess")), "you and admins");
    assert.equal(names.leadsAndAdminsWords(names.leadsSaidTo(TWO, "odile")), "you, Tess and admins");
    const src = (...path) => readFileSync(join(SRC, ...path), "utf8");
    assert.match(src("lib", "courses", "programmeOverview.ts"), /return leadsAndAdminsWords\(leadsSaidTo\(leads, viewer\.uid\)\);/);
    assert.match(src("lib", "courses", "coursework", "tabLoad.ts"), /leadsSaidTo\(leads, viewer === "lead" \? actor\.uid : null\)/);
    const attendance = src("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "(tabs)", "attendance", "page.tsx");
    assert.match(attendance, /leadsSaidTo\(leadsRead\.perCourse, readerUid\)/);
    assert.match(src("lib", "courses", "coursework", "questionLoad.ts"), /\["you", \.\.\.leadNamesOf\(input\.otherLeadFirstNames\)\]/);
    assert.match(src("app", "api", "courses", "runs", "[runId]", "enrolments", "[uid]", "remove", "route.ts"), /leadFirstNamesOf\(leads\.filter\(\(lead\) => lead\.uid !== input\.actor\.uid\)\)/);
  });

  test("a lead who facilitates the member's group is named once; two leads who share a first name are both named", () => {
    const answer = (names, lead) => weekWorkWords.answerReadersWords({ kind: "facilitators", names }, lead);
    assert.equal(answer(["Fern"], "Tess"), "Once you send it, or once your session has started, Fern, Tess and admins can read your written answer.");
    assert.equal(answer(["Fern"], ["Fern", "Tess"]), "Once you send it, or once your session has started, Fern, Tess and admins can read your written answer.");
    assert.equal(memberWords.readersWords(["Fern"], ["Fern", "Tess"]), "Fern, Tess and admins");
    assert.equal(memberWords.readersWords(["Kai"], ["Sam", "Sam"]), "Kai, Sam, Sam and admins", "two leads called Sam");
    const block = readFileSync(join(SRC, "features", "courses", "weekBlocks", "BlockWeek.tsx"), "utf8");
    assert.match(block, /leadNamesOf\(leadFirstName\)\.filter\(\(name\) => !groupFacilitatorNames\.includes\(name\)\)/);
    assert.match(block, /taskReadersWords\(\[\.\.\.groupFacilitatorNames, \.\.\.leadsBeyondFacilitators\]\)/);
  });
});

describe("10. changing the lead carries the lead the page showed", () => {
  test("a page out of date is refused with nothing written; the page's own lead goes through; a lead sends neither key", async () => {
    fresh(["yusuf"]);
    const before = everything();
    const stale = await put("zach", { leadUid: null, wasLead: "claudia" });
    assert.deepEqual([stale.status, stale.body.error], [409, parse.LEAD_CHANGED_SINCE]);
    assert.equal(parse.LEAD_CHANGED_SINCE, "The lead has changed since this page loaded. Reload and try again.");
    assert.equal(everything(), before, "nothing written");
    assert.equal((await put("tess", { leadUid: "yusuf", wasLead: "tess" })).status, 403, "only an admin changes the lead");
    assert.equal((await put("zach", { wasLead: "tess" })).status, 400, "the page's lead goes only beside a change of the lead");
    assert.equal((await put("zach", { leadUid: "claudia", wasLead: "a/b" })).status, 400);
    const saved = await put("zach", { leadUid: "claudia", wasLead: "tess" });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(entry().leadUid, "claudia");
    assert.equal((await put("zach", { leadUid: null, wasLead: "tess" })).status, 409, "the page that still shows Tess clears nobody");
    assert.equal(entry().leadUid, "claudia");
  });

  test("every screen that changes the lead sends the lead it showed", () => {
    const senders = [];
    for (const dir of [join(SRC, "features"), join(SRC, "lib", "applications")]) {
      for (const path of walk(dir)) {
        const code = readFileSync(path, "utf8");
        if (/save\(\{\s*leadUid:|body\.leadUid\s*=/.test(code)) senders.push(inSrc(path));
      }
    }
    assert.deepEqual(senders.sort(), ["features/applications/intakeSetUp/WhoSection.tsx", "lib/applications/intakes/formState.ts"]);
    for (const path of senders) assert.match(readFileSync(join(SRC, path), "utf8"), /wasLead/, `${path} changes the lead without the lead it showed`);
  });
});

// ---------------------------------------------------------------------------
// 11. The lines and gates built beside this change: every lead named or let in, one lead word for word as before
// ---------------------------------------------------------------------------

const reportWords = await lib("courses", "sessionReports", "words.ts");
const surveyWords = await lib("surveys", "words.ts");
const choicesWords = await lib("courses", "fourChoices", "words.ts");
const applyWords = await lib("courses", "facilitating", "applyWords.ts");
const facilitatorForm = await lib("courses", "facilitating", "formStore.ts");
const facilitatorTest = await lib("applications", "intakes", "byHand", "facilitatorTest.ts");
const PAIR = ["Imogen", "Rafe"];

describe("11. the report in two parts, a course's own leaving survey, a move for good and applying to facilitate name every lead", () => {
  test("a report in two parts names every lead in who reads it and in who should know", () => {
    const told = " The person isn’t told, and neither is the rest of the group.";
    assert.equal(reportWords.mentionReadersLine("Imogen"), `Imogen and the admins read this.${told}`, "one lead: as before");
    assert.equal(reportWords.mentionReadersLine(["Imogen"]), `Imogen and the admins read this.${told}`);
    assert.equal(reportWords.mentionReadersLine(PAIR), `Imogen, Rafe and the admins read this.${told}`);
    assert.equal(reportWords.mentionReadersLine([]), `The admins read this.${told}`);
    assert.equal(reportWords.questionsReadersLine(PAIR), "Imogen, Rafe and the admins read this. Your group doesn’t. Nobody is emailed.");
    assert.equal(reportWords.questionsReadersLine(""), "The admins read this. Your group doesn’t. Nobody is emailed.");
    assert.equal(reportWords.shouldKnowLabel(["Imogen"]), "Anything Imogen should know?", "one lead: as before");
    assert.equal(reportWords.shouldKnowLabel(PAIR), "Anything Imogen and Rafe should know?");
    assert.equal(reportWords.shouldKnowLabel([]), "Anything the admins should know?");
  });

  test("a course's own leaving survey's top line names every lead, the verbs agreeing, and the box draws it", () => {
    const admins = "NAISI’s admins read your answers with your name.";
    const small = "them without it; on a small course they may be able to tell whose they are.";
    assert.equal(surveyWords.courseLeavingTopLine("Imogen", "A course"), `${admins} Imogen, who leads A course, reads ${small}`, "one lead: as before");
    assert.equal(surveyWords.courseLeavingTopLine(["Imogen"], "A course"), `${admins} Imogen, who leads A course, reads ${small}`);
    assert.equal(surveyWords.courseLeavingTopLine(PAIR, "A course"), `${admins} Imogen and Rafe, who lead A course, read ${small}`);
    assert.equal(surveyWords.courseLeavingTopLine([], "A course"), admins);
    assert.equal(surveyWords.courseLeavingTopLine(null, "A course"), admins);
    const facts = { stage: "leaving", leadName: PAIR, facilitatorNames: ["Wren"], namesOffOn: "2029-03-14", programmeKind: "course", courseLeaving: { name: "A course" } };
    const box = surveyWords.confidentialPoints(facts);
    assert.equal(box.points[0], `${admins} Imogen and Rafe, who lead A course, read ${small}`);
    assert.equal(box.points[1], "Wren never sees your answers.");
    // Any other survey: every lead sees totals, the facilitators' line after it, as before.
    const other = surveyWords.confidentialPoints({ ...facts, stage: "before", courseLeaving: undefined });
    assert.ok(other.points.includes("Imogen and Rafe see totals and comments, never names. Wren never sees your answers."), JSON.stringify(other.points));
  });

  test("who decides a move for good names every lead, the verb agreeing", () => {
    assert.equal(choicesWords.youAskDecidesWords("Imogen"), "You ask, and Imogen decides.", "one lead: as before");
    assert.equal(choicesWords.youAskDecidesWords(["Imogen"]), "You ask, and Imogen decides.");
    assert.equal(choicesWords.youAskDecidesWords(PAIR), "You ask, and Imogen and Rafe decide.");
    assert.equal(choicesWords.youAskDecidesWords([]), "You ask, and an admin decides.");
    assert.equal(choicesWords.youAskDecidesWords("  "), "You ask, and an admin decides.");
  });

  test("the line after applying to facilitate names every lead among who reads it", () => {
    const sent = "We’ve got your application to facilitate A course.";
    const after = "read it, and we’ll email you when it’s decided.";
    assert.equal(applyWords.sentLine("A course", "Imogen"), `${sent} Imogen, the course’s reviewers and NAISI’s admins ${after}`, "one lead: as before");
    assert.equal(applyWords.sentLine("A course", PAIR), `${sent} Imogen, Rafe, the course’s reviewers and NAISI’s admins ${after}`);
    assert.equal(applyWords.sentLine("A course", null), `${sent} The course’s reviewers and NAISI’s admins ${after}`);
    assert.equal(applyWords.sentLine("A course", []), `${sent} The course’s reviewers and NAISI’s admins ${after}`);
  });

  test("a co-lead who stands sets up the facilitators' form and sends its test as the lead does, and nobody else gains either", async () => {
    fresh(["yusuf"]);
    for (const uid of ["tess", "yusuf"]) {
      assert.equal(await facilitatorForm.mayEditFacilitatorForm(world.db, userOf(uid), TERM, INTAKE), true, `${uid} sets up the form`);
      const test = await facilitatorTest.prepareFacilitatorTest(world.db, userOf(uid), TERM, INTAKE);
      assert.notEqual(test.status, 404, `${uid} is let in to the test: ${JSON.stringify(test)}`);
    }
    assert.equal(await facilitatorForm.mayEditFacilitatorForm(world.db, userOf("yusuf"), TERM, INTAKE_TWO), false, "a co-lead of one intake is nobody on the other");
    fresh();
    assert.equal(await facilitatorForm.mayEditFacilitatorForm(world.db, userOf("yusuf"), TERM, INTAKE), false, "named on nothing");
    assert.equal((await facilitatorTest.prepareFacilitatorTest(world.db, userOf("yusuf"), TERM, INTAKE)).status, 404);
    fresh(["cole"]);
    assert.equal(await facilitatorForm.mayEditFacilitatorForm(world.db, userOf("cole"), TERM, INTAKE), false, "a co-lead below the bar holds nothing");
    assert.equal((await facilitatorTest.prepareFacilitatorTest(world.db, userOf("cole"), TERM, INTAKE)).status, 404);
  });

  test("their loaders read every lead who stands through the one reader, and the inner gates hand the co-leads", () => {
    const code = (...parts) => readFileSync(join(SRC, ...parts), "utf8");
    const report = code("lib", "courses", "sessionReports", "page.ts");
    assert.match(report, /const lead = await leadFirstNames\(db, run\.id\);/);
    assert.match(report, /leadFirstNames: lead,/, "the two-part form is handed every lead");
    assert.match(code("lib", "courses", "sessionReports", "formProps.ts"), /leadFirstNames: string\[\];/);
    assert.match(code("lib", "surveys", "personFacts.ts"), /const \[leads, told, course\] = await Promise\.all\(\[\s*readRunLeads\(db, survey\.runId\),/);
    const choices = code("lib", "courses", "fourChoices", "load.ts");
    assert.match(choices, /readRunLeads\(db, run\.id, intake\.naming\)/);
    assert.match(choices, /youAskDecidesWords\(leadFirstNamesOf\(leads\)\)/);
    const register = code("app", "api", "courses", "groups", "[groupId]", "attendance", "route.ts");
    assert.match(register, /readRunLeads\(db, input\.runId\)/);
    // CHANGED ON PURPOSE: every lead who stands, each by first name, one whose account holds no name sent as ""
    // (the register's sheet says the course's lead for them); a failed read sends none and says so (`leadUnread`).
    assert.match(register, /return \{ leads: leads\.map\(\(lead\) => lead\.firstName\), given, leadUnread \};/, "a note on a line: every lead among its readers");
    assert.match(register, /!leadUids\.has\(uid\)/, "a lead given a session is named once, as a lead");
    const apply = code("lib", "courses", "facilitating", "applyPage.ts");
    assert.match(apply, /leadsOf\(ctx\.entry\)/);
    assert.match(apply, /leadsWithStanding\(standingUserOf\(snap\.id, data\), ctx\.entry\)/, "only a lead who stands is named");
    assert.doesNotMatch(apply, /\bleadUid\b/);
    for (const parts of [["lib", "courses", "facilitating", "add.ts"], ["lib", "courses", "facilitating", "formStore.ts"]]) {
      assert.match(code(...parts), /roleOnIntake\(actor, \{ termId, intakeId, leadUid: entry\.leadUid, coLeadUids: entry\.coLeadUids,/, parts.join("/"));
    }
    assert.match(code("lib", "applications", "intakes", "byHand", "facilitatorTest.ts"), /coLeadUids: entry\.coLeadUids,/);
  });
});

// ---------------------------------------------------------------------------
// 12. Asking for a piece again, Start here and the Glossary, a task read only: every lead named or let in
// ---------------------------------------------------------------------------

const askAgainWords = await lib("courses", "askAgain", "words.ts");
const askAgainLead = await lib("courses", "askAgain", "lead.ts");
const answerAccess = await lib("courses", "writtenAnswers", "access.ts");
const intakeLead = await lib("courses", "intakeLead.ts");
const handInWords = await lib("courses", "handIns", "words.ts");
const OTHER_RUN = "alignment-research-spring-2027__run00005";

describe("12. asking for a piece again, Start here and the Glossary, and a task drawn read only name or let in every lead", () => {
  test("who can see a piece asked for again names every lead, the lead first; one lead and none word for word as before", () => {
    const groupLine = (names) => `Only you, your group’s facilitators, ${names}NAISI’s admins can see this.`;
    assert.equal(askAgainWords.whoCanSeeWords("Imogen"), groupLine("Imogen and "), "one lead: as before");
    assert.equal(askAgainWords.whoCanSeeWords(["Imogen"]), groupLine("Imogen and "));
    assert.equal(askAgainWords.whoCanSeeWords(PAIR), groupLine("Imogen, Rafe and "));
    assert.equal(askAgainWords.whoCanSeeWords([]), "Only you, your group’s facilitators and NAISI’s admins can see this.");
    assert.equal(askAgainWords.whoCanSeeWords(null), "Only you, your group’s facilitators and NAISI’s admins can see this.");
    const own = { ownWork: true };
    assert.equal(askAgainWords.whoCanSeeWords("Imogen", own), "Only you, Imogen and NAISI’s admins can see this.", "one lead: as before");
    assert.equal(askAgainWords.whoCanSeeWords(PAIR, own), "Only you, Imogen, Rafe and NAISI’s admins can see this.");
    assert.equal(askAgainWords.whoCanSeeWords([], own), "Only you and NAISI’s admins can see this.");
    const ask = { askerName: "Imogen", askerFirstName: "Imogen", part: "lead", at: new Date("2029-03-14T10:00:00Z"), why: "other", kind: "answer", wanted: "w", wantedBy: "2029-03-16" };
    assert.equal(askAgainWords.askEmailWords(ask, { title: "", weekNumber: 2 }, { ownWork: true, leadName: PAIR }).kept, "Your earlier version is kept. Only you, Imogen, Rafe and NAISI’s admins can see this.");
    assert.equal(askAgainWords.askEmailWords(ask, { title: "", weekNumber: 2 }, { ownWork: true, leadName: ["Imogen"] }).kept, "Your earlier version is kept. Only you, Imogen and NAISI’s admins can see this.");
  });

  test("the person asked is told every lead who stands, the lead first, from the one reader", async () => {
    fresh();
    assert.deepEqual(await askAgainLead.leadNameForThePerson(world.db, RUN.agiSpring), ["Tess"], "one lead: as before");
    assert.deepEqual(await askAgainLead.leadNameForThePerson(world.db, RUN.agiSpring, "tess"), ["Tess"], "one lead reads their own name, as before");
    fresh(["yusuf", "claudia"]);
    assert.deepEqual(await askAgainLead.leadNameForThePerson(world.db, RUN.agiSpring), ["Tess", "Yusuf", "Claudia"]);
    // To one of several leads, "you" stands for them: the names after it are the other leads'.
    assert.deepEqual(await askAgainLead.leadNameForThePerson(world.db, RUN.agiSpring, "yusuf"), ["Tess", "Claudia"]);
    assert.deepEqual(await askAgainLead.leadNameForThePerson(world.db, RUN.agiSpring, "tess"), ["Yusuf", "Claudia"]);
    assert.deepEqual(await askAgainLead.leadNameForThePerson(world.db, RUN.agiSpring, "nobody"), ["Tess", "Yusuf", "Claudia"], "a reader who leads nothing reads every lead");
    fresh(["cole"]);
    assert.deepEqual(await askAgainLead.leadNameForThePerson(world.db, RUN.agiSpring), ["Tess"], "a co-lead below the bar is not named");
    assert.deepEqual(await askAgainLead.leadNameForThePerson(world.db, "no-such-run__run00999"), [], "nobody leads a run no intake names");
  });

  test("a co-lead who stands asks for a piece again and saves Start here and the Glossary as the lead does; nobody else gains either", async () => {
    fresh(["yusuf"]);
    for (const uid of ["tess", "yusuf"]) {
      assert.equal((await answerAccess.reviewerFactsOf(world.db, userOf(uid), RUN.agiSpring)).isLead, true, `${uid} asks as the course's lead`);
      assert.deepEqual(await intakeLead.intakeLedBy(world.db, userOf(uid), RUN.agiSpring), { roundId: TERM, programmeId: INTAKE }, `${uid} saves the course's pages`);
    }
    assert.equal((await answerAccess.reviewerFactsOf(world.db, userOf("yusuf"), OTHER_RUN)).isLead, false, "a co-lead of one intake is nobody on the other");
    assert.equal(await intakeLead.intakeLedBy(world.db, userOf("yusuf"), OTHER_RUN), null);
    fresh();
    assert.equal((await answerAccess.reviewerFactsOf(world.db, userOf("yusuf"), RUN.agiSpring)).isLead, false, "named on nothing");
    assert.equal(await intakeLead.intakeLedBy(world.db, userOf("yusuf"), RUN.agiSpring), null);
    fresh(["cole"]);
    assert.equal((await answerAccess.reviewerFactsOf(world.db, userOf("cole"), RUN.agiSpring)).isLead, false, "a co-lead below the bar holds nothing");
    assert.equal(await intakeLead.intakeLedBy(world.db, userOf("cole"), RUN.agiSpring), null);
  });

  test("a task or a link box drawn read only names every lead, and a lead who facilitates the group once", () => {
    assert.equal(handInWords.facilitatorTaskReadersWords("Imogen", false), "Only Imogen and the admins can read this, with your name.", "one lead: as before");
    assert.equal(handInWords.facilitatorTaskReadersWords(PAIR, false), "Only Imogen, Rafe and the admins can read this, with your name.");
    assert.equal(handInWords.facilitatorTaskReadersWords(null, false), "Only the admins can read this, with your name.");
    assert.equal(handInWords.facilitatorTaskReadersWords(PAIR), "Only Imogen, Rafe and the admins can read this, with your name. You can change it later.");
    const block = readFileSync(join(SRC, "features", "courses", "weekBlocks", "BlockWeek.tsx"), "utf8");
    assert.match(block, /taskReadersWords\(\[\.\.\.groupFacilitatorNames, \.\.\.leadsBeyondFacilitators\], false\)/, "under a piece drawn read only, as above it");
    assert.match(block, /facilitatorTaskReadersWords\(leadFirstName, false\)/);
  });
});

// ---------------------------------------------------------------------------
// 13. A facilitator with no group yet: the training on their Home names every
//     lead, and every lead who stands reads their week where the lead does
// ---------------------------------------------------------------------------

const trainingWords = await lib("courses", "facilitatorAsks", "words.ts");
const noGroupCards = await lib("courses", "facilitating", "noGroupCards.ts");
const placingRead = await lib("applications", "intakes", "whenFree", "read.ts");
const HELD_BY = session("wynn", "member", false, "Wynn Ashby");
const ONE_LEAD_TRAINING =
  "You don’t need any experience. We’ll train you and give you everything you need: a guide for every week, and Ines, the programme’s lead, if you get stuck.";
const NO_LEAD_TRAINING = "You don’t need any experience. We’ll train you and give you everything you need: a guide for every week.";

/**
 * The term as `fresh` makes it, with Spring's AGI run live, its training set, and Wynn, a member on nothing,
 * added by hand to facilitate it: a standing, and no group.
 */
function freshStanding(coLeads = []) {
  const seed = applySeed();
  seed[TERM_PATH].programmes[INTAKE].coLeadUids = [...coLeads];
  seed["users/cole"] = userDoc(COLE);
  seed[`users/${HELD_BY.uid}`] = userDoc(HELD_BY);
  seed[`courseRuns/${RUN.agiSpring}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-15" });
  seed[`courseFacilitating/${RUN.agiSpring}__standing__${HELD_BY.uid}`] = {
    kind: "standing",
    runId: RUN.agiSpring,
    termId: TERM,
    intakeId: INTAKE,
    uid: HELD_BY.uid,
    role: "facilitator",
    how: "by-hand",
    byUid: "tess",
    at: new Date("2027-01-05T10:00:00Z"),
    availabilityAskedAt: null,
    availabilityAsks: 0,
    endedAt: null,
    endedByUid: "",
  };
  seed[`courseFacilitating/${RUN.agiSpring}__training`] = {
    kind: "training",
    runId: RUN.agiSpring,
    dateKey: "2027-02-03",
    time: "18:30",
    room: "An invented seminar room",
    setByUid: "tess",
    setAt: new Date("2027-01-06T10:00:00Z"),
  };
  w.reset(seed);
  w.at(NOW);
}

describe("13. a facilitator with no group yet: the training names every lead, and every lead reads their week in placing", () => {
  test("the training's line names every lead, the noun agreeing; one lead and none word for word as before", () => {
    assert.equal(trainingWords.trainingText("Ines"), ONE_LEAD_TRAINING, "one lead: as before");
    assert.equal(trainingWords.trainingText(["Ines"]), ONE_LEAD_TRAINING);
    assert.equal(trainingWords.trainingText(" Ines "), ONE_LEAD_TRAINING);
    assert.equal(
      trainingWords.trainingText(["Ines", "Bram"]),
      "You don’t need any experience. We’ll train you and give you everything you need: a guide for every week, and Ines and Bram, the programme’s leads, if you get stuck.",
    );
    assert.equal(
      trainingWords.trainingText(["Ines", "Bram", "Odile"]),
      "You don’t need any experience. We’ll train you and give you everything you need: a guide for every week, and Ines, Bram and Odile, the programme’s leads, if you get stuck.",
    );
    for (const none of ["", "  ", [], null, ["", " "]]) assert.equal(trainingWords.trainingText(none), NO_LEAD_TRAINING, JSON.stringify(none));
  });

  test("the card on their Home names every lead who stands, from the one reader; one lead word for word as before", async () => {
    const trainingOnTheCard = async () => {
      const cards = await noGroupCards.noGroupYetCardsFor(world.db, userOf(HELD_BY.uid));
      assert.equal(cards.length, 1, "the card is drawn");
      return cards[0].training.text;
    };
    freshStanding();
    assert.equal(await trainingOnTheCard(), trainingWords.trainingText("Tess"), "one lead: as before");
    freshStanding(["yusuf", "claudia"]);
    assert.equal(await trainingOnTheCard(), trainingWords.trainingText(["Tess", "Yusuf", "Claudia"]));
    assert.ok((await trainingOnTheCard()).includes("and Tess, Yusuf and Claudia, the programme’s leads, if you get stuck."));
    freshStanding(["cole"]);
    assert.equal(await trainingOnTheCard(), trainingWords.trainingText("Tess"), "a co-lead below the bar is not named");
    const code = readFileSync(join(SRC, "lib", "courses", "facilitating", "noGroupCards.ts"), "utf8");
    assert.match(code, /leadFirstNamesOf\(await readRunLeads\(db, run\.id\)\)/);
    assert.match(code, /trainingText\(leads\)/);
  });

  test("every lead who stands reads their week in placing where the lead does, through placing's own gate; nobody else gains it", async () => {
    const listedFor = async (uid) => {
      const outcome = await placingRead.readPlacingWeeks(world.db, userOf(uid), TERM, INTAKE, NOW);
      if (outcome.status !== "ok") return outcome.status;
      const held = outcome.reading.facilitators.find((each) => each.uid === HELD_BY.uid);
      return held ? { groupIds: held.groupIds, availabilityNeeded: held.availabilityNeeded } : "not listed";
    };
    const theirWeek = { groupIds: [], availabilityNeeded: true };
    freshStanding(["yusuf"]);
    assert.deepEqual(await listedFor("tess"), theirWeek, "the lead");
    assert.deepEqual(await listedFor("yusuf"), theirWeek, "a co-lead who stands, as the lead");
    assert.deepEqual(await listedFor("zach"), theirWeek, "an admin, as before");
    freshStanding();
    assert.equal(await listedFor("yusuf"), "none", "named on nothing");
    freshStanding(["cole"]);
    assert.equal(await listedFor("cole"), "none", "a co-lead below the bar reads nothing");
    assert.equal(await listedFor(HELD_BY.uid), "none", "the standing's holder reads nobody's week");
  });
});
