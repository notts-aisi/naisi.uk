/**
 * THE THREE PAGES, DRAWN (run via `npm test`): `/apply/<term>/<course>`,
 * `/applications/<term>/<course>` and `/profile/availability`.
 *
 * Each page's server component is run for real against the in-memory world and
 * rendered to HTML as signed out, a pending account, a rejected account and a
 * view-as session (a member whose records hold a phrase no other part of the
 * page could carry). Held: what each shows, and that for a view-as session
 * NOTHING of the member's is in the markup. Stubbed: the stylesheets (class
 * names read back as their names), the router, `next/link`, the sign-in
 * redirect (it throws, as Next's does).
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { INTAKE, TERM, OWN_A, SHARED_B, applySeed, appPath, setPath } from "./lib/intakeApplyWorld.mjs";
import { makeWorld } from "./lib/handoverWorld.mjs";

globalThis.__pagesReact = { h: createElement };
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const STYLESHEETS = [
  "./Modal.module.css",
  "./Input.module.css",
  "./outcome.module.css",
  "./apply.module.css",
  "../../applications.module.css",
  "./form.module.css",
  "./join.module.css",
  "./Card.module.css",
  "./Badge.module.css",
  "./Button.module.css",
  "./Select.module.css",
  "./AnswerText.module.css",
  "./AnswerLink.module.css",
  "./AnswerFormatHint.module.css",
  "./WordMeter.module.css",
  "./readOnly.module.css",
  "./intakeApply.module.css",
  "./kit.module.css",
  "./rank.module.css",
  "./accessRequirements.module.css",
  "./status.module.css",
  "./DateTimePopover.module.css",
  "./TimeField.module.css",
  "@/features/applications/kit/kit.module.css",
  "@/features/applications/status/status.module.css",
  "@/features/applications/availability/availability.module.css",
  "@/features/applications/apply/form.module.css",
  // A place's page draws the course's crest, or the NAISI emblem in its place.
  "./BrandMark.module.css",
  "@/features/applications/apply/rank.module.css",
  "@/features/applications/apply/availability.module.css",
  "./availability.module.css",
  "./check.module.css",
  // The main campus question on the time step and on When you're free: the kit's ChoiceCards, built on OptionRow.
  "./ChoiceCards.module.css",
  "./OptionRow.module.css",
];
const made = makeWorld("__intakeApplyPages", [
  ...STYLESHEETS.map((path) => [path, CLASS_NAMES]),
  ["next/link", "export default ({ href, className, children }) => globalThis.__pagesReact.h('a', { href, className }, children);"],
  [
    "next/navigation",
    "export const useRouter = () => ({ refresh() {}, push() {}, replace() {} });\n" +
      "export function redirect(to) { throw Object.assign(new Error('NEXT_REDIRECT'), { redirectTo: to }); }\n" +
      "export function notFound() { throw new Error('NEXT_NOT_FOUND'); }\n" +
      "export const usePathname = () => '/';\nexport const useSearchParams = () => new URLSearchParams();",
  ],
]);
const { world, reset, loadTs } = made;

const applyPage = (await loadTs(join("app", "(public)", "apply", "[roundId]", "[intakeId]", "page.tsx"))).default;
const ownPage = (await loadTs(join("app", "(public)", "applications", "[roundId]", "[intakeId]", "page.tsx"))).default;
const freePage = (await loadTs(join("app", "(public)", "profile", "availability", "page.tsx"))).default;

const params = { params: Promise.resolve({ roundId: TERM, intakeId: INTAKE }) };
const MEMBERS_PHRASE = "A phrase only the member wrote, kept in their own records";

/** Bea has a started application holding a phrase, and saved answers holding another. */
function seeded() {
  reset(applySeed());
  world.db.seed(appPath("bea"), {
    termId: TERM, intakeId: INTAKE, courseId: null, uid: "bea", email: "bea@example.com", displayName: "Bea Lindqvist",
    via: "form", stage: "started", answers: { [OWN_A]: { explain: `${MEMBERS_PHRASE} one` } }, sharedSnapshot: null, sentAt: null,
    afterDeadline: false, createdAt: new Date("2026-12-01T10:00:00Z"), updatedAt: new Date("2026-12-01T10:00:00Z"),
  });
  world.db.seed("savedAnswers/bea", { uid: "bea", answers: { hope: { value: "MEMBERSPHRASETWO", updatedAt: new Date("2026-11-01T10:00:00Z") } } });
  world.db.seed("availability/bea", { grid: {}, usualWeek: { version: 1, startMinute: 540, endMinute: 1260, slotMinutes: 15, days: Array.from({ length: 7 }, () => "f".repeat(12)) }, weeks: {}, updatedAt: "2026-12-01T10:00:00.000Z" });
}

