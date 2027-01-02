/**
 * AN INTAKE'S SETTINGS TAB (run via `npm test`).
 *
 * `…/programmes/[intakeId]/settings`, the page an intake of a per-course term
 * is set from once it exists: its dates and weeks, places and groups, how
 * people join, who leads and reviews, and what only an admin may change.
 * This suite holds:
 *
 * 1. WHO IS SHOWN IT: an admin and the intake's lead; the intake's reviewer is
 *    turned away with the way to Review; a lead whose standing has lapsed, the lead of another
 *    intake, SU-recognised committee named on nothing and a programme that
 *    does not exist are shown there is no programme here; a member and
 *    somebody signed out never reach the page; a combined form keeps its own
 *    Settings tab and is sent to its own address.
 * 2. WHAT IT SAYS, as the server hands it over: the dates, places and the
 *    people, an intake with none of the new fields as it was, and nothing a
 *    reviewer may not read (no address).
 * 3. WHAT A LEAD IS NOT OFFERED: who leads, how people join, the switch and
 *    taking the course off are shown to the lead and never pressable; the
 *    lead is handed nobody to name as lead.
 * 4. THE TAB: last on an intake's bar, from the day it exists.
 *
 * Real: the page, its loader, the kit's components. Faked: the session, the
 * store, Next's navigation. The clock is pinned.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CAST } from "./lib/handoverWorld.mjs";
import { INTAKE, INTAKE_TWO, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { RUN } from "./lib/perCourseTermWorld.mjs";
import { AGI, ROUND, makePeopleWorld } from "./lib/peopleWorld.mjs";

/** Mon 11 Jan 2027, noon: applications are open, apply by the end of the month. */
const NOW = new Date("2027-01-11T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

// The page as it is once it is live: the kit's buttons are disabled until hydration, so a drawing with
// it still to come would show every button disabled whoever reads it.
const w = await makePeopleWorld("__intakeSettings", [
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
const { world } = w;
const HUB = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]");
const SettingsPage = (await w.loadTs(join(HUB, "(tabs)", "settings", "page.tsx"))).default;
const model = await w.lib("applications", "intakes", "setUp", "model.ts");
const tabList = await w.loadTs(join("features", "applications", "editor", "programmeTabList.ts"));
const hubPages = await w.lib("applications", "intakes", "hubPages.ts");
const planWords = await w.lib("courses", "weekPlanEdit", "words.ts");
const DatesFields = (await w.loadTs(join("features", "applications", "intakeSetUp", "DatesFields.tsx"))).default;
const datesForm = await w.lib("applications", "intakes", "setUp", "datesForm.ts");

const ENTRY = {
  opensAt: new Date("2027-01-04T09:00:00Z"),
  applyBy: new Date("2027-01-31T23:59:00Z"),
  resultsBy: "2027-02-05",
  week1: "2027-02-08",
  applications: "open",
  places: 24,
};

function fresh({ intake = {}, settings = undefined, lapsed = false } = {}) {
  const seed = applySeed({ intake: { ...ENTRY, ...intake } });
  if (settings !== undefined) seed[settingsPath(INTAKE)] = settings;
  w.reset(seed);
  w.at(NOW);
  if (lapsed) world.db.poke("users/tess", { suRecognised: false });
}

const on = (programmeId = INTAKE, roundId = TERM) => ({ roundId, programmeId });
const draw = (who, params = on()) => w.draw(SettingsPage, who, params);
const viewOf = (drawn) => drawn.element?.props?.view ?? null;
const hub = `/admin/admissions/forms/${TERM}/programmes/${INTAKE}`;

/** Every string in a value, however deep. */
function stringsIn(value, out = []) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const item of value) stringsIn(item, out);
  else if (value && typeof value === "object") for (const item of Object.values(value)) stringsIn(item, out);
  return out;
}

// ---------------------------------------------------------------------------
// 1. Who is shown it
// ---------------------------------------------------------------------------

