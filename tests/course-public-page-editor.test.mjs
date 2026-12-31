/**
 * A COURSE'S PUBLIC PAGE IN THE EDITOR: the page's one check
 * (`readCoursePageSave`, which the older public page editor's Save and this
 * page's Save both call), the public page's Save
 * (`PUT /api/courses/[courseId]/public-page`), its page
 * (`/edit/[runId]/course/public-page`) and the guard that the course's page
 * has no writer that takes it from a person past that check.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is Course details' (`tests/course-details-editor.test.mjs`):
 * Spring 2027's AGI Strategy intake names the AGI course's Spring run, Tess
 * leads it, Mo holds a place in its one group, Fern facilitates that group,
 * Lloyd reviews the intake; Nadia leads Spring's other intake, of another
 * course. Claudia leads the AGI course's Autumn programme, on a combined form.
 * The AGI course's page holds made-up words of its own, a pitch, a cover
 * picture and the provenance of its themes.
 *
 * Held:
 *  1. THE ONE CHECK: every refusal of a field both Saves hold is the same
 *     sentence through each; the older Save's own four (the pitch, the cover
 *     picture, its description, the seed) are refused as before and in the
 *     same order; the new Save never reads them.
 *  2. THE SAVE: the gate first (a view-as session before it), then the body;
 *     saved by the lead and an admin, the four and the provenance as stored;
 *     a stale mark, a change inside the write, a course being deleted or not
 *     there, a request that is not every field, a Save that changes nothing;
 *     a course with no page yet; and the public fetcher's answer, the same
 *     keys as before.
 *  3. THE PAGE, by its layout and by itself, as every reader, in the frame
 *     with its own crumb and line under Save; dates as date fields; the link
 *     to the older page for an admin alone.
 *  4. THE GUARD: every route that names the course's pages is listed, both
 *     ways, and each that takes the page from a person calls the one check
 *     before it writes; the check's sentences live in one file.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { COURSE_TWO, INTAKE, RUN_TWO, TERM, intakeEntry, termDoc } from "./lib/perCourseTermWorld.mjs";
import { AGI, COURSE, NOW, ROUND, RUN, makeWeeksTabWorld, weeksTabSeed } from "./lib/weeksTabWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__coursePublicPageEditor");
const { world, call, courseRoute, loadTs, everything, draw } = w;

const R = { save: await courseRoute("[courseId]", "public-page"), older: await courseRoute("[courseId]", "page") };
const TREE = join("app", "(app)", "edit", "[runId]", "course", "public-page");
const Page = (await loadTs(join(TREE, "page.tsx"))).default;
const Layout = (await loadTs(join(TREE, "layout.tsx"))).default;
const P = await loadTs(join("lib", "courses", "courseOwnPages", "publicPage.ts"));
const { normalizeCoursePage } = await loadTs(join("lib", "firestore", "coursePages.ts"));
const { fetchCoursePage } = await loadTs(join("features", "courses", "fetchCoursePage.ts"));
const { editCoursePartPath } = await loadTs(join("lib", "courses", "weekEditor", "pagePaths.ts"));
const { weeksPath } = await loadTs(join("lib", "courses", "weeksTab", "paths.ts"));
const { PUBLIC_PAGE_WORDS: W } = await loadTs(join("lib", "courses", "weekEditor", "words", "publicPage.ts"));
const { COURSE_DETAILS_WORDS, COURSE_OWN_PAGES_WORDS: OWN } = await loadTs(join("lib", "courses", "weekEditor", "words", "courseDetails.ts"));
const { COURSE_PAGE_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "coursePages.ts"));

const SPRING = RUN.agiSpring;
const SPRING_GROUP = "agi-spring-made-up-group__grp00031";
const PAGE_PATH = `coursePages/${COURSE.agi}`;
const COURSE_PATH = `courses/${COURSE.agi}`;
/** A course nobody has published, made up, for "Invites from". */
const UNPUBLISHED = "a-made-up-unpublished__c0urse77";

/** The four the older public page editor alone changes, and the provenance of the themes, as stored: made up. */
const OLDER = {
  pitchBlocks: [{ id: "b1", type: "richText", html: "<p>A made-up pitch for the course.</p>" }],
  coverImageUrl: "/a-made-up-cover.png",
  coverAlt: "A made-up picture of a lecture room",
  visualSeed: "madeupseed",
};
const PROVENANCE = { themesSourceTemplateId: "a-made-up-template", themesSourceLabel: "A made-up saved set" };