async function draw(page, uid, { viewAs = false, args = params } = {}) {
  world.user = uid ? made.sessionOf(uid) : null;
  world.viewAs = viewAs;
  try {
    return { html: renderToStaticMarkup(await page(args)) };
  } catch (err) {
    if (err?.redirectTo) return { redirect: err.redirectTo };
    throw err;
  } finally {
    world.viewAs = false;
  }
}
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/[’]/g, "'").replace(/\s+/g, " ").trim();

describe("/apply/<term>/<course>", () => {
  test("signed out: a card with the way to sign in and back, and no form and nothing of anybody's", async () => {
    seeded();
    const { html } = await draw(applyPage, null);
    const said = text(html);
    assert.match(said, /Sign in to apply/);
    assert.ok(html.includes(`/login?next=${encodeURIComponent(`/apply/${TERM}/${INTAKE}`)}`), html);
    assert.ok(html.includes(`/register?next=${encodeURIComponent(`/apply/${TERM}/${INTAKE}`)}`));
    assert.doesNotMatch(html, /<textarea|<form/);
    assert.ok(!html.includes(MEMBERS_PHRASE));
  });

  test("signed out costs the term and the run and no question set, and draws what it always drew", async () => {
    seeded();
    const before = world.db.stats.reads;
    const { html } = await draw(applyPage, null);
    const reads = world.db.stats.reads - before;
    assert.ok(reads >= 1 && reads <= 2, `the term and the run, nothing more: ${reads} reads`);
    assert.match(text(html), /Sign in to apply/);
    // The same page for an intake that has closed is the closed card, drawn the same way.
    reset(applySeed({ intake: { applications: "closed" } }));
    const closedBefore = world.db.stats.reads;
    const closed = await draw(applyPage, null);
    assert.ok(world.db.stats.reads - closedBefore <= 2);
    assert.doesNotMatch(closed.html, /Sign in to apply/);
    assert.match(text(closed.html), /closed/i);
  });

  test("a pending account is shown the form", async () => {
    seeded();
    world.db.seed("users/wen", { ...world.db.read("users/wen"), role: "pending" });
    const { html } = await draw(applyPage, "wen");
    assert.match(text(html), /Applying for/);
    assert.match(html, /<textarea|<input/);
  });

  test("a member is shown their own saved answers in the form", async () => {
    seeded();
    const { html } = await draw(applyPage, "bea");
    assert.ok(html.includes("MEMBERSPHRASETWO"), "the saved answer is in the form");
  });

  test("the time step asks the main campus, then where else on weekdays and where at weekends, nothing ticked before a main campus", async () => {
    // Bea has answered everything but the main campus, so the form opens on the time step.
    seeded();
    const at = new Date("2026-11-01T10:00:00Z");
    world.db.seed("savedAnswers/bea", {
      uid: "bea",
      answers: { hope: { value: "one two three four five six", updatedAt: at }, how: { value: "A little", updatedAt: at }, done: { value: ["Python"], updatedAt: at } },
    });
    world.db.seed(appPath("bea"), { ...world.db.read(appPath("bea")), answers: { [OWN_A]: { explain: "one two three four" } } });
    const checkboxes = (html, name) =>
      (html.match(/<input[^>]*type="checkbox"[^>]*>/g) ?? [])
        .filter((tag) => tag.includes(`name="${name}"`))
        .map((tag) => ({ value: tag.match(/value="([^"]*)"/)?.[1], checked: tag.includes('checked=""') }));
    const { html } = await draw(applyPage, "bea");
    const said = text(html);
    assert.match(said, /Your main campus We'll try to place you there\. Jubilee University Park Sutton Bonington On weekdays, I can also get to Free buses run between campuses on weekdays\./);
    assert.match(said, /At weekends, I can get to The free buses don't run at weekends\. Jubilee University Park Sutton Bonington/);
    assert.ok([...checkboxes(html, "intake-main-campus-weekdays"), ...checkboxes(html, "intake-main-campus-weekends")].every((tick) => !tick.checked), "nothing ticked with no main campus");
    assert.equal(checkboxes(html, "intake-main-campus-weekdays").length, 3, "no main campus to leave out yet");
    assert.equal(checkboxes(html, "intake-main-campus-weekends").length, 3);
    // What a tick means, between the questions and the grid of times.
    const line = "One week for every campus you ticked: you can be there in these times.";
    assert.ok(said.indexOf("The free buses don't run at weekends.") < said.indexOf(line), "under the questions");
    assert.ok(said.indexOf(line) < said.indexOf("Add times by typing instead"), "above the grid");
  });

  test("after a reload, a weekend list never touched shows the main campus ticked; one said stands as said", async () => {
    // The term's grid is required and Bea has painted no week, so the form opens on the time step whatever the campus.
    seeded();
    const at = new Date("2026-11-01T10:00:00Z");
    world.db.seed("savedAnswers/bea", {
      uid: "bea",
      answers: { hope: { value: "one two three four five six", updatedAt: at }, how: { value: "A little", updatedAt: at }, done: { value: ["Python"], updatedAt: at } },
    });
    world.db.seed(appPath("bea"), { ...world.db.read(appPath("bea")), answers: { [OWN_A]: { explain: "one two three four" } } });
    const set = world.db.read(setPath(SHARED_B));
    world.db.seed(setPath(SHARED_B), { ...set, questions: set.questions.map((question) => (question.type === "grid" ? { ...question, required: true } : question)) });
    const checkboxes = (html, name) =>
      (html.match(/<input[^>]*type="checkbox"[^>]*>/g) ?? [])
        .filter((tag) => tag.includes(`name="${name}"`))
        .map((tag) => ({ value: tag.match(/value="([^"]*)"/)?.[1], checked: tag.includes('checked=""') }));
    const ticked = (html, name) => checkboxes(html, name).filter((tick) => tick.checked).map((tick) => tick.value);
    // A main campus saved and the lists not said (the autosave of a main campus alone leaves them so).
    world.db.seed("availability/bea", { mainCampus: "university-park" });
    let { html } = await draw(applyPage, "bea");
    assert.match(text(html), /Your main campus/, "the form opens on the time step");
    assert.deepEqual(checkboxes(html, "intake-main-campus-weekdays").map((tick) => tick.value), ["jubilee", "sutton-bonington"]);
    assert.deepEqual(ticked(html, "intake-main-campus-weekdays"), []);
    assert.deepEqual(ticked(html, "intake-main-campus-weekends"), ["university-park"], "the default, as on the first visit");
    // Said, the main campus unticked for weekends: what was said stands.
    world.db.seed("availability/bea", { mainCampus: "university-park", weekdayCampuses: ["jubilee"], weekendCampuses: ["sutton-bonington"] });
    ({ html } = await draw(applyPage, "bea"));
    assert.deepEqual(ticked(html, "intake-main-campus-weekdays"), ["jubilee"]);
    assert.deepEqual(ticked(html, "intake-main-campus-weekends"), ["sutton-bonington"]);
  });

  test("a rejected account is told, in one sentence, and is shown no form", async () => {
    seeded();
    const { html } = await draw(applyPage, "rex");
    assert.match(text(html), /This account can't apply/);
    assert.doesNotMatch(html, /<textarea|<input/);
  });

  test("a view-as session is shown the notice and NOTHING of the member's", async () => {
    seeded();
    const { html } = await draw(applyPage, "bea", { viewAs: true });
    assert.match(text(html), /viewing|view/i);
    assert.ok(!html.includes(MEMBERS_PHRASE) && !html.includes("MEMBERSPHRASETWO"), "none of the member's words are in the markup");
    assert.ok(!html.includes("bea@example.com"));
    assert.doesNotMatch(html, /<textarea/);
  });
});

describe("/applications/<term>/<course>", () => {
  test("signed out is sent to sign in with a way back", async () => {
    seeded();
    const { redirect } = await draw(ownPage, null);
    assert.equal(redirect, `/login?next=${encodeURIComponent(`/applications/${TERM}/${INTAKE}`)}`);
  });

  test("a member is shown where they are, and what they wrote, as plain text", async () => {
    seeded();
    const { html } = await draw(ownPage, "bea");
    assert.match(text(html), /Started/);
    assert.ok(html.includes(`${MEMBERS_PHRASE} one`));
    assert.doesNotMatch(html, /<textarea|<input/);
  });

  test("a pending account is shown its own application too", async () => {
    seeded();
    world.db.seed("users/wen", { ...world.db.read("users/wen"), role: "pending" });
    const { html } = await draw(ownPage, "wen");
    assert.match(text(html), /You haven't started this one/);
  });

  test("a view-as session is shown the notice and nothing of the member's", async () => {
    seeded();
    const { html } = await draw(ownPage, "bea", { viewAs: true });
    assert.ok(!html.includes(MEMBERS_PHRASE));
    assert.ok(!html.includes("Bea"));
    assert.doesNotMatch(html, /Started ·/);
  });

  test("somebody else's application is never shown to another member", async () => {
    seeded();
    const { html } = await draw(ownPage, "ines");
    assert.ok(!html.includes(MEMBERS_PHRASE));
  });
});

describe("/profile/availability", () => {
  const noParams = { params: Promise.resolve({}) };

  test("signed out is sent to sign in; a rejected account is sent home", async () => {
    seeded();
    assert.equal((await draw(freePage, null, { args: noParams })).redirect, `/login?next=${encodeURIComponent("/profile/availability")}`);
    assert.equal((await draw(freePage, "rex", { args: noParams })).redirect, "/");
  });

  test("a member is shown their own week; a pending account is shown it with its own way back", async () => {
    seeded();
    const member = await draw(freePage, "bea", { args: noParams });
    assert.match(text(member.html), /free/i);
    world.db.seed("users/wen", { ...world.db.read("users/wen"), role: "pending" });
    const pending = await draw(freePage, "wen", { args: noParams });
    assert.ok(pending.html.includes('href="/applications"'), "a pending account's way back is its applications");
  });

  test("a view-as session is shown the notice and nothing of the member's week", async () => {
    seeded();
    world.db.seed("availability/bea", { ...world.db.read("availability/bea"), mainCampus: "sutton-bonington" });
    const { html } = await draw(freePage, "bea", { viewAs: true, args: noParams });
    assert.doesNotMatch(html, /ffffffffffff/, "no painted week is in the markup");
    assert.ok(!html.includes("bea@example.com"));
    assert.doesNotMatch(html, /Your main campus|sutton-bonington/, "nor the member's main campus");
  });

  test("the main campus is asked above the weeks: three cards in order, the person's own ticked, never Online", async () => {
    const radios = (html) => (html.match(/<input[^>]*type="radio"[^>]*>/g) ?? []).map((tag) => ({ value: tag.match(/value="([^"]*)"/)?.[1], checked: tag.includes('checked=""') }));
    seeded();
    world.db.seed("availability/bea", { ...world.db.read("availability/bea"), mainCampus: "sutton-bonington" });
    const { html } = await draw(freePage, "bea", { args: noParams });
    const said = text(html);
    assert.match(said, /Your main campus We'll try to place you there\. Jubilee University Park Sutton Bonington/);
    assert.ok(said.indexOf("Your main campus") < said.indexOf("Usual week"), "above the week's tabs");
    assert.deepEqual(radios(html), [
      { value: "jubilee", checked: false },
      { value: "university-park", checked: false },
      { value: "sutton-bonington", checked: true },
    ]);
    assert.doesNotMatch(said, /Online/);
    // A record saved before the question, and somebody with no record at all: no card ticked.
    seeded();
    assert.equal(world.db.read("availability/bea").mainCampus, undefined);
    assert.ok(radios((await draw(freePage, "bea", { args: noParams })).html).every((radio) => !radio.checked));
    reset(applySeed());
    world.db.seed("availability/bea", {});
    assert.ok(radios((await draw(freePage, "bea", { args: noParams })).html).every((radio) => !radio.checked));
  });

  /** The ticks of one set, by the name the page gives it: each one's value and whether it is ticked. */
  const ticks = (html, name) =>
    (html.match(/<input[^>]*type="checkbox"[^>]*>/g) ?? [])
      .filter((tag) => tag.includes(`name="${name}"`))
      .map((tag) => ({ value: tag.match(/value="([^"]*)"/)?.[1], checked: tag.includes('checked=""') }));

  test("under the main campus, where else on weekdays and where at weekends, in the form's words; defaults while not said", async () => {
    seeded();
    world.db.seed("availability/bea", { ...world.db.read("availability/bea"), mainCampus: "sutton-bonington" });
    const { html } = await draw(freePage, "bea", { args: noParams });
    const said = text(html);
    assert.match(
      said,
      /Your main campus We'll try to place you there\. Jubilee University Park Sutton Bonington On weekdays, I can also get to Free buses run between campuses on weekdays\. Jubilee University Park At weekends, I can get to The free buses don't run at weekends\. Jubilee University Park Sutton Bonington/,
    );
    assert.ok(said.indexOf("At weekends, I can get to") < said.indexOf("Usual week"), "all three above the week's tabs");
    // What a tick means, between the questions and the week.
    const line = "One week for every campus you ticked: you can be there in these times.";
    assert.ok(said.indexOf("The free buses don't run at weekends.") < said.indexOf(line) && said.indexOf(line) < said.indexOf("Usual week"));
    // Weekdays: the other two, none ticked to start. Weekends: all three, the main one ticked to start.
    assert.deepEqual(ticks(html, "free-main-campus-weekdays"), [
      { value: "jubilee", checked: false },
      { value: "university-park", checked: false },
    ]);
    assert.deepEqual(ticks(html, "free-main-campus-weekends"), [
      { value: "jubilee", checked: false },
      { value: "university-park", checked: false },
      { value: "sutton-bonington", checked: true },
    ]);
    assert.doesNotMatch(said, /Online/);
  });

  test("lists already said are ticked as said: the main campus unticked for weekends stays unticked, and an empty list ticks nothing", async () => {
    seeded();
    world.db.seed("availability/bea", { ...world.db.read("availability/bea"), mainCampus: "jubilee", weekdayCampuses: ["sutton-bonington"], weekendCampuses: ["university-park"] });
    let { html } = await draw(freePage, "bea", { args: noParams });
    assert.deepEqual(ticks(html, "free-main-campus-weekdays"), [
      { value: "university-park", checked: false },
      { value: "sutton-bonington", checked: true },
    ]);
    assert.deepEqual(ticks(html, "free-main-campus-weekends").filter((tick) => tick.checked).map((tick) => tick.value), ["university-park"]);
    world.db.seed("availability/bea", { ...world.db.read("availability/bea"), weekdayCampuses: [], weekendCampuses: [] });
    ({ html } = await draw(freePage, "bea", { args: noParams }));
    assert.ok([...ticks(html, "free-main-campus-weekdays"), ...ticks(html, "free-main-campus-weekends")].every((tick) => !tick.checked));
  });

  test("with no main campus yet, nothing is ticked anywhere", async () => {
    reset(applySeed());
    world.db.seed("availability/bea", {});
    const { html } = await draw(freePage, "bea", { args: noParams });
    assert.equal(ticks(html, "free-main-campus-weekdays").length, 3, "no main campus to leave out yet");
    assert.ok([...ticks(html, "free-main-campus-weekdays"), ...ticks(html, "free-main-campus-weekends")].every((tick) => !tick.checked));
  });

  test("a view-as session is shown none of the member's campuses", async () => {
    seeded();
    world.db.seed("availability/bea", { ...world.db.read("availability/bea"), mainCampus: "jubilee", weekdayCampuses: ["sutton-bonington"], weekendCampuses: ["university-park"] });
    const { html } = await draw(freePage, "bea", { viewAs: true, args: noParams });
    assert.doesNotMatch(html, /On weekdays|At weekends|sutton-bonington|university-park|type="checkbox"/);
  });
});
