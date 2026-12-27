/**
 * THE REVIEW SCREENS: THE TAB, THE LEASE AND WHAT IS DRAWN (run via `npm test`).
 *
 *  1. The intake's tab list: "Review" takes the place of Applications for an
 *     admin and the lead, a reviewer is shown it alone, and a combined form's
 *     tab list is exactly what it was.
 *  2. The one-admin-at-a-time lease: the review pages are exempt and every
 *     other admin page still takes it (the whole page tree is walked).
 *  3. Every screen is drawn from real route payloads: the deciders' list, a
 *     reviewer's queue, who reviews what and one application. A reviewer's
 *     markup has no address and nothing of another reviewer's; a decider's has
 *     "All reviews · deciders only", the address and the named place for the
 *     decide panel; a started application says its answers are not shown; a
 *     ranking really shows as "ranked 1st"; the words are the boards'. A
 *     review that stays open after the waiting list or an interview is drawn
 *     open, with one line above it for a decider and none for a reviewer.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./lib/tsLoader.mjs";
import { INTAKE, OWN_A, TERM, appPath, applySeed, setPath, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { CAST, makeWorld } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");

/** The stylesheets the marker's pill and notice and an admin's Flags card beside the decision bring with them. */
const ADMIN_FIRST_STYLES = ["./Chip.module.css", "./Notice.module.css", "./AdminsOnly.module.css", "./ConfirmDialog.module.css", "./Dropdown.module.css", "./EmptyState.module.css", "./FlagForm.module.css", "./FlagsCard.module.css", "./Input.module.css", "./MayReadLine.module.css", "./ResponsiveSelect.module.css"];
/** The stylesheets an admin's flag column on All applications brings: its own, and the admin kit's filter pills. */
const FLAG_COLUMN_STYLES = ["./CourseFlags.module.css", "./adminList.module.css"];

const { loadTs } = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    ["next/link", "export default ({ href, className, children }) => globalThis.__reviewH('a', { href, className }, children);"],
    // The decide panel's "Invite to interview" dialog brings the kit's Modal, radio rows and time field. The marker
    // brings the kit's pill and notice, and an admin's Flags card beside the decision brings its form and the kit under it.
    ...["./intakeReview.module.css", "./decide.module.css", "./stageEmail.module.css", "./AnswerText.module.css", "./AnswerLink.module.css", "./Select.module.css", "./Button.module.css", "./MemberText.module.css", "./parts.module.css", "./ReviewScreen.module.css", "./AccessRequirementsBlock.module.css", "./kit.module.css", "@/features/applications/kit/kit.module.css", "./Modal.module.css", "./OptionRow.module.css", "./TimeField.module.css", ...ADMIN_FIRST_STYLES, ...FLAG_COLUMN_STYLES].map((path) => [
      path,
      "export default new Proxy({}, { get: (_, name) => String(name) });",
    ]),
  ]),
});
globalThis.__reviewH = createElement;

// ---------------------------------------------------------------------------
describe("1. the intake's tab list", () => {
  test("a combined form's tabs are exactly as they were; an intake adds Review", async () => {
    const { programmeTabs } = await loadTs("features/applications/editor/programmeTabList.ts");
    const names = (tabs) => tabs.map((tab) => tab.label);
    const open = { applications: 3, groups: 4, canEdit: true, groupsOpen: true };
    const combined = ["Overview", "Applications", "People", "Groups", "Weeks", "Attendance", "Coursework", "Messages", "Surveys", "Settings"];
    assert.deepEqual(names(programmeTabs(open)), combined);
    assert.deepEqual(names(programmeTabs({ ...open, intakeForm: false, intakeReview: false })), combined);
    assert.deepEqual(names(programmeTabs({ applications: 3, groups: 4, canEdit: false, groupsOpen: false })), ["Applications"]);
    assert.deepEqual(names(programmeTabs({ ...open, intakeForm: true, intakeReview: true })), [
      "Overview", "Review", "Ready to send", "People", "Groups", "Weeks", "Application form", "Attendance", "Coursework", "Messages", "Surveys", "Settings",
    ]);
  });
  test("a reviewer of an intake is shown Review alone, and a lead is not shown more than they were", async () => {
    const { programmeTabs } = await loadTs("features/applications/editor/programmeTabList.ts");
    assert.deepEqual(programmeTabs({ applications: 0, groups: null, canEdit: false, groupsOpen: false, intakeReview: true }).map((tab) => tab.segment), ["review"]);
    assert.ok(programmeTabs({ applications: 0, groups: null, canEdit: true, groupsOpen: true, intakeReview: true }).some((tab) => tab.segment === "review"));
  });
});