/** The page's own fields as stored, made up. */
const FIELDS = {
  headline: "A made-up headline under the name",
  whoItIsFor: "A made-up paragraph on who it is for.",
  howSelectionWorks: "",
  membershipExpectation: "",
  formatText: "A made-up format",
  sessionsText: "",
  weeklyHoursText: "",
  timelineStyle: "circles",
  howItWorks: "",
  whatYouLeaveWith: "",
  timelineIntro: "",
  invitesFromCourseId: null,
  invitationLabel: "",
  invitationBody: "",
  invitationButton: "",
  weeklyThemes: [{ weekNumber: 1, title: "A made-up first week", blurb: "A made-up line about it." }],
  sampleWeekNumber: 1,
  faq: [{ q: "A made-up question?", a: "A made-up answer." }],
  journey: [{ label: "A made-up step", detail: "" }],
};

function seedWorld() {
  const seed = weeksTabSeed();
  seed[`admissionRounds/${TERM}`] = termDoc();
  seed[COURSE_PATH] = { ...seed[COURSE_PATH], kind: "fellowship" };
  seed[`courses/${COURSE_TWO}`] = { title: "Alignment Research", status: "published", kind: "incubator", colour: "alignment" };
  seed[`courses/${UNPUBLISHED}`] = { title: "A made-up unpublished course", status: "draft", kind: "fellowship" };
  seed[`courseRuns/${RUN_TWO}`] = runDoc({ courseId: COURSE_TWO, courseTitle: "Alignment Research", label: "Spring 2027", status: "draft", startDate: "2027-02-08" });
  seed[`courseRuns/${SPRING}`] = { ...seed[`courseRuns/${SPRING}`], startDate: "2027-02-08" };
  seed[PAGE_PATH] = { ...FIELDS, ...OLDER, ...PROVENANCE, updatedByUid: "zach" };
  seed["users/nadia"] = userDoc(session("nadia", "committee", true, "Nadia Hassan"));
  seed["users/fern"] = account("fern", "Fern Adler");
  seed["users/mo"] = account("mo", "Mo Lindgren");
  seed[`courseGroups/${SPRING_GROUP}`] = groupDoc({
    runId: SPRING,
    name: "A made-up group",
    facilitatorUids: ["fern"],
    session: { weekday: 2, startTimeLocal: "16:40", durationMinutes: 90, location: "A made-up room", meetingUrl: null, notes: "" },
  });
  seed[`courseEnrolments/${SPRING}__mo`] = {
    runId: SPRING,
    courseId: COURSE.agi,
    uid: "mo",
    groupId: SPRING_GROUP,
    status: "active",
    role: "learner",
    selfEnrolled: false,
    applicationId: null,
    joinedWeekNumber: 1,
    allocatedEmailAt: null,
    attendance: {},
    createdAt: NOW,
    updatedAt: NOW,
  };
  return seed;
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset(seedWorld());
  world.viewAs = false;
});

/** The page as stored now, read as the store reads it. */
const storedNow = () => normalizeCoursePage(COURSE.agi, world.db.read(PAGE_PATH) ?? {});
const markNow = () => P.publicPageMark(storedNow());
/** A Save's body: every field as stored, changed as asked, and the mark the page opened on. */
const body = (over = {}) => ({ mark: markNow(), ...P.publicPageFieldsOf(storedNow()), ...over });
const save = (who, sent, { courseId = COURSE.agi, ...options } = {}) => call(who, R.save.PUT, { courseId }, { body: sent, course: true, ...options });
const older = (who, sent, { courseId = COURSE.agi } = {}) => call(who, R.older.PUT, { courseId }, { body: sent, course: true });

/** Everybody the course's gate refuses, with what they are. */
const REFUSED = [
  ["nobody", "a member on nothing"],
  ["mo", "somebody with a place on the course"],
  ["fern", "a facilitator of the course's group"],
  ["lloyd", "the intake's reviewer"],
  ["nadia", "the lead of another course"],
  ["claudia", "the lead of the course's programme on a combined form"],
  ["yusuf", "committee the Students' Union recognises, named on nothing here"],
  ["drew", "a course drafter"],
];

// ---------------------------------------------------------------------------
// 1. The one check
// ---------------------------------------------------------------------------