describe("1. who is shown an intake's Settings", () => {
  test("an admin and the intake's lead are shown it, and nothing is written", async () => {
    for (const [who, reader] of [["zach", "admin"], ["tess", "lead"]]) {
      fresh();
      const drawn = await draw(who);
      assert.equal(drawn.to, null, who);
      assert.equal(viewOf(drawn)?.reader, reader, who);
      assert.equal(drawn.wrote, false, `${who} wrote something`);
      assert.match(drawn.text, /Dates/);
      assert.match(drawn.text, /Who leads and reviews/);
    }
  });

  test("its reviewer is turned away with the way to Review, in the words every page that turns one away uses", async () => {
    // CHANGED ON PURPOSE: the reviewer was forwarded to Review; every page of an intake now turns its reviewer
    // away in place with the one refusal and its "Go to Review", and this page does the same.
    fresh();
    const drawn = await draw("lloyd");
    assert.equal(drawn.to, null);
    assert.equal(viewOf(drawn), null);
    assert.match(drawn.text, /Settings are for the lead and admins/);
    assert.match(drawn.html, new RegExp(`href="${hub}/review"[^>]*>Go to Review<`));
    assert.doesNotMatch(drawn.text, /Who leads and reviews/);
  });

  test("a lapsed lead, the lead of another intake and committee named on nothing are shown there is no programme here", async () => {
    for (const [who, lapsed] of [["tess", true], ["nadia", false], ["yusuf", false]]) {
      fresh({ lapsed });
      const drawn = await draw(who);
      assert.equal(viewOf(drawn), null, who);
      assert.doesNotMatch(drawn.text, /Who leads and reviews/, who);
    }
  });

  test("a member and somebody signed out never reach the page", async () => {
    for (const who of ["nobody", null]) {
      fresh();
      const drawn = await draw(who);
      assert.notEqual(drawn.to, null, String(who));
      assert.equal(viewOf(drawn), null);
    }
  });

  test("an intake that does not exist is no programme, for an admin too", async () => {
    fresh();
    const drawn = await draw("zach", on("no-such-intake"));
    assert.equal(viewOf(drawn), null);
    assert.equal(drawn.to, null);
  });

  test("a programme on a combined form keeps its own Settings: it is sent to its own address", async () => {
    fresh();
    const drawn = await draw("zach", on(AGI, ROUND));
    assert.equal(drawn.to, `/admin/admissions/forms/${ROUND}/programmes/${AGI}`);
  });
});

// ---------------------------------------------------------------------------
// 2. What it says
// ---------------------------------------------------------------------------