// ---------------------------------------------------------------------------
describe("2. the page lease", () => {
  test("only the review pages are exempt, and every other admin page takes the lease", async () => {
    const { takesPageLease } = await loadTs("features/admin/leaseExempt.ts");
    const base = "/admin/admissions/forms/spring-2027__t3rm0001/programmes/agi";
    // CHANGED ON PURPOSE (December 2026): Offers, which writes nothing, is exempt beside Review and Ready to send.
    for (const exempt of [`${base}/review`, `${base}/review/applications/bea`, `${base}/ready`, `${base}/offers`]) assert.equal(takesPageLease(exempt), false, exempt);
    for (const leased of [`${base}/applications`, `${base}/reviewers`, `${base}/setup`, `${base}/form`, `${base}/review-notes`, "/admin/members", "/admin/admissions/forms", `${base.replace("/programmes/agi", "")}/programmes/agi/people`]) {
      assert.equal(takesPageLease(leased), true, leased);
    }
    assert.equal(takesPageLease("/dashboard"), false, "outside the admin area nothing is leased");
  });

  test("walking every admin page: exactly the review pages are exempt", async () => {
    const { takesPageLease } = await loadTs("features/admin/leaseExempt.ts");
    const root = join(REPO, "src", "app", "(app)", "admin");
    const pages = [];
    (function walk(dir) {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (entry.name === "page.tsx") pages.push(path);
      }
    })(root);
    assert.ok(pages.length > 40, "the walk found the admin pages");
    const exempt = [];
    for (const file of pages) {
      const url = "/admin/" + relative(root, dirname(file)).split("/").filter((part) => !/^\(.*\)$/.test(part)).map((part) => (/^\[.*\]$/.test(part) ? "x" : part)).join("/");
      if (!takesPageLease(url.replace(/\/$/, ""))) exempt.push(relative(root, dirname(file)));
    }
    assert.deepEqual(exempt.sort(), [
      "admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/offers",
      "admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/ready",
      "admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/review",
      "admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]",
    ]);
  });
});