describe("1. the page's one check, through both Saves", () => {
  const rows = (n, make) => Array.from({ length: n }, (_, i) => make(i + 1));
  /** Each refusal of a field both Saves hold, with the sentence today's Save always gave it. */
  const BOTH = [
    ["a headline over its limit", { headline: "x".repeat(201) }, "Headline must be 200 characters or fewer."],
    ["a headline that is not words", { headline: 4 }, "Headline must be text."],
    ["who it is for over its limit", { whoItIsFor: "x".repeat(4001) }, "Who it is for must be 4000 characters or fewer."],
    ["the invitation's button over its limit", { invitationButton: "x".repeat(61) }, "The invitation's button must be 60 characters or fewer."],
    ["a drawing the page does not know", { timelineStyle: "a-made-up-drawing" }, "The timeline can be drawn as circles or as a list."],
    ["an invitation from something that is no course's id", { invitesFromCourseId: "not a course id!" }, "Choose a course from the list."],
    ["an invitation from the course itself", { invitesFromCourseId: COURSE.agi }, "A course cannot invite from itself."],
    ["an invitation from a course not published", { invitesFromCourseId: UNPUBLISHED }, "That course is not published."],
    ["more themes than the page holds", { weeklyThemes: rows(21, (n) => ({ weekNumber: n, title: `Week ${n}`, blurb: "" })) }, "At most 20 weekly themes."],
    ["more questions than the page holds", { faq: rows(13, (n) => ({ q: `Question ${n}?`, a: "" })) }, "At most 12 FAQ entries."],
    ["more steps than the page holds", { journey: rows(9, (n) => ({ label: `Step ${n}`, detail: "" })) }, "At most 8 journey steps."],
    ["a step's date that is no day", { journey: [{ label: "A step", detail: "", dateKey: "2027-02-31" }] }, "Journey dates must be real YYYY-MM-DD dates."],
    ["a sample week that is no number", { sampleWeekNumber: "three" }, "The sample week must be a week number."],
    ["a sample week past the last", { sampleWeekNumber: 61 }, "The sample week must be between 1 and 60."],
    ["two at once: the first in the check's order", { sampleWeekNumber: 61, headline: 4 }, "Headline must be text."],
    ["a drawing and too many themes: the drawing first", { weeklyThemes: rows(21, (n) => ({ weekNumber: n, title: "", blurb: "" })), timelineStyle: "a-made-up-drawing" }, "The timeline can be drawn as circles or as a list."],
  ];

  for (const [what, over, said] of BOTH) {
    test(`${what}: the same sentence through each Save, and nothing written`, async () => {
      const before = everything();
      const old = await older("zach", over);
      assert.deepEqual([old.status, old.body], [400, { error: said }], "the older Save");
      for (const who of ["zach", "tess"]) {
        const answer = await save(who, body(over));
        assert.deepEqual([answer.status, answer.body], [400, { error: said }], `the public page's Save, as ${who}`);
      }
      assert.equal(everything(), before);
    });
  }

  test("the older Save's own four are refused as before, and in the same place in the order", async () => {
    const before = everything();
    for (const [over, said] of [
      [{ coverAlt: "x".repeat(301) }, "Cover image description must be 300 characters or fewer."],
      [{ visualSeed: 7 }, "Visual seed must be text."],
      [{ coverImageUrl: 7 }, "Cover image URL must be a link or null."],
      [{ coverImageUrl: "x".repeat(501) }, "That cover image URL is too long."],
      [{ coverImageUrl: "javascript:alert(1)" }, "A cover image must be an https link or a path on this site."],
      [{ coverImageUrl: "/a-made-up-cover.png", coverAlt: " " }, "A cover image needs a short description for screen readers."],
      [{ pitchBlocks: "not a list" }, "pitchBlocks must be a list."],
      [{ pitchBlocks: rows(41, (n) => ({ id: `b${n}`, type: "richText", html: "<p>A part.</p>" })) }, "The pitch may have at most 40 blocks."],
      // In the order: the text fields first, then the drawing, the invitation, the cover, the pitch's list, the lists, the dates, the pitch's parts, the sample week.
      [{ coverAlt: "x".repeat(301), timelineStyle: "a-made-up-drawing" }, "Cover image description must be 300 characters or fewer."],
      [{ coverImageUrl: 7, weeklyThemes: rows(21, (n) => ({ weekNumber: n, title: "", blurb: "" })) }, "Cover image URL must be a link or null."],
      [{ pitchBlocks: "not a list", weeklyThemes: rows(21, (n) => ({ weekNumber: n, title: "", blurb: "" })) }, "pitchBlocks must be a list."],
      [{ invitesFromCourseId: COURSE.agi, coverImageUrl: 7 }, "A course cannot invite from itself."],
    ]) {
      const answer = await older("zach", over);
      assert.deepEqual([answer.status, answer.body], [400, { error: said }], JSON.stringify(over).slice(0, 120));
    }
    assert.equal(everything(), before);
  });

  test("the older Save still saves the whole page, the provenance carried forward, and echoes it", async () => {
    const answer = await older("zach", { ...FIELDS, ...OLDER, headline: "A made-up headline from the older page" });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.equal(answer.body.page.headline, "A made-up headline from the older page");
    assert.deepEqual(answer.body.page.pitchBlocks, OLDER.pitchBlocks);
    const raw = world.db.read(PAGE_PATH);
    assert.deepEqual([raw.themesSourceTemplateId, raw.themesSourceLabel], [PROVENANCE.themesSourceTemplateId, PROVENANCE.themesSourceLabel]);
  });

  test("the public page's Save never reads the four: whatever is sent for them is left out, and they stay as stored", async () => {
    const answer = await save("tess", { ...body({ headline: "A made-up headline from the lead" }), pitchBlocks: "not a list", coverImageUrl: "javascript:alert(1)", coverAlt: 7, visualSeed: 7 });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    const raw = world.db.read(PAGE_PATH);
    for (const [key, value] of Object.entries(OLDER)) assert.deepEqual(raw[key], value, key);
    assert.equal(raw.headline, "A made-up headline from the lead");
  });
});