describe("2. what an intake's Settings say", () => {
  test("its dates, places and people, as the server hands them over", async () => {
    fresh({
      settings: {
        termId: TERM,
        intakeId: INTAKE,
        reviewMode: "everyone",
        timeline: {
          phases: [
            { id: "taught", name: "Taught weeks", colour: "programme" },
            { id: "project", name: "Project weeks", colour: "second", sessions: "none" },
          ],
          weeks: [1, 2, 3].map((number) => ({ number, title: "", phaseId: number < 3 ? "taught" : "project", summary: "" })),
        },
        peoplePerGroup: 8,
        sessionsMode: "in-person",
      },
    });
    const drawn = await draw("zach");
    const view = viewOf(drawn);
    assert.equal(view.peoplePerGroup, 8);
    assert.equal(view.sessionsMode, "in-person");
    assert.deepEqual(view.lead, { uid: "tess", name: view.lead.name });
    assert.deepEqual(view.reviewers.map((person) => [person.uid, person.note]), [["lloyd", "reviewer"]]);
    const rows = Object.fromEntries(model.datesRows(view, NOW).map((row) => [row.label, row.value]));
    assert.equal(rows["Applications opened"], "Mon 4 Jan, 9am");
    assert.equal(rows["Apply by"], "Sun 31 Jan, 11:59pm");
    assert.equal(rows["Decisions by"], "Fri 5 Feb");
    assert.equal(rows["Week 1 starts"], "Mon 8 Feb");
    assert.equal(rows["Groups go out"], "Not set");
    assert.equal(rows["Taught weeks"], "Weeks 1 and 2, Mon 8 Feb to Fri 19 Feb");
    assert.equal(rows["Project weeks"], "Week 3, Mon 22 Feb to Fri 26 Feb");
    assert.match(drawn.text, /Applications opened/);
    assert.match(drawn.text, /Up to 8/);
    assert.match(drawn.text, /Only admins can do these/);
    assert.match(drawn.text, /The lead sees these but can’t press them/);
    assert.match(drawn.text, /Close applications/);
    assert.match(drawn.text, /For a course added by mistake\./);
  });

  test("an intake with none of the new fields reads as it was", async () => {
    fresh({ settings: { termId: TERM, intakeId: INTAKE, reviewMode: "everyone" } });
    const view = viewOf(await draw("tess"));
    assert.equal(view.peoplePerGroup, null);
    assert.equal(view.sessionsMode, "either");
    assert.equal(view.rollingEndsAt, null);
    assert.deepEqual(view.checked, { dates: false, questions: false });
    assert.equal(view.startedFrom, null);
    assert.equal(model.groupSizeWords(view.peoplePerGroup), "Not set");
    assert.equal(model.byApplicationWords(view, NOW), "Open");
  });

  test("past the day rolling applications end, applications read closed on that day", async () => {
    fresh({ intake: { applyBy: new Date("2027-01-08T23:59:00Z"), rollingEndsAt: new Date("2027-01-10T17:00:00Z") } });
    const view = viewOf(await draw("zach"));
    assert.equal(model.byApplicationWords(view, NOW), "Closed on Sun 10 Jan");
    const row = model.applicationsRow(view, NOW);
    assert.equal(row.button.label, "Open applications again");
    assert.deepEqual(row.button.body, { applications: "open", rollingEndsAt: null }, "opening them again clears the day that closed them");
  });

  test("switched off after the day rolling applications end: the same words, and the one press clears the passed day too; a day still ahead is kept", async () => {
    fresh({ intake: { applications: "closed", applyBy: new Date("2027-01-08T23:59:00Z"), rollingEndsAt: new Date("2027-01-10T17:00:00Z") } });
    const drawn = await draw("zach");
    const view = viewOf(drawn);
    assert.equal(model.byApplicationWords(view, NOW), "Closed");
    const row = model.applicationsRow(view, NOW);
    assert.equal(row.sentence, "Closed, so nobody new can apply. Opening them again puts the Apply button back. Nobody is emailed.");
    assert.ok(drawn.text.includes(row.sentence), "the Settings tab draws it");
    assert.deepEqual(row.button, { label: "Open applications again", body: { applications: "open", rollingEndsAt: null } }, "one press makes the sentence true");
    const ahead = { ...view, rollingEndsAt: "2027-01-20T17:00:00.000Z" };
    assert.equal(model.applicationsRow(ahead, NOW).sentence, row.sentence);
    assert.deepEqual(model.applicationsRow(ahead, NOW).button.body, { applications: "open" }, "a closing day still ahead is kept");
  });

  test("places held are counted, and nothing the server hands over is an address", async () => {
    fresh();
    const view = viewOf(await draw("tess"));
    assert.equal(model.placesLine({ places: 24, held: 0, coming: 0 }), "24 in all");
    assert.equal(model.placesLine({ places: 40, held: 39, coming: 38 }), "40 in all. 38 taken, 1 offered");
    assert.equal(model.placesLine({ places: null, held: 2, coming: 2 }), "No limit set. 2 taken");
    for (const text of stringsIn(view)) assert.doesNotMatch(text, /@/, `an address left the server: ${text}`);
  });
});

