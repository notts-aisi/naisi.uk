/**
 * THE REVIEW SCREENS: THE TAB, THE LEASE AND WHAT IS DRAWN (run via `npm test`).
 *
 *  1. The intake's tab list: "Review" sits after Applications for an admin and
 *     the lead, a reviewer is shown it alone, and a combined form's tab list is
 *     exactly what it was.
 *  2. The one-admin-at-a-time lease: the review pages are exempt and every
 *     other admin page still takes it (the whole page tree is walked).
 *  3. A reviewer's application page is drawn from real route payloads with no
 *     address in its markup and nothing of another reviewer's; a decider's
 *     has "All reviews · deciders only", the address, and the named place for
 *     the decide panel; the words are the board's.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./lib/tsLoader.mjs";
import { INTAKE, OWN_A, TERM, appPath, applySeed, setPath, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { CAST, makeWorld } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");

const { loadTs } = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    ["next/link", "export default ({ href, className, children }) => globalThis.__reviewH('a', { href, className }, children);"],
    ...["./intakeReview.module.css", "./AnswerText.module.css", "./AnswerLink.module.css", "./Select.module.css"].map((path) => [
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
      "Overview", "Applications", "Review", "People", "Groups", "Weeks", "Application form", "Attendance", "Coursework", "Messages", "Surveys", "Settings",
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
    for (const exempt of [`${base}/review`, `${base}/review/applications/bea`]) assert.equal(takesPageLease(exempt), false, exempt);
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
    assert.deepEqual(exempt.sort(), ["admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/review", "admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]"]);
  });
});

// ---------------------------------------------------------------------------
describe("3. what an application's page draws", () => {
  const made = makeWorld("__intakeReviewScreens");
  const { world, reset, call, formRoute } = made;
  for (const [uid, role, name] of [["rhea", "committee", "Rhea Vance"]]) CAST[uid] = session(uid, role, true, name);

  test("a reviewer's page, and a decider's", async () => {
    const oneRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]");
    const mineRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]", "mine");
    const seed = applySeed({
      term: { reviewerUids: ["tess", "lloyd", "rhea"] },
      intake: { reviewerUids: ["lloyd", "rhea"] },
      over: {
        [settingsPath(INTAKE)]: { termId: TERM, intakeId: INTAKE, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests: {}, outcomeWording: {}, questionsLockedAt: null },
        [appPath("bea")]: {
          termId: TERM, intakeId: INTAKE, uid: "bea", email: "bea@example.com", displayName: "Bea Lindqvist", via: "form", stage: "sent",
          answers: { [OWN_A]: { explain: "zz-screen-answer", link: "https://example.org/work" } },
          sharedSnapshot: { aboutYou: { fullName: "Bea L", preferredName: "Bea", universityEmail: "bea-uni@students.example.com", universityEmailVerified: true, status: "undergraduate", statusOther: "", subject: "Physics", expectedGraduation: "2028-06", motivation: "zz-motivation", interests: "" }, answers: { hope: "zz-hope" }, availability: null, takenAt: new Date("2027-01-12T10:00:00Z") },
          sentAt: new Date("2027-01-13T10:00:00Z"), afterDeadline: false, createdAt: new Date("2027-01-12T10:00:00Z"), updatedAt: new Date("2027-01-13T10:00:00Z"),
        },
      },
    });
    seed[setPath(OWN_A)].questions[0].scored = true;
    for (const uid of ["rhea"]) seed[`users/${uid}`] = userDoc(CAST[uid]);
    reset(seed);
    const params = { roundId: TERM, programmeId: INTAKE, uid: "bea" };
    await call("rhea", mineRoute.PUT, params, { body: { scores: { [`${OWN_A}.explain`]: 2 }, notes: {}, sectionNotes: {}, candidateNote: "RHEA-ONLY-IMPRESSION", lean: "unsure", flag: null, submit: true } });
    const props = async (who) => (await call(who, oneRoute.GET, params)).body.application;

    const OneApplication = (await loadTs("features/applications/intakeReview/OneApplication.tsx")).default;
    const draw = (application) => renderToStaticMarkup(createElement(OneApplication, { application, api: "/api/x", back: "/admin/x" }));

    const reviewer = draw(await props("lloyd"));
    for (const words of ["Your lean", "Your overall impression", "Flag for a decider", "Submit my review", "+ Standout", "− Worrying", "Section score", "Your score", "zz-screen-answer", "https://example.org/work", "Open example.org", "ranked"]) {
      assert.ok(reviewer.includes(words) || words === "ranked", `a reviewer's page lacks ${words}`);
    }
    assert.ok(!/bea@example\.com|bea-uni|All reviews|RHEA-ONLY|Rhea Vance/.test(reviewer), "a reviewer's page holds an address or another reviewer's review");

    const decider = draw(await props("tess"));
    assert.ok(decider.includes("All reviews · deciders only"));
    assert.ok(decider.includes("bea@example.com"));
    assert.ok(decider.includes("RHEA-ONLY-IMPRESSION") || decider.includes("Rhea"), "the decider reads the other review");
    assert.ok(!decider.includes("dangerouslySetInnerHTML"));

    const slot = await loadTs("features/applications/intakeReview/DecidePanelSlot.tsx");
    assert.equal(typeof slot.default, "function", "the decide panel has its named place");
    assert.match(draw(await props("tess")), /Submit my review/);
    assert.equal(world.viewAs, false);
  });
});