// ---------------------------------------------------------------------------
// 2. The Save
// ---------------------------------------------------------------------------

describe("2. the public page's Save: the gate first, every field but four, in place", () => {
  test("every reader: signed out 401, everybody the gate refuses 403 with nothing but the refusal, a view-as session refused first", async () => {
    const before = everything();
    const sent = body({ headline: "A made-up headline nobody may save" });
    assert.equal((await save(null, sent)).status, 401);
    for (const [who, whom] of REFUSED) {
      const answer = await save(who, sent);
      assert.deepEqual([answer.status, answer.body], [403, { error: "Forbidden" }], whom);
    }
    for (const who of ["zach", "tess"]) {
      const viewing = await save(who, sent, { viewAs: true });
      assert.equal(viewing.status, 403, who);
      assert.notEqual(viewing.body.error, "Forbidden", "in its own sentence");
    }
    assert.equal(everything(), before, "nothing written for anybody refused");
  });

  test("the gate comes before the body: a refused reader sending no JSON is told the same 403", async () => {
    for (const [who] of REFUSED) assert.equal((await save(who, "not even JSON")).status, 403, who);
    assert.equal((await save("tess", "not even JSON")).status, 400);
  });

  for (const [who, whom] of [
    ["tess", "the intake's lead"],
    ["zach", "an admin"],
  ]) {
    test(`${whom} saves every field the page holds; the pitch, the cover picture, the seed and the provenance stay as stored`, async () => {
      const changed = {
        headline: "A made-up headline typed in the editor",
        sessionsText: "A made-up line on the sessions",
        timelineStyle: "list",
        invitesFromCourseId: COURSE_TWO,
        invitationLabel: "A made-up label",
        weeklyThemes: [
          { weekNumber: 2, title: "A made-up second week", blurb: "" },
          { weekNumber: 1, title: "A made-up first week", blurb: "A made-up line about it." },
        ],
        sampleWeekNumber: 2,
        faq: [{ q: "A made-up question?", a: "A made-up answer." }, { q: "", a: "" }],
        journey: [
          { label: "A made-up step", detail: "", dateKey: "2027-03-04" },
          { label: "A made-up second step", detail: "A made-up detail", dateKey: "" },
        ],
      };
      const answer = await save(who, body(changed));
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      assert.deepEqual(Object.keys(answer.body).sort(), ["mark", "saved"]);
      assert.equal(answer.body.saved, true);
      const now = storedNow();
      assert.equal(now.headline, changed.headline);
      assert.equal(now.timelineStyle, "list");
      assert.equal(now.invitesFromCourseId, COURSE_TWO);
      assert.deepEqual(now.weeklyThemes.map((theme) => theme.weekNumber), [1, 2], "the themes in week order, as the store keeps them");
      assert.deepEqual(now.faq, [{ q: "A made-up question?", a: "A made-up answer." }], "a question with no words is left out");
      assert.deepEqual(now.journey, [
        { label: "A made-up step", detail: "", dateKey: "2027-03-04" },
        { label: "A made-up second step", detail: "A made-up detail" },
      ]);
      const raw = world.db.read(PAGE_PATH);
      for (const [key, value] of Object.entries({ ...OLDER, ...PROVENANCE })) assert.deepEqual(raw[key], value, `${key} as stored`);
      assert.equal(raw.updatedByUid, who, "who saved it, as the older Save stores it");
      assert.equal(answer.body.mark, markNow(), "the answer's mark is the stored page's");
    });
  }

  test("the themes emptied: their provenance goes with them, as the older Save clears it", async () => {
    const answer = await save("tess", body({ weeklyThemes: [], sampleWeekNumber: null }));
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    const raw = world.db.read(PAGE_PATH);
    assert.deepEqual([raw.themesSourceTemplateId, raw.themesSourceLabel], [null, null]);
    assert.deepEqual(raw.pitchBlocks, OLDER.pitchBlocks);
  });

  test("a course with no page yet: the page is made with the fields, and reads as the older page reads one", async () => {
    world.db.collection("coursePages").doc(COURSE.agi).delete();
    const opened = P.publicPageMark(normalizeCoursePage(COURSE.agi, {}));
    const answer = await save("tess", { ...P.publicPageFieldsOf(normalizeCoursePage(COURSE.agi, {})), mark: opened, headline: "A made-up first headline" });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    const raw = world.db.read(PAGE_PATH);
    assert.equal(raw.headline, "A made-up first headline");
    for (const key of Object.keys(OLDER)) assert.equal(raw[key], undefined, `${key} is not written`);
    assert.deepEqual(storedNow().pitchBlocks, [], "no pitch, as a page never written has none");
  });

  test("a page changed since it was opened, here or on the older page: refused plainly, and nothing written", async () => {
    const opened = markNow();
    assert.equal((await older("zach", { ...FIELDS, ...OLDER, headline: "A made-up headline saved first" })).status, 200);
    const after = everything();
    const late = await save("tess", { ...body({ headline: "A made-up headline saved second" }), mark: opened });
    assert.deepEqual([late.status, late.body], [409, { error: COURSE_PAGE_WORDS.changed(W.pageName) }]);
    assert.equal(everything(), after);
  });

  test("a change to the pitch alone on the older page leaves the mark as it was: the lead's Save lands, and the pitch stays", async () => {
    const opened = markNow();
    const pitch = [{ id: "b2", type: "richText", html: "<p>A made-up pitch saved on the older page.</p>" }];
    assert.equal((await older("zach", { ...FIELDS, ...OLDER, pitchBlocks: pitch })).status, 200);
    const answer = await save("tess", { ...body({ headline: "A made-up headline after the pitch" }), mark: opened });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual(world.db.read(PAGE_PATH).pitchBlocks, pitch);
  });

  test("a change landing inside the write after the page was read outside it: refused, and theirs stands", async () => {
    const sent = body({ headline: "A made-up headline sent late" });
    const real = world.db.runTransaction;
    world.db.runTransaction = async (fn) => {
      world.db.runTransaction = real;
      world.db.poke(PAGE_PATH, { headline: "A made-up headline saved meanwhile" });
      return real.call(world.db, fn);
    };
    try {
      const late = await save("tess", sent);
      assert.deepEqual([late.status, late.body], [409, { error: COURSE_PAGE_WORDS.changed(W.pageName) }]);
    } finally {
      world.db.runTransaction = real;
    }
    assert.equal(world.db.read(PAGE_PATH).headline, "A made-up headline saved meanwhile");
  });

  test("a course being deleted: refused in the house's own sentence, before and inside the write", async () => {
    world.db.poke(COURSE_PATH, { destroying: true });
    const before = everything();
    for (const who of ["zach", "tess"]) {
      const answer = await save(who, body({ headline: "No" }));
      assert.deepEqual([answer.status, answer.body.error], [409, COURSE_DETAILS_WORDS.beingDeleted], who);
    }
    assert.equal(everything(), before);
    world.db.poke(COURSE_PATH, { destroying: false });
    const real = world.db.runTransaction;
    world.db.runTransaction = async (fn) => {
      world.db.runTransaction = real;
      world.db.poke(COURSE_PATH, { destroying: true });
      return real.call(world.db, fn);
    };
    try {
      const answer = await save("tess", body({ headline: "No" }));
      assert.deepEqual([answer.status, answer.body.error], [409, COURSE_DETAILS_WORDS.beingDeleted]);
    } finally {
      world.db.runTransaction = real;
    }
    assert.equal(world.db.read(PAGE_PATH).headline, FIELDS.headline);
  });

  test("a course that is not there: an admin is told so after the body; nothing written", async () => {
    const before = everything();
    const answer = await save("zach", body(), { courseId: "a-made-up-course" });
    assert.deepEqual([answer.status, answer.body.error], [404, COURSE_DETAILS_WORDS.noCourse]);
    assert.equal((await save("tess", body(), { courseId: "a-made-up-course" })).status, 403, "the lead leads no intake of it");
    assert.equal(everything(), before);
  });

  test("a request that is not every field and the mark: refused, and nothing written", async () => {
    const before = everything();
    const { journey: _journey, ...noJourney } = body();
    for (const sent of ["not even JSON", {}, [], { mark: markNow() }, noJourney, { ...body(), mark: "" }]) {
      assert.deepEqual([(await save("tess", sent)).status, (await save("tess", sent)).body.error], [400, W.body], JSON.stringify(sent).slice(0, 80));
    }
    const huge = await save("tess", { ...body(), padding: "x".repeat(P.MAX_PUBLIC_PAGE_SAVE_CHARS) });
    assert.deepEqual([huge.status, huge.body.error], [400, W.tooBig(P.MAX_PUBLIC_PAGE_SAVE_CHARS)]);
    assert.equal(everything(), before);
  });

  test("a Save that changes nothing writes nothing", async () => {
    const before = everything();
    const answer = await save("tess", body());
    assert.deepEqual(answer.body, { saved: false, mark: markNow() });
    assert.equal(everything(), before);
  });

  test("the public fetcher answers the same keys as before a Save, and draws what was saved", async () => {
    const keys = [
      "coverAlt", "coverImageUrl", "faq", "formatText", "headline", "howItWorks", "howSelectionWorks", "id", "invitationBody", "invitationButton",
      "invitationLabel", "invitesFromCourseId", "journey", "membershipExpectation", "pitchBlocks", "sampleWeekNumber", "sessionsText", "timelineIntro",
      "timelineStyle", "updatedAt", "updatedByUid", "visualSeed", "weeklyHoursText", "weeklyThemes", "whatYouLeaveWith", "whoItIsFor",
    ];
    assert.deepEqual(Object.keys(await fetchCoursePage(COURSE.agi)).sort(), keys);
    assert.equal((await save("tess", body({ journey: [{ label: "A made-up step", detail: "", dateKey: "2027-03-04" }] }))).status, 200);
    const read = await fetchCoursePage(COURSE.agi);
    assert.deepEqual(Object.keys(read).sort(), keys, "no key added or taken away");
    assert.deepEqual(read.journey, [{ label: "A made-up step", detail: "", dateKey: "2027-03-04" }]);
  });

  test("the pure parts: the mark is one value whatever order a page is handed in, and a request must hold every field", () => {
    const page = storedNow();
    const shuffled = Object.fromEntries(Object.entries(P.publicPageFieldsOf(page)).reverse());
    assert.equal(P.publicPageMark(shuffled), P.publicPageMark(page));
    assert.notEqual(P.publicPageMark({ ...page, journey: [{ label: "A made-up step", detail: "", dateKey: "2027-03-04" }] }), P.publicPageMark(page));
    assert.deepEqual(Object.keys(P.readSentPublicPage(body()).body), [...P.PUBLIC_PAGE_FIELDS]);
    for (const field of P.PUBLIC_PAGE_FIELDS) {
      const { [field]: _left, ...rest } = body();
      assert.equal(P.readSentPublicPage(rest), false, field);
    }
    assert.ok(!("pitchBlocks" in P.readSentPublicPage({ ...body(), pitchBlocks: [] }).body), "anything else sent is left out");
  });
});