describe("2b. the note under the dates says only what is true", () => {
  test("once the course has started, week 1 is fixed and later weeks can still change; once groups have gone out, the Weeks tab's own sentence", async () => {
    fresh();
    world.db.poke(`courseRuns/${RUN.agiSpring}`, { status: "running" });
    const started = await draw("zach");
    assert.equal(viewOf(started).groupsOut, false);
    assert.match(started.text, /Week 1 has started, so its date can’t change now\. Later weeks can\./);
    world.db.poke(`courseRuns/${RUN.agiSpring}`, { allocationPublishedAt: new Date("2027-02-01T10:00:00Z") });
    const out = await draw("zach");
    assert.equal(viewOf(out).groupsOut, true);
    assert.equal(model.weeksNote(viewOf(out)), planWords.WEEK_PLAN_READ_ONLY);
    assert.ok(out.text.includes(planWords.WEEK_PLAN_READ_ONLY));
    assert.doesNotMatch(out.text, /Later weeks can/);
    // Before either, no note.
    assert.equal(model.weeksNote({ week1Fixed: false, groupsOut: false }), null);
  });
});

describe("2d. the Applications row", () => {
  test("switched on to open on a day still ahead: not open yet, with the day, and nothing to press, for an admin and the lead", async () => {
    for (const who of ["zach", "tess"]) {
      fresh({ intake: { opensAt: new Date("2027-01-15T09:00:00Z") } });
      const drawn = await draw(who);
      const view = viewOf(drawn);
      assert.equal(model.byApplicationWords(view, NOW), model.NOT_OPEN_YET, "the How people join row says it in the same words");
      assert.deepEqual(model.applicationsRow(view, NOW), { sentence: "Not open yet. They open on Fri 15 Jan, 9am.", button: null }, who);
      assert.match(drawn.text, /Not open yet\. They open on Fri 15 Jan, 9am\./, who);
      assert.doesNotMatch(drawn.text, /Open applications again|Close applications|Closed, so nobody new can apply/, who);
    }
  });

  test("no press on the row ever saves without changing what is stored", () => {
    const base = { joinMode: "form", rollingEndsAt: null, opensAt: "2027-01-04T09:00:00.000Z" };
    const STATES = [
      { ...base, applications: "draft", status: "draft" },
      { ...base, applications: "open", status: "draft", opensAt: "2027-01-15T09:00:00.000Z" },
      { ...base, applications: "open", status: "open" },
      { ...base, applications: "open", status: "past-deadline" },
      { ...base, applications: "closed", status: "closed" },
      { ...base, applications: "closed", status: "running" },
      { ...base, applications: "open", status: "closed", rollingEndsAt: "2027-01-10T17:00:00.000Z" },
      // Switched on, closed by something other than the switch or a closing day (its term archived, a date nobody can read).
      { ...base, applications: "open", status: "closed" },
      { ...base, applications: "open", status: "completed" },
      { ...base, joinMode: "invitation", applications: "draft", status: "draft" },
    ];
    for (const view of STATES) {
      const row = model.applicationsRow(view, NOW);
      if (!row.button) continue;
      const changes = Object.entries(row.button.body).some(([key, value]) => view[key] !== value);
      assert.ok(changes, `${row.button.label} on ${JSON.stringify(view)} saves nothing new`);
    }
  });
});

describe("2e. the Dates card opened as the lead and as an admin", () => {
  test("the lead is shown the opening day, an admin's once it has opened, read only, and told so; an admin can change it", async () => {
    fresh();
    const lead = await w.draw(SettingsPage, "tess", on(), { edit: "dates" });
    assert.equal(viewOf(lead).reader, "lead");
    assert.match(lead.html, /<input[^>]*id="settings-dates-opens"[^>]*disabled=""/);
    assert.match(lead.text, /Applications opened/);
    assert.match(lead.text, /Only an admin changes this\./);
    assert.doesNotMatch(lead.html, /<input[^>]*id="settings-dates-apply-by"[^>]*disabled=""/, "the lead's own dates stay the lead's");
    const admin = await w.draw(SettingsPage, "zach", on(), { edit: "dates" });
    assert.match(admin.html, /<input[^>]*id="settings-dates-opens"/);
    assert.doesNotMatch(admin.html, /<input[^>]*id="settings-dates-opens"[^>]*disabled=""/);
    // Without asking, the card shows its rows, not its fields.
    assert.doesNotMatch((await draw("tess")).html, /id="settings-dates-opens"/);
  });
});