// ---------------------------------------------------------------------------
describe("3. what the screens draw", () => {
  const made = makeWorld("__intakeReviewScreens");
  const { reset, call, formRoute } = made;
  CAST.rhea = session("rhea", "committee", true, "Rhea Vance");

  async function drawn() {
    const listRoute = await formRoute("programmes", "[programmeId]", "review");
    const oneRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]");
    const mineRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]", "mine");
    const setupRoute = await formRoute("programmes", "[programmeId]", "review", "setup");
    const seed = applySeed({
      term: { reviewerUids: ["tess", "lloyd", "rhea"] },
      intake: { reviewerUids: ["lloyd", "rhea"] },
      over: {
        [settingsPath(INTAKE)]: { termId: TERM, intakeId: INTAKE, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests: {}, outcomeWording: {}, questionsLockedAt: null },
        [`termRankings/${TERM}__bea`]: { termId: TERM, uid: "bea", order: { [INTAKE]: 1 }, updatedAt: new Date("2027-01-12T10:00:00Z") },
        [appPath("bea")]: {
          termId: TERM, intakeId: INTAKE, uid: "bea", email: "bea@example.com", displayName: "Bea Lindqvist", via: "form", stage: "sent",
          answers: { [OWN_A]: { explain: "zz-screen-answer", link: "https://example.org/work" } },
          sharedSnapshot: { aboutYou: { fullName: "Bea L", preferredName: "Bea", universityEmail: "bea-uni@students.example.com", universityEmailVerified: true, status: "undergraduate", statusOther: "", subject: "Physics", expectedGraduation: "2028-06", motivation: "zz-motivation", interests: "" }, answers: { hope: "zz-hope" }, availability: null, takenAt: new Date("2027-01-12T10:00:00Z") },
          sentAt: new Date("2027-01-13T10:00:00Z"), afterDeadline: false, createdAt: new Date("2027-01-12T10:00:00Z"), updatedAt: new Date("2027-01-13T10:00:00Z"),
        },
        [appPath("dina")]: {
          termId: TERM, intakeId: INTAKE, uid: "dina", email: "dina@example.com", displayName: "Dina Ward", via: "form", stage: "started",
          answers: { [OWN_A]: { explain: "zq-dina-draft" } }, sharedSnapshot: null, sentAt: null, afterDeadline: false,
          createdAt: new Date("2027-01-12T10:00:00Z"), updatedAt: new Date("2027-01-12T11:00:00Z"),
        },
      },
    });
    seed[setPath(OWN_A)].questions[0].scored = true;
    seed["users/rhea"] = userDoc(CAST.rhea);
    reset(seed);
    const params = { roundId: TERM, programmeId: INTAKE };
    await call("rhea", mineRoute.PUT, { ...params, uid: "bea" }, { body: { scores: { [`${OWN_A}.explain`]: 2 }, notes: {}, sectionNotes: {}, candidateNote: "RHEA-ONLY-IMPRESSION", lean: "unsure", flag: null, submit: true } });
    return {
      one: async (who, uid) => (await call(who, oneRoute.GET, { ...params, uid })).body.application,
      all: async (who) => (await call(who, listRoute.GET, params, { query: "?view=all" })).body.view,
      queue: async (who) => (await call(who, listRoute.GET, params)).body.view,
      setup: async (who) => (await call(who, setupRoute.GET, params)).body.setup,
    };
  }

  const text = (html) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
  const paths = { api: "/api/x/review", page: "/admin/x/review" };

  test("a reviewer's application page, and a decider's", async () => {
    const get = await drawn();
    const OneApplication = (await loadTs("features/applications/intakeReview/OneApplication.tsx")).default;
    const draw = (application) => renderToStaticMarkup(createElement(OneApplication, { application, api: "/api/x", back: "/admin/x" }));
    const reviewer = draw(await get.one("lloyd", "bea"));
    for (const words of ["Your lean", "Your overall impression", "Flag for a decider", "Submit my review", "+ Standout", "− Worrying", "Section score", "Your score", "zz-screen-answer", "https://example.org/work", "Open example.org", "Bea Lindqvist"]) {
      assert.ok(reviewer.includes(words), `a reviewer's page lacks ${words}`);
    }
    assert.match(text(reviewer), /Sent 13 Jan 2027 · AGI Strategy Fellowship ranked 1st/);
    assert.ok(!/bea@example\.com|bea-uni|All reviews|RHEA-ONLY|Rhea Vance/.test(reviewer), "a reviewer's page holds an address or another reviewer's review");
    assert.ok(!reviewer.includes("A decision on this application has been sent"));

    const decider = draw(await get.one("tess", "bea"));
    assert.ok(decider.includes("All reviews · deciders only") && decider.includes("bea@example.com"));
    assert.ok(decider.includes("RHEA-ONLY-IMPRESSION") && /Rhea/.test(decider), "the decider reads the other review");
    assert.ok(!decider.includes("dangerouslySetInnerHTML"));
    assert.equal(typeof (await loadTs("features/applications/intakeReview/DecidePanelSlot.tsx")).default, "function", "the decide panel has its named place");
  });

  test("once a decision is sent, the review box's two buttons are shut and look it, for a decider as for a reviewer", async () => {
    const get = await drawn();
    const OneApplication = (await loadTs("features/applications/intakeReview/OneApplication.tsx")).default;
    for (const who of ["tess", "lloyd"]) {
      const application = { ...(await get.one(who, "bea")), canChange: false, decisionSent: true };
      const html = renderToStaticMarkup(createElement(OneApplication, { application, api: "/api/x", back: "/admin/x" }));
      assert.ok(html.includes("A decision on this application has been sent, so reviews of it can no longer change."), who);
      for (const label of ["Submit my review", "Save for later"]) {
        assert.match(html, new RegExp(`<button[^>]*disabled=""[^>]*>${label}</button>`), `${who}: ${label}`);
      }
    }
    // Shut looks shut: the kit's own look for a button that cannot be pressed.
    const css = readFileSync(join(REPO, "src", "features", "applications", "intakeReview", "intakeReview.module.css"), "utf8");
    const rule = css.slice(css.indexOf(".view:disabled {"), css.indexOf("}", css.indexOf(".view:disabled {")));
    assert.match(rule, /opacity: 0\.55;/);
    assert.match(rule, /cursor: not-allowed;/);
  });

  test("after the waiting list or an interview the review is drawn open, with one line for a decider and none for a reviewer", async () => {
    const get = await drawn();
    const OneApplication = (await loadTs("features/applications/intakeReview/OneApplication.tsx")).default;
    const draw = (application) => renderToStaticMarkup(createElement(OneApplication, { application, api: "/api/x", back: "/admin/x" }));
    const LINES = {
      "waiting-list": "Bea is on the waiting list. You can still add to your review or change it.",
      interview: "Bea has been invited to an interview. You can still add to your review or change it.",
    };
    const NAMELESS = {
      "waiting-list": "They are on the waiting list. You can still add to your review or change it.",
      interview: "They have been invited to an interview. You can still add to your review or change it.",
    };
    const shut = "A decision on this application has been sent, so reviews of it can no longer change.";
    const leanShut = (html) => /<input type="radio"[^>]*name="lean"/.test(html) && [...html.matchAll(/<input type="radio"[^>]*name="lean"[^>]*>/g)].every((match) => match[0].includes('disabled=""'));
    const decider = await get.one("tess", "bea");
    for (const [openOutcome, line] of Object.entries(LINES)) {
      const html = draw({ ...decider, canChange: true, decisionSent: true, openOutcome });
      assert.ok(text(html).includes(line), openOutcome);
      assert.ok(html.indexOf(line) < html.indexOf("Your lean"), `${openOutcome}: the line is above the review`);
      assert.ok(!html.includes(shut), openOutcome);
      // Open: the lean and the impression take input (the buttons are drawn shut until the page is live, open or not).
      assert.equal(leanShut(html), false, openOutcome);
      assert.doesNotMatch(html, /<textarea[^>]*disabled=""/, openOutcome);
      const nameless = draw({ ...decider, name: "", canChange: true, decisionSent: true, openOutcome });
      assert.ok(text(nameless).includes(NAMELESS[openOutcome]), `${openOutcome} with no name`);
    }
    // A final decision sent: shut, today's sentence, and no line whatever the payload carries.
    const final = draw({ ...decider, canChange: false, decisionSent: true, openOutcome: "waiting-list" });
    assert.ok(final.includes(shut));
    assert.equal(leanShut(final), true);
    for (const line of [...Object.values(LINES), ...Object.values(NAMELESS)]) assert.ok(!text(final).includes(line));
    // Nothing sent: no line and nothing shut.
    const fresh = draw({ ...decider, canChange: true, decisionSent: false, openOutcome: null });
    assert.ok(!fresh.includes(shut) && !text(fresh).includes("You can still add to your review"));
    // A reviewer's page is open with no line: their payload carries no outcome to say.
    const reviewer = await get.one("lloyd", "bea");
    assert.equal("openOutcome" in reviewer, false);
    const theirs = draw({ ...reviewer, canChange: true, decisionSent: true });
    assert.ok(!theirs.includes(shut) && !text(theirs).includes("You can still add to your review") && !/waiting list|interview\./.test(text(theirs)));
    // Under every review that can change, what is true now.
    for (const html of [draw({ ...decider, canChange: true, decisionSent: true, openOutcome: "interview" }), theirs, fresh]) {
      assert.ok(text(html).includes("You can change it until a final decision is sent. Other reviewers never see your scores, lean or flag."));
    }
  });

  test("a started application says its answers are not shown, takes no review, and never says a decision was sent", async () => {
    const get = await drawn();
    const OneApplication = (await loadTs("features/applications/intakeReview/OneApplication.tsx")).default;
    const html = renderToStaticMarkup(createElement(OneApplication, { application: await get.one("tess", "dina"), api: "/api/x", back: "/admin/x" }));
    assert.ok(html.includes("This application has not been sent yet, so its answers are not shown for review."));
    assert.ok(!html.includes("zq-dina-draft") && !html.includes("Submit my review") && !html.includes("A decision on this application has been sent"));
  });

  test("the deciders' screen: the tiles, the filters, the table and what each row shows", async () => {
    const get = await drawn();
    const Screen = (await loadTs("features/applications/intakeReview/IntakeReviewScreen.tsx")).default;
    // CHANGED ON PURPOSE (December 2026): the screen is handed which view the page read (`servedRead`), and draws that copy.
    const html = renderToStaticMarkup(createElement(Screen, { paths, role: "lead", view: "all", servedRead: { view: "all", id: "read-1" }, initialAll: await get.all("tess"), initialQueue: null, initialSetup: await get.setup("tess") }));
    const plain = text(html);
    // CHANGED ON PURPOSE (December 2026): the views are the page's row of links now (held below); the screen draws the
    // one on screen, with "Reviewers and batches" a link at the head of All applications.
    assert.match(html, /<a href="\/admin\/x\/review\?view=batches"[^>]*>Reviewers and batches<\/a>/);
    for (const words of ["Reviewers and batches", "Started, not sent", "In review", "On hold", "Ready to send", "Decision sent", "Flagged · 0", "Applicant", "Reviews", "Leans", "Flags", "Notes", "Decision", "Ranked 1st", "Bea Lindqvist", "Dina Ward", "1 of 1", "2.0", "Unsure", "Not sent"]) {
      assert.ok(plain.includes(words), `the deciders' screen lacks ${words}`);
    }
    assert.ok(!/—|–/.test(plain), "no dash is used as an empty mark");
    assert.match(html, /placeholder="Search names, emails or any answer"/);
    assert.match(html, /aria-label="Ranked"/);
  });

  test("a reviewer's screen is My queue alone, with the board's words and no address", async () => {
    const get = await drawn();
    const Screen = (await loadTs("features/applications/intakeReview/IntakeReviewScreen.tsx")).default;
    const html = renderToStaticMarkup(createElement(Screen, { paths, role: "reviewer", view: "mine", servedRead: { view: "mine", id: "read-1" }, initialAll: null, initialQueue: await get.queue("lloyd"), initialSetup: null }));
    const plain = text(html);
    for (const words of ["A reviewer’s view", "My queue · 1 left of 1", "Review next", "Oldest first, then after-the-deadline ones. Flagged ones you raised stay in “Done”.", "Bea Lindqvist", "Ranked 1st"]) {
      assert.ok(plain.includes(words), `a reviewer's queue lacks ${words}`);
    }
    assert.ok(!plain.includes("All applications") && !plain.includes("Reviewers and batches") && !/bea@example|Rhea|Dina/.test(html));
    const done = renderToStaticMarkup(createElement(Screen, { paths, role: "reviewer", view: "mine", servedRead: { view: "mine", id: "read-2" }, initialAll: null, initialQueue: await get.queue("rhea"), initialSetup: null }));
    assert.match(text(done), /My queue · 0 left of 1/);
    assert.ok(text(done).includes("Done") && text(done).includes("Submitted"));
  });

  test("a view is its address: the screen draws the view it is handed, and leaves the first view's copy behind once another is named", async () => {
    const { reviewViewFor, rowViewOfReview, applicationsViewLinks } = await loadTs("features/applications/intakeReview/viewsRow.ts");
    // A decider: any of the four by name, All applications when none (or a made-up one) is named.
    for (const view of ["all", "mine", "batches", "emails"]) assert.equal(reviewViewFor(true, view), view);
    assert.equal(reviewViewFor(true, undefined), "all");
    assert.equal(reviewViewFor(true, "offers"), "all");
    assert.equal(reviewViewFor(true, ["emails", "all"]), "emails");
    // A reviewer: their queue, whatever the address says.
    for (const asked of [undefined, "all", "batches", "emails"]) assert.equal(reviewViewFor(false, asked), "mine");
    assert.equal(rowViewOfReview("batches"), "all");
    // The six, in their one order, with the numbers they carry and none on the rest.
    assert.deepEqual(applicationsViewLinks("/x", { toReview: 9, ready: 1 }), [
      { key: "mine", label: "To review", href: "/x/review?view=mine", count: 9 },
      { key: "all", label: "All applications", href: "/x/review?view=all" },
      { key: "ready", label: "Ready to send", href: "/x/ready", count: 1 },
      { key: "offers", label: "Offers", href: "/x/offers" },
      { key: "emails", label: "Email by stage", href: "/x/review?view=emails" },
      { key: "form", label: "Questions", href: "/x/form" },
    ]);
    assert.ok(applicationsViewLinks("/x", { toReview: null, ready: null }).every((link) => link.count === undefined));
    // Each view, drawn from the page's copy while it is the first; the deciders' views are never a reviewer's.
    const get = await drawn();
    const Screen = (await loadTs("features/applications/intakeReview/IntakeReviewScreen.tsx")).default;
    const as = (role, view, initial) => text(renderToStaticMarkup(createElement(Screen, { paths, role, view, servedRead: { view, id: `read-${view}` }, initialAll: null, initialQueue: null, initialSetup: null, ...initial })));
    assert.ok(as("lead", "all", { initialAll: await get.all("tess") }).includes("Bea Lindqvist"));
    assert.ok(as("lead", "mine", { initialQueue: await get.queue("tess") }).includes("My queue"));
    assert.ok(as("lead", "batches", { initialSetup: await get.setup("tess") }).includes("Who reviews what"));
    assert.ok(!as("reviewer", "batches", { initialSetup: await get.setup("tess") }).includes("Who reviews what"));
    assert.ok(!as("reviewer", "all", { initialAll: await get.all("tess") }).includes("Bea Lindqvist"));
    // ADDED (December 2026): a copy read for another view than the one named, or none named, draws nothing of it.
    const all = await get.all("tess");
    const read = (servedRead) => text(renderToStaticMarkup(createElement(Screen, { paths, role: "lead", view: "all", servedRead, initialAll: all, initialQueue: null, initialSetup: null })));
    assert.ok(read({ view: "all", id: "r1" }).includes("Bea Lindqvist"));
    assert.ok(!read({ view: "batches", id: "r1" }).includes("Bea Lindqvist"));
    assert.ok(!read(null).includes("Bea Lindqvist"));
  });

  test("who reviews what: the board's words, the filter in words, and a Reassign button", async () => {
    const get = await drawn();
    const Reviewers = (await loadTs("features/applications/intakeReview/ReviewersAndBatches.tsx")).default;
    const NO_FILTER = (await loadTs("features/applications/intakeReview/filterState.ts")).NO_FILTER;
    const html = renderToStaticMarkup(createElement(Reviewers, { paths, initial: await get.setup("tess"), filters: { ...NO_FILTER, stage: "in-review" } }));
    const plain = text(html);
    for (const words of ["Who reviews what", "Every reviewer reviews every application", "Batches", "Reviews needed per application", "Split evenly", "Make a batch from the filter", "The filter on All applications: Stage: In review.", "Coverage: 1 of 1 applications have 1 review", "Reviewers", "+ Add a reviewer to this intake", "1 done"]) {
      assert.ok(plain.includes(words), `who reviews what lacks ${words}`);
    }
    assert.ok(!html.includes("Reassign"), "no batches yet, so nothing to reassign to");
  });

  test("the lease: the admin layout's bar asks takesPageLease and nothing else decides", async () => {
    const source = readFileSync(join(REPO, "src", "features", "admin", "AdminLockUI.tsx"), "utf8");
    assert.match(source, /import \{ takesPageLease \} from "\.\/leaseExempt";/);
    assert.match(source, /const pageKey = takesPageLease\(pathname\) \? pageKeyFromPath\(pathname\) : null;/);
  });
});