// ---------------------------------------------------------------------------
// 3. The page
// ---------------------------------------------------------------------------

describe("3. the page: only an admin and the lead of an intake of the course, in the frame", () => {
  const AT = { runId: SPRING };
  const open = async (who, params = AT, { viewAs = false } = {}) => {
    world.viewAs = viewAs;
    try {
      return await draw(who, Page, params);
    } finally {
      world.viewAs = false;
    }
  };

  test("everybody else is sent to My programmes, by the layout and by the page, and nothing is written", async () => {
    const before = everything();
    for (const [who, what] of REFUSED) {
      assert.equal((await draw(who, Layout, AT, { children: "the page" })).to, "/learn", `${who} (${what}): layout`);
      assert.equal((await open(who)).to, "/learn", `${who} (${what}): page`);
    }
    assert.equal(everything(), before);
  });

  test("signed out: to sign in, coming back here; a view-as session: to the member's own course page; a run that is not there: My programmes", async () => {
    assert.equal((await open(null)).to, `/login?next=${encodeURIComponent(editCoursePartPath(SPRING, "public-page"))}`);
    assert.equal((await draw(null, Layout, AT, { children: "the page" })).to, `/login?next=${encodeURIComponent(editCoursePartPath(SPRING, "public-page"))}`);
    for (const runId of [SPRING, "no-such-run"]) assert.equal((await open("tess", { runId }, { viewAs: true })).to, `/learn/${runId}`);
    for (const who of ["zach", "tess"]) assert.equal((await open(who, { runId: "no-such-run" })).to, "/learn", who);
  });

  test("a run of a combined form forwards its admin to its Weeks tab and its lead, and this course's lead, to My programmes; a course being deleted goes back to the Weeks tab", async () => {
    assert.equal((await open("zach", { runId: RUN.agi })).to, weeksPath(ROUND, AGI));
    for (const who of ["claudia", "tess"]) assert.equal((await open(who, { runId: RUN.agi })).to, "/learn", who);
    world.db.poke(COURSE_PATH, { destroying: true });
    assert.equal((await open("tess")).to, weeksPath(TERM, INTAKE));
  });

  test("a run another per-course term's intake of the course names: drawn for its own lead, and this term's lead goes to My programmes", async () => {
    const LATER = "a-made-up-later-term__t3rm0092";
    const LATER_INTAKE = "agi-strategy-made-up-later-two";
    const LATER_RUN = "agi-strategy-made-up-later__run00092";
    w.reset({
      ...seedWorld(),
      [`admissionRounds/${LATER}`]: termDoc({
        label: "A made-up later term",
        slug: "a-made-up-later-term",
        programmeIds: [LATER_INTAKE],
        programmes: { [LATER_INTAKE]: intakeEntry({ leadUid: "yusuf", reviewerUids: [], runId: LATER_RUN }) },
        questionSetIds: [],
      }),
      [`courseRuns/${LATER_RUN}`]: runDoc({ courseId: COURSE.agi, label: "A made-up later term", status: "draft", startDate: "2027-02-08" }),
    });
    assert.equal((await open("tess", { runId: LATER_RUN })).to, "/learn");
    assert.equal((await open("yusuf", { runId: LATER_RUN })).element.props.data.weeksHref, weeksPath(LATER, LATER_INTAKE));
  });

  test("the lead: the form as built but the pitch and the cover, the dates as date fields, the frame's own crumb and line, and no way to the older page", async () => {
    const before = everything();
    const page = await open("tess");
    assert.equal(page.to, null);
    for (const said of [
      "Weeks",
      OWN.title,
      W.pageName,
      "Save",
      W.saveNote,
      W.lede,
      W.pitch,
      W.headline,
      W.headlineHint,
      `${W.older.before}${W.older.link}${W.older.after}`,
      W.essentials,
      W.who,
      W.themes,
      W.addWeek,
      W.sample,
      W.drawn,
      W.invitation,
      W.invitesFrom,
      W.journey,
      W.addStep,
      W.date,
      W.faq,
      W.addQuestion,
    ]) {
      assert.ok(page.text.includes(said), `missing ${JSON.stringify(said)}`);
    }
    for (const absent of [COURSE_PAGE_WORDS.liveAtOnce, "See it as", "YYYY-MM-DD", "Visual seed", "Cover image", "Generate themes", "Body"]) assert.ok(!page.text.includes(absent), absent);
    assert.ok(!page.html.includes("/admin/courses/"), "no link into the older editor for the lead");
    assert.match(page.html, /<input[^>]*type="date"[^>]*value=""/, "the journey's one step has a date field, with no date");
    assert.ok(!page.html.includes("placeholder=\"2026"), "no date typed as text");
    const data = page.element.props.data;
    assert.deepEqual(Object.keys(data).sort(), ["courseId", "courseName", "courseTitle", "inviteFrom", "olderHref", "runId", "shownCrest", "stored", "termLabel", "weeksHref"]);
    assert.deepEqual([data.courseId, data.weeksHref, data.olderHref, data.stored.mark], [COURSE.agi, weeksPath(TERM, INTAKE), null, markNow()]);
    assert.deepEqual({ ...data.stored, mark: undefined }, { ...P.publicPageFieldsOf(storedNow()), mark: undefined });
    for (const key of [...Object.keys(OLDER), ...Object.keys(PROVENANCE), "updatedByUid"]) assert.ok(!(key in data.stored), `${key} is not handed to the page`);
    // "Invites from": the published courses other than this one, by id, name and kind; never one unpublished.
    assert.ok(data.inviteFrom.some((course) => course.id === COURSE_TWO && course.title === "Alignment Research" && course.kind === "incubator"));
    for (const id of [COURSE.agi, UNPUBLISHED]) assert.ok(!data.inviteFrom.some((course) => course.id === id), id);
    for (const course of data.inviteFrom) assert.deepEqual(Object.keys(course).sort(), ["id", "kind", "title"]);
    assert.equal(everything(), before);
  });

  test("an admin: the same page, with the line's link into the older public page editor, in a tab of its own", async () => {
    const page = await open("zach");
    assert.equal(page.element.props.data.olderHref, `/admin/courses/${COURSE.agi}/page`);
    assert.match(page.html, new RegExp(`<a[^>]*href="/admin/courses/${COURSE.agi}/page"[^>]*target="_blank"[^>]*>${W.older.link}</a>`));
  });
});