describe("2f. the day groups go out, while people were promised it", () => {
  const promised = (uid, groupsBy, over = {}) =>
    world.db.seed(appPath(uid), {
      termId: TERM, intakeId: INTAKE, uid, courseId: null, email: `${uid}-zq@example.com`, displayName: uid, via: "form", stage: "sent", answers: {},
      sharedSnapshot: null, sentAt: NOW, afterDeadline: false, createdAt: NOW, updatedAt: NOW,
      result: { outcome: "accept", sentAt: NOW, message: "", bookingLink: null, suggestedIntake: null, ...(groupsBy ? { groupsBy } : {}) },
      ...over,
    });
  test("under the field, before the save, how many were promised the day stored now, for the lead and an admin; nothing else changes", async () => {
    fresh();
    world.db.poke(`courseRuns/${RUN.agiSpring}`, { groupsGoOutOn: "2027-02-05" });
    promised("bea", "2027-02-05");
    promised("ines", "2027-02-05", { reply: { answer: "cannot", at: NOW, reason: "" } });
    promised("wen", "2027-02-03");
    promised("rex", null);
    for (const who of ["tess", "zach"]) {
      const drawn = await w.draw(SettingsPage, who, on(), { edit: "dates" });
      assert.equal(viewOf(drawn).promisedGroupsBy, 2, who);
      assert.match(drawn.text, /2 people were promised their group by Fri 5 Feb\. Changing this does not tell them\./);
      // Under the day groups go out, and nowhere else.
      const field = drawn.html.indexOf('id="settings-dates-groups-out"');
      const said = drawn.html.indexOf("2 people were promised");
      assert.ok(field > 0 && said > field && said < drawn.html.indexOf('id="settings-dates-week1"'), who);
    }
    // One person.
    promised("bea", "2027-02-03");
    assert.match((await w.draw(SettingsPage, "tess", on(), { edit: "dates" })).text, /1 person was promised their group by Fri 5 Feb\. Changing this does not tell them\./);
    // Nobody: no line, and the rows alone say nothing of it.
    world.db.poke(`courseRuns/${RUN.agiSpring}`, { groupsGoOutOn: "2027-02-06" });
    const none = await w.draw(SettingsPage, "tess", on(), { edit: "dates" });
    assert.equal(viewOf(none).promisedGroupsBy, null);
    assert.doesNotMatch(none.text, /promised their group/);
    assert.doesNotMatch((await draw("tess")).text, /promised their group/);
  });

  test("the guided page draws the same fields without it", () => {
    const form = { opensDay: "", opensTime: "", applyByDay: "", applyByTime: "", closesDay: "", closesTime: "", resultsBy: "", groupsOut: "2027-02-05", week1: "", parts: [] };
    const html = renderToStaticMarkup(createElement(DatesFields, { idPrefix: "t", form, onChange() {}, plan: null, week1Fixed: false, withClosing: false }));
    assert.doesNotMatch(html, /promised/);
    const said = renderToStaticMarkup(createElement(DatesFields, { idPrefix: "t", form, onChange() {}, plan: null, week1Fixed: false, withClosing: false, promised: "1 person was promised their group by Fri 5 Feb. Changing this does not tell them." }));
    assert.match(said, /1 person was promised their group by Fri 5 Feb\. Changing this does not tell them\./);
  });
});