// ---------------------------------------------------------------------------
describe("4. a view opened again shows what the server holds now", () => {
  // CHANGED ON PURPOSE (December 2026): each view is an address, and a change of view draws the page again on the
  // server, which reads the view now named. That copy is the view's first paint, once: a copy drawn before (the
  // router's own, handed back on Back or Forward) is fetched instead, and a copy read for another view is never drawn.
  // Before, the first view's copy alone was drawn, and every later view was read on the server and then fetched again.
  test("the page's copy is the first paint of the view it was read for, once: a copy drawn before, or read for another view, is never drawn", async () => {
    const { NOTHING_DRAWN, servedStateFor, usesServedCopy } = await loadTs("features/applications/intakeReview/servedViews.ts");
    let state = NOTHING_DRAWN;
    let view = null;
    let served = null;
    const open = (next, read) => {
      view = next;
      served = read;
      state = servedStateFor(state, view, served);
    };
    const shows = (own) => usesServedCopy(own, view, served, state);
    open("all", { view: "all", id: "r1" });
    assert.equal(shows("all"), true, "the first paint");
    assert.equal(shows("batches"), false, "a view that is not on screen");
    assert.equal(servedStateFor(state, "all", served), state, "asked again with nothing new, the same state");
    // Reviewers and batches, from its link: the page read it a moment ago, and that copy is its first paint.
    open("batches", { view: "batches", id: "r2" });
    assert.equal(shows("batches"), true, "a copy read for the address now named");
    // All applications again, from the row: read again on the server, so its new copy is drawn, never the first one.
    open("all", { view: "all", id: "r3" });
    assert.equal(shows("all"), true);
    assert.equal(state.using, "r3");
    // Back, and Back again: the router hands back pages it kept, each with a copy already drawn. Each view fetches.
    open("batches", { view: "batches", id: "r2" });
    assert.equal(shows("batches"), false, "a copy drawn before is not a reading of now");
    open("all", { view: "all", id: "r1" });
    assert.equal(shows("all"), false, "the first load's copy, handed back, is not drawn again");
    // Email by stage reads nothing on the server: nothing is drawn from it.
    open("emails", null);
    for (const own of ["all", "mine", "batches", "emails"]) assert.equal(shows(own), false, own);
    // A copy read for another view than the one named is never drawn.
    open("mine", { view: "all", id: "r4" });
    for (const own of ["all", "mine"]) assert.equal(shows(own), false, own);
  });

  test("the screen hands each view its copy only through that rule, and the page names the view it read with an id of that read", () => {
    const source = readFileSync(join(REPO, "src", "features", "applications", "intakeReview", "IntakeReviewScreen.tsx"), "utf8");
    assert.match(source, /initial=\{served\(initialAll, "all"\)\}/);
    assert.match(source, /initial=\{served\(initialQueue, "mine"\)\}/);
    assert.match(source, /initial=\{served\(initialSetup, "batches"\)\}/);
    assert.ok(!/initial=\{initial(All|Queue|Setup)\}/.test(source), "no view is given the page's copy directly");
    // CHANGED ON PURPOSE (December 2026): the rule is asked on every drawing, of the read the page names.
    assert.match(source, /const \[drawn, setDrawn\] = useState<ServedState>\(\(\) => servedStateFor\(NOTHING_DRAWN, view, servedRead\)\);/);
    assert.match(source, /const now = servedStateFor\(drawn, view, servedRead\);/);
    assert.match(source, /if \(now !== drawn\) setDrawn\(now\);/);
    assert.match(source, /usesServedCopy\(own, view, servedRead, now\)/);
    const page = readFileSync(join(REPO, "src", "app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "(tabs)", "review", "page.tsx"), "utf8");
    assert.match(page, /const servedRead = initialAll \|\| initialQueue \|\| initialSetup \? \{ view, id: randomUUID\(\) \} : null;/);
    assert.match(page, /servedRead=\{servedRead\}/);
  });

  test("a reopened view with nothing served fetches, and the list's rows follow the filter shown", () => {
    const reviewers = readFileSync(join(REPO, "src", "features", "applications", "intakeReview", "ReviewersAndBatches.tsx"), "utf8");
    assert.match(reviewers, /if \(initial\) return;\s*\n\s*\/\/ eslint-disable-next-line react-hooks\/set-state-in-effect\s*\n\s*void refresh\(\);/);
    assert.ok(!/saveReviewers|reviewerUids\.filter\(\(uid\) => uid !== person\.uid\)/.test(reviewers), "no whole list is sent from the screen");
    assert.match(reviewers, /setup\.batches\.length > 0 \? "Split the rest evenly" : "Split evenly"/);
    assert.match(reviewers, /changeReviewer\(paths\.api, \{ remove: person\.uid \}\)/);
    assert.match(reviewers, /changeReviewer\(paths\.api, \{ add: pick \}\)/);
  });
});