// ---------------------------------------------------------------------------
// 4. The guard
// ---------------------------------------------------------------------------

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

/**
 * EVERY ROUTE THAT NAMES THE COURSE'S PAGES (`coursePages`, by its constant or
 * its name), each with what it does with them and why. `checked`: it takes the
 * page from a person, so it calls the page's one check (`readCoursePageSave`)
 * before its first write. `themes`: it writes the weekly themes it makes from
 * a template's or a run's weeks, through the themes' own sanitiser, and their
 * provenance, and nothing a person typed. A route that names the collection
 * and is not here fails, and an entry whose route no longer names it fails.
 * What this does not see: a write through a module under `src/lib` that a
 * route calls (today, the course's destroy, which deletes the page with the
 * course).
 */
const COURSE_PAGE_ROUTES = {
  "app/api/courses/[courseId]/page/route.ts": { kind: "checked", why: "the older public page editor's Save: the whole page" },
  "app/api/courses/[courseId]/public-page/route.ts": { kind: "checked", why: "the public page's Save in the editor: every field but the pitch, the cover picture, its description and the seed" },
  "app/api/courses/[courseId]/page/generate-themes/route.ts": { kind: "themes", why: "makes the weekly themes from a template's or a run's weeks, and their provenance" },
};

const NAMES_COURSE_PAGES = /\bCOURSE_PAGES_COLLECTION\b|["'`]coursePages["'`/]/;
/** A write: a document or a transaction's `set`, `update`, `create` or `delete`. */
const WRITE = /\.(?:set|update|create|delete)\(/;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

/** The routes among these files that name the course's pages. */
const coursePageRoutesAmong = (files) => files.filter(({ path, source }) => path.endsWith("route.ts") && NAMES_COURSE_PAGES.test(source)).map(({ path }) => path).sort();

/** What is wrong with one route of the course's pages, by its kind. */
function coursePageRouteProblems(source, kind) {
  const problems = [];
  const checkAt = source.indexOf("await readCoursePageSave(");
  const writeAt = source.search(WRITE);
  if (kind === "checked") {
    if (checkAt < 0) problems.push("never awaits readCoursePageSave");
    else if (writeAt >= 0 && writeAt < checkAt) problems.push("writes before the check");
    if (!/from "@\/lib\/firestore\/coursePageSave"/.test(source)) problems.push("does not import the one check");
  } else if (kind === "themes") {
    if (!source.includes("mergeGeneratedThemes(")) problems.push("does not make its themes through mergeGeneratedThemes");
    if (checkAt >= 0) problems.push("takes a page from a person: it should be listed as checked");
  } else {
    problems.push(`no such kind: ${kind}`);
  }
  return problems;
}

describe("4. the guard: one check for the course's public page", () => {
  const files = walk(join(SRC, "app", "api")).map((path) => ({ path: relative(SRC, path), source: readFileSync(path, "utf8") }));

  test("every route that names the course's pages is listed, both ways, each with its reason, and each holds to its kind", () => {
    assert.deepEqual(coursePageRoutesAmong(files), Object.keys(COURSE_PAGE_ROUTES).sort());
    for (const [path, { kind, why }] of Object.entries(COURSE_PAGE_ROUTES)) {
      assert.ok(why.length > 30, `${path} needs its reason`);
      assert.deepEqual(coursePageRouteProblems(readFileSync(join(SRC, path), "utf8"), kind), [], path);
    }
  });

  test("the check's sentences live in one file under src, never copied", () => {
    const sources = walk(SRC)
      .filter((path) => /\.(?:ts|tsx)$/.test(path))
      .map((path) => ({ path: relative(SRC, path), source: readFileSync(path, "utf8") }));
    for (const sentence of [
      "Journey dates must be real YYYY-MM-DD dates.",
      "The timeline can be drawn as circles or as a list.",
      "A course cannot invite from itself.",
      "weekly themes.`",
      "FAQ entries.`",
      "journey steps.`",
      "The sample week must be a week number.",
    ]) {
      assert.deepEqual(sources.filter(({ source }) => source.includes(sentence)).map(({ path }) => path), ["lib/firestore/coursePageSave.ts"], sentence);
    }
  });

  test("red cases, through the same functions the test uses on the tree, on made-up files", () => {
    const writes = 'import { COURSE_PAGES_COLLECTION } from "@/lib/firestore/coursePages";\nexport async function PUT() { await db.collection(COURSE_PAGES_COLLECTION).doc("c").set({}); }';
    const made = [
      { path: "app/api/a-made-up-route/route.ts", source: writes },
      { path: "app/api/another-made-up-route/route.ts", source: 'export async function GET() { await db.collection("coursePages").doc("c").get(); }' },
      { path: "app/api/a-made-up-route/helper.ts", source: writes },
    ];
    assert.deepEqual(coursePageRoutesAmong(made), ["app/api/a-made-up-route/route.ts", "app/api/another-made-up-route/route.ts"], "found by naming the collection, whatever it does; a file that is no route is left out");
    assert.deepEqual(coursePageRouteProblems(writes, "checked"), ["never awaits readCoursePageSave", "does not import the one check"]);
    const late =
      'import { readCoursePageSave } from "@/lib/firestore/coursePageSave";\nexport async function PUT() { await ref.update({}); await readCoursePageSave(db, id, body, { sent: false }); }';
    assert.deepEqual(coursePageRouteProblems(late, "checked"), ["writes before the check"]);
    assert.deepEqual(coursePageRouteProblems(late, "themes"), ["does not make its themes through mergeGeneratedThemes", "takes a page from a person: it should be listed as checked"]);
    assert.deepEqual(coursePageRouteProblems(writes, "a-made-up-kind"), ["no such kind: a-made-up-kind"]);
  });
});