describe("2c. a date that would open or close applications is read only to the lead", () => {
  const form = { opensDay: "2027-01-04", opensTime: "09:00", applyByDay: "2027-01-31", applyByTime: "23:59", closesDay: "2027-01-08", closesTime: "17:00", resultsBy: "", groupsOut: "", week1: "", parts: [] };
  const fields = (adminOnly) =>
    renderToStaticMarkup(createElement(DatesFields, { idPrefix: "t", form, onChange() {}, plan: null, week1Fixed: false, withClosing: true, adminOnly }));
  test("the opening day once it has opened and the closing day once it has passed are shown as they are, disabled, with the words that say so", () => {
    const lead = fields({ opens: true, closes: true });
    assert.match(lead, /<input[^>]*id="t-opens"[^>]*disabled=""/);
    assert.match(lead, /<input[^>]*id="t-closes"[^>]*disabled=""/);
    assert.match(lead, /Applications opened/);
    assert.match(lead, /Applications closed/);
    assert.equal((lead.match(/Only an admin changes this\./g) ?? []).length, 2);
    // The other dates stay the lead's.
    assert.doesNotMatch(lead, /<input[^>]*id="t-apply-by"[^>]*disabled=""/);
    const admin = fields(null);
    assert.doesNotMatch(admin, /<input[^>]*id="t-opens"[^>]*disabled=""/);
    assert.doesNotMatch(admin, /Only an admin changes this/);
  });

  test("the page works out which, for the lead alone, as the writer does", async () => {
    fresh({ intake: { applyBy: new Date("2027-01-08T23:59:00Z"), rollingEndsAt: new Date("2027-01-10T17:00:00Z") } });
    const view = viewOf(await draw("tess"));
    assert.deepEqual(datesForm.datesOnlyAnAdminChanges(view, NOW), { opens: true, closes: true });
  });
});

// ---------------------------------------------------------------------------
// 3. What a lead is not offered
// ---------------------------------------------------------------------------

describe("3. what only an admin changes is shown to the lead and not offered", () => {
  test("the lead is handed nobody to name as lead, and cannot press the admin's buttons", async () => {
    fresh();
    const drawn = await draw("tess");
    const view = viewOf(drawn);
    assert.deepEqual(view.leadChoices, []);
    assert.ok(view.reviewerChoices.length > 0, "the lead adds reviewers, so is handed who could be one");
    assert.doesNotMatch(drawn.html, /Change the lead|Add a lead/);
    assert.match(drawn.text, /Only an admin changes this\./);
    // The admin's two buttons are drawn, and drawn disabled.
    for (const label of ["Close applications", "Take it off the term"]) {
      const button = new RegExp(`<button[^>]*disabled=""[^>]*>(?:<[^>]+>)*${label}`);
      assert.match(drawn.html, button, label);
    }
    assert.doesNotMatch(drawn.text, /The lead sees these but can’t press them/, "said to an admin, about the lead");
  });

  test("an admin is handed who could lead, and can press them", async () => {
    fresh();
    const drawn = await draw("zach");
    assert.ok(viewOf(drawn).leadChoices.length > 0);
    assert.match(drawn.html, /Change the lead/);
    assert.doesNotMatch(drawn.html, /<button[^>]*disabled=""[^>]*>(?:<[^>]+>)*Close applications/);
  });

  test("while anybody holds a place, the course cannot be taken off, and the page says how many", () => {
    assert.equal(model.takeOffSentence(38), "For a course added by mistake. It can’t be done while 38 people hold a place.");
    assert.equal(model.takeOffSentence(1), "For a course added by mistake. It can’t be done while 1 person holds a place.");
    assert.equal(model.takeOffTitle("Spring 2027"), "Take this course off Spring 2027");
  });
});

describe("3b. people by their whole names, and the lead told why the admins' buttons are shut", () => {
  test("Who leads and reviews names the lead and each reviewer in full, for an admin and for the lead", async () => {
    for (const who of ["zach", "tess"]) {
      fresh();
      const drawn = await draw(who);
      const view = viewOf(drawn);
      assert.equal(view.lead.name, "Tess Okoro", who);
      assert.deepEqual(view.reviewers.map((person) => person.name), [CAST.lloyd.displayName], who);
      assert.match(drawn.text, /Tess Okoro/, who);
      assert.match(drawn.text, new RegExp(CAST.lloyd.displayName), who);
    }
  });

  test("beside each of the admins' two buttons, shut for the lead, the words the site says a control is an admin's by; an admin is not told", async () => {
    fresh();
    const lead = await draw("tess");
    for (const label of ["Close applications", "Take it off the term"]) {
      const beside = new RegExp(`<button[^>]*disabled=""[^>]*>(?:<[^>]+>)*${label}(?:<[^>]+>)*</button><p>${model.ONLY_AN_ADMIN_CHANGES.replace(/\./g, "\\.")}</p>`);
      assert.match(lead.html, beside, label);
    }
    const admin = await draw("zach");
    assert.doesNotMatch(admin.html, /<\/button><p>Only an admin changes this\.<\/p>/);
  });
});

describe("3c. nothing typed in the dates is changed quietly, and every refusal names the page's own fields", () => {
  const base = () => datesForm.datesFormOf({
    opensAt: null, applyBy: null, rollingEndsAt: null, resultsBy: null, groupsOutOn: null, week1: null,
    timeline: { phases: [{ id: "taught", name: "Taught weeks", colour: "programme" }], weeks: [1, 2, 3, 4, 5, 6].map((number) => ({ number, title: "", phaseId: "taught", summary: "" })) },
    plan: null,
  });
  const stored = { phases: [{ id: "taught", name: "Taught weeks", colour: "programme" }], weeks: [1, 2, 3, 4, 5, 6].map((number) => ({ number, title: "", phaseId: "taught", summary: "" })) };
  const save = (form) => datesForm.datesBody(form, base(), stored, false, null);

  test("a count of weeks outside the course's range is kept as typed and refused in the route's own sentence, never cut", () => {
    for (const typed of ["99", "21", "0", "", "2.5"]) {
      const form = datesForm.withWeeksTyped(base(), typed);
      assert.equal(form.weeksTyped, typed, typed);
      assert.deepEqual(form.parts, base().parts, `${typed}: the parts are left as they were`);
      assert.deepEqual(save(form), { ok: false, error: datesForm.WEEKS_RANGE }, typed);
    }
    // A count in the range sets the weeks, and nothing is left typed.
    const eight = datesForm.withWeeksTyped(base(), "8");
    assert.equal(eight.weeksTyped, null);
    assert.equal(datesForm.totalWeeks(eight.parts), 8);
    assert.equal(save(eight).ok, true);
    // The box shows what was typed.
    const drawn = renderToStaticMarkup(
      createElement(DatesFields, { idPrefix: "t", form: datesForm.withWeeksTyped(base(), "99"), onChange() {}, plan: null, week1Fixed: false, withClosing: false }),
    );
    assert.match(drawn, /<input[^>]*id="t-weeks"[^>]*value="99"/);
    assert.doesNotMatch(drawn, /Finishes on/);
  });

  test("a part's weeks that are not a whole number from 1, a part's name over its limit and half a date are refused, each in a plain line", () => {
    for (const typed of ["0", "", "1.5", "-2"]) {
      const form = datesForm.withPartWeeksTyped(base(), "taught", typed);
      assert.equal(form.parts[0].weeks, 6, typed);
      assert.deepEqual(save(form), { ok: false, error: "Give every part of the weeks a whole number of weeks, 1 or more." }, typed);
    }
    const four = datesForm.withPartWeeksTyped(base(), "taught", "4");
    assert.deepEqual([four.parts[0].weeks, four.partWeeksTyped], [4, {}]);
    const long = { ...base(), parts: [{ ...base().parts[0], name: "x".repeat(41) }] };
    assert.deepEqual(save(long), { ok: false, error: "A part’s name is at most 40 characters." });
    const half = datesForm.withDateTyped(base(), "resultsBy", "", true);
    assert.deepEqual(half.unreadable, ["resultsBy"]);
    assert.deepEqual(save(half), { ok: false, error: datesForm.DATES_NOT_REAL });
    assert.deepEqual(datesForm.withDateTyped(half, "resultsBy", "2027-02-05", false).unreadable, []);
    // The part's name box no longer cuts what is pasted into it.
    const drawn = renderToStaticMarkup(
      createElement(DatesFields, { idPrefix: "t", form: base(), onChange() {}, plan: null, week1Fixed: false, withClosing: true }),
    );
    assert.doesNotMatch(drawn, /maxlength/i);
  });

  test("a places box holding what is not a number is refused in its own line, never read as empty", async () => {
    const places = await w.loadTs(join("features", "applications", "intakeSetUp", "PlacesFields.tsx"));
    const from = places.placesFormOf({ places: 24, peoplePerGroup: 8, sessionsMode: "in-person" });
    assert.deepEqual(places.placesBody({ ...from, places: "", unreadable: ["places"] }, from), { ok: false, error: places.NOT_PLACES });
    assert.deepEqual(places.placesBody({ ...from, peoplePerGroup: "", unreadable: ["peoplePerGroup"] }, from), { ok: false, error: places.NOT_A_GROUP_SIZE });
    // An empty box that is empty is no limit, as before.
    assert.deepEqual(places.placesBody({ ...from, places: "" }, from), { ok: true, body: { places: null } });
  });

  test("every refusal these dates can meet names a field by the page's own label", async () => {
    const write = await w.lib("applications", "intakes", "write.ts");
    const parse = await w.lib("applications", "intakes", "parse.ts");
    const drawn = renderToStaticMarkup(
      createElement(DatesFields, { idPrefix: "t", form: base(), onChange() {}, plan: null, week1Fixed: false, withClosing: true }),
    );
    for (const label of ["Applications open", "Apply by", "Decisions by", "Groups go out", "Week 1 starts", "Applications close", "Weeks"]) {
      assert.ok(drawn.includes(`>${label}<`), label);
    }
    assert.equal(write.RESULTS_BEFORE_DEADLINE, "Decisions by cannot be before the apply-by day.");
    assert.equal(write.CLOSE_AFTER_OPEN, "Apply by has to come after applications open.");
    assert.equal(parse.APPLY_BY_AFTER_OPEN, write.CLOSE_AFTER_OPEN);
    const refusals = [
      write.CLOSE_AFTER_OPEN, write.RESULTS_BEFORE_DEADLINE, write.WEEK1_BEFORE_DEADLINE, write.WEEK1_CANNOT_CLEAR,
      write.NO_RUN_FOR_START, write.RUN_BEING_DESTROYED, write.RUN_STARTED, write.GROUPS_BEFORE_DECISIONS, write.GROUPS_AFTER_WEEK1,
      write.ROLLING_NEEDS_APPLY_BY, write.ROLLING_BEFORE_DEADLINE, write.NEEDS_APPLY_BY,
    ];
    for (const sentence of refusals) {
      // No field the page does not have: the older names for these fields.
      assert.doesNotMatch(sentence, /Results by|first day|close after they open/i, sentence);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. The tab
// ---------------------------------------------------------------------------

describe("4. the Settings tab", () => {
  test("is last on an intake's bar from the day it exists, opens for an intake, and a reviewer is not shown it", () => {
    const bar = tabList.intakeTabs({ groupsOpen: true, offerSent: false, groupsOut: false, groups: 0, weeks: null });
    assert.deepEqual(bar[bar.length - 1], { segment: "settings", label: "Settings" });
    assert.ok(hubPages.INTAKE_HUB_PAGES.has("settings"));
    assert.deepEqual(tabList.intakeTabs({ groupsOpen: false, offerSent: false, groupsOut: false, groups: 0, weeks: null }).map((tab) => tab.segment), ["review"]);
    // A combined form's bar keeps its own Settings, `setup`, unchanged.
    const combined = tabList.programmeTabs({ applications: 1, groups: 1, canEdit: true, groupsOpen: true });
    assert.equal(combined[combined.length - 1].segment, "setup");
  });

  test("the other intake on the term is untouched by drawing this one", async () => {
    fresh();
    const before = JSON.stringify(world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE_TWO]);
    await draw("zach");
    assert.equal(JSON.stringify(world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE_TWO]), before);
    void CAST;
  });
});
